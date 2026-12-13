import { registerSW } from 'virtual:pwa-register';
import { WeatherAlertThresholds } from '../types';

export interface SWWeatherConfigPayload {
  enabled: boolean;
  city: string;
  lat: number;
  lng: number;
  thresholds: WeatherAlertThresholds;
  plants: Array<{ id: string; name: string; category?: string }>;
}

export interface SWWateringSchedulePayload {
  enabled: boolean;
  time: string;
  lastTriggeredDate: string | null;
  duePlants: Array<{
    id: string;
    name: string;
    soilMoisturePercent?: number;
    recommendedWaterAmount?: string;
  }>;
  pendingTasks: Array<{
    id: number;
    title: string;
    plantName?: string;
    scheduledDate: string;
    taskType: string;
  }>;
}

export interface WorkboxPushPayload {
  category: 'weather' | 'watering' | 'pest' | 'general';
  title: string;
  body: string;
  tag?: string;
  icon?: string;
  url?: string;
  targetTab?: string;
  level?: 'info' | 'warning' | 'danger' | 'success';
  plantIds?: string[];
  taskId?: number;
  weatherAlertId?: string;
  hazardType?: string;
  requireInteraction?: boolean;
}

let swRegistration: ServiceWorkerRegistration | null = null;
let registerInitialized = false;
let currentPushSubscription: PushSubscription | null = null;

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function getReadyRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  if (swRegistration) return swRegistration;
  try {
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>(resolve => setTimeout(() => resolve(null), 3500)),
    ]);
    if (reg) swRegistration = reg;
    return reg;
  } catch {
    return null;
  }
}

async function postToServiceWorker(type: string, payload?: unknown): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }
  const reg = await getReadyRegistration();
  const target = navigator.serviceWorker.controller || reg?.active || reg?.waiting;
  if (!target) return false;
  try {
    target.postMessage({ type, payload });
    return true;
  } catch {
    return false;
  }
}

export async function initWorkboxServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  if (!registerInitialized) {
    registerInitialized = true;
    try {
      registerSW({
        immediate: true,
        onRegisteredSW(_swUrl, registration) {
          if (registration) {
            swRegistration = registration;
            registerPeriodicSyncIfSupported(registration).catch(() => {});
          }
        },
        onRegisterError(error) {
          console.warn('Workbox Service Worker registration warning:', error);
        },
      });
    } catch (err) {
      console.warn('registerSW skipped:', err);
    }
  }

  return getReadyRegistration();
}

export async function registerPeriodicSyncIfSupported(
  reg?: ServiceWorkerRegistration | null
): Promise<boolean> {
  const registration = reg || (await getReadyRegistration());
  if (!registration) return false;
  try {
    const periodicSync = (registration as unknown as {
      periodicSync?: {
        register: (tag: string, options: { minInterval: number }) => Promise<void>;
      };
    }).periodicSync;
    if (periodicSync) {
      await periodicSync.register('nongtro-weather-watering-sync', {
        minInterval: 15 * 60 * 1000,
      });
      return true;
    }
  } catch {
    // Periodic Background Sync permission is browser-specific
  }
  return false;
}

export async function ensureWebPushSubscription(): Promise<{
  subscribed: boolean;
  endpoint?: string;
  mode: 'web-push' | 'workbox-sw' | 'unsupported';
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { subscribed: false, mode: 'unsupported' };
  }
  if (Notification.permission !== 'granted') {
    return { subscribed: false, mode: 'workbox-sw' };
  }

  const reg = await getReadyRegistration();
  if (!reg) {
    return { subscribed: false, mode: 'workbox-sw' };
  }

  if (!('pushManager' in reg)) {
    return { subscribed: false, mode: 'workbox-sw' };
  }

  try {
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const keyRes = await fetch('/api/push/vapid-public-key');
      if (keyRes.ok) {
        const { publicKey } = (await keyRes.json()) as { publicKey?: string };
        if (publicKey) {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(publicKey),
          });
        }
      }
    }

    if (sub) {
      currentPushSubscription = sub;
      await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription: sub.toJSON(),
          userAgent: navigator.userAgent,
        }),
      }).catch(() => {});

      return { subscribed: true, endpoint: sub.endpoint, mode: 'web-push' };
    }
  } catch {
    // Some preview iframes disallow FCM pushManager; Workbox SW showNotification remains active
  }

  return { subscribed: false, mode: 'workbox-sw' };
}

export async function syncWeatherConfigToWorkboxSW(
  config: SWWeatherConfigPayload
): Promise<boolean> {
  const sent = await postToServiceWorker('SYNC_WEATHER_CONFIG', config);
  if (currentPushSubscription) {
    fetch('/api/push/sync-schedules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpoint: currentPushSubscription.endpoint,
        weatherConfig: config,
      }),
    }).catch(() => {});
  }
  return sent;
}

export async function syncWateringScheduleToWorkboxSW(
  schedule: SWWateringSchedulePayload
): Promise<boolean> {
  const sent = await postToServiceWorker('SYNC_WATERING_SCHEDULE', schedule);
  if (currentPushSubscription) {
    fetch('/api/push/sync-schedules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpoint: currentPushSubscription.endpoint,
        wateringSchedule: schedule,
      }),
    }).catch(() => {});
  }
  return sent;
}

