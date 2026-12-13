import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { FarmProfile } from '../types';
import { getOfflineScanRecords, OfflineScanRecord } from '../utils/offlineOutbox';
import {
  AppButton,
  AppCard,
  AppInput,
  AppModal,
  AppSelect,
  BrandLogo,
  EmptyState,
  ErrorState,
  LoadingState,
  ResilientImage,
  SectionHeader,
} from './ui/DesignSystem';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CalendarClock,
  CheckCircle2,
  Cloud,
  CloudLightning,
  CloudRain,
  Droplets,
  Flower2,
  MapPin,
  Mic,
  Plus,
  RotateCw,
  ScanLine,
  Sparkles,
  Sprout,
  Stethoscope,
  Sun,
  Thermometer,
  Wind,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

interface DashboardViewProps {
  onNavigateTab: (tab: string) => void;
  onAskAI: (prompt?: string) => void;
  onOpenVoiceAssistant: () => void;
  onOpenJournal: (plantId?: string) => void;
}

type TaskFilter = 'all' | 'water' | 'followup';

const WEATHER_REGION_OPTIONS = [
  'Đồng Bằng Sông Cửu Long / TP.HCM',
  'Đà Lạt & Tây Nguyên',
  'Cần Thơ & Miền Tây',
  'Hà Nội & Miền Bắc',
  'Đà Nẵng & Miền Trung',
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigateTab,
  onAskAI,
  onOpenVoiceAssistant,
  onOpenJournal,
}) => {
  const {
    theme,
    t,
    localeTag,
    farms,
    activeFarm,
    selectFarm,
    addCustomFarm,
    weather,
    isWeatherLoading,
    weatherError,
    refreshLiveWeather,
    weatherAlerts,
    weatherPestAlerts,
    smartIrrigationAlerts,
    dismissAlert,
    dismissIrrigationAlert,
    dismissPestAlert,
    dismissAllUrgentAlerts,
    restoreDismissedAlerts,
    dismissedUrgentCount,
    plants,
    plantsDueForWatering,
    waterPlant,
  } = useApp();

  const [taskFilter, setTaskFilter] = useState<TaskFilter>('all');
  const [aiPrompt, setAiPrompt] = useState('');
  const [offlineScans, setOfflineScans] = useState<OfflineScanRecord[]>([]);
  const [isAddFarmOpen, setIsAddFarmOpen] = useState(false);
  const [newFarmName, setNewFarmName] = useState('');
  const [newFarmRegion, setNewFarmRegion] = useState(WEATHER_REGION_OPTIONS[0]);
  const [newFarmArea, setNewFarmArea] = useState('1.5 ha');
  const [newFarmType, setNewFarmType] = useState<FarmProfile['farmType']>('farm');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    let active = true;
    void getOfflineScanRecords()
      .then(records => {
        if (active) setOfflineScans(records);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [plants.length]);

  const metrics = useMemo(() => {
    const count = plants.length;
    if (count === 0) {
      return {
        total: 0,
        dueWater: 0,
        avgHealth: null as number | null,
        avgMoisture: null as number | null,
      };
    }
    const avgHealth = Math.round(
      plants.reduce((sum, p) => sum + (p.healthScore || 0), 0) / count
    );
    const moistureValues = plants
      .map(p => p.soilMoisturePercent)
      .filter((val): val is number => typeof val === 'number');
    const avgMoisture =
      moistureValues.length > 0
        ? Math.round(moistureValues.reduce((s, v) => s + v, 0) / moistureValues.length)
        : null;

    return {
      total: count,
      dueWater: plantsDueForWatering.length,
      avgHealth,
      avgMoisture,
    };
  }, [plants, plantsDueForWatering.length]);

  const activeWeatherAlerts = useMemo(
    () => weatherAlerts.filter(a => a.level === 'danger' || a.level === 'warning'),
    [weatherAlerts]
  );

  const hasDangerWeather = activeWeatherAlerts.some(a => a.level === 'danger');
  const hasWarningWeather = activeWeatherAlerts.some(a => a.level === 'warning');
  const topWeatherAlert = activeWeatherAlerts[0];

  const criticalAlerts = useMemo(() => {
    const list: Array<{
      id: string;
      kind: 'weather' | 'water' | 'pest';
      severity: 'danger' | 'warning';
      sourceLabel: string;
      title: string;
      description: string;
      actionLabel: string;
      onAction: () => void;
      onDismiss: () => void;
    }> = [];

    weatherAlerts
      .filter(a => a.level === 'danger' || a.level === 'warning')
      .slice(0, 2)
      .forEach(alert => {
        list.push({
          id: `wa-${alert.id}`,
          kind: 'weather',
          severity: alert.level === 'danger' ? 'danger' : 'warning',
          sourceLabel: t('navWeather'),
          title: alert.title,
          description: alert.recommendedAction || alert.description,
          actionLabel: t('detailsBtn'),
          onAction: () => onNavigateTab('weather'),
          onDismiss: () => dismissAlert(alert.id),
        });
      });

    smartIrrigationAlerts
      .filter(a => a.urgency === 'urgent' || a.urgency === 'warning')
      .slice(0, 2)
      .forEach(alert => {
        list.push({
          id: `sia-${alert.id}`,
          kind: 'water',
          severity: alert.urgency === 'urgent' ? 'danger' : 'warning',
          sourceLabel: t('bannerIrrigationLabel').replace(/:$/, ''),
          title: `${alert.plantName} (${alert.soilMoisture}%)`,
          description: alert.recommendedAction || alert.reason,
          actionLabel: t('dashWaterNowBtn'),
          onAction: () => waterPlant(alert.plantId),
          onDismiss: () => dismissIrrigationAlert(alert.id),
        });
      });

    weatherPestAlerts
      .filter(p => p.riskLevel === 'critical' || p.riskLevel === 'high')
      .slice(0, 1)
      .forEach(pest => {
        list.push({
          id: `wpa-${pest.id}`,
          kind: 'pest',
          severity: pest.riskLevel === 'critical' ? 'danger' : 'warning',
          sourceLabel: t('navDiagnosis'),
          title: `${pest.pestDiseaseName} · ${pest.plantName}`,
          description: pest.immediateAction,
          actionLabel: t('detailsBtn'),
          onAction: () => onNavigateTab('diagnosis'),
          onDismiss: () => dismissPestAlert(pest.id),
        });
      });

    return list.slice(0, 4);
  }, [
    weatherAlerts,
    smartIrrigationAlerts,
    weatherPestAlerts,
    t,
    onNavigateTab,
    waterPlant,
    dismissAlert,
    dismissIrrigationAlert,
    dismissPestAlert,
  ]);

  const hasDangerCritical = criticalAlerts.some(a => a.severity === 'danger');
  const hasWarningCritical = criticalAlerts.some(a => a.severity === 'warning');

  const todayTasks = useMemo(() => {
    const seenIds = new Set<string>();
    const tasks: Array<{
      id: string;
      plantId: string;
      plantName: string;
      category: 'water' | 'followup';
      detail: string;
      isWaterDue: boolean;
    }> = [];

    plantsDueForWatering.forEach(plant => {
      seenIds.add(plant.id);
      const moisturePart =
        typeof plant.soilMoisturePercent === 'number'
          ? `${plant.soilMoisturePercent}%`
          : `~${plant.wateringFrequencyDays}d`;
      tasks.push({
        id: `due-${plant.id}`,
        plantId: plant.id,
        plantName: plant.name,
        category: 'water',
        detail: `${plant.recommendedWaterAmount || '500ml'} · ${moisturePart}`,
        isWaterDue: true,
      });
    });

    plants
      .filter(p => p.healthScore < 80 && !seenIds.has(p.id))
      .forEach(plant => {
        tasks.push({
          id: `health-${plant.id}`,
          plantId: plant.id,
          plantName: plant.name,
          category: 'followup',
          detail: `${plant.healthScore}% · ${plant.location || activeFarm.name}`,
          isWaterDue: false,
        });
      });

    if (taskFilter === 'water') {
      return tasks.filter(item => item.category === 'water');
    }
    if (taskFilter === 'followup') {
      return tasks.filter(item => item.category === 'followup');
    }
    return tasks;
  }, [plantsDueForWatering, plants, taskFilter, activeFarm.name]);

  const chartData = useMemo(() => {
    return plants.slice(0, 7).map(plant => ({
      name: plant.name.length > 12 ? `${plant.name.slice(0, 11)}…` : plant.name,
      health: Math.round(plant.healthScore || 0),
      moisture:
        typeof plant.soilMoisturePercent === 'number'
          ? Math.round(plant.soilMoisturePercent)
          : 0,
    }));
  }, [plants]);

  const recentActivities = useMemo(() => {
    const events: Array<{
      id: string;
      ts: number;
      dateLabel: string;
      title: string;
      meta: string;
      plantId?: string;
    }> = [];

    plants.forEach((plant, plantIdx) => {
      (plant.careLogs || []).forEach((log, logIdx) => {
        const parsedTs = Date.parse(log.date);
        const ts = Number.isNaN(parsedTs) ? 0 : parsedTs;
        events.push({
          id: `care-${plant.id}-${log.id}-${plantIdx}-${logIdx}`,
          ts,
          dateLabel: ts
            ? new Date(ts).toLocaleDateString(localeTag, {
                day: '2-digit',
                month: '2-digit',
              })
            : log.date.slice(0, 10),
          title: log.notes || plant.name,
          meta: `${plant.name} · ${log.type}${log.amount ? ` · ${log.amount}` : ''}`,
          plantId: plant.id,
        });
      });

      (plant.growthHistory || []).forEach((entry, entryIdx) => {
        const parsedTs = Date.parse(entry.date);
        const ts = Number.isNaN(parsedTs) ? 0 : parsedTs;
        events.push({
          id: `growth-${plant.id}-${entry.id}-${plantIdx}-${entryIdx}`,
          ts,
          dateLabel: ts
            ? new Date(ts).toLocaleDateString(localeTag, {
                day: '2-digit',
                month: '2-digit',
              })
            : entry.date.slice(0, 10),
          title: entry.notes || `${entry.heightCm} cm · ${entry.leafCount} ${t('dashLeavesUnit')}`,
          meta: `${plant.name} · ${entry.heightCm} cm · ${entry.healthScore}%`,
          plantId: plant.id,
        });
      });
    });

    offlineScans.slice(0, 4).forEach((scan, scanIdx) => {
      events.push({
        id: `scan-${scan.id}-${scanIdx}`,
        ts: scan.createdAtMs,
        dateLabel: new Date(scan.createdAtMs).toLocaleDateString(localeTag, {
          day: '2-digit',
          month: '2-digit',
        }),
        title: `${scan.offlinePlantName} — ${scan.offlineDiseaseName}`,
        meta: `${scan.offlineSeverity} · ${scan.focusPart}`,
      });
    });

    return events.sort((a, b) => b.ts - a.ts).slice(0, 6);
  }, [plants, offlineScans, localeTag, t]);

  const handleAiSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = aiPrompt.trim();
    onAskAI(trimmed || undefined);
    setAiPrompt('');
  };

  const handleCreateFarm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newFarmName.trim();
    if (!cleaned) {
      setFormError(t('dashAddFarmNamePlaceholder'));
      return;
    }
    addCustomFarm({
      name: cleaned,
      region: newFarmRegion,
      areaLabel: newFarmArea.trim() || '1.0 ha',
      farmType: newFarmType,
      weatherCityKey: newFarmRegion,
    });
    setFormError('');
    setNewFarmName('');
    setIsAddFarmOpen(false);
  };

  const renderWeatherIcon = () => {
    if (weather.condition === 'storm') {
      return (
        <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0">
          <CloudLightning className="w-6 h-6" />
        </div>
      );
    }
    if (weather.condition === 'rainy') {
      return (
        <div className="w-12 h-12 rounded-2xl bg-sky-100 dark:bg-sky-500/20 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0">
          <CloudRain className="w-6 h-6" />
        </div>
      );
    }
    if (weather.condition === 'cloudy') {
      return (
        <div className="w-12 h-12 rounded-2xl bg-slate-200/80 dark:bg-slate-700/60 text-slate-600 dark:text-slate-200 flex items-center justify-center shrink-0">
          <Cloud className="w-6 h-6" />
        </div>
      );
    }
    return (
      <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-400/20 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
        <Sun className="w-6 h-6" />
      </div>
    );
  };

  const chartAxisColor = theme === 'dark' ? '#94a3b8' : '#64748b';
  const chartGridColor = theme === 'dark' ? '#232d3b' : '#e2e8f0';
  const chartHealthColor = theme === 'dark' ? '#34d399' : '#10b981';
  const chartMoistureColor = theme === 'dark' ? '#38bdf8' : '#0ea5e9';

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5">
      {/* 1. Brand Identity + Active Farm Selector */}
      <AppCard padding="md">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <BrandLogo size="lg" />
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                {t('appName')}
              </div>
              <h1 className="text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100 leading-tight mt-0.5">
                {t('dashTitle')}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                {t('dashSubtitle')}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end gap-2.5 lg:min-w-[360px]">
            <div className="flex-1 min-w-0">
              <AppSelect
                label={t('dashSelectFarmLabel')}
                value={activeFarm.id}
                onChange={e => selectFarm(e.target.value)}
              >
                {farms.map(farm => (
                  <option key={farm.id} value={farm.id}>
                    {farm.name} ({farm.areaLabel})
                  </option>
                ))}
              </AppSelect>
              <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="truncate">
                  {activeFarm.region} · {activeFarm.areaLabel}
                </span>
              </div>
            </div>

            <AppButton
              variant="outline"
              size="md"
              onClick={() => setIsAddFarmOpen(true)}
              icon={<Plus className="w-4 h-4" />}
              className="sm:mb-[22px]"
            >
              {t('dashAddFarmBtn')}
            </AppButton>
          </div>
        </div>
      </AppCard>

      {/* 2. Top KPI Overview Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <AppCard padding="sm">
          <div className="flex items-center justify-between gap-2 text-slate-500 dark:text-slate-300">
            <span className="text-xs font-medium truncate">{t('totalPlants')}</span>
            <span className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Flower2 className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-50 tabular-nums">
            {metrics.total}
          </div>
        </AppCard>

        <AppCard padding="sm" tone={metrics.dueWater > 0 ? 'water' : 'default'}>
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-semibold truncate ${
                metrics.dueWater > 0
                  ? 'text-sky-900 dark:text-sky-100'
                  : 'text-slate-500 dark:text-slate-300'
              }`}
            >
              {t('needsWaterToday')}
            </span>
            <span
              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                metrics.dueWater > 0
                  ? 'bg-sky-100 text-sky-700 dark:bg-sky-400/20 dark:text-sky-300'
                  : 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300'
              }`}
            >
              <Droplets className="w-4 h-4" />
            </span>
          </div>
          <div
            className={`mt-2 text-2xl sm:text-3xl font-extrabold tabular-nums ${
              metrics.dueWater > 0
                ? 'text-sky-700 dark:text-sky-300'
                : 'text-slate-900 dark:text-slate-50'
            }`}
          >
            {metrics.dueWater}
          </div>
        </AppCard>

        <AppCard padding="sm">
          <div className="flex items-center justify-between gap-2 text-slate-500 dark:text-slate-300">
            <span className="text-xs font-medium truncate">{t('healthyRate')}</span>
            <span className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Sprout className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
            {metrics.avgHealth !== null ? `${metrics.avgHealth}%` : '—'}
          </div>
        </AppCard>

        <AppCard padding="sm">
          <div className="flex items-center justify-between gap-2 text-slate-500 dark:text-slate-300">
            <span className="text-xs font-medium truncate">{t('dashAvgMoistureLabel')}</span>
            <span className="w-7 h-7 rounded-lg bg-cyan-50 dark:bg-cyan-500/15 text-sky-600 dark:text-cyan-300 flex items-center justify-center shrink-0">
              <Thermometer className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-cyan-200 tabular-nums">
            {metrics.avgMoisture !== null ? `${metrics.avgMoisture}%` : '—'}
          </div>
        </AppCard>
      </div>

      {/* 3. Critical Alerts Band */}
      <AppCard
        padding="md"
        tone={hasDangerCritical ? 'danger' : hasWarningCritical ? 'warning' : 'default'}
      >
        <SectionHeader
          title={t('dashCriticalAlertsTitle')}
          action={
            <div className="flex flex-wrap items-center gap-2">
              {dismissedUrgentCount > 0 && (
                <button
                  type="button"
                  onClick={restoreDismissedAlerts}
                  className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCw className="w-3 h-3 shrink-0" />
                  <span>{t('restoreDismissedAlertsBtn', { count: dismissedUrgentCount })}</span>
                </button>
              )}
              {criticalAlerts.length > 0 && (
                <button
                  type="button"
                  data-testid="dashboard-dismiss-all-alerts-btn"
                  onClick={dismissAllUrgentAlerts}
                  className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-600 bg-white/90 dark:bg-[#17202b] text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <X className="w-3 h-3 shrink-0" />
                  <span>{t('dismissAllUrgentBtn')}</span>
                </button>
              )}
              <span
                className={`inline-flex items-center justify-center min-w-[26px] px-2 py-0.5 rounded-lg text-xs font-bold tabular-nums ${
                  hasDangerCritical
                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/25 dark:text-rose-200'
                    : hasWarningCritical
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/25 dark:text-amber-200'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {criticalAlerts.length}
              </span>
            </div>
          }
        />
        {criticalAlerts.length === 0 ? (
          <div className="mt-3 flex items-start gap-3 p-3.5 rounded-xl bg-emerald-50/70 dark:bg-[#0d241c] border border-emerald-200 dark:border-emerald-500/40">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-300 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-emerald-950 dark:text-emerald-100">
                {t('dashAllNominalTitle')}
              </div>
              <p className="text-xs text-emerald-800 dark:text-emerald-200/90 mt-0.5">
                {t('dashAllNominalDesc')}
              </p>
            </div>
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
            {criticalAlerts.map(alert => {
              const isWaterAlert = alert.kind === 'water';
              const isDanger = alert.severity === 'danger';

              const cardStyle = isWaterAlert
                ? 'bg-sky-50/90 dark:bg-[#0c293e] border-sky-300 dark:border-sky-400/55'
                : isDanger
                ? 'bg-white/90 dark:bg-[#33101d] border-rose-300 dark:border-rose-400/60'
                : 'bg-white/90 dark:bg-[#2c1b09] border-amber-300 dark:border-amber-400/60';

              const iconBoxStyle = isWaterAlert
                ? isDanger
                  ? 'bg-sky-100 text-sky-700 dark:bg-sky-400/20 dark:text-sky-300 ring-1 ring-rose-400/60'
                  : 'bg-sky-100 text-sky-700 dark:bg-sky-400/20 dark:text-sky-300'
                : isDanger
                ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/25 dark:text-rose-300'
                : 'bg-amber-100 text-amber-700 dark:bg-amber-500/25 dark:text-amber-300';

              const sourceStyle = isWaterAlert
                ? 'text-sky-700 dark:text-sky-300'
                : isDanger
                ? 'text-rose-700 dark:text-rose-300'
                : 'text-amber-700 dark:text-amber-300';

              return (
                <div
                  key={alert.id}
                  className={`flex items-start justify-between gap-3 p-3.5 rounded-xl border ${cardStyle}`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${iconBoxStyle}`}
                    >
                      {isWaterAlert ? (
                        <Droplets className="w-4 h-4" />
                      ) : alert.kind === 'weather' ? (
                        <CloudLightning className="w-4 h-4" />
                      ) : (
                        <AlertTriangle className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className={`text-[11px] font-bold uppercase tracking-wide ${sourceStyle}`}>
                        {alert.sourceLabel}
                      </div>
                      <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-50 truncate mt-0.5">
                        {alert.title}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-200/90 mt-0.5 line-clamp-2">
                        {alert.description}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <AppButton
                      size="sm"
                      variant={isWaterAlert ? 'water' : isDanger ? 'danger' : 'warning'}
                      onClick={alert.onAction}
                    >
                      {alert.actionLabel}
                    </AppButton>
                    <button
                      type="button"
                      onClick={alert.onDismiss}
                      className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-800 hover:bg-black/5 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 transition-colors cursor-pointer shrink-0"
                      aria-label={t('weatherDismissAlertTitle')}
                      title={t('weatherDismissAlertTitle')}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </AppCard>

      {/* 4. Asymmetric 12-Column Primary Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 7 Columns: Weather, Chart, Plant Overview */}
        <div className="lg:col-span-7 space-y-5 min-w-0">
          {/* Weather Info */}
          <AppCard
            padding="md"
            tone={hasDangerWeather ? 'danger' : hasWarningWeather ? 'warning' : 'weather'}
          >
            <SectionHeader
              title={t('dashWeatherCardTitle')}
              subtitle={weather.city}
              action={
                <div className="flex items-center gap-2">
                  <AppButton
                    size="sm"
                    variant="outline"
                    onClick={() => void refreshLiveWeather()}
                    loading={isWeatherLoading}
                    icon={<RotateCw className="w-3.5 h-3.5" />}
                  >
                    {t('dashRefreshWeather')}
                  </AppButton>
                </div>
              }
            />

            <div className="mt-4">
              {isWeatherLoading && !weather.syncedAt ? (
                <LoadingState label={t('dashWeatherLoading')} rows={2} />
              ) : weatherError ? (
                <ErrorState
                  title={t('dashWeatherErrorTitle')}
                  description={weatherError}
                  retryLabel={t('dashRefreshWeather')}
                  onRetry={() => void refreshLiveWeather()}
                />
              ) : (
                <div className="space-y-3.5">
                  <div
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border ${
                      hasDangerWeather
                        ? 'bg-white/85 dark:bg-[#320f1c] border-rose-300 dark:border-rose-400/55'
                        : hasWarningWeather
                        ? 'bg-white/85 dark:bg-[#2b1b09] border-amber-300 dark:border-amber-400/55'
                        : 'bg-slate-50 dark:bg-[#172231] border-slate-200 dark:border-sky-500/30'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      {renderWeatherIcon()}
                      <div className="min-w-0">
                        <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-50 tabular-nums">
                          {Math.round(weather.temp)}°C
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                          {weather.forecastSummary}
                        </p>
                      </div>
                    </div>
                    <AppButton
                      size="sm"
                      variant={hasDangerWeather ? 'danger' : hasWarningWeather ? 'warning' : 'outline'}
                      onClick={() => onNavigateTab('weather')}
                      icon={<ArrowRight className="w-3.5 h-3.5" />}
                    >
                      {t('dashOpenWeatherDetail')}
                    </AppButton>
                  </div>

                  {topWeatherAlert && (
                    <div
                      className={`flex items-start justify-between gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs ${
                        topWeatherAlert.level === 'danger'
                          ? 'bg-rose-100/80 dark:bg-rose-500/20 border-rose-300 dark:border-rose-400/55 text-rose-950 dark:text-rose-100'
                          : 'bg-amber-100/80 dark:bg-amber-500/20 border-amber-300 dark:border-amber-400/55 text-amber-950 dark:text-amber-100'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <AlertTriangle
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            topWeatherAlert.level === 'danger'
                              ? 'text-rose-600 dark:text-rose-300'
                              : 'text-amber-600 dark:text-amber-300'
                          }`}
                        />
                        <div className="min-w-0">
                          <span className="font-bold">{topWeatherAlert.title}: </span>
                          <span className="opacity-95">
                            {topWeatherAlert.recommendedAction || topWeatherAlert.description}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => dismissAlert(topWeatherAlert.id)}
                        className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-lg text-current/70 hover:text-current hover:bg-black/5 dark:hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 transition-colors cursor-pointer shrink-0"
                        aria-label={t('weatherDismissAlertTitle')}
                        title={t('weatherDismissAlertTitle')}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-3 rounded-xl border border-slate-200 dark:border-[#2a384c] bg-slate-50/80 dark:bg-[#161f2c]">
                      <div className="text-[11px] font-medium text-slate-500 dark:text-sky-300/90">
                        {t('dashWeatherHumidity')}
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-50 tabular-nums mt-0.5">
                        {Math.round(weather.humidity)}%
                      </div>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-200 dark:border-[#2a384c] bg-slate-50/80 dark:bg-[#161f2c]">
                      <div className="text-[11px] font-medium text-slate-500 dark:text-cyan-300/90">
                        {t('dashWeatherRain')}
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-50 tabular-nums mt-0.5">
                        {weather.rainfallMm} mm
                      </div>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-200 dark:border-[#2a384c] bg-slate-50/80 dark:bg-[#161f2c]">
                      <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-indigo-300/90">
                        <Wind className="w-3 h-3" />
                        <span>{t('dashWeatherWind')}</span>
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-50 tabular-nums mt-0.5">
                        {Math.round(weather.windSpeedKmH)} km/h
                      </div>
                    </div>
                    <div className="p-3 rounded-xl border border-slate-200 dark:border-[#2a384c] bg-slate-50/80 dark:bg-[#161f2c]">
                      <div className="text-[11px] font-medium text-slate-500 dark:text-amber-300/90">
                        {t('dashWeatherUv')}
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-50 tabular-nums mt-0.5">
                        {weather.uvIndex}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </AppCard>

          {/* Health & Soil Moisture Chart */}
          <AppCard padding="md">
            <SectionHeader
              title={t('dashChartTitle')}
              subtitle={t('dashChartSubtitle')}
            />
            <div className="mt-4">
              {chartData.length === 0 ? (
                <EmptyState
                  icon={<Sprout className="w-5 h-5" />}
                  title={t('dashChartEmptyTitle')}
                  description={t('dashChartEmptyDesc')}
                />
              ) : (
                <div className="w-full h-[240px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={chartData}
                      margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 11, fill: chartAxisColor }}
                        tickLine={false}
                        axisLine={{ stroke: chartGridColor }}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tick={{ fontSize: 11, fill: chartAxisColor }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: '12px',
                          border: `1px solid ${theme === 'dark' ? '#334155' : '#e2e8f0'}`,
                          backgroundColor: theme === 'dark' ? '#11161d' : '#ffffff',
                          color: theme === 'dark' ? '#f1f5f9' : '#0f172a',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar
                        dataKey="health"
                        name={t('dashChartHealthLabel')}
                        fill={chartHealthColor}
                        radius={[6, 6, 0, 0]}
                      />
                      <Bar
                        dataKey="moisture"
                        name={t('dashChartMoistureLabel')}
                        fill={chartMoistureColor}
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </AppCard>

          {/* Plant Overview */}
          <AppCard padding="md">
            <SectionHeader
              title={t('dashPlantOverviewTitle')}
              action={
                <AppButton
                  size="sm"
                  variant="ghost"
                  onClick={() => onNavigateTab('garden')}
                  icon={<ArrowRight className="w-3.5 h-3.5" />}
                >
                  {t('dashViewGardenBtn')}
                </AppButton>
              }
            />

            <div className="mt-4">
              {plants.length === 0 ? (
                <EmptyState
                  icon={<Flower2 className="w-5 h-5" />}
                  title={t('dashNoPlantsTitle')}
                  description={t('dashNoPlantsDesc')}
                  actionLabel={t('dashAddFirstPlantBtn')}
                  onAction={() => onNavigateTab('identify')}
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {plants.slice(0, 4).map(plant => (
                    <button
                      key={plant.id}
                      type="button"
                      onClick={() => onOpenJournal(plant.id)}
                      className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-[#263244] hover:border-emerald-400 dark:hover:border-emerald-400/70 bg-white dark:bg-[#161e29] text-left transition-colors cursor-pointer min-w-0"
                    >
                      <ResilientImage
                        src={plant.imageUrl}
                        alt={plant.name}
                        className="w-12 h-12 rounded-xl object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {plant.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate italic">
                          {plant.scientificName}
                        </div>
                        <div className="text-[11px] font-semibold mt-1 tabular-nums truncate flex items-center gap-1.5">
                          <span className="text-emerald-700 dark:text-emerald-300">
                            {plant.healthScore}%
                          </span>
                          <span className="text-slate-400 dark:text-slate-500">·</span>
                          <span className="text-sky-700 dark:text-cyan-300">
                            {typeof plant.soilMoisturePercent === 'number'
                              ? `${plant.soilMoisturePercent}%`
                              : `${plant.wateringFrequencyDays}d`}
                          </span>
                          <span className="text-slate-400 dark:text-slate-500">·</span>
                          <span className="text-slate-600 dark:text-slate-300 truncate">
                            {plant.location || activeFarm.name}
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </AppCard>
        </div>

        {/* Right 5 Columns: Today's Tasks, AI Assistant, Recent Activity */}
        <div className="lg:col-span-5 space-y-5 min-w-0">
          {/* Today's Tasks & Watering Schedule */}
          <AppCard
            padding="md"
            tone={plantsDueForWatering.length > 0 && taskFilter !== 'followup' ? 'water' : 'default'}
          >
            <SectionHeader
              title={t('dashTodayTasksTitle')}
              action={
                <AppButton
                  size="sm"
                  variant={plantsDueForWatering.length > 0 ? 'outline' : 'ghost'}
                  onClick={() => onNavigateTab('care-planner')}
                  icon={<CalendarClock className="w-3.5 h-3.5" />}
                >
                  {t('dashOpenPlannerBtn')}
                </AppButton>
              }
            />

            <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label={t('filter')}>
              {([
                { id: 'all', label: t('dashFilterAll') },
                { id: 'water', label: t('dashFilterWater'), count: plantsDueForWatering.length },
                { id: 'followup', label: t('dashFilterFollowUp') },
              ] as const).map(opt => {
                const isActive = taskFilter === opt.id;
                const activeClasses =
                  opt.id === 'water'
                    ? 'bg-sky-600 text-white dark:bg-sky-400 dark:text-slate-950 font-bold'
                    : 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950 font-bold';
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTaskFilter(opt.id)}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
                      isActive
                        ? activeClasses
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-[#192331] dark:text-slate-200 dark:hover:bg-[#233144]'
                    }`}
                  >
                    {opt.label}
                    {'count' in opt && opt.count > 0 ? ` (${opt.count})` : ''}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 space-y-2.5">
              {todayTasks.length === 0 ? (
                <EmptyState
                  icon={<CheckCircle2 className="w-5 h-5" />}
                  title={t('dashNoTasksTitle')}
                  description={t('dashNoTasksDesc')}
                />
              ) : (
                todayTasks.slice(0, 5).map(task =>
                  task.isWaterDue ? (
                    <div
                      key={task.id}
                      className="flex items-center justify-between gap-2.5 p-3 rounded-xl border border-sky-200 dark:border-sky-400/50 bg-white/95 dark:bg-[#0f2e45]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-400/20 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                          <Droplets className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-sky-50 truncate">
                            {task.plantName}
                          </div>
                          <div className="text-[11px] font-semibold text-sky-700 dark:text-cyan-300 tabular-nums truncate">
                            {task.detail}
                          </div>
                        </div>
                      </div>
                      <AppButton
                        size="sm"
                        variant="water"
                        onClick={() => waterPlant(task.plantId)}
                        icon={<Droplets className="w-3.5 h-3.5" />}
                      >
                        {t('dashWaterNowBtn')}
                      </AppButton>
                    </div>
                  ) : (
                    <div
                      key={task.id}
                      className="flex items-center justify-between gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-amber-500/35 bg-slate-50/80 dark:bg-[#1b222e]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-amber-100/90 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                          <Stethoscope className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                            {task.plantName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-amber-200/80 tabular-nums truncate">
                            {task.detail}
                          </div>
                        </div>
                      </div>
                      <AppButton
                        size="sm"
                        variant="outline"
                        onClick={() => onOpenJournal(task.plantId)}
                      >
                        {t('detailsBtn')}
                      </AppButton>
                    </div>
                  )
                )
              )}
            </div>
          </AppCard>

          {/* AI Assistant Quick Card */}
          <AppCard padding="md">
            <SectionHeader
              title={t('dashAiAssistantTitle')}
              subtitle={t('dashAiAssistantDesc')}
              action={<Bot className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />}
            />

            <form onSubmit={handleAiSubmit} className="mt-3 flex flex-col sm:flex-row gap-2">
              <div className="flex-1 min-w-0">
                <AppInput
                  value={aiPrompt}
                  onChange={e => setAiPrompt(e.target.value)}
                  placeholder={t('dashAiPromptPlaceholder')}
                  aria-label={t('dashAiAssistantTitle')}
                />
              </div>
              <AppButton
                type="submit"
                size="md"
                icon={<Sparkles className="w-4 h-4" />}
              >
                {t('dashAiAskBtn')}
              </AppButton>
            </form>

            <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <AppButton
                size="sm"
                variant="secondary"
                onClick={() => onNavigateTab('identify')}
                icon={<ScanLine className="w-3.5 h-3.5" />}
              >
                {t('dashQuickIdentifyBtn')}
              </AppButton>
              <AppButton
                size="sm"
                variant="secondary"
                onClick={() => onNavigateTab('diagnosis')}
                icon={<Stethoscope className="w-3.5 h-3.5" />}
              >
                {t('dashQuickDiagnoseBtn')}
              </AppButton>
              <AppButton
                size="sm"
                variant="secondary"
                onClick={onOpenVoiceAssistant}
                icon={<Mic className="w-3.5 h-3.5" />}
              >
                {t('dashQuickVoiceBtn')}
              </AppButton>
            </div>
          </AppCard>

          {/* Recent Activity Feed */}
          <AppCard padding="md">
            <SectionHeader
              title={t('dashRecentActivityTitle')}
              action={
                <AppButton
                  size="sm"
                  variant="ghost"
                  onClick={() => onOpenJournal()}
                  icon={<ArrowRight className="w-3.5 h-3.5" />}
                >
                  {t('dashOpenJournalBtn')}
                </AppButton>
              }
            />

            <div className="mt-3">
              {recentActivities.length === 0 ? (
                <EmptyState
                  icon={<CalendarClock className="w-5 h-5" />}
                  title={t('dashNoActivityTitle')}
                  description={t('dashNoActivityDesc')}
                />
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-[#232d3b]">
                  {recentActivities.map(item => (
                    <div
                      key={item.id}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-1">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {item.meta}
                        </div>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-300 shrink-0 tabular-nums">
                        {item.dateLabel}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </AppCard>
        </div>
      </div>

      {/* Add Farm Modal */}
      <AppModal
        isOpen={isAddFarmOpen}
        onClose={() => {
          setIsAddFarmOpen(false);
          setFormError('');
        }}
        title={t('dashAddFarmTitle')}
        footer={
          <>
            <AppButton
              variant="ghost"
              size="sm"
              onClick={() => setIsAddFarmOpen(false)}
            >
              {t('cancel')}
            </AppButton>
            <AppButton
              size="sm"
              onClick={handleCreateFarm}
              icon={<Plus className="w-4 h-4" />}
            >
              {t('dashSaveFarmBtn')}
            </AppButton>
          </>
        }
      >
        <form onSubmit={handleCreateFarm} className="space-y-4">
          <AppInput
            label={t('dashAddFarmNameLabel')}
            placeholder={t('dashAddFarmNamePlaceholder')}
            value={newFarmName}
            onChange={e => {
              setNewFarmName(e.target.value);
              if (formError) setFormError('');
            }}
            error={formError}
          />
          <AppSelect
            label={t('dashAddFarmRegionLabel')}
            value={newFarmRegion}
            onChange={e => setNewFarmRegion(e.target.value)}
          >
            {WEATHER_REGION_OPTIONS.map(region => (
              <option key={region} value={region}>
                {region}
              </option>
            ))}
          </AppSelect>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <AppInput
              label={t('dashAddFarmAreaLabel')}
              value={newFarmArea}
              onChange={e => setNewFarmArea(e.target.value)}
              placeholder="1.5 ha"
            />
            <AppSelect
              label={t('dashAddFarmTypeLabel')}
              value={newFarmType}
              onChange={e => setNewFarmType(e.target.value as FarmProfile['farmType'])}
            >
              <option value="home">{t('dashFarmTypeHome')}</option>
              <option value="farm">{t('dashFarmTypeFarm')}</option>
              <option value="enterprise">{t('dashFarmTypeEnterprise')}</option>
            </AppSelect>
          </div>
        </form>
      </AppModal>
    </div>
  );
};
