import React, { createContext, useContext, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Plant,
  GrowthEntry,
  CareLog,
  CommunityPost,
  SeedExchangeItem,
  MarketItem,
  WeatherCondition,
  WeatherAlert,
  FarmTransaction,
  Language,
  ThemeMode,
  ThemePreference,
  SmartIrrigationAlert,
  WeatherPestRiskAlert,
  ProductReview,
  MarketOrder,
  ExpertThread,
  ExpertMessage,
  ExpertMessageAttachment,
  ExpertQAQuestion,
  AgriculturalExpert,
  WeatherAlertThresholds,
  ForumTradeInquiry,
  UserSocialProfile,
  FarmProfile
} from '../types';
import { evaluateWeatherPestRisks } from '../utils/weatherPestAdvisor';
import {
  isPestPushEnabled as checkPestPushEnabled,
  setPestPushEnabled,
  isWeatherPushEnabled as checkWeatherPushEnabled,
  setWeatherPushEnabled,
  getPushNotificationPermission,
  requestPushNotificationPermission,
  sendBatchPestRiskSummary,
  sendPestRiskNotification,
  sendExtremeWeatherNotification,
  sendBatchExtremeWeatherNotification,
  sendDailyWateringReminderNotification,
  isJournalPushEnabled as checkJournalPushEnabled,
  setJournalPushEnabled,
  sendJournalSmartRemindersPush
} from '../utils/pushNotificationService';
import {
  evaluateJournalSmartReminders,
  JournalSmartReminder,
  readJournalReminderSnapshot
} from '../utils/journalSmartReminders';
import {
  initWorkboxServiceWorker,
  ensureWebPushSubscription,
  syncWeatherConfigToWorkboxSW,
  syncWateringScheduleToWorkboxSW,
  triggerWorkboxScheduleCheck,
  getWorkboxServiceWorkerStatus,
  subscribeWorkboxSWMessages
} from '../utils/workboxPushManager';
import { useFirebaseAuth } from './FirebaseAuthContext';
import {
  DEFAULT_WEATHER_THRESHOLDS,
  sanitizeWeatherThresholds,
  saveWeatherPreferences,
  subscribeWeatherPreferences
} from '../lib/firebaseWeatherAlerts';
import {
  getUserDisplayPreferences,
  saveUserThemePreference,
  saveUserLanguagePreference
} from '../lib/firebaseTheme';
import {
  INITIAL_PLANTS,
  INITIAL_POSTS,
  SEED_EXCHANGE_ITEMS,
  MARKET_ITEMS,
  INITIAL_ORDERS,
  CURRENT_WEATHER,
  WEATHER_ALERTS,
  INITIAL_TRANSACTIONS,
  AGRI_EXPERTS,
  INITIAL_EXPERT_THREADS,
  INITIAL_EXPERT_QA
} from '../data/mockData';
import {
  detectPreferredLanguage,
  getLocaleTag,
  isSupportedLanguage,
  translate,
  TranslationKey
} from '../utils/i18n';
import {
  initializeOfflineCache,
  refreshOfflineCache,
  getBookmarkedDiseaseIds,
  toggleBookmarkDisease as toggleBookmarkUtil,
  precacheOfflineMedia,
  CacheMetadata
} from '../utils/offlineCache';
import {
  getVaultStatusSnapshot,
  isEncryptedEnvelope,
  readVaultJson,
  writeVaultJson
} from '../utils/clientCryptoVault';
import {
  enqueueOfflinePlantSync,
  getLocalPlantsSnapshot,
  getPendingOutboxItems,
  saveLocalPlantsSnapshot,
  subscribeOutboxChanges,
  syncOfflineOutbox
} from '../utils/offlineOutbox';
import { recordWeatherSnapshot } from '../utils/adaptiveCareScheduler';

interface AppContextType {
  // Theme & Language & Voice
  theme: ThemeMode;
  themePreference: ThemePreference;
  setTheme: (mode: ThemeMode) => void;
  setThemePreference: (pref: ThemePreference) => void;
  toggleTheme: () => void;
  language: Language;
  localeTag: string;
  setLanguage: (lang: Language) => void;
  t: (key: TranslationKey | (string & {}), vars?: Record<string, string | number>) => string;
  autoSpeak: boolean;
  toggleAutoSpeak: () => void;
  voiceSpeed: number;
  setVoiceSpeed: (speed: number) => void;
  isOffline: boolean;
  isSimulatedOffline: boolean;
  toggleSimulatedOffline: () => void;
  cacheMetadata: CacheMetadata;
  syncCache: () => void;
  pendingSyncCount: number;
  isSyncingOutbox: boolean;
  lastCloudSyncAt: string | null;
  syncOfflineOutboxNow: () => Promise<number>;
  bookmarkedDiseases: string[];
  toggleBookmarkDisease: (id: string) => void;

  // Plants
  plants: Plant[];
  addPlant: (plant: Omit<Plant, 'id' | 'createdAt' | 'careLogs' | 'growthHistory'> & { growthHistory?: GrowthEntry[] }) => Plant;
  updatePlant: (plant: Plant) => void;
  deletePlant: (id: string) => void;
  waterPlant: (id: string, notes?: string) => void;
  fertilizePlant: (id: string, notes?: string) => void;
  addGrowthEntry: (plantId: string, entry: Omit<GrowthEntry, 'id' | 'plantId'>) => void;
  addCareLog: (plantId: string, log: Omit<CareLog, 'id' | 'plantId'>) => void;
  updateSoilMoisture: (plantId: string, moisturePercent: number) => void;
  applyPlantCareSchedule: (
    plantId: string,
    schedulePatch: {
      wateringFrequencyDays: number;
      fertilizingFrequencyDays?: number;
      recommendedWaterAmount?: string;
      recommendedFertilizer?: string;
      minMoistureThreshold?: number;
      maxMoistureThreshold?: number;
      notes?: string;
    }
  ) => void;
  smartIrrigationAlerts: SmartIrrigationAlert[];
  dismissIrrigationAlert: (id: string) => void;
  dismissAllIrrigationAlerts: () => void;
  triggerMoistureNotificationCheck: (manual?: boolean) => void;

  // Weather-based Pest & Disease Early Warnings (Push Notifications)
  weatherPestAlerts: WeatherPestRiskAlert[];
  dismissPestAlert: (id: string) => void;
  dismissAllPestAlerts: () => void;
  isPestPushEnabled: boolean;
  togglePestPushNotifications: () => void;
  pushNotificationPermission: NotificationPermission;
  requestPushPermission: () => Promise<boolean>;
  triggerPestPushCheck: (manual?: boolean) => Promise<boolean>;

  // Community & Seeds & Social Produce Trade
  posts: CommunityPost[];
  addPost: (post: Omit<CommunityPost, 'id' | 'createdAt' | 'likes' | 'comments'>) => void;
  likePost: (id: string) => void;
  sharePost: (id: string) => void;
  updatePostTradeStatus: (postId: string, status: 'open' | 'reserved' | 'sold') => void;
  togglePostSolved: (id: string) => void;
  claimPostSeed: (postId: string) => boolean;
  addComment: (
    postId: string,
    content: string,
    authorName?: string,
    options?: { isExpert?: boolean; isHelpfulSolution?: boolean; images?: string[] }
  ) => void;
  toggleCommentSolution: (postId: string, commentId: string) => void;
  likeComment: (postId: string, commentId: string) => void;
  userSocialProfile: UserSocialProfile;
  updateUserSocialProfile: (profile: UserSocialProfile) => void;
  localTradeInquiries: ForumTradeInquiry[];
  addLocalTradeInquiry: (inquiry: Omit<ForumTradeInquiry, 'id' | 'createdAt' | 'status'>) => ForumTradeInquiry;
  updateLocalTradeInquiryStatus: (inquiryId: string, status: ForumTradeInquiry['status']) => void;
  seedItems: SeedExchangeItem[];
  addSeedItem: (item: Omit<SeedExchangeItem, 'id' | 'status' | 'dateListed'>) => void;
  claimSeedItem: (id: string) => void;

  // Market & Cart & E-Commerce
  marketItems: MarketItem[];
  addMarketItem: (item: Omit<MarketItem, 'id' | 'rating' | 'reviewsCount' | 'soldCount'>) => void;
  cart: { item: MarketItem; quantity: number }[];
  addToCart: (item: MarketItem, quantity?: number) => void;
  updateCartQuantity: (itemId: string, quantity: number) => void;
  removeFromCart: (itemId: string) => void;
  clearCart: () => void;
  marketOrders: MarketOrder[];
  placeMarketOrder: (orderData: Omit<MarketOrder, 'id' | 'createdAt' | 'trackingCode' | 'escrowProtectionCode'>) => MarketOrder;
  updateOrderStatus: (orderId: string, status: MarketOrder['orderStatus']) => void;
  addProductReview: (itemId: string, review: Omit<ProductReview, 'id' | 'date'>) => void;

  // Finance
  transactions: FarmTransaction[];
  addTransaction: (tx: Omit<FarmTransaction, 'id'>) => void;
  deleteTransaction: (id: string) => void;

  // Weather & Extreme Hazard Push System
  weather: WeatherCondition;
  setWeatherCity: (city: string) => void;
  weatherAlerts: WeatherAlert[];
  dismissAlert: (id: string) => void;
  dismissAllWeatherAlerts: () => void;
  dismissAllUrgentAlerts: () => void;
  restoreDismissedAlerts: () => void;
  dismissedUrgentCount: number;
  liveCropRecommendations: Array<{
    crop: string;
    season: string;
    growthDays: string;
    difficulty: string;
    tip: string;
  }>;
  weatherAlertThresholds: WeatherAlertThresholds;
  updateWeatherAlertThresholds: (next: Partial<WeatherAlertThresholds>) => Promise<void>;
  weatherPushEnabled: boolean;
  toggleWeatherPushEnabled: () => Promise<void>;
  isWeatherLoading: boolean;
  lastWeatherSyncAt: string | null;
  weatherError: string | null;
  activeWeatherPreset: 'live' | 'storm' | 'heatwave' | 'frost';
  refreshLiveWeather: (coords?: { lat: number; lng: number; city?: string }) => Promise<void>;
  triggerExtremeWeatherPushCheck: (manual?: boolean) => Promise<boolean>;
  simulateExtremeWeather: (preset: 'storm' | 'heatwave' | 'frost' | 'live') => Promise<void>;

  // Daily Watering Reminder Scheduler & In-App Direct Notifications
  dailyWateringReminder: {
    enabled: boolean;
    time: string;
    lastTriggeredDate: string | null;
  };
  updateDailyWateringReminder: (next: { enabled?: boolean; time?: string }) => void;
  plantsDueForWatering: Plant[];
  triggerDailyWateringNotification: (manual?: boolean) => Promise<boolean>;
  journalPushEnabled: boolean;
  toggleJournalPushEnabled: () => Promise<boolean>;
  triggerJournalSmartRemindersPush: (
    manual?: boolean,
    explicitReminders?: JournalSmartReminder[]
  ) => Promise<{ sent: boolean; count: number }>;
  inAppToast: {
    id: string;
    level: 'info' | 'warning' | 'danger' | 'success';
    title: string;
    body: string;
  } | null;
  dismissToast: () => void;

  // Workbox Service Worker Push Status & Background Sync
  workboxSwStatus: {
    supported: boolean;
    active: boolean;
    pushSubscribed: boolean;
    permission: NotificationPermission;
  };
  triggerWorkboxBackgroundCheck: (force?: boolean) => Promise<{ weatherSent: boolean; wateringSent: boolean }>;

  // Farm Location & Multi-Farm Profiles
  farmLocation: { name: string; address: string; lat: number; lng: number };
  setFarmLocation: (loc: { name: string; address: string; lat: number; lng: number }) => void;
  farms: FarmProfile[];
  activeFarm: FarmProfile;
  selectFarm: (farmId: string) => void;
  addCustomFarm: (input: {
    name: string;
    region: string;
    areaLabel: string;
    farmType: FarmProfile['farmType'];
    weatherCityKey: string;
  }) => FarmProfile;

  // Agricultural Experts Direct Messaging & Personalized Q&A
  expertThreads: ExpertThread[];
  unreadExpertCount: number;
  sendingExpertId: string | null;
  sendExpertMessage: (
    expertId: string,
    content: string,
    options?: { imageUrl?: string; plant?: Plant }
  ) => Promise<void>;
  markExpertThreadRead: (expertId: string) => void;
  toggleExpertThreadResolved: (expertId: string) => void;
  expertQAQuestions: ExpertQAQuestion[];
  isSubmittingQA: boolean;
  createExpertQAQuestion: (payload: {
    title: string;
    category: ExpertQAQuestion['category'];
    content: string;
    targetExpertId?: string;
    plant?: Plant;
    images?: string[];
  }) => Promise<ExpertQAQuestion>;
  addQAFollowUp: (questionId: string, content: string) => Promise<void>;
  toggleQAHelpful: (questionId: string, answerId: string) => void;
  toggleQAResolved: (questionId: string) => void;

