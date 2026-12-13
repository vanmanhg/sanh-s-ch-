import { useCallback, useEffect, useRef, useState } from 'react';
import { Language, Plant } from '../types';
import { JournalVitalityStatus } from '../lib/firebaseGrowthJournal';

export type SttEngineMode = 'auto' | 'gemini';

export interface VoiceJournalParsedFields {
  matchedPlantId?: string;
  vitalityStatus?: JournalVitalityStatus;
  notes: string;
  observations?: string;
  heightCm?: number;
  leafCount?: number;
  soilMoisturePercent?: number;
  tags: string[];
  engineUsed: 'gemini' | 'local';
}

export interface VoiceNavigationIntent {
  tab: string;
  label: string;
}

const LOCALE_BY_LANG: Record<Language, string> = {
  vi: 'vi-VN',
  en: 'en-US',
  zh: 'zh-CN',
  km: 'km-KH',
  ja: 'ja-JP',
  th: 'th-TH',
  ms: 'ms-MY',
  id: 'id-ID',
  hi: 'hi-IN',
  pt: 'pt-BR',
};

export function detectVoiceNavigationIntent(transcript: string): VoiceNavigationIntent | null {
  const q = transcript.trim().toLowerCase();
  if (!q) return null;

  // Avoid stealing long symptom descriptions or journal sentences
  if (q.split(/\s+/).length > 10) return null;

  if (
    /(mở|vào|xem|chuyển sang)\s+(nhật ký|sổ tay|ghi chép)/.test(q) ||
    /open\s+(growth\s+)?journal/.test(q)
  ) {
    return { tab: 'journal', label: 'Nhật Ký Sinh Trưởng' };
  }

  if (
    /(mở|vào|xem)\s+(vườn|vườn của tôi|danh sách cây)/.test(q) ||
    /open\s+(my\s+)?garden/.test(q)
  ) {
    return { tab: 'garden', label: 'Vườn Của Tôi' };
  }

  if (
    /(mở|đi|chuyển sang)\s+(khám bệnh|chẩn đoán|soi bệnh)/.test(q) ||
    /(scan|diagnose)\s+disease/.test(q)
  ) {
    return { tab: 'diagnosis', label: 'Chẩn Đoán Bệnh' };
  }

  if (
    /(mở|xem)\s+(nhận diện|quét cây)/.test(q) ||
    /identify\s+plant/.test(q)
  ) {
    return { tab: 'identify', label: 'Nhận Diện Cây' };
  }

  if (
    /(xem|mở)\s+(thời tiết|dự báo|trời mưa)/.test(q) ||
    /(check|open)\s+weather/.test(q)
  ) {
    return { tab: 'weather', label: 'Thời Tiết Nông Vụ' };
  }

  if (
    /(mở|xem)\s+(bản đồ|vật tư|cửa hàng)/.test(q) ||
    /open\s+map/.test(q)
  ) {
    return { tab: 'map', label: 'Bản Đồ Vật Tư' };
  }

  if (
    /(mở|xem)\s+(giá nông sản|thị trường|bảng giá)/.test(q) ||
    /market\s+prices?/.test(q)
  ) {
    return { tab: 'market-prices', label: 'Giá Nông Sản' };
  }

  return null;
}

/**
 * Deterministic offline / fallback parser that extracts structured Growth Journal metrics
 * from natural Vietnamese or English speech when AI server parsing is unavailable.
 */
