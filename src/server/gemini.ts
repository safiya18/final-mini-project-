import { GoogleGenAI } from '@google/genai';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { customers, expenses, products, sales, suppliers } from '../db/schema.ts';
import { daysAgoISO, todayISO, toNum } from '../lib/security.ts';

const ai = new GoogleGenAI({
  apiKey: process.env['GEMINI_API_KEY'],
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Audio transcription and TTS require v1beta (SDK 3.0+ defaults to v1).
const audioAi = new GoogleGenAI({
  apiKey: process.env['GEMINI_API_KEY'],
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const VOICE_LOCALES: Record<string, string> = {
  en: 'en-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
};

const SUPPORTED_AUDIO_MIMES = new Set([
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/ogg',
  'audio/mp3',
  'audio/mpeg',
  'audio/flac',
]);

export function isGeminiVoiceConfigured(): boolean {
  return Boolean(process.env['GEMINI_API_KEY']?.trim());
}

export function normalizeAudioMimeType(rawMime?: string): string {
  const base = (rawMime || 'audio/wav').split(';')[0]?.trim().toLowerCase() || 'audio/wav';
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  if (base === 'audio/m4a' || base === 'audio/x-m4a') return 'audio/mp4';
  if (base === 'audio/mpeg') return 'audio/mp3';
  return SUPPORTED_AUDIO_MIMES.has(base) ? base : 'audio/webm';
}

export async function transcribeWithGemini(params: {
  audioBuffer: Buffer;
  mimeType?: string;
  language: 'en' | 'kn' | 'hi';
}): Promise<{ transcript: string; detectedLanguage: string }> {
  if (!isGeminiVoiceConfigured()) {
    throw new Error('Built-in voice transcription is unavailable because GEMINI_API_KEY is not set.');
  }

  const mimeType = normalizeAudioMimeType(params.mimeType);
  const locale = VOICE_LOCALES[params.language] || 'en-IN';
  const langName =
    params.language === 'kn'
      ? 'Kannada (or Kannada-English code-mixed)'
      : params.language === 'hi'
        ? 'Hindi (or Hinglish)'
        : 'Indian English (may include Hindi/Kannada words or names)';

  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.5-transcribe',
    input: [
      {
        type: 'audio',
        data: params.audioBuffer.toString('base64'),
        mime_type: mimeType,
      },
      {
        type: 'text',
        text: `Transcribe the spoken retail shopkeeper command accurately in ${langName}. Common terms include rupees, sales, expenses, transport, electricity, rent, credit, repaid, stock, inventory, and Indian customer names. Return ONLY the verbatim transcript text with no quotes, labels, or extra commentary. If no speech is audible, return an empty string.`,
      },
    ],
    store: false,
  });

  const transcript = (interaction.output_text || '')
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();

  return {
    transcript,
    detectedLanguage: locale,
  };
}

function wrapPcmAsWav(pcm: Buffer, sampleRate = 24000): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // Linear PCM
  header.writeUInt16LE(1, 22); // Mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28); // Byte rate
  header.writeUInt16LE(2, 32); // Block align
  header.writeUInt16LE(16, 34); // Bits per sample
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function cleanSpeechText(text: string): string {
  return text.replace(/[*_#`]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function streamSpeechWithGemini(params: {
  text: string;
  language: 'en' | 'kn' | 'hi';
}): Promise<AsyncIterable<Buffer>> {
  if (!isGeminiVoiceConfigured()) {
    throw new Error('Built-in voice synthesis is unavailable because GEMINI_API_KEY is not set.');
  }

  const locale = VOICE_LOCALES[params.language] || 'en-IN';
  const cleanText = cleanSpeechText(params.text);
  if (!cleanText) {
    throw new Error('Nothing to speak.');
  }

  const stream = await audioAi.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: cleanText,
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: locale,
          voice: 'Kore',
        },
      ],
    },
    stream: true,
    store: false,
  });

  async function* chunkGenerator(): AsyncIterable<Buffer> {
    for await (const event of stream) {
      if (event.event_type === 'step.delta' && event.delta?.type === 'audio' && event.delta.data) {
        yield Buffer.from(event.delta.data, 'base64');
      }
    }
  }

  return chunkGenerator();
}

