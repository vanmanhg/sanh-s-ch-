import { Language, WeatherAlert, WeatherCondition, WeatherPestRiskAlert } from '../types';
import { JournalSmartReminder } from './journalSmartReminders';
import {
  dispatchWorkboxPushNotification,
  ensureWebPushSubscription,
  WorkboxPushPayload,
} from './workboxPushManager';

const STORAGE_KEY_ENABLED = 'nongtro_pest_push_enabled';
const STORAGE_KEY_WEATHER_ENABLED = 'nongtro_weather_push_enabled';
const STORAGE_KEY_JOURNAL_ENABLED = 'nongtro_journal_push_enabled';
const STORAGE_KEY_HISTORY = 'nongtro_pest_notif_history';
const STORAGE_KEY_WEATHER_HISTORY = 'nongtro_weather_notif_history';
const STORAGE_KEY_JOURNAL_HISTORY = 'nongtro_journal_push_history';

/**
 * Check if the browser environment supports Notifications API
 */
export function isPushNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

/**
 * Get current browser notification permission
 */
export function getPushNotificationPermission(): NotificationPermission {
  if (!isPushNotificationSupported()) return 'denied';
  return Notification.permission;
}

/**
 * Request notification permission from the user
 */
export async function requestPushNotificationPermission(): Promise<boolean> {
  if (!isPushNotificationSupported()) return false;
  try {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      ensureWebPushSubscription().catch(() => {});
      return true;
    }
    return false;
  } catch (error) {
    console.error('Error requesting notification permission:', error);
    return false;
  }
}

/**
 * Check if pest push notifications are enabled by user in settings
 */
export function isPestPushEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  const val = localStorage.getItem(STORAGE_KEY_ENABLED);
  return val === null ? true : val === 'true';
}

/**
 * Set pest push notification preference
 */
export function setPestPushEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_KEY_ENABLED, String(enabled));
}

/**
 * Check if extreme weather push notifications are enabled
 */
export function isWeatherPushEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  const val = localStorage.getItem(STORAGE_KEY_WEATHER_ENABLED);
  return val === null ? true : val === 'true';
}

/**
 * Set extreme weather push notification preference
 */
export function setWeatherPushEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_KEY_WEATHER_ENABLED, String(enabled));
}

export function isJournalPushEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  const val = localStorage.getItem(STORAGE_KEY_JOURNAL_ENABLED);
  return val === null ? true : val === 'true';
}

export function setJournalPushEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_KEY_JOURNAL_ENABLED, String(enabled));
}

/**
 * Play gentle notification chime via Web Audio API (Zero audio file dependencies)
 */
function playNotificationChime(urgent: boolean = false): void {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = urgent ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(urgent ? 659.25 : 587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(urgent ? 987.77 : 880, ctx.currentTime + 0.16);

    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.42);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.42);
  } catch {
    // Ignore audio autoplay restrictions
  }
}

async function dispatchBrowserPush(
  title: string,
  body: string,
  tag: string,
  icon: string = '/pwa-192x192.png',
  data: Record<string, unknown> = {},
  options: {
    category?: WorkboxPushPayload['category'];
    targetTab?: string;
    level?: WorkboxPushPayload['level'];
    preferServerWebPush?: boolean;
  } = {}
): Promise<boolean> {
  const category =
    options.category ||
    (data.type === 'daily-watering'
      ? 'watering'
      : data.weatherAlertId
      ? 'weather'
      : data.pestAlertId
      ? 'pest'
      : 'general');

  const swSent = await dispatchWorkboxPushNotification(
    {
      category,
      title,
      body,
      tag,
      icon,
      url: typeof data.url === 'string' ? data.url : '/',
      targetTab:
        options.targetTab ||
        (category === 'weather'
          ? 'weather'
          : category === 'watering'
          ? 'care-planner'
          : category === 'pest'
          ? 'diagnosis'
          : 'garden'),
      level: options.level,
      plantIds: Array.isArray(data.plantIds) ? (data.plantIds as string[]) : undefined,
      taskId: typeof data.taskId === 'number' ? data.taskId : undefined,
      weatherAlertId:
        typeof data.weatherAlertId === 'string' ? data.weatherAlertId : undefined,
      hazardType: typeof data.hazardType === 'string' ? data.hazardType : undefined,
      requireInteraction: options.level === 'danger',
    },
    { preferServerWebPush: options.preferServerWebPush }
  );
  if (swSent) {
    return true;
  }

  try {
    new Notification(title, {
      body,
      icon: icon || '/favicon.ico',
      tag,
    });
    return true;
  } catch (err) {
    console.error('Error firing window Notification:', err);
    return false;
  }
}

