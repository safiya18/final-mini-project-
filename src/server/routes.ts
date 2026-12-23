import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { and, desc, eq, gte, ilike, lte, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  assistantMessages,
  auditLogs,
  creditTransactions,
  customerRepayments,
  customers,
  expenses,
  inventoryMovements,
  notifications,
  paymentWebhookEvents,
  products,
  saleItems,
  sales,
  shops,
  supplierPayments,
  suppliers,
  upiPayments,
  users,
} from '../db/schema.ts';
import {
  hashPassword,
  money,
  signSessionToken,
  todayISO,
  toNum,
  verifyPassword,
  verifyWebhookHmac,
} from '../lib/security.ts';
import {
  SESSION_COOKIE_NAME,
  requireAuth,
  requireShop,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  EXPENSE_CATEGORIES,
  adjustProductStockTx,
  getBusinessReports,
  getDashboardSummary,
  processPaymentNotificationTx,
  recordCustomerCreditTx,
  recordCustomerRepaymentTx,
  recordExpenseTx,
  recordSaleTx,
  recordSupplierTransactionTx,
} from './business.ts';
import {
  answerDatabaseQuery,
  interpretShopCommand,
  isGeminiVoiceConfigured,
  streamSpeechWithGemini,
  synthesizeWithGemini,
  transcribeWithGemini,
} from './gemini.ts';
import { isGnaniConfigured, synthesizeWithGnani, transcribeWithGnani } from './gnani.ts';
import { DEMO_EMAIL, ensureDemoAccount, seedShopDemoData } from './seed.ts';

const router = Router();

function setSessionCookie(res: Response, token: string) {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 1000 * 60 * 60 * 24 * 7,
    path: '/',
  });
}

function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}

function safeError(res: Response, error: unknown, fallback = 'Something went wrong. Please try again.') {
  console.error('API Error:', error);
  if (error instanceof z.ZodError) {
    res.status(400).json({ error: error.issues[0]?.message || 'Invalid input.' });
    return;
  }
  const msg = error instanceof Error ? error.message : fallback;
  const isClientSafe =
    msg.length < 180 &&
    !/relation|column|syntax|constraint|postgres|drizzle|connect|ECONN/i.test(msg);
  res.status(400).json({ error: isClientSafe ? msg : fallback });
}

// ---------- HEALTH ----------
router.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'dukaan-dost' });
});

// ---------- AUTH ----------
const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name.').max(120),
  email: z.string().trim().email('Enter a valid email address.').max(160),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(128),
  shopName: z.string().trim().min(2, 'Enter your shop name.').max(140),
  category: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(25).optional(),
  address: z.string().trim().max(240).optional(),
  preferredLanguage: z.enum(['en', 'kn', 'hi']).optional(),
  loadSampleData: z.boolean().optional(),
});

router.post('/auth/register', async (req: Request, res: Response) => {
  try {
    const parsed = registerSchema.parse(req.body);
    const email = parsed.email.toLowerCase();

    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing.length > 0) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const created = await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({
          uid: `local:${crypto.randomUUID()}`,
          email,
          fullName: parsed.fullName,
          passwordHash: hashPassword(parsed.password),
          authProvider: 'local',
          role: 'owner',
        })
        .returning();

      const [shop] = await tx
        .insert(shops)
        .values({
          ownerUserId: user.id,
          shopName: parsed.shopName,
          category: parsed.category || 'Kirana & Grocery',
          phone: parsed.phone || '',
          address: parsed.address || '',
          preferredLanguage: parsed.preferredLanguage || 'en',
          currency: 'INR',
          isDemo: false,
        })
        .returning();

      return { user, shop };
    });

    if (parsed.loadSampleData) {
      await seedShopDemoData(created.shop.id, created.user.id);
    }

    const token = signSessionToken({
      userId: created.user.id,
      uid: created.user.uid,
      email: created.user.email,
    });
    setSessionCookie(res, token);

    res.status(201).json({
      token,
      user: {
        id: created.user.id,
        email: created.user.email,
        fullName: created.user.fullName,
        authProvider: created.user.authProvider,
      },
      shop: created.shop,
    });
  } catch (error) {
    safeError(res, error, 'Could not create account.');
  }
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
});

router.post('/auth/login', async (req: Request, res: Response) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const email = parsed.email.toLowerCase();

    if (email === DEMO_EMAIL) {
      await ensureDemoAccount();
    }

    const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
    const user = rows[0];
    if (!user || user.authProvider !== 'local' || !verifyPassword(parsed.password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const [shop] = await db.select().from(shops).where(eq(shops.ownerUserId, user.id)).limit(1);
    const token = signSessionToken({
      userId: user.id,
      uid: user.uid,
      email: user.email,
    });
    setSessionCookie(res, token);

    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        authProvider: user.authProvider,
      },
      shop: shop ?? null,
    });
  } catch (error) {
    safeError(res, error, 'Sign-in failed.');
  }
});

router.post('/auth/demo', async (_req: Request, res: Response) => {
  try {
    const { user, shop } = await ensureDemoAccount();
    const token = signSessionToken({
      userId: user.id,
      uid: user.uid,
      email: user.email,
    });
    setSessionCookie(res, token);
    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        authProvider: user.authProvider,
      },
      shop,
    });
  } catch (error) {
    safeError(res, error, 'Could not open demo shop.');
  }
});

router.post('/auth/logout', (_req: Request, res: Response) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/auth/me', requireAuth, (req: AuthRequest, res: Response) => {
  res.json({
    user: req.authUser,
    shop: req.authShop ?? null,
  });
});

// ---------- SHOP PROFILE ----------
const shopSchema = z.object({
  shopName: z.string().trim().min(2, 'Enter a shop name.').max(140),
  category: z.string().trim().max(80).default('Kirana & Grocery'),
  phone: z.string().trim().max(25).default(''),
  address: z.string().trim().max(240).default(''),
  gstNumber: z.string().trim().max(30).optional().default(''),
  preferredLanguage: z.enum(['en', 'kn', 'hi']).default('en'),
  loadSampleData: z.boolean().optional(),
});

router.get('/shop', requireAuth, (req: AuthRequest, res: Response) => {
  res.json({ shop: req.authShop ?? null });
});

router.post('/shop', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    if (req.authShop) {
      res.status(409).json({ error: 'Shop profile already exists.' });
      return;
    }
    const parsed = shopSchema.parse(req.body);
    const [created] = await db
      .insert(shops)
      .values({
        ownerUserId: req.authUser!.id,
        shopName: parsed.shopName,
        category: parsed.category,
        phone: parsed.phone,
        address: parsed.address,
        gstNumber: parsed.gstNumber || '',
        preferredLanguage: parsed.preferredLanguage,
        currency: 'INR',
        isDemo: false,
      })
      .returning();

    if (parsed.loadSampleData) {
      await seedShopDemoData(created.id, req.authUser!.id);
    }

    res.status(201).json({ shop: created });
  } catch (error) {
    safeError(res, error, 'Could not create shop profile.');
  }
});

