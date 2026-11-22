import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { ensureUserProfile } from './firebaseDiagnoses';

export type JournalVitalityStatus = 'thriving' | 'steady' | 'needs_care' | 'flowering';

export interface GrowthJournalInput {
  plantId: string;
  plantName: string;
  entryDate: string; // YYYY-MM-DD
  notes: string;
  observations?: string;
  vitalityStatus: JournalVitalityStatus;
  weatherSnapshot?: string;
  heightCm?: number;
  leafCount?: number;
  soilMoisturePercent?: number;
  photoDataUrl?: string;
  tags?: string[];
}

export interface GrowthJournalRecord extends GrowthJournalInput {
  id: string;
  ownerId: string;
  createdAtMs: number;
  updatedAtMs: number;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const sanitizeId = (val: string, fallbackPrefix: string): string => {
  const cleaned = String(val || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  return cleaned && VALID_ID_REGEX.test(cleaned)
    ? cleaned
    : `${fallbackPrefix}_${Date.now()}`;
};

const sanitizeText = (val: unknown, fallback: string, maxLen: number): string => {
  const trimmed = typeof val === 'string' ? val.trim() : '';
  return (trimmed || fallback).slice(0, maxLen);
};

const normalizeVitality = (val: unknown): JournalVitalityStatus => {
  if (
    val === 'thriving' ||
    val === 'steady' ||
    val === 'needs_care' ||
    val === 'flowering'
  ) {
    return val;
  }
  return 'steady';
};

const normalizeEntryDate = (val: unknown): string => {
  if (typeof val === 'string' && DATE_REGEX.test(val.trim())) {
    return val.trim();
  }
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const sanitizeTags = (tags: unknown): string[] => {
  if (!Array.isArray(tags)) return [];
  return tags
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .slice(0, 6)
    .map(t => t.trim().slice(0, 40));
};

export async function compressJournalPhoto(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh.'));
    reader.readAsDataURL(file);
  });

  return await new Promise<string>(resolve => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 640;
      let w = img.width || maxDim;
      let h = img.height || maxDim;
      if (w > maxDim || h > maxDim) {
        if (w >= h) {
          h = Math.max(1, Math.round((h * maxDim) / w));
          w = maxDim;
        } else {
          w = Math.max(1, Math.round((w * maxDim) / h));
          h = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl.slice(0, 200000));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);

      const qualities = [0.72, 0.56, 0.42, 0.3];
      for (const q of qualities) {
        const compressed = canvas.toDataURL('image/jpeg', q);
        if (compressed.length <= 200000) {
          resolve(compressed);
          return;
        }
      }

      // Final downscale if source was huge/complex
      const smallCanvas = document.createElement('canvas');
      smallCanvas.width = Math.max(1, Math.round(w * 0.65));
      smallCanvas.height = Math.max(1, Math.round(h * 0.65));
      const smallCtx = smallCanvas.getContext('2d');
      if (smallCtx) {
        smallCtx.drawImage(img, 0, 0, smallCanvas.width, smallCanvas.height);
        resolve(smallCanvas.toDataURL('image/jpeg', 0.5).slice(0, 215000));
      } else {
        resolve(canvas.toDataURL('image/jpeg', 0.3).slice(0, 215000));
      }
    };
    img.onerror = () => resolve('');
    img.src = dataUrl;
  });
}

function buildSanitizedFields(input: GrowthJournalInput): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    plantName: sanitizeText(input.plantName, 'Cây trong vườn', 120),
    entryDate: normalizeEntryDate(input.entryDate),
    notes: sanitizeText(input.notes, 'Ghi chú theo dõi sinh trưởng hằng ngày.', 1500),
    vitalityStatus: normalizeVitality(input.vitalityStatus),
  };

  if (typeof input.observations === 'string' && input.observations.trim()) {
    payload.observations = input.observations.trim().slice(0, 1000);
  }
  if (typeof input.weatherSnapshot === 'string' && input.weatherSnapshot.trim()) {
    payload.weatherSnapshot = input.weatherSnapshot.trim().slice(0, 120);
  }
  if (typeof input.heightCm === 'number' && Number.isFinite(input.heightCm)) {
    payload.heightCm = Math.max(0, Math.min(5000, Number(input.heightCm.toFixed(1))));
  }
  if (typeof input.leafCount === 'number' && Number.isFinite(input.leafCount)) {
    payload.leafCount = Math.max(0, Math.min(10000, Math.round(input.leafCount)));
  }
  if (
    typeof input.soilMoisturePercent === 'number' &&
    Number.isFinite(input.soilMoisturePercent)
  ) {
    payload.soilMoisturePercent = Math.max(
      0,
      Math.min(100, Math.round(input.soilMoisturePercent))
    );
  }
  if (
    typeof input.photoDataUrl === 'string' &&
    input.photoDataUrl.length > 0 &&
    input.photoDataUrl.length <= 220000
  ) {
    payload.photoDataUrl = input.photoDataUrl;
  }
  const cleanTags = sanitizeTags(input.tags);
  if (cleanTags.length > 0) {
    payload.tags = cleanTags;
  }

  return payload;
}

