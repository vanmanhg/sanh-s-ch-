import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import { useSecurity } from '../context/SecurityContext';
import { maskAddress, maskName, maskPhone } from '../utils/clientCryptoVault';
import { MarketItem, MarketOrder, ProductReview } from '../types';
import {
  ShoppingBag,
  ShoppingCart,
  Star,
  MapPin,
  CheckCircle2,
  Plus,
  Trash2,
  X,
  Phone,
  MessageCircle,
  Filter,
  Search,
  Truck,
  ShieldCheck,
  CreditCard,
  QrCode,
  DollarSign,
  Package,
  Clock,
  ChevronRight,
  Sparkles,
  Tag,
  ArrowRight,
  Store,
  ThumbsUp,
  Image as ImageIcon,
  Check,
  Percent,
  BadgeAlert,
  Eye,
  EyeOff,
  Lock
} from 'lucide-react';

export const MarketView: React.FC = () => {
  const {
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
    localeTag,
    t
  } = useApp();
  const { user: firebaseUser } = useFirebaseAuth();
  const {
    status: securityStatus,
    piiRevealed,
    requestSecurityVerification,
    toggleRevealPii,
  } = useSecurity();

  // Navigation sub-tab inside Market
  const [activeMarketTab, setActiveMarketTab] = useState<'browse' | 'sell' | 'orders'>('browse');

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'popular' | 'price_asc' | 'price_desc' | 'rating' | 'newest'>('popular');
  const [organicOnly, setOrganicOnly] = useState<boolean>(false);

  // Modals state
  const [selectedProduct, setSelectedProduct] = useState<MarketItem | null>(null);
  const [showCartModal, setShowCartModal] = useState<boolean>(false);
  const [showCheckoutModal, setShowCheckoutModal] = useState<boolean>(false);
  const [checkoutSuccessOrder, setCheckoutSuccessOrder] = useState<MarketOrder | null>(null);

  // Product Review Modal inside Product Detail
  const [showReviewForm, setShowReviewForm] = useState<boolean>(false);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewAuthor, setReviewAuthor] = useState<string>('');
  const [reviewContent, setReviewContent] = useState<string>('');

  // Cart detail product quantity selection
  const [itemDetailQty, setItemDetailQty] = useState<number>(1);

  // Checkout form state (empty until filled by user)
  const [buyerName, setBuyerName] = useState<string>('');
  const [buyerPhone, setBuyerPhone] = useState<string>('');
  const [buyerAddress, setBuyerAddress] = useState<string>('');
  const [buyerNotes, setBuyerNotes] = useState<string>('');

  useEffect(() => {
    if (firebaseUser?.displayName && !buyerName) {
      setBuyerName(firebaseUser.displayName);
    }
  }, [firebaseUser?.displayName]);
  const [selectedCarrier, setSelectedCarrier] = useState<'ghtk' | 'viettel' | 'express' | 'pickup'>('ghtk');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'cod' | 'vietqr' | 'momo' | 'vnpay'>('cod');
  const [voucherCodeInput, setVoucherCodeInput] = useState<string>('');
  const [appliedVoucher, setAppliedVoucher] = useState<{ code: string; discountPercent: number; maxDiscount: number; freeShip?: boolean } | null>(null);
  const [voucherError, setVoucherError] = useState<string | null>(null);

  // New Listing Form state
  const [newTitle, setNewTitle] = useState<string>('');
  const [newCategory, setNewCategory] = useState<MarketItem['category']>('plant');
  const [newPrice, setNewPrice] = useState<number>(50000);
  const [newOriginalPrice, setNewOriginalPrice] = useState<number>(65000);
  const [newUnit, setNewUnit] = useState<string>(() => t('mktDefaultUnit'));
  const [newStock, setNewStock] = useState<number>(20);
  const [newSellerName, setNewSellerName] = useState<string>(() => t('mktDefaultSellerName'));
  const [newSellerPhone, setNewSellerPhone] = useState<string>('0909.123.456');
  const [newSellerZalo, setNewSellerZalo] = useState<string>('0909123456');
  const [newLocation, setNewLocation] = useState<string>(() => t('mktDefaultLocation'));
  const [newDescription, setNewDescription] = useState<string>('');
  const [newIsOrganic, setNewIsOrganic] = useState<boolean>(true);
  const [newImageUrl, setNewImageUrl] = useState<string>('https://images.unsplash.com/photo-1592841200221-a6898f307baa?auto=format&fit=crop&w=600&q=80');
  const [listingSuccess, setListingSuccess] = useState<boolean>(false);

  // Carriers info
  const SHIPPING_CARRIERS = [
    {
      id: 'ghtk' as const,
      name: t('mktCarrierGhtkName'),
      subtitle: t('mktCarrierGhtkSub'),
      fee: 25000,
      estimateDays: t('mktCarrierGhtkEta'),
      icon: '🚚'
    },
    {
      id: 'viettel' as const,
      name: t('mktCarrierViettelName'),
      subtitle: t('mktCarrierViettelSub'),
      fee: 35000,
      estimateDays: t('mktCarrierViettelEta'),
      icon: '⚡'
    },
    {
      id: 'express' as const,
      name: t('mktCarrierExpressName'),
      subtitle: t('mktCarrierExpressSub'),
      fee: 45000,
      estimateDays: t('mktCarrierExpressEta'),
      icon: '🛵'
    },
    {
      id: 'pickup' as const,
      name: t('mktCarrierPickupName'),
      subtitle: t('mktCarrierPickupSub'),
      fee: 0,
      estimateDays: t('mktCarrierPickupEta'),
      icon: '🏡'
    }
  ];

  // Filtered & Sorted items
  const filteredItems = useMemo(() => {
    return marketItems
      .filter(item => {
        if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
        if (organicOnly && !item.isOrganic) return false;
        if (searchQuery.trim() !== '') {
          const q = searchQuery.toLowerCase();
          const matchTitle = item.title.toLowerCase().includes(q);
          const matchDesc = item.description.toLowerCase().includes(q);
          const matchSeller = item.sellerName.toLowerCase().includes(q);
          const matchLocation = item.location.toLowerCase().includes(q);
          if (!matchTitle && !matchDesc && !matchSeller && !matchLocation) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'price_asc') return a.price - b.price;
        if (sortBy === 'price_desc') return b.price - a.price;
        if (sortBy === 'rating') return b.rating - a.rating;
        if (sortBy === 'newest') return b.id.localeCompare(a.id);
        // Default popular
        return (b.soldCount || 0) - (a.soldCount || 0);
      });
  }, [marketItems, selectedCategory, organicOnly, searchQuery, sortBy]);

  // Cart totals calculation
  const cartSubtotal = cart.reduce((sum, c) => sum + c.item.price * c.quantity, 0);
  const selectedCarrierInfo = SHIPPING_CARRIERS.find(c => c.id === selectedCarrier) || SHIPPING_CARRIERS[0];
  const baseShippingFee = appliedVoucher?.freeShip ? 0 : selectedCarrierInfo.fee;

  const voucherDiscount = useMemo(() => {
    if (!appliedVoucher) return 0;
    if (appliedVoucher.discountPercent) {
      const discount = Math.round((cartSubtotal * appliedVoucher.discountPercent) / 100);
      return Math.min(discount, appliedVoucher.maxDiscount);
    }
    return 0;
  }, [appliedVoucher, cartSubtotal]);

  const cartGrandTotal = Math.max(0, cartSubtotal - voucherDiscount + baseShippingFee);

  // Voucher apply handler
  const handleApplyVoucher = (e: React.FormEvent) => {
    e.preventDefault();
    setVoucherError(null);
    const code = voucherCodeInput.trim().toUpperCase();
    if (!code) return;

    if (code === 'VUONXANH10') {
      setAppliedVoucher({
        code: 'VUONXANH10',
        discountPercent: 10,
        maxDiscount: 50000
      });
    } else if (code === 'FREESHIP') {
      setAppliedVoucher({
        code: 'FREESHIP',
        discountPercent: 0,
        maxDiscount: 0,
        freeShip: true
      });
    } else if (code === 'NONGDAN20') {
      setAppliedVoucher({
        code: 'NONGDAN20',
        discountPercent: 20,
        maxDiscount: 80000
      });
    } else {
      setVoucherError(t('mktVoucherInvalid'));
    }
  };

  // Place order handler with optional 2FA transaction step-up verification
  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    if (!buyerName || !buyerPhone || !buyerAddress) {
      return;
    }

    if (securityStatus.totpEnabled && securityStatus.stepUpRequiredForTx) {
      const check = await requestSecurityVerification(
        'market_checkout',
        t('mktConfirmOrder2fa', {
          total: cartGrandTotal.toLocaleString(localeTag),
          currency: t('svcCurrencySymbol')
        })
      );
      if (!check.verified) return;
    }

    const newOrder = placeMarketOrder({
      items: cart.map(c => ({
        item: c.item,
        quantity: c.quantity,
        selectedPrice: c.item.price
      })),
      buyerName,
      buyerPhone,
      buyerAddress,
      shippingCarrier: selectedCarrier,
      shippingFee: baseShippingFee,
      paymentMethod: selectedPaymentMethod,
      paymentStatus: selectedPaymentMethod === 'cod' ? 'pending' : 'escrow_holding',
      orderStatus: 'processing',
      subtotal: cartSubtotal,
      discountAmount: voucherDiscount,
      totalAmount: cartGrandTotal,
      voucherCode: appliedVoucher?.code,
      notes: buyerNotes,
      hasReviewed: false
    });

    setShowCheckoutModal(false);
    setShowCartModal(false);
    setCheckoutSuccessOrder(newOrder);
  };

  // Add review submission
  const handleAddReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct || !reviewContent.trim()) return;

    addProductReview(selectedProduct.id, {
      authorName: reviewAuthor.trim() || t('mktVerifiedBuyerDefault'),
      rating: reviewRating,
      content: reviewContent.trim(),
      verifiedPurchase: true
    });

    // Refresh selectedProduct view
    const updated = marketItems.find(p => p.id === selectedProduct.id);
    if (updated) {
      setSelectedProduct(updated);
    }

    setReviewContent('');
    setShowReviewForm(false);
  };

  // Create new listing handler
  const handleCreateListing = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || newPrice <= 0) return;

    addMarketItem({
      title: newTitle.trim(),
      category: newCategory,
      price: newPrice,
      originalPrice: newOriginalPrice > newPrice ? newOriginalPrice : newPrice,
      unit: newUnit.trim() || t('mktDefaultListingUnit'),
      stock: newStock || 1,
      sellerName: newSellerName.trim() || t('mktDefaultListingSeller'),
      sellerPhone: newSellerPhone.trim(),
      sellerZalo: newSellerZalo.trim() || newSellerPhone.trim(),
      sellerBadge: newIsOrganic ? t('mktBadgeOrganicSeller') : t('mktBadgeMemberSeller'),
      sellerResponseRate: 98,
      sellerJoinYear: 2026,
      location: newLocation.trim() || t('mktNationwide'),
      imageUrl: newImageUrl,
      description: newDescription.trim() || t('mktDefaultListingDesc'),
      isOrganic: newIsOrganic,
      shippingCarriers: ['ghtk', 'viettel', 'express', 'pickup']
    });

    setListingSuccess(true);
    setTimeout(() => {
      setListingSuccess(false);
      setActiveMarketTab('browse');
      // Reset form
      setNewTitle('');
      setNewDescription('');
    }, 1500);
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-6 space-y-6">
      {/* Top Banner & Escrow Guarantee Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-gradient-to-r from-emerald-800 via-teal-800 to-emerald-950 rounded-3xl p-6 text-white shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 -mr-16 -mt-16 w-64 h-64 rounded-full bg-white/10 blur-2xl pointer-events-none" />

        <div className="space-y-2 relative z-10">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-emerald-100 text-xs font-bold">
            <Store className="w-3.5 h-3.5 text-amber-300" />
            <span>{t('mktBannerBadge')}</span>
          </div>
          <h2 className="text-xl sm:text-3xl font-black tracking-tight">
            {t('mktBannerTitle')}
          </h2>
          <p className="text-xs sm:text-sm text-emerald-100/90 max-w-xl leading-relaxed">
            {t('mktBannerDesc')}
          </p>
        </div>

        {/* Quick Tabs & Cart Action */}
        <div className="flex flex-wrap items-center gap-2 relative z-10 w-full md:w-auto">
          <button
            onClick={() => setActiveMarketTab('browse')}
            className={`flex-1 md:flex-initial px-4 py-2.5 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              activeMarketTab === 'browse'
                ? 'bg-white text-emerald-900 shadow-md font-extrabold'
                : 'bg-white/15 text-white hover:bg-white/25'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            <span>{t('mktTabBrowse')}</span>
          </button>

          <button
            onClick={() => setActiveMarketTab('sell')}
            className={`flex-1 md:flex-initial px-4 py-2.5 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              activeMarketTab === 'sell'
                ? 'bg-amber-400 text-amber-950 shadow-md font-extrabold'
                : 'bg-white/15 text-white hover:bg-white/25'
            }`}
          >
            <Plus className="w-4 h-4" />
            <span>{t('mktTabSell')}</span>
          </button>

          <button
            onClick={() => setActiveMarketTab('orders')}
            className={`flex-1 md:flex-initial px-4 py-2.5 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              activeMarketTab === 'orders'
                ? 'bg-white text-emerald-900 shadow-md font-extrabold'
                : 'bg-white/15 text-white hover:bg-white/25'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>{t('mktTabOrders', { count: marketOrders.length })}</span>
          </button>

          {/* Cart Floating Button */}
          <button
            onClick={() => setShowCartModal(true)}
            className="flex-1 md:flex-initial relative flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-400 hover:bg-amber-300 text-amber-950 font-black text-xs rounded-2xl shadow-lg transition-all cursor-pointer"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>{t('mktCartCountBtn', { count: cart.reduce((s, c) => s + c.quantity, 0) })}</span>
            {cart.length > 0 && (
              <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping absolute -top-1 -right-1" />
            )}
          </button>
        </div>
      </div>

      {/* ============================================================== */}
      {/* TAB 1: BROWSE MARKETPLACE */}
      {/* ============================================================== */}
      {activeMarketTab === 'browse' && (
        <div className="space-y-6">
          {/* Search, Filter & Sorters Bar */}
          <div className="bg-white dark:bg-zinc-900 p-4 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row items-center gap-3">
              {/* Search Bar */}
              <div className="relative flex-1 w-full">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder={t('mktSearchPlaceholder')}
                  className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Sorter Selector */}
              <div className="flex items-center gap-2 w-full md:w-auto shrink-0">
                <span className="text-xs text-zinc-500 whitespace-nowrap">{t('mktSortLabel')}</span>
                <select
                  value={sortBy}
                  onChange={e => setSortBy(e.target.value as any)}
                  className="flex-1 md:flex-initial py-2 px-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer focus:outline-none"
                >
                  <option value="popular">{t('mktSortPopular')}</option>
                  <option value="rating">{t('mktSortRating')}</option>
                  <option value="newest">{t('mktSortNewest')}</option>
                  <option value="price_asc">{t('mktSortPriceAsc')}</option>
                  <option value="price_desc">{t('mktSortPriceDesc')}</option>
                </select>

                {/* Organic Filter Toggle */}
                <button
                  onClick={() => setOrganicOnly(!organicOnly)}
                  className={`px-3 py-2 rounded-2xl text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    organicOnly
                      ? 'bg-emerald-600 text-white'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t('mktOrganicFilter')}</span>
                </button>
              </div>
            </div>

            {/* Category Pills */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
              {[
                { id: 'all', label: t('mktCatAll'), icon: '🌿' },
                { id: 'seed', label: t('mktCatSeed'), icon: '🌱' },
                { id: 'plant', label: t('mktCatPlant'), icon: '🪴' },
                { id: 'fertilizer', label: t('mktCatFertilizer'), icon: '🧪' },
                { id: 'supplies', label: t('mktCatSupplies'), icon: '🪵' },
                { id: 'tool', label: t('mktCatTool'), icon: '✂️' },
                { id: 'produce', label: t('mktCatProduce'), icon: '🍈' }
              ].map(cat => (
                <button
                  key={cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3.5 py-2 rounded-2xl text-xs font-bold whitespace-nowrap cursor-pointer transition-all flex items-center gap-1.5 ${
                    selectedCategory === cat.id
                      ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30 font-extrabold'
                      : 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700/80'
                  }`}
                >
                  <span>{cat.icon}</span>
                  <span>{cat.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Escrow Guarantee Safety Banner */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-gradient-to-r from-emerald-50 via-teal-50 to-sky-50 dark:from-emerald-950/40 dark:via-teal-950/40 dark:to-sky-950/40 rounded-3xl border border-emerald-200 dark:border-emerald-800/60 text-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <strong className="text-zinc-900 dark:text-zinc-100 block">{t('mktSafetyEscrowTitle')}</strong>
                <span className="text-zinc-600 dark:text-zinc-400">{t('mktSafetyEscrowDesc')}</span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-teal-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                <Truck className="w-5 h-5" />
              </div>
              <div>
                <strong className="text-zinc-900 dark:text-zinc-100 block">{t('mktSafetyShipTitle')}</strong>
                <span className="text-zinc-600 dark:text-zinc-400">{t('mktSafetyShipDesc')}</span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                <Star className="w-5 h-5" />
              </div>
              <div>
                <strong className="text-zinc-900 dark:text-zinc-100 block">{t('mktSafetyReviewTitle')}</strong>
                <span className="text-zinc-600 dark:text-zinc-400">{t('mktSafetyReviewDesc')}</span>
              </div>
            </div>
          </div>

          {/* Product Items Grid */}
          {filteredItems.length === 0 ? (
            <div className="bg-white dark:bg-zinc-900 rounded-3xl p-12 text-center border border-dashed border-zinc-300 dark:border-zinc-800 space-y-3">
              <div className="w-16 h-16 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-600 flex items-center justify-center mx-auto">
                <ShoppingBag className="w-8 h-8" />
              </div>
              <h3 className="text-base font-extrabold text-zinc-800 dark:text-zinc-200">
                {t('mktEmptyTitle')}
              </h3>
              <p className="text-xs text-zinc-500 max-w-sm mx-auto">
                {t('mktEmptyDesc')}
              </p>
              <button
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('all');
                  setOrganicOnly(false);
                }}
                className="px-4 py-2 bg-emerald-600 text-white text-xs font-bold rounded-xl hover:bg-emerald-700"
              >
                {t('mktClearFilters')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredItems.map(item => {
                const discountPercent = item.originalPrice && item.originalPrice > item.price
                  ? Math.round(((item.originalPrice - item.price) / item.originalPrice) * 100)
                  : null;

                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      setSelectedProduct(item);
                      setItemDetailQty(1);
                    }}
                    className="group bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 overflow-hidden shadow-xs hover:shadow-xl hover:border-emerald-500/50 transition-all cursor-pointer flex flex-col justify-between"
                  >
                    <div>
                      {/* Product Image & Badges */}
                      <div className="relative h-48 w-full overflow-hidden bg-zinc-100 dark:bg-zinc-800">
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />

                        {/* Top Badges */}
                        <div className="absolute top-2.5 left-2.5 flex flex-col gap-1 items-start">
                          {item.isOrganic && (
                            <span className="px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-emerald-600 text-white backdrop-blur-xs shadow-xs">
                              {t('mktOrganicBadge')}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-black/60 text-white backdrop-blur-xs">
                            {item.unit}
                          </span>
                        </div>

                        {discountPercent && (
                          <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-lg text-[11px] font-black bg-rose-500 text-white shadow-xs">
                            -{discountPercent}%
                          </div>
                        )}
                      </div>

                      {/* Content */}
                      <div className="p-4 space-y-2.5">
                        {/* Title */}
                        <h4 className="font-extrabold text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 line-clamp-2 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                          {item.title}
                        </h4>

                        {/* Price */}
                        <div className="flex items-baseline gap-2">
                          <span className="text-base sm:text-lg font-black text-rose-600 dark:text-rose-400">
                            {item.price.toLocaleString(localeTag)} {t('svcCurrencySymbol')}
                          </span>
                          {item.originalPrice && item.originalPrice > item.price && (
                            <span className="text-xs text-zinc-400 line-through">
                              {item.originalPrice.toLocaleString(localeTag)} {t('svcCurrencySymbol')}
                            </span>
                          )}
                        </div>

                        {/* Seller Rating & Sold count */}
                        <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                          <div className="flex items-center gap-1 font-bold text-amber-500">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            <span>{item.rating}</span>
                            <span className="text-zinc-400 font-normal">({item.reviewsCount})</span>
                          </div>
                          <span>{t('mktSoldCount', { count: item.soldCount || 10 })}</span>
                        </div>

                        {/* Seller name & Location */}
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center justify-between truncate">
                          <span className="truncate font-medium">{item.sellerName}</span>
                          <span className="shrink-0 flex items-center gap-0.5 text-zinc-400 text-[10px]">
                            <MapPin className="w-3 h-3" />
                            {item.location.split(',')[0]}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Quick Action */}
                    <div className="p-3 border-t border-zinc-100 dark:border-zinc-800/80 bg-zinc-50/50 dark:bg-zinc-800/30 flex items-center gap-2">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          addToCart(item, 1);
                        }}
                        className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        <span>{t('mktAddToCart')}</span>
                      </button>

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedProduct(item);
                          setItemDetailQty(1);
                        }}
                        className="p-2 rounded-xl text-zinc-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-zinc-800 transition-colors"
                        title={t('mktViewDetailTitle')}
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: SELL / LIST ITEM (Đăng Bán Sản Phẩm) */}
      {/* ============================================================== */}
      {activeMarketTab === 'sell' && (
        <div className="bg-white dark:bg-zinc-900 rounded-3xl p-6 sm:p-8 border border-zinc-200 dark:border-zinc-800 shadow-sm max-w-3xl mx-auto space-y-6">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200 text-xs font-bold mb-2">
              <Plus className="w-3.5 h-3.5" />
              <span>{t('mktSellBadge')}</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-zinc-100">
              {t('mktSellTitle')}
            </h3>
            <p className="text-xs sm:text-sm text-zinc-500 mt-1">
              {t('mktSellSubtitle')}
            </p>
          </div>

          {listingSuccess && (
            <div className="p-4 rounded-2xl bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200 text-xs font-bold flex items-center gap-2 animate-in fade-in">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>{t('mktListingSuccess')}</span>
            </div>
          )}

          <form onSubmit={handleCreateListing} className="space-y-4 text-xs sm:text-sm">
            {/* Title */}
            <div className="space-y-1">
              <label className="font-bold text-zinc-700 dark:text-zinc-300">
                {t('mktFormTitleLabel')} <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={e => setNewTitle(e.target.value)}
                placeholder={t('mktFormTitlePh')}
                className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {/* Category & Unit */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-bold text-zinc-700 dark:text-zinc-300">
                  {t('mktFormCategoryLabel')} <span className="text-rose-500">*</span>
                </label>
                <select
                  value={newCategory}
                  onChange={e => setNewCategory(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none"
                >
                  <option value="plant">{t('mktCatOptPlant')}</option>
                  <option value="seed">{t('mktCatOptSeed')}</option>
                  <option value="fertilizer">{t('mktCatOptFert')}</option>
                  <option value="supplies">{t('mktCatOptSupp')}</option>
                  <option value="tool">{t('mktCatOptTool')}</option>
                  <option value="produce">{t('mktCatOptProd')}</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-zinc-700 dark:text-zinc-300">
                  {t('mktFormUnitLabel')} <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newUnit}
                  onChange={e => setNewUnit(e.target.value)}
                  placeholder={t('mktFormUnitPh')}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none"
                />
              </div>
            </div>

            {/* Price & Stock */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="font-bold text-zinc-700 dark:text-zinc-300">
                  {t('mktFormPriceLabel')} <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min="1000"
                  step="1000"
                  required
                  value={newPrice}
                  onChange={e => setNewPrice(parseInt(e.target.value, 10) || 0)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-zinc-700 dark:text-zinc-300">
                  {t('mktFormOrigPriceLabel')}
                </label>
                <input
                  type="number"
                  min="0"
                  step="1000"
                  value={newOriginalPrice}
                  onChange={e => setNewOriginalPrice(parseInt(e.target.value, 10) || 0)}
                  placeholder={t('mktFormOrigPricePh')}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-zinc-700 dark:text-zinc-300">
                  {t('mktFormStockLabel')} <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={newStock}
                  onChange={e => setNewStock(parseInt(e.target.value, 10) || 1)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none"
                />
              </div>
            </div>

            {/* Seller Info */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="font-bold text-zinc-700 dark:text-zinc-300">{t('mktFormSellerLabel')}</label>
                <input
                  type="text"
                  required
                  value={newSellerName}
                  onChange={e => setNewSellerName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="font-bold text-zinc-700 dark:text-zinc-300">{t('mktFormPhoneLabel')}</label>
                <input
                  type="text"
                  required
                  value={newSellerPhone}
                  onChange={e => setNewSellerPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="font-bold text-zinc-700 dark:text-zinc-300">{t('mktFormLocationLabel')}</label>
                <input
                  type="text"
                  required
                  value={newLocation}
                  onChange={e => setNewLocation(e.target.value)}
                  placeholder={t('mktFormLocationPh')}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none"
                />
              </div>
            </div>

            {/* Image Presets Selector */}
            <div className="space-y-1">
              <label className="font-bold text-zinc-700 dark:text-zinc-300">{t('mktFormImgLabel')}</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newImageUrl}
                  onChange={e => setNewImageUrl(e.target.value)}
                  placeholder={t('mktFormImgPh')}
                  className="flex-1 px-3.5 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 text-xs focus:outline-none"
                />
              </div>
              {/* Presets */}
              <div className="flex gap-2 pt-1 overflow-x-auto no-scrollbar">
                {[
                  { label: t('mktPresetTomato'), url: 'https://images.unsplash.com/photo-1592841200221-a6898f307baa?auto=format&fit=crop&w=600&q=80' },
                  { label: t('mktPresetPothos'), url: 'https://images.unsplash.com/photo-1614594975525-e45190c55d0b?auto=format&fit=crop&w=600&q=80' },
                  { label: t('mktPresetRose'), url: 'https://images.unsplash.com/photo-1518895949257-7621c3c786d7?auto=format&fit=crop&w=600&q=80' },
                  { label: t('mktPresetMelon'), url: 'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?auto=format&fit=crop&w=600&q=80' },
                  { label: t('mktPresetVermicompost'), url: 'https://images.unsplash.com/photo-1585320806297-9794b3e4eeae?auto=format&fit=crop&w=600&q=80' },
                  { label: t('mktPresetBonsai'), url: 'https://images.unsplash.com/photo-1512428813834-c702c7702b78?auto=format&fit=crop&w=600&q=80' }
                ].map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setNewImageUrl(preset.url)}
                    className="px-2.5 py-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-emerald-100 text-[11px] font-bold text-zinc-600 dark:text-zinc-300 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Description */}
            <div className="space-y-1">
              <label className="font-bold text-zinc-700 dark:text-zinc-300">
                {t('mktFormDescLabel')} <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                required
                value={newDescription}
                onChange={e => setNewDescription(e.target.value)}
                placeholder={t('mktFormDescPh')}
                className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none"
              />
            </div>

            {/* Organic Switch */}
            <div className="flex items-center gap-2 pt-2">
              <input
                type="checkbox"
                id="organicSwitch"
                checked={newIsOrganic}
                onChange={e => setNewIsOrganic(e.target.checked)}
                className="w-4 h-4 text-emerald-600 rounded cursor-pointer"
              />
              <label htmlFor="organicSwitch" className="font-bold text-zinc-800 dark:text-zinc-200 cursor-pointer">
                {t('mktFormOrganicCheck')}
              </label>
            </div>

            {/* Submit */}
            <div className="pt-4">
              <button
                type="submit"
                className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm shadow-lg shadow-emerald-600/30 transition-all cursor-pointer"
              >
                {t('mktFormSubmit')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 3: MY ORDERS (Đơn Hàng Của Tôi) */}
      {/* ============================================================== */}
      {activeMarketTab === 'orders' && (
        <div className="space-y-4 max-w-4xl mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg sm:text-xl font-black text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Package className="w-5 h-5 text-emerald-600" />
              <span>{t('mktOrdersTitle', { count: marketOrders.length })}</span>
            </h3>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => toggleRevealPii(t('secVaultPiiToggleLabel'))}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
              >
                {piiRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{piiRevealed ? t('secMarketPiiHideAction') : t('secMarketPiiRevealAction')}</span>
              </button>
              <span className="text-xs text-zinc-500">Escrow 48h · AES-256-GCM</span>
            </div>
          </div>

          {marketOrders.length === 0 ? (
            <div className="p-12 text-center rounded-3xl bg-white dark:bg-zinc-900 border border-dashed border-zinc-300 dark:border-zinc-800 space-y-3">
              <Package className="w-12 h-12 mx-auto text-zinc-400" />
              <h4 className="font-bold text-sm text-zinc-800 dark:text-zinc-200">{t('mktOrdersEmptyTitle')}</h4>
              <p className="text-xs text-zinc-500">{t('mktOrdersEmptyDesc')}</p>
              <button
                onClick={() => setActiveMarketTab('browse')}
                className="px-4 py-2 bg-emerald-600 text-white font-bold text-xs rounded-xl"
              >
                {t('mktShopNowBtn')}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {marketOrders.map(order => {
                const carrier = SHIPPING_CARRIERS.find(c => c.id === order.shippingCarrier) || SHIPPING_CARRIERS[0];
                return (
                  <div
                    key={order.id}
                    className="p-5 rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4"
                  >
                    {/* Order Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-100 dark:border-zinc-800 text-xs">
                      <div className="flex items-center gap-2">
                        <strong className="font-black text-zinc-900 dark:text-zinc-100 text-sm">{order.id}</strong>
                        <span className="text-zinc-400">|</span>
                        <span className="text-zinc-500">{order.createdAt}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        {/* Escrow Badge */}
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" />
                          <span>{order.escrowProtectionCode}</span>
                        </span>

                        {/* Status Badge */}
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                            order.orderStatus === 'delivered'
                              ? 'bg-emerald-600 text-white'
                              : order.orderStatus === 'shipping'
                              ? 'bg-sky-500 text-white'
                              : 'bg-amber-500 text-white'
                          }`}
                        >
                          {order.orderStatus === 'delivered'
                            ? t('mktOrderDelivered')
                            : order.orderStatus === 'shipping'
                            ? t('mktOrderShipping')
                            : t('mktOrderPreparing')}
                        </span>
                      </div>
                    </div>

                    {/* Progress Stepper Timeline */}
                    <div className="grid grid-cols-4 gap-1 text-center text-[10px] sm:text-xs font-bold pt-1 pb-2">
                      <div className="space-y-1">
                        <div className="h-1.5 rounded-full bg-emerald-500" />
                        <span className="text-emerald-700 dark:text-emerald-400">{t('mktStepPlaced')}</span>
                      </div>
                      <div className="space-y-1">
                        <div className={`h-1.5 rounded-full ${['packing', 'shipping', 'delivered'].includes(order.orderStatus) ? 'bg-emerald-500' : 'bg-zinc-200 dark:bg-zinc-700'}`} />
                        <span className={['packing', 'shipping', 'delivered'].includes(order.orderStatus) ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-400'}>
                          {t('mktStepPacked')}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className={`h-1.5 rounded-full ${['shipping', 'delivered'].includes(order.orderStatus) ? 'bg-emerald-500' : 'bg-zinc-200 dark:bg-zinc-700'}`} />
                        <span className={['shipping', 'delivered'].includes(order.orderStatus) ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-400'}>
                          {t('mktStepShipped')}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className={`h-1.5 rounded-full ${order.orderStatus === 'delivered' ? 'bg-emerald-500' : 'bg-zinc-200 dark:bg-zinc-700'}`} />
                        <span className={order.orderStatus === 'delivered' ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-400'}>
                          {t('mktStepDone')}
                        </span>
                      </div>
                    </div>

                    {/* Items List */}
                    <div className="space-y-2.5">
                      {order.items.map((line, idx) => (
                        <div key={idx} className="flex items-center justify-between gap-3 text-xs">
                          <div className="flex items-center gap-3">
                            <img
                              src={line.item.imageUrl}
                              alt={line.item.title}
                              className="w-12 h-12 rounded-xl object-cover shrink-0 border border-zinc-200 dark:border-zinc-700"
                            />
                            <div>
                              <strong className="text-zinc-900 dark:text-zinc-100 font-extrabold line-clamp-1">
                                {line.item.title}
                              </strong>
                              <span className="text-zinc-500 text-[11px]">
                                {line.selectedPrice.toLocaleString(localeTag)} {t('svcCurrencySymbol')} × {line.quantity}
                              </span>
                            </div>
                          </div>
                          <span className="font-bold text-zinc-900 dark:text-zinc-100 shrink-0">
                            {(line.selectedPrice * line.quantity).toLocaleString(localeTag)} {t('svcCurrencySymbol')}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Shipping & Payment Summary */}
                    <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 text-xs flex flex-wrap items-center justify-between gap-3 border border-zinc-100 dark:border-zinc-800">
                      <div className="space-y-0.5">
                        <span className="text-zinc-500">{t('mktCarrierLabel')}</span>
                        <div className="font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                          <span>{carrier.icon}</span>
                          <span>{carrier.name}</span>
                          <span className="text-emerald-700 dark:text-emerald-400">({order.trackingCode})</span>
                        </div>
                      </div>

                      <div className="space-y-0.5 text-right">
                        <span className="text-zinc-500">{t('mktTotalPaymentLabel')}</span>
                        <div className="text-base font-black text-rose-600 dark:text-rose-400 tabular-nums">
                          {order.totalAmount.toLocaleString(localeTag)} {t('svcCurrencySymbol')}
                        </div>
                      </div>
                    </div>

                    {/* Masked Recipient Contact Info */}
                    <div className="px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-zinc-300">
                      <span className="flex items-center gap-1.5">
                        <Lock className="w-3 h-3 text-emerald-600 shrink-0" />
                        <span>
                          {piiRevealed ? order.buyerName : maskName(order.buyerName)} ·{' '}
                          <span className="font-mono tabular-nums">
                            {piiRevealed ? order.buyerPhone : maskPhone(order.buyerPhone)}
                          </span>{' '}
                          · {piiRevealed ? order.buyerAddress : maskAddress(order.buyerAddress)}
                        </span>
                      </span>
                      {!piiRevealed && (
                        <span className="text-zinc-400">{t('secMarketPiiMaskedBanner')}</span>
                      )}
                    </div>

                    {/* Order Action Buttons */}
                    <div className="pt-2 flex items-center justify-between text-xs">
                      <span className="text-zinc-500 text-[11px]">
                        {t('mktPaymentLabel')} <strong className="uppercase">{order.paymentMethod}</strong> ({order.paymentStatus === 'escrow_holding' ? t('mktEscrowHolding') : t('mktPaidLabel')})
                      </span>

                      <div className="flex items-center gap-2">
                        {order.orderStatus !== 'delivered' && (
                          <button
                            onClick={() => updateOrderStatus(order.id, 'delivered')}
                            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs cursor-pointer transition-colors"
                          >
                            {t('mktMarkDelivered')}
                          </button>
                        )}

                        <button
                          onClick={() => {
                            setSelectedProduct(order.items[0].item);
                            setShowReviewForm(true);
                          }}
                          className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-amber-950 font-bold rounded-xl text-xs cursor-pointer transition-colors"
                        >
                          {t('mktRateSeller')}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* PRODUCT DETAIL & REVIEWS MODAL */}
      {/* ============================================================== */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl max-w-2xl w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Image Header */}
            <div className="relative h-56 sm:h-72 w-full bg-zinc-950">
              <img
                src={selectedProduct.imageUrl}
                alt={selectedProduct.title}
                className="w-full h-full object-cover"
              />
              <button
                onClick={() => setSelectedProduct(null)}
                className="absolute top-3 right-3 p-2 rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between">
                <div className="bg-black/60 backdrop-blur-md px-3.5 py-1.5 rounded-2xl text-white">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    {selectedProduct.category}
                  </span>
                  <div className="flex items-center gap-1.5 text-xs text-amber-300 font-bold">
                    <Star className="w-4 h-4 fill-amber-300" />
                    <span>{selectedProduct.rating}</span>
                    <span className="text-white/80">{t('mktReviewsCountShort', { count: selectedProduct.reviewsCount })}</span>
                  </div>
                </div>

                <div className="bg-rose-600 px-3 py-1.5 rounded-2xl text-white font-black text-sm sm:text-base shadow-md">
                  {selectedProduct.price.toLocaleString(localeTag)} {t('svcCurrencySymbol')} / {selectedProduct.unit}
                </div>
              </div>
            </div>

            {/* Modal Content */}
            <div className="p-5 sm:p-6 space-y-5 max-h-[55vh] overflow-y-auto text-xs sm:text-sm">
              <div>
                <h3 className="text-lg sm:text-xl font-black text-zinc-900 dark:text-zinc-100">
                  {selectedProduct.title}
                </h3>
                <p className="text-zinc-600 dark:text-zinc-300 mt-2 leading-relaxed">
                  {selectedProduct.description}
                </p>
              </div>

              {/* Verified Seller Profile Card */}
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <img
                      src={selectedProduct.sellerAvatar || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=150&q=80'}
                      alt={selectedProduct.sellerName}
                      className="w-12 h-12 rounded-2xl object-cover border border-emerald-500/50"
                    />
                    <div>
                      <div className="flex items-center gap-1.5">
                        <strong className="text-zinc-900 dark:text-zinc-100 font-extrabold text-sm">
                          {selectedProduct.sellerName}
                        </strong>
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                        <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                          {selectedProduct.sellerBadge || t('mktBadgeTrustedSeller')}
                        </span>
                        <span>•</span>
                        <span>{t('mktResponseRate', { rate: selectedProduct.sellerResponseRate || 99 })}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <a
                      href={`tel:${selectedProduct.sellerPhone}`}
                      className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-200 transition-colors"
                      title={t('mktCallSellerTitle')}
                    >
                      <Phone className="w-4 h-4" />
                    </a>
                    <a
                      href={`https://zalo.me/${selectedProduct.sellerZalo}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 rounded-xl bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-200 hover:bg-blue-200 transition-colors"
                      title={t('mktZaloSellerTitle')}
                    >
                      <MessageCircle className="w-4 h-4" />
                    </a>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-zinc-200/60 dark:border-zinc-700/60 text-[11px]">
                  <div>
                    <span className="text-zinc-400 block text-[10px]">{t('mktDetailLocation')}</span>
                    <strong className="text-zinc-700 dark:text-zinc-300">{selectedProduct.location}</strong>
                  </div>
                  <div>
                    <span className="text-zinc-400 block text-[10px]">{t('mktDetailRating')}</span>
                    <strong className="text-amber-500 font-bold">{selectedProduct.rating} ⭐ ({selectedProduct.reviewsCount})</strong>
                  </div>
                  <div>
                    <span className="text-zinc-400 block text-[10px]">{t('mktDetailStock')}</span>
                    <strong className="text-zinc-700 dark:text-zinc-300">{selectedProduct.stock} {selectedProduct.unit}</strong>
                  </div>
                  <div>
                    <span className="text-zinc-400 block text-[10px]">{t('mktDetailInsurance')}</span>
                    <strong className="text-emerald-600 font-bold">Escrow 48h</strong>
                  </div>
                </div>
              </div>

              {/* Specifications Table */}
              {selectedProduct.specifications && (
                <div className="space-y-2">
                  <h4 className="font-extrabold text-zinc-900 dark:text-zinc-100">
                    {t('mktSpecsTitle')}
                  </h4>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {Object.entries(selectedProduct.specifications).map(([key, value]) => (
                      <div key={key} className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-100 dark:border-zinc-700/60">
                        <span className="text-zinc-400 block text-[10px]">{key}</span>
                        <strong className="text-zinc-800 dark:text-zinc-200">{value}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Customer Reviews Section */}
              <div className="space-y-3 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-extrabold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                      <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                      <span>{t('mktCustomerReviewsTitle', { count: selectedProduct.reviews?.length || 0 })}</span>
                    </h4>
                    <span className="text-xs text-zinc-500">{t('mktReviewsRealSubtitle')}</span>
                  </div>

                  <button
                    onClick={() => setShowReviewForm(!showReviewForm)}
                    className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-amber-950 font-bold rounded-xl text-xs cursor-pointer transition-colors"
                  >
                    {showReviewForm ? t('mktCloseReviewForm') : t('mktWriteReviewBtn')}
                  </button>
                </div>

                {/* Review Form */}
                {showReviewForm && (
                  <form onSubmit={handleAddReview} className="p-4 rounded-2xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/40 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-amber-950 dark:text-amber-200">
                        {t('mktYourRatingLabel')}
                      </span>
                      <div className="flex gap-1">
                        {[1, 2, 3, 4, 5].map(star => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => setReviewRating(star)}
                            className="p-1 cursor-pointer"
                          >
                            <Star className={`w-5 h-5 ${star <= reviewRating ? 'fill-amber-400 text-amber-400' : 'text-zinc-300'}`} />
                          </button>
                        ))}
                      </div>
                    </div>

                    <input
                      type="text"
                      value={reviewAuthor}
                      onChange={e => setReviewAuthor(e.target.value)}
                      placeholder={t('mktReviewAuthorPh')}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
                    />

                    <textarea
                      rows={2}
                      required
                      value={reviewContent}
                      onChange={e => setReviewContent(e.target.value)}
                      placeholder={t('mktReviewContentPh')}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
                    />

                    <button
                      type="submit"
                      className="px-4 py-2 bg-emerald-600 text-white font-bold text-xs rounded-xl hover:bg-emerald-700 cursor-pointer"
                    >
                      {t('mktSubmitReviewBtn')}
                    </button>
                  </form>
                )}

                {/* Reviews List */}
                <div className="space-y-2.5">
                  {(selectedProduct.reviews && selectedProduct.reviews.length > 0) ? (
                    selectedProduct.reviews.map(rev => (
                      <div
                        key={rev.id}
                        className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-100 dark:border-zinc-800 space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <strong className="text-zinc-900 dark:text-zinc-100 font-bold">{rev.authorName}</strong>
                            <span className="text-[10px] text-emerald-600 font-bold px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950">
                              {t('mktVerifiedPurchaseBadge')}
                            </span>
                          </div>
                          <span className="text-[10px] text-zinc-400">{rev.date}</span>
                        </div>

                        <div className="flex items-center gap-1">
                          {[...Array(5)].map((_, i) => (
                            <Star
                              key={i}
                              className={`w-3.5 h-3.5 ${i < rev.rating ? 'fill-amber-400 text-amber-400' : 'text-zinc-300'}`}
                            />
                          ))}
                        </div>

                        <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                          {rev.content}
                        </p>

                        {rev.sellerReply && (
                          <div className="p-2 rounded-xl bg-white dark:bg-zinc-900 text-[11px] text-emerald-800 dark:text-emerald-300 border border-zinc-200/60 dark:border-zinc-700">
                            <strong>{t('mktSellerReplyPrefix')}</strong> {rev.sellerReply}
                          </div>
                        )}
                      </div>
                    ))
                  ) : (
                    <p className="text-zinc-400 text-xs italic">{t('mktNoReviewsYet')}</p>
                  )}
                </div>
              </div>
            </div>

            {/* Modal Footer (Add to Cart / Buy Now) */}
            <div className="p-4 bg-zinc-50 dark:bg-zinc-800/50 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-zinc-500 font-semibold">{t('mktQuantityLabel')}</span>
                <div className="flex items-center border border-zinc-300 dark:border-zinc-700 rounded-xl overflow-hidden bg-white dark:bg-zinc-800">
                  <button
                    onClick={() => setItemDetailQty(Math.max(1, itemDetailQty - 1))}
                    className="px-2.5 py-1 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer font-bold"
                  >
                    -
                  </button>
                  <span className="px-3 py-1 text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    {itemDetailQty}
                  </span>
                  <button
                    onClick={() => setItemDetailQty(itemDetailQty + 1)}
                    className="px-2.5 py-1 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer font-bold"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    addToCart(selectedProduct, itemDetailQty);
                    setSelectedProduct(null);
                  }}
                  className="px-4 py-2.5 rounded-2xl bg-zinc-200 dark:bg-zinc-700 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-300 text-xs font-bold cursor-pointer transition-colors"
                >
                  {t('mktAddToCart')}
                </button>

                <button
                  onClick={() => {
                    addToCart(selectedProduct, itemDetailQty);
                    setSelectedProduct(null);
                    setShowCheckoutModal(true);
                  }}
                  className="px-5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-md shadow-emerald-600/30 cursor-pointer transition-colors"
                >
                  {t('mktBuyNowEscrow')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* SHOPPING CART MODAL */}
      {/* ============================================================== */}
      {showCartModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl max-w-lg w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
            <div className="p-4 sm:p-5 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-5 h-5 text-emerald-600" />
                <h3 className="font-black text-base text-zinc-900 dark:text-zinc-100">
                  {t('mktCartModalTitle', { count: cart.reduce((s, c) => s + c.quantity, 0) })}
                </h3>
              </div>
              <button
                onClick={() => setShowCartModal(false)}
                className="text-zinc-400 hover:text-zinc-600 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Cart Items List */}
            <div className="p-4 sm:p-5 max-h-[50vh] overflow-y-auto space-y-3">
              {cart.length === 0 ? (
                <div className="text-center py-8 space-y-2">
                  <ShoppingCart className="w-12 h-12 mx-auto text-zinc-300 dark:text-zinc-600" />
                  <p className="text-xs text-zinc-500">{t('mktCartEmpty')}</p>
                </div>
              ) : (
                cart.map(c => (
                  <div
                    key={c.item.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-100 dark:border-zinc-800"
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={c.item.imageUrl}
                        alt={c.item.title}
                        className="w-14 h-14 rounded-xl object-cover shrink-0 border border-zinc-200 dark:border-zinc-700"
                      />
                      <div className="space-y-0.5">
                        <strong className="text-xs font-bold text-zinc-900 dark:text-zinc-100 line-clamp-1">
                          {c.item.title}
                        </strong>
                        <span className="text-xs font-black text-rose-600 dark:text-rose-400 block">
                          {c.item.price.toLocaleString(localeTag)} {t('svcCurrencySymbol')}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex items-center border border-zinc-300 dark:border-zinc-700 rounded-xl overflow-hidden bg-white dark:bg-zinc-800">
                        <button
                          onClick={() => updateCartQuantity(c.item.id, c.quantity - 1)}
                          className="px-2 py-0.5 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 font-bold"
                        >
                          -
                        </button>
                        <span className="px-2 py-0.5 text-xs font-bold">{c.quantity}</span>
                        <button
                          onClick={() => updateCartQuantity(c.item.id, c.quantity + 1)}
                          className="px-2 py-0.5 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 font-bold"
                        >
                          +
                        </button>
                      </div>

                      <button
                        onClick={() => removeFromCart(c.item.id)}
                        className="text-zinc-400 hover:text-rose-500 p-1 cursor-pointer"
                        title={t('mktRemoveFromCartTitle')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Cart Footer */}
            {cart.length > 0 && (
              <div className="p-4 bg-zinc-50 dark:bg-zinc-800/60 border-t border-zinc-100 dark:border-zinc-800 space-y-3">
                <div className="flex items-center justify-between text-xs sm:text-sm">
                  <span className="text-zinc-500 font-semibold">{t('mktSubtotalLabel')}</span>
                  <strong className="text-base font-black text-zinc-900 dark:text-zinc-100">
                    {cartSubtotal.toLocaleString(localeTag)} {t('svcCurrencySymbol')}
                  </strong>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => clearCart()}
                    className="py-2.5 px-3 rounded-2xl bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200 font-bold text-xs hover:bg-zinc-300 cursor-pointer"
                  >
                    {t('mktClearCartBtn')}
                  </button>

                  <button
                    onClick={() => {
                      setShowCartModal(false);
                      setShowCheckoutModal(true);
                    }}
                    className="flex-1 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-md shadow-emerald-600/30 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>{t('mktProceedCheckout')}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* SECURE CHECKOUT MODAL (Vận chuyển, Thanh toán Escrow, Giảm giá) */}
      {/* ============================================================== */}
      {showCheckoutModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl max-w-xl w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between bg-emerald-700 text-white">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-amber-300" />
                <h3 className="font-black text-base text-white">
                  {t('mktCheckoutTitle')}
                </h3>
              </div>
              <button
                onClick={() => setShowCheckoutModal(false)}
                className="text-white/80 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePlaceOrder} className="p-4 sm:p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs sm:text-sm">
              {/* Buyer Information */}
              <div className="space-y-3">
                <h4 className="font-extrabold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-emerald-600" />
                  <span>{t('mktStep1Info')}</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={buyerName}
                    onChange={e => setBuyerName(e.target.value)}
                    placeholder={t('mktBuyerNamePh')}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs focus:outline-none"
                  />
                  <input
                    type="tel"
                    required
                    value={buyerPhone}
                    onChange={e => setBuyerPhone(e.target.value)}
                    placeholder={t('mktBuyerPhonePh')}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs focus:outline-none"
                  />
                </div>

                <input
                  type="text"
                  required
                  value={buyerAddress}
                  onChange={e => setBuyerAddress(e.target.value)}
                  placeholder={t('mktBuyerAddressPh')}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs focus:outline-none"
                />

                <input
                  type="text"
                  value={buyerNotes}
                  onChange={e => setBuyerNotes(e.target.value)}
                  placeholder={t('mktBuyerNotesPh')}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs focus:outline-none"
                />
              </div>

              {/* Shipping Carriers Option */}
              <div className="space-y-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <h4 className="font-extrabold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-emerald-600" />
                  <span>{t('mktStep2Shipping')}</span>
                </h4>

                <div className="space-y-2">
                  {SHIPPING_CARRIERS.map(c => (
                    <label
                      key={c.id}
                      className={`p-3 rounded-2xl border flex items-center justify-between cursor-pointer transition-colors ${
                        selectedCarrier === c.id
                          ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-100'
                          : 'border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="shippingCarrier"
                          value={c.id}
                          checked={selectedCarrier === c.id}
                          onChange={() => setSelectedCarrier(c.id)}
                          className="text-emerald-600"
                        />
                        <div>
                          <div className="font-bold text-xs flex items-center gap-1.5">
                            <span>{c.icon}</span>
                            <span>{c.name}</span>
                          </div>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{c.subtitle}</p>
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="font-black text-xs text-rose-600 dark:text-rose-400">
                          {c.fee === 0 ? t('mktFreeLabel') : `${c.fee.toLocaleString(localeTag)} ${t('svcCurrencySymbol')}`}
                        </span>
                        <span className="block text-[10px] text-zinc-400">{c.estimateDays}</span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* Secure Payment Options */}
              <div className="space-y-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <h4 className="font-extrabold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-emerald-600" />
                  <span>{t('mktStep3Payment')}</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    {
                      id: 'cod' as const,
                      title: t('mktPayCodTitle'),
                      desc: t('mktPayCodDesc'),
                      icon: <DollarSign className="w-4 h-4 text-emerald-600" />
                    },
                    {
                      id: 'vietqr' as const,
                      title: t('mktPayVietqrTitle'),
                      desc: t('mktPayVietqrDesc'),
                      icon: <QrCode className="w-4 h-4 text-blue-600" />
                    },
                    {
                      id: 'momo' as const,
                      title: t('mktPayMomoTitle'),
                      desc: t('mktPayMomoDesc'),
                      icon: <Sparkles className="w-4 h-4 text-pink-600" />
                    },
                    {
                      id: 'vnpay' as const,
                      title: t('mktPayVnpayTitle'),
                      desc: t('mktPayVnpayDesc'),
                      icon: <CreditCard className="w-4 h-4 text-indigo-600" />
                    }
                  ].map(pay => (
                    <label
                      key={pay.id}
                      className={`p-3 rounded-2xl border flex items-start gap-2.5 cursor-pointer transition-colors ${
                        selectedPaymentMethod === pay.id
                          ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/40'
                          : 'border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        value={pay.id}
                        checked={selectedPaymentMethod === pay.id}
                        onChange={() => setSelectedPaymentMethod(pay.id)}
                        className="mt-0.5 text-emerald-600"
                      />
                      <div className="space-y-0.5">
                        <div className="font-bold text-xs flex items-center gap-1.5 text-zinc-900 dark:text-zinc-100">
                          {pay.icon}
                          <span>{pay.title}</span>
                        </div>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{pay.desc}</p>
                      </div>
                    </label>
                  ))}
                </div>

                {/* If VietQR selected, render dynamic VietQR generator preview */}
                {selectedPaymentMethod === 'vietqr' && (
                  <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-blue-900 dark:text-blue-200">
                      <span>{t('mktVietqrHeader')}</span>
                      <span>Napas 24/7</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="w-20 h-20 rounded-xl bg-white p-1 border border-blue-300 flex items-center justify-center shrink-0">
                        <QrCode className="w-16 h-16 text-blue-900" />
                      </div>
                      <div className="text-[11px] space-y-0.5 text-zinc-600 dark:text-zinc-300">
                        <p><strong>{t('mktBankLabel')}</strong> Vietcombank (Napas 24/7)</p>
                        <p><strong>{t('mktAccountLabel')}</strong> 9988386123 ({t('mktAccountHolder')})</p>
                        <p><strong>{t('mktAmountLabel')}</strong> <span className="font-bold text-rose-600">{cartGrandTotal.toLocaleString(localeTag)} {t('svcCurrencySymbol')}</span></p>
                        <p><strong>{t('mktTransferNoteLabel')}</strong> <span className="font-mono bg-white dark:bg-zinc-800 px-1 rounded font-bold">NTX {(buyerPhone || '0000').slice(-4)} MUA CAY</span></p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Voucher Code Section */}
              <div className="space-y-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-zinc-700 dark:text-zinc-300 flex items-center gap-1">
                    <Tag className="w-3.5 h-3.5 text-amber-500" />
                    {t('mktVoucherTitle')}
                  </span>
                  <div className="flex gap-1 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setVoucherCodeInput('VUONXANH10')}
                      className="text-emerald-600 underline font-bold cursor-pointer"
                    >
                      VUONXANH10
                    </button>
                    <span>•</span>
                    <button
                      type="button"
                      onClick={() => setVoucherCodeInput('FREESHIP')}
                      className="text-emerald-600 underline font-bold cursor-pointer"
                    >
                      FREESHIP
                    </button>
                  </div>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={voucherCodeInput}
                    onChange={e => setVoucherCodeInput(e.target.value)}
                    placeholder={t('mktVoucherPh')}
                    className="flex-1 px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs uppercase font-bold focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleApplyVoucher}
                    className="px-4 py-2 bg-zinc-800 dark:bg-zinc-700 hover:bg-zinc-900 text-white font-bold text-xs rounded-xl cursor-pointer"
                  >
                    {t('mktApplyBtn')}
                  </button>
                </div>

                {voucherError && <p className="text-[11px] text-rose-500 font-bold">{voucherError}</p>}
                {appliedVoucher && (
                  <p className="text-[11px] text-emerald-600 font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t('mktVoucherApplied', {
                      code: appliedVoucher.code,
                      detail: appliedVoucher.freeShip
                        ? t('mktVoucherFreeShip')
                        : t('mktVoucherPercent', { pct: appliedVoucher.discountPercent }),
                    })}
                  </p>
                )}
              </div>

              {/* Price Breakdown */}
              <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/80 space-y-1.5 text-xs border border-zinc-100 dark:border-zinc-700/60">
                <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                  <span>{t('mktItemsCountLabel', { count: cart.length })}</span>
                  <span>{cartSubtotal.toLocaleString(localeTag)} {t('svcCurrencySymbol')}</span>
                </div>
                <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                  <span>{t('mktShippingFeeLabel', { carrier: selectedCarrierInfo.name.split('(')[0] })}</span>
                  <span>{baseShippingFee === 0 ? t('mktFreeLabel') : `${baseShippingFee.toLocaleString(localeTag)} ${t('svcCurrencySymbol')}`}</span>
                </div>
                {voucherDiscount > 0 && (
                  <div className="flex justify-between text-emerald-600 font-bold">
                    <span>{t('mktVoucherDiscountLabel')}</span>
                    <span>-{voucherDiscount.toLocaleString(localeTag)} {t('svcCurrencySymbol')}</span>
                  </div>
                )}
                <div className="pt-2 border-t border-zinc-200 dark:border-zinc-700 flex justify-between text-sm font-black text-zinc-900 dark:text-zinc-100">
                  <span>{t('mktTotalPaymentLabel')}</span>
                  <span className="text-base text-rose-600 dark:text-rose-400">
                    {cartGrandTotal.toLocaleString(localeTag)} {t('svcCurrencySymbol')}
                  </span>
                </div>
              </div>

              {/* Escrow Guarantee Statement */}
              <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-[11px] text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div>
                    <strong>{t('mktEscrowGuaranteeStrong')}</strong> {t('mktEscrowGuaranteeBody')}
                  </div>
                  <div className="text-emerald-700 dark:text-emerald-300">
                    {t('secMarketCheckoutEscrowNote')}
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCheckoutModal(false)}
                  className="px-4 py-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold text-xs cursor-pointer"
                >
                  {t('mktBackToCartBtn')}
                </button>

                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-lg shadow-emerald-600/30 transition-all cursor-pointer"
                >
                  {t('mktConfirmOrderBtn', {
                    total: cartGrandTotal.toLocaleString(localeTag),
                    currency: t('svcCurrencySymbol'),
                  })}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* CHECKOUT SUCCESS MODAL (Hoá Đơn & Mã Vận Đơn) */}
      {/* ============================================================== */}
      {checkoutSuccessOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl max-w-md w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl p-6 text-center space-y-4 my-auto animate-in zoom-in-95">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-md">
              <CheckCircle2 className="w-10 h-10" />
            </div>

            <div>
              <h3 className="text-lg font-black text-zinc-900 dark:text-zinc-100">
                {t('mktOrderSuccessTitle')}
              </h3>
              <p className="text-xs text-zinc-500 mt-1">
                {t('mktOrderSuccessDesc')}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/80 text-left text-xs space-y-2 border border-zinc-100 dark:border-zinc-700">
              <div className="flex justify-between">
                <span className="text-zinc-400">{t('mktSuccessOrderId')}</span>
                <strong className="text-zinc-900 dark:text-zinc-100">{checkoutSuccessOrder.id}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">{t('mktSuccessTrackingCode')}</span>
                <strong className="text-emerald-700 dark:text-emerald-400">{checkoutSuccessOrder.trackingCode}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">{t('mktSuccessEscrowCode')}</span>
                <strong className="text-emerald-700 dark:text-emerald-400">{checkoutSuccessOrder.escrowProtectionCode}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">{t('mktTotalPaymentLabel')}</span>
                <strong className="text-rose-600 font-black">
                  {checkoutSuccessOrder.totalAmount.toLocaleString(localeTag)} {t('svcCurrencySymbol')}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-400">{t('mktSuccessRecipient')}</span>
                <span className="text-zinc-700 dark:text-zinc-300">
                  {piiRevealed ? checkoutSuccessOrder.buyerName : maskName(checkoutSuccessOrder.buyerName)} -{' '}
                  {piiRevealed ? checkoutSuccessOrder.buyerPhone : maskPhone(checkoutSuccessOrder.buyerPhone)}
                </span>
              </div>
            </div>

            <div className="pt-2 flex items-center gap-2">
              <button
                onClick={() => {
                  setCheckoutSuccessOrder(null);
                  setActiveMarketTab('orders');
                }}
                className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-md transition-colors cursor-pointer"
              >
                {t('mktViewOrderRouteBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