router.put('/shop', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = shopSchema.partial().parse(req.body);
    const [updated] = await db
      .update(shops)
      .set({
        ...(parsed.shopName !== undefined ? { shopName: parsed.shopName } : {}),
        ...(parsed.category !== undefined ? { category: parsed.category } : {}),
        ...(parsed.phone !== undefined ? { phone: parsed.phone } : {}),
        ...(parsed.address !== undefined ? { address: parsed.address } : {}),
        ...(parsed.gstNumber !== undefined ? { gstNumber: parsed.gstNumber } : {}),
        ...(parsed.preferredLanguage !== undefined ? { preferredLanguage: parsed.preferredLanguage } : {}),
        updatedAt: new Date(),
      })
      .where(eq(shops.id, req.authShop!.id))
      .returning();

    await db.insert(auditLogs).values({
      shopId: req.authShop!.id,
      userId: req.authUser!.id,
      action: 'SHOP_UPDATED',
      entityType: 'shop',
      entityId: String(req.authShop!.id),
      summary: `Updated shop profile (${updated.shopName}, language: ${updated.preferredLanguage})`,
    });

    res.json({ shop: updated });
  } catch (error) {
    safeError(res, error, 'Could not update shop profile.');
  }
});

router.post('/shop/seed-demo', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const result = await seedShopDemoData(req.authShop!.id, req.authUser!.id);
    res.json(result);
  } catch (error) {
    safeError(res, error, 'Could not load sample data.');
  }
});

// ---------- ACCOUNT SECURITY ----------
router.put('/account/password', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(6, 'New password must be at least 6 characters.').max(128),
    });
    const parsed = schema.parse(req.body);
    const [user] = await db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1);
    if (!user || user.authProvider !== 'local') {
      res.status(400).json({ error: 'Password changes apply only to email/password accounts.' });
      return;
    }
    if (!verifyPassword(parsed.currentPassword, user.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    await db
      .update(users)
      .set({ passwordHash: hashPassword(parsed.newPassword), updatedAt: new Date() })
      .where(eq(users.id, user.id));
    res.json({ ok: true, message: 'Password updated successfully.' });
  } catch (error) {
    safeError(res, error, 'Could not update password.');
  }
});

// ---------- DASHBOARD ----------
router.get('/dashboard', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const summary = await getDashboardSummary(req.authShop!.id);
    res.json(summary);
  } catch (error) {
    safeError(res, error, 'Could not load dashboard summary.');
  }
});

// ---------- AI BUSINESS ASSISTANT ----------
router.get('/assistant/speech-config', requireAuth, (_req: AuthRequest, res: Response) => {
  if (isGnaniConfigured()) {
    res.json({
      provider: 'gnani_ai',
      label: 'Gnani AI Voice',
    });
    return;
  }
  if (isGeminiVoiceConfigured()) {
    res.json({
      provider: 'gemini_audio',
      label: 'Built-in AI Voice (English, Kannada, Hindi)',
    });
    return;
  }
  res.json({
    provider: 'browser_web_speech',
    label: 'Browser Speech Recognition & Synthesis',
  });
});

router.post('/assistant/stt', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const gnaniReady = isGnaniConfigured();
    const geminiReady = isGeminiVoiceConfigured();
    if (!gnaniReady && !geminiReady) {
      res.status(503).json({
        error: 'Voice transcription service is not available right now. Please type your command.',
      });
      return;
    }
    const schema = z.object({
      audioBase64: z.string().min(20, 'Recorded audio is empty.'),
      mimeType: z.string().max(80).default('audio/wav'),
      language: z.enum(['en', 'kn', 'hi']).default('en'),
    });
    const parsed = schema.parse(req.body);
    const cleanedBase64 = parsed.audioBase64.includes(',')
      ? parsed.audioBase64.split(',').pop() || ''
      : parsed.audioBase64;
    const audioBuffer = Buffer.from(cleanedBase64, 'base64');
    if (audioBuffer.length < 100) {
      res.status(400).json({ error: 'No audio was captured. Tap the mic, speak clearly for at least a second, then tap Stop.' });
      return;
    }
    if (audioBuffer.length > 4 * 1024 * 1024) {
      res.status(413).json({ error: 'Audio clip is too long. Please keep commands under 30 seconds.' });
      return;
    }

    if (gnaniReady) {
      const result = await transcribeWithGnani({
        audioBuffer,
        mimeType: parsed.mimeType,
        language: parsed.language,
      });
      res.json({ ...result, provider: 'gnani_ai' });
      return;
    }

    const result = await transcribeWithGemini({
      audioBuffer,
      mimeType: parsed.mimeType,
      language: parsed.language,
    });
    res.json({ ...result, provider: 'gemini_audio' });
  } catch (error) {
    safeError(res, error, 'Could not understand the voice recording. Please try speaking clearly again.');
  }
});

router.post('/assistant/tts', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const gnaniReady = isGnaniConfigured();
    const geminiReady = isGeminiVoiceConfigured();
    if (!gnaniReady && !geminiReady) {
      res.status(503).json({ error: 'Voice reply service is not available.' });
      return;
    }
    const schema = z.object({
      text: z.string().trim().min(1).max(600),
      language: z.enum(['en', 'kn', 'hi']).default('en'),
    });
    const parsed = schema.parse(req.body);
    const result = gnaniReady
      ? await synthesizeWithGnani(parsed)
      : await synthesizeWithGemini(parsed);
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Cache-Control', 'no-store');
    res.send(result.audio);
  } catch (error) {
    safeError(res, error, 'Could not synthesize spoken reply.');
  }
});

router.post('/assistant/tts-stream', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    if (!isGeminiVoiceConfigured()) {
      res.status(503).json({ error: 'Streaming voice service is not available.' });
      return;
    }
    const schema = z.object({
      text: z.string().trim().min(1).max(600),
      language: z.enum(['en', 'kn', 'hi']).default('en'),
    });
    const parsed = schema.parse(req.body);
    const iter = await streamSpeechWithGemini(parsed);

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('X-Audio-Sample-Rate', '24000');
    res.setHeader('Cache-Control', 'no-store');
    res.flushHeaders?.();

    let closed = false;
    req.on('close', () => {
      closed = true;
    });

    for await (const chunk of iter) {
      if (closed) break;
      res.write(chunk);
    }
    if (!closed) {
      res.end();
    }
  } catch (error) {
    if (!res.headersSent) {
      safeError(res, error, 'Could not stream spoken reply.');
    } else {
      res.end();
    }
  }
});

