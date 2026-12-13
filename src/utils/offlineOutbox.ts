import type { User } from 'firebase/auth';
import { DISEASE_ENCYCLOPEDIA } from '../data/mockData';
import {
  createGrowthJournalEntry,
  GrowthJournalInput,
  GrowthJournalRecord,
} from '../lib/firebaseGrowthJournal';
import {
  DiagnosisPayload,
  saveDiagnosisToFirestore,
  TreatmentStep,
} from '../lib/firebaseDiagnoses';
import type { AgriStation, DiseaseEncyclopediaItem, Language, Plant, VideoGuideItem } from '../types';

const DB_NAME = 'nongtro-offline-sync-v1';
const DB_VERSION = 3;
const STORE_OUTBOX = 'outbox';
const STORE_LOCAL_PLANTS = 'localPlants';
const STORE_LOCAL_JOURNALS = 'localJournals';
const STORE_OFFLINE_SCANS = 'offlineScans';
const STORE_CARE_GUIDES = 'offlineCareGuides';
const STORE_MEDIA_BLOBS = 'mediaBlobs';
const OUTBOX_EVENT = 'nongtro-outbox-updated';

// Fallback localStorage keys when IndexedDB is unavailable in strict private sandboxes
const LS_OUTBOX_FALLBACK = 'nongtro_outbox_fallback_v1';
const LS_PLANTS_FALLBACK = 'nongtro_offline_plants_fallback_v1';
const LS_JOURNALS_FALLBACK = 'nongtro_offline_journals_fallback_v1';
const LS_SCANS_FALLBACK = 'nongtro_offline_scans_fallback_v1';
const LS_CARE_GUIDES_FALLBACK = 'nongtro_offline_care_guides_fallback_v1';
const LS_MEDIA_BLOBS_FALLBACK = 'nongtro_offline_media_blobs_fallback_v1';

export type OutboxMutationKind =
  | 'plantSync'
  | 'growthJournal'
  | 'plantScan'
  | 'diagnosisRecord'
  | 'carePlan'
  | 'careTaskComplete';
export type OutboxItemStatus = 'pending' | 'syncing' | 'failed';

export interface QueuedPlantScanPayload {
  scanId: string;
  imageBase64: string;
  thumbnailDataUrl?: string;
  focusPart: string;
  userHint?: string;
  language: Language;
  offlineSummaryName: string;
  offlineDiseaseName: string;
}

export interface QueuedCarePlanPayload {
  localPlanId: number;
  plantName: string;
  scientificName?: string;
  plantCategory?: string;
  location: string;
  sunlight: string;
  environmentNotes?: string;
  temperatureRange?: string;
  humidityLevel?: string;
  wateringFrequencyDays: number;
  fertilizingFrequencyDays: number;
  pruningFrequencyDays: number;
  pestCheckFrequencyDays: number;
  recommendedWaterAmount?: string;
  recommendedFertilizer?: string;
  pruningInstructions?: string;
  specialCareNotes?: string;
  notificationEnabled: boolean;
  notificationTime?: string;
}

export interface QueuedCareTaskCompletePayload {
  taskId: number;
  planId: number;
  notes: string;
  completedAtIso: string;
}

export interface QueuedPlantSyncPayload {
  plantId: string;
  action: 'create' | 'water' | 'fertilize' | 'moisture' | 'update';
  plantName: string;
  species: string;
  location: string;
  sunlight: string;
  wateringFrequencyDays: number;
  fertilizingFrequencyDays: number;
  soilMoisturePercent: number;
  notes: string;
  occurredAtIso: string;
}

export interface OfflinePlantRecord extends Plant {
  updatedAtMs: number;
  pendingCloudSync?: boolean;
}

export interface OfflineMediaBlobRecord {
  id: string;
  dataUrl: string;
  mimeType: string;
  sizeBytes: number;
  createdAtMs: number;
}

export interface OfflineCareGuidePack {
  id: 'care_guides_snapshot';
  diseases: DiseaseEncyclopediaItem[];
  videos: VideoGuideItem[];
  stations: AgriStation[];
  bookmarkedIds: string[];
  carePlans: Array<Record<string, unknown>>;
  careTasks: Array<Record<string, unknown>>;
  updatedAtMs: number;
}

export interface OutboxMutationItem {
  id: string;
  clientMutationId: string;
  kind: OutboxMutationKind;
  entityLabel: string;
  payload:
    | QueuedPlantSyncPayload
    | GrowthJournalInput
    | QueuedPlantScanPayload
    | DiagnosisPayload
    | QueuedCarePlanPayload
    | QueuedCareTaskCompletePayload;
  payloadKb: number;
  createdAtMs: number;
  attempts: number;
  nextRetryAtMs?: number;
  status: OutboxItemStatus;
  lastError?: string;
}

export interface OfflinePendingJournalRecord extends GrowthJournalRecord {
  clientMutationId: string;
  pendingCloudSync: true;
}

export interface ChromaticMetrics {
  chlorophyllGreenPct: number;
  chlorosisYellowPct: number;
  necroticBrownPct: number;
  palePatchPct: number;
  avgBrightnessPct: number;
  sampledPixels: number;
}

export interface OfflineScanRecord {
  id: string;
  clientMutationId?: string;
  createdAtMs: number;
  focusPart: string;
  userHint?: string;
  thumbnailDataUrl?: string;
  chromaticMetrics: ChromaticMetrics;
  offlinePlantName: string;
  offlineDiseaseName: string;
  offlineSeverity: 'Khỏe mạnh' | 'Nhẹ' | 'Trung bình' | 'Nghiêm trọng';
  status: 'queued_for_ai' | 'refined_by_ai';
  refinedResult?: Record<string, unknown>;
  syncedAtMs?: number;
}

