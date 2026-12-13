import React, { useEffect, useMemo, useState } from 'react';
import {
  Mic,
  Volume2,
  Languages,
  Bot,
  SlidersHorizontal,
  ShieldCheck,
  CheckCircle2,
  Copy,
  Check,
  ArrowRight,
  Sparkles,
  WifiOff,
  Radio,
  BookOpenText,
  Layers,
} from 'lucide-react';
import { parseVoiceToJournalLocally } from '../hooks/useHybridSpeechToText';
import { useApp } from '../context/AppContext';

interface VoiceGuideSectionProps {
  onOpenChatbot?: (initialPrompt?: string) => void;
  onOpenVoiceAssistant?: () => void;
}

interface DialectEntry {
  dialect: string;
  region: string;
  normalized: string;
  samplePrompt: string;
}

const OPTIMIZED_PROMPT_SNIPPET = `const SYSTEM_INSTRUCTION_CHATBOT = \`
Bạn là Bác Sĩ Cây Trồng & Kỹ Sư Nông Nghiệp (Nông Trợ Xanh AI).
1. Đối chiếu trực tiếp ngữ cảnh vườn: tên cây, độ ẩm đất %, thời tiết hiện tại.
2. Trả lời ngắn gọn, mạch lạc để đọc thành tiếng dưới 25 giây khi bật chế độ rảnh tay.
3. Luôn ưu tiên phác đồ hữu cơ/sinh học (Trichoderma, dầu Neem, tỏi ớt gừng) kèm tỷ lệ pha chuẩn.
4. Nếu đề xuất thuốc BVTV hóa học cho ca nặng, bắt buộc nhắc thời gian cách ly (PHI).
5. Tự động hiểu từ ngữ địa phương (bông=hoa, trái=quả, xì mủ=Phytophthora, chết ẻo=lở cổ rễ).
\`;`;

