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
app.use(express.json({ limit: '30mb' }));
app.use(express.urlencoded({ extended: true, limit: '30mb' }));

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
  const fallbackModel = params.fallbackModel || 'gemini-3.1-flash-lite';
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
Hỗ trợ trả lời tự nhiên bằng Tiếng Việt (vi), English (en), 中文简体 (zh), ភាសាខ្មែរ (km), và 日本語 (ja).`;

const CHAT_LANGUAGE_LABELS: Record<string, string> = {
  vi: 'Tiếng Việt (Vietnamese)',
  en: 'English',
  zh: 'Simplified Chinese (简体中文)',
  km: 'Khmer (ភាសាខ្មែរ)',
  ja: 'Japanese (日本語)',
};

// 1. Multi-turn Chat endpoint
app.post('/api/gemini/chat', async (req, res) => {
  try {
    const { messages, userMessage, language = 'vi' } = req.body;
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

    const targetLangLabel = CHAT_LANGUAGE_LABELS[String(language)] || CHAT_LANGUAGE_LABELS.vi;
    const response = await generateContentWithRetry({
      contents,
      config: {
        systemInstruction: `${SYSTEM_INSTRUCTION_EXPERT}\nHãy trả lời câu hỏi này bằng ngôn ngữ: ${targetLangLabel}.`,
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
2. Nhận diện loài cây trồng (plantName), xác định chính xác bệnh hại, sâu hại hoặc rối loạn sinh lý/thiếu dinh dưỡng (diseaseName) và nhóm tác nhân gây hại (pathogenType: Nấm, Vi khuẩn, Virus, Côn trùng / Nhện hại, Rối loạn sinh lý / Thiếu dinh dưỡng, hoặc Khỏe mạnh).
3. Đánh giá CHI TIẾT MỨC ĐỘ ẢNH HƯỞNG (Severity & Impact):
   - severity: BẮT BUỘC dùng chính xác một trong 4 giá trị tiếng Việt sau để chuẩn hóa hệ thống: "Khỏe mạnh", "Nhẹ", "Trung bình", hoặc "Nghiêm trọng".
   - affectedAreaPercent: Ước tính phần trăm diện tích mô lá/thân/trái nhìn thấy bị tổn thương (0-100).
   - spreadRisk: Nguy cơ lây lan ("low", "medium", hoặc "high").
   - quarantineRecommended: true nếu là bệnh nấm/vi khuẩn/virus hoặc rệp sáp/bọ trĩ dễ lây lan cần cách ly khỏi cây khỏe.
   - urgencyLevel: Mức độ khẩn cấp xử lý ("urgent", "monitor", hoặc "safe").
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
    url.searchParams.set('forecast_days', '2');
    url.searchParams.set('timezone', 'auto');

    const meteoRes = await fetch(url.toString(), { signal: AbortSignal.timeout(8000) });
    if (!meteoRes.ok) {
      throw new Error(`Open-Meteo HTTP ${meteoRes.status}`);
    }
    const meteo = await meteoRes.json();
    const current = meteo.current || {};
    const hourly = meteo.hourly || {};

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
      },
      alerts,
      recommendedCrops: getLiveCropRecommendations(temp, humidity, Math.max(rainfallMm, totalRain24h)),
      syncedAt,
    });
  } catch (error: any) {
    console.warn('Live Open-Meteo fetch failed, serving resilient meteorological fallback:', error?.message);
    const syncedAt = new Date().toISOString();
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

// 6. Care Plans CRUD (Cloud SQL)
app.get('/api/care-plans', async (req, res) => {
  try {
    const userId = (req.headers['x-user-id'] as string) || (req.query.userId as string) || 'local_user';
    const plans = await getUserCarePlans(userId);
    return res.json({ plans });
  } catch (error: any) {
    console.error('Error in GET /api/care-plans:', error);
    return res.status(500).json({ error: 'Không thể tải kế hoạch chăm sóc từ Cloud SQL.' });
  }
});

app.post('/api/care-plans', async (req, res) => {
  try {
    const userId = (req.headers['x-user-id'] as string) || req.body.userId || 'local_user';
    const plan = await createCarePlan({
      ...req.body,
      userId,
    });
    return res.status(201).json({ plan });
  } catch (error: any) {
    console.error('Error in POST /api/care-plans:', error);
    return res.status(500).json({ error: 'Không thể tạo kế hoạch chăm sóc trong Cloud SQL.' });
  }
});

app.put('/api/care-plans/:id', async (req, res) => {
  try {
    const planId = parseInt(req.params.id, 10);
    const userId = (req.headers['x-user-id'] as string) || req.body.userId || 'local_user';
    const updated = await updateCarePlan(planId, userId, req.body);
    return res.json({ plan: updated });
  } catch (error: any) {
    console.error('Error in PUT /api/care-plans:', error);
    return res.status(500).json({ error: 'Không thể cập nhật kế hoạch chăm sóc.' });
  }
});

app.delete('/api/care-plans/:id', async (req, res) => {
  try {
    const planId = parseInt(req.params.id, 10);
    const userId = (req.headers['x-user-id'] as string) || (req.query.userId as string) || 'local_user';
    const deleted = await deleteCarePlan(planId, userId);
    return res.json({ success: true, deleted });
  } catch (error: any) {
    console.error('Error in DELETE /api/care-plans:', error);
    return res.status(500).json({ error: 'Không thể xóa kế hoạch chăm sóc.' });
  }
});

// 7. Care Tasks (Cloud SQL)
app.get('/api/care-tasks', async (req, res) => {
  try {
    const userId = (req.headers['x-user-id'] as string) || (req.query.userId as string) || 'local_user';
    const tasks = await getUserCareTasks(userId);
    return res.json({ tasks });
  } catch (error: any) {
    console.error('Error in GET /api/care-tasks:', error);
    return res.status(500).json({ error: 'Không thể tải danh sách công việc chăm sóc.' });
  }
});

app.post('/api/care-tasks/:id/complete', async (req, res) => {
  try {
    const taskId = parseInt(req.params.id, 10);
    const userId = (req.headers['x-user-id'] as string) || req.body.userId || 'local_user';
    const { notes } = req.body;
    const result = await completeCareTask(taskId, userId, notes);
    return res.json({ success: true, ...result });
  } catch (error: any) {
    console.error('Error in POST /api/care-tasks/:id/complete:', error);
    return res.status(500).json({ error: 'Không thể hoàn thành công việc chăm sóc.' });
  }
});

// 8. User Sync (Cloud SQL)
app.post('/api/users/sync', async (req, res) => {
  try {
    const { uid, email, displayName } = req.body;
    if (!uid) return res.status(400).json({ error: 'UID is required' });
    const user = await getOrCreateUser(uid, email, displayName);
    return res.json({ user });
  } catch (error: any) {
    console.error('Error in /api/users/sync:', error);
    return res.status(500).json({ error: 'Failed to sync user with Cloud SQL.' });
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

app.post('/api/push/send', async (req, res) => {
  const { endpoint, payload } = req.body || {};
  if (!payload || !payload.title) {
    return res.status(400).json({ error: 'Missing push notification payload.' });
  }

  const targets: StoredPushRecord[] = endpoint
    ? ([pushSubscriptions.get(endpoint)].filter(Boolean) as StoredPushRecord[])
    : Array.from(pushSubscriptions.values());

  if (targets.length === 0) {
    return res.json({ delivered: 0, message: 'No active Web Push subscriptions registered.' });
  }

  let delivered = 0;
  const serializedPayload = JSON.stringify(payload);

  await Promise.all(
    targets.map(async record => {
      try {
        await webpush.sendNotification(record.subscription, serializedPayload);
        delivered += 1;
      } catch (err: any) {
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          pushSubscriptions.delete(record.subscription.endpoint);
        }
      }
    })
  );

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
