import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  Droplets,
  AlertTriangle,
  Sun,
  Bell,
  CheckCircle2,
  Sliders,
  ChevronDown,
  ChevronUp,
  X
} from 'lucide-react';

export const SmartIrrigationAlertBanner: React.FC = () => {
  const {
    smartIrrigationAlerts,
    dismissIrrigationAlert,
    dismissAllIrrigationAlerts,
    weather,
    waterPlant,
    updateSoilMoisture,
    triggerMoistureNotificationCheck,
    t
  } = useApp();

  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [selectedMoisturePlantId, setSelectedMoisturePlantId] = useState<string | null>(null);
  const [tempMoistureInput, setTempMoistureInput] = useState<number>(30);

  if (smartIrrigationAlerts.length === 0) {
    return null;
  }

  const handleUpdateMoisture = (plantId: string) => {
    updateSoilMoisture(plantId, tempMoistureInput);
    setSelectedMoisturePlantId(null);
  };

  return (
    <div className="bg-sky-50/90 dark:bg-[#092235] border-b border-sky-200/80 dark:border-sky-400/50 transition-colors">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-1.5">
        {/* Top Header line */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Droplets className="w-4 h-4 text-sky-600 dark:text-sky-300 shrink-0" />
            <p className="text-xs text-sky-950 dark:text-sky-100 truncate">
              <span className="font-bold">{t('bannerIrrigationLabel')}</span>{' '}
              <span className="font-semibold text-rose-600 dark:text-cyan-300 tabular-nums">
                {t('bannerIrrigationLowCount', { count: smartIrrigationAlerts.length })}
              </span>
              <span className="hidden md:inline text-sky-800/80 dark:text-sky-200/85">
                {' '}· {weather.temp}°C · {weather.city.split('/')[0].trim()}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => triggerMoistureNotificationCheck(true)}
              className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-400 dark:hover:bg-sky-300 text-white dark:text-slate-950 text-[11px] font-bold transition-colors flex items-center gap-1 cursor-pointer"
            >
              <Bell className="w-3 h-3" />
              <span className="hidden sm:inline">{t('bannerIrrigationNotifyBtn')}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-sky-700 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-400/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 transition-colors cursor-pointer"
              aria-label={isExpanded ? t('close') : t('viewDetails')}
              title={isExpanded ? t('close') : t('viewDetails')}
            >
              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            <button
              type="button"
              data-testid="dismiss-irrigation-banner-btn"
              onClick={() => {
                setIsExpanded(false);
                dismissAllIrrigationAlerts();
              }}
              className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-sky-800 hover:text-sky-950 hover:bg-sky-200/70 dark:text-sky-200 dark:hover:text-white dark:hover:bg-sky-400/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 transition-colors cursor-pointer"
              aria-label={t('dismissUrgentBannerTitle')}
              title={t('dismissUrgentBannerTitle')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Expanded Plant Alert Cards */}
        {isExpanded && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3 pt-3 border-t border-sky-200/70 dark:border-sky-400/35">
            {smartIrrigationAlerts.map(alert => (
              <div
                key={alert.id}
                className="bg-white dark:bg-[#0e2133] p-3.5 rounded-2xl border border-sky-200 dark:border-sky-400/45 shadow-xs flex flex-col justify-between space-y-2.5"
              >
                <div className="flex items-start gap-3">
                  <img
                    src={alert.plantImage}
                    alt={alert.plantName}
                    className="w-12 h-12 rounded-xl object-cover shrink-0 border border-sky-300 dark:border-sky-400/50"
                  />
                  <div className="space-y-0.5 flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="font-extrabold text-xs sm:text-sm text-zinc-900 dark:text-sky-50 truncate">
                          {alert.plantName}
                        </h4>
                        <span className="text-[10px] font-bold text-rose-600 dark:text-cyan-300 tabular-nums">
                          {t('irrigMoistureLabel', { pct: alert.soilMoisture, min: alert.minThreshold })}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => dismissIrrigationAlert(alert.id)}
                        className="min-w-[30px] min-h-[30px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 dark:text-sky-200/70 dark:hover:text-white dark:hover:bg-sky-400/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 transition-colors cursor-pointer shrink-0"
                        aria-label={t('weatherDismissAlertTitle')}
                        title={t('weatherDismissAlertTitle')}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-[11px] text-zinc-600 dark:text-slate-200 leading-snug">
                      {alert.reason}
                    </p>
                    <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      {alert.recommendedAction}
                    </div>
                  </div>
                </div>

                {/* Actions: Water Now or Update Moisture sensor reading */}
                <div className="pt-2 border-t border-zinc-100 dark:border-sky-400/20 flex items-center justify-between gap-2">
                  <button
                    onClick={() => {
                      setSelectedMoisturePlantId(selectedMoisturePlantId === alert.plantId ? null : alert.plantId);
                      setTempMoistureInput(alert.soilMoisture);
                    }}
                    className="text-[11px] text-zinc-600 dark:text-sky-200 hover:text-sky-700 dark:hover:text-sky-100 flex items-center gap-1 font-semibold cursor-pointer"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    <span>{t('irrigUpdateSoilBtn')}</span>
                  </button>

                  <button
                    onClick={() => waterPlant(alert.plantId, t('irrigAutoWaterNote'))}
                    className="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-400 dark:hover:bg-sky-300 text-white dark:text-slate-950 font-bold text-xs transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Droplets className="w-3.5 h-3.5" />
                    <span>{t('irrigWaterNowBtn')}</span>
                  </button>
                </div>

                {/* Quick Moisture Update Slider form */}
                {selectedMoisturePlantId === alert.plantId && (
                  <div className="bg-zinc-50 dark:bg-[#132b42] p-2.5 rounded-xl border border-zinc-200 dark:border-sky-400/35 space-y-2 mt-2 text-xs">
                    <div className="flex justify-between items-center text-[11px] text-slate-700 dark:text-sky-100">
                      <span>{t('irrigMeasureTodayLabel')}</span>
                      <strong className="text-sky-600 dark:text-cyan-300 font-extrabold tabular-nums">
                        {tempMoistureInput}%
                      </strong>
                    </div>
                    <input
                      type="range"
                      min="10"
                      max="95"
                      value={tempMoistureInput}
                      onChange={e => setTempMoistureInput(Number(e.target.value))}
                      className="w-full accent-sky-500 dark:accent-sky-400 cursor-pointer"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        onClick={() => setSelectedMoisturePlantId(null)}
                        className="px-2 py-1 text-zinc-500 dark:text-slate-300 font-semibold cursor-pointer"
                      >
                        {t('cancel')}
                      </button>
                      <button
                        onClick={() => handleUpdateMoisture(alert.plantId)}
                        className="px-3 py-1 bg-sky-600 dark:bg-sky-400 text-white dark:text-slate-950 rounded-lg font-bold cursor-pointer"
                      >
                        {t('irrigSaveReadingBtn')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
