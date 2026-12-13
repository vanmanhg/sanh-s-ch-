import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import { useSecurity } from '../context/SecurityContext';
import { SUPPORTED_LANGUAGES } from '../utils/i18n';
import { lockPinVaultInMemory } from '../utils/clientCryptoVault';
import {
  SlidersHorizontal,
  X,
  Search,
  Flower2,
  ScanLine,
  Stethoscope,
  CalendarDays,
  CalendarClock,
  BookOpenText,
  Bot,
  ShieldCheck,
  Droplets,
  CloudRain,
  Bug,
  Volume2,
  Sun,
  Moon,
  Monitor,
  Check,
  Bell,
  RefreshCw,
  HardDriveDownload,
  Share2,
  Lock,
  LogIn,
  LogOut,
  ArrowUpRight,
  Cloud,
  WifiOff,
  Loader2,
} from 'lucide-react';

interface SmartSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: string;
  onNavigate: (tabId: string) => void;
  onOpenShare: () => void;
  onOpenCacheModal: () => void;
}

type SettingsTabId = 'essentials' | 'appearance' | 'alerts_security';

export const SmartSettingsModal: React.FC<SmartSettingsModalProps> = ({
  isOpen,
  onClose,
  activeTab,
  onNavigate,
  onOpenShare,
  onOpenCacheModal,
}) => {
  const {
    themePreference,
    setThemePreference,
    language,
    setLanguage,
    t,
    autoSpeak,
    toggleAutoSpeak,
    voiceSpeed,
    setVoiceSpeed,
    plants,
    plantsDueForWatering,
    dailyWateringReminder,
    updateDailyWateringReminder,
    weather,
    weatherAlertThresholds,
    updateWeatherAlertThresholds,
    weatherPushEnabled,
    toggleWeatherPushEnabled,
    isPestPushEnabled,
    togglePestPushNotifications,
    pushNotificationPermission,
    requestPushPermission,
    isWeatherLoading,
    refreshLiveWeather,
    isSimulatedOffline,
    toggleSimulatedOffline,
    cacheMetadata,
    syncCache,
  } = useApp();

  const { user, isSigningIn, signInWithGoogle, signOutUser } = useFirebaseAuth();
  const { status: secStatus, vaultStatus, refreshVaultStatus } = useSecurity();

  const [sectionTab, setSectionTab] = useState<SettingsTabId>('essentials');
  const [searchQuery, setSearchQuery] = useState('');
  const [draftThresholds, setDraftThresholds] = useState(weatherAlertThresholds);
  const [savingThresholds, setSavingThresholds] = useState(false);
  const [thresholdNotice, setThresholdNotice] = useState<string | null>(null);
  const [cacheSyncedNotice, setCacheSyncedNotice] = useState(false);

  useEffect(() => {
    setDraftThresholds(weatherAlertThresholds);
  }, [weatherAlertThresholds]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const query = searchQuery.trim().toLowerCase();

  const coreFunctions = useMemo(
    () => [
      {
        id: 'garden',
        title: t('navGarden'),
        meta: `${plants.length} ${t('smartUnitPlants')} · ${plantsDueForWatering.length} ${t('smartUnitNeedWater')}`,
        keywords: 'garden plant watering cay tuoi vuon',
        icon: Flower2,
      },
      {
        id: 'identify',
        title: t('navIdentify'),
        meta: t('smartFeatIdentifyMeta'),
        keywords: 'identify camera photo scan nhan dien anh',
        icon: ScanLine,
      },
      {
        id: 'diagnosis',
        title: t('navDiagnosis'),
        meta: t('smartFeatDiagnosisMeta'),
        keywords: 'disease diagnosis treatment pest benh la dieu tri',
        icon: Stethoscope,
      },
      {
        id: 'weather-digest',
        title: t('navWeatherDigest'),
        meta: `${weather.temp}°C · ${weather.humidity}% RH`,
        keywords: 'weather weekly digest anomaly thoi tiet tuan nhiet do do am',
        icon: CalendarDays,
      },
      {
        id: 'care-planner',
        title: t('navCarePlanner'),
        meta: dailyWateringReminder.enabled
          ? `${t('onLabel')} · ${dailyWateringReminder.time}`
          : t('offLabel'),
        keywords: 'care planner schedule reminder lich cham soc tuoi',
        icon: CalendarClock,
      },
      {
        id: 'journal',
        title: t('navGrowthJournal'),
        meta: t('smartFeatJournalMeta'),
        keywords: 'journal qr code scan label nhat ky ma qr',
        icon: BookOpenText,
      },
      {
        id: 'chatbot',
        title: t('navChatbot'),
        meta: t('smartFeatChatbotMeta'),
        keywords: 'ai chatbot doctor ask bot bac si cay trong',
        icon: Bot,
      },
      {
        id: 'security',
        title: t('navSecurity'),
        meta: secStatus.totpEnabled ? t('secPosture2faOn') : t('secPosture2faOff'),
        keywords: 'security 2fa privacy encryption gdpr bao mat ma hoa',
        icon: ShieldCheck,
      },
    ],
    [
      t,
      plants.length,
      plantsDueForWatering.length,
      weather.temp,
      weather.humidity,
      dailyWateringReminder.enabled,
      dailyWateringReminder.time,
      secStatus.totpEnabled,
    ]
  );

  const filteredCoreFunctions = useMemo(() => {
    if (!query) return coreFunctions;
    return coreFunctions.filter(
      item =>
        item.title.toLowerCase().includes(query) ||
        item.meta.toLowerCase().includes(query) ||
        item.keywords.includes(query)
    );
  }, [coreFunctions, query]);

  const matchesSection = (terms: string) => {
    if (!query) return true;
    return terms.toLowerCase().includes(query);
  };

  if (!isOpen) return null;

  const handleSaveThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingThresholds(true);
    setThresholdNotice(null);
    try {
      await updateWeatherAlertThresholds(draftThresholds);
      setThresholdNotice(user ? t('smartThresholdsSavedCloud') : t('smartThresholdsSavedLocal'));
    } catch {
      setThresholdNotice(t('smartThresholdsSavedLocal'));
    } finally {
      setSavingThresholds(false);
      setTimeout(() => setThresholdNotice(null), 3500);
    }
  };

  const navigateAndClose = (tabId: string) => {
    onNavigate(tabId);
    onClose();
  };

  const showEssentials = Boolean(query) || sectionTab === 'essentials';
  const showAppearance = Boolean(query) || sectionTab === 'appearance';
  const showAlertsSecurity = Boolean(query) || sectionTab === 'alerts_security';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="smart-settings-title"
    >
      <div
        className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 max-w-2xl w-full shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 shrink-0">
              <SlidersHorizontal className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="smart-settings-title"
                className="text-base sm:text-lg font-extrabold text-zinc-900 dark:text-zinc-100 truncate"
              >
                {t('smartSettingsTitle')}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('smartSettingsSubtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search + Segmented Section Tabs */}
        <div className="px-5 pt-3 pb-3 border-b border-zinc-200 dark:border-zinc-800 space-y-3 bg-zinc-50/70 dark:bg-zinc-950/40">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={t('smartSearchPlaceholder')}
              className="w-full pl-9 pr-8 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 cursor-pointer"
                aria-label={t('close')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {!query && (
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-200/70 dark:bg-zinc-800">
              {(
                [
                  { id: 'essentials', label: t('smartTabEssentials') },
                  { id: 'appearance', label: t('smartTabAppearance') },
                  { id: 'alerts_security', label: t('smartTabAlertsSecurity') },
                ] as Array<{ id: SettingsTabId; label: string }>
              ).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSectionTab(tab.id)}
                  className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer truncate ${
                    sectionTab === tab.id
                      ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* SECTION 1: ESSENTIALS */}
          {showEssentials && (
            <>
              {/* 1A. Core Application Functions Launcher */}
              {filteredCoreFunctions.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      {t('smartCoreFunctionsHeading')}
                    </h3>
                    <span className="text-xs text-zinc-400 tabular-nums">
                      {filteredCoreFunctions.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {filteredCoreFunctions.map(fn => {
                      const Icon = fn.icon;
                      const isCurrent = activeTab === fn.id;
                      return (
                        <button
                          key={fn.id}
                          type="button"
                          onClick={() => navigateAndClose(fn.id)}
                          className={`flex items-center justify-between gap-3 p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                            isCurrent
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-500/60'
                              : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/60'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="p-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-emerald-700 dark:text-emerald-400 shrink-0">
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                {fn.title}
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate tabular-nums">
                                {fn.meta}
                              </div>
                            </div>
                          </div>
                          <ArrowUpRight className="w-4 h-4 text-zinc-400 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* 1B. Essential Live Automation Toggles */}
              {(matchesSection('watering reminder nhac tuoi gio tuoi') ||
                matchesSection('weather push alert canh bao thoi tiet') ||
                matchesSection('pest push alert sau benh') ||
                matchesSection('voice auto speak giong noi')) && (
                <section className="space-y-3">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    {t('smartQuickTogglesHeading')}
                  </h3>
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800 overflow-hidden">
                    {/* Daily Watering Reminder */}
                    {matchesSection('watering reminder nhac tuoi gio tuoi') && (
                      <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <Droplets className="w-4 h-4 text-sky-600 dark:text-sky-400 mt-0.5 shrink-0" />
                          <div>
                            <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                              {t('smartToggleWateringTitle')}
                            </div>
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              {t('smartToggleWateringDesc')}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="time"
                            value={dailyWateringReminder.time}
                            onChange={e =>
                              updateDailyWateringReminder({ time: e.target.value })
                            }
                            aria-label={t('smartToggleWateringTitle')}
                            className="px-2 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs font-bold text-zinc-800 dark:text-zinc-100 tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateDailyWateringReminder({
                                enabled: !dailyWateringReminder.enabled,
                              })
                            }
                            className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                              dailyWateringReminder.enabled
                                ? 'bg-emerald-600 text-white'
                                : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300'
                            }`}
                          >
                            {dailyWateringReminder.enabled ? t('onLabel') : t('offLabel')}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Extreme Weather Auto Push */}
                    {matchesSection('weather push alert canh bao thoi tiet') && (
                      <div className="p-3.5 flex items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <CloudRain className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                          <div>
                            <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                              {t('smartToggleWeatherPushTitle')}
                            </div>
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                              ≥{weatherAlertThresholds.heatThresholdC}°C · ≤{weatherAlertThresholds.coldThresholdC}°C · ≥{weatherAlertThresholds.rainThresholdMm}mm
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={toggleWeatherPushEnabled}
                          className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                            weatherPushEnabled
                              ? 'bg-emerald-600 text-white'
                              : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          {weatherPushEnabled ? t('onLabel') : t('offLabel')}
                        </button>
                      </div>
                    )}

                    {/* Pest Early Warning Push */}
                    {matchesSection('pest push alert sau benh') && (
                      <div className="p-3.5 flex items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <Bug className="w-4 h-4 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0" />
                          <div>
                            <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                              {t('smartTogglePestPushTitle')}
                            </div>
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              {t('smartTogglePestPushDesc')}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={togglePestPushNotifications}
                          className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                            isPestPushEnabled
                              ? 'bg-emerald-600 text-white'
                              : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          {isPestPushEnabled ? t('onLabel') : t('offLabel')}
                        </button>
                      </div>
                    )}

                    {/* Hands-free Voice Output */}
                    {matchesSection('voice auto speak giong noi') && (
                      <div className="p-3.5 flex items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                          <div>
                            <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                              {t('voiceAutoSpeak')}
                            </div>
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              {t('voiceHandsFree')}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="flex gap-1">
                            {[0.8, 1.0, 1.2].map(speed => (
                              <button
                                key={speed}
                                type="button"
                                onClick={() => setVoiceSpeed(speed)}
                                className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer tabular-nums ${
                                  voiceSpeed === speed
                                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                                }`}
                              >
                                {speed.toFixed(1)}x
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={toggleAutoSpeak}
                            className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                              autoSpeak
                                ? 'bg-emerald-600 text-white'
                                : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300'
                            }`}
                          >
                            {autoSpeak ? t('onLabel') : t('offLabel')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              )}
            </>
          )}

          {/* SECTION 2: APPEARANCE, LANGUAGE & VOICE */}
          {showAppearance && (
            <>
              {matchesSection('theme light dark system giao dien sang toi') && (
                <section className="space-y-2.5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    {t('displayTheme')}
                  </h3>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setThemePreference('light')}
                      className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                        themePreference === 'light'
                          ? 'bg-amber-500/15 border-amber-500 text-amber-900 dark:text-amber-200'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800/60'
                      }`}
                    >
                      <Sun className="w-4 h-4 text-amber-500 shrink-0" />
                      <span className="truncate">{t('lightMode')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setThemePreference('dark')}
                      className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                        themePreference === 'dark'
                          ? 'bg-emerald-950/50 border-emerald-500 text-emerald-300'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800/60'
                      }`}
                    >
                      <Moon className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="truncate">{t('darkMode')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setThemePreference('system')}
                      className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                        themePreference === 'system'
                          ? 'bg-sky-500/15 border-sky-500 text-sky-900 dark:text-sky-200'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800/60'
                      }`}
                    >
                      <Monitor className="w-4 h-4 text-sky-500 shrink-0" />
                      <span className="truncate">{t('themeSystem')}</span>
                    </button>
                  </div>
                </section>
              )}

              {matchesSection('language ngon ngu tieng viet english chinese khmer japanese thai thái lan malay malaysia indonesia hindi brazil português') && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      {t('language')}
                    </h3>
                    <span className="text-xs text-zinc-400 tabular-nums">
                      {SUPPORTED_LANGUAGES.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {SUPPORTED_LANGUAGES.map((langOpt, idx) => (
                      <button
                        key={langOpt.code}
                        type="button"
                        onClick={() => setLanguage(langOpt.code)}
                        className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors text-left ${
                          idx === SUPPORTED_LANGUAGES.length - 1 &&
                          SUPPORTED_LANGUAGES.length % 2 === 1
                            ? 'sm:col-span-2'
                            : ''
                        } ${
                          language === langOpt.code
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-900 dark:text-emerald-200'
                            : 'border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/60'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-lg shrink-0">{langOpt.flag}</span>
                          <div className="truncate">
                            <div>{langOpt.label}</div>
                            <div className="text-[10px] text-zinc-400 font-normal">
                              {langOpt.region}
                            </div>
                          </div>
                        </div>
                        {language === langOpt.code && (
                          <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          {/* SECTION 3: ALERTS, OFFLINE CACHE & SECURITY */}
          {showAlertsSecurity && (
            <>
              {/* Weather Alert Thresholds & Push Permission */}
              {matchesSection('threshold weather push notification nguong canh bao nhiet do mua gio') && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                      <span>{t('smartThresholdsHeading')}</span>
                      {user && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold normal-case text-sky-700 dark:text-sky-400">
                          <Cloud className="w-3.5 h-3.5" />
                          {t('syncedCloud')}
                        </span>
                      )}
                    </h3>
                    {pushNotificationPermission !== 'granted' && (
                      <button
                        type="button"
                        onClick={requestPushPermission}
                        className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Bell className="w-3 h-3" />
                        <span>{t('weatherGrantPushBtn')}</span>
                      </button>
                    )}
                  </div>

                  <form
                    onSubmit={handleSaveThresholds}
                    className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3"
                  >
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block">
                          {t('smartThreshHeat')} (°C)
                        </span>
                        <input
                          type="number"
                          min={30}
                          max={45}
                          value={draftThresholds.heatThresholdC}
                          onChange={e =>
                            setDraftThresholds(p => ({
                              ...p,
                              heatThresholdC: Number(e.target.value),
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 font-bold tabular-nums text-zinc-900 dark:text-zinc-100"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block">
                          {t('smartThreshCold')} (°C)
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={draftThresholds.coldThresholdC}
                          onChange={e =>
                            setDraftThresholds(p => ({
                              ...p,
                              coldThresholdC: Number(e.target.value),
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 font-bold tabular-nums text-zinc-900 dark:text-zinc-100"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block">
                          {t('smartThreshRain')} (mm)
                        </span>
                        <input
                          type="number"
                          min={5}
                          max={200}
                          value={draftThresholds.rainThresholdMm}
                          onChange={e =>
                            setDraftThresholds(p => ({
                              ...p,
                              rainThresholdMm: Number(e.target.value),
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 font-bold tabular-nums text-zinc-900 dark:text-zinc-100"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block">
                          {t('smartThreshWind')} (km/h)
                        </span>
                        <input
                          type="number"
                          min={15}
                          max={120}
                          value={draftThresholds.windThresholdKmH}
                          onChange={e =>
                            setDraftThresholds(p => ({
                              ...p,
                              windThresholdKmH: Number(e.target.value),
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 font-bold tabular-nums text-zinc-900 dark:text-zinc-100"
                        />
                      </label>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                        {thresholdNotice || ''}
                      </span>
                      <button
                        type="submit"
                        disabled={savingThresholds}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        {savingThresholds
                          ? t('weatherSavingBtn')
                          : t('weatherSaveThresholdsBtn')}
                      </button>
                    </div>
                  </form>
                </section>
              )}

              {/* Data Sync, Offline Storage & Weather Refresh */}
              {matchesSection('offline cache sync weather dong bo ngoai tuyen bo nho') && (
                <section className="space-y-2.5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    {t('offlineCacheTitle')}
                  </h3>
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800">
                    <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                          {t('cacheSavedReady')} · ~{cacheMetadata.cacheSizeKb} KB
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {t('offlineDesc')}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            syncCache();
                            setCacheSyncedNotice(true);
                            setTimeout(() => setCacheSyncedNotice(false), 2000);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          {cacheSyncedNotice ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <HardDriveDownload className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {cacheSyncedNotice
                              ? t('headerCacheSyncedBtn')
                              : t('headerSyncCacheBtn')}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenCacheModal();
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                        >
                          {t('detailsBtn')}
                        </button>
                      </div>
                    </div>

                    <div className="p-3.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>{t('headerSimulateOfflineTitle')}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => refreshLiveWeather()}
                          disabled={isWeatherLoading}
                          className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${isWeatherLoading ? 'animate-spin' : ''}`}
                          />
                          <span>{t('weatherRefreshBtn')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={toggleSimulatedOffline}
                          className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap ${
                            isSimulatedOffline
                              ? 'bg-amber-500 text-white'
                              : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          {isSimulatedOffline ? t('onLabel') : t('offLabel')}
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* Account, Security 2FA & Vault */}
              {matchesSection('account security 2fa vault lock tai khoan bao mat khoa ket') && (
                <section className="space-y-2.5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    {t('smartAccountSecurityHeading')}
                  </h3>
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800">
                    <div className="p-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                          {user
                            ? user.displayName || user.email || t('syncedCloud')
                            : t('smartGuestUserLabel')}
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {secStatus.totpEnabled ? t('secPosture2faOn') : t('secPosture2faOff')} ·{' '}
                          {vaultStatus.algorithm}
                        </div>
                      </div>
                      {user ? (
                        <button
                          type="button"
                          onClick={signOutUser}
                          className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>{t('signOut')}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={signInWithGoogle}
                          disabled={isSigningIn}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                        >
                          {isSigningIn ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <LogIn className="w-3.5 h-3.5" />
                          )}
                          <span>{t('signIn')}</span>
                        </button>
                      )}
                    </div>

                    <div className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
                        {t('smartVaultRecords', { count: vaultStatus.encryptedRecordsCount })}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {vaultStatus.pinEnabled && !vaultStatus.pinLocked && (
                          <button
                            type="button"
                            onClick={() => {
                              lockPinVaultInMemory();
                              refreshVaultStatus();
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Lock className="w-3.5 h-3.5 text-amber-600" />
                            <span>{t('smartLockVaultBtn')}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => navigateAndClose('security')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>{t('smartOpenSecurityBtn')}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              )}
            </>
          )}

          {query &&
            filteredCoreFunctions.length === 0 &&
            !matchesSection('watering reminder nhac tuoi gio tuoi') &&
            !matchesSection('weather push alert canh bao thoi tiet') &&
            !matchesSection('pest push alert sau benh') &&
            !matchesSection('voice auto speak giong noi') &&
            !matchesSection('theme light dark system giao dien sang toi') &&
            !matchesSection('language ngon ngu tieng viet english chinese khmer japanese thai thái lan malay malaysia indonesia hindi brazil português') &&
            !matchesSection('threshold weather push notification nguong canh bao nhiet do mua gio') &&
            !matchesSection('offline cache sync weather dong bo ngoai tuyen bo nho') &&
            !matchesSection('account security 2fa vault lock tai khoan bao mat khoa ket') && (
              <div className="py-10 text-center space-y-2">
                <p className="text-sm font-bold text-zinc-700 dark:text-zinc-300">
                  {t('smartNoSearchMatch')}
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-xs font-bold text-emerald-700 dark:text-emerald-400 underline cursor-pointer"
                >
                  {t('smartResetSearchBtn')}
                </button>
              </div>
            )}
        </div>

        {/* Footer Quick Actions */}
        <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenShare();
              }}
              className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-bold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{t('shareAppBtn')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigateAndClose('chatbot')}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Bot className="w-3.5 h-3.5" />
              <span>{t('quickHelp')}</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
          >
            {t('close')}
          </button>
        </div>
      </div>
    </div>
  );
};
