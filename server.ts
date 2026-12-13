import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  createCarePlan,
  getUserCarePlans,
  getUserCareTasks,
  completeCareTask,
  updateCarePlan,
  deleteCarePlan,
} from './src/db/carePlans.ts';
import { getOrCreateUser } from './src/db/users.ts';
import * as webpush from 'web-push';
import { AuthRequest, requireAuth, resolveCareScope } from './src/middleware/auth.ts';
import {
  applySecurityHeaders,
  createRateLimiter,
  decryptSensitiveValue,
  encryptSensitiveValue,
  generateBase32Secret,
  generateRecoveryCodes,
  isPersistentMasterKeyConfigured,
  issueStepUpToken,
  maskIpHint,
  verifyAndConsumeRecoveryCode,
  verifyStepUpToken,
  verifyTotpCode,
} from './src/lib/serverSecurity.ts';
import {
  activateTotp,
  appendSecurityAuditLog,
  disableTotp,
  eraseAllUserCloudSqlData,
  getOrCreateSecurityProfile,
  getSecurityAuditLogs,
  savePendingTotpSecret,
  updateLastUsedTotpStep,
  updateRecoveryCodeHashes,
  updateSecurityPreferences,
} from './src/db/security.ts';

dotenv.config();

// Initialize Web Push (VAPID) for Workbox Service Worker Push Notifications
const vapidPublicKey = process.env.VAPID_PUBLIC_KEY?.trim();
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY?.trim();
const vapidKeys =
  vapidPublicKey && vapidPrivateKey
    ? { publicKey: vapidPublicKey, privateKey: vapidPrivateKey }
    : webpush.generateVAPIDKeys();

const vapidSubject = process.env.VAPID_SUBJECT?.trim() || 'mailto:support@nongtroxanh.ai';
webpush.setVapidDetails(vapidSubject, vapidKeys.publicKey, vapidKeys.privateKey);

interface StoredPushRecord {
  subscription: webpush.PushSubscription;
  weatherConfig?: {
    enabled: boolean;
    city: string;
    lat: number;
    lng: number;
    thresholds: Record<string, number>;
  };
  wateringSchedule?: {
    enabled: boolean;
    time: string;
    lastTriggeredDate: string | null;
    duePlants: Array<{ id: string; name: string }>;
    pendingTasks: Array<{ id: number; title: string; plantName?: string; scheduledDate: string }>;
  };
  updatedAt: string;
}

const pushSubscriptions = new Map<string, StoredPushRecord>();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(applySecurityHeaders);
app.use(express.json({ limit: '30mb' }));
app.use(express.urlencoded({ extended: true, limit: '30mb' }));

const aiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 45,
  keyPrefix: 'ai',
  message: 'Hệ thống AI đang nhận quá nhiều yêu cầu từ thiết bị này. Vui lòng chờ vài giây.',
});

const otpRateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  maxRequests: 10,
  keyPrefix: 'otp',
  message: 'Quá nhiều lần thử mã xác thực 2FA. Vui lòng đợi 5 phút rồi thử lại.',
});

const pushRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 30,
  keyPrefix: 'push',
});

app.use('/api/gemini', aiRateLimiter);
app.use('/api/experts/consult', aiRateLimiter);
app.use('/api/care-plans/generate-recommendation', aiRateLimiter);

// Initialize GoogleGenAI SDK
const apiKey = process.env.GEMINI_API_KEY || '';
const ai = new GoogleGenAI({
  apiKey: apiKey,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const extractGeminiErrorStatus = (error: any): number => {
  if (typeof error?.status === 'number') return error.status;
  const msg = String(error?.message || '');
  if (msg.includes('503') || msg.includes('UNAVAILABLE')) return 503;
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) return 429;
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED')) return 403;
  if (msg.includes('400') || msg.includes('API_KEY_INVALID')) return 400;
  if (msg.includes('404') || msg.includes('NOT_FOUND')) return 404;
  return 500;
};

const isTransientGeminiError = (error: any): boolean => {
  const status = extractGeminiErrorStatus(error);
  const msg = String(error?.message || '').toUpperCase();
  return (
    status === 503 ||
    status === 429 ||
    status === 500 ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('HIGH DEMAND') ||
    msg.includes('DEADLINE_EXCEEDED') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT')
  );
};

async function generateContentWithRetry(params: {
  contents: any;
  config?: any;
  primaryModel?: string;
  fallbackModel?: string;
}) {
  if (!apiKey) {
    const missingKeyErr: any = new Error('GEMINI_API_KEY chưa được cấu hình trên máy chủ.');
    missingKeyErr.status = 400;
    throw missingKeyErr;
  }

  const primaryModel = params.primaryModel || 'gemini-4-hydrogen';
  const fallbackModel = params.fallbackModel || 'gemini-3.5-flash-lite';
  const modelsToTry = [primaryModel, fallbackModel];
  let lastError: any = null;

  for (const model of modelsToTry) {
    const maxAttempts = model === primaryModel ? 2 : 2;
    const effectiveConfig =
      model === 'gemini-4-hydrogen' && !params.config?.thinkingConfig
        ? {
            ...(params.config || {}),
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          }
        : params.config;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await ai.models.generateContent({
          model,
          contents: params.contents,
          config: effectiveConfig,
        });
      } catch (err: any) {
        lastError = err;
        if (!isTransientGeminiError(err)) {
          throw err;
        }
        if (attempt < maxAttempts) {
          await sleep(700 * attempt + Math.floor(Math.random() * 250));
        }
      }
    }
  }

  throw lastError;
}

function parseGeminiJsonResponse<T = any>(rawText: string | undefined): T {
  const trimmed = (rawText || '{}').trim();
  const stripped = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(stripped || '{}') as T;
}

const SYSTEM_INSTRUCTION_EXPERT = `Bạn là Bác Sĩ Cây Trồng & Kỹ Sư Nông Nghiệp Cấp Cao (Dr. Green / Nông Trợ Xanh AI).
Bạn có hơn 20 năm kinh nghiệm trong lĩnh vực làm vườn đô thị, hoa kiểng, cây ăn trái, lúa nước và nông nghiệp hữu cơ sạch tại Việt Nam và Đông Nam Á.
Tính cách: Ân cần, thực tế, dễ hiểu, hướng dẫn từng bước rõ ràng cho bà con nông dân và người yêu cây.
Luôn ưu tiên các giải pháp sinh học, hữu cơ an toàn (phân chuồng ủ hoai, trichoderma, dầu neem, gừng tỏi ớt, vi sinh bản địa IMO) trước khi đề xuất thuốc bảo vệ thực vật cần thiết.
Hỗ trợ trả lời tự nhiên bằng Tiếng Việt (vi), English (en), 中文简体 (zh), ភាសាខ្មែរ (km), 日本語 (ja), ภาษาไทย (th), Bahasa Melayu (ms), Bahasa Indonesia (id), हिन्दी (hi), và Português do Brasil (pt).`;

const CHAT_LANGUAGE_LABELS: Record<string, string> = {
  vi: 'Tiếng Việt (Vietnamese)',
  en: 'English',
  zh: 'Simplified Chinese (简体中文)',
  km: 'Khmer (ភាសាខ្មែរ)',
  ja: 'Japanese (日本語)',
  th: 'Thai (ภาษาไทย)',
  ms: 'Malay (Bahasa Melayu)',
  id: 'Indonesian (Bahasa Indonesia)',
  hi: 'Hindi (हिन्दी)',
  pt: 'Brazilian Portuguese (Português do Brasil)',
};

// 1. Multi-turn Chat endpoint (supports gardenContext & scenario awareness)
app.post('/api/gemini/chat', async (req, res) => {
  try {
    const { messages, userMessage, language = 'vi', gardenContext, activeScenario } = req.body;
    if (!userMessage && (!messages || messages.length === 0)) {
      return res.status(400).json({ error: 'Nội dung tin nhắn không được để trống.' });
    }

    // Build contents array for multi-turn conversation
    const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];

    if (Array.isArray(messages)) {
      for (const msg of messages) {
        if (msg.role === 'user' || msg.role === 'model') {
          contents.push({
            role: msg.role,
            parts: [{ text: msg.text || msg.content || '' }],
          });
        }
      }
    }

    if (userMessage) {
      contents.push({
        role: 'user',
        parts: [{ text: userMessage }],
      });
    }

    const contextLines: string[] = [];
    if (gardenContext && typeof gardenContext === 'object') {
      if (gardenContext.location) {
        contextLines.push(`Khu vực vườn: ${String(gardenContext.location).slice(0, 120)}`);
      }
      if (gardenContext.weather) {
        const w = gardenContext.weather;
        contextLines.push(
          `Thời tiết hiện tại: ${w.temp ?? '--'}°C, ẩm không khí ${w.humidity ?? '--'}%, tình trạng ${w.condition || 'ổn định'}`
        );
      }
      if (Array.isArray(gardenContext.plants) && gardenContext.plants.length > 0) {
        const plantSummary = gardenContext.plants
          .slice(0, 10)
          .map(
            (p: any) =>
              `${p.name} (độ ẩm đất ${p.moisture ?? '--'}%, sức khỏe ${p.healthScore ?? '--'}/100, chu kỳ tưới ${p.wateringDays ?? '--'} ngày)`
          )
          .join('; ');
        contextLines.push(`Cây trồng trong vườn: ${plantSummary}`);
      }
    }

    const scenarioPrompt = activeScenario
      ? `\nKịch bản hỗ trợ đang chọn: ${String(activeScenario).slice(0, 160)}.`
      : '';
    const gardenBlock =
      contextLines.length > 0
        ? `\nDữ liệu thực tế từ vườn của người dùng:\n- ${contextLines.join('\n- ')}\nHãy đối chiếu trực tiếp dữ liệu này nếu câu hỏi liên quan đến vườn, tưới nước, sâu bệnh hoặc thời tiết.`
        : '';

    const targetLangLabel = CHAT_LANGUAGE_LABELS[String(language)] || CHAT_LANGUAGE_LABELS.vi;
    const response = await generateContentWithRetry({
      contents,
      config: {
        systemInstruction: `${SYSTEM_INSTRUCTION_EXPERT}${scenarioPrompt}${gardenBlock}\nTrả lời súc tích, dễ đọc thành tiếng (không dùng bảng phức tạp).\nHãy trả lời câu hỏi này bằng ngôn ngữ: ${targetLangLabel}.`,
      },
    });

    const reply = response.text || 'Xin lỗi, tôi chưa thể trả lời câu hỏi này lúc này. Vui lòng thử lại!';
    return res.json({ reply });
  } catch (error: any) {
    console.error('Error in /api/gemini/chat:', error);
    const statusCode = extractGeminiErrorStatus(error);
    return res.status(statusCode).json({
      error: 'Không thể kết nối đến AI nông nghiệp.',
      fallbackReply: 'Bác sĩ cây trồng lưu ý: Hãy kiểm tra độ ẩm của đất trước khi tưới, đảm bảo chậu thoát nước tốt và cách ly cây bệnh để tránh lây lan sang các cây khỏe mạnh.',
      details: error?.message,
    });
  }
});

// 1B. Hybrid Speech-to-Text Audio Transcription endpoint (gemini-3.5-transcribe)
app.post('/api/gemini/transcribe', async (req, res) => {
  try {
    const { audioBase64, mimeType = 'audio/webm', language = 'vi' } = req.body;
    if (!audioBase64 || typeof audioBase64 !== 'string') {
      return res.status(400).json({ error: 'Thiếu dữ liệu âm thanh để chuyển thành văn bản.' });
    }
    if (!apiKey) {
      return res.status(400).json({ error: 'GEMINI_API_KEY chưa được cấu hình trên máy chủ.' });
    }

    const allowedAudioMimes = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/mpeg', 'audio/mp3'];
    const cleanMime = allowedAudioMimes.includes(String(mimeType)) ? String(mimeType) : 'audio/webm';
    const targetLangLabel = CHAT_LANGUAGE_LABELS[String(language)] || CHAT_LANGUAGE_LABELS.vi;

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: cleanMime,
              data: audioBase64,
            },
          },
          {
            text: `Transcribe this agricultural voice recording accurately into ${targetLangLabel}. Only return the exact spoken transcript with proper punctuation, no extra commentary. Preserve regional Vietnamese crop, pest, and bio-input terms (sầu riêng, cà chua, xì mủ, rệp sáp, bọ trĩ, dầu neem, Trichoderma, phân trùn quế, độ ẩm).`,
          },
        ],
      },
    });

    const transcript = (response.text || '').trim();
    return res.json({ transcript, model: 'gemini-3.5-transcribe' });
  } catch (error: any) {
    console.error('Error in /api/gemini/transcribe:', error);
    const statusCode = extractGeminiErrorStatus(error);
    return res.status(statusCode).json({
      error: 'Không thể chuyển đổi giọng nói sang văn bản lúc này.',
      details: error?.message,
    });
  }
});