export interface OfflinePlantScreeningResult {
  isPlant: boolean;
  confidence: number;
  name: string;
  scientificName: string;
  family: string;
  description: string;
  identifyingFeatures: string[];
  possibleMatches: Array<{
    name: string;
    scientificName: string;
    confidence: number;
    differenceHint: string;
  }>;
  uncertainReason: string;
  lightRequirement: string;
  waterRequirement: string;
  wateringFrequencyDays: number;
  soilType: string;
  temperature: string;
  humidity: string;
  fertilizerSchedule: string;
  careLevel: string;
  toxicity: string;
  quickTips: string[];
  isHealthy: boolean;
  diseaseName: string;
  pathogenType: string;
  severity: 'Khỏe mạnh' | 'Nhẹ' | 'Trung bình' | 'Nghiêm trọng';
  affectedAreaPercent: number;
  impactAssessment: string;
  spreadRisk: 'low' | 'medium' | 'high';
  quarantineRecommended: boolean;
  urgencyLevel: 'urgent' | 'monitor' | 'safe';
  immediateAction: string;
  firstAidTiming: string;
  symptoms: string[];
  causes: string;
  differentialDiagnoses: Array<{
    name: string;
    pathogenType: string;
    likelihood: string;
    distinguishingSign: string;
  }>;
  treatmentSteps: TreatmentStep[];
  organicTreatment: string[];
  chemicalTreatment: string[];
  prevention: string[];
  followUpDays: number;
  isOfflineScreening: true;
  chromaticMetrics: ChromaticMetrics;
}

export interface SyncFlushSummary {
  syncedCount: number;
  failedCount: number;
  remainingCount: number;
  refinedScans: OfflineScanRecord[];
}

function dispatchOutboxUpdated(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(OUTBOX_EVENT));
  } catch {}
}

export function subscribeOutboxChanges(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener();
  window.addEventListener(OUTBOX_EVENT, handler);
  return () => window.removeEventListener(OUTBOX_EVENT, handler);
}

function estimatePayloadKb(payload: unknown): number {
  try {
    const raw = JSON.stringify(payload);
    return Math.max(1, Math.round((raw.length * 2) / 1024));
  } catch {
    return 1;
  }
}

export function generateMutationId(prefix = 'mut'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openSyncDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise(resolve => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
          const outboxStore = db.createObjectStore(STORE_OUTBOX, { keyPath: 'id' });
          outboxStore.createIndex('by_createdAt', 'createdAtMs', { unique: false });
          outboxStore.createIndex('by_status', 'status', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_LOCAL_JOURNALS)) {
          const journalStore = db.createObjectStore(STORE_LOCAL_JOURNALS, { keyPath: 'id' });
          journalStore.createIndex('by_plantId', 'plantId', { unique: false });
          journalStore.createIndex('by_entryDate', 'entryDate', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_OFFLINE_SCANS)) {
          const scanStore = db.createObjectStore(STORE_OFFLINE_SCANS, { keyPath: 'id' });
          scanStore.createIndex('by_status', 'status', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_CARE_GUIDES)) {
          db.createObjectStore(STORE_CARE_GUIDES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_MEDIA_BLOBS)) {
          const mediaStore = db.createObjectStore(STORE_MEDIA_BLOBS, { keyPath: 'id' });
          mediaStore.createIndex('by_createdAt', 'createdAtMs', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_LOCAL_PLANTS)) {
          const plantStore = db.createObjectStore(STORE_LOCAL_PLANTS, { keyPath: 'id' });
          plantStore.createIndex('by_scientificName', 'scientificName', { unique: false });
          plantStore.createIndex('by_updatedAt', 'updatedAtMs', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function readFallbackList<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

function writeFallbackList<T>(key: string, items: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {}
}

async function idbGetAll<T>(storeName: string, fallbackKey: string): Promise<T[]> {
  const db = await openSyncDb();
  if (!db) return readFallbackList<T>(fallbackKey);
  return new Promise(resolve => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as T[]) : []);
      req.onerror = () => resolve(readFallbackList<T>(fallbackKey));
    } catch {
      resolve(readFallbackList<T>(fallbackKey));
    }
  });
}

async function idbPut<T extends { id: string }>(
  storeName: string,
  fallbackKey: string,
  item: T
): Promise<void> {
  const db = await openSyncDb();
  if (!db) {
    const list = readFallbackList<T>(fallbackKey).filter(x => x.id !== item.id);
    writeFallbackList(fallbackKey, [item, ...list]);
    return;
  }
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        const list = readFallbackList<T>(fallbackKey).filter(x => x.id !== item.id);
        writeFallbackList(fallbackKey, [item, ...list]);
        resolve();
      };
    } catch {
      resolve();
    }
  });
}

