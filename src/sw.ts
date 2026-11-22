import { clientsClaim } from 'workbox-core';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  PrecacheEntry,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import {
  CacheFirst,
  NetworkFirst,
  StaleWhileRevalidate,
} from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

// ============================================================================
// Service Worker Typing Helpers (Compatible with DOM TS Lib)
// ============================================================================
interface SWNotificationAction {
  action: string;
  title: string;
  icon?: string;
}

interface SWNotificationOptions extends NotificationOptions {
  actions?: SWNotificationAction[];
  vibrate?: number[];
  renotify?: boolean;
  requireInteraction?: boolean;
}

interface SWWindowClient {
  id: string;
  url: string;
  focused?: boolean;
  focus: () => Promise<SWWindowClient>;
  navigate?: (url: string) => Promise<SWWindowClient | null>;
  postMessage: (message: unknown) => void;
}

interface SWClients {
  matchAll: (options?: {
    type?: 'window' | 'worker' | 'sharedworker' | 'all';
    includeUncontrolled?: boolean;
  }) => Promise<SWWindowClient[]>;
  openWindow: (url: string) => Promise<SWWindowClient | null>;
}

interface SWRegistration extends ServiceWorkerRegistration {
  showNotification: (title: string, options?: SWNotificationOptions) => Promise<void>;
}

interface SWExtendableEvent extends Event {
  waitUntil: (f: Promise<unknown>) => void;
}

interface SWPushEvent extends SWExtendableEvent {
  data?: {
    json: () => unknown;
    text: () => string;
  } | null;
}

interface SWNotificationClickEvent extends SWExtendableEvent {
  action: string;
  notification: Notification & {
    data?: Record<string, unknown>;
  };
}

interface SWPeriodicSyncEvent extends SWExtendableEvent {
  tag: string;
}

interface SWMessageEvent extends SWExtendableEvent {
  data: {
    type?: string;
    payload?: unknown;
  } | null;
  ports?: ReadonlyArray<MessagePort>;
}

interface SWGlobalScope {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
  registration: SWRegistration;
  clients: SWClients;
  skipWaiting: () => Promise<void>;
  location: Location;
  addEventListener: (
    type: string,
    listener: (event: any) => void
  ) => void;
}

declare global {
  interface Window {
    __WB_MANIFEST?: Array<PrecacheEntry | string>;
  }
}

const sw = self as unknown as SWGlobalScope;

// ============================================================================
// 1. Workbox Precaching & Lifecycle
// ============================================================================
sw.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();

const wbManifest = self.__WB_MANIFEST || [];
precacheAndRoute(wbManifest);

const hasPrecachedIndexHtml = wbManifest.some(entry => {
  const url = typeof entry === 'string' ? entry : entry.url;
  return url === 'index.html' || url === '/index.html' || url.endsWith('/index.html');
});

if (hasPrecachedIndexHtml) {
  registerRoute(
    new NavigationRoute(createHandlerBoundToURL('/index.html'), {
      denylist: [/^\/api\//],
    })
  );
}

// ============================================================================
// 2. Workbox Runtime Caching Strategies
// ============================================================================
registerRoute(
  ({ url }) => url.origin === 'https://images.unsplash.com',
  new CacheFirst({
    cacheName: 'nongtro-plant-images-v1',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 100,
        maxAgeSeconds: 30 * 24 * 60 * 60,
      }),
    ],
  })
);

registerRoute(
  ({ url }) =>
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'nongtro-google-fonts-v1',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 20,
        maxAgeSeconds: 365 * 24 * 60 * 60,
      }),
    ],
  })
);

registerRoute(
  ({ url, request }) =>
    request.method === 'GET' &&
    (url.pathname.startsWith('/api/care-plans') ||
      url.pathname.startsWith('/api/care-tasks') ||
      url.pathname.startsWith('/api/weather')),
  new NetworkFirst({
    cacheName: 'nongtro-schedule-weather-api-v1',
    networkTimeoutSeconds: 5,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 40,
        maxAgeSeconds: 24 * 60 * 60,
      }),
    ],
  })
);