// 1C. Voice-to-Journal Structured Slot Filling endpoint
app.post('/api/gemini/voice-journal-parse', async (req, res) => {
  try {
    const { transcript, plants = [], language = 'vi' } = req.body;
    if (!transcript || typeof transcript !== 'string' || !transcript.trim()) {
      return res.status(400).json({ error: 'Nội dung ghi âm trống.' });
    }

    const plantDirectory = Array.isArray(plants)
      ? plants.slice(0, 25).map((p: any) => ({ id: String(p.id), name: String(p.name) }))
      : [];

    const targetLangLabel = CHAT_LANGUAGE_LABELS[String(language)] || CHAT_LANGUAGE_LABELS.vi;

    const response = await generateContentWithRetry({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Phân tích lời nói ghi nhật ký cây trồng sau và trích xuất thành JSON có cấu trúc.
Danh sách cây trong vườn hiện tại: ${JSON.stringify(plantDirectory)}
Lời nói nông dân: "${transcript.trim()}"
Ngôn ngữ đầu ra cho notes/observations/tags: ${targetLangLabel}.
Quy tắc:
- Nếu nhắc tên cây khớp gần đúng với danh sách vườn, điền đúng matchedPlantId.
- vitalityStatus chỉ nhận 1 trong 4 giá trị: thriving, flowering, steady, needs_care.
- Chỉ điền heightCm, leafCount, soilMoisturePercent nếu người nói có đề cập con số (chú ý quy đổi 1 mét = 100 cm, "phân" = cm).
- notes viết lại ngắn gọn, sạch lỗi chính tả giọng nói nhưng giữ nguyên đủ ý thực tế.`,
            },
          ],
        },
      ],
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            matchedPlantId: { type: Type.STRING },
            vitalityStatus: { type: Type.STRING },
            notes: { type: Type.STRING },
            observations: { type: Type.STRING },
            heightCm: { type: Type.NUMBER },
            leafCount: { type: Type.INTEGER },
            soilMoisturePercent: { type: Type.INTEGER },
            tags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['notes', 'vitalityStatus', 'tags'],
        },
      },
    });

    const parsed = parseGeminiJsonResponse<any>(response.text);
    const validVitality = ['thriving', 'flowering', 'steady', 'needs_care'].includes(parsed.vitalityStatus)
      ? parsed.vitalityStatus
      : 'steady';

    return res.json({
      matchedPlantId: parsed.matchedPlantId || undefined,
      vitalityStatus: validVitality,
      notes: String(parsed.notes || transcript.trim()).slice(0, 1500),
      observations: parsed.observations ? String(parsed.observations).slice(0, 1000) : undefined,
      heightCm:
        typeof parsed.heightCm === 'number' && Number.isFinite(parsed.heightCm)
          ? Math.max(0, Math.min(5000, parsed.heightCm))
          : undefined,
      leafCount:
        typeof parsed.leafCount === 'number' && Number.isFinite(parsed.leafCount)
          ? Math.max(0, Math.min(10000, Math.round(parsed.leafCount)))
          : undefined,
      soilMoisturePercent:
        typeof parsed.soilMoisturePercent === 'number' && Number.isFinite(parsed.soilMoisturePercent)
          ? Math.max(0, Math.min(100, Math.round(parsed.soilMoisturePercent)))
          : undefined,
      tags: Array.isArray(parsed.tags)
        ? parsed.tags.map((t: any) => String(t).slice(0, 40)).slice(0, 6)
        : [],
    });
  } catch (error: any) {
    console.error('Error in /api/gemini/voice-journal-parse:', error);
    const statusCode = extractGeminiErrorStatus(error);
    return res.status(statusCode).json({
      error: 'Không thể bóc tách cấu trúc nhật ký từ giọng nói.',
      details: error?.message,
    });
  }
});

// 2. Identify Plant from Image
app.post('/api/gemini/identify', async (req, res) => {
  try {
    const {
      imageBase64,
      mimeType: requestedMimeType = 'image/jpeg',
      language = 'vi',
      focusPart,
      userHint,
    } = req.body;

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return res.status(400).json({ error: 'Thiếu dữ liệu hình ảnh.' });
    }

    const dataUriMatch = imageBase64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
    const detectedMimeType = dataUriMatch?.[1] || requestedMimeType || 'image/jpeg';
    const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');

    if (!cleanBase64 || cleanBase64.length < 100) {
      return res.status(400).json({
        error: 'Dữ liệu ảnh không hợp lệ hoặc bị trống. Vui lòng chụp lại ảnh rõ nét hơn.',
      });
    }

    const targetLangLabel = CHAT_LANGUAGE_LABELS[String(language)] || CHAT_LANGUAGE_LABELS.vi;
    const focusContext = focusPart ? `Người dùng đang chụp cận cảnh phần: ${String(focusPart)}.` : '';
    const hintContext = userHint ? `Gợi ý thêm từ người trồng: "${String(userHint).slice(0, 200)}".` : '';

    const prompt = `Bạn là Chuyên gia Thực vật học (Plant Taxonomist) & Kỹ sư Nông nghiệp đô thị giàu kinh nghiệm.
Hãy phân tích hình thái học thực vật chi tiết trong bức ảnh được cung cấp:
1. Kiểm tra xem ảnh có đủ rõ để nhìn thấy đặc điểm cây/lá/thân/hoa/quả hay không (đặt isPlant = false nếu ảnh hoàn toàn tối đen, mờ nhòe hoàn toàn, hoặc không có thực vật).
2. Quan sát kỹ hình dạng phiến lá, gân lá, mép lá (nguyên/răng cưa/xẻ thùy), cách mọc lá (mọc đối/mọc cách/hoa thị), cuống lá, thân/vỏ, gai/tua cuốn, hoa hoặc quả để PHÂN BIỆT CHÍNH XÁC loài cây (đặc biệt phân biệt giữa các loài cây nhiệt đới, rau màu, cây ăn trái, cây cảnh nội thất dễ nhầm lẫn).
3. Nêu rõ các dấu hiệu hình thái nhận dạng được trong ảnh (identifyingFeatures), mức độ tự tin (confidence 0-100), và liệt kê 2-3 loài tương đồng dễ nhầm lẫn kèm điểm khác biệt giúp người dùng phân biệt (possibleMatches).
4. Nếu ảnh chỉ thấy một góc nhỏ hoặc chưa chắc chắn 100% (confidence < 75), vẫn đưa ra dự đoán hợp lý nhất VÀ ghi rõ trong uncertainReason cần chụp thêm bộ phận nào (ví dụ: mặt dưới lá, hoa, quả, hoặc toàn thân) để phân biệt dứt khoát.
${focusContext}
${hintContext}
Hãy trả lời toàn bộ nội dung bằng ngôn ngữ: ${targetLangLabel}.`;

    const response = await generateContentWithRetry({
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: detectedMimeType,
              data: cleanBase64,
            },
          },
          { text: prompt },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isPlant: {
              type: Type.BOOLEAN,
              description: 'True nếu nhận ra thực vật/cây trồng trong ảnh, False nếu ảnh đen/mờ/không phải cây',
            },
            confidence: {
              type: Type.INTEGER,
              description: 'Độ tin cậy nhận diện loài cây từ 0 đến 100',
            },
            name: { type: Type.STRING, description: 'Tên thông dụng chính xác nhất của loài cây theo ngôn ngữ yêu cầu' },
            scientificName: { type: Type.STRING, description: 'Tên khoa học chuẩn Latin (Genus species)' },
            family: { type: Type.STRING, description: 'Họ thực vật' },
            description: {
              type: Type.STRING,
              description: 'Mô tả ngắn gọn 2-3 câu về đặc điểm nhận dạng nổi bật và công dụng/giá trị của cây',
            },
            identifyingFeatures: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '2-4 đặc điểm hình thái quan sát trực tiếp từ ảnh (kiểu lá, gân lá, thân, hoa/quả)',
            },
            possibleMatches: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  scientificName: { type: Type.STRING },
                  confidence: { type: Type.INTEGER },
                  differenceHint: {
                    type: Type.STRING,
                    description: 'Điểm khác biệt ngắn gọn để phân biệt loài này với loài chính',
                  },
                },
                required: ['name', 'scientificName', 'confidence', 'differenceHint'],
              },
              description: '2-3 loài cây dễ nhầm lẫn có ngoại hình tương tự để giúp người dùng phân biệt',
            },
            uncertainReason: {
              type: Type.STRING,
              description: 'Giải thích ngắn gọn nếu độ tin cậy thấp hoặc gợi ý góc chụp rõ hơn để phân biệt chính xác',
            },
            lightRequirement: { type: Type.STRING, description: 'Nhu cầu ánh sáng cụ thể' },
            waterRequirement: { type: Type.STRING, description: 'Hướng dẫn tưới nước cơ bản' },
            wateringFrequencyDays: { type: Type.INTEGER, description: 'Chu kỳ tưới trung bình tính theo số ngày (1 đến 14)' },
            soilType: { type: Type.STRING, description: 'Loại đất/giá thể và độ thoát nước phù hợp' },
            temperature: { type: Type.STRING, description: 'Khoảng nhiệt độ tối ưu (ví dụ: 20°C - 32°C)' },
            humidity: { type: Type.STRING, description: 'Độ ẩm không khí ưa thích (ví dụ: 60% - 80%)' },
            fertilizerSchedule: { type: Type.STRING, description: 'Lịch và loại phân bón khuyến nghị' },
            careLevel: { type: Type.STRING, description: 'Dễ, Trung bình, hoặc Khó' },
            toxicity: { type: Type.STRING, description: 'Mức độ an toàn với người, trẻ em và thú cưng' },
            quickTips: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '3-4 mẹo chăm sóc cơ bản thiết thực nhất',
            },
          },
          required: [
            'isPlant',
            'confidence',
            'name',
            'scientificName',
            'family',
            'description',
            'identifyingFeatures',
            'possibleMatches',
            'lightRequirement',
            'waterRequirement',
            'wateringFrequencyDays',
            'soilType',
            'temperature',
            'humidity',
            'fertilizerSchedule',
            'careLevel',
            'toxicity',
            'quickTips',
          ],
        },
      },
    });

    const parsed = parseGeminiJsonResponse(response.text);
    return res.json({ result: parsed });
  } catch (error: any) {
    console.error('Error in /api/gemini/identify:', error);
    const statusCode = extractGeminiErrorStatus(error);
    const errorMessage =
      statusCode === 503 || statusCode === 429
        ? 'Máy chủ AI nhận diện đang quá tải tạm thời. Vui lòng thử lại sau vài giây.'
        : statusCode === 403 || statusCode === 400
        ? 'Chưa thể xác thực dịch vụ AI nhận diện ảnh. Vui lòng kiểm tra cấu hình API key trong Settings > Secrets.'
        : 'Không thể nhận diện hình ảnh qua AI lúc này. Vui lòng thử chụp hoặc chọn ảnh rõ nét hơn.';
    return res.status(statusCode).json({
      error: errorMessage,
      details: error?.message,
    });
  }
});

const normalizeDiagnosisSeverity = (val: unknown, isHealthy: boolean): 'Khỏe mạnh' | 'Nhẹ' | 'Trung bình' | 'Nghiêm trọng' => {
  if (isHealthy) return 'Khỏe mạnh';
  const raw = String(val || '').toLowerCase();
  if (raw.includes('nghiêm trọng') || raw.includes('severe') || raw.includes('critical') || raw.includes('high') || raw.includes('重度') || raw.includes('重篤')) {
    return 'Nghiêm trọng';
  }
  if (raw.includes('nhẹ') || raw.includes('mild') || raw.includes('low') || raw.includes('light') || raw.includes('轻度') || raw.includes('軽度')) {
    return 'Nhẹ';
  }
  if (raw.includes('khỏe') || raw.includes('healthy') || raw.includes('none')) {
    return 'Khỏe mạnh';
  }
  return 'Trung bình';
};

// 3. Diagnose Disease & Pest from Image
app.post('/api/gemini/diagnose', async (req, res) => {
  try {
    const {
      imageBase64,
      mimeType: requestedMimeType = 'image/jpeg',
      notes,
      plantContext,
      language = 'vi',
      affectedPart = 'whole',
    } = req.body;

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return res.status(400).json({ error: 'Thiếu dữ liệu hình ảnh cây trồng.' });
    }

    const dataUriMatch = imageBase64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
    const detectedMimeType = dataUriMatch?.[1] || requestedMimeType || 'image/jpeg';
    const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');

    if (!cleanBase64 || cleanBase64.length < 100) {
      return res.status(400).json({ error: 'Dữ liệu ảnh không hợp lệ. Vui lòng chọn hoặc chụp lại ảnh rõ nét.' });
    }

    const targetLangLabel = CHAT_LANGUAGE_LABELS[String(language)] || CHAT_LANGUAGE_LABELS.vi;
    const partMap: Record<string, string> = {
      whole: 'Toàn cây / Tán lá chung',
      leaf: 'Lá cây (mặt trên / mặt dưới)',
      stem: 'Thân, cành hoặc vỏ cây',
      root: 'Gốc, cổ rễ hoặc vùng đất quanh gốc',
      flower_fruit: 'Hoa, nụ hoặc trái/quả',
    };
    const partLabel = partMap[String(affectedPart)] || String(affectedPart || 'Toàn cây');

    const plantHint = plantContext?.name
      ? `Cây trồng người dùng đã chọn từ vườn: "${plantContext.name}" (${plantContext.scientificName || ''}). Độ ẩm đất hiện tại: ${plantContext.soilMoisturePercent ?? 'không rõ'}%.`
      : '';

    const prompt = `Bạn là Tiến sĩ Bệnh học Thực vật (Plant Pathologist) & Chuyên gia Bảo vệ Thực vật hữu cơ với 20 năm kinh nghiệm thực địa.
Hãy kiểm tra và phân tích thật kỹ bức ảnh cây trồng được cung cấp (vùng trọng tâm người dùng chọn: ${partLabel}):
1. Kiểm tra chất lượng ảnh (isPlantDetected): Đặt false nếu ảnh hoàn toàn tối đen, quá mờ nhòe không nhìn thấy mô thực vật, hoặc không phải cây trồng/bệnh cây. Khi false hoặc confidence < 70, giải thích rõ trong unclearReason cần chụp lại góc nào/điều kiện ánh sáng nào để chẩn đoán chính xác.
2. Quan sát kỹ vùng lá/mô tổn thương: quầng vàng (chlorosis), viền đốm nâu/đen (necrotic lesion), lớp phấn trắng/nấm mốc, dấu chích hút mặt dưới lá, hoặc thối nhũn. Nhận diện loài cây trồng (plantName), xác định chính xác bệnh hại, sâu hại hoặc rối loạn sinh lý/thiếu dinh dưỡng (diseaseName) và nhóm tác nhân gây hại (pathogenType: Nấm, Vi khuẩn, Virus, Côn trùng / Nhện hại, Rối loạn sinh lý / Thiếu dinh dưỡng, hoặc Khỏe mạnh).
3. Đánh giá CHI TIẾT MỨC ĐỘ ẢNH HƯỞNG (Severity & Impact):
   - severity: BẮT BUỘC dùng chính xác một trong 4 giá trị tiếng Việt sau để chuẩn hóa hệ thống: "Khỏe mạnh", "Nhẹ", "Trung bình", hoặc "Nghiêm trọng".
   - affectedAreaPercent: Ước tính phần trăm diện tích mô lá/thân/trái nhìn thấy bị tổn thương (0-100).
   - spreadRisk: Nguy cơ lây lan ("low", "medium", hoặc "high").
   - quarantineRecommended: true nếu là bệnh nấm/vi khuẩn/virus hoặc rệp sáp/bọ trĩ dễ lây lan cần cách ly khỏi cây khỏe.
   - urgencyLevel: Mức độ khẩn cấp xử lý ("urgent", "monitor", hoặc "safe").
   - immediateAction: 1-2 câu chỉ dẫn xử lý sơ cứu ngay lập tức tại vườn (ví dụ: cắt bỏ lá bệnh, cách ly cây, ngừng tưới phun lên tán lá, pha dầu Neem/Trichoderma).
   - firstAidTiming: Khung thời gian khuyến nghị hành động (ví dụ: "Ngay trong hôm nay", "Trong 24 giờ", hoặc "Định kỳ 3-7 ngày").
   - impactAssessment: Tóm tắt 1-2 câu đánh giá mức độ ảnh hưởng đến quang hợp, sinh trưởng, rễ và nguy cơ mất năng suất/chết cây nếu không xử lý.
4. Nếu có bệnh khác có triệu chứng gần giống, liệt kê 1-2 chẩn đoán phân biệt (differentialDiagnoses) kèm dấu hiệu phân biệt để người trồng đối chiếu thêm trên cây thực tế.
5. Đề xuất PHÁC ĐỒ ĐIỀU TRỊ CỤ THỂ & PHÒNG NGỪA:
   - treatmentSteps: 3-5 bước xử lý theo trình tự thời gian rõ ràng (tỉa bỏ/cách ly, xử lý sinh học, điều chỉnh nước/dinh dưỡng, theo dõi phục hồi).
   - organicTreatment: Ưu tiên các biện pháp sinh học & hữu cơ an toàn (Trichoderma, Bacillus subtilis, dầu Neem, xà phòng sinh học, tỏi ớt gừng...).
   - chemicalTreatment: Chỉ liệt kê hoạt chất BVTV phổ rộng/đặc trị an toàn kèm lưu ý liều lượng và thời gian cách ly (PHI) khi mức độ Trung bình/Nghiêm trọng; nếu cây khỏe mạnh để mảng rỗng [].
   - prevention: 3-5 biện pháp phòng ngừa tái nhiễm lâu dài (giãn khoảng cách, cắt tỉa thông thoáng, tưới gốc buổi sáng, vệ sinh dụng cụ, luân canh/cải tạo giá thể).
6. Ngoại trừ trường "severity" (luôn giữ 1 trong 4 chuỗi chuẩn nêu trên), "spreadRisk" ("low"|"medium"|"high"), và "urgencyLevel" ("urgent"|"monitor"|"safe"), toàn bộ nội dung văn bản giải thích phải viết rõ ràng, thực tế bằng ngôn ngữ: ${targetLangLabel}.
${plantHint}
${notes ? `Ghi chú triệu chứng của người trồng: "${String(notes).slice(0, 500)}"` : ''}`;

    const response = await generateContentWithRetry({
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: detectedMimeType,
              data: cleanBase64,
            },
          },
          { text: prompt },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isPlantDetected: {
              type: Type.BOOLEAN,
              description: 'True nếu nhìn thấy rõ mô cây trồng/lá/thân/hoa/quả, False nếu ảnh đen/mờ/không phải cây',
            },
            unclearReason: {
              type: Type.STRING,
              description: 'Giải thích ngắn và hướng dẫn chụp lại nếu ảnh mờ, thiếu sáng hoặc chưa chắc chắn',
            },
            plantName: { type: Type.STRING, description: 'Tên loại cây trồng nhận diện được' },
            diseaseName: { type: Type.STRING, description: 'Tên bệnh hại, sâu hại hoặc trạng thái khỏe mạnh' },
            pathogenType: {
              type: Type.STRING,
              description: 'Nhóm tác nhân: Nấm, Vi khuẩn, Virus, Côn trùng / Sâu rầy, Thiếu dinh dưỡng / Sinh lý, hoặc Khỏe mạnh',
            },
            severity: {
              type: Type.STRING,
              description: 'BẮT BUỘC một trong 4 giá trị: "Khỏe mạnh", "Nhẹ", "Trung bình", "Nghiêm trọng"',
            },
            confidence: { type: Type.INTEGER, description: 'Độ tin cậy nhận diện từ 0 đến 99' },
            isHealthy: { type: Type.BOOLEAN, description: 'True nếu cây khỏe mạnh không có bệnh' },
            affectedAreaPercent: {
              type: Type.INTEGER,
              description: 'Ước lượng phần trăm bề mặt mô cây bị ảnh hưởng nhìn thấy trong ảnh (0-100)',
            },
            impactAssessment: {
              type: Type.STRING,
              description: 'Đánh giá ngắn tác động của bệnh lên khả năng quang hợp, phát triển và nguy cơ nếu chậm xử lý',
            },
            immediateAction: {
              type: Type.STRING,
              description: 'Hành động xử lý kịp thời đầu tiên (1-2 câu trực diện, dễ thực hiện ngay)',
            },
            firstAidTiming: {
              type: Type.STRING,
              description: 'Khung thời gian xử lý sơ cứu (ví dụ: Ngay trong hôm nay, Trong 24 giờ)',
            },
            spreadRisk: {
              type: Type.STRING,
              description: 'Nguy cơ lây lan: "low", "medium", hoặc "high"',
            },
            quarantineRecommended: {
              type: Type.BOOLEAN,
              description: 'True nếu khuyến cáo cách ly cây bệnh khỏi các cây khỏe khác',
            },
            urgencyLevel: {
              type: Type.STRING,
              description: 'Mức độ khẩn cấp: "urgent", "monitor", hoặc "safe"',
            },
            symptoms: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '2-5 triệu chứng lâm sàng nhìn thấy trực tiếp trên ảnh',
            },
            causes: { type: Type.STRING, description: 'Nguyên nhân chính gây bệnh hoặc điều kiện phát sinh dịch hại' },
            differentialDiagnoses: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  pathogenType: { type: Type.STRING },
                  likelihood: { type: Type.STRING },
                  distinguishingSign: { type: Type.STRING },
                },
                required: ['name', 'pathogenType', 'likelihood', 'distinguishingSign'],
              },
              description: '1-2 bệnh hoặc rối loạn tương tự cần phân biệt nếu có',
            },
            treatmentSteps: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  stepNumber: { type: Type.INTEGER },
                  title: { type: Type.STRING },
                  detail: { type: Type.STRING },
                  timing: { type: Type.STRING },
                },
                required: ['stepNumber', 'title', 'detail', 'timing'],
              },
              description: '3-5 bước xử lý cụ thể theo trình tự thời gian',
            },
            organicTreatment: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Các biện pháp sinh học và hữu cơ an toàn ưu tiên',
            },
            chemicalTreatment: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Hoạt chất BVTV an toàn chỉ dùng khi bệnh nặng kèm lưu ý thời gian cách ly',
            },
            prevention: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '3-5 biện pháp phòng ngừa tái nhiễm lâu dài',
            },
            followUpDays: { type: Type.INTEGER, description: 'Số ngày cần kiểm tra lại cây sau khi xử lý' },
          },
          required: [
            'isPlantDetected',
            'plantName',
            'diseaseName',
            'pathogenType',
            'severity',
            'confidence',
            'isHealthy',
            'affectedAreaPercent',
            'impactAssessment',
            'immediateAction',
            'firstAidTiming',
            'spreadRisk',
            'quarantineRecommended',
            'urgencyLevel',
            'symptoms',
            'causes',
            'treatmentSteps',
            'organicTreatment',
            'chemicalTreatment',
            'prevention',
            'followUpDays',
          ],
        },
      },
    });

    const rawParsed = parseGeminiJsonResponse<any>(response.text);
    const isHealthy = Boolean(rawParsed.isHealthy);
    const normalizedResult = {
      ...rawParsed,
      isPlantDetected: rawParsed.isPlantDetected !== false,
      severity: normalizeDiagnosisSeverity(rawParsed.severity, isHealthy),
      confidence: Math.max(0, Math.min(99, Math.round(Number(rawParsed.confidence) || 85))),
      affectedAreaPercent: isHealthy
        ? 0
        : Math.max(0, Math.min(100, Math.round(Number(rawParsed.affectedAreaPercent) || 20))),
      spreadRisk:
        rawParsed.spreadRisk === 'high' || rawParsed.spreadRisk === 'low' ? rawParsed.spreadRisk : 'medium',
      urgencyLevel:
        rawParsed.urgencyLevel === 'urgent' || rawParsed.urgencyLevel === 'safe'
          ? rawParsed.urgencyLevel
          : isHealthy
          ? 'safe'
          : 'monitor',
      quarantineRecommended: Boolean(rawParsed.quarantineRecommended) && !isHealthy,
      immediateAction:
        String(rawParsed.immediateAction || '').trim() ||
        (Array.isArray(rawParsed.treatmentSteps) && rawParsed.treatmentSteps[0]?.detail) ||
        (Array.isArray(rawParsed.organicTreatment) && rawParsed.organicTreatment[0]) ||
        String(rawParsed.impactAssessment || ''),
      firstAidTiming:
        String(rawParsed.firstAidTiming || '').trim() ||
        (Array.isArray(rawParsed.treatmentSteps) && rawParsed.treatmentSteps[0]?.timing) ||
        (isHealthy ? 'Định kỳ' : 'Ngay trong hôm nay'),
      differentialDiagnoses: Array.isArray(rawParsed.differentialDiagnoses)
        ? rawParsed.differentialDiagnoses.slice(0, 3)
        : [],
    };

    return res.json({ result: normalizedResult });
  } catch (error: any) {
    console.error('Error in /api/gemini/diagnose:', error);
    const statusCode = extractGeminiErrorStatus(error);
    const errorMessage =
      statusCode === 503 || statusCode === 429
        ? 'Máy chủ AI chẩn đoán bệnh đang quá tải tạm thời. Vui lòng thử lại sau vài giây.'
        : 'Không thể phân tích ảnh bệnh cây lúc này. Vui lòng thử lại hoặc kiểm tra kết nối.';
    return res.status(statusCode).json({
      error: errorMessage,
      details: error?.message,
    });
  }
});

// 3b. Unified AI Plant Vision (Species Identification + Care Guide + Disease Diagnosis + Treatment Solutions)
app.post('/api/gemini/plant-vision', async (req, res) => {
  try {
    const {
      imageBase64,
      mimeType: requestedMimeType = 'image/jpeg',
      language = 'vi',
      focusPart,
      affectedPart = 'whole',
      userHint,
      notes,
      plantContext,
    } = req.body;

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return res.status(400).json({ error: 'Thiếu dữ liệu hình ảnh cây trồng.' });
    }

    const dataUriMatch = imageBase64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
    const detectedMimeType = dataUriMatch?.[1] || requestedMimeType || 'image/jpeg';
    const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');

    if (!cleanBase64 || cleanBase64.length < 100) {
      return res.status(400).json({
        error: 'Dữ liệu ảnh không hợp lệ hoặc bị trống. Vui lòng chọn hoặc chụp lại ảnh rõ nét.',
      });
    }

    const targetLangLabel = CHAT_LANGUAGE_LABELS[String(language)] || CHAT_LANGUAGE_LABELS.vi;
    const partMap: Record<string, string> = {
      whole: 'Toàn cây / Tán lá chung',
      leaf: 'Lá cây (mặt trên / mặt dưới)',
      stem: 'Thân, cành hoặc vỏ cây',
      root: 'Gốc, cổ rễ hoặc vùng đất quanh gốc',
      flower: 'Hoa hoặc nụ',
      fruit: 'Quả hoặc hạt',
      flower_fruit: 'Hoa, nụ hoặc trái/quả',
    };
    const effectiveFocus = focusPart || partMap[String(affectedPart)] || String(affectedPart || 'Toàn cây');
    const plantHint = plantContext?.name
      ? `Cây trồng liên kết trong vườn: "${plantContext.name}" (${plantContext.scientificName || ''}), độ ẩm đất: ${plantContext.soilMoisturePercent ?? 'không rõ'}%.`
      : '';
    const extraNotes = [userHint, notes]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map(v => v.trim().slice(0, 300))
      .join(' | ');

    const prompt = `Bạn là Chuyên gia Thực vật học (Plant Taxonomist) đồng thời là Tiến sĩ Bệnh học Thực vật (Plant Pathologist) giàu kinh nghiệm.
Hãy thực hiện PHÂN TÍCH TOÀN DIỆN 2 TRONG 1 từ bức ảnh cây trồng được cung cấp (vùng trọng tâm: ${effectiveFocus}):

PHẦN 1 — NHẬN DIỆN LOÀI CÂY & HƯỚNG DẪN CHĂM SÓC CHI TIẾT:
- Kiểm tra chất lượng ảnh (isPlant = true nếu thấy rõ mô thực vật/lá/thân/hoa/quả; false nếu ảnh tối đen, quá mờ hoặc không phải thực vật).
- Quan sát kỹ phiến lá, gân lá, mép lá, cách mọc lá, thân/vỏ, hoa/quả để xác định chính xác tên thông dụng (name), tên khoa học Latin (scientificName), họ thực vật (family), các đặc điểm hình thái quan sát trực tiếp (identifyingFeatures), và 2-3 loài tương đồng dễ nhầm lẫn kèm điểm phân biệt (possibleMatches).
- Cung cấp thông số chăm sóc thực tế: nhu cầu ánh sáng (lightRequirement), hướng dẫn & tần suất tưới (waterRequirement, wateringFrequencyDays 1-14), loại đất/giá thể (soilType), nhiệt độ (temperature), độ ẩm (humidity), lịch bón phân (fertilizerSchedule), độ khó (careLevel: Dễ/Trung bình/Khó), độ an toàn/độc tính (toxicity), và 3-4 mẹo chăm sóc hữu ích (quickTips).

PHẦN 2 — SÀNG LỌC BỆNH HẠI, ĐÁNH GIÁ MỨC ĐỘ & PHÁC ĐỒ ĐIỀU TRỊ + PHÒNG NGỪA:
- Quan sát thật kỹ phiến lá, gân lá, mép lá và bề mặt mô cây để phát hiện vết đốm đồng tâm, quầng vàng (chlorosis), lớp phấn trắng/bào tử nấm, vết cháy mép, vết chích hút côn trùng hoặc thối nhũn; xác định xem cây hoàn toàn khỏe mạnh (isHealthy = true) hay đang gặp bệnh hại/rối loạn sinh lý (isHealthy = false).
- Nếu cây khỏe mạnh: đặt diseaseName thể hiện trạng thái khỏe mạnh, pathogenType = "Khỏe mạnh", severity = "Khỏe mạnh", affectedAreaPercent = 0, spreadRisk = "low", quarantineRecommended = false, urgencyLevel = "safe", chemicalTreatment = [], immediateAction = hành động chăm sóc duy trì tốt nhất hôm nay, firstAidTiming = "Duy trì định kỳ", vẫn đưa ra triệu chứng tích cực quan sát được trong symptoms và các bước chăm sóc phòng ngừa bệnh chủ động trong treatmentSteps & prevention.
- Nếu có dấu hiệu bệnh/sâu hại/rối loạn sinh lý: xác định rõ tên bệnh (diseaseName), nhóm tác nhân (pathogenType), severity BẮT BUỘC dùng đúng 1 trong 4 chuỗi chuẩn: "Khỏe mạnh", "Nhẹ", "Trung bình", hoặc "Nghiêm trọng", ước lượng % mô tổn thương (affectedAreaPercent 0-100), spreadRisk ("low"|"medium"|"high"), quarantineRecommended (boolean), urgencyLevel ("urgent"|"monitor"|"safe"), đánh giá tác động (impactAssessment), giải pháp xử lý kịp thời ngay trong 24h thật ngắn gọn & trực diện (immediateAction, 1-2 câu hành động cụ thể), khung thời gian thực hiện (firstAidTiming, ví dụ "Ngay trong hôm nay" hoặc "Trong 24 giờ"), triệu chứng quan sát (symptoms), nguyên nhân (causes), chẩn đoán phân biệt (differentialDiagnoses), 3-5 bước xử lý theo trình tự thời gian (treatmentSteps), giải pháp hữu cơ/sinh học ưu tiên (organicTreatment), thuốc BVTV an toàn kèm lưu ý cách ly khi cần (chemicalTreatment), và 3-5 biện pháp phòng ngừa tái nhiễm lâu dài (prevention), cùng số ngày kiểm tra lại (followUpDays).

Ngoại trừ các trường mã hệ thống ("severity", "spreadRisk", "urgencyLevel"), toàn bộ nội dung văn bản phải trình bày tự nhiên, rõ ràng bằng ngôn ngữ: ${targetLangLabel}.
${plantHint}
${extraNotes ? `Ghi chú bổ sung từ người dùng: "${extraNotes}"` : ''}`;

    const response = await generateContentWithRetry({
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: detectedMimeType,
              data: cleanBase64,
            },
          },
          { text: prompt },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isPlant: { type: Type.BOOLEAN },
            confidence: { type: Type.INTEGER },
            uncertainReason: { type: Type.STRING },
            name: { type: Type.STRING },
            scientificName: { type: Type.STRING },
            family: { type: Type.STRING },
            description: { type: Type.STRING },
            identifyingFeatures: { type: Type.ARRAY, items: { type: Type.STRING } },
            possibleMatches: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  scientificName: { type: Type.STRING },
                  confidence: { type: Type.INTEGER },
                  differenceHint: { type: Type.STRING },
                },
                required: ['name', 'scientificName', 'confidence', 'differenceHint'],
              },
            },
            lightRequirement: { type: Type.STRING },
            waterRequirement: { type: Type.STRING },
            wateringFrequencyDays: { type: Type.INTEGER },
            soilType: { type: Type.STRING },
            temperature: { type: Type.STRING },
            humidity: { type: Type.STRING },
            fertilizerSchedule: { type: Type.STRING },
            careLevel: { type: Type.STRING },
            toxicity: { type: Type.STRING },
            quickTips: { type: Type.ARRAY, items: { type: Type.STRING } },
            isHealthy: { type: Type.BOOLEAN },
            diseaseName: { type: Type.STRING },
            pathogenType: { type: Type.STRING },
            severity: { type: Type.STRING },
            affectedAreaPercent: { type: Type.INTEGER },
            impactAssessment: { type: Type.STRING },
            immediateAction: { type: Type.STRING },
            firstAidTiming: { type: Type.STRING },
            spreadRisk: { type: Type.STRING },
            quarantineRecommended: { type: Type.BOOLEAN },
            urgencyLevel: { type: Type.STRING },
            symptoms: { type: Type.ARRAY, items: { type: Type.STRING } },
            causes: { type: Type.STRING },
            differentialDiagnoses: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  pathogenType: { type: Type.STRING },
                  likelihood: { type: Type.STRING },
                  distinguishingSign: { type: Type.STRING },
                },
                required: ['name', 'pathogenType', 'likelihood', 'distinguishingSign'],
              },
            },
            treatmentSteps: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  stepNumber: { type: Type.INTEGER },
                  title: { type: Type.STRING },
                  detail: { type: Type.STRING },
                  timing: { type: Type.STRING },
                },
                required: ['stepNumber', 'title', 'detail', 'timing'],
              },
            },
            organicTreatment: { type: Type.ARRAY, items: { type: Type.STRING } },
            chemicalTreatment: { type: Type.ARRAY, items: { type: Type.STRING } },
            prevention: { type: Type.ARRAY, items: { type: Type.STRING } },
            followUpDays: { type: Type.INTEGER },
          },
          required: [
            'isPlant',
            'confidence',
            'name',
            'scientificName',
            'family',
            'description',
            'identifyingFeatures',
            'possibleMatches',
            'lightRequirement',
            'waterRequirement',
            'wateringFrequencyDays',
            'soilType',
            'temperature',
            'humidity',
            'fertilizerSchedule',
            'careLevel',
            'toxicity',
            'quickTips',
            'isHealthy',
            'diseaseName',
            'pathogenType',
            'severity',
            'affectedAreaPercent',
            'impactAssessment',
            'immediateAction',
            'firstAidTiming',
            'spreadRisk',
            'quarantineRecommended',
            'urgencyLevel',
            'symptoms',
            'causes',
            'treatmentSteps',
            'organicTreatment',
            'chemicalTreatment',
            'prevention',
            'followUpDays',
          ],
        },
      },
    });

    const raw = parseGeminiJsonResponse<any>(response.text);
    const isPlantDetected = raw.isPlant !== false;
    const isHealthy = Boolean(raw.isHealthy);
    const resolvedName = String(raw.name || plantContext?.name || 'Cây trồng chưa xác định');
    const normalizedConfidence = Math.max(0, Math.min(99, Math.round(Number(raw.confidence) || 85)));

    const normalizedResult = {
      ...raw,
      isPlant: isPlantDetected,
      isPlantDetected,
      name: resolvedName,
      plantName: resolvedName,
      scientificName: String(raw.scientificName || plantContext?.scientificName || 'Plantae'),
      family: String(raw.family || ''),
      confidence: normalizedConfidence,
      wateringFrequencyDays: Math.max(1, Math.min(30, Math.round(Number(raw.wateringFrequencyDays) || 2))),
      identifyingFeatures: Array.isArray(raw.identifyingFeatures) ? raw.identifyingFeatures.slice(0, 5) : [],
      possibleMatches: Array.isArray(raw.possibleMatches) ? raw.possibleMatches.slice(0, 3) : [],
      quickTips: Array.isArray(raw.quickTips) ? raw.quickTips.slice(0, 5) : [],
      isHealthy,
      severity: normalizeDiagnosisSeverity(raw.severity, isHealthy),
      affectedAreaPercent: isHealthy
        ? 0
        : Math.max(0, Math.min(100, Math.round(Number(raw.affectedAreaPercent) || 20))),
      spreadRisk: raw.spreadRisk === 'high' || raw.spreadRisk === 'low' ? raw.spreadRisk : 'medium',
      urgencyLevel:
        raw.urgencyLevel === 'urgent' || raw.urgencyLevel === 'safe'
          ? raw.urgencyLevel
          : isHealthy
          ? 'safe'
          : 'monitor',
      quarantineRecommended: Boolean(raw.quarantineRecommended) && !isHealthy,
      immediateAction:
        String(raw.immediateAction || '').trim() ||
        (Array.isArray(raw.treatmentSteps) && raw.treatmentSteps[0]?.detail) ||
        (Array.isArray(raw.organicTreatment) && raw.organicTreatment[0]) ||
        String(raw.impactAssessment || ''),
      firstAidTiming:
        String(raw.firstAidTiming || '').trim() ||
        (Array.isArray(raw.treatmentSteps) && raw.treatmentSteps[0]?.timing) ||
        (isHealthy ? 'Định kỳ' : 'Ngay trong hôm nay'),
      symptoms: Array.isArray(raw.symptoms) ? raw.symptoms.slice(0, 6) : [],
      differentialDiagnoses: Array.isArray(raw.differentialDiagnoses)
        ? raw.differentialDiagnoses.slice(0, 3)
        : [],
      treatmentSteps: Array.isArray(raw.treatmentSteps) ? raw.treatmentSteps.slice(0, 5) : [],
      organicTreatment: Array.isArray(raw.organicTreatment) ? raw.organicTreatment.slice(0, 6) : [],
      chemicalTreatment: isHealthy
        ? []
        : Array.isArray(raw.chemicalTreatment)
        ? raw.chemicalTreatment.slice(0, 6)
        : [],
      prevention: Array.isArray(raw.prevention) ? raw.prevention.slice(0, 6) : [],
      followUpDays: Math.max(1, Math.min(60, Math.round(Number(raw.followUpDays) || 5))),
    };

    return res.json({ result: normalizedResult });
  } catch (error: any) {
    console.error('Error in /api/gemini/plant-vision:', error);
    const statusCode = extractGeminiErrorStatus(error);
    const errorMessage =
      statusCode === 503 || statusCode === 429
        ? 'Máy chủ AI thị giác thực vật đang quá tải tạm thời. Vui lòng thử lại sau vài giây.'
        : statusCode === 403 || statusCode === 400
        ? 'Chưa thể xác thực dịch vụ AI nhận diện ảnh. Vui lòng kiểm tra cấu hình API key trong Settings > Secrets.'
        : 'Không thể phân tích ảnh cây & bệnh hại qua AI lúc này. Vui lòng thử chụp hoặc chọn ảnh rõ nét hơn.';
    return res.status(statusCode).json({
      error: errorMessage,
      details: error?.message,
    });
  }
});

// 4. Weather Advisory & Crop Suggestion
app.post('/api/gemini/weather-crop-advice', async (req, res) => {
  try {
    const { weather, location, season } = req.body;
    const prompt = `Dựa vào thời tiết hiện tại: ${JSON.stringify(weather)} tại khu vực: ${location || 'Việt Nam'}, mùa vụ: ${season || 'Hiện tại'}.
Hãy đưa ra tư vấn nông nghiệp ngắn gọn và danh sách 4 loại cây trồng thích hợp nhất để gieo trồng hoặc chăm sóc trong điều kiện này.
Trả về JSON:
{
  "warning": "Cảnh báo thời tiết ngắn gọn cho vườn (ví dụ: Mưa lớn dồn dập, nguy cơ ngập úng rễ)",
  "immediateAction": "Hành động cấp bách cần làm ngay (ví dụ: Khơi thông rãnh thoát nước, che lưới lan giảm dập nát lá)",
  "recommendedCrops": [
    {
      "name": "Tên cây",
      "reason": "Lý do thích hợp với điều kiện thời tiết này",
      "growthDays": 45,
      "difficulty": "Dễ" | "Trung bình"
    }
  ]
}`;

    const response = await generateContentWithRetry({
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      },
    });

    const parsed = parseGeminiJsonResponse(response.text);
    return res.json({ result: parsed });
  } catch (error: any) {
    console.error('Error in /api/gemini/weather-crop-advice:', error);
    const statusCode = extractGeminiErrorStatus(error);
    return res.status(statusCode).json({
      error: 'Không thể lấy tư vấn thời tiết.',
      details: error?.message,
    });
  }
});

// 4b. Real-Time Weather & Extreme Hazard Engine (Open-Meteo Live Feed)
function mapWmoWeather(code: number, temp: number): {
  condition: 'sunny' | 'rainy' | 'storm' | 'cloudy' | 'heatwave' | 'frost';
  label: string;
} {
  if (code >= 95) return { condition: 'storm', label: 'Mưa dông sấm sét' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { condition: code >= 65 || code >= 82 ? 'storm' : 'rainy', label: code >= 65 || code >= 82 ? 'Mưa to đến rất to' : 'Có mưa rào' };
  }
  if (code >= 51 && code <= 57) return { condition: 'rainy', label: 'Mưa phùn ẩm ướt' };
  if (temp >= 36) return { condition: 'heatwave', label: 'Nắng nóng gay gắt' };
  if (temp <= 12) return { condition: 'frost', label: 'Rét đậm / Sương muối' };
  if (code === 0 || code === 1) return { condition: 'sunny', label: 'Trời quang nắng ấm' };
  return { condition: 'cloudy', label: 'Nhiều mây dịu mát' };
}

function getLiveCropRecommendations(temp: number, humidity: number, rainfallMm: number) {
  if (temp >= 33) {
    return [
      {
        crop: 'Rau Dền Đỏ & Rau Đay Chịu Nhiệt',
        season: 'Nắng nóng cao độ',
        growthDays: '22 - 28 ngày',
        difficulty: 'Rất dễ',
        tip: 'Chịu nắng tốt, phát triển nhanh khi nhiệt độ > 32°C; cần tưới sáng sớm và chiều mát.',
      },
      {
        crop: 'Đậu Bắp & Mướp Hương',
        season: 'Ưa nắng mạnh',
        growthDays: '45 - 55 ngày',
        difficulty: 'Dễ',
        tip: 'Bộ rễ khỏe chịu nhiệt tốt; phủ rơm giữ ẩm gốc để hạn chế cháy rễ.',
      },
      {
        crop: 'Ớt Chỉ Thiên & Cà Pháo',
        season: 'Nắng ấm thoát nước tốt',
        growthDays: '60 - 75 ngày',
        difficulty: 'Trung bình',
        tip: 'Cần lưới che nắng 30% vào khung giờ 11h-15h nếu UV vượt mức 9.',
      },
      {
        crop: 'Húng Quế & Sả Chanh',
        season: 'Thảo mộc nhiệt đới',
        growthDays: '30 - 40 ngày',
        difficulty: 'Cực kỳ dễ',
        tip: 'Tinh dầu đậm đặc hơn khi có nắng mạnh, ít sâu bệnh.',
      },
    ];
  }
  if (rainfallMm >= 10 || humidity >= 82) {
    return [
      {
        crop: 'Rau Muống & Mồng Tơi Nước',
        season: 'Mùa mưa ẩm cao',
        growthDays: '25 - 30 ngày',
        difficulty: 'Cực kỳ dễ',
        tip: 'Ưa ẩm và sinh trưởng mạnh trong mùa mưa, chú ý khơi rãnh tránh úng kéo dài.',
      },
      {
        crop: 'Bạc Hà & Rau Má Thủy Canh',
        season: 'Ẩm độ cao > 80%',
        growthDays: '30 - 35 ngày',
        difficulty: 'Dễ',
        tip: 'Thích hợp nơi mát ẩm, nên trồng giá thể thoáng khí có trộn đá perlite.',
      },
      {
        crop: 'Khoai Môn & Gừng Trồng Bao',
        season: 'Đất ẩm thoát nước',
        growthDays: '120 - 150 ngày',
        difficulty: 'Trung bình',
        tip: 'Độn thêm trấu hun và Trichoderma dưới đáy chậu để ngừa thối củ khi mưa dầm.',
      },
      {
        crop: 'Cải Ngọt & Cải Bẹ Xanh Mùa Mưa',
        season: 'Mái che mưa nhẹ',
        growthDays: '28 - 35 ngày',
        difficulty: 'Dễ',
        tip: 'Nên căng màng phủ nông nghiệp hoặc lưới chắn hạt mưa to chống dập lá non.',
      },
    ];
  }
  if (temp <= 22) {
    return [
      {
        crop: 'Xà Lách Carol & Cải Kale',
        season: 'Khí hậu mát mẻ',
        growthDays: '35 - 45 ngày',
        difficulty: 'Dễ',
        tip: 'Nhiệt độ 15-22°C giúp lá giòn ngọt, không bị đắng hay trổ ngồng sớm.',
      },
      {
        crop: 'Dâu Tây & Cà Chua Bi',
        season: 'Se lạnh ôn đới',
        growthDays: '65 - 80 ngày',
        difficulty: 'Trung bình',
        tip: 'Biên độ nhiệt ngày đêm giúp quả tích lũy đường ngọt và lên màu đẹp.',
      },
      {
        crop: 'Bông Cải Xanh & Su Hào',
        season: 'Mát mẻ ẩm nhẹ',
        growthDays: '55 - 70 ngày',
        difficulty: 'Trung bình',
        tip: 'Bón bổ sung Canxi-Bo khi bắt đầu tạo hoa để tránh thối ngọn.',
      },
      {
        crop: 'Hành Tây & Ngò Rí',
        season: 'Vụ đông mát',
        growthDays: '35 - 50 ngày',
        difficulty: 'Dễ',
        tip: 'Tưới vào buổi sáng nắng lên để hạn chế nấm sương mai bám lá ban đêm.',
      },
    ];
  }
  return [
    {
      crop: 'Cà Chua Bi & Dưa Leo Baby F1',
      season: 'Nắng ấm ôn hòa',
      growthDays: '40 - 65 ngày',
      difficulty: 'Dễ',
      tip: 'Điều kiện lý tưởng để cây ra hoa đậu quả đều, ít phải che chắn.',
    },
    {
      crop: 'Cải Thìa & Rau Dền Hữu Cơ',
      season: 'Thuận lợi quanh năm',
      growthDays: '25 - 30 ngày',
      difficulty: 'Cực kỳ dễ',
      tip: 'Nhiệt độ và độ ẩm cân bằng giúp rau lên xanh mướt, ít sâu tơ.',
    },
    {
      crop: 'Hoa Hồng & Sen Đá Ngoại',
      season: 'Nắng dịu thoáng gió',
      growthDays: '30 - 45 ngày',
      difficulty: 'Trung bình',
      tip: 'Bón phân trùn quế định kỳ 14 ngày để hoa bền màu và rễ khỏe.',
    },
    {
      crop: 'Húng Lủi, Kinh Giới & Tía Tô',
      season: 'Vườn gia vị ban công',
      growthDays: '25 - 35 ngày',
      difficulty: 'Cực kỳ dễ',
      tip: 'Bấm ngọn thường xuyên để cây đẻ nhánh xum xuê.',
    },
  ];
}

app.post('/api/weather/live', async (req, res) => {
  const {
    lat = 10.8872,
    lng = 106.5921,
    city = 'Đồng Bằng Sông Cửu Long / TP.HCM',
    thresholds = {},
    plants = [],
  } = req.body || {};

  const safeLat = Math.max(-90, Math.min(90, Number(lat) || 10.8872));
  const safeLng = Math.max(-180, Math.min(180, Number(lng) || 106.5921));
  const heatThresholdC = Math.max(30, Math.min(45, Number(thresholds?.heatThresholdC) || 35));
  const rainThresholdMm = Math.max(5, Math.min(200, Number(thresholds?.rainThresholdMm) || 25));
  const windThresholdKmH = Math.max(15, Math.min(120, Number(thresholds?.windThresholdKmH) || 40));
  const coldThresholdC = Math.max(0, Math.min(20, Number(thresholds?.coldThresholdC) || 13));

  const plantList: Array<{ id?: string; name?: string; category?: string }> = Array.isArray(plants) ? plants : [];
  const formatAffected = (filterFn: (p: { id?: string; name?: string; category?: string }) => boolean, fallback: string) => {
    const matched = plantList.filter(filterFn);
    if (matched.length === 0) {
      return {
        label: plantList.length > 0 ? plantList.slice(0, 4).map(p => p.name).filter(Boolean).join(', ') : fallback,
        ids: plantList.slice(0, 4).map(p => p.id).filter(Boolean) as string[],
      };
    }
    return {
      label: matched.slice(0, 5).map(p => p.name).filter(Boolean).join(', '),
      ids: matched.map(p => p.id).filter(Boolean) as string[],
    };
  };

  try {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', String(safeLat));
    url.searchParams.set('longitude', String(safeLng));
    url.searchParams.set(
      'current',
      'temperature_2m,relative_humidity_2m,precipitation,rain,weather_code,wind_speed_10m,uv_index'
    );
    url.searchParams.set(
      'hourly',
      'temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,uv_index'
    );
    url.searchParams.set(
      'daily',
      'weather_code,temperature_2m_max,temperature_2m_min,relative_humidity_2m_mean,relative_humidity_2m_max,relative_humidity_2m_min,precipitation_sum,wind_speed_10m_max,uv_index_max'
    );
    url.searchParams.set('forecast_days', '7');
    url.searchParams.set('timezone', 'auto');

    const meteoRes = await fetch(url.toString(), { signal: AbortSignal.timeout(8000) });
    if (!meteoRes.ok) {
      throw new Error(`Open-Meteo HTTP ${meteoRes.status}`);
    }
    const meteo = await meteoRes.json();
    const current = meteo.current || {};
    const hourly = meteo.hourly || {};
    const daily = meteo.daily || {};

    const temp = Math.round(Number(current.temperature_2m ?? 29));
    const humidity = Math.round(Number(current.relative_humidity_2m ?? 76));
    const rainfallMm = Number((Number(current.precipitation ?? current.rain ?? 0)).toFixed(1));
    const windSpeedKmH = Math.round(Number(current.wind_speed_10m ?? 12));
    const uvIndex = Number((Number(current.uv_index ?? 6)).toFixed(1));
    const weatherCode = Number(current.weather_code ?? 1);

    const mapped = mapWmoWeather(weatherCode, temp);

    const times: string[] = Array.isArray(hourly.time) ? hourly.time : [];
    const hTemps: number[] = Array.isArray(hourly.temperature_2m) ? hourly.temperature_2m : [];
    const hHumid: number[] = Array.isArray(hourly.relative_humidity_2m) ? hourly.relative_humidity_2m : [];
    const hPrecip: number[] = Array.isArray(hourly.precipitation) ? hourly.precipitation : [];
    const hWind: number[] = Array.isArray(hourly.wind_speed_10m) ? hourly.wind_speed_10m : [];
    const hUv: number[] = Array.isArray(hourly.uv_index) ? hourly.uv_index : [];
    const hCodes: number[] = Array.isArray(hourly.weather_code) ? hourly.weather_code : [];

    // Find current hour index so 24h forecast starts from now
    const nowIso = typeof current.time === 'string' ? current.time.slice(0, 13) : '';
    let startIdx = times.findIndex(t => typeof t === 'string' && t.startsWith(nowIso));
    if (startIdx < 0) startIdx = 0;

    const next24Indices = Array.from({ length: 24 }, (_, i) => startIdx + i).filter(i => i < times.length);
    const forecast24h = next24Indices
      .filter((_, offset) => offset % 3 === 0)
      .slice(0, 8)
      .map(i => {
        const hTemp = Math.round(Number(hTemps[i] ?? temp));
        const hCode = Number(hCodes[i] ?? weatherCode);
        return {
          time: typeof times[i] === 'string' ? times[i].slice(11, 16) : '--:--',
          temp: hTemp,
          humidity: Math.round(Number(hHumid[i] ?? humidity)),
          precipitationMm: Number((Number(hPrecip[i] ?? 0)).toFixed(1)),
          windSpeedKmH: Math.round(Number(hWind[i] ?? windSpeedKmH)),
          uvIndex: Number((Number(hUv[i] ?? 0)).toFixed(1)),
          weatherCode: hCode,
          conditionLabel: mapWmoWeather(hCode, hTemp).label,
        };
      });

    const peakTemp24h = next24Indices.reduce((m, i) => Math.max(m, Number(hTemps[i] ?? temp)), temp);
    const minTemp24h = next24Indices.reduce((m, i) => Math.min(m, Number(hTemps[i] ?? temp)), temp);
    const totalRain24h = Number(
      next24Indices.reduce((s, i) => s + Number(hPrecip[i] ?? 0), 0).toFixed(1)
    );
    const peakHourlyRain = next24Indices.reduce((m, i) => Math.max(m, Number(hPrecip[i] ?? 0)), rainfallMm);
    const peakWind24h = next24Indices.reduce((m, i) => Math.max(m, Number(hWind[i] ?? windSpeedKmH)), windSpeedKmH);
    const peakUv24h = next24Indices.reduce((m, i) => Math.max(m, Number(hUv[i] ?? uvIndex)), uvIndex);
    const maxHumidity24h = next24Indices.reduce((m, i) => Math.max(m, Number(hHumid[i] ?? humidity)), humidity);
    const hasStormCode24h = next24Indices.some(i => Number(hCodes[i] ?? 0) >= 95);

    const dTimes: string[] = Array.isArray(daily.time) ? daily.time : [];
    const dMaxTemps: number[] = Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max : [];
    const dMinTemps: number[] = Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min : [];
    const dHumMeans: number[] = Array.isArray(daily.relative_humidity_2m_mean) ? daily.relative_humidity_2m_mean : [];
    const dHumMaxs: number[] = Array.isArray(daily.relative_humidity_2m_max) ? daily.relative_humidity_2m_max : [];
    const dHumMins: number[] = Array.isArray(daily.relative_humidity_2m_min) ? daily.relative_humidity_2m_min : [];
    const dPrecipSums: number[] = Array.isArray(daily.precipitation_sum) ? daily.precipitation_sum : [];
    const dWindMaxs: number[] = Array.isArray(daily.wind_speed_10m_max) ? daily.wind_speed_10m_max : [];
    const dUvMaxs: number[] = Array.isArray(daily.uv_index_max) ? daily.uv_index_max : [];
    const dCodes: number[] = Array.isArray(daily.weather_code) ? daily.weather_code : [];

    const forecast7d = dTimes.slice(0, 7).map((dateStr, i) => {
      const tempMax = Number(Number(dMaxTemps[i] ?? temp + 3).toFixed(1));
      const tempMin = Number(Number(dMinTemps[i] ?? temp - 4).toFixed(1));
      const tempMean = Number(((tempMax + tempMin) / 2).toFixed(1));
      const humidityMean = Math.round(Number(dHumMeans[i] ?? humidity));
      const humidityMax = Math.round(Number(dHumMaxs[i] ?? Math.min(98, humidityMean + 10)));
      const humidityMin = Math.round(Number(dHumMins[i] ?? Math.max(25, humidityMean - 14)));
      const precipitationMm = Number(Number(dPrecipSums[i] ?? 0).toFixed(1));
      const windSpeedMax = Math.round(Number(dWindMaxs[i] ?? windSpeedKmH));
      const uvIndexMax = Number(Number(dUvMaxs[i] ?? uvIndex).toFixed(1));
      const dCode = Number(dCodes[i] ?? weatherCode);
      const dMapped = mapWmoWeather(dCode, tempMax);
      return {
        date: dateStr,
        tempMax,
        tempMin,
        tempMean,
        humidityMean,
        humidityMax,
        humidityMin,
        precipitationMm,
        windSpeedKmH: windSpeedMax,
        uvIndexMax,
        weatherCode: dCode,
        conditionLabel: dMapped.label,
        condition: dMapped.condition,
      };
    });

    const syncedAt = new Date().toISOString();
    const nowLabel = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const alerts: Array<{
      id: string;
      level: 'info' | 'warning' | 'danger';
      hazardType: 'storm' | 'heatwave' | 'frost' | 'wind' | 'fungal_humidity' | 'uv';
      title: string;
      description: string;
      affectedPlants: string;
      vulnerablePlantIds: string[];
      recommendedAction: string;
      peakMetricLabel: string;
      timestamp: string;
    }> = [];

    if (weatherCode >= 95 || hasStormCode24h || totalRain24h >= rainThresholdMm || peakHourlyRain >= Math.max(8, rainThresholdMm * 0.4)) {
      const aff = formatAffected(
        p => p.category === 'vegetable' || p.category === 'flower' || p.category === 'fruit',
        'Rau ăn lá, cây ăn trái non, cây chậu ngoài trời'
      );
      alerts.push({
        id: 'live-hazard-storm',
        level: totalRain24h >= rainThresholdMm || weatherCode >= 95 || hasStormCode24h ? 'danger' : 'warning',
        hazardType: 'storm',
        title: `Cảnh Báo Mưa Lớn & Ngập Úng (${totalRain24h}mm / 24h)`,
        description: `Trạm khí tượng ghi nhận lượng mưa tích lũy dự báo ${totalRain24h}mm trong 24h tới (đỉnh điểm ${peakHourlyRain.toFixed(1)}mm/giờ), vượt ngưỡng an toàn ${rainThresholdMm}mm. Nguy cơ cao gây ngập úng rễ, dập lá non và rửa trôi phân bón.`,
        affectedPlants: aff.label,
        vulnerablePlantIds: aff.ids,
        recommendedAction: 'Khơi thông ngay lỗ thoát nước đáy chậu và rãnh luống, tạm ngưng tưới, di chuyển chậu nhỏ vào mái hiên và kê cao chậu cây.',
        peakMetricLabel: `Mưa 24h: ${totalRain24h}mm`,
        timestamp: `Cập nhật ${nowLabel}`,
      });
    }

    if (peakTemp24h >= heatThresholdC || temp >= heatThresholdC) {
      const aff = formatAffected(
        p => p.category === 'vegetable' || p.category === 'herb' || p.category === 'indoor',
        'Rau ăn lá, cây gia vị, cây ưa râm đặt ngoài ban công'
      );
      alerts.push({
        id: 'live-hazard-heatwave',
        level: peakTemp24h >= heatThresholdC + 2 ? 'danger' : 'warning',
        hazardType: 'heatwave',
        title: `Cảnh Báo Nắng Nóng Cực Đoan (${Math.round(peakTemp24h)}°C)`,
        description: `Nhiệt độ thực tế ${temp}°C và có thể đạt đỉnh ${Math.round(peakTemp24h)}°C trong 24h tới (vượt ngưỡng ${heatThresholdC}°C). Cây dễ mất nước đột ngột, cháy mép lá và héo rũ buổi trưa.`,
        affectedPlants: aff.label,
        vulnerablePlantIds: aff.ids,
        recommendedAction: 'Căng lưới che nắng đen 50-60% từ 10h30-15h30, phủ rơm rạ/xơ dừa giữ ẩm gốc, tuyệt đối không tưới lên lá giữa trưa nắng.',
        peakMetricLabel: `Đỉnh nhiệt: ${Math.round(peakTemp24h)}°C`,
        timestamp: `Cập nhật ${nowLabel}`,
      });
    }

    if (peakWind24h >= windThresholdKmH || windSpeedKmH >= windThresholdKmH) {
      const aff = formatAffected(
        p => p.category === 'bonsai' || p.category === 'fruit' || p.category === 'flower',
        'Cây leo giàn, cây thân cao, chậu bonsai đặt ban công cao'
      );
      alerts.push({
        id: 'live-hazard-wind',
        level: peakWind24h >= windThresholdKmH + 15 ? 'danger' : 'warning',
        hazardType: 'wind',
        title: `Cảnh Báo Gió Giật Mạnh (${Math.round(peakWind24h)} km/h)`,
        description: `Gió giật đạt mức ${Math.round(peakWind24h)} km/h vượt ngưỡng ${windThresholdKmH} km/h, có thể làm đổ ngã chậu, gãy cành giòn hoặc tước rách tán lá.`,
        affectedPlants: aff.label,
        vulnerablePlantIds: aff.ids,
        recommendedAction: 'Cố định cọc chống cho cây cao và giàn leo, hạ thấp chậu treo ở ban công và tỉa bớt cành vượt đón gió.',
        peakMetricLabel: `Gió tối đa: ${Math.round(peakWind24h)} km/h`,
        timestamp: `Cập nhật ${nowLabel}`,
      });
    }

    if (minTemp24h <= coldThresholdC || temp <= coldThresholdC) {
      const aff = formatAffected(
        p => p.category === 'indoor' || p.category === 'fruit' || p.category === 'vegetable',
        'Cây nhiệt đới, cây giống non, cây ăn trái đang ra hoa'
      );
      alerts.push({
        id: 'live-hazard-frost',
        level: minTemp24h <= Math.max(5, coldThresholdC - 3) ? 'danger' : 'warning',
        hazardType: 'frost',
        title: `Cảnh Báo Rét Đậm / Sương Muối (${Math.round(minTemp24h)}°C)`,
        description: `Nhiệt độ thấp nhất trong 24h tới dự báo giảm xuống ${Math.round(minTemp24h)}°C (dưới ngưỡng ${coldThresholdC}°C). Dễ gây sốc lạnh rễ, táp lá và rụng hoa non.`,
        affectedPlants: aff.label,
        vulnerablePlantIds: aff.ids,
        recommendedAction: 'Phủ màng nilon hoặc bạt ấm cho luống cây ban đêm, tưới nhẹ nước ấm vào sáng sớm để rửa sương muối trên lá.',
        peakMetricLabel: `Thấp nhất: ${Math.round(minTemp24h)}°C`,
        timestamp: `Cập nhật ${nowLabel}`,
      });
    }

    if (peakUv24h >= 9 && alerts.every(a => a.hazardType !== 'heatwave')) {
      const aff = formatAffected(
        p => p.category === 'indoor' || p.category === 'flower',
        'Lan, cây kiểng lá mỏng, cây mới sang chậu'
      );
      alerts.push({
        id: 'live-hazard-uv',
        level: 'warning',
        hazardType: 'uv',
        title: `Cảnh Báo Chỉ Số UV Rất Cao (UV ${peakUv24h.toFixed(1)})`,
        description: `Cường độ bức xạ UV đạt ${peakUv24h.toFixed(1)} giữa trưa dễ gây cháy nắng diệp lục và mất sức sống ở cây lá mỏng.`,
        affectedPlants: aff.label,
        vulnerablePlantIds: aff.ids,
        recommendedAction: 'Di chuyển chậu lá mỏng vào vùng nắng tán xạ và chỉ phun phân bón lá vào chiều mát.',
        peakMetricLabel: `UV đỉnh: ${peakUv24h.toFixed(1)}`,
        timestamp: `Cập nhật ${nowLabel}`,
      });
    }

    if (maxHumidity24h >= 85 && alerts.length < 3) {
      const aff = formatAffected(
        p => p.category === 'vegetable' || p.category === 'flower' || p.category === 'fruit',
        'Cà chua, hoa hồng, bầu bí, cây tán rậm'
      );
      alerts.push({
        id: 'live-hazard-humidity',
        level: 'warning',
        hazardType: 'fungal_humidity',
        title: `Cảnh Báo Độ Ẩm Cao Bùng Phát Nấm Bệnh (${Math.round(maxHumidity24h)}%)`,
        description: `Độ ẩm không khí đạt ${Math.round(maxHumidity24h)}% tạo môi trường thuận lợi cho nấm phấn trắng, thán thư và sương mai phát triển nhanh.`,
        affectedPlants: aff.label,
        vulnerablePlantIds: aff.ids,
        recommendedAction: 'Tỉa bớt lá già sát gốc tạo độ thông thoáng, ngưng tưới phun sương buổi tối và phun phòng nấm đối kháng Trichoderma.',
        peakMetricLabel: `Ẩm cao nhất: ${Math.round(maxHumidity24h)}%`,
        timestamp: `Cập nhật ${nowLabel}`,
      });
    }

    if (alerts.length === 0) {
      alerts.push({
        id: 'live-weather-safe',
        level: 'info',
        hazardType: 'uv',
        title: 'Thời Tiết Vườn Ổn Định & Thuận Lợi Cho Sinh Trưởng',
        description: `Các chỉ số khí tượng tại ${city} đang nằm trong ngưỡng an toàn (nhiệt độ ${temp}°C, ẩm ${humidity}%, gió ${windSpeedKmH} km/h). Không phát hiện thời tiết cực đoan trong 24h tới.`,
        affectedPlants: plantList.length > 0 ? `Toàn bộ ${plantList.length} cây đang theo dõi` : 'Toàn bộ vườn cây',
        vulnerablePlantIds: [],
        recommendedAction: 'Duy trì lịch tưới và bón phân hữu cơ định kỳ vào sáng sớm.',
        peakMetricLabel: 'Mức an toàn',
        timestamp: `Cập nhật ${nowLabel}`,
      });
    }

    const effectiveCondition =
      alerts.some(a => a.hazardType === 'storm' && a.level === 'danger')
        ? 'storm'
        : alerts.some(a => a.hazardType === 'heatwave' && a.level === 'danger')
        ? 'heatwave'
        : alerts.some(a => a.hazardType === 'frost' && a.level === 'danger')
        ? 'frost'
        : mapped.condition;

    const forecastSummary = `${mapped.label} tại ${city}. Biên độ nhiệt 24h tới từ ${Math.round(minTemp24h)}°C đến ${Math.round(peakTemp24h)}°C, tổng lượng mưa dự kiến ${totalRain24h}mm, gió tối đa ${Math.round(peakWind24h)} km/h.`;

    return res.json({
      weather: {
        city,
        temp,
        humidity,
        rainfallMm,
        windSpeedKmH,
        uvIndex,
        condition: effectiveCondition,
        forecastSummary,
        lat: safeLat,
        lng: safeLng,
        isLive: true,
        dataSource: 'Open-Meteo Real-Time Satellite Feed',
        syncedAt,
        forecast24h,
        forecast7d,
      },
      alerts,
      recommendedCrops: getLiveCropRecommendations(temp, humidity, Math.max(rainfallMm, totalRain24h)),
      syncedAt,
    });
  } catch (error: any) {
    console.warn('Live Open-Meteo fetch failed, serving resilient meteorological fallback:', error?.message);
    const syncedAt = new Date().toISOString();
    const baseDate = new Date();
    const fallbackForecast7d = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(baseDate);
      d.setDate(baseDate.getDate() + i);
      const tempOffsets = [0, 1.2, 2.5, -1.8, -3.2, 0.5, 1.0];
      const humOffsets = [0, -3, -6, 9, 11, 2, -2];
      const rainValues = [4.5, 1.2, 0.0, 18.4, 26.8, 6.0, 2.5];
      const tMax = Number((33 + tempOffsets[i]).toFixed(1));
      const tMin = Number((25 + tempOffsets[i] * 0.7).toFixed(1));
      const hMean = Math.min(96, Math.max(40, 76 + humOffsets[i]));
      const rain = rainValues[i];
      const code = rain > 15 ? 63 : rain > 3 ? 61 : 2;
      const mappedDay = mapWmoWeather(code, tMax);
      return {
        date: d.toISOString().slice(0, 10),
        tempMax: tMax,
        tempMin: tMin,
        tempMean: Number(((tMax + tMin) / 2).toFixed(1)),
        humidityMean: hMean,
        humidityMax: Math.min(99, hMean + 10),
        humidityMin: Math.max(30, hMean - 14),
        precipitationMm: rain,
        windSpeedKmH: rain > 15 ? 26 : 14,
        uvIndexMax: rain > 15 ? 4.5 : 8.2,
        weatherCode: code,
        conditionLabel: mappedDay.label,
        condition: mappedDay.condition,
      };
    });
    return res.json({
      weather: {
        city,
        temp: 30,
        humidity: 78,
        rainfallMm: 4.5,
        windSpeedKmH: 16,
        uvIndex: 7.2,
        condition: 'cloudy',
        forecastSummary: `Dữ liệu dự phòng trạm khí tượng cho ${city}. Kết nối vệ tinh tạm thời gián đoạn — hệ thống sẽ tự đồng bộ lại sau ít phút.`,
        lat: safeLat,
        lng: safeLng,
        isLive: false,
        dataSource: 'Dữ liệu trạm dự phòng cục bộ',
        syncedAt,
        forecast24h: [],
        forecast7d: fallbackForecast7d,
      },
      alerts: [
        {
          id: 'fallback-weather-info',
          level: 'info',
          hazardType: 'uv',
          title: 'Đang Chờ Đồng Bộ Vệ Tinh Thời Tiết',
          description: 'Không thể kết nối máy chủ khí tượng thời gian thực lúc này. Vui lòng kiểm tra kết nối mạng và bấm Cập Nhật.',
          affectedPlants: 'Toàn bộ vườn cây',
          vulnerablePlantIds: [],
          recommendedAction: 'Kiểm tra độ ẩm đất thủ công trước khi tưới và theo dõi dự báo địa phương.',
          peakMetricLabel: 'Ngoại tuyến',
          timestamp: 'Vừa kiểm tra',
        },
      ],
      recommendedCrops: getLiveCropRecommendations(30, 78, 4.5),
      syncedAt,
    });
  }
});

// 4c. Regional Humidity & Temperature Heat-Map Endpoint (Open-Meteo Multi-Point 7-Day Feed)
function computePlantingScore(tempC: number, humidityPct: number, rainMm: number): number {
  const tempDiff = Math.abs(tempC - 26.5);
  const humidDiff = Math.abs(humidityPct - 70);
  const rainPenalty = rainMm > 35 ? (rainMm - 35) * 0.6 : 0;
  const raw = 100 - tempDiff * 3.8 - humidDiff * 0.9 - rainPenalty;
  return Math.max(15, Math.min(98, Math.round(raw)));
}

function getRegionalPlantingGuidance(avgTemp: number, avgHumidity: number, totalRain7d: number) {
  const fungalRisk: 'low' | 'medium' | 'high' =
    avgHumidity >= 84 || totalRain7d >= 70
      ? 'high'
      : avgHumidity >= 75 || totalRain7d >= 35
      ? 'medium'
      : 'low';

  if (avgTemp >= 33) {
    return {
      fungalRisk,
      plantingWindow: 'Nắng nóng cao điểm — Nên xuống giống chiều mát (16h30-18h) & che lưới giảm nhiệt 40%.',
      recommendedCrops: ['Rau Dền Đỏ', 'Đậu Bắp', 'Mướp Hương & Sả'],
    };
  }
  if (avgHumidity >= 84 || totalRain7d >= 65) {
    return {
      fungalRisk,
      plantingWindow: 'Ẩm độ & mưa cao — Cần lên luống cao 25cm, trộn Trichoderma phòng thối rễ trước khi gieo.',
      recommendedCrops: ['Rau Muống', 'Mồng Tơi Nước', 'Gừng & Bạc Hà'],
    };
  }
  if (avgTemp <= 22) {
    return {
      fungalRisk,
      plantingWindow: 'Khí hậu mát mẻ lý tưởng — Xuống giống rau ăn lá ôn đới & hoa kiểng vào buổi sáng.',
      recommendedCrops: ['Xà Lách Carol', 'Cải Kale', 'Dâu Tây & Cà Chua Bi'],
    };
  }
  return {
    fungalRisk,
    plantingWindow: 'Điều kiện nhiệt-ẩm cân bằng — Thời điểm vàng gieo hạt & sang chậu trong 3-5 ngày tới.',
    recommendedCrops: ['Cà Chua Bi F1', 'Dưa Leo Baby', 'Cải Thìa & Rau Gia Vị'],
  };
}

app.post('/api/weather/regional-heatmap', async (req, res) => {
  const { centerLat = 10.8872, centerLng = 106.5921 } = req.body || {};
  const safeLat = Math.max(-90, Math.min(90, Number(centerLat) || 10.8872));
  const safeLng = Math.max(-180, Math.min(180, Number(centerLng) || 106.5921));

  const regionalNodes = [
    { id: 'reg-farm', regionName: 'Khu Vực Vườn Của Bạn', lat: safeLat, lng: safeLng, baseTemp: 29.8, baseHumid: 76, baseRain: 4.2 },
    { id: 'reg-hocmon', regionName: 'Vùng Rau Sạch Hóc Môn', lat: 10.892, lng: 106.605, baseTemp: 30.6, baseHumid: 73, baseRain: 3.1 },
    { id: 'reg-cuchi', regionName: 'Vùng Hữu Cơ Củ Chi', lat: 11.0254, lng: 106.5123, baseTemp: 29.2, baseHumid: 80, baseRain: 6.4 },
    { id: 'reg-binhchanh', regionName: 'Vùng Nông Nghiệp Bình Chánh', lat: 10.718, lng: 106.535, baseTemp: 31.1, baseHumid: 74, baseRain: 3.8 },
    { id: 'reg-thuduc', regionName: 'Đông TP.HCM - Dĩ An', lat: 10.898, lng: 106.795, baseTemp: 32.2, baseHumid: 68, baseRain: 1.9 },
    { id: 'reg-longkhanh', regionName: 'Vùng Cây Ăn Trái Long Khánh', lat: 10.9421, lng: 107.2415, baseTemp: 28.1, baseHumid: 83, baseRain: 8.5 },
    { id: 'reg-caibe', regionName: 'Vùng Vườn Trái Cây Cái Bè', lat: 10.3392, lng: 105.9921, baseTemp: 28.9, baseHumid: 86, baseRain: 9.2 },
    { id: 'reg-mytho', regionName: 'Mỹ Tho - Châu Thành (Tiền Giang)', lat: 10.365, lng: 106.365, baseTemp: 29.4, baseHumid: 82, baseRain: 7.4 },
    { id: 'reg-longan', regionName: 'Đức Hòa - Bến Lức (Long An)', lat: 10.795, lng: 106.382, baseTemp: 31.4, baseHumid: 71, baseRain: 2.8 },
    { id: 'reg-dalat', regionName: 'Cao Nguyên Bảo Lộc - Lâm Đồng', lat: 11.548, lng: 107.807, baseTemp: 21.8, baseHumid: 87, baseRain: 11.2 },
  ];

  const syncedAt = new Date().toISOString();

  try {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', regionalNodes.map(n => n.lat.toFixed(4)).join(','));
    url.searchParams.set('longitude', regionalNodes.map(n => n.lng.toFixed(4)).join(','));
    url.searchParams.set('current', 'temperature_2m,relative_humidity_2m,precipitation');
    url.searchParams.set(
      'daily',
      'temperature_2m_max,temperature_2m_min,relative_humidity_2m_mean,precipitation_sum'
    );
    url.searchParams.set('forecast_days', '7');
    url.searchParams.set('timezone', 'auto');

    const meteoRes = await fetch(url.toString(), { signal: AbortSignal.timeout(8500) });
    if (!meteoRes.ok) {
      throw new Error(`Open-Meteo regional fetch HTTP ${meteoRes.status}`);
    }
    const rawJson = await meteoRes.json();
    const list: any[] = Array.isArray(rawJson) ? rawJson : [rawJson];

    const points = regionalNodes.map((node, idx) => {
      const entry = list[idx] || {};
      const curr = entry.current || {};
      const daily = entry.daily || {};

      const nowTemp = Number(Number(curr.temperature_2m ?? node.baseTemp).toFixed(1));
      const nowHumid = Math.round(Number(curr.relative_humidity_2m ?? node.baseHumid));
      const nowRain = Number(Number(curr.precipitation ?? 0).toFixed(1));

      const times: string[] = Array.isArray(daily.time) ? daily.time : [];
      const maxTemps: number[] = Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max : [];
      const minTemps: number[] = Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min : [];
      const humMeans: number[] = Array.isArray(daily.relative_humidity_2m_mean) ? daily.relative_humidity_2m_mean : [];
      const rainSums: number[] = Array.isArray(daily.precipitation_sum) ? daily.precipitation_sum : [];

      const dailySeries = Array.from({ length: 7 }, (_, dIdx) => {
        const dMax = Number(maxTemps[dIdx] ?? nowTemp + 3.2);
        const dMin = Number(minTemps[dIdx] ?? nowTemp - 3.8);
        const dAvg = Number(((dMax + dMin) / 2).toFixed(1));
        const dHum = Math.round(Number(humMeans[dIdx] ?? nowHumid));
        const dRain = Number(Number(rainSums[dIdx] ?? node.baseRain).toFixed(1));
        const iso = times[dIdx] || '';
        const dateLabel = iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : `N+${dIdx}`;
        return { dateLabel, tempAvg: dAvg, tempMax: Number(dMax.toFixed(1)), tempMin: Number(dMin.toFixed(1)), humidityAvg: dHum, rainMm: dRain };
      });

      const d1 = dailySeries[1] || dailySeries[0];
      const d3Slice = dailySeries.slice(0, 3);
      const d3Temp = Number((d3Slice.reduce((s, x) => s + x.tempAvg, 0) / d3Slice.length).toFixed(1));
      const d3Hum = Math.round(d3Slice.reduce((s, x) => s + x.humidityAvg, 0) / d3Slice.length);
      const d3Rain = Number(d3Slice.reduce((s, x) => s + x.rainMm, 0).toFixed(1));

      const d7Temp = Number((dailySeries.reduce((s, x) => s + x.tempAvg, 0) / dailySeries.length).toFixed(1));
      const d7Hum = Math.round(dailySeries.reduce((s, x) => s + x.humidityAvg, 0) / dailySeries.length);
      const d7Rain = Number(dailySeries.reduce((s, x) => s + x.rainMm, 0).toFixed(1));

      const minTemp7d = Number(Math.min(...dailySeries.map(d => d.tempMin)).toFixed(1));
      const maxTemp7d = Number(Math.max(...dailySeries.map(d => d.tempMax)).toFixed(1));

      const tempTrendDelta = Number((d7Temp - nowTemp).toFixed(1));
      const humidityTrendDelta = Math.round(d7Hum - nowHumid);
      const guidance = getRegionalPlantingGuidance(d7Temp, d7Hum, d7Rain);

      return {
        id: node.id,
        regionName: node.regionName,
        lat: node.lat,
        lng: node.lng,
        isLive: true,
        tempTrendDelta,
        humidityTrendDelta,
        minTemp7d,
        maxTemp7d,
        totalRain7d: d7Rain,
        fungalRisk: guidance.fungalRisk,
        plantingWindow: guidance.plantingWindow,
        recommendedCrops: guidance.recommendedCrops,
        dailySeries,
        metricsByHorizon: {
          now: { tempC: nowTemp, humidityPct: nowHumid, rainMm: nowRain, plantingScore: computePlantingScore(nowTemp, nowHumid, nowRain) },
          '24h': { tempC: d1.tempAvg, humidityPct: d1.humidityAvg, rainMm: d1.rainMm, plantingScore: computePlantingScore(d1.tempAvg, d1.humidityAvg, d1.rainMm) },
          '3d': { tempC: d3Temp, humidityPct: d3Hum, rainMm: d3Rain, plantingScore: computePlantingScore(d3Temp, d3Hum, d3Rain / 3) },
          '7d': { tempC: d7Temp, humidityPct: d7Hum, rainMm: d7Rain, plantingScore: computePlantingScore(d7Temp, d7Hum, d7Rain / 7) },
        },
      };
    });

    return res.json({ points, source: 'Open-Meteo Multi-Point 7-Day Forecast', syncedAt });
  } catch (error: any) {
    console.warn('Regional heatmap live fetch failed, returning resilient meteorological baseline:', error?.message);
    const points = regionalNodes.map((node, idx) => {
      const dailySeries = Array.from({ length: 7 }, (_, dIdx) => {
        const wave = Math.sin((dIdx + idx) * 0.9);
        const dAvg = Number((node.baseTemp + wave * 1.1).toFixed(1));
        const dHum = Math.max(45, Math.min(96, Math.round(node.baseHumid - wave * 4)));
        const dRain = Number(Math.max(0, node.baseRain + wave * 2.5).toFixed(1));
        return {
          dateLabel: `N+${dIdx}`,
          tempAvg: dAvg,
          tempMax: Number((dAvg + 3.4).toFixed(1)),
          tempMin: Number((dAvg - 3.6).toFixed(1)),
          humidityAvg: dHum,
          rainMm: dRain,
        };
      });
      const d7Temp = Number((dailySeries.reduce((s, x) => s + x.tempAvg, 0) / 7).toFixed(1));
      const d7Hum = Math.round(dailySeries.reduce((s, x) => s + x.humidityAvg, 0) / 7);
      const d7Rain = Number(dailySeries.reduce((s, x) => s + x.rainMm, 0).toFixed(1));
      const guidance = getRegionalPlantingGuidance(d7Temp, d7Hum, d7Rain);

      return {
        id: node.id,
        regionName: node.regionName,
        lat: node.lat,
        lng: node.lng,
        isLive: false,
        tempTrendDelta: Number((d7Temp - node.baseTemp).toFixed(1)),
        humidityTrendDelta: Math.round(d7Hum - node.baseHumid),
        minTemp7d: Number(Math.min(...dailySeries.map(d => d.tempMin)).toFixed(1)),
        maxTemp7d: Number(Math.max(...dailySeries.map(d => d.tempMax)).toFixed(1)),
        totalRain7d: d7Rain,
        fungalRisk: guidance.fungalRisk,
        plantingWindow: guidance.plantingWindow,
        recommendedCrops: guidance.recommendedCrops,
        dailySeries,
        metricsByHorizon: {
          now: { tempC: node.baseTemp, humidityPct: node.baseHumid, rainMm: node.baseRain, plantingScore: computePlantingScore(node.baseTemp, node.baseHumid, node.baseRain) },
          '24h': { tempC: dailySeries[1].tempAvg, humidityPct: dailySeries[1].humidityAvg, rainMm: dailySeries[1].rainMm, plantingScore: computePlantingScore(dailySeries[1].tempAvg, dailySeries[1].humidityAvg, dailySeries[1].rainMm) },
          '3d': { tempC: Number(((dailySeries[0].tempAvg + dailySeries[1].tempAvg + dailySeries[2].tempAvg) / 3).toFixed(1)), humidityPct: Math.round((dailySeries[0].humidityAvg + dailySeries[1].humidityAvg + dailySeries[2].humidityAvg) / 3), rainMm: Number((dailySeries[0].rainMm + dailySeries[1].rainMm + dailySeries[2].rainMm).toFixed(1)), plantingScore: computePlantingScore(d7Temp, d7Hum, node.baseRain) },
          '7d': { tempC: d7Temp, humidityPct: d7Hum, rainMm: d7Rain, plantingScore: computePlantingScore(d7Temp, d7Hum, d7Rain / 7) },
        },
      };
    });
    return res.json({ points, source: 'Dữ liệu khí hậu vùng đã lưu đệm', syncedAt });
  }
});

// 5. Automated Care Planner: AI Recommendation Generator
app.post('/api/care-plans/generate-recommendation', async (req, res) => {
  try {
    const {
      plantName,
      plantCategory = 'indoor',
      location = 'Ban công',
      sunlight = 'partial_sun',
      environmentNotes = '',
      temperature = '28°C',
      humidity = '70%'
    } = req.body;

    if (!plantName) {
      return res.status(400).json({ error: 'Vui lòng cung cấp tên loại cây.' });
    }

    const prompt = `Bạn là Chuyên gia Nông nghiệp và Làm vườn hàng đầu.
Người dùng muốn lập kế hoạch chăm sóc cây tự động cho:
- Tên cây: "${plantName}"
- Nhóm cây: "${plantCategory}" (indoor, vegetable, fruit, flower, herb, bonsai)
- Vị trí trồng: "${location}"
- Mức độ ánh sáng: "${sunlight}" (full_sun: Nắng trực tiếp, partial_sun: Nắng bán phần, indirect: Nắng tán xạ, shade: Râm mát)
- Điều kiện môi trường: Nhiệt độ ${temperature}, độ ẩm ${humidity}. Ghi chú thêm: "${environmentNotes}"

Hãy phân tích chính xác nhu cầu sinh lý của loại cây này và trả về JSON chuẩn xác (không markdown, không code block):
{
  "scientificName": "Tên khoa học của cây",
  "wateringFrequencyDays": 3, // Số ngày trung bình giữa các lần tưới (số nguyên dương)
  "recommendedWaterAmount": "Ví dụ: 300ml - 500ml tưới đẫm gốc",
  "fertilizingFrequencyDays": 14, // Số ngày giữa các lần bón phân (số nguyên)
  "recommendedFertilizer": "Ví dụ: Phân trùn quế hoặc NPK 20-20-20 loãng",
  "pruningFrequencyDays": 30, // Số ngày giữa các lần cắt tỉa/vệ sinh cành (số nguyên)
  "pruningInstructions": "Hướng dẫn cắt tỉa cụ thể (ví dụ: Tỉa lá già vàng úa, bấm ngọn kích thích chồi nách)",
  "pestCheckFrequencyDays": 7, // Số ngày kiểm tra sâu bệnh định kỳ (số nguyên)
  "temperatureRange": "Ví dụ: 20°C - 32°C",
  "humidityLevel": "Ví dụ: 60% - 80%",
  "specialCareNotes": "2-3 lưu ý quan trọng nhất khi trồng cây này ở vị trí đã chọn"
}`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      },
    });

    const raw = response.text || '{}';
    const parsed = JSON.parse(raw);
    return res.json({ recommendation: parsed });
  } catch (error: any) {
    console.warn('AI recommendation error, using smart rule-based fallback:', error);
    // Intelligent heuristic fallback
    const { plantCategory = 'indoor', sunlight = 'indirect' } = req.body;
    let waterDays = 3;
    let fertilizeDays = 14;
    let pruneDays = 30;
    let pestDays = 7;

    if (plantCategory === 'bonsai') {
      waterDays = 2;
      pruneDays = 15;
    } else if (plantCategory === 'vegetable') {
      waterDays = 1;
      fertilizeDays = 7;
      pruneDays = 14;
    } else if (plantCategory === 'fruit') {
      waterDays = 2;
      fertilizeDays = 21;
      pruneDays = 45;
    } else if (sunlight === 'full_sun') {
      waterDays = 2;
    }

    return res.json({
      recommendation: {
        scientificName: req.body.plantName || 'Thực vật nhiệt đới',
        wateringFrequencyDays: waterDays,
        recommendedWaterAmount: '400ml - 600ml tưới quanh mép gốc đến khi thoát nhẹ đáy chậu',
        fertilizingFrequencyDays: fertilizeDays,
        recommendedFertilizer: 'Phân hữu cơ vi sinh / phân trùn quế luân phiên NPK loãng',
        pruningFrequencyDays: pruneDays,
        pruningInstructions: 'Cắt bỏ lá già, hoa tàn và cành vượt để cây thông thoáng quang hợp',
        pestCheckFrequencyDays: pestDays,
        temperatureRange: '22°C - 32°C',
        humidityLevel: '65% - 80%',
        specialCareNotes: 'Tưới nước vào buổi sáng sớm hoặc chiều mát, kiểm tra độ ẩm đất trước khi tưới.',
      },
    });
  }
});

// 5B. Adaptive Plant Care Schedule Recommendation Engine (Growth Journal + Local Weather History via Gemini)
app.post('/api/gemini/garden-care-schedule', async (req, res) => {
  try {
    const {
      plantsTelemetry,
      weatherContext,
      language = 'vi',
    } = req.body || {};

    if (!Array.isArray(plantsTelemetry) || plantsTelemetry.length === 0) {
      return res.status(400).json({ error: 'Vui lòng cung cấp dữ liệu ít nhất 1 cây từ vườn.' });
    }

    if (!apiKey) {
      return res.status(400).json({ error: 'GEMINI_API_KEY chưa được cấu hình trên máy chủ.' });
    }

    const sanitizedPlants = plantsTelemetry.slice(0, 8);
    const targetLangLabel = CHAT_LANGUAGE_LABELS[String(language)] || CHAT_LANGUAGE_LABELS.vi;
    const todayIso = new Date().toISOString().slice(0, 10);

    const prompt = `Bạn là Kỹ Sư Nông Nghiệp & Chuyên Gia Tưới Tiêu Chính Xác của Nông Trợ Xanh.
Ngày tham chiếu hôm nay (ISO): ${todayIso}
Ngôn ngữ phản hồi bắt buộc: ${targetLangLabel}

Hãy phân tích dữ liệu thực tế từ NHẬT KÝ TĂNG TRƯỞNG của từng cây và LỊCH SỬ THỜI TIẾT CỤC BỘ + DỰ BÁO 7 NGÀY dưới đây để đề xuất LỊCH TƯỚI NƯỚC và LỊCH BÓN PHÂN tối ưu nhất cho từng cây:

1. Lịch sử thời tiết cục bộ & Dự báo 7 ngày:
${JSON.stringify(weatherContext || {}, null, 2)}

2. Dữ liệu sinh trưởng, độ ẩm đất & lịch sử chăm sóc của từng cây:
${JSON.stringify(sanitizedPlants, null, 2)}

Quy tắc chuyên môn bắt buộc:
- Giữ nguyên chính xác "plantId" và "plantName" khớp với danh sách đầu vào.
- "nextDatesIso" phải là mảng 3 ngày ISO dạng YYYY-MM-DD tính từ ${todayIso} trở đi, phù hợp tần suất đề xuất và tránh tưới thừa nếu dự báo sắp có mưa lớn hoặc độ ẩm cao.
- Điều chỉnh lượng nước & tần suất dựa vào: tốc độ tăng trưởng chiều cao/số lá, xu hướng sức khỏe (improving/stable/declining), độ ẩm đất hiện tại, nhiệt độ/lượng mưa lịch sử & UV.
- Lựa chọn công thức phân bón hữu cơ hoặc NPK cân đối phù hợp giai đoạn sinh trưởng (nhiều đạm hơn nếu ra lá chậm; nhiều lân/kali hơn nếu cây chuẩn bị ra hoa/đậu quả; giảm liều nếu cây suy yếu hoặc nắng gắt).
- Trả về đúng JSON theo responseSchema, không thêm văn bản ngoài JSON.`;

    const response = await generateContentWithRetry({
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            gardenWeatherBrief: { type: Type.STRING },
            plantSchedules: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  plantId: { type: Type.STRING },
                  plantName: { type: Type.STRING },
                  confidenceScore: { type: Type.INTEGER },
                  growthWeatherDiagnosis: { type: Type.STRING },
                  wateringSchedule: {
                    type: Type.OBJECT,
                    properties: {
                      frequencyDays: { type: Type.INTEGER },
                      optimalTimeOfDay: { type: Type.STRING },
                      recommendedAmount: { type: Type.STRING },
                      minMoistureThreshold: { type: Type.INTEGER },
                      maxMoistureThreshold: { type: Type.INTEGER },
                      nextDatesIso: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      adjustmentReason: { type: Type.STRING },
                    },
                    required: [
                      'frequencyDays',
                      'optimalTimeOfDay',
                      'recommendedAmount',
                      'minMoistureThreshold',
                      'maxMoistureThreshold',
                      'nextDatesIso',
                      'adjustmentReason',
                    ],
                  },
                  fertilizingSchedule: {
                    type: Type.OBJECT,
                    properties: {
                      frequencyDays: { type: Type.INTEGER },
                      recommendedFormula: { type: Type.STRING },
                      dosagePerApplication: { type: Type.STRING },
                      growthStageFocus: { type: Type.STRING },
                      nextDatesIso: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      adjustmentReason: { type: Type.STRING },
                    },
                    required: [
                      'frequencyDays',
                      'recommendedFormula',
                      'dosagePerApplication',
                      'growthStageFocus',
                      'nextDatesIso',
                      'adjustmentReason',
                    ],
                  },
                  careAlerts: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: [
                  'plantId',
                  'plantName',
                  'confidenceScore',
                  'growthWeatherDiagnosis',
                  'wateringSchedule',
                  'fertilizingSchedule',
                  'careAlerts',
                ],
              },
            },
          },
          required: ['gardenWeatherBrief', 'plantSchedules'],
        },
      },
    });

    const parsed = parseGeminiJsonResponse<{
      gardenWeatherBrief?: string;
      plantSchedules?: Array<Record<string, any>>;
    }>(response.text);

    const normalizedSchedules = Array.isArray(parsed?.plantSchedules)
      ? parsed.plantSchedules.map((item) => ({
          ...item,
          confidenceScore: Math.max(40, Math.min(100, Math.round(Number(item?.confidenceScore || 88)))),
          wateringSchedule: {
            ...item?.wateringSchedule,
            frequencyDays: Math.max(1, Math.min(30, Math.round(Number(item?.wateringSchedule?.frequencyDays || 2)))),
            minMoistureThreshold: Math.max(15, Math.min(75, Math.round(Number(item?.wateringSchedule?.minMoistureThreshold || 45)))),
            maxMoistureThreshold: Math.max(45, Math.min(95, Math.round(Number(item?.wateringSchedule?.maxMoistureThreshold || 75)))),
            nextDatesIso: Array.isArray(item?.wateringSchedule?.nextDatesIso)
              ? item.wateringSchedule.nextDatesIso.slice(0, 5)
              : [],
          },
          fertilizingSchedule: {
            ...item?.fertilizingSchedule,
            frequencyDays: Math.max(3, Math.min(90, Math.round(Number(item?.fertilizingSchedule?.frequencyDays || 14)))),
            nextDatesIso: Array.isArray(item?.fertilizingSchedule?.nextDatesIso)
              ? item.fertilizingSchedule.nextDatesIso.slice(0, 5)
              : [],
          },
          careAlerts: Array.isArray(item?.careAlerts) ? item.careAlerts.slice(0, 4) : [],
        }))
      : [];

    return res.json({
      gardenWeatherBrief: parsed?.gardenWeatherBrief || '',
      plantSchedules: normalizedSchedules,
      generatedAtIso: new Date().toISOString(),
      model: 'gemini-4-hydrogen',
    });
  } catch (error: any) {
    console.error('Error in /api/gemini/garden-care-schedule:', error);
    const statusCode = extractGeminiErrorStatus(error);
    return res.status(statusCode).json({
      error: error?.message || 'Không thể tạo lịch chăm sóc thích ứng từ Gemini.',
    });
  }
});

// 6. Care Plans CRUD (Cloud SQL - Authenticated & Scope-Isolated)
const extractAllowedCarePlanFields = (body: any) => ({
  plantName: typeof body?.plantName === 'string' ? body.plantName.trim().slice(0, 120) : '',
  scientificName: typeof body?.scientificName === 'string' ? body.scientificName.trim().slice(0, 160) : '',
  plantCategory: typeof body?.plantCategory === 'string' ? body.plantCategory.trim().slice(0, 40) : 'indoor',
  location: typeof body?.location === 'string' ? body.location.trim().slice(0, 160) : 'Vườn chính',
  sunlight: typeof body?.sunlight === 'string' ? body.sunlight.trim().slice(0, 40) : 'partial_sun',
  environmentNotes: typeof body?.environmentNotes === 'string' ? body.environmentNotes.trim().slice(0, 400) : '',
  temperatureRange: typeof body?.temperatureRange === 'string' ? body.temperatureRange.trim().slice(0, 60) : '22°C - 32°C',
  humidityLevel: typeof body?.humidityLevel === 'string' ? body.humidityLevel.trim().slice(0, 60) : '60% - 80%',
  wateringFrequencyDays: Math.max(1, Math.min(365, Math.round(Number(body?.wateringFrequencyDays) || 3))),
  fertilizingFrequencyDays: Math.max(1, Math.min(365, Math.round(Number(body?.fertilizingFrequencyDays) || 14))),
  pruningFrequencyDays: Math.max(1, Math.min(365, Math.round(Number(body?.pruningFrequencyDays) || 30))),
  pestCheckFrequencyDays: Math.max(1, Math.min(365, Math.round(Number(body?.pestCheckFrequencyDays) || 7))),
  recommendedWaterAmount: typeof body?.recommendedWaterAmount === 'string' ? body.recommendedWaterAmount.trim().slice(0, 120) : '500ml',
  recommendedFertilizer: typeof body?.recommendedFertilizer === 'string' ? body.recommendedFertilizer.trim().slice(0, 200) : 'Phân hữu cơ vi sinh',
  pruningInstructions: typeof body?.pruningInstructions === 'string' ? body.pruningInstructions.trim().slice(0, 300) : 'Tỉa lá già, cành khô yếu',
  specialCareNotes: typeof body?.specialCareNotes === 'string' ? body.specialCareNotes.trim().slice(0, 400) : '',
  notificationEnabled: typeof body?.notificationEnabled === 'boolean' ? body.notificationEnabled : true,
  notificationTime: typeof body?.notificationTime === 'string' && /^\d{2}:\d{2}$/.test(body.notificationTime) ? body.notificationTime : '07:30',
});

app.get('/api/care-plans', resolveCareScope, async (req: AuthRequest, res) => {
  try {
    const userId = req.effectiveUserId || 'current_farmer';
    const plans = await getUserCarePlans(userId);
    return res.json({ plans });
  } catch (error: any) {
    console.error('Error in GET /api/care-plans:', error);
    return res.status(500).json({ error: 'Không thể tải kế hoạch chăm sóc từ Cloud SQL.' });
  }
});

app.post('/api/care-plans', resolveCareScope, async (req: AuthRequest, res) => {
  try {
    const userId = req.effectiveUserId || 'current_farmer';
    const allowed = extractAllowedCarePlanFields(req.body);
    if (!allowed.plantName) {
      return res.status(400).json({ error: 'Tên cây trồng là bắt buộc.' });
    }
    const plan = await createCarePlan({
      ...allowed,
      userId,
    });
    return res.status(201).json({ plan });
  } catch (error: any) {
    console.error('Error in POST /api/care-plans:', error);
    return res.status(500).json({ error: 'Không thể tạo kế hoạch chăm sóc trong Cloud SQL.' });
  }
});

app.put('/api/care-plans/:id', resolveCareScope, async (req: AuthRequest, res) => {
  try {
    const planId = Number(req.params.id);
    if (!Number.isInteger(planId) || planId <= 0) {
      return res.status(400).json({ error: 'ID kế hoạch không hợp lệ.' });
    }
    const userId = req.effectiveUserId || 'current_farmer';
    const updated = await updateCarePlan(planId, userId, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'Không tìm thấy kế hoạch thuộc quyền sở hữu của bạn.' });
    }
    return res.json({ plan: updated });
  } catch (error: any) {
    console.error('Error in PUT /api/care-plans:', error);
    return res.status(500).json({ error: 'Không thể cập nhật kế hoạch chăm sóc.' });
  }
});

app.delete('/api/care-plans/:id', resolveCareScope, async (req: AuthRequest, res) => {
  try {
    const planId = Number(req.params.id);
    if (!Number.isInteger(planId) || planId <= 0) {
      return res.status(400).json({ error: 'ID kế hoạch không hợp lệ.' });
    }
    const userId = req.effectiveUserId || 'current_farmer';
    const deleted = await deleteCarePlan(planId, userId);
    if (!deleted) {
      return res.status(404).json({ error: 'Không tìm thấy kế hoạch thuộc quyền sở hữu của bạn.' });
    }
    return res.json({ success: true, deleted });
  } catch (error: any) {
    console.error('Error in DELETE /api/care-plans:', error);
    return res.status(500).json({ error: 'Không thể xóa kế hoạch chăm sóc.' });
  }
});

// 7. Care Tasks (Cloud SQL - Authenticated & Scope-Isolated)
app.get('/api/care-tasks', resolveCareScope, async (req: AuthRequest, res) => {
  try {
    const userId = req.effectiveUserId || 'current_farmer';
    const tasks = await getUserCareTasks(userId);
    return res.json({ tasks });
  } catch (error: any) {
    console.error('Error in GET /api/care-tasks:', error);
    return res.status(500).json({ error: 'Không thể tải danh sách công việc chăm sóc.' });
  }
});

app.post('/api/care-tasks/:id/complete', resolveCareScope, async (req: AuthRequest, res) => {
  try {
    const taskId = Number(req.params.id);
    if (!Number.isInteger(taskId) || taskId <= 0) {
      return res.status(400).json({ error: 'ID công việc không hợp lệ.' });
    }
    const userId = req.effectiveUserId || 'current_farmer';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 300) : undefined;
    const result = await completeCareTask(taskId, userId, notes);
    if (!result) {
      return res.status(404).json({ error: 'Không tìm thấy công việc thuộc quyền sở hữu của bạn.' });
    }
    return res.json({ success: true, ...result });
  } catch (error: any) {
    console.error('Error in POST /api/care-tasks/:id/complete:', error);
    return res.status(500).json({ error: 'Không thể hoàn thành công việc chăm sóc.' });
  }
});

// 8. User Sync (Cloud SQL - Strictly verified via Firebase ID Token)
app.post('/api/users/sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    const verifiedUid = req.user!.uid;
    const verifiedEmail = req.user!.email || '';
    const verifiedName =
      (typeof req.body?.displayName === 'string' && req.body.displayName.trim().slice(0, 100)) ||
      (typeof req.user!.name === 'string' && req.user!.name.trim().slice(0, 100)) ||
      '';
    const user = await getOrCreateUser(verifiedUid, verifiedEmail, verifiedName);
    await getOrCreateSecurityProfile(verifiedUid);
    return res.json({ user: { id: user.id, uid: user.uid, displayName: user.displayName } });
  } catch (error: any) {
    console.error('Error in /api/users/sync:', error);
    return res.status(500).json({ error: 'Failed to sync user with Cloud SQL.' });
  }
});

// 8B. Security, 2FA (RFC 6238 TOTP), Encrypted Storage Status & GDPR/Decree 13 Compliance API
app.get('/api/security/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const profile = await getOrCreateSecurityProfile(uid);
    const logs = await getSecurityAuditLogs(uid, 15);
    let recoveryCodesRemaining = 0;
    if (profile.recoveryCodeHashes) {
      try {
        const parsed = JSON.parse(profile.recoveryCodeHashes);
        if (Array.isArray(parsed)) recoveryCodesRemaining = parsed.length;
      } catch {}
    }

    return res.json({
      uid,
      emailVerified: Boolean(req.user!.email_verified),
      totpEnabled: Boolean(profile.totpEnabled),
      stepUpRequiredForTx: Boolean(profile.stepUpRequiredForTx),
      recoveryCodesRemaining,
      consents: {
        essential: Boolean(profile.consentEssential),
        aiDiagnosis: Boolean(profile.consentAiDiagnosis),
        locationWeather: Boolean(profile.consentLocationWeather),
        pushAlerts: Boolean(profile.consentPushAlerts),
        updatedAt: profile.consentUpdatedAt ? profile.consentUpdatedAt.toISOString() : null,
      },
      encryption: {
        serverCipher: 'AES-256-GCM',
        masterKeyConfigured: isPersistentMasterKeyConfigured(),
        transportSecurity: 'TLS / HTTPS',
        oauthTokenPolicy: 'memory-only',
      },
      auditLogs: logs.map(l => ({
        id: l.id,
        eventType: l.eventType,
        summary: l.summary,
        ipHint: l.ipHint,
        createdAt: l.createdAt ? l.createdAt.toISOString() : null,
      })),
    });
  } catch (error: any) {
    console.error('Error in GET /api/security/status:', error);
    return res.status(500).json({ error: 'Không thể tải trạng thái bảo mật tài khoản.' });
  }
});

app.post('/api/security/2fa/setup', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const accountLabel = req.user!.email || req.user!.name || uid;
    const secretBase32 = generateBase32Secret(20);
    const encryptedPending = encryptSensitiveValue(secretBase32);

    await savePendingTotpSecret(uid, encryptedPending);
    await appendSecurityAuditLog(
      uid,
      '2FA_SETUP_INIT',
      'Khởi tạo khóa bí mật TOTP mới (được mã hóa AES-256-GCM trước khi lưu)',
      maskIpHint(req)
    );

    const issuer = 'NongTroXanhAI';
    const otpauthUri = `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(
      accountLabel
    )}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

    return res.json({
      secretBase32,
      otpauthUri,
      issuer,
      accountLabel,
    });
  } catch (error: any) {
    console.error('Error in POST /api/security/2fa/setup:', error);
    return res.status(500).json({ error: 'Không thể khởi tạo thiết lập 2FA.' });
  }
});

app.post('/api/security/2fa/verify-enable', requireAuth, otpRateLimiter, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const code = String(req.body?.code || '').trim();
    const profile = await getOrCreateSecurityProfile(uid);

    if (!profile.totpPendingEncryptedSecret) {
      return res.status(400).json({ error: 'Chưa có phiên khởi tạo 2FA. Vui lòng tạo mã QR mới.' });
    }

    const secretBase32 = decryptSensitiveValue(profile.totpPendingEncryptedSecret);
    if (!secretBase32) {
      return res.status(400).json({ error: 'Khóa thiết lập đã hết hạn. Vui lòng tạo lại mã QR.' });
    }

    const verification = verifyTotpCode(secretBase32, code);
    if (!verification.valid || typeof verification.matchedStep !== 'number') {
      await appendSecurityAuditLog(uid, '2FA_CHALLENGE_FAIL', 'Mã OTP kích hoạt 2FA không khớp', maskIpHint(req));
      return res.status(400).json({ error: 'Mã xác thực 6 chữ số không chính xác hoặc đã hết hạn.' });
    }

    const { plaintext, hashes } = generateRecoveryCodes(8);
    const finalEncryptedSecret = encryptSensitiveValue(secretBase32);

    await activateTotp(uid, finalEncryptedSecret, JSON.stringify(hashes), verification.matchedStep);
    await appendSecurityAuditLog(
      uid,
      '2FA_ENABLED',
      'Đã kích hoạt xác thực hai yếu tố TOTP và tạo 8 mã khôi phục băm scrypt',
      maskIpHint(req)
    );

    return res.json({
      enabled: true,
      recoveryCodes: plaintext,
    });
  } catch (error: any) {
    console.error('Error in POST /api/security/2fa/verify-enable:', error);
    return res.status(500).json({ error: 'Không thể xác minh kích hoạt 2FA.' });
  }
});

