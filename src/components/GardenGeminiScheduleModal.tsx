import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  CloudRain,
  Droplets,
  Leaf,
  Loader2,
  RefreshCw,
  Sparkles,
  ThermometerSun,
  TrendingUp,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import {
  GrowthJournalRecord,
  subscribeUserGrowthJournals,
} from '../lib/firebaseGrowthJournal';
import { Plant } from '../types';
import {
  buildPlantTelemetryList,
  buildWeatherContextPayload,
  GeminiPlantCareSchedule,
  getCachedGeminiSchedules,
  requestGeminiGardenSchedules,
  syncAppliedScheduleToLocalPlanner,
} from '../utils/adaptiveCareScheduler';
import {
  getLocalPendingJournals,
  OfflinePendingJournalRecord,
} from '../utils/offlineOutbox';

interface GardenGeminiScheduleModalProps {
  plants: Plant[];
  initialPlantId?: string | null;
  onClose: () => void;
}

export const GardenGeminiScheduleModal: React.FC<GardenGeminiScheduleModalProps> = ({
  plants,
  initialPlantId = null,
  onClose,
}) => {
  const { weather, language, localeTag, isOffline, applyPlantCareSchedule, t } = useApp();
  const { user } = useFirebaseAuth();

  const [scope, setScope] = useState<'single' | 'all'>(
    initialPlantId ? 'single' : 'all'
  );
  const [focusedPlantId, setFocusedPlantId] = useState<string>(
    initialPlantId || plants[0]?.id || ''
  );

  const [cloudJournals, setCloudJournals] = useState<GrowthJournalRecord[]>([]);
  const [pendingJournals, setPendingJournals] = useState<OfflinePendingJournalRecord[]>([]);

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [gardenBrief, setGardenBrief] = useState<string>('');
  const [generatedAtIso, setGeneratedAtIso] = useState<string | null>(null);
  const [schedulesByPlantId, setSchedulesByPlantId] = useState<
    Record<string, GeminiPlantCareSchedule>
  >(() => getCachedGeminiSchedules());
  const [appliedPlantIds, setAppliedPlantIds] = useState<Record<string, boolean>>({});
  const [isApplyingAll, setIsApplyingAll] = useState<boolean>(false);

  // Close on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Load local offline pending journals + Firestore journals when signed in
  useEffect(() => {
    let active = true;
    getLocalPendingJournals()
      .then((rows) => {
        if (active) setPendingJournals(rows);
      })
      .catch(() => {});

    if (!user) return () => { active = false; };
    const unsub = subscribeUserGrowthJournals(
      user.uid,
      (records) => {
        if (active) setCloudJournals(records);
      },
      () => {}
    );
    return () => {
      active = false;
      unsub();
    };
  }, [user]);

  const scopedPlants = useMemo(() => {
    if (scope === 'single') {
      const found = plants.find((p) => p.id === focusedPlantId) || plants[0];
      return found ? [found] : [];
    }
    return plants.slice(0, 8);
  }, [plants, scope, focusedPlantId]);

  const weatherContext = useMemo(
    () => buildWeatherContextPayload(weather),
    [weather]
  );

  const plantsTelemetry = useMemo(
    () =>
      buildPlantTelemetryList({
        plants: scopedPlants,
        cloudJournals,
        pendingJournals,
      }),
    [scopedPlants, cloudJournals, pendingJournals]
  );

  const handleGenerate = async () => {
    if (scopedPlants.length === 0) return;
    if (isOffline) {
      setErrorMsg(t('gardenGeminiOfflineErr'));
      return;
    }

    setIsGenerating(true);
    setErrorMsg(null);
    try {
      const result = await requestGeminiGardenSchedules({
        plantsTelemetry,
        weatherContext,
        language,
      });

      const merged = { ...schedulesByPlantId };
      for (const item of result.plantSchedules) {
        if (item?.plantId) {
          merged[item.plantId] = item;
        }
      }
      setSchedulesByPlantId(merged);
      setGardenBrief(result.gardenWeatherBrief || '');
      setGeneratedAtIso(result.generatedAtIso);
    } catch (err: any) {
      setErrorMsg(err?.message || t('gardenGeminiFetchErr'));
    } finally {
      setIsGenerating(false);
    }
  };

  // Auto-generate when opening if no cached schedules exist for scoped plants and online
  useEffect(() => {
    if (scopedPlants.length === 0 || isOffline) return;
    const missingAny = scopedPlants.some((p) => !schedulesByPlantId[p.id]);
    if (missingAny && !isGenerating && !generatedAtIso) {
      void handleGenerate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, focusedPlantId]);

  const handleApplyOne = async (plant: Plant, schedule: GeminiPlantCareSchedule) => {
    applyPlantCareSchedule(plant.id, {
      wateringFrequencyDays: schedule.wateringSchedule.frequencyDays,
      fertilizingFrequencyDays: schedule.fertilizingSchedule.frequencyDays,
      recommendedWaterAmount: schedule.wateringSchedule.recommendedAmount,
      recommendedFertilizer: `${schedule.fertilizingSchedule.recommendedFormula} (${schedule.fertilizingSchedule.dosagePerApplication})`,
      minMoistureThreshold: schedule.wateringSchedule.minMoistureThreshold,
      maxMoistureThreshold: schedule.wateringSchedule.maxMoistureThreshold,
      notes: schedule.growthWeatherDiagnosis,
    });
    await syncAppliedScheduleToLocalPlanner(plant, schedule);
    setAppliedPlantIds((prev) => ({ ...prev, [plant.id]: true }));
  };

  const handleApplyAll = async () => {
    setIsApplyingAll(true);
    try {
      for (const plant of scopedPlants) {
        const sch = schedulesByPlantId[plant.id];
        if (sch) {
          await handleApplyOne(plant, sch);
        }
      }
    } finally {
      setIsApplyingAll(false);
    }
  };

  const formatShortDate = (iso: string) => {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return iso;
    return parsed.toLocaleDateString(localeTag, {
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
    });
  };

  const hasAnyReadySchedule = scopedPlants.some((p) => Boolean(schedulesByPlantId[p.id]));

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gemini-garden-scheduler-title"
    >
      <div className="bg-white dark:bg-zinc-900 rounded-2xl max-w-4xl w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden my-auto flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 bg-white dark:bg-zinc-900">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-200/60 dark:border-emerald-800/60">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="gemini-garden-scheduler-title"
                className="font-bold text-base text-zinc-900 dark:text-zinc-100 truncate"
              >
                {t('gardenGeminiTitle')}
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {t('gardenGeminiSubtitle')}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label={t('close')}
            className="min-h-[40px] min-w-[40px] rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scope & Telemetry Control Bar */}
        <div className="px-5 py-3 bg-zinc-50 dark:bg-zinc-950/60 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setScope('single')}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                scope === 'single'
                  ? 'bg-emerald-700 text-white'
                  : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
              }`}
            >
              {t('gardenGeminiScopeSingle')}
            </button>
            <button
              onClick={() => setScope('all')}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                scope === 'all'
                  ? 'bg-emerald-700 text-white'
                  : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
              }`}
            >
              {t('gardenGeminiScopeAll', { count: Math.min(plants.length, 8) })}
            </button>

            {scope === 'single' && plants.length > 1 && (
              <select
                value={focusedPlantId}
                onChange={(e) => setFocusedPlantId(e.target.value)}
                aria-label={t('gardenGeminiSelectPlant')}
                className="min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200"
              >
                {plants.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <button
            onClick={() => void handleGenerate()}
            disabled={isGenerating || scopedPlants.length === 0 || isOffline}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            {isGenerating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            <span>{isGenerating ? t('gardenGeminiGenerating') : t('gardenGeminiGenerateBtn')}</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Weather History + Telemetry Inputs Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                <ThermometerSun className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="truncate">{weather.city.split('/')[0].trim()}</span>
              </div>
              <div className="mt-1 text-sm font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                {weatherContext.metrics.avgTempC}°C · {weatherContext.metrics.avgHumidityPct}%
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                {t('gardenGeminiWeatherDays', { days: weatherContext.metrics.observedDaysCount })}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                <CloudRain className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                <span className="truncate">{t('gardenGeminiRain7d')}</span>
              </div>
              <div className="mt-1 text-sm font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                {weatherContext.metrics.forecastRainMm7d} mm
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                {t('gardenGeminiObservedRain', { mm: weatherContext.metrics.totalObservedRainfallMm })}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span className="truncate">{t('gardenGeminiJournalCount')}</span>
              </div>
              <div className="mt-1 text-sm font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                {plantsTelemetry.reduce((sum, p) => sum + p.growthMetrics.entryCount, 0)}
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                {t('gardenGeminiPlantsMonitored', { count: scopedPlants.length })}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                <Leaf className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="truncate">{t('gardenGeminiHeatUv')}</span>
              </div>
              <div className="mt-1 text-sm font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                UV {weatherContext.metrics.maxUvIndex} · {weatherContext.metrics.heatStressDays}d
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {weatherContext.current.condition}
              </div>
            </div>
          </div>

          {isOffline && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2.5">
              <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{t('gardenGeminiOfflineNotice')}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              {!isOffline && (
                <button
                  onClick={() => void handleGenerate()}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-rose-600 text-white font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t('gardenGeminiRetry')}
                </button>
              )}
            </div>
          )}

          {gardenBrief && (
            <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 text-xs text-emerald-950 dark:text-emerald-200 leading-relaxed">
              <div className="font-semibold text-emerald-800 dark:text-emerald-300 mb-1 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{t('gardenGeminiWeatherBriefLabel')}</span>
              </div>
              <p>{gardenBrief}</p>
            </div>
          )}

          {/* Loading State */}
          {isGenerating && (
            <div className="p-8 rounded-2xl border border-zinc-200 dark:border-zinc-800 text-center space-y-2.5">
              <Loader2 className="w-7 h-7 text-emerald-600 animate-spin mx-auto" />
              <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                {t('gardenGeminiAnalyzing')}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('gardenGeminiAnalyzingSub')}
              </p>
            </div>
          )}

          {/* Per-Plant Recommendations */}
          {!isGenerating &&
            scopedPlants.map((plant) => {
              const telemetry = plantsTelemetry.find((item) => item.plantId === plant.id);
              const schedule = schedulesByPlantId[plant.id];
              const isApplied = Boolean(appliedPlantIds[plant.id]);

              return (
                <div
                  key={plant.id}
                  className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3.5"
                >
                  {/* Plant Top Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-100 dark:border-zinc-800">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={plant.imageUrl}
                        alt={plant.name}
                        className="w-11 h-11 rounded-xl object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="font-bold text-sm text-zinc-900 dark:text-zinc-100 truncate">
                            {plant.name}
                          </h4>
                          {schedule && (
                            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                              {schedule.confidenceScore}% AI
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                          {telemetry?.growthMetrics.latestHeightCm != null
                            ? `${telemetry.growthMetrics.latestHeightCm}cm (${telemetry.growthMetrics.heightRateCmPerWeek >= 0 ? '+' : ''}${telemetry.growthMetrics.heightRateCmPerWeek}cm/wk)`
                            : plant.scientificName}{' '}
                          · {t('gardenGeminiSoilNow', { pct: plant.soilMoisturePercent ?? 50 })}
                        </p>
                      </div>
                    </div>

                    {schedule && (
                      <button
                        onClick={() => void handleApplyOne(plant, schedule)}
                        className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          isApplied
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700'
                            : 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90'
                        }`}
                      >
                        {isApplied ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Calendar className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isApplied ? t('gardenGeminiAppliedBtn') : t('gardenGeminiApplyBtn')}
                        </span>
                      </button>
                    )}
                  </div>

                  {!schedule ? (
                    <div className="py-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
                      {t('gardenGeminiNoScheduleYet')}
                    </div>
                  ) : (
                    <>
                      <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                        {schedule.growthWeatherDiagnosis}
                      </p>

                      {/* Two-Column Schedule Grid */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {/* Watering Schedule */}
                        <div className="p-3.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-900/60 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-sky-900 dark:text-sky-200">
                              <Droplets className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                              <span>{t('gardenGeminiWaterCardTitle')}</span>
                            </div>
                            <span className="text-xs font-bold text-sky-700 dark:text-sky-300 tabular-nums">
                              {t('gardenGeminiEveryDays', {
                                days: schedule.wateringSchedule.frequencyDays,
                              })}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-[11px]">
                            <div>
                              <span className="text-zinc-500 dark:text-zinc-400 block">
                                {t('gardenGeminiTimeLabel')}
                              </span>
                              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                                {schedule.wateringSchedule.optimalTimeOfDay}
                              </span>
                            </div>
                            <div>
                              <span className="text-zinc-500 dark:text-zinc-400 block">
                                {t('gardenGeminiDosageLabel')}
                              </span>
                              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                                {schedule.wateringSchedule.recommendedAmount}
                              </span>
                            </div>
                          </div>

                          <div className="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
                            {t('gardenGeminiSoilRange', {
                              min: schedule.wateringSchedule.minMoistureThreshold,
                              max: schedule.wateringSchedule.maxMoistureThreshold,
                            })}
                          </div>

                          {schedule.wateringSchedule.nextDatesIso.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {schedule.wateringSchedule.nextDatesIso.slice(0, 3).map((d, i) => (
                                <span
                                  key={`${d}-${i}`}
                                  className="px-2 py-0.5 rounded-lg bg-white dark:bg-zinc-900 border border-sky-200 dark:border-sky-800 text-[11px] font-semibold text-sky-800 dark:text-sky-300 tabular-nums"
                                >
                                  {formatShortDate(d)}
                                </span>
                              ))}
                            </div>
                          )}

                          <p className="text-[11px] text-sky-900/80 dark:text-sky-200/80 leading-snug">
                            {schedule.wateringSchedule.adjustmentReason}
                          </p>
                        </div>

                        {/* Fertilizing Schedule */}
                        <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                              <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                              <span>{t('gardenGeminiFertCardTitle')}</span>
                            </div>
                            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                              {t('gardenGeminiEveryDays', {
                                days: schedule.fertilizingSchedule.frequencyDays,
                              })}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-[11px]">
                            <div>
                              <span className="text-zinc-500 dark:text-zinc-400 block">
                                {t('gardenGeminiFormulaLabel')}
                              </span>
                              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                                {schedule.fertilizingSchedule.recommendedFormula}
                              </span>
                            </div>
                            <div>
                              <span className="text-zinc-500 dark:text-zinc-400 block">
                                {t('gardenGeminiDosageLabel')}
                              </span>
                              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                                {schedule.fertilizingSchedule.dosagePerApplication}
                              </span>
                            </div>
                          </div>

                          <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                            {t('gardenGeminiStageFocus', {
                              stage: schedule.fertilizingSchedule.growthStageFocus,
                            })}
                          </div>

                          {schedule.fertilizingSchedule.nextDatesIso.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {schedule.fertilizingSchedule.nextDatesIso.slice(0, 3).map((d, i) => (
                                <span
                                  key={`${d}-${i}`}
                                  className="px-2 py-0.5 rounded-lg bg-white dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 tabular-nums"
                                >
                                  {formatShortDate(d)}
                                </span>
                              ))}
                            </div>
                          )}

                          <p className="text-[11px] text-emerald-900/80 dark:text-emerald-200/80 leading-snug">
                            {schedule.fertilizingSchedule.adjustmentReason}
                          </p>
                        </div>
                      </div>

                      {schedule.careAlerts.length > 0 && (
                        <ul className="space-y-1 text-[11px] text-zinc-600 dark:text-zinc-400 pt-0.5">
                          {schedule.careAlerts.map((tip, idx) => (
                            <li key={idx} className="flex items-start gap-1.5">
                              <span className="text-emerald-600 font-bold">•</span>
                              <span>{tip}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  )}
                </div>
              );
            })}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
            {generatedAtIso
              ? t('gardenGeminiSyncedNote')
              : t('gardenGeminiPlannerSyncHint')}
          </div>
          <div className="flex items-center gap-2">
            {hasAnyReadySchedule && scopedPlants.length > 1 && (
              <button
                onClick={() => void handleApplyAll()}
                disabled={isApplyingAll}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{t('gardenGeminiApplyAllBtn')}</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-xs font-semibold hover:bg-zinc-300 dark:hover:bg-zinc-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('close')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
