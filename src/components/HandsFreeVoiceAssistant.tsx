import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  X,
  RotateCcw,
  Droplets,
  Sprout,
  Stethoscope,
  BookOpen,
  Bot,
  WifiOff,
  CheckCircle2,
  Ear,
  Loader2,
  ArrowRight,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useHybridSpeechToText } from '../hooks/useHybridSpeechToText';
import { getCachedDiseases } from '../utils/offlineCache';
import {
  parseHandsFreeVoiceCommand,
  playVoiceChime,
  VoiceCommandResolution,
} from '../utils/voiceCommandEngine';
import { getLocaleTag } from '../utils/i18n';

interface HandsFreeVoiceAssistantProps {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onNavigateTab: (tab: string) => void;
  onOpenChatbotWithPrompt: (prompt: string) => void;
}

const SAMPLE_VOICE_COMMANDS = [
  {
    labelKey: 'voiceCmdSample1Label',
    icon: Droplets,
    hintKey: 'voiceCmdSample1Hint',
  },
  {
    labelKey: 'voiceCmdSample2Label',
    icon: CheckCircle2,
    hintKey: 'voiceCmdSample2Hint',
  },
  {
    labelKey: 'voiceCmdSample3Label',
    icon: Stethoscope,
    hintKey: 'voiceCmdSample3Hint',
  },
  {
    labelKey: 'voiceCmdSample4Label',
    icon: BookOpen,
    hintKey: 'voiceCmdSample4Hint',
  },
];