router.get('/assistant/messages', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(assistantMessages)
      .where(eq(assistantMessages.shopId, req.authShop!.id))
      .orderBy(assistantMessages.createdAt)
      .limit(80);
    res.json({ messages: rows });
  } catch (error) {
    safeError(res, error, 'Could not load assistant history.');
  }
});

router.post('/assistant/command', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      command: z.string().trim().min(1, 'Enter a command first.').max(600),
      language: z.enum(['en', 'kn', 'hi']).optional(),
    });
    const parsed = schema.parse(req.body);
    const language = parsed.language || req.authShop!.preferredLanguage || 'en';

    const [[userMsg], interpreted] = await Promise.all([
      db
        .insert(assistantMessages)
        .values({
          shopId: req.authShop!.id,
          userId: req.authUser!.id,
          role: 'user',
          content: parsed.command,
          language,
          intent: 'command',
          confirmationStatus: 'none',
        })
        .returning(),
      interpretShopCommand({
        shopId: req.authShop!.id,
        shopName: req.authShop!.shopName,
        command: parsed.command,
        language,
      }),
    ]);

    const queryIntents = ['query_sales', 'query_expenses', 'query_low_stock', 'query_credit', 'query_suppliers'];
    let replyText = interpreted.assistantReply;
    let payload: Record<string, unknown> | null = null;
    let confirmationStatus: 'none' | 'pending' = 'none';

    if (queryIntents.includes(interpreted.intent)) {
      const answered = await answerDatabaseQuery(
        req.authShop!.id,
        interpreted.intent,
        parsed.command,
        language,
      );
      replyText = answered.reply;
      payload = { queryData: answered.data };
    } else if (interpreted.needsConfirmation) {
      confirmationStatus = 'pending';
      // Enrich preview with matched customer balance / product price
      let customerBalance: number | null = null;
      let resolvedCustomerId = interpreted.extracted.customerId ?? null;
      let resolvedCustomerName = interpreted.extracted.customerName ?? null;
      if (resolvedCustomerId || resolvedCustomerName) {
        const shopCusts = await db
          .select()
          .from(customers)
          .where(eq(customers.shopId, req.authShop!.id));
        const match =
          (resolvedCustomerId ? shopCusts.find((c) => c.id === resolvedCustomerId) : undefined) ||
          (resolvedCustomerName
            ? shopCusts.find((c) =>
                c.name.toLowerCase().includes(resolvedCustomerName!.toLowerCase()),
              )
            : undefined);
        if (match) {
          resolvedCustomerId = match.id;
          resolvedCustomerName = match.name;
          customerBalance = toNum(match.currentBalance);
        }
      }

      payload = {
        intent: interpreted.intent,
        amount: interpreted.extracted.amount ?? 0,
        category:
          interpreted.extracted.category &&
          EXPENSE_CATEGORIES.includes(
            interpreted.extracted.category as (typeof EXPENSE_CATEGORIES)[number],
          )
            ? interpreted.extracted.category
            : interpreted.intent === 'add_expense'
              ? 'Others'
              : null,
        title: interpreted.extracted.title ?? null,
        customerId: resolvedCustomerId,
        customerName: resolvedCustomerName,
        customerBalance,
        productId: interpreted.extracted.productId ?? null,
        productName: interpreted.extracted.productName ?? null,
        quantity: interpreted.extracted.quantity ?? null,
        paymentMethod: interpreted.extracted.paymentMethod ?? 'cash',
        date: interpreted.extracted.date ?? todayISO(),
        notes: interpreted.extracted.notes ?? '',
      };
    }

    const [assistantMsg] = await db
      .insert(assistantMessages)
      .values({
        shopId: req.authShop!.id,
        userId: req.authUser!.id,
        role: 'assistant',
        content: replyText,
        language,
        intent: interpreted.intent,
        extractedPayload: payload,
        confirmationStatus,
      })
      .returning();

    res.json({
      userMessage: userMsg,
      assistantMessage: assistantMsg,
    });
  } catch (error) {
    safeError(res, error, 'The AI assistant could not process your request right now.');
  }
});