registerRoute(
  ({ url, request }) =>
    request.method === 'GET' &&
    url.origin === sw.location.origin &&
    /\.(?:svg|png|ico|webp)$/i.test(url.pathname),
  new StaleWhileRevalidate({
    cacheName: 'nongtro-static-media-v1',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 40,
        maxAgeSeconds: 30 * 24 * 60 * 60,
      }),
    ],
  })
);

// ============================================================================
// 3. IndexedDB Store for Weather Alert Config & Scheduled Watering State
// ============================================================================
const IDB_NAME = 'nongtro-workbox-push-db';
const IDB_VERSION = 1;
const IDB_STORE = 'schedules';

interface WeatherScheduleConfig {
  enabled: boolean;
  city: string;
  lat: number;
  lng: number;
  thresholds: {
    heatThresholdC: number;
    rainThresholdMm: number;
    windThresholdKmH: number;
    coldThresholdC: number;
  };
  plants: Array<{ id: string; name: string; category?: string }>;
  lastSentAt?: number;
  lastAlertKey?: string;
}

interface WateringScheduleConfig {
  enabled: boolean;
  time: string; // HH:mm
  lastTriggeredDate: string | null;
  snoozedUntil: number | null;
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

interface PushPayload {
  category?: 'weather' | 'watering' | 'pest' | 'general';
  title?: string;
  body?: string;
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

function openScheduleDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openScheduleDB();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openScheduleDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore IDB quota/availability errors in restricted environments
  }
}

async function broadcastToClients(message: Record<string, unknown>): Promise<void> {
  try {
    const allClients = await sw.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });
    for (const client of allClients) {
      client.postMessage(message);
    }
  } catch {
    // Ignore client messaging errors
  }
}

function buildNotificationOptions(payload: PushPayload): SWNotificationOptions {
  const category = payload.category || 'general';
  const targetTab =
    payload.targetTab ||
    (category === 'weather'
      ? 'weather'
      : category === 'watering'
      ? 'care-planner'
      : category === 'pest'
      ? 'diagnosis'
      : 'garden');

  let actions: SWNotificationAction[] = [];
  if (category === 'watering') {
    actions = [
      { action: 'mark-watered', title: '💧 Đánh dấu đã tưới' },
      { action: 'snooze-watering', title: '⏰ Nhắc sau 1 giờ' },
    ];
  } else if (category === 'weather') {
    actions = [
      { action: 'open-weather', title: '⛈️ Xem trạm thời tiết' },
      { action: 'ack-weather', title: '🛡️ Đã che chắn' },
    ];
  }

  return {
    body: payload.body || 'Có cập nhật mới cho khu vườn của bạn.',
    icon: payload.icon || '/pwa-192x192.png',
    badge: '/favicon.ico',
    tag: payload.tag || `nongtro-${category}-${Date.now()}`,
    renotify: true,
    requireInteraction:
      payload.requireInteraction ??
      (category === 'weather' && payload.level === 'danger'),
    vibrate:
      payload.level === 'danger' ? [260, 120, 260, 120, 260] : [200, 100, 200],
    actions,
    data: {
      url: payload.url || `/?tab=${targetTab}`,
      targetTab,
      category,
      level: payload.level || 'info',
      plantIds: payload.plantIds || [],
      taskId: payload.taskId,
      weatherAlertId: payload.weatherAlertId,
      hazardType: payload.hazardType,
      receivedAt: new Date().toISOString(),
    },
  };
}

async function showRichNotification(payload: PushPayload): Promise<void> {
  const title = payload.title || '🌾 Nông Trợ Xanh AI';
  const options = buildNotificationOptions(payload);
  await sw.registration.showNotification(title, options);
  await broadcastToClients({
    type: 'SW_PUSH_DELIVERED',
    payload: {
      ...payload,
      title,
      deliveredAt: new Date().toISOString(),
    },
  });
}

