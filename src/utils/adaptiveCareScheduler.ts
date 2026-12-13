import { GrowthJournalRecord } from '../lib/firebaseGrowthJournal';
import { Language, Plant, WeatherCondition } from '../types';
import { LocalCarePlan, LocalCareTask, readLocalCarePlannerSnapshot } from './localCareOverlay';
import { OfflinePendingJournalRecord, saveOfflineCareGuidesSnapshot } from './offlineOutbox';

export interface WeatherHistorySnapshot {
  date: string; // YYYY-MM-DD
  city: string;
  temp: number;
  humidity: number;
  rainfallMm: number;
  windSpeedKmH: number;
  uvIndex: number;
  condition: string;
  recordedAtIso: string;
}

export interface WeatherContextPayload {
  city: string;
  current: {
    temp: number;
    humidity: number;
    rainfallMm: number;
    windSpeedKmH: number;
    uvIndex: number;
    condition: string;
    forecastSummary: string;
  };
  observedHistory: WeatherHistorySnapshot[];
  forecast7d: Array<{
    date: string;
    tempMax: number;
    tempMin: number;
    humidityMean: number;
    precipitationMm: number;
    uvIndexMax: number;
    condition: string;
  }>;
  metrics: {
    observedDaysCount: number;
    avgTempC: number;
    avgHumidityPct: number;
    totalObservedRainfallMm: number;
    forecastRainMm7d: number;
    maxUvIndex: number;
    heatStressDays: number;
    rainyDays: number;
  };
}

export interface PlantTelemetrySummary {
  plantId: string;
  name: string;
  scientificName: string;
  category: Plant['category'];
  sunlight: Plant['sunlight'];
  soilType: string;
  location: string;
  currentWateringFrequencyDays: number;
  currentFertilizingFrequencyDays: number;
  lastWateredIso: string;
  lastFertilizedIso?: string;
  daysSinceLastWatered: number;
  daysSinceLastFertilized: number | null;
  currentSoilMoisturePercent: number | null;
  minMoistureThreshold: number;
  maxMoistureThreshold: number;
  healthScore: number;
  growthMetrics: {
    entryCount: number;
    latestHeightCm: number | null;
    heightDeltaCm: number;
    heightRateCmPerWeek: number;
    latestLeafCount: number | null;
    leafDelta: number;
    healthTrend: 'improving' | 'stable' | 'declining';
    latestVitality: string;
    recentNotes: string[];
  };
  soilMoistureTrend7d: Array<{ date: string; moisturePercent: number }>;
  recentCareLogs: Array<{ date: string; type: string; amount?: string; notes?: string }>;
}

export interface GeminiWateringSchedule {
  frequencyDays: number;
  optimalTimeOfDay: string;
  recommendedAmount: string;
  minMoistureThreshold: number;
  maxMoistureThreshold: number;
  nextDatesIso: string[];
  adjustmentReason: string;
}

export interface GeminiFertilizingSchedule {
  frequencyDays: number;
  recommendedFormula: string;
  dosagePerApplication: string;
  growthStageFocus: string;
  nextDatesIso: string[];
  adjustmentReason: string;
}

export interface GeminiPlantCareSchedule {
  plantId: string;
  plantName: string;
  wateringSchedule: GeminiWateringSchedule;
  fertilizingSchedule: GeminiFertilizingSchedule;
  growthWeatherDiagnosis: string;
  confidenceScore: number;
  careAlerts: string[];
}

export interface AdaptiveGardenScheduleResponse {
  plantSchedules: GeminiPlantCareSchedule[];
  gardenWeatherBrief: string;
  generatedAtIso: string;
  model: string;
}

const WEATHER_HISTORY_LS_KEY = 'nongtro_weather_history_v1';
const GEMINI_SCHEDULE_CACHE_LS_KEY = 'nongtro_gemini_care_schedules_v1';
const CARE_PLANS_LS_KEY = 'nongtro_care_plans';
const CARE_TASKS_LS_KEY = 'nongtro_care_tasks';

