// Client-side AES-256-GCM Encrypted Storage Vault (Web Crypto API + IndexedDB Non-Extractable CryptoKey)

const VAULT_DB_NAME = 'nongtro_secure_keystore';
const VAULT_STORE_NAME = 'keys';
const VAULT_KEY_ID = 'device_aes256_gcm_key';
const VAULT_META_STORAGE_KEY = 'nongtro_vault_meta';
export const VAULTED_STORAGE_KEYS = ['nongtro_orders', 'nongtro_txs', 'nongtro_loc'] as const;

export interface EncryptedEnvelope {
  __v: 1;
  alg: 'AES-256-GCM';
  iv: string;
  ct: string;
  pin?: boolean;
  ts: string;
}

export interface VaultStatusSnapshot {
  supported: boolean;
  algorithm: 'AES-256-GCM';
  keyStorage: 'IndexedDB Non-Extractable' | 'PBKDF2 PIN';
  pinEnabled: boolean;
  pinLocked: boolean;
  encryptedRecordsCount: number;
  lastEncryptedAt: string | null;
}

interface VaultMeta {
  pinEnabled: boolean;
  saltB64?: string;
  lastEncryptedAt?: string;
}

let inMemoryPinKey: CryptoKey | null = null;
let cachedDeviceKey: CryptoKey | null = null;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    view[i] = binary.charCodeAt(i);
  }
  return view;
}

function loadVaultMeta(): VaultMeta {
  try {
    const raw = localStorage.getItem(VAULT_META_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        pinEnabled: Boolean(parsed?.pinEnabled),
        saltB64: typeof parsed?.saltB64 === 'string' ? parsed.saltB64 : undefined,
        lastEncryptedAt: typeof parsed?.lastEncryptedAt === 'string' ? parsed.lastEncryptedAt : undefined,
      };
    }
  } catch {}
  return { pinEnabled: false };
}

function saveVaultMeta(meta: VaultMeta) {
  try {
    localStorage.setItem(VAULT_META_STORAGE_KEY, JSON.stringify(meta));
  } catch {}
}

function openKeystoreDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(VAULT_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(VAULT_STORE_NAME)) {
        db.createObjectStore(VAULT_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open keystore'));
  });
}

async function readKeyFromIndexedDb(): Promise<CryptoKey | null> {
  try {
    const db = await openKeystoreDb();
    return await new Promise<CryptoKey | null>(resolve => {
      const tx = db.transaction(VAULT_STORE_NAME, 'readonly');
      const store = tx.objectStore(VAULT_STORE_NAME);
      const req = store.get(VAULT_KEY_ID);
      req.onsuccess = () => resolve((req.result as CryptoKey) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function writeKeyToIndexedDb(key: CryptoKey): Promise<void> {
  try {
    const db = await openKeystoreDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(VAULT_STORE_NAME, 'readwrite');
      const store = tx.objectStore(VAULT_STORE_NAME);
      const req = store.put(key, VAULT_KEY_ID);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {}
}

async function getOrCreateDeviceKey(): Promise<CryptoKey | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
  if (cachedDeviceKey) return cachedDeviceKey;

  const existing = await readKeyFromIndexedDb();
  if (existing) {
    cachedDeviceKey = existing;
    return existing;
  }

  const generated = await window.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false, // Non-extractable device CryptoKey stored only in IndexedDB
    ['encrypt', 'decrypt']
  );
  cachedDeviceKey = generated;
  await writeKeyToIndexedDb(generated);
  return generated;
}

async function derivePinKey(pin: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(pin),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: 150000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function isEncryptedEnvelope(raw: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = JSON.parse(raw);
    return (
      parsed &&
      parsed.__v === 1 &&
      parsed.alg === 'AES-256-GCM' &&
      typeof parsed.iv === 'string' &&
      typeof parsed.ct === 'string'
    );
  } catch {
    return false;
  }
}

async function getActiveCryptoKey(): Promise<{ key: CryptoKey | null; pinMode: boolean }> {
  const meta = loadVaultMeta();
  if (meta.pinEnabled) {
    return { key: inMemoryPinKey, pinMode: true };
  }
  const deviceKey = await getOrCreateDeviceKey();
  return { key: deviceKey, pinMode: false };
}

export async function writeVaultJson<T>(storageKey: string, value: T): Promise<boolean> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return false;
  const { key, pinMode } = await getActiveCryptoKey();
  if (!key) {
    // PIN mode is locked: avoid overwriting existing ciphertext with plaintext
    return false;
  }

  const iv = window.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const encoded = new TextEncoder().encode(JSON.stringify(value));
  const cipherBuffer = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded
  );

  const nowIso = new Date().toISOString();
  const envelope: EncryptedEnvelope = {
    __v: 1,
    alg: 'AES-256-GCM',
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipherBuffer)),
    pin: pinMode,
    ts: nowIso,
  };

  localStorage.setItem(storageKey, JSON.stringify(envelope));
  const meta = loadVaultMeta();
  saveVaultMeta({ ...meta, lastEncryptedAt: nowIso });
  return true;
}