/**
 * Dispatch an individual pest risk early warning notification
 */
export async function sendPestRiskNotification(
  alert: WeatherPestRiskAlert,
  options: { force?: boolean } = {}
): Promise<boolean> {
  if (!isPushNotificationSupported()) return false;
  if (!isPestPushEnabled() && !options.force) return false;

  const permission = Notification.permission;
  if (permission !== 'granted') {
    if (options.force) {
      const requested = await requestPushNotificationPermission();
      if (!requested) return false;
    } else {
      return false;
    }
  }

  // Rate-limiting: Don't repeat the exact same alert within 2 hours unless forced
  const now = Date.now();
  const historyKey = `${STORAGE_KEY_HISTORY}_${alert.id}`;
  if (!options.force) {
    const lastSentStr = localStorage.getItem(historyKey);
    if (lastSentStr) {
      const lastSent = parseInt(lastSentStr, 10);
      if (now - lastSent < 2 * 60 * 60 * 1000) {
        return false;
      }
    }
  }

  const title = `⚠️ [CẢNH BÁO SÂU BỆNH DO THỜI TIẾT] ${alert.plantName}`;
  const body = `Nguy cơ ${alert.riskScore}%: ${alert.pestDiseaseName}.\nThời tiết ${alert.weatherCondition.temp}°C, ẩm ${alert.weatherCondition.humidity}%. Hành động: ${alert.immediateAction}`;

  playNotificationChime(alert.riskLevel === 'critical');

  const sent = await dispatchBrowserPush(
    title,
    body,
    alert.id,
    alert.plantImage || '/pwa-192x192.png',
    {
      url: '/',
      plantId: alert.plantId,
      pestAlertId: alert.id,
    }
  );
  if (sent) {
    localStorage.setItem(historyKey, String(now));
  }
  return sent;
}

/**
 * Dispatch a combined summary notification for multiple pest risks
 */
export async function sendBatchPestRiskSummary(
  alerts: WeatherPestRiskAlert[],
  options: { force?: boolean } = {}
): Promise<boolean> {
  if (alerts.length === 0) return false;
  if (alerts.length === 1) return sendPestRiskNotification(alerts[0], options);

  if (!isPushNotificationSupported()) return false;
  if (!isPestPushEnabled() && !options.force) return false;

  const permission = Notification.permission;
  if (permission !== 'granted') {
    if (options.force) {
      const granted = await requestPushNotificationPermission();
      if (!granted) return false;
    } else {
      return false;
    }
  }

  const criticalCount = alerts.filter(a => a.riskLevel === 'critical').length;
  const topAlert = alerts[0];
  const title = `🌾 [NÔNG TRỢ XANH] Cảnh Báo ${alerts.length} Nguy Cơ Sâu Bệnh Do Thời Tiết`;
  const body = `Phát hiện ${criticalCount > 0 ? `${criticalCount} nguy cơ khẩn cấp` : 'nguy cơ cao'} trên vườn cây của bạn! Đáng chú ý nhất: ${topAlert.pestDiseaseName} trên ${topAlert.plantName} (Độ ẩm ${topAlert.weatherCondition.humidity}%).`;

  playNotificationChime(criticalCount > 0);
  return dispatchBrowserPush(title, body, 'batch-pest-summary');
}