// ============================================================================
// 4. Push Event Listener (Web Push & Server Push Payloads)
// ============================================================================
sw.addEventListener('push', (event: SWPushEvent) => {
  event.waitUntil(
    (async () => {
      let payload: PushPayload = {
        category: 'general',
        title: '🌾 Nông Trợ Xanh AI',
        body: 'Bạn có thông báo mới về thời tiết hoặc lịch tưới cây.',
      };

      if (event.data) {
        try {
          const parsed = event.data.json() as PushPayload;
          if (parsed && typeof parsed === 'object') {
            payload = parsed;
          }
        } catch {
          try {
            const text = event.data.text();
            if (text) {
              payload.body = text;
            }
          } catch {
            // Keep default payload
          }
        }
      }

      await showRichNotification(payload);
    })()
  );
});

// ============================================================================
// 5. Notification Click & Action Handlers
// ============================================================================
sw.addEventListener('notificationclick', (event: SWNotificationClickEvent) => {
  const { notification, action } = event;
  notification.close();

  const data = (notification.data || {}) as Record<string, unknown>;
  const targetTab =
    typeof data.targetTab === 'string' ? data.targetTab : 'garden';
  const targetUrl =
    typeof data.url === 'string' ? data.url : `/?tab=${targetTab}`;

  event.waitUntil(
    (async () => {
      if (action === 'snooze-watering') {
        const current = await idbGet<WateringScheduleConfig>('wateringSchedule');
        const snoozedUntil = Date.now() + 60 * 60 * 1000;
        if (current) {
          await idbSet<WateringScheduleConfig>('wateringSchedule', {
            ...current,
            snoozedUntil,
          });
        }
        await broadcastToClients({
          type: 'SW_WATERING_SNOOZED',
          snoozedUntil,
        });
        return;
      }

      if (action === 'ack-weather') {
        await broadcastToClients({
          type: 'SW_ACTION_WEATHER_ACK',
          weatherAlertId: data.weatherAlertId,
        });
        return;
      }

      if (action === 'mark-watered') {
        const plantIds = Array.isArray(data.plantIds)
          ? (data.plantIds as string[])
          : [];
        const taskId =
          typeof data.taskId === 'number' ? data.taskId : undefined;

        if (taskId) {
          try {
            await fetch(`/api/care-tasks/${taskId}/complete`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-user-id': 'current_farmer',
              },
              body: JSON.stringify({
                notes: 'Hoàn thành qua nút hành động Workbox Push',
              }),
            });
          } catch {
            // Offline or unavailable: UI client handles local state update
          }
        }

        const current = await idbGet<WateringScheduleConfig>('wateringSchedule');
        if (current) {
          const todayIso = new Date().toISOString().split('T')[0];
          await idbSet<WateringScheduleConfig>('wateringSchedule', {
            ...current,
            lastTriggeredDate: todayIso,
            snoozedUntil: null,
            duePlants: [],
          });
        }

        await broadcastToClients({
          type: 'SW_ACTION_WATER_ALL',
          plantIds,
          taskId,
        });
      }

      const nextTab =
        action === 'open-weather'
          ? 'weather'
          : action === 'mark-watered'
          ? 'care-planner'
          : targetTab;

      const allClients = await sw.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      for (const client of allClients) {
        if ('focus' in client) {
          await client.focus();
          client.postMessage({
            type: 'NAVIGATE_TAB',
            tab: nextTab,
            action,
            data,
          });
          return;
        }
      }

      if (sw.clients.openWindow) {
        const fullUrl =
          action === 'open-weather'
            ? '/?tab=weather'
            : action === 'mark-watered'
            ? '/?tab=care-planner'
            : targetUrl;
        await sw.clients.openWindow(fullUrl);
      }
    })()
  );
});

