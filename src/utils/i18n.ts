import i18n from '../i18n';
import vi from '../i18n/locales/vi.json';
import en from '../i18n/locales/en.json';
import zh from '../i18n/locales/zh.json';
import km from '../i18n/locales/km.json';
import ja from '../i18n/locales/ja.json';
import th from '../i18n/locales/th.json';
import ms from '../i18n/locales/ms.json';
import id from '../i18n/locales/id.json';
import hi from '../i18n/locales/hi.json';
import pt from '../i18n/locales/pt.json';

export type LanguageCode = 'vi' | 'en' | 'zh' | 'km' | 'ja' | 'th' | 'ms' | 'id' | 'hi' | 'pt';

export interface LanguageOption {
  code: LanguageCode;
  label: string;
  flag: string;
  region: string;
  localeTag: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'vi', label: 'Tiếng Việt', flag: '🇻🇳', region: 'Việt Nam', localeTag: 'vi-VN' },
  { code: 'en', label: 'English', flag: '🇬🇧', region: 'Global', localeTag: 'en-US' },
  { code: 'zh', label: '中文 (简体)', flag: '🇨🇳', region: '中国 / 华人', localeTag: 'zh-CN' },
  { code: 'km', label: 'ភាសាខ្មែរ', flag: '🇰🇭', region: 'កម្ពុជា / Mekong', localeTag: 'km-KH' },
  { code: 'ja', label: '日本語', flag: '🇯🇵', region: '日本 / Smart Agri', localeTag: 'ja-JP' },
  { code: 'th', label: 'ภาษาไทย', flag: '🇹🇭', region: 'ประเทศไทย / ASEAN', localeTag: 'th-TH' },
  { code: 'ms', label: 'Bahasa Melayu', flag: '🇲🇾', region: 'Malaysia / ASEAN', localeTag: 'ms-MY' },
  { code: 'id', label: 'Bahasa Indonesia', flag: '🇮🇩', region: 'Indonesia / Nusantara', localeTag: 'id-ID' },
  { code: 'hi', label: 'हिन्दी', flag: '🇮🇳', region: 'भारत / South Asia', localeTag: 'hi-IN' },
  { code: 'pt', label: 'Português (Brasil)', flag: '🇧🇷', region: 'Brasil / LATAM', localeTag: 'pt-BR' },
];

export const isSupportedLanguage = (val: unknown): val is LanguageCode => {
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
};

export const getLocaleTag = (lang: LanguageCode): string => {
  return SUPPORTED_LANGUAGES.find(l => l.code === lang)?.localeTag || 'vi-VN';
};

function normalizeLangTag(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (lower === 'pt-br' || lower === 'pt_br') return 'pt';
  const prefix = lower.split(/[-_]/)[0];
  if (prefix === 'in') return 'id';
  return prefix;
}

export const detectPreferredLanguage = (): LanguageCode => {
  try {
    const saved = localStorage.getItem('nongtro_lang');
    if (isSupportedLanguage(saved)) return saved;
    if (typeof saved === 'string') {
      const norm = normalizeLangTag(saved);
      if (isSupportedLanguage(norm)) return norm;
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
        if (isSupportedLanguage(normalized)) {
          return normalized;
        }
      }
    }
  } catch {}

  return 'vi';
};

export const translations = {
  vi,
  en,
  zh,
  km,
  ja,
  th,
  ms,
  id,
  hi,
  pt,
} as const;

export type TranslationKey = keyof typeof vi;

export const translate = (
  lang: LanguageCode,
  key: TranslationKey | (string & {}),
  vars?: Record<string, string | number>
): string => {
  const fixedT = i18n.getFixedT(lang);
  return vars ? fixedT(key as string, vars) : fixedT(key as string);
};