/**
 * Dispatch an extreme weather push notification (Storm, Heatwave, Frost, Wind)
 */
export async function sendExtremeWeatherNotification(
  alert: WeatherAlert,
  weather: WeatherCondition,
  options: { force?: boolean } = {}
): Promise<boolean> {
  if (!isPushNotificationSupported()) return false;
  if (!isWeatherPushEnabled() && !options.force) return false;

  const permission = Notification.permission;
  if (permission !== 'granted') {
    if (options.force) {
      const requested = await requestPushNotificationPermission();
      if (!requested) return false;
    } else {
      return false;
    }
  }

  const now = Date.now();
  const historyKey = `${STORAGE_KEY_WEATHER_HISTORY}_${alert.id}_${weather.city}`;
  if (!options.force) {
    const lastSentStr = localStorage.getItem(historyKey);
    if (lastSentStr) {
      const lastSent = parseInt(lastSentStr, 10);
      if (now - lastSent < 90 * 60 * 1000) {
        return false;
      }
    }
  }

  const prefix = alert.level === 'danger' ? '🚨 [KHẨN CẤP THỜI TIẾT]' : '⛈️ [CẢNH BÁO THỜI TIẾT]';
  const title = `${prefix} ${alert.title}`;
  const body = `Khu vực: ${weather.city.split('/')[0].trim()} (${weather.temp}°C, ẩm ${weather.humidity}%).\nCây cần bảo vệ: ${alert.affectedPlants}.\nHành động ngay: ${alert.recommendedAction}`;

  playNotificationChime(alert.level === 'danger');

  const sent = await dispatchBrowserPush(
    title,
    body,
    `weather-${alert.id}`,
    '/pwa-192x192.png',
    {
      url: '/?tab=weather',
      weatherAlertId: alert.id,
      hazardType: alert.hazardType,
    },
    {
      category: 'weather',
      targetTab: 'weather',
      level: alert.level,
      preferServerWebPush: options.force,
    }
  );

  if (sent) {
    localStorage.setItem(historyKey, String(now));
  }
  return sent;
}

/**
 * Dispatch a combined push notification for active extreme weather hazards
 */
export async function sendBatchExtremeWeatherNotification(
  alerts: WeatherAlert[],
  weather: WeatherCondition,
  options: { force?: boolean } = {}
): Promise<boolean> {
  const activeHazards = alerts.filter(a => a.level === 'danger' || a.level === 'warning');
  const targetList = activeHazards.length > 0 ? activeHazards : alerts;
  if (targetList.length === 0) return false;
  if (targetList.length === 1) {
    return sendExtremeWeatherNotification(targetList[0], weather, options);
  }

  if (!isPushNotificationSupported()) return false;
  if (!isWeatherPushEnabled() && !options.force) return false;

  const permission = Notification.permission;
  if (permission !== 'granted') {
    if (options.force) {
      const granted = await requestPushNotificationPermission();
      if (!granted) return false;
    } else {
      return false;
    }
  }

  const dangerCount = targetList.filter(a => a.level === 'danger').length;
  const top = targetList[0];
  const title = `🚨 [NÔNG TRỢ XANH] ${targetList.length} Cảnh Báo Thời Tiết Khắc Nghiệt Tại Vườn`;
  const body = `${dangerCount > 0 ? `${dangerCount} nguy cơ khẩn cấp` : `${targetList.length} cảnh báo`} tại ${weather.city.split('/')[0].trim()} (${weather.temp}°C). Ưu tiên: ${top.title} — ${top.recommendedAction}`;

  playNotificationChime(dangerCount > 0);
  return dispatchBrowserPush(
    title,
    body,
    'batch-weather-extreme-summary',
    '/pwa-192x192.png',
    {
      url: '/?tab=weather',
      weatherAlertId: top.id,
      hazardType: top.hazardType,
    },
    {
      category: 'weather',
      targetTab: 'weather',
      level: dangerCount > 0 ? 'danger' : 'warning',
      preferServerWebPush: options.force,
    }
  );
}

