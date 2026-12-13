import { DiseaseEncyclopediaItem, Language, Plant } from '../types';
import { findOfflineAgriculturalAnswer } from './offlineChatKnowledge';
import { detectVoiceNavigationIntent } from '../hooks/useHybridSpeechToText';

export type VoiceCommandIntentType =
  | 'WATER_PLANT'
  | 'FERTILIZE_PLANT'
  | 'UPDATE_MOISTURE'
  | 'CHECK_WATERING_DUE'
  | 'LOOKUP_DISEASE'
  | 'READ_PLANT_GUIDE'
  | 'TTS_CONTROL'
  | 'NAVIGATE'
  | 'OFFLINE_QA';

export type TtsControlAction = 'stop' | 'repeat' | 'slower' | 'faster';

export interface VoiceCommandResolution {
  intent: VoiceCommandIntentType;
  headline: string;
  spokenReply: string;
  matchedPlant?: Plant;
  matchedDisease?: DiseaseEncyclopediaItem;
  moistureValue?: number;
  ttsAction?: TtsControlAction;
  targetTab?: string;
  shouldOpenChatbot?: boolean;
  originalTranscript: string;
}

function normalizeDialects(text: string): string {
  return text
    .toLowerCase()
    .replace(/\bbông\b/g, 'hoa')
    .replace(/\btrái\b/g, 'quả')
    .replace(/\bxì mủ\b/g, 'nấm thối thân xì mủ')
    .replace(/\bchết ẻo\b/g, 'héo rũ lở cổ rễ')
    .replace(/\bnhện\b/g, 'nhện đỏ')
    .trim();
}