export function parseVoiceToJournalLocally(
  transcript: string,
  plants: Plant[],
  language: Language
): VoiceJournalParsedFields {
  const clean = transcript.trim();
  const lower = clean.toLowerCase();

  // 1. Match plant by name substring
  let matchedPlantId: string | undefined;
  for (const p of plants) {
    const pName = p.name.toLowerCase();
    const firstWord = pName.split(' ')[0];
    if (lower.includes(pName) || (firstWord.length >= 3 && lower.includes(firstWord))) {
      matchedPlantId = p.id;
      break;
    }
  }

  // 2. Extract numeric height (cm or phân/tấc/mét)
  let heightCm: number | undefined;
  const cmMatch = lower.match(/(?:cao|chiều cao|height)\s*(?:khoảng|tầm|đạt)?\s*(\d+(?:[.,]\d+)?)\s*(cm|phân|xăng|centimet)/i);
  const meterMatch = lower.match(/(?:cao|chiều cao)\s*(?:khoảng|tầm)?\s*(\d+(?:[.,]\d+)?)\s*(m|mét)\b/i);
  if (cmMatch) {
    const val = Number(cmMatch[1].replace(',', '.'));
    if (Number.isFinite(val)) heightCm = Math.max(0, Math.min(5000, val));
  } else if (meterMatch) {
    const val = Number(meterMatch[1].replace(',', '.')) * 100;
    if (Number.isFinite(val)) heightCm = Math.max(0, Math.min(5000, val));
  }

  // 3. Extract leaf count
  let leafCount: number | undefined;
  const leafMatch = lower.match(/(\d+)\s*(?:lá|leaves|leaf)\b/i);
  if (leafMatch) {
    const val = parseInt(leafMatch[1], 10);
    if (Number.isFinite(val)) leafCount = Math.max(0, Math.min(10000, val));
  }

  // 4. Extract soil moisture percentage
  let soilMoisturePercent: number | undefined;
  const moistureMatch = lower.match(/(?:ẩm|độ ẩm|moisture)[^0-9]{0,18}(\d{1,3})\s*(?:%|phần trăm|percent)?/i);
  if (moistureMatch) {
    const val = parseInt(moistureMatch[1], 10);
    if (Number.isFinite(val)) soilMoisturePercent = Math.max(0, Math.min(100, val));
  }

  // 5. Vitality detection
  let vitalityStatus: JournalVitalityStatus = 'steady';
  if (/(ra hoa|nở hoa|đang ra nụ|bông|đơm hoa|flower|budding)/i.test(lower)) {
    vitalityStatus = 'flowering';
  } else if (/(vàng lá|héo|sâu|bệnh|thối|nấm|rệp|yếu|cần chăm|thiếu nước|sick|wilting|yellow)/i.test(lower)) {
    vitalityStatus = 'needs_care';
  } else if (/(xanh tốt|khỏe|phát triển tốt|ra chồi|đâm chồi|đọt non|mướt|thriving|healthy)/i.test(lower)) {
    vitalityStatus = 'thriving';
  }

  // 6. Auto tags
  const tags: string[] = [];
  if (/(chồi|đọt non|tượt|shoot)/i.test(lower)) {
    tags.push(language !== 'vi' ? 'New shoots' : 'Ra chồi non');
  }
  if (/(nụ|bông|hoa|bud)/i.test(lower)) {
    tags.push(language !== 'vi' ? 'Budding' : 'Đang ra nụ');
  }
  if (soilMoisturePercent !== undefined && soilMoisturePercent >= 50) {
    tags.push(language !== 'vi' ? 'Moist soil' : 'Đất đủ ẩm');
  }
  if (/(bón|phân|trùn quế|hữu cơ|fertiliz|organic)/i.test(lower)) {
    tags.push(language !== 'vi' ? 'Organic feed' : 'Bón hữu cơ');
  }
  if (/(tỉa|cắt cành|prune)/i.test(lower)) {
    tags.push(language !== 'vi' ? 'Pruned' : 'Tỉa lá già');
  }
  if (/(không sâu|sạch bệnh|khỏe|pest-free)/i.test(lower)) {
    tags.push(language !== 'vi' ? 'Pest-free' : 'Không sâu bệnh');
  }

  return {
    matchedPlantId,
    vitalityStatus,
    notes: clean,
    heightCm,
    leafCount,
    soilMoisturePercent,
    tags: tags.slice(0, 6),
    engineUsed: 'local',
  };
}

interface UseHybridSpeechToTextOptions {
  language: Language;
  preferredMode?: SttEngineMode;
  onFinalTranscript?: (text: string, engine: 'web-speech' | 'gemini-3.5-transcribe') => void;
  onErrorNotice?: (message: string) => void;
}

