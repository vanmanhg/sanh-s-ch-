import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { ensureUserProfile } from './firebaseDiagnoses';
import {
  AuthorCommunityRole,
  CommunityPost,
  ForumCategory,
  ForumTradeDetails,
  ForumTradeInquiry,
  PostComment,
  SocialHandlesMap,
  SocialPlatformId,
  UserSocialProfile,
} from '../types';
import { sanitizeSocialHandlesMap } from '../utils/socialPlatforms';

const VALID_CATEGORIES: ForumCategory[] = [
  'qa',
  'seed_exchange',
  'experience',
  'showcase',
  'produce_trade',
];

const VALID_ROLES: AuthorCommunityRole[] = ['farmer', 'expert', 'gardener'];

const sanitizeId = (val: string, prefix: string): string => {
  const cleaned = String(val || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  return cleaned || `${prefix}_${Date.now()}`;
};

const sanitizeText = (val: unknown, fallback: string, maxLen: number): string => {
  const trimmed = typeof val === 'string' ? val.trim() : '';
  return (trimmed || fallback).slice(0, maxLen);
};

const sanitizeTags = (tags: unknown): string[] => {
  if (!Array.isArray(tags)) return [];
  return tags
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .slice(0, 6)
    .map(t => t.trim().slice(0, 40));
};

const sanitizeImageUrls = (urls: unknown): string[] => {
  if (!Array.isArray(urls)) return [];
  return urls
    .filter((u): u is string => typeof u === 'string' && u.trim().length > 0 && u.length <= 220000)
    .slice(0, 4);
};

const normalizeCategory = (val: unknown): ForumCategory => {
  if (typeof val === 'string' && VALID_CATEGORIES.includes(val as ForumCategory)) {
    return val as ForumCategory;
  }
  return 'experience';
};

const normalizeRole = (val: unknown): AuthorCommunityRole => {
  if (typeof val === 'string' && VALID_ROLES.includes(val as AuthorCommunityRole)) {
    return val as AuthorCommunityRole;
  }
  return 'gardener';
};

const sanitizeTradeSummary = (
  trade?: ForumTradeDetails
): Record<string, unknown> | undefined => {
  if (!trade) return undefined;
  const payload: Record<string, unknown> = {
    tradeType: trade.tradeType === 'buy' ? 'buy' : 'sell',
    productName: sanitizeText(trade.productName, 'Nông sản sạch', 140),
    priceVnd: Math.max(0, Math.min(500000000, Math.round(Number(trade.priceVnd) || 0))),
    unit: sanitizeText(trade.unit, 'kg', 40),
    quantityLabel: sanitizeText(trade.quantityLabel, '10 kg', 80),
    tradeStatus:
      trade.tradeStatus === 'reserved' || trade.tradeStatus === 'sold'
        ? trade.tradeStatus
        : 'open',
  };
  if (trade.certification && trade.certification.trim()) {
    payload.certification = trade.certification.trim().slice(0, 60);
  }
  if (trade.harvestDate && trade.harvestDate.trim()) {
    payload.harvestDate = trade.harvestDate.trim().slice(0, 40);
  }
  return payload;
};

export function subscribePublicForumPosts(
  onData: (posts: CommunityPost[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'forumPosts';
  const q = query(collection(db, 'forumPosts'), where('visibility', '==', 'public'));

  return onSnapshot(
    q,
    snapshot => {
      const posts: CommunityPost[] = snapshot.docs.map(snap => {
        const raw = snap.data();
        const createdTs =
          raw.createdAt instanceof Timestamp ? raw.createdAt.toMillis() : Date.now();
        const tsDate = new Date(createdTs);
        const createdLabel = `${tsDate.toLocaleDateString()} ${tsDate.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })}`;

        const rawTrade =
          raw.tradeSummary && typeof raw.tradeSummary === 'object'
            ? (raw.tradeSummary as Record<string, unknown>)
            : undefined;

        const tradeDetails: ForumTradeDetails | undefined = rawTrade
          ? {
              tradeType: rawTrade.tradeType === 'buy' ? 'buy' : 'sell',
              productName: String(rawTrade.productName || ''),
              priceVnd: Number(rawTrade.priceVnd || 0),
              unit: String(rawTrade.unit || 'kg'),
              quantityLabel: String(rawTrade.quantityLabel || ''),
              certification:
                typeof rawTrade.certification === 'string'
                  ? rawTrade.certification
                  : undefined,
              harvestDate:
                typeof rawTrade.harvestDate === 'string' ? rawTrade.harvestDate : undefined,
              tradeStatus:
                rawTrade.tradeStatus === 'reserved' || rawTrade.tradeStatus === 'sold'
                  ? rawTrade.tradeStatus
                  : 'open',
            }
          : undefined;

        const rawSocials =
          raw.socialChannels && typeof raw.socialChannels === 'object'
            ? sanitizeSocialHandlesMap(raw.socialChannels as SocialHandlesMap)
            : undefined;

        return {
          id: snap.id,
          ownerId: String(raw.ownerId || ''),
          category: normalizeCategory(raw.category),
          title: typeof raw.title === 'string' ? raw.title : undefined,
          author: {
            name: String(raw.authorName || 'Gardener'),
            avatar: '',
            badge: String(raw.authorBadge || ''),
            location: String(raw.regionLabel || 'Vietnam'),
            role: normalizeRole(raw.authorRole),
          },
          createdAt: createdLabel,
          createdAtMs: createdTs,
          content: String(raw.content || ''),
          images: Array.isArray(raw.imageUrls)
            ? raw.imageUrls.filter((u): u is string => typeof u === 'string')
            : [],
          tags: Array.isArray(raw.tags)
            ? raw.tags.filter((t): t is string => typeof t === 'string')
            : [],
          likes: typeof raw.likesCount === 'number' ? raw.likesCount : 0,
          sharesCount: typeof raw.sharesCount === 'number' ? raw.sharesCount : 0,
          isSolved: typeof raw.isSolved === 'boolean' ? raw.isSolved : undefined,
          tradeDetails,
          socialChannels: rawSocials,
          isFirestoreSynced: true,
          comments: [],
        };
      });

      posts.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      onData(posts);
    },
    error => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createFirestoreForumPost(
  user: User,
  input: {
    category: ForumCategory;
    title: string;
    content: string;
    authorName: string;
    authorRole: AuthorCommunityRole;
    authorBadge?: string;
    regionLabel: string;
    tags?: string[];
    imageUrls?: string[];
    isSolved?: boolean;
    tradeDetails?: ForumTradeDetails;
    socialChannels?: SocialHandlesMap;
  }
): Promise<string> {
  await ensureUserProfile(user);

  const postId = `post_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `forumPosts/${postId}`;

  const cleanTags = sanitizeTags(input.tags);
  const cleanImages = sanitizeImageUrls(input.imageUrls);
  const cleanSocials = sanitizeSocialHandlesMap(input.socialChannels);
  const cleanTrade = sanitizeTradeSummary(input.tradeDetails);

  const docData: Record<string, unknown> = {
    ownerId: user.uid,
    visibility: 'public',
    category: normalizeCategory(input.category),
    title: sanitizeText(input.title, 'Chia sẻ nông nghiệp', 180),
    content: sanitizeText(input.content, 'Nội dung chia sẻ từ cộng đồng nhà vườn.', 4000),
    authorName: sanitizeText(input.authorName, user.displayName || 'Nhà Nông', 100),
    authorRole: normalizeRole(input.authorRole),
    authorBadge: sanitizeText(input.authorBadge, '', 80),
    regionLabel: sanitizeText(input.regionLabel, 'Việt Nam', 120),
    likesCount: 0,
    commentsCount: 0,
    sharesCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (cleanTags.length > 0) docData.tags = cleanTags;
  if (cleanImages.length > 0) docData.imageUrls = cleanImages;
  if (typeof input.isSolved === 'boolean') docData.isSolved = input.isSolved;
  if (cleanTrade) docData.tradeSummary = cleanTrade;
  if (Object.keys(cleanSocials).length > 0) docData.socialChannels = cleanSocials;

  try {
    await setDoc(doc(db, 'forumPosts', postId), docData);
    return postId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFirestorePostCounters(
  postId: string,
  field: 'likesCount' | 'sharesCount',
  nextValue: number
): Promise<void> {
  const safeId = sanitizeId(postId, 'post');
  const path = `forumPosts/${safeId}`;
  try {
    await updateDoc(doc(db, 'forumPosts', safeId), {
      [field]: Math.max(0, Math.round(nextValue)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleFirestorePostSolved(
  postId: string,
  isSolved: boolean
): Promise<void> {
  const safeId = sanitizeId(postId, 'post');
  const path = `forumPosts/${safeId}`;
  try {
    await updateDoc(doc(db, 'forumPosts', safeId), {
      isSolved,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribePostComments(
  postId: string,
  onData: (comments: PostComment[]) => void,
  onError?: (err: Error) => void
): () => void {
  const safePostId = sanitizeId(postId, 'post');
  const path = `forumPosts/${safePostId}/comments`;
  const q = query(
    collection(db, 'forumPosts', safePostId, 'comments'),
    where('postId', '==', safePostId)
  );

  return onSnapshot(
    q,
    snapshot => {
      const list: PostComment[] = snapshot.docs.map(snap => {
        const raw = snap.data();
        const ts =
          raw.createdAt instanceof Timestamp ? raw.createdAt.toMillis() : Date.now();
        return {
          id: snap.id,
          ownerId: String(raw.ownerId || ''),
          author: String(raw.authorName || 'Farmer'),
          avatar: '',
          content: String(raw.content || ''),
          createdAt: new Date(ts).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
          isExpert: Boolean(raw.isExpert),
          isHelpfulSolution: Boolean(raw.isHelpfulSolution),
          likes: typeof raw.likesCount === 'number' ? raw.likesCount : 0,
          authorRole:
            raw.authorRole === 'ai'
              ? 'ai'
              : normalizeRole(raw.authorRole),
        };
      });
      onData(list);
    },
    error => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createFirestoreComment(
  user: User,
  postId: string,
  currentCommentsCount: number,
  input: {
    authorName: string;
    authorRole: AuthorCommunityRole | 'ai';
    content: string;
    isExpert?: boolean;
    isHelpfulSolution?: boolean;
  }
): Promise<string> {
  await ensureUserProfile(user);
  const safePostId = sanitizeId(postId, 'post');
  const commentId = `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `forumPosts/${safePostId}/comments/${commentId}`;

  const batch = writeBatch(db);
  batch.set(doc(db, 'forumPosts', safePostId, 'comments', commentId), {
    postId: safePostId,
    ownerId: user.uid,
    authorName: sanitizeText(input.authorName, user.displayName || 'Nhà Nông', 100),
    authorRole:
      input.authorRole === 'ai' ? 'ai' : normalizeRole(input.authorRole),
    content: sanitizeText(input.content, 'Bình luận từ cộng đồng.', 2000),
    isExpert: Boolean(input.isExpert),
    isHelpfulSolution: Boolean(input.isHelpfulSolution),
    likesCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'forumPosts', safePostId), {
    commentsCount: Math.max(0, Math.round(currentCommentsCount)) + 1,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return commentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeUserSocialProfile(
  uid: string,
  onData: (profile: UserSocialProfile | null) => void,
  onError?: (err: Error) => void
): () => void {
  const path = `socialProfiles/${uid}`;
  return onSnapshot(
    doc(db, 'socialProfiles', uid),
    snap => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const raw = snap.data();
      onData({
        uid,
        role: normalizeRole(raw.role),
        regionLabel: String(raw.regionLabel || 'Việt Nam'),
        bio: typeof raw.bio === 'string' ? raw.bio : '',
        specialtyCrops: Array.isArray(raw.specialtyCrops)
          ? raw.specialtyCrops.filter((c): c is string => typeof c === 'string')
          : [],
        socialChannels: sanitizeSocialHandlesMap(
          raw.socialChannels as SocialHandlesMap | undefined
        ),
        autoCrossPost: Boolean(raw.autoCrossPost),
      });
    },
    error => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveUserSocialProfile(
  user: User,
  profile: UserSocialProfile
): Promise<void> {
  await ensureUserProfile(user);
  const path = `socialProfiles/${user.uid}`;
  const payload: Record<string, unknown> = {
    uid: user.uid,
    role: normalizeRole(profile.role),
    regionLabel: sanitizeText(profile.regionLabel, 'Việt Nam', 120),
    bio: sanitizeText(profile.bio, '', 280),
    specialtyCrops: sanitizeTags(profile.specialtyCrops),
    socialChannels: sanitizeSocialHandlesMap(profile.socialChannels),
    autoCrossPost: Boolean(profile.autoCrossPost),
    updatedAt: serverTimestamp(),
  };

  const docRef = doc(db, 'socialProfiles', user.uid);
  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, payload);
    } else {
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserTradeInquiries(
  uid: string,
  onData: (items: ForumTradeInquiry[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'tradeInquiries';
  const buyerQ = query(collection(db, 'tradeInquiries'), where('buyerId', '==', uid));
  const sellerQ = query(collection(db, 'tradeInquiries'), where('sellerId', '==', uid));

  let buyerList: ForumTradeInquiry[] = [];
  let sellerList: ForumTradeInquiry[] = [];

  const emitMerged = () => {
    const map = new Map<string, ForumTradeInquiry>();
    [...buyerList, ...sellerList].forEach(item => map.set(item.id, item));
    const merged = Array.from(map.values()).sort(
      (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)
    );
    onData(merged);
  };

  const mapSnapDoc = (snap: { id: string; data: () => Record<string, unknown> }): ForumTradeInquiry => {
    const raw = snap.data();
    const ts =
      raw.createdAt instanceof Timestamp ? raw.createdAt.toMillis() : Date.now();
    return {
      id: snap.id,
      buyerId: String(raw.buyerId || ''),
      sellerId: String(raw.sellerId || ''),
      postId: String(raw.postId || ''),
      buyerName: String(raw.buyerName || ''),
      sellerName: String(raw.sellerName || ''),
      productName: String(raw.productName || ''),
      tradeType: raw.tradeType === 'buy' ? 'buy' : 'sell',
      quantityCount: Number(raw.quantityCount || 1),
      unit: String(raw.unit || 'kg'),
      agreedPriceVnd: Number(raw.agreedPriceVnd || 0),
      totalVnd: Number(raw.totalVnd || 0),
      deliveryMethod:
        raw.deliveryMethod === 'local_delivery' || raw.deliveryMethod === 'express_post'
          ? raw.deliveryMethod
          : 'pickup',
      preferredSocialPlatform: (raw.preferredSocialPlatform as SocialPlatformId | 'in_app') || 'in_app',
      contactNote: typeof raw.contactNote === 'string' ? raw.contactNote : undefined,
      status:
        raw.status === 'accepted' || raw.status === 'completed' || raw.status === 'cancelled'
          ? raw.status
          : 'pending',
      createdAt: new Date(ts).toLocaleString(),
      createdAtMs: ts,
    };
  };

  const unsubBuyer = onSnapshot(
    buyerQ,
    snapshot => {
      buyerList = snapshot.docs.map(d => mapSnapDoc(d));
      emitMerged();
    },
    error => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const unsubSeller = onSnapshot(
    sellerQ,
    snapshot => {
      sellerList = snapshot.docs.map(d => mapSnapDoc(d));
      emitMerged();
    },
    error => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  return () => {
    unsubBuyer();
    unsubSeller();
  };
}

export async function createTradeInquiry(
  user: User,
  input: {
    sellerId: string;
    postId: string;
    sellerName: string;
    productName: string;
    tradeType: 'sell' | 'buy';
    quantityCount: number;
    unit: string;
    agreedPriceVnd: number;
    deliveryMethod: 'pickup' | 'local_delivery' | 'express_post';
    preferredSocialPlatform: SocialPlatformId | 'in_app';
    contactNote?: string;
  }
): Promise<string> {
  await ensureUserProfile(user);
  const inquiryId = `inq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `tradeInquiries/${inquiryId}`;

  const safeQty = Math.max(1, Math.min(100000, Math.round(input.quantityCount || 1)));
  const safePrice = Math.max(0, Math.min(500000000, Math.round(input.agreedPriceVnd || 0)));
  const safeTotal = Math.max(0, Math.min(2000000000, safeQty * safePrice));

  const docData: Record<string, unknown> = {
    buyerId: user.uid,
    sellerId: sanitizeId(input.sellerId || user.uid, 'seller'),
    postId: sanitizeId(input.postId, 'post'),
    buyerName: sanitizeText(user.displayName, 'Nhà Nông Mua Hàng', 100),
    sellerName: sanitizeText(input.sellerName, 'Nhà Vườn', 100),
    productName: sanitizeText(input.productName, 'Nông sản sạch', 140),
    tradeType: input.tradeType === 'buy' ? 'buy' : 'sell',
    quantityCount: safeQty,
    unit: sanitizeText(input.unit, 'kg', 40),
    agreedPriceVnd: safePrice,
    totalVnd: safeTotal,
    deliveryMethod:
      input.deliveryMethod === 'local_delivery' || input.deliveryMethod === 'express_post'
        ? input.deliveryMethod
        : 'pickup',
    preferredSocialPlatform: input.preferredSocialPlatform || 'in_app',
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.contactNote && input.contactNote.trim()) {
    docData.contactNote = input.contactNote.trim().slice(0, 300);
  }

  try {
    await setDoc(doc(db, 'tradeInquiries', inquiryId), docData);
    return inquiryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTradeInquiryStatus(
  inquiryId: string,
  status: 'accepted' | 'completed' | 'cancelled'
): Promise<void> {
  const safeId = sanitizeId(inquiryId, 'inq');
  const path = `tradeInquiries/${safeId}`;
  try {
    await updateDoc(doc(db, 'tradeInquiries', safeId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