router.post('/assistant/confirm', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      messageId: z.number().int().positive(),
      intent: z.enum(['record_sale', 'add_expense', 'customer_repayment', 'give_credit']),
      amount: z.number().positive('Amount must be greater than zero.'),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      category: z.string().max(60).optional().nullable(),
      title: z.string().max(160).optional().nullable(),
      customerId: z.number().int().positive().optional().nullable(),
      customerName: z.string().max(120).optional().nullable(),
      productId: z.number().int().positive().optional().nullable(),
      productName: z.string().max(160).optional().nullable(),
      quantity: z.number().positive().optional().nullable(),
      paymentMethod: z.enum(['cash', 'upi', 'card', 'credit']).optional(),
      notes: z.string().max(240).optional().nullable(),
      wasEdited: z.boolean().optional(),
    });
    const data = schema.parse(req.body);

    const [msgRow] = await db
      .select()
      .from(assistantMessages)
      .where(
        and(
          eq(assistantMessages.id, data.messageId),
          eq(assistantMessages.shopId, req.authShop!.id),
        ),
      )
      .limit(1);

    if (!msgRow) {
      res.status(404).json({ error: 'Assistant prompt not found.' });
      return;
    }
    if (msgRow.confirmationStatus === 'confirmed' || msgRow.confirmationStatus === 'edited') {
      res.status(409).json({ error: 'This transaction was already saved.' });
      return;
    }

    let resultSummary = '';
    let savedRecord: unknown = null;

    if (data.intent === 'record_sale') {
      const items =
        data.productId && data.quantity
          ? [
              {
                productId: data.productId,
                productName: data.productName || 'Product',
                quantity: data.quantity,
                unitPrice: data.amount / data.quantity,
              },
            ]
          : undefined;
      const sale = await recordSaleTx({
        shopId: req.authShop!.id,
        userId: req.authUser!.id,
        customerId: data.customerId ?? null,
        customerName: data.customerName ?? undefined,
        saleDate: data.date,
        paymentMethod: data.paymentMethod ?? 'cash',
        source: 'ai_assistant',
        notes: data.notes || data.title || 'Recorded via Dukaan Dost Assistant',
        items,
        quickAmount: items ? undefined : data.amount,
      });
      savedRecord = sale;
      resultSummary = `Saved sale ${sale.invoiceNumber} of ₹${data.amount.toLocaleString('en-IN')} (${(data.paymentMethod ?? 'cash').toUpperCase()}).`;
    } else if (data.intent === 'add_expense') {
      const exp = await recordExpenseTx({
        shopId: req.authShop!.id,
        userId: req.authUser!.id,
        title: data.title || `${data.category || 'General'} expense`,
        category: data.category || 'Others',
        amount: data.amount,
        expenseDate: data.date,
        paymentMethod: data.paymentMethod === 'credit' ? 'cash' : data.paymentMethod ?? 'cash',
        notes: data.notes || 'Recorded via Dukaan Dost Assistant',
        source: 'ai_assistant',
      });
      savedRecord = exp;
      resultSummary = `Saved expense of ₹${data.amount.toLocaleString('en-IN')} under ${exp.category}.`;
    } else if (data.intent === 'customer_repayment' || data.intent === 'give_credit') {
      let targetCustomerId = data.customerId ?? null;
      if (!targetCustomerId && data.customerName) {
        const shopCusts = await db
          .select()
          .from(customers)
          .where(eq(customers.shopId, req.authShop!.id));
        const match = shopCusts.find((c) =>
          c.name.toLowerCase().includes(data.customerName!.toLowerCase()),
        );
        if (match) {
          targetCustomerId = match.id;
        } else if (data.intent === 'give_credit') {
          const [createdCust] = await db
            .insert(customers)
            .values({
              shopId: req.authShop!.id,
              name: data.customerName.trim(),
              currentBalance: '0.00',
            })
            .returning();
          targetCustomerId = createdCust.id;
        }
      }
      if (!targetCustomerId) {
        res.status(400).json({ error: 'Customer not found. Please add the customer first or pick an existing name.' });
        return;
      }

      if (data.intent === 'customer_repayment') {
        const rep = await recordCustomerRepaymentTx({
          shopId: req.authShop!.id,
          userId: req.authUser!.id,
          customerId: targetCustomerId,
          amount: data.amount,
          paymentMethod: data.paymentMethod === 'credit' ? 'cash' : data.paymentMethod ?? 'cash',
          repaymentDate: data.date,
          notes: data.notes || 'Repayment via Dukaan Dost Assistant',
          source: 'ai_assistant',
        });
        savedRecord = rep;
        resultSummary = `Recorded repayment of ₹${data.amount.toLocaleString('en-IN')} from ${rep.customer.name}. Remaining balance: ₹${toNum(rep.customer.currentBalance).toLocaleString('en-IN')}.`;
      } else {
        const cred = await recordCustomerCreditTx({
          shopId: req.authShop!.id,
          userId: req.authUser!.id,
          customerId: targetCustomerId,
          amount: data.amount,
          transactionDate: data.date,
          description: data.notes || 'Credit via Dukaan Dost Assistant',
          source: 'ai_assistant',
        });
        savedRecord = cred;
        resultSummary = `Recorded ₹${data.amount.toLocaleString('en-IN')} credit for ${cred.customer.name}. New balance: ₹${toNum(cred.customer.currentBalance).toLocaleString('en-IN')}.`;
      }
    }

    const status = data.wasEdited ? 'edited' : 'confirmed';
    const [updatedMsg] = await db
      .update(assistantMessages)
      .set({
        confirmationStatus: status,
        extractedPayload: {
          ...(msgRow.extractedPayload ?? {}),
          amount: data.amount,
          category: data.category ?? null,
          title: data.title ?? null,
          customerName: data.customerName ?? null,
          paymentMethod: data.paymentMethod ?? 'cash',
          date: data.date ?? todayISO(),
          savedSummary: resultSummary,
        },
      })
      .where(eq(assistantMessages.id, msgRow.id))
      .returning();

    const [confirmReply] = await db
      .insert(assistantMessages)
      .values({
        shopId: req.authShop!.id,
        userId: req.authUser!.id,
        role: 'assistant',
        content: `Confirmed and saved. ${resultSummary}`,
        language: msgRow.language,
        intent: 'saved',
        confirmationStatus: 'none',
      })
      .returning();

    res.json({
      updatedMessage: updatedMsg,
      replyMessage: confirmReply,
      savedRecord,
    });
  } catch (error) {
    safeError(res, error, 'Could not save the confirmed transaction.');
  }
});

router.post('/assistant/cancel', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({ messageId: z.number().int().positive() });
    const { messageId } = schema.parse(req.body);
    const [updated] = await db
      .update(assistantMessages)
      .set({ confirmationStatus: 'cancelled' })
      .where(
        and(eq(assistantMessages.id, messageId), eq(assistantMessages.shopId, req.authShop!.id)),
      )
      .returning();
    res.json({ updatedMessage: updated });
  } catch (error) {
    safeError(res, error, 'Could not cancel prompt.');
  }
});

// ---------- SALES ----------
router.get('/sales', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    const method = typeof req.query['method'] === 'string' ? req.query['method'].trim() : '';
    const dateFrom = typeof req.query['dateFrom'] === 'string' ? req.query['dateFrom'].trim() : '';
    const dateTo = typeof req.query['dateTo'] === 'string' ? req.query['dateTo'].trim() : '';

    const conditions = [eq(sales.shopId, req.authShop!.id)];
    if (method && ['cash', 'upi', 'card', 'credit'].includes(method)) {
      conditions.push(eq(sales.paymentMethod, method));
    }
    if (dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      conditions.push(gte(sales.saleDate, dateFrom));
    }
    if (dateTo && /^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      conditions.push(lte(sales.saleDate, dateTo));
    }
    if (q) {
      conditions.push(or(ilike(sales.invoiceNumber, `%${q}%`), ilike(sales.notes, `%${q}%`))!);
    }

    const [rows, custRows, itemRows] = await Promise.all([
      db.select().from(sales).where(and(...conditions)).orderBy(desc(sales.saleDate), desc(sales.createdAt)).limit(200),
      db.select().from(customers).where(eq(customers.shopId, req.authShop!.id)),
      db.select().from(saleItems).where(eq(saleItems.shopId, req.authShop!.id)),
    ]);

    const custMap = new Map(custRows.map((c) => [c.id, c.name]));
    const itemsBySale = new Map<number, typeof itemRows>();
    for (const item of itemRows) {
      const list = itemsBySale.get(item.saleId) ?? [];
      list.push(item);
      itemsBySale.set(item.saleId, list);
    }

    res.json({
      sales: rows.map((s) => ({
        ...s,
        subtotal: toNum(s.subtotal),
        discount: toNum(s.discount),
        totalAmount: toNum(s.totalAmount),
        customerName: s.customerId ? custMap.get(s.customerId) ?? '' : '',
        items: (itemsBySale.get(s.id) ?? []).map((i) => ({
          ...i,
          quantity: toNum(i.quantity),
          unitPrice: toNum(i.unitPrice),
          lineTotal: toNum(i.lineTotal),
        })),
      })),
    });
  } catch (error) {
    safeError(res, error, 'Could not load sales.');
  }
});

