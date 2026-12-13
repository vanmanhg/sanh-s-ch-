import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

// Ephemeral CSPRNG fallback keys (held strictly in process RAM if env vars are unset — never hardcoded)
const EPHEMERAL_MASTER_KEY = crypto.randomBytes(32);
const EPHEMERAL_HMAC_KEY = crypto.randomBytes(32);

function getMasterEncryptionKey(): Buffer {
  const envKey = process.env.ENCRYPTION_MASTER_KEY?.trim();
  if (envKey && envKey.length >= 16) {
    return crypto.scryptSync(envKey, 'nongtro-aes256gcm-master-v1', 32);
  }
  return EPHEMERAL_MASTER_KEY;
}

function getStepUpHmacKey(): Buffer {
  const envSecret = process.env.SESSION_SECRET?.trim() || process.env.ENCRYPTION_MASTER_KEY?.trim();
  if (envSecret && envSecret.length >= 16) {
    return crypto.createHash('sha256').update(`stepup:${envSecret}`).digest();
  }
  return EPHEMERAL_HMAC_KEY;
}

export function isPersistentMasterKeyConfigured(): boolean {
  return Boolean(process.env.ENCRYPTION_MASTER_KEY?.trim() && process.env.ENCRYPTION_MASTER_KEY.trim().length >= 16);
}

export function encryptSensitiveValue(plaintext: string): string {
  const key = getMasterEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptSensitiveValue(envelope: string | null | undefined): string | null {
  if (!envelope || typeof envelope !== 'string') return null;
  const parts = envelope.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;

  try {
    const [, ivB64, tagB64, ctB64] = parts;
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const ciphertext = Buffer.from(ctB64, 'base64url');
    if (iv.length !== 12 || tag.length !== 16) return null;

    const decipher = crypto.createDecipheriv('aes-256-gcm', getMasterEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function generateBase32Secret(byteLength = 20): string {
  const randomBytes = crypto.randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < randomBytes.length; i++) {
    value = (value << 8) | randomBytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(base32: string): Buffer {
  const normalized = base32.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (let i = 0; i < normalized.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(normalized[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function getCurrentTotpStep(timestampMs = Date.now(), periodSec = 30): number {
  return Math.floor(timestampMs / 1000 / periodSec);
}

export function generateTotpForStep(secretBase32: string, step: number, digits = 6): string {
  const key = decodeBase32(secretBase32);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(step), 0);

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binaryCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const mod = 10 ** digits;
  return String(binaryCode % mod).padStart(digits, '0');
}

export function verifyTotpCode(
  secretBase32: string,
  submittedCode: string,
  lastUsedStep?: number | null
): { valid: boolean; matchedStep?: number; replayed?: boolean } {
  const cleanCode = String(submittedCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) {
    return { valid: false };
  }

  const submittedBuf = Buffer.from(cleanCode, 'utf8');
  const currentStep = getCurrentTotpStep();

  for (const offset of [-1, 0, 1]) {
    const candidateStep = currentStep + offset;
    if (candidateStep < 0) continue;
    const expected = generateTotpForStep(secretBase32, candidateStep);
    const expectedBuf = Buffer.from(expected, 'utf8');

    if (
      submittedBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(submittedBuf, expectedBuf)
    ) {
      if (typeof lastUsedStep === 'number' && candidateStep <= lastUsedStep) {
        return { valid: false, replayed: true };
      }
      return { valid: true, matchedStep: candidateStep };
    }
  }

  return { valid: false };
}

function normalizeRecoveryCode(code: string): string {
  return String(code || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function hashRecoveryCode(normalizedCode: string, saltHex?: string): string {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(normalizedCode, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function generateRecoveryCodes(count = 8): { plaintext: string[]; hashes: string[] } {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const plaintext: string[] = [];
  const hashes: string[] = [];

  for (let i = 0; i < count; i++) {
    const rawBytes = crypto.randomBytes(8);
    let token = '';
    for (let j = 0; j < 8; j++) {
      token += charset[rawBytes[j] % charset.length];
    }
    const formatted = `NTX-${token.slice(0, 4)}-${token.slice(4, 8)}`;
    plaintext.push(formatted);
    hashes.push(hashRecoveryCode(normalizeRecoveryCode(formatted)));
  }

  return { plaintext, hashes };
}

export function verifyAndConsumeRecoveryCode(
  submitted: string,
  storedHashes: string[]
): { valid: boolean; remainingHashes: string[] } {
  const normalized = normalizeRecoveryCode(submitted);
  if (normalized.length < 8) {
    return { valid: false, remainingHashes: storedHashes };
  }

  for (let i = 0; i < storedHashes.length; i++) {
    const entry = storedHashes[i];
    const [salt, expectedHex] = String(entry || '').split(':');
    if (!salt || !expectedHex) continue;

    const candidateHex = crypto.scryptSync(normalized, salt, 32).toString('hex');
    const a = Buffer.from(candidateHex, 'hex');
    const b = Buffer.from(expectedHex, 'hex');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      const remainingHashes = storedHashes.filter((_, idx) => idx !== i);
      return { valid: true, remainingHashes };
    }
  }

  return { valid: false, remainingHashes: storedHashes };
}

export function issueStepUpToken(
  uid: string,
  action: string,
  ttlMs = 5 * 60 * 1000
): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + ttlMs;
  const nonce = crypto.randomBytes(12).toString('base64url');
  const payloadB64 = Buffer.from(
    JSON.stringify({ uid, action, exp: expiresAt, nonce }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getStepUpHmacKey())
    .update(payloadB64)
    .digest('base64url');
  return {
    token: `${payloadB64}.${sig}`,
    expiresAt,
  };
}

export function verifyStepUpToken(
  token: string,
  expectedUid: string,
  expectedAction?: string
): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;

  const expectedSig = crypto
    .createHmac('sha256', getStepUpHmacKey())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      uid?: string;
      action?: string;
      exp?: number;
    };
    if (decoded.uid !== expectedUid) return false;
    if (typeof decoded.exp !== 'number' || decoded.exp < Date.now()) return false;
    if (expectedAction && decoded.action !== expectedAction && decoded.action !== '*') {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function maskIpHint(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const raw = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === 'string'
    ? forwarded.split(',')[0].trim()
    : req.ip || '';
  if (!raw) return 'local';
  if (raw.includes('.')) {
    const segs = raw.split('.');
    return segs.length === 4 ? `${segs[0]}.${segs[1]}.x.x` : 'ipv4';
  }
  return 'ipv6';
}

// Sliding-window rate limiter middleware
export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  message?: string;
}) {
  const hits = new Map<string, number[]>();

  // Periodic cleanup to keep memory bounded
  const cleanupInterval = setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    for (const [k, timestamps] of hits.entries()) {
      const fresh = timestamps.filter(ts => ts > cutoff);
      if (fresh.length === 0) {
        hits.delete(k);
      } else {
        hits.set(k, fresh);
      }
    }
  }, Math.max(30000, options.windowMs));
  cleanupInterval.unref?.();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const ip =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.ip) || 'unknown';
    const key = `${options.keyPrefix}:${ip}`;
    const recent = (hits.get(key) || []).filter(ts => ts > cutoff);

    if (recent.length >= options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((recent[0] + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error:
          options.message ||
          `Quá nhiều yêu cầu. Vui lòng thử lại sau ${retryAfterSec} giây.`,
        retryAfterSec,
      });
    }

    recent.push(now);
    hits.set(key, recent);
    return next();
  };
}

// Security headers compatible with AI Studio iFrame, Firebase Popup Auth, Maps, & Vite
export function applySecurityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self)');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  return next();
}
