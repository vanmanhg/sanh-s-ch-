import React, { useEffect, useMemo, useState } from 'react';
import {
  Database,
  RefreshCw,
  Smartphone,
  Wifi,
  WifiOff,
  HardDrive,
  Layers,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Copy,
  Check,
  Gauge,
  ImageDown,
  Cpu,
  Clock,
  Plus,
  Play,
  RotateCcw,
  Camera,
  BookOpenText,
  Sparkles,
  ScanLine,
  Stethoscope,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  ChromaticMetrics,
  getOfflineDatabaseStats,
  getPendingOutboxItems,
  measurePhotoChromaticMetrics,
  OfflineDatabaseStats,
  OutboxMutationItem,
  subscribeOutboxChanges,
} from '../utils/offlineOutbox';
import sampleDurianImg from '../assets/images/sample_durian_tree_1795531141389.jpg';
import sampleLeafSpotImg from '../assets/images/sample_leaf_spot_1795250569621.jpg';
import samplePowderyMildewImg from '../assets/images/sample_powdery_mildew_1795250569406.jpg';

interface StorageTierRow {
  layer: string;
  engine: string;
  capacity: string;
  latency: string;
  useCase: string;
  migrationNote: string;
}

type OutboxEntity = 'careTask' | 'growthJournal' | 'diagnosis' | 'weatherPreference';
type OutboxStatus = 'pending' | 'syncing' | 'synced' | 'conflict_resolved';

interface SimMutation {
  id: string;
  entity: OutboxEntity;
  label: string;
  payloadKb: number;
  status: OutboxStatus;
  attempts: number;
  resolutionNote: string;
}

const FIRESTORE_PERSISTENCE_SNIPPET = `import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';

// Database ID: ai-studio-nngtrxanhaitrllm-a32bc191-8d9b-4489-88f3-816df283d580
export const db = initializeFirestore(
  app,
  {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
      cacheSizeBytes: 50 * 1024 * 1024, // 50 MB an toàn cho máy RAM 2–3 GB
    }),
  },
  FIRESTORE_DATABASE_ID
);`;