export async function readVaultJson<T>(
  storageKey: string,
  fallback: T
): Promise<{
  value: T;
  wasEncrypted: boolean;
  wasLegacyPlaintext: boolean;
  locked: boolean;
}> {
  const raw = localStorage.getItem(storageKey);
  if (!raw) {
    return { value: fallback, wasEncrypted: false, wasLegacyPlaintext: false, locked: false };
  }

  if (isEncryptedEnvelope(raw)) {
    const envelope = JSON.parse(raw) as EncryptedEnvelope;
    const { key } = await getActiveCryptoKey();
    if (!key) {
      return { value: fallback, wasEncrypted: true, wasLegacyPlaintext: false, locked: true };
    }
    try {
      const iv = base64ToBytes(envelope.iv);
      const ct = base64ToBytes(envelope.ct);
      const decrypted = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv },
        key,
        ct
      );
      const parsed = JSON.parse(new TextDecoder().decode(decrypted)) as T;
      return { value: parsed, wasEncrypted: true, wasLegacyPlaintext: false, locked: false };
    } catch {
      return { value: fallback, wasEncrypted: true, wasLegacyPlaintext: false, locked: true };
    }
  }

  // Legacy plaintext JSON detected: parse cleanly and caller will migrate to AES-256-GCM
  try {
    const parsed = JSON.parse(raw) as T;
    return { value: parsed, wasEncrypted: false, wasLegacyPlaintext: true, locked: false };
  } catch {
    return { value: fallback, wasEncrypted: false, wasLegacyPlaintext: false, locked: false };
  }
}

export async function enableVaultPinProtection(
  pin: string,
  currentDataSnapshot: Record<string, unknown>
): Promise<boolean> {
  if (!window.crypto?.subtle || pin.trim().length < 4) return false;
  const salt = window.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const derived = await derivePinKey(pin.trim(), salt);
  inMemoryPinKey = derived;
  saveVaultMeta({
    pinEnabled: true,
    saltB64: bytesToBase64(salt),
    lastEncryptedAt: new Date().toISOString(),
  });

  for (const [k, v] of Object.entries(currentDataSnapshot)) {
    if (v !== undefined) {
      await writeVaultJson(k, v);
    }
  }
  return true;
}

export async function unlockVaultWithPin(pin: string): Promise<boolean> {
  const meta = loadVaultMeta();
  if (!meta.pinEnabled || !meta.saltB64 || !window.crypto?.subtle) return false;
  const salt = base64ToBytes(meta.saltB64);
  const candidateKey = await derivePinKey(pin.trim(), salt);

  // Test decryption on any vaulted record to validate PIN
  for (const k of VAULTED_STORAGE_KEYS) {
    const raw = localStorage.getItem(k);
    if (raw && isEncryptedEnvelope(raw)) {
      const envelope = JSON.parse(raw) as EncryptedEnvelope;
      try {
        await window.crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: base64ToBytes(envelope.iv) },
          candidateKey,
          base64ToBytes(envelope.ct)
        );
        inMemoryPinKey = candidateKey;
        return true;
      } catch {
        return false;
      }
    }
  }

  inMemoryPinKey = candidateKey;
  return true;
}