router.post('/sales', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      customerId: z.number().int().positive().optional().nullable(),
      saleDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      discount: z.number().min(0).optional(),
      paymentMethod: z.enum(['cash', 'upi', 'card', 'credit']),
      notes: z.string().max(240).optional(),
      quickAmount: z.number().positive().optional(),
      items: z
        .array(
          z.object({
            productId: z.number().int().positive().optional().nullable(),
            productName: z.string().min(1).max(160),
            quantity: z.number().positive(),
            unitPrice: z.number().min(0),
          }),
        )
        .optional(),
    });
    const parsed = schema.parse(req.body);
    const created = await recordSaleTx({
      shopId: req.authShop!.id,
      userId: req.authUser!.id,
      ...parsed,
      source: 'manual',
    });
    res.status(201).json({ sale: created });
  } catch (error) {
    safeError(res, error, 'Could not save sale.');
  }
});

router.delete('/sales/:id', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid sale ID.' });
      return;
    }
    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(sales)
        .where(and(eq(sales.id, id), eq(sales.shopId, req.authShop!.id)))
        .limit(1);
      if (!existing) throw new Error('Sale not found.');

      const items = await tx
        .select()
        .from(saleItems)
        .where(and(eq(saleItems.saleId, existing.id), eq(saleItems.shopId, req.authShop!.id)));

      for (const item of items) {
        if (item.productId) {
          const [prod] = await tx
            .select()
            .from(products)
            .where(and(eq(products.id, item.productId), eq(products.shopId, req.authShop!.id)))
            .limit(1);
          if (prod) {
            const before = toNum(prod.stockQuantity);
            const after = before + toNum(item.quantity);
            await tx
              .update(products)
              .set({ stockQuantity: money(after), updatedAt: new Date() })
              .where(eq(products.id, prod.id));
            await tx.insert(inventoryMovements).values({
              shopId: req.authShop!.id,
              productId: prod.id,
              movementType: 'return',
              quantityChange: item.quantity,
              quantityBefore: money(before),
              quantityAfter: money(after),
              referenceType: 'sale_deleted',
              referenceId: String(existing.id),
              notes: `Stock restored after removing ${existing.invoiceNumber}`,
            });
          }
        }
      }

      if (existing.paymentMethod === 'credit' && existing.customerId) {
        const [cust] = await tx
          .select()
          .from(customers)
          .where(and(eq(customers.id, existing.customerId), eq(customers.shopId, req.authShop!.id)))
          .limit(1);
        if (cust) {
          const nextBal = Math.max(0, toNum(cust.currentBalance) - toNum(existing.totalAmount));
          await tx
            .update(customers)
            .set({ currentBalance: money(nextBal), updatedAt: new Date() })
            .where(eq(customers.id, cust.id));
        }
      }

      await tx.delete(sales).where(and(eq(sales.id, id), eq(sales.shopId, req.authShop!.id)));
      await tx.insert(auditLogs).values({
        shopId: req.authShop!.id,
        userId: req.authUser!.id,
        action: 'SALE_DELETED',
        entityType: 'sale',
        entityId: String(id),
        summary: `Deleted sale ${existing.invoiceNumber} (₹${toNum(existing.totalAmount).toFixed(2)}) and restored stock`,
      });
    });

    res.json({ ok: true });
  } catch (error) {
    safeError(res, error, 'Could not delete sale.');
  }
});

// ---------- EXPENSES ----------
router.get('/expenses', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    const category = typeof req.query['category'] === 'string' ? req.query['category'].trim() : '';
    const dateFrom = typeof req.query['dateFrom'] === 'string' ? req.query['dateFrom'].trim() : '';
    const dateTo = typeof req.query['dateTo'] === 'string' ? req.query['dateTo'].trim() : '';

    const conditions = [eq(expenses.shopId, req.authShop!.id)];
    if (category && category !== 'all') {
      conditions.push(eq(expenses.category, category));
    }
    if (dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      conditions.push(gte(expenses.expenseDate, dateFrom));
    }
    if (dateTo && /^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      conditions.push(lte(expenses.expenseDate, dateTo));
    }
    if (q) {
      conditions.push(or(ilike(expenses.title, `%${q}%`), ilike(expenses.notes, `%${q}%`))!);
    }

    const [filteredRows, allShopExp] = await Promise.all([
      db
        .select()
        .from(expenses)
        .where(and(...conditions))
        .orderBy(desc(expenses.expenseDate), desc(expenses.createdAt))
        .limit(200),
      db.select().from(expenses).where(eq(expenses.shopId, req.authShop!.id)),
    ]);

    const today = todayISO();
    const monthStart = today.slice(0, 7) + '-01';
    const dailyTotal = allShopExp
      .filter((e) => e.expenseDate === today)
      .reduce((sum, e) => sum + toNum(e.amount), 0);
    const monthlyTotal = allShopExp
      .filter((e) => e.expenseDate >= monthStart)
      .reduce((sum, e) => sum + toNum(e.amount), 0);

    res.json({
      expenses: filteredRows.map((e) => ({ ...e, amount: toNum(e.amount) })),
      summary: {
        dailyTotal: Math.round(dailyTotal * 100) / 100,
        monthlyTotal: Math.round(monthlyTotal * 100) / 100,
        filteredTotal:
          Math.round(filteredRows.reduce((sum, e) => sum + toNum(e.amount), 0) * 100) / 100,
      },
    });
  } catch (error) {
    safeError(res, error, 'Could not load expenses.');
  }
});

router.post('/expenses', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      title: z.string().trim().min(1, 'Enter an expense title.').max(160),
      category: z.enum(EXPENSE_CATEGORIES),
      amount: z.number().positive('Amount must be greater than zero.'),
      expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      paymentMethod: z.enum(['cash', 'upi', 'card', 'bank_transfer']).optional(),
      notes: z.string().max(240).optional(),
    });
    const parsed = schema.parse(req.body);
    const created = await recordExpenseTx({
      shopId: req.authShop!.id,
      userId: req.authUser!.id,
      ...parsed,
      source: 'manual',
    });
    res.status(201).json({ expense: { ...created, amount: toNum(created.amount) } });
  } catch (error) {
    safeError(res, error, 'Could not save expense.');
  }
});

router.delete('/expenses/:id', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid expense ID.' });
      return;
    }
    const [deleted] = await db
      .delete(expenses)
      .where(and(eq(expenses.id, id), eq(expenses.shopId, req.authShop!.id)))
      .returning();
    if (!deleted) {
      res.status(404).json({ error: 'Expense not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    safeError(res, error, 'Could not delete expense.');
  }
});

// ---------- CUSTOMERS & CREDIT ----------
router.get('/customers', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    const conditions = [eq(customers.shopId, req.authShop!.id)];
    if (q) {
      conditions.push(or(ilike(customers.name, `%${q}%`), ilike(customers.phone, `%${q}%`))!);
    }
    const rows = await db
      .select()
      .from(customers)
      .where(and(...conditions))
      .orderBy(desc(customers.currentBalance), customers.name);

    res.json({
      customers: rows.map((c) => ({
        ...c,
        creditLimit: toNum(c.creditLimit),
        currentBalance: toNum(c.currentBalance),
      })),
    });
  } catch (error) {
    safeError(res, error, 'Could not load customers.');
  }
});

