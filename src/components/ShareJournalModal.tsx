import React, { useState, useRef } from 'react';
import { Plant } from '../types';
import { useApp } from '../context/AppContext';
import {
  Share2,
  Download,
  Users,
  Copy,
  CheckCircle2,
  X,
  Sparkles,
  TrendingUp,
  Droplets,
  Calendar,
  MapPin,
  ExternalLink,
  Sprout,
  Image as ImageIcon
} from 'lucide-react';

interface ShareJournalModalProps {
  plant: Plant;
  onClose: () => void;
  onNavigateToCommunity?: () => void;
}

export const ShareJournalModal: React.FC<ShareJournalModalProps> = ({
  plant,
  onClose,
  onNavigateToCommunity
}) => {
  const { t, localeTag, farmLocation, addPost } = useApp();
  const [copied, setCopied] = useState<boolean>(false);
  const [postedSuccess, setPostedSuccess] = useState<boolean>(false);
  const [isGeneratingImage, setIsGeneratingImage] = useState<boolean>(false);

  const cardRef = useRef<HTMLDivElement>(null);

  // Latest growth metrics
  const latestGrowth = plant.growthHistory[plant.growthHistory.length - 1] || {
    heightCm: 30,
    leafCount: 10,
    healthScore: 90,
    notes: t('shareStableGrowth')
  };

  const initialGrowth = plant.growthHistory[0] || latestGrowth;
  const heightGain = Math.max(0, latestGrowth.heightCm - initialGrowth.heightCm);

  // 1. One-click Publish to Community Feed
  const handlePublishToCommunity = () => {
    const gardenShort = farmLocation.name.split('-')[0].trim();
    const postContent =
      `🌱 ${t('sharePostHeadline', { name: plant.name.toUpperCase(), scientific: plant.scientificName })}\n\n` +
      `📍 ${t('sharePostGardenLine', { garden: farmLocation.name })}\n` +
      `📏 ${t('sharePostHeightLine', { height: latestGrowth.heightCm, gain: heightGain, count: plant.growthHistory.length })}\n` +
      `🍃 ${t('sharePostLeavesLine', { leaves: latestGrowth.leafCount })}\n` +
      `💧 ${t('sharePostMoistureLine', { moisture: plant.soilMoisturePercent || 50 })}\n` +
      `💖 ${t('sharePostHealthLine', { score: latestGrowth.healthScore })}\n\n` +
      `📝 ${t('sharePostNoteLine', { note: latestGrowth.notes || plant.notes || t('shareDefaultNote') })}\n\n` +
      t('sharePostAskTip');

    addPost({
      author: {
        name: t('shareAuthorSelf', { garden: gardenShort }),
        avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80',
        badge: t('shareAuthorBadge'),
        location: farmLocation.address.split(',')[0]
      },
      content: postContent,
      tags: [
        t('shareTagJournal'),
        t('shareTagShowcase'),
        plant.category === 'fruit' ? t('shareTagFruitTree') : t('shareTagGardening'),
        t('shareTagOrganic')
      ],
      images: [plant.imageUrl]
    });

    setPostedSuccess(true);
    setTimeout(() => {
      onClose();
      if (onNavigateToCommunity) {
        onNavigateToCommunity();
      }
    }, 1200);
  };

  // 2. Generate and Download Canvas PNG Image Card
  const handleDownloadImageCard = () => {
    setIsGeneratingImage(true);

    try {
      const canvas = document.createElement('canvas');
      canvas.width = 800;
      canvas.height = 1000;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        throw new Error('Canvas not supported');
      }

      // Background gradient
      const bgGrad = ctx.createLinearGradient(0, 0, 800, 1000);
      bgGrad.addColorStop(0, '#064e3b'); // Emerald-900
      bgGrad.addColorStop(0.5, '#065f46'); // Emerald-800
      bgGrad.addColorStop(1, '#022c22'); // Emerald-950
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, 800, 1000);

      // Card Header
      ctx.fillStyle = '#10b981';
      ctx.font = 'bold 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(t('shareCanvasBanner'), 50, 60);

      ctx.fillStyle = '#a7f3d0';
      ctx.font = '16px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`📍 ${farmLocation.name} • ${new Date().toLocaleDateString(localeTag)}`, 50, 90);

      // White inner panel
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(50, 120, 700, 780, 24);
      ctx.fill();

      // Inner Title
      ctx.fillStyle = '#064e3b';
      ctx.font = 'bold 32px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(plant.name, 80, 175);

      ctx.fillStyle = '#6b7280';
      ctx.font = 'italic 18px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(plant.scientificName, 80, 205);

      // Stats boxes (Height, Leaves, Health, Moisture)
      const drawBox = (x: number, y: number, w: number, h: number, title: string, val: string, color: string) => {
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 16);
        ctx.fill();
        ctx.strokeStyle = '#e2e8f0';
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.font = '14px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(title, x + 20, y + 30);

        ctx.fillStyle = color;
        ctx.font = 'bold 28px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(val, x + 20, y + 68);
      };

      drawBox(80, 230, 310, 95, t('shareCurrHeightLabel'), `${latestGrowth.heightCm} cm (+${heightGain}cm)`, '#059669');
      drawBox(410, 230, 310, 95, t('shareCanvasLeavesTitle'), t('shareCanvasLeavesValue', { count: latestGrowth.leafCount }), '#0284c7');
      drawBox(80, 340, 310, 95, t('shareCanvasHealthTitle'), t('shareCanvasHealthValue', { score: latestGrowth.healthScore }), '#059669');
      drawBox(410, 340, 310, 95, t('shareCanvasMoistureTitle'), `${plant.soilMoisturePercent || 50}% ${t('shareOptimalLabel')}`, '#2563eb');

      // Timeline Visual Progression Title
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 20px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(t('shareCanvasTimelineTitle'), 80, 480);

      // Milestone bars
      plant.growthHistory.forEach((g, i) => {
        const y = 520 + i * 45;
        if (y < 700) {
          ctx.fillStyle = '#334155';
          ctx.font = 'bold 15px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(t('shareCanvasMilestoneItem', { index: i + 1, date: new Date(g.date).toLocaleDateString(localeTag) }), 80, y);

          ctx.fillStyle = '#059669';
          ctx.font = 'bold 16px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(`${g.heightCm} cm`, 260, y);

          // Bar
          ctx.fillStyle = '#e2e8f0';
          ctx.beginPath();
          ctx.roundRect(330, y - 14, 380, 16, 8);
          ctx.fill();

          const maxH = Math.max(...plant.growthHistory.map(item => item.heightCm), 80);
          const barW = Math.max(30, (g.heightCm / maxH) * 380);
          ctx.fillStyle = '#10b981';
          ctx.beginPath();
          ctx.roundRect(330, y - 14, barW, 16, 8);
          ctx.fill();
        }
      });

      // Farmer notes box
      ctx.fillStyle = '#ecfdf5';
      ctx.beginPath();
      ctx.roundRect(80, 720, 640, 100, 16);
      ctx.fill();
      ctx.strokeStyle = '#a7f3d0';
      ctx.stroke();

      ctx.fillStyle = '#065f46';
      ctx.font = 'bold 14px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(t('shareCanvasNoteHeader'), 100, 750);

      ctx.fillStyle = '#047857';
      ctx.font = '14px "Plus Jakarta Sans", sans-serif';
      const notesText = latestGrowth.notes || plant.notes || t('shareDefaultNote');
      ctx.fillText(notesText.length > 70 ? notesText.substring(0, 70) + '...' : notesText, 100, 785);

      // Watermark footer
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 14px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(t('shareCanvasWatermark'), 140, 860);

      // Trigger download
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `Growth_Card_${plant.name.replace(/\s+/g, '_')}.png`;
      a.click();
    } catch (err) {
      console.error('Error generating image canvas:', err);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } finally {
      setIsGeneratingImage(false);
    }
  };

  // 3. Copy text summary
  const handleCopySummary = () => {
    const summary = t('shareClipboardSummary', {
      name: plant.name,
      height: latestGrowth.heightCm,
      score: latestGrowth.healthScore,
      moisture: plant.soilMoisturePercent || 50,
      garden: farmLocation.name,
    });
    navigator.clipboard?.writeText(summary);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white dark:bg-zinc-900 rounded-3xl max-w-lg w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150 flex flex-col">
        {/* Modal Top Bar */}
        <div className="p-4 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              <Share2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm sm:text-base text-zinc-900 dark:text-zinc-100">
                {t('shareModalTitle')}
              </h3>
              <p className="text-xs text-zinc-500">
                {t('shareModalSubtitle')}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* VISUAL COMPILED SHARE CARD PREVIEW */}
        <div className="p-4 sm:p-5 overflow-y-auto max-h-[65vh]">
          <div
            ref={cardRef}
            className="rounded-3xl overflow-hidden bg-gradient-to-tr from-emerald-800 via-teal-800 to-emerald-950 text-white p-5 shadow-xl space-y-4 border border-emerald-600/40 relative"
          >
            {/* Ambient background decoration */}
            <div className="absolute top-0 right-0 w-44 h-44 bg-white/10 rounded-full blur-2xl pointer-events-none" />

            {/* Header info */}
            <div className="flex items-center justify-between relative z-10">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center text-white">
                  <Sprout className="w-5 h-5" />
                </div>
                <div>
                  <span className="font-extrabold text-xs tracking-tight block uppercase">
                    {t('appName')}
                  </span>
                  <span className="text-[10px] text-emerald-200 flex items-center gap-1">
                    <MapPin className="w-2.5 h-2.5" />
                    <span>{farmLocation.name.split('-')[0]}</span>
                  </span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-white/20 text-emerald-100 text-[10px] font-bold">
                {new Date().toLocaleDateString(localeTag)}
              </span>
            </div>

            {/* Plant Hero Card */}
            <div className="bg-white/10 backdrop-blur-md p-3.5 rounded-2xl border border-white/20 flex items-center gap-3.5 relative z-10">
              <img
                src={plant.imageUrl}
                alt={plant.name}
                className="w-16 h-16 rounded-xl object-cover border border-white/30 shrink-0"
              />
              <div className="space-y-0.5">
                <span className="px-1.5 py-0.2 rounded bg-emerald-400 text-emerald-950 text-[9px] font-extrabold uppercase">
                  {plant.category}
                </span>
                <h4 className="font-black text-sm sm:text-base leading-tight">
                  {plant.name}
                </h4>
                <p className="text-[11px] text-emerald-200 italic line-clamp-1">
                  {plant.scientificName}
                </p>
              </div>
            </div>

            {/* Metrics Grid */}
            <div className="grid grid-cols-2 gap-2 text-xs relative z-10">
              <div className="bg-black/25 backdrop-blur-xs p-2.5 rounded-xl border border-white/10">
                <span className="text-[10px] text-emerald-200 flex items-center gap-1">
                  <TrendingUp className="w-3 h-3 text-emerald-300" /> {t('shareCurrHeightLabel')}
                </span>
                <div className="text-lg font-black text-white mt-0.5">
                  {latestGrowth.heightCm} cm{' '}
                  <span className="text-xs font-normal text-emerald-300">(+{heightGain}cm)</span>
                </div>
              </div>

              <div className="bg-black/25 backdrop-blur-xs p-2.5 rounded-xl border border-white/10">
                <span className="text-[10px] text-emerald-200 flex items-center gap-1">
                  <Droplets className="w-3 h-3 text-sky-300" /> {t('shareSoilMoistureLabel')}
                </span>
                <div className="text-lg font-black text-sky-300 mt-0.5">
                  {plant.soilMoisturePercent || 50}%{' '}
                  <span className="text-xs font-normal text-emerald-200">{t('shareOptimalLabel')}</span>
                </div>
              </div>
            </div>

            {/* Growth Journey Milestones Timeline */}
            <div className="bg-black/20 backdrop-blur-xs p-3 rounded-xl border border-white/10 space-y-2 text-xs relative z-10">
              <div className="text-[11px] font-bold text-emerald-200">
                {t('shareProgressTitle')}
              </div>
              <div className="flex items-end justify-between gap-2 h-16 pt-2 px-1">
                {plant.growthHistory.map((g, idx) => {
                  const maxHeight = Math.max(...plant.growthHistory.map(item => item.heightCm), 80);
                  const hPercent = Math.max(20, Math.min(100, (g.heightCm / maxHeight) * 100));
                  return (
                    <div key={idx} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                      <span className="text-[10px] font-black text-emerald-200">{g.heightCm}cm</span>
                      <div
                        style={{ height: `${hPercent}%` }}
                        className="w-full max-w-[20px] rounded-t-sm bg-gradient-to-t from-emerald-400 to-teal-200"
                      />
                      <span className="text-[9px] text-emerald-300">
                        {new Date(g.date).toLocaleDateString(localeTag, { day: '2-digit', month: '2-digit' })}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Note bubble */}
            <div className="p-2.5 bg-emerald-950/60 rounded-xl border border-emerald-600/40 text-[11px] text-emerald-100 italic relative z-10">
              💬 "{latestGrowth.notes || plant.notes || t('shareDefaultNote')}"
            </div>
          </div>
        </div>

        {/* ACTION BUTTONS */}
        <div className="p-4 bg-zinc-50 dark:bg-zinc-850 border-t border-zinc-100 dark:border-zinc-800 space-y-3">
          {/* Main Action: 1-Click Publish to Community */}
          <button
            onClick={handlePublishToCommunity}
            disabled={postedSuccess}
            className={`w-full py-2.5 px-4 rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer ${
              postedSuccess
                ? 'bg-emerald-700 text-white'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }`}
          >
            {postedSuccess ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-white" />
                <span>{t('sharePostedCommunityBtn')}</span>
              </>
            ) : (
              <>
                <Users className="w-4 h-4" />
                <span>{t('sharePostCommunityBtn')}</span>
              </>
            )}
          </button>

          {/* Social share row */}
          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={handleDownloadImageCard}
              disabled={isGeneratingImage}
              className="py-2 px-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-600" />
              <span>{isGeneratingImage ? t('shareCreatingImgBtn') : t('shareDownloadPngBtn')}</span>
            </button>

            <a
              href={`https://zalo.me/share?url=${encodeURIComponent(window.location.href)}&title=${encodeURIComponent(`${t('navGrowthJournal')} ${plant.name}: ${latestGrowth.heightCm}cm`)}`}
              target="_blank"
              rel="noreferrer"
              className="py-2 px-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold flex items-center justify-center gap-1 hover:bg-blue-700"
            >
              <span>{t('shareSendZaloBtn')}</span>
            </a>

            <button
              onClick={handleCopySummary}
              className="py-2 px-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 text-zinc-500" />
              <span>{copied ? t('shareCopiedTextBtn') : t('shareCopyTextBtn')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