async function idbDelete(storeName: string, fallbackKey: string, id: string): Promise<void> {
  const db = await openSyncDb();
  if (!db) {
    const list = readFallbackList<{ id: string }>(fallbackKey).filter(x => x.id !== id);
    writeFallbackList(fallbackKey, list);
    return;
  }
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// ============================================================================
// OUTBOX & LOCAL JOURNAL CRUD
// ============================================================================

export async function getPendingOutboxItems(): Promise<OutboxMutationItem[]> {
  const items = await idbGetAll<OutboxMutationItem>(STORE_OUTBOX, LS_OUTBOX_FALLBACK);
  return items.sort((a, b) => a.createdAtMs - b.createdAtMs);
}

export async function enqueueOutboxMutation(params: {
  id?: string;
  clientMutationId?: string;
  kind: OutboxMutationKind;
  entityLabel: string;
  payload: OutboxMutationItem['payload'];
}): Promise<OutboxMutationItem> {
  const id = params.id || generateMutationId(params.kind);
  const clientMutationId = params.clientMutationId || generateMutationId('cmid');
  const item: OutboxMutationItem = {
    id,
    clientMutationId,
    kind: params.kind,
    entityLabel: params.entityLabel,
    payload: params.payload,
    payloadKb: estimatePayloadKb(params.payload),
    createdAtMs: Date.now(),
    attempts: 0,
    status: 'pending',
  };
  await idbPut(STORE_OUTBOX, LS_OUTBOX_FALLBACK, item);
  dispatchOutboxUpdated();
  return item;
}

export async function removeOutboxItem(id: string): Promise<void> {
  await idbDelete(STORE_OUTBOX, LS_OUTBOX_FALLBACK, id);
  dispatchOutboxUpdated();
}

export async function getLocalPendingJournals(): Promise<OfflinePendingJournalRecord[]> {
  const rows = await idbGetAll<OfflinePendingJournalRecord>(
    STORE_LOCAL_JOURNALS,
    LS_JOURNALS_FALLBACK
  );
  return rows.sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export async function saveLocalPendingJournal(
  ownerId: string,
  input: GrowthJournalInput
): Promise<OfflinePendingJournalRecord> {
  const clientMutationId = generateMutationId('jrn');
  const id = `offline_${clientMutationId}`;
  const now = Date.now();
  const record: OfflinePendingJournalRecord = {
    id,
    ownerId,
    plantId: input.plantId,
    plantName: input.plantName,
    entryDate: input.entryDate,
    notes: input.notes,
    observations: input.observations,
    vitalityStatus: input.vitalityStatus,
    weatherSnapshot: input.weatherSnapshot,
    heightCm: input.heightCm,
    leafCount: input.leafCount,
    soilMoisturePercent: input.soilMoisturePercent,
    photoDataUrl: input.photoDataUrl,
    tags: input.tags,
    createdAtMs: now,
    updatedAtMs: now,
    clientMutationId,
    pendingCloudSync: true,
  };

  await idbPut(STORE_LOCAL_JOURNALS, LS_JOURNALS_FALLBACK, record);
  await enqueueOutboxMutation({
    id: `outbox_${id}`,
    clientMutationId,
    kind: 'growthJournal',
    entityLabel: `${input.plantName} (${input.entryDate})`,
    payload: input,
  });
  return record;
}

export async function removeLocalPendingJournal(localRecordId: string): Promise<void> {
  await idbDelete(STORE_LOCAL_JOURNALS, LS_JOURNALS_FALLBACK, localRecordId);
  await idbDelete(STORE_OUTBOX, LS_OUTBOX_FALLBACK, `outbox_${localRecordId}`);
  dispatchOutboxUpdated();
}

export async function getOfflineScanRecords(): Promise<OfflineScanRecord[]> {
  const rows = await idbGetAll<OfflineScanRecord>(STORE_OFFLINE_SCANS, LS_SCANS_FALLBACK);
  return rows.sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 12);
}

export async function saveOfflineScanAndEnqueue(params: {
  imageBase64: string;
  thumbnailDataUrl?: string;
  focusPart: string;
  userHint?: string;
  language: Language;
  screening: OfflinePlantScreeningResult;
}): Promise<OfflineScanRecord> {
  const scanId = generateMutationId('scan');
  const clientMutationId = generateMutationId('scan_cmid');
  const record: OfflineScanRecord = {
    id: scanId,
    clientMutationId,
    createdAtMs: Date.now(),
    focusPart: params.focusPart,
    userHint: params.userHint,
    thumbnailDataUrl: params.thumbnailDataUrl,
    chromaticMetrics: params.screening.chromaticMetrics,
    offlinePlantName: params.screening.name,
    offlineDiseaseName: params.screening.diseaseName,
    offlineSeverity: params.screening.severity,
    status: 'queued_for_ai',
  };

  await idbPut(STORE_OFFLINE_SCANS, LS_SCANS_FALLBACK, record);

  const queuePayload: QueuedPlantScanPayload = {
    scanId,
    imageBase64: params.imageBase64,
    thumbnailDataUrl: params.thumbnailDataUrl,
    focusPart: params.focusPart,
    userHint: params.userHint,
    language: params.language,
    offlineSummaryName: params.screening.name,
    offlineDiseaseName: params.screening.diseaseName,
  };

  await enqueueOutboxMutation({
    id: `outbox_${scanId}`,
    clientMutationId,
    kind: 'plantScan',
    entityLabel: `${params.screening.name} · ${params.focusPart}`,
    payload: queuePayload,
  });

  if (params.imageBase64.startsWith('data:')) {
    await saveOfflineMediaBlob(`media_${scanId}`, params.imageBase64, 'image/jpeg');
  }

  return record;
}

// ============================================================================
// CARE GUIDES, CARE PLANS/TASKS & MEDIA BLOB INDEXEDDB HELPERS
// ============================================================================

export async function saveOfflineMediaBlob(
  id: string,
  dataUrl: string,
  mimeType = 'image/jpeg'
): Promise<OfflineMediaBlobRecord> {
  const rec: OfflineMediaBlobRecord = {
    id,
    dataUrl,
    mimeType,
    sizeBytes: dataUrl.length,
    createdAtMs: Date.now(),
  };
  await idbPut(STORE_MEDIA_BLOBS, LS_MEDIA_BLOBS_FALLBACK, rec);
  return rec;
}

export async function getOfflineMediaBlobs(): Promise<OfflineMediaBlobRecord[]> {
  return idbGetAll<OfflineMediaBlobRecord>(STORE_MEDIA_BLOBS, LS_MEDIA_BLOBS_FALLBACK);
}

export async function saveOfflineCareGuidesSnapshot(
  partial: Partial<Omit<OfflineCareGuidePack, 'id'>>
): Promise<OfflineCareGuidePack> {
  const existing = await getOfflineCareGuidesSnapshot();
  const next: OfflineCareGuidePack = {
    id: 'care_guides_snapshot',
    diseases: partial.diseases ?? existing?.diseases ?? DISEASE_ENCYCLOPEDIA,
    videos: partial.videos ?? existing?.videos ?? [],
    stations: partial.stations ?? existing?.stations ?? [],
    bookmarkedIds: partial.bookmarkedIds ?? existing?.bookmarkedIds ?? ['dis-1', 'dis-2'],
    carePlans: partial.carePlans ?? existing?.carePlans ?? [],
    careTasks: partial.careTasks ?? existing?.careTasks ?? [],
    updatedAtMs: Date.now(),
  };
  await idbPut(STORE_CARE_GUIDES, LS_CARE_GUIDES_FALLBACK, next);
  dispatchOutboxUpdated();
  return next;
}

export async function getOfflineCareGuidesSnapshot(): Promise<OfflineCareGuidePack | null> {
  const rows = await idbGetAll<OfflineCareGuidePack>(STORE_CARE_GUIDES, LS_CARE_GUIDES_FALLBACK);
  return rows.find(r => r.id === 'care_guides_snapshot') || rows[0] || null;
}

export async function enqueueOfflineCarePlan(
  payload: QueuedCarePlanPayload
): Promise<OutboxMutationItem> {
  return enqueueOutboxMutation({
    id: `outbox_plan_${payload.localPlanId}`,
    clientMutationId: generateMutationId('plan'),
    kind: 'carePlan',
    entityLabel: `${payload.plantName} (${payload.location})`,
    payload,
  });
}

export async function enqueueOfflineCareTaskComplete(
  payload: QueuedCareTaskCompletePayload
): Promise<OutboxMutationItem> {
  return enqueueOutboxMutation({
    id: `outbox_task_${payload.taskId}`,
    clientMutationId: generateMutationId('task'),
    kind: 'careTaskComplete',
    entityLabel: `Task #${payload.taskId}`,
    payload,
  });
}

export async function saveLocalPlantsSnapshot(
  plants: Plant[],
  pendingPlantIds?: Set<string>
): Promise<void> {
  const existing = await getLocalPlantsSnapshot();
  const pendingSet = new Set<string>(
    existing.filter(p => p.pendingCloudSync).map(p => p.id)
  );
  if (pendingPlantIds) {
    pendingPlantIds.forEach(id => pendingSet.add(id));
  }
  const now = Date.now();
  const records: OfflinePlantRecord[] = plants.map(p => ({
    ...p,
    updatedAtMs: now,
    pendingCloudSync: pendingSet.has(p.id),
  }));

  const db = await openSyncDb();
  if (!db) {
    writeFallbackList(LS_PLANTS_FALLBACK, records);
    return;
  }

  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(STORE_LOCAL_PLANTS, 'readwrite');
      const store = tx.objectStore(STORE_LOCAL_PLANTS);
      store.clear();
      for (const rec of records) {
        store.put(rec);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        writeFallbackList(LS_PLANTS_FALLBACK, records);
        resolve();
      };
    } catch {
      writeFallbackList(LS_PLANTS_FALLBACK, records);
      resolve();
    }
  });
}

