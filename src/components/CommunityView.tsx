import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  Check,
  CheckCircle,
  CheckCircle2,
  Cloud,
  Copy,
  ExternalLink,
  Gift,
  Globe2,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Loader2,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  Search,
  Send,
  Share2,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Store,
  ThumbsUp,
  Users,
  X,
  Heart,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import { FORUM_PRESET_IMAGES } from '../data/mockData';
import {
  createFirestoreComment,
  createFirestoreForumPost,
  subscribePostComments,
  subscribePublicForumPosts,
  subscribeUserSocialProfile,
  subscribeUserTradeInquiries,
  toggleFirestorePostSolved,
  updateFirestorePostCounters,
  updateTradeInquiryStatus,
} from '../lib/firebaseForum';
import {
  AuthorCommunityRole,
  CommunityPost,
  ForumCategory,
  ForumTradeDetails,
  ForumTradeInquiry,
  PostComment,
} from '../types';
import {
  CURATED_AGRI_SOCIAL_COMMUNITIES,
  resolvePlatformProfileUrl,
  sanitizeExternalHttpUrl,
  SOCIAL_PLATFORMS,
} from '../utils/socialPlatforms';
import { DirectProduceTradeModal } from './DirectProduceTradeModal';
import { SocialChannelsModal } from './SocialChannelsModal';
import { SocialShareModal } from './SocialShareModal';

const getInitials = (name: string): string => {
  const parts = String(name || 'NT').trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
};

