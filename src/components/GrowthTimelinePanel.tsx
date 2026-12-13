import React, { useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpDown,
  ArrowUpRight,
  Calendar,
  Droplets,
  Flower2,
  Leaf,
  Minus,
  Ruler,
  Sprout,
  TrendingUp,
} from 'lucide-react';
import { GrowthJournalRecord, JournalVitalityStatus } from '../lib/firebaseGrowthJournal';
import { Plant } from '../types';
import { useApp } from '../context/AppContext';

export interface TimelineEntryRecord extends GrowthJournalRecord {
  source: 'cloud' | 'garden' | 'offline_pending';
}

interface GrowthTimelinePanelProps {
  entries: TimelineEntryRecord[];
  plants: Plant[];
  vitalityLabels: Record<JournalVitalityStatus, string>;
  brokenImages: Record<string, boolean>;
  onImageError: (entryId: string) => void;
  onSelectEntry: (entry: TimelineEntryRecord) => void;
  onOpenLightbox: (src: string, caption: string) => void;
}

const VITALITY_SCORE_MAP: Record<JournalVitalityStatus, number> = {
  thriving: 95,
  flowering: 98,
  steady: 82,
  needs_care: 58,
};

const VITALITY_STYLES: Record<
  JournalVitalityStatus,
  {
    nodeBg: string;
    text: string;
    stroke: string;
  }
> = {
  thriving: {
    nodeBg: 'bg-emerald-600 text-white border-emerald-200 dark:border-emerald-900',
    text: 'text-emerald-700 dark:text-emerald-400',
    stroke: '#059669',
  },
  flowering: {
    nodeBg: 'bg-amber-500 text-white border-amber-200 dark:border-amber-900',
    text: 'text-amber-700 dark:text-amber-400',
    stroke: '#d97706',
  },
  steady: {
    nodeBg: 'bg-sky-600 text-white border-sky-200 dark:border-sky-900',
    text: 'text-sky-700 dark:text-sky-400',
    stroke: '#0284c7',
  },
  needs_care: {
    nodeBg: 'bg-rose-600 text-white border-rose-200 dark:border-rose-900',
    text: 'text-rose-700 dark:text-rose-400',
    stroke: '#e11d48',
  },
};

function renderVitalityIcon(status: JournalVitalityStatus) {
  if (status === 'flowering') return <Flower2 className="w-3.5 h-3.5" />;
  if (status === 'thriving') return <Sprout className="w-3.5 h-3.5" />;
  if (status === 'needs_care') return <AlertTriangle className="w-3.5 h-3.5" />;
  return <Leaf className="w-3.5 h-3.5" />;
}

interface EnrichedTimelineItem {
  entry: TimelineEntryRecord;
  plantDisplayName: string;
  vitalityScore: number;
  heightDeltaCm: number | null;
  leafDelta: number | null;
  prevVitality: JournalVitalityStatus | null;
  isFirstForPlant: boolean;
  plantMaxHeightCm: number;
}

