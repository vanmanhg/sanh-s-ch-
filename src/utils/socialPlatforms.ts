import { CommunityPost, SocialHandlesMap, SocialPlatformId } from '../types';

export interface SocialPlatformMeta {
  id: SocialPlatformId;
  name: string;
  shortCode: string;
  brandClass: string;
  softClass: string;
  supportsDirectUrlShare: boolean;
  placeholderHandle: string;
  urlPrefix: string;
}

export const SOCIAL_PLATFORMS: SocialPlatformMeta[] = [
  {
    id: 'facebook',
    name: 'Facebook',
    shortCode: 'FB',
    brandClass: 'bg-blue-600 hover:bg-blue-700 text-white',
    softClass: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
    supportsDirectUrlShare: true,
    placeholderHandle: 'https://facebook.com/vuonxanh or username',
    urlPrefix: 'https://www.facebook.com/'
  },
  {
    id: 'zalo',
    name: 'Zalo',
    shortCode: 'ZL',
    brandClass: 'bg-sky-600 hover:bg-sky-700 text-white',
    softClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    supportsDirectUrlShare: true,
    placeholderHandle: '0912333444 or https://zalo.me/...',
    urlPrefix: 'https://zalo.me/'
  },
  {
    id: 'telegram',
    name: 'Telegram',
    shortCode: 'TG',
    brandClass: 'bg-cyan-600 hover:bg-cyan-700 text-white',
    softClass: 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800',
    supportsDirectUrlShare: true,
    placeholderHandle: '@nongsan_channel or https://t.me/...',
    urlPrefix: 'https://t.me/'
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    shortCode: 'WA',
    brandClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    softClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    supportsDirectUrlShare: true,
    placeholderHandle: '84912333444 or https://wa.me/...',
    urlPrefix: 'https://wa.me/'
  },
  {
    id: 'instagram',
    name: 'Instagram',
    shortCode: 'IG',
    brandClass: 'bg-rose-600 hover:bg-rose-700 text-white',
    softClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    supportsDirectUrlShare: false,
    placeholderHandle: '@organic_farm_vn',
    urlPrefix: 'https://www.instagram.com/'
  },
  {
    id: 'line',
    name: 'LINE',
    shortCode: 'LN',
    brandClass: 'bg-green-600 hover:bg-green-700 text-white',
    softClass: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-950/60 dark:text-green-300 dark:border-green-800',
    supportsDirectUrlShare: true,
    placeholderHandle: '@agri_advisor or https://line.me/ti/p/...',
    urlPrefix: 'https://line.me/ti/p/'
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    shortCode: 'TT',
    brandClass: 'bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200',
    softClass: 'bg-zinc-100 text-zinc-800 border-zinc-300 dark:bg-zinc-800 dark:text-zinc-200 dark:border-zinc-700',
    supportsDirectUrlShare: false,
    placeholderHandle: '@farm_tips_vn',
    urlPrefix: 'https://www.tiktok.com/@'
  }
];

export function sanitizeExternalHttpUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function resolvePlatformProfileUrl(
  platform: SocialPlatformId,
  handleOrUrl?: string | null
): string | null {
  if (!handleOrUrl || typeof handleOrUrl !== 'string') return null;
  const trimmed = handleOrUrl.trim().slice(0, 160);
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    return sanitizeExternalHttpUrl(trimmed);
  }

  // Reject unsafe schemes such as javascript:, data:, vbscript:
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return null;
  }

  const cleanHandle = trimmed.replace(/^@+/, '').replace(/[^\w.\-+]/g, '');
  if (!cleanHandle) return null;

  switch (platform) {
    case 'facebook':
      return `https://www.facebook.com/${encodeURIComponent(cleanHandle)}`;
    case 'zalo':
      return `https://zalo.me/${encodeURIComponent(cleanHandle.replace(/\./g, ''))}`;
    case 'telegram':
      return `https://t.me/${encodeURIComponent(cleanHandle)}`;
    case 'whatsapp': {
      const digits = cleanHandle.replace(/\D/g, '');
      const normalized = digits.startsWith('0') ? `84${digits.slice(1)}` : digits;
      return normalized ? `https://wa.me/${normalized}` : null;
    }
    case 'instagram':
      return `https://www.instagram.com/${encodeURIComponent(cleanHandle)}/`;
    case 'line':
      return `https://line.me/ti/p/~${encodeURIComponent(cleanHandle)}`;
    case 'tiktok':
      return `https://www.tiktok.com/@${encodeURIComponent(cleanHandle)}`;
    default:
      return null;
  }
}

export function sanitizeSocialHandlesMap(
  input?: SocialHandlesMap | null
): SocialHandlesMap {
  const result: SocialHandlesMap = {};
  if (!input || typeof input !== 'object') return result;

  for (const meta of SOCIAL_PLATFORMS) {
    const raw = input[meta.id];
    if (typeof raw === 'string' && raw.trim()) {
      const trimmed = raw.trim().slice(0, 160);
      // Verify it either is valid http(s) URL or non-scheme handle
      if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || sanitizeExternalHttpUrl(trimmed)) {
        result[meta.id] = trimmed;
      }
    }
  }
  return result;
}