function findMatchingPlant(normalizedQuery: string, plants: Plant[]): Plant | undefined {
  if (!plants.length) return undefined;

  let bestPlant: Plant | undefined;
  let bestScore = 0;

  for (const p of plants) {
    const nameLower = p.name.toLowerCase();
    const speciesLower = (p.scientificName || '').toLowerCase();
    let score = 0;

    if (normalizedQuery.includes(nameLower)) score += 100;
    if (speciesLower && normalizedQuery.includes(speciesLower)) score += 80;

    const tokens = nameLower
      .split(/\s+/)
      .filter(tok => tok.length >= 2 && !['cây', 'rau', 'hoa', 'quả', 'the'].includes(tok));

    for (const tok of tokens) {
      if (normalizedQuery.includes(tok)) {
        score += 25 + tok.length;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestPlant = p;
    }
  }

  return bestScore >= 25 ? bestPlant : undefined;
}

function findMatchingDisease(
  normalizedQuery: string,
  diseases: DiseaseEncyclopediaItem[]
): DiseaseEncyclopediaItem | undefined {
  if (!diseases.length) return undefined;

  let bestDisease: DiseaseEncyclopediaItem | undefined;
  let bestScore = 0;

  const queryWords = normalizedQuery
    .replace(/tra cứu|tìm|hỏi|bệnh|cách trị|xử lý|cây bị|lá bị|là gì/g, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 2);

  for (const d of diseases) {
    let score = 0;
    const dName = d.diseaseName.toLowerCase();
    const dCrop = d.cropType.toLowerCase();
    const dSymptoms = d.symptoms.join(' ').toLowerCase();

    if (normalizedQuery.includes(dName)) score += 100;
    for (const word of queryWords) {
      if (dName.includes(word)) score += 22;
      if (dCrop.includes(word)) score += 14;
      if (dSymptoms.includes(word)) score += 16;
    }

    if (score > bestScore) {
      bestScore = score;
      bestDisease = d;
    }
  }

  return bestScore >= 20 ? bestDisease : undefined;
}

export function getPlantsNeedingWater(plants: Plant[]): Plant[] {
  return plants.filter(p => {
    const elapsedHours = (Date.now() - new Date(p.lastWatered).getTime()) / (1000 * 3600);
    const overdue = elapsedHours >= p.wateringFrequencyDays * 24;
    const lowMoisture =
      typeof p.soilMoisturePercent === 'number' &&
      p.soilMoisturePercent < (p.minMoistureThreshold ?? 45);
    return overdue || lowMoisture;
  });
}

export function parseHandsFreeVoiceCommand(params: {
  transcript: string;
  plants: Plant[];
  diseases: DiseaseEncyclopediaItem[];
  language: Language;
}): VoiceCommandResolution {
  const { transcript, plants, diseases, language } = params;
  const normalized = normalizeDialects(transcript);

  // 1. TTS playback voice controls
  if (/^(dừng|ngừng|tắt|im|stop|pause)(\s+(đọc|loa|nói))?$/i.test(normalized)) {
    return {
      intent: 'TTS_CONTROL',
      ttsAction: 'stop',
      headline: language !== 'vi' ? 'Stopped audio playback' : 'Đã dừng đọc hướng dẫn',
      spokenReply: '',
      originalTranscript: transcript,
    };
  }
  if (/(đọc lại|nghe lại|nhắc lại|repeat)/i.test(normalized)) {
    return {
      intent: 'TTS_CONTROL',
      ttsAction: 'repeat',
      headline: language !== 'vi' ? 'Repeating guidance' : 'Đang đọc lại hướng dẫn trước đó',
      spokenReply: '',
      originalTranscript: transcript,
    };
  }
  if (/(đọc chậm|chậm lại|nói chậm|slower)/i.test(normalized)) {
    return {
      intent: 'TTS_CONTROL',
      ttsAction: 'slower',
      headline: language !== 'vi' ? 'Voice speed: 0.8x' : 'Đã chỉnh tốc độ đọc chậm 0.8x',
      spokenReply:
        language !== 'vi'
          ? 'Speech speed set to slower pace.'
          : 'Tôi đã giảm tốc độ đọc chậm lại để bạn dễ nghe ngoài vườn.',
      originalTranscript: transcript,
    };
  }
  if (/(đọc nhanh|nhanh hơn|faster)/i.test(normalized)) {
    return {
      intent: 'TTS_CONTROL',
      ttsAction: 'faster',
      headline: language !== 'vi' ? 'Voice speed: 1.2x' : 'Đã chỉnh tốc độ đọc nhanh 1.2x',
      spokenReply:
        language !== 'vi'
          ? 'Speech speed set to faster pace.'
          : 'Tôi đã tăng tốc độ đọc nhanh hơn.',
      originalTranscript: transcript,
    };
  }

  // 2. Query which plants need water today
  if (
    /(cây nào|những cây nào|danh sách cây).*(cần tưới|thiếu nước|thiếu ẩm|khát)/i.test(normalized) ||
    /(kiểm tra|xem)\s+(lịch tưới|cây cần tưới|độ ẩm vườn)/i.test(normalized) ||
    /which plants need water/i.test(normalized)
  ) {
    const due = getPlantsNeedingWater(plants);
    if (due.length === 0) {
      return {
        intent: 'CHECK_WATERING_DUE',
        headline: 'Tất cả cây trong vườn đều đủ ẩm',
        spokenReply:
          'Hiện tại toàn bộ cây trong vườn đều đang đủ độ ẩm, chưa có cây nào đến hạn tưới khẩn cấp.',
        originalTranscript: transcript,
      };
    }
    const listText = due
      .slice(0, 4)
      .map(
        p =>
          `${p.name} tại ${p.location} (độ ẩm ${p.soilMoisturePercent ?? 45}%, tưới ${p.recommendedWaterAmount || '500 ml'})`
      )
      .join('; ');
    return {
      intent: 'CHECK_WATERING_DUE',
      headline: `Có ${due.length} cây đang cần tưới nước`,
      spokenReply: `Hôm nay có ${due.length} cây cần tưới trước: ${listText}. Bạn có thể nói "Đã tưới cây" kèm tên cây để tôi ghi nhật ký ngay.`,
      matchedPlant: due[0],
      originalTranscript: transcript,
    };
  }

  const matchedPlant = findMatchingPlant(normalized, plants);

  // 3. Soil moisture update command
  const moistureMatch = normalized.match(/(?:độ ẩm|ẩm đất|cập nhật ẩm)[^0-9]{0,20}(\d{1,3})\s*(?:%|phần trăm)?/i);
  if (moistureMatch && matchedPlant) {
    const val = Math.max(0, Math.min(100, parseInt(moistureMatch[1], 10)));
    return {
      intent: 'UPDATE_MOISTURE',
      matchedPlant,
      moistureValue: val,
      headline: `Cập nhật độ ẩm ${matchedPlant.name}: ${val}%`,
      spokenReply: `Đã ghi nhận độ ẩm đất của cây ${matchedPlant.name} là ${val} phần trăm và lưu vào bộ nhớ ngoại tuyến.`,
      originalTranscript: transcript,
    };
  }

  // 4. Water plant care command
  if (
    /^(đã\s+)?tưới(\s+nước|\s+cây)?/i.test(normalized) ||
    /(ghi nhận|đánh dấu)\s+(đã\s+)?tưới/i.test(normalized) ||
    /watered\s+/i.test(normalized)
  ) {
    const due = getPlantsNeedingWater(plants);
    const target = matchedPlant || due[0] || plants[0];
    if (target) {
      return {
        intent: 'WATER_PLANT',
        matchedPlant: target,
        headline: `Đã ghi nhận tưới nước: ${target.name}`,
        spokenReply: `Đã đánh dấu tưới ${target.recommendedWaterAmount || '500 ml'} cho cây ${target.name}. Độ ẩm đã cập nhật và sẵn sàng đồng bộ đám mây.`,
        originalTranscript: transcript,
      };
    }
  }

  // 5. Fertilize plant care command
  if (
    /(đã\s+)?bón\s*(phân|hữu cơ|vi sinh|trùn quế)?/i.test(normalized) ||
    /fertilized?\s+/i.test(normalized)
  ) {
    const target = matchedPlant || plants[0];
    if (target) {
      return {
        intent: 'FERTILIZE_PLANT',
        matchedPlant: target,
        headline: `Đã ghi nhận bón phân: ${target.name}`,
        spokenReply: `Đã lưu nhật ký bón phân hữu cơ cho cây ${target.name} tại ${target.location}.`,
        originalTranscript: transcript,
      };
    }
  }

  // 6. Read plant care guide hands-free
  if (
    /(đọc|nghe|hướng dẫn|cách chăm sóc|chăm sóc cây|lịch chăm)/i.test(normalized) &&
    !/bệnh|trị|sâu|rệp|nấm|vàng lá|xì mủ/.test(normalized)
  ) {
    const target = matchedPlant || plants[0];
    if (target) {
      const sunlightText =
        target.sunlight === 'full_sun'
          ? 'nắng trực tiếp nhiều giờ mỗi ngày'
          : target.sunlight === 'shade'
          ? 'bóng râm mát'
          : target.sunlight === 'indirect'
          ? 'ánh sáng gián tiếp trong nhà'
          : 'ánh sáng tán xạ buổi sáng';
      const spoken = [
        `Hướng dẫn chăm sóc cây ${target.name} (${target.scientificName}) tại ${target.location || 'vườn nhà'}.`,
        `Nhu cầu tưới: mỗi ${target.wateringFrequencyDays} ngày một lần, lượng ${target.recommendedWaterAmount || '500 ml'}. Độ ẩm đất hiện tại ${target.soilMoisturePercent ?? 60} phần trăm.`,
        `Ánh sáng phù hợp: ${sunlightText}. Giá thể trồng: ${target.soilType || 'đất tơi xốp thoát nước tốt'}.`,
        target.notes ? `Ghi chú vườn: ${target.notes}.` : '',
      ]
        .filter(Boolean)
        .join(' ');

      return {
        intent: 'READ_PLANT_GUIDE',
        matchedPlant: target,
        headline: `Đang đọc hướng dẫn chăm sóc: ${target.name}`,
        spokenReply: spoken,
        originalTranscript: transcript,
      };
    }
  }

  // 7. Disease encyclopedia voice lookup (works offline from cached encyclopedia!)
  const matchedDisease = findMatchingDisease(normalized, diseases);
  if (
    matchedDisease &&
    (/(tra cứu|bệnh|trị|chữa|bị|dấu hiệu|triệu chứng|vàng|nấm|rệp|thối|héo|mủ|đốm)/i.test(normalized) ||
      !detectVoiceNavigationIntent(normalized))
  ) {
    const symptomsBrief = matchedDisease.symptoms.slice(0, 2).join('; ');
    const organicStep1 = matchedDisease.organicSolution[0] || '';
    const organicStep2 = matchedDisease.organicSolution[1] || '';
    const spoken = [
      `Kết quả tra cứu bệnh ${matchedDisease.diseaseName}, thường gặp trên ${matchedDisease.cropType}, tác nhân do ${matchedDisease.pathogenType}.`,
      `Triệu chứng chính: ${symptomsBrief}.`,
      organicStep1 ? `Cách xử lý sinh học bước một: ${organicStep1}.` : '',
      organicStep2 ? `Bước hai: ${organicStep2}.` : '',
      matchedDisease.prevention[0] ? `Phòng ngừa: ${matchedDisease.prevention[0]}.` : '',
    ]
      .filter(Boolean)
      .join(' ');

    return {
      intent: 'LOOKUP_DISEASE',
      matchedDisease,
      headline: `Bệnh: ${matchedDisease.diseaseName} (${matchedDisease.cropType})`,
      spokenReply: spoken,
      originalTranscript: transcript,
    };
  }

  // 8. Navigation commands
  const navIntent = detectVoiceNavigationIntent(transcript);
  if (navIntent) {
    return {
      intent: 'NAVIGATE',
      targetTab: navIntent.tab,
      headline: `Chuyển tới: ${navIntent.label}`,
      spokenReply: `Đang mở màn hình ${navIntent.label}.`,
      originalTranscript: transcript,
    };
  }

  // 9. Fallback offline/expert Q&A knowledge
  const offlineAnswer = findOfflineAgriculturalAnswer(transcript, language);
  const cleanSummary = offlineAnswer.replace(/[*#_`]/g, '').slice(0, 420);
  return {
    intent: 'OFFLINE_QA',
    headline: 'Tư vấn kỹ thuật nông học tức thì',
    spokenReply: cleanSummary,
    shouldOpenChatbot: true,
    originalTranscript: transcript,
  };
}

/**
 * Emits a subtle non-intrusive audio chime via Web Audio API so farmers working
 * in the field without looking at the screen know when listening starts or succeeds.
 */
export function playVoiceChime(kind: 'listen' | 'success' | 'error'): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    if (kind === 'listen') {
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);
    } else if (kind === 'success') {
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.16);
    } else {
      osc.frequency.setValueAtTime(360, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.18);
    }

    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.start(now);
    osc.stop(now + 0.23);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 300);
  } catch {
    // AudioContext blocked or unsupported
  }
}