router.post('/customers', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2, 'Enter customer name.').max(120),
      phone: z.string().trim().max(25).default(''),
      address: z.string().trim().max(200).default(''),
      creditLimit: z.number().min(0).default(10000),
      openingBalance: z.number().min(0).default(0),
    });
    const parsed = schema.parse(req.body);
    const created = await db.transaction(async (tx) => {
      const [cust] = await tx
        .insert(customers)
        .values({
          shopId: req.authShop!.id,
          name: parsed.name,
          phone: parsed.phone,
          address: parsed.address,
          creditLimit: money(parsed.creditLimit),
          currentBalance: money(parsed.openingBalance),
        })
        .returning();
      if (parsed.openingBalance > 0) {
        await tx.insert(creditTransactions).values({
          shopId: req.authShop!.id,
          customerId: cust.id,
          transactionType: 'credit_given',
          amount: money(parsed.openingBalance),
          balanceAfter: money(parsed.openingBalance),
          description: 'Opening credit balance',
          transactionDate: todayISO(),
          source: 'manual',
        });
      }
      return cust;
    });
    res.status(201).json({
      customer: {
        ...created,
        creditLimit: toNum(created.creditLimit),
        currentBalance: toNum(created.currentBalance),
      },
    });
  } catch (error) {
    safeError(res, error, 'Could not add customer.');
  }
});

router.get('/customers/:id/ledger', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid customer ID.' });
      return;
    }
    const [cust] = await db
      .select()
      .from(customers)
      .where(and(eq(customers.id, id), eq(customers.shopId, req.authShop!.id)))
      .limit(1);
    if (!cust) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    const txRows = await db
      .select()
      .from(creditTransactions)
      .where(
        and(eq(creditTransactions.customerId, id), eq(creditTransactions.shopId, req.authShop!.id)),
      )
      .orderBy(desc(creditTransactions.transactionDate), desc(creditTransactions.createdAt));

    res.json({
      customer: {
        ...cust,
        creditLimit: toNum(cust.creditLimit),
        currentBalance: toNum(cust.currentBalance),
      },
      transactions: txRows.map((t) => ({
        ...t,
        amount: toNum(t.amount),
        balanceAfter: toNum(t.balanceAfter),
      })),
    });
  } catch (error) {
    safeError(res, error, 'Could not load customer ledger.');
  }
});

router.post('/customers/:id/credit', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    const schema = z.object({
      amount: z.number().positive(),
      description: z.string().max(200).optional(),
      transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    });
    const parsed = schema.parse(req.body);
    const result = await recordCustomerCreditTx({
      shopId: req.authShop!.id,
      userId: req.authUser!.id,
      customerId: id,
      ...parsed,
    });
    res.status(201).json({
      customer: { ...result.customer, currentBalance: toNum(result.customer.currentBalance) },
      transaction: { ...result.transaction, amount: toNum(result.transaction.amount) },
    });
  } catch (error) {
    safeError(res, error, 'Could not record credit.');
  }
});

router.post('/customers/:id/repayment', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    const schema = z.object({
      amount: z.number().positive(),
      paymentMethod: z.enum(['cash', 'upi', 'card']).default('cash'),
      repaymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      referenceNo: z.string().max(80).optional(),
      notes: z.string().max(200).optional(),
    });
    const parsed = schema.parse(req.body);
    const result = await recordCustomerRepaymentTx({
      shopId: req.authShop!.id,
      userId: req.authUser!.id,
      customerId: id,
      ...parsed,
    });
    res.status(201).json({
      customer: { ...result.customer, currentBalance: toNum(result.customer.currentBalance) },
      repayment: { ...result.repayment, amount: toNum(result.repayment.amount) },
    });
  } catch (error) {
    safeError(res, error, 'Could not record repayment.');
  }
});

// ---------- INVENTORY / PRODUCTS ----------
router.get('/products', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    const category = typeof req.query['category'] === 'string' ? req.query['category'].trim() : '';
    const lowOnly = req.query['lowStock'] === 'true';

    const conditions = [eq(products.shopId, req.authShop!.id)];
    if (category && category !== 'all') {
      conditions.push(eq(products.category, category));
    }
    if (q) {
      conditions.push(or(ilike(products.name, `%${q}%`), ilike(products.sku, `%${q}%`))!);
    }

    const rows = await db
      .select()
      .from(products)
      .where(and(...conditions))
      .orderBy(products.name);

    const formatted = rows
      .map((p) => ({
        ...p,
        purchasePrice: toNum(p.purchasePrice),
        sellingPrice: toNum(p.sellingPrice),
        stockQuantity: toNum(p.stockQuantity),
        minStockLevel: toNum(p.minStockLevel),
        isLowStock: toNum(p.stockQuantity) <= toNum(p.minStockLevel),
      }))
      .filter((p) => (lowOnly ? p.isLowStock : true));

    res.json({ products: formatted });
  } catch (error) {
    safeError(res, error, 'Could not load products.');
  }
});

router.post('/products', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(1, 'Enter product name.').max(140),
      sku: z.string().trim().max(50).default(''),
      category: z.string().trim().max(80).default('Groceries'),
      unit: z.string().trim().max(24).default('pcs'),
      purchasePrice: z.number().min(0),
      sellingPrice: z.number().min(0),
      stockQuantity: z.number().min(0),
      minStockLevel: z.number().min(0).default(5),
    });
    const parsed = schema.parse(req.body);
    const created = await db.transaction(async (tx) => {
      const [prod] = await tx
        .insert(products)
        .values({
          shopId: req.authShop!.id,
          name: parsed.name,
          sku: parsed.sku,
          category: parsed.category,
          unit: parsed.unit,
          purchasePrice: money(parsed.purchasePrice),
          sellingPrice: money(parsed.sellingPrice),
          stockQuantity: money(parsed.stockQuantity),
          minStockLevel: money(parsed.minStockLevel),
        })
        .returning();
      if (parsed.stockQuantity > 0) {
        await tx.insert(inventoryMovements).values({
          shopId: req.authShop!.id,
          productId: prod.id,
          movementType: 'purchase',
          quantityChange: money(parsed.stockQuantity),
          quantityBefore: '0.00',
          quantityAfter: money(parsed.stockQuantity),
          unitCost: money(parsed.purchasePrice),
          referenceType: 'opening_stock',
          notes: 'Initial stock on product creation',
        });
      }
      return prod;
    });
    res.status(201).json({
      product: {
        ...created,
        purchasePrice: toNum(created.purchasePrice),
        sellingPrice: toNum(created.sellingPrice),
        stockQuantity: toNum(created.stockQuantity),
        minStockLevel: toNum(created.minStockLevel),
        isLowStock: toNum(created.stockQuantity) <= toNum(created.minStockLevel),
      },
    });
  } catch (error) {
    safeError(res, error, 'Could not add product.');
  }
});