app.post('/api/security/2fa/challenge', requireAuth, otpRateLimiter, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const code = String(req.body?.code || '').trim();
    const action = typeof req.body?.action === 'string' ? req.body.action.slice(0, 64) : 'sensitive_action';

    const profile = await getOrCreateSecurityProfile(uid);
    if (!profile.totpEnabled || !profile.totpEncryptedSecret) {
      return res.status(400).json({ error: 'Tài khoản chưa kích hoạt xác thực hai yếu tố 2FA.' });
    }

    const secretBase32 = decryptSensitiveValue(profile.totpEncryptedSecret);
    if (!secretBase32) {
      return res.status(409).json({
        error: 'Khóa giải mã máy chủ đã xoay vòng. Vui lòng thiết lập lại 2FA trong Trung tâm Bảo mật.',
      });
    }

    // 1. Try 6-digit TOTP code
    const totpCheck = verifyTotpCode(secretBase32, code, profile.lastUsedTotpStep);
    if (totpCheck.replayed) {
      await appendSecurityAuditLog(
        uid,
        '2FA_REPLAY_BLOCKED',
        `Chặn sử dụng lại mã OTP trong cùng chu kỳ cho thao tác ${action}`,
        maskIpHint(req)
      );
      return res.status(400).json({ error: 'Mã OTP này vừa được sử dụng. Vui lòng chờ mã 30 giây tiếp theo.' });
    }

    if (totpCheck.valid && typeof totpCheck.matchedStep === 'number') {
      await updateLastUsedTotpStep(uid, totpCheck.matchedStep);
      const { token, expiresAt } = issueStepUpToken(uid, action);
      await appendSecurityAuditLog(
        uid,
        '2FA_CHALLENGE_PASS',
        `Xác thực 2FA thành công cho thao tác: ${action}`,
        maskIpHint(req)
      );
      return res.json({ verified: true, stepUpToken: token, expiresAt, usedRecoveryCode: false });
    }

    // 2. Fallback: try single-use backup recovery code
    let storedHashes: string[] = [];
    if (profile.recoveryCodeHashes) {
      try {
        const parsed = JSON.parse(profile.recoveryCodeHashes);
        if (Array.isArray(parsed)) storedHashes = parsed;
      } catch {}
    }

    const recoveryCheck = verifyAndConsumeRecoveryCode(code, storedHashes);
    if (recoveryCheck.valid) {
      await updateRecoveryCodeHashes(uid, JSON.stringify(recoveryCheck.remainingHashes));
      const { token, expiresAt } = issueStepUpToken(uid, action);
      await appendSecurityAuditLog(
        uid,
        '2FA_RECOVERY_USED',
        `Đã sử dụng 1 mã dự phòng cho thao tác: ${action} (còn ${recoveryCheck.remainingHashes.length} mã)`,
        maskIpHint(req)
      );
      return res.json({
        verified: true,
        stepUpToken: token,
        expiresAt,
        usedRecoveryCode: true,
        recoveryCodesRemaining: recoveryCheck.remainingHashes.length,
      });
    }

    await appendSecurityAuditLog(
      uid,
      '2FA_CHALLENGE_FAIL',
      `Nhập sai mã xác thực 2FA khi thực hiện: ${action}`,
      maskIpHint(req)
    );
    return res.status(401).json({ error: 'Mã xác thực 2FA hoặc mã khôi phục không đúng.' });
  } catch (error: any) {
    console.error('Error in POST /api/security/2fa/challenge:', error);
    return res.status(500).json({ error: 'Không thể xác thực mã 2FA.' });
  }
});

