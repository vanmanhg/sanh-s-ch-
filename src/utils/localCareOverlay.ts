import { Language, Plant } from '../types';
import {
  enqueueOfflineCareTaskComplete,
  getOfflineCareGuidesSnapshot,
  saveOfflineCareGuidesSnapshot,
} from './offlineOutbox';

export interface LocalCarePlan {
  id: number;
  plantName: string;
  scientificName?: string;
  plantCategory?: string;
  location?: string;
  wateringFrequencyDays: number;
  fertilizingFrequencyDays: number;
  pruningFrequencyDays?: number;
  pestCheckFrequencyDays?: number;
  recommendedWaterAmount?: string;
  recommendedFertilizer?: string;
}

export interface LocalCareTask {
  id: number;
  planId: number;
  taskType: string;
  title: string;
  description?: string;
  scheduledDate: string;
  frequencyDays: number;
  status: 'pending' | 'completed' | 'skipped';
  completedAt?: string;
  plantName?: string;
  location?: string;
}

export type OverlayTaskType = 'water' | 'fertilize' | 'prune' | 'pest_check';
export type CareUrgency = 'overdue' | 'today' | 'upcoming';

export interface PlantCareOverlayInfo {
  taskType: OverlayTaskType;
  primaryText: string;
  dueLabel: string;
  urgency: CareUrgency;
  detailText: string;
  source: 'care_planner' | 'garden_schedule' | 'catalogue_guide';
  matchedGardenPlantId?: string;
  matchedTaskId?: number;
  soilMoisturePercent?: number;
}

const CARE_PLANS_LS_KEY = 'nongtro_care_plans';
const CARE_TASKS_LS_KEY = 'nongtro_care_tasks';

const safeParseArray = <T>(raw: string | null): T[] => {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
};

export async function readLocalCarePlannerSnapshot(): Promise<{
  plans: LocalCarePlan[];
  tasks: LocalCareTask[];
}> {
  const lsPlans =
    typeof localStorage !== 'undefined'
      ? safeParseArray<LocalCarePlan>(localStorage.getItem(CARE_PLANS_LS_KEY))
      : [];
  const lsTasks =
    typeof localStorage !== 'undefined'
      ? safeParseArray<LocalCareTask>(localStorage.getItem(CARE_TASKS_LS_KEY))
      : [];

  let idbPlans: LocalCarePlan[] = [];
  let idbTasks: LocalCareTask[] = [];
  try {
    const snap = await getOfflineCareGuidesSnapshot();
    if (snap) {
      idbPlans = (snap.carePlans || []) as unknown as LocalCarePlan[];
      idbTasks = (snap.careTasks || []) as unknown as LocalCareTask[];
    }
  } catch {
    // Ignore IndexedDB unavailability
  }

  const planMap = new Map<number, LocalCarePlan>();
  for (const p of [...idbPlans, ...lsPlans]) {
    if (p && typeof p.id === 'number') {
      planMap.set(p.id, p);
    }
  }

  const taskMap = new Map<number, LocalCareTask>();
  for (const t of [...idbTasks, ...lsTasks]) {
    if (t && typeof t.id === 'number') {
      taskMap.set(t.id, t);
    }
  }

  return {
    plans: Array.from(planMap.values()),
    tasks: Array.from(taskMap.values()),
  };
}

export async function completeLocalCarePlannerTask(taskId: number): Promise<void> {
  try {
    const { tasks } = await readLocalCarePlannerSnapshot();
    const target = tasks.find((item) => item.id === taskId);
    if (!target) return;

    const nowIso = new Date().toISOString();
    const nextDate = new Date(Date.now() + Math.max(1, target.frequencyDays || 2) * 86400 * 1000).toISOString();
    const nextTasks: LocalCareTask[] = tasks.map((item) =>
      item.id === taskId ? { ...item, status: 'completed', completedAt: nowIso } : item
    );

    nextTasks.push({
      ...target,
      id: Date.now(),
      status: 'pending',
      scheduledDate: nextDate,
      completedAt: undefined,
    });

    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CARE_TASKS_LS_KEY, JSON.stringify(nextTasks));
    }

    await saveOfflineCareGuidesSnapshot({
      careTasks: nextTasks as unknown as Array<Record<string, unknown>>,
    }).catch(() => {});

    await enqueueOfflineCareTaskComplete({
      taskId,
      planId: target.planId,
      notes: 'Completed from AR Care Overlay',
      completedAtIso: nowIso,
    }).catch(() => {});
  } catch {
    // Ignore storage sync failure
  }
}