export async function synthesizeWithGemini(params: {
  text: string;
  language: 'en' | 'kn' | 'hi';
}): Promise<{ audio: Buffer; contentType: string }> {
  const chunks: Buffer[] = [];
  const iter = await streamSpeechWithGemini(params);
  for await (const chunk of iter) {
    chunks.push(chunk);
  }
  const pcm = Buffer.concat(chunks);
  if (pcm.length === 0) {
    throw new Error('Voice synthesis returned no audio.');
  }
  return {
    audio: wrapPcmAsWav(pcm, 24000),
    contentType: 'audio/wav',
  };
}

export type AssistantIntent =
  | 'record_sale'
  | 'add_expense'
  | 'customer_repayment'
  | 'give_credit'
  | 'query_sales'
  | 'query_expenses'
  | 'query_low_stock'
  | 'query_credit'
  | 'query_suppliers'
  | 'clarification_needed'
  | 'general_help';

export interface ParsedCommand {
  intent: AssistantIntent;
  assistantReply: string;
  needsConfirmation: boolean;
  missingFields: string[];
  extracted: {
    amount?: number | null;
    category?: string | null;
    title?: string | null;
    customerName?: string | null;
    customerId?: number | null;
    productName?: string | null;
    productId?: number | null;
    quantity?: number | null;
    paymentMethod?: 'cash' | 'upi' | 'card' | 'credit' | null;
    date?: string | null;
    notes?: string | null;
  };
}

