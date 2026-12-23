import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Loader2, Mic, Square, Pencil, Send, Volume2, VolumeX, X } from 'lucide-react';
import { apiFetch, apiFetchBlob, apiFetchResponse, formatINR, todayIST } from '../lib/api.ts';
import {
  blobToBase64,
  getMicrophoneErrorMessage,
  playPcmStream,
  startVoiceRecording,
  type StreamAudioHandle,
  type VoiceRecorder,
} from '../lib/audio.ts';
import { LANGUAGE_LABELS, QUICK_PROMPTS, SPEECH_LOCALES } from '../lib/i18n.ts';
import type {
  AssistantExtractedPayload,
  AssistantMessageRecord,
  LanguageCode,
} from '../lib/types.ts';

interface AssistantViewProps {
  language: LanguageCode;
  onDataChanged: () => void;
}

const EXPENSE_CATEGORIES = [
  'Transport',
  'Electricity',
  'Rent',
  'Staff Salary',
  'Maintenance',
  'Others',
];

const INTENT_LABELS: Record<string, string> = {
  record_sale: 'Record Sale',
  add_expense: 'Add Expense',
  customer_repayment: 'Customer Repayment',
  give_credit: 'Give Customer Credit',
};

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
}

export default function AssistantView({ language, onDataChanged }: AssistantViewProps) {
  const [messages, setMessages] = useState<AssistantMessageRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [speechProvider, setSpeechProvider] = useState<'gnani_ai' | 'gemini_audio' | 'browser_web_speech'>('gemini_audio');
  const [speechProviderLabel, setSpeechProviderLabel] = useState('Built-in AI Voice (English, Kannada, Hindi)');
  const [speakReplies, setSpeakReplies] = useState(true);
  const [editingMsgId, setEditingMsgId] = useState<number | null>(null);
  const [draft, setDraft] = useState<AssistantExtractedPayload>({});
  const [actionBusyId, setActionBusyId] = useState<number | null>(null);
  const [voiceNote, setVoiceNote] = useState('');

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recorderRef = useRef<VoiceRecorder | null>(null);
  const timerRef = useRef<number | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const streamAudioRef = useRef<StreamAudioHandle | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);

  function stopSpeaking() {
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    streamAudioRef.current?.stop();
    streamAudioRef.current = null;
    audioElRef.current?.pause();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  useEffect(() => {
    if (!listening) {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setRecordingSeconds(0);
      return;
    }
    const started = Date.now();
    timerRef.current = window.setInterval(() => {
      setRecordingSeconds(Math.floor((Date.now() - started) / 1000));
    }, 250);
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [listening]);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<{ messages: AssistantMessageRecord[] }>('/api/assistant/messages'),
      apiFetch<{
        provider: 'gnani_ai' | 'gemini_audio' | 'browser_web_speech';
        label: string;
      }>('/api/assistant/speech-config'),
    ])
      .then(([hist, cfg]) => {
        if (!active) return;
        setMessages(hist.messages);
        setSpeechProvider(cfg.provider);
        setSpeechProviderLabel(cfg.label);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Could not load assistant history.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      recognitionRef.current?.stop();
      recorderRef.current?.cancel();
      stopSpeaking();
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  function speakBrowserFallback(text: string) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = SPEECH_LOCALES[language];
      utterance.rate = 0.96;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore synthesis errors if unavailable
    }
  }

  function speakText(text: string) {
    if (!speakReplies) return;
    stopSpeaking();

    if (speechProvider === 'gemini_audio') {
      const controller = new AbortController();
      ttsAbortRef.current = controller;
      void apiFetchResponse('/api/assistant/tts-stream', {
        method: 'POST',
        body: JSON.stringify({ text, language }),
        signal: controller.signal,
      })
        .then(async (res) => {
          if (controller.signal.aborted) return;
          const rate = Number(res.headers.get('X-Audio-Sample-Rate')) || 24000;
          streamAudioRef.current = await playPcmStream(res, rate);
        })
        .catch((err) => {
          if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
            return;
          }
          speakBrowserFallback(text);
        });
      return;
    }

    if (speechProvider === 'gnani_ai') {
      void apiFetchBlob('/api/assistant/tts', {
        method: 'POST',
        body: JSON.stringify({ text, language }),
      })
        .then((blob) => {
          audioElRef.current?.pause();
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          audioElRef.current = audio;
          audio.onended = () => URL.revokeObjectURL(url);
          audio.play().catch(() => {
            URL.revokeObjectURL(url);
            speakBrowserFallback(text);
          });
        })
        .catch(() => {
          speakBrowserFallback(text);
        });
      return;
    }
    speakBrowserFallback(text);
  }

  function startBrowserSpeechFallback() {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) return false;

    const rec = new SpeechRec();
    rec.lang = SPEECH_LOCALES[language];
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
      if (transcript) {
        setInput(transcript);
        setVoiceNote(
          'Heard your voice command. Please check or edit it below, then press Send.',
        );
        inputRef.current?.focus();
      }
    };
    rec.onerror = (event) => {
      setError(
        event.error === 'not-allowed'
          ? 'Microphone permission is blocked. Allow mic access in your browser address bar, or type your command below.'
          : 'Could not capture voice clearly. Please try again or type your command.',
      );
      setListening(false);
    };
    rec.onend = () => {
      setListening(false);
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
      setVoiceNote('Listening... Speak now, then tap Stop when finished.');
      return true;
    } catch {
      setListening(false);
      return false;
    }
  }

  async function startOrStopVoice() {
    setVoiceNote('');
    setError('');

    // Stop any currently playing spoken reply when the user taps the mic
    stopSpeaking();

    // 1. Stop active server-transcribed recording -> send to /api/assistant/stt
    if (listening && recorderRef.current) {
      const rec = recorderRef.current;
      recorderRef.current = null;
      setListening(false);
      setTranscribing(true);
      setVoiceNote('Understanding your voice...');
      try {
        const clip = await rec.stop();
        if (clip.blob.size < 200 || clip.durationSec < 0.3) {
          setVoiceNote('Recording was too short. Tap Speak, say your command clearly, then tap Stop.');
          return;
        }
        const audioBase64 = await blobToBase64(clip.blob);
        const res = await apiFetch<{ transcript: string; detectedLanguage: string }>(
          '/api/assistant/stt',
          {
            method: 'POST',
            body: JSON.stringify({
              audioBase64,
              mimeType: clip.mimeType,
              language,
            }),
          },
        );
        if (res.transcript && res.transcript.trim()) {
          setInput(res.transcript.trim());
          setVoiceNote(
            'Heard your voice command. Review or edit it below, then press Send.',
          );
          inputRef.current?.focus();
        } else {
          setVoiceNote('No clear speech was detected. Please try speaking closer to the mic or type your command.');
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not transcribe voice. Please try speaking again or type your command.',
        );
        setVoiceNote('');
      } finally {
        setTranscribing(false);
      }
      return;
    }

    // 2. Stop active browser Web Speech API session
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    // 3. Start recording via MediaRecorder / WAV for server AI transcription (Gemini or Gnani AI)
    if (speechProvider === 'gnani_ai' || speechProvider === 'gemini_audio') {
      try {
        const rec = await startVoiceRecording({ preferWav: speechProvider === 'gnani_ai' });
        recorderRef.current = rec;
        setListening(true);
        setVoiceNote('Recording... Speak your command clearly, then tap Stop.');
        return;
      } catch (err) {
        // Only try browser speech API if not a hard permission denial
        const msg = getMicrophoneErrorMessage(err);
        if (!/permission|blocked|no microphone/i.test(msg) && startBrowserSpeechFallback()) {
          return;
        }
        setError(msg);
        return;
      }
    }

    // 4. Fallback: browser-only Web Speech API
    if (!startBrowserSpeechFallback()) {
      setError('Voice input is not supported in this browser. Please open in Chrome/Edge or type your command.');
    }
  }

  async function sendCommand(textOverride?: string) {
    const command = (textOverride ?? input).trim();
    if (!command || sending) return;
    setError('');
    setVoiceNote('');
    setSending(true);
    if (!textOverride) setInput('');

    const tempId = -Date.now();
    const optimisticMsg: AssistantMessageRecord = {
      id: tempId,
      role: 'user',
      content: command,
      language,
      intent: 'command',
      extractedPayload: null,
      confirmationStatus: 'none',
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticMsg]);

    try {
      const res = await apiFetch<{
        userMessage: AssistantMessageRecord;
        assistantMessage: AssistantMessageRecord;
      }>('/api/assistant/command', {
        method: 'POST',
        body: JSON.stringify({ command, language }),
      });
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        res.userMessage,
        res.assistantMessage,
      ]);
      speakText(res.assistantMessage.content);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setError(err instanceof Error ? err.message : 'Assistant could not understand the command.');
      if (!textOverride) setInput(command);
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendCommand();
  }

  function beginEdit(msg: AssistantMessageRecord) {
    const p = msg.extractedPayload ?? {};
    setEditingMsgId(msg.id);
    setDraft({
      intent: p.intent,
      amount: p.amount ?? 0,
      category: p.category ?? 'Others',
      title: p.title ?? '',
      customerId: p.customerId ?? null,
      customerName: p.customerName ?? '',
      productId: p.productId ?? null,
      productName: p.productName ?? null,
      quantity: p.quantity ?? null,
      paymentMethod: p.paymentMethod ?? 'cash',
      date: p.date ?? todayIST(),
      notes: p.notes ?? '',
    });
  }

  async function confirmTransaction(msg: AssistantMessageRecord, edited: boolean) {
    const p = edited ? draft : (msg.extractedPayload ?? {});
    const intent = (p.intent || msg.intent) as
      | 'record_sale'
      | 'add_expense'
      | 'customer_repayment'
      | 'give_credit';
    const amount = Number(p.amount ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Please enter a valid amount greater than zero.');
      return;
    }

    setError('');
    setActionBusyId(msg.id);
    try {
      const res = await apiFetch<{
        updatedMessage: AssistantMessageRecord;
        replyMessage: AssistantMessageRecord;
      }>('/api/assistant/confirm', {
        method: 'POST',
        body: JSON.stringify({
          messageId: msg.id,
          intent,
          amount,
          date: p.date || todayIST(),
          category: p.category || null,
          title: p.title || null,
          customerId: p.customerId || null,
          customerName: p.customerName || null,
          productId: p.productId || null,
          productName: p.productName || null,
          quantity: p.quantity || null,
          paymentMethod: p.paymentMethod || 'cash',
          notes: p.notes || '',
          wasEdited: edited,
        }),
      });
      setEditingMsgId(null);
      setMessages((prev) => [
        ...prev.map((m) => (m.id === msg.id ? res.updatedMessage : m)),
        res.replyMessage,
      ]);
      speakText(res.replyMessage.content);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save transaction.');
    } finally {
      setActionBusyId(null);
    }
  }

  async function cancelTransaction(msg: AssistantMessageRecord) {
    setActionBusyId(msg.id);
    setError('');
    try {
      const res = await apiFetch<{ updatedMessage: AssistantMessageRecord }>('/api/assistant/cancel', {
        method: 'POST',
        body: JSON.stringify({ messageId: msg.id }),
      });
      setEditingMsgId(null);
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? res.updatedMessage : m)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel preview.');
    } finally {
      setActionBusyId(null);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 min-h-[calc(100vh-140px)]">
      {/* Main Conversational Panel */}
      <section className="lg:col-span-3 bg-white border border-[#E2E0D8] rounded-xl flex flex-col overflow-hidden h-[calc(100vh-160px)] min-h-[540px]">
        <div className="px-5 py-3.5 border-b border-[#EFECE4] flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#1E2421]">
              Dukaan Dost Assistant
            </h2>
            <p className="text-xs text-[#5A645E]">
              {LANGUAGE_LABELS[language]} · {speechProviderLabel} · Preview & Confirm before saving
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSpeakReplies((prev) => {
                if (prev) stopSpeaking();
                return !prev;
              });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#F7F6F1] border border-[#D8D5CC] rounded-lg text-[#1E2421] hover:bg-[#EFEDE6]"
          >
            {speakReplies ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{speakReplies ? 'Voice replies on' : 'Voice replies off'}</span>
          </button>
        </div>

        {/* Message feed */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-[#FBFAF7]">
          {loading ? (
            <p className="text-sm text-[#5A645E]">Loading conversation...</p>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              const payload = msg.extractedPayload;
              const isPending = msg.confirmationStatus === 'pending' && payload;
              const isEditing = editingMsgId === msg.id;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] sm:max-w-[78%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                      isUser
                        ? 'bg-[#1A3A2F] text-white'
                        : 'bg-white border border-[#E2E0D8] text-[#1E2421]'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  </div>

                  {/* Confirmation Preview Card — AI NEVER saves directly to DB */}
                  {!isUser && payload && payload.intent && (
                    <div className="mt-2 w-full max-w-[460px] bg-white border border-[#CDDAD1] rounded-xl p-4">
                      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EFECE4]">
                        <span className="text-xs font-semibold text-[#1A3A2F]">
                          Transaction Preview · {INTENT_LABELS[payload.intent] || payload.intent}
                        </span>
                        <span className="text-xs text-[#5A645E]">
                          {msg.confirmationStatus === 'pending'
                            ? 'Awaiting confirmation'
                            : msg.confirmationStatus === 'cancelled'
                              ? 'Cancelled'
                              : 'Saved'}
                        </span>
                      </div>

                      {isEditing ? (
                        <div className="mt-3 space-y-3 text-sm">
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs text-[#5A645E] mb-1">Amount (₹)</label>
                              <input
                                type="number"
                                step="0.01"
                                value={draft.amount ?? ''}
                                onChange={(e) =>
                                  setDraft((d) => ({ ...d, amount: Number(e.target.value) }))
                                }
                                className="w-full px-2.5 py-1.5 border border-[#D8D5CC] rounded-lg font-mono-num"
                              />
                            </div>
                            <div>
                              <label className="block text-xs text-[#5A645E] mb-1">Date</label>
                              <input
                                type="date"
                                value={draft.date ?? todayIST()}
                                onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value }))}
                                className="w-full px-2.5 py-1.5 border border-[#D8D5CC] rounded-lg"
                              />
                            </div>
                          </div>

                          {payload.intent === 'add_expense' && (
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="block text-xs text-[#5A645E] mb-1">Category</label>
                                <select
                                  value={draft.category ?? 'Others'}
                                  onChange={(e) =>
                                    setDraft((d) => ({ ...d, category: e.target.value }))
                                  }
                                  className="w-full px-2.5 py-1.5 border border-[#D8D5CC] rounded-lg bg-white"
                                >
                                  {EXPENSE_CATEGORIES.map((c) => (
                                    <option key={c} value={c}>
                                      {c}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-xs text-[#5A645E] mb-1">Title</label>
                                <input
                                  value={draft.title ?? ''}
                                  onChange={(e) =>
                                    setDraft((d) => ({ ...d, title: e.target.value }))
                                  }
                                  className="w-full px-2.5 py-1.5 border border-[#D8D5CC] rounded-lg"
                                />
                              </div>
                            </div>
                          )}

                          {(payload.intent === 'customer_repayment' ||
                            payload.intent === 'give_credit' ||
                            payload.intent === 'record_sale') && (
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="block text-xs text-[#5A645E] mb-1">Customer</label>
                                <input
                                  value={draft.customerName ?? ''}
                                  onChange={(e) =>
                                    setDraft((d) => ({
                                      ...d,
                                      customerName: e.target.value,
                                      customerId: null,
                                    }))
                                  }
                                  placeholder="Optional for cash"
                                  className="w-full px-2.5 py-1.5 border border-[#D8D5CC] rounded-lg"
                                />
                              </div>
                              <div>
                                <label className="block text-xs text-[#5A645E] mb-1">Payment</label>
                                <select
                                  value={draft.paymentMethod ?? 'cash'}
                                  onChange={(e) =>
                                    setDraft((d) => ({
                                      ...d,
                                      paymentMethod: e.target.value as
                                        | 'cash'
                                        | 'upi'
                                        | 'card'
                                        | 'credit',
                                    }))
                                  }
                                  className="w-full px-2.5 py-1.5 border border-[#D8D5CC] rounded-lg bg-white"
                                >
                                  <option value="cash">Cash</option>
                                  <option value="upi">UPI</option>
                                  <option value="card">Card</option>
                                  {payload.intent === 'record_sale' && (
                                    <option value="credit">Credit</option>
                                  )}
                                </select>
                              </div>
                            </div>
                          )}

                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              disabled={actionBusyId === msg.id}
                              onClick={() => confirmTransaction(msg, true)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#1A3A2F] hover:bg-[#132B23] text-white text-xs font-medium rounded-lg disabled:opacity-60"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Save changes</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingMsgId(null)}
                              className="px-3 py-1.5 text-xs font-medium text-[#5A645E] hover:text-[#1E2421]"
                            >
                              Back
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                            <div>
                              <dt className="text-[#5A645E]">Amount</dt>
                              <dd className="font-mono-num text-sm font-semibold text-[#1E2421]">
                                {formatINR(payload.amount)}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-[#5A645E]">Date</dt>
                              <dd className="font-medium text-[#1E2421]">{payload.date || todayIST()}</dd>
                            </div>
                            {payload.category && (
                              <div>
                                <dt className="text-[#5A645E]">Category</dt>
                                <dd className="font-medium text-[#1E2421]">{payload.category}</dd>
                              </div>
                            )}
                            {payload.customerName && (
                              <div>
                                <dt className="text-[#5A645E]">Customer</dt>
                                <dd className="font-medium text-[#1E2421]">
                                  {payload.customerName}
                                  {typeof payload.customerBalance === 'number'
                                    ? ` (Due ${formatINR(payload.customerBalance)})`
                                    : ''}
                                </dd>
                              </div>
                            )}
                            {payload.productName && (
                              <div>
                                <dt className="text-[#5A645E]">Product</dt>
                                <dd className="font-medium text-[#1E2421]">
                                  {payload.productName}
                                  {payload.quantity ? ` × ${payload.quantity}` : ''}
                                </dd>
                              </div>
                            )}
                            {payload.paymentMethod && (
                              <div>
                                <dt className="text-[#5A645E]">Method</dt>
                                <dd className="font-medium text-[#1E2421] uppercase">
                                  {payload.paymentMethod}
                                </dd>
                              </div>
                            )}
                          </dl>

                          {isPending && (
                            <div className="mt-3.5 pt-3 border-t border-[#EFECE4] flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={actionBusyId === msg.id}
                                onClick={() => confirmTransaction(msg, false)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#1A3A2F] hover:bg-[#132B23] text-white text-xs font-medium rounded-lg disabled:opacity-60"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Confirm & Save</span>
                              </button>
                              <button
                                type="button"
                                disabled={actionBusyId === msg.id}
                                onClick={() => beginEdit(msg)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-[#F2F0E9] border border-[#D8D5CC] text-[#1E2421] text-xs font-medium rounded-lg"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                disabled={actionBusyId === msg.id}
                                onClick={() => cancelTransaction(msg)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#5A645E] hover:text-[#991B1B]"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Cancel</span>
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex items-start">
              <div className="bg-white border border-[#E2E0D8] rounded-xl px-4 py-2.5 text-sm text-[#5A645E]">
                Understanding your command...
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input bar */}
        <div className="border-t border-[#E2E0D8] bg-white p-4">
          {error && (
            <div className="mb-3 px-3 py-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
              {error}
            </div>
          )}
          {voiceNote && (
            <div className="mb-3 px-3 py-2 rounded-lg bg-[#EBF1EC] border border-[#CDDAD1] text-xs text-[#1A3A2F]">
              {voiceNote}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <button
              type="button"
              disabled={transcribing || (sending && !listening)}
              onClick={() => void startOrStopVoice()}
              aria-label={
                transcribing
                  ? 'Processing voice recording'
                  : listening
                    ? 'Stop recording'
                    : 'Speak voice command'
              }
              title={
                transcribing
                  ? 'Processing...'
                  : listening
                    ? 'Tap to stop and convert speech to text'
                    : 'Tap to speak a command'
              }
              className={`h-11 px-3.5 rounded-lg flex items-center justify-center gap-1.5 shrink-0 transition-colors border text-sm font-medium cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                listening
                  ? 'bg-[#B91C1C] hover:bg-[#991B1B] border-[#B91C1C] text-white'
                  : transcribing
                    ? 'bg-[#EBF1EC] border-[#CDDAD1] text-[#1A3A2F]'
                    : 'bg-[#F7F6F1] border-[#D8D5CC] text-[#1A3A2F] hover:bg-[#EBF1EC]'
              }`}
            >
              {transcribing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span className="hidden sm:inline">Listening...</span>
                </>
              ) : listening ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span className="font-mono-num text-xs">
                    Stop {Math.floor(recordingSeconds / 60)}:
                    {String(recordingSeconds % 60).padStart(2, '0')}
                  </span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" />
                  <span className="hidden sm:inline">Speak</span>
                </>
              )}
            </button>

            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                language === 'kn'
                  ? 'ಟೈಪ್ ಮಾಡಿ ಅಥವಾ ಮೈಕ್ ಒತ್ತಿ...'
                  : language === 'hi'
                    ? 'लिखें या माइक दबाएं...'
                    : 'Type a command or tap Speak (e.g. "Add an expense of 300 rupees for transport")'
              }
              className="flex-1 h-11 px-4 text-sm bg-[#F7F6F1] border border-[#D8D5CC] rounded-lg focus:outline-none focus:border-[#1A3A2F] focus:bg-white"
            />

            <button
              type="submit"
              disabled={sending || transcribing || !input.trim()}
              className="h-11 px-4 bg-[#1A3A2F] hover:bg-[#132B23] text-white text-sm font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      </section>

      {/* Right Column: Example Commands & Workflow Note */}
      <aside className="space-y-4">
        <div className="bg-white border border-[#E2E0D8] rounded-xl p-4">
          <h3 className="font-display text-sm font-semibold text-[#1E2421]">Try these commands</h3>
          <p className="text-xs text-[#5A645E] mt-1">
            Tap any example to test AI understanding in {LANGUAGE_LABELS[language]}.
          </p>
          <div className="mt-3 space-y-2">
            {QUICK_PROMPTS[language].map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={sending}
                onClick={() => sendCommand(prompt)}
                className="w-full text-left px-3 py-2 text-xs text-[#1E2421] bg-[#F7F6F1] hover:bg-[#EBF1EC] border border-[#E6E3DA] rounded-lg transition-colors"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#E2E0D8] rounded-xl p-4 text-xs text-[#5A645E] leading-relaxed">
          <h3 className="font-display text-sm font-semibold text-[#1E2421] mb-1.5">
            How entries are protected
          </h3>
          <p>
            Commands are parsed on the server using Gemini and checked for missing details. No
            financial entry is ever saved until you review the preview and click{' '}
            <strong className="text-[#1E2421]">Confirm & Save</strong>.
          </p>
        </div>
      </aside>
    </div>
  );
}