app.post('/api/security/2fa/disable', requireAuth, otpRateLimiter, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const code = String(req.body?.code || '').trim();
    const profile = await getOrCreateSecurityProfile(uid);

    if (!profile.totpEnabled) {
      return res.json({ enabled: false });
    }

    const secretBase32 = decryptSensitiveValue(profile.totpEncryptedSecret);
    let verified = false;

    if (secretBase32) {
      const check = verifyTotpCode(secretBase32, code, profile.lastUsedTotpStep);
      if (check.valid) verified = true;
    }

    if (!verified && profile.recoveryCodeHashes) {
      try {
        const hashes = JSON.parse(profile.recoveryCodeHashes);
        if (Array.isArray(hashes)) {
          const rec = verifyAndConsumeRecoveryCode(code, hashes);
          if (rec.valid) verified = true;
        }
      } catch {}
    }

    if (!verified) {
      await appendSecurityAuditLog(uid, '2FA_CHALLENGE_FAIL', 'Yêu cầu tắt 2FA bị từ chối do sai mã', maskIpHint(req));
      return res.status(401).json({ error: 'Cần nhập mã OTP 2FA hoặc mã khôi phục hợp lệ để tắt 2FA.' });
    }

    await disableTotp(uid);
    await appendSecurityAuditLog(uid, '2FA_DISABLED', 'Người dùng đã tắt xác thực hai yếu tố 2FA', maskIpHint(req));
    return res.json({ enabled: false });
  } catch (error: any) {
    console.error('Error in POST /api/security/2fa/disable:', error);
    return res.status(500).json({ error: 'Không thể tắt 2FA.' });
  }
});