export async function getLocalPlantsSnapshot(): Promise<OfflinePlantRecord[]> {
  return idbGetAll<OfflinePlantRecord>(STORE_LOCAL_PLANTS, LS_PLANTS_FALLBACK);
}

export async function enqueueOfflinePlantSync(
  payload: QueuedPlantSyncPayload
): Promise<OutboxMutationItem> {
  const existing = await getLocalPlantsSnapshot();
  const target = existing.find(p => p.id === payload.plantId);
  if (target) {
    await idbPut(STORE_LOCAL_PLANTS, LS_PLANTS_FALLBACK, {
      ...target,
      pendingCloudSync: true,
      updatedAtMs: Date.now(),
    });
  }

  const actionLabel =
    payload.action === 'water'
      ? 'Tưới nước'
      : payload.action === 'fertilize'
      ? 'Bón phân'
      : payload.action === 'moisture'
      ? 'Đo ẩm đất'
      : payload.action === 'create'
      ? 'Thêm cây mới'
      : 'Cập nhật cây';

  return enqueueOutboxMutation({
    id: `outbox_plant_${payload.plantId}_${payload.action}`,
    clientMutationId: generateMutationId('plt'),
    kind: 'plantSync',
    entityLabel: `${payload.plantName} · ${actionLabel}`,
    payload,
  });
}

export interface OfflineDatabaseStats {
  outboxCount: number;
  plantsCount: number;
  journalsCount: number;
  scansCount: number;
  careGuidesCount: number;
  carePlansCached: number;
  mediaBlobsCount: number;
  estimatedKb: number;
}

export async function getOfflineDatabaseStats(): Promise<OfflineDatabaseStats> {
  const [outbox, plants, journals, scans, guides, media] = await Promise.all([
    getPendingOutboxItems(),
    getLocalPlantsSnapshot(),
    getLocalPendingJournals(),
    getOfflineScanRecords(),
    getOfflineCareGuidesSnapshot(),
    getOfflineMediaBlobs(),
  ]);
  const bytesApprox =
    JSON.stringify(outbox).length +
    JSON.stringify(plants).length +
    JSON.stringify(journals).length +
    JSON.stringify(scans).length +
    JSON.stringify(guides || {}).length +
    media.reduce((acc, m) => acc + (m.sizeBytes || 0), 0);

  return {
    outboxCount: outbox.length,
    plantsCount: plants.length,
    journalsCount: journals.length,
    scansCount: scans.length,
    careGuidesCount: guides ? guides.diseases.length + guides.videos.length : DISEASE_ENCYCLOPEDIA.length,
    carePlansCached: guides ? guides.carePlans.length : 0,
    mediaBlobsCount: media.length,
    estimatedKb: Math.max(1, Math.round(bytesApprox / 1024)),
  };
}

// ============================================================================
// CLIENT-SIDE BASIC OFFLINE IMAGE RECOGNITION (CANVAS CHROMATIC SCREENING)
// ============================================================================

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;

  if (d === 0) return { h: 0, s: 0, l };

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  } else if (max === gn) {
    h = ((bn - rn) / d + 2) / 6;
  } else {
    h = ((rn - gn) / d + 4) / 6;
  }
  return { h: h * 360, s, l };
}