export function lockPinVaultInMemory(): void {
  inMemoryPinKey = null;
}

export async function disableVaultPinProtection(
  currentDataSnapshot: Record<string, unknown>
): Promise<boolean> {
  if (!window.crypto?.subtle) return false;
  inMemoryPinKey = null;
  saveVaultMeta({
    pinEnabled: false,
    lastEncryptedAt: new Date().toISOString(),
  });
  for (const [k, v] of Object.entries(currentDataSnapshot)) {
    if (v !== undefined) {
      await writeVaultJson(k, v);
    }
  }
  return true;
}

export async function rotateDeviceVaultKey(
  currentDataSnapshot: Record<string, unknown>
): Promise<boolean> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return false;
  const meta = loadVaultMeta();
  if (meta.pinEnabled) return false;

  const newKey = await window.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  cachedDeviceKey = newKey;
  await writeKeyToIndexedDb(newKey);

  for (const [k, v] of Object.entries(currentDataSnapshot)) {
    if (v !== undefined) {
      await writeVaultJson(k, v);
    }
  }
  return true;
}

export function getVaultStatusSnapshot(): VaultStatusSnapshot {
  const meta = loadVaultMeta();
  let encryptedCount = 0;
  let lastTs = meta.lastEncryptedAt || null;

  try {
    for (const k of VAULTED_STORAGE_KEYS) {
      const raw = localStorage.getItem(k);
      if (raw && isEncryptedEnvelope(raw)) {
        encryptedCount += 1;
        const parsed = JSON.parse(raw) as EncryptedEnvelope;
        if (!lastTs || parsed.ts > lastTs) {
          lastTs = parsed.ts;
        }
      }
    }
  } catch {}

  return {
    supported: typeof window !== 'undefined' && Boolean(window.crypto?.subtle),
    algorithm: 'AES-256-GCM',
    keyStorage: meta.pinEnabled ? 'PBKDF2 PIN' : 'IndexedDB Non-Extractable',
    pinEnabled: meta.pinEnabled,
    pinLocked: meta.pinEnabled && !inMemoryPinKey,
    encryptedRecordsCount: encryptedCount,
    lastEncryptedAt: lastTs,
  };
}

export async function eraseAllLocalUserData(): Promise<void> {
  inMemoryPinKey = null;
  cachedDeviceKey = null;

  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('nongtro_') || k.startsWith('greenfarm_'))) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
  } catch {}

  try {
    if (typeof indexedDB !== 'undefined') {
      indexedDB.deleteDatabase(VAULT_DB_NAME);
    }
  } catch {}
}

// ==================== PII MASKING & SANITIZATION HELPERS ====================
export function maskPhone(phone?: string): string {
  const s = String(phone || '').trim();
  if (!s) return '***';
  const digits = s.replace(/\s+/g, '');
  if (digits.length <= 5) return '•••••';
  return `${digits.slice(0, 3)}••••${digits.slice(-3)}`;
}

export function maskAddress(addr?: string): string {
  const s = String(addr || '').trim();
  if (!s) return '••••••••';
  const parts = s.split(',').map(p => p.trim()).filter(Boolean);
  if (parts.length <= 1) {
    return `${s.slice(0, Math.min(4, s.length))}••••••••`;
  }
  return `••••••••, ${parts[parts.length - 1]}`;
}

export function maskEmail(email?: string | null): string {
  const s = String(email || '').trim();
  if (!s || !s.includes('@')) return '***';
  const [local, domain] = s.split('@');
  if (local.length <= 2) return `${local[0] || '*'}•@${domain}`;
  return `${local.slice(0, 2)}${'•'.repeat(Math.min(6, Math.max(2, local.length - 2)))}@${domain}`;
}

export function maskName(name?: string): string {
  const s = String(name || '').trim();
  if (!s) return '•••';
  const words = s.split(/\s+/);
  if (words.length === 1) {
    return s.length <= 2 ? `${s[0]}•` : `${s[0]}${'•'.repeat(s.length - 2)}${s.slice(-1)}`;
  }
  return `${words[0]} ••• ${words[words.length - 1]}`;
}

export function sanitizeCsvCell(val: unknown): string {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}