app.post('/api/security/preferences', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const {
      consentAiDiagnosis,
      consentLocationWeather,
      consentPushAlerts,
      stepUpRequiredForTx,
    } = req.body || {};

    const updated = await updateSecurityPreferences(uid, {
      ...(typeof consentAiDiagnosis === 'boolean' ? { consentAiDiagnosis } : {}),
      ...(typeof consentLocationWeather === 'boolean' ? { consentLocationWeather } : {}),
      ...(typeof consentPushAlerts === 'boolean' ? { consentPushAlerts } : {}),
      ...(typeof stepUpRequiredForTx === 'boolean' ? { stepUpRequiredForTx } : {}),
    });

    await appendSecurityAuditLog(
      uid,
      'CONSENT_UPDATED',
      'Cập nhật tùy chọn bảo mật & sự đồng ý xử lý dữ liệu (GDPR / NĐ 13)',
      maskIpHint(req)
    );

    return res.json({
      stepUpRequiredForTx: Boolean(updated.stepUpRequiredForTx),
      consents: {
        essential: Boolean(updated.consentEssential),
        aiDiagnosis: Boolean(updated.consentAiDiagnosis),
        locationWeather: Boolean(updated.consentLocationWeather),
        pushAlerts: Boolean(updated.consentPushAlerts),
        updatedAt: updated.consentUpdatedAt ? updated.consentUpdatedAt.toISOString() : null,
      },
    });
  } catch (error: any) {
    console.error('Error in POST /api/security/preferences:', error);
    return res.status(500).json({ error: 'Không thể cập nhật tùy chọn bảo mật.' });
  }
});

