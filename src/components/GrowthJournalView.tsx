import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import {
  compressJournalPhoto,
  createGrowthJournalEntry,
  deleteGrowthJournalEntry,
  GrowthJournalRecord,
  JournalVitalityStatus,
  subscribeUserGrowthJournals,
  updateGrowthJournalEntry,
} from '../lib/firebaseGrowthJournal';
import {
  BookOpenText,
  Calendar,
  Camera,
  Check,
  Droplets,
  Edit3,
  Image as ImageIcon,
  Leaf,
  Loader2,
  LogIn,
  Plus,
  QrCode,
  Ruler,
  ScanLine,
  Search,
  Sprout,
  Trash2,
  X,
} from 'lucide-react';
import { PlantQrLabelModal } from './PlantQrLabelModal';
import { QrPlantScannerModal } from './QrPlantScannerModal';

interface GrowthJournalViewProps {
  initialPlantId?: string | null;
  scanNonce?: number;
  onClearInitialPlantId?: () => void;
}

const getTodayLocalDate = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const QUICK_TAGS_BY_LANG: Record<string, string[]> = {
  vi: ['Ra chồi non', 'Đang ra nụ', 'Đất đủ ẩm', 'Bón hữu cơ', 'Tỉa lá già', 'Không sâu bệnh'],
  en: ['New shoots', 'Budding', 'Moist soil', 'Organic feed', 'Pruned', 'Pest-free'],
  zh: ['长出新芽', '正在花芽', '土壤湿润', '施有机肥', '修剪老叶', '无病虫害'],
  km: ['ដុះត្រួយថ្មី', 'ចេញផ្កា', 'ដីមានសំណើម', 'ដាក់ជីសរីរាង្គ', 'កាត់ស្លឹកចាស់', 'គ្មានសត្វល្អិត'],
  ja: ['新芽確認', 'つぼみ発見', '適度な土壌水分', '有機施肥', '剪定済み', '病害虫なし'],
};