export async function measurePhotoChromaticMetrics(imageSource: string): Promise<ChromaticMetrics> {
  const fallback: ChromaticMetrics = {
    chlorophyllGreenPct: 62,
    chlorosisYellowPct: 12,
    necroticBrownPct: 8,
    palePatchPct: 6,
    avgBrightnessPct: 54,
    sampledPixels: 0,
  };

  if (typeof document === 'undefined') return fallback;

  return new Promise(resolve => {
    const img = new Image();
    if (!imageSource.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(fallback);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let greenCount = 0;
        let yellowCount = 0;
        let brownCount = 0;
        let paleCount = 0;
        let totalBrightness = 0;
        const totalPixels = size * size;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const { h, s, l } = rgbToHsl(r, g, b);
          totalBrightness += l;

          if (s >= 0.16 && h >= 72 && h <= 165 && l >= 0.14 && l <= 0.85 && g >= r) {
            greenCount++;
          } else if (s >= 0.22 && h >= 38 && h < 72 && l >= 0.24 && l <= 0.86) {
            yellowCount++;
          } else if (
            ((h >= 8 && h < 38) && s >= 0.18 && l >= 0.12 && l <= 0.62) ||
            (l < 0.2 && s < 0.35 && r >= b)
          ) {
            brownCount++;
          } else if (s < 0.17 && l >= 0.72) {
            paleCount++;
          }
        }

        resolve({
          chlorophyllGreenPct: Math.round((greenCount / totalPixels) * 100),
          chlorosisYellowPct: Math.round((yellowCount / totalPixels) * 100),
          necroticBrownPct: Math.round((brownCount / totalPixels) * 100),
          palePatchPct: Math.round((paleCount / totalPixels) * 100),
          avgBrightnessPct: Math.round((totalBrightness / totalPixels) * 100),
          sampledPixels: totalPixels,
        });
      } catch {
        resolve(fallback);
      }
    };
    img.onerror = () => resolve(fallback);
    img.src = imageSource;
  });
}

interface OfflineCropProfile {
  keywords: string[];
  name: string;
  scientificName: string;
  family: string;
  lightRequirement: string;
  waterRequirement: string;
  wateringFrequencyDays: number;
  soilType: string;
  temperature: string;
  humidity: string;
  fertilizerSchedule: string;
  careLevel: string;
  toxicity: string;
}

const KNOWN_OFFLINE_CROPS: OfflineCropProfile[] = [
  {
    keywords: ['cà chua', 'tomato', 'cherry'],
    name: 'Cà Chua Bi / Cà Chua Vườn',
    scientificName: 'Solanum lycopersicum',
    family: 'Solanaceae (Họ Cà)',
    lightRequirement: 'Nắng trực tiếp 6–8 giờ/ngày để kích thích ra hoa đậu trái.',
    waterRequirement: 'Tưới gốc đều mỗi sáng 400–600ml, tránh làm ướt tán lá qua đêm.',
    wateringFrequencyDays: 1,
    soilType: 'Đất thịt nhẹ giàu hữu cơ + 30% phân trùn quế thoát nước tốt.',
    temperature: '22°C - 32°C',
    humidity: '60% - 75%',
    fertilizerSchedule: 'Đạm cá / phân trùn quế 10 ngày/lần, bổ sung Canxi-Bo khi ra nụ.',
    careLevel: 'Dễ',
    toxicity: 'Lá xanh có solanine nhẹ; quả chín an toàn.',
  },
  {
    keywords: ['ớt', 'chili', 'capsicum'],
    name: 'Ớt Chỉ Thiên / Ớt Vườn',
    scientificName: 'Capsicum annuum',
    family: 'Solanaceae (Họ Cà)',
    lightRequirement: 'Nắng mạnh toàn phần 6+ giờ/ngày.',
    waterRequirement: 'Tưới gốc 2 ngày/lần hoặc khi mặt đất se khô 2cm.',
    wateringFrequencyDays: 2,
    soilType: 'Đất tơi xốp thoáng khí trộn trấu hun và phân chuồng hoai.',
    temperature: '23°C - 34°C',
    humidity: '55% - 75%',
    fertilizerSchedule: 'Hữu cơ NPK cân đối + Kali sinh học khi nuôi trái.',
    careLevel: 'Dễ',
    toxicity: 'An toàn, nhựa trái cay kích ứng mắt.',
  },
  {
    keywords: ['sầu riêng', 'durian', 'xoài', 'cam', 'bưởi', 'chanh', 'mango'],
    name: 'Cây Ăn Trái Nhiệt Đới',
    scientificName: 'Arbor fructifera',
    family: 'Cây ăn trái lâu năm',
    lightRequirement: 'Nắng ngoài trời thông thoáng, tán dưới che nhẹ khi cây còn nhỏ.',
    waterRequirement: 'Tưới đẫm theo tán gốc 2–3 ngày/lần; không để ngập úng cổ rễ.',
    wateringFrequencyDays: 2,
    soilType: 'Đất thịt pha cát lên mô cao ráo thoát nước tốt, pH 5.5–6.5.',
    temperature: '24°C - 33°C',
    humidity: '65% - 82%',
    fertilizerSchedule: 'Hữu cơ vi sinh + Trichoderma định kỳ đầu & cuối mùa mưa.',
    careLevel: 'Trung bình',
    toxicity: 'An toàn.',
  },
  {
    keywords: ['monstera', 'trầu bà', 'kiểng', 'lan', 'hoa hồng', 'rose', 'orchid'],
    name: 'Cây Cảnh / Trầu Bà Lá Xanh',
    scientificName: 'Araceae / Monstera spp.',
    family: 'Họ Ráy / Cây cảnh nội thất',
    lightRequirement: 'Ánh sáng tán xạ sáng sủa 4–6 giờ, tránh nắng gắt trưa chiếu trực tiếp.',
    waterRequirement: 'Tưới khi bề mặt giá thể khô 3–4cm, trung bình 3 ngày/lần.',
    wateringFrequencyDays: 3,
    soilType: 'Giá thể thoáng rễ gồm xơ dừa, đá perlite, vỏ thông và phân trùn quế.',
    temperature: '20°C - 29°C',
    humidity: '60% - 80%',
    fertilizerSchedule: 'Phân bón lá/gốc hữu cơ pha loãng 15–20 ngày/lần.',
    careLevel: 'Dễ',
    toxicity: 'Nhựa họ Ráy có thể gây kích ứng nhẹ với thú cưng nếu nhai lá.',
  },
];