const normalizeTaskType = (rawType?: string): OverlayTaskType => {
  const lower = (rawType || '').toLowerCase();
  if (lower.includes('fert') || lower.includes('bón') || lower.includes('phân')) {
    return 'fertilize';
  }
  if (lower.includes('prun') || lower.includes('tỉa') || lower.includes('cắt')) {
    return 'prune';
  }
  if (lower.includes('pest') || lower.includes('sâu') || lower.includes('bệnh')) {
    return 'pest_check';
  }
  return 'water';
};

const getTaskPrefix = (taskType: OverlayTaskType, language: Language): string => {
  const map: Record<Language, Record<OverlayTaskType, string>> = {
    vi: {
      water: 'Lịch tưới tiếp theo',
      fertilize: 'Bón phân tiếp theo',
      prune: 'Tỉa cành tiếp theo',
      pest_check: 'Kiểm tra sâu bệnh',
    },
    en: {
      water: 'Next watering',
      fertilize: 'Next fertilizing',
      prune: 'Next pruning',
      pest_check: 'Next pest check',
    },
    zh: {
      water: '下次浇水',
      fertilize: '下次施肥',
      prune: '下次修剪',
      pest_check: '下次病虫害检查',
    },
    km: {
      water: 'ស្រោចទឹកបន្ទាប់',
      fertilize: 'ដាក់ជីបន្ទាប់',
      prune: 'កាត់តម្រឹមបន្ទាប់',
      pest_check: 'ពិនិត្យសត្វល្អិតបន្ទាប់',
    },
    ja: {
      water: '次回の水やり',
      fertilize: '次回の施肥',
      prune: '次回の剪定',
      pest_check: '次回の病害虫確認',
    },
    th: {
      water: 'รดน้ำครั้งถัดไป',
      fertilize: 'ใส่ปุ๋ยครั้งถัดไป',
      prune: 'ตัดแต่งครั้งถัดไป',
      pest_check: 'ตรวจศัตรูพืชครั้งถัดไป',
    },
    ms: {
      water: 'Siraman seterusnya',
      fertilize: 'Pembajaan seterusnya',
      prune: 'Pemangkasan seterusnya',
      pest_check: 'Pemeriksaan perosak seterusnya',
    },
    id: {
      water: 'Penyiraman berikutnya',
      fertilize: 'Pemupukan berikutnya',
      prune: 'Pemangkasan berikutnya',
      pest_check: 'Pemeriksaan hama berikutnya',
    },
    hi: {
      water: 'अगली सिंचाई',
      fertilize: 'अगली खाद',
      prune: 'अगली छंटाई',
      pest_check: 'अगली कीट जांच',
    },
    pt: {
      water: 'Próxima rega',
      fertilize: 'Próxima adubação',
      prune: 'Próxima poda',
      pest_check: 'Próxima inspeção de pragas',
    },
  };
  return (map[language] || map.vi)[taskType];
};

