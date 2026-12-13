import React, { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  Check,
  Clock,
  Droplets,
  Plus,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { JournalSmartReminder } from '../utils/journalSmartReminders';

interface JournalSmartRemindersPanelProps {
  reminders: JournalSmartReminder[];
  onWaterPlant: (plantId: string, notes?: string) => void;
  onFertilizePlant: (plantId: string, notes?: string) => void;
  onOpenComposer: (plantId: string) => void;
  onSnoozeReminder: (reminderId: string) => void;
  onNotifyStatus?: (type: 'success' | 'error', text: string) => void;
}

export const JournalSmartRemindersPanel: React.FC<JournalSmartRemindersPanelProps> = ({
  reminders,
  onWaterPlant,
  onFertilizePlant,
  onOpenComposer,
  onSnoozeReminder,
  onNotifyStatus,
}) => {
  const {
    t,
    journalPushEnabled,
    toggleJournalPushEnabled,
    triggerJournalSmartRemindersPush,
    pushNotificationPermission,
    requestPushPermission,
  } = useApp();

  const [isSendingPush, setIsSendingPush] = useState(false);

  const handleToggleAutoPush = async () => {
    const next = await toggleJournalPushEnabled();
    if (!next && pushNotificationPermission === 'denied') {
      onNotifyStatus?.('error', t('journalReminderPushBlockedHint'));
    } else {
      onNotifyStatus?.(
        'success',
        next ? t('journalReminderPushEnabledToast') : t('journalReminderPushDisabledToast')
      );
    }
  };

  const handleSendPushNow = async () => {
    setIsSendingPush(true);
    try {
      const result = await triggerJournalSmartRemindersPush(true, reminders);
      if (result.count === 0) {
        onNotifyStatus?.('success', t('journalRemindersAllClearTitle'));
      } else if (result.sent) {
        onNotifyStatus?.(
          'success',
          t('journalReminderPushSentSuccess', { count: String(result.count) })
        );
      } else {
        onNotifyStatus?.('error', t('journalReminderPushPermissionNeeded'));
      }
    } finally {
      setIsSendingPush(false);
    }
  };

  const urgencyLabel = (urgency: JournalSmartReminder['urgency']) => {
    if (urgency === 'urgent') return t('journalReminderUrgencyUrgent');
    if (urgency === 'due') return t('journalReminderUrgencyDue');
    return t('journalReminderUrgencySuggested');
  };

  const urgencyClass = (urgency: JournalSmartReminder['urgency']) => {
    if (urgency === 'urgent') return 'text-rose-700 dark:text-rose-400';
    if (urgency === 'due') return 'text-amber-700 dark:text-amber-400';
    return 'text-sky-700 dark:text-sky-400';
  };

  return (
    <section
      aria-label={t('journalRemindersTitle')}
      className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-4"
    >
      {/* Panel Header & Push Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50">
              {t('journalRemindersTitle')}
            </h2>
            <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
              ·
            </span>
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
              {reminders.length > 0
                ? t('journalRemindersActiveCount', { count: String(reminders.length) })
                : t('journalRemindersNoneDue')}
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('journalRemindersSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {pushNotificationPermission !== 'granted' && (
            <button
              type="button"
              onClick={() => void requestPushPermission()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 text-xs font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Bell className="w-3.5 h-3.5 shrink-0" />
              <span>{t('journalReminderGrantPermissionBtn')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleToggleAutoPush()}
            aria-pressed={journalPushEnabled}
            className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              journalPushEnabled && pushNotificationPermission === 'granted'
                ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
            }`}
          >
            {journalPushEnabled ? (
              <Bell className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <BellOff className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            )}
            <span>
              {journalPushEnabled
                ? t('journalReminderAutoPushOn')
                : t('journalReminderAutoPushOff')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleSendPushNow()}
            disabled={isSendingPush}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <BellRing className="w-3.5 h-3.5 shrink-0" />
            <span>{t('journalReminderSendPushBtn')}</span>
          </button>
        </div>
      </div>

      {/* Reminders List or Healthy Inline Notice */}
      {reminders.length === 0 ? (
        <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
          {t('journalRemindersAllClearBody')}
        </div>
      ) : (
        <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border-t border-zinc-100 dark:border-zinc-800">
          {reminders.slice(0, 5).map((item) => (
            <div
              key={item.id}
              className="py-3.5 first:pt-3.5 last:pb-0 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                    item.type === 'water'
                      ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 border-sky-200 dark:border-sky-900'
                      : item.type === 'fertilize'
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900'
                      : 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-900'
                  }`}
                >
                  {item.type === 'water' ? (
                    <Droplets className="w-4 h-4" />
                  ) : item.type === 'fertilize' ? (
                    <Sparkles className="w-4 h-4" />
                  ) : (
                    <AlertTriangle className="w-4 h-4" />
                  )}
                </div>

                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-bold text-sm text-zinc-900 dark:text-zinc-50">
                      {item.title}
                    </span>
                    <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                      ·
                    </span>
                    <span className={`font-semibold ${urgencyClass(item.urgency)}`}>
                      {urgencyLabel(item.urgency)}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    {item.evidenceText}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {item.recommendedAction}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 pl-12 lg:pl-0">
                {item.type === 'water' && (
                  <button
                    type="button"
                    onClick={() => {
                      onWaterPlant(item.plantId, item.evidenceText);
                      onNotifyStatus?.('success', `${item.plantName}: ${t('journalReminderDoneWater')}`);
                    }}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{t('journalReminderDoneWater')}</span>
                  </button>
                )}

                {item.type === 'fertilize' && (
                  <button
                    type="button"
                    onClick={() => {
                      onFertilizePlant(item.plantId, item.evidenceText);
                      onNotifyStatus?.('success', `${item.plantName}: ${t('journalReminderDoneFert')}`);
                    }}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{t('journalReminderDoneFert')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onOpenComposer(item.plantId)}
                  className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('journalReminderLogBtn')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onSnoozeReminder(item.id)}
                  title={t('journalReminderSnoozeTip')}
                  className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{t('journalReminderSnoozeBtn')}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
