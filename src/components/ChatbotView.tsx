import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import {
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Bot,
  User,
  RefreshCw,
  Lightbulb,
  Radio,
  SlidersHorizontal,
  WifiOff,
  Volume1,
  BookOpen,
  BookOpenText,
  Loader2,
} from 'lucide-react';
import { findOfflineAgriculturalAnswer } from '../utils/offlineChatKnowledge';
import {
  detectVoiceNavigationIntent,
  SttEngineMode,
  useHybridSpeechToText,
} from '../hooks/useHybridSpeechToText';
import { getLocaleTag } from '../utils/i18n';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  createdAt: string;
  isOfflineSource?: boolean;
}

interface FarmerScenario {
  id: string;
  label: string;
  systemGoal: string;
  samplePrompt: string;
}

interface ChatbotViewProps {
  initialPrompt?: string;
  onOpenVoiceGuide?: () => void;
  onNavigateTab?: (tab: string) => void;
}

export const ChatbotView: React.FC<ChatbotViewProps> = ({
  initialPrompt,
  onOpenVoiceGuide,
  onNavigateTab,
}) => {
  const {
    t,
    language,
    isOffline,
    autoSpeak,
    toggleAutoSpeak,
    voiceSpeed,
    setVoiceSpeed,
    plants,
    weather,
    farmLocation,
  } = useApp();

  const farmerScenarios = useMemo<FarmerScenario[]>(
    () => [
      {
        id: 'disease',
        label: t('botScen1Label'),
        systemGoal: t('botScen1Goal'),
        samplePrompt: t('botScen1Prompt'),
      },
      {
        id: 'voice-journal',
        label: t('botScen2Label'),
        systemGoal: t('botScen2Goal'),
        samplePrompt: t('botScen2Prompt'),
      },
      {
        id: 'irrigation',
        label: t('botScen3Label'),
        systemGoal: t('botScen3Goal'),
        samplePrompt: t('botScen3Prompt'),
      },
      {
        id: 'weather',
        label: t('botScen4Label'),
        systemGoal: t('botScen4Goal'),
        samplePrompt: t('botScen4Prompt'),
      },
      {
        id: 'market',
        label: t('botScen5Label'),
        systemGoal: t('botScen5Goal'),
        samplePrompt: t('botScen5Prompt'),
      },
      {
        id: 'commands',
        label: t('botScen6Label'),
        systemGoal: t('botScen6Goal'),
        samplePrompt: t('botScen6Prompt'),
      },
    ],
    [t]
  );

  const getGreeting = () => t('botGreeting');

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'm-0',
      role: 'model',
      text: getGreeting(),
      createdAt: t('justNow')
    }
  ]);

  const [inputText, setInputText] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSpeakingId, setIsSpeakingId] = useState<string | null>(null);
  const [showVoiceSettings, setShowVoiceSettings] = useState<boolean>(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [activeScenarioId, setActiveScenarioId] = useState<string>('disease');
  const [sttMode, setSttMode] = useState<SttEngineMode>('auto');

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeScenarioObj =
    farmerScenarios.find(s => s.id === activeScenarioId) || farmerScenarios[0];

  const currentSuggestions = useMemo(
    () => [t('botSugg1'), t('botSugg2'), t('botSugg3'), t('botSugg4')],
    [t]
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  useEffect(() => {
    if (initialPrompt) {
      setInputText(initialPrompt);
    }
  }, [initialPrompt]);

  const showTempVoiceNotice = (msg: string) => {
    setVoiceNotice(msg);
    setTimeout(() => setVoiceNotice(null), 4000);
  };

  const {
    isListening,
    isTranscribingAudio,
    interimText,
    activeEngine,
    toggleListening: toggleVoiceRecording,
  } = useHybridSpeechToText({
    language,
    preferredMode: sttMode,
    onFinalTranscript: transcript => {
      const navIntent = detectVoiceNavigationIntent(transcript);
      if (navIntent && onNavigateTab) {
        showTempVoiceNotice(t('botNavNotice', { label: navIntent.label }));
        setTimeout(() => onNavigateTab(navIntent.tab), 450);
        return;
      }
      setInputText(prev => (prev ? `${prev} ${transcript}` : transcript));
    },
    onErrorNotice: msg => {
      showTempVoiceNotice(msg);
    },
  });

  const handleSpeakText = (msgId: string, text: string) => {
    if (!('speechSynthesis' in window)) {
      showTempVoiceNotice(t('botTtsUnsupported'));
      return;
    }

    if (isSpeakingId === msgId) {
      window.speechSynthesis.cancel();
      setIsSpeakingId(null);
      return;
    }

    window.speechSynthesis.cancel();
    const cleanText = text.replace(/[*#_`]/g, '');
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = getLocaleTag(language);
    utterance.rate = voiceSpeed || 1.0;

    utterance.onend = () => {
      setIsSpeakingId(null);
    };
    utterance.onerror = () => {
      setIsSpeakingId(null);
    };

    setIsSpeakingId(msgId);
    window.speechSynthesis.speak(utterance);
  };

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputText).trim();
    if (!text || isLoading) return;

    const userMsg: ChatMessage = {
      id: `m-${Date.now()}`,
      role: 'user',
      text,
      createdAt: t('justNow')
    };

    setMessages(prev => [...prev, userMsg]);
    setInputText('');
    setIsLoading(true);

    // If currently offline or simulated offline, serve instant local knowledge response
    if (isOffline) {
      setTimeout(() => {
        const offlineReply = findOfflineAgriculturalAnswer(text, language);
        const botMsg: ChatMessage = {
          id: `m-bot-${Date.now()}`,
          role: 'model',
          text: offlineReply,
          createdAt: t('justNow'),
          isOfflineSource: true
        };
        setMessages(prev => [...prev, botMsg]);
        setIsLoading(false);

        if (autoSpeak) {
          handleSpeakText(botMsg.id, botMsg.text);
        }
      }, 350);
      return;
    }

    try {
      const navIntent = detectVoiceNavigationIntent(text);
      if (navIntent && onNavigateTab) {
        const botMsg: ChatMessage = {
          id: `m-bot-${Date.now()}`,
          role: 'model',
          text: t('botNavOpening', { label: navIntent.label }),
          createdAt: t('justNow'),
        };
        setMessages(prev => [...prev, botMsg]);
        setIsLoading(false);
        setTimeout(() => onNavigateTab(navIntent.tab), 350);
        return;
      }

      const response = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: messages.slice(-8).map(m => ({ role: m.role, text: m.text })),
          userMessage: text,
          language,
          activeScenario: `${activeScenarioObj.label}: ${activeScenarioObj.systemGoal}`,
          gardenContext: {
            location: farmLocation.name,
            weather: {
              temp: weather.temp,
              humidity: weather.humidity,
              condition: weather.condition,
            },
            plants: plants.slice(0, 10).map(p => ({
              name: p.name,
              moisture: p.soilMoisturePercent,
              wateringDays: p.wateringFrequencyDays,
              healthScore: p.healthScore,
            })),
          },
        }),
      });

      if (!response.ok) {
        throw new Error(t('botServerErr'));
      }

      const data = await response.json();
      const botReply = data.reply || data.fallbackReply;

      const botMsg: ChatMessage = {
        id: `m-bot-${Date.now()}`,
        role: 'model',
        text: botReply,
        createdAt: t('justNow')
      };

      setMessages(prev => [...prev, botMsg]);

      if (autoSpeak) {
        handleSpeakText(botMsg.id, botMsg.text);
      }
    } catch (err) {
      console.warn('API error, using offline agricultural knowledge response:', err);
      const fallbackText = findOfflineAgriculturalAnswer(text, language);

      const botMsg: ChatMessage = {
        id: `m-bot-${Date.now()}`,
        role: 'model',
        text: fallbackText,
        createdAt: t('justNow'),
        isOfflineSource: true
      };
      setMessages(prev => [...prev, botMsg]);

      if (autoSpeak) {
        handleSpeakText(botMsg.id, botMsg.text);
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-2 sm:px-6 py-3 flex flex-col h-[calc(100vh-140px)] min-h-[560px]">
      {/* Chat header */}
      <div className="bg-white dark:bg-zinc-900 rounded-t-3xl p-3 sm:p-4 border border-zinc-200 dark:border-zinc-800 shadow-xs flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="relative">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center text-white shadow-md shadow-emerald-600/30">
              <Bot className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <span className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white dark:border-zinc-900 ${isOffline ? 'bg-amber-500' : 'bg-emerald-500'}`} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-extrabold text-sm sm:text-base text-zinc-900 dark:text-zinc-100">
                {t('botHeaderTitle')}
              </h3>
              {isOffline ? (
                <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 text-[10px] font-bold flex items-center gap-1">
                  <WifiOff className="w-2.5 h-2.5" />
                  Offline
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 text-[10px] font-bold">
                  Gemini 4 Hydrogen
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('botHeaderSubtitle')}
            </p>
          </div>
        </div>

        {/* Header Tools: Hands-free Voice Toggle, Guide & Refresh */}
        <div className="flex items-center gap-2">
          {onOpenVoiceGuide && (
            <button
              type="button"
              onClick={onOpenVoiceGuide}
              className="px-2.5 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              title={t('voiceGuideBtn')}
            >
              <BookOpen className="w-3.5 h-3.5 text-emerald-600" />
              <span className="hidden md:inline">{t('voiceGuideBtn')}</span>
            </button>
          )}
          {/* Hands-Free Voice AutoSpeak Button */}
          <button
            onClick={toggleAutoSpeak}
            className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              autoSpeak
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200'
            }`}
            title={t('voiceAutoSpeak')}
          >
            {autoSpeak ? (
              <Radio className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
            ) : (
              <Volume1 className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">
              {autoSpeak ? t('botHandsFreeOn') : t('botHandsFreeOff')}
            </span>
          </button>

          {/* Voice Settings Slider Trigger */}
          <button
            onClick={() => setShowVoiceSettings(!showVoiceSettings)}
            className="p-1.5 rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            title={t('settings')}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          {/* Clear chat button */}
          <button
            onClick={() =>
              setMessages([
                {
                  id: `m-${Date.now()}`,
                  role: 'model',
                  text: getGreeting(),
                  createdAt: t('justNow')
                }
              ])
            }
            className="text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300 flex items-center gap-1 cursor-pointer p-1.5"
            title={t('botRefreshTitle')}
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Voice Speed Dropdown Panel if toggled */}
      {showVoiceSettings && (
        <div className="bg-emerald-50 dark:bg-zinc-800/70 px-4 py-2.5 border-x border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs text-zinc-700 dark:text-zinc-300 shrink-0">
          <div className="flex items-center gap-2">
            <span className="font-bold">{t('voiceSpeed')}:</span>
            <div className="flex gap-1.5">
              {[0.8, 1.0, 1.2].map(speed => (
                <button
                  key={speed}
                  onClick={() => setVoiceSpeed(speed)}
                  className={`px-2 py-0.5 rounded-md font-semibold text-xs cursor-pointer ${
                    voiceSpeed === speed
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700'
                  }`}
                >
                  {speed === 0.8 ? t('botSpeedSlow') : speed === 1.0 ? t('botSpeedNormal') : t('botSpeedFast')}
                </button>
              ))}
            </div>
          </div>
          <button
            onClick={() => handleSpeakText('test-voice', t('botTestVoiceSample'))}
            className="text-emerald-700 dark:text-emerald-400 font-bold hover:underline cursor-pointer flex items-center gap-1"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>{t('botTestVoiceBtn')}</span>
          </button>
        </div>
      )}

      {/* Messages Thread (Scrollable) */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-zinc-50 dark:bg-zinc-950 border-x border-zinc-200 dark:border-zinc-800">
        {messages.map(msg => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              className={`flex items-start gap-2.5 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
            >
              {/* Avatar */}
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-white ${
                  isUser
                    ? 'bg-zinc-800 dark:bg-zinc-700'
                    : 'bg-gradient-to-tr from-emerald-600 to-teal-500 shadow-xs'
                }`}
              >
                {isUser ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
              </div>

              {/* Message Bubble */}
              <div
                className={`max-w-[85%] sm:max-w-[78%] rounded-2xl p-3.5 text-xs sm:text-sm space-y-1.5 leading-relaxed shadow-xs ${
                  isUser
                    ? 'bg-emerald-600 text-white rounded-tr-xs'
                    : 'bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-800 rounded-tl-xs'
                }`}
              >
                <div className="whitespace-pre-wrap">{msg.text}</div>

                <div
                  className={`flex items-center justify-between gap-2 pt-1 text-[10px] ${
                    isUser ? 'text-emerald-200' : 'text-zinc-400'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span>{msg.createdAt}</span>
                    {msg.isOfflineSource && (
                      <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 font-bold text-[9px]">
                        {t('botOfflineSource')}
                      </span>
                    )}
                  </div>

                  {!isUser && (
                    <button
                      onClick={() => handleSpeakText(msg.id, msg.text)}
                      className="p-1 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-emerald-600 dark:text-emerald-400 flex items-center gap-1 cursor-pointer font-semibold"
                      title={isSpeakingId === msg.id ? t('botStopSpeaking') : t('voiceSpeakOut')}
                    >
                      {isSpeakingId === msg.id ? (
                        <>
                          <VolumeX className="w-3.5 h-3.5 text-rose-500 animate-pulse" />
                          <span className="text-rose-500">{t('botSpeakingLabel')}</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>{t('botListenBtn')}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {isLoading && (
          <div className="flex items-center gap-2.5 text-zinc-500 text-xs pl-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center text-emerald-600">
              <Bot className="w-4 h-4 animate-bounce" />
            </div>
            <div className="bg-white dark:bg-zinc-900 p-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>{t('botThinkingLabel')}</span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Farmer Scenarios Bar & Quick Voice-to-Journal Shortcut */}
      <div className="bg-white dark:bg-zinc-900 px-3 py-2 border-x border-zinc-200 dark:border-zinc-800 space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            {farmerScenarios.map(sc => {
              const active = sc.id === activeScenarioId;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => {
                    setActiveScenarioId(sc.id);
                    setInputText(sc.samplePrompt);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ${
                    active
                      ? 'bg-emerald-600 text-white'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-emerald-50 dark:hover:bg-zinc-700'
                  }`}
                >
                  {sc.label}
                </button>
              );
            })}
          </div>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('journal')}
              className="px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
            >
              <BookOpenText className="w-3.5 h-3.5" />
              <span>{t('botVoiceJournalBtn')}</span>
            </button>
          )}
        </div>

        {/* Suggestion Chips */}
        <div className="flex items-center gap-1.5 whitespace-nowrap overflow-x-auto no-scrollbar">
          <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          {currentSuggestions.map((chip, idx) => (
            <button
              key={idx}
              onClick={() => handleSendMessage(chip)}
              className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-emerald-50 dark:hover:bg-zinc-700 hover:text-emerald-700 dark:hover:text-emerald-300 text-[11px] font-medium transition-colors cursor-pointer shrink-0"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      {/* Input Box & Hybrid STT Voice Controls */}
      <div className="bg-white dark:bg-zinc-900 rounded-b-3xl p-3 sm:p-4 border border-zinc-200 dark:border-zinc-800 shadow-md shrink-0 space-y-2">
        {voiceNotice && (
          <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs font-semibold">
            {voiceNotice}
          </div>
        )}
        {(isListening || isTranscribingAudio) && (
          <div className="flex items-center justify-between px-3 py-2 bg-rose-50 dark:bg-rose-950/40 rounded-xl text-rose-700 dark:text-rose-300 text-xs border border-rose-200 dark:border-rose-900">
            <div className="flex items-center gap-2 font-semibold min-w-0">
              {isTranscribingAudio ? (
                <Loader2 className="w-4 h-4 text-emerald-600 animate-spin shrink-0" />
              ) : (
                <Mic className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span className="truncate">
                {isTranscribingAudio
                  ? t('botTranscribingGemini')
                  : interimText || `${t('voiceListening')} (${activeEngine === 'gemini-3.5-transcribe' ? t('botSttGeminiBadge') : t('botSttWebSpeechBadge')})`}
              </span>
            </div>
            {isListening && (
              <button
                type="button"
                onClick={toggleVoiceRecording}
                className="font-bold underline text-xs cursor-pointer px-2 py-0.5 bg-rose-200 dark:bg-rose-900 rounded shrink-0"
              >
                {t('voiceStop')}
              </button>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
          <div className="flex items-center gap-1.5">
            <span>{t('botSttEngineLabel')}</span>
            <button
              type="button"
              onClick={() => setSttMode(prev => (prev === 'auto' ? 'gemini' : 'auto'))}
              className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 font-semibold hover:bg-emerald-50 dark:hover:bg-zinc-700 cursor-pointer"
            >
              {sttMode === 'gemini' ? t('botSttModeGemini') : t('botSttModeAuto')}
            </button>
          </div>
          <span className="hidden sm:inline">{t('botVoiceCmdHint')}</span>
        </div>

        <form
          onSubmit={e => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="flex items-center gap-2"
        >
          {/* Voice Input Microphone Button */}
          <button
            type="button"
            onClick={toggleVoiceRecording}
            disabled={isTranscribingAudio}
            className={`min-h-[44px] min-w-[44px] p-2.5 sm:p-3 rounded-2xl font-bold transition-colors cursor-pointer flex items-center justify-center disabled:opacity-50 ${
              isListening
                ? 'bg-rose-600 text-white'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-emerald-50 dark:hover:bg-zinc-700 hover:text-emerald-600'
            }`}
            title={isListening ? t('voiceStop') : t('voiceClickToSpeak')}
          >
            {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          {/* Text Input */}
          <input
            type="text"
            value={inputText}
            onChange={e => setInputText(e.target.value)}
            placeholder={t('botInputPlaceholder')}
            className="flex-1 px-4 py-2.5 sm:py-3 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 focus:outline-emerald-600"
          />

          {/* Send Button */}
          <button
            type="submit"
            disabled={!inputText.trim() || isLoading}
            className="p-2.5 sm:p-3 rounded-2xl bg-emerald-600 text-white font-bold hover:bg-emerald-700 transition-colors disabled:opacity-40 cursor-pointer shadow-md shadow-emerald-600/20"
          >
            <Send className="w-5 h-5" />
          </button>
        </form>
      </div>
    </div>
  );
};
