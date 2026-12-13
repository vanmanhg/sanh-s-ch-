import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { WeatherForecastDay } from '../types';
import {
  CalendarDays,
  Thermometer,
  Droplets,
  CloudRain,
  Wind,
  Sun,
  CloudSun,
  CloudLightning,
  Snowflake,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  BookmarkCheck,
  Stethoscope,
  ArrowLeft,
  TrendingUp,
  TrendingDown,
  MapPin,
  ShieldAlert,
} from 'lucide-react';

interface WeatherDigestViewProps {
  onBackToWeather?: () => void;
  onNavigateToDiagnosis?: () => void;
}

interface WeeklyAnomaly {
  id: string;
  dayIndex: number;
  date: string;
  dateLabel: string;
  category: 'temp_swing' | 'heat_extreme' | 'cold_extreme' | 'humidity_spike' | 'humidity_drop' | 'rain_wind';
  severity: 'danger' | 'warning' | 'info';
  title: string;
  metricBadge: string;
  description: string;
  action: string;
  affectedPlants: string;
  vulnerablePlantIds: string[];
}

const CITIES = [
  { key: 'Đồng Bằng Sông Cửu Long / TP.HCM', labelKey: 'cityMekong' },
  { key: 'Hà Nội & Miền Bắc', labelKey: 'cityHanoi' },
  { key: 'Đà Lạt & Tây Nguyên', labelKey: 'cityDalat' },
  { key: 'Cần Thơ & Miền Tây', labelKey: 'cityCantho' },
  { key: 'Đà Nẵng & Miền Trung', labelKey: 'cityDanang' },
] as const;

function formatDayShort(dateStr: string, localeTag: string): { short: string; weekday: string } {
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return { short: dateStr, weekday: '' };
  }
  const short = `${String(parsed.getDate()).padStart(2, '0')}/${String(parsed.getMonth() + 1).padStart(2, '0')}`;
  const weekday = parsed.toLocaleDateString(localeTag, { weekday: 'short' });
  return { short, weekday };
}

function getConditionIcon(condition: WeatherForecastDay['condition']) {
  switch (condition) {
    case 'storm':
      return CloudLightning;
    case 'rainy':
      return CloudRain;
    case 'heatwave':
    case 'sunny':
      return Sun;
    case 'frost':
      return Snowflake;
    default:
      return CloudSun;
  }
}

