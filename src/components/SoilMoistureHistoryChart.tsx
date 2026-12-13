import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ReferenceArea,
} from 'recharts';
import { Droplets } from 'lucide-react';
import { Plant } from '../types';
import { useApp } from '../context/AppContext';

interface SoilMoistureHistoryChartProps {
  plants: Plant[];
  compactSinglePlant?: Plant;
  onSelectPlant?: (plant: Plant) => void;
}

const LINE_PALETTE = [
  '#0284c7', // sky-600
  '#059669', // emerald-600
  '#d97706', // amber-600
  '#7c3aed', // violet-600
  '#e11d48', // rose-600
  '#0d9488', // teal-600
  '#2563eb', // blue-600
];

function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildSevenDayMoistureSeries(plant: Plant, localeTag: string) {
  const now = new Date();
  const todayKey = formatDateKey(now);
  const currentMoisture = Math.round(plant.soilMoisturePercent ?? 50);
  const minThresh = plant.minMoistureThreshold ?? 45;
  const maxThresh = plant.maxMoistureThreshold ?? 75;
  const freq = Math.max(1, plant.wateringFrequencyDays || 2);
  const wateredTarget = Math.min(86, Math.max(68, maxThresh));

  const explicitMap = new Map<string, number>();
  (plant.soilMoistureHistory || []).forEach(entry => {
    if (entry?.date) {
      explicitMap.set(entry.date, Math.round(Math.max(0, Math.min(100, entry.moisturePercent))));
    }
  });

  const waterDates = new Set<string>();
  if (plant.lastWatered) {
    waterDates.add(plant.lastWatered.slice(0, 10));
  }
  (plant.careLogs || []).forEach(log => {
    if (log.type === 'water' && log.date) {
      waterDates.add(log.date.slice(0, 10));
    }
  });

  // Seeded hash per plant ID so plants without logs get distinct deterministic curves
  let seed = 0;
  for (let i = 0; i < plant.id.length; i++) {
    seed = (seed * 31 + plant.id.charCodeAt(i)) % 997;
  }

  return Array.from({ length: 7 }, (_, idx) => {
    const daysAgo = 6 - idx;
    const d = new Date(now);
    d.setDate(now.getDate() - daysAgo);
    const dateKey = formatDateKey(d);
    const label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    const fullLabel = d.toLocaleDateString(localeTag, {
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
    });

    let value: number;
    if (dateKey === todayKey) {
      value = currentMoisture;
    } else if (explicitMap.has(dateKey)) {
      value = explicitMap.get(dateKey)!;
    } else if (waterDates.has(dateKey)) {
      value = Math.min(92, wateredTarget + ((seed + idx) % 5) - 2);
    } else {
      // Simulate cyclical evapotranspiration drop between waterings converging cleanly toward today's reading
      const cyclePos = (daysAgo + (seed % freq)) % freq;
      const dailyDryRate = Math.max(6, Math.round((wateredTarget - Math.max(22, minThresh - 10)) / freq));
      const baseEstimate = wateredTarget - (freq - cyclePos) * dailyDryRate;
      const blendWeight = Math.max(0, 1 - daysAgo / 6);
      const waveOffset = ((seed + idx * 7) % 5) - 2;
      value = Math.round(
        baseEstimate * (1 - blendWeight * 0.45) + currentMoisture * (blendWeight * 0.45) + waveOffset
      );
      value = Math.max(16, Math.min(92, value));
    }

    return {
      dateKey,
      label,
      fullLabel,
      moisture: value,
    };
  });
}