const safeReadJson = <T>(key: string, fallback: T): T => {
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

export function recordWeatherSnapshot(weather: WeatherCondition): WeatherHistorySnapshot[] {
  if (typeof localStorage === 'undefined' || !weather?.city) return [];
  const todayKey = new Date().toISOString().slice(0, 10);
  const existing = safeReadJson<WeatherHistorySnapshot[]>(WEATHER_HISTORY_LS_KEY, []);

  const entry: WeatherHistorySnapshot = {
    date: todayKey,
    city: weather.city,
    temp: Math.round(Number(weather.temp || 28) * 10) / 10,
    humidity: Math.round(Number(weather.humidity || 70)),
    rainfallMm: Math.round(Number(weather.rainfallMm || 0) * 10) / 10,
    windSpeedKmH: Math.round(Number(weather.windSpeedKmH || 10) * 10) / 10,
    uvIndex: Math.round(Number(weather.uvIndex || 6) * 10) / 10,
    condition: String(weather.condition || 'cloudy'),
    recordedAtIso: new Date().toISOString(),
  };

  const filtered = existing.filter(
    (item) => !(item.date === todayKey && item.city === weather.city)
  );
  const next = [...filtered, entry]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-28);

  try {
    localStorage.setItem(WEATHER_HISTORY_LS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
  return next;
}

export function getWeatherHistorySnapshots(city?: string): WeatherHistorySnapshot[] {
  const all = safeReadJson<WeatherHistorySnapshot[]>(WEATHER_HISTORY_LS_KEY, []);
  if (!city) return all.slice(-14);
  const cityPrefix = city.split('/')[0].trim().toLowerCase();
  const matched = all.filter(
    (item) =>
      item.city === city ||
      item.city.toLowerCase().includes(cityPrefix) ||
      cityPrefix.includes(item.city.toLowerCase())
  );
  return (matched.length > 0 ? matched : all).slice(-14);
}

export function buildWeatherContextPayload(weather: WeatherCondition): WeatherContextPayload {
  const history = getWeatherHistorySnapshots(weather.city);
  const forecast7d = Array.isArray(weather.forecast7d)
    ? weather.forecast7d.slice(0, 7).map((d) => ({
        date: d.date,
        tempMax: d.tempMax,
        tempMin: d.tempMin,
        humidityMean: d.humidityMean,
        precipitationMm: d.precipitationMm,
        uvIndexMax: d.uvIndexMax,
        condition: d.condition,
      }))
    : [];

  const historySample = history.length > 0
    ? history
    : [
        {
          date: new Date().toISOString().slice(0, 10),
          city: weather.city,
          temp: weather.temp,
          humidity: weather.humidity,
          rainfallMm: weather.rainfallMm,
          windSpeedKmH: weather.windSpeedKmH,
          uvIndex: weather.uvIndex,
          condition: weather.condition,
          recordedAtIso: new Date().toISOString(),
        },
      ];

  const avgTempC = Number(
    (historySample.reduce((acc, item) => acc + item.temp, 0) / historySample.length).toFixed(1)
  );
  const avgHumidityPct = Math.round(
    historySample.reduce((acc, item) => acc + item.humidity, 0) / historySample.length
  );
  const totalObservedRainfallMm = Number(
    historySample.reduce((acc, item) => acc + item.rainfallMm, 0).toFixed(1)
  );
  const forecastRainMm7d = Number(
    forecast7d.reduce((acc, item) => acc + (item.precipitationMm || 0), 0).toFixed(1)
  );
  const maxUvIndex = Number(
    Math.max(
      weather.uvIndex || 0,
      ...historySample.map((h) => h.uvIndex || 0),
      ...forecast7d.map((f) => f.uvIndexMax || 0)
    ).toFixed(1)
  );

  const heatStressDays = forecast7d.filter((d) => d.tempMax >= 34 || d.condition === 'heatwave').length;
  const rainyDays =
    historySample.filter((h) => h.rainfallMm >= 3).length +
    forecast7d.filter((d) => d.precipitationMm >= 3).length;

  return {
    city: weather.city,
    current: {
      temp: weather.temp,
      humidity: weather.humidity,
      rainfallMm: weather.rainfallMm,
      windSpeedKmH: weather.windSpeedKmH,
      uvIndex: weather.uvIndex,
      condition: weather.condition,
      forecastSummary: weather.forecastSummary,
    },
    observedHistory: historySample.slice(-7),
    forecast7d,
    metrics: {
      observedDaysCount: history.length || 1,
      avgTempC,
      avgHumidityPct,
      totalObservedRainfallMm,
      forecastRainMm7d,
      maxUvIndex,
      heatStressDays,
      rainyDays,
    },
  };
}

interface UnifiedGrowthPoint {
  dateMs: number;
  dateStr: string;
  heightCm?: number;
  leafCount?: number;
  healthScore?: number;
  vitality?: string;
  notes?: string;
  weatherSnapshot?: string;
}

export function buildPlantTelemetryList(params: {
  plants: Plant[];
  cloudJournals?: GrowthJournalRecord[];
  pendingJournals?: OfflinePendingJournalRecord[];
}): PlantTelemetrySummary[] {
  const { plants, cloudJournals = [], pendingJournals = [] } = params;
  const nowMs = Date.now();

  return plants.map((plant) => {
    const points: UnifiedGrowthPoint[] = [];

    for (const g of plant.growthHistory || []) {
      const parsed = Date.parse(g.date);
      points.push({
        dateMs: Number.isNaN(parsed) ? nowMs : parsed,
        dateStr: g.date.slice(0, 10),
        heightCm: typeof g.heightCm === 'number' ? g.heightCm : undefined,
        leafCount: typeof g.leafCount === 'number' ? g.leafCount : undefined,
        healthScore: typeof g.healthScore === 'number' ? g.healthScore : undefined,
        notes: g.notes,
      });
    }

    const combinedJournals = [...cloudJournals, ...pendingJournals].filter(
      (j) =>
        j.plantId === plant.id ||
        j.plantName.toLowerCase().trim() === plant.name.toLowerCase().trim()
    );

    for (const j of combinedJournals) {
      const parsed = Date.parse(j.entryDate) || j.createdAtMs || nowMs;
      points.push({
        dateMs: parsed,
        dateStr: j.entryDate.slice(0, 10),
        heightCm: typeof j.heightCm === 'number' ? j.heightCm : undefined,
        leafCount: typeof j.leafCount === 'number' ? j.leafCount : undefined,
        vitality: j.vitalityStatus,
        notes: [j.notes, j.observations].filter(Boolean).join(' — '),
        weatherSnapshot: j.weatherSnapshot,
      });
    }

    points.sort((a, b) => a.dateMs - b.dateMs);

    const heightPoints = points.filter((p) => typeof p.heightCm === 'number');
    const leafPoints = points.filter((p) => typeof p.leafCount === 'number');
    const healthPoints = points.filter((p) => typeof p.healthScore === 'number');

    const firstHeight = heightPoints[0];
    const lastHeight = heightPoints[heightPoints.length - 1];
    const heightDeltaCm =
      firstHeight && lastHeight && heightPoints.length >= 2
        ? Number(((lastHeight.heightCm ?? 0) - (firstHeight.heightCm ?? 0)).toFixed(1))
        : 0;
    const spanWeeks =
      firstHeight && lastHeight && heightPoints.length >= 2
        ? Math.max(0.5, (lastHeight.dateMs - firstHeight.dateMs) / (7 * 86400 * 1000))
        : 1;
    const heightRateCmPerWeek = Number((heightDeltaCm / spanWeeks).toFixed(2));

    const firstLeaf = leafPoints[0];
    const lastLeaf = leafPoints[leafPoints.length - 1];
    const leafDelta =
      firstLeaf && lastLeaf && leafPoints.length >= 2
        ? Math.round((lastLeaf.leafCount ?? 0) - (firstLeaf.leafCount ?? 0))
        : 0;

    let healthTrend: 'improving' | 'stable' | 'declining' = 'stable';
    if (healthPoints.length >= 2) {
      const deltaHealth =
        (healthPoints[healthPoints.length - 1].healthScore ?? plant.healthScore) -
        (healthPoints[0].healthScore ?? plant.healthScore);
      if (deltaHealth >= 3) healthTrend = 'improving';
      else if (deltaHealth <= -4) healthTrend = 'declining';
    }

    const latestVitality =
      [...points].reverse().find((p) => p.vitality)?.vitality ||
      (plant.healthScore >= 88 ? 'thriving' : plant.healthScore >= 70 ? 'steady' : 'needs_care');

    const recentNotes = [...points]
      .reverse()
      .map((p) =>
        [p.dateStr, p.weatherSnapshot ? `[${p.weatherSnapshot}]` : '', p.notes]
          .filter(Boolean)
          .join(' ')
          .trim()
      )
      .filter((txt) => txt.length > 0)
      .slice(0, 4);

    const lastWateredMs = Date.parse(plant.lastWatered);
    const daysSinceLastWatered = !Number.isNaN(lastWateredMs)
      ? Math.max(0, Math.round((nowMs - lastWateredMs) / (86400 * 1000)))
      : 0;

    const lastFertMs = plant.lastFertilized ? Date.parse(plant.lastFertilized) : NaN;
    const daysSinceLastFertilized = !Number.isNaN(lastFertMs)
      ? Math.max(0, Math.round((nowMs - lastFertMs) / (86400 * 1000)))
      : null;

    return {
      plantId: plant.id,
      name: plant.name,
      scientificName: plant.scientificName,
      category: plant.category,
      sunlight: plant.sunlight,
      soilType: plant.soilType,
      location: plant.location || 'Vườn nhà',
      currentWateringFrequencyDays: Math.max(1, plant.wateringFrequencyDays || 2),
      currentFertilizingFrequencyDays: Math.max(1, plant.fertilizingFrequencyDays || 14),
      lastWateredIso: plant.lastWatered,
      lastFertilizedIso: plant.lastFertilized,
      daysSinceLastWatered,
      daysSinceLastFertilized,
      currentSoilMoisturePercent:
        typeof plant.soilMoisturePercent === 'number' ? plant.soilMoisturePercent : null,
      minMoistureThreshold: plant.minMoistureThreshold ?? 45,
      maxMoistureThreshold: plant.maxMoistureThreshold ?? 75,
      healthScore: plant.healthScore ?? 85,
      growthMetrics: {
        entryCount: points.length,
        latestHeightCm: lastHeight?.heightCm ?? null,
        heightDeltaCm,
        heightRateCmPerWeek,
        latestLeafCount: lastLeaf?.leafCount ?? null,
        leafDelta,
        healthTrend,
        latestVitality,
        recentNotes,
      },
      soilMoistureTrend7d: (plant.soilMoistureHistory || []).slice(-7),
      recentCareLogs: (plant.careLogs || []).slice(0, 5).map((log) => ({
        date: log.date.slice(0, 10),
        type: log.type,
        amount: log.amount,
        notes: log.notes,
      })),
    };
  });
}

export function getCachedGeminiSchedules(): Record<string, GeminiPlantCareSchedule> {
  return safeReadJson<Record<string, GeminiPlantCareSchedule>>(GEMINI_SCHEDULE_CACHE_LS_KEY, {});
}

export function saveCachedGeminiSchedules(schedules: GeminiPlantCareSchedule[]): void {
  if (typeof localStorage === 'undefined') return;
  const existing = getCachedGeminiSchedules();
  for (const item of schedules) {
    if (item?.plantId) {
      existing[item.plantId] = item;
    }
  }
  try {
    localStorage.setItem(GEMINI_SCHEDULE_CACHE_LS_KEY, JSON.stringify(existing));
  } catch {
    // Ignore storage quota issues
  }
}

export async function requestGeminiGardenSchedules(params: {
  plantsTelemetry: PlantTelemetrySummary[];
  weatherContext: WeatherContextPayload;
  language: Language;
}): Promise<AdaptiveGardenScheduleResponse> {
  const response = await fetch('/api/gemini/garden-care-schedule', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      data?.error || 'Không thể tạo lịch chăm sóc tối ưu từ Gemini lúc này. Vui lòng thử lại.'
    );
  }

  if (!Array.isArray(data?.plantSchedules)) {
    throw new Error('Phản hồi lịch chăm sóc từ AI chưa hợp lệ.');
  }

  saveCachedGeminiSchedules(data.plantSchedules);
  return data as AdaptiveGardenScheduleResponse;
}

export async function syncAppliedScheduleToLocalPlanner(
  plant: Plant,
  schedule: GeminiPlantCareSchedule
): Promise<void> {
  const snapshot = await readLocalCarePlannerSnapshot();
  const lowerName = plant.name.toLowerCase().trim();

  let targetPlan = snapshot.plans.find(
    (p) =>
      p.plantName.toLowerCase().trim() === lowerName ||
      (plant.scientificName &&
        p.scientificName?.toLowerCase().trim() === plant.scientificName.toLowerCase().trim())
  );

  const planId = targetPlan?.id ?? Date.now();
  const updatedPlan: LocalCarePlan = {
    id: planId,
    plantName: plant.name,
    scientificName: plant.scientificName,
    plantCategory: plant.category,
    location: plant.location || 'Vườn nhà',
    wateringFrequencyDays: Math.max(1, Math.round(schedule.wateringSchedule.frequencyDays || 2)),
    fertilizingFrequencyDays: Math.max(1, Math.round(schedule.fertilizingSchedule.frequencyDays || 14)),
    pruningFrequencyDays: targetPlan?.pruningFrequencyDays ?? 30,
    pestCheckFrequencyDays: targetPlan?.pestCheckFrequencyDays ?? 7,
    recommendedWaterAmount: schedule.wateringSchedule.recommendedAmount,
    recommendedFertilizer: `${schedule.fertilizingSchedule.recommendedFormula} (${schedule.fertilizingSchedule.dosagePerApplication})`,
  };

  const nextPlans = snapshot.plans.some((p) => p.id === planId)
    ? snapshot.plans.map((p) => (p.id === planId ? updatedPlan : p))
    : [updatedPlan, ...snapshot.plans];

  // Replace upcoming pending water/fertilize tasks for this plan with Gemini dates
  const preservedTasks = snapshot.tasks.filter(
    (t) =>
      !(
        t.planId === planId &&
        t.status === 'pending' &&
        (t.taskType === 'water' || t.taskType === 'fertilize')
      )
  );

  const nowMs = Date.now();
  const nextWaterIso =
    schedule.wateringSchedule.nextDatesIso?.[0] ||
    new Date(nowMs + updatedPlan.wateringFrequencyDays * 86400 * 1000).toISOString();
  const nextFertIso =
    schedule.fertilizingSchedule.nextDatesIso?.[0] ||
    new Date(nowMs + updatedPlan.fertilizingFrequencyDays * 86400 * 1000).toISOString();

  const generatedTasks: LocalCareTask[] = [
    {
      id: Math.floor(nowMs + Math.random() * 1000),
      planId,
      taskType: 'water',
      title: `Tưới nước ${plant.name} (${schedule.wateringSchedule.optimalTimeOfDay})`,
      description: `${schedule.wateringSchedule.recommendedAmount} — ${schedule.wateringSchedule.adjustmentReason}`,
      scheduledDate: nextWaterIso,
      frequencyDays: updatedPlan.wateringFrequencyDays,
      status: 'pending',
      plantName: plant.name,
      location: plant.location,
    },
    {
      id: Math.floor(nowMs + 1001 + Math.random() * 1000),
      planId,
      taskType: 'fertilize',
      title: `Bón ${schedule.fertilizingSchedule.recommendedFormula} — ${plant.name}`,
      description: `${schedule.fertilizingSchedule.dosagePerApplication} (${schedule.fertilizingSchedule.growthStageFocus})`,
      scheduledDate: nextFertIso,
      frequencyDays: updatedPlan.fertilizingFrequencyDays,
      status: 'pending',
      plantName: plant.name,
      location: plant.location,
    },
  ];

  const nextTasks = [...generatedTasks, ...preservedTasks];

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(CARE_PLANS_LS_KEY, JSON.stringify(nextPlans));
    localStorage.setItem(CARE_TASKS_LS_KEY, JSON.stringify(nextTasks));
  }

  await saveOfflineCareGuidesSnapshot({
    carePlans: nextPlans as unknown as Array<Record<string, unknown>>,
    careTasks: nextTasks as unknown as Array<Record<string, unknown>>,
  }).catch(() => {});
}