export const CommunityView: React.FC = () => {
  const {
    t,
    language,
    localeTag,
    posts: localPosts,
    addPost,
    likePost,
    sharePost,
    updatePostTradeStatus,
    togglePostSolved,
    claimPostSeed,
    addComment,
    toggleCommentSolution,
    likeComment,
    farmLocation,
    userSocialProfile,
    updateUserSocialProfile,
    localTradeInquiries,
    updateLocalTradeInquiryStatus,
    addToCart,
    addMarketItem,
    marketItems,
  } = useApp();

  const { user } = useFirebaseAuth();

  // Live Firestore synced states
  const [firestorePosts, setFirestorePosts] = useState<CommunityPost[]>([]);
  const [firestoreCommentsMap, setFirestoreCommentsMap] = useState<Record<string, PostComment[]>>({});
  const [firestoreInquiries, setFirestoreInquiries] = useState<ForumTradeInquiry[]>([]);

  // View & Filter states
  const [viewMode, setViewMode] = useState<'feed' | 'social_hub'>('feed');
  const [activeCategory, setActiveCategory] = useState<ForumCategory | 'all'>('all');
  const [qaStatusFilter, setQaStatusFilter] = useState<'all' | 'unsolved' | 'solved'>('all');
  const [tradeDirectionFilter, setTradeDirectionFilter] = useState<'all' | 'sell' | 'buy'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedTag, setSelectedTag] = useState<string>('all');

  // Modals
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [showSocialChannelsModal, setShowSocialChannelsModal] = useState<boolean>(false);
  const [shareModalPost, setShareModalPost] = useState<CommunityPost | null>(null);
  const [tradeModalPost, setTradeModalPost] = useState<CommunityPost | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [claimedNotice, setClaimedNotice] = useState<{ title: string; phone: string } | null>(null);

  // Toast feedback & fallback tracking for broken external images
  const [toastMsg, setToastMsg] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  // Create Post Form States
  const [postTitle, setPostTitle] = useState<string>('');
  const [postCategory, setPostCategory] = useState<ForumCategory>('produce_trade');
  const [postContent, setPostContent] = useState<string>('');
  const [postTags, setPostTags] = useState<string>(() => t('forumDefaultTags'));
  const [postImageUrls, setPostImageUrls] = useState<string[]>([]);
  const [imageInput, setImageInput] = useState<string>('');
  const [imageUrlError, setImageUrlError] = useState<string | null>(null);
  const [isPublishing, setIsPublishing] = useState<boolean>(false);

  // Produce Trade fields inside Create Post
  const [tradeType, setTradeType] = useState<'sell' | 'buy'>('sell');
  const [tradeProductName, setTradeProductName] = useState<string>('');
  const [tradePriceVnd, setTradePriceVnd] = useState<number>(45000);
  const [tradeUnit, setTradeUnit] = useState<string>('kg');
  const [tradeQuantityLabel, setTradeQuantityLabel] = useState<string>('50 kg');
  const [tradeCert, setTradeCert] = useState<string>('VietGAP');
  const [tradeHarvestDate, setTradeHarvestDate] = useState<string>(() => t('forumDefaultHarvestToday'));
  const [crossListToMarket, setCrossListToMarket] = useState<boolean>(true);

  // Seed Exchange fields inside Create Post
  const [seedName, setSeedName] = useState<string>('');
  const [seedQuantity, setSeedQuantity] = useState<string>(() => t('forumDefaultSeedQty'));
  const [seedMaxClaims, setSeedMaxClaims] = useState<number>(30);
  const [seedDelivery, setSeedDelivery] = useState<'direct' | 'post' | 'both'>('both');
  const [seedPhone, setSeedPhone] = useState<string>('0909.123.456');
  const [seedLocation, setSeedLocation] = useState<string>(farmLocation.address.split(',')[0]);

  // Comments & AI Botanist
  const [activeCommentPostId, setActiveCommentPostId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState<string>('');
  const [commentImageUrl, setCommentImageUrl] = useState<string>('');
  const [isAiDiagnosing, setIsAiDiagnosing] = useState<string | null>(null);

  const showToast = (text: string, tone: 'success' | 'error' = 'success') => {
    setToastMsg({ text, tone });
    window.setTimeout(() => {
      setToastMsg(prev => (prev?.text === text ? null : prev));
    }, 3200);
  };

  // Subscribe to public Firestore forum posts
  useEffect(() => {
    const unsub = subscribePublicForumPosts(
      fetched => setFirestorePosts(fetched),
      () => {
        // Offline / local fallback works seamlessly
      }
    );
    return () => unsub();
  }, []);

  // Subscribe to signed-in user's social profile & direct trade inquiries
  useEffect(() => {
    if (!user) {
      setFirestoreInquiries([]);
      return;
    }
    const unsubProfile = subscribeUserSocialProfile(user.uid, remote => {
      if (remote) {
        updateUserSocialProfile(remote);
      }
    });
    const unsubInquiries = subscribeUserTradeInquiries(user.uid, list => {
      setFirestoreInquiries(list);
    });
    return () => {
      unsubProfile();
      unsubInquiries();
    };
  }, [user?.uid]);

  // Merge Firestore posts with local posts
  const mergedPosts = useMemo(() => {
    const map = new Map<string, CommunityPost>();
    for (const fp of firestorePosts) {
      map.set(fp.id, {
        ...fp,
        comments: firestoreCommentsMap[fp.id] || fp.comments || [],
      });
    }
    for (const lp of localPosts) {
      if (!map.has(lp.id)) {
        map.set(lp.id, lp);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)
    );
  }, [firestorePosts, localPosts, firestoreCommentsMap]);

  // Subscribe to active post comments when viewing a Firestore-synced post
  useEffect(() => {
    if (!activeCommentPostId) return;
    const targetPost = mergedPosts.find(p => p.id === activeCommentPostId);
    if (!targetPost?.isFirestoreSynced) return;

    const unsub = subscribePostComments(activeCommentPostId, comments => {
      setFirestoreCommentsMap(prev => ({
        ...prev,
        [activeCommentPostId]: comments,
      }));
    });
    return () => unsub();
  }, [activeCommentPostId, mergedPosts.length]);

  // Merged Trade Inquiries (Firestore + local)
  const mergedInquiries = useMemo(() => {
    const map = new Map<string, ForumTradeInquiry>();
    for (const fi of firestoreInquiries) {
      map.set(fi.id, fi);
    }
    for (const li of localTradeInquiries) {
      if (!map.has(li.id)) {
        map.set(li.id, li);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)
    );
  }, [firestoreInquiries, localTradeInquiries]);

  // Filter feed posts
  const filteredPosts = useMemo(() => {
    return mergedPosts.filter(post => {
      if (activeCategory !== 'all') {
        const cat = post.category || 'experience';
        if (cat !== activeCategory) return false;
      }

      if (activeCategory === 'qa' || (activeCategory === 'all' && post.category === 'qa')) {
        if (qaStatusFilter === 'unsolved' && post.isSolved) return false;
        if (qaStatusFilter === 'solved' && !post.isSolved) return false;
      }

      if (
        (activeCategory === 'produce_trade' || (activeCategory === 'all' && post.category === 'produce_trade')) &&
        tradeDirectionFilter !== 'all'
      ) {
        if (post.tradeDetails?.tradeType !== tradeDirectionFilter) return false;
      }

      if (selectedTag !== 'all' && !post.tags.includes(selectedTag)) {
        return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = (post.title || '').toLowerCase().includes(q);
        const matchContent = post.content.toLowerCase().includes(q);
        const matchAuthor = post.author.name.toLowerCase().includes(q);
        const matchLocation = post.author.location.toLowerCase().includes(q);
        const matchTags = post.tags.some(tag => tag.toLowerCase().includes(q));
        const matchProduct = post.tradeDetails?.productName.toLowerCase().includes(q);
        const matchSeed = post.seedDetails?.seedName.toLowerCase().includes(q);
        if (
          !matchTitle &&
          !matchContent &&
          !matchAuthor &&
          !matchLocation &&
          !matchTags &&
          !matchProduct &&
          !matchSeed
        ) {
          return false;
        }
      }

      return true;
    });
  }, [mergedPosts, activeCategory, qaStatusFilter, tradeDirectionFilter, selectedTag, searchQuery]);

  const roleLabel = (role?: AuthorCommunityRole): string => {
    if (role === 'expert') return t('forumRoleExpert');
    if (role === 'farmer') return t('forumRoleFarmer');
    return t('forumRoleGardener');
  };

  const connectedChannelsCount = useMemo(
    () =>
      SOCIAL_PLATFORMS.filter(p =>
        Boolean(userSocialProfile.socialChannels?.[p.id]?.trim())
      ).length,
    [userSocialProfile.socialChannels]
  );

  // Create Post handler
  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postContent.trim() || !postTitle.trim()) return;
    setIsPublishing(true);

    const parsedTags = postTags
      .split(',')
      .map(tag => tag.trim().replace(/^#/, ''))
      .filter(Boolean)
      .slice(0, 6);

    const effectiveTags =
      parsedTags.length > 0
        ? parsedTags
        : [
            postCategory === 'produce_trade'
              ? t('forumFallbackTagProduce')
              : postCategory === 'qa'
              ? t('forumFallbackTagQA')
              : postCategory === 'seed_exchange'
              ? t('forumFallbackTagSeed')
              : t('forumFallbackTagExp'),
          ];

    const authorName =
      user?.displayName ||
      `${roleLabel(userSocialProfile.role)} (${userSocialProfile.regionLabel || t('appName')})`;
    const authorRegion =
      userSocialProfile.regionLabel || farmLocation.address.split(',')[0] || t('forumDefaultCountry');

    const attachedSocials =
      userSocialProfile.autoCrossPost !== false ? userSocialProfile.socialChannels : undefined;

    const tradeDetails: ForumTradeDetails | undefined =
      postCategory === 'produce_trade'
        ? {
            tradeType,
            productName: tradeProductName.trim() || postTitle.trim(),
            priceVnd: Math.max(0, Math.round(Number(tradePriceVnd) || 0)),
            unit: tradeUnit.trim() || 'kg',
            quantityLabel: tradeQuantityLabel.trim() || '50 kg',
            certification: tradeCert.trim() || undefined,
            harvestDate: tradeHarvestDate.trim() || undefined,
            tradeStatus: 'open',
          }
        : undefined;

    const seedDetails =
      postCategory === 'seed_exchange'
        ? {
            seedName: seedName.trim() || postTitle.trim(),
            quantity: seedQuantity.trim() || t('forumDefaultSeedQty'),
            deliveryMethod: seedDelivery,
            phone: seedPhone.trim() || '0909.123.456',
            location: seedLocation.trim() || authorRegion,
            claimedCount: 0,
            maxClaims: Math.max(1, Math.min(500, seedMaxClaims || 30)),
          }
        : undefined;

    if (user) {
      try {
        await createFirestoreForumPost(user, {
          category: postCategory,
          title: postTitle.trim(),
          content: postContent.trim(),
          authorName,
          authorRole: userSocialProfile.role || 'farmer',
          authorBadge: roleLabel(userSocialProfile.role),
          regionLabel: authorRegion,
          tags: effectiveTags,
          imageUrls: postImageUrls.slice(0, 4),
          isSolved: postCategory === 'qa' ? false : undefined,
          tradeDetails,
          socialChannels: attachedSocials,
        });
      } catch (err) {
        console.warn('Firestore post publish failed, keeping local post:', err);
        addPost({
          category: postCategory,
          title: postTitle.trim(),
          author: {
            name: authorName,
            avatar: '',
            badge: roleLabel(userSocialProfile.role),
            location: authorRegion,
            role: userSocialProfile.role || 'farmer',
          },
          content: postContent.trim(),
          tags: effectiveTags,
          images: postImageUrls.slice(0, 4),
          isSolved: postCategory === 'qa' ? false : undefined,
          tradeDetails,
          seedDetails,
          socialChannels: attachedSocials,
        });
      }
    } else {
      addPost({
        category: postCategory,
        title: postTitle.trim(),
        author: {
          name: authorName,
          avatar: '',
          badge: roleLabel(userSocialProfile.role),
          location: authorRegion,
          role: userSocialProfile.role || 'farmer',
        },
        content: postContent.trim(),
        tags: effectiveTags,
        images: postImageUrls.slice(0, 4),
        isSolved: postCategory === 'qa' ? false : undefined,
        tradeDetails,
        seedDetails,
        socialChannels: attachedSocials,
      });
    }

    if (postCategory === 'produce_trade' && tradeType === 'sell' && crossListToMarket && tradeDetails) {
      addMarketItem({
        title: tradeDetails.productName,
        category: 'produce',
        price: tradeDetails.priceVnd,
        unit: tradeDetails.unit,
        sellerName: authorName,
        sellerAvatar: '',
        sellerPhone: userSocialProfile.socialChannels?.zalo || userSocialProfile.socialChannels?.whatsapp || '',
        sellerZalo: userSocialProfile.socialChannels?.zalo || '',
        sellerBadge: tradeDetails.certification || roleLabel(userSocialProfile.role),
        location: authorRegion,
        imageUrl: postImageUrls[0] || FORUM_PRESET_IMAGES[0].url,
        description: postContent.trim(),
        stock: 100,
        isOrganic: true,
        shippingCarriers: ['ghtk', 'viettel', 'pickup'],
      });
    }

    setIsPublishing(false);
    setPostTitle('');
    setPostContent('');
    setPostImageUrls([]);
    setImageInput('');
    setTradeProductName('');
    setSeedName('');
    setShowCreateModal(false);
  };

  // Safe image upload + URL append
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    Array.from(files)
      .slice(0, 4 - postImageUrls.length)
      .forEach(file => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            setPostImageUrls(prev => [...prev, reader.result as string].slice(0, 4));
          }
        };
        reader.readAsDataURL(file);
      });
  };

  const handleAddImageUrl = () => {
    const safe = sanitizeExternalHttpUrl(imageInput);
    if (!safe) {
      setImageUrlError(t('forumModalInvalidImageUrl'));
      return;
    }
    setImageUrlError(null);
    setPostImageUrls(prev => [...prev, safe].slice(0, 4));
    setImageInput('');
  };

  // Comments & AI Botanist
  const handleSendComment = async (post: CommunityPost) => {
    const safeCommentImg = commentImageUrl.trim()
      ? sanitizeExternalHttpUrl(commentImageUrl)
      : null;
    if (!commentText.trim() && !safeCommentImg) return;

    const authorName = user?.displayName || t('forumCommentDefaultAuthor');
    const contentToSend = commentText.trim();

    if (post.isFirestoreSynced && user) {
      try {
        await createFirestoreComment(user, post.id, post.comments.length, {
          authorName,
          authorRole: userSocialProfile.role || 'gardener',
          content: contentToSend,
          isExpert: userSocialProfile.role === 'expert',
        });
      } catch {
        addComment(post.id, contentToSend, authorName, {
          images: safeCommentImg ? [safeCommentImg] : [],
        });
      }
    } else {
      addComment(post.id, contentToSend, authorName, {
        isExpert: userSocialProfile.role === 'expert',
        images: safeCommentImg ? [safeCommentImg] : [],
      });
    }

    setCommentText('');
    setCommentImageUrl('');
  };

  const handleAiDiagnose = async (post: CommunityPost) => {
    setIsAiDiagnosing(post.id);
    setActiveCommentPostId(post.id);

    try {
      const prompt = `You are a Senior Botanist & Smart Agronomist (Nong Tro Xanh AI). Analyze and respond to this agricultural forum post strictly in language (${language}):
Title: ${post.title || t('forumAiDefaultHeadline')}
Content: ${post.content}
Topics: ${post.tags.join(', ')}

Respond concisely and practically in 3 sections:
1. Likely root cause diagnosis
2. Immediate organic treatment steps
3. Long-term prevention measures.`;

      const res = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userMessage: prompt }),
      });

      const data = await res.json();
      const replyText =
        data.reply ||
        data.fallbackReply ||
        t('forumAiFallbackReply');

      if (post.isFirestoreSynced && user) {
        await createFirestoreComment(user, post.id, post.comments.length, {
          authorName: 'AI Botanist (Gemini Flash)',
          authorRole: 'ai',
          content: replyText,
          isExpert: true,
          isHelpfulSolution: true,
        }).catch(() => {
          addComment(post.id, replyText, 'AI Botanist (Gemini Flash)', {
            isExpert: true,
            isHelpfulSolution: true,
          });
        });
      } else {
        addComment(post.id, replyText, 'AI Botanist (Gemini Flash)', {
          isExpert: true,
          isHelpfulSolution: true,
        });
      }
    } catch {
      addComment(
        post.id,
        t('forumAiOfflineFallback'),
        'AI Botanist (Gemini Flash)',
        { isExpert: true, isHelpfulSolution: true }
      );
    } finally {
      setIsAiDiagnosing(null);
    }
  };

  const handleLikePost = (post: CommunityPost) => {
    likePost(post.id);
    if (post.isFirestoreSynced && user) {
      const nextLikes = post.isLiked ? Math.max(0, post.likes - 1) : post.likes + 1;
      updateFirestorePostCounters(post.id, 'likesCount', nextLikes).catch(() => {});
    }
  };

  const handlePostShared = (postId: string) => {
    sharePost(postId);
    const post = mergedPosts.find(p => p.id === postId);
    if (post?.isFirestoreSynced && user) {
      updateFirestorePostCounters(post.id, 'sharesCount', (post.sharesCount || 0) + 1).catch(
        () => {}
      );
    }
  };

  const handleToggleSolved = (post: CommunityPost) => {
    togglePostSolved(post.id);
    if (post.isFirestoreSynced && user && post.ownerId === user.uid) {
      toggleFirestorePostSolved(post.id, !post.isSolved).catch(() => {});
    }
  };

  const handleClaimSeed = (post: CommunityPost) => {
    if (!post.seedDetails) return;
    const ok = claimPostSeed(post.id);
    if (ok) {
      setClaimedNotice({
        title: post.seedDetails.seedName,
        phone: post.seedDetails.phone,
      });
    } else {
      showToast(t('forumSeedOutError'), 'error');
    }
  };

  const handleQuickAddToEscrow = (post: CommunityPost) => {
    const trade = post.tradeDetails;
    if (!trade) return;
    const matched = trade.linkedMarketItemId
      ? marketItems.find(m => m.id === trade.linkedMarketItemId)
      : undefined;

    addToCart(
      matched && matched.title === trade.productName
        ? matched
        : {
            id: `forum-trade-${post.id}`,
            title: trade.productName,
            category: 'produce',
            price: trade.priceVnd,
            unit: trade.unit,
            sellerName: post.author.name,
            sellerAvatar: post.author.avatar || '',
            sellerPhone: post.socialChannels?.zalo || '',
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
          },
      1
    );
    showToast(t('forumTradeAddedEscrowToast', { name: trade.productName }), 'success');
  };

  const handleInquiryStatusChange = async (
    inquiry: ForumTradeInquiry,
    nextStatus: 'accepted' | 'completed' | 'cancelled'
  ) => {
    updateLocalTradeInquiryStatus(inquiry.id, nextStatus);
    if (user && inquiry.id.startsWith('inq_')) {
      await updateTradeInquiryStatus(inquiry.id, nextStatus).catch(() => {});
    }
  };

  const produceTradeCount = mergedPosts.filter(p => p.category === 'produce_trade').length;
  const seedSwapCount = mergedPosts.filter(p => p.category === 'seed_exchange').length;
  const pendingInquiriesCount = mergedInquiries.filter(i => i.status === 'pending').length;

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-6 space-y-5">
      {/* Non-blocking Toast */}
      {toastMsg && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-2xl shadow-xl border text-xs font-bold ${
            toastMsg.tone === 'error'
              ? 'bg-red-50 dark:bg-red-950 border-red-300 dark:border-red-800 text-red-800 dark:text-red-200'
              : 'bg-emerald-50 dark:bg-emerald-950 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
          }`}
        >
          {toastMsg.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          )}
          <span>{toastMsg.text}</span>
        </div>
      )}

      {/* FORUM HEADER */}
      <div className="bg-gradient-to-br from-emerald-800 via-teal-800 to-green-900 rounded-3xl p-5 sm:p-7 text-white shadow-lg relative overflow-hidden">
        <div className="absolute -right-10 -bottom-10 opacity-10 pointer-events-none">
          <Users className="w-56 h-56" />
        </div>

        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-emerald-200 text-xs font-bold tracking-wide">
              <Globe2 className="w-3.5 h-3.5" />
              <span>Facebook · Zalo · Telegram · WhatsApp · Instagram · LINE · TikTok</span>
            </div>
            <h1 className="text-xl sm:text-2xl md:text-3xl font-black tracking-tight">
              {t('forumTitle')}
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/90 leading-relaxed">
              {t('forumSubtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowSocialChannelsModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white/15 hover:bg-white/25 text-white border border-white/25 font-bold text-xs rounded-2xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                {t('forumSocialChannelsBtn')} ({connectedChannelsCount}/7)
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white text-emerald-900 hover:bg-emerald-50 font-extrabold text-xs sm:text-sm rounded-2xl shadow-md transition-transform hover:scale-[1.01] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-emerald-700" />
              <span>{t('forumCreatePostBtn')}</span>
            </button>
          </div>
        </div>

        {/* Single-level Metric Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-5 mt-5 border-t border-emerald-700/50 text-xs">
          <div className="bg-white/10 rounded-xl p-2.5 text-center">
            <span className="block text-lg font-black tabular-nums">{mergedPosts.length}</span>
            <span className="text-[11px] text-emerald-200">{t('forumStatDiscussions')}</span>
          </div>
          <div className="bg-white/10 rounded-xl p-2.5 text-center">
            <span className="block text-lg font-black text-amber-300 tabular-nums">
              {produceTradeCount}
            </span>
            <span className="text-[11px] text-emerald-200">{t('forumStatProduceDeals')}</span>
          </div>
          <div className="bg-white/10 rounded-xl p-2.5 text-center">
            <span className="block text-lg font-black text-teal-300 tabular-nums">
              {seedSwapCount}
            </span>
            <span className="text-[11px] text-emerald-200">{t('forumStatSeedSwaps')}</span>
          </div>
          <div className="bg-white/10 rounded-xl p-2.5 text-center">
            <span className="block text-lg font-black text-lime-300 tabular-nums">7</span>
            <span className="text-[11px] text-emerald-200">{t('forumStatConnectedNets')}</span>
          </div>
        </div>
      </div>

      {/* VIEW MODE SWITCH + CATEGORY FILTERS */}
      <div className="bg-white dark:bg-zinc-900 rounded-3xl p-4 border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-zinc-100 dark:border-zinc-800">
          <div className="flex items-center gap-1.5 bg-zinc-100 dark:bg-zinc-800 p-1 rounded-2xl text-xs">
            <button
              type="button"
              onClick={() => setViewMode('feed')}
              className={`px-3.5 py-1.5 rounded-xl font-bold cursor-pointer transition-colors ${
                viewMode === 'feed'
                  ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-300 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              {t('forumViewFeed')}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('social_hub')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold cursor-pointer transition-colors ${
                viewMode === 'social_hub'
                  ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-300 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <span>{t('forumViewSocialHub')}</span>
              {pendingInquiriesCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black tabular-nums">
                  {pendingInquiriesCount}
                </span>
              )}
            </button>
          </div>

          {selectedTag !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedTag('all')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold cursor-pointer"
            >
              <span>
                {t('forumFilterTagActive')}: #{selectedTag}
              </span>
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {viewMode === 'feed' && (
          <>
            {/* Category Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {(
                [
                  { id: 'all', label: t('forumCatAll'), icon: Layers, active: 'bg-emerald-600 text-white' },
                  { id: 'produce_trade', label: t('forumCatProduceTrade'), icon: Store, active: 'bg-green-700 text-white' },
                  { id: 'qa', label: t('forumCatQA'), icon: HelpCircle, active: 'bg-amber-600 text-white' },
                  { id: 'seed_exchange', label: t('forumCatSeedExchange'), icon: Gift, active: 'bg-teal-600 text-white' },
                  { id: 'experience', label: t('forumCatExperience'), icon: Sparkles, active: 'bg-emerald-700 text-white' },
                  { id: 'showcase', label: t('forumCatShowcase'), icon: ImageIcon, active: 'bg-indigo-600 text-white' },
                ] as const
              ).map(cat => {
                const Icon = cat.icon;
                const isActive = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                      isActive
                        ? cat.active
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Search & Secondary Filters */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder={t('forumSearchPlaceholder')}
                  className="w-full pl-9 pr-8 py-2 rounded-xl text-xs bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={t('forumClearFilters')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {(activeCategory === 'produce_trade' || activeCategory === 'all') && (
                <div className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-800 p-1 rounded-xl text-xs shrink-0 self-start sm:self-auto">
                  {(
                    [
                      { id: 'all', label: t('forumTradeFilterAll') },
                      { id: 'sell', label: t('forumTradeFilterSell') },
                      { id: 'buy', label: t('forumTradeFilterBuy') },
                    ] as const
                  ).map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTradeDirectionFilter(opt.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        tradeDirectionFilter === opt.id
                          ? 'bg-white dark:bg-zinc-700 text-emerald-700 dark:text-emerald-300 shadow-2xs font-bold'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {activeCategory === 'qa' && (
                <div className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-800 p-1 rounded-xl text-xs shrink-0 self-start sm:self-auto">
                  <span className="text-[11px] text-zinc-500 px-1 font-medium">
                    {t('forumStatusLabel')}
                  </span>
                  {(
                    [
                      { id: 'all', label: t('forumStatusAll') },
                      { id: 'unsolved', label: t('forumStatusUnsolved') },
                      { id: 'solved', label: t('forumStatusSolved') },
                    ] as const
                  ).map(st => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setQaStatusFilter(st.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        qaStatusFilter === st.id
                          ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-zinc-100 shadow-2xs font-bold'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* SOCIAL HUB & DIRECT INQUIRIES VIEW */}
      {viewMode === 'social_hub' && (
        <div className="space-y-6">
          {/* Direct Trade Inquiries Panel */}
          <div className="bg-white dark:bg-zinc-900 rounded-3xl p-5 sm:p-6 border border-zinc-200 dark:border-zinc-800 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-black text-base text-zinc-900 dark:text-zinc-100">
                  {t('socialHubInquiriesTitle')}
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('socialHubInquiriesSubtitle')}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs font-extrabold tabular-nums text-zinc-700 dark:text-zinc-200">
                {mergedInquiries.length}
              </span>
            </div>

            {mergedInquiries.length === 0 ? (
              <div className="p-6 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/70 dark:border-zinc-800 text-center space-y-2">
                <ShoppingBag className="w-7 h-7 mx-auto text-zinc-400" />
                <p className="text-xs text-zinc-600 dark:text-zinc-300 max-w-md mx-auto">
                  {t('socialHubInquiriesEmpty')}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {mergedInquiries.map(inq => {
                  const statusText =
                    inq.status === 'accepted'
                      ? t('socialHubInquiryStatusAccepted')
                      : inq.status === 'completed'
                      ? t('socialHubInquiryStatusCompleted')
                      : inq.status === 'cancelled'
                      ? t('socialHubInquiryStatusCancelled')
                      : t('socialHubInquiryStatusPending');

                  const statusClass =
                    inq.status === 'accepted'
                      ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                      : inq.status === 'completed'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      : inq.status === 'cancelled'
                      ? 'bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300';

                  return (
                    <div
                      key={inq.id}
                      className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-extrabold text-zinc-900 dark:text-zinc-100">
                            {inq.productName}
                          </span>
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${statusClass}`}>
                            {statusText}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums">
                          {inq.sellerName} · {inq.quantityCount} {inq.unit} ·{' '}
                          <strong className="text-emerald-700 dark:text-emerald-400">
                            {inq.totalVnd.toLocaleString(localeTag)} {t('svcCurrencySymbol')}
                          </strong>{' '}
                          · {inq.preferredSocialPlatform}
                        </p>
                        {inq.contactNote && (
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {inq.contactNote}
                          </p>
                        )}
                      </div>

                      {inq.status !== 'completed' && inq.status !== 'cancelled' && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {inq.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => handleInquiryStatusChange(inq, 'accepted')}
                              className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                            >
                              {t('socialHubInquiryAcceptBtn')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleInquiryStatusChange(inq, 'completed')}
                            className="px-2.5 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-bold text-[11px] cursor-pointer"
                          >
                            {t('socialHubInquiryCompleteBtn')}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleInquiryStatusChange(inq, 'cancelled')}
                            className="px-2.5 py-1.5 rounded-xl bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200 font-bold text-[11px] cursor-pointer"
                          >
                            {t('socialHubInquiryCancelBtn')}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Curated 7-Platform Agricultural Social Communities */}
          <div className="bg-white dark:bg-zinc-900 rounded-3xl p-5 sm:p-6 border border-zinc-200 dark:border-zinc-800 space-y-4">
            <div>
              <h2 className="font-black text-base text-zinc-900 dark:text-zinc-100">
                {t('socialHubGroupsTitle')}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('socialHubGroupsSubtitle')}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {CURATED_AGRI_SOCIAL_COMMUNITIES.map(group => {
                const platformMeta = SOCIAL_PLATFORMS.find(p => p.id === group.platform);
                const focusLabel =
                  group.focusKey === 'produce_trade'
                    ? t('socialHubFocusTrade')
                    : group.focusKey === 'expert_qa'
                    ? t('socialHubFocusQA')
                    : t('socialHubFocusExp');
                const safeUrl = sanitizeExternalHttpUrl(group.url) || 'https://nongtroxanh.app';

                return (
                  <div
                    key={group.id}
                    className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        {platformMeta && (
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-black ${platformMeta.brandClass}`}
                          >
                            {platformMeta.name}
                          </span>
                        )}
                        <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                          {focusLabel}
                        </span>
                      </div>
                      <h3 className="font-extrabold text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 truncate">
                        {group.name}
                      </h3>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                        {group.region} · {group.memberLabel}
                      </p>
                    </div>

                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shrink-0"
                    >
                      <span>{t('socialHubJoinGroup')}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* FEED LIST */}
      {viewMode === 'feed' && (
        <div className="space-y-5">
          {filteredPosts.length === 0 ? (
            <div className="bg-white dark:bg-zinc-900 rounded-3xl p-10 border border-zinc-200 dark:border-zinc-800 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-400">
                <MessageSquare className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-zinc-800 dark:text-zinc-200 text-sm">
                {t('forumNoResultsTitle')}
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
                {t('forumNoResultsDesc')}
              </p>
              <button
                type="button"
                onClick={() => {
                  setActiveCategory('all');
                  setSearchQuery('');
                  setQaStatusFilter('all');
                  setTradeDirectionFilter('all');
                  setSelectedTag('all');
                }}
                className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 cursor-pointer"
              >
                {t('forumClearFilters')}
              </button>
            </div>
          ) : (
            filteredPosts.map(post => {
              const isTrade = post.category === 'produce_trade' && Boolean(post.tradeDetails);
              const isQA = post.category === 'qa';
              const isSeed = post.category === 'seed_exchange' && Boolean(post.seedDetails);
              const isShowcase = post.category === 'showcase';

              const linkedSocials = SOCIAL_PLATFORMS.map(platform => ({
                platform,
                href: resolvePlatformProfileUrl(platform.id, post.socialChannels?.[platform.id]),
              })).filter((entry): entry is { platform: typeof SOCIAL_PLATFORMS[number]; href: string } =>
                Boolean(entry.href)
              );

              const avatarFailed = Boolean(brokenImages[`avatar-${post.id}`]);

              return (
                <article
                  key={post.id}
                  className="bg-white dark:bg-zinc-900 rounded-3xl p-5 sm:p-6 border border-zinc-200 dark:border-zinc-800 shadow-xs hover:border-emerald-300 dark:hover:border-emerald-800 transition-colors space-y-4"
                >
                  {/* Category & Status Row */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 ${
                          isTrade
                            ? 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300'
                            : isQA
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                            : isSeed
                            ? 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300'
                            : isShowcase
                            ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        }`}
                      >
                        {isTrade && <Store className="w-3 h-3" />}
                        {isQA && <HelpCircle className="w-3 h-3" />}
                        {isSeed && <Gift className="w-3 h-3" />}
                        {isShowcase && <ImageIcon className="w-3 h-3" />}
                        {!isTrade && !isQA && !isSeed && !isShowcase && <Sparkles className="w-3 h-3" />}
                        <span>
                          {isTrade
                            ? t('forumCatProduceTrade')
                            : isQA
                            ? t('forumCatQA')
                            : isSeed
                            ? t('forumCatSeedExchange')
                            : isShowcase
                            ? t('forumCatShowcase')
                            : t('forumCatExperience')}
                        </span>
                      </span>

                      {isQA && (
                        <button
                          type="button"
                          onClick={() => handleToggleSolved(post)}
                          title={t('forumToggleSolvedTitle')}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                            post.isSolved
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'bg-zinc-100 dark:bg-zinc-800 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                          }`}
                        >
                          {post.isSolved ? (
                            <>
                              <CheckCircle className="w-3 h-3" />
                              <span>{t('forumSolvedBadge')}</span>
                            </>
                          ) : (
                            <>
                              <AlertCircle className="w-3 h-3" />
                              <span>{t('forumUnsolvedBadge')}</span>
                            </>
                          )}
                        </button>
                      )}

                      {post.isFirestoreSynced && (
                        <span
                          title={t('forumCloudSynced')}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400"
                        >
                          <Cloud className="w-3 h-3" />
                          <span>{t('forumCloudSynced')}</span>
                        </span>
                      )}
                    </div>

                    <span className="text-[11px] text-zinc-400">{post.createdAt}</span>
                  </div>

                  {/* Author Metadata Row (Clean typographic separators) */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {post.author.avatar && !avatarFailed ? (
                        <img
                          src={post.author.avatar}
                          alt={post.author.name}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImages(prev => ({ ...prev, [`avatar-${post.id}`]: true }))
                          }
                          className="w-10 h-10 rounded-full object-cover border border-emerald-500/60 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 font-black text-xs flex items-center justify-center border border-emerald-300 dark:border-emerald-800 shrink-0">
                          {getInitials(post.author.name)}
                        </div>
                      )}

                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-extrabold text-zinc-900 dark:text-zinc-100 truncate">
                          {post.author.name}
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {roleLabel(post.author.role)}
                          </span>
                          {post.author.badge && (
                            <>
                              <span>·</span>
                              <span>{post.author.badge}</span>
                            </>
                          )}
                          <span>·</span>
                          <span className="inline-flex items-center gap-0.5">
                            <MapPin className="w-3 h-3" />
                            <span>{post.author.location}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Author Social Channels Quick Row */}
                    {linkedSocials.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap">
                        {linkedSocials.map(({ platform, href }) => (
                          <a
                            key={platform.id}
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`${platform.name} — ${post.author.name}`}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-black border transition-transform hover:scale-105 ${platform.softClass}`}
                          >
                            {platform.name}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Headline & Body */}
                  {post.title && (
                    <h3 className="text-sm sm:text-base font-extrabold text-zinc-900 dark:text-zinc-100 leading-snug">
                      {post.title}
                    </h3>
                  )}

                  <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                    {post.content}
                  </p>

                  {/* PRODUCE DIRECT TRADE CARD */}
                  {isTrade && post.tradeDetails && (
                    <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap text-[11px] font-bold">
                            <span
                              className={`px-2 py-0.5 rounded-md ${
                                post.tradeDetails.tradeType === 'sell'
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-sky-600 text-white'
                              }`}
                            >
                              {post.tradeDetails.tradeType === 'sell'
                                ? t('forumTradeSellBadge')
                                : t('forumTradeBuyBadge')}
                            </span>

                            <span className="px-2 py-0.5 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300">
                              {post.tradeDetails.tradeStatus === 'reserved'
                                ? t('forumTradeStatusReserved')
                                : post.tradeDetails.tradeStatus === 'sold'
                                ? t('forumTradeStatusSold')
                                : t('forumTradeStatusOpen')}
                            </span>

                            {post.tradeDetails.certification && (
                              <span className="text-emerald-800 dark:text-emerald-300">
                                · {post.tradeDetails.certification}
                              </span>
                            )}
                          </div>

                          <h4 className="font-black text-sm text-zinc-900 dark:text-zinc-100">
                            {post.tradeDetails.productName}
                          </h4>

                          <div className="text-[11px] text-zinc-600 dark:text-zinc-400 flex items-center gap-2 flex-wrap">
                            <span>
                              {t('forumTradeQtyLabel')}:{' '}
                              <strong className="text-zinc-800 dark:text-zinc-200 tabular-nums">
                                {post.tradeDetails.quantityLabel}
                              </strong>
                            </span>
                            {post.tradeDetails.harvestDate && (
                              <>
                                <span>·</span>
                                <span>
                                  {t('forumTradeHarvestLabel')}: {post.tradeDetails.harvestDate}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="text-left sm:text-right shrink-0">
                          <div className="text-lg font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {post.tradeDetails.priceVnd.toLocaleString(localeTag)} {t('svcCurrencySymbol')}
                          </div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            / {post.tradeDetails.unit}
                          </div>
                        </div>
                      </div>

                      {/* Trade Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-200/70 dark:border-emerald-900">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setTradeModalPost(post)}
                            disabled={post.tradeDetails.tradeStatus === 'sold'}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                          >
                            <ShoppingBag className="w-3.5 h-3.5" />
                            <span>
                              {post.tradeDetails.tradeType === 'sell'
                                ? t('forumTradeDirectActionBtn')
                                : t('forumTradeRespondBuyBtn')}
                            </span>
                          </button>

                          {post.tradeDetails.tradeType === 'sell' &&
                            post.tradeDetails.tradeStatus !== 'sold' && (
                              <button
                                type="button"
                                onClick={() => handleQuickAddToEscrow(post)}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-xs font-bold hover:bg-emerald-50 dark:hover:bg-emerald-950/60 cursor-pointer"
                              >
                                <ShoppingCart className="w-3.5 h-3.5" />
                                <span>{t('forumTradeAddEscrowBtn')}</span>
                              </button>
                            )}
                        </div>

                        {/* Status quick toggle for local/owner testing */}
                        <div className="flex items-center gap-1 text-[11px]">
                          {post.tradeDetails.tradeStatus === 'open' ? (
                            <>
                              <button
                                type="button"
                                onClick={() => updatePostTradeStatus(post.id, 'reserved')}
                                className="px-2 py-1 rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-800 font-semibold cursor-pointer"
                              >
                                {t('forumTradeMarkReserved')}
                              </button>
                              <button
                                type="button"
                                onClick={() => updatePostTradeStatus(post.id, 'sold')}
                                className="px-2 py-1 rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-800 font-semibold cursor-pointer"
                              >
                                {t('forumTradeMarkSold')}
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => updatePostTradeStatus(post.id, 'open')}
                              className="px-2 py-1 rounded-lg text-emerald-700 dark:text-emerald-400 hover:bg-white dark:hover:bg-zinc-800 font-bold cursor-pointer"
                            >
                              {t('forumTradeReopen')}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SEED EXCHANGE CARD */}
                  {isSeed && post.seedDetails && (
                    <div className="bg-teal-50/70 dark:bg-teal-950/30 rounded-2xl p-4 border border-teal-200 dark:border-teal-800 space-y-3">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <Gift className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
                          <div>
                            <h4 className="font-extrabold text-xs sm:text-sm text-teal-950 dark:text-teal-100">
                              {t('forumSeedHeading', { name: post.seedDetails.seedName })}
                            </h4>
                            <span className="text-[11px] text-teal-700 dark:text-teal-300">
                              {t('forumSeedQty', { qty: post.seedDetails.quantity })}
                            </span>
                          </div>
                        </div>

                        {post.seedDetails.claimedCount < post.seedDetails.maxClaims ? (
                          <button
                            type="button"
                            onClick={() => handleClaimSeed(post)}
                            className="px-3.5 py-2 bg-teal-600 hover:bg-teal-700 text-white font-extrabold text-xs rounded-xl cursor-pointer inline-flex items-center gap-1.5"
                          >
                            <Gift className="w-3.5 h-3.5" />
                            <span>{t('forumSeedClaimBtn')}</span>
                          </button>
                        ) : (
                          <span className="px-3 py-1.5 bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 font-bold text-xs rounded-xl">
                            {t('forumSeedOutOfStock')}
                          </span>
                        )}
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] text-zinc-600 dark:text-zinc-400 font-medium tabular-nums">
                          <span>{t('forumSeedProgress')}</span>
                          <span className="font-bold text-teal-800 dark:text-teal-300">
                            {t('forumSeedClaimsUnit', {
                              claimed: post.seedDetails.claimedCount,
                              max: post.seedDetails.maxClaims,
                            })}
                          </span>
                        </div>
                        <div className="w-full h-2 bg-teal-100 dark:bg-teal-950 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-teal-500 rounded-full transition-all"
                            style={{
                              width: `${Math.min(
                                100,
                                (post.seedDetails.claimedCount / post.seedDetails.maxClaims) * 100
                              )}%`,
                            }}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] pt-1">
                        <div className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
                          <MapPin className="w-3.5 h-3.5 text-teal-600" />
                          <span>{t('forumSeedRegion', { loc: post.seedDetails.location })}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
                          <Phone className="w-3.5 h-3.5 text-teal-600" />
                          <span>{t('forumSeedContact', { phone: post.seedDetails.phone })}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* PHOTO GALLERY */}
                  {post.images && post.images.length > 0 && (
                    <div
                      className={`grid gap-2 rounded-2xl overflow-hidden ${
                        post.images.length === 1
                          ? 'grid-cols-1'
                          : post.images.length === 2
                          ? 'grid-cols-2'
                          : 'grid-cols-3'
                      }`}
                    >
                      {post.images.map((img, idx) => {
                        const imgKey = `${post.id}-${idx}`;
                        if (brokenImages[imgKey]) {
                          return (
                            <div
                              key={idx}
                              className="h-44 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-zinc-400"
                            >
                              <ImageIcon className="w-8 h-8" />
                            </div>
                          );
                        }
                        return (
                          <div
                            key={idx}
                            onClick={() => setPreviewImageUrl(img)}
                            className="group relative cursor-pointer overflow-hidden rounded-xl bg-zinc-100 dark:bg-zinc-800"
                          >
                            <img
                              src={img}
                              alt={`${post.title || post.author.name} ${idx + 1}`}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenImages(prev => ({ ...prev, [imgKey]: true }))
                              }
                              className={`w-full object-cover group-hover:scale-105 transition-transform duration-300 ${
                                post.images.length === 1 ? 'h-72 sm:h-88' : 'h-40 sm:h-52'
                              }`}
                            />
                            <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold">
                              <span>{t('forumZoomImage')}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Tags */}
                  {post.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {post.tags.map(tag => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setSelectedTag(selectedTag === tag ? 'all' : tag)}
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                            selectedTag === tag
                              ? 'bg-emerald-600 text-white font-bold'
                              : 'bg-zinc-100 dark:bg-zinc-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60'
                          }`}
                        >
                          #{tag}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* ACTION BAR */}
                  <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleLikePost(post)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition-colors cursor-pointer tabular-nums ${
                          post.isLiked
                            ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/40'
                            : 'hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${post.isLiked ? 'fill-rose-500 text-rose-500' : ''}`} />
                        <span>{t('forumLikesCount', { count: post.likes })}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveCommentPostId(activeCommentPostId === post.id ? null : post.id)
                        }
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold transition-colors cursor-pointer tabular-nums ${
                          activeCommentPostId === post.id
                            ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-bold'
                            : 'hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        <MessageSquare className="w-4 h-4" />
                        <span>{t('forumCommentsCount', { count: post.comments.length })}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleAiDiagnose(post)}
                        disabled={isAiDiagnosing === post.id}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                      >
                        {isAiDiagnosing === post.id ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>{t('forumAiAnalyzing')}</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5 text-amber-200" />
                            <span>{t('forumAskAiBtn')}</span>
                          </>
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShareModalPost(post)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 hover:border-emerald-300 dark:hover:border-emerald-700 font-bold text-xs cursor-pointer tabular-nums"
                    >
                      <Share2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>{t('forumShareStudioBtn')}</span>
                      {typeof post.sharesCount === 'number' && post.sharesCount > 0 && (
                        <span className="text-[11px] text-zinc-400">({post.sharesCount})</span>
                      )}
                    </button>
                  </div>

                  {/* COMMENTS DRAWER */}
                  {activeCommentPostId === post.id && (
                    <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 space-y-3">
                      <div className="flex items-center justify-between text-xs font-bold text-zinc-700 dark:text-zinc-300">
                        <span>{t('forumCommentsHeading', { count: post.comments.length })}</span>
                        {isQA && (
                          <span className="text-[11px] text-zinc-400">
                            {t('forumCommentsPickTip')}
                          </span>
                        )}
                      </div>

                      <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                        {post.comments.length === 0 ? (
                          <p className="text-xs text-zinc-400 italic py-2 text-center">
                            {t('forumCommentsEmpty')}
                          </p>
                        ) : (
                          post.comments.map(c => (
                            <div
                              key={c.id}
                              className={`p-3 rounded-2xl text-xs space-y-2 ${
                                c.isHelpfulSolution
                                  ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700'
                                  : c.isExpert
                                  ? 'bg-teal-50/80 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800'
                                  : 'bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-100 dark:border-zinc-800'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <div className="w-7 h-7 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 font-bold text-[10px] flex items-center justify-center shrink-0">
                                    {getInitials(c.author)}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-extrabold text-zinc-800 dark:text-zinc-200">
                                        {c.author}
                                      </span>
                                      {c.isExpert && (
                                        <span className="px-1.5 py-0.5 bg-teal-600 text-white text-[9px] font-bold rounded inline-flex items-center gap-0.5">
                                          <Award className="w-2.5 h-2.5" />
                                          <span>{t('forumCommentExpertBadge')}</span>
                                        </span>
                                      )}
                                      {c.isHelpfulSolution && (
                                        <span className="px-1.5 py-0.5 bg-emerald-600 text-white text-[9px] font-bold rounded inline-flex items-center gap-0.5">
                                          <Check className="w-2.5 h-2.5" />
                                          <span>{t('forumCommentSolutionBadge')}</span>
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-[10px] text-zinc-400">{c.createdAt}</span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => likeComment(post.id, c.id)}
                                    className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer tabular-nums ${
                                      c.isLiked
                                        ? 'text-rose-600 bg-rose-50 dark:bg-rose-950/40'
                                        : 'text-zinc-400 hover:text-zinc-600'
                                    }`}
                                  >
                                    <ThumbsUp className={`w-3 h-3 ${c.isLiked ? 'fill-rose-500' : ''}`} />
                                    <span>{c.likes || 0}</span>
                                  </button>

                                  {isQA && (
                                    <button
                                      type="button"
                                      onClick={() => toggleCommentSolution(post.id, c.id)}
                                      className={`p-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                                        c.isHelpfulSolution
                                          ? 'bg-emerald-600 text-white'
                                          : 'text-zinc-400 hover:text-emerald-600 hover:bg-emerald-50'
                                      }`}
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              <p className="text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line pl-9">
                                {c.content}
                              </p>

                              {c.images && c.images.length > 0 && (
                                <div className="pl-9 pt-1">
                                  <img
                                    src={c.images[0]}
                                    alt={c.author}
                                    referrerPolicy="no-referrer"
                                    onClick={() => setPreviewImageUrl(c.images![0])}
                                    className="w-32 h-24 object-cover rounded-xl cursor-pointer hover:opacity-90 border border-zinc-200 dark:border-zinc-700"
                                  />
                                </div>
                              )}
                            </div>
                          ))
                        )}
                      </div>

                      <div className="space-y-2 pt-2">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={commentText}
                            onChange={e => setCommentText(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                handleSendComment(post);
                              }
                            }}
                            placeholder={t('forumCommentPlaceholder')}
                            className="flex-1 px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                          />
                          <button
                            type="button"
                            onClick={() => handleSendComment(post)}
                            disabled={!commentText.trim() && !commentImageUrl.trim()}
                            className="px-4 py-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 cursor-pointer disabled:opacity-40 flex items-center gap-1 font-bold text-xs"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>{t('forumCommentSend')}</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-2 text-xs">
                          <ImageIcon className="w-3.5 h-3.5 text-zinc-400" />
                          <input
                            type="url"
                            placeholder={t('forumCommentImagePlaceholder')}
                            value={commentImageUrl}
                            onChange={e => setCommentImageUrl(e.target.value)}
                            className="flex-1 px-2.5 py-1 text-[11px] rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* CREATE POST MODAL */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-3xl p-5 sm:p-6 max-w-2xl w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl space-y-4 my-8 max-h-[92vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <Plus className="w-5 h-5 text-emerald-600" />
                <h3 className="font-black text-sm sm:text-base text-zinc-900 dark:text-zinc-100">
                  {t('forumModalCreateTitle')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label={t('forumModalCancelBtn')}
                className="p-1.5 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePost} className="space-y-4 text-xs">
              <div>
                <label className="font-bold block mb-1.5 text-zinc-800 dark:text-zinc-200">
                  {t('forumModalCatLabel')}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(
                    [
                      { id: 'produce_trade', label: t('forumCatProduceTrade'), icon: Store },
                      { id: 'qa', label: t('forumCatQA'), icon: HelpCircle },
                      { id: 'seed_exchange', label: t('forumCatSeedExchange'), icon: Gift },
                      { id: 'experience', label: t('forumCatExperience'), icon: Sparkles },
                      { id: 'showcase', label: t('forumCatShowcase'), icon: ImageIcon },
                    ] as const
                  ).map(cat => {
                    const Icon = cat.icon;
                    const active = postCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setPostCategory(cat.id)}
                        className={`p-2 rounded-xl border text-center transition-colors cursor-pointer ${
                          active
                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-200 font-extrabold'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <Icon className="w-4 h-4 mx-auto mb-1 text-emerald-600 dark:text-emerald-400" />
                        <span className="block text-[10px] leading-tight">{cat.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="font-bold block mb-1 text-zinc-800 dark:text-zinc-200">
                  {t('forumModalTitleLabel')}
                </label>
                <input
                  type="text"
                  required
                  placeholder={t('forumModalTitlePlaceholder')}
                  value={postTitle}
                  onChange={e => setPostTitle(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-xs font-semibold"
                />
              </div>

              {/* Produce Trade Specific Fields */}
              {postCategory === 'produce_trade' && (
                <div className="p-4 bg-emerald-50/70 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200 dark:border-emerald-800 space-y-3">
                  <div className="font-extrabold text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                    <Store className="w-4 h-4 text-emerald-600" />
                    <span>{t('forumTradeFieldsTitle')}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold block mb-1 text-[11px] text-zinc-700 dark:text-zinc-300">
                        {t('forumTradeTypeLabel')}
                      </label>
                      <select
                        value={tradeType}
                        onChange={e => setTradeType(e.target.value as 'sell' | 'buy')}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      >
                        <option value="sell">{t('forumTradeTypeSellOption')}</option>
                        <option value="buy">{t('forumTradeTypeBuyOption')}</option>
                      </select>
                    </div>

                    <div>
                      <label className="font-semibold block mb-1 text-[11px] text-zinc-700 dark:text-zinc-300">
                        {t('forumTradeProductNameLabel')}
                      </label>
                      <input
                        type="text"
                        required
                        value={tradeProductName}
                        onChange={e => setTradeProductName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      />
                    </div>

                    <div>
                      <label className="font-semibold block mb-1 text-[11px] text-zinc-700 dark:text-zinc-300">
                        {t('forumTradePriceLabel')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={tradePriceVnd}
                        onChange={e => setTradePriceVnd(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs tabular-nums"
                      />
                    </div>

                    <div>
                      <label className="font-semibold block mb-1 text-[11px] text-zinc-700 dark:text-zinc-300">
                        {t('forumTradeUnitLabel')}
                      </label>
                      <input
                        type="text"
                        value={tradeUnit}
                        onChange={e => setTradeUnit(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      />
                    </div>

                    <div>
                      <label className="font-semibold block mb-1 text-[11px] text-zinc-700 dark:text-zinc-300">
                        {t('forumTradeStockLabel')}
                      </label>
                      <input
                        type="text"
                        value={tradeQuantityLabel}
                        onChange={e => setTradeQuantityLabel(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      />
                    </div>

                    <div>
                      <label className="font-semibold block mb-1 text-[11px] text-zinc-700 dark:text-zinc-300">
                        {t('forumTradeCertLabel')}
                      </label>
                      <input
                        type="text"
                        value={tradeCert}
                        onChange={e => setTradeCert(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="font-semibold block mb-1 text-[11px] text-zinc-700 dark:text-zinc-300">
                        {t('forumTradeHarvestLabelInput')}
                      </label>
                      <input
                        type="text"
                        value={tradeHarvestDate}
                        onChange={e => setTradeHarvestDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      />
                    </div>
                  </div>

                  {tradeType === 'sell' && (
                    <label className="flex items-center gap-2 text-[11px] font-semibold text-emerald-900 dark:text-emerald-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={crossListToMarket}
                        onChange={e => setCrossListToMarket(e.target.checked)}
                        className="rounded text-emerald-600"
                      />
                      <span>{t('forumTradeCrossMarketLabel')}</span>
                    </label>
                  )}
                </div>
              )}

              {/* Seed Exchange Fields */}
              {postCategory === 'seed_exchange' && (
                <div className="p-3.5 bg-teal-50 dark:bg-teal-950/40 rounded-2xl border border-teal-200 dark:border-teal-800 space-y-3">
                  <div className="font-extrabold text-xs text-teal-900 dark:text-teal-200 flex items-center gap-1.5">
                    <Gift className="w-4 h-4 text-teal-600" />
                    <span>{t('forumSeedFieldsTitle')}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold block mb-1 text-[11px] text-zinc-700 dark:text-zinc-300">
                        {t('forumSeedNameInput')}
                      </label>
                      <input
                        type="text"
                        required
                        value={seedName}
                        onChange={e => setSeedName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1 text-[11px] text-zinc-700 dark:text-zinc-300">
                        {t('forumSeedPackInput')}
                      </label>
                      <input
                        type="text"
                        value={seedQuantity}
                        onChange={e => setSeedQuantity(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1 text-[11px] text-zinc-700 dark:text-zinc-300">
                        {t('forumSeedMaxClaimsInput')}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={seedMaxClaims}
                        onChange={e => setSeedMaxClaims(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1 text-[11px] text-zinc-700 dark:text-zinc-300">
                        {t('forumSeedDeliveryInput')}
                      </label>
                      <select
                        value={seedDelivery}
                        onChange={e => setSeedDelivery(e.target.value as 'direct' | 'post' | 'both')}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      >
                        <option value="both">{t('forumSeedDeliveryBoth')}</option>
                        <option value="direct">{t('forumSeedDeliveryDirect')}</option>
                        <option value="post">{t('forumSeedDeliveryPost')}</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold block mb-1 text-[11px] text-zinc-700 dark:text-zinc-300">
                        {t('forumSeedPhoneInput')}
                      </label>
                      <input
                        type="text"
                        required
                        value={seedPhone}
                        onChange={e => setSeedPhone(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1 text-[11px] text-zinc-700 dark:text-zinc-300">
                        {t('forumSeedLocationInput')}
                      </label>
                      <input
                        type="text"
                        value={seedLocation}
                        onChange={e => setSeedLocation(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="font-bold block mb-1 text-zinc-800 dark:text-zinc-200">
                  {t('forumModalContentLabel')}
                </label>
                <textarea
                  rows={4}
                  required
                  placeholder={t('forumModalContentPlaceholder')}
                  value={postContent}
                  onChange={e => setPostContent(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-xs"
                />
              </div>

              {/* Images */}
              <div className="space-y-2">
                <label className="font-bold block text-zinc-800 dark:text-zinc-200">
                  {t('forumModalImagesLabel')}
                </label>

                {postImageUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2 py-1">
                    {postImageUrls.map((url, idx) => (
                      <div
                        key={idx}
                        className="relative group w-16 h-16 rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-700"
                      >
                        <img
                          src={url}
                          alt={`Upload ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setPostImageUrls(prev => prev.filter((_, itemIdx) => itemIdx !== idx))
                          }
                          className="absolute inset-0 bg-red-600/70 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <input
                    type="url"
                    placeholder={t('forumModalImageUrlPlaceholder')}
                    value={imageInput}
                    onChange={e => {
                      setImageInput(e.target.value);
                      if (imageUrlError) setImageUrlError(null);
                    }}
                    className="flex-1 min-w-[180px] px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddImageUrl}
                    className="px-3 py-2 bg-zinc-200 dark:bg-zinc-700 rounded-xl font-bold text-xs cursor-pointer"
                  >
                    {t('forumModalAddImageUrl')}
                  </button>
                  <label className="px-3 py-2 bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-bold text-xs rounded-xl cursor-pointer hover:bg-emerald-200 flex items-center gap-1">
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>{t('forumModalUploadImage')}</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                {imageUrlError && (
                  <p className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                    {imageUrlError}
                  </p>
                )}

                <div className="flex items-center gap-1.5 flex-wrap pt-1 text-[11px] text-zinc-500">
                  <span>{t('forumModalSamplePhotos')}</span>
                  {FORUM_PRESET_IMAGES.map((sample, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        setPostImageUrls(prev =>
                          prev.includes(sample.url) ? prev : [...prev, sample.url].slice(0, 4)
                        )
                      }
                      className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-emerald-100 dark:hover:bg-emerald-950 cursor-pointer"
                    >
                      + {t(sample.labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="font-bold block mb-1 text-zinc-800 dark:text-zinc-200">
                  {t('forumModalTagsLabel')}
                </label>
                <input
                  type="text"
                  value={postTags}
                  onChange={e => setPostTags(e.target.value)}
                  placeholder={t('forumModalTagsPlaceholder')}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs"
                />
              </div>

              {connectedChannelsCount > 0 && (
                <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-[11px] text-emerald-800 dark:text-emerald-200 font-medium">
                  {t('forumModalAttachSocials', { count: connectedChannelsCount })}
                </div>
              )}

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold cursor-pointer"
                >
                  {t('forumModalCancelBtn')}
                </button>
                <button
                  type="submit"
                  disabled={isPublishing}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white font-extrabold hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                >
                  {t('forumModalPublishBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SEED CLAIM NOTICE MODAL */}
      {claimedNotice && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setClaimedNotice(null)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-3xl p-6 max-w-sm w-full border border-teal-200 dark:border-teal-800 shadow-2xl space-y-4 text-center"
            onClick={e => e.stopPropagation()}
          >
            <div className="w-12 h-12 mx-auto rounded-full bg-teal-100 dark:bg-teal-950 text-teal-600 flex items-center justify-center">
              <Gift className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="font-black text-base text-zinc-900 dark:text-zinc-100">
                {t('forumSeedClaimedModalTitle')}
              </h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                {t('forumSeedClaimedModalDesc', { name: claimedNotice.title })}
              </p>
            </div>

            <div className="p-3 bg-zinc-50 dark:bg-zinc-800 rounded-2xl text-xs space-y-1 text-left">
              <span className="text-[11px] text-zinc-500 font-medium block">
                {t('forumSeedClaimedPhoneNote')}
              </span>
              <div className="flex items-center justify-between font-bold text-teal-700 dark:text-teal-400 text-sm tabular-nums">
                <span>{claimedNotice.phone}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(claimedNotice.phone);
                    showToast(t('forumSeedCopiedPhone'), 'success');
                  }}
                  className="p-1 text-zinc-400 hover:text-zinc-600 cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setClaimedNotice(null)}
              className="w-full py-2.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-bold text-xs cursor-pointer"
            >
              {t('forumSeedClaimedClose')}
            </button>
          </div>
        </div>
      )}

      {/* FULL-IMAGE LIGHTBOX */}
      {previewImageUrl && (
        <div
          onClick={() => setPreviewImageUrl(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 cursor-pointer"
        >
          <div className="relative max-w-3xl w-full max-h-[85vh] flex items-center justify-center">
            <button
              type="button"
              onClick={() => setPreviewImageUrl(null)}
              aria-label={t('forumModalCancelBtn')}
              className="absolute -top-10 right-0 text-white hover:text-zinc-300 p-2 cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>
            <img
              src={previewImageUrl}
              alt={t('forumZoomImage')}
              referrerPolicy="no-referrer"
              className="max-h-[85vh] max-w-full rounded-2xl object-contain shadow-2xl"
            />
          </div>
        </div>
      )}

      {/* MODALS */}
      {showSocialChannelsModal && (
        <SocialChannelsModal
          onClose={() => setShowSocialChannelsModal(false)}
          onSaved={() => showToast(t('socialProfileSavedToast'), 'success')}
        />
      )}

      {shareModalPost && (
        <SocialShareModal
          post={shareModalPost}
          onClose={() => setShareModalPost(null)}
          onShared={postId => handlePostShared(postId)}
        />
      )}

      {tradeModalPost && (
        <DirectProduceTradeModal
          post={tradeModalPost}
          onClose={() => setTradeModalPost(null)}
          onInquiryCreated={msg => showToast(msg, 'success')}
        />
      )}
    </div>
  );
};
