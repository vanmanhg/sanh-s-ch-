import React, { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Share2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CommunityPost, SocialPlatformId } from '../types';
import {
  buildForumPostSocialCaption,
  buildPlatformShareUrl,
  sanitizeExternalHttpUrl,
  SOCIAL_PLATFORMS,
} from '../utils/socialPlatforms';

interface SocialShareModalProps {
  post: CommunityPost;
  onClose: () => void;
  onShared: (postId: string, platform?: SocialPlatformId) => void;
}

export const SocialShareModal: React.FC<SocialShareModalProps> = ({
  post,
  onClose,
  onShared,
}) => {
  const { t, language } = useApp();

  const initialCaption = useMemo(
    () => buildForumPostSocialCaption(post, language),
    [post, language]
  );

  const [caption, setCaption] = useState<string>(initialCaption);
  const [copiedType, setCopiedType] = useState<'link' | 'caption' | null>(null);

  const shareUrl = useMemo(() => {
    const rawHref = typeof window !== 'undefined' ? window.location.href : 'https://nongtroxanh.app';
    return sanitizeExternalHttpUrl(rawHref) || 'https://nongtroxanh.app';
  }, []);

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleCopy = async (kind: 'link' | 'caption') => {
    try {
      const value = kind === 'link' ? shareUrl : `${caption}\n\n${shareUrl}`;
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(value);
      }
      setCopiedType(kind);
      window.setTimeout(() => setCopiedType(null), 2200);
    } catch {
      // Clipboard may be blocked in restricted contexts; ignore silently
    }
  };

  const handleNativeShare = async () => {
    if (!canNativeShare) return;
    try {
      await navigator.share({
        title: post.title || t('forumTitle'),
        text: caption,
        url: shareUrl,
      });
      onShared(post.id);
    } catch {
      // User dismissed share sheet
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-zinc-900 rounded-3xl p-5 sm:p-6 max-w-lg w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl space-y-5 my-6"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-zinc-100 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Share2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-black text-sm sm:text-base text-zinc-900 dark:text-zinc-100">
                {t('socialShareTitle')}
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {t('socialShareSubtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('forumModalCancelBtn')}
            className="p-1.5 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Editable Caption */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
              {t('socialShareCaptionLabel')}
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleCopy('link')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
              >
                {copiedType === 'link' ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600" />
                    <span>{t('socialShareCopiedFeedback')}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>{t('socialShareCopyLinkBtn')}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => handleCopy('caption')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900 cursor-pointer"
              >
                {copiedType === 'caption' ? (
                  <>
                    <Check className="w-3 h-3" />
                    <span>{t('socialShareCopiedFeedback')}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>{t('socialShareCopyCaptionBtn')}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <textarea
            rows={4}
            value={caption}
            onChange={e => setCaption(e.target.value)}
            className="w-full px-3 py-2.5 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs text-zinc-800 dark:text-zinc-100 focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
          />
        </div>

        {/* 7 Platforms Share Grid */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
              {t('socialShareNetworksHeading')}
            </span>
            {canNativeShare && (
              <button
                type="button"
                onClick={handleNativeShare}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[11px] font-bold hover:opacity-90 cursor-pointer"
              >
                <Share2 className="w-3 h-3" />
                <span>{t('socialShareNativeBtn')}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {SOCIAL_PLATFORMS.map(platform => {
              const targetHref = buildPlatformShareUrl(platform.id, shareUrl, caption);
              return (
                <a
                  key={platform.id}
                  href={targetHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    if (!platform.supportsDirectUrlShare) {
                      handleCopy('caption');
                    }
                    onShared(post.id, platform.id);
                  }}
                  className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border text-xs font-bold transition-transform hover:scale-[1.01] ${platform.softClass}`}
                >
                  <span className="flex items-center gap-2">
                    <span className={`w-6 h-6 rounded-lg flex items-center justify-center text-[10px] font-black tracking-tight ${platform.brandClass}`}>
                      {platform.shortCode}
                    </span>
                    <span>{t('socialShareOpenNetwork', { network: platform.name })}</span>
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-75 shrink-0" />
                </a>
              );
            })}
          </div>

          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-800/70 rounded-xl px-3 py-2 border border-zinc-200/70 dark:border-zinc-800">
            {t('socialShareManualHint')}
          </p>
        </div>
      </div>
    </div>
  );
};
