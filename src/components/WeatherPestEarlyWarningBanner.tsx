import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { WeatherPestRiskAlert } from '../types';
import {
  AlertTriangle,
  Bug,
  Droplets,
  CloudRain,
  Sun,
  Wind,
  Bell,
  BellOff,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Bot,
  ShieldAlert,
  Sparkles,
  Info,
  X,
  ExternalLink
} from 'lucide-react';

interface WeatherPestEarlyWarningBannerProps {
  onAskChatbot?: (prompt: string) => void;
  onNavigateToDiagnosis?: () => void;
}

export const WeatherPestEarlyWarningBanner: React.FC<WeatherPestEarlyWarningBannerProps> = ({
  onAskChatbot,
  onNavigateToDiagnosis
}) => {
  const {
    weatherPestAlerts,
    dismissPestAlert,
    dismissAllPestAlerts,
    weather,
    isPestPushEnabled,
    togglePestPushNotifications,
    triggerPestPushCheck,
    requestPushPermission,
    pushNotificationPermission,
    t
  } = useApp();

  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [selectedAlertForModal, setSelectedAlertForModal] = useState<WeatherPestRiskAlert | null>(null);
  const [testNotificationSent, setTestNotificationSent] = useState<boolean>(false);
  const [handledAlertIds, setHandledAlertIds] = useState<string[]>([]);

  const activeAlerts = weatherPestAlerts;

  if (activeAlerts.length === 0) {
    return null;
  }

  const criticalCount = activeAlerts.filter(a => a.riskLevel === 'critical').length;
  const topAlert = activeAlerts[0];

  const handleTestPush = async () => {
    setTestNotificationSent(true);
    await triggerPestPushCheck(true);
    setTimeout(() => setTestNotificationSent(false), 3500);
  };

  const handleConsultAI = (alert: WeatherPestRiskAlert) => {
    const prompt = t('pestBannerConsultPrompt', {
      temp: alert.weatherCondition.temp,
      hum: alert.weatherCondition.humidity,
      rain: alert.weatherCondition.rainfallMm,
      city: weather.city.split('/')[0],
      plant: alert.plantName,
      risk: alert.riskScore,
      disease: alert.pestDiseaseName,
    });
    if (onAskChatbot) {
      onAskChatbot(prompt);
    }
  };

  const toggleHandled = (alertId: string) => {
    setHandledAlertIds(prev =>
      prev.includes(alertId) ? prev.filter(id => id !== alertId) : [...prev, alertId]
    );
  };

  return (
    <>
      <div className="bg-amber-50/85 dark:bg-[#241808] border-b border-amber-200/80 dark:border-amber-500/45 transition-colors">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-1.5">
          {/* Main Banner Header Line */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-amber-300 shrink-0" />
              <p className="text-xs text-zinc-800 dark:text-amber-50 truncate">
                <span className="font-bold">{t('bannerPestLabel')}</span>{' '}
                <span className="font-semibold text-rose-700 dark:text-rose-300">
                  {criticalCount > 0
                    ? t('bannerPestCriticalCount', { count: criticalCount })
                    : t('bannerPestRiskCount', { count: activeAlerts.length })}
                </span>
                <span className="hidden sm:inline text-zinc-600 dark:text-amber-100/80">
                  {' '}— {topAlert.plantName}: {topAlert.pestDiseaseName}
                </span>
              </p>
            </div>

            {/* Right Quick Actions */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={handleTestPush}
                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 dark:bg-rose-500 dark:hover:bg-rose-400 text-white text-[11px] font-semibold transition-colors flex items-center gap-1 cursor-pointer"
              >
                <Bell className="w-3 h-3" />
                <span className="hidden sm:inline">
                  {testNotificationSent ? t('bannerPestSentBtn') : t('bannerPestNotifyBtn')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsExpanded(!isExpanded)}
                className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-zinc-700 dark:text-amber-100 hover:bg-black/5 dark:hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 transition-colors cursor-pointer"
                aria-label={isExpanded ? t('close') : t('viewDetails')}
                title={isExpanded ? t('close') : t('viewDetails')}
              >
                {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              <button
                type="button"
                data-testid="dismiss-pest-banner-btn"
                onClick={() => {
                  setIsExpanded(false);
                  dismissAllPestAlerts();
                }}
                className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-amber-800 hover:text-amber-950 hover:bg-amber-200/70 dark:text-amber-200 dark:hover:text-white dark:hover:bg-amber-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 transition-colors cursor-pointer"
                aria-label={t('dismissUrgentBannerTitle')}
                title={t('dismissUrgentBannerTitle')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Expanded Cards View */}
          {isExpanded && (
            <div className="mt-3 pt-3 border-t border-amber-200/80 dark:border-amber-500/35 space-y-3">
              {/* Push Permission & Settings Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white/80 dark:bg-[#171c26] border border-amber-200 dark:border-amber-500/35 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-zinc-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Bell className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300" />
                    {t('pestBannerAutoPush')}
                  </span>
                  <button
                    onClick={togglePestPushNotifications}
                    className={`px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold cursor-pointer transition-colors ${
                      isPestPushEnabled
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-400/50'
                        : 'bg-zinc-200 text-zinc-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {isPestPushEnabled ? t('onLabel') : t('offLabel')}
                  </button>
                </div>

                <div className="flex items-center gap-2 text-zinc-500 dark:text-slate-300 text-[11px]">
                  <span>
                    {t('pestBannerPermLabel')}{' '}
                    <strong className={pushNotificationPermission === 'granted' ? 'text-emerald-600 dark:text-emerald-300 font-bold' : 'text-amber-600 dark:text-amber-300 font-bold'}>
                      {pushNotificationPermission === 'granted'
                        ? t('pestBannerPermGranted')
                        : pushNotificationPermission === 'denied'
                        ? t('pestBannerPermDenied')
                        : t('pestBannerPermDefault')}
                    </strong>
                  </span>
                  {pushNotificationPermission !== 'granted' && (
                    <button
                      onClick={() => requestPushPermission()}
                      className="text-emerald-700 dark:text-emerald-300 underline font-bold cursor-pointer hover:text-emerald-800"
                    >
                      {t('pestBannerEnableNow')}
                    </button>
                  )}
                </div>
              </div>

              {/* Plant Alert Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {activeAlerts.map(alert => {
                  const isHandled = handledAlertIds.includes(alert.id);
                  return (
                    <div
                      key={alert.id}
                      className={`relative rounded-2xl p-3.5 border transition-all flex flex-col justify-between space-y-3 ${
                        isHandled
                          ? 'bg-emerald-50/70 border-emerald-200 dark:bg-[#0d241c] dark:border-emerald-500/45 opacity-95'
                          : alert.riskLevel === 'critical'
                          ? 'bg-white dark:bg-[#171c26] border-rose-300 dark:border-rose-500/50 shadow-xs'
                          : 'bg-white dark:bg-[#171c26] border-amber-300 dark:border-amber-500/50 shadow-xs'
                      }`}
                    >
                      {/* Header */}
                      <div className="space-y-2">
                        <div className="flex items-start gap-3">
                          <img
                            src={alert.plantImage}
                            alt={alert.plantName}
                            className="w-14 h-14 rounded-xl object-cover shrink-0 border border-zinc-200 dark:border-slate-700"
                          />
                          <div className="space-y-0.5 flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-extrabold text-xs sm:text-sm text-zinc-900 dark:text-slate-50 truncate">
                                {alert.plantName}
                              </span>
                              <button
                                type="button"
                                onClick={() => dismissPestAlert(alert.id)}
                                className="min-w-[30px] min-h-[30px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 transition-colors cursor-pointer shrink-0"
                                aria-label={t('pestBannerDismiss')}
                                title={t('pestBannerDismiss')}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <p className="text-[11px] font-bold text-rose-600 dark:text-rose-300 line-clamp-1 flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span className="truncate">{alert.pestDiseaseName}</span>
                            </p>
                            <div className="flex items-center gap-1.5 pt-0.5">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold tabular-nums ${
                                  alert.riskScore >= 80
                                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/25 dark:text-rose-200'
                                    : 'bg-amber-100 text-amber-800 dark:bg-amber-500/25 dark:text-amber-200'
                                }`}
                              >
                                {t('pestBannerRiskPct', { pct: alert.riskScore })}
                              </span>
                              <span className="text-[10px] text-zinc-500 dark:text-slate-400">
                                {alert.pathogenType}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Weather Trigger Bar */}
                        <div className="grid grid-cols-3 gap-1.5 bg-zinc-50 dark:bg-[#1e2736] p-2 rounded-xl text-[11px] text-zinc-600 dark:text-slate-200 tabular-nums">
                          <div className="flex items-center gap-1">
                            <Sun className="w-3 h-3 text-amber-500 dark:text-amber-300 shrink-0" />
                            <span>{alert.weatherCondition.temp}°C</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <Droplets className="w-3 h-3 text-sky-500 dark:text-sky-300 shrink-0" />
                            <span>{t('pestBannerHumPct', { pct: alert.weatherCondition.humidity })}</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <CloudRain className="w-3 h-3 text-indigo-500 dark:text-indigo-300 shrink-0" />
                            <span>{t('pestBannerRainMm', { mm: alert.weatherCondition.rainfallMm })}</span>
                          </div>
                        </div>

                        {/* Immediate Action Advice */}
                        <div className="text-xs text-zinc-700 dark:text-amber-100 bg-amber-50/70 dark:bg-[#2a1c09] p-2 rounded-xl border border-amber-200/70 dark:border-amber-500/40">
                          <p className="font-semibold text-amber-900 dark:text-amber-300 text-[11px]">
                            {t('pestBannerDoNow')}
                          </p>
                          <p className="text-[11px] mt-0.5 line-clamp-2">{alert.immediateAction}</p>
                        </div>
                      </div>

                      {/* Card Footer Actions */}
                      <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-1.5 text-xs">
                        <button
                          onClick={() => setSelectedAlertForModal(alert)}
                          className="px-2.5 py-1 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 rounded-lg font-bold text-[11px] cursor-pointer transition-colors"
                        >
                          {t('pestBannerViewRx')}
                        </button>

                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleConsultAI(alert)}
                            className="p-1.5 rounded-lg bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 hover:bg-purple-200 transition-colors cursor-pointer"
                            title={t('pestBannerAskAiTitle')}
                          >
                            <Bot className="w-4 h-4" />
                          </button>

                          <button
                            onClick={() => toggleHandled(alert.id)}
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              isHandled
                                ? 'bg-emerald-600 text-white'
                                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-emerald-100 hover:text-emerald-700'
                            }`}
                            title={isHandled ? t('pestBannerHandledTitle') : t('pestBannerMarkHandledTitle')}
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* DETAILED PEST & DISEASE MODAL */}
      {selectedAlertForModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl max-w-xl w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="relative h-44 w-full">
              <img
                src={selectedAlertForModal.plantImage}
                alt={selectedAlertForModal.plantName}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent flex items-end p-4">
                <div className="text-white space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-rose-600 uppercase tracking-wider">
                      {t('pestBannerRiskPct', { pct: selectedAlertForModal.riskScore })}
                    </span>
                    <span className="text-xs text-zinc-300">
                      {t('pestBannerPathogenLabel', { type: selectedAlertForModal.pathogenType })}
                    </span>
                  </div>
                  <h3 className="font-extrabold text-lg sm:text-xl text-white">
                    {selectedAlertForModal.pestDiseaseName}
                  </h3>
                  <p className="text-xs text-zinc-300 italic">
                    {t('pestBannerOnPlant', { name: selectedAlertForModal.plantName, sci: selectedAlertForModal.plantScientificName || '' })}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setSelectedAlertForModal(null)}
                className="absolute top-3 right-3 p-2 rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-6 space-y-4 max-h-[60vh] overflow-y-auto text-xs sm:text-sm">
              {/* Weather Mechanism Explanation */}
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 rounded-2xl border border-amber-200 dark:border-amber-900/40 space-y-1">
                <div className="font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <span>{t('pestBannerWeatherTrigger')}</span>
                </div>
                <p className="text-zinc-700 dark:text-zinc-300 leading-relaxed text-xs">
                  {selectedAlertForModal.weatherCondition.description}
                </p>
              </div>

              {/* Early Symptoms to Scout */}
              <div className="space-y-1.5">
                <h4 className="font-extrabold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  {t('pestBannerEarlySymptoms')}
                </h4>
                <ul className="space-y-1 text-xs text-zinc-600 dark:text-zinc-300 pl-4 list-disc">
                  {selectedAlertForModal.symptomsToWatch.map((s, idx) => (
                    <li key={idx}>{s}</li>
                  ))}
                </ul>
              </div>

              {/* Action & Organic Remedies */}
              <div className="space-y-2">
                <h4 className="font-extrabold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  {t('pestBannerOrganicRemedy')}
                </h4>
                <div className="space-y-1.5">
                  {selectedAlertForModal.organicRemedies.map((remedy, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 text-emerald-950 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 text-xs flex items-start gap-2"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{remedy}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Preventive Measures */}
              <div className="space-y-1.5">
                <h4 className="font-extrabold text-zinc-900 dark:text-zinc-100">
                  {t('pestBannerLongTermPrev')}
                </h4>
                <ul className="space-y-1 text-xs text-zinc-600 dark:text-zinc-300 pl-4 list-disc">
                  {selectedAlertForModal.preventionAdvice.map((advice, idx) => (
                    <li key={idx}>{advice}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-zinc-50 dark:bg-zinc-800/50 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <button
                onClick={() => {
                  const alert = selectedAlertForModal;
                  setSelectedAlertForModal(null);
                  handleConsultAI(alert);
                }}
                className="px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer transition-all"
              >
                <Bot className="w-4 h-4" />
                <span>{t('pestBannerAskAiAboutBtn')}</span>
              </button>

              <button
                onClick={() => setSelectedAlertForModal(null)}
                className="px-4 py-2 rounded-xl bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200 text-xs font-bold hover:bg-zinc-300 transition-colors cursor-pointer"
              >
                {t('close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