export const SoilMoistureHistoryChart: React.FC<SoilMoistureHistoryChartProps> = ({
  plants,
  compactSinglePlant,
  onSelectPlant,
}) => {
  const { t, localeTag, theme } = useApp();
  const [viewMode, setViewMode] = useState<'all' | 'single'>('all');
  const [focusedPlantId, setFocusedPlantId] = useState<string | null>(null);
  const [hiddenPlantIds, setHiddenPlantIds] = useState<Record<string, boolean>>({});

  const isDark = theme === 'dark';
  const gridStroke = isDark ? '#27272a' : '#e4e4e7';
  const axisTickColor = isDark ? '#a1a1aa' : '#71717a';

  // Compact single-plant mode (used inside Plant Detail Modal)
  const compactData = useMemo(() => {
    if (!compactSinglePlant) return [];
    return buildSevenDayMoistureSeries(compactSinglePlant, localeTag);
  }, [compactSinglePlant, localeTag]);

  const effectiveFocusedPlant = useMemo(() => {
    if (plants.length === 0) return null;
    if (focusedPlantId) {
      const found = plants.find(p => p.id === focusedPlantId);
      if (found) return found;
    }
    return plants[0];
  }, [plants, focusedPlantId]);

  const chartSeriesData = useMemo(() => {
    if (plants.length === 0) return [];
    const perPlant = plants.map(p => ({
      plant: p,
      series: buildSevenDayMoistureSeries(p, localeTag),
    }));

    return perPlant[0].series.map((daySlot, idx) => {
      const row: Record<string, string | number> = {
        dateKey: daySlot.dateKey,
        label: daySlot.label,
        fullLabel: daySlot.fullLabel,
      };
      perPlant.forEach(({ plant, series }) => {
        row[plant.id] = series[idx]?.moisture ?? 50;
      });
      return row;
    });
  }, [plants, localeTag]);

  const stats = useMemo(() => {
    if (plants.length === 0) {
      return { avg7d: 0, min7d: 0, dryCount: 0 };
    }
    if (viewMode === 'single' && effectiveFocusedPlant) {
      const pts = buildSevenDayMoistureSeries(effectiveFocusedPlant, localeTag);
      const sum = pts.reduce((acc, pt) => acc + pt.moisture, 0);
      const minVal = Math.min(...pts.map(pt => pt.moisture));
      const minThresh = effectiveFocusedPlant.minMoistureThreshold ?? 45;
      const dryDays = pts.filter(pt => pt.moisture <= minThresh).length;
      return {
        avg7d: Math.round(sum / pts.length),
        min7d: minVal,
        dryCount: dryDays,
      };
    }

    let total = 0;
    let count = 0;
    let lowest = 100;
    plants.forEach(p => {
      const pts = buildSevenDayMoistureSeries(p, localeTag);
      pts.forEach(pt => {
        total += pt.moisture;
        count++;
        if (pt.moisture < lowest) lowest = pt.moisture;
      });
    });
    const belowThresholdNow = plants.filter(
      p => (p.soilMoisturePercent ?? 50) <= (p.minMoistureThreshold ?? 45)
    ).length;

    return {
      avg7d: count > 0 ? Math.round(total / count) : 0,
      min7d: count > 0 ? lowest : 0,
      dryCount: belowThresholdNow,
    };
  }, [plants, viewMode, effectiveFocusedPlant, localeTag]);

  // 1. Compact modal rendering for a single plant
  if (compactSinglePlant) {
    const minThresh = compactSinglePlant.minMoistureThreshold ?? 45;
    const maxThresh = compactSinglePlant.maxMoistureThreshold ?? 75;
    return (
      <div className="pt-3 border-t border-sky-200/70 dark:border-sky-900/50 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-sky-950 dark:text-sky-100">
            {t('smhTitle')} (7d)
          </span>
          <span className="text-[11px] text-sky-800 dark:text-sky-300 tabular-nums">
            {t('smhOptimalBand')}: {minThresh}%–{maxThresh}%
          </span>
        </div>
        <div className="h-44 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={compactData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id={`smhGrad-${compactSinglePlant.id}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0284c7" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#0284c7" stopOpacity={0.03} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: axisTickColor }}
                tickLine={false}
                axisLine={{ stroke: gridStroke }}
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fontSize: 11, fill: axisTickColor }}
                tickLine={false}
                axisLine={false}
                unit="%"
              />
              <ReferenceArea
                y1={minThresh}
                y2={maxThresh}
                fill="#10b981"
                fillOpacity={isDark ? 0.12 : 0.1}
              />
              <ReferenceLine
                y={minThresh}
                stroke="#e11d48"
                strokeDasharray="4 4"
                strokeWidth={1.5}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || !payload.length) return null;
                  const point = payload[0].payload as { fullLabel: string; moisture: number };
                  const isLow = point.moisture <= minThresh;
                  return (
                    <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 shadow-lg text-xs">
                      <div className="font-bold text-zinc-900 dark:text-zinc-100 mb-1">
                        {point.fullLabel}
                      </div>
                      <div className="flex items-center justify-between gap-3 tabular-nums">
                        <span className="text-zinc-500 dark:text-zinc-400">{compactSinglePlant.name}:</span>
                        <span
                          className={`font-extrabold ${
                            isLow
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-sky-600 dark:text-sky-400'
                          }`}
                        >
                          {point.moisture}%
                        </span>
                      </div>
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="moisture"
                stroke="#0284c7"
                strokeWidth={2.5}
                fill={`url(#smhGrad-${compactSinglePlant.id})`}
                dot={{ r: 3.5, fill: '#0284c7', stroke: isDark ? '#18181b' : '#ffffff', strokeWidth: 1.5 }}
                activeDot={{ r: 5 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    );
  }

  if (plants.length === 0) return null;

  const visiblePlants = plants.filter(p => !hiddenPlantIds[p.id]);

  return (
    <section
      className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4"
      aria-label={t('smhTitle')}
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 shrink-0">
            <Droplets className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-zinc-900 dark:text-zinc-100">
              {t('smhTitle')}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('smhSubtitle')}
            </p>
          </div>
        </div>

        {/* Mode Segmented Control */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('all')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === 'all'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {t('smhModeAll')}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('single')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === 'single'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {t('smhModeSingle')}
            </button>
          </div>
        </div>
      </div>

      {/* Inline 3-Metric Summary Strip */}
      <div className="grid grid-cols-3 gap-3 border-y border-zinc-200 dark:border-zinc-800 py-3 text-xs">
        <div>
          <span className="text-zinc-500 dark:text-zinc-400 block text-[11px]">
            {t('smhKpiAvg')}
          </span>
          <strong className="text-base font-extrabold text-zinc-900 dark:text-zinc-100 tabular-nums">
            {stats.avg7d}%
          </strong>
        </div>
        <div>
          <span className="text-zinc-500 dark:text-zinc-400 block text-[11px]">
            {t('smhKpiMin')}
          </span>
          <strong className="text-base font-extrabold text-zinc-900 dark:text-zinc-100 tabular-nums">
            {stats.min7d}%
          </strong>
        </div>
        <div>
          <span className="text-zinc-500 dark:text-zinc-400 block text-[11px]">
            {viewMode === 'single' ? t('smhKpiDryDays') : t('smhKpiBelowThreshold')}
          </span>
          <strong
            className={`text-base font-extrabold tabular-nums ${
              stats.dryCount > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {stats.dryCount}
          </strong>
        </div>
      </div>

      {/* Interactive Plant Selector / Legend Chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        {plants.map((plant, idx) => {
          const color = LINE_PALETTE[idx % LINE_PALETTE.length];
          const isFocused = effectiveFocusedPlant?.id === plant.id;
          const isHidden = Boolean(hiddenPlantIds[plant.id]);

          if (viewMode === 'single') {
            return (
              <button
                key={plant.id}
                type="button"
                onClick={() => setFocusedPlantId(plant.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  isFocused
                    ? 'bg-emerald-600 text-white font-bold'
                    : 'bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700'
                }`}
              >
                <span className="truncate max-w-[160px]">{plant.name}</span>
                <span className="tabular-nums opacity-85">({plant.soilMoisturePercent ?? 50}%)</span>
              </button>
            );
          }

          return (
            <button
              key={plant.id}
              type="button"
              onClick={() =>
                setHiddenPlantIds(prev => ({ ...prev, [plant.id]: !prev[plant.id] }))
              }
              className={`px-2.5 py-1 rounded-xl text-xs font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                isHidden
                  ? 'border-zinc-200 dark:border-zinc-800 text-zinc-400 dark:text-zinc-500 opacity-60'
                  : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/70 text-zinc-800 dark:text-zinc-200'
              }`}
              title={plant.name}
            >
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: isHidden ? '#a1a1aa' : color }}
              />
              <span className="truncate max-w-[140px]">{plant.name}</span>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                {plant.soilMoisturePercent ?? 50}%
              </span>
            </button>
          );
        })}

        {viewMode === 'single' && effectiveFocusedPlant && onSelectPlant && (
          <button
            type="button"
            onClick={() => onSelectPlant(effectiveFocusedPlant)}
            className="ml-auto text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
          >
            {t('smhInspectPlantBtn')}
          </button>
        )}
      </div>

      {/* Main Recharts Canvas */}
      <div className="h-64 sm:h-72 w-full min-w-0">
        {viewMode === 'all' ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartSeriesData} margin={{ top: 10, right: 16, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: axisTickColor }}
                tickLine={false}
                axisLine={{ stroke: gridStroke }}
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fontSize: 11, fill: axisTickColor }}
                tickLine={false}
                axisLine={false}
                unit="%"
              />
              <ReferenceLine
                y={45}
                stroke="#e11d48"
                strokeDasharray="4 4"
                strokeWidth={1}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || !payload.length) return null;
                  const first = payload[0]?.payload as { fullLabel?: string } | undefined;
                  return (
                    <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-3 shadow-xl text-xs space-y-1.5 min-w-[200px]">
                      <div className="font-extrabold text-zinc-900 dark:text-zinc-100 border-b border-zinc-100 dark:border-zinc-800 pb-1">
                        {first?.fullLabel}
                      </div>
                      {payload.map(entry => {
                        const pObj = plants.find(p => p.id === entry.dataKey);
                        const val = Number(entry.value ?? 0);
                        const isLow = val <= (pObj?.minMoistureThreshold ?? 45);
                        return (
                          <div
                            key={String(entry.dataKey)}
                            className="flex items-center justify-between gap-3"
                          >
                            <span className="flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300 truncate max-w-[150px]">
                              <span
                                className="w-2 h-2 rounded-xs shrink-0"
                                style={{ backgroundColor: entry.color }}
                              />
                              <span className="truncate">{pObj?.name || String(entry.name)}</span>
                            </span>
                            <span
                              className={`font-extrabold tabular-nums ${
                                isLow
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-zinc-900 dark:text-zinc-100'
                              }`}
                            >
                              {val}%
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                }}
              />
              {visiblePlants.map(plant => {
                const origIdx = plants.findIndex(p => p.id === plant.id);
                const stroke = LINE_PALETTE[origIdx % LINE_PALETTE.length];
                return (
                  <Line
                    key={plant.id}
                    type="monotone"
                    dataKey={plant.id}
                    name={plant.name}
                    stroke={stroke}
                    strokeWidth={2.25}
                    dot={{ r: 3.5, fill: stroke, stroke: isDark ? '#18181b' : '#ffffff', strokeWidth: 1.5 }}
                    activeDot={{ r: 5.5 }}
                  />
                );
              })}
            </LineChart>
          </ResponsiveContainer>
        ) : (
          effectiveFocusedPlant && (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={buildSevenDayMoistureSeries(effectiveFocusedPlant, localeTag)}
                margin={{ top: 10, right: 16, left: -12, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="smhSingleGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0284c7" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#0284c7" stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={{ stroke: gridStroke }}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={false}
                  unit="%"
                />
                <ReferenceArea
                  y1={effectiveFocusedPlant.minMoistureThreshold ?? 45}
                  y2={effectiveFocusedPlant.maxMoistureThreshold ?? 75}
                  fill="#10b981"
                  fillOpacity={isDark ? 0.12 : 0.1}
                />
                <ReferenceLine
                  y={effectiveFocusedPlant.minMoistureThreshold ?? 45}
                  stroke="#e11d48"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const pt = payload[0].payload as { fullLabel: string; moisture: number };
                    const minT = effectiveFocusedPlant.minMoistureThreshold ?? 45;
                    const isLow = pt.moisture <= minT;
                    return (
                      <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-3 shadow-xl text-xs space-y-1">
                        <div className="font-extrabold text-zinc-900 dark:text-zinc-100">
                          {pt.fullLabel}
                        </div>
                        <div className="flex items-center justify-between gap-4 tabular-nums">
                          <span className="text-zinc-600 dark:text-zinc-400">
                            {effectiveFocusedPlant.name}
                          </span>
                          <span
                            className={`font-extrabold ${
                              isLow
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-sky-600 dark:text-sky-400'
                            }`}
                          >
                            {pt.moisture}%
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                          {t('smhOptimalBand')}: {minT}% –{' '}
                          {effectiveFocusedPlant.maxMoistureThreshold ?? 75}%
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="moisture"
                  name={effectiveFocusedPlant.name}
                  stroke="#0284c7"
                  strokeWidth={2.5}
                  fill="url(#smhSingleGrad)"
                  dot={{ r: 4, fill: '#0284c7', stroke: isDark ? '#18181b' : '#ffffff', strokeWidth: 1.5 }}
                  activeDot={{ r: 6 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          )
        )}
      </div>
    </section>
  );
};