router.put('/products/:id', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    const schema = z.object({
      name: z.string().trim().min(1).max(140).optional(),
      category: z.string().trim().max(80).optional(),
      unit: z.string().trim().max(24).optional(),
      purchasePrice: z.number().min(0).optional(),
      sellingPrice: z.number().min(0).optional(),
      minStockLevel: z.number().min(0).optional(),
    });
    const parsed = schema.parse(req.body);
    const [updated] = await db
      .update(products)
      .set({
        ...(parsed.name !== undefined ? { name: parsed.name } : {}),
        ...(parsed.category !== undefined ? { category: parsed.category } : {}),
        ...(parsed.unit !== undefined ? { unit: parsed.unit } : {}),
        ...(parsed.purchasePrice !== undefined ? { purchasePrice: money(parsed.purchasePrice) } : {}),
        ...(parsed.sellingPrice !== undefined ? { sellingPrice: money(parsed.sellingPrice) } : {}),
        ...(parsed.minStockLevel !== undefined ? { minStockLevel: money(parsed.minStockLevel) } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(products.id, id), eq(products.shopId, req.authShop!.id)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json({
      product: {
        ...updated,
        purchasePrice: toNum(updated.purchasePrice),
        sellingPrice: toNum(updated.sellingPrice),
        stockQuantity: toNum(updated.stockQuantity),
        minStockLevel: toNum(updated.minStockLevel),
        isLowStock: toNum(updated.stockQuantity) <= toNum(updated.minStockLevel),
      },
    });
  } catch (error) {
    safeError(res, error, 'Could not update product.');
  }
});

router.post('/products/:id/stock', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    const schema = z.object({
      movementType: z.enum(['purchase', 'adjustment', 'return']),
      quantityChange: z.number().refine((v) => v !== 0, 'Quantity cannot be zero.'),
      unitCost: z.number().min(0).optional(),
      notes: z.string().max(200).optional(),
    });
    const parsed = schema.parse(req.body);
    const result = await adjustProductStockTx({
      shopId: req.authShop!.id,
      userId: req.authUser!.id,
      productId: id,
      ...parsed,
    });
    res.json({
      product: {
        ...result.product,
        stockQuantity: toNum(result.product.stockQuantity),
        minStockLevel: toNum(result.product.minStockLevel),
        isLowStock: toNum(result.product.stockQuantity) <= toNum(result.product.minStockLevel),
      },
      movement: result.movement,
    });
  } catch (error) {
    safeError(res, error, 'Could not update stock.');
  }
});

router.get('/products/:id/movements', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    const rows = await db
      .select()
      .from(inventoryMovements)
      .where(and(eq(inventoryMovements.productId, id), eq(inventoryMovements.shopId, req.authShop!.id)))
      .orderBy(desc(inventoryMovements.createdAt))
      .limit(50);
    res.json({
      movements: rows.map((m) => ({
        ...m,
        quantityChange: toNum(m.quantityChange),
        quantityBefore: toNum(m.quantityBefore),
        quantityAfter: toNum(m.quantityAfter),
      })),
    });
  } catch (error) {
    safeError(res, error, 'Could not load stock movements.');
  }
});

// ---------- SUPPLIERS ----------
router.get('/suppliers', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    const conditions = [eq(suppliers.shopId, req.authShop!.id)];
    if (q) {
      conditions.push(or(ilike(suppliers.name, `%${q}%`), ilike(suppliers.contactPerson, `%${q}%`))!);
    }
    const rows = await db
      .select()
      .from(suppliers)
      .where(and(...conditions))
      .orderBy(desc(suppliers.pendingBalance), suppliers.name);

    res.json({
      suppliers: rows.map((s) => ({
        ...s,
        totalPurchased: toNum(s.totalPurchased),
        totalPaid: toNum(s.totalPaid),
        pendingBalance: toNum(s.pendingBalance),
      })),
    });
  } catch (error) {
    safeError(res, error, 'Could not load suppliers.');
  }
});

router.post('/suppliers', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(140),
      contactPerson: z.string().trim().max(100).default(''),
      phone: z.string().trim().max(25).default(''),
      email: z.string().trim().max(120).default(''),
      address: z.string().trim().max(220).default(''),
      category: z.string().trim().max(80).default('Wholesale FMCG'),
      openingBalance: z.number().min(0).default(0),
    });
    const parsed = schema.parse(req.body);
    const created = await db.transaction(async (tx) => {
      const [sup] = await tx
        .insert(suppliers)
        .values({
          shopId: req.authShop!.id,
          name: parsed.name,
          contactPerson: parsed.contactPerson,
          phone: parsed.phone,
          email: parsed.email,
          address: parsed.address,
          category: parsed.category,
          totalPurchased: money(parsed.openingBalance),
          totalPaid: '0.00',
          pendingBalance: money(parsed.openingBalance),
        })
        .returning();
      if (parsed.openingBalance > 0) {
        await tx.insert(supplierPayments).values({
          shopId: req.authShop!.id,
          supplierId: sup.id,
          entryType: 'purchase',
          amount: money(parsed.openingBalance),
          paymentMethod: 'credit',
          paymentDate: todayISO(),
          notes: 'Opening pending balance',
          balanceAfter: money(parsed.openingBalance),
        });
      }
      return sup;
    });
    res.status(201).json({
      supplier: {
        ...created,
        totalPurchased: toNum(created.totalPurchased),
        totalPaid: toNum(created.totalPaid),
        pendingBalance: toNum(created.pendingBalance),
      },
    });
  } catch (error) {
    safeError(res, error, 'Could not add supplier.');
  }
});

router.get('/suppliers/:id/transactions', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    const [sup] = await db
      .select()
      .from(suppliers)
      .where(and(eq(suppliers.id, id), eq(suppliers.shopId, req.authShop!.id)))
      .limit(1);
    if (!sup) {
      res.status(404).json({ error: 'Supplier not found.' });
      return;
    }
    const rows = await db
      .select()
      .from(supplierPayments)
      .where(and(eq(supplierPayments.supplierId, id), eq(supplierPayments.shopId, req.authShop!.id)))
      .orderBy(desc(supplierPayments.paymentDate), desc(supplierPayments.createdAt));

    res.json({
      supplier: {
        ...sup,
        totalPurchased: toNum(sup.totalPurchased),
        totalPaid: toNum(sup.totalPaid),
        pendingBalance: toNum(sup.pendingBalance),
      },
      transactions: rows.map((r) => ({
        ...r,
        amount: toNum(r.amount),
        balanceAfter: toNum(r.balanceAfter),
      })),
    });
  } catch (error) {
    safeError(res, error, 'Could not load supplier transactions.');
  }
});