export async function dispatchWorkboxPushNotification(
  payload: WorkboxPushPayload,
  options: { preferServerWebPush?: boolean } = {}
): Promise<boolean> {
  if (options.preferServerWebPush && currentPushSubscription) {
    try {
      const res = await fetch('/api/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: currentPushSubscription.endpoint,
          payload,
        }),
      });
      if (res.ok) {
        const result = (await res.json()) as { delivered?: number };
        if ((result.delivered || 0) > 0) {
          return true;
        }
      }
    } catch {
      // Fallback cleanly to active Workbox SW notification
    }
  }

  const sentViaMessage = await postToServiceWorker('DISPATCH_SW_NOTIFICATION', payload);
  if (sentViaMessage) return true;

  const reg = await getReadyRegistration();
  if (reg && 'showNotification' in reg) {
    try {
      const actions =
        payload.category === 'watering'
          ? [
              { action: 'mark-watered', title: '💧 Đánh dấu đã tưới' },
              { action: 'snooze-watering', title: '⏰ Nhắc sau 1 giờ' },
            ]
          : payload.category === 'weather'
          ? [
              { action: 'open-weather', title: '⛈️ Xem trạm thời tiết' },
              { action: 'ack-weather', title: '🛡️ Đã che chắn' },
            ]
          : [];

      await reg.showNotification(payload.title, {
        body: payload.body,
        icon: payload.icon || '/pwa-192x192.png',
        badge: '/favicon.ico',
        tag: payload.tag || `nongtro-${payload.category}`,
        renotify: true,
        requireInteraction: payload.requireInteraction ?? false,
        vibrate: [220, 100, 220],
        actions,
        data: {
          url: payload.url || '/',
          targetTab: payload.targetTab,
          category: payload.category,
          plantIds: payload.plantIds,
          taskId: payload.taskId,
          weatherAlertId: payload.weatherAlertId,
        },
      } as NotificationOptions);
      return true;
    } catch {
      // Fallback handled by caller
    }
  }

  return false;
}

export async function triggerWorkboxScheduleCheck(
  force: boolean = false
): Promise<{ weatherSent: boolean; wateringSent: boolean }> {
  const reg = await getReadyRegistration();
  const target = navigator.serviceWorker?.controller || reg?.active;
  if (!target) {
    return { weatherSent: false, wateringSent: false };
  }

  return new Promise(resolve => {
    const channel = new MessageChannel();
    const timer = window.setTimeout(
      () => resolve({ weatherSent: false, wateringSent: false }),
      4000
    );
    channel.port1.onmessage = event => {
      window.clearTimeout(timer);
      resolve({
        weatherSent: Boolean(event.data?.weatherSent),
        wateringSent: Boolean(event.data?.wateringSent),
      });
    };
    target.postMessage({ type: 'CHECK_SCHEDULES_NOW', payload: { force } }, [
      channel.port2,
    ]);
  });
}

export async function getWorkboxServiceWorkerStatus(): Promise<{
  supported: boolean;
  active: boolean;
  pushSubscribed: boolean;
  permission: NotificationPermission;
}> {
  const supported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'Notification' in window;
  if (!supported) {
    return {
      supported: false,
      active: false,
      pushSubscribed: false,
      permission: 'denied',
    };
  }

  const reg = await getReadyRegistration();
  let pushSubscribed = Boolean(currentPushSubscription);
  if (reg && 'pushManager' in reg) {
    try {
      const existing = await reg.pushManager.getSubscription();
      if (existing) {
        currentPushSubscription = existing;
        pushSubscribed = true;
      }
    } catch {
      // Ignore
    }
  }

  return {
    supported: true,
    active: Boolean(reg?.active),
    pushSubscribed,
    permission: Notification.permission,
  };
}

export function subscribeWorkboxSWMessages(handlers: {
  onNavigateTab?: (tab: string) => void;
  onWaterAllAction?: (plantIds?: string[], taskId?: number) => void;
  onWeatherAckAction?: (weatherAlertId?: string) => void;
  onWateringSnoozed?: (snoozedUntil: number) => void;
}): () => void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return () => {};
  }

  const onMessage = (event: MessageEvent) => {
    const data = event.data;
    if (!data || typeof data !== 'object') return;

    if (data.type === 'NAVIGATE_TAB' && typeof data.tab === 'string') {
      handlers.onNavigateTab?.(data.tab);
    } else if (data.type === 'SW_ACTION_WATER_ALL') {
      handlers.onWaterAllAction?.(
        Array.isArray(data.plantIds) ? data.plantIds : undefined,
        typeof data.taskId === 'number' ? data.taskId : undefined
      );
    } else if (data.type === 'SW_ACTION_WEATHER_ACK') {
      handlers.onWeatherAckAction?.(
        typeof data.weatherAlertId === 'string' ? data.weatherAlertId : undefined
      );
    } else if (data.type === 'SW_WATERING_SNOOZED') {
      handlers.onWateringSnoozed?.(Number(data.snoozedUntil) || Date.now() + 3600000);
    }
  };

  navigator.serviceWorker.addEventListener('message', onMessage);
  return () => navigator.serviceWorker.removeEventListener('message', onMessage);
}

export async function unsubscribeDeviceWebPush(): Promise<string | null> {
  const reg = await getReadyRegistration();
  let endpoint: string | null = currentPushSubscription?.endpoint || null;
  try {
    if (reg && 'pushManager' in reg) {
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        endpoint = sub.endpoint;
        await sub.unsubscribe().catch(() => {});
      }
    }
    if (endpoint) {
      await fetch('/api/push/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint }),
      }).catch(() => {});
    }
  } catch {
    // Ignore errors when push manager is unavailable
  }
  currentPushSubscription = null;
  return endpoint;
}
