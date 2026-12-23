import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { shops, users } from '../db/schema.ts';
import { parseCookies, verifySessionToken } from '../lib/security.ts';

export const SESSION_COOKIE_NAME = 'dd_session';

export interface AuthUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: string;
  authProvider: string;
}

export interface AuthShop {
  id: number;
  ownerUserId: number;
  shopName: string;
  category: string;
  phone: string;
  address: string;
  gstNumber: string | null;
  preferredLanguage: string;
  currency: string;
  isDemo: boolean;
}

export interface AuthRequest extends Request {
  authUser?: AuthUser;
  authShop?: AuthShop;
}

function isSameOriginRequest(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const forwardedHost = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim();
    const host = forwardedHost || req.headers.host || '';
    return originHost === host;
  } catch {
    return false;
  }
}

export async function getOrCreateFirebaseUser(uid: string, email: string, fullName: string) {
  const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  if (existing.length > 0) {
    return existing[0];
  }
  const byEmail = await db.select().from(users).where(eq(users.email, email.toLowerCase())).limit(1);
  if (byEmail.length > 0) {
    const [updated] = await db
      .update(users)
      .set({
        uid,
        fullName: byEmail[0].fullName || fullName,
        updatedAt: new Date(),
      })
      .where(eq(users.id, byEmail[0].id))
      .returning();
    return updated;
  }
  const [created] = await db
    .insert(users)
    .values({
      uid,
      email: email.toLowerCase(),
      fullName: fullName || email.split('@')[0] || 'Shop Owner',
      authProvider: 'firebase',
      role: 'owner',
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { email: email.toLowerCase(), updatedAt: new Date() },
    })
    .returning();
  return created;
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    let bearerToken = '';
    if (authHeader && authHeader.startsWith('Bearer ')) {
      bearerToken = authHeader.slice('Bearer '.length).trim();
    }

    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME] || '';

    const usedCookieOnly = !bearerToken && !!cookieToken;
    const token = bearerToken || cookieToken;

    if (!token) {
      res.status(401).json({ error: 'Please sign in to continue.' });
      return;
    }

    // CSRF protection for cookie-authenticated mutations
    if (
      usedCookieOnly &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase()) &&
      !isSameOriginRequest(req)
    ) {
      res.status(403).json({ error: 'Request origin verification failed.' });
      return;
    }

    let userRecord: typeof users.$inferSelect | undefined;

    if (token.startsWith('dd.')) {
      const payload = verifySessionToken(token);
      if (!payload) {
        res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
        return;
      }
      const rows = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1);
      userRecord = rows[0];
    } else {
      // Verify Firebase ID token cryptographically
      const decoded = await adminAuth.verifyIdToken(token);
      const email = decoded.email || `${decoded.uid}@users.dukaandost.local`;
      const name = (decoded.name as string | undefined) || email.split('@')[0] || 'Shop Owner';
      userRecord = await getOrCreateFirebaseUser(decoded.uid, email, name);
    }

    if (!userRecord || !userRecord.isActive) {
      res.status(401).json({ error: 'Account not found or inactive.' });
      return;
    }

    req.authUser = {
      id: userRecord.id,
      uid: userRecord.uid,
      email: userRecord.email,
      fullName: userRecord.fullName,
      role: userRecord.role,
      authProvider: userRecord.authProvider,
    };

    const shopRows = await db
      .select()
      .from(shops)
      .where(eq(shops.ownerUserId, userRecord.id))
      .limit(1);

    if (shopRows[0]) {
      req.authShop = {
        id: shopRows[0].id,
        ownerUserId: shopRows[0].ownerUserId,
        shopName: shopRows[0].shopName,
        category: shopRows[0].category,
        phone: shopRows[0].phone,
        address: shopRows[0].address,
        gstNumber: shopRows[0].gstNumber,
        preferredLanguage: shopRows[0].preferredLanguage,
        currency: shopRows[0].currency,
        isDemo: shopRows[0].isDemo,
      };
    }

    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Authentication failed. Please sign in again.' });
  }
}

export function requireShop(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  if (!req.authShop) {
    res.status(400).json({ error: 'Please create your shop profile first.', code: 'SHOP_REQUIRED' });
    return;
  }
  next();
}