export async function interpretShopCommand(params: {
  shopId: number;
  shopName: string;
  command: string;
  language: string;
}): Promise<ParsedCommand> {
  const [shopCustomers, shopProducts] = await Promise.all([
    db.select().from(customers).where(eq(customers.shopId, params.shopId)),
    db.select().from(products).where(eq(products.shopId, params.shopId)),
  ]);

  const customerSummary = shopCustomers
    .slice(0, 20)
    .map((c) => `${c.name}(id:${c.id},due:${toNum(c.currentBalance)})`)
    .join(', ');
  const productSummary = shopProducts
    .slice(0, 25)
    .map((p) => `${p.name}(id:${p.id},₹${toNum(p.sellingPrice)})`)
    .join(', ');

  const langHint =
    params.language === 'kn'
      ? 'Reply in simple Kannada.'
      : params.language === 'hi'
        ? 'Reply in simple Hindi.'
        : 'Reply in simple English.';

  const systemInstruction = `Dukaan Dost JSON command parser for Indian kirana shop "${params.shopName}". Today: ${todayISO()}.
Customers: ${customerSummary || 'none'}
Products: ${productSummary || 'none'}
Categories: Transport, Electricity, Rent, Staff Salary, Maintenance, Others.
Methods: cash, upi, card, credit.
Intents:
- record_sale (needs amount or matched product)
- add_expense (needs amount)
- customer_repayment (needs customerName & amount)
- give_credit (needs customerName & amount)
- query_sales | query_expenses | query_low_stock | query_credit | query_suppliers
- clarification_needed (if required fields missing)
- general_help
Fuzzy-match existing customer/product ids. Never invent amounts. ${langHint} Keep assistantReply <= 1 sentence.`;

  const response = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input: params.command,
    system_instruction: systemInstruction,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          intent: {
            type: 'string',
            enum: [
              'record_sale',
              'add_expense',
              'customer_repayment',
              'give_credit',
              'query_sales',
              'query_expenses',
              'query_low_stock',
              'query_credit',
              'query_suppliers',
              'clarification_needed',
              'general_help',
            ],
          },
          assistantReply: { type: 'string' },
          needsConfirmation: { type: 'boolean' },
          missingFields: {
            type: 'array',
            items: { type: 'string' },
          },
          extracted: {
            type: 'object',
            properties: {
              amount: { type: ['number', 'null'] },
              category: { type: ['string', 'null'] },
              title: { type: ['string', 'null'] },
              customerName: { type: ['string', 'null'] },
              customerId: { type: ['number', 'null'] },
              productName: { type: ['string', 'null'] },
              productId: { type: ['number', 'null'] },
              quantity: { type: ['number', 'null'] },
              paymentMethod: { type: ['string', 'null'] },
              date: { type: ['string', 'null'] },
              notes: { type: ['string', 'null'] },
            },
          },
        },
        required: ['intent', 'assistantReply', 'needsConfirmation', 'missingFields', 'extracted'],
      },
    },
  });

  const rawText = response.output_text?.trim();
  if (!rawText) {
    throw new Error('The AI assistant returned an empty response. Please try again.');
  }

  const parsed = JSON.parse(rawText) as ParsedCommand;

  // Enforce backend safety rules: write intents ALWAYS require confirmation
  const writeIntents: AssistantIntent[] = [
    'record_sale',
    'add_expense',
    'customer_repayment',
    'give_credit',
  ];
  const isWrite = writeIntents.includes(parsed.intent);

  const normalizedAmount =
    parsed.extracted?.amount && Number.isFinite(Number(parsed.extracted.amount))
      ? Math.abs(Number(parsed.extracted.amount))
      : null;

  // Backend validation: never allow a write preview without an amount (unless product + quantity calculates it)
  if (parsed.intent === 'add_expense' && (!normalizedAmount || normalizedAmount <= 0)) {
    return {
      intent: 'clarification_needed',
      assistantReply:
        params.language === 'kn'
          ? 'ದಯವಿಟ್ಟು ಖರ್ಚಿನ ಮೊತ್ತವನ್ನು ತಿಳಿಸಿ (ಉದಾ: "ಟ್ರಾನ್ಸ್‌ಪೋರ್ಟ್‌ಗೆ 300 ರೂಪಾಯಿ ಖರ್ಚು ಸೇರಿಸಿ").'
          : params.language === 'hi'
            ? 'कृपया खर्च की राशि बताएं (जैसे: "ट्रांसपोर्ट के लिए 300 रुपये खर्च जोड़ें")।'
            : 'Please tell me the expense amount. For example: "Add an expense of 300 rupees for transport."',
      needsConfirmation: false,
      missingFields: ['amount'],
      extracted: parsed.extracted ?? {},
    };
  }

  if (parsed.intent === 'record_sale' && (!normalizedAmount || normalizedAmount <= 0)) {
    const matchedProd = parsed.extracted?.productId
      ? shopProducts.find((p) => p.id === parsed.extracted.productId)
      : undefined;
    const qty = parsed.extracted?.quantity ?? 1;
    if (matchedProd) {
      parsed.extracted.amount = Math.round(toNum(matchedProd.sellingPrice) * qty * 100) / 100;
    } else {
      return {
        intent: 'clarification_needed',
        assistantReply:
          'Please tell me the sale amount. For example: "Record today\'s sales as 2,000 rupees."',
        needsConfirmation: false,
        missingFields: ['amount'],
        extracted: parsed.extracted ?? {},
      };
    }
  }

  if (
    (parsed.intent === 'customer_repayment' || parsed.intent === 'give_credit') &&
    (!normalizedAmount || !parsed.extracted?.customerName)
  ) {
    const missing: string[] = [];
    if (!parsed.extracted?.customerName) missing.push('customerName');
    if (!normalizedAmount) missing.push('amount');
    return {
      intent: 'clarification_needed',
      assistantReply: `Please include both the customer name and amount (e.g., "Ravi repaid 500 rupees").`,
      needsConfirmation: false,
      missingFields: missing,
      extracted: parsed.extracted ?? {},
    };
  }

  return {
    ...parsed,
    needsConfirmation: isWrite,
    extracted: {
      ...parsed.extracted,
      amount: parsed.extracted?.amount ?? normalizedAmount,
      date:
        parsed.extracted?.date && /^\d{4}-\d{2}-\d{2}$/.test(parsed.extracted.date)
          ? parsed.extracted.date
          : todayISO(),
      paymentMethod:
        parsed.extracted?.paymentMethod &&
        ['cash', 'upi', 'card', 'credit'].includes(parsed.extracted.paymentMethod)
          ? (parsed.extracted.paymentMethod as 'cash' | 'upi' | 'card' | 'credit')
          : 'cash',
    },
  };
}