const STORAGE_KEY_DAILY_WATER_DATE = 'nongtro_daily_water_last_date';

export interface DailyWaterPlantBrief {
  id: string;
  name: string;
  soilMoisturePercent?: number;
  recommendedWaterAmount?: string;
}

/**
 * Dispatch daily watering reminder push notification for plants due today
 */
export async function sendDailyWateringReminderNotification(
  duePlants: DailyWaterPlantBrief[],
  options: { force?: boolean } = {}
): Promise<boolean> {
  if (duePlants.length === 0) return false;
  if (!isPushNotificationSupported()) return false;

  const permission = Notification.permission;
  if (permission !== 'granted') {
    if (options.force) {
      const granted = await requestPushNotificationPermission();
      if (!granted) return false;
    } else {
      return false;
    }
  }

  const todayIso = new Date().toISOString().split('T')[0];
  if (!options.force) {
    const lastDate = localStorage.getItem(STORAGE_KEY_DAILY_WATER_DATE);
    if (lastDate === todayIso) {
      return false;
    }
  }

  const previewNames = duePlants
    .slice(0, 3)
    .map(p => p.name)
    .join(', ');
  const extraCount = duePlants.length > 3 ? ` và ${duePlants.length - 3} cây khác` : '';
  const title = `💧 [NHẮC LỊCH TƯỚI HÀNG NGÀY] ${duePlants.length} cây cần tưới hôm nay`;
  const body = `Cần tưới: ${previewNames}${extraCount}. Tưới vào sáng sớm hoặc chiều mát để giữ ẩm rễ tốt nhất.`;

  playNotificationChime(false);
  const sent = await dispatchBrowserPush(
    title,
    body,
    `daily-watering-${todayIso}`,
    '/pwa-192x192.png',
    {
      url: '/?tab=care-planner',
      type: 'daily-watering',
      plantIds: duePlants.map(p => p.id),
    },
    {
      category: 'watering',
      targetTab: 'care-planner',
      level: 'info',
      preferServerWebPush: options.force,
    }
  );
  if (sent) {
    localStorage.setItem(STORAGE_KEY_DAILY_WATER_DATE, todayIso);
  }
  return sent;
}

/**
 * Dispatch push notifications for smart reminders synthesized from Growth Journal entries
 */