export async function createGrowthJournalEntry(
  user: User,
  input: GrowthJournalInput
): Promise<string> {
  await ensureUserProfile(user);

  const entryId = `journal_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `growthJournals/${entryId}`;
  const cleanPlantId = sanitizeId(input.plantId, 'plant');

  const docData: Record<string, unknown> = {
    ownerId: user.uid,
    plantId: cleanPlantId,
    ...buildSanitizedFields(input),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'growthJournals', entryId), docData);
    return entryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGrowthJournalEntry(
  entryId: string,
  input: Omit<GrowthJournalInput, 'plantId' | 'plantName'>
): Promise<void> {
  const path = `growthJournals/${entryId}`;
  const payload: Record<string, unknown> = {
    entryDate: normalizeEntryDate(input.entryDate),
    notes: sanitizeText(input.notes, 'Cập nhật ghi chú sinh trưởng.', 1500),
    observations:
      typeof input.observations === 'string' ? input.observations.trim().slice(0, 1000) : '',
    vitalityStatus: normalizeVitality(input.vitalityStatus),
    weatherSnapshot:
      typeof input.weatherSnapshot === 'string'
        ? input.weatherSnapshot.trim().slice(0, 120)
        : '',
    tags: sanitizeTags(input.tags),
    updatedAt: serverTimestamp(),
  };

  if (typeof input.heightCm === 'number' && Number.isFinite(input.heightCm)) {
    payload.heightCm = Math.max(0, Math.min(5000, Number(input.heightCm.toFixed(1))));
  }
  if (typeof input.leafCount === 'number' && Number.isFinite(input.leafCount)) {
    payload.leafCount = Math.max(0, Math.min(10000, Math.round(input.leafCount)));
  }
  if (
    typeof input.soilMoisturePercent === 'number' &&
    Number.isFinite(input.soilMoisturePercent)
  ) {
    payload.soilMoisturePercent = Math.max(
      0,
      Math.min(100, Math.round(input.soilMoisturePercent))
    );
  }
  if (typeof input.photoDataUrl === 'string' && input.photoDataUrl.length <= 220000) {
    payload.photoDataUrl = input.photoDataUrl;
  }

  try {
    await updateDoc(doc(db, 'growthJournals', entryId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGrowthJournalEntry(entryId: string): Promise<void> {
  const path = `growthJournals/${entryId}`;
  try {
    await deleteDoc(doc(db, 'growthJournals', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeUserGrowthJournals(
  uid: string,
  onData: (records: GrowthJournalRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'growthJournals';
  const q = query(collection(db, 'growthJournals'), where('ownerId', '==', uid));

  return onSnapshot(
    q,
    snapshot => {
      const records: GrowthJournalRecord[] = snapshot.docs.map(snap => {
        const raw = snap.data();
        const createdTs =
          raw.createdAt instanceof Timestamp ? raw.createdAt.toMillis() : Date.now();
        const updatedTs =
          raw.updatedAt instanceof Timestamp ? raw.updatedAt.toMillis() : createdTs;
        return {
          id: snap.id,
          ownerId: String(raw.ownerId || uid),
          plantId: String(raw.plantId || ''),
          plantName: String(raw.plantName || ''),
          entryDate: String(raw.entryDate || normalizeEntryDate(undefined)),
          notes: String(raw.notes || ''),
          observations:
            typeof raw.observations === 'string' ? raw.observations : undefined,
          vitalityStatus: normalizeVitality(raw.vitalityStatus),
          weatherSnapshot:
            typeof raw.weatherSnapshot === 'string' ? raw.weatherSnapshot : undefined,
          heightCm: typeof raw.heightCm === 'number' ? raw.heightCm : undefined,
          leafCount: typeof raw.leafCount === 'number' ? raw.leafCount : undefined,
          soilMoisturePercent:
            typeof raw.soilMoisturePercent === 'number'
              ? raw.soilMoisturePercent
              : undefined,
          photoDataUrl:
            typeof raw.photoDataUrl === 'string' && raw.photoDataUrl.length > 0
              ? raw.photoDataUrl
              : undefined,
          tags: Array.isArray(raw.tags)
            ? raw.tags.filter((item): item is string => typeof item === 'string')
            : [],
          createdAtMs: createdTs,
          updatedAtMs: updatedTs,
        };
      });

      records.sort((a, b) => {
        if (b.entryDate !== a.entryDate) {
          return b.entryDate.localeCompare(a.entryDate);
        }
        return b.createdAtMs - a.createdAtMs;
      });
      onData(records);
    },
    error => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}
