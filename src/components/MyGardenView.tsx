import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Plant } from '../types';
import {
  Droplets,
  Plus,
  Heart,
  Calendar,
  Sparkles,
  TrendingUp,
  History,
  Trash2,
  X,
  Sun,
  Activity,
  Layers,
  ChevronRight,
  ScanLine,
  FileText,
  Printer,
  Sliders,
  Share2,
  Camera,
  Image as ImageIcon,
  Stethoscope,
  BookOpenText,
  QrCode,
  CalendarClock
} from 'lucide-react';
import { PlantReportPdfModal } from './PlantReportPdfModal';
import { ShareJournalModal } from './ShareJournalModal';
import { PlantQrLabelModal } from './PlantQrLabelModal';
import { QrPlantScannerModal } from './QrPlantScannerModal';
import { SoilMoistureHistoryChart } from './SoilMoistureHistoryChart';
import { GardenGeminiScheduleModal } from './GardenGeminiScheduleModal';

interface MyGardenViewProps {
  onGoToIdentify: () => void;
  onNavigateToCommunity?: () => void;
  onLaunchAR?: (plantName?: string) => void;
  onAskExpert?: (plant: Plant) => void;
  onOpenJournal?: (plantId?: string, fromQr?: boolean) => void;
}

export const MyGardenView: React.FC<MyGardenViewProps> = ({
  onGoToIdentify,
  onNavigateToCommunity,
  onLaunchAR,
  onAskExpert,
  onOpenJournal
}) => {
  const { plants, waterPlant, fertilizePlant, deletePlant, addGrowthEntry, updateSoilMoisture, t, localeTag } = useApp();
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedPlantId, setSelectedPlantId] = useState<string | null>(null);
  const selectedPlant = plants.find(p => p.id === selectedPlantId) || null;
  const setSelectedPlant = (p: Plant | null) => setSelectedPlantId(p ? p.id : null);
  const [selectedPlantForReport, setSelectedPlantForReport] = useState<Plant | null>(null);
  const [selectedPlantForShare, setSelectedPlantForShare] = useState<Plant | null>(null);
  const [qrLabelInitialPlantId, setQrLabelInitialPlantId] = useState<string | null | undefined>(undefined);
  const [scheduleModalPlantId, setScheduleModalPlantId] = useState<string | null | undefined>(undefined);
  const [showQrScanner, setShowQrScanner] = useState<boolean>(false);
  const [showAddLogModal, setShowAddLogModal] = useState<boolean>(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // New Growth Entry inputs
  const [newHeight, setNewHeight] = useState<number>(30);
  const [newLeafCount, setNewLeafCount] = useState<number>(10);
  const [newHealthScore, setNewHealthScore] = useState<number>(95);
  const [newGrowthNotes, setNewGrowthNotes] = useState<string>('');
  const [newGrowthPhoto, setNewGrowthPhoto] = useState<string>('');

  // Filtering
  const filteredPlants = plants.filter(p => {
    if (selectedCategory === 'all') return true;
    return p.category === selectedCategory;
  });

  const plantsNeedingWater = plants.filter(p => {
    const last = new Date(p.lastWatered).getTime();
    const diffHours = (Date.now() - last) / (1000 * 3600);
    return diffHours >= p.wateringFrequencyDays * 24;
  });

  const handleWaterAll = () => {
    plantsNeedingWater.forEach(p => {
      waterPlant(p.id, t('mygBatchWaterNote'));
    });
  };

  const calculateDaysUntilWatering = (plant: Plant) => {
    const last = new Date(plant.lastWatered).getTime();
    const nextTime = last + plant.wateringFrequencyDays * 24 * 3600 * 1000;
    const diffHours = (nextTime - Date.now()) / (1000 * 3600);
    if (diffHours <= 0) return 0;
    return Math.ceil(diffHours / 24);
  };

  const handleGrowthPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 800;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          setNewGrowthPhoto(canvas.toDataURL('image/jpeg', 0.8));
        } else {
          setNewGrowthPhoto(String(reader.result || ''));
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleSaveGrowthEntry = () => {
    if (!selectedPlant) return;
    addGrowthEntry(selectedPlant.id, {
      date: new Date().toISOString(),
      heightCm: Number(newHeight),
      leafCount: Number(newLeafCount),
      healthScore: Number(newHealthScore),
      photoUrl: newGrowthPhoto || undefined,
      notes: newGrowthNotes || t('mygPeriodicGrowthNote')
    });
    setShowAddLogModal(false);
    setNewGrowthNotes('');
    setNewGrowthPhoto('');
  };

  const avgHealth =
    plants.length > 0
      ? Math.round(plants.reduce((acc, p) => acc + (p.healthScore || 90), 0) / plants.length)
      : 100;

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-5 space-y-4">
      {/* Compact Overview Strip */}
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 px-4 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-5 sm:gap-8">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <div className="text-lg font-extrabold text-zinc-900 dark:text-zinc-100 leading-tight tabular-nums">
                {plants.length}
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{t('totalPlants')}</div>
            </div>
          </div>

          <div className="h-7 w-px bg-zinc-200 dark:bg-zinc-800 hidden sm:block" />

          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400">
              <Droplets className="w-4 h-4" />
            </div>
            <div>
              <div className="text-lg font-extrabold text-sky-600 dark:text-sky-400 leading-tight tabular-nums">
                {plantsNeedingWater.length}
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{t('needsWaterToday')}</div>
            </div>
          </div>

          <div className="h-7 w-px bg-zinc-200 dark:bg-zinc-800 hidden sm:block" />

          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <div className="text-lg font-extrabold text-teal-600 dark:text-teal-400 leading-tight tabular-nums">
                {avgHealth}%
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{t('healthyRate')}</div>
            </div>
          </div>
        </div>

        {/* Focused Primary Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          {plantsNeedingWater.length > 0 && (
            <button
              onClick={handleWaterAll}
              className="flex items-center gap-1.5 px-3 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
            >
              <Droplets className="w-3.5 h-3.5" />
              <span>{t('waterAll')}</span>
            </button>
          )}

          {plants.length > 0 && (
            <>
              <button
                onClick={() => setShowQrScanner(true)}
                className="flex items-center gap-1.5 px-3 py-2 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-semibold rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                title={t('qrScanBtn')}
              >
                <ScanLine className="w-3.5 h-3.5 text-emerald-600" />
                <span className="hidden sm:inline">{t('qrScanBtn')}</span>
              </button>

              <button
                onClick={() => setQrLabelInitialPlantId(null)}
                className="flex items-center gap-1.5 px-3 py-2 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-semibold rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                title={t('qrLabelsBtn')}
              >
                <QrCode className="w-3.5 h-3.5 text-emerald-600" />
                <span className="hidden md:inline">{t('qrLabelsBtn')}</span>
              </button>

              <button
                onClick={() => setScheduleModalPlantId(null)}
                className="flex items-center gap-1.5 px-3 py-2 border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold rounded-xl hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title={t('gardenGeminiTitle')}
              >
                <CalendarClock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{t('gardenGeminiNavBtn')}</span>
              </button>

              <button
                onClick={() => setSelectedPlantForReport(plants[0])}
                className="flex items-center gap-1.5 px-3 py-2 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-semibold rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-emerald-600" />
                <span className="hidden md:inline">{t('gardenExportPdf')}</span>
              </button>
            </>
          )}

          {onLaunchAR && (
            <button
              onClick={() => onLaunchAR()}
              className="flex items-center gap-1.5 px-3 py-2 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-semibold rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-indigo-500" />
              <span className="hidden md:inline">{t('gardenArPreview')}</span>
            </button>
          )}

          <button
            onClick={onGoToIdentify}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t('addPlantBtn')}</span>
          </button>
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {[
          { id: 'all', label: t('gardenAll') },
          { id: 'vegetable', label: t('gardenVeg') },
          { id: 'fruit', label: t('gardenFruit') },
          { id: 'indoor', label: t('gardenIndoor') },
          { id: 'flower', label: t('gardenFlower') }
        ].map(c => (
          <button
            key={c.id}
            onClick={() => setSelectedCategory(c.id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              selectedCategory === c.id
                ? 'bg-emerald-700 text-white'
                : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Soil Moisture History (Recharts 7-Day Trend) */}
      {filteredPlants.length > 0 && (
        <SoilMoistureHistoryChart
          plants={filteredPlants}
          onSelectPlant={(p) => setSelectedPlant(p)}
        />
      )}

      {/* Plants Grid */}
      {filteredPlants.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 rounded-3xl p-12 text-center border border-dashed border-zinc-300 dark:border-zinc-700">
          <div className="w-16 h-16 mx-auto rounded-full bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 mb-3">
            <Plus className="w-8 h-8" />
          </div>
          <h3 className="text-base font-bold text-zinc-800 dark:text-zinc-200">{t('gardenEmptyTitle')}</h3>
          <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
            {t('gardenEmptyDesc')}
          </p>
          <button
            onClick={onGoToIdentify}
            className="mt-4 px-5 py-2.5 bg-emerald-600 text-white text-xs font-bold rounded-xl hover:bg-emerald-700 transition-colors cursor-pointer"
          >
            {t('gardenEmptyCta')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPlants.map(plant => {
            const daysLeft = calculateDaysUntilWatering(plant);
            const isDueToday = daysLeft === 0;

            return (
              <div
                key={plant.id}
                onClick={() => setSelectedPlant(plant)}
                className="group bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden shadow-xs hover:shadow-md hover:border-emerald-500/50 transition-all cursor-pointer flex flex-col justify-between"
              >
                <div>
                  {/* Plant Image & Quick Badges */}
                  <div className="relative h-44 w-full overflow-hidden bg-zinc-100 dark:bg-zinc-800">
                    <img
                      src={plant.imageUrl}
                      alt={plant.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute top-2 left-2 flex gap-1">
                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-black/60 text-white backdrop-blur-xs">
                        {plant.location || t('mygDefaultLocation')}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-600/90 text-white backdrop-blur-xs">
                        {t('mygHealthBadge', { score: plant.healthScore || 90 })}
                      </span>
                    </div>

                    {isDueToday && (
                      <div className="absolute top-2 right-2 px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-rose-500 text-white shadow-md animate-pulse flex items-center gap-1">
                        <Droplets className="w-3.5 h-3.5" />
                        {t('mygWaterNowBadge')}
                      </div>
                    )}
                  </div>

                  {/* Body Content */}
                  <div className="p-4 space-y-2.5">
                    <div>
                      <h4 className="font-extrabold text-sm sm:text-base text-zinc-900 dark:text-zinc-100 line-clamp-1 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                        {plant.name}
                      </h4>
                      <p className="text-xs italic text-zinc-500 dark:text-zinc-400 line-clamp-1">
                        {plant.scientificName}
                      </p>
                    </div>

                    {/* Care Metrics */}
                    <div className="grid grid-cols-2 gap-2 text-xs bg-zinc-50 dark:bg-zinc-800/60 p-2.5 rounded-xl text-zinc-600 dark:text-zinc-300">
                      <div className="flex items-center gap-1.5">
                        <Droplets className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                        <span className="truncate">{t('mygWaterFreq', { days: plant.wateringFrequencyDays })}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span className="truncate">{plant.sunlight === 'full_sun' ? t('mygSunFull') : t('mygSunPartial')}</span>
                      </div>
                    </div>

                    {/* Soil Moisture Level Bar */}
                    <div className="bg-zinc-50 dark:bg-zinc-800/60 p-2 rounded-xl text-xs space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-500 flex items-center gap-1">
                          <Droplets className="w-3 h-3 text-sky-500" />
                          {t('mygSoilMoistureLabel')}
                        </span>
                        <span
                          className={`font-bold ${
                            (plant.soilMoisturePercent || 50) <= (plant.minMoistureThreshold || 45)
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {plant.soilMoisturePercent || 50}%{' '}
                          {(plant.soilMoisturePercent || 50) <= (plant.minMoistureThreshold || 45)
                            ? t('mygMoistureNeedsWater')
                            : t('mygMoistureOptimal')}
                        </span>
                      </div>
                      <div className="w-full bg-zinc-200 dark:bg-zinc-700 h-1.5 rounded-full overflow-hidden">
                        <div
                          style={{ width: `${Math.min(100, plant.soilMoisturePercent || 50)}%` }}
                          className={`h-full rounded-full transition-all ${
                            (plant.soilMoisturePercent || 50) <= (plant.minMoistureThreshold || 45)
                              ? 'bg-rose-500'
                              : 'bg-emerald-500'
                          }`}
                        />
                      </div>
                    </div>

                    {/* Progress / Status */}
                    <div className="text-[11px] text-zinc-500 flex items-center justify-between">
                      <span>{t('mygLastWateredLabel')}</span>
                      <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                        {new Date(plant.lastWatered).toLocaleDateString(localeTag)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Footer Buttons */}
                <div className="p-3 border-t border-zinc-100 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-800/30 flex items-center justify-between gap-2">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      waterPlant(plant.id);
                    }}
                    className={`flex-1 py-1.5 px-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      isDueToday
                        ? 'bg-sky-500 text-white hover:bg-sky-600'
                        : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-300'
                    }`}
                  >
                    <Droplets className="w-3.5 h-3.5" />
                    <span>{isDueToday ? t('mygWaterNowBtn') : t('mygWateredBtn')}</span>
                  </button>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      fertilizePlant(plant.id);
                    }}
                    className="py-1.5 px-3 rounded-xl bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-bold text-xs hover:bg-emerald-200 transition-colors cursor-pointer"
                    title={t('mygLogFertilizeTitle')}
                  >
                    {t('mygFertilizeBtn')}
                  </button>

                  {onLaunchAR && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onLaunchAR(plant.name);
                      }}
                      className="p-1.5 rounded-lg text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/40 cursor-pointer"
                      title={t('mygArTryTip')}
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setScheduleModalPlantId(plant.id);
                    }}
                    className="p-1.5 rounded-lg text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                    title={t('gardenGeminiPerPlantTip')}
                  >
                    <CalendarClock className="w-4 h-4" />
                  </button>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setQrLabelInitialPlantId(plant.id);
                    }}
                    className="p-1.5 rounded-lg text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    title={t('qrLabelsBtn')}
                  >
                    <QrCode className="w-4 h-4" />
                  </button>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedPlantForShare(plant);
                    }}
                    className="p-1.5 rounded-lg text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                    title={t('mygShareCardTip')}
                  >
                    <Share2 className="w-4 h-4" />
                  </button>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedPlant(plant);
                    }}
                    className="p-1.5 text-zinc-400 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
                    title={t('mygViewDetailTip')}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* PLANT DETAIL MODAL (Growth Journal, History Logs & Analytics) */}
      {selectedPlant && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl max-w-2xl w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
            {/* Header image */}
            <div className="relative h-48 sm:h-56 w-full">
              <img
                src={selectedPlant.imageUrl}
                alt={selectedPlant.name}
                className="w-full h-full object-cover"
              />
              <button
                onClick={() => setSelectedPlant(null)}
                className="absolute top-3 right-3 p-2 rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between">
                <div className="bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-xl text-white">
                  <h3 className="font-extrabold text-base sm:text-lg">{selectedPlant.name}</h3>
                  <p className="text-xs italic opacity-90">{selectedPlant.scientificName}</p>
                </div>
                <div className="flex flex-wrap gap-1.5 sm:gap-2">
                  <button
                    onClick={() => setScheduleModalPlantId(selectedPlant.id)}
                    className="px-3 py-2 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/90 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700 rounded-xl text-xs font-bold flex items-center gap-1 shadow-md hover:bg-emerald-100 cursor-pointer"
                    title={t('gardenGeminiPerPlantTip')}
                  >
                    <CalendarClock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>{t('gardenGeminiOptimizeBtn')}</span>
                  </button>
                  {onLaunchAR && (
                    <button
                      onClick={() => {
                        setSelectedPlant(null);
                        onLaunchAR(selectedPlant.name);
                      }}
                      className="px-3 py-2 bg-purple-600 text-white rounded-xl text-xs font-bold flex items-center gap-1 shadow-md hover:bg-purple-700 cursor-pointer"
                      title={t('mygArModalTip')}
                    >
                      <Camera className="w-4 h-4" />
                      <span>{t('mygArTryBtn')}</span>
                    </button>
                  )}
                  <button
                    onClick={() => setQrLabelInitialPlantId(selectedPlant.id)}
                    className="px-3 py-2 bg-white text-zinc-900 rounded-xl text-xs font-bold flex items-center gap-1 shadow-md hover:bg-zinc-100 cursor-pointer"
                    title={t('qrModalTitle')}
                  >
                    <QrCode className="w-4 h-4 text-emerald-600" />
                    <span>{t('qrLabelsBtn')}</span>
                  </button>
                  <button
                    onClick={() => setSelectedPlantForReport(selectedPlant)}
                    className="px-3 py-2 bg-white text-emerald-900 rounded-xl text-xs font-bold flex items-center gap-1 shadow-md hover:bg-emerald-50 cursor-pointer"
                    title={t('mygPdfTip')}
                  >
                    <FileText className="w-4 h-4 text-emerald-600" />
                    <span>{t('mygPdfBtn')}</span>
                  </button>
                  <button
                    onClick={() => waterPlant(selectedPlant.id)}
                    className="px-3 py-2 bg-sky-500 text-white rounded-xl text-xs font-bold flex items-center gap-1 shadow-md hover:bg-sky-600 cursor-pointer"
                  >
                    <Droplets className="w-4 h-4" />
                    {t('mygWaterBtn')}
                  </button>
                  <button
                    onClick={() => fertilizePlant(selectedPlant.id)}
                    className="px-3 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center gap-1 shadow-md hover:bg-emerald-700 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    {t('mygFertilizeBtn')}
                  </button>
                </div>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-6 space-y-5 max-h-[60vh] overflow-y-auto">
              {/* Care Metrics Pills */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 text-xs">
                  <span className="text-zinc-500 block text-[10px]">{t('mygDetailWaterFreqLabel')}</span>
                  <strong className="text-zinc-800 dark:text-zinc-200 tabular-nums">{t('mygDaysPerTime', { days: selectedPlant.wateringFrequencyDays })}</strong>
                </div>
                <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 text-xs">
                  <span className="text-zinc-500 block text-[10px]">{t('mygDetailFertFreqLabel')}</span>
                  <strong className="text-zinc-800 dark:text-zinc-200 tabular-nums">{t('mygDaysPerTime', { days: selectedPlant.fertilizingFrequencyDays || 14 })}</strong>
                </div>
                <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 text-xs">
                  <span className="text-zinc-500 block text-[10px]">{t('mygDetailSunLabel')}</span>
                  <strong className="text-zinc-800 dark:text-zinc-200">
                    {selectedPlant.sunlight === 'full_sun' ? t('mygSunFullDetail') : t('mygSunPartialDetail')}
                  </strong>
                </div>
                <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 text-xs">
                  <span className="text-zinc-500 block text-[10px]">{t('mygDetailHealthLabel')}</span>
                  <strong className="text-emerald-600 dark:text-emerald-400 tabular-nums">{t('mygHealthGood', { score: selectedPlant.healthScore })}</strong>
                </div>
              </div>

              {/* SOIL MOISTURE GAUGE & SENSOR SIMULATOR */}
              <div className="p-4 rounded-2xl bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/60 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Droplets className="w-5 h-5 text-sky-600" />
                    <div>
                      <h4 className="font-extrabold text-xs sm:text-sm text-sky-950 dark:text-sky-100">
                        {t('mygSensorTitle')}
                      </h4>
                      <p className="text-[11px] text-sky-800 dark:text-sky-300">
                        {t('mygSensorRange', { min: selectedPlant.minMoistureThreshold || 45, max: selectedPlant.maxMoistureThreshold || 75 })}
                      </p>
                    </div>
                  </div>
                  <span className={`px-2.5 py-1 rounded-xl text-xs font-black ${
                    (selectedPlant.soilMoisturePercent || 50) <= (selectedPlant.minMoistureThreshold || 45)
                      ? 'bg-rose-500 text-white animate-pulse'
                      : 'bg-emerald-600 text-white'
                  }`}>
                    {selectedPlant.soilMoisturePercent || 50}%
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-zinc-500">
                    <span>{t('mygSensorDry')}</span>
                    <span className="text-emerald-700 font-bold">{t('mygSensorIdeal')}</span>
                    <span>{t('mygSensorFlooded')}</span>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="95"
                    value={selectedPlant.soilMoisturePercent || 50}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateSoilMoisture(selectedPlant.id, val);
                      setSelectedPlant({ ...selectedPlant, soilMoisturePercent: val });
                    }}
                    className="w-full accent-sky-600 cursor-pointer"
                  />
                  <div className="flex justify-between items-center text-[10px] text-zinc-400">
                    <span>{t('mygSensorSliderHint')}</span>
                    <span className="text-sky-600 font-semibold">{t('mygSensorAutoWarn', { min: selectedPlant.minMoistureThreshold || 45 })}</span>
                  </div>
                </div>

                <SoilMoistureHistoryChart
                  plants={[selectedPlant]}
                  compactSinglePlant={selectedPlant}
                />
              </div>

              {selectedPlant.notes && (
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl text-xs text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-900/50">
                  <strong>{t('mygCareNotesLabel')}</strong> {selectedPlant.notes}
                </div>
              )}

              {/* GROWTH ANALYTICS & JOURNAL */}
              <div className="border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 bg-zinc-50/50 dark:bg-zinc-800/40 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-5 h-5 text-emerald-600" />
                    <h4 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                      {t('mygGrowthAnalyticsTitle')}
                    </h4>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onOpenJournal && (
                      <button
                        onClick={() => {
                          const targetId = selectedPlant.id;
                          setSelectedPlant(null);
                          onOpenJournal(targetId);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-bold hover:opacity-90 flex items-center gap-1 cursor-pointer"
                      >
                        <BookOpenText className="w-3.5 h-3.5" />
                        <span>{t('navGrowthJournal')}</span>
                      </button>
                    )}
                    <button
                      onClick={() => setSelectedPlantForShare(selectedPlant)}
                      className="px-2.5 py-1.5 rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-300 dark:border-emerald-700 text-xs font-bold hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex items-center gap-1 cursor-pointer"
                      title={t('mygShareJournalTip')}
                    >
                      <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{t('mygShareJournalBtn')}</span>
                    </button>
                    <button
                      onClick={() => setShowAddLogModal(true)}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {t('mygLogTodayBtn')}
                    </button>
                  </div>
                </div>

                {/* Growth Visual progression */}
                <div className="bg-white dark:bg-zinc-900 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2">
                  <div className="text-xs text-zinc-500 flex justify-between">
                    <span>{t('mygHeightProgression')}</span>
                    <span className="text-emerald-600 font-semibold">{t('mygSteadyGrowth')}</span>
                  </div>
                  <div className="flex items-end gap-3 h-28 pt-4 pb-2 px-2 border-b border-zinc-100 dark:border-zinc-800">
                    {selectedPlant.growthHistory.map((g, idx) => {
                      const maxHeight = Math.max(...selectedPlant.growthHistory.map(item => item.heightCm), 80);
                      const heightPercent = Math.max(15, Math.min(100, (g.heightCm / maxHeight) * 100));
                      return (
                        <div key={idx} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                          <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                            {g.heightCm}cm
                          </span>
                          <div
                            style={{ height: `${heightPercent}%` }}
                            className="w-full max-w-[28px] rounded-t-md bg-gradient-to-t from-emerald-600 to-teal-400 transition-all"
                          />
                          <span className="text-[9px] text-zinc-400 truncate max-w-[45px]">
                            {new Date(g.date).toLocaleDateString(localeTag, { day: '2-digit', month: '2-digit' })}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-zinc-500 italic">
                    {t('mygAiEvalText')}
                  </p>
                </div>

                {/* Milestone Entries Timeline with Photos */}
                <div className="space-y-2 pt-1">
                  <div className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                    {t('mygSavedMilestonesTitle', { count: selectedPlant.growthHistory.length })}
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {[...selectedPlant.growthHistory].reverse().map((entry, idx) => (
                      <div
                        key={entry.id || idx}
                        className="flex items-start gap-3 p-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs"
                      >
                        {entry.photoUrl && (
                          <img
                            src={entry.photoUrl}
                            alt={t('mygMilestoneAlt', { date: new Date(entry.date).toLocaleDateString(localeTag) })}
                            referrerPolicy="no-referrer"
                            className="w-12 h-12 rounded-lg object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-zinc-800 dark:text-zinc-200">
                              {new Date(entry.date).toLocaleDateString(localeTag)}
                            </span>
                            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {t('mygMilestoneMetrics', { height: entry.heightCm, leaves: entry.leafCount, health: entry.healthScore })}
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                            {entry.notes || t('mygSteadyGrowth')}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* TIMELINE OF CARE LOGS */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-700 dark:text-zinc-300">
                  <History className="w-4 h-4 text-zinc-500" />
                  <span>{t('mygRecentCareLogsTitle')}</span>
                </div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                  {selectedPlant.careLogs.map((log, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between p-2 rounded-xl bg-zinc-100 dark:bg-zinc-800/60 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        {log.type === 'water' && <Droplets className="w-3.5 h-3.5 text-sky-500" />}
                        {log.type === 'fertilize' && <Sparkles className="w-3.5 h-3.5 text-emerald-500" />}
                        {log.type === 'prune' && <Activity className="w-3.5 h-3.5 text-amber-500" />}
                        <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                          {log.type === 'water' ? t('mygLogWater') : log.type === 'fertilize' ? t('mygLogFertilize') : t('mygLogCare')}
                        </span>
                        <span className="text-zinc-500 text-[11px]">({log.notes || t('mygLogDefaultNote')})</span>
                      </div>
                      <span className="text-[10px] text-zinc-400">
                        {new Date(log.date).toLocaleDateString(localeTag)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-zinc-100 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                {confirmDeleteId === selectedPlant.id ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-rose-600 font-bold">{t('mygDeleteConfirmQuestion')}</span>
                    <button
                      onClick={() => {
                        deletePlant(selectedPlant.id);
                        setConfirmDeleteId(null);
                        setSelectedPlant(null);
                      }}
                      className="px-2.5 py-1 bg-rose-600 text-white rounded-lg text-xs font-bold cursor-pointer"
                    >
                      {t('mygDeleteConfirmBtn')}
                    </button>
                    <button
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2 py-1 bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      {t('svcCancel')}
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmDeleteId(selectedPlant.id)}
                    className="text-xs text-rose-600 hover:text-rose-700 flex items-center gap-1 font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    {t('mygDeleteBtn')}
                  </button>
                )}

                {onAskExpert && (
                  <button
                    onClick={() => {
                      const target = selectedPlant;
                      setSelectedPlant(null);
                      onAskExpert(target);
                    }}
                    className="text-xs text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 font-bold cursor-pointer"
                  >
                    <Stethoscope className="w-4 h-4" />
                    {t('mygAskExpertBtn')}
                  </button>
                )}
              </div>
              <button
                onClick={() => {
                  setConfirmDeleteId(null);
                  setSelectedPlant(null);
                }}
                className="px-4 py-2 bg-zinc-200 dark:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-bold rounded-xl hover:bg-zinc-300 cursor-pointer"
              >
                {t('close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD GROWTH LOG MODAL */}
      {showAddLogModal && selectedPlant && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl p-6 max-w-md w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-100 dark:border-zinc-800">
              <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                {t('mygAddLogModalTitle', { name: selectedPlant.name })}
              </h3>
              <button onClick={() => setShowAddLogModal(false)}>
                <X className="w-5 h-5 text-zinc-400" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold block mb-1 text-zinc-700 dark:text-zinc-300">
                  {t('mygAddLogHeightLabel')}
                </label>
                <input
                  type="number"
                  value={newHeight}
                  onChange={e => setNewHeight(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 font-semibold"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1 text-zinc-700 dark:text-zinc-300">
                  {t('mygAddLogLeafLabel')}
                </label>
                <input
                  type="number"
                  value={newLeafCount}
                  onChange={e => setNewLeafCount(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 font-semibold"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1 text-zinc-700 dark:text-zinc-300">
                  {t('mygAddLogHealthLabel', { score: newHealthScore })}
                </label>
                <input
                  type="range"
                  min="50"
                  max="100"
                  value={newHealthScore}
                  onChange={e => setNewHealthScore(Number(e.target.value))}
                  className="w-full accent-emerald-600 cursor-pointer"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1 text-zinc-700 dark:text-zinc-300">
                  {t('mygAddLogPhotoLabel')}
                </label>
                <div className="flex items-center gap-3">
                  <label className="px-3 py-2 rounded-xl border border-dashed border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:bg-emerald-100/60">
                    <ImageIcon className="w-4 h-4" />
                    <span>{newGrowthPhoto ? t('mygChangePhotoBtn') : t('mygChoosePhotoBtn')}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleGrowthPhotoUpload}
                      className="hidden"
                    />
                  </label>
                  {newGrowthPhoto && (
                    <div className="relative">
                      <img
                        src={newGrowthPhoto}
                        alt="Preview"
                        className="w-12 h-12 rounded-xl object-cover border border-emerald-300"
                      />
                      <button
                        type="button"
                        onClick={() => setNewGrowthPhoto('')}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center text-[10px] cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="font-semibold block mb-1 text-zinc-700 dark:text-zinc-300">
                  {t('mygAddLogObsLabel')}
                </label>
                <textarea
                  rows={2}
                  placeholder={t('mygAddLogObsPlaceholder')}
                  value={newGrowthNotes}
                  onChange={e => setNewGrowthNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => {
                  setShowAddLogModal(false);
                  setNewGrowthPhoto('');
                }}
                className="flex-1 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold text-xs cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                onClick={handleSaveGrowthEntry}
                className="flex-1 py-2 rounded-xl bg-emerald-600 text-white font-bold text-xs hover:bg-emerald-700 cursor-pointer"
              >
                {t('mygSaveMetricsBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PDF REPORT EXPORT MODAL */}
      {selectedPlantForReport && (
        <PlantReportPdfModal
          plant={selectedPlantForReport}
          onClose={() => setSelectedPlantForReport(null)}
          onSendToExpert={onAskExpert}
        />
      )}

      {/* SHARE GROWTH JOURNAL MODAL */}
      {selectedPlantForShare && (
        <ShareJournalModal
          plant={selectedPlantForShare}
          onClose={() => setSelectedPlantForShare(null)}
          onNavigateToCommunity={onNavigateToCommunity}
        />
      )}

      {/* QR LABEL GENERATOR & PRINT MODAL */}
      {qrLabelInitialPlantId !== undefined && (
        <PlantQrLabelModal
          initialPlantId={qrLabelInitialPlantId || undefined}
          onClose={() => setQrLabelInitialPlantId(undefined)}
        />
      )}

      {/* QR CODE SCANNER MODAL */}
      {showQrScanner && (
        <QrPlantScannerModal
          onClose={() => setShowQrScanner(false)}
          onScanSuccess={(plantId) => {
            setShowQrScanner(false);
            onOpenJournal?.(plantId, true);
          }}
        />
      )}

      {/* GEMINI ADAPTIVE CARE SCHEDULE MODAL */}
      {scheduleModalPlantId !== undefined && plants.length > 0 && (
        <GardenGeminiScheduleModal
          plants={plants}
          initialPlantId={scheduleModalPlantId}
          onClose={() => setScheduleModalPlantId(undefined)}
        />
      )}
    </div>
  );
};
