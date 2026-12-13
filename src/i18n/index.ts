import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import vi from './locales/vi.json';
import en from './locales/en.json';
import zh from './locales/zh.json';
import km from './locales/km.json';
import ja from './locales/ja.json';
import th from './locales/th.json';
import ms from './locales/ms.json';
import id from './locales/id.json';
import hi from './locales/hi.json';
import pt from './locales/pt.json';

export const SUPPORTED_LANG_CODES = ['vi', 'en', 'zh', 'km', 'ja', 'th', 'ms', 'id', 'hi', 'pt'] as const;
export type SupportedLangCode = (typeof SUPPORTED_LANG_CODES)[number];

function isSupportedLang(val: unknown): val is SupportedLangCode {
  return (
    val === 'vi' ||
    val === 'en' ||
    val === 'zh' ||
    val === 'km' ||
    val === 'ja' ||
    val === 'th' ||
    val === 'ms' ||
    val === 'id' ||
    val === 'hi' ||
    val === 'pt'
  );
}

function normalizeLangTag(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (lower === 'pt-br' || lower === 'pt_br') return 'pt';
  const prefix = lower.split(/[-_]/)[0];
  if (prefix === 'in') return 'id';
  return prefix;
}

function detectInitialLanguage(): SupportedLangCode {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('nongtro_lang');
      if (isSupportedLang(saved)) return saved;
      if (typeof saved === 'string') {
        const norm = normalizeLangTag(saved);
        if (isSupportedLang(norm)) return norm;
      }
    }
  } catch {}

  try {
    if (typeof navigator !== 'undefined') {
      const candidates = [
        ...(Array.isArray(navigator.languages) ? navigator.languages : []),
        navigator.language,
      ].filter(Boolean);

      for (const cand of candidates) {
        const normalized = normalizeLangTag(cand);
        if (isSupportedLang(normalized)) {
          return normalized;
        }
      }
    }
  } catch {}

  return 'vi';
}

export const resources = {
  vi: { translation: vi },
  en: { translation: en },
  zh: { translation: zh },
  km: { translation: km },
  ja: { translation: ja },
  th: { translation: th },
  ms: { translation: ms },
  id: { translation: id },
  hi: { translation: hi },
  pt: { translation: pt },
} as const;

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources,
    lng: detectInitialLanguage(),
    fallbackLng: 'vi',
    supportedLngs: [...SUPPORTED_LANG_CODES],
    interpolation: {
      escapeValue: false,
    },
    returnNull: false,
    returnEmptyString: false,
  });
}

export default i18n;