export async function answerDatabaseQuery(
  shopId: number,
  intent: AssistantIntent,
  command: string,
  language: string,
): Promise<{ reply: string; data: Record<string, unknown> }> {
  const today = todayISO();
  const weekStart = daysAgoISO(6);
  const monthStart = today.slice(0, 7) + '-01';

  if (intent === 'query_sales') {
    const allSales = await db.select().from(sales).where(eq(sales.shopId, shopId));
    const todayTotal = allSales
      .filter((s) => s.saleDate === today)
      .reduce((sum, s) => sum + toNum(s.totalAmount), 0);
    const todayCount = allSales.filter((s) => s.saleDate === today).length;
    const weekTotal = allSales
      .filter((s) => s.saleDate >= weekStart)
      .reduce((sum, s) => sum + toNum(s.totalAmount), 0);
    const monthTotal = allSales
      .filter((s) => s.saleDate >= monthStart)
      .reduce((sum, s) => sum + toNum(s.totalAmount), 0);

    const lower = command.toLowerCase();
    let reply = '';
    if (lower.includes('week') || lower.includes('ವಾರ') || lower.includes('सप्ताह') || lower.includes('हफ्ते')) {
      reply = `Your total sales in the last 7 days are ₹${weekTotal.toLocaleString('en-IN')}. Today's sales are ₹${todayTotal.toLocaleString('en-IN')} (${todayCount} bills).`;
    } else if (lower.includes('month') || lower.includes('ತಿಂಗಳ') || lower.includes('महीन')) {
      reply = `This month's total sales are ₹${monthTotal.toLocaleString('en-IN')}. Today's sales are ₹${todayTotal.toLocaleString('en-IN')}.`;
    } else {
      reply =
        language === 'kn'
          ? `ಇಂದಿನ ಒಟ್ಟು ಮಾರಾಟ ₹${todayTotal.toLocaleString('en-IN')} (${todayCount} ಬಿಲ್‌ಗಳು). ಕಳೆದ 7 ದಿನಗಳ ಮಾರಾಟ ₹${weekTotal.toLocaleString('en-IN')}.`
          : language === 'hi'
            ? `आज की कुल बिक्री ₹${todayTotal.toLocaleString('en-IN')} (${todayCount} बिल) है। पिछले 7 दिनों की बिक्री ₹${weekTotal.toLocaleString('en-IN')} है।`
            : `Today's total sales are ₹${todayTotal.toLocaleString('en-IN')} across ${todayCount} transaction${todayCount === 1 ? '' : 's'}. Last 7 days total: ₹${weekTotal.toLocaleString('en-IN')}.`;
    }
    return { reply, data: { todayTotal, todayCount, weekTotal, monthTotal } };
  }

  if (intent === 'query_expenses') {
    const allExp = await db.select().from(expenses).where(eq(expenses.shopId, shopId));
    const todayExp = allExp
      .filter((e) => e.expenseDate === today)
      .reduce((sum, e) => sum + toNum(e.amount), 0);
    const weekExp = allExp
      .filter((e) => e.expenseDate >= weekStart)
      .reduce((sum, e) => sum + toNum(e.amount), 0);
    const monthExp = allExp
      .filter((e) => e.expenseDate >= monthStart)
      .reduce((sum, e) => sum + toNum(e.amount), 0);

    const reply =
      language === 'kn'
        ? `ಇಂದಿನ ಖರ್ಚು ₹${todayExp.toLocaleString('en-IN')}. ಕಳೆದ 7 ದಿನಗಳ ಒಟ್ಟು ಖರ್ಚು ₹${weekExp.toLocaleString('en-IN')} ಮತ್ತು ಈ ತಿಂಗಳ ಖರ್ಚು ₹${monthExp.toLocaleString('en-IN')}.`
        : language === 'hi'
          ? `आज का खर्च ₹${todayExp.toLocaleString('en-IN')} है। इस सप्ताह कुल खर्च ₹${weekExp.toLocaleString('en-IN')} और इस महीने ₹${monthExp.toLocaleString('en-IN')} है।`
          : `You spent ₹${weekExp.toLocaleString('en-IN')} in the last 7 days (Today: ₹${todayExp.toLocaleString('en-IN')}, This month: ₹${monthExp.toLocaleString('en-IN')}).`;
    return { reply, data: { todayExp, weekExp, monthExp } };
  }

  if (intent === 'query_low_stock') {
    const allProd = await db.select().from(products).where(eq(products.shopId, shopId));
    const low = allProd.filter((p) => toNum(p.stockQuantity) <= toNum(p.minStockLevel));
    if (low.length === 0) {
      return {
        reply: `All ${allProd.length} products in your inventory are above their minimum stock levels.`,
        data: { lowStock: [] },
      };
    }
    const listText = low
      .slice(0, 6)
      .map((p) => `${p.name} (${toNum(p.stockQuantity)} ${p.unit} left, min ${toNum(p.minStockLevel)})`)
      .join(', ');
    const reply =
      language === 'kn'
        ? `${low.length} ವಸ್ತುಗಳ ಸ್ಟಾಕ್ ಕಡಿಮೆಯಾಗಿದೆ: ${listText}.`
        : language === 'hi'
          ? `${low.length} सामान कम स्टॉक में हैं: ${listText}.`
          : `${low.length} product${low.length === 1 ? ' is' : 's are'} running low: ${listText}.`;
    return {
      reply,
      data: {
        lowStock: low.map((p) => ({
          id: p.id,
          name: p.name,
          stockQuantity: toNum(p.stockQuantity),
          minStockLevel: toNum(p.minStockLevel),
          unit: p.unit,
        })),
      },
    };
  }

  if (intent === 'query_credit') {
    const allCust = await db.select().from(customers).where(eq(customers.shopId, shopId));
    const pending = allCust
      .filter((c) => toNum(c.currentBalance) > 0)
      .sort((a, b) => toNum(b.currentBalance) - toNum(a.currentBalance));
    const totalPending = pending.reduce((sum, c) => sum + toNum(c.currentBalance), 0);
    if (pending.length === 0) {
      return { reply: 'No customers currently have pending credit balances.', data: { totalPending: 0, customers: [] } };
    }
    const names = pending
      .slice(0, 5)
      .map((c) => `${c.name} (₹${toNum(c.currentBalance).toLocaleString('en-IN')})`)
      .join(', ');
    return {
      reply: `Total pending customer credit is ₹${totalPending.toLocaleString('en-IN')} across ${pending.length} customer${pending.length === 1 ? '' : 's'}: ${names}.`,
      data: { totalPending, customers: pending.slice(0, 8).map((c) => ({ name: c.name, balance: toNum(c.currentBalance) })) },
    };
  }

  if (intent === 'query_suppliers') {
    const allSup = await db.select().from(suppliers).where(eq(suppliers.shopId, shopId));
    const pending = allSup.filter((s) => toNum(s.pendingBalance) > 0);
    const total = pending.reduce((sum, s) => sum + toNum(s.pendingBalance), 0);
    if (pending.length === 0) {
      return { reply: 'All supplier balances are currently settled.', data: { totalPending: 0 } };
    }
    const names = pending
      .slice(0, 5)
      .map((s) => `${s.name} (₹${toNum(s.pendingBalance).toLocaleString('en-IN')})`)
      .join(', ');
    return {
      reply: `Pending supplier payments total ₹${total.toLocaleString('en-IN')}: ${names}.`,
      data: { totalPending: total },
    };
  }

  return {
    reply:
      'Try saying "Record today\'s sales as 2,000 rupees", "Add an expense of 300 rupees for transport", "Ravi repaid 500 rupees", "Show today\'s total sales", or "Which products are running low?".',
    data: {},
  };
}