export async function sendJournalSmartRemindersPush(
  reminders: JournalSmartReminder[],
  options: { force?: boolean; language?: Language } = {}
): Promise<boolean> {
  if (reminders.length === 0) return false;
  if (!isPushNotificationSupported()) return false;
  if (!isJournalPushEnabled() && !options.force) return false;

  const permission = Notification.permission;
  if (permission !== 'granted') {
    if (options.force) {
      const granted = await requestPushNotificationPermission();
      if (!granted) return false;
    } else {
      return false;
    }
  }

  const top = reminders[0];
  const signature = reminders
    .slice(0, 4)
    .map(r => `${r.id}:${r.urgency}`)
    .join('|');
  const now = Date.now();

  if (!options.force) {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_JOURNAL_HISTORY);
      if (raw) {
        const parsed = JSON.parse(raw) as { at?: number; sig?: string };
        const cooldownMs = 3 * 60 * 60 * 1000;
        if (
          typeof parsed.at === 'number' &&
          now - parsed.at < cooldownMs &&
          parsed.sig === signature
        ) {
          return false;
        }
      }
    } catch {
      // Ignore corrupt cache
    }
  }

  const lang = options.language || 'vi';
  const waterCount = reminders.filter(r => r.type === 'water').length;
  const fertCount = reminders.filter(r => r.type === 'fertilize').length;
  const hasUrgent = reminders.some(r => r.urgency === 'urgent');

  let title = top.title;
  let body = `${top.evidenceText} ${top.recommendedAction}`;

  if (reminders.length > 1) {
    if (lang === 'en') {
      title = `Plant Journal Alert: ${reminders.length} care tasks due`;
      body = `Watering: ${waterCount} · Fertilizing: ${fertCount}. Priority: ${top.title} — ${top.recommendedAction}`;
    } else if (lang === 'zh') {
      title = `生长日志智能提醒：${reminders.length} 项待养护`;
      body = `浇水 ${waterCount} 项 · 施肥 ${fertCount} 项。优先：${top.title} — ${top.recommendedAction}`;
    } else if (lang === 'km') {
      title = `ការរំលឹកឆ្លាតវៃពីកំណត់ត្រា៖ ${reminders.length} កិច្ចការ`;
      body = `ស្រោចទឹក ${waterCount} · ដាក់ជី ${fertCount}។ អាទិភាព៖ ${top.title}`;
    } else if (lang === 'ja') {
      title = `生育日誌リマインダー：${reminders.length}件のケア予定`;
      body = `水やり ${waterCount}件・施肥 ${fertCount}件。優先: ${top.title} — ${top.recommendedAction}`;
    } else if (lang === 'th') {
      title = `แจ้งเตือนอัจฉริยะจากบันทึก: ${reminders.length} งานที่ต้องดูแล`;
      body = `รดน้ำ: ${waterCount} · ใส่ปุ๋ย: ${fertCount} สำคัญสุด: ${top.title} — ${top.recommendedAction}`;
    } else if (lang === 'ms') {
      title = `Amaran Jurnal Tanaman: ${reminders.length} tugas perlu tindakan`;
      body = `Siraman: ${waterCount} · Pembajaan: ${fertCount}. Keutamaan: ${top.title} — ${top.recommendedAction}`;
    } else if (lang === 'id') {
      title = `Pengingat Jurnal Tanaman: ${reminders.length} tugas perawatan`;
      body = `Penyiraman: ${waterCount} · Pemupukan: ${fertCount}. Prioritas: ${top.title} — ${top.recommendedAction}`;
    } else if (lang === 'hi') {
      title = `पौधा डायरी अलर्ट: ${reminders.length} देखभाल कार्य बाकी`;
      body = `सिंचाई: ${waterCount} · खाद: ${fertCount}। प्राथमिकता: ${top.title} — ${top.recommendedAction}`;
    } else if (lang === 'pt') {
      title = `Alerta do Diário de Cultivo: ${reminders.length} tarefas pendentes`;
      body = `Rega: ${waterCount} · Adubação: ${fertCount}. Prioridade: ${top.title} — ${top.recommendedAction}`;
    } else {
      title = `Nhắc Nhở Từ Nhật Ký: ${reminders.length} việc chăm sóc cần làm`;
      body = `Tưới nước: ${waterCount} · Bón phân: ${fertCount}. Ưu tiên: ${top.title} — ${top.recommendedAction}`;
    }
  }

  playNotificationChime(hasUrgent);
  const sent = await dispatchBrowserPush(
    title,
    body,
    `journal-smart-${new Date().toISOString().slice(0, 10)}`,
    '/pwa-192x192.png',
    {
      url: '/?tab=journal',
      type: 'journal-smart-reminder',
      plantIds: reminders.map(r => r.plantId),
    },
    {
      category: 'general',
      targetTab: 'journal',
      level: hasUrgent ? 'warning' : 'info',
      preferServerWebPush: options.force,
    }
  );

  if (sent) {
    try {
      localStorage.setItem(
        STORAGE_KEY_JOURNAL_HISTORY,
        JSON.stringify({ at: now, sig: signature })
      );
    } catch {
      // Ignore
    }
  }

  return sent;
}