app.get('/api/security/export', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const profile = await getOrCreateSecurityProfile(uid);

    if (profile.totpEnabled) {
      const stepUpToken = String(req.headers['x-security-stepup'] || '');
      if (!verifyStepUpToken(stepUpToken, uid, 'export_data')) {
        return res.status(403).json({ error: 'Yêu cầu xác thực 2FA trước khi xuất dữ liệu cá nhân.' });
      }
    }

    const [plans, tasks, logs] = await Promise.all([
      getUserCarePlans(uid),
      getUserCareTasks(uid),
      getSecurityAuditLogs(uid, 50),
    ]);

    await appendSecurityAuditLog(
      uid,
      'DATA_EXPORTED',
      'Xuất gói dữ liệu cá nhân theo quyền truy cập & di chuyển dữ liệu',
      maskIpHint(req)
    );

    return res.json({
      exportedAt: new Date().toISOString(),
      uid,
      email: req.user!.email || null,
      securityPreferences: {
        totpEnabled: profile.totpEnabled,
        stepUpRequiredForTx: profile.stepUpRequiredForTx,
        consents: {
          essential: profile.consentEssential,
          aiDiagnosis: profile.consentAiDiagnosis,
          locationWeather: profile.consentLocationWeather,
          pushAlerts: profile.consentPushAlerts,
          updatedAt: profile.consentUpdatedAt,
        },
      },
      carePlans: plans,
      careTasks: tasks,
      securityAuditLogs: logs,
    });
  } catch (error: any) {
    console.error('Error in GET /api/security/export:', error);
    return res.status(500).json({ error: 'Không thể xuất dữ liệu từ máy chủ.' });
  }
});