export function formatCareDueRelative(
  targetIso: string,
  language: Language
): { dueLabel: string; diffDays: number; urgency: CareUrgency } {
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const parsed = new Date(targetIso);
  const validTarget = Number.isNaN(parsed.getTime()) ? new Date(todayMidnight + 86400 * 1000) : parsed;
  const targetMidnight = new Date(
    validTarget.getFullYear(),
    validTarget.getMonth(),
    validTarget.getDate()
  ).getTime();

  const diffDays = Math.round((targetMidnight - todayMidnight) / (86400 * 1000));

  if (diffDays < 0) {
    const overdueDays = Math.abs(diffDays);
    const dueLabel =
      language === 'en'
        ? `${overdueDays}d overdue`
        : language === 'zh'
        ? `已逾期 ${overdueDays} 天`
        : language === 'km'
        ? `យឺត ${overdueDays} ថ្ងៃ`
        : language === 'ja'
        ? `${overdueDays}日超過`
        : language === 'th'
        ? `เกินกำหนด ${overdueDays} วัน`
        : language === 'ms'
        ? `Tertunggak ${overdueDays} hari`
        : language === 'id'
        ? `Terlambat ${overdueDays} hari`
        : language === 'hi'
        ? `${overdueDays} दिन देरी`
        : language === 'pt'
        ? `${overdueDays}d atrasado`
        : `Quá hạn ${overdueDays} ngày`;
    return { dueLabel, diffDays, urgency: 'overdue' };
  }

  if (diffDays === 0) {
    const dueLabel =
      language === 'en'
        ? 'Today'
        : language === 'zh'
        ? '今天'
        : language === 'km'
        ? 'ថ្ងៃនេះ'
        : language === 'ja'
        ? '今日'
        : language === 'th'
        ? 'วันนี้'
        : language === 'ms'
        ? 'Hari ini'
        : language === 'id'
        ? 'Hari ini'
        : language === 'hi'
        ? 'आज'
        : language === 'pt'
        ? 'Hoje'
        : 'Hôm nay';
    return { dueLabel, diffDays: 0, urgency: 'today' };
  }

  if (diffDays === 1) {
    const dueLabel =
      language === 'en'
        ? 'Tomorrow'
        : language === 'zh'
        ? '明天'
        : language === 'km'
        ? 'ថ្ងៃស្អែក'
        : language === 'ja'
        ? '明日'
        : language === 'th'
        ? 'พรุ่งนี้'
        : language === 'ms'
        ? 'Esok'
        : language === 'id'
        ? 'Besok'
        : language === 'hi'
        ? 'कल'
        : language === 'pt'
        ? 'Amanhã'
        : 'Ngày mai';
    return { dueLabel, diffDays: 1, urgency: 'upcoming' };
  }

  const dueLabel =
    language === 'en'
      ? `In ${diffDays} days`
      : language === 'zh'
      ? `${diffDays} 天后`
      : language === 'km'
      ? `ក្នុង ${diffDays} ថ្ងៃ`
      : language === 'ja'
      ? `${diffDays}日後`
      : language === 'th'
      ? `ในอีก ${diffDays} วัน`
      : language === 'ms'
      ? `Dalam ${diffDays} hari`
      : language === 'id'
      ? `Dalam ${diffDays} hari`
      : language === 'hi'
      ? `${diffDays} दिनों में`
      : language === 'pt'
      ? `Em ${diffDays} dias`
      : `Trong ${diffDays} ngày`;
  return { dueLabel, diffDays, urgency: 'upcoming' };
}

const KEYWORD_SYNONYMS: Array<string[]> = [
  ['monstera', 'trầu bà', 'deliciosa', 'adansonii'],
  ['tomato', 'cà chua', 'solanum'],
  ['rose', 'hoa hồng', 'rosa'],
  ['snake', 'lưỡi hổ', 'sansevieria'],
  ['bonsai', 'tùng la hán', 'podocarpus'],
  ['chili', 'ớt', 'capsicum'],
  ['durian', 'sầu riêng'],
];

const extractMatchTokens = (text: string): string[] => {
  const cleaned = text
    .toLowerCase()
    .replace(/[()]/g, ' ')
    .replace(/\bcây\b/g, ' ')
    .trim();
  const baseWords = cleaned.split(/\s+/).filter((w) => w.length >= 3);
  const extra: string[] = [];
  for (const group of KEYWORD_SYNONYMS) {
    if (group.some((kw) => cleaned.includes(kw))) {
      extra.push(...group);
    }
  }
  return Array.from(new Set([...baseWords, ...extra]));
};