export const GrowthTimelinePanel: React.FC<GrowthTimelinePanelProps> = ({
  entries,
  plants,
  vitalityLabels,
  brokenImages,
  onImageError,
  onSelectEntry,
  onOpenLightbox,
}) => {
  const { t, localeTag, theme } = useApp();
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const plantNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of plants) {
      map.set(p.id, p.name);
    }
    return map;
  }, [plants]);

  // Sort strictly chronologically (oldest -> newest) first to compute true per-plant deltas
  const enrichedChronological = useMemo<EnrichedTimelineItem[]>(() => {
    const asc = [...entries].sort((a, b) => {
      const dateCmp = a.entryDate.localeCompare(b.entryDate);
      if (dateCmp !== 0) return dateCmp;
      return a.createdAtMs - b.createdAtMs;
    });

    const maxHeightByPlant = new Map<string, number>();
    for (const item of asc) {
      if (typeof item.heightCm === 'number') {
        const currentMax = maxHeightByPlant.get(item.plantId) ?? 0;
        if (item.heightCm > currentMax) {
          maxHeightByPlant.set(item.plantId, item.heightCm);
        }
      }
    }

    const lastByPlant = new Map<
      string,
      {
        heightCm?: number;
        leafCount?: number;
        vitalityStatus: JournalVitalityStatus;
      }
    >();

    return asc.map((entry) => {
      const prev = lastByPlant.get(entry.plantId);
      const isFirstForPlant = !prev;

      const heightDeltaCm =
        prev &&
        typeof entry.heightCm === 'number' &&
        typeof prev.heightCm === 'number'
          ? Number((entry.heightCm - prev.heightCm).toFixed(1))
          : null;

      const leafDelta =
        prev &&
        typeof entry.leafCount === 'number' &&
        typeof prev.leafCount === 'number'
          ? entry.leafCount - prev.leafCount
          : null;

      const prevVitality = prev ? prev.vitalityStatus : null;

      lastByPlant.set(entry.plantId, {
        heightCm:
          typeof entry.heightCm === 'number' ? entry.heightCm : prev?.heightCm,
        leafCount:
          typeof entry.leafCount === 'number' ? entry.leafCount : prev?.leafCount,
        vitalityStatus: entry.vitalityStatus,
      });

      return {
        entry,
        plantDisplayName: plantNameMap.get(entry.plantId) || entry.plantName,
        vitalityScore: VITALITY_SCORE_MAP[entry.vitalityStatus] ?? 80,
        heightDeltaCm,
        leafDelta,
        prevVitality,
        isFirstForPlant,
        plantMaxHeightCm: Math.max(10, maxHeightByPlant.get(entry.plantId) ?? 50),
      };
    });
  }, [entries, plantNameMap]);

  const orderedTimeline = useMemo(() => {
    return sortOrder === 'asc'
      ? enrichedChronological
      : [...enrichedChronological].reverse();
  }, [enrichedChronological, sortOrder]);

  // Summary metrics across chronological dataset
  const summaryStats = useMemo(() => {
    const withHeight = enrichedChronological.filter(
      (item) => typeof item.entry.heightCm === 'number'
    );
    const totalHeightDelta = enrichedChronological.reduce((acc, item) => {
      return acc + (item.heightDeltaCm ?? 0);
    }, 0);
    const roundedHeightDelta = Number(totalHeightDelta.toFixed(1));

    const latestItem =
      enrichedChronological[enrichedChronological.length - 1] || null;
    const latestVitality = latestItem?.entry.vitalityStatus ?? 'steady';

    const avgVitalityScore =
      enrichedChronological.length > 0
        ? Math.round(
            enrichedChronological.reduce((acc, i) => acc + i.vitalityScore, 0) /
              enrichedChronological.length
          )
        : 0;

    return {
      milestones: enrichedChronological.length,
      heightSamples: withHeight.length,
      netHeightDelta: roundedHeightDelta,
      latestVitality,
      avgVitalityScore,
      firstDate: enrichedChronological[0]?.entry.entryDate || null,
      lastDate: latestItem?.entry.entryDate || null,
    };
  }, [enrichedChronological]);

  const chartSeries = useMemo(() => {
    return enrichedChronological.map((item) => {
      const dateObj = new Date(`${item.entry.entryDate}T12:00:00`);
      const shortDate = Number.isNaN(dateObj.getTime())
        ? item.entry.entryDate
        : `${String(dateObj.getDate()).padStart(2, '0')}/${String(
            dateObj.getMonth() + 1
          ).padStart(2, '0')}`;
      return {
        id: item.entry.id,
        dateLabel: shortDate,
        fullDate: item.entry.entryDate,
        plantName: item.plantDisplayName,
        heightCm:
          typeof item.entry.heightCm === 'number' ? item.entry.heightCm : null,
        vitalityScore: item.vitalityScore,
        vitalityLabel: vitalityLabels[item.entry.vitalityStatus],
      };
    });
  }, [enrichedChronological, vitalityLabels]);

  const formatDateHeader = (isoDate: string) => {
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

  const isDark = theme === 'dark';
  const gridStroke = isDark ? '#27272a' : '#e4e4e7';
  const tickColor = isDark ? '#a1a1aa' : '#71717a';

  return (
    <div className="space-y-5">
      {/* Progression Chart & Controls Surface */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-100 dark:border-zinc-800">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                {t('journalTimelineTitle')}
              </h2>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('journalTimelineSubtitle')}
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))
            }
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>
              {sortOrder === 'asc'
                ? t('journalTimelineOrderAsc')
                : t('journalTimelineOrderDesc')}
            </span>
          </button>
        </div>

        {/* Unboxed Tabular Summary Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-4 border-b border-zinc-100 dark:border-zinc-800">
          <div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('journalTimelineHeightDelta')}
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span
                className={`text-xl font-bold tabular-nums ${
                  summaryStats.netHeightDelta > 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : summaryStats.netHeightDelta < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-zinc-900 dark:text-zinc-100'
                }`}
              >
                {summaryStats.heightSamples >= 2
                  ? `${summaryStats.netHeightDelta > 0 ? '+' : ''}${summaryStats.netHeightDelta} cm`
                  : '—'}
              </span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                {summaryStats.firstDate && summaryStats.lastDate
                  ? `${summaryStats.firstDate.slice(5)} → ${summaryStats.lastDate.slice(5)}`
                  : ''}
              </span>
            </div>
          </div>

          <div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('journalTimelineLatestVitality')}
            </div>
            <div className="mt-1 flex items-center gap-2">
              <span
                className={`text-base font-bold ${
                  VITALITY_STYLES[summaryStats.latestVitality].text
                }`}
              >
                {vitalityLabels[summaryStats.latestVitality]}
              </span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                · {summaryStats.avgVitalityScore}% avg
              </span>
            </div>
          </div>

          <div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('journalTimelineMilestones')}
            </div>
            <div className="mt-1 text-xl font-bold text-zinc-900 dark:text-zinc-50 tabular-nums">
              {summaryStats.milestones}
            </div>
          </div>
        </div>

        {/* Dual-Axis Growth Progression Chart */}
        {chartSeries.length >= 2 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                {t('journalTimelineChartTitle')}
              </span>
              <div className="flex items-center gap-4 text-[11px] text-zinc-500 dark:text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-0.5 rounded-full bg-emerald-600 inline-block"
                    aria-hidden="true"
                  />
                  {t('journalTimelineHeightLabel')} (cm)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-0.5 rounded-full bg-sky-600 inline-block"
                    aria-hidden="true"
                  />
                  {t('journalTimelineVitalityScoreLabel')}
                </span>
              </div>
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={chartSeries}
                  margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="journalHeightGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#059669" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={gridStroke}
                  />
                  <XAxis
                    dataKey="dateLabel"
                    tick={{ fontSize: 11, fill: tickColor }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="height"
                    tick={{ fontSize: 11, fill: tickColor }}
                    axisLine={false}
                    tickLine={false}
                    width={42}
                    unit="cm"
                  />
                  <YAxis
                    yAxisId="vitality"
                    orientation="right"
                    domain={[40, 100]}
                    tick={{ fontSize: 11, fill: tickColor }}
                    axisLine={false}
                    tickLine={false}
                    width={40}
                    unit="%"
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#18181b' : '#ffffff',
                      borderColor: isDark ? '#27272a' : '#e4e4e7',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: isDark ? '#f4f4f5' : '#18181b',
                    }}
                    formatter={(value: unknown, name: unknown) => {
                      if (name === 'heightCm') {
                        return [
                          value !== null && value !== undefined ? `${value} cm` : '—',
                          t('journalTimelineHeightLabel'),
                        ];
                      }
                      return [`${value}%`, t('journalTimelineVitalityScoreLabel')];
                    }}
                    labelFormatter={(_, payload) => {
                      const item = payload?.[0]?.payload;
                      if (!item) return '';
                      return `${item.fullDate} · ${item.plantName} (${item.vitalityLabel})`;
                    }}
                  />
                  <Area
                    yAxisId="height"
                    type="monotone"
                    dataKey="heightCm"
                    stroke="#059669"
                    strokeWidth={2.2}
                    fill="url(#journalHeightGrad)"
                    connectNulls
                    dot={{ r: 3.5, fill: '#059669', strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
                  />
                  <Line
                    yAxisId="vitality"
                    type="monotone"
                    dataKey="vitalityScore"
                    stroke="#0284c7"
                    strokeWidth={2}
                    strokeDasharray="4 3"
                    dot={{ r: 3, fill: '#0284c7', strokeWidth: 0 }}
                    activeDot={{ r: 4.5 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      {/* Vertical Botanical Timeline Axis */}
      <ol className="relative pl-6 sm:pl-8 space-y-4">
        <div
          aria-hidden="true"
          className="absolute left-2.5 sm:left-3.5 top-3 bottom-3 w-px bg-zinc-200 dark:bg-zinc-800"
        />

        {orderedTimeline.map((item) => {
          const { entry, plantDisplayName, heightDeltaCm, leafDelta, prevVitality } =
            item;
          const style = VITALITY_STYLES[entry.vitalityStatus];
          const hasPhoto =
            Boolean(entry.photoDataUrl) && !brokenImages[entry.id];
          const heightRatioPct =
            typeof entry.heightCm === 'number'
              ? Math.max(
                  8,
                  Math.min(100, Math.round((entry.heightCm / item.plantMaxHeightCm) * 100))
                )
              : 0;
          const vitalityChanged =
            prevVitality !== null && prevVitality !== entry.vitalityStatus;

          return (
            <li key={entry.id} className="relative">
              {/* Timeline Axis Node */}
              <span
                aria-hidden="true"
                className={`absolute -left-6 sm:-left-8 top-4 w-5 h-5 sm:w-6 sm:h-6 rounded-full border-2 flex items-center justify-center ${style.nodeBg}`}
              >
                {renderVitalityIcon(entry.vitalityStatus)}
              </span>

              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-3">
                {/* Milestone Header Row */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="inline-flex items-center gap-1 font-semibold text-zinc-800 dark:text-zinc-200 tabular-nums">
                        <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                        {formatDateHeader(entry.entryDate)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                        {plantDisplayName}
                      </span>
                      {entry.weatherSnapshot && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{entry.weatherSnapshot}</span>
                        </>
                      )}
                    </div>

                    {/* Vitality Status & Transition Line */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <span className={`font-bold ${style.text}`}>
                        {vitalityLabels[entry.vitalityStatus]}
                      </span>
                      {vitalityChanged && prevVitality && (
                        <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400">
                          <span aria-hidden="true">·</span>
                          <span>{t('journalTimelineTransitionLabel')}:</span>
                          <span className={VITALITY_STYLES[prevVitality].text}>
                            {vitalityLabels[prevVitality]}
                          </span>
                          <ArrowRight className="w-3 h-3" />
                          <span className={`font-semibold ${style.text}`}>
                            {vitalityLabels[entry.vitalityStatus]}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectEntry(entry)}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {t('journalTimelineOpenDetail')}
                  </button>
                </div>

                {/* Height & Botanical Metric Progression Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                        <Ruler className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        {typeof entry.heightCm === 'number'
                          ? `${entry.heightCm} cm`
                          : t('journalTimelineNoHeightMetric')}
                      </span>

                      {heightDeltaCm !== null && (
                        <span
                          className={`inline-flex items-center gap-0.5 font-semibold tabular-nums ${
                            heightDeltaCm > 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : heightDeltaCm < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          {heightDeltaCm > 0 ? (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          ) : heightDeltaCm < 0 ? (
                            <ArrowDownRight className="w-3.5 h-3.5" />
                          ) : (
                            <Minus className="w-3 h-3" />
                          )}
                          <span>
                            {heightDeltaCm > 0 ? `+${heightDeltaCm}` : heightDeltaCm} cm
                          </span>
                        </span>
                      )}

                      {item.isFirstForPlant && typeof entry.heightCm === 'number' && (
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {t('journalTimelineFirstRecord')}
                        </span>
                      )}

                      {typeof entry.leafCount === 'number' && (
                        <span className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 tabular-nums">
                          <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                            ·
                          </span>
                          <Leaf className="w-3.5 h-3.5 text-zinc-400" />
                          <span>
                            {entry.leafCount} {t('journalLeafCountLabel').toLowerCase()}
                            {leafDelta !== null && leafDelta !== 0
                              ? ` (${leafDelta > 0 ? `+${leafDelta}` : leafDelta})`
                              : ''}
                          </span>
                        </span>
                      )}

                      {typeof entry.soilMoisturePercent === 'number' && (
                        <span className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 tabular-nums">
                          <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                            ·
                          </span>
                          <Droplets className="w-3.5 h-3.5 text-sky-500" />
                          <span>{entry.soilMoisturePercent}%</span>
                        </span>
                      )}
                    </div>

                    {typeof entry.heightCm === 'number' && (
                      <div className="w-full h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
                          style={{ width: `${heightRatioPct}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {entry.photoDataUrl && hasPhoto && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenLightbox(
                          entry.photoDataUrl!,
                          `${plantDisplayName} · ${formatDateHeader(entry.entryDate)}`
                        )
                      }
                      className="w-16 h-16 rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 shrink-0 cursor-zoom-in bg-zinc-100 dark:bg-zinc-800 self-start sm:self-center"
                    >
                      <img
                        src={entry.photoDataUrl}
                        alt={`${plantDisplayName} ${entry.entryDate}`}
                        referrerPolicy="no-referrer"
                        onError={() => onImageError(entry.id)}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  )}
                </div>

                {/* Notes Preview */}
                <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed line-clamp-2">
                  {entry.notes}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
};