export const OfflineArchitectureView: React.FC = () => {
  const { t, isOffline, isSyncingOutbox, syncOfflineOutboxNow } = useApp();
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [simOnline, setSimOnline] = useState(false);
  const [simDirty, setSimDirty] = useState(false);

  const STORAGE_TIERS = useMemo<StorageTierRow[]>(
    () => [
      {
        layer: t('offArchTier1Layer'),
        engine: t('offArchTier1Engine'),
        capacity: t('offArchTier1Cap'),
        latency: t('offArchTier1Lat'),
        useCase: t('offArchTier1Use'),
        migrationNote: t('offArchTier1Note'),
      },
      {
        layer: t('offArchTier2Layer'),
        engine: t('offArchTier2Engine'),
        capacity: t('offArchTier2Cap'),
        latency: t('offArchTier2Lat'),
        useCase: t('offArchTier2Use'),
        migrationNote: t('offArchTier2Note'),
      },
      {
        layer: t('offArchTier3Layer'),
        engine: t('offArchTier3Engine'),
        capacity: t('offArchTier3Cap'),
        latency: t('offArchTier3Lat'),
        useCase: t('offArchTier3Use'),
        migrationNote: t('offArchTier3Note'),
      },
      {
        layer: t('offArchTier4Layer'),
        engine: t('offArchTier4Engine'),
        capacity: t('offArchTier4Cap'),
        latency: t('offArchTier4Lat'),
        useCase: t('offArchTier4Use'),
        migrationNote: t('offArchTier4Note'),
      },
    ],
    [t]
  );

  const CONFLICT_MATRIX = useMemo(
    () => [
      {
        entity: t('offArchConf1Entity'),
        policy: t('offArchConf1Policy'),
        detail: t('offArchConf1Detail'),
      },
      {
        entity: t('offArchConf2Entity'),
        policy: t('offArchConf2Policy'),
        detail: t('offArchConf2Detail'),
      },
      {
        entity: t('offArchConf3Entity'),
        policy: t('offArchConf3Policy'),
        detail: t('offArchConf3Detail'),
      },
      {
        entity: t('offArchConf4Entity'),
        policy: t('offArchConf4Policy'),
        detail: t('offArchConf4Detail'),
      },
    ],
    [t]
  );

  const BUNDLE_SPLIT_TARGETS = useMemo(
    () => [
      {
        module: t('offArchSplit1Mod'),
        currentCost: t('offArchSplit1Cost'),
        strategy: t('offArchSplit1Strat'),
        lowEndGain: t('offArchSplit1Gain'),
      },
      {
        module: t('offArchSplit2Mod'),
        currentCost: t('offArchSplit2Cost'),
        strategy: t('offArchSplit2Strat'),
        lowEndGain: t('offArchSplit2Gain'),
      },
      {
        module: t('offArchSplit3Mod'),
        currentCost: t('offArchSplit3Cost'),
        strategy: t('offArchSplit3Strat'),
        lowEndGain: t('offArchSplit3Gain'),
      },
      {
        module: t('offArchSplit4Mod'),
        currentCost: t('offArchSplit4Cost'),
        strategy: t('offArchSplit4Strat'),
        lowEndGain: t('offArchSplit4Gain'),
      },
    ],
    [t]
  );

  const INITIAL_SIM_QUEUE = useMemo<SimMutation[]>(
    () => [
      {
        id: 'mut-801',
        entity: 'careTask',
        label: t('offArchInit1Label'),
        payloadKb: 1,
        status: 'pending',
        attempts: 0,
        resolutionNote: t('offArchInit1Note'),
      },
      {
        id: 'mut-802',
        entity: 'growthJournal',
        label: t('offArchInit2Label'),
        payloadKb: 118,
        status: 'pending',
        attempts: 0,
        resolutionNote: t('offArchInit2Note'),
      },
    ],
    [t]
  );

  const [simQueue, setSimQueue] = useState<SimMutation[]>(INITIAL_SIM_QUEUE);
  const [liveOutbox, setLiveOutbox] = useState<OutboxMutationItem[]>([]);
  const [dbStats, setDbStats] = useState<OfflineDatabaseStats | null>(null);
  const [isDraining, setIsDraining] = useState(false);
  const [litePreviewEnabled, setLitePreviewEnabled] = useState(true);
  const [probeImageUrl, setProbeImageUrl] = useState<string>(sampleLeafSpotImg);
  const [probeLabel, setProbeLabel] = useState<string>(() => t('offArchSample2'));
  const [probeMetrics, setProbeMetrics] = useState<ChromaticMetrics | null>(null);
  const [probeThumbKb, setProbeThumbKb] = useState<number>(0);

  useEffect(() => {
    if (!simDirty) {
      setSimQueue(INITIAL_SIM_QUEUE);
    }
  }, [INITIAL_SIM_QUEUE, simDirty]);

  useEffect(() => {
    let active = true;
    void measurePhotoChromaticMetrics(probeImageUrl).then(m => {
      if (active) setProbeMetrics(m);
    });
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, 320 / Math.max(img.naturalWidth || 320, img.naturalHeight || 320));
        const w = Math.max(1, Math.round((img.naturalWidth || 320) * scale));
        const h = Math.max(1, Math.round((img.naturalHeight || 320) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.62);
          if (active) setProbeThumbKb(Math.max(1, Math.round(dataUrl.length / 1024)));
        }
      } catch {
        if (active) setProbeThumbKb(18);
      }
    };
    img.src = probeImageUrl;
    return () => {
      active = false;
    };
  }, [probeImageUrl]);

  useEffect(() => {
    let active = true;
    const refreshLive = async () => {
      const [rows, stats] = await Promise.all([
        getPendingOutboxItems(),
        getOfflineDatabaseStats(),
      ]);
      if (active) {
        setLiveOutbox(rows);
        setDbStats(stats);
      }
    };
    void refreshLive();
    const unsub = subscribeOutboxChanges(() => {
      void refreshLive();
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const pendingCount = useMemo(
    () => simQueue.filter(item => item.status === 'pending' || item.status === 'syncing').length,
    [simQueue]
  );

  const totalPendingKb = useMemo(
    () =>
      simQueue
        .filter(item => item.status === 'pending')
        .reduce((sum, item) => sum + item.payloadKb, 0),
    [simQueue]
  );

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(FIRESTORE_PERSISTENCE_SNIPPET);
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 2000);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const enqueueSampleMutation = (kind: OutboxEntity) => {
    setSimDirty(true);
    const id = `mut-${Math.floor(100 + Math.random() * 899)}`;
    const presets: Record<OutboxEntity, Omit<SimMutation, 'id' | 'status' | 'attempts'>> = {
      careTask: {
        entity: 'careTask',
        label: t('offArchPresetCareLabel'),
        payloadKb: 1,
        resolutionNote: t('offArchPresetCareNote'),
      },
      growthJournal: {
        entity: 'growthJournal',
        label: t('offArchPresetJournalLabel'),
        payloadKb: 132,
        resolutionNote: t('offArchPresetJournalNote'),
      },
      diagnosis: {
        entity: 'diagnosis',
        label: t('offArchPresetDiagLabel'),
        payloadKb: 4,
        resolutionNote: t('offArchPresetDiagNote'),
      },
      weatherPreference: {
        entity: 'weatherPreference',
        label: t('offArchPresetWeatherLabel'),
        payloadKb: 1,
        resolutionNote: t('offArchPresetWeatherNote'),
      },
    };

    const nextItem: SimMutation = {
      id,
      ...presets[kind],
      status: 'pending',
      attempts: 0,
    };
    setSimQueue(prev => [...prev, nextItem]);
  };

  const runSyncDrain = () => {
    if (!simOnline) return;
    setSimDirty(true);
    setIsDraining(true);

    setSimQueue(prev =>
      prev.map(item =>
        item.status === 'pending'
          ? { ...item, status: 'syncing', attempts: item.attempts + 1 }
          : item
      )
    );

    setTimeout(() => {
      setSimQueue(prev =>
        prev.map(item => {
          if (item.status !== 'syncing') return item;
          if (item.entity === 'diagnosis') {
            return {
              ...item,
              status: 'conflict_resolved',
              resolutionNote: t('offArchDrainDiagNote'),
            };
          }
          return {
            ...item,
            status: 'synced',
            resolutionNote: t('offArchDrainSyncedNote', { kb: item.payloadKb }),
          };
        })
      );
      setIsDraining(false);
    }, 550);
  };

  const resetSimulation = () => {
    setSimOnline(false);
    setSimDirty(false);
    setSimQueue(INITIAL_SIM_QUEUE);
    setIsDraining(false);
  };

  return (
    <div className="space-y-8">
      {/* Intro Blueprint Banner */}
      <section className="bg-white dark:bg-zinc-900 rounded-3xl p-6 sm:p-8 border border-zinc-200 dark:border-zinc-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <Database className="w-4 h-4" />
              <span>{t('offArchBadge1')}</span>
              <span aria-hidden="true">·</span>
              <span>{t('offArchBadge2')}</span>
              <span aria-hidden="true">·</span>
              <span>{t('offArchBadge3')}</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 [text-wrap:balance]">
              {t('offArchTitle')}
            </h3>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
              {t('offArchSubtitle')}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 shrink-0 sm:min-w-[260px]">
            <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/80">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">{t('offArchKpiJsLabel')}</div>
              <div className="text-lg font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">&lt; 150 KB</div>
            </div>
            <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/80">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">{t('offArchKpiWriteLabel')}</div>
              <div className="text-lg font-extrabold text-zinc-900 dark:text-zinc-100 tabular-nums">&lt; 50 ms</div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 01: Local Persistence Strategy */}
      <section className="bg-white dark:bg-zinc-900 rounded-3xl p-6 sm:p-8 border border-zinc-200 dark:border-zinc-800 space-y-6">
        <div className="space-y-1 border-b border-zinc-100 dark:border-zinc-800 pb-4">
          <h4 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-emerald-600" />
            <span>{t('offArchSec1Title')}</span>
          </h4>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
            {t('offArchSec1Sub')}
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400">
                <th className="py-2.5 pr-4 font-semibold">{t('offArchThLayer')}</th>
                <th className="py-2.5 pr-4 font-semibold">{t('offArchThTech')}</th>
                <th className="py-2.5 pr-4 font-semibold">{t('offArchThCapLat')}</th>
                <th className="py-2.5 pr-4 font-semibold">{t('offArchThData')}</th>
                <th className="py-2.5 font-semibold">{t('offArchThAction')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {STORAGE_TIERS.map(row => (
                <tr key={row.layer} className="align-top">
                  <td className="py-3 pr-4 font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                    {row.layer}
                  </td>
                  <td className="py-3 pr-4 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                    {row.engine}
                  </td>
                  <td className="py-3 pr-4 text-zinc-700 dark:text-zinc-300 tabular-nums whitespace-nowrap">
                    <div className="font-semibold">{row.capacity}</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{row.latency}</div>
                  </td>
                  <td className="py-3 pr-4 text-zinc-700 dark:text-zinc-300 min-w-[220px]">
                    {row.useCase}
                  </td>
                  <td className="py-3 text-zinc-600 dark:text-zinc-400 min-w-[200px]">
                    {row.migrationNote}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Copyable Firestore Persistent Cache Snippet */}
        <div className="rounded-2xl bg-zinc-900 text-zinc-100 p-4 sm:p-5 space-y-3 border border-zinc-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-emerald-400">
              {t('offArchSnippetTitle')}
            </span>
            <button
              type="button"
              onClick={handleCopySnippet}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {copiedSnippet ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedSnippet ? t('offArchCopied') : t('offArchCopyCode')}</span>
            </button>
          </div>
          <pre className="text-[11px] sm:text-xs font-mono text-zinc-200 overflow-x-auto leading-relaxed whitespace-pre-wrap">
            {FIRESTORE_PERSISTENCE_SNIPPET}
          </pre>
        </div>
      </section>

      {/* Section 02: Online Reconnection & Sync Mechanism + Interactive Outbox Simulator */}
      <section className="bg-white dark:bg-zinc-900 rounded-3xl p-6 sm:p-8 border border-zinc-200 dark:border-zinc-800 space-y-6">
        <div className="space-y-1 border-b border-zinc-100 dark:border-zinc-800 pb-4">
          <h4 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <RefreshCw className="w-5 h-5 text-emerald-600" />
            <span>{t('offArchSec2Title')}</span>
          </h4>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
            {t('offArchSec2Sub')}
          </p>
        </div>

        {/* Interactive Sync Outbox Simulator */}
        <div className="p-4 sm:p-6 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/80 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h5 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {t('offArchSimTitle')}
              </h5>
              <p className="text-xs text-zinc-600 dark:text-zinc-300">
                {t('offArchSimSub')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSimOnline(prev => !prev)}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                  simOnline
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-amber-600 hover:bg-amber-700 text-white'
                }`}
              >
                {simOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
                <span>{simOnline ? t('offArchNetOnline') : t('offArchNetOffline')}</span>
              </button>

              <button
                type="button"
                onClick={runSyncDrain}
                disabled={!simOnline || pendingCount === 0 || isDraining}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 disabled:opacity-40 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-opacity"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{isDraining ? t('offArchDrainingBtn') : t('offArchSyncNowBtn', { count: pendingCount })}</span>
              </button>

              <button
                type="button"
                onClick={resetSimulation}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                title={t('offArchResetTitle')}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('offArchResetBtn')}</span>
              </button>
            </div>
          </div>

          {/* Enqueue Sample Buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mr-1">
              {t('offArchAddOutboxLabel')}
            </span>
            <button
              type="button"
              onClick={() => enqueueSampleMutation('careTask')}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:border-emerald-500 text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-600" />
              <span>{t('offArchBtnFert')}</span>
            </button>
            <button
              type="button"
              onClick={() => enqueueSampleMutation('growthJournal')}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:border-emerald-500 text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-600" />
              <span>{t('offArchBtnJournal')}</span>
            </button>
            <button
              type="button"
              onClick={() => enqueueSampleMutation('diagnosis')}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:border-amber-500 text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-amber-600" />
              <span>{t('offArchBtnConflict')}</span>
            </button>
          </div>

          {/* Queue Summary */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-300 border-t border-zinc-200 dark:border-zinc-700/70 pt-3">
            <span className="tabular-nums font-medium">
              {t('offArchTotalPending', { count: pendingCount, kb: totalPendingKb })}
            </span>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {t('offArchRetryPolicy')}
            </span>
          </div>

          {/* Queue Items */}
          <div className="space-y-2">
            {simQueue.map(item => (
              <div
                key={item.id}
                className="p-3.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                      {item.id}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.label}</span>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {item.resolutionNote}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0 text-xs font-semibold tabular-nums">
                  <span className="text-zinc-500 dark:text-zinc-400">{item.payloadKb} KB</span>
                  {item.status === 'pending' && (
                    <span className="text-amber-700 dark:text-amber-400 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {t('offArchStatusPending')}
                    </span>
                  )}
                  {item.status === 'syncing' && (
                    <span className="text-sky-700 dark:text-sky-400 flex items-center gap-1">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      {t('offArchStatusSyncing')}
                    </span>
                  )}
                  {item.status === 'synced' && (
                    <span className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {t('offArchStatusSynced')}
                    </span>
                  )}
                  {item.status === 'conflict_resolved' && (
                    <span className="text-amber-700 dark:text-amber-300 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {t('offArchStatusConflict')}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Live Real IndexedDB Outbox Monitor */}
          <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{t('offArchLiveTitle')}</span>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {liveOutbox.length > 0
                    ? t('offArchLiveHasItems', { count: liveOutbox.length })
                    : t('offArchLiveEmpty')}
                </p>
              </div>
              {liveOutbox.length > 0 && !isOffline && (
                <button
                  type="button"
                  disabled={isSyncingOutbox}
                  onClick={() => void syncOfflineOutboxNow()}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncingOutbox ? 'animate-spin' : ''}`} />
                  <span>{t('offArchSyncRealBtn')}</span>
                </button>
              )}
            </div>

            {liveOutbox.length > 0 && (
              <div className="space-y-1.5">
                {liveOutbox.slice(0, 5).map(row => (
                  <div
                    key={row.id}
                    className="px-3 py-2 rounded-lg bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                        {row.entityLabel}
                      </div>
                      <div className="text-[11px] font-mono text-zinc-500 truncate">
                        {row.kind} · {row.clientMutationId}
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 tabular-nums shrink-0">
                      {row.payloadKb} KB · {row.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Conflict Resolution Rules Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {CONFLICT_MATRIX.map(rule => (
            <div
              key={rule.entity}
              className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">{rule.entity}</span>
                <span className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  {rule.policy}
                </span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">{rule.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Section 03: Low-End Device UI & Runtime Optimization */}
      <section className="bg-white dark:bg-zinc-900 rounded-3xl p-6 sm:p-8 border border-zinc-200 dark:border-zinc-800 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-100 dark:border-zinc-800 pb-4">
          <div className="space-y-1">
            <h4 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-emerald-600" />
              <span>{t('offArchSec3Title')}</span>
            </h4>
            <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
              {t('offArchSec3Sub')}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setLitePreviewEnabled(prev => !prev)}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer shrink-0 transition-colors ${
              litePreviewEnabled
                ? 'bg-emerald-600 text-white'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200'
            }`}
          >
            <Gauge className="w-4 h-4" />
            <span>{litePreviewEnabled ? t('offArchLiteOn') : t('offArchLiteOff')}</span>
          </button>
        </div>

        {/* 3 Core Optimization Pillars */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400">
              <Layers className="w-4 h-4" />
              <span>{t('offArchPillar1Title')}</span>
            </div>
            <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
              {t('offArchPillar1Desc')}
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-sky-700 dark:text-sky-400">
              <ImageDown className="w-4 h-4" />
              <span>{t('offArchPillar2Title')}</span>
            </div>
            <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
              {t('offArchPillar2Desc')}
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-400">
              <Cpu className="w-4 h-4" />
              <span>{t('offArchPillar3Title')}</span>
            </div>
            <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
              {litePreviewEnabled ? t('offArchPillar3On') : t('offArchPillar3Off')}
            </p>
          </div>
        </div>

        {/* Bundle Splitting Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400">
                <th className="py-2.5 pr-4 font-semibold">{t('offArchThMod')}</th>
                <th className="py-2.5 pr-4 font-semibold">{t('offArchThSize')}</th>
                <th className="py-2.5 pr-4 font-semibold">{t('offArchThStrat')}</th>
                <th className="py-2.5 font-semibold">{t('offArchThGain')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {BUNDLE_SPLIT_TARGETS.map(item => (
                <tr key={item.module}>
                  <td className="py-3 pr-4 font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                    {item.module}
                  </td>
                  <td className="py-3 pr-4 font-mono text-amber-700 dark:text-amber-400 tabular-nums whitespace-nowrap">
                    {item.currentCost}
                  </td>
                  <td className="py-3 pr-4 text-zinc-700 dark:text-zinc-300">{item.strategy}</td>
                  <td className="py-3 text-emerald-700 dark:text-emerald-400 font-medium">{item.lowEndGain}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 04: Rollout Roadmap */}
      <section className="bg-white dark:bg-zinc-900 rounded-3xl p-6 sm:p-8 border border-zinc-200 dark:border-zinc-800 space-y-4">
        <div className="space-y-1 border-b border-zinc-100 dark:border-zinc-800 pb-4">
            <h4 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              <span>{t('offArchSec4Title')}</span>
            </h4>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-1.5">
              <div className="font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                <span>{t('offArchPhase1Title')}</span>
                <ArrowRight className="w-3.5 h-3.5 text-emerald-600" />
              </div>
              <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {t('offArchPhase1Desc')}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-1.5">
              <div className="font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                <span>{t('offArchPhase2Title')}</span>
                <ArrowRight className="w-3.5 h-3.5 text-emerald-600" />
              </div>
              <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {t('offArchPhase2Desc')}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-1.5">
              <div className="font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                <span>{t('offArchPhase3Title')}</span>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              </div>
              <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {t('offArchPhase3Desc')}
              </p>
            </div>
          </div>
        </section>

        {/* Section 05: Live Garden Core Offline Capabilities (Journal, Vision Screening, Auto-Sync) */}
        <section className="bg-white dark:bg-zinc-900 rounded-3xl p-6 sm:p-8 border border-zinc-200 dark:border-zinc-800 space-y-5">
          <div className="space-y-1 border-b border-zinc-100 dark:border-zinc-800 pb-4">
            <h4 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Camera className="w-5 h-5 text-emerald-600" />
              <span>{t('offArchSec5Title')}</span>
            </h4>
            <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
              {t('offArchSec5Sub')}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
              <div className="flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-400">
                <BookOpenText className="w-4 h-4" />
                <span>{t('offArchCore1Title')}</span>
              </div>
              <p className="text-zinc-700 dark:text-zinc-300 leading-relaxed">
                {t('offArchCore1Desc')}
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
              <div className="flex items-center gap-2 font-bold text-sky-700 dark:text-sky-400">
                <Camera className="w-4 h-4" />
                <span>{t('offArchCore2Title')}</span>
              </div>
              <p className="text-zinc-700 dark:text-zinc-300 leading-relaxed">
                {t('offArchCore2Desc')}
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
              <div className="flex items-center gap-2 font-bold text-amber-700 dark:text-amber-400">
                <RefreshCw className="w-4 h-4" />
                <span>{t('offArchCore3Title')}</span>
              </div>
              <p className="text-zinc-700 dark:text-zinc-300 leading-relaxed">
                {t('offArchCore3Desc')}
              </p>
            </div>
          </div>
        </section>

        {/* Section 06: Live 6-Store IndexedDB Local Schema Inspector */}
        <section className="bg-white dark:bg-zinc-900 rounded-3xl p-6 sm:p-8 border border-zinc-200 dark:border-zinc-800 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-100 dark:border-zinc-800 pb-4">
            <div className="space-y-1">
              <h4 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Database className="w-5 h-5 text-emerald-600" />
                <span>{t('offArchSec6Title')}</span>
              </h4>
              <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                {t('offArchSec6Sub')}
              </p>
            </div>
            {dbStats && (
              <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                {t('offArchDbEst', { kb: dbStats.estimatedKb })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
              <div className="flex items-center justify-between font-bold text-zinc-900 dark:text-zinc-100">
                <span className="font-mono text-emerald-700 dark:text-emerald-400">localPlants</span>
                <span className="tabular-nums text-zinc-500">{t('offArchPlantsUnit', { count: dbStats?.plantsCount ?? 0 })}</span>
              </div>
              <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {t('offArchStore1Desc')}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
              <div className="flex items-center justify-between font-bold text-zinc-900 dark:text-zinc-100">
                <span className="font-mono text-emerald-700 dark:text-emerald-400">localJournals</span>
                <span className="tabular-nums text-zinc-500">{t('offArchJournalsUnit', { count: dbStats?.journalsCount ?? 0 })}</span>
              </div>
              <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {t('offArchStore2Desc')}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
              <div className="flex items-center justify-between font-bold text-zinc-900 dark:text-zinc-100">
                <span className="font-mono text-emerald-700 dark:text-emerald-400">offlineCareGuides</span>
                <span className="tabular-nums text-zinc-500">
                  {t('offArchGuidesUnit', { guides: dbStats?.careGuidesCount ?? 0, plans: dbStats?.carePlansCached ?? 0 })}
                </span>
              </div>
              <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {t('offArchStore3Desc')}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
              <div className="flex items-center justify-between font-bold text-zinc-900 dark:text-zinc-100">
                <span className="font-mono text-emerald-700 dark:text-emerald-400">offlineScans</span>
                <span className="tabular-nums text-zinc-500">{t('offArchScansUnit', { count: dbStats?.scansCount ?? 0 })}</span>
              </div>
              <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {t('offArchStore4Desc')}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
              <div className="flex items-center justify-between font-bold text-zinc-900 dark:text-zinc-100">
                <span className="font-mono text-sky-700 dark:text-sky-400">mediaBlobs</span>
                <span className="tabular-nums text-zinc-500">{t('offArchBlobsUnit', { count: dbStats?.mediaBlobsCount ?? 0 })}</span>
              </div>
              <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {t('offArchStore5Desc')}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
              <div className="flex items-center justify-between font-bold text-zinc-900 dark:text-zinc-100">
                <span className="font-mono text-amber-700 dark:text-amber-400">outbox (Causal FIFO)</span>
                <span className="tabular-nums text-zinc-500">{t('offArchOutboxUnit', { count: dbStats?.outboxCount ?? 0 })}</span>
              </div>
              <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {t('offArchStore6Desc')}
              </p>
            </div>
          </div>
        </section>

      {/* Section 07: End-to-End AI Vision Training, Camera, Image Preprocessing & Recommendation Pipeline */}
      <section className="bg-white dark:bg-zinc-900 rounded-3xl p-6 sm:p-8 border border-zinc-200 dark:border-zinc-800 space-y-6">
        <div className="space-y-1 border-b border-zinc-100 dark:border-zinc-800 pb-4">
            <h4 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-emerald-600" />
              <span>{t('offArchSec7Title')}</span>
            </h4>
            <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
              {t('offArchSec7Sub')}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
              <div className="flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-400">
                <Layers className="w-4 h-4" />
                <span>{t('offArchPipe1Title')}</span>
              </div>
              <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {t('offArchPipe1Desc')}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
              <div className="flex items-center gap-2 font-bold text-sky-700 dark:text-sky-400">
                <Camera className="w-4 h-4" />
                <span>{t('offArchPipe2Title')}</span>
              </div>
              <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {t('offArchPipe2Desc')}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
              <div className="flex items-center gap-2 font-bold text-amber-700 dark:text-amber-400">
                <ScanLine className="w-4 h-4" />
                <span>{t('offArchPipe3Title')}</span>
              </div>
              <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {t('offArchPipe3Desc')}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
              <div className="flex items-center gap-2 font-bold text-rose-700 dark:text-rose-400">
                <Stethoscope className="w-4 h-4" />
                <span>{t('offArchPipe4Title')}</span>
              </div>
              <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {t('offArchPipe4Desc')}
              </p>
            </div>
          </div>

          {/* Live Browser Canvas Preprocessor & Spectral Quality Probe */}
          <div className="p-4 sm:p-5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/80 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h5 className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  {t('offArchProbeTitle')}
                </h5>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('offArchProbeSub')}
                </p>
              </div>

              <label className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer self-start shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>{t('offArchProbeUpload')}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') {
                        setProbeImageUrl(reader.result);
                        setProbeLabel(file.name);
                      }
                    };
                    reader.readAsDataURL(file);
                  }}
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                { label: t('offArchSample1'), url: sampleDurianImg },
                { label: t('offArchSample2'), url: sampleLeafSpotImg },
                { label: t('offArchSample3'), url: samplePowderyMildewImg },
              ].map(sample => (
                <button
                  key={sample.url}
                  type="button"
                  onClick={() => {
                    setProbeImageUrl(sample.url);
                    setProbeLabel(sample.label);
                  }}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                    probeImageUrl === sample.url
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                      : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                  }`}
                >
                  {sample.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-center">
              <div className="rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-700 bg-zinc-900 aspect-4/3">
                <img
                  src={probeImageUrl}
                  alt={probeLabel}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="sm:col-span-3 grid grid-cols-2 md:grid-cols-3 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <span className="text-[11px] text-zinc-500 block">{t('offArchMetricGreen')}</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums text-sm">
                    {probeMetrics?.chlorophyllGreenPct ?? 0}%
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <span className="text-[11px] text-zinc-500 block">{t('offArchMetricYellow')}</span>
                  <span className="font-bold text-amber-700 dark:text-amber-400 tabular-nums text-sm">
                    {probeMetrics?.chlorosisYellowPct ?? 0}%
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <span className="text-[11px] text-zinc-500 block">{t('offArchMetricBrown')}</span>
                  <span className="font-bold text-rose-700 dark:text-rose-400 tabular-nums text-sm">
                    {probeMetrics?.necroticBrownPct ?? 0}%
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <span className="text-[11px] text-zinc-500 block">{t('offArchMetricWhite')}</span>
                  <span className="font-bold text-sky-700 dark:text-sky-400 tabular-nums text-sm">
                    {probeMetrics?.palePatchPct ?? 0}%
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <span className="text-[11px] text-zinc-500 block">{t('offArchMetricBright')}</span>
                  <span className="font-bold text-zinc-900 dark:text-zinc-100 tabular-nums text-sm">
                    {probeMetrics?.avgBrightnessPct ?? 0}% ({(probeMetrics?.avgBrightnessPct ?? 0) >= 8 ? t('offArchBrightOk') : t('offArchBrightDark')})
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <span className="text-[11px] text-zinc-500 block">{t('offArchMetricThumb')}</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums text-sm">
                    ~{probeThumbKb} KB (&le; 145 KB)
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
    </div>
  );
};