export function useHybridSpeechToText({
  language,
  preferredMode = 'auto',
  onFinalTranscript,
  onErrorNotice,
}: UseHybridSpeechToTextOptions) {
  const [isListening, setIsListening] = useState(false);
  const [isTranscribingAudio, setIsTranscribingAudio] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [activeEngine, setActiveEngine] = useState<'web-speech' | 'gemini-3.5-transcribe'>('web-speech');

  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const onFinalRef = useRef(onFinalTranscript);
  const onErrorRef = useRef(onErrorNotice);

  onFinalRef.current = onFinalTranscript;
  onErrorRef.current = onErrorNotice;

  const hasWebSpeechSupport =
    typeof window !== 'undefined' &&
    Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

  const shouldUseGeminiAudio =
    preferredMode === 'gemini' ||
    !hasWebSpeechSupport ||
    language === 'km';

  const stopMediaStream = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }

    setIsListening(false);
    setInterimText('');
  }, []);

  useEffect(() => {
    return () => {
      stopListening();
      stopMediaStream();
    };
  }, [stopListening, stopMediaStream]);

  const startGeminiRecorder = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      onErrorRef.current?.(
        language !== 'vi'
          ? 'Microphone recording is not available in this browser.'
          : 'Trình duyệt không hỗ trợ ghi âm micro trong ngữ cảnh này.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4';

      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;
      setActiveEngine('gemini-3.5-transcribe');
      setIsListening(true);
      setInterimText(
        language !== 'vi'
          ? 'Recording with wind-noise filter... tap Stop when finished.'
          : 'Đang ghi âm chống ồn ngoài vườn... bấm Dừng khi nói xong.'
      );

      recorder.ondataavailable = event => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        setIsListening(false);
        setInterimText('');
        stopMediaStream();

        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];
        if (blob.size < 400) {
          return;
        }

        setIsTranscribingAudio(true);
        try {
          const base64Audio = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const result = String(reader.result || '');
              const base64 = result.includes(',') ? result.split(',')[1] : result;
              resolve(base64);
            };
            reader.onerror = () => reject(new Error('Audio read error'));
            reader.readAsDataURL(blob);
          });

          const res = await fetch('/api/gemini/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: base64Audio,
              mimeType: mimeType.split(';')[0],
              language,
            }),
          });

          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData?.error || 'Transcription server error');
          }

          const data = await res.json();
          const transcript = String(data?.transcript || '').trim();
          if (transcript) {
            onFinalRef.current?.(transcript, 'gemini-3.5-transcribe');
          } else {
            onErrorRef.current?.(
              language !== 'vi'
                ? 'Could not detect clear speech. Please try speaking closer to the microphone.'
                : 'Chưa nghe rõ lời nói. Bà con vui lòng nói gần micro hơn nhé.'
            );
          }
        } catch (err: any) {
          onErrorRef.current?.(
            err?.message ||
              (language !== 'vi'
                ? 'Voice transcription requires an active internet connection in Gemini STT mode.'
                : 'Chế độ Gemini STT cần kết nối mạng. Hãy chuyển sang Web Speech nhanh hoặc nhập tay.')
          );
        } finally {
          setIsTranscribingAudio(false);
        }
      };

      recorder.start();
    } catch {
      setIsListening(false);
      setInterimText('');
      stopMediaStream();
      onErrorRef.current?.(
        language !== 'vi'
          ? 'Microphone permission was denied. Allow microphone access in browser settings.'
          : 'Chưa được cấp quyền Micro. Vui lòng bật quyền Micro cho trình duyệt rồi thử lại.'
      );
    }
  }, [language, stopMediaStream]);

  const startListening = useCallback(() => {
    if (isListening || isTranscribingAudio) return;

    if (shouldUseGeminiAudio) {
      void startGeminiRecorder();
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      void startGeminiRecorder();
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = LOCALE_BY_LANG[language] || 'vi-VN';

      setActiveEngine('web-speech');

      recognition.onstart = () => {
        setIsListening(true);
        setInterimText('');
      };

      recognition.onresult = (event: any) => {
        let interim = '';
        let finalTranscript = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalTranscript += piece;
          } else {
            interim += piece;
          }
        }

        if (interim) {
          setInterimText(interim.trim());
        }

        if (finalTranscript.trim()) {
          setInterimText('');
          onFinalRef.current?.(finalTranscript.trim(), 'web-speech');
        }
      };

      recognition.onerror = (event: any) => {
        setIsListening(false);
        setInterimText('');
        const errCode = String(event?.error || '');

        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          onErrorRef.current?.(
            language !== 'vi'
              ? 'Microphone permission denied. Please allow microphone access.'
              : 'Quyền sử dụng Micro đang bị chặn. Vui lòng cho phép trình duyệt dùng Micro.'
          );
          return;
        }

        // Seamless automatic fallback to MediaRecorder + gemini-3.5-transcribe if Web Speech fails
        if (errCode === 'language-not-supported' || errCode === 'audio-capture') {
          void startGeminiRecorder();
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimText('');
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      void startGeminiRecorder();
    }
  }, [isListening, isTranscribingAudio, shouldUseGeminiAudio, language, startGeminiRecorder]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  return {
    isListening,
    isTranscribingAudio,
    interimText,
    activeEngine,
    hasWebSpeechSupport,
    startListening,
    stopListening,
    toggleListening,
  };
}