router.post('/suppliers/:id/transactions', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    const schema = z.object({
      entryType: z.enum(['purchase', 'payment']),
      amount: z.number().positive(),
      paymentMethod: z.enum(['cash', 'upi', 'bank_transfer', 'cheque', 'credit']).optional(),
      paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      referenceNo: z.string().max(80).optional(),
      notes: z.string().max(200).optional(),
    });
    const parsed = schema.parse(req.body);
    const result = await recordSupplierTransactionTx({
      shopId: req.authShop!.id,
      userId: req.authUser!.id,
      supplierId: id,
      ...parsed,
    });
    res.status(201).json({
      supplier: {
        ...result.supplier,
        totalPurchased: toNum(result.supplier.totalPurchased),
        totalPaid: toNum(result.supplier.totalPaid),
        pendingBalance: toNum(result.supplier.pendingBalance),
      },
      transaction: { ...result.transaction, amount: toNum(result.transaction.amount) },
    });
  } catch (error) {
    safeError(res, error, 'Could not record supplier transaction.');
  }
});

// ---------- SMART PAYMENT SYNC ----------
router.get('/payments', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const liveConfigured = Boolean(process.env['PAYTM_MERCHANT_ID'] && process.env['PAYTM_WEBHOOK_SECRET']);
    const [paymentRows, eventRows] = await Promise.all([
      db
        .select()
        .from(upiPayments)
        .where(eq(upiPayments.shopId, req.authShop!.id))
        .orderBy(desc(upiPayments.receivedAt))
        .limit(100),
      db
        .select()
        .from(paymentWebhookEvents)
        .where(eq(paymentWebhookEvents.shopId, req.authShop!.id))
        .orderBy(desc(paymentWebhookEvents.receivedAt))
        .limit(100),
    ]);

    res.json({
      mode: liveConfigured ? 'live' : 'demo',
      liveCredentialsConfigured: liveConfigured,
      payments: paymentRows.map((p) => ({ ...p, amount: toNum(p.amount) })),
      webhookEvents: eventRows,
    });
  } catch (error) {
    safeError(res, error, 'Could not load payment sync records.');
  }
});

// Real authorized merchant webhook endpoint (verifies HMAC-SHA256 signature & rejects duplicates)
router.post('/payments/webhook', async (req: Request & { rawBody?: string }, res: Response) => {
  try {
    const secret = process.env['PAYTM_WEBHOOK_SECRET']?.trim();
    if (!secret) {
      res.status(503).json({
        error: 'Live merchant webhook secret is not configured. Use DEMO mode for simulation.',
      });
      return;
    }

    const signature = String(req.headers['x-webhook-signature'] || req.headers['x-paytm-signature'] || '');
    const rawBody = req.rawBody || JSON.stringify(req.body ?? {});
    const signatureValid = verifyWebhookHmac(rawBody, signature, secret);

    const schema = z.object({
      shopId: z.number().int().positive(),
      eventId: z.string().min(4).max(120),
      txnId: z.string().min(4).max(120),
      orderId: z.string().max(120).optional(),
      payerName: z.string().max(120).optional(),
      payerVpa: z.string().max(120).optional(),
      amount: z.number().positive(),
      status: z.enum(['success', 'pending', 'failed']),
      provider: z.string().max(60).default('paytm_merchant'),
    });
    const payload = schema.parse(req.body);

    const outcome = await processPaymentNotificationTx({
      shopId: payload.shopId,
      eventId: payload.eventId,
      externalTxnId: payload.txnId,
      orderId: payload.orderId,
      payerName: payload.payerName,
      payerVpa: payload.payerVpa,
      amount: payload.amount,
      status: payload.status,
      provider: payload.provider,
      mode: 'live',
      signatureValid,
      payloadSummary: `${payload.provider} ₹${payload.amount.toFixed(2)} ${payload.status.toUpperCase()} (${payload.txnId})`,
    });

    if (outcome.outcome === 'rejected') {
      res.status(401).json(outcome);
      return;
    }
    res.json(outcome);
  } catch (error) {
    safeError(res, error, 'Webhook processing failed.');
  }
});

// Clearly labelled DEMO simulation endpoint (runs through the exact same idempotency pipeline)
router.post('/payments/demo-simulate', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      payerName: z.string().trim().min(1).max(120).default('Demo Customer'),
      payerVpa: z.string().trim().max(120).default('customer@ybl'),
      amount: z.number().positive('Amount must be greater than zero.'),
      status: z.enum(['success', 'pending', 'failed']).default('success'),
      externalTxnId: z.string().trim().max(120).optional(),
    });
    const parsed = schema.parse(req.body);
    const txnId =
      parsed.externalTxnId && parsed.externalTxnId.length >= 4
        ? parsed.externalTxnId
        : `DEMO-TXN-${req.authShop!.id}-${Date.now().toString().slice(-6)}`;
    const eventId = `DEMO-EVT-${req.authShop!.id}-${txnId}`;

    const result = await processPaymentNotificationTx({
      shopId: req.authShop!.id,
      userId: req.authUser!.id,
      eventId,
      externalTxnId: txnId,
      orderId: `DEMO-ORD-${txnId.slice(-6)}`,
      payerName: parsed.payerName,
      payerVpa: parsed.payerVpa,
      amount: parsed.amount,
      status: parsed.status,
      provider: 'paytm_merchant_demo',
      mode: 'demo',
      signatureValid: true,
      payloadSummary: `[DEMO] ₹${parsed.amount.toFixed(2)} ${parsed.status.toUpperCase()} from ${parsed.payerName}`,
    });

    res.status(201).json(result);
  } catch (error) {
    safeError(res, error, 'Could not simulate demo payment.');
  }
});

// ---------- REPORTS ----------
router.get('/reports', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const rangeDays = Number(req.query['rangeDays'] ?? 30);
    const reports = await getBusinessReports(
      req.authShop!.id,
      Number.isFinite(rangeDays) ? rangeDays : 30,
    );
    res.json(reports);
  } catch (error) {
    safeError(res, error, 'Could not generate reports.');
  }
});

// ---------- NOTIFICATIONS ----------
router.get('/notifications', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.shopId, req.authShop!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(80);
    res.json({ notifications: rows });
  } catch (error) {
    safeError(res, error, 'Could not load notifications.');
  }
});

router.post('/notifications/:id/read', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.shopId, req.authShop!.id)));
    res.json({ ok: true });
  } catch (error) {
    safeError(res, error, 'Could not update notification.');
  }
});

router.post('/notifications/read-all', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.shopId, req.authShop!.id));
    res.json({ ok: true });
  } catch (error) {
    safeError(res, error, 'Could not mark notifications as read.');
  }
});

// ---------- AUDIT LOGS ----------
router.get('/audit-logs', requireAuth, requireShop, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.shopId, req.authShop!.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(50);
    res.json({ logs: rows });
  } catch (error) {
    safeError(res, error, 'Could not load audit history.');
  }
});

export default router;