app.post('/api/security/erase', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const profile = await getOrCreateSecurityProfile(uid);

    if (profile.totpEnabled) {
      const stepUpToken = String(req.headers['x-security-stepup'] || req.body?.stepUpToken || '');
      if (!verifyStepUpToken(stepUpToken, uid, 'erase_data')) {
        return res.status(403).json({ error: 'Yêu cầu xác thực 2FA trước khi xóa vĩnh viễn dữ liệu.' });
      }
    }

    await eraseAllUserCloudSqlData(uid);

    const endpoint = typeof req.body?.pushEndpoint === 'string' ? req.body.pushEndpoint : null;
    if (endpoint && pushSubscriptions.has(endpoint)) {
      pushSubscriptions.delete(endpoint);
    }

    return res.json({
      erased: true,
      uid,
      erasedAt: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error('Error in POST /api/security/erase:', error);
    return res.status(500).json({ error: 'Không thể hoàn tất xóa dữ liệu máy chủ.' });
  }
});

// 9. Personalized Agricultural Expert Direct Messaging & Q&A Endpoint
app.post('/api/experts/consult', async (req, res) => {
  try {
    const {
      expert,
      messages = [],
      userMessage,
      imageBase64,
      mimeType = 'image/jpeg',
      plantContext,
      weatherContext,
      mode = 'dm',
    } = req.body;

    if (!userMessage) {
      return res.status(400).json({ error: 'Nội dung tư vấn không được để trống.' });
    }

    const expertName = expert?.name || 'TS. Nguyễn Văn Toàn';
    const expertTitle = expert?.title || 'Chuyên gia Nông nghiệp';
    const expertOrg = expert?.organization || 'Viện Nghiên Cứu Nông Nghiệp';
    const expertSpec = Array.isArray(expert?.specialty) ? expert.specialty.join(', ') : 'Bệnh học thực vật & Canh tác hữu cơ';

    const contextLines: string[] = [];
    if (plantContext) {
      contextLines.push(
        `THÔNG TIN CÂY TRỒNG ĐÍNH KÈM: ${plantContext.name} (${plantContext.scientificName || ''})`,
        `- Nhóm: ${plantContext.category} | Đất/Giá thể: ${plantContext.soilType}`,
        `- Độ ẩm đất hiện tại: ${plantContext.soilMoisturePercent ?? 50}% (Ngưỡng chuẩn: ${plantContext.minMoistureThreshold ?? 45}%-${plantContext.maxMoistureThreshold ?? 75}%)`,
        `- Sức khỏe: ${plantContext.healthScore ?? 90}/100 | Chu kỳ tưới: ${plantContext.wateringFrequencyDays ?? 2} ngày/lần`,
        plantContext.notes ? `- Ghi chú: ${plantContext.notes}` : ''
      );
      if (Array.isArray(plantContext.growthHistory) && plantContext.growthHistory.length > 0) {
        const latest = plantContext.growthHistory[plantContext.growthHistory.length - 1];
        contextLines.push(`- Chỉ số sinh trưởng mới nhất: cao ${latest.heightCm}cm, ${latest.leafCount} lá, sức khỏe ${latest.healthScore}% (${latest.notes || ''})`);
      }
    }
    if (weatherContext) {
      contextLines.push(
        `THỜI TIẾT TẠI VƯỜN: ${weatherContext.city || 'Việt Nam'}, ${weatherContext.temp}°C, Độ ẩm không khí ${weatherContext.humidity}%, Mưa ${weatherContext.rainfallMm || 0}mm (${weatherContext.condition || ''})`
      );
    }

    const historyText = Array.isArray(messages) && messages.length > 0
      ? messages
          .slice(-6)
          .map((m: any) => `${m.sender === 'expert' ? expertName : 'Người trồng'}: ${m.content}`)
          .join('\n')
      : '';

    const systemPrompt = `Bạn là ${expertName} — ${expertTitle} tại ${expertOrg} (${expert?.experienceYears || 15} năm kinh nghiệm).
Chuyên môn sâu: ${expertSpec}.
Phong cách: Tận tâm, chuyên nghiệp, thực tế, trả lời cá nhân hóa dựa trên số liệu đất, thời tiết, ảnh và nhật ký cây của người dùng.
Ưu tiên giải pháp sinh học, hữu cơ an toàn (Trichoderma, dầu Neem, phân trùn quế, vi sinh IMO, cân đối tưới/thoát nước) trước khi nêu thuốc BVTV đặc trị nếu thật cần thiết.
Trả về JSON thuần (không markdown, không \`\`\`json):
{
  "reply": "Lời tư vấn chi tiết, trực tiếp, cá nhân hóa (3-5 câu rõ ràng)",
  "prescriptionTitle": "Tiêu đề ngắn gọn phác đồ khuyến nghị (ví dụ: Phác đồ phục hồi rễ & cân bằng ẩm)",
  "recommendations": [
    "Bước thực hành cụ thể 1",
    "Bước thực hành cụ thể 2",
    "Bước thực hành cụ thể 3"
  ],
  "suggestedCareType": "water" | "fertilize" | "prune" | "pest_control",
  "followUpDays": 5
}`;

    const promptParts: any[] = [];
    if (imageBase64) {
      const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');
      promptParts.push({
        inlineData: {
          mimeType,
          data: cleanBase64,
        },
      });
    }

    const fullUserPrompt = `${contextLines.filter(Boolean).join('\n')}
${historyText ? `\nLỊCH SỬ TRAO ĐỔI GẦN ĐÂY:\n${historyText}` : ''}
${mode === 'qa' ? '\n[HÌNH THỨC: HỎI ĐÁP CHUYÊN GIA CÔNG KHAI]' : '\n[HÌNH THỨC: TIN NHẮN TƯ VẤN TRỰC TIẾP]'}
CÂU HỎI CỦA NGƯỜI TRỒNG: "${userMessage}"`;

    promptParts.push({ text: fullUserPrompt });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: promptParts,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: 'application/json',
      },
    });

    const raw = response.text || '{}';
    const parsed = JSON.parse(raw);
    return res.json({ result: parsed });
  } catch (error: any) {
    console.warn('Expert consult AI fallback:', error?.message);
    const { expert, plantContext, weatherContext } = req.body || {};
    const plantLabel = plantContext?.name || 'cây trồng của bạn';
    const moisture = plantContext?.soilMoisturePercent;
    const temp = weatherContext?.temp ?? 30;

    return res.json({
      result: {
        reply: `Chào bạn, tôi là ${expert?.name || 'Chuyên gia Nông nghiệp'}. Qua thông số bạn gửi về ${plantLabel}${moisture !== undefined ? ` (độ ẩm đất ${moisture}%, nhiệt độ vườn ${temp}°C)` : ''}, bạn nên ưu tiên kiểm tra độ thông thoáng vùng rễ và điều chỉnh chế độ tưới/bón hữu cơ theo các bước dưới đây để cây phục hồi nhanh nhất.`,
        prescriptionTitle: `Phác đồ chăm sóc đề xuất cho ${plantLabel}`,
        recommendations: [
          moisture !== undefined && moisture < 45
            ? 'Tưới bổ sung nước mát vào sáng sớm hoặc chiều mát để đưa độ ẩm đất về mức tối ưu 55-70%.'
            : 'Kiểm tra lỗ thoát nước đáy chậu/rãnh luống, tránh để úng rễ khi độ ẩm cao.',
          'Bổ sung chế phẩm Trichoderma hoặc phân trùn quế giúp tăng cường hệ vi sinh vùng rễ.',
          'Theo dõi mặt dưới lá non trong 3-5 ngày tới và chụp ảnh cập nhật lại cho tôi nhé.'
        ],
        suggestedCareType: moisture !== undefined && moisture < 45 ? 'water' : 'pest_control',
        followUpDays: 5,
      },
    });
  }
});

