const DEFAULT_BASE_URL = 'https://api.vachana.ai';

const LANG_TO_LOCALE: Record<string, string> = {
  en: 'en-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
};

const LANG_TO_VOICE: Record<string, string> = {
  en: 'Shivani',
  kn: 'Lakshmi',
  hi: 'Shivani',
};

function getGnaniConfig() {
  const apiKey = process.env['GNANI_API_KEY']?.trim() || '';
  const baseUrl = (process.env['GNANI_API_BASE_URL']?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '');
  return { apiKey, baseUrl };
}

export function isGnaniConfigured(): boolean {
  return Boolean(getGnaniConfig().apiKey);
}

export async function transcribeWithGnani(params: {
  audioBuffer: Buffer;
  mimeType: string;
  language: string;
}): Promise<{ transcript: string; detectedLanguage: string }> {
  const { apiKey, baseUrl } = getGnaniConfig();
  if (!apiKey) {
    throw new Error('Gnani AI API key is not configured on the server.');
  }

  const locale = LANG_TO_LOCALE[params.language] || 'indic-auto';
  const ext = params.mimeType.includes('ogg')
    ? 'ogg'
    : params.mimeType.includes('mp3') || params.mimeType.includes('mpeg')
      ? 'mp3'
      : params.mimeType.includes('m4a') || params.mimeType.includes('mp4')
        ? 'm4a'
        : 'wav';

  const form = new FormData();
  const blob = new Blob([new Uint8Array(params.audioBuffer)], {
    type: params.mimeType || 'audio/wav',
  });
  form.append('audio_file', blob, `command.${ext}`);
  form.append('model', 'prisma-v3.0');
  form.append('language_code', locale);
  form.append('output_style', 'transcribe');
  form.append('key_terms', 'UPI,rupees,cash,credit,expense,transport,sales,stock,repaid,dal,rice,atta,sugar');
  form.append('topic', 'Small Indian retail kirana shop bookkeeping');

  const response = await fetch(`${baseUrl}/stt/v3`, {
    method: 'POST',
    headers: {
      'X-API-Key-ID': apiKey,
    },
    body: form,
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    console.error('Gnani STT error:', response.status, errText.slice(0, 300));
    throw new Error(
      response.status === 401 || response.status === 403
        ? 'Gnani AI rejected the API key. Check GNANI_API_KEY in Settings > Secrets.'
        : 'Gnani AI speech transcription failed. Please try again or type your command.',
    );
  }

  const data = (await response.json()) as {
    transcript?: string;
    detected_language_code?: string;
  };
  return {
    transcript: (data.transcript || '').trim(),
    detectedLanguage: data.detected_language_code || locale,
  };
}

export async function synthesizeWithGnani(params: {
  text: string;
  language: string;
}): Promise<{ audio: Buffer; contentType: string }> {
  const { apiKey, baseUrl } = getGnaniConfig();
  if (!apiKey) {
    throw new Error('Gnani AI API key is not configured on the server.');
  }

  const locale = LANG_TO_LOCALE[params.language] || 'en-IN';
  const voice = LANG_TO_VOICE[params.language] || 'Shivani';
  const cleanText = params.text.replace(/\s+/g, ' ').trim().slice(0, 600);

  const response = await fetch(`${baseUrl}/api/v1/tts/inference`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key-ID': apiKey,
    },
    body: JSON.stringify({
      text: cleanText,
      voice,
      model: 'timbre-v3.0',
      language: locale,
      audio_config: {
        sample_rate: 24000,
        encoding: 'linear_pcm',
        container: 'wav',
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    console.error('Gnani TTS error:', response.status, errText.slice(0, 300));
    throw new Error('Gnani AI voice synthesis is temporarily unavailable.');
  }

  const arr = await response.arrayBuffer();
  return {
    audio: Buffer.from(arr),
    contentType: response.headers.get('content-type') || 'audio/wav',
  };
}
