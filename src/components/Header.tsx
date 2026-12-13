import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import { useSecurity } from '../context/SecurityContext';
import {
  Sun,
  Moon,
  Monitor,
  WifiOff,
  Bell,
  MapPin,
  X,
  Droplets,
  HardDriveDownload,
  RefreshCw,
  CheckCircle2,
  SlidersHorizontal,
  Check,
  Bug,
  LogIn,
  LogOut,
  Loader2,
  ShieldCheck,
  User,
  ChevronDown
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { SmartSettingsModal } from './SmartSettingsModal';
import { SUPPORTED_LANGUAGES } from '../utils/i18n';
import { BrandLogo } from './ui/DesignSystem';

interface HeaderProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export const Header: React.FC<HeaderProps> = ({ activeTab: _activeTab, setActiveTab }) => {
  const {
    theme,
    themePreference,
    setThemePreference,
    language,
    setLanguage,
    t,
    isOffline,
    isSimulatedOffline,
    toggleSimulatedOffline,
    cacheMetadata,
    syncCache,
    pendingSyncCount,
    isSyncingOutbox,
    lastCloudSyncAt,
    syncOfflineOutboxNow,
    weather,
    weatherAlerts,
    dismissAlert,
    plants,
    smartIrrigationAlerts,
    dismissIrrigationAlert,
    weatherPestAlerts,
    dismissPestAlert,
    dismissAllUrgentAlerts,
    restoreDismissedAlerts,
    dismissedUrgentCount,
    farmLocation
  } = useApp();

  const { user, isSigningIn, signInWithGoogle, signOutUser } = useFirebaseAuth();
  const { status: secStatus } = useSecurity();

  const [showAlertModal, setShowAlertModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showCacheModal, setShowCacheModal] = useState(false);
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [showThemeMenu, setShowThemeMenu] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [copiedAppLink, setCopiedAppLink] = useState(false);
  const [cacheSyncedNotice, setCacheSyncedNotice] = useState(false);

  // Plants that need water
  const plantsNeedingWater = plants.filter(p => {
    const last = new Date(p.lastWatered).getTime();
    const diffHours = (Date.now() - last) / (1000 * 3600);
    return diffHours >= p.wateringFrequencyDays * 24;
  });

  const socialLinks = [
    { name: 'Zalo', color: 'bg-blue-600', url: 'https://zalo.me' },
    { name: 'Facebook', color: 'bg-blue-700', url: 'https://facebook.com' },
    { name: 'Telegram', color: 'bg-sky-500', url: 'https://telegram.org' },
    { name: 'WhatsApp', color: 'bg-emerald-600', url: 'https://whatsapp.com' },
    { name: 'TikTok', color: 'bg-zinc-900', url: 'https://tiktok.com' },
    { name: 'Instagram', color: 'bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600', url: 'https://instagram.com' },
    { name: 'LINE', color: 'bg-green-600', url: 'https://line.me' }
  ];

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-b border-slate-200 dark:border-zinc-800 transition-colors">
      {/* Main Header Bar */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Brand Wordmark & Active Farm */}
        <div
          className="flex items-center gap-2.5 cursor-pointer min-w-0"
          onClick={() => setActiveTab('dashboard')}
        >
          <BrandLogo size="md" />
          <div className="min-w-0">
            <span className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-zinc-50 tracking-tight block truncate">
              {t('appName')}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveTab('dashboard');
              }}
              className="flex items-center gap-1 text-slate-500 dark:text-zinc-400 hover:text-emerald-700 dark:hover:text-emerald-400 text-[11px] cursor-pointer max-w-full"
            >
              <MapPin className="w-3 h-3 shrink-0" />
              <span className="truncate max-w-[120px] sm:max-w-[200px]">{farmLocation.name}</span>
            </button>
          </div>
        </div>

        {/* Minimal Weather Summary on Desktop */}
        <div className="hidden lg:flex items-center gap-2 text-xs text-slate-600 dark:text-zinc-300 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('weather')}
            className="flex items-center gap-2 px-3 min-h-[38px] rounded-xl hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="font-bold text-slate-900 dark:text-zinc-100 font-mono tabular-nums">{weather.temp}°C</span>
            <span aria-hidden="true" className="text-slate-300 dark:text-zinc-700">·</span>
            <span>{weather.city.split('/')[0].trim()}</span>
          </button>
          {isOffline && (
            <button
              type="button"
              onClick={() => setShowCacheModal(true)}
              className="flex items-center gap-1.5 px-2.5 min-h-[38px] rounded-xl bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200 font-semibold cursor-pointer whitespace-nowrap"
            >
              <WifiOff className="w-3.5 h-3.5" />
              <span>Offline</span>
            </button>
          )}
        </div>

        {/* Right Tools: Pending Sync, Alerts, Language, Theme (System/Light/Dark), Account */}
        <div className="flex items-center gap-1.5 shrink-0">
          {pendingSyncCount > 0 && (
            <button
              type="button"
              onClick={() => {
                if (!isOffline) {
                  void syncOfflineOutboxNow();
                } else {
                  setShowCacheModal(true);
                }
              }}
              disabled={isSyncingOutbox}
              className="flex items-center gap-1.5 px-2.5 min-h-[38px] rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 text-xs font-bold cursor-pointer shrink-0 tabular-nums"
              title={t('offlinePendingQueueHeaderTitle')}
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isSyncingOutbox ? 'animate-spin' : ''}`} />
              <span>{pendingSyncCount}</span>
            </button>
          )}
          <PWAInstallButton />

          {/* Alerts Bell */}
          <button
            type="button"
            onClick={() => setShowAlertModal(true)}
            className="relative min-h-[38px] min-w-[38px] rounded-xl text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer inline-flex items-center justify-center"
            title={t('headerAlertsBellTitle')}
            aria-label={t('headerAlertsBellTitle')}
          >
            <Bell className="w-4 h-4 sm:w-5 sm:h-5" />
            {(weatherAlerts.length + weatherPestAlerts.length + smartIrrigationAlerts.length) > 0 && (
              <span className="absolute top-1 right-1 px-1 min-w-[16px] h-4 text-[10px] font-bold rounded-full bg-rose-600 text-white flex items-center justify-center tabular-nums">
                {weatherAlerts.length + weatherPestAlerts.length + smartIrrigationAlerts.length}
              </span>
            )}
          </button>

          {/* Language Selector Dropdown */}
          <div className="relative">
            <button
              type="button"
              data-testid="header-lang-toggle"
              aria-label={t('language')}
              onClick={() => setShowLangMenu(!showLangMenu)}
              className="flex items-center gap-1 px-2 sm:px-2.5 min-h-[38px] rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-bold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap"
              title={t('language')}
            >
              <span className="text-sm">
                {SUPPORTED_LANGUAGES.find(l => l.code === language)?.flag || '🌐'}
              </span>
              <span className="uppercase text-[11px]">{language}</span>
            </button>

            {showLangMenu && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setShowLangMenu(false)}
                />
                <div className="absolute right-0 mt-1.5 w-60 max-h-[70vh] overflow-y-auto bg-white dark:bg-zinc-900 rounded-2xl shadow-xl border border-slate-200 dark:border-zinc-800 p-1.5 z-40 animate-in fade-in zoom-in-95">
                  <div className="px-2.5 py-1 flex items-center justify-between text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                    <span>{t('language')}</span>
                    <span className="text-emerald-600 dark:text-emerald-400">{SUPPORTED_LANGUAGES.length}</span>
                  </div>
                  {SUPPORTED_LANGUAGES.map(langOpt => (
                    <button
                      key={langOpt.code}
                      type="button"
                      onClick={() => {
                        setLanguage(langOpt.code as any);
                        setShowLangMenu(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                        language === langOpt.code
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold'
                          : 'text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-base">{langOpt.flag}</span>
                        <div className="text-left">
                          <div>{langOpt.label}</div>
                          <div className="text-[10px] text-slate-400 font-normal">{langOpt.region}</div>
                        </div>
                      </div>
                      {language === langOpt.code && (
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      )}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* 3-State System / Light / Dark Theme Selector */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowThemeMenu(prev => !prev)}
              aria-label={theme === 'light' ? t('switchToDark') : t('switchToLight')}
              aria-expanded={showThemeMenu}
              data-testid="header-theme-toggle"
              className={`flex items-center gap-1.5 px-2 sm:px-2.5 min-h-[38px] rounded-xl border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                theme === 'dark'
                  ? 'bg-zinc-800 border-zinc-700 text-amber-300 hover:bg-zinc-700'
                  : 'bg-slate-100/80 border-slate-200 text-slate-700 hover:bg-emerald-50 hover:border-emerald-300'
              }`}
              title={themePreference === 'system' ? t('themeModeSystemTitle') : theme === 'light' ? t('themeDay') : t('themeNight')}
            >
              {themePreference === 'system' ? (
                <Monitor className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : theme === 'light' ? (
                <Sun className="w-4 h-4 text-amber-500 shrink-0" />
              ) : (
                <Moon className="w-4 h-4 text-amber-300 shrink-0" />
              )}
              <span className="hidden md:inline">
                {themePreference === 'system'
                  ? t('themeAutoSystem')
                  : theme === 'light'
                  ? t('themeDay')
                  : t('themeNight')}
              </span>
            </button>

            {showThemeMenu && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setShowThemeMenu(false)} />
                <div className="absolute right-0 mt-1.5 w-48 bg-white dark:bg-zinc-900 rounded-2xl shadow-xl border border-slate-200 dark:border-zinc-800 p-1.5 z-40">
                  {[
                    { id: 'system' as const, label: t('themeModeSystemTitle'), icon: Monitor },
                    { id: 'light' as const, label: t('themeDay'), icon: Sun },
                    { id: 'dark' as const, label: t('themeNight'), icon: Moon },
                  ].map(opt => {
                    const OptIcon = opt.icon;
                    const active = themePreference === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setThemePreference(opt.id);
                          setShowThemeMenu(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                          active
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold'
                            : 'text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <OptIcon className="w-3.5 h-3.5 shrink-0" />
                          <span>{opt.label}</span>
                        </span>
                        {active && <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Security & Privacy Center Button */}
          <button
            type="button"
            onClick={() => setActiveTab('security')}
            className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 min-h-[38px] rounded-xl border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              _activeTab === 'security'
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : secStatus.totpEnabled
                ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                : 'border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800'
            }`}
            title={t('navSecurity')}
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span className="hidden xl:inline">{t('navSecurity')}</span>
          </button>

          {/* Unified Account Area (contains Account Auth, Smart Settings, & Security) */}
          <div className="relative">
            <button
              type="button"
              data-testid="header-account-menu-btn"
              aria-expanded={showUserMenu}
              onClick={() => setShowUserMenu(prev => !prev)}
              className={`flex items-center gap-1.5 rounded-xl border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                user
                  ? 'p-1 pr-2 border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                  : 'px-2.5 py-1.5 border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 shadow-2xs'
              }`}
              title={user ? (user.displayName || user.email || t('headerAccountBtn')) : t('headerAccountBtn')}
            >
              {user ? (
                <>
                  {user.photoURL && !avatarFailed ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'User'}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="w-7 h-7 rounded-lg object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                      {(user.displayName || 'U').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <span className="hidden md:inline text-xs font-bold text-emerald-900 dark:text-emerald-200 max-w-[90px] truncate">
                    {user.displayName?.split(' ')[0] || t('headerAccountBtn')}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300 shrink-0" />
                </>
              ) : (
                <>
                  <User className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="hidden sm:inline text-xs font-bold">{t('headerAccountBtn')}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                </>
              )}
            </button>

            {showUserMenu && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setShowUserMenu(false)}
                />
                <div className="absolute right-0 mt-1.5 w-64 bg-white dark:bg-zinc-900 rounded-2xl shadow-xl border border-zinc-200 dark:border-zinc-800 p-2.5 z-40 space-y-1.5">
                  <div className="px-2 py-1.5 border-b border-zinc-100 dark:border-zinc-800">
                    {user ? (
                      <>
                        <div className="text-xs font-extrabold text-zinc-900 dark:text-zinc-100 truncate">
                          {user.displayName || t('appName')}
                        </div>
                        {user.email && (
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                            {user.email}
                          </div>
                        )}
                        <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                          {t('syncedCloud')}
                        </div>
                      </>
                    ) : (
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                          {t('smartGuestUserLabel')}
                        </div>
                        <button
                          type="button"
                          data-testid="account-menu-signin-btn"
                          onClick={() => {
                            setShowUserMenu(false);
                            signInWithGoogle();
                          }}
                          disabled={isSigningIn}
                          className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 shadow-xs"
                        >
                          {isSigningIn ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          ) : (
                            <LogIn className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{t('signIn')}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    data-testid="header-smart-settings-btn"
                    onClick={() => {
                      setShowUserMenu(false);
                      setShowSettingsModal(true);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-emerald-50 dark:hover:bg-zinc-800 cursor-pointer transition-colors"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{t('smartSettingsBtn')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowUserMenu(false);
                      setActiveTab('security');
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer transition-colors"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{t('navSecurity')}</span>
                  </button>

                  {user && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowUserMenu(false);
                        signOutUser();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('signOut')}</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Share Modal */}
      {showShareModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-6 max-w-md w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                {t('headerShareAppTitle')}
              </h3>
              <button
                onClick={() => setShowShareModal(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 my-3">
              {t('headerShareAppDesc')}
            </p>
            <div className="grid grid-cols-2 gap-2.5 my-4">
              {socialLinks.map(s => (
                <a
                  key={s.name}
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-white font-medium text-xs shadow-sm hover:opacity-90 transition-opacity ${s.color}`}
                >
                  <span>{s.name}</span>
                </a>
              ))}
            </div>
            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => {
                  if (navigator.clipboard) {
                    navigator.clipboard.writeText(window.location.href).catch(() => {});
                  }
                  setCopiedAppLink(true);
                  setTimeout(() => {
                    setCopiedAppLink(false);
                    setShowShareModal(false);
                  }, 1200);
                }}
                className="w-full py-2.5 px-4 rounded-xl border border-emerald-600 text-emerald-700 dark:text-emerald-400 font-semibold text-xs hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer"
              >
                {copiedAppLink ? t('headerCopiedLinkBtn') : t('headerCopyLinkBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Alerts Modal */}
      {showAlertModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-6 max-w-lg w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <Bell className="w-5 h-5 text-amber-500" />
                <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                  {t('headerAlertCenterTitle')}
                </h3>
              </div>
              <button
                onClick={() => setShowAlertModal(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 max-h-[60vh] overflow-y-auto pr-1">
              {weatherPestAlerts.length === 0 &&
                weatherAlerts.length === 0 &&
                smartIrrigationAlerts.length === 0 &&
                plantsNeedingWater.length === 0 && (
                  <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 text-center space-y-1">
                    <div className="text-xs sm:text-sm font-bold text-emerald-900 dark:text-emerald-200">
                      {t('dashAllNominalTitle')}
                    </div>
                    <p className="text-xs text-emerald-700 dark:text-emerald-300/90">
                      {t('dashAllNominalDesc')}
                    </p>
                  </div>
                )}

              {weatherPestAlerts.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-rose-700 dark:text-rose-400">
                    <span className="flex items-center gap-1.5">
                      <Bug className="w-4 h-4" />
                      {t('headerPestAlertsCount', { count: weatherPestAlerts.length })}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAlertModal(false);
                        setActiveTab('weather');
                      }}
                      className="text-[11px] underline font-extrabold hover:text-rose-800 cursor-pointer"
                    >
                      {t('headerViewWeatherStation')}
                    </button>
                  </div>
                  {weatherPestAlerts.map(alert => (
                    <div
                      key={alert.id}
                      className="p-3.5 rounded-xl border border-rose-300 dark:border-rose-900 bg-rose-50/80 dark:bg-rose-950/40 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-extrabold text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 flex flex-wrap items-center gap-1.5 min-w-0">
                          <span>{alert.plantName}:</span>
                          <span className="text-rose-600 dark:text-rose-400 font-bold">{alert.pestDiseaseName}</span>
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="px-2 py-0.5 rounded text-[10px] font-black bg-rose-600 text-white">
                            {alert.riskScore}%
                          </span>
                          <button
                            type="button"
                            onClick={() => dismissPestAlert(alert.id)}
                            className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-800 hover:bg-black/5 dark:text-zinc-300 dark:hover:text-white dark:hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 transition-colors cursor-pointer"
                            aria-label={t('pestBannerDismiss')}
                            title={t('pestBannerDismiss')}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                        {alert.weatherCondition.description}
                      </p>
                      <div className="text-xs font-medium text-amber-900 dark:text-amber-300 bg-white/70 dark:bg-zinc-900/60 p-2 rounded-lg">
                        💡 <strong>{t('headerUrgentLabel')}</strong> {alert.immediateAction}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {weatherAlerts.map(alert => (
                <div
                  key={alert.id}
                  className={`p-3.5 rounded-xl border ${
                    alert.level === 'danger'
                      ? 'bg-rose-50 border-rose-200 dark:bg-rose-950/30 dark:border-rose-900/50'
                      : 'bg-amber-50 border-amber-200 dark:bg-amber-950/30 dark:border-amber-900/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-bold text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 block">
                        {alert.title}
                      </span>
                      <span className="text-[10px] text-zinc-500">{alert.timestamp}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => dismissAlert(alert.id)}
                      className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-800 hover:bg-black/5 dark:text-zinc-300 dark:hover:text-white dark:hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 transition-colors cursor-pointer shrink-0"
                      aria-label={t('weatherDismissAlertTitle')}
                      title={t('weatherDismissAlertTitle')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-1">{alert.description}</p>
                  <div className="mt-2 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-white/70 dark:bg-zinc-900/60 p-2 rounded-lg">
                    💡 <strong>{t('headerRecommendedActionLabel')}</strong> {alert.recommendedAction}
                  </div>
                </div>
              ))}

              {smartIrrigationAlerts.map(alert => (
                <div
                  key={alert.id}
                  className="p-3.5 rounded-xl border border-sky-200 bg-sky-50/90 dark:bg-sky-950/30 dark:border-sky-900/50 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-bold text-xs sm:text-sm text-sky-950 dark:text-sky-200 flex items-center gap-1.5 min-w-0">
                      <Droplets className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                      <span className="truncate">{alert.plantName} ({alert.soilMoisture}%)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => dismissIrrigationAlert(alert.id)}
                      className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-lg text-sky-700/70 hover:text-sky-950 hover:bg-sky-200/60 dark:text-sky-300/80 dark:hover:text-white dark:hover:bg-sky-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 transition-colors cursor-pointer shrink-0"
                      aria-label={t('weatherDismissAlertTitle')}
                      title={t('weatherDismissAlertTitle')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-xs text-sky-900/90 dark:text-sky-200/90">{alert.reason}</p>
                  <div className="text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-white/70 dark:bg-zinc-900/60 p-2 rounded-lg">
                    💧 {alert.recommendedAction}
                  </div>
                </div>
              ))}

              {plantsNeedingWater.length > 0 && smartIrrigationAlerts.length === 0 && (
                <div className="p-3.5 rounded-xl border border-sky-200 bg-sky-50 dark:bg-sky-950/30 dark:border-sky-900/50">
                  <span className="font-bold text-xs sm:text-sm text-sky-950 dark:text-sky-200 flex items-center gap-1.5">
                    <Droplets className="w-4 h-4 text-sky-600" />
                    {t('headerWaterReminderToday')}
                  </span>
                  <p className="text-xs text-sky-800 dark:text-sky-300 mt-1">
                    {t('headerWaterReminderDesc', {
                      count: plantsNeedingWater.length,
                      names: plantsNeedingWater.map(p => p.name).join(', ')
                    })}
                  </p>
                </div>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {dismissedUrgentCount > 0 && (
                  <button
                    type="button"
                    onClick={restoreDismissedAlerts}
                    className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{t('restoreDismissedAlertsBtn', { count: dismissedUrgentCount })}</span>
                  </button>
                )}
                {(weatherAlerts.length + weatherPestAlerts.length + smartIrrigationAlerts.length) > 0 && (
                  <button
                    type="button"
                    onClick={dismissAllUrgentAlerts}
                    className="px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 bg-rose-50/70 dark:bg-rose-950/30 text-xs font-semibold hover:bg-rose-100 dark:hover:bg-rose-900/40 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{t('dismissAllUrgentBtn')}</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowAlertModal(false)}
                className="px-4 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-semibold hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer ml-auto"
              >
                {t('close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OFFLINE CACHE MANAGEMENT MODAL */}
      {showCacheModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl p-6 max-w-md w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-100 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <HardDriveDownload className="w-5 h-5 text-emerald-600" />
                <h3 className="font-extrabold text-sm sm:text-base text-zinc-900 dark:text-zinc-100">
                  {t('headerOfflineCacheModalTitle')}
                </h3>
              </div>
              <button
                onClick={() => setShowCacheModal(false)}
                className="text-zinc-400 hover:text-zinc-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 rounded-2xl border border-emerald-200 dark:border-emerald-800 space-y-2">
                <div className="flex items-center justify-between font-bold">
                  <span className="text-zinc-700 dark:text-zinc-300">{t('headerCacheStatusLabel')}</span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-extrabold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t('headerCacheReadyValue')}
                  </span>
                </div>
                <div className="flex items-center justify-between text-zinc-600 dark:text-zinc-400">
                  <span>{t('headerCacheSizeLabel')}</span>
                  <span className="font-bold">~{cacheMetadata.cacheSizeKb} KB</span>
                </div>
                <div className="flex items-center justify-between text-zinc-600 dark:text-zinc-400">
                  <span>{t('headerDiseaseWikiLabel')}</span>
                  <span className="font-bold">{cacheMetadata.totalDiseases}</span>
                </div>
                <div className="flex items-center justify-between text-zinc-600 dark:text-zinc-400">
                  <span>{t('headerVideoGuidesLabel')}</span>
                  <span className="font-bold">{cacheMetadata.totalVideos}</span>
                </div>
                <div className="flex items-center justify-between text-zinc-600 dark:text-zinc-400">
                  <span>{t('headerStationsLabel')}</span>
                  <span className="font-bold">{cacheMetadata.totalStations}</span>
                </div>
              </div>

              {/* Simulation Toggle */}
              <div className="p-3.5 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200 dark:border-zinc-700 flex items-center justify-between">
                <div>
                  <span className="font-bold block text-zinc-900 dark:text-zinc-100">
                    {t('headerSimulateOfflineTitle')}
                  </span>
                  <span className="text-[11px] text-zinc-500">
                    {t('headerSimulateOfflineDesc')}
                  </span>
                </div>
                <button
                  onClick={toggleSimulatedOffline}
                  className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-colors cursor-pointer shrink-0 ml-2 ${
                    isSimulatedOffline
                      ? 'bg-amber-500 text-white'
                      : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {isSimulatedOffline ? t('onLabel') : t('offLabel')}
                </button>
              </div>

              {/* Pending Cloud Outbox Queue Status */}
              <div className="p-3.5 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200 dark:border-zinc-700 flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold block text-zinc-900 dark:text-zinc-100">
                    {t('headerOutboxPendingTitle')}
                  </span>
                  <span className="text-[11px] text-zinc-500 tabular-nums">
                    {pendingSyncCount > 0
                      ? t('headerOutboxPendingCount', { count: String(pendingSyncCount) })
                      : lastCloudSyncAt
                      ? t('headerOutboxAllSynced')
                      : t('headerOutboxEmpty')}
                  </span>
                </div>
                {!isOffline && pendingSyncCount > 0 && (
                  <button
                    type="button"
                    disabled={isSyncingOutbox}
                    onClick={() => void syncOfflineOutboxNow()}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    {isSyncingOutbox ? t('weatherSyncingBtn') : t('offlineSyncNowBtn')}
                  </button>
                )}
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    syncCache();
                    if (!isOffline && pendingSyncCount > 0) {
                      void syncOfflineOutboxNow();
                    }
                    setCacheSyncedNotice(true);
                    setTimeout(() => setCacheSyncedNotice(false), 2500);
                  }}
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {cacheSyncedNotice ? <Check className="w-3.5 h-3.5" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  <span>{cacheSyncedNotice ? t('headerCacheSyncedBtn') : t('headerSyncCacheBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCacheModal(false)}
                  className="px-4 py-2.5 bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold rounded-xl cursor-pointer"
                >
                  {t('close')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SMART SETTINGS CENTER MODAL */}
      <SmartSettingsModal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        activeTab={_activeTab}
        onNavigate={tab => setActiveTab(tab)}
        onOpenShare={() => setShowShareModal(true)}
        onOpenCacheModal={() => setShowCacheModal(true)}
      />
    </header>
  );
};