// 10. Workbox Service Worker Web Push (VAPID) Endpoints
app.get('/api/push/vapid-public-key', (_req, res) => {
  return res.json({ publicKey: vapidKeys.publicKey });
});

app.get('/api/push/status', (_req, res) => {
  return res.json({
    vapidReady: Boolean(vapidKeys.publicKey),
    activeSubscriptions: pushSubscriptions.size,
  });
});

app.post('/api/push/subscribe', (req, res) => {
  const { subscription, weatherConfig, wateringSchedule } = req.body || {};
  if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    return res.status(400).json({ error: 'Invalid PushSubscription payload.' });
  }
  const existing = pushSubscriptions.get(subscription.endpoint);
  pushSubscriptions.set(subscription.endpoint, {
    subscription,
    weatherConfig: weatherConfig || existing?.weatherConfig,
    wateringSchedule: wateringSchedule || existing?.wateringSchedule,
    updatedAt: new Date().toISOString(),
  });
  return res.json({ success: true, total: pushSubscriptions.size });
});

app.post('/api/push/sync-schedules', (req, res) => {
  const { endpoint, weatherConfig, wateringSchedule } = req.body || {};
  if (!endpoint || typeof endpoint !== 'string') {
    return res.status(400).json({ error: 'Missing subscription endpoint.' });
  }
  const existing = pushSubscriptions.get(endpoint);
  if (!existing) {
    return res.status(404).json({ error: 'Subscription not registered.' });
  }
  pushSubscriptions.set(endpoint, {
    ...existing,
    ...(weatherConfig ? { weatherConfig } : {}),
    ...(wateringSchedule ? { wateringSchedule } : {}),
    updatedAt: new Date().toISOString(),
  });
  return res.json({ success: true });
});

app.post('/api/push/send', pushRateLimiter, async (req, res) => {
  const { endpoint, payload } = req.body || {};
  if (!payload || typeof payload.title !== 'string' || !payload.title.trim()) {
    return res.status(400).json({ error: 'Missing push notification payload.' });
  }
  if (!endpoint || typeof endpoint !== 'string') {
    return res.status(400).json({ error: 'Targeted push endpoint is required.' });
  }

  const record = pushSubscriptions.get(endpoint);
  if (!record) {
    return res.json({ delivered: 0, message: 'No matching Web Push subscription registered.' });
  }

  const safeUrl =
    typeof payload.url === 'string' && payload.url.startsWith('/') && !payload.url.startsWith('//')
      ? payload.url.slice(0, 200)
      : '/';

  const sanitizedPayload = {
    category: typeof payload.category === 'string' ? payload.category.slice(0, 32) : 'general',
    title: payload.title.trim().slice(0, 140),
    body: typeof payload.body === 'string' ? payload.body.trim().slice(0, 400) : '',
    tag: typeof payload.tag === 'string' ? payload.tag.slice(0, 80) : undefined,
    targetTab: typeof payload.targetTab === 'string' ? payload.targetTab.slice(0, 40) : undefined,
    url: safeUrl,
    level: typeof payload.level === 'string' ? payload.level.slice(0, 20) : 'info',
  };

  let delivered = 0;
  try {
    await webpush.sendNotification(record.subscription, JSON.stringify(sanitizedPayload));
    delivered = 1;
  } catch (err: any) {
    if (err?.statusCode === 404 || err?.statusCode === 410) {
      pushSubscriptions.delete(record.subscription.endpoint);
    }
  }

  return res.json({ delivered });
});

// Background server ticker for scheduled watering Web Push delivery (every 60s)
setInterval(async () => {
  if (pushSubscriptions.size === 0) return;
  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];
  const currentHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  for (const [endpoint, record] of pushSubscriptions.entries()) {
    const ws = record.wateringSchedule;
    if (!ws || !ws.enabled || ws.lastTriggeredDate === todayStr) continue;
    if (currentHHMM < (ws.time || '07:00')) continue;
    const dueCount = (ws.duePlants?.length || 0) + (ws.pendingTasks?.length || 0);
    if (dueCount === 0) continue;

    const previewNames = [
      ...(ws.duePlants || []).map(p => p.name),
      ...(ws.pendingTasks || []).map(t => t.plantName || t.title),
    ]
      .filter(Boolean)
      .slice(0, 3)
      .join(', ');

    try {
      await webpush.sendNotification(
        record.subscription,
        JSON.stringify({
          category: 'watering',
          title: `💧 [LỊCH TƯỚI HÀNG NGÀY] ${dueCount} công việc đến hạn`,
          body: `Cần tưới: ${previewNames}. Nhấn để mở lịch chăm sóc hoặc đánh dấu đã tưới.`,
          tag: `server-watering-${todayStr}`,
          targetTab: 'care-planner',
          url: '/?tab=care-planner',
          level: 'info',
          plantIds: (ws.duePlants || []).map(p => p.id),
        })
      );
      ws.lastTriggeredDate = todayStr;
    } catch (err: any) {
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        pushSubscriptions.delete(endpoint);
      }
    }
  }
}, 60 * 1000);

// Start Express + Vite middleware in Dev / Static in Prod
async function startServer() {
  const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`🌾 Server Nông Trợ Xanh AI running at http://localhost:${port}`);
  });
}

startServer();