  // Encrypted Client Vault & Erasure Sync
  reloadEncryptedVault: () => Promise<void>;
  resetStateAfterErasure: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

let uniqueIdSeq = 0;
function generateClientUniqueId(prefix: string): string {
  uniqueIdSeq += 1;
  return `${prefix}-${Date.now()}-${uniqueIdSeq}-${Math.random().toString(36).slice(2, 6)}`;
}

const CITY_COORDS_MAP: Record<string, { lat: number; lng: number }> = {
  'Đồng Bằng Sông Cửu Long / TP.HCM': { lat: 10.8231, lng: 106.6297 },
  'Hà Nội & Miền Bắc': { lat: 21.0285, lng: 105.8542 },
  'Đà Lạt & Tây Nguyên': { lat: 11.9404, lng: 108.4583 },
  'Cần Thơ & Miền Tây': { lat: 10.0452, lng: 105.7469 },
  'Đà Nẵng & Miền Trung': { lat: 16.0544, lng: 108.2022 },
};

const DEFAULT_CROP_RECOMMENDATIONS = [
  {
    crop: 'Rau Muống & Mồng Tơi Nước',
    season: 'Mùa mưa ẩm ấm',
    growthDays: '25 - 30 ngày',
    difficulty: 'Cực kỳ dễ',
    tip: 'Chịu ẩm tốt, phát triển nhanh trong điều kiện nhiệt độ 28-32°C và mưa rải rác.'
  },
  {
    crop: 'Cà Chua Bi Chịu Nhiệt',
    season: 'Nắng ấm',
    growthDays: '65 - 75 ngày',
    difficulty: 'Trung bình',
    tip: 'Cần che bạt phần gốc tránh mưa dập hoa, thụ phấn tốt khi ban ngày có nắng nhẹ.'
  },
  {
    crop: 'Cải Kale & Xà Lách Đà Lạt',
    season: 'Mát mẻ ẩm độ cao',
    growthDays: '40 - 50 ngày',
    difficulty: 'Dễ',
    tip: 'Thích hợp với thời tiết se lạnh 18-24°C, lá giòn ngọt không bị đắng.'
  },
  {
    crop: 'Dưa Leo Gai Baby F1',
    season: 'Nắng ấm thoát nước tốt',
    growthDays: '35 - 40 ngày',
    difficulty: 'Dễ',
    tip: 'Leo giàn nhanh, cần lượng nước tưới đều đặn và giàn đỡ thông thoáng.'
  }
];

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, authReady } = useFirebaseAuth();
  const { t: i18nT, i18n } = useTranslation();

  // Theme state (persisted in localStorage + optional Firestore profile, with system dark-mode fallback)
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>(() => {
    try {
      const saved = localStorage.getItem('nongtro_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {}
    return 'system';
  });

  const [systemDark, setSystemDark] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
    } catch {
      return false;
    }
  });

  const theme: ThemeMode = themePreference === 'system' ? (systemDark ? 'dark' : 'light') : themePreference;
  const hasUserToggledThemeRef = React.useRef(false);

  // Language state (up to 5 supported languages: vi, en, zh, km, ja)
  const [language, setLanguageState] = useState<Language>(() => detectPreferredLanguage());
  const localeTag = getLocaleTag(language);
  const hasUserSelectedLanguageRef = React.useRef(false);

  // Voice Assistance Settings
  const [autoSpeak, setAutoSpeak] = useState<boolean>(() => {
    return localStorage.getItem('nongtro_autospeak') === 'true';
  });
  const [voiceSpeed, setVoiceSpeed] = useState<number>(() => {
    const saved = localStorage.getItem('nongtro_voicespeed');
    return saved ? parseFloat(saved) : 1.0;
  });

  const toggleAutoSpeak = () => {
    setAutoSpeak(prev => {
      const next = !prev;
      localStorage.setItem('nongtro_autospeak', String(next));
      return next;
    });
  };

  const handleSetVoiceSpeed = (speed: number) => {
    setVoiceSpeed(speed);
    localStorage.setItem('nongtro_voicespeed', String(speed));
  };

  // Offline detection and Simulation
  const [networkOffline, setNetworkOffline] = useState<boolean>(!navigator.onLine);
  const [isSimulatedOffline, setIsSimulatedOffline] = useState<boolean>(false);
  const isOffline = networkOffline || isSimulatedOffline;

  // Offline Cache Metadata & Bookmarks
  const [cacheMetadata, setCacheMetadata] = useState<CacheMetadata>(() => initializeOfflineCache());
  const [bookmarkedDiseases, setBookmarkedDiseases] = useState<string[]>(() => getBookmarkedDiseaseIds());

  useEffect(() => {
    const handleOnline = () => setNetworkOffline(false);
    const handleOffline = () => setNetworkOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Warm up offline image media cache in background
    precacheOfflineMedia().catch(() => {});

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const toggleSimulatedOffline = () => {
    setIsSimulatedOffline(prev => !prev);
  };

  const syncCache = () => {
    const updated = refreshOfflineCache();
    setCacheMetadata(updated);
    precacheOfflineMedia().catch(() => {});
  };

  const toggleBookmarkDisease = (id: string) => {
    const updated = toggleBookmarkUtil(id);
    setBookmarkedDiseases(updated);
  };

  // Listen to OS color-scheme changes when themePreference === 'system'
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mq.matches);
    mq.addEventListener?.('change', handleChange);
    return () => mq.removeEventListener?.('change', handleChange);
  }, []);

  useEffect(() => {
    try {
      if (themePreference === 'system') {
        localStorage.removeItem('nongtro_theme');
      } else {
        localStorage.setItem('nongtro_theme', themePreference);
      }
    } catch {}
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.style.colorScheme = 'dark';
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.style.colorScheme = 'light';
    }
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', theme === 'dark' ? '#09090b' : '#059669');
    }
  }, [theme, themePreference]);

  // Cross-tab persistence for theme and language changes
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'nongtro_theme') {
        if (e.newValue === 'light' || e.newValue === 'dark') {
          setThemePreferenceState(e.newValue);
        } else if (e.newValue === null) {
          setThemePreferenceState('system');
        }
      }
      if (e.key === 'nongtro_lang' && isSupportedLanguage(e.newValue)) {
        setLanguageState(e.newValue);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // Hydrate theme & language preferences from Firestore profile when authenticated
  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;
    getUserDisplayPreferences(user.uid)
      .then(prefs => {
        if (cancelled) return;
        if (prefs.theme && !hasUserToggledThemeRef.current) {
          setThemePreferenceState(prefs.theme);
        }
        if (prefs.language && !hasUserSelectedLanguageRef.current) {
          setLanguageState(prefs.language);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  useEffect(() => {
    if (i18n.language !== language) {
      void i18n.changeLanguage(language);
    }
    try {
      localStorage.setItem('nongtro_lang', language);
    } catch {}
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
      document.title = `${translate(language, 'appName')} — ${translate(language, 'tagline')}`;
    }
  }, [language, i18n]);

  const setLanguage = (nextLang: Language) => {
    hasUserSelectedLanguageRef.current = true;
    setLanguageState(nextLang);
    void i18n.changeLanguage(nextLang);
    try {
      localStorage.setItem('nongtro_lang', nextLang);
    } catch {}
    if (user) {
      saveUserLanguagePreference(user, nextLang).catch(() => {});
    }
  };

  const setTheme = (nextMode: ThemeMode) => {
    hasUserToggledThemeRef.current = true;
    setThemePreferenceState(nextMode);
    try {
      localStorage.setItem('nongtro_theme', nextMode);
    } catch {}
    if (user) {
      saveUserThemePreference(user, nextMode).catch(() => {});
    }
  };

  const setThemePreference = (nextPref: ThemePreference) => {
    hasUserToggledThemeRef.current = true;
    setThemePreferenceState(nextPref);
    try {
      if (nextPref === 'system') {
        localStorage.removeItem('nongtro_theme');
      } else {
        localStorage.setItem('nongtro_theme', nextPref);
      }
    } catch {}
    if (user) {
      const resolved: ThemeMode = nextPref === 'system' ? (systemDark ? 'dark' : 'light') : nextPref;
      saveUserThemePreference(user, resolved).catch(() => {});
    }
  };

  const toggleTheme = () => {
    const nextMode: ThemeMode = theme === 'light' ? 'dark' : 'light';
    setTheme(nextMode);
  };

  const t = (key: TranslationKey | (string & {}), vars?: Record<string, string | number>): string => {
    return (vars ? i18nT(key as string, vars) : i18nT(key as string)) || translate(language, key, vars);
  };

  // Plants state
  const [plants, setPlants] = useState<Plant[]>(() => {
    try {
      const saved = localStorage.getItem('nongtro_plants');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return INITIAL_PLANTS;
  });

  const hasHydratedPlantsFromIdb = React.useRef(false);

  // Hydrate plants from IndexedDB localPlants store on mount so larger gardens & offline edits survive reloads
  useEffect(() => {
    let active = true;
    void getLocalPlantsSnapshot().then(records => {
      if (!active || hasHydratedPlantsFromIdb.current) return;
      hasHydratedPlantsFromIdb.current = true;
      if (records.length > 0) {
        const cleanPlants: Plant[] = records.map(({ updatedAtMs: _u, pendingCloudSync: _p, ...plant }) => plant);
        setPlants(cleanPlants);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('nongtro_plants', JSON.stringify(plants));
    } catch (e) {
      console.error(e);
    }
    void saveLocalPlantsSnapshot(plants);
  }, [plants]);

  const addPlant = (newPlantData: Omit<Plant, 'id' | 'createdAt' | 'careLogs' | 'growthHistory'> & { growthHistory?: GrowthEntry[] }): Plant => {
    const nowIso = new Date().toISOString();
    const plantId = generateClientUniqueId('plant');
    const newPlant: Plant = {
      ...newPlantData,
      id: plantId,
      createdAt: nowIso,
      careLogs: [
        {
          id: generateClientUniqueId('cl'),
          plantId,
          date: nowIso,
          type: 'water',
          notes: t('ctxDefaultFirstWater')
        }
      ],
      growthHistory: newPlantData.growthHistory || [
        {
          id: generateClientUniqueId('g'),
          plantId,
          date: nowIso,
          heightCm: 15,
          leafCount: 6,
          healthScore: newPlantData.healthScore || 90,
          notes: t('ctxDefaultInitGrowth')
        }
      ]
    };
    setPlants(prev => [newPlant, ...prev]);
    void enqueueOfflinePlantSync({
      plantId: newPlant.id,
      action: 'create',
      plantName: newPlant.name,
      species: newPlant.scientificName,
      location: newPlant.location || t('ctxDefaultLocationGarden'),
      sunlight: newPlant.sunlight || 'partial_sun',
      wateringFrequencyDays: newPlant.wateringFrequencyDays,
      fertilizingFrequencyDays: 14,
      soilMoisturePercent: newPlant.soilMoisturePercent ?? 65,
      notes: newPlant.notes || t('ctxDefaultInitGardenPlant'),
      occurredAtIso: nowIso,
    });
    return newPlant;
  };

  const updatePlant = (updated: Plant) => {
    setPlants(prev => prev.map(p => (p.id === updated.id ? updated : p)));
  };

  const applyPlantCareSchedule = (
    plantId: string,
    schedulePatch: {
      wateringFrequencyDays: number;
      fertilizingFrequencyDays?: number;
      recommendedWaterAmount?: string;
      recommendedFertilizer?: string;
      minMoistureThreshold?: number;
      maxMoistureThreshold?: number;
      notes?: string;
    }
  ) => {
    const nowIso = new Date().toISOString();
    let updatedTarget: Plant | undefined;
    setPlants(prev =>
      prev.map(p => {
        if (p.id !== plantId) return p;
        const nextPlant: Plant = {
          ...p,
          wateringFrequencyDays: Math.max(1, Math.round(schedulePatch.wateringFrequencyDays || p.wateringFrequencyDays)),
          fertilizingFrequencyDays:
            schedulePatch.fertilizingFrequencyDays !== undefined
              ? Math.max(1, Math.round(schedulePatch.fertilizingFrequencyDays))
              : p.fertilizingFrequencyDays,
          recommendedWaterAmount: schedulePatch.recommendedWaterAmount || p.recommendedWaterAmount,
          recommendedFertilizer: schedulePatch.recommendedFertilizer || p.recommendedFertilizer,
          minMoistureThreshold:
            schedulePatch.minMoistureThreshold !== undefined
              ? Math.max(10, Math.min(80, Math.round(schedulePatch.minMoistureThreshold)))
              : p.minMoistureThreshold,
          maxMoistureThreshold:
            schedulePatch.maxMoistureThreshold !== undefined
              ? Math.max(40, Math.min(95, Math.round(schedulePatch.maxMoistureThreshold)))
              : p.maxMoistureThreshold,
          aiScheduleUpdatedAt: nowIso,
          notes: schedulePatch.notes || p.notes,
        };
        updatedTarget = nextPlant;
        return nextPlant;
      })
    );
    if (isOffline && updatedTarget) {
      void enqueueOfflinePlantSync({
        plantId,
        action: 'update',
        plantName: updatedTarget.name,
        species: updatedTarget.scientificName,
        location: updatedTarget.location || t('ctxDefaultLocationGarden'),
        sunlight: updatedTarget.sunlight || 'partial_sun',
        wateringFrequencyDays: updatedTarget.wateringFrequencyDays,
        fertilizingFrequencyDays: updatedTarget.fertilizingFrequencyDays || 14,
        soilMoisturePercent: updatedTarget.soilMoisturePercent ?? 60,
        notes: t('ctxGeminiScheduleNote', {
          waterDays: updatedTarget.wateringFrequencyDays,
          fertDays: updatedTarget.fertilizingFrequencyDays || 14,
        }),
        occurredAtIso: nowIso,
      });
    }
  };

  const deletePlant = (id: string) => {
    setPlants(prev => prev.filter(p => p.id !== id));
  };

  const upsertTodayMoisture = (
    history: Plant['soilMoistureHistory'],
    moisturePercent: number,
    isoTimestamp: string
  ) => {
    const dayKey = isoTimestamp.slice(0, 10);
    const existing = Array.isArray(history) ? history : [];
    const next = existing.filter(entry => entry.date !== dayKey);
    next.push({ date: dayKey, moisturePercent: Math.round(Math.max(0, Math.min(100, moisturePercent))) });
    return next.slice(-14);
  };

  const waterPlant = (id: string, notes?: string) => {
    const now = new Date().toISOString();
    let targetPlant: Plant | undefined;
    let nextMoistureSnapshot = 75;
    setPlants(prev =>
      prev.map(p => {
        if (p.id !== id) return p;
        const nextMoisture = Math.min(85, Math.max(70, p.maxMoistureThreshold || 75));
        nextMoistureSnapshot = nextMoisture;
        const newLog: CareLog = {
          id: generateClientUniqueId('cl'),
          plantId: id,
          date: now,
          type: 'water',
          amount: p.recommendedWaterAmount || '500ml',
          notes: notes || t('ctxWaterRootDefault')
        };
        const updatedPlant: Plant = {
          ...p,
          lastWatered: now,
          soilMoisturePercent: nextMoisture,
          soilMoistureHistory: upsertTodayMoisture(p.soilMoistureHistory, nextMoisture, now),
          healthScore: Math.min(100, (p.healthScore || 85) + 2),
          careLogs: [newLog, ...(p.careLogs || [])]
        };
        targetPlant = updatedPlant;
        return updatedPlant;
      })
    );
    setDismissedAlerts(prev => ({
      ...prev,
      irrigationIds: prev.irrigationIds.filter(item => item !== `irr-alert-${id}`),
    }));
    if (isOffline && targetPlant) {
      void enqueueOfflinePlantSync({
        plantId: id,
        action: 'water',
        plantName: targetPlant.name,
        species: targetPlant.scientificName,
        location: targetPlant.location || t('ctxDefaultLocationGarden'),
        sunlight: targetPlant.sunlight || 'partial_sun',
        wateringFrequencyDays: targetPlant.wateringFrequencyDays,
        fertilizingFrequencyDays: 14,
        soilMoisturePercent: nextMoistureSnapshot,
        notes:
          notes ||
          t('ctxOfflineWateredNote', {
            amount: targetPlant.recommendedWaterAmount || '500ml',
            name: targetPlant.name,
          }),
        occurredAtIso: now,
      });
    }
  };

  const updateSoilMoisture = (plantId: string, moisturePercent: number) => {
    const clamped = Math.max(0, Math.min(100, moisturePercent));
    const now = new Date().toISOString();
    let targetPlant: Plant | undefined;
    setPlants(prev =>
      prev.map(p => {
        if (p.id !== plantId) return p;
        const updatedPlant: Plant = {
          ...p,
          soilMoisturePercent: clamped,
          soilMoistureHistory: upsertTodayMoisture(p.soilMoistureHistory, clamped, now)
        };
        targetPlant = updatedPlant;
        return updatedPlant;
      })
    );
    setDismissedAlerts(prev => ({
      ...prev,
      irrigationIds: prev.irrigationIds.filter(item => item !== `irr-alert-${plantId}`),
    }));
    if (isOffline && targetPlant) {
      void enqueueOfflinePlantSync({
        plantId,
        action: 'moisture',
        plantName: targetPlant.name,
        species: targetPlant.scientificName,
        location: targetPlant.location || t('ctxDefaultLocationGarden'),
        sunlight: targetPlant.sunlight || 'partial_sun',
        wateringFrequencyDays: targetPlant.wateringFrequencyDays,
        fertilizingFrequencyDays: 14,
        soilMoisturePercent: clamped,
        notes: t('ctxOfflineMoistureNote', { pct: clamped, name: targetPlant.name }),
        occurredAtIso: now,
      });
    }
  };

  const fertilizePlant = (id: string, notes?: string) => {
    const now = new Date().toISOString();
    let targetPlant: Plant | undefined;
    setPlants(prev =>
      prev.map(p => {
        if (p.id !== id) return p;
        const newLog: CareLog = {
          id: generateClientUniqueId('cl'),
          plantId: id,
          date: now,
          type: 'fertilize',
          notes: notes || t('ctxFertilizeDefault')
        };
        const updatedPlant: Plant = {
          ...p,
          lastFertilized: now,
          healthScore: Math.min(100, (p.healthScore || 85) + 4),
          careLogs: [newLog, ...(p.careLogs || [])]
        };
        targetPlant = updatedPlant;
        return updatedPlant;
      })
    );
    if (isOffline && targetPlant) {
      void enqueueOfflinePlantSync({
        plantId: id,
        action: 'fertilize',
        plantName: targetPlant.name,
        species: targetPlant.scientificName,
        location: targetPlant.location || t('ctxDefaultLocationGarden'),
        sunlight: targetPlant.sunlight || 'partial_sun',
        wateringFrequencyDays: targetPlant.wateringFrequencyDays,
        fertilizingFrequencyDays: 14,
        soilMoisturePercent: targetPlant.soilMoisturePercent ?? 60,
        notes: notes || t('ctxOfflineFertilizeNote', { name: targetPlant.name }),
        occurredAtIso: now,
      });
    }
  };

  const addGrowthEntry = (plantId: string, entry: Omit<GrowthEntry, 'id' | 'plantId'>) => {
    setPlants(prev =>
      prev.map(p => {
        if (p.id !== plantId) return p;
        const newEntry: GrowthEntry = {
          ...entry,
          id: generateClientUniqueId('g'),
          plantId
        };
        return {
          ...p,
          healthScore: entry.healthScore,
          growthHistory: [...(p.growthHistory || []), newEntry]
        };
      })
    );
  };

  const addCareLog = (plantId: string, log: Omit<CareLog, 'id' | 'plantId'>) => {
    setPlants(prev =>
      prev.map(p => {
        if (p.id !== plantId) return p;
        const newLog: CareLog = {
          ...log,
          id: generateClientUniqueId('cl'),
          plantId
        };
        return {
          ...p,
          careLogs: [newLog, ...(p.careLogs || [])]
        };
      })
    );
  };

  // Community Posts
  const [posts, setPosts] = useState<CommunityPost[]>(() => {
    try {
      const saved = localStorage.getItem('nongtro_posts');
      if (saved) {
        const parsed = JSON.parse(saved) as CommunityPost[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          const existingIds = new Set(parsed.map(p => p.id));
          const newDefaults = INITIAL_POSTS.filter(
            p => !existingIds.has(p.id) && p.category === 'produce_trade'
          );
          return newDefaults.length > 0 ? [...newDefaults, ...parsed] : parsed;
        }
      }
    } catch (e) {
      console.error(e);
    }
    return INITIAL_POSTS;
  });

  useEffect(() => {
    localStorage.setItem('nongtro_posts', JSON.stringify(posts));
  }, [posts]);

  const addPost = (newPostData: Omit<CommunityPost, 'id' | 'createdAt' | 'likes' | 'comments'>) => {
    const newPost: CommunityPost = {
      ...newPostData,
      id: `post-${Date.now()}`,
      createdAt: t('justNow'),
      createdAtMs: Date.now(),
      likes: 1,
      sharesCount: 0,
      isLiked: true,
      comments: []
    };
    setPosts(prev => [newPost, ...prev]);
  };

  const likePost = (id: string) => {
    setPosts(prev =>
      prev.map(p => {
        if (p.id !== id) return p;
        const isLiked = !p.isLiked;
        return {
          ...p,
          isLiked,
          likes: isLiked ? p.likes + 1 : Math.max(0, p.likes - 1)
        };
      })
    );
  };

  const sharePost = (id: string) => {
    setPosts(prev =>
      prev.map(p => (p.id === id ? { ...p, sharesCount: (p.sharesCount || 0) + 1 } : p))
    );
  };

  const updatePostTradeStatus = (postId: string, status: 'open' | 'reserved' | 'sold') => {
    setPosts(prev =>
      prev.map(p => {
        if (p.id !== postId || !p.tradeDetails) return p;
        return {
          ...p,
          tradeDetails: {
            ...p.tradeDetails,
            tradeStatus: status
          }
        };
      })
    );
  };

  const togglePostSolved = (id: string) => {
    setPosts(prev =>
      prev.map(p => {
        if (p.id !== id) return p;
        return {
          ...p,
          isSolved: !p.isSolved
        };
      })
    );
  };

  const claimPostSeed = (postId: string): boolean => {
    let success = false;
    setPosts(prev =>
      prev.map(p => {
        if (p.id !== postId || !p.seedDetails) return p;
        if (p.seedDetails.claimedCount >= p.seedDetails.maxClaims) return p;
        success = true;
        return {
          ...p,
          seedDetails: {
            ...p.seedDetails,
            claimedCount: p.seedDetails.claimedCount + 1
          }
        };
      })
    );
    return success;
  };

  const addComment = (
    postId: string,
    content: string,
    authorName: string = t('ctxCommentSelf'),
    options?: { isExpert?: boolean; isHelpfulSolution?: boolean; images?: string[] }
  ) => {
    setPosts(prev =>
      prev.map(p => {
        if (p.id !== postId) return p;
        const newC = {
          id: `c-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          author: authorName,
          avatar: '',
          content,
          createdAt: t('justNow'),
          isExpert: options?.isExpert || false,
          isHelpfulSolution: options?.isHelpfulSolution || false,
          likes: 0,
          isLiked: false,
          images: options?.images || []
        };
        return {
          ...p,
          comments: [...p.comments, newC]
        };
      })
    );
  };

  // User Social Profile & Direct Produce Trade Inquiries (local fallback + Firestore sync)
  const [userSocialProfile, setUserSocialProfile] = useState<UserSocialProfile>(() => {
    try {
      const saved = localStorage.getItem('nongtro_social_profile');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return {
      role: 'farmer',
      regionLabel: 'TP. Hồ Chí Minh',
      bio: '',
      specialtyCrops: [translate(language, 'ctxDefaultSpecialtyVeg'), translate(language, 'ctxDefaultSpecialtyFruit')],
      socialChannels: {},
      autoCrossPost: true
    };
  });

  useEffect(() => {
    localStorage.setItem('nongtro_social_profile', JSON.stringify(userSocialProfile));
  }, [userSocialProfile]);

  const updateUserSocialProfile = (profile: UserSocialProfile) => {
    setUserSocialProfile(profile);
  };

  const [localTradeInquiries, setLocalTradeInquiries] = useState<ForumTradeInquiry[]>(() => {
    try {
      const saved = localStorage.getItem('nongtro_trade_inquiries');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  useEffect(() => {
    localStorage.setItem('nongtro_trade_inquiries', JSON.stringify(localTradeInquiries));
  }, [localTradeInquiries]);

  const addLocalTradeInquiry = (
    inquiryData: Omit<ForumTradeInquiry, 'id' | 'createdAt' | 'status'>
  ): ForumTradeInquiry => {
    const item: ForumTradeInquiry = {
      ...inquiryData,
      id: `inq-${Date.now()}`,
      status: 'pending',
      createdAt: new Date().toLocaleString(),
      createdAtMs: Date.now()
    };
    setLocalTradeInquiries(prev => [item, ...prev]);
    return item;
  };

  const updateLocalTradeInquiryStatus = (
    inquiryId: string,
    status: ForumTradeInquiry['status']
  ) => {
    setLocalTradeInquiries(prev =>
      prev.map(item => (item.id === inquiryId ? { ...item, status } : item))
    );
  };

  const toggleCommentSolution = (postId: string, commentId: string) => {
    setPosts(prev =>
      prev.map(p => {
        if (p.id !== postId) return p;
        const updatedComments = p.comments.map(c => {
          if (c.id === commentId) {
            return { ...c, isHelpfulSolution: !c.isHelpfulSolution };
          }
          return c;
        });
        const hasSolvedComment = updatedComments.some(c => c.isHelpfulSolution);
        return {
          ...p,
          isSolved: hasSolvedComment,
          comments: updatedComments
        };
      })
    );
  };

  const likeComment = (postId: string, commentId: string) => {
    setPosts(prev =>
      prev.map(p => {
        if (p.id !== postId) return p;
        return {
          ...p,
          comments: p.comments.map(c => {
            if (c.id !== commentId) return c;
            const isLiked = !c.isLiked;
            return {
              ...c,
              isLiked,
              likes: isLiked ? (c.likes || 0) + 1 : Math.max(0, (c.likes || 0) - 1)
            };
          })
        };
      })
    );
  };

  // Seed Items
  const [seedItems, setSeedItems] = useState<SeedExchangeItem[]>(() => {
    try {
      const saved = localStorage.getItem('nongtro_seeds');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return SEED_EXCHANGE_ITEMS;
  });

  useEffect(() => {
    localStorage.setItem('nongtro_seeds', JSON.stringify(seedItems));
  }, [seedItems]);

  const addSeedItem = (itemData: Omit<SeedExchangeItem, 'id' | 'status' | 'dateListed'>) => {
    const newItem: SeedExchangeItem = {
      ...itemData,
      id: `seed-${Date.now()}`,
      status: 'available',
      dateListed: t('ctxPostJustListed')
    };
    setSeedItems(prev => [newItem, ...prev]);
  };

  const claimSeedItem = (id: string) => {
    setSeedItems(prev =>
      prev.map(s => (s.id === id ? { ...s, status: 'claimed' } : s))
    );
  };

  // Market & Cart & E-Commerce
  const [marketItems, setMarketItems] = useState<MarketItem[]>(() => {
    try {
      const saved = localStorage.getItem('nongtro_market_items');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return MARKET_ITEMS;
  });

  useEffect(() => {
    localStorage.setItem('nongtro_market_items', JSON.stringify(marketItems));
  }, [marketItems]);

  const addMarketItem = (newItemData: Omit<MarketItem, 'id' | 'rating' | 'reviewsCount' | 'soldCount'>) => {
    const newItem: MarketItem = {
      ...newItemData,
      id: `prod-${Date.now()}`,
      rating: 5.0,
      reviewsCount: 0,
      soldCount: 0,
      reviews: []
    };
    setMarketItems(prev => [newItem, ...prev]);
  };

  const [cart, setCart] = useState<{ item: MarketItem; quantity: number }[]>(() => {
    try {
      const saved = localStorage.getItem('nongtro_cart');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  useEffect(() => {
    localStorage.setItem('nongtro_cart', JSON.stringify(cart));
  }, [cart]);

  const addToCart = (item: MarketItem, quantity: number = 1) => {
    setCart(prev => {
      const existing = prev.find(c => c.item.id === item.id);
      if (existing) {
        return prev.map(c => (c.item.id === item.id ? { ...c, quantity: c.quantity + quantity } : c));
      }
      return [...prev, { item, quantity }];
    });
  };

  const updateCartQuantity = (itemId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(itemId);
      return;
    }
    setCart(prev => prev.map(c => (c.item.id === itemId ? { ...c, quantity } : c)));
  };

  const removeFromCart = (itemId: string) => {
    setCart(prev => prev.filter(c => c.item.id !== itemId));
  };

  const clearCart = () => setCart([]);

  // Market Orders state (AES-256-GCM encrypted in client vault)
  const vaultHydratedRef = React.useRef<boolean>(false);

  const [marketOrders, setMarketOrders] = useState<MarketOrder[]>(() => {
    try {
      const saved = localStorage.getItem('nongtro_orders');
      if (saved && !isEncryptedEnvelope(saved)) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return INITIAL_ORDERS;
  });

  useEffect(() => {
    if (!vaultHydratedRef.current || getVaultStatusSnapshot().pinLocked) return;
    writeVaultJson('nongtro_orders', marketOrders)
      .then(ok => {
        if (ok) window.dispatchEvent(new Event('nongtro-vault-updated'));
      })
      .catch(() => {});
  }, [marketOrders]);

  const placeMarketOrder = (orderData: Omit<MarketOrder, 'id' | 'createdAt' | 'trackingCode' | 'escrowProtectionCode'>): MarketOrder => {
    const prefix = orderData.shippingCarrier.toUpperCase();
    const randomId = Math.floor(1000 + Math.random() * 9000);
    const dateStr = new Date().toLocaleDateString(localeTag, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    const newOrder: MarketOrder = {
      ...orderData,
      id: `ORD-${new Date().getFullYear()}-${randomId}`,
      createdAt: dateStr,
      trackingCode: `${prefix}-VN-${Math.floor(10000000 + Math.random() * 90000000)}`,
      escrowProtectionCode: `ESCROW-${randomId}-SAFE`
    };

    setMarketOrders(prev => [newOrder, ...prev]);
    clearCart();
    return newOrder;
  };

  const updateOrderStatus = (orderId: string, status: MarketOrder['orderStatus']) => {
    setMarketOrders(prev =>
      prev.map(ord => (ord.id === orderId ? { ...ord, orderStatus: status } : ord))
    );
  };

  const addProductReview = (itemId: string, review: Omit<ProductReview, 'id' | 'date'>) => {
    const newRev: ProductReview = {
      ...review,
      id: `rev-${Date.now()}`,
      date: new Date().toLocaleDateString(localeTag)
    };

    setMarketItems(prev =>
      prev.map(item => {
        if (item.id !== itemId) return item;
        const currentReviews = item.reviews || [];
        const updatedReviews = [newRev, ...currentReviews];
        const totalStars = updatedReviews.reduce((sum, r) => sum + r.rating, 0);
        const avgRating = parseFloat((totalStars / updatedReviews.length).toFixed(1));
        return {
          ...item,
          reviews: updatedReviews,
          reviewsCount: updatedReviews.length,
          rating: avgRating
        };
      })
    );
  };

  // Farm Transactions & Financials (AES-256-GCM encrypted in client vault)
  const [transactions, setTransactions] = useState<FarmTransaction[]>(() => {
    try {
      const saved = localStorage.getItem('nongtro_txs');
      if (saved && !isEncryptedEnvelope(saved)) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return INITIAL_TRANSACTIONS;
  });

  useEffect(() => {
    if (!vaultHydratedRef.current || getVaultStatusSnapshot().pinLocked) return;
    writeVaultJson('nongtro_txs', transactions)
      .then(ok => {
        if (ok) window.dispatchEvent(new Event('nongtro-vault-updated'));
      })
      .catch(() => {});
  }, [transactions]);

  const addTransaction = (tx: Omit<FarmTransaction, 'id'>) => {
    const newTx: FarmTransaction = {
      ...tx,
      id: `tx-${Date.now()}`
    };
    setTransactions(prev => [newTx, ...prev]);
  };

  const deleteTransaction = (id: string) => {
    setTransactions(prev => prev.filter(t => t.id !== id));
  };

  const DEFAULT_FARM_LOCATION = {
    name: 'Vườn Nhà Xanh - Khu Vực Canh Tác Hóc Môn',
    address: 'Khu Vực Canh Tác Mẫu, Huyện Hóc Môn, TP. Hồ Chí Minh',
    lat: 10.8872,
    lng: 106.5921
  };

  // Farm Location (AES-256-GCM encrypted in client vault; defined before weather so live weather uses coordinates)
  const [farmLocation, setFarmLocation] = useState(() => {
    try {
      const saved = localStorage.getItem('nongtro_loc');
      if (saved && !isEncryptedEnvelope(saved)) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return DEFAULT_FARM_LOCATION;
  });

  useEffect(() => {
    if (!vaultHydratedRef.current || getVaultStatusSnapshot().pinLocked) return;
    writeVaultJson('nongtro_loc', farmLocation)
      .then(ok => {
        if (ok) window.dispatchEvent(new Event('nongtro-vault-updated'));
      })
      .catch(() => {});
  }, [farmLocation]);

  const reloadEncryptedVault = React.useCallback(async () => {
    try {
      const [ordersRes, txsRes, locRes] = await Promise.all([
        readVaultJson<MarketOrder[]>('nongtro_orders', INITIAL_ORDERS),
        readVaultJson<FarmTransaction[]>('nongtro_txs', INITIAL_TRANSACTIONS),
        readVaultJson<typeof DEFAULT_FARM_LOCATION>('nongtro_loc', DEFAULT_FARM_LOCATION)
      ]);

      if (!ordersRes.locked) {
        setMarketOrders(ordersRes.value);
        if (ordersRes.wasLegacyPlaintext || !ordersRes.wasEncrypted) {
          await writeVaultJson('nongtro_orders', ordersRes.value);
        }
      }
      if (!txsRes.locked) {
        setTransactions(txsRes.value);
        if (txsRes.wasLegacyPlaintext || !txsRes.wasEncrypted) {
          await writeVaultJson('nongtro_txs', txsRes.value);
        }
      }
      if (!locRes.locked) {
        setFarmLocation(locRes.value);
        if (locRes.wasLegacyPlaintext || !locRes.wasEncrypted) {
          await writeVaultJson('nongtro_loc', locRes.value);
        }
      }
    } catch (err) {
      console.warn('Vault hydration warning:', err);
    } finally {
      vaultHydratedRef.current = true;
      window.dispatchEvent(new Event('nongtro-vault-updated'));
    }
  }, []);

  useEffect(() => {
    reloadEncryptedVault();
  }, [reloadEncryptedVault]);

  const resetStateAfterErasure = React.useCallback(() => {
    vaultHydratedRef.current = false;
    setPlants(INITIAL_PLANTS);
    setPosts(INITIAL_POSTS);
    setSeedItems(SEED_EXCHANGE_ITEMS);
    setCart([]);
    setMarketOrders([]);
    setTransactions([]);
    setFarmLocation(DEFAULT_FARM_LOCATION);
    setExpertThreads(INITIAL_EXPERT_THREADS);
    setExpertQAQuestions(INITIAL_EXPERT_QA);
    window.dispatchEvent(new Event('nongtro-vault-updated'));
  }, []);

  const DEFAULT_FARMS: FarmProfile[] = React.useMemo(
    () => [
      {
        id: 'farm-hocmon',
        name: 'Vườn Nhà Xanh · Hóc Môn',
        region: 'TP. Hồ Chí Minh / ĐBSCL',
        address: 'Huyện Hóc Môn, TP. Hồ Chí Minh',
        lat: 10.8872,
        lng: 106.5921,
        areaLabel: '250 m²',
        farmType: 'home',
        weatherCityKey: 'Đồng Bằng Sông Cửu Long / TP.HCM',
      },
      {
        id: 'farm-dalat',
        name: 'Nhà Kính Đà Lạt · Lâm Đồng',
        region: 'Đà Lạt & Tây Nguyên',
        address: 'Phường 8, TP. Đà Lạt, Lâm Đồng',
        lat: 11.9404,
        lng: 108.4583,
        areaLabel: '1.8 ha',
        farmType: 'enterprise',
        weatherCityKey: 'Đà Lạt & Tây Nguyên',
      },
      {
        id: 'farm-cantho',
        name: 'Trang Trại Sông Hậu · Cần Thơ',
        region: 'Cần Thơ & Miền Tây',
        address: 'Huyện Phong Điền, TP. Cần Thơ',
        lat: 10.0452,
        lng: 105.7469,
        areaLabel: '0.8 ha',
        farmType: 'farm',
        weatherCityKey: 'Cần Thơ & Miền Tây',
      },
      {
        id: 'farm-hanoi',
        name: 'Vườn Sinh Thái Hồng Hà · Hà Nội',
        region: 'Hà Nội & Miền Bắc',
        address: 'Gia Lâm, TP. Hà Nội',
        lat: 21.0285,
        lng: 105.8542,
        areaLabel: '600 m²',
        farmType: 'farm',
        weatherCityKey: 'Hà Nội & Miền Bắc',
      },
    ],
    []
  );

  const [customFarms, setCustomFarms] = useState<FarmProfile[]>(() => {
    try {
      const saved = localStorage.getItem('nongtro_custom_farms_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const farms = React.useMemo(() => [...DEFAULT_FARMS, ...customFarms], [DEFAULT_FARMS, customFarms]);

  const [activeFarmId, setActiveFarmId] = useState<string>(() => {
    try {
      return localStorage.getItem('nongtro_active_farm_id_v1') || 'farm-hocmon';
    } catch {
      return 'farm-hocmon';
    }
  });

  const activeFarm = React.useMemo(
    () => farms.find(f => f.id === activeFarmId) || farms[0],
    [farms, activeFarmId]
  );

  useEffect(() => {
    try {
      localStorage.setItem('nongtro_custom_farms_v1', JSON.stringify(customFarms));
    } catch {}
  }, [customFarms]);

  useEffect(() => {
    try {
      localStorage.setItem('nongtro_active_farm_id_v1', activeFarmId);
    } catch {}
  }, [activeFarmId]);

  const selectFarm = (farmId: string) => {
    const target = farms.find(f => f.id === farmId);
    if (!target) return;
    setActiveFarmId(target.id);
    setFarmLocation({
      name: target.name,
      address: target.address,
      lat: target.lat,
      lng: target.lng,
    });
    setWeatherCity(target.weatherCityKey);
  };

  const addCustomFarm = (input: {
    name: string;
    region: string;
    areaLabel: string;
    farmType: FarmProfile['farmType'];
    weatherCityKey: string;
  }): FarmProfile => {
    const coords = CITY_COORDS_MAP[input.weatherCityKey] || { lat: 10.8231, lng: 106.6297 };
    const created: FarmProfile = {
      id: `farm-custom-${Date.now()}`,
      name: input.name.trim(),
      region: input.region.trim() || input.weatherCityKey,
      address: input.region.trim() || input.weatherCityKey,
      lat: coords.lat,
      lng: coords.lng,
      areaLabel: input.areaLabel.trim() || '500 m²',
      farmType: input.farmType,
      weatherCityKey: input.weatherCityKey,
      isCustom: true,
    };
    setCustomFarms(prev => [...prev, created]);
    setActiveFarmId(created.id);
    setFarmLocation({
      name: created.name,
      address: created.address,
      lat: created.lat,
      lng: created.lng,
    });
    setWeatherCity(created.weatherCityKey);
    return created;
  };

  // Real-time Weather & Extreme Hazard Monitoring
  const [weather, setWeather] = useState<WeatherCondition>(CURRENT_WEATHER);
  const [rawWeatherAlerts, setWeatherAlerts] = useState<WeatherAlert[]>(WEATHER_ALERTS);
  const [dismissedAlerts, setDismissedAlerts] = useState<{
    weatherIds: string[];
    irrigationIds: string[];
    pestIds: string[];
  }>(() => {
    try {
      const saved = sessionStorage.getItem('nongtro_dismissed_urgent_alerts_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          weatherIds: Array.isArray(parsed.weatherIds) ? parsed.weatherIds : [],
          irrigationIds: Array.isArray(parsed.irrigationIds) ? parsed.irrigationIds : [],
          pestIds: Array.isArray(parsed.pestIds) ? parsed.pestIds : [],
        };
      }
    } catch {}
    return { weatherIds: [], irrigationIds: [], pestIds: [] };
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('nongtro_dismissed_urgent_alerts_v1', JSON.stringify(dismissedAlerts));
    } catch {}
  }, [dismissedAlerts]);

  const weatherAlerts = React.useMemo(
    () => rawWeatherAlerts.filter(a => !dismissedAlerts.weatherIds.includes(a.id)),
    [rawWeatherAlerts, dismissedAlerts.weatherIds]
  );
  const [liveCropRecommendations, setLiveCropRecommendations] = useState(DEFAULT_CROP_RECOMMENDATIONS);
  const [isWeatherLoading, setIsWeatherLoading] = useState<boolean>(false);
  const [lastWeatherSyncAt, setLastWeatherSyncAt] = useState<string | null>(null);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [activeWeatherPreset, setActiveWeatherPreset] = useState<'live' | 'storm' | 'heatwave' | 'frost'>('live');
  const [weatherPushEnabledState, setWeatherPushEnabledState] = useState<boolean>(() => checkWeatherPushEnabled());
  const [weatherAlertThresholds, setWeatherAlertThresholds] = useState<WeatherAlertThresholds>(() => {
    try {
      const saved = localStorage.getItem('nongtro_weather_thresholds');
      if (saved) return sanitizeWeatherThresholds(JSON.parse(saved));
    } catch {}
    return DEFAULT_WEATHER_THRESHOLDS;
  });

  // Persist thresholds locally
  useEffect(() => {
    try {
      localStorage.setItem('nongtro_weather_thresholds', JSON.stringify(weatherAlertThresholds));
    } catch {}
  }, [weatherAlertThresholds]);

  // Maintain rolling local weather history ring buffer for adaptive care scheduling
  useEffect(() => {
    recordWeatherSnapshot(weather);
  }, [weather.city, weather.temp, weather.humidity, weather.rainfallMm, weather.windSpeedKmH, weather.uvIndex, weather.condition]);

  // Sync weather preferences with Firebase Firestore when authenticated
  useEffect(() => {
    if (!authReady || !user) return;
    const unsub = subscribeWeatherPreferences(
      user.uid,
      pref => {
        if (!pref) return;
        setWeatherAlertThresholds({
          heatThresholdC: pref.heatThresholdC,
          rainThresholdMm: pref.rainThresholdMm,
          windThresholdKmH: pref.windThresholdKmH,
          coldThresholdC: pref.coldThresholdC,
        });
        setWeatherPushEnabledState(pref.autoPushEnabled);
        setWeatherPushEnabled(pref.autoPushEnabled);
      },
      err => {
        console.warn('Weather preferences Firestore sync warning:', err.message);
      }
    );
    return () => unsub();
  }, [authReady, user]);

  const refreshLiveWeather = async (coords?: { lat: number; lng: number; city?: string }) => {
    const targetCity = coords?.city || weather.city;
    const mappedCoords = CITY_COORDS_MAP[targetCity];
    const targetLat = coords?.lat ?? mappedCoords?.lat ?? farmLocation.lat ?? 10.8872;
    const targetLng = coords?.lng ?? mappedCoords?.lng ?? farmLocation.lng ?? 106.5921;

    if (isOffline) {
      setWeatherError(t('ctxWeatherOfflineCached'));
      return;
    }

    setIsWeatherLoading(true);
    setWeatherError(null);
    setActiveWeatherPreset('live');

    try {
      const response = await fetch('/api/weather/live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lat: targetLat,
          lng: targetLng,
          city: targetCity,
          thresholds: weatherAlertThresholds,
          plants: plants.map(p => ({ id: p.id, name: p.name, category: p.category })),
        }),
      });
      if (!response.ok) throw new Error(t('ctxWeatherFetchFailed'));
      const data = await response.json();
      if (data?.weather) {
        setWeather(data.weather);
      }
      if (Array.isArray(data?.alerts)) {
        setWeatherAlerts(data.alerts);
      }
      if (Array.isArray(data?.recommendedCrops) && data.recommendedCrops.length > 0) {
        setLiveCropRecommendations(data.recommendedCrops);
      }
      setLastWeatherSyncAt(data?.syncedAt || new Date().toISOString());
    } catch (err: any) {
      setWeatherError(err?.message || t('ctxWeatherConnectFailed'));
    } finally {
      setIsWeatherLoading(false);
    }
  };

  // Auto-sync live weather on startup and every 10 minutes
  useEffect(() => {
    if (isOffline || activeWeatherPreset !== 'live') return;
    refreshLiveWeather();
    const interval = window.setInterval(() => {
      refreshLiveWeather();
    }, 10 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [isOffline, weather.city, weatherAlertThresholds.heatThresholdC, weatherAlertThresholds.rainThresholdMm, weatherAlertThresholds.windThresholdKmH, weatherAlertThresholds.coldThresholdC]);

  const setWeatherCity = (city: string) => {
    const coords = CITY_COORDS_MAP[city] || { lat: farmLocation.lat, lng: farmLocation.lng };
    setWeather(prev => ({ ...prev, city, lat: coords.lat, lng: coords.lng }));
    setActiveWeatherPreset('live');
    if (user) {
      saveWeatherPreferences(user, {
        autoPushEnabled: weatherPushEnabledState,
        ...weatherAlertThresholds,
        city,
        lat: coords.lat,
        lng: coords.lng,
      }).catch(() => {});
    }
  };

  const updateWeatherAlertThresholds = async (next: Partial<WeatherAlertThresholds>) => {
    const merged = sanitizeWeatherThresholds({ ...weatherAlertThresholds, ...next });
    setWeatherAlertThresholds(merged);
    if (user) {
      await saveWeatherPreferences(user, {
        autoPushEnabled: weatherPushEnabledState,
        ...merged,
        city: weather.city,
        lat: weather.lat ?? farmLocation.lat,
        lng: weather.lng ?? farmLocation.lng,
      });
    }
  };

  const toggleWeatherPushEnabled = async () => {
    const next = !weatherPushEnabledState;
    setWeatherPushEnabledState(next);
    setWeatherPushEnabled(next);
    if (next) {
      await requestPushPermission();
    }
    if (user) {
      await saveWeatherPreferences(user, {
        autoPushEnabled: next,
        ...weatherAlertThresholds,
        city: weather.city,
        lat: weather.lat ?? farmLocation.lat,
        lng: weather.lng ?? farmLocation.lng,
      });
    }
  };

  const triggerExtremeWeatherPushCheck = async (manual: boolean = false): Promise<boolean> => {
    const sent = await sendBatchExtremeWeatherNotification(weatherAlerts, weather, { force: manual });
    const topAlert = weatherAlerts.find(a => a.level === 'danger') || weatherAlerts[0];
    if (manual && topAlert) {
      pushInAppToast({
        level: topAlert.level === 'danger' ? 'danger' : 'warning',
        title: topAlert.title,
        body: `${topAlert.recommendedAction} (${weather.city.split('/')[0].trim()} · ${weather.temp}°C)`
      });
    }
    return sent;
  };

  const simulateExtremeWeather = async (preset: 'storm' | 'heatwave' | 'frost' | 'live') => {
    if (preset === 'live') {
      await refreshLiveWeather();
      return;
    }

    setActiveWeatherPreset(preset);
    const nowTimeLabel = new Date().toLocaleTimeString(localeTag, { hour: '2-digit', minute: '2-digit' });
    const plantNames = plants.slice(0, 4).map(p => p.name).join(', ') || t('ctxSimStormFallbackPlants');
    const plantIds = plants.slice(0, 4).map(p => p.id);

    const buildSimForecast7d = (mode: 'storm' | 'heatwave' | 'frost') => {
      const today = new Date();
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(today);
        d.setDate(today.getDate() + i);
        const date = d.toISOString().slice(0, 10);
        if (mode === 'storm') {
          const rains = [48, 62, 34, 14, 5, 2, 1];
          const hums = [94, 96, 90, 82, 76, 72, 70];
          const winds = [58, 52, 38, 22, 15, 12, 11];
          const tMax = [27, 26, 28, 30, 31, 32, 32][i];
          const tMin = [22, 21, 22, 24, 24, 25, 25][i];
          return {
            date,
            tempMax: tMax,
            tempMin: tMin,
            tempMean: Number(((tMax + tMin) / 2).toFixed(1)),
            humidityMean: hums[i],
            humidityMax: Math.min(99, hums[i] + 4),
            humidityMin: Math.max(55, hums[i] - 8),
            precipitationMm: rains[i],
            windSpeedKmH: winds[i],
            uvIndexMax: i < 3 ? 2.5 : 6.8,
            weatherCode: i < 2 ? 95 : i === 2 ? 65 : i === 3 ? 61 : 2,
            conditionLabel: i < 2 ? t('ctxSimWeatherCondStormSevere') : i === 2 ? t('ctxSimWeatherCondHeavyRain') : i === 3 ? t('ctxSimWeatherCondShowers') : t('ctxSimWeatherCondMildCloudy'),
            condition: (i < 3 ? 'storm' : i === 3 ? 'rainy' : 'cloudy') as 'storm' | 'rainy' | 'cloudy',
          };
        }
        if (mode === 'heatwave') {
          const tMaxes = [39, 40, 39, 37, 34, 32, 31];
          const tMines = [29, 30, 29, 27, 26, 25, 25];
          const hums = [38, 35, 40, 48, 62, 68, 72];
          return {
            date,
            tempMax: tMaxes[i],
            tempMin: tMines[i],
            tempMean: Number(((tMaxes[i] + tMines[i]) / 2).toFixed(1)),
            humidityMean: hums[i],
            humidityMax: Math.min(85, hums[i] + 15),
            humidityMin: Math.max(25, hums[i] - 10),
            precipitationMm: i >= 5 ? 4.5 : 0,
            windSpeedKmH: 14,
            uvIndexMax: i < 4 ? 11.2 : 7.8,
            weatherCode: i < 5 ? 0 : 2,
            conditionLabel: i < 4 ? t('ctxSimWeatherCondHeatwave') : t('ctxSimWeatherCondSunnyWarm'),
            condition: (i < 4 ? 'heatwave' : 'sunny') as 'heatwave' | 'sunny',
          };
        }
        const tMaxes = [15, 13, 14, 18, 22, 24, 25];
        const tMines = [9, 7, 8, 11, 15, 17, 18];
        const hums = [88, 91, 86, 79, 74, 72, 70];
        return {
          date,
          tempMax: tMaxes[i],
          tempMin: tMines[i],
          tempMean: Number(((tMaxes[i] + tMines[i]) / 2).toFixed(1)),
          humidityMean: hums[i],
          humidityMax: Math.min(98, hums[i] + 6),
          humidityMin: Math.max(52, hums[i] - 12),
          precipitationMm: i < 2 ? 2.5 : 0.4,
          windSpeedKmH: i < 2 ? 24 : 14,
          uvIndexMax: i < 3 ? 3.0 : 5.8,
          weatherCode: i < 2 ? 53 : 2,
          conditionLabel: i < 3 ? t('ctxSimWeatherCondFrost') : t('ctxSimWeatherCondMildCloudy'),
          condition: (i < 3 ? 'frost' : 'cloudy') as 'frost' | 'cloudy',
        };
      });
    };

    if (preset === 'storm') {
      const simWeather: WeatherCondition = {
        ...weather,
        temp: 25,
        humidity: 94,
        rainfallMm: 48,
        windSpeedKmH: 58,
        uvIndex: 2,
        condition: 'storm',
        isLive: false,
        dataSource: t('ctxSimStormSource'),
        syncedAt: new Date().toISOString(),
        forecastSummary: t('ctxSimStormSummary'),
        forecast7d: buildSimForecast7d('storm'),
      };
      const simAlert: WeatherAlert = {
        id: 'sim-hazard-storm',
        level: 'danger',
        hazardType: 'storm',
        title: t('ctxSimStormTitle'),
        description: t('ctxSimStormDesc'),
        affectedPlants: plantNames,
        vulnerablePlantIds: plantIds,
        recommendedAction: t('ctxSimStormAction'),
        peakMetricLabel: t('ctxSimStormPeak'),
        timestamp: t('ctxSimTimestamp', { time: nowTimeLabel }),
      };
      setWeather(simWeather);
      setWeatherAlerts([simAlert]);
      setDismissedAlerts(prev => ({
        ...prev,
        weatherIds: prev.weatherIds.filter(id => id !== simAlert.id),
      }));
      pushInAppToast({ level: 'danger', title: simAlert.title, body: simAlert.recommendedAction });
      await sendExtremeWeatherNotification(simAlert, simWeather, { force: true });
      return;
    }

    if (preset === 'heatwave') {
      const simWeather: WeatherCondition = {
        ...weather,
        temp: 39,
        humidity: 38,
        rainfallMm: 0,
        windSpeedKmH: 14,
        uvIndex: 11.2,
        condition: 'heatwave',
        isLive: false,
        dataSource: t('ctxSimHeatSource'),
        syncedAt: new Date().toISOString(),
        forecastSummary: t('ctxSimHeatSummary'),
        forecast7d: buildSimForecast7d('heatwave'),
      };
      const simAlert: WeatherAlert = {
        id: 'sim-hazard-heatwave',
        level: 'danger',
        hazardType: 'heatwave',
        title: t('ctxSimHeatTitle'),
        description: t('ctxSimHeatDesc'),
        affectedPlants: plantNames,
        vulnerablePlantIds: plantIds,
        recommendedAction: t('ctxSimHeatAction'),
        peakMetricLabel: t('ctxSimHeatPeak'),
        timestamp: t('ctxSimTimestamp', { time: nowTimeLabel }),
      };
      setWeather(simWeather);
      setWeatherAlerts([simAlert]);
      setDismissedAlerts(prev => ({
        ...prev,
        weatherIds: prev.weatherIds.filter(id => id !== simAlert.id),
      }));
      pushInAppToast({ level: 'danger', title: simAlert.title, body: simAlert.recommendedAction });
      await sendExtremeWeatherNotification(simAlert, simWeather, { force: true });
      return;
    }

    const simWeather: WeatherCondition = {
      ...weather,
      temp: 9,
      humidity: 88,
      rainfallMm: 2,
      windSpeedKmH: 22,
      uvIndex: 2.5,
      condition: 'frost',
      isLive: false,
      dataSource: t('ctxSimFrostSource'),
      syncedAt: new Date().toISOString(),
      forecastSummary: t('ctxSimFrostSummary'),
      forecast7d: buildSimForecast7d('frost'),
    };
    const simAlert: WeatherAlert = {
      id: 'sim-hazard-frost',
      level: 'danger',
      hazardType: 'frost',
      title: t('ctxSimFrostTitle'),
      description: t('ctxSimFrostDesc'),
      affectedPlants: plantNames,
      vulnerablePlantIds: plantIds,
      recommendedAction: t('ctxSimFrostAction'),
      peakMetricLabel: t('ctxSimFrostPeak'),
      timestamp: t('ctxSimTimestamp', { time: nowTimeLabel }),
    };
    setWeather(simWeather);
    setWeatherAlerts([simAlert]);
    setDismissedAlerts(prev => ({
      ...prev,
      weatherIds: prev.weatherIds.filter(id => id !== simAlert.id),
    }));
    pushInAppToast({ level: 'danger', title: simAlert.title, body: simAlert.recommendedAction });
    await sendExtremeWeatherNotification(simAlert, simWeather, { force: true });
  };

  // In-App Direct Toast Notification state
  const [inAppToast, setInAppToast] = useState<{
    id: string;
    level: 'info' | 'warning' | 'danger' | 'success';
    title: string;
    body: string;
  } | null>(null);

  const dismissToast = () => setInAppToast(null);

  const pushInAppToast = (toast: {
    level: 'info' | 'warning' | 'danger' | 'success';
    title: string;
    body: string;
  }) => {
    const id = `toast-${Date.now()}`;
    setInAppToast({ id, ...toast });
    window.setTimeout(() => {
      setInAppToast(prev => (prev?.id === id ? null : prev));
    }, 6500);
  };

  // Offline Outbox Queue & Automatic Cloud Synchronization
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [isSyncingOutbox, setIsSyncingOutbox] = useState<boolean>(false);
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<string | null>(() => {
    try {
      return localStorage.getItem('nongtro_last_cloud_sync_at');
    } catch {
      return null;
    }
  });

  const refreshPendingOutboxCount = React.useCallback(async () => {
    try {
      const items = await getPendingOutboxItems();
      setPendingSyncCount(items.length);
    } catch {}
  }, []);

  useEffect(() => {
    void refreshPendingOutboxCount();
    return subscribeOutboxChanges(() => {
      void refreshPendingOutboxCount();
    });
  }, [refreshPendingOutboxCount]);

  const syncOfflineOutboxNow = React.useCallback(async (): Promise<number> => {
    if (isOffline) return 0;
    const queue = await getPendingOutboxItems();
    if (queue.length === 0) {
      setPendingSyncCount(0);
      return 0;
    }

    setIsSyncingOutbox(true);
    try {
      const summary = await syncOfflineOutbox({ user: user || null });
      setPendingSyncCount(summary.remainingCount);
      if (summary.syncedCount > 0) {
        const nowIso = new Date().toISOString();
        setLastCloudSyncAt(nowIso);
        try {
          localStorage.setItem('nongtro_last_cloud_sync_at', nowIso);
        } catch {}
        pushInAppToast({
          level: 'success',
          title: translate(language, 'offlineAutoSyncTitle'),
          body: translate(language, 'offlineAutoSyncBody', {
            count: String(summary.syncedCount),
          }),
        });
      }
      return summary.syncedCount;
    } finally {
      setIsSyncingOutbox(false);
    }
  }, [isOffline, user, language]);

  // Automatically flush IndexedDB outbox when device regains network, turns off offline simulation, focuses tab, or signs in
  useEffect(() => {
    if (!authReady || isOffline) return;
    void syncOfflineOutboxNow();
  }, [authReady, isOffline, user, syncOfflineOutboxNow]);

  useEffect(() => {
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible' && !isOffline) {
        void syncOfflineOutboxNow();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [isOffline, syncOfflineOutboxNow]);

  // Daily Watering Reminder Scheduler
  const [dailyWateringReminder, setDailyWateringReminder] = useState<{
    enabled: boolean;
    time: string;
    lastTriggeredDate: string | null;
  }>(() => {
    try {
      const saved = localStorage.getItem('nongtro_daily_watering_reminder');
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          enabled: parsed.enabled !== false,
          time: typeof parsed.time === 'string' ? parsed.time : '07:00',
          lastTriggeredDate: parsed.lastTriggeredDate || null,
        };
      }
    } catch {}
    return { enabled: true, time: '07:00', lastTriggeredDate: null };
  });

  useEffect(() => {
    try {
      localStorage.setItem('nongtro_daily_watering_reminder', JSON.stringify(dailyWateringReminder));
    } catch {}
  }, [dailyWateringReminder]);

  const updateDailyWateringReminder = (next: { enabled?: boolean; time?: string }) => {
    setDailyWateringReminder(prev => ({
      ...prev,
      ...(typeof next.enabled === 'boolean' ? { enabled: next.enabled } : {}),
      ...(typeof next.time === 'string' && /^\d{2}:\d{2}$/.test(next.time) ? { time: next.time } : {}),
    }));
  };

  const plantsDueForWatering = React.useMemo(() => {
    const nowMs = Date.now();
    return plants.filter(p => {
      const lastMs = new Date(p.lastWatered).getTime();
      const hoursSince = Number.isFinite(lastMs) ? (nowMs - lastMs) / (1000 * 3600) : 999;
      const freqHours = Math.max(1, p.wateringFrequencyDays || 1) * 24;
      const isScheduleDue = hoursSince >= freqHours;
      const isDry = (p.soilMoisturePercent ?? 60) <= (p.minMoistureThreshold ?? 45);
      return isScheduleDue || isDry;
    });
  }, [plants]);

  const triggerDailyWateringNotification = async (manual: boolean = false): Promise<boolean> => {
    const targets = plantsDueForWatering;
    if (targets.length === 0) {
      if (manual) {
        pushInAppToast({
          level: 'success',
          title: t('ctxDailyWaterOkTitle'),
          body: t('ctxDailyWaterOkBody'),
        });
      }
      return false;
    }

    const todayStr = new Date().toISOString().split('T')[0];
    setDailyWateringReminder(prev => ({ ...prev, lastTriggeredDate: todayStr }));

    const names = targets.slice(0, 3).map(p => p.name).join(', ');
    const moreText = targets.length > 3 ? t('ctxDailyWaterMore', { count: targets.length - 3 }) : '';
    pushInAppToast({
      level: 'info',
      title: t('ctxDailyWaterDueTitle', { count: targets.length }),
      body: t('ctxDailyWaterDueBody', { names, more: moreText }),
    });

    return await sendDailyWateringReminderNotification(
      targets.map(p => ({
        id: p.id,
        name: p.name,
        soilMoisturePercent: p.soilMoisturePercent,
        recommendedWaterAmount: p.recommendedWaterAmount,
      })),
      { force: manual }
    );
  };

  // Periodic daily reminder check (every 30s)
  useEffect(() => {
    if (!dailyWateringReminder.enabled || plantsDueForWatering.length === 0) return;

    const checkSchedule = () => {
      const now = new Date();
      const todayStr = now.toISOString().split('T')[0];
      if (dailyWateringReminder.lastTriggeredDate === todayStr) return;
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      if (`${hh}:${mm}` >= dailyWateringReminder.time) {
        triggerDailyWateringNotification(false).catch(() => {});
      }
    };

    checkSchedule();
    const timer = window.setInterval(checkSchedule, 30 * 1000);
    return () => window.clearInterval(timer);
  }, [dailyWateringReminder.enabled, dailyWateringReminder.time, dailyWateringReminder.lastTriggeredDate, plantsDueForWatering.length]);

  // Journal-Based Smart Reminders & Push Notifications
  const [journalPushEnabledState, setJournalPushEnabledState] = useState<boolean>(() =>
    checkJournalPushEnabled()
  );

  const toggleJournalPushEnabled = async (): Promise<boolean> => {
    const next = !journalPushEnabledState;
    if (next && getPushNotificationPermission() !== 'granted') {
      const granted = await requestPushNotificationPermission();
      setPushNotificationPermission(getPushNotificationPermission());
      if (!granted) {
        setJournalPushEnabledState(false);
        setJournalPushEnabled(false);
        return false;
      }
    }
    setJournalPushEnabledState(next);
    setJournalPushEnabled(next);
    return next;
  };

  const triggerJournalSmartRemindersPush = async (
    manual: boolean = false,
    explicitReminders?: JournalSmartReminder[]
  ): Promise<{ sent: boolean; count: number }> => {
    let targetReminders = explicitReminders;
    if (!targetReminders) {
      const snapshotEntries = readJournalReminderSnapshot();
      targetReminders = evaluateJournalSmartReminders({
        entries: snapshotEntries,
        plants,
        weather,
        language,
      });
    }

    if (targetReminders.length === 0) {
      if (manual) {
        pushInAppToast({
          level: 'success',
          title: translate(language, 'journalRemindersAllClearTitle'),
          body: translate(language, 'journalRemindersAllClearBody'),
        });
      }
      return { sent: false, count: 0 };
    }

    const top = targetReminders[0];
    if (manual) {
      pushInAppToast({
        level: top.urgency === 'urgent' ? 'warning' : 'info',
        title: top.title,
        body: `${top.evidenceText} ${top.recommendedAction}`,
      });
    }

    const sent = await sendJournalSmartRemindersPush(targetReminders, {
      force: manual,
      language,
    });
    setPushNotificationPermission(getPushNotificationPermission());
    return { sent, count: targetReminders.length };
  };

  useEffect(() => {
    if (!journalPushEnabledState) return;
    if (getPushNotificationPermission() !== 'granted') return;

    const runCheck = () => {
      const snapshotEntries = readJournalReminderSnapshot();
      const computed = evaluateJournalSmartReminders({
        entries: snapshotEntries,
        plants,
        weather,
        language,
      }).filter(r => r.urgency === 'urgent' || r.urgency === 'due');

      if (computed.length > 0) {
        sendJournalSmartRemindersPush(computed, { force: false, language }).catch(() => {});
      }
    };

    const initialTimer = window.setTimeout(runCheck, 8000);
    const interval = window.setInterval(runCheck, 90 * 1000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [journalPushEnabledState, plants, weather.temp, weather.rainfallMm, language]);

  // Auto-dispatch extreme weather push notification on danger alerts
  useEffect(() => {
    if (!weatherPushEnabledState || activeWeatherPreset !== 'live') return;
    const dangerAlerts = weatherAlerts.filter(a => a.level === 'danger');
    if (dangerAlerts.length > 0) {
      sendBatchExtremeWeatherNotification(dangerAlerts, weather, { force: false }).catch(() => {});
    }
  }, [weather.city, weather.temp, weather.rainfallMm, weather.windSpeedKmH, weatherPushEnabledState, weatherAlerts, activeWeatherPreset]);

  // Workbox Service Worker Initialization, Schedule Syncing & Notification Action Handling
  const [workboxSwStatus, setWorkboxSwStatus] = useState<{
    supported: boolean;
    active: boolean;
    pushSubscribed: boolean;
    permission: NotificationPermission;
  }>({
    supported: typeof window !== 'undefined' && 'serviceWorker' in navigator && 'Notification' in window,
    active: false,
    pushSubscribed: false,
    permission: getPushNotificationPermission(),
  });

  const refreshWorkboxSwStatus = async () => {
    const status = await getWorkboxServiceWorkerStatus();
    setWorkboxSwStatus(status);
  };

  const plantsDueRef = React.useRef(plantsDueForWatering);
  plantsDueRef.current = plantsDueForWatering;
  const languageRef = React.useRef(language);
  languageRef.current = language;

  useEffect(() => {
    let mounted = true;
    (async () => {
      await initWorkboxServiceWorker();
      if (getPushNotificationPermission() === 'granted') {
        await ensureWebPushSubscription();
      }
      if (mounted) {
        await refreshWorkboxSwStatus();
      }
    })();

    const unsubSwMessages = subscribeWorkboxSWMessages({
      onNavigateTab: (tab) => {
        window.dispatchEvent(new CustomEvent('nongtro-navigate-tab', { detail: { tab } }));
      },
      onWaterAllAction: () => {
        plantsDueRef.current.forEach(p => {
          waterPlant(p.id, translate(languageRef.current, 'ctxSwWaterNote'));
        });
        const todayStr = new Date().toISOString().split('T')[0];
        setDailyWateringReminder(prev => ({ ...prev, lastTriggeredDate: todayStr }));
        pushInAppToast({
          level: 'success',
          title: translate(languageRef.current, 'ctxSwWaterDoneTitle'),
          body: translate(languageRef.current, 'ctxSwWaterDoneBody'),
        });
      },
      onWeatherAckAction: () => {
        pushInAppToast({
          level: 'success',
          title: translate(languageRef.current, 'ctxSwWeatherAckTitle'),
          body: translate(languageRef.current, 'ctxSwWeatherAckBody'),
        });
      },
      onWateringSnoozed: () => {
        pushInAppToast({
          level: 'info',
          title: translate(languageRef.current, 'ctxSwSnoozedTitle'),
          body: translate(languageRef.current, 'ctxSwSnoozedBody'),
        });
      },
    });

    return () => {
      mounted = false;
      unsubSwMessages();
    };
  }, []);

  // Sync Weather Alert Config into Workbox Service Worker IndexedDB & Push Server
  useEffect(() => {
    const mappedCoords = CITY_COORDS_MAP[weather.city];
    syncWeatherConfigToWorkboxSW({
      enabled: weatherPushEnabledState,
      city: weather.city,
      lat: weather.lat ?? mappedCoords?.lat ?? farmLocation.lat ?? 10.8872,
      lng: weather.lng ?? mappedCoords?.lng ?? farmLocation.lng ?? 106.5921,
      thresholds: weatherAlertThresholds,
      plants: plants.map(p => ({ id: p.id, name: p.name, category: p.category })),
    }).catch(() => {});
  }, [
    weatherPushEnabledState,
    weather.city,
    weather.lat,
    weather.lng,
    farmLocation.lat,
    farmLocation.lng,
    weatherAlertThresholds,
    plants,
  ]);

  // Sync Scheduled Watering & Care Tasks into Workbox Service Worker IndexedDB & Push Server
  useEffect(() => {
    let pendingTasks: Array<{
      id: number;
      title: string;
      plantName?: string;
      scheduledDate: string;
      taskType: string;
    }> = [];
    try {
      const savedTasks = localStorage.getItem('nongtro_care_tasks');
      if (savedTasks) {
        const parsed = JSON.parse(savedTasks);
        if (Array.isArray(parsed)) {
          pendingTasks = parsed
            .filter((t: any) => t.status === 'pending')
            .map((t: any) => ({
              id: Number(t.id),
              title: String(t.title || ''),
              plantName: t.plantName ? String(t.plantName) : undefined,
              scheduledDate: String(t.scheduledDate || ''),
              taskType: String(t.taskType || 'water'),
            }));
        }
      }
    } catch {}

    syncWateringScheduleToWorkboxSW({
      enabled: dailyWateringReminder.enabled,
      time: dailyWateringReminder.time,
      lastTriggeredDate: dailyWateringReminder.lastTriggeredDate,
      duePlants: plantsDueForWatering.map(p => ({
        id: p.id,
        name: p.name,
        soilMoisturePercent: p.soilMoisturePercent,
        recommendedWaterAmount: p.recommendedWaterAmount,
      })),
      pendingTasks,
    }).catch(() => {});
  }, [
    dailyWateringReminder.enabled,
    dailyWateringReminder.time,
    dailyWateringReminder.lastTriggeredDate,
    plantsDueForWatering,
  ]);

  const triggerWorkboxBackgroundCheck = async (force: boolean = false) => {
    const res = await triggerWorkboxScheduleCheck(force);
    await refreshWorkboxSwStatus();
    return res;
  };

  const dismissAlert = (id: string) => {
    setDismissedAlerts(prev =>
      prev.weatherIds.includes(id) ? prev : { ...prev, weatherIds: [...prev.weatherIds, id] }
    );
  };

  const dismissIrrigationAlert = (id: string) => {
    setDismissedAlerts(prev =>
      prev.irrigationIds.includes(id)
        ? prev
        : { ...prev, irrigationIds: [...prev.irrigationIds, id] }
    );
  };

  const dismissPestAlert = (id: string) => {
    setDismissedAlerts(prev =>
      prev.pestIds.includes(id) ? prev : { ...prev, pestIds: [...prev.pestIds, id] }
    );
  };

  // Smart Soil Moisture & Weather Irrigation Evaluation
  const rawSmartIrrigationAlerts: SmartIrrigationAlert[] = React.useMemo(
    () =>
      plants
        .filter(p => {
          const moisture = p.soilMoisturePercent ?? 50;
          const minThreshold = p.minMoistureThreshold ?? 45;
          const isHotWeather = weather.temp >= 30;
          const isDry = moisture <= minThreshold;
          return isDry || (moisture <= minThreshold + 8 && isHotWeather);
        })
        .map(p => {
          const moisture = p.soilMoisturePercent ?? 50;
          const minThreshold = p.minMoistureThreshold ?? 45;
          const isVeryDry = moisture < minThreshold - 8;
          const isHot = weather.temp >= 31;
          return {
            id: `irr-alert-${p.id}`,
            plantId: p.id,
            plantName: p.name,
            plantImage: p.imageUrl,
            soilMoisture: moisture,
            minThreshold: minThreshold,
            currentTemp: weather.temp,
            urgency: isVeryDry || (moisture <= minThreshold && isHot) ? 'urgent' : 'warning',
            reason: t('ctxIrrReason', {
              moisture,
              min: minThreshold,
              temp: weather.temp,
              city: weather.city.split('/')[0],
            }),
            recommendedAction: t('ctxIrrAction', {
              amount: p.recommendedWaterAmount || t('ctxIrrDefaultAmount'),
            }),
            timestamp: t('ctxIrrToday')
          };
        }),
    [plants, weather.temp, weather.city, t]
  );

  const smartIrrigationAlerts = React.useMemo(
    () => rawSmartIrrigationAlerts.filter(a => !dismissedAlerts.irrigationIds.includes(a.id)),
    [rawSmartIrrigationAlerts, dismissedAlerts.irrigationIds]
  );

  const triggerMoistureNotificationCheck = (manual: boolean = false) => {
    if (smartIrrigationAlerts.length === 0) {
      if (manual) {
        pushInAppToast({
          level: 'success',
          title: t('ctxMoistureOkTitle'),
          body: t('ctxMoistureOkBody'),
        });
      }
      return;
    }

    const topAlert = smartIrrigationAlerts[0];
    const notifTitle = t('ctxMoistureAlertTitle', { name: topAlert.plantName });
    const notifBody = t('ctxMoistureAlertBody', {
      moisture: topAlert.soilMoisture,
      min: topAlert.minThreshold,
      temp: topAlert.currentTemp,
      action: topAlert.recommendedAction,
    });

    if (manual) {
      pushInAppToast({ level: 'warning', title: notifTitle, body: notifBody });
    }

    if ('Notification' in window) {
      if (Notification.permission === 'granted') {
        new Notification(notifTitle, {
          body: notifBody,
          icon: topAlert.plantImage,
          tag: topAlert.id
        });
      } else if (Notification.permission !== 'denied') {
        Notification.requestPermission().then(perm => {
          if (perm === 'granted') {
            new Notification(notifTitle, {
              body: notifBody,
              icon: topAlert.plantImage,
              tag: topAlert.id
            });
          }
        });
      }
    }
  };

  // Weather Pest Risk Early Warnings & Push Notifications
  const [isPestPushEnabledState, setIsPestPushEnabledState] = useState<boolean>(() => checkPestPushEnabled());
  const [pushNotificationPermission, setPushNotificationPermission] = useState<NotificationPermission>(() => getPushNotificationPermission());

  useEffect(() => {
    setPushNotificationPermission(getPushNotificationPermission());
    const onFocus = () => setPushNotificationPermission(getPushNotificationPermission());
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  const togglePestPushNotifications = () => {
    setIsPestPushEnabledState(prev => {
      const next = !prev;
      setPestPushEnabled(next);
      return next;
    });
  };

  const requestPushPermission = async (): Promise<boolean> => {
    const granted = await requestPushNotificationPermission();
    setPushNotificationPermission(getPushNotificationPermission());
    if (granted) {
      await ensureWebPushSubscription();
    }
    await refreshWorkboxSwStatus();
    return granted;
  };

  // Dynamically calculate weather pest risks for user's tracked plants
  const rawWeatherPestAlerts = React.useMemo(() => {
    return evaluateWeatherPestRisks(plants, weather);
  }, [plants, weather]);

  const weatherPestAlerts = React.useMemo(
    () => rawWeatherPestAlerts.filter(a => !dismissedAlerts.pestIds.includes(a.id)),
    [rawWeatherPestAlerts, dismissedAlerts.pestIds]
  );

  const dismissAllWeatherAlerts = () => {
    const ids = rawWeatherAlerts.map(a => a.id);
    setDismissedAlerts(prev => ({
      ...prev,
      weatherIds: Array.from(new Set([...prev.weatherIds, ...ids])),
    }));
  };

  const dismissAllIrrigationAlerts = () => {
    const ids = rawSmartIrrigationAlerts.map(a => a.id);
    setDismissedAlerts(prev => ({
      ...prev,
      irrigationIds: Array.from(new Set([...prev.irrigationIds, ...ids])),
    }));
  };

  const dismissAllPestAlerts = () => {
    const ids = rawWeatherPestAlerts.map(a => a.id);
    setDismissedAlerts(prev => ({
      ...prev,
      pestIds: Array.from(new Set([...prev.pestIds, ...ids])),
    }));
  };

  const dismissAllUrgentAlerts = () => {
    setDismissedAlerts(prev => ({
      weatherIds: Array.from(new Set([...prev.weatherIds, ...rawWeatherAlerts.map(a => a.id)])),
      irrigationIds: Array.from(
        new Set([...prev.irrigationIds, ...rawSmartIrrigationAlerts.map(a => a.id)])
      ),
      pestIds: Array.from(new Set([...prev.pestIds, ...rawWeatherPestAlerts.map(a => a.id)])),
    }));
  };

  const restoreDismissedAlerts = () => {
    setDismissedAlerts({ weatherIds: [], irrigationIds: [], pestIds: [] });
  };

  const dismissedUrgentCount = React.useMemo(() => {
    const w = rawWeatherAlerts.filter(a => dismissedAlerts.weatherIds.includes(a.id)).length;
    const i = rawSmartIrrigationAlerts.filter(a =>
      dismissedAlerts.irrigationIds.includes(a.id)
    ).length;
    const p = rawWeatherPestAlerts.filter(a => dismissedAlerts.pestIds.includes(a.id)).length;
    return w + i + p;
  }, [rawWeatherAlerts, rawSmartIrrigationAlerts, rawWeatherPestAlerts, dismissedAlerts]);

  // Trigger check / dispatch
  const triggerPestPushCheck = async (manual: boolean = false): Promise<boolean> => {
    if (weatherPestAlerts.length === 0) return false;
    return await sendBatchPestRiskSummary(weatherPestAlerts, { force: manual });
  };

  // Auto-evaluate when weather or plants change
  useEffect(() => {
    if (isPestPushEnabledState && weatherPestAlerts.length > 0) {
      const criticalAlerts = weatherPestAlerts.filter(a => a.riskLevel === 'critical');
      if (criticalAlerts.length > 0) {
        sendPestRiskNotification(criticalAlerts[0], { force: false }).catch(() => {});
      }
    }
  }, [weather.city, weather.temp, weather.humidity, isPestPushEnabledState, weatherPestAlerts.length]);

  // Agricultural Experts Direct Messaging & Personalized Q&A
  const [expertThreads, setExpertThreads] = useState<ExpertThread[]>(() => {
    try {
      const saved = localStorage.getItem('nongtro_expert_threads');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return INITIAL_EXPERT_THREADS;
  });

  useEffect(() => {
    try {
      localStorage.setItem('nongtro_expert_threads', JSON.stringify(expertThreads));
    } catch (e) {
      console.error(e);
    }
  }, [expertThreads]);

  const [sendingExpertId, setSendingExpertId] = useState<string | null>(null);

  const unreadExpertCount = React.useMemo(
    () => expertThreads.reduce((sum, th) => sum + (th.unreadCount || 0), 0),
    [expertThreads]
  );

  const markExpertThreadRead = (expertId: string) => {
    setExpertThreads(prev =>
      prev.map(th =>
        th.expertId === expertId
          ? {
              ...th,
              unreadCount: 0,
              messages: th.messages.map(m => ({ ...m, isRead: true }))
            }
          : th
      )
    );
  };

  const toggleExpertThreadResolved = (expertId: string) => {
    setExpertThreads(prev =>
      prev.map(th =>
        th.expertId === expertId
          ? { ...th, status: th.status === 'resolved' ? 'active' : 'resolved' }
          : th
      )
    );
  };

  const fetchExpertAdvice = async (
    expert: AgriculturalExpert,
    userMessage: string,
    history: Array<{ sender: 'user' | 'expert'; content: string }>,
    options?: { imageUrl?: string; plant?: Plant; mode?: 'dm' | 'qa' }
  ) => {
    if (isOffline) {
      const pName = options?.plant?.name || t('ctxYourCrop');
      return {
        reply: t('ctxExpertOfflineReply', {
          name: pName,
          moisture: options?.plant?.soilMoisturePercent ?? 50,
        }),
        prescriptionTitle: t('ctxExpertOfflineTitle', { name: pName }),
        recommendations: [
          t('ctxExpertOfflineRec1'),
          t('ctxExpertOfflineRec2'),
          t('ctxExpertOfflineRec3')
        ],
        suggestedCareType: 'pest_control' as const,
        followUpDays: 5
      };
    }

    try {
      const res = await fetch('/api/experts/consult', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expert,
          messages: history,
          userMessage,
          imageBase64: options?.imageUrl,
          plantContext: options?.plant,
          weatherContext: weather,
          mode: options?.mode || 'dm'
        })
      });
      if (!res.ok) throw new Error('Consult request failed');
      const data = await res.json();
      return data.result;
    } catch {
      const pName = options?.plant?.name || t('ctxYourCrop');
      return {
        reply: t('ctxExpertFallbackReply', { expert: expert.name, name: pName }),
        prescriptionTitle: t('ctxExpertFallbackTitle', { expert: expert.name }),
        recommendations: [
          t('ctxExpertFallbackRec1'),
          t('ctxExpertFallbackRec2'),
          t('ctxExpertFallbackRec3')
        ],
        suggestedCareType: 'fertilize' as const,
        followUpDays: 5
      };
    }
  };

  const sendExpertMessage = async (
    expertId: string,
    content: string,
    options?: { imageUrl?: string; plant?: Plant }
  ) => {
    const expert = AGRI_EXPERTS.find(e => e.id === expertId) || AGRI_EXPERTS[0];
    const nowTime = new Date().toLocaleTimeString(localeTag, {
      hour: '2-digit',
      minute: '2-digit'
    });
    const threadId = `thread-${expertId}`;

    const attachments: ExpertMessageAttachment[] = [];
    if (options?.imageUrl) {
      attachments.push({ type: 'image', url: options.imageUrl });
    }
    if (options?.plant) {
      const p = options.plant;
      const latest = p.growthHistory[p.growthHistory.length - 1];
      const heightSuffix = latest ? t('ctxPlantHeightSuffix', { height: latest.heightCm }) : '';
      attachments.push({
        type: 'plant_report',
        plantId: p.id,
        plantName: p.name,
        summary: t('ctxPlantReportSummary', {
          health: p.healthScore,
          moisture: p.soilMoisturePercent ?? 50,
          height: heightSuffix,
        })
      });
    }

    const userMsg: ExpertMessage = {
      id: `em-${Date.now()}-u`,
      threadId,
      sender: 'user',
      senderName: t('ctxCommentSelf'),
      content,
      timestamp: nowTime,
      isRead: true,
      attachments: attachments.length > 0 ? attachments : undefined
    };

    const existingThread = expertThreads.find(t => t.expertId === expertId);
    const historyForApi = (existingThread?.messages || []).map(m => ({
      sender: m.sender,
      content: m.content
    }));

    setExpertThreads(prev => {
      const exists = prev.some(t => t.expertId === expertId);
      if (exists) {
        return prev.map(t =>
          t.expertId === expertId
            ? {
                ...t,
                status: 'active',
                lastMessageAt: translate(languageRef.current, 'justNow'),
                linkedPlantId: options?.plant?.id || t.linkedPlantId,
                unreadCount: 0,
                messages: [...t.messages, userMsg]
              }
            : t
        );
      }
      const newThread: ExpertThread = {
        id: threadId,
        expertId,
        lastMessageAt: t('justNow'),
        unreadCount: 0,
        status: 'active',
        linkedPlantId: options?.plant?.id,
        messages: [userMsg]
      };
      return [newThread, ...prev];
    });

    setSendingExpertId(expertId);
    try {
      const advice = await fetchExpertAdvice(expert, content, historyForApi, {
        imageUrl: options?.imageUrl,
        plant: options?.plant,
        mode: 'dm'
      });

      const replyTime = new Date().toLocaleTimeString(localeTag, {
        hour: '2-digit',
        minute: '2-digit'
      });

      const expertAttachments: ExpertMessageAttachment[] = [];
      if (Array.isArray(advice?.recommendations) && advice.recommendations.length > 0) {
        expertAttachments.push({
          type: 'care_prescription',
          plantId: options?.plant?.id || existingThread?.linkedPlantId,
          plantName: options?.plant?.name,
          title: advice.prescriptionTitle || t('ctxExpertDefaultPrescriptionTitle'),
          recommendations: advice.recommendations,
          suggestedCareType: advice.suggestedCareType || 'pest_control'
        });
      }

      const expertMsg: ExpertMessage = {
        id: `em-${Date.now()}-e`,
        threadId,
        sender: 'expert',
        senderName: expert.name,
        senderAvatar: expert.avatar,
        content: advice?.reply || t('ctxExpertDefaultReply'),
        timestamp: replyTime,
        isRead: true,
        attachments: expertAttachments.length > 0 ? expertAttachments : undefined
      };

      setExpertThreads(prev =>
        prev.map(t =>
          t.expertId === expertId
            ? {
                ...t,
                lastMessageAt: translate(languageRef.current, 'justNow'),
                messages: [...t.messages, expertMsg]
              }
            : t
        )
      );
    } finally {
      setSendingExpertId(null);
    }
  };

  // Expert Q&A Questions Board
  const [expertQAQuestions, setExpertQAQuestions] = useState<ExpertQAQuestion[]>(() => {
    try {
      const saved = localStorage.getItem('nongtro_expert_qa');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return INITIAL_EXPERT_QA;
  });

  useEffect(() => {
    try {
      localStorage.setItem('nongtro_expert_qa', JSON.stringify(expertQAQuestions));
    } catch (e) {
      console.error(e);
    }
  }, [expertQAQuestions]);

  const [isSubmittingQA, setIsSubmittingQA] = useState<boolean>(false);

  const createExpertQAQuestion = async (payload: {
    title: string;
    category: ExpertQAQuestion['category'];
    content: string;
    targetExpertId?: string;
    plant?: Plant;
    images?: string[];
  }): Promise<ExpertQAQuestion> => {
    const chosenExpert =
      AGRI_EXPERTS.find(e => e.id === payload.targetExpertId) || AGRI_EXPERTS[0];
    const latest = payload.plant?.growthHistory[payload.plant.growthHistory.length - 1];
    const reportMetrics = latest
      ? t('ctxQaReportMetrics', { height: latest.heightCm, leaves: latest.leafCount })
      : '';
    const reportSummary = payload.plant
      ? t('ctxQaReportSummary', {
          metrics: reportMetrics,
          health: payload.plant.healthScore,
          moisture: payload.plant.soilMoisturePercent ?? 50,
        })
      : undefined;

    const newQ: ExpertQAQuestion = {
      id: `qa-exp-${Date.now()}`,
      title: payload.title,
      category: payload.category,
      plantId: payload.plant?.id,
      plantName: payload.plant?.name,
      authorName: `${t('ctxAuthorSelfPrefix')} (${farmLocation.name.split('-')[0].trim()})`,
      location: farmLocation.address.split(',')[0],
      createdAt: t('justNow'),
      content: payload.content,
      images: payload.images || (payload.plant ? [payload.plant.imageUrl] : undefined),
      attachedReportSummary: reportSummary,
      targetExpertId: chosenExpert.id,
      status: 'pending',
      answers: []
    };

    setExpertQAQuestions(prev => [newQ, ...prev]);
    setIsSubmittingQA(true);

    try {
      const advice = await fetchExpertAdvice(
        chosenExpert,
        `${payload.title}\n${payload.content}`,
        [],
        {
          imageUrl: payload.images?.[0],
          plant: payload.plant,
          mode: 'qa'
        }
      );

      const newAnswer = {
        id: `ans-${Date.now()}`,
        expertId: chosenExpert.id,
        expertName: chosenExpert.name,
        expertTitle: chosenExpert.title,
        expertAvatar: chosenExpert.avatar,
        organization: chosenExpert.organization,
        content: advice?.reply || t('ctxExpertQaFallbackReply'),
        recommendations: advice?.recommendations || [],
        followUpDays: advice?.followUpDays || 5,
        createdAt: t('justNow'),
        helpfulCount: 1,
        isMarkedHelpful: false
      };

      setExpertQAQuestions(prev =>
        prev.map(q =>
          q.id === newQ.id
            ? { ...q, status: 'answered', answers: [newAnswer] }
            : q
        )
      );
      return { ...newQ, status: 'answered', answers: [newAnswer] };
    } finally {
      setIsSubmittingQA(false);
    }
  };

  const addQAFollowUp = async (questionId: string, content: string) => {
    const question = expertQAQuestions.find(q => q.id === questionId);
    if (!question) return;
    const expert =
      AGRI_EXPERTS.find(e => e.id === question.targetExpertId) || AGRI_EXPERTS[0];
    const linkedPlant = plants.find(p => p.id === question.plantId);

    setIsSubmittingQA(true);
    try {
      const history = question.answers.map(a => ({
        sender: 'expert' as const,
        content: a.content
      }));
      const advice = await fetchExpertAdvice(
        expert,
        t('ctxQaFollowUpPrompt', { title: question.title, content }),
        history,
        { plant: linkedPlant, mode: 'qa' }
      );

      const followUpAnswer = {
        id: `ans-${Date.now()}`,
        expertId: expert.id,
        expertName: expert.name,
        expertTitle: expert.title,
        expertAvatar: expert.avatar,
        organization: expert.organization,
        content: t('ctxQaFollowUpReply', { content, reply: advice?.reply || '' }),
        recommendations: advice?.recommendations || [],
        followUpDays: advice?.followUpDays || 3,
        createdAt: t('justNow'),
        helpfulCount: 0,
        isMarkedHelpful: false
      };

      setExpertQAQuestions(prev =>
        prev.map(q =>
          q.id === questionId
            ? { ...q, answers: [...q.answers, followUpAnswer] }
            : q
        )
      );
    } finally {
      setIsSubmittingQA(false);
    }
  };

  const toggleQAHelpful = (questionId: string, answerId: string) => {
    setExpertQAQuestions(prev =>
      prev.map(q => {
        if (q.id !== questionId) return q;
        return {
          ...q,
          answers: q.answers.map(a => {
            if (a.id !== answerId) return a;
            const nextMarked = !a.isMarkedHelpful;
            return {
              ...a,
              isMarkedHelpful: nextMarked,
              helpfulCount: nextMarked ? a.helpfulCount + 1 : Math.max(0, a.helpfulCount - 1)
            };
          })
        };
      })
    );
  };

  const toggleQAResolved = (questionId: string) => {
    setExpertQAQuestions(prev =>
      prev.map(q =>
        q.id === questionId
          ? { ...q, status: q.status === 'resolved' ? 'answered' : 'resolved' }
          : q
      )
    );
  };

  return (
    <AppContext.Provider
      value={{
        theme,
        themePreference,
        setTheme,
        setThemePreference,
        toggleTheme,
        language,
        localeTag,
        setLanguage,
        t,
        autoSpeak,
        toggleAutoSpeak,
        voiceSpeed,
        setVoiceSpeed: handleSetVoiceSpeed,
        isOffline,
        isSimulatedOffline,
        toggleSimulatedOffline,
        cacheMetadata,
        syncCache,
        pendingSyncCount,
        isSyncingOutbox,
        lastCloudSyncAt,
        syncOfflineOutboxNow,
        bookmarkedDiseases,
        toggleBookmarkDisease,

        plants,
        addPlant,
        updatePlant,
        deletePlant,
        waterPlant,
        fertilizePlant,
        addGrowthEntry,
        addCareLog,
        updateSoilMoisture,
        applyPlantCareSchedule,
        smartIrrigationAlerts,
        dismissIrrigationAlert,
        dismissAllIrrigationAlerts,
        triggerMoistureNotificationCheck,

        posts,
        addPost,
        likePost,
        sharePost,
        updatePostTradeStatus,
        togglePostSolved,
        claimPostSeed,
        addComment,
        toggleCommentSolution,
        likeComment,
        userSocialProfile,
        updateUserSocialProfile,
        localTradeInquiries,
        addLocalTradeInquiry,
        updateLocalTradeInquiryStatus,
        seedItems,
        addSeedItem,
        claimSeedItem,

        marketItems,
        addMarketItem,
        cart,
        addToCart,
        updateCartQuantity,
        removeFromCart,
        clearCart,
        marketOrders,
        placeMarketOrder,
        updateOrderStatus,
        addProductReview,

        transactions,
        addTransaction,
        deleteTransaction,

        weather,
        setWeatherCity,
        weatherAlerts,
        dismissAlert,
        dismissAllWeatherAlerts,
        dismissAllUrgentAlerts,
        restoreDismissedAlerts,
        dismissedUrgentCount,
        liveCropRecommendations,
        weatherAlertThresholds,
        updateWeatherAlertThresholds,
        weatherPushEnabled: weatherPushEnabledState,
        toggleWeatherPushEnabled,
        isWeatherLoading,
        lastWeatherSyncAt,
        weatherError,
        activeWeatherPreset,
        refreshLiveWeather,
        triggerExtremeWeatherPushCheck,
        simulateExtremeWeather,
        dailyWateringReminder,
        updateDailyWateringReminder,
        plantsDueForWatering,
        triggerDailyWateringNotification,
        journalPushEnabled: journalPushEnabledState,
        toggleJournalPushEnabled,
        triggerJournalSmartRemindersPush,
        inAppToast,
        dismissToast,
        workboxSwStatus,
        triggerWorkboxBackgroundCheck,

        weatherPestAlerts,
        dismissPestAlert,
        dismissAllPestAlerts,
        isPestPushEnabled: isPestPushEnabledState,
        togglePestPushNotifications,
        pushNotificationPermission,
        requestPushPermission,
        triggerPestPushCheck,

        farmLocation,
        setFarmLocation,
        farms,
        activeFarm,
        selectFarm,
        addCustomFarm,

        expertThreads,
        unreadExpertCount,
        sendingExpertId,
        sendExpertMessage,
        markExpertThreadRead,
        toggleExpertThreadResolved,
        expertQAQuestions,
        isSubmittingQA,
        createExpertQAQuestion,
        addQAFollowUp,
        toggleQAHelpful,
        toggleQAResolved,
        reloadEncryptedVault,
        resetStateAfterErasure
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
