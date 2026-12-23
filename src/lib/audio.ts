// Browser-side microphone recording with MediaRecorder (preferred for Gemini STT)
// and 16kHz 16-bit mono PCM WAV recording (required by Gnani AI /stt/v3).

export interface RecordedClip {
  blob: Blob;
  mimeType: string;
  durationSec: number;
}

export interface VoiceRecorder {
  stop: () => Promise<RecordedClip>;
  cancel: () => void;
}

export type WavRecorder = VoiceRecorder;

function encodeMonoWav(samples: Float32Array, sampleRate: number): Blob {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function downsample(chunks: Float32Array[], sourceRate: number, targetRate: number): Float32Array {
  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const merged = new Float32Array(totalLen);
  let pos = 0;
  for (const chunk of chunks) {
    merged.set(chunk, pos);
    pos += chunk.length;
  }
  if (sourceRate === targetRate || totalLen === 0) return merged;

  const ratio = sourceRate / targetRate;
  const outLen = Math.round(merged.length / ratio);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(merged.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += merged[j];
      count++;
    }
    out[i] = count > 0 ? sum / count : (merged[start] ?? 0);
  }
  return out;
}

function pickSupportedMediaRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // Ignore probe error
    }
  }
  return '';
}

async function getMicrophoneStream(): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    throw new Error('MIC_UNSUPPORTED');
  }
  return navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
}

export async function startWavRecording(existingStream?: MediaStream): Promise<VoiceRecorder> {
  const stream = existingStream ?? (await getMicrophoneStream());
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  // Crucial for Chrome/Safari: resume AudioContext inside user gesture or frames stay silent
  if (ctx.state === 'suspended') {
    await ctx.resume();
  }

  const source = ctx.createMediaStreamSource(stream);
  const processor = ctx.createScriptProcessor(4096, 1, 1);
  const zeroGain = ctx.createGain();
  zeroGain.gain.value = 0;

  const chunks: Float32Array[] = [];
  const startedAt = Date.now();

  processor.onaudioprocess = (ev) => {
    const data = ev.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(data));
  };

  source.connect(processor);
  // Route through silent gain so onaudioprocess fires without echoing mic to speakers
  processor.connect(zeroGain);
  zeroGain.connect(ctx.destination);

  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    try {
      processor.disconnect();
      source.disconnect();
      zeroGain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close().catch(() => {});
  };

  return {
    stop: async () => {
      const sampleRate = ctx.sampleRate;
      const durationSec = Math.max(0, (Date.now() - startedAt) / 1000);
      cleanup();
      const pcm16k = downsample(chunks, sampleRate, 16000);
      const blob = encodeMonoWav(pcm16k, 16000);
      return { blob, mimeType: 'audio/wav', durationSec };
    },
    cancel: () => {
      cleanup();
    },
  };
}

export async function startMediaRecording(existingStream?: MediaStream): Promise<VoiceRecorder> {
  const stream = existingStream ?? (await getMicrophoneStream());
  const selectedMime = pickSupportedMediaRecorderMime();
  const recorder = selectedMime
    ? new MediaRecorder(stream, { mimeType: selectedMime })
    : new MediaRecorder(stream);

  const chunks: Blob[] = [];
  const startedAt = Date.now();

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  recorder.start(200);

  let stopped = false;
  const stopTracks = () => {
    stream.getTracks().forEach((t) => t.stop());
  };

  return {
    stop: () =>
      new Promise<RecordedClip>((resolve, reject) => {
        if (stopped) {
          reject(new Error('Recording already stopped.'));
          return;
        }
        stopped = true;
        const durationSec = Math.max(0, (Date.now() - startedAt) / 1000);

        recorder.onstop = () => {
          const finalMime = (recorder.mimeType || selectedMime || 'audio/webm').split(';')[0].trim();
          stopTracks();
          const blob = new Blob(chunks, { type: finalMime || 'audio/webm' });
          resolve({ blob, mimeType: finalMime || 'audio/webm', durationSec });
        };
        recorder.onerror = () => {
          stopTracks();
          reject(new Error('Microphone recording failed.'));
        };

        try {
          if (recorder.state !== 'inactive') {
            recorder.stop();
          } else {
            const finalMime = (recorder.mimeType || selectedMime || 'audio/webm').split(';')[0].trim();
            stopTracks();
            resolve({
              blob: new Blob(chunks, { type: finalMime || 'audio/webm' }),
              mimeType: finalMime || 'audio/webm',
              durationSec,
            });
          }
        } catch (err) {
          stopTracks();
          reject(err instanceof Error ? err : new Error('Could not stop recording.'));
        }
      }),
    cancel: () => {
      if (stopped) return;
      stopped = true;
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // Ignore stop errors
      }
      stopTracks();
    },
  };
}

