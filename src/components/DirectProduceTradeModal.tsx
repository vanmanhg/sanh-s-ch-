import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  MessageCircle,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Truck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import { createTradeInquiry } from '../lib/firebaseForum';
import { CommunityPost, MarketItem, SocialPlatformId } from '../types';
import { buildDirectTradeChatUrl, SOCIAL_PLATFORMS } from '../utils/socialPlatforms';

interface DirectProduceTradeModalProps {
  post: CommunityPost;
  onClose: () => void;
  onInquiryCreated?: (summary: string) => void;
}

export const DirectProduceTradeModal: React.FC<DirectProduceTradeModalProps> = ({
  post,
  onClose,
  onInquiryCreated,
}) => {
  const {
    t,
    localeTag,
    marketItems,
    addToCart,
    addLocalTradeInquiry,
    farmLocation,
  } = useApp();
  const { user } = useFirebaseAuth();

  const trade = post.tradeDetails;
  const [quantityCount, setQuantityCount] = useState<number>(5);
  const [deliveryMethod, setDeliveryMethod] = useState<'pickup' | 'local_delivery' | 'express_post'>('local_delivery');

  const sellerConnectedPlatforms = useMemo(() => {
    const channels = post.socialChannels || {};
    return SOCIAL_PLATFORMS.filter(p => Boolean(channels[p.id]?.trim()));
  }, [post.socialChannels]);

  const [selectedChannel, setSelectedChannel] = useState<SocialPlatformId | 'in_app'>(() => {
    return sellerConnectedPlatforms[0]?.id || 'in_app';
  });
  const [contactNote, setContactNote] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submittedChatUrl, setSubmittedChatUrl] = useState<string | null>(null);
  const [escrowAdded, setEscrowAdded] = useState<boolean>(false);

  if (!trade) return null;

  const safeQty = Math.max(1, Math.min(10000, Math.round(quantityCount || 1)));
  const estimatedTotal = safeQty * (trade.priceVnd || 0);

  const selectedPlatformMeta = SOCIAL_PLATFORMS.find(p => p.id === selectedChannel);

  const directMessageText = `${trade.tradeType === 'sell' ? t('directTradeOrderTag') : t('directTradeOfferTag')} ${trade.productName} - ${t('directTradeQtyShort')}: ${safeQty} ${trade.unit} (${estimatedTotal.toLocaleString(localeTag)} ${t('svcCurrencySymbol')}). ${contactNote ? `${t('directTradeNotePrefix')}: ${contactNote}` : ''}`.trim();

  const computedSocialChatUrl =
    selectedChannel !== 'in_app'
      ? buildDirectTradeChatUrl(
          selectedChannel,
          post.socialChannels?.[selectedChannel],
          directMessageText
        )
      : null;

  const handleSubmitInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    const buyerDisplay = user?.displayName || `${t('forumRoleGardener')} (${farmLocation.address.split(',')[0]})`;

    addLocalTradeInquiry({
      buyerId: user?.uid || 'local-buyer',
      sellerId: post.ownerId || 'seller-community',
      postId: post.id,
      buyerName: buyerDisplay,
      sellerName: post.author.name,
      productName: trade.productName,
      tradeType: trade.tradeType,
      quantityCount: safeQty,
      unit: trade.unit,
      agreedPriceVnd: trade.priceVnd,
      totalVnd: estimatedTotal,
      deliveryMethod,
      preferredSocialPlatform: selectedChannel,
      contactNote: contactNote.trim() || undefined,
    });

    if (user) {
      try {
        await createTradeInquiry(user, {
          sellerId: post.ownerId || user.uid,
          postId: post.id,
          sellerName: post.author.name,
          productName: trade.productName,
          tradeType: trade.tradeType,
          quantityCount: safeQty,
          unit: trade.unit,
          agreedPriceVnd: trade.priceVnd,
          deliveryMethod,
          preferredSocialPlatform: selectedChannel,
          contactNote: contactNote.trim() || undefined,
        });
      } catch (err) {
        console.warn('Firestore trade inquiry sync fallback to local:', err);
      }
    }

    setIsSubmitting(false);
    setSubmittedChatUrl(computedSocialChatUrl || 'done');
    onInquiryCreated?.(t('directTradeSentSuccess'));
  };

  const handleAddToEscrowCart = () => {
    const matched = trade.linkedMarketItemId
      ? marketItems.find(m => m.id === trade.linkedMarketItemId)
      : undefined;

    const itemToAdd: MarketItem = matched && matched.title === trade.productName
      ? matched
      : {
          id: `forum-trade-${post.id}`,
          title: trade.productName,
          category: 'produce',
          price: trade.priceVnd,
          unit: trade.unit,
          sellerName: post.author.name,
          sellerAvatar: post.author.avatar || '',
          sellerPhone: post.socialChannels?.zalo || post.socialChannels?.whatsapp || '',
          sellerZalo: post.socialChannels?.zalo || '',
          sellerBadge: post.author.badge || trade.certification || t('forumRoleFarmer'),
          location: post.author.location,
          rating: 5.0,
          reviewsCount: 1,
          soldCount: 1,
          imageUrl: post.images?.[0] || '',
          description: post.content,
          stock: 100,
          isOrganic: true,
          shippingCarriers: ['ghtk', 'viettel', 'pickup'],
        };

    addToCart(itemToAdd, safeQty);
    setEscrowAdded(true);
    onInquiryCreated?.(t('forumTradeAddedEscrowToast', { name: trade.productName }));
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-zinc-900 rounded-3xl p-5 sm:p-6 max-w-lg w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl space-y-4 my-6"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-zinc-100 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-black text-sm sm:text-base text-zinc-900 dark:text-zinc-100">
                {t('directTradeModalTitle')}
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {post.author.name} · {post.author.location}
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

        {/* Product Summary Banner */}
        <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
              <span>
                {trade.tradeType === 'sell' ? t('forumTradeSellBadge') : t('forumTradeBuyBadge')}
              </span>
              {trade.certification && (
                <>
                  <span>·</span>
                  <span>{trade.certification}</span>
                </>
              )}
            </div>
            <h4 className="font-extrabold text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 truncate">
              {trade.productName}
            </h4>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {trade.quantityLabel}
            </span>
          </div>
          <div className="text-right shrink-0">
            <span className="block font-black text-sm text-emerald-700 dark:text-emerald-400 tabular-nums">
              {trade.priceVnd.toLocaleString(localeTag)} {t('svcCurrencySymbol')}
            </span>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              / {trade.unit}
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmitInquiry} className="space-y-4 text-xs">
          {/* Quantity & Subtotal */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold block mb-1 text-zinc-800 dark:text-zinc-200">
                {t('directTradeQuantityLabel', { unit: trade.unit })}
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setQuantityCount(q => Math.max(1, q - 1))}
                  className="w-8 h-9 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer"
                >
                  -
                </button>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={safeQty}
                  onChange={e => setQuantityCount(Number(e.target.value))}
                  className="w-full h-9 px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-center font-extrabold tabular-nums text-zinc-900 dark:text-zinc-100"
                />
                <button
                  type="button"
                  onClick={() => setQuantityCount(q => Math.min(10000, q + 1))}
                  className="w-8 h-9 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            <div className="p-2.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex flex-col justify-center">
              <span className="text-[11px] text-emerald-800 dark:text-emerald-300 font-semibold">
                {t('directTradeEstimatedTotal')}
              </span>
              <span className="text-base font-black text-emerald-900 dark:text-emerald-100 tabular-nums">
                {estimatedTotal.toLocaleString(localeTag)} {t('svcCurrencySymbol')}
              </span>
            </div>
          </div>

          {/* Delivery method */}
          <div>
            <label className="font-bold block mb-1.5 text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-emerald-600" />
              <span>{t('directTradeDeliveryLabel')}</span>
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'pickup', label: t('directTradeDeliveryPickup') },
                  { id: 'local_delivery', label: t('directTradeDeliveryLocal') },
                  { id: 'express_post', label: t('directTradeDeliveryExpress') },
                ] as const
              ).map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDeliveryMethod(opt.id)}
                  className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold text-center cursor-pointer transition-colors ${
                    deliveryMethod === opt.id
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Social Channel Selector */}
          <div>
            <label className="font-bold block mb-1.5 text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
              <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
              <span>{t('directTradeChannelLabel')}</span>
            </label>

            <div className="flex flex-wrap gap-1.5">
              {sellerConnectedPlatforms.map(platform => (
                <button
                  key={platform.id}
                  type="button"
                  onClick={() => setSelectedChannel(platform.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition-all ${
                    selectedChannel === platform.id
                      ? 'border-emerald-600 ring-1 ring-emerald-500 bg-emerald-50 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-100'
                      : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  <span className={`w-4 h-4 rounded flex items-center justify-center text-[8px] font-black ${platform.brandClass}`}>
                    {platform.shortCode}
                  </span>
                  <span>{platform.name}</span>
                </button>
              ))}

              <button
                type="button"
                onClick={() => setSelectedChannel('in_app')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition-all ${
                  selectedChannel === 'in_app'
                    ? 'border-emerald-600 ring-1 ring-emerald-500 bg-emerald-50 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-100'
                    : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                <span>{t('directTradeChannelInApp')}</span>
              </button>
            </div>
          </div>

          {/* Private note */}
          <div>
            <label className="font-bold block mb-1 text-zinc-800 dark:text-zinc-200">
              {t('directTradeNoteLabel')}
            </label>
            <textarea
              rows={2}
              maxLength={300}
              value={contactNote}
              onChange={e => setContactNote(e.target.value)}
              placeholder={t('directTradeNotePlaceholder')}
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
            />
            <p className="mt-1 flex items-center gap-1 text-[10px] text-zinc-500 dark:text-zinc-400">
              <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
              <span>{t('directTradePrivacyNotice')}</span>
            </p>
          </div>

          {/* Confirmation Feedback + Direct Link */}
          {submittedChatUrl && (
            <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 space-y-2">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200 font-bold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{t('directTradeSentSuccess')}</span>
              </div>
              {submittedChatUrl !== 'done' && (
                <a
                  href={submittedChatUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px]"
                >
                  <span>
                    {selectedPlatformMeta
                      ? t('directTradeSubmitChatBtn', { network: selectedPlatformMeta.name })
                      : t('socialHubJoinGroup')}
                  </span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            {trade.tradeType === 'sell' && (
              <button
                type="button"
                onClick={handleAddToEscrowCart}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 font-bold cursor-pointer hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
              >
                {escrowAdded ? <CheckCircle2 className="w-4 h-4" /> : <ShoppingCart className="w-4 h-4" />}
                <span>{t('directTradeAddToEscrowBtn')}</span>
              </button>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold cursor-pointer disabled:opacity-50"
            >
              <MessageCircle className="w-4 h-4" />
              <span>
                {selectedPlatformMeta && computedSocialChatUrl
                  ? t('directTradeSubmitChatBtn', { network: selectedPlatformMeta.name })
                  : t('directTradeSubmitInAppBtn')}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