export async function analyzePlantPhotoOffline(
  imageSource: string,
  focusPart: string,
  _language: Language,
  userHint?: string
): Promise<OfflinePlantScreeningResult> {
  const metrics = await measurePhotoChromaticMetrics(imageSource);
  const hintLower = (userHint || '').toLowerCase();

  const matchedProfile = KNOWN_OFFLINE_CROPS.find(profile =>
    profile.keywords.some(kw => hintLower.includes(kw))
  );

  // Classify dominant leaf chromatic signal
  let matchedDiseaseId: string | null = null;
  let severity: OfflinePlantScreeningResult['severity'] = 'Khỏe mạnh';
  let affectedAreaPercent = 0;

  if (metrics.necroticBrownPct >= 14) {
    matchedDiseaseId = 'dis-1'; // Thán thư / Đốm lá nâu đen
    affectedAreaPercent = Math.min(75, metrics.necroticBrownPct + 6);
    severity = metrics.necroticBrownPct >= 26 ? 'Nghiêm trọng' : 'Trung bình';
  } else if (metrics.chlorosisYellowPct >= 18) {
    matchedDiseaseId = 'dis-3'; // Vàng lá / Stress dinh dưỡng hoặc Greening
    affectedAreaPercent = Math.min(70, metrics.chlorosisYellowPct + 5);
    severity = metrics.chlorosisYellowPct >= 30 ? 'Nghiêm trọng' : 'Trung bình';
  } else if (metrics.palePatchPct >= 22 && metrics.chlorophyllGreenPct < 55) {
    matchedDiseaseId = 'dis-4'; // Rệp sáp dính trắng / Nấm phấn
    affectedAreaPercent = Math.min(60, Math.round(metrics.palePatchPct * 0.8));
    severity = 'Nhẹ';
  }

  const wikiItem = matchedDiseaseId
    ? DISEASE_ENCYCLOPEDIA.find(d => d.id === matchedDiseaseId)
    : undefined;

  const isHealthy = !wikiItem;
  const affectedRounded = Math.max(0, Math.min(100, Math.round(affectedAreaPercent)));

  const baseName = matchedProfile
    ? `${matchedProfile.name} (Sàng lọc ngoại tuyến)`
    : `Mẫu Cây ${focusPart || 'Ngoài Vườn'} (Sàng lọc ảnh cục bộ)`;

  const chromaticSummary = `Chỉ số diệp lục xanh ${metrics.chlorophyllGreenPct}%, vùng ngả vàng ${metrics.chlorosisYellowPct}%, đốm nâu/sẫm ${metrics.necroticBrownPct}%, vùng bạc phấn ${metrics.palePatchPct}%.`;

  const confidence = matchedProfile
    ? 74
    : metrics.chlorophyllGreenPct >= 35 || affectedRounded >= 15
    ? 64
    : 52;

  return {
    isPlant: true,
    confidence,
    name: baseName,
    scientificName: matchedProfile?.scientificName || 'Sàng lọc quang phổ RGB/HSV ngoại tuyến',
    family: matchedProfile?.family || 'Phân tích ngoại tuyến · Chờ AI đám mây xác định loài chi tiết',
    description: `${chromaticSummary} Ảnh đã được lưu hàng đợi IndexedDB — khi có mạng trở lại, hệ thống tự động đối chiếu AI thị giác đám mây để định danh loài chính xác hơn.`,
    identifyingFeatures: [
      `Mức độ phủ xanh diệp lục đo trực tiếp từ ảnh: ${metrics.chlorophyllGreenPct}%`,
      `Vùng có dấu hiệu ngả vàng / thiếu diệp lục: ${metrics.chlorosisYellowPct}%`,
      `Vùng đốm nâu sẫm / hoại tử bề mặt: ${metrics.necroticBrownPct}%`,
      userHint ? `Ghi chú nông dân: "${userHint}"` : `Vùng lấy nét kiểm tra: ${focusPart}`,
    ],
    possibleMatches: KNOWN_OFFLINE_CROPS.slice(0, 3).map((crop, idx) => ({
      name: crop.name,
      scientificName: crop.scientificName,
      confidence: Math.max(35, 62 - idx * 9),
      differenceHint: crop.lightRequirement,
    })),
    uncertainReason:
      'Đang chạy bộ phân tích màu sắc lá ngoại tuyến (0-network). Kết nối mạng để Gemini AI định danh chính xác giống cây và kiểm tra sâu bệnh chuyên sâu.',
    lightRequirement:
      matchedProfile?.lightRequirement || 'Đảm bảo ánh sáng phù hợp loại cây, quan sát độ mở lá vào buổi sáng.',
    waterRequirement:
      matchedProfile?.waterRequirement || 'Kiểm tra độ ẩm đất ở độ sâu 2–3cm trước khi tưới gốc.',
    wateringFrequencyDays: matchedProfile?.wateringFrequencyDays ?? 2,
    soilType: matchedProfile?.soilType || 'Giá thể hữu cơ tơi xốp, thoát nước tốt.',
    temperature: matchedProfile?.temperature || '22°C - 32°C',
    humidity: matchedProfile?.humidity || '60% - 78%',
    fertilizerSchedule:
      matchedProfile?.fertilizerSchedule || 'Bón phân hữu cơ định kỳ 10–14 ngày/lần với liều vừa phải.',
    careLevel: matchedProfile?.careLevel || 'Trung bình',
    toxicity: matchedProfile?.toxicity || 'Quan sát thực tế trước khi sử dụng làm thực phẩm.',
    quickTips: [
      'Không tưới phun lên lá vào chiều muộn nếu phát hiện tỷ lệ đốm nâu/ẩm cao.',
      'Soi kỹ mặt dưới lá non để loại trừ nhện đỏ, bọ trĩ hoặc rệp sáp.',
      'Ảnh hiện tại đã được xếp hàng đồng bộ lên AI đám mây ngay khi thiết bị có kết nối.',
    ],
    isHealthy,
    diseaseName: wikiItem
      ? `Nghi ngờ dấu hiệu ${wikiItem.diseaseName} (Sàng lọc ngoại tuyến)`
      : 'Tán lá xanh ổn định · Chưa thấy tổn thương màu sắc lớn',
    pathogenType: wikiItem ? wikiItem.pathogenType : 'Khỏe mạnh',
    severity,
    affectedAreaPercent: affectedRounded,
    impactAssessment: wikiItem
      ? `Bộ lọc màu sắc phát hiện ${affectedRounded}% diện tích ảnh có biến đổi sắc tố (${chromaticSummary}). Đề xuất áp dụng biện pháp cách ly/sinh học ngay theo Bách khoa bệnh ngoại tuyến.`
      : `Sắc tố xanh chiếm ưu thế (${metrics.chlorophyllGreenPct}%), chưa phát hiện ổ đốm nâu hoặc vàng lá lan rộng.`,
    spreadRisk:
      severity === 'Nghiêm trọng' ? 'high' : severity === 'Trung bình' ? 'medium' : 'low',
    quarantineRecommended: severity === 'Nghiêm trọng' || severity === 'Trung bình',
    urgencyLevel:
      severity === 'Nghiêm trọng' ? 'urgent' : wikiItem ? 'monitor' : 'safe',
    immediateAction: wikiItem
      ? wikiItem.organicSolution[0] || `Cách ly vùng lá tổn thương và theo dõi dấu hiệu ${wikiItem.diseaseName}.`
      : 'Duy trì tưới gốc vào sáng sớm và kiểm tra mặt dưới lá định kỳ.',
    firstAidTiming:
      severity === 'Nghiêm trọng'
        ? 'Ngay trong hôm nay'
        : wikiItem
        ? 'Trong 24 giờ'
        : 'Định kỳ 3–7 ngày',
    symptoms: wikiItem
      ? [...wikiItem.symptoms, chromaticSummary]
      : [
          chromaticSummary,
          'Không ghi nhận vùng hoại tử nâu đen lan rộng trên ảnh vừa chụp.',
        ],
    causes: wikiItem
      ? `Sàng lọc màu sắc ngoại tuyến khớp triệu chứng ${wikiItem.pathogenType.toLowerCase()}. ${chromaticSummary}`
      : 'Đánh giá ngoại tuyến dựa trên cân bằng sắc tố diệp lục.',
    differentialDiagnoses: wikiItem
      ? [
          {
            name: wikiItem.diseaseName,
            pathogenType: wikiItem.pathogenType,
            likelihood: severity === 'Nghiêm trọng' ? 'Cao (sàng lọc màu)' : 'Trung bình',
            distinguishingSign: wikiItem.symptoms[0],
          },
        ]
      : [],
    treatmentSteps: wikiItem
      ? wikiItem.organicSolution.map((sol, idx) => ({
          stepNumber: idx + 1,
          title: `Xử lý sinh học bước ${idx + 1}`,
          detail: sol,
          timing: idx === 0 ? 'Thực hiện trong ngày' : 'Theo dõi sau 48 giờ',
        }))
      : [
          {
            stepNumber: 1,
            title: 'Duy trì quan sát tán lá & ẩm độ gốc',
            detail:
              'Tiếp tục tưới gốc buổi sáng và theo dõi mặt dưới lá 2 lần/tuần; ảnh sẽ được AI đám mây đối chiếu lại khi có mạng.',
            timing: 'Định kỳ 3–7 ngày',
          },
        ],
    organicTreatment: wikiItem
      ? wikiItem.organicSolution
      : ['Phun phòng dầu Neem sinh học pha loãng 15 ngày/lần vào chiều mát.'],
    chemicalTreatment: wikiItem ? wikiItem.chemicalSolution : [],
    prevention: wikiItem
      ? wikiItem.prevention
      : [
          'Tưới gốc buổi sáng sớm, giữ tán lá thông thoáng.',
          'Kiểm tra lại bằng AI đám mây khi về vùng có sóng Wifi/4G.',
        ],
    followUpDays: wikiItem ? 3 : 7,
    isOfflineScreening: true,
    chromaticMetrics: metrics,
  };
}