export const VoiceGuideSection: React.FC<VoiceGuideSectionProps> = ({
  onOpenChatbot,
  onOpenVoiceAssistant,
}) => {
  const { t, language } = useApp();
  const [dialectQuery, setDialectQuery] = useState<string>('');
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);
  const [selectedScenarioIdx, setSelectedScenarioIdx] = useState<number>(0);
  const [hasEditedSample, setHasEditedSample] = useState<boolean>(false);
  const [sampleJournalSpeech, setSampleJournalSpeech] = useState<string>(
    () => t('vGuideSlotSampleDefault')
  );

  useEffect(() => {
    if (!hasEditedSample) {
      setSampleJournalSpeech(t('vGuideSlotSampleDefault'));
    }
  }, [hasEditedSample, language, t]);

  const DIALECT_MAPPINGS = useMemo<DialectEntry[]>(
    () => [
      {
        dialect: t('vGuideDialect1Dialect'),
        region: t('vGuideDialect1Region'),
        normalized: t('vGuideDialect1Norm'),
        samplePrompt: t('vGuideDialect1Prompt'),
      },
      {
        dialect: t('vGuideDialect2Dialect'),
        region: t('vGuideDialect2Region'),
        normalized: t('vGuideDialect2Norm'),
        samplePrompt: t('vGuideDialect2Prompt'),
      },
      {
        dialect: t('vGuideDialect3Dialect'),
        region: t('vGuideDialect3Region'),
        normalized: t('vGuideDialect3Norm'),
        samplePrompt: t('vGuideDialect3Prompt'),
      },
      {
        dialect: t('vGuideDialect4Dialect'),
        region: t('vGuideDialect4Region'),
        normalized: t('vGuideDialect4Norm'),
        samplePrompt: t('vGuideDialect4Prompt'),
      },
    ],
    [t]
  );

  const LOCALE_MATRIX = useMemo(
    () => [
      {
        code: 'vi',
        label: t('vGuideLocViLabel'),
        bcp47: 'vi-VN',
        sttStrategy: t('vGuideLocViStt'),
        ttsStrategy: t('vGuideLocViTts'),
      },
      {
        code: 'en',
        label: t('vGuideLocEnLabel'),
        bcp47: 'en-US',
        sttStrategy: t('vGuideLocEnStt'),
        ttsStrategy: t('vGuideLocEnTts'),
      },
      {
        code: 'zh',
        label: t('vGuideLocZhLabel'),
        bcp47: 'zh-CN',
        sttStrategy: t('vGuideLocZhStt'),
        ttsStrategy: t('vGuideLocZhTts'),
      },
      {
        code: 'km',
        label: t('vGuideLocKmLabel'),
        bcp47: 'km-KH',
        sttStrategy: t('vGuideLocKmStt'),
        ttsStrategy: t('vGuideLocKmTts'),
      },
      {
        code: 'ja',
        label: t('vGuideLocJaLabel'),
        bcp47: 'ja-JP',
        sttStrategy: t('vGuideLocJaStt'),
        ttsStrategy: t('vGuideLocJaTts'),
      },
      {
        code: 'th',
        label: t('vGuideLocThLabel'),
        bcp47: 'th-TH',
        sttStrategy: t('vGuideLocThStt'),
        ttsStrategy: t('vGuideLocThTts'),
      },
      {
        code: 'ms',
        label: t('vGuideLocMsLabel'),
        bcp47: 'ms-MY',
        sttStrategy: t('vGuideLocMsStt'),
        ttsStrategy: t('vGuideLocMsTts'),
      },
      {
        code: 'id',
        label: t('vGuideLocIdLabel'),
        bcp47: 'id-ID',
        sttStrategy: t('vGuideLocIdStt'),
        ttsStrategy: t('vGuideLocIdTts'),
      },
      {
        code: 'hi',
        label: t('vGuideLocHiLabel'),
        bcp47: 'hi-IN',
        sttStrategy: t('vGuideLocHiStt'),
        ttsStrategy: t('vGuideLocHiTts'),
      },
      {
        code: 'pt',
        label: t('vGuideLocPtLabel'),
        bcp47: 'pt-BR',
        sttStrategy: t('vGuideLocPtStt'),
        ttsStrategy: t('vGuideLocPtTts'),
      },
    ],
    [t]
  );

  const VOICE_COMMANDS = useMemo(
    () => [
      {
        intent: 'NAV_GARDEN',
        phrases: t('vGuideCmdGardenPhrases'),
        action: t('vGuideCmdGardenAction'),
      },
      {
        intent: 'NAV_DIAGNOSIS',
        phrases: t('vGuideCmdDiagPhrases'),
        action: t('vGuideCmdDiagAction'),
      },
      {
        intent: 'NAV_WEATHER',
        phrases: t('vGuideCmdWeatherPhrases'),
        action: t('vGuideCmdWeatherAction'),
      },
      {
        intent: 'TOGGLE_HANDS_FREE',
        phrases: t('vGuideCmdHandsFreePhrases'),
        action: t('vGuideCmdHandsFreeAction'),
      },
    ],
    [t]
  );

  const FARMER_CHATBOT_SCENARIOS = useMemo(
    () => [
      {
        id: 'sc-1',
        title: t('vGuideSc1Title'),
        userUtterance: t('vGuideSc1User'),
        systemPipeline: t('vGuideSc1Pipe'),
        botOutcome: t('vGuideSc1Out'),
        promptToTest: t('vGuideSc1Prompt'),
      },
      {
        id: 'sc-2',
        title: t('vGuideSc2Title'),
        userUtterance: t('vGuideSc2User'),
        systemPipeline: t('vGuideSc2Pipe'),
        botOutcome: t('vGuideSc2Out'),
        promptToTest: t('vGuideSc2Prompt'),
      },
      {
        id: 'sc-3',
        title: t('vGuideSc3Title'),
        userUtterance: t('vGuideSc3User'),
        systemPipeline: t('vGuideSc3Pipe'),
        botOutcome: t('vGuideSc3Out'),
        promptToTest: t('vGuideSc3Prompt'),
      },
      {
        id: 'sc-4',
        title: t('vGuideSc4Title'),
        userUtterance: t('vGuideSc4User'),
        systemPipeline: t('vGuideSc4Pipe'),
        botOutcome: t('vGuideSc4Out'),
        promptToTest: t('vGuideSc4Prompt'),
      },
      {
        id: 'sc-5',
        title: t('vGuideSc5Title'),
        userUtterance: t('vGuideSc5User'),
        systemPipeline: t('vGuideSc5Pipe'),
        botOutcome: t('vGuideSc5Out'),
        promptToTest: t('vGuideSc5Prompt'),
      },
      {
        id: 'sc-6',
        title: t('vGuideSc6Title'),
        userUtterance: t('vGuideSc6User'),
        systemPipeline: t('vGuideSc6Pipe'),
        botOutcome: t('vGuideSc6Out'),
        promptToTest: t('vGuideSc6Prompt'),
      },
    ],
    [t]
  );

  const STT_PROPOSAL_COMPARE = useMemo(
    () => [
      {
        option: t('vGuideStt1Opt'),
        latency: t('vGuideStt1Lat'),
        support: t('vGuideStt1Sup'),
        accuracy: t('vGuideStt1Acc'),
      },
      {
        option: t('vGuideStt2Opt'),
        latency: t('vGuideStt2Lat'),
        support: t('vGuideStt2Sup'),
        accuracy: t('vGuideStt2Acc'),
      },
      {
        option: t('vGuideStt3Opt'),
        latency: t('vGuideStt3Lat'),
        support: t('vGuideStt3Sup'),
        accuracy: t('vGuideStt3Acc'),
      },
    ],
    [t]
  );

  const previewParsedJournal = useMemo(
    () => parseVoiceToJournalLocally(sampleJournalSpeech, [], language),
    [sampleJournalSpeech, language]
  );

  const matchedDialects = useMemo(() => {
    const q = dialectQuery.trim().toLowerCase();
    if (!q) return DIALECT_MAPPINGS;
    return DIALECT_MAPPINGS.filter(
      item =>
        item.dialect.toLowerCase().includes(q) ||
        item.normalized.toLowerCase().includes(q) ||
        item.region.toLowerCase().includes(q)
    );
  }, [dialectQuery, DIALECT_MAPPINGS]);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(OPTIMIZED_PROMPT_SNIPPET);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2200);
    } catch {}
  };

  return (
    <div className="space-y-8">
      {/* Editorial Intro Header */}
      <section className="bg-white dark:bg-zinc-900 rounded-3xl p-6 sm:p-8 border border-zinc-200 dark:border-zinc-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <Mic className="w-4 h-4" />
              <span>{t('vGuideBadge1')}</span>
              <span aria-hidden="true">·</span>
              <span>{t('vGuideBadge2')}</span>
              <span aria-hidden="true">·</span>
              <span>{t('vGuideBadge3')}</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 [text-wrap:balance]">
              {t('vGuideTitle')}
            </h3>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
              {t('vGuideSubtitle')}
            </p>
          </div>

          {onOpenChatbot && (
            <button
              type="button"
              onClick={() => onOpenChatbot()}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shrink-0 transition-colors"
            >
              <Bot className="w-4 h-4" />
              <span>{t('vGuideTryChatbotBtn')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </section>

      {/* Chapter 01: Hybrid Voice Input & Control Architecture */}
      <section className="bg-white dark:bg-zinc-900 rounded-3xl p-6 sm:p-8 border border-zinc-200 dark:border-zinc-800 space-y-6">
        <div className="space-y-1 border-b border-zinc-100 dark:border-zinc-800 pb-4">
          <h4 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100">
            {t('vGuideSec1Title')}
          </h4>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
            {t('vGuideSec1Sub')}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400">
              <Mic className="w-4 h-4" />
              <span>{t('vGuideLayer1Title')}</span>
            </div>
            <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
              {t('vGuideLayer1Desc')}
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-sky-700 dark:text-sky-400">
              <Radio className="w-4 h-4" />
              <span>{t('vGuideLayer2Title')}</span>
            </div>
            <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
              {t('vGuideLayer2Desc')}
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-400">
              <Volume2 className="w-4 h-4" />
              <span>{t('vGuideLayer3Title')}</span>
            </div>
            <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
              {t('vGuideLayer3Desc')}
            </p>
          </div>
        </div>

        {/* Voice Command Intent Routing Table */}
        <div className="space-y-3">
          <h5 className="text-xs sm:text-sm font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-emerald-600" />
            <span>{t('vGuideIntentTitle')}</span>
          </h5>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {VOICE_COMMANDS.map(cmd => (
              <div
                key={cmd.intent}
                className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                    {cmd.intent}
                  </span>
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400">{t('vGuideVoiceCmdTag')}</span>
                </div>
                <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">{cmd.phrases}</p>
                <p className="text-xs text-zinc-600 dark:text-zinc-300">{cmd.action}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Chapter 02: Multi-Local Language & Regional Dialect Matrix */}
      <section className="bg-white dark:bg-zinc-900 rounded-3xl p-6 sm:p-8 border border-zinc-200 dark:border-zinc-800 space-y-6">
        <div className="space-y-1 border-b border-zinc-100 dark:border-zinc-800 pb-4">
          <h4 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Languages className="w-5 h-5 text-emerald-600" />
            <span>{t('vGuideSec2Title')}</span>
          </h4>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
            {t('vGuideSec2Sub')}
          </p>
        </div>

        {/* Locale Matrix */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400">
                <th className="py-2.5 pr-4 font-semibold">{t('vGuideColLang')}</th>
                <th className="py-2.5 pr-4 font-semibold">{t('vGuideColBcp47')}</th>
                <th className="py-2.5 pr-4 font-semibold">{t('vGuideColStt')}</th>
                <th className="py-2.5 font-semibold">{t('vGuideColTts')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {LOCALE_MATRIX.map(row => (
                <tr key={row.code}>
                  <td className="py-3 pr-4 font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                    {row.label}
                  </td>
                  <td className="py-3 pr-4 font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {row.bcp47}
                  </td>
                  <td className="py-3 pr-4 text-zinc-700 dark:text-zinc-300">{row.sttStrategy}</td>
                  <td className="py-3 text-zinc-700 dark:text-zinc-300">{row.ttsStrategy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Interactive Dialect Normalizer Tester */}
        <div className="p-4 sm:p-5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h5 className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {t('vGuideDialectBoxTitle')}
              </h5>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('vGuideDialectBoxSub')}
              </p>
            </div>
            <input
              type="text"
              value={dialectQuery}
              onChange={e => setDialectQuery(e.target.value)}
              placeholder={t('vGuideDialectSearchPh')}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 sm:w-64 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {matchedDialects.map((item, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-col justify-between gap-2.5"
              >
                <div className="space-y-1">
                  <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    {item.region}
                  </div>
                  <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    {t('vGuideSpokenLabel', { text: item.dialect })}
                  </div>
                  <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {t('vGuideNormalizedLabel', { text: item.normalized })}
                  </div>
                </div>
                {onOpenChatbot && (
                  <button
                    type="button"
                    onClick={() => onOpenChatbot(item.samplePrompt)}
                    className="self-start min-h-[34px] px-3 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{t('vGuideSendAiDoctorBtn')}</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Chapter 03: Chatbot Plant-Care Optimization */}
      <section className="bg-white dark:bg-zinc-900 rounded-3xl p-6 sm:p-8 border border-zinc-200 dark:border-zinc-800 space-y-6">
        <div className="space-y-1 border-b border-zinc-100 dark:border-zinc-800 pb-4">
          <h4 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Bot className="w-5 h-5 text-emerald-600" />
            <span>{t('vGuideSec3Title')}</span>
          </h4>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
            {t('vGuideSec3Sub')}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-1.5">
            <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{t('vGuideOpt1Title')}</span>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
              {t('vGuideOpt1Desc')}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-1.5">
            <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>{t('vGuideOpt2Title')}</span>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
              {t('vGuideOpt2Desc')}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-1.5">
            <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
              <WifiOff className="w-4 h-4 text-amber-600" />
              <span>{t('vGuideOpt3Title')}</span>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
              {t('vGuideOpt3Desc')}
            </p>
          </div>
        </div>

        {/* Copyable Prompt Engineering Snippet */}
        <div className="rounded-2xl bg-zinc-900 text-zinc-100 p-4 sm:p-5 space-y-3 border border-zinc-800">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-emerald-400">
              {t('vGuidePromptHeader')}
            </span>
            <button
              type="button"
              onClick={handleCopyPrompt}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {copiedPrompt ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedPrompt ? t('vGuideCopied') : t('vGuideCopySample')}</span>
            </button>
          </div>
          <pre className="text-[11px] sm:text-xs font-mono text-zinc-200 overflow-x-auto leading-relaxed whitespace-pre-wrap">
            {OPTIMIZED_PROMPT_SNIPPET}
          </pre>
        </div>
      </section>

      {/* Chapter 04: 6 Farmer Chatbot Scenarios */}
      <section className="bg-white dark:bg-zinc-900 rounded-3xl p-6 sm:p-8 border border-zinc-200 dark:border-zinc-800 space-y-6">
        <div className="space-y-1 border-b border-zinc-100 dark:border-zinc-800 pb-4">
          <h4 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <BookOpenText className="w-5 h-5 text-emerald-600" />
            <span>{t('vGuideSec4Title')}</span>
          </h4>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
            {t('vGuideSec4Sub')}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {FARMER_CHATBOT_SCENARIOS.map((sc, idx) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => setSelectedScenarioIdx(idx)}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                selectedScenarioIdx === idx
                  ? 'bg-emerald-600 text-white'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
              }`}
            >
              {sc.title.split('·')[0].trim()}
            </button>
          ))}
        </div>

        {(() => {
          const active = FARMER_CHATBOT_SCENARIOS[selectedScenarioIdx];
          return (
            <div className="p-5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/80 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h5 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{active.title}</h5>
                {onOpenChatbot && (
                  <button
                    type="button"
                    onClick={() => onOpenChatbot(active.promptToTest)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer self-start"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{t('vGuideTryScenarioBtn')}</span>
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-1">
                  <span className="font-semibold text-zinc-500 dark:text-zinc-400">{t('vGuideFarmerUtterance')}</span>
                  <p className="font-bold text-zinc-900 dark:text-zinc-100">{active.userUtterance}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-1">
                  <span className="font-semibold text-zinc-500 dark:text-zinc-400">{t('vGuidePipelineCol')}</span>
                  <p className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">{active.systemPipeline}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-1">
                  <span className="font-semibold text-zinc-500 dark:text-zinc-400">{t('vGuideBotOutputCol')}</span>
                  <p className="text-zinc-700 dark:text-zinc-300">{active.botOutcome}</p>
                </div>
              </div>
            </div>
          );
        })()}
      </section>

      {/* Chapter 05: Speech-to-Text Integration & Voice-to-Journal Slot Filling */}
      <section className="bg-white dark:bg-zinc-900 rounded-3xl p-6 sm:p-8 border border-zinc-200 dark:border-zinc-800 space-y-6">
        <div className="space-y-1 border-b border-zinc-100 dark:border-zinc-800 pb-4">
          <h4 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Layers className="w-5 h-5 text-emerald-600" />
            <span>{t('vGuideSec5Title')}</span>
          </h4>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
            {t('vGuideSec5Sub')}
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400">
                <th className="py-2.5 pr-4 font-semibold">{t('vGuideColMethod')}</th>
                <th className="py-2.5 pr-4 font-semibold">{t('vGuideColLatency')}</th>
                <th className="py-2.5 pr-4 font-semibold">{t('vGuideColSupport')}</th>
                <th className="py-2.5 font-semibold">{t('vGuideColAccuracy')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {STT_PROPOSAL_COMPARE.map(row => (
                <tr key={row.option}>
                  <td className="py-3 pr-4 font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                    {row.option}
                  </td>
                  <td className="py-3 pr-4 text-emerald-700 dark:text-emerald-400 font-semibold whitespace-nowrap">
                    {row.latency}
                  </td>
                  <td className="py-3 pr-4 text-zinc-700 dark:text-zinc-300">{row.support}</td>
                  <td className="py-3 text-zinc-700 dark:text-zinc-300">{row.accuracy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Interactive Voice-to-Journal Extraction Demo */}
        <div className="p-5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/80 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h5 className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {t('vGuideSlotTitle')}
              </h5>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('vGuideSlotSub')}
              </p>
            </div>
          </div>

          <input
            type="text"
            value={sampleJournalSpeech}
            onChange={e => {
              setHasEditedSample(true);
              setSampleJournalSpeech(e.target.value);
            }}
            className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">{t('vGuideSlotHeight')}</span>
              <span className="font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                {previewParsedJournal.heightCm ?? '—'}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">{t('vGuideSlotLeaves')}</span>
              <span className="font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                {previewParsedJournal.leafCount ?? '—'}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">{t('vGuideSlotMoisture')}</span>
              <span className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {previewParsedJournal.soilMoisturePercent !== undefined
                  ? `${previewParsedJournal.soilMoisturePercent}%`
                  : '—'}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">{t('vGuideSlotVitality')}</span>
              <span className="font-bold text-emerald-700 dark:text-emerald-400">
                {previewParsedJournal.vitalityStatus}
              </span>
            </div>
          </div>

          {previewParsedJournal.tags.length > 0 && (
            <div className="text-xs text-zinc-600 dark:text-zinc-300">
              <span className="font-semibold">{t('vGuideSlotAutoTags')} </span>
              <span>{previewParsedJournal.tags.join(' · ')}</span>
            </div>
          )}
        </div>
      </section>

      {/* Chapter 06: Zero-Touch Voice UI Plan */}
      <section className="bg-white dark:bg-zinc-900 rounded-3xl p-6 sm:p-8 border border-zinc-200 dark:border-zinc-800 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-100 dark:border-zinc-800 pb-4">
          <div className="space-y-1">
            <h4 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Mic className="w-5 h-5 text-emerald-600" />
              <span>{t('vGuideSec6Title')}</span>
            </h4>
            <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
              {t('vGuideSec6Sub')}
            </p>
          </div>

          {onOpenVoiceAssistant && (
            <button
              type="button"
              onClick={onOpenVoiceAssistant}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer shrink-0 transition-colors"
            >
              <Mic className="w-4 h-4" />
              <span>{t('vGuideOpenHandsFreeBtn')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-1.5">
            <div className="font-bold text-emerald-700 dark:text-emerald-400">
              {t('vGuideZero1Title')}
            </div>
            <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
              {t('vGuideZero1Desc')}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-1.5">
            <div className="font-bold text-sky-700 dark:text-sky-400">
              {t('vGuideZero2Title')}
            </div>
            <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
              {t('vGuideZero2Desc')}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-1.5">
            <div className="font-bold text-amber-700 dark:text-amber-400">
              {t('vGuideZero3Title')}
            </div>
            <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
              {t('vGuideZero3Desc')}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
