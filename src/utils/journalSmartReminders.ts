import { GrowthJournalRecord, JournalVitalityStatus } from '../lib/firebaseGrowthJournal';
import { Language, Plant, WeatherCondition } from '../types';

export type JournalReminderType = 'water' | 'fertilize' | 'care_checkup';
export type JournalReminderUrgency = 'urgent' | 'due' | 'suggested';

export interface JournalSmartReminder {
  id: string;
  plantId: string;
  plantName: string;
  type: JournalReminderType;
  urgency: JournalReminderUrgency;
  title: string;
  evidenceText: string;
  recommendedAction: string;
  triggerDateIso: string;
  sourceEntryId?: string;
}

const JOURNAL_SNAPSHOT_LS_KEY = 'nongtro_journal_snapshot_v1';
const REMINDER_SNOOZE_LS_KEY = 'nongtro_journal_reminder_snooze_v1';

const DRYNESS_KEYWORDS = [
  'khô',
  'héo',
  'rũ',
  'thiếu nước',
  'đất nứt',
  'dry',
  'wilt',
  'droop',
  'parched',
  '干',
  '枯',
  'ស្ងួត',
  '乾',
  'しおれ',
];

const FERTILIZE_TAG_KEYWORDS = [
  'bón hữu cơ',
  'bón phân',
  'organic feed',
  'fertil',
  '施有机肥',
  'ជី',
  '施肥',
];

const NUTRIENT_DEFICIENCY_KEYWORDS = [
  'vàng lá',
  'lá nhạt',
  'chậm lớn',
  'còi',
  'yếu',
  'thiếu dinh dưỡng',
  'yellow leaf',
  'pale',
  'stunted',
  'nutrient',
  '黄叶',
  'ស្លឹកលឿង',
  '黄変',
];

const FLOWERING_KEYWORDS = [
  'ra nụ',
  'nở hoa',
  'đậu quả',
  'trổ bông',
  'bud',
  'bloom',
  'flower',
  '花芽',
  'ផ្កា',
  'つぼみ',
];

export function saveJournalReminderSnapshot(records: GrowthJournalRecord[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const compact = records.slice(0, 60).map((r) => ({
      id: r.id,
      ownerId: r.ownerId,
      plantId: r.plantId,
      plantName: r.plantName,
      entryDate: r.entryDate,
      notes: r.notes.slice(0, 300),
      observations: r.observations ? r.observations.slice(0, 200) : undefined,
      vitalityStatus: r.vitalityStatus,
      weatherSnapshot: r.weatherSnapshot,
      heightCm: r.heightCm,
      leafCount: r.leafCount,
      soilMoisturePercent: r.soilMoisturePercent,
      tags: r.tags,
      createdAtMs: r.createdAtMs,
      updatedAtMs: r.updatedAtMs,
    }));
    localStorage.setItem(JOURNAL_SNAPSHOT_LS_KEY, JSON.stringify(compact));
  } catch {
    // Ignore storage quota warnings
  }
}

export function readJournalReminderSnapshot(): GrowthJournalRecord[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(JOURNAL_SNAPSHOT_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GrowthJournalRecord[]) : [];
  } catch {
    return [];
  }
}

export function getSnoozedReminderIds(): Set<string> {
  if (typeof localStorage === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(REMINDER_SNOOZE_LS_KEY);
    if (!raw) return new Set();
    const map = JSON.parse(raw) as Record<string, number>;
    const now = Date.now();
    const active = new Set<string>();
    for (const [id, untilMs] of Object.entries(map || {})) {
      if (typeof untilMs === 'number' && untilMs > now) {
        active.add(id);
      }
    }
    return active;
  } catch {
    return new Set();
  }
}

export function snoozeJournalReminder(reminderId: string, hours: number = 24): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(REMINDER_SNOOZE_LS_KEY);
    const map: Record<string, number> = raw ? JSON.parse(raw) : {};
    const now = Date.now();
    const cleaned: Record<string, number> = {};
    for (const [k, v] of Object.entries(map || {})) {
      if (typeof v === 'number' && v > now) {
        cleaned[k] = v;
      }
    }
    cleaned[reminderId] = now + hours * 3600 * 1000;
    localStorage.setItem(REMINDER_SNOOZE_LS_KEY, JSON.stringify(cleaned));
  } catch {
    // Ignore
  }
}

const daysBetween = (earlierMs: number, laterMs: number): number => {
  if (!Number.isFinite(earlierMs) || !Number.isFinite(laterMs)) return 0;
  return Math.max(0, Math.round((laterMs - earlierMs) / (86400 * 1000)));
};

const hasKeyword = (text: string, keywords: string[]): boolean => {
  const lower = text.toLowerCase();
  return keywords.some((kw) => lower.includes(kw));
};