export const WeatherDigestView: React.FC<WeatherDigestViewProps> = ({
  onBackToWeather,
  onNavigateToDiagnosis,
}) => {
  const {
    weather,
    setWeatherCity,
    weatherAlertThresholds,
    refreshLiveWeather,
    isWeatherLoading,
    lastWeatherSyncAt,
    weatherError,
    activeWeatherPreset,
    plants,
    addCareLog,
    t,
    localeTag,
  } = useApp();

  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(0);
  const [loggedKeys, setLoggedKeys] = useState<Record<string, boolean>>({});
  const [severityFilter, setSeverityFilter] = useState<'all' | 'danger' | 'warning'>('all');

  // Use live API forecast7d when present, or synthesize deterministic baseline from current weather while loading
  const weeklyDays: WeatherForecastDay[] = useMemo(() => {
    if (weather.forecast7d && weather.forecast7d.length > 0) {
      return weather.forecast7d.slice(0, 7);
    }
    const base = new Date();
    const tBase = Number.isFinite(weather.temp) ? weather.temp : 29;
    const hBase = Number.isFinite(weather.humidity) ? weather.humidity : 75;
    const rBase = Number.isFinite(weather.rainfallMm) ? weather.rainfallMm : 2;
    const wBase = Number.isFinite(weather.windSpeedKmH) ? weather.windSpeedKmH : 12;
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      const tDelta = [0, 0.8, 1.4, -0.9, -1.6, 0.4, 0.9][i];
      const hDelta = [0, -2, -4, 5, 7, 1, -2][i];
      const tMax = Number((tBase + 3 + tDelta).toFixed(1));
      const tMin = Number((tBase - 4 + tDelta * 0.6).toFixed(1));
      const hum = Math.min(98, Math.max(30, Math.round(hBase + hDelta)));
      return {
        date: d.toISOString().slice(0, 10),
        tempMax: tMax,
        tempMin: tMin,
        tempMean: Number(((tMax + tMin) / 2).toFixed(1)),
        humidityMean: hum,
        humidityMax: Math.min(99, hum + 9),
        humidityMin: Math.max(25, hum - 12),
        precipitationMm: i === 0 ? rBase : Number(Math.max(0, rBase * (i === 3 || i === 4 ? 1.5 : 0.4)).toFixed(1)),
        windSpeedKmH: wBase,
        uvIndexMax: weather.uvIndex || 6.5,
        weatherCode: 2,
        conditionLabel: weather.condition === 'sunny' ? t('weatherCondSunny') : t('weatherCondMildCloudy'),
        condition: weather.condition,
      };
    });
  }, [weather, t]);

  // Weekly KPI Summary
  const summary = useMemo(() => {
    const count = weeklyDays.length || 1;
    const avgTemp = Number((weeklyDays.reduce((s, d) => s + d.tempMean, 0) / count).toFixed(1));
    const weekMinTemp = Math.min(...weeklyDays.map(d => d.tempMin));
    const weekMaxTemp = Math.max(...weeklyDays.map(d => d.tempMax));
    const avgHumidity = Math.round(weeklyDays.reduce((s, d) => s + d.humidityMean, 0) / count);
    const minHumidity = Math.min(...weeklyDays.map(d => d.humidityMin));
    const maxHumidity = Math.max(...weeklyDays.map(d => d.humidityMax));
    const totalRainMm = Number(weeklyDays.reduce((s, d) => s + d.precipitationMm, 0).toFixed(1));
    const rainyDays = weeklyDays.filter(d => d.precipitationMm >= 1).length;
    const peakWindKmH = Math.max(...weeklyDays.map(d => d.windSpeedKmH));
    const tempDeltaVsNow = Number((avgTemp - weather.temp).toFixed(1));
    const humDeltaVsNow = Math.round(avgHumidity - weather.humidity);

    return {
      avgTemp,
      weekMinTemp,
      weekMaxTemp,
      avgHumidity,
      minHumidity,
      maxHumidity,
      totalRainMm,
      rainyDays,
      peakWindKmH,
      tempDeltaVsNow,
      humDeltaVsNow,
    };
  }, [weeklyDays, weather.temp, weather.humidity]);

  // Anomaly Detection Engine comparing forecast7d against current live baseline + day-over-day swings + Firestore thresholds
  const anomalies: WeeklyAnomaly[] = useMemo(() => {
    const detected: WeeklyAnomaly[] = [];
    const { heatThresholdC, coldThresholdC, rainThresholdMm, windThresholdKmH } = weatherAlertThresholds;

    const pickAffected = (categories: string[], fallbackLabel: string) => {
      const matched = plants.filter(p => categories.includes(p.category));
      if (matched.length === 0) {
        return {
          label: plants.length > 0 ? plants.slice(0, 3).map(p => p.name).join(', ') : fallbackLabel,
          ids: plants.slice(0, 3).map(p => p.id),
        };
      }
      return {
        label: matched.slice(0, 4).map(p => p.name).join(', '),
        ids: matched.map(p => p.id),
      };
    };

    weeklyDays.forEach((day, idx) => {
      const { short, weekday } = formatDayShort(day.date, localeTag);
      const dateLabel = weekday ? `${weekday}, ${short}` : short;
      const prev = idx > 0 ? weeklyDays[idx - 1] : null;
      const dayStepTemp = prev ? Number((day.tempMean - prev.tempMean).toFixed(1)) : 0;
      const vsNowTempMax = Number((day.tempMax - weather.temp).toFixed(1));
      const diurnalSpread = Number((day.tempMax - day.tempMin).toFixed(1));
      const dayStepHum = prev ? Math.round(day.humidityMean - prev.humidityMean) : 0;
      const vsNowHum = Math.round(day.humidityMean - weather.humidity);

      // 1. Heat threshold breach
      if (day.tempMax >= heatThresholdC) {
        const aff = pickAffected(['vegetable', 'herb', 'indoor'], t('wdFallbackHeatCrops'));
        const sev = day.tempMax >= heatThresholdC + 2 ? 'danger' : 'warning';
        detected.push({
          id: `anom-heat-${day.date}`,
          dayIndex: idx,
          date: day.date,
          dateLabel,
          category: 'heat_extreme',
          severity: sev,
          title: `${t('wdAnomHeatTitle')} (${day.tempMax}°C)`,
          metricBadge: `${day.tempMax}°C (UV ${day.uvIndexMax})`,
          description: t('wdAnomHeatDesc', {
            max: day.tempMax,
            threshold: heatThresholdC,
            delta: vsNowTempMax >= 0 ? `+${vsNowTempMax}` : vsNowTempMax,
            now: weather.temp,
          }),
          action: t('wdAnomHeatAction'),
          affectedPlants: aff.label,
          vulnerablePlantIds: aff.ids,
        });
      }

      // 2. Cold threshold breach
      if (day.tempMin <= coldThresholdC) {
        const aff = pickAffected(['indoor', 'fruit', 'vegetable'], t('wdFallbackColdCrops'));
        const sev = day.tempMin <= Math.max(5, coldThresholdC - 3) ? 'danger' : 'warning';
        detected.push({
          id: `anom-cold-${day.date}`,
          dayIndex: idx,
          date: day.date,
          dateLabel,
          category: 'cold_extreme',
          severity: sev,
          title: `${t('wdAnomColdTitle')} (${day.tempMin}°C)`,
          metricBadge: `Min ${day.tempMin}°C`,
          description: t('wdAnomColdDesc', {
            min: day.tempMin,
            threshold: coldThresholdC,
          }),
          action: t('wdAnomColdAction'),
          affectedPlants: aff.label,
          vulnerablePlantIds: aff.ids,
        });
      }

      // 3. Sharp day-over-day temperature swing or wide diurnal range
      if (Math.abs(dayStepTemp) >= 3.5 || diurnalSpread >= 11) {
        const aff = pickAffected(['flower', 'vegetable', 'fruit'], t('wdFallbackSwingCrops'));
        const isStep = Math.abs(dayStepTemp) >= 3.5;
        const swingVal = isStep
          ? `${dayStepTemp > 0 ? '+' : ''}${dayStepTemp}°C / 24h`
          : t('wdDiurnalRangeBadge', { spread: diurnalSpread });
        detected.push({
          id: `anom-tswing-${day.date}`,
          dayIndex: idx,
          date: day.date,
          dateLabel,
          category: 'temp_swing',
          severity: Math.abs(dayStepTemp) >= 5 || diurnalSpread >= 13 ? 'danger' : 'warning',
          title: `${t('wdAnomTempSwingTitle')} (${swingVal})`,
          metricBadge: `${day.tempMin}°C – ${day.tempMax}°C`,
          description: isStep
            ? t('wdAnomTempStepDesc', {
                dir: dayStepTemp > 0 ? t('wdDirRise') : t('wdDirDrop'),
                step: Math.abs(dayStepTemp),
                prev: prev?.tempMean ?? weather.temp,
                curr: day.tempMean,
              })
            : t('wdAnomDiurnalDesc', { min: day.tempMin, max: day.tempMax }),
          action: t('wdAnomSwingAction'),
          affectedPlants: aff.label,
          vulnerablePlantIds: aff.ids,
        });
      }

      // 4. High humidity / rapid humidity spike (fungal outbreak risk)
      if (day.humidityMax >= 87 || day.humidityMean >= 85 || dayStepHum >= 10 || vsNowHum >= 12) {
        const aff = pickAffected(['vegetable', 'flower', 'fruit'], t('wdFallbackHumHighCrops'));
        const isSpike = dayStepHum >= 10 || vsNowHum >= 12;
        const humDeltaStr = dayStepHum >= 10
          ? t('wdHumVsPrevBadge', { delta: dayStepHum })
          : vsNowHum >= 12
          ? t('wdHumVsNowBadge', { delta: vsNowHum })
          : t('wdHumPeakBadge', { max: day.humidityMax });
        detected.push({
          id: `anom-hspike-${day.date}`,
          dayIndex: idx,
          date: day.date,
          dateLabel,
          category: 'humidity_spike',
          severity: day.humidityMean >= 88 || day.humidityMax >= 93 ? 'danger' : 'warning',
          title: `${isSpike ? t('wdAnomHumSpikeTitle') : t('wdAnomHumHighTitle')} (${day.humidityMean}%)`,
          metricBadge: humDeltaStr,
          description: t('wdAnomHumHighDesc', { mean: day.humidityMean, max: day.humidityMax }),
          action: t('wdAnomHumHighAction'),
          affectedPlants: aff.label,
          vulnerablePlantIds: aff.ids,
        });
      }

      // 5. Sudden dry humidity drop
      if (day.humidityMin <= 45 || dayStepHum <= -10 || vsNowHum <= -12) {
        const aff = pickAffected(['indoor', 'herb', 'vegetable'], t('wdFallbackHumDryCrops'));
        const dryBadge = dayStepHum <= -10
          ? t('wdHumDryPrevBadge', { delta: dayStepHum })
          : t('wdHumMinBadge', { min: day.humidityMin });
        detected.push({
          id: `anom-hdry-${day.date}`,
          dayIndex: idx,
          date: day.date,
          dateLabel,
          category: 'humidity_drop',
          severity: day.humidityMin <= 36 || dayStepHum <= -15 ? 'danger' : 'warning',
          title: `${t('wdAnomHumDropTitle')} (${day.humidityMean}%)`,
          metricBadge: dryBadge,
          description: t('wdAnomHumDropDesc', { min: day.humidityMin, mean: day.humidityMean }),
          action: t('wdAnomHumDropAction'),
          affectedPlants: aff.label,
          vulnerablePlantIds: aff.ids,
        });
      }

      // 6. Heavy rain or high wind threshold breach
      if (day.precipitationMm >= rainThresholdMm || day.windSpeedKmH >= windThresholdKmH) {
        const aff = pickAffected(['bonsai', 'flower', 'vegetable'], t('wdFallbackRainCrops'));
        const rainExceeded = day.precipitationMm >= rainThresholdMm;
        const windExceeded = day.windSpeedKmH >= windThresholdKmH;
        detected.push({
          id: `anom-rw-${day.date}`,
          dayIndex: idx,
          date: day.date,
          dateLabel,
          category: 'rain_wind',
          severity:
            day.precipitationMm >= rainThresholdMm * 1.4 || day.windSpeedKmH >= windThresholdKmH + 15
              ? 'danger'
              : 'warning',
          title:
            rainExceeded && windExceeded
              ? `${t('wdAnomStormTitle')} (${day.precipitationMm}mm · ${day.windSpeedKmH} km/h)`
              : rainExceeded
              ? `${t('wdAnomRainTitle')} (${day.precipitationMm}mm)`
              : `${t('wdAnomWindTitle')} (${day.windSpeedKmH} km/h)`,
          metricBadge: `${day.precipitationMm}mm · ${day.windSpeedKmH} km/h`,
          description: t('wdAnomRainWindDesc', {
            rain: day.precipitationMm,
            rainTh: rainThresholdMm,
            wind: day.windSpeedKmH,
            windTh: windThresholdKmH,
          }),
          action: t('wdAnomRainWindAction'),
          affectedPlants: aff.label,
          vulnerablePlantIds: aff.ids,
        });
      }
    });

    // Sort danger first, then chronological dayIndex
    return detected.sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === 'danger' ? -1 : 1;
      return a.dayIndex - b.dayIndex;
    });
  }, [weeklyDays, weather.temp, weather.humidity, weatherAlertThresholds, plants, localeTag, t]);

  const dangerCount = anomalies.filter(a => a.severity === 'danger').length;
  const warningCount = anomalies.filter(a => a.severity === 'warning').length;
  const visibleAnomalies = useMemo(() => {
    if (severityFilter === 'all') return anomalies;
    return anomalies.filter(a => a.severity === severityFilter);
  }, [anomalies, severityFilter]);

  const handleLogProtection = (key: string, title: string, action: string, targetIds?: string[]) => {
    const ids = targetIds && targetIds.length > 0 ? targetIds : plants.slice(0, 2).map(p => p.id);
    const nowIso = new Date().toISOString();
    ids.forEach(pid => {
      addCareLog(pid, {
        date: nowIso,
        type: 'pest_control',
        notes: `[${t('wdLogPrefix')}: ${title}] ${action}`,
      });
    });
    setLoggedKeys(prev => ({ ...prev, [key]: true }));
  };

  // Safe selected day
  const safeDayIdx = Math.min(selectedDayIdx, Math.max(0, weeklyDays.length - 1));
  const selectedDay = weeklyDays[safeDayIdx];

  // Build SVG Dual Chart coordinates
  const chartData = useMemo(() => {
    const W = 680;
    const H = 220;
    const padL = 40;
    const padR = 40;
    const padT = 22;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const allTemps = weeklyDays.flatMap(d => [d.tempMin, d.tempMax]);
    const rawMinT = Math.min(...allTemps, weather.temp, weatherAlertThresholds.coldThresholdC - 2);
    const rawMaxT = Math.max(...allTemps, weather.temp, weatherAlertThresholds.heatThresholdC + 2);
    const minT = Math.floor(rawMinT - 2);
    const maxT = Math.ceil(rawMaxT + 2);
    const tSpan = Math.max(8, maxT - minT);

    const xAt = (idx: number) =>
      weeklyDays.length <= 1 ? padL + plotW / 2 : padL + (idx / (weeklyDays.length - 1)) * plotW;
    const yTemp = (val: number) => padT + ((maxT - val) / tSpan) * plotH;
    const yHum = (val: number) => padT + ((100 - Math.min(100, Math.max(0, val))) / 100) * plotH;

    const tempMeanLine = weeklyDays.map((d, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yTemp(d.tempMean).toFixed(1)}`).join(' ');
    const humMeanLine = weeklyDays.map((d, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yHum(d.humidityMean).toFixed(1)}`).join(' ');

    const upperBand = weeklyDays.map((d, i) => `${xAt(i).toFixed(1)},${yTemp(d.tempMax).toFixed(1)}`);
    const lowerBand = [...weeklyDays].reverse().map((d, revI) => {
      const i = weeklyDays.length - 1 - revI;
      return `${xAt(i).toFixed(1)},${yTemp(d.tempMin).toFixed(1)}`;
    });
    const bandPoints = [...upperBand, ...lowerBand].join(' ');

    return {
      W,
      H,
      padL,
      padR,
      padT,
      padB,
      plotH,
      minT,
      maxT,
      xAt,
      yTemp,
      yHum,
      tempMeanLine,
      humMeanLine,
      bandPoints,
    };
  }, [weeklyDays, weather.temp, weatherAlertThresholds.coldThresholdC, weatherAlertThresholds.heatThresholdC]);

  const syncedLabel = lastWeatherSyncAt
    ? new Date(lastWeatherSyncAt).toLocaleTimeString(localeTag, { hour: '2-digit', minute: '2-digit' })
    : '--:--';

  const hasFungalRisk = anomalies.some(a => a.category === 'humidity_spike');

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-6 space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {onBackToWeather && (
              <button
                type="button"
                onClick={onBackToWeather}
                className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{t('wdBackToWeather')}</span>
              </button>
            )}
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-zinc-900 dark:text-zinc-100 flex items-center gap-2.5">
            <CalendarDays className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{t('wdTitle')}</span>
          </h2>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 max-w-2xl">
            {t('wdSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => refreshLiveWeather()}
            disabled={isWeatherLoading}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isWeatherLoading ? 'animate-spin' : ''}`} />
            <span>{isWeatherLoading ? t('weatherSyncingBtn') : t('weatherRefreshBtn')}</span>
          </button>

          {hasFungalRisk && onNavigateToDiagnosis && (
            <button
              type="button"
              onClick={onNavigateToDiagnosis}
              className="px-3.5 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Stethoscope className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              <span>{t('wdOpenDiagnosisBtn')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Region Quick Switcher + Live Sync Metadata Bar */}
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 font-bold text-zinc-800 dark:text-zinc-200">
              <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{weather.city}</span>
            </span>
            <span>•</span>
            <span>{weather.dataSource || 'Open-Meteo Real-Time Satellite Feed'}</span>
            <span>•</span>
            <span className="tabular-nums">
              {activeWeatherPreset !== 'live'
                ? t('wdModeSimulated')
                : weather.isLive
                ? `${t('wdSyncedAt')} ${syncedLabel}`
                : t('wdModeFallback')}
            </span>
          </div>
          <div className="text-[11px] font-medium tabular-nums text-zinc-500 dark:text-zinc-400">
            {t('wdCurrentBaseline')}: <strong className="text-zinc-800 dark:text-zinc-200">{weather.temp}°C</strong> ·{' '}
            <strong className="text-zinc-800 dark:text-zinc-200">{weather.humidity}% RH</strong> ·{' '}
            <span>
              {t('wdThresholdsSummary')}: ≥{weatherAlertThresholds.heatThresholdC}°C / ≤{weatherAlertThresholds.coldThresholdC}°C / ≥{weatherAlertThresholds.rainThresholdMm}mm
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CITIES.map(c => (
            <button
              key={c.key}
              type="button"
              onClick={() => setWeatherCity(c.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                weather.city === c.key
                  ? 'bg-emerald-600 text-white font-bold'
                  : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700'
              }`}
            >
              {t(c.labelKey)}
            </button>
          ))}
        </div>

        {weatherError && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 font-medium">
            {weatherError}
          </div>
        )}
      </div>

      {/* 4 Weekly Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Avg Temp */}
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">{t('wdKpiAvgTemp')}</span>
            <Thermometer className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-zinc-900 dark:text-zinc-100 tabular-nums">
              {summary.avgTemp}°C
            </span>
            <span
              className={`text-xs font-bold tabular-nums inline-flex items-center gap-0.5 ${
                Math.abs(summary.tempDeltaVsNow) >= 3
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {summary.tempDeltaVsNow >= 0 ? (
                <TrendingUp className="w-3 h-3" />
              ) : (
                <TrendingDown className="w-3 h-3" />
              )}
              {summary.tempDeltaVsNow >= 0 ? `+${summary.tempDeltaVsNow}` : summary.tempDeltaVsNow}°C
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            {t('wdRangeLabel')}: {summary.weekMinTemp}°C – {summary.weekMaxTemp}°C
          </p>
        </div>

        {/* Avg Humidity */}
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">{t('wdKpiAvgHumidity')}</span>
            <Droplets className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-zinc-900 dark:text-zinc-100 tabular-nums">
              {summary.avgHumidity}%
            </span>
            <span
              className={`text-xs font-bold tabular-nums inline-flex items-center gap-0.5 ${
                Math.abs(summary.humDeltaVsNow) >= 8
                  ? 'text-sky-700 dark:text-sky-400'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {summary.humDeltaVsNow >= 0 ? `+${summary.humDeltaVsNow}` : summary.humDeltaVsNow}% {t('wdVsNow')}
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            {t('wdRangeLabel')}: {summary.minHumidity}% – {summary.maxHumidity}%
          </p>
        </div>

        {/* Total 7-Day Rainfall */}
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">{t('wdKpiRainTotal')}</span>
            <CloudRain className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-zinc-900 dark:text-zinc-100 tabular-nums">
              {summary.totalRainMm} mm
            </span>
            <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums">
              {summary.rainyDays}/7 {t('wdDaysUnit')}
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            {t('wdPeakWind')}: {summary.peakWindKmH} km/h
          </p>
        </div>

        {/* Detected Anomalies */}
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">{t('wdKpiAnomalies')}</span>
            <ShieldAlert
              className={`w-4 h-4 ${
                dangerCount > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : warningCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-zinc-900 dark:text-zinc-100 tabular-nums">
              {anomalies.length}
            </span>
            <span
              className={`text-xs font-bold ${
                dangerCount > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : warningCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {anomalies.length === 0
                ? t('wdStatusStable')
                : dangerCount > 0
                ? t('wdStatusHighAlert')
                : t('wdStatusWatch')}
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            {dangerCount} {t('wdSeverityDanger')} · {warningCount} {t('wdSeverityWarning')}
          </p>
        </div>
      </div>

      {/* Anomaly Alerts Center */}
      <section className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{t('wdAnomaliesHeading')}</span>
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('wdAnomaliesDesc')}
            </p>
          </div>

          {anomalies.length > 0 && (
            <div className="flex items-center gap-1.5 text-xs">
              {(['all', 'danger', 'warning'] as const).map(level => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setSeverityFilter(level)}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition-colors ${
                    severityFilter === level
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                  }`}
                >
                  {level === 'all'
                    ? `${t('wdFilterAll')} (${anomalies.length})`
                    : level === 'danger'
                    ? `${t('wdSeverityDanger')} (${dangerCount})`
                    : `${t('wdSeverityWarning')} (${warningCount})`}
                </button>
              ))}
            </div>
          )}
        </div>

        {visibleAnomalies.length === 0 ? (
          <div className="p-6 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {t('wdNoAnomaliesTitle')}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                {t('wdNoAnomaliesDesc')}
              </p>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {visibleAnomalies.map(item => {
              const isDanger = item.severity === 'danger';
              const isLogged = Boolean(loggedKeys[item.id]);
              return (
                <div
                  key={item.id}
                  className={`p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                    isDanger ? 'bg-rose-50/40 dark:bg-rose-950/15' : ''
                  }`}
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`px-2 py-0.5 rounded-md font-bold uppercase tracking-wide text-[11px] ${
                          isDanger
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                        }`}
                      >
                        {isDanger ? t('wdSeverityDanger') : t('wdSeverityWarning')}
                      </span>
                      <span className="font-bold text-zinc-700 dark:text-zinc-300 tabular-nums">
                        {item.dateLabel}
                      </span>
                      <span className="text-zinc-400">•</span>
                      <span className="font-bold text-zinc-800 dark:text-zinc-200 tabular-nums">
                        {item.metricBadge}
                      </span>
                    </div>

                    <h4 className="text-sm font-extrabold text-zinc-900 dark:text-zinc-100">
                      {item.title}
                    </h4>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {item.description}
                    </p>
                    <p className="text-xs text-zinc-700 dark:text-zinc-300">
                      <span className="font-semibold">{t('wdAffectedCrops')}:</span> {item.affectedPlants}
                    </p>
                    <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                      <span className="font-bold">{t('wdRecommendedAction')}:</span> {item.action}
                    </p>
                  </div>

                  <div className="flex flex-wrap lg:flex-col items-stretch gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedDayIdx(item.dayIndex)}
                      className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      {t('wdInspectDayBtn')}
                    </button>
                    <button
                      type="button"
                      disabled={isLogged}
                      onClick={() =>
                        handleLogProtection(
                          item.id,
                          `${item.dateLabel}: ${item.title}`,
                          item.action,
                          item.vulnerablePlantIds
                        )
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        isLogged
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 cursor-default'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                    >
                      <BookmarkCheck className="w-3.5 h-3.5" />
                      <span>{isLogged ? t('wdLoggedBtn') : t('wdLogActionBtn')}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Dual-Series 7-Day Temp & Humidity Chart + Selected Day Agronomic Card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Interactive Chart (2 cols) */}
        <section className="lg:col-span-2 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-zinc-900 dark:text-zinc-100">
                {t('wdChartHeading')}
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('wdChartDesc')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                <span className="w-3 h-0.5 bg-amber-500 inline-block" />
                {t('wdLegendTemp')}
              </span>
              <span className="inline-flex items-center gap-1.5 text-sky-700 dark:text-sky-400">
                <span className="w-3 h-0.5 bg-sky-500 inline-block" />
                {t('wdLegendHumidity')}
              </span>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartData.W} ${chartData.H}`}
              className="w-full min-w-[460px] h-56 select-none"
              role="img"
              aria-label={t('wdChartHeading')}
            >
              {/* Horizontal grid lines */}
              {[0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                const y = chartData.padT + ratio * chartData.plotH;
                const tTick = Math.round(chartData.maxT - ratio * (chartData.maxT - chartData.minT));
                const hTick = Math.round(100 - ratio * 100);
                return (
                  <g key={idx}>
                    <line
                      x1={chartData.padL}
                      y1={y}
                      x2={chartData.W - chartData.padR}
                      y2={y}
                      className="stroke-zinc-200 dark:stroke-zinc-800"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={chartData.padL - 6}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-amber-700 dark:fill-amber-400 text-[10px] font-semibold tabular-nums"
                    >
                      {tTick}°
                    </text>
                    <text
                      x={chartData.W - chartData.padR + 6}
                      y={y + 3}
                      textAnchor="start"
                      className="fill-sky-700 dark:fill-sky-400 text-[10px] font-semibold tabular-nums"
                    >
                      {hTick}%
                    </text>
                  </g>
                );
              })}

              {/* 85% high fungal humidity guideline */}
              <line
                x1={chartData.padL}
                y1={chartData.yHum(85)}
                x2={chartData.W - chartData.padR}
                y2={chartData.yHum(85)}
                className="stroke-sky-400/60 dark:stroke-sky-600/50"
                strokeDasharray="4 4"
              />

              {/* Temperature Min-Max shaded band */}
              {chartData.bandPoints && (
                <polygon
                  points={chartData.bandPoints}
                  className="fill-amber-400/15 dark:fill-amber-500/15"
                />
              )}

              {/* Humidity line */}
              <path
                d={chartData.humMeanLine}
                fill="none"
                className="stroke-sky-500 dark:stroke-sky-400"
                strokeWidth={2}
                strokeDasharray="5 3"
              />

              {/* Mean Temperature line */}
              <path
                d={chartData.tempMeanLine}
                fill="none"
                className="stroke-amber-500 dark:stroke-amber-400"
                strokeWidth={2.5}
              />

              {/* Interactive day points */}
              {weeklyDays.map((day, idx) => {
                const cx = chartData.xAt(idx);
                const cyT = chartData.yTemp(day.tempMean);
                const cyH = chartData.yHum(day.humidityMean);
                const isSelected = idx === safeDayIdx;
                const { short } = formatDayShort(day.date, localeTag);
                return (
                  <g
                    key={day.date}
                    onClick={() => setSelectedDayIdx(idx)}
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <line
                        x1={cx}
                        y1={chartData.padT}
                        x2={cx}
                        y2={chartData.padT + chartData.plotH}
                        className="stroke-emerald-500/50"
                        strokeWidth={1.5}
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={cyH}
                      r={isSelected ? 5 : 3.5}
                      className="fill-sky-500 stroke-white dark:stroke-zinc-900"
                      strokeWidth={1.5}
                    />
                    <circle
                      cx={cx}
                      cy={cyT}
                      r={isSelected ? 5.5 : 4}
                      className="fill-amber-500 stroke-white dark:stroke-zinc-900"
                      strokeWidth={1.5}
                    />
                    <text
                      x={cx}
                      y={chartData.H - 10}
                      textAnchor="middle"
                      className={`text-[10px] tabular-nums ${
                        isSelected
                          ? 'fill-emerald-700 dark:fill-emerald-400 font-extrabold'
                          : 'fill-zinc-500 dark:fill-zinc-400 font-medium'
                      }`}
                    >
                      {short}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        {/* Selected Day Detail & Gardening Plan (1 col) */}
        {selectedDay && (
          <section className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    {t('wdSelectedDayLabel')}
                  </span>
                  <h3 className="text-base font-extrabold text-zinc-900 dark:text-zinc-100 tabular-nums">
                    {(() => {
                      const f = formatDayShort(selectedDay.date, localeTag);
                      return f.weekday ? `${f.weekday}, ${f.short}` : f.short;
                    })()}
                  </h3>
                </div>
                {(() => {
                  const Icon = getConditionIcon(selectedDay.condition);
                  return (
                    <div className="p-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-amber-600 dark:text-amber-400">
                      <Icon className="w-5 h-5" />
                    </div>
                  );
                })()}
              </div>

              <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                {selectedDay.conditionLabel}
              </p>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-2.5">
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">{t('wdTempRange')}</span>
                  <span className="font-extrabold text-zinc-900 dark:text-zinc-100 tabular-nums">
                    {selectedDay.tempMin}° – {selectedDay.tempMax}°C
                  </span>
                </div>
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-2.5">
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">{t('wdHumidityBand')}</span>
                  <span className="font-extrabold text-zinc-900 dark:text-zinc-100 tabular-nums">
                    {selectedDay.humidityMean}% ({selectedDay.humidityMin}–{selectedDay.humidityMax}%)
                  </span>
                </div>
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-2.5">
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">{t('weatherRainLabel')}</span>
                  <span className="font-extrabold text-zinc-900 dark:text-zinc-100 tabular-nums">
                    {selectedDay.precipitationMm} mm
                  </span>
                </div>
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-2.5">
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">{t('weatherWindLabel')} / UV</span>
                  <span className="font-extrabold text-zinc-900 dark:text-zinc-100 tabular-nums">
                    {selectedDay.windSpeedKmH} km/h · UV {selectedDay.uvIndexMax}
                  </span>
                </div>
              </div>

              {/* Tailored Daily Care Advice */}
              <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-3 space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  {t('wdDailyCarePlan')}
                </span>
                <p className="text-xs text-emerald-950 dark:text-emerald-100 leading-relaxed">
                  {selectedDay.precipitationMm >= weatherAlertThresholds.rainThresholdMm
                    ? t('wdAdviceRain')
                    : selectedDay.tempMax >= weatherAlertThresholds.heatThresholdC
                    ? t('wdAdviceHeat')
                    : selectedDay.humidityMean >= 85
                    ? t('wdAdviceHumidity')
                    : selectedDay.tempMin <= weatherAlertThresholds.coldThresholdC
                    ? t('wdAdviceCold')
                    : t('wdAdviceNormal')}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={Boolean(loggedKeys[`day-${selectedDay.date}`])}
              onClick={() =>
                handleLogProtection(
                  `day-${selectedDay.date}`,
                  t('wdDayPlanTitle', { date: selectedDay.date }),
                  t('wdDayPlanMetrics', {
                    min: selectedDay.tempMin,
                    max: selectedDay.tempMax,
                    hum: selectedDay.humidityMean,
                    rain: selectedDay.precipitationMm,
                    cond: selectedDay.conditionLabel,
                  })
                )
              }
              className={`w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                loggedKeys[`day-${selectedDay.date}`]
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 cursor-default'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              <BookmarkCheck className="w-4 h-4" />
              <span>
                {loggedKeys[`day-${selectedDay.date}`] ? t('wdLoggedBtn') : t('wdLogDayBtn')}
              </span>
            </button>
          </section>
        )}
      </div>

      {/* 7-Day Detailed Forecast Table */}
      <section className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-zinc-900 dark:text-zinc-100">
              {t('wdTableHeading')}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('wdTableDesc')}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 text-zinc-500 dark:text-zinc-400 font-semibold">
                <th className="py-3 px-4">{t('wdColDate')}</th>
                <th className="py-3 px-4">{t('wdColCondition')}</th>
                <th className="py-3 px-4">{t('wdColTemp')}</th>
                <th className="py-3 px-4">{t('wdColDeltaTemp')}</th>
                <th className="py-3 px-4">{t('wdColHumidity')}</th>
                <th className="py-3 px-4">{t('wdColDeltaHum')}</th>
                <th className="py-3 px-4">{t('wdColRainWind')}</th>
                <th className="py-3 px-4 text-right">{t('wdColStatus')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {weeklyDays.map((day, idx) => {
                const { short, weekday } = formatDayShort(day.date, localeTag);
                const tempDiff = Number((day.tempMean - weather.temp).toFixed(1));
                const humDiff = Math.round(day.humidityMean - weather.humidity);
                const dayAnomalies = anomalies.filter(a => a.dayIndex === idx);
                const hasDanger = dayAnomalies.some(a => a.severity === 'danger');
                const hasWarn = dayAnomalies.length > 0 && !hasDanger;
                const Icon = getConditionIcon(day.condition);
                const isSelected = idx === safeDayIdx;

                return (
                  <tr
                    key={day.date}
                    onClick={() => setSelectedDayIdx(idx)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/25'
                        : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                    }`}
                  >
                    <td className="py-3 px-4 font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap tabular-nums">
                      <span>{weekday ? `${weekday}, ${short}` : short}</span>
                      {idx === 0 && (
                        <span className="ml-1.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                          ({t('wdTodayTag')})
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <Icon className="w-4 h-4 text-amber-500 shrink-0" />
                        <span>{day.conditionLabel}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4 font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap tabular-nums">
                      {day.tempMin}° – {day.tempMax}°C
                    </td>
                    <td
                      className={`py-3 px-4 font-bold whitespace-nowrap tabular-nums ${
                        Math.abs(tempDiff) >= 4
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {tempDiff >= 0 ? `+${tempDiff}` : tempDiff}°C
                    </td>
                    <td className="py-3 px-4 font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap tabular-nums">
                      {day.humidityMean}%{' '}
                      <span className="font-normal text-zinc-500 dark:text-zinc-400">
                        ({day.humidityMin}–{day.humidityMax}%)
                      </span>
                    </td>
                    <td
                      className={`py-3 px-4 font-bold whitespace-nowrap tabular-nums ${
                        Math.abs(humDiff) >= 10
                          ? 'text-sky-700 dark:text-sky-400'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {humDiff >= 0 ? `+${humDiff}` : humDiff}%
                    </td>
                    <td className="py-3 px-4 text-zinc-700 dark:text-zinc-300 whitespace-nowrap tabular-nums">
                      <span className="inline-flex items-center gap-2">
                        <span>{day.precipitationMm} mm</span>
                        <span className="text-zinc-400">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Wind className="w-3 h-3 text-zinc-400" />
                          {day.windSpeedKmH} km/h
                        </span>
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {hasDanger ? (
                        <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 font-bold text-[11px]">
                          {t('wdSeverityDanger')} ({dayAnomalies.length})
                        </span>
                      ) : hasWarn ? (
                        <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 font-bold text-[11px]">
                          {t('wdSeverityWarning')} ({dayAnomalies.length})
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-bold text-[11px]">
                          {t('wdStatusStable')}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