// ============================================================================
// 6. Scheduled Watering & Weather Alert Evaluators inside Service Worker
// ============================================================================
function getLocalDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLocalHHMM(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

async function evaluateScheduledWatering(force: boolean = false): Promise<boolean> {
  const schedule = await idbGet<WateringScheduleConfig>('wateringSchedule');
  if (!schedule) return false;
  if (!schedule.enabled && !force) return false;

  const nowMs = Date.now();
  if (!force && schedule.snoozedUntil && nowMs < schedule.snoozedUntil) {
    return false;
  }

  const todayStr = getLocalDateStr();
  if (!force && schedule.lastTriggeredDate === todayStr) {
    return false;
  }

  const currentHHMM = getLocalHHMM();
  const dueBySnooze =
    Boolean(schedule.snoozedUntil) && nowMs >= (schedule.snoozedUntil || 0);
  if (!force && !dueBySnooze && currentHHMM < (schedule.time || '07:00')) {
    return false;
  }

  const duePlants = Array.isArray(schedule.duePlants) ? schedule.duePlants : [];
  const todayTasks = (Array.isArray(schedule.pendingTasks)
    ? schedule.pendingTasks
    : []
  ).filter(t => !t.scheduledDate || t.scheduledDate.slice(0, 10) <= todayStr);

  if (duePlants.length === 0 && todayTasks.length === 0) {
    return false;
  }

  const plantNames = [
    ...duePlants.map(p => p.name),
    ...todayTasks.map(t => t.plantName || t.title),
  ].filter(Boolean);

  const uniqueNames = Array.from(new Set(plantNames));
  const preview = uniqueNames.slice(0, 3).join(', ');
  const extra =
    uniqueNames.length > 3 ? ` và ${uniqueNames.length - 3} mục khác` : '';

  const totalCount = duePlants.length + todayTasks.length;
  await showRichNotification({
    category: 'watering',
    title: `💧 [LỊCH TƯỚI ĐÃ ĐẾN HẠN] ${totalCount} công việc chăm sóc hôm nay`,
    body: `Cần chăm sóc: ${preview}${extra}. Mở ứng dụng hoặc bấm "Đánh dấu đã tưới" ngay khi hoàn tất.`,
    tag: `workbox-watering-${todayStr}`,
    targetTab: 'care-planner',
    url: '/?tab=care-planner',
    level: 'info',
    plantIds: duePlants.map(p => p.id),
    taskId: todayTasks[0]?.id,
  });

  await idbSet<WateringScheduleConfig>('wateringSchedule', {
    ...schedule,
    lastTriggeredDate: todayStr,
    snoozedUntil: null,
  });

  await broadcastToClients({
    type: 'SW_WATERING_TRIGGERED',
    date: todayStr,
    count: totalCount,
  });

  return true;
}

async function evaluateScheduledWeatherAlerts(force: boolean = false): Promise<boolean> {
  const cfg = await idbGet<WeatherScheduleConfig>('weatherConfig');
  if (!cfg) return false;
  if (!cfg.enabled && !force) return false;

  const nowMs = Date.now();
  if (!force && cfg.lastSentAt && nowMs - cfg.lastSentAt < 90 * 60 * 1000) {
    return false;
  }

  try {
    const res = await fetch('/api/weather/live', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lat: cfg.lat,
        lng: cfg.lng,
        city: cfg.city,
        thresholds: cfg.thresholds,
        plants: cfg.plants || [],
      }),
    });

    if (!res.ok) return false;
    const data = (await res.json()) as {
      weather?: { city?: string; temp?: number; humidity?: number };
      alerts?: Array<{
        id: string;
        level: 'info' | 'warning' | 'danger';
        hazardType: string;
        title: string;
        affectedPlants: string;
        recommendedAction: string;
      }>;
    };

    const alerts = Array.isArray(data.alerts) ? data.alerts : [];
    const severeAlerts = alerts.filter(
      a => a.level === 'danger' || (force && a.level === 'warning')
    );

    if (severeAlerts.length === 0) return false;

    const topAlert = severeAlerts[0];
    const cityShort = (data.weather?.city || cfg.city || '').split('/')[0].trim();

    await showRichNotification({
      category: 'weather',
      title:
        topAlert.level === 'danger'
          ? `🚨 [KHẨN CẤP THỜI TIẾT] ${topAlert.title}`
          : `⛈️ [CẢNH BÁO THỜI TIẾT] ${topAlert.title}`,
      body: `${cityShort} (${data.weather?.temp ?? '--'}°C): ${topAlert.recommendedAction}`,
      tag: `workbox-weather-${topAlert.id}`,
      targetTab: 'weather',
      url: '/?tab=weather',
      level: topAlert.level,
      weatherAlertId: topAlert.id,
      hazardType: topAlert.hazardType,
      requireInteraction: topAlert.level === 'danger',
    });

    await idbSet<WeatherScheduleConfig>('weatherConfig', {
      ...cfg,
      lastSentAt: nowMs,
      lastAlertKey: topAlert.id,
    });

    return true;
  } catch {
    return false;
  }
}