const localizeReminderCopy = (
  language: Language,
  kind: 'water_dry_log' | 'water_overdue' | 'fert_growth' | 'fert_flower' | 'fert_due' | 'care_checkup',
  vars: Record<string, string | number>
): { title: string; evidence: string; action: string } => {
  const name = String(vars.name || '');
  const moisture = vars.moisture ?? '';
  const days = vars.days ?? 0;
  const amount = String(vars.amount || '400ml');
  const fert = String(vars.fert || 'NPK / hữu cơ vi sinh');

  if (language === 'en') {
    switch (kind) {
      case 'water_dry_log':
        return {
          title: `Water ${name} based on journal signs`,
          evidence: `Journal on ${vars.date} recorded ${moisture ? `${moisture}% soil moisture` : 'dryness / wilting signs'} (${days}d ago).`,
          action: `Water ${amount} at root zone early morning or late afternoon.`,
        };
      case 'water_overdue':
        return {
          title: `Watering due for ${name}`,
          evidence: `${days} days since last watering; current temp ${vars.temp}°C accelerates evaporation.`,
          action: `Apply ${amount} and log updated soil moisture in journal.`,
        };
      case 'fert_flower':
        return {
          title: `Feed blooming boost for ${name}`,
          evidence: `Journal noted budding/flowering (${vars.date}), ${days}d since last feeding.`,
          action: `Apply balanced P-K organic fertilizer (${fert}) at half strength.`,
        };
      case 'fert_growth':
        return {
          title: `Nutrition boost suggested for ${name}`,
          evidence: `Journal logs show ${vars.reason}; no feeding logged in the past ${days}d.`,
          action: `Top-dress vermicompost or apply ${fert}.`,
        };
      case 'fert_due':
        return {
          title: `Scheduled feeding due for ${name}`,
          evidence: `${days} days elapsed since last fertilizing record (target: every ${vars.freq}d).`,
          action: `Feed ${fert} after light watering.`,
        };
      case 'care_checkup':
        return {
          title: `Follow-up checkup for ${name}`,
          evidence: `Marked "needs care" in journal ${days}d ago (${vars.date}).`,
          action: `Inspect leaves/roots and log recovery progress.`,
        };
    }
  }

  if (language === 'zh') {
    switch (kind) {
      case 'water_dry_log':
        return {
          title: `根据日志提醒给 ${name} 浇水`,
          evidence: `${vars.date} 日志记录${moisture ? `土壤湿度仅 ${moisture}%` : '叶片偏干/轻度萎蔫'}（距今 ${days} 天）。`,
          action: `建议早晚浇灌约 ${amount}。`,
        };
      case 'water_overdue':
        return {
          title: `${name} 已到浇水周期`,
          evidence: `距上次浇水已 ${days} 天，当前气温 ${vars.temp}°C 蒸发较快。`,
          action: `补充 ${amount} 并更新日志湿度记录。`,
        };
      case 'fert_flower':
        return {
          title: `${name} 花芽期营养追肥`,
          evidence: `日志显示进入孕蕾/开花期（${vars.date}），已 ${days} 天未施肥。`,
          action: `建议补充高磷钾有机肥或 ${fert}。`,
        };
      case 'fert_growth':
        return {
          title: `建议为 ${name} 补充养分`,
          evidence: `生长日志显示${vars.reason}，近 ${days} 天无施肥记录。`,
          action: `追施蚯蚓粪或稀释 ${fert}。`,
        };
      case 'fert_due':
        return {
          title: `${name} 定时施肥提醒`,
          evidence: `距上次施肥已过 ${days} 天（建议周期 ${vars.freq} 天）。`,
          action: `浅水湿润后施用 ${fert}。`,
        };
      case 'care_checkup':
        return {
          title: `回访检查 ${name} 恢复情况`,
          evidence: `${days} 天前（${vars.date}）日志标记为“需要照料”。`,
          action: `检查叶片和根部并更新最新生长日志。`,
        };
    }
  }

  if (language === 'km') {
    switch (kind) {
      case 'water_dry_log':
        return {
          title: `ស្រោចទឹក ${name} តាមកំណត់ត្រា`,
          evidence: `កំណត់ត្រាថ្ងៃ ${vars.date} បង្ហាញសញ្ញាស្ងួត${moisture ? ` (${moisture}%)` : ''} កាលពី ${days} ថ្ងៃមុន។`,
          action: `ស្រោចទឹកប្រហែល ${amount} នៅពេលព្រឹក ឬល្ងាច។`,
        };
      case 'water_overdue':
        return {
          title: `ដល់ពេលស្រោចទឹក ${name}`,
          evidence: `បាន ${days} ថ្ងៃចាប់ពីស្រោចចុងក្រោយ (សីតុណ្ហភាព ${vars.temp}°C)។`,
          action: `ស្រោច ${amount} និងកត់ត្រាសំណើមដីថ្មី។`,
        };
      case 'fert_flower':
        return {
          title: `បំប៉នជីដំណាក់កាលចេញផ្កា ${name}`,
          evidence: `កំណត់ត្រាបង្ហាញការចេញពន្លកផ្កា (${vars.date}) អស់ ${days} ថ្ងៃហើយ។`,
          action: `ដាក់ជីសរីរាង្គ ឬ ${fert}។`,
        };
      case 'fert_growth':
        return {
          title: `ណែនាំដាក់ជីបន្ថែមសម្រាប់ ${name}`,
          evidence: `កំណត់ត្រាបង្ហាញ ${vars.reason} ហើយមិនបានដាក់ជី ${days} ថ្ងៃ។`,
          action: `ប្រើ ${fert} កម្រិតស្រាល។`,
        };
      case 'fert_due':
        return {
          title: `ដល់កំណត់ដាក់ជី ${name}`,
          evidence: `បាន ${days} ថ្ងៃចាប់ពីដាក់ជីចុងក្រោយ (រៀងរាល់ ${vars.freq} ថ្ងៃ)។`,
          action: `ដាក់ ${fert} បន្ទាប់ពីស្រោចទឹកស្រាល។`,
        };
      case 'care_checkup':
        return {
          title: `ពិនិត្យតាមដាន ${name} ឡើងវិញ`,
          evidence: `បានកត់ត្រាថា "ត្រូវការថែទាំ" កាលពី ${days} ថ្ងៃមុន។`,
          action: `ពិនិត្យស្លឹក និងកត់ត្រាវឌ្ឍនភាពថ្មី។`,
        };
    }
  }

  if (language === 'ja') {
    switch (kind) {
      case 'water_dry_log':
        return {
          title: `${name} の水やりリマインダー`,
          evidence: `${vars.date} の日誌で${moisture ? `土壌水分 ${moisture}%` : '乾燥・しおれの兆候'}を記録（${days}日前）。`,
          action: `朝夕の涼しい時間帯に ${amount} を与えてください。`,
        };
      case 'water_overdue':
        return {
          title: `${name} の水やり時期です`,
          evidence: `前回の水やりから ${days} 日経過（気温 ${vars.temp}°C）。`,
          action: `${amount} を給水し、日誌を更新してください。`,
        };
      case 'fert_flower':
        return {
          title: `${name} の花芽期追肥`,
          evidence: `日誌でつぼみ・開花を確認（${vars.date}）、最終施肥から ${days} 日経過。`,
          action: `リン酸・カリウム中心の有機肥料（${fert}）を施してください。`,
        };
      case 'fert_growth':
        return {
          title: `${name} への栄養補給を推奨`,
          evidence: `日誌にて${vars.reason}を確認。直近 ${days} 日間施肥がありません。`,
          action: `${fert} を薄めて追肥してください。`,
        };
      case 'fert_due':
        return {
          title: `${name} の定期施肥タイミング`,
          evidence: `前回の施肥から ${days} 日経過（目安: ${vars.freq}日ごと）。`,
          action: `水やり後に ${fert} を与えてください。`,
        };
      case 'care_checkup':
        return {
          title: `${name} の経過観察チェック`,
          evidence: `${days}日前（${vars.date}）に「要注意」として記録されました。`,
          action: `葉色や新芽の状態を確認し、日誌に追記してください。`,
        };
    }
  }

  if (language === 'th') {
    switch (kind) {
      case 'water_dry_log':
        return {
          title: `รดน้ำ ${name} ตามสัญญาณในบันทึก`,
          evidence: `บันทึกวันที่ ${vars.date} ระบุ${moisture ? `ความชื้นดิน ${moisture}%` : 'อาการดินแห้ง / ใบเหี่ยวเล็กน้อย'} (${days} วันที่แล้ว)`,
          action: `รดน้ำประมาณ ${amount} บริเวณโคนต้นช่วงเช้าหรือเย็น`,
        };
      case 'water_overdue':
        return {
          title: `ถึงกำหนดรดน้ำ ${name} แล้ว`,
          evidence: `ผ่านมาแล้ว ${days} วันตั้งแต่รดน้ำครั้งล่าสุด (อุณหภูมิ ${vars.temp}°C ทำให้น้ำระเหยเร็ว)`,
          action: `รดน้ำ ${amount} และอัปเดตค่าความชื้นดินในบันทึก`,
        };
      case 'fert_flower':
        return {
          title: `บำรุงปุ๋ยเร่งดอกให้ ${name}`,
          evidence: `บันทึกวันที่ ${vars.date} พบระยะติดตาดอก/บาน และไม่ได้ใส่ปุ๋ยมา ${days} วันแล้ว`,
          action: `เสริมปุ๋ยอินทรีย์หรือ ${fert} ที่อุดมด้วยฟอสฟอรัสและโพแทสเซียม`,
        };
      case 'fert_growth':
        return {
          title: `แนะนำเสริมธาตุอาหารให้ ${name}`,
          evidence: `บันทึกพบ${vars.reason} และยังไม่มีการใส่ปุ๋ยในรอบ ${days} วันที่ผ่านมา`,
          action: `เติมปุ๋ยมูลไส้เดือนหรือ ${fert} แบบเจือจาง`,
        };
      case 'fert_due':
        return {
          title: `ถึงรอบใส่ปุ๋ยของ ${name}`,
          evidence: `ผ่านไป ${days} วันตั้งแต่ใส่ปุ๋ยครั้งล่าสุด (รอบแนะนำทุก ${vars.freq} วัน)`,
          action: `รดน้ำให้ดินชุ่มเล็กน้อยแล้วใส่ ${fert} รอบทรงพุ่ม`,
        };
      case 'care_checkup':
        return {
          title: `ตรวจติดตามอาการของ ${name}`,
          evidence: `บันทึกวันที่ ${vars.date} (${days} วันที่แล้ว) ทำเครื่องหมายว่า "ต้องดูแลเป็นพิเศษ"`,
          action: `ตรวจใต้ใบ ความชื้นโคนต้น และบันทึกความคืบหน้าใหม่`,
        };
    }
  }

  if (language === 'ms') {
    switch (kind) {
      case 'water_dry_log':
        return {
          title: `Siram ${name} berdasarkan tanda jurnal`,
          evidence: `Jurnal pada ${vars.date} mencatat ${moisture ? `kelembapan tanah hanya ${moisture}%` : 'tanda tanah kering / daun agak layu'} (${days}h lalu).`,
          action: `Siram ${amount} di zon akar pada awal pagi atau lewat petang.`,
        };
      case 'water_overdue':
        return {
          title: `Masa siraman untuk ${name}`,
          evidence: `${days} hari sejak siraman terakhir; suhu ${vars.temp}°C mempercepatkan sejatan.`,
          action: `Beri ${amount} air dan catat kelembapan tanah terkini dalam jurnal.`,
        };
      case 'fert_flower':
        return {
          title: `Baja penggalak bunga untuk ${name}`,
          evidence: `Jurnal mencatat fasa bertunas/berbunga (${vars.date}), ${days}h sejak pembajaan terakhir.`,
          action: `Gunakan baja organik tinggi P-K atau ${fert} pada kadar separuh.`,
        };
      case 'fert_growth':
        return {
          title: `Cadangan tambahan nutrien untuk ${name}`,
          evidence: `Rekod jurnal menunjukkan ${vars.reason}; tiada pembajaan direkod dalam ${days}h lepas.`,
          action: `Tabur baja kompos cacing atau ${fert} cair.`,
        };
      case 'fert_due':
        return {
          title: `Jadual pembajaan untuk ${name}`,
          evidence: `${days} hari berlalu sejak pembajaan terakhir (sasaran: setiap ${vars.freq}h).`,
          action: `Beri ${fert} selepas siraman ringan.`,
        };
      case 'care_checkup':
        return {
          title: `Pemeriksaan susulan untuk ${name}`,
          evidence: `Ditanda "perlu perhatian" dalam jurnal ${days}h lalu (${vars.date}).`,
          action: `Periksa daun/akar dan rekod kemajuan pemulihan.`,
        };
    }
  }

  if (language === 'id') {
    switch (kind) {
      case 'water_dry_log':
        return {
          title: `Siram ${name} sesuai catatan jurnal`,
          evidence: `Jurnal tanggal ${vars.date} mencatat ${moisture ? `kelembapan tanah hanya ${moisture}%` : 'tanda kering / daun mulai layu'} (${days}h lalu).`,
          action: `Siram ${amount} di area akar pada pagi atau sore hari.`,
        };
      case 'water_overdue':
        return {
          title: `Jadwal penyiraman untuk ${name}`,
          evidence: `Sudah ${days} hari sejak siram terakhir; suhu ${vars.temp}°C mempercepat penguapan.`,
          action: `Siram ${amount} dan catat pembaruan kelembapan tanah di jurnal.`,
        };
      case 'fert_flower':
        return {
          title: `Pupuk perangsang bunga untuk ${name}`,
          evidence: `Jurnal mencatat fase kuncup/berbunga (${vars.date}), sudah ${days}h sejak pemupukan terakhir.`,
          action: `Berikan pupuk organik kaya P-K atau ${fert} dosis ringan.`,
        };
      case 'fert_growth':
        return {
          title: `Saran nutrisi tambahan untuk ${name}`,
          evidence: `Catatan jurnal menunjukkan ${vars.reason}; belum ada pemupukan dalam ${days}h terakhir.`,
          action: `Tambahkan pupuk kascing atau ${fert}.`,
        };
      case 'fert_due':
        return {
          title: `Waktunya pemupukan terjadwal untuk ${name}`,
          evidence: `${days} hari sejak pemupukan terakhir (target: setiap ${vars.freq}h).`,
          action: `Berikan ${fert} setelah penyiraman ringan.`,
        };
      case 'care_checkup':
        return {
          title: `Pemeriksaan lanjutan untuk ${name}`,
          evidence: `Ditandai "perlu perawatan" di jurnal ${days}h lalu (${vars.date}).`,
          action: `Periksa bagian bawah daun dan akar lalu catat perkembangannya.`,
        };
    }
  }

  if (language === 'hi') {
    switch (kind) {
      case 'water_dry_log':
        return {
          title: `डायरी संकेतों के अनुसार ${name} को पानी दें`,
          evidence: `${vars.date} की डायरी में ${moisture ? `मिट्टी की नमी केवल ${moisture}%` : 'सूखेपन / मुरझाने के संकेत'} दर्ज हुए (${days} दिन पहले)।`,
          action: `सुबह जल्दी या शाम को जड़ क्षेत्र में ${amount} पानी दें।`,
        };
      case 'water_overdue':
        return {
          title: `${name} की सिंचाई का समय हो गया है`,
          evidence: `पिछली सिंचाई को ${days} दिन हो गए हैं; ${vars.temp}°C तापमान से नमी जल्दी सूख रही है।`,
          action: `${amount} पानी दें और डायरी में नई नमी दर्ज करें।`,
        };
      case 'fert_flower':
        return {
          title: `${name} के लिए फूल बढ़ाने वाला पोषण`,
          evidence: `डायरी में कली/फूल आने का उल्लेख (${vars.date}), पिछली खाद को ${days} दिन हो चुके हैं।`,
          action: `फास्फोरस-पोटाश युक्त जैविक खाद (${fert}) की हल्की खुराक दें।`,
        };
      case 'fert_growth':
        return {
          title: `${name} के लिए अतिरिक्त पोषण की सलाह`,
          evidence: `डायरी में ${vars.reason} दिख रहा है; पिछले ${days} दिनों में खाद नहीं दी गई।`,
          action: `केंचुआ खाद या ${fert} डालें।`,
        };
      case 'fert_due':
        return {
          title: `${name} के लिए नियमित खाद का समय`,
          evidence: `पिछली खाद से ${days} दिन बीत चुके हैं (लक्ष्य: हर ${vars.freq} दिन)।`,
          action: `हल्की सिंचाई के बाद ${fert} दें।`,
        };
      case 'care_checkup':
        return {
          title: `${name} की स्वास्थ्य जांच करें`,
          evidence: `${days} दिन पहले (${vars.date}) डायरी में "देखभाल की आवश्यकता" चिह्नित किया गया था।`,
          action: `पत्तियों और जड़ों की जांच करें और सुधार की स्थिति दर्ज करें।`,
        };
    }
  }

  if (language === 'pt') {
    switch (kind) {
      case 'water_dry_log':
        return {
          title: `Regar ${name} com base nos sinais do diário`,
          evidence: `O diário de ${vars.date} registrou ${moisture ? `umidade do solo em apenas ${moisture}%` : 'sinais de solo seco / murcha'} (há ${days}d).`,
          action: `Aplique ${amount} na zona radicular no início da manhã ou fim da tarde.`,
        };
      case 'water_overdue':
        return {
          title: `Rega pendente para ${name}`,
          evidence: `${days} dias desde a última rega; temperatura de ${vars.temp}°C acelera a evaporação.`,
          action: `Aplique ${amount} e registre a umidade atualizada no diário.`,
        };
      case 'fert_flower':
        return {
          title: `Reforço de floração para ${name}`,
          evidence: `Diário registrou brotação/floração (${vars.date}), há ${days}d sem adubação.`,
          action: `Aplique adubo orgânico rico em P-K (${fert}) em meia dose.`,
        };
      case 'fert_growth':
        return {
          title: `Reforço nutricional sugerido para ${name}`,
          evidence: `Registros mostram ${vars.reason}; nenhuma adubação nos últimos ${days}d.`,
          action: `Cubra com húmus de minhoca ou aplique ${fert}.`,
        };
      case 'fert_due':
        return {
          title: `Adubação programada para ${name}`,
          evidence: `${days} dias desde a última adubação (meta: a cada ${vars.freq}d).`,
          action: `Aplique ${fert} após uma rega leve.`,
        };
      case 'care_checkup':
        return {
          title: `Revisão de acompanhamento para ${name}`,
          evidence: `Marcado como "precisa de cuidados" no diário há ${days}d (${vars.date}).`,
          action: `Inspecione folhas e raízes e registre a recuperação.`,
        };
    }
  }

  // Default Vietnamese ('vi')
  switch (kind) {
    case 'water_dry_log':
      return {
        title: `Tưới nước cho ${name} theo nhật ký`,
        evidence: `Nhật ký ngày ${vars.date} ghi nhận ${moisture ? `độ ẩm đất chỉ ${moisture}%` : 'dấu hiệu đất khô / lá hơi rũ'} (${days} ngày trước).`,
        action: `Tưới bổ sung ${amount} vào sáng sớm hoặc chiều mát.`,
      };
    case 'water_overdue':
      return {
        title: `Đến lịch tưới nước cho ${name}`,
        evidence: `Đã ${days} ngày chưa tưới kể từ mốc gần nhất (nhiệt độ ${vars.temp}°C làm thoát ẩm nhanh).`,
        action: `Tưới đều gốc ${amount} và cập nhật lại độ ẩm đất.`,
      };
    case 'fert_flower':
      return {
        title: `Bón phân thúc hoa / đậu quả cho ${name}`,
        evidence: `Nhật ký ngày ${vars.date} ghi nhận cây đang ra nụ/hoa, đã ${days} ngày chưa bổ sung phân.`,
        action: `Bón ${fert} giàu Lân & Kali giúp dưỡng hoa bền.`,
      };
    case 'fert_growth':
      return {
        title: `Đề xuất bón phân phục hồi cho ${name}`,
        evidence: `Dữ liệu nhật ký cho thấy ${vars.reason} và chưa ghi nhận bón phân trong ${days} ngày qua.`,
        action: `Bổ sung phân hữu cơ vi sinh hoặc ${fert} liều loãng.`,
      };
    case 'fert_due':
      return {
        title: `Đến chu kỳ bón phân cho ${name}`,
        evidence: `Đã ${days} ngày kể từ lần bón gần nhất (chu kỳ ${vars.freq} ngày/lần).`,
        action: `Tưới ẩm nhẹ rồi bón ${fert} quanh mép tán.`,
      };
    case 'care_checkup':
      return {
        title: `Kiểm tra lại sức khỏe cây ${name}`,
        evidence: `Nhật ký ngày ${vars.date} (${days} ngày trước) đánh dấu trạng thái cần chăm sóc.`,
        action: `Quan sát mặt dưới lá, độ ẩm gốc và ghi mốc nhật ký mới.`,
      };
  }
};