// ============================================================================
// AUTO CLOUD SYNC ENGINE (CAUSAL DRAIN + IDEMPOTENT RETRY)
// ============================================================================

const CAUSAL_PRIORITY: Record<OutboxMutationKind, number> = {
  plantSync: 1,
  carePlan: 2,
  growthJournal: 3,
  careTaskComplete: 4,
  diagnosisRecord: 5,
  plantScan: 6,
};

let syncInFlight: Promise<SyncFlushSummary> | null = null;

async function buildCloudSqlHeaders(user: User | null): Promise<Record<string, string>> {
  if (user) {
    try {
      const token = await user.getIdToken();
      return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
    } catch {}
  }
  return { 'Content-Type': 'application/json', 'x-user-id': 'current_farmer' };
}

export async function syncOfflineOutbox(options: {
  user: User | null;
  onJournalSynced?: (localRecord: OfflinePendingJournalRecord) => void;
  onScanRefined?: (scanRecord: OfflineScanRecord) => void;
}): Promise<SyncFlushSummary> {
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async (): Promise<SyncFlushSummary> => {
    const rawQueue = await getPendingOutboxItems();
    const queue = [...rawQueue].sort((a, b) => {
      const pDiff = (CAUSAL_PRIORITY[a.kind] || 99) - (CAUSAL_PRIORITY[b.kind] || 99);
      if (pDiff !== 0) return pDiff;
      return a.createdAtMs - b.createdAtMs;
    });
    const localJournals = await getLocalPendingJournals();
    const scans = await getOfflineScanRecords();
    const localPlants = await getLocalPlantsSnapshot();

    let syncedCount = 0;
    let failedCount = 0;
    const refinedScans: OfflineScanRecord[] = [];

    for (const item of queue) {
      try {
        if (item.kind === 'plantSync') {
          const payload = item.payload as QueuedPlantSyncPayload;
          if (payload.action === 'create') {
            const headers = await buildCloudSqlHeaders(options.user);
            const res = await fetch('/api/care-plans', {
              method: 'POST',
              headers: {
                ...headers,
                'X-Idempotency-Key': item.clientMutationId,
              },
              body: JSON.stringify({
                plantName: payload.plantName,
                scientificName: payload.species,
                location: payload.location,
                sunlight: payload.sunlight || 'partial_sun',
                wateringFrequencyDays: payload.wateringFrequencyDays,
                fertilizingFrequencyDays: payload.fertilizingFrequencyDays,
                specialCareNotes: payload.notes,
              }),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
          } else if (options.user) {
            const entryDate = payload.occurredAtIso.slice(0, 10);
            const validPlantId = /^[a-zA-Z0-9_\-]+$/.test(payload.plantId)
              ? payload.plantId
              : `plant_${Date.now()}`;
            await createGrowthJournalEntry(options.user, {
              plantId: validPlantId,
              plantName: payload.plantName.slice(0, 120),
              entryDate,
              notes: (payload.notes || `Cập nhật chăm sóc (${payload.action})`).slice(0, 1400),
              vitalityStatus: 'thriving',
              soilMoisturePercent: Math.round(
                Math.max(0, Math.min(100, payload.soilMoisturePercent))
              ),
              tags: [
                payload.action === 'water'
                  ? 'Tưới nước'
                  : payload.action === 'fertilize'
                  ? 'Bón phân'
                  : 'Cập nhật độ ẩm',
              ],
            });
          }

          const matchingPlant = localPlants.find(p => p.id === payload.plantId);
          if (matchingPlant) {
            await idbPut(STORE_LOCAL_PLANTS, LS_PLANTS_FALLBACK, {
              ...matchingPlant,
              pendingCloudSync: false,
            });
          }
          await removeOutboxItem(item.id);
          syncedCount++;
        } else if (item.kind === 'carePlan') {
          const payload = item.payload as QueuedCarePlanPayload;
          const headers = await buildCloudSqlHeaders(options.user);
          const res = await fetch('/api/care-plans', {
            method: 'POST',
            headers: {
              ...headers,
              'X-Idempotency-Key': item.clientMutationId,
            },
            body: JSON.stringify(payload),
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          await removeOutboxItem(item.id);
          syncedCount++;
        } else if (item.kind === 'careTaskComplete') {
          const payload = item.payload as QueuedCareTaskCompletePayload;
          const headers = await buildCloudSqlHeaders(options.user);
          const res = await fetch(`/api/care-tasks/${payload.taskId}/complete`, {
            method: 'POST',
            headers: {
              ...headers,
              'X-Idempotency-Key': item.clientMutationId,
            },
            body: JSON.stringify({ notes: payload.notes }),
          });
          if (!res.ok && res.status !== 404) {
            throw new Error(`HTTP ${res.status}`);
          }
          await removeOutboxItem(item.id);
          syncedCount++;
        } else if (item.kind === 'growthJournal') {
          // Cloud Growth Journal requires an authenticated Firebase user
          if (!options.user) continue;

          const input = item.payload as GrowthJournalInput;
          await createGrowthJournalEntry(options.user, input);
          await removeOutboxItem(item.id);

          const matchingJournal = localJournals.find(
            j => `outbox_${j.id}` === item.id || j.clientMutationId === item.clientMutationId
          );
          if (matchingJournal) {
            await idbDelete(STORE_LOCAL_JOURNALS, LS_JOURNALS_FALLBACK, matchingJournal.id);
            options.onJournalSynced?.(matchingJournal);
          }
          syncedCount++;
        } else if (item.kind === 'plantScan') {
          const payload = item.payload as QueuedPlantScanPayload;
          const res = await fetch('/api/gemini/plant-vision', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Idempotency-Key': item.clientMutationId,
            },
            body: JSON.stringify({
              imageBase64: payload.imageBase64,
              language: payload.language,
              focusPart: payload.focusPart,
              userHint: payload.userHint || undefined,
            }),
          });
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          const data = await res.json();
          if (!data?.result) {
            throw new Error('Empty AI vision response');
          }

          const existingScan = scans.find(s => s.id === payload.scanId);
          const updatedScan: OfflineScanRecord = {
            id: payload.scanId,
            clientMutationId: item.clientMutationId,
            createdAtMs: existingScan?.createdAtMs || item.createdAtMs,
            focusPart: payload.focusPart,
            userHint: payload.userHint,
            thumbnailDataUrl: payload.thumbnailDataUrl,
            chromaticMetrics: existingScan?.chromaticMetrics || {
              chlorophyllGreenPct: 60,
              chlorosisYellowPct: 10,
              necroticBrownPct: 10,
              palePatchPct: 5,
              avgBrightnessPct: 50,
              sampledPixels: 4096,
            },
            offlinePlantName: payload.offlineSummaryName,
            offlineDiseaseName: payload.offlineDiseaseName,
            offlineSeverity: existingScan?.offlineSeverity || 'Khỏe mạnh',
            status: 'refined_by_ai',
            refinedResult: data.result as Record<string, unknown>,
            syncedAtMs: Date.now(),
          };
          await idbPut(STORE_OFFLINE_SCANS, LS_SCANS_FALLBACK, updatedScan);
          await removeOutboxItem(item.id);
          refinedScans.push(updatedScan);
          options.onScanRefined?.(updatedScan);
          syncedCount++;
        } else if (item.kind === 'diagnosisRecord') {
          if (!options.user) continue;
          const payload = item.payload as DiagnosisPayload;
          await saveDiagnosisToFirestore(options.user, payload);
          await removeOutboxItem(item.id);
          syncedCount++;
        }
      } catch (err) {
        failedCount++;
        const nextAttempts = item.attempts + 1;
        const backoffMs = Math.min(300_000, 1000 * Math.pow(2, nextAttempts));
        const updatedItem: OutboxMutationItem = {
          ...item,
          attempts: nextAttempts,
          nextRetryAtMs: Date.now() + backoffMs,
          status: 'failed',
          lastError: err instanceof Error ? err.message : 'Sync deferred',
        };
        await idbPut(STORE_OUTBOX, LS_OUTBOX_FALLBACK, updatedItem);
      }
    }

    const remaining = await getPendingOutboxItems();
    dispatchOutboxUpdated();

    return {
      syncedCount,
      failedCount,
      remainingCount: remaining.length,
      refinedScans,
    };
  })();

  try {
    return await syncInFlight;
  } finally {
    syncInFlight = null;
  }
}