export function buildForumPostSocialCaption(
  post: CommunityPost,
  language: string = 'vi'
): string {
  const tagsLine = (post.tags || [])
    .slice(0, 5)
    .map(tag => `#${tag.replace(/\s+/g, '')}`)
    .join(' ');

  if (post.category === 'produce_trade' && post.tradeDetails) {
    const td = post.tradeDetails;
    const priceText = `${td.priceVnd.toLocaleString('vi-VN')} đ/${td.unit}`;
    if (language !== 'vi') {
      return `${td.tradeType === 'sell' ? '[FOR SALE]' : '[WANT TO BUY]'} ${td.productName} · ${priceText} · Qty: ${td.quantityLabel} · Region: ${post.author.location}\n\n${post.content.slice(0, 220)}\n\n${tagsLine} #GreenFarmForum #DirectProduce`.trim();
    }
    return `${td.tradeType === 'sell' ? '[CẦN BÁN NÔNG SẢN]' : '[CẦN THU MUA]'} ${td.productName} · Giá: ${priceText} · SL: ${td.quantityLabel} · Khu vực: ${post.author.location}\n\n${post.content.slice(0, 220)}\n\n${tagsLine} #ChoNongSan #NongTroXanh`.trim();
  }

  const headline = post.title || post.content.slice(0, 80);
  if (language !== 'vi') {
    return `${headline} — shared by ${post.author.name} (${post.author.location})\n\n${post.content.slice(0, 240)}\n\n${tagsLine} #SmartGardening #AgriForum`.trim();
  }
  return `${headline} — chia sẻ bởi ${post.author.name} (${post.author.location})\n\n${post.content.slice(0, 240)}\n\n${tagsLine} #NongTroXanh #DienDanLamVuon`.trim();
}

export function buildPlatformShareUrl(
  platform: SocialPlatformId,
  shareUrl: string,
  caption: string
): string {
  const safeUrl = sanitizeExternalHttpUrl(shareUrl) || 'https://nongtroxanh.app';
  const encodedUrl = encodeURIComponent(safeUrl);
  const encodedText = encodeURIComponent(caption);

  switch (platform) {
    case 'facebook':
      return `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedText}`;
    case 'zalo':
      return `https://zalo.me/share?url=${encodedUrl}&title=${encodedText}`;
    case 'telegram':
      return `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`;
    case 'whatsapp':
      return `https://api.whatsapp.com/send?text=${encodedText}%20${encodedUrl}`;
    case 'line':
      return `https://social-plugins.line.me/lineit/share?url=${encodedUrl}&text=${encodedText}`;
    case 'instagram':
      return 'https://www.instagram.com/';
    case 'tiktok':
      return 'https://www.tiktok.com/upload';
  }
}

export function buildDirectTradeChatUrl(
  platform: SocialPlatformId,
  sellerHandleOrUrl: string | undefined,
  messageText: string
): string | null {
  const baseProfile = resolvePlatformProfileUrl(platform, sellerHandleOrUrl);
  const encodedMsg = encodeURIComponent(messageText);

  if (platform === 'whatsapp') {
    if (baseProfile && baseProfile.startsWith('https://wa.me/')) {
      return `${baseProfile}?text=${encodedMsg}`;
    }
    return `https://api.whatsapp.com/send?text=${encodedMsg}`;
  }
  if (platform === 'telegram' && baseProfile) {
    return baseProfile;
  }
  if (platform === 'line' && !baseProfile) {
    return `https://social-plugins.line.me/lineit/share?text=${encodedMsg}`;
  }
  return baseProfile;
}

export interface CuratedAgriSocialGroup {
  id: string;
  platform: SocialPlatformId;
  name: string;
  focusKey: 'experience' | 'produce_trade' | 'expert_qa';
  region: string;
  memberLabel: string;
  url: string;
}

export const CURATED_AGRI_SOCIAL_COMMUNITIES: CuratedAgriSocialGroup[] = [
  {
    id: 'cg-fb-1',
    platform: 'facebook',
    name: 'Hội Nông Dân Hữu Cơ & Chợ Nông Sản Sạch',
    focusKey: 'produce_trade',
    region: 'Toàn Quốc / Global',
    memberLabel: '48.2K',
    url: 'https://www.facebook.com/groups/organicfarmingcommunity'
  },
  {
    id: 'cg-zalo-1',
    platform: 'zalo',
    name: 'Zalo OA Kết Nối Nhà Vườn & Thu Mua VietGAP',
    focusKey: 'produce_trade',
    region: 'ĐBSCL & Đông Nam Bộ',
    memberLabel: '16.5K',
    url: 'https://zalo.me/'
  },
  {
    id: 'cg-tg-1',
    platform: 'telegram',
    name: 'AgriExpert Telemetry & Crop Pathology Channel',
    focusKey: 'expert_qa',
    region: 'Asia-Pacific',
    memberLabel: '12.4K',
    url: 'https://t.me/s/agricultural_knowledge'
  },
  {
    id: 'cg-wa-1',
    platform: 'whatsapp',
    name: 'Direct Farm Growers & Wholesale Produce Group',
    focusKey: 'produce_trade',
    region: 'Southeast Asia',
    memberLabel: '6.8K',
    url: 'https://chat.whatsapp.com/'
  },
  {
    id: 'cg-ig-1',
    platform: 'instagram',
    name: '@urban.organic.gardens — Balcony & Soil Reels',
    focusKey: 'experience',
    region: 'Urban Growers',
    memberLabel: '31.9K',
    url: 'https://www.instagram.com/'
  },
  {
    id: 'cg-line-1',
    platform: 'line',
    name: 'LINE Smart Agri Advisory & Seed Swap',
    focusKey: 'expert_qa',
    region: 'SEA & Japan',
    memberLabel: '9.3K',
    url: 'https://line.me/'
  },
  {
    id: 'cg-tt-1',
    platform: 'tiktok',
    name: '@nongnghiepxanh.tips — 60s Kỹ Thuật Ủ Phân & Trồng Cây',
    focusKey: 'experience',
    region: 'Việt Nam',
    memberLabel: '84.1K',
    url: 'https://www.tiktok.com/'
  }
];