export function evaluateJournalSmartReminders(params: {
  entries: GrowthJournalRecord[];
  plants: Plant[];
  weather?: WeatherCondition;
  language?: Language;
  includeSnoozed?: boolean;
}): JournalSmartReminder[] {
  const {
    entries,
    plants,
    weather,
    language = 'vi',
    includeSnoozed = false,
  } = params;

  const nowMs = Date.now();
  const todayIso = new Date().toISOString().slice(0, 10);
  const snoozedIds = includeSnoozed ? new Set<string>() : getSnoozedReminderIds();
  const reminders: JournalSmartReminder[] = [];

  const entriesByPlant = new Map<string, GrowthJournalRecord[]>();
  for (const entry of entries) {
    const key = entry.plantId || entry.plantName;
    const list = entriesByPlant.get(key) || [];
    list.push(entry);
    entriesByPlant.set(key, list);
  }

  for (const plant of plants) {
    const plantEntries = [
      ...(entriesByPlant.get(plant.id) || []),
      ...((entriesByPlant.get(plant.name) || []).filter(
        (e) => e.plantId !== plant.id
      )),
    ].sort((a, b) => b.entryDate.localeCompare(a.entryDate));

    const latestEntry = plantEntries[0];
    const minMoisture = plant.minMoistureThreshold ?? 45;
    const waterFreq = Math.max(1, plant.wateringFrequencyDays || 2);
    const fertFreq = Math.max(3, plant.fertilizingFrequencyDays || 14);
    const currentTemp = Math.round(weather?.temp ?? 29);
    const isHeavyRain = (weather?.rainfallMm ?? 0) >= 12 && plant.category !== 'indoor';

    // 1. WATERING REMINDER FROM JOURNAL + PLANT SCHEDULE
    const lastWateredMs = Date.parse(plant.lastWatered);
    const daysSinceWatered = Number.isFinite(lastWateredMs)
      ? daysBetween(lastWateredMs, nowMs)
      : waterFreq;

    const latestEntryMs = latestEntry
      ? Date.parse(`${latestEntry.entryDate}T12:00:00`)
      : NaN;
    const entryNewerThanWater =
      Boolean(latestEntry) &&
      (!Number.isFinite(lastWateredMs) || latestEntryMs >= lastWateredMs - 12 * 3600 * 1000);

    const latestText = latestEntry
      ? `${latestEntry.notes} ${latestEntry.observations || ''} ${(latestEntry.tags || []).join(' ')}`
      : '';
    const journalLoggedLowMoisture =
      Boolean(latestEntry) &&
      typeof latestEntry.soilMoisturePercent === 'number' &&
      latestEntry.soilMoisturePercent <= minMoisture + 4;
    const journalMentionedDryness =
      Boolean(latestEntry) && hasKeyword(latestText, DRYNESS_KEYWORDS);

    if (!isHeavyRain) {
      if (latestEntry && entryNewerThanWater && (journalLoggedLowMoisture || journalMentionedDryness)) {
        const remId = `jr-water-${plant.id}`;
        if (!snoozedIds.has(remId)) {
          const copy = localizeReminderCopy(language, 'water_dry_log', {
            name: plant.name,
            date: latestEntry.entryDate,
            moisture: latestEntry.soilMoisturePercent ?? plant.soilMoisturePercent ?? '',
            days: daysBetween(latestEntryMs, nowMs),
            amount: plant.recommendedWaterAmount || '500ml',
          });
          reminders.push({
            id: remId,
            plantId: plant.id,
            plantName: plant.name,
            type: 'water',
            urgency:
              (latestEntry.soilMoisturePercent ?? 50) <= minMoisture ? 'urgent' : 'due',
            title: copy.title,
            evidenceText: copy.evidence,
            recommendedAction: copy.action,
            triggerDateIso: todayIso,
            sourceEntryId: latestEntry.id,
          });
        }
      } else if (
        daysSinceWatered >= waterFreq ||
        (plant.soilMoisturePercent ?? 60) <= minMoisture
      ) {
        const remId = `jr-water-${plant.id}`;
        if (!snoozedIds.has(remId)) {
          const copy = localizeReminderCopy(language, 'water_overdue', {
            name: plant.name,
            days: daysSinceWatered,
            temp: currentTemp,
            amount: plant.recommendedWaterAmount || '500ml',
          });
          reminders.push({
            id: remId,
            plantId: plant.id,
            plantName: plant.name,
            type: 'water',
            urgency:
              daysSinceWatered > waterFreq || currentTemp >= 33 ? 'urgent' : 'due',
            title: copy.title,
            evidenceText: copy.evidence,
            recommendedAction: copy.action,
            triggerDateIso: todayIso,
            sourceEntryId: latestEntry?.id,
          });
        }
      }
    }

    // 2. FERTILIZING REMINDER FROM JOURNAL GROWTH + TAGS + CYCLE
    const lastFertEntry = plantEntries.find((e) => {
      const combined = `${e.notes} ${e.observations || ''} ${(e.tags || []).join(' ')}`;
      return hasKeyword(combined, FERTILIZE_TAG_KEYWORDS);
    });
    const lastFertFromPlantMs = plant.lastFertilized ? Date.parse(plant.lastFertilized) : NaN;
    const lastFertFromJournalMs = lastFertEntry
      ? Date.parse(`${lastFertEntry.entryDate}T12:00:00`)
      : NaN;
    const latestFertMs = Math.max(
      Number.isFinite(lastFertFromPlantMs) ? lastFertFromPlantMs : 0,
      Number.isFinite(lastFertFromJournalMs) ? lastFertFromJournalMs : 0
    );
    const daysSinceFert =
      latestFertMs > 0 ? daysBetween(latestFertMs, nowMs) : fertFreq + 2;

    const withHeight = plantEntries
      .filter((e) => typeof e.heightCm === 'number')
      .sort((a, b) => a.entryDate.localeCompare(b.entryDate));
    const stagnantHeight =
      withHeight.length >= 2 &&
      daysBetween(
        Date.parse(`${withHeight[0].entryDate}T12:00:00`),
        Date.parse(`${withHeight[withHeight.length - 1].entryDate}T12:00:00`)
      ) >= 6 &&
      (withHeight[withHeight.length - 1].heightCm ?? 0) - (withHeight[0].heightCm ?? 0) <= 0.6;

    const hasDeficiencyNote =
      Boolean(latestEntry) && hasKeyword(latestText, NUTRIENT_DEFICIENCY_KEYWORDS);
    const isFloweringPhase =
      Boolean(latestEntry) &&
      (latestEntry.vitalityStatus === 'flowering' ||
        hasKeyword(latestText, FLOWERING_KEYWORDS));

    if (daysSinceFert >= Math.max(5, Math.floor(fertFreq * 0.65))) {
      const remId = `jr-fert-${plant.id}`;
      if (!snoozedIds.has(remId)) {
        if (isFloweringPhase && latestEntry) {
          const copy = localizeReminderCopy(language, 'fert_flower', {
            name: plant.name,
            date: latestEntry.entryDate,
            days: daysSinceFert,
            fert: plant.recommendedFertilizer || 'NPK 6-30-30 / Phân hữu cơ',
          });
          reminders.push({
            id: remId,
            plantId: plant.id,
            plantName: plant.name,
            type: 'fertilize',
            urgency: 'due',
            title: copy.title,
            evidenceText: copy.evidence,
            recommendedAction: copy.action,
            triggerDateIso: todayIso,
            sourceEntryId: latestEntry.id,
          });
        } else if (stagnantHeight || hasDeficiencyNote || latestEntry?.vitalityStatus === 'needs_care') {
          const reasonText =
            language === 'vi'
              ? hasDeficiencyNote
                ? 'dấu hiệu vàng lá / suy dinh dưỡng'
                : 'chiều cao chững lại qua các mốc đo'
              : language === 'th'
              ? hasDeficiencyNote
                ? 'สัญญาณใบเหลือง / ขาดธาตุอาหาร'
                : 'ความสูงคงที่ตลอดช่วงที่วัด'
              : language === 'ms'
              ? hasDeficiencyNote
                ? 'daun menguning / kurang nutrien'
                : 'pertumbuhan tinggi mendatar'
              : language === 'id'
              ? hasDeficiencyNote
                ? 'daun menguning / kurang nutrisi'
                : 'pertumbuhan tinggi melambat'
              : language === 'hi'
              ? hasDeficiencyNote
                ? 'पत्तियों का पीला पड़ना / पोषण की कमी'
                : 'ऊंचाई में धीमी वृद्धि'
              : language === 'pt'
              ? hasDeficiencyNote
                ? 'amarelamento foliar ou baixo vigor'
                : 'crescimento em altura estagnado'
              : hasDeficiencyNote
              ? 'leaf yellowing or low vigor notes'
              : 'flat height progression';
          const copy = localizeReminderCopy(language, 'fert_growth', {
            name: plant.name,
            reason: reasonText,
            days: daysSinceFert,
            fert: plant.recommendedFertilizer || 'Phân trùn quế / NPK 20-20-20',
          });
          reminders.push({
            id: remId,
            plantId: plant.id,
            plantName: plant.name,
            type: 'fertilize',
            urgency: hasDeficiencyNote ? 'urgent' : 'suggested',
            title: copy.title,
            evidenceText: copy.evidence,
            recommendedAction: copy.action,
            triggerDateIso: todayIso,
            sourceEntryId: latestEntry?.id,
          });
        } else if (daysSinceFert >= fertFreq) {
          const copy = localizeReminderCopy(language, 'fert_due', {
            name: plant.name,
            days: daysSinceFert,
            freq: fertFreq,
            fert: plant.recommendedFertilizer || 'Phân hữu cơ vi sinh',
          });
          reminders.push({
            id: remId,
            plantId: plant.id,
            plantName: plant.name,
            type: 'fertilize',
            urgency: 'due',
            title: copy.title,
            evidenceText: copy.evidence,
            recommendedAction: copy.action,
            triggerDateIso: todayIso,
            sourceEntryId: latestEntry?.id,
          });
        }
      }
    }

    // 3. RECOVERY CHECKUP REMINDER IF JOURNAL RECORDED "NEEDS CARE"
    if (
      latestEntry &&
      latestEntry.vitalityStatus === 'needs_care' &&
      daysBetween(latestEntryMs, nowMs) >= 2
    ) {
      const remId = `jr-check-${plant.id}`;
      if (!snoozedIds.has(remId)) {
        const copy = localizeReminderCopy(language, 'care_checkup', {
          name: plant.name,
          date: latestEntry.entryDate,
          days: daysBetween(latestEntryMs, nowMs),
        });
        reminders.push({
          id: remId,
          plantId: plant.id,
          plantName: plant.name,
          type: 'care_checkup',
          urgency: 'suggested',
          title: copy.title,
          evidenceText: copy.evidence,
          recommendedAction: copy.action,
          triggerDateIso: todayIso,
          sourceEntryId: latestEntry.id,
        });
      }
    }
  }

  const urgencyRank: Record<JournalReminderUrgency, number> = {
    urgent: 0,
    due: 1,
    suggested: 2,
  };

  return reminders.sort((a, b) => urgencyRank[a.urgency] - urgencyRank[b.urgency]);
}