export const HandsFreeVoiceAssistant: React.FC<HandsFreeVoiceAssistantProps> = ({
  isOpen,
  onOpen,
  onClose,
  onNavigateTab,
  onOpenChatbotWithPrompt,
}) => {
  const {
    t,
    language,
    isOffline,
    plants,
    waterPlant,
    fertilizePlant,
    updateSoilMoisture,
    voiceSpeed,
    setVoiceSpeed,
  } = useApp();

  const [handsFreeLoop, setHandsFreeLoop] = useState<boolean>(true);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [lastResolution, setLastResolution] = useState<VoiceCommandResolution | null>(null);
  const [historyLog, setHistoryLog] = useState<VoiceCommandResolution[]>([]);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [manualDraft, setManualDraft] = useState<string>('');
  const lastSpokenRef = useRef<string>('');
  const shouldRelistenRef = useRef<boolean>(false);

  const stopSpeaking = useCallback(() => {
    shouldRelistenRef.current = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speakResponse = useCallback(
    (text: string, allowAutoRelisten: boolean, onRelisten?: () => void) => {
      if (!text.trim()) return;
      lastSpokenRef.current = text;

      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return;
      }

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text.replace(/[*#_`]/g, ''));
      utterance.lang = getLocaleTag(language);
      utterance.rate = voiceSpeed || 1.0;

      shouldRelistenRef.current = allowAutoRelisten;
      setIsSpeaking(true);

      utterance.onend = () => {
        setIsSpeaking(false);
        if (shouldRelistenRef.current && onRelisten) {
          shouldRelistenRef.current = false;
          window.setTimeout(() => {
            onRelisten();
          }, 450);
        }
      };
      utterance.onerror = () => {
        setIsSpeaking(false);
        shouldRelistenRef.current = false;
      };

      window.speechSynthesis.speak(utterance);
    },
    [language, voiceSpeed]
  );

  // Ref for relisten callback so useHybridSpeechToText avoids circular initialization
  const startListeningRef = useRef<(() => void) | null>(null);

  const executeTranscript = useCallback(
    (rawTranscript: string) => {
      const clean = rawTranscript.trim();
      if (!clean) return;
      setVoiceError(null);

      const resolution = parseHandsFreeVoiceCommand({
        transcript: clean,
        plants,
        diseases: getCachedDiseases(),
        language,
      });

      // Execute side effects safely
      if (resolution.intent === 'WATER_PLANT' && resolution.matchedPlant) {
        waterPlant(resolution.matchedPlant.id, t('voiceWaterNote'));
        playVoiceChime('success');
      } else if (resolution.intent === 'FERTILIZE_PLANT' && resolution.matchedPlant) {
        fertilizePlant(resolution.matchedPlant.id, t('voiceFertNote'));
        playVoiceChime('success');
      } else if (
        resolution.intent === 'UPDATE_MOISTURE' &&
        resolution.matchedPlant &&
        typeof resolution.moistureValue === 'number'
      ) {
        updateSoilMoisture(resolution.matchedPlant.id, resolution.moistureValue);
        playVoiceChime('success');
      } else if (resolution.intent === 'TTS_CONTROL') {
        if (resolution.ttsAction === 'stop') {
          stopSpeaking();
          setLastResolution(resolution);
          return;
        }
        if (resolution.ttsAction === 'repeat') {
          setLastResolution(resolution);
          if (lastSpokenRef.current) {
            speakResponse(lastSpokenRef.current, handsFreeLoop, () =>
              startListeningRef.current?.()
            );
          }
          return;
        }
        if (resolution.ttsAction === 'slower') {
          setVoiceSpeed(0.8);
        } else if (resolution.ttsAction === 'faster') {
          setVoiceSpeed(1.2);
        }
      } else if (resolution.intent === 'NAVIGATE' && resolution.targetTab) {
        playVoiceChime('success');
        window.setTimeout(() => onNavigateTab(resolution.targetTab!), 650);
      } else {
        playVoiceChime('success');
      }

      setLastResolution(resolution);
      setHistoryLog(prev => [resolution, ...prev].slice(0, 6));

      if (resolution.spokenReply) {
        const shouldContinue =
          handsFreeLoop && isOpen && resolution.intent !== 'NAVIGATE';
        speakResponse(resolution.spokenReply, shouldContinue, () =>
          startListeningRef.current?.()
        );
      }
    },
    [
      plants,
      language,
      waterPlant,
      fertilizePlant,
      updateSoilMoisture,
      stopSpeaking,
      handsFreeLoop,
      isOpen,
      speakResponse,
      setVoiceSpeed,
      onNavigateTab,
    ]
  );

  const {
    isListening,
    isTranscribingAudio,
    interimText,
    activeEngine,
    startListening,
    stopListening,
    toggleListening,
  } = useHybridSpeechToText({
    language,
    preferredMode: 'auto',
    onFinalTranscript: transcript => {
      executeTranscript(transcript);
    },
    onErrorNotice: msg => {
      setVoiceError(msg);
      playVoiceChime('error');
    },
  });

  useEffect(() => {
    startListeningRef.current = () => {
      if (isOpen && !isListening && !isTranscribingAudio) {
        playVoiceChime('listen');
        startListening();
      }
    };
  }, [isOpen, isListening, isTranscribingAudio, startListening]);

  useEffect(() => {
    if (!isOpen) {
      stopListening();
      stopSpeaking();
    }
  }, [isOpen, stopListening, stopSpeaking]);

  const handleToggleMic = () => {
    stopSpeaking();
    setVoiceError(null);
    if (!isListening) {
      playVoiceChime('listen');
    }
    toggleListening();
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => {
          onOpen();
          playVoiceChime('listen');
        }}
        aria-label={t('voiceFabAria')}
        className="fixed right-4 bottom-20 sm:bottom-6 z-40 w-14 h-14 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg border border-emerald-500 flex items-center justify-center cursor-pointer transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        title={t('voiceFabTitle')}
      >
        <Mic className="w-6 h-6" />
      </button>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('voiceModalTitle')}
    >
      <div className="w-full sm:max-w-2xl bg-white dark:bg-zinc-900 rounded-t-3xl sm:rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Top Bar */}
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 bg-zinc-50 dark:bg-zinc-900">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <Ear className="w-4 h-4 shrink-0" />
              <span>{t('voiceModalEyebrow')}</span>
              {isOffline && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-700 dark:text-amber-400 flex items-center gap-1">
                    <WifiOff className="w-3.5 h-3.5" />
                    {t('voiceOfflineReady')}
                  </span>
                </>
              )}
            </div>
            <h3 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 truncate">
              {t('voiceModalHeadline')}
            </h3>
          </div>

          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              stopListening();
              onClose();
            }}
            className="min-w-[44px] min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 flex items-center justify-center cursor-pointer shrink-0"
            aria-label={t('voiceCloseAria')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1">
          {/* Primary Field Ergonomic Mic Control */}
          <div className="p-5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/80 flex flex-col sm:flex-row items-center gap-4">
            <button
              type="button"
              onClick={handleToggleMic}
              className={`w-20 h-20 rounded-2xl flex flex-col items-center justify-center gap-1 font-bold text-xs cursor-pointer shrink-0 transition-transform active:scale-95 ${
                isListening
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : isTranscribingAudio
                  ? 'bg-amber-600 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              {isTranscribingAudio ? (
                <Loader2 className="w-7 h-7 animate-spin" />
              ) : isListening ? (
                <MicOff className="w-7 h-7" />
              ) : (
                <Mic className="w-7 h-7" />
              )}
              <span>{isListening ? t('voiceBtnStop') : isTranscribingAudio ? t('voiceBtnTranslating') : t('voiceBtnSpeak')}</span>
            </button>

            <div className="flex-1 text-center sm:text-left space-y-1.5 min-w-0">
              <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {isListening
                  ? t('voiceStatusListening')
                  : isTranscribingAudio
                  ? t('voiceStatusTranscribing')
                  : isSpeaking
                  ? t('voiceStatusSpeaking')
                  : t('voiceStatusIdle')}
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {interimText
                  ? t('voiceInterimHearing', { text: interimText })
                  : t('voiceEngineLabel', {
                      engine:
                        activeEngine === 'gemini-3.5-transcribe'
                          ? t('voiceEngineGemini')
                          : t('voiceEngineWebSpeech'),
                    })}
              </p>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setHandsFreeLoop(prev => !prev)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                    handsFreeLoop
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700'
                  }`}
                >
                  {handsFreeLoop ? t('voiceLoopOn') : t('voiceLoopOff')}
                </button>

                {isSpeaking ? (
                  <button
                    type="button"
                    onClick={stopSpeaking}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <VolumeX className="w-3.5 h-3.5" />
                    <span>{t('voiceStopReadingBtn')}</span>
                  </button>
                ) : (
                  lastSpokenRef.current && (
                    <button
                      type="button"
                      onClick={() =>
                        speakResponse(lastSpokenRef.current, handsFreeLoop, () =>
                          startListeningRef.current?.()
                        )
                      }
                      className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{t('voiceReadAgainBtn')}</span>
                    </button>
                  )
                )}

                <div className="flex items-center gap-1 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl p-0.5 text-[11px] font-bold tabular-nums">
                  {[0.8, 1.0, 1.2].map(rate => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => setVoiceSpeed(rate)}
                      className={`px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors ${
                        Math.abs((voiceSpeed || 1.0) - rate) < 0.05
                          ? 'bg-emerald-600 text-white'
                          : 'text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {rate}x
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {voiceError && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
              {voiceError}
            </div>
          )}

          {/* Latest Action & Spoken Guidance Result */}
          {lastResolution && (
            <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                  {lastResolution.intent}
                </span>
                <span className="text-zinc-500 dark:text-zinc-400">
                  {t('voiceCmdLabel', { text: lastResolution.originalTranscript })}
                </span>
              </div>
              <h4 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100">
                {lastResolution.headline}
              </h4>
              {lastResolution.spokenReply && (
                <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed flex items-start gap-2">
                  <Volume2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{lastResolution.spokenReply}</span>
                </p>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                {lastResolution.matchedPlant && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateTab('garden');
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-emerald-300 dark:border-emerald-700 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sprout className="w-3.5 h-3.5" />
                    <span>{t('voiceViewPlantBtn', { name: lastResolution.matchedPlant.name })}</span>
                  </button>
                )}
                {lastResolution.matchedDisease && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateTab('library');
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-emerald-300 dark:border-emerald-700 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>{t('voiceOpenWikiBtn')}</span>
                  </button>
                )}
                {lastResolution.shouldOpenChatbot && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenChatbotWithPrompt(lastResolution.originalTranscript);
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Bot className="w-3.5 h-3.5" />
                    <span>{t('voiceAskAiDeepBtn')}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Hands-free Sample Commands + Fallback Text Tester */}
          <div className="space-y-2.5">
            <div className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
              {t('voiceSamplesHeading')}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SAMPLE_VOICE_COMMANDS.map(cmd => {
                const Icon = cmd.icon;
                const cmdText = t(cmd.labelKey);
                return (
                  <button
                    key={cmd.labelKey}
                    type="button"
                    onClick={() => executeTranscript(cmdText)}
                    className="min-h-[48px] p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 border border-zinc-200 dark:border-zinc-700 text-left flex items-center gap-3 cursor-pointer transition-colors"
                  >
                    <Icon className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                        “{cmdText}”
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {t(cmd.hintKey)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={e => {
                e.preventDefault();
                if (!manualDraft.trim()) return;
                executeTranscript(manualDraft);
                setManualDraft('');
              }}
              className="flex gap-2 pt-1"
            >
              <input
                type="text"
                value={manualDraft}
                onChange={e => setManualDraft(e.target.value)}
                placeholder={t('voiceManualPlaceholder')}
                className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-bold cursor-pointer shrink-0"
              >
                {t('voiceRunCmdBtn')}
              </button>
            </form>
          </div>

          {historyLog.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <div className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                {t('voiceHistoryTitle', { count: historyLog.length })}
              </div>
              <div className="space-y-1">
                {historyLog.slice(0, 3).map((item, idx) => (
                  <div
                    key={`${item.originalTranscript}-${idx}`}
                    className="text-xs text-zinc-600 dark:text-zinc-300 flex items-center justify-between gap-2"
                  >
                    <span className="truncate">“{item.originalTranscript}”</span>
                    <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 shrink-0">
                      {item.intent}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