export const GrowthJournalView: React.FC<GrowthJournalViewProps> = ({
  initialPlantId,
  scanNonce = 0,
  onClearInitialPlantId,
}) => {
  const { plants, weather, addGrowthEntry, t, language, localeTag } = useApp();
  const { user, authReady, isSigningIn, signInWithGoogle } = useFirebaseAuth();

  const [entries, setEntries] = useState<GrowthJournalRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);

  // Filters & UI state
  const [filterPlantId, setFilterPlantId] = useState<string>(initialPlantId || 'all');
  const [filterVitality, setFilterVitality] = useState<'all' | JournalVitalityStatus>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showComposer, setShowComposer] = useState<boolean>(false);
  const [editingEntry, setEditingEntry] = useState<GrowthJournalRecord | null>(null);
  const [focusedEntry, setFocusedEntry] = useState<GrowthJournalRecord | null>(null);
  const [scannedPlantBannerId, setScannedPlantBannerId] = useState<string | null>(initialPlantId || null);
  const [showQrScannerModal, setShowQrScannerModal] = useState<boolean>(false);
  const [showQrLabelModal, setShowQrLabelModal] = useState<boolean>(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{ src: string; caption: string } | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [statusNotice, setStatusNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Composer form fields
  const defaultPlantId = initialPlantId && plants.some(p => p.id === initialPlantId)
    ? initialPlantId
    : plants[0]?.id || '';
  const [formPlantId, setFormPlantId] = useState<string>(defaultPlantId);
  const [formDate, setFormDate] = useState<string>(getTodayLocalDate());
  const [formVitality, setFormVitality] = useState<JournalVitalityStatus>('thriving');
  const [formNotes, setFormNotes] = useState<string>('');
  const [formObservations, setFormObservations] = useState<string>('');
  const [formHeight, setFormHeight] = useState<string>('');
  const [formLeafCount, setFormLeafCount] = useState<string>('');
  const [formMoisture, setFormMoisture] = useState<string>('');
  const [formPhoto, setFormPhoto] = useState<string>('');
  const [formTags, setFormTags] = useState<string[]>([]);
  const [isCompressingPhoto, setIsCompressingPhoto] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const pendingQrOpenPlantIdRef = useRef<string | null>(
    initialPlantId && scanNonce > 0 ? initialPlantId : null
  );

  const focusPlantFromQr = (plantId: string) => {
    setFilterPlantId(plantId);
    setFilterVitality('all');
    setSearchQuery('');
    setFormPlantId(plantId);
    setScannedPlantBannerId(plantId);
    pendingQrOpenPlantIdRef.current = plantId;
  };

  useEffect(() => {
    if (initialPlantId) {
      setFilterPlantId(initialPlantId);
      setFormPlantId(initialPlantId);
      setScannedPlantBannerId(initialPlantId);
      if (scanNonce > 0) {
        setFilterVitality('all');
        setSearchQuery('');
        pendingQrOpenPlantIdRef.current = initialPlantId;
      }
    }
  }, [initialPlantId, scanNonce]);

  useEffect(() => {
    if (!formPlantId && plants.length > 0) {
      setFormPlantId(plants[0].id);
    }
  }, [plants, formPlantId]);

  // Real-time Firestore listener
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setEntries([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setFirestoreError(null);
    const unsubscribe = subscribeUserGrowthJournals(
      user.uid,
      records => {
        setEntries(records);
        setIsLoading(false);
      },
      err => {
        setIsLoading(false);
        const rawMsg = err.message || '';
        if (rawMsg.toLowerCase().includes('quota')) {
          setFirestoreError('Firestore daily free quota reached. Entries will resume after quota reset.');
        } else {
          setFirestoreError('Unable to sync growth journal entries from Firestore right now.');
        }
      }
    );

    return () => unsubscribe();
  }, [authReady, user]);

  const showToastNotice = (type: 'success' | 'error', text: string) => {
    setStatusNotice({ type, text });
    window.setTimeout(() => {
      setStatusNotice(prev => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const vitalityLabels: Record<JournalVitalityStatus, string> = {
    thriving: t('journalVitalityThriving'),
    flowering: t('journalVitalityFlowering'),
    steady: t('journalVitalitySteady'),
    needs_care: t('journalVitalityNeedsCare'),
  };

  const vitalityColorClasses: Record<JournalVitalityStatus, string> = {
    thriving: 'text-emerald-700 dark:text-emerald-400',
    flowering: 'text-amber-700 dark:text-amber-400',
    steady: 'text-sky-700 dark:text-sky-400',
    needs_care: 'text-rose-700 dark:text-rose-400',
  };

  const quickTags = QUICK_TAGS_BY_LANG[language] || QUICK_TAGS_BY_LANG.vi;

  const openComposerForPlant = (plantId?: string) => {
    const targetId =
      plantId ||
      (filterPlantId !== 'all' ? filterPlantId : plants[0]?.id || '');
    const targetPlant = plants.find(p => p.id === targetId);
    setEditingEntry(null);
    setFormPlantId(targetId);
    setFormDate(getTodayLocalDate());
    setFormVitality('thriving');
    setFormNotes('');
    setFormObservations('');
    setFormHeight('');
    setFormLeafCount('');
    setFormMoisture(
      targetPlant?.soilMoisturePercent !== undefined
        ? String(targetPlant.soilMoisturePercent)
        : ''
    );
    setFormPhoto('');
    setFormTags([]);
    setShowComposer(true);
  };

  const openNewComposer = () => openComposerForPlant();

  // Open latest entry (or composer if none yet) automatically when arriving via a QR scan
  useEffect(() => {
    if (!authReady || !user || isLoading) return;
    const pendingPlantId = pendingQrOpenPlantIdRef.current;
    if (!pendingPlantId) return;

    pendingQrOpenPlantIdRef.current = null;
    const latestMatch = entries.find(e => e.plantId === pendingPlantId);
    if (latestMatch) {
      setFocusedEntry(latestMatch);
    } else {
      openComposerForPlant(pendingPlantId);
    }
  }, [authReady, user, isLoading, entries, filterPlantId]);

  const openEditComposer = (entry: GrowthJournalRecord) => {
    setEditingEntry(entry);
    setFormPlantId(entry.plantId);
    setFormDate(entry.entryDate);
    setFormVitality(entry.vitalityStatus);
    setFormNotes(entry.notes);
    setFormObservations(entry.observations || '');
    setFormHeight(entry.heightCm !== undefined ? String(entry.heightCm) : '');
    setFormLeafCount(entry.leafCount !== undefined ? String(entry.leafCount) : '');
    setFormMoisture(
      entry.soilMoisturePercent !== undefined ? String(entry.soilMoisturePercent) : ''
    );
    setFormPhoto(entry.photoDataUrl || '');
    setFormTags(entry.tags || []);
    setShowComposer(true);
  };

  const handlePhotoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsCompressingPhoto(true);
    try {
      const compressed = await compressJournalPhoto(file);
      if (compressed) {
        setFormPhoto(compressed);
      } else {
        showToastNotice('error', 'Could not process the selected photo.');
      }
    } catch {
      showToastNotice('error', 'Failed to read selected photo.');
    } finally {
      setIsCompressingPhoto(false);
    }
  };

  const toggleTag = (tag: string) => {
    setFormTags(prev => {
      if (prev.includes(tag)) {
        return prev.filter(item => item !== tag);
      }
      if (prev.length >= 6) return prev;
      return [...prev, tag];
    });
  };

  const handleSubmitEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signInWithGoogle();
      return;
    }

    const trimmedNotes = formNotes.trim();
    if (!trimmedNotes) {
      showToastNotice('error', t('journalNotesLabel'));
      return;
    }

    const selectedPlant = plants.find(p => p.id === formPlantId);
    const plantName =
      editingEntry?.plantName || selectedPlant?.name || plants[0]?.name || 'Garden Plant';
    const targetPlantId = editingEntry?.plantId || selectedPlant?.id || formPlantId || 'plant_general';

    const parsedHeight =
      formHeight.trim() !== '' && Number.isFinite(Number(formHeight))
        ? Math.max(0, Math.min(5000, Number(formHeight)))
        : undefined;
    const parsedLeafCount =
      formLeafCount.trim() !== '' && Number.isFinite(Number(formLeafCount))
        ? Math.max(0, Math.min(10000, Math.round(Number(formLeafCount))))
        : undefined;
    const parsedMoisture =
      formMoisture.trim() !== '' && Number.isFinite(Number(formMoisture))
        ? Math.max(0, Math.min(100, Math.round(Number(formMoisture))))
        : undefined;

    const weatherSnapshot = `${weather.city.split('/')[0].trim()} · ${weather.temp}°C · ${weather.humidity}%`;

    setIsSubmitting(true);
    try {
      if (editingEntry) {
        await updateGrowthJournalEntry(editingEntry.id, {
          entryDate: formDate,
          notes: trimmedNotes,
          observations: formObservations.trim() || undefined,
          vitalityStatus: formVitality,
          weatherSnapshot: editingEntry.weatherSnapshot || weatherSnapshot,
          heightCm: parsedHeight,
          leafCount: parsedLeafCount,
          soilMoisturePercent: parsedMoisture,
          photoDataUrl: formPhoto,
          tags: formTags,
        });
        showToastNotice('success', t('journalUpdateBtn'));
      } else {
        await createGrowthJournalEntry(user, {
          plantId: targetPlantId,
          plantName,
          entryDate: formDate,
          notes: trimmedNotes,
          observations: formObservations.trim() || undefined,
          vitalityStatus: formVitality,
          weatherSnapshot,
          heightCm: parsedHeight,
          leafCount: parsedLeafCount,
          soilMoisturePercent: parsedMoisture,
          photoDataUrl: formPhoto || undefined,
          tags: formTags,
        });

        // Mirror metric snapshot into My Garden timeline when matching plant exists
        if (selectedPlant) {
          addGrowthEntry(selectedPlant.id, {
            date: new Date(`${formDate}T12:00:00`).toISOString(),
            heightCm: parsedHeight ?? (selectedPlant.growthHistory[selectedPlant.growthHistory.length - 1]?.heightCm || 30),
            leafCount: parsedLeafCount ?? (selectedPlant.growthHistory[selectedPlant.growthHistory.length - 1]?.leafCount || 12),
            healthScore:
              formVitality === 'thriving' || formVitality === 'flowering'
                ? 96
                : formVitality === 'steady'
                ? 88
                : 70,
            photoUrl: formPhoto || undefined,
            notes: trimmedNotes.slice(0, 200),
          });
        }
        showToastNotice('success', t('journalSaveBtn'));
      }

      setShowComposer(false);
      setEditingEntry(null);
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.toLowerCase().includes('quota')) {
        showToastNotice('error', 'Firestore quota exceeded. Please try again tomorrow.');
      } else {
        showToastNotice('error', 'Could not save journal entry to Firestore. Check connection & permissions.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    try {
      await deleteGrowthJournalEntry(entryId);
      setConfirmDeleteId(null);
      showToastNotice('success', t('journalDeleteAction'));
    } catch {
      showToastNotice('error', 'Could not delete journal entry from Firestore.');
    }
  };

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter(entry => {
      if (filterPlantId !== 'all' && entry.plantId !== filterPlantId) return false;
      if (filterVitality !== 'all' && entry.vitalityStatus !== filterVitality) return false;
      if (q) {
        const haystack = [
          entry.plantName,
          entry.notes,
          entry.observations || '',
          ...(entry.tags || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [entries, filterPlantId, filterVitality, searchQuery]);

  const metrics = useMemo(() => {
    const photosCount = entries.filter(e => Boolean(e.photoDataUrl)).length;
    const uniquePlants = new Set(entries.map(e => e.plantId)).size;
    const latestDate = entries[0]?.entryDate
      ? new Date(`${entries[0].entryDate}T12:00:00`).toLocaleDateString(localeTag, {
          day: '2-digit',
          month: '2-digit',
        })
      : '—';
    return {
      total: entries.length,
      photosCount,
      uniquePlants,
      latestDate,
    };
  }, [entries, localeTag]);

  const formatEntryDate = (isoDate: string) => {
    try {
      return new Date(`${isoDate}T12:00:00`).toLocaleDateString(localeTag, {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return isoDate;
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Page Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-zinc-800">
        <div className="space-y-1 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-zinc-50 text-balance">
            {t('journalTitle')}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {t('journalSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowQrScannerModal(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 text-sm font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ScanLine className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{t('qrScanBtn')}</span>
          </button>

          {plants.length > 0 && (
            <button
              type="button"
              onClick={() => setShowQrLabelModal(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 text-sm font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <QrCode className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{t('qrLabelsBtn')}</span>
            </button>
          )}

          {user ? (
            <button
              type="button"
              onClick={openNewComposer}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{t('journalNewEntryBtn')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={signInWithGoogle}
              disabled={isSigningIn}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {isSigningIn ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <LogIn className="w-4 h-4 shrink-0" />
              )}
              <span>{t('journalSignInBtn')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Scanned QR Plant Banner */}
      {scannedPlantBannerId && (() => {
        const scannedPlant = plants.find(p => p.id === scannedPlantBannerId);
        const latestScannedEntry = entries.find(e => e.plantId === scannedPlantBannerId);
        const displayName = scannedPlant?.name || latestScannedEntry?.plantName || scannedPlantBannerId;
        return (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-900/70 text-emerald-700 dark:text-emerald-300 shrink-0">
                <QrCode className="w-4 h-4" />
              </div>
              <span className="text-sm font-bold text-emerald-950 dark:text-emerald-100 truncate">
                {t('qrBannerScannedTitle', { name: displayName })}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {latestScannedEntry && (
                <button
                  type="button"
                  onClick={() => setFocusedEntry(latestScannedEntry)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {t('qrBannerOpenLatestBtn')}
                </button>
              )}
              {user && (
                <button
                  type="button"
                  onClick={() => openComposerForPlant(scannedPlantBannerId)}
                  className="px-3 py-1.5 rounded-lg border border-emerald-600 text-emerald-800 dark:text-emerald-200 text-xs font-semibold hover:bg-emerald-100/70 dark:hover:bg-emerald-900/50 cursor-pointer"
                >
                  {t('qrBannerLogTodayBtn')}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setScannedPlantBannerId(null);
                  setFilterPlantId('all');
                  onClearInitialPlantId?.();
                }}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                {t('qrBannerShowAllBtn')}
              </button>
            </div>
          </div>
        );
      })()}

      {/* Status Notification Bar */}
      {statusNotice && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs sm:text-sm font-medium ${
            statusNotice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          <span>{statusNotice.text}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            aria-label={t('close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {firestoreError && (
        <div className="px-4 py-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
          {firestoreError}
        </div>
      )}

      {/* Clean Single-Elevation Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            {t('journalMetricEntries')}
          </div>
          <div className="mt-1 text-2xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums">
            {metrics.total}
          </div>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            {t('journalMetricPhotos')}
          </div>
          <div className="mt-1 text-2xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums">
            {metrics.photosCount}
          </div>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            {t('journalMetricPlants')}
          </div>
          <div className="mt-1 text-2xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums">
            {metrics.uniquePlants}
          </div>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            {t('journalMetricLatest')}
          </div>
          <div className="mt-1 text-xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums truncate">
            {metrics.latestDate}
          </div>
        </div>
      </div>

      {/* Sign-in Prompt when unauthenticated */}
      {!user && authReady && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="space-y-1.5 max-w-2xl">
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
              {t('journalSignInTitle')}
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {t('journalSignInDesc')}
            </p>
          </div>
          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={isSigningIn}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {isSigningIn ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <LogIn className="w-4 h-4" />
            )}
            <span>{t('journalSignInBtn')}</span>
          </button>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      {user && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Search & Plant Selector */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder={t('journalSearchPlaceholder')}
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label={t('journalFilterPlantLabel')}
                  value={filterPlantId}
                  onChange={e => {
                    setFilterPlantId(e.target.value);
                    if (e.target.value === 'all') {
                      onClearInitialPlantId?.();
                    }
                  }}
                  className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm font-medium text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="all">{t('journalAllPlants')}</option>
                  {plants.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Segmented Vitality Filter Controls */}
            <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-xl overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'all', label: t('journalVitalityAll') },
                  { id: 'thriving', label: t('journalVitalityThriving') },
                  { id: 'flowering', label: t('journalVitalityFlowering') },
                  { id: 'steady', label: t('journalVitalitySteady') },
                  { id: 'needs_care', label: t('journalVitalityNeedsCare') },
                ] as const
              ).map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilterVitality(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    filterVitality === opt.id
                      ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 shadow-xs'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Composer Modal / Drawer */}
      {showComposer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-5">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 z-10 bg-white dark:bg-zinc-900 px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <BookOpenText className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-50">
                  {editingEntry ? t('journalFormTitleEdit') : t('journalFormTitleCreate')}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowComposer(false)}
                className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                aria-label={t('close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitEntry} className="p-5 space-y-5">
              {/* Plant & Observation Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {t('journalPlantSelectLabel')}
                  </label>
                  <select
                    value={formPlantId}
                    onChange={e => setFormPlantId(e.target.value)}
                    disabled={Boolean(editingEntry)}
                    className="w-full px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 disabled:opacity-60"
                  >
                    {plants.length === 0 ? (
                      <option value="plant_general">Garden Plant</option>
                    ) : (
                      plants.map(p => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {t('journalDateLabel')}
                  </label>
                  <input
                    type="date"
                    value={formDate}
                    onChange={e => setFormDate(e.target.value)}
                    required
                    className="w-full px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 tabular-nums"
                  />
                </div>
              </div>

              {/* Vitality Status Selector */}
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  {t('journalVitalityLabel')}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'thriving', label: t('journalVitalityThriving') },
                      { id: 'flowering', label: t('journalVitalityFlowering') },
                      { id: 'steady', label: t('journalVitalitySteady') },
                      { id: 'needs_care', label: t('journalVitalityNeedsCare') },
                    ] as const
                  ).map(v => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setFormVitality(v.id)}
                      className={`px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap truncate ${
                        formVitality === v.id
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700'
                      }`}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Daily Notes */}
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  {t('journalNotesLabel')}
                </label>
                <textarea
                  rows={3}
                  maxLength={1500}
                  required
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  placeholder={t('journalNotesPlaceholder')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Observations */}
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  {t('journalObservationsLabel')}
                </label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={formObservations}
                  onChange={e => setFormObservations(e.target.value)}
                  placeholder={t('journalObservationsPlaceholder')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Quick Tags (Max 6) */}
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  {t('journalTagsLabel')}
                </label>
                <div className="flex flex-wrap gap-2">
                  {quickTags.map(tag => {
                    const active = formTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-800 dark:text-emerald-300'
                            : 'bg-zinc-50 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700'
                        }`}
                      >
                        {active ? `✓ ${tag}` : `+ ${tag}`}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Measurements */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    {t('journalHeightLabel')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    step="0.5"
                    value={formHeight}
                    onChange={e => setFormHeight(e.target.value)}
                    placeholder="35"
                    className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    {t('journalLeafCountLabel')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={formLeafCount}
                    onChange={e => setFormLeafCount(e.target.value)}
                    placeholder="18"
                    className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    {t('journalMoistureLabel')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={formMoisture}
                    onChange={e => setFormMoisture(e.target.value)}
                    placeholder="65"
                    className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 tabular-nums"
                  />
                </div>
              </div>

              {/* Photo Attachment */}
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  {t('journalPhotoLabel')}
                </label>

                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoFileSelected}
                  className="hidden"
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoFileSelected}
                  className="hidden"
                />

                {formPhoto ? (
                  <div className="relative rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800">
                    <img
                      src={formPhoto}
                      alt={t('journalPhotoLabel')}
                      referrerPolicy="no-referrer"
                      className="w-full h-56 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setFormPhoto('')}
                      className="absolute top-2.5 right-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/75 text-white text-xs font-medium hover:bg-black cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>{t('journalPhotoRemove')}</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={isCompressingPhoto}
                      onClick={() => cameraInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer whitespace-nowrap"
                    >
                      <Camera className="w-4 h-4 text-emerald-600" />
                      <span>{t('journalPhotoCamera')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isCompressingPhoto}
                      onClick={() => galleryInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer whitespace-nowrap"
                    >
                      <ImageIcon className="w-4 h-4 text-emerald-600" />
                      <span>{t('journalPhotoUpload')}</span>
                    </button>
                    {isCompressingPhoto && (
                      <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Submit Footer */}
              <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowComposer(false)}
                  className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || isCompressingPhoto}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{t('journalSavingBtn')}</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>{editingEntry ? t('journalUpdateBtn') : t('journalSaveBtn')}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Loading Skeletons */}
      {user && isLoading && (
        <div className="space-y-4">
          {[1, 2, 3].map(i => (
            <div
              key={i}
              className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 animate-pulse space-y-3"
            >
              <div className="h-4 bg-zinc-200 dark:bg-zinc-800 rounded w-1/3" />
              <div className="h-3 bg-zinc-200 dark:bg-zinc-800 rounded w-3/4" />
              <div className="h-3 bg-zinc-200 dark:bg-zinc-800 rounded w-1/2" />
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {user && !isLoading && filteredEntries.length === 0 && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-8 sm:p-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
            <Sprout className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
              {t('journalEmptyTitle')}
            </h3>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {t('journalEmptyDesc')}
            </p>
          </div>
          <button
            type="button"
            onClick={openNewComposer}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t('journalEmptyCta')}</span>
          </button>
        </div>
      )}

      {/* Journal Entries Timeline */}
      {user && !isLoading && filteredEntries.length > 0 && (
        <div className="space-y-4">
          {filteredEntries.map(entry => {
            const matchedPlant = plants.find(p => p.id === entry.plantId);
            const hasPhoto = Boolean(entry.photoDataUrl) && !brokenImages[entry.id];

            return (
              <article
                key={entry.id}
                className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 transition-colors"
              >
                <div className="flex flex-col lg:flex-row gap-5">
                  {/* Photo Column when present */}
                  {entry.photoDataUrl && (
                    <div className="lg:w-56 shrink-0">
                      {hasPhoto ? (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxPhoto({
                              src: entry.photoDataUrl!,
                              caption: `${entry.plantName} · ${formatEntryDate(entry.entryDate)}`,
                            })
                          }
                          className="w-full h-44 lg:h-40 rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 block cursor-zoom-in bg-zinc-100 dark:bg-zinc-800"
                        >
                          <img
                            src={entry.photoDataUrl}
                            alt={`${entry.plantName} ${entry.entryDate}`}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImages(prev => ({ ...prev, [entry.id]: true }))
                            }
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ) : (
                        <div className="w-full h-40 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-800 flex flex-col items-center justify-center gap-1.5 text-zinc-400">
                          <Sprout className="w-6 h-6" />
                          <span className="text-xs font-medium">{entry.plantName}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Entry Content Column */}
                  <div className="flex-1 min-w-0 space-y-3">
                    {/* Header & Clean Unboxed Metadata */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <h3 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-50 truncate">
                          {matchedPlant?.name || entry.plantName}
                        </h3>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Calendar className="w-3.5 h-3.5" />
                            {formatEntryDate(entry.entryDate)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold ${vitalityColorClasses[entry.vitalityStatus]}`}>
                            {vitalityLabels[entry.vitalityStatus]}
                          </span>
                          {entry.weatherSnapshot && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">{entry.weatherSnapshot}</span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Edit & Delete Actions */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditComposer(entry)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{t('journalEditAction')}</span>
                        </button>

                        {confirmDeleteId === entry.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteEntry(entry.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer whitespace-nowrap"
                            >
                              {t('journalConfirmDelete')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1.5 rounded-lg text-xs font-medium text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                            >
                              {t('cancel')}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(entry.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer whitespace-nowrap"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t('journalDeleteAction')}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Daily Notes */}
                    <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-line">
                      {entry.notes}
                    </p>

                    {/* Detailed Observations */}
                    {entry.observations && (
                      <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                          {t('journalObservationsLabel')}:{' '}
                        </span>
                        <span>{entry.observations}</span>
                      </div>
                    )}

                    {/* Numeric Measurements & Unboxed Tags */}
                    {(entry.heightCm !== undefined ||
                      entry.leafCount !== undefined ||
                      entry.soilMoisturePercent !== undefined ||
                      (entry.tags && entry.tags.length > 0)) && (
                      <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                        {entry.heightCm !== undefined && (
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Ruler className="w-3.5 h-3.5 text-zinc-400" />
                            <span>{entry.heightCm} cm</span>
                          </span>
                        )}
                        {entry.leafCount !== undefined && (
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Leaf className="w-3.5 h-3.5 text-zinc-400" />
                            <span>
                              {entry.leafCount} {t('journalLeafCountLabel').toLowerCase()}
                            </span>
                          </span>
                        )}
                        {entry.soilMoisturePercent !== undefined && (
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Droplets className="w-3.5 h-3.5 text-zinc-400" />
                            <span>{entry.soilMoisturePercent}%</span>
                          </span>
                        )}
                        {entry.tags && entry.tags.length > 0 && (
                          <span className="text-zinc-500 dark:text-zinc-400">
                            {entry.tags.join(' · ')}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Focused Growth Journal Entry Modal (Opened directly via QR scan) */}
      {focusedEntry && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          onClick={() => setFocusedEntry(null)}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl max-w-2xl w-full shadow-2xl overflow-hidden my-auto"
          >
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-extrabold text-zinc-900 dark:text-zinc-50 truncate">
                  {plants.find(p => p.id === focusedEntry.plantId)?.name || focusedEntry.plantName}
                </h3>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="tabular-nums">{formatEntryDate(focusedEntry.entryDate)}</span>
                  <span aria-hidden="true">·</span>
                  <span className={`font-semibold ${vitalityColorClasses[focusedEntry.vitalityStatus]}`}>
                    {vitalityLabels[focusedEntry.vitalityStatus]}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFocusedEntry(null)}
                aria-label={t('close')}
                className="p-2 rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[72vh] overflow-y-auto">
              {focusedEntry.photoDataUrl && !brokenImages[focusedEntry.id] && (
                <div className="rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-800">
                  <img
                    src={focusedEntry.photoDataUrl}
                    alt={focusedEntry.plantName}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setBrokenImages(prev => ({ ...prev, [focusedEntry.id]: true }))
                    }
                    className="w-full max-h-72 object-cover"
                  />
                </div>
              )}

              <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-line">
                {focusedEntry.notes}
              </p>

              {focusedEntry.observations && (
                <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-800 text-xs sm:text-sm text-zinc-700 dark:text-zinc-300">
                  <span className="font-bold block mb-1">{t('journalObservationsLabel')}</span>
                  <span>{focusedEntry.observations}</span>
                </div>
              )}

              {(focusedEntry.heightCm !== undefined ||
                focusedEntry.leafCount !== undefined ||
                focusedEntry.soilMoisturePercent !== undefined ||
                (focusedEntry.tags && focusedEntry.tags.length > 0)) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-600 dark:text-zinc-400 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  {focusedEntry.heightCm !== undefined && (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Ruler className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{focusedEntry.heightCm} cm</span>
                    </span>
                  )}
                  {focusedEntry.leafCount !== undefined && (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Leaf className="w-3.5 h-3.5 text-zinc-400" />
                      <span>
                        {focusedEntry.leafCount} {t('journalLeafCountLabel').toLowerCase()}
                      </span>
                    </span>
                  )}
                  {focusedEntry.soilMoisturePercent !== undefined && (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Droplets className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{focusedEntry.soilMoisturePercent}%</span>
                    </span>
                  )}
                  {focusedEntry.tags && focusedEntry.tags.length > 0 && (
                    <span>{focusedEntry.tags.join(' · ')}</span>
                  )}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = focusedEntry;
                    setFocusedEntry(null);
                    openEditComposer(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-bold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{t('journalEditAction')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const pid = focusedEntry.plantId;
                    setFocusedEntry(null);
                    openComposerForPlant(pid);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('qrBannerLogTodayBtn')}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setFocusedEntry(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 cursor-pointer"
              >
                {t('close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo Lightbox Modal */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="max-w-3xl w-full bg-zinc-950 rounded-2xl overflow-hidden border border-zinc-800"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-4 py-3 flex items-center justify-between border-b border-zinc-800 text-xs text-zinc-300">
              <span>{lightboxPhoto.caption}</span>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="p-1 rounded-lg hover:bg-zinc-800 text-zinc-300 cursor-pointer"
                aria-label={t('close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={lightboxPhoto.src}
              alt={lightboxPhoto.caption}
              referrerPolicy="no-referrer"
              className="w-full max-h-[80vh] object-contain bg-black"
            />
          </div>
        </div>
      )}

      {/* QR Label Studio Modal */}
      {showQrLabelModal && (
        <PlantQrLabelModal
          initialPlantId={filterPlantId !== 'all' ? filterPlantId : undefined}
          onClose={() => setShowQrLabelModal(false)}
        />
      )}

      {/* QR Code Scanner Modal */}
      {showQrScannerModal && (
        <QrPlantScannerModal
          onClose={() => setShowQrScannerModal(false)}
          onScanSuccess={(plantId) => {
            setShowQrScannerModal(false);
            focusPlantFromQr(plantId);
          }}
        />
      )}
    </div>
  );
};