export async function startVoiceRecording(options?: { preferWav?: boolean }): Promise<VoiceRecorder> {
  const preferWav = Boolean(options?.preferWav);
  const stream = await getMicrophoneStream();

  if (preferWav) {
    try {
      return await startWavRecording(stream);
    } catch {
      if (typeof MediaRecorder !== 'undefined') {
        return await startMediaRecording(stream);
      }
      stream.getTracks().forEach((t) => t.stop());
      throw new Error('Could not start audio recorder.');
    }
  }

  if (typeof MediaRecorder !== 'undefined') {
    try {
      return await startMediaRecording(stream);
    } catch {
      // Fall back to raw WAV recorder if MediaRecorder rejects the codec/options
    }
  }

  try {
    return await startWavRecording(stream);
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop());
    throw err;
  }
}

export function getMicrophoneErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? '');
  if (raw.includes('MIC_UNSUPPORTED')) {
    return 'This browser does not support microphone recording. Please open in Chrome/Edge or type your command below.';
  }
  if (/NotAllowedError|PermissionDeniedError|permission/i.test(raw)) {
    return 'Microphone permission is blocked. Click the lock/camera icon in your browser address bar, allow Microphone access, and try again — or open the app in a new tab.';
  }
  if (/NotFoundError|DevicesNotFoundError/i.test(raw)) {
    return 'No microphone was found on this device. Please connect a mic or type your command below.';
  }
  if (/NotReadableError|TrackStartError/i.test(raw)) {
    return 'Your microphone is currently busy in another app. Close other apps using the mic and try again.';
  }
  return 'Could not access the microphone. Please check permissions or type your command below.';
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error('Could not read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export interface StreamAudioHandle {
  stop: () => void;
}

export async function playPcmStream(
  response: Response,
  sampleRate = 24000,
): Promise<StreamAudioHandle> {
  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error('Streaming response body unavailable.');
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx({ sampleRate });
  if (ctx.state === 'suspended') {
    await ctx.resume();
  }

  let stopped = false;
  let nextTime = ctx.currentTime + 0.04;
  let pendingByte: number | null = null;
  const activeSources = new Set<AudioBufferSourceNode>();

  const stop = () => {
    if (stopped) return;
    stopped = true;
    void reader.cancel().catch(() => {});
    for (const src of activeSources) {
      try {
        src.stop();
      } catch {
        // Ignore stop errors
      }
    }
    activeSources.clear();
    void ctx.close().catch(() => {});
  };

  void (async () => {
    try {
      while (!stopped) {
        const { value, done } = await reader.read();
        if (done || stopped) break;
        if (!value || value.length === 0) continue;

        let bytes = value;
        if (pendingByte !== null) {
          const merged = new Uint8Array(value.length + 1);
          merged[0] = pendingByte;
          merged.set(value, 1);
          bytes = merged;
          pendingByte = null;
        }
        if (bytes.length % 2 === 1) {
          pendingByte = bytes[bytes.length - 1];
          bytes = bytes.subarray(0, bytes.length - 1);
        }
        const sampleCount = bytes.length / 2;
        if (sampleCount === 0) continue;

        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const float32 = new Float32Array(sampleCount);
        for (let i = 0; i < sampleCount; i++) {
          float32[i] = view.getInt16(i * 2, true) / 32768;
        }

        const audioBuf = ctx.createBuffer(1, sampleCount, sampleRate);
        audioBuf.copyToChannel(float32, 0);

        const src = ctx.createBufferSource();
        src.buffer = audioBuf;
        src.connect(ctx.destination);
        activeSources.add(src);
        src.onended = () => {
          activeSources.delete(src);
          if (stopped && activeSources.size === 0) {
            void ctx.close().catch(() => {});
          }
        };

        const startAt = Math.max(nextTime, ctx.currentTime + 0.01);
        src.start(startAt);
        nextTime = startAt + audioBuf.duration;
      }
    } finally {
      if (!stopped) {
        const waitMs = Math.max(0, (nextTime - ctx.currentTime) * 1000) + 150;
        window.setTimeout(() => {
          if (!stopped && activeSources.size === 0) {
            stopped = true;
            void ctx.close().catch(() => {});
          }
        }, waitMs);
      }
    }
  })().catch(() => {
    stop();
  });

  return { stop };
}