// ============================================================================
// 7. Periodic Background Sync, Background Sync & Client Message Channel
// ============================================================================
sw.addEventListener('periodicsync', (event: SWPeriodicSyncEvent) => {
  if (
    event.tag === 'nongtro-weather-watering-sync' ||
    event.tag.startsWith('nongtro-')
  ) {
    event.waitUntil(
      Promise.allSettled([
        evaluateScheduledWeatherAlerts(false),
        evaluateScheduledWatering(false),
      ])
    );
  }
});

sw.addEventListener('sync', (event: SWPeriodicSyncEvent) => {
  if (event.tag === 'nongtro-schedule-check') {
    event.waitUntil(
      Promise.allSettled([
        evaluateScheduledWeatherAlerts(false),
        evaluateScheduledWatering(false),
      ])
    );
  }
});

sw.addEventListener('message', (event: SWMessageEvent) => {
  const msg = event.data;
  if (!msg || !msg.type) return;

  if (msg.type === 'SKIP_WAITING') {
    sw.skipWaiting();
    return;
  }

  if (msg.type === 'SYNC_WEATHER_CONFIG' && msg.payload) {
    event.waitUntil(
      (async () => {
        const existing = await idbGet<WeatherScheduleConfig>('weatherConfig');
        const nextCfg = {
          ...(existing || {}),
          ...(msg.payload as WeatherScheduleConfig),
        };
        await idbSet('weatherConfig', nextCfg);
      })()
    );
    return;
  }

  if (msg.type === 'SYNC_WATERING_SCHEDULE' && msg.payload) {
    event.waitUntil(
      (async () => {
        const existing = await idbGet<WateringScheduleConfig>('wateringSchedule');
        const incoming = msg.payload as WateringScheduleConfig;
        await idbSet<WateringScheduleConfig>('wateringSchedule', {
          ...incoming,
          snoozedUntil: existing?.snoozedUntil ?? incoming.snoozedUntil ?? null,
        });
      })()
    );
    return;
  }

  if (msg.type === 'DISPATCH_SW_NOTIFICATION' && msg.payload) {
    event.waitUntil(showRichNotification(msg.payload as PushPayload));
    return;
  }

  if (msg.type === 'CHECK_SCHEDULES_NOW') {
    const force = Boolean((msg.payload as { force?: boolean } | undefined)?.force);
    event.waitUntil(
      (async () => {
        const [weatherSent, wateringSent] = await Promise.all([
          evaluateScheduledWeatherAlerts(force),
          evaluateScheduledWatering(force),
        ]);
        if (event.ports && event.ports[0]) {
          event.ports[0].postMessage({ weatherSent, wateringSent });
        }
      })()
    );
    return;
  }

  if (msg.type === 'GET_SW_STATUS') {
    event.waitUntil(
      (async () => {
        const [weatherCfg, wateringCfg] = await Promise.all([
          idbGet<WeatherScheduleConfig>('weatherConfig'),
          idbGet<WateringScheduleConfig>('wateringSchedule'),
        ]);
        if (event.ports && event.ports[0]) {
          event.ports[0].postMessage({
            engine: 'Workbox',
            active: true,
            weatherCfg,
            wateringCfg,
          });
        }
      })()
    );
  }
});