const namesMatch = (a?: string, b?: string): boolean => {
  if (!a || !b) return false;
  const la = a.toLowerCase().trim();
  const lb = b.toLowerCase().trim();
  if (!la || !lb) return false;
  if (la.includes(lb) || lb.includes(la)) return true;
  const tokensA = extractMatchTokens(la);
  const tokensB = extractMatchTokens(lb);
  return tokensA.some((tok) => tokensB.includes(tok));
};

export function resolvePlantCareOverlayInfo(params: {
  plantName: string;
  scientificName?: string;
  category?: string;
  gardenPlantId?: string;
  gardenPlants: Plant[];
  plans: LocalCarePlan[];
  tasks: LocalCareTask[];
  language: Language;
}): PlantCareOverlayInfo {
  const {
    plantName,
    scientificName,
    category,
    gardenPlantId,
    gardenPlants,
    plans,
    tasks,
    language,
  } = params;

  const matchedGardenPlant =
    (gardenPlantId ? gardenPlants.find((p) => p.id === gardenPlantId) : undefined) ||
    gardenPlants.find(
      (p) =>
        namesMatch(p.name, plantName) ||
        (scientificName ? namesMatch(p.scientificName, scientificName) : false)
    );

  // 1. Match pending CareTask from Local Care Planner data (nongtro_care_tasks + IndexedDB)
  const pendingTasks = tasks
    .filter((t) => t.status === 'pending')
    .filter((t) => {
      const candidatePlan = plans.find((pl) => pl.id === t.planId);
      const taskPlantLabel = t.plantName || candidatePlan?.plantName || '';
      return (
        namesMatch(taskPlantLabel, plantName) ||
        (matchedGardenPlant ? namesMatch(taskPlantLabel, matchedGardenPlant.name) : false) ||
        (scientificName && candidatePlan?.scientificName
          ? namesMatch(candidatePlan.scientificName, scientificName)
          : false)
      );
    })
    .sort((a, b) => {
      const ta = Date.parse(a.scheduledDate) || Number.MAX_SAFE_INTEGER;
      const tb = Date.parse(b.scheduledDate) || Number.MAX_SAFE_INTEGER;
      return ta - tb;
    });

  if (pendingTasks.length > 0) {
    const nextTask = pendingTasks[0];
    const taskType = normalizeTaskType(nextTask.taskType || nextTask.title);
    const { dueLabel, urgency } = formatCareDueRelative(nextTask.scheduledDate, language);
    const prefix = getTaskPrefix(taskType, language);
    const plan = plans.find((p) => p.id === nextTask.planId);
    const detailParts = [
      nextTask.title,
      plan?.recommendedWaterAmount && taskType === 'water' ? plan.recommendedWaterAmount : undefined,
      matchedGardenPlant?.soilMoisturePercent !== undefined
        ? `${matchedGardenPlant.soilMoisturePercent}%`
        : undefined,
    ].filter(Boolean);

    return {
      taskType,
      primaryText: `${prefix}: ${dueLabel}`,
      dueLabel,
      urgency,
      detailText: detailParts.join(' · '),
      source: 'care_planner',
      matchedGardenPlantId: matchedGardenPlant?.id,
      matchedTaskId: nextTask.id,
      soilMoisturePercent: matchedGardenPlant?.soilMoisturePercent,
    };
  }

  // 2. Compute next scheduled care from matched Garden Plant schedule
  if (matchedGardenPlant) {
    const lastWaterMs = Date.parse(matchedGardenPlant.lastWatered) || Date.now();
    const waterFreq = Math.max(1, matchedGardenPlant.wateringFrequencyDays || 2);
    const nextWaterMs = lastWaterMs + waterFreq * 86400 * 1000;

    const lastFertMs = matchedGardenPlant.lastFertilized
      ? Date.parse(matchedGardenPlant.lastFertilized)
      : NaN;
    const fertFreq = Math.max(1, matchedGardenPlant.fertilizingFrequencyDays || 14);
    const nextFertMs = !Number.isNaN(lastFertMs)
      ? lastFertMs + fertFreq * 86400 * 1000
      : Number.MAX_SAFE_INTEGER;

    const useFert = nextFertMs < nextWaterMs;
    const taskType: OverlayTaskType = useFert ? 'fertilize' : 'water';
    const nextIso = new Date(useFert ? nextFertMs : nextWaterMs).toISOString();

    const { dueLabel, urgency } = formatCareDueRelative(nextIso, language);
    const prefix = getTaskPrefix(taskType, language);
    const freqDays = useFert ? fertFreq : waterFreq;

    const freqNote =
      language === 'en'
        ? `Every ${freqDays}d`
        : language === 'zh'
        ? `每 ${freqDays} 天`
        : language === 'km'
        ? `រាល់ ${freqDays} ថ្ងៃ`
        : language === 'ja'
        ? `${freqDays}日ごと`
        : language === 'th'
        ? `ทุก ${freqDays} วัน`
        : language === 'ms'
        ? `Setiap ${freqDays}h`
        : language === 'id'
        ? `Setiap ${freqDays}h`
        : language === 'hi'
        ? `हर ${freqDays} दिन`
        : language === 'pt'
        ? `A cada ${freqDays}d`
        : `Chu kỳ ${freqDays} ngày`;

    const soilWord =
      language === 'vi'
        ? 'Ẩm đất'
        : language === 'th'
        ? 'ความชื้นดิน'
        : language === 'ms'
        ? 'Tanah'
        : language === 'id'
        ? 'Tanah'
        : language === 'hi'
        ? 'नमी'
        : language === 'pt'
        ? 'Solo'
        : 'Soil';

    const detailParts = [
      matchedGardenPlant.recommendedWaterAmount && !useFert
        ? matchedGardenPlant.recommendedWaterAmount
        : freqNote,
      matchedGardenPlant.soilMoisturePercent !== undefined
        ? `${soilWord} ${matchedGardenPlant.soilMoisturePercent}%`
        : undefined,
    ].filter(Boolean);

    return {
      taskType,
      primaryText: `${prefix}: ${dueLabel}`,
      dueLabel,
      urgency,
      detailText: detailParts.join(' · '),
      source: 'garden_schedule',
      matchedGardenPlantId: matchedGardenPlant.id,
      soilMoisturePercent: matchedGardenPlant.soilMoisturePercent,
    };
  }

  // 3. Fallback to Local CarePlan frequency or species baseline
  const matchedPlan = plans.find(
    (pl) =>
      namesMatch(pl.plantName, plantName) ||
      (scientificName && pl.scientificName ? namesMatch(pl.scientificName, scientificName) : false)
  );

  const defaultDays =
    matchedPlan?.wateringFrequencyDays ??
    (category === 'vegetable' ? 1 : category === 'flower' ? 2 : category === 'bonsai' ? 3 : 4);
  const nextIso = new Date(Date.now() + (defaultDays === 1 ? 1 : 1) * 86400 * 1000).toISOString();
  const { dueLabel, urgency } = formatCareDueRelative(nextIso, language);
  const prefix = getTaskPrefix('water', language);

  const detailText =
    matchedPlan?.recommendedWaterAmount ||
    (language === 'en'
      ? `Recommended every ${defaultDays}d`
      : language === 'zh'
      ? `建议每 ${defaultDays} 天一次`
      : language === 'km'
      ? `ណែនាំរាល់ ${defaultDays} ថ្ងៃ`
      : language === 'ja'
      ? `${defaultDays}日ごとの推奨スケジュール`
      : language === 'th'
      ? `แนะนำรดน้ำทุก ${defaultDays} วัน`
      : language === 'ms'
      ? `Disyorkan setiap ${defaultDays} hari`
      : language === 'id'
      ? `Disarankan setiap ${defaultDays} hari`
      : language === 'hi'
      ? `हर ${defaultDays} दिन में अनुशंसित`
      : language === 'pt'
      ? `Recomendado a cada ${defaultDays} dias`
      : `Khuyến nghị tưới ${defaultDays} ngày/lần`);

  return {
    taskType: 'water',
    primaryText: `${prefix}: ${dueLabel}`,
    dueLabel,
    urgency,
    detailText,
    source: matchedPlan ? 'care_planner' : 'catalogue_guide',
  };
}
