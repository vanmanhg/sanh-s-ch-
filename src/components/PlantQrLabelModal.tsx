import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plant } from '../types';
import { useApp } from '../context/AppContext';
import {
  buildPlantJournalQrUrl,
  exportPlantQrLabelPng,
  generateQrDataUrl,
  QrLabelCustomization,
  QrLabelLayout,
  QrLabelTheme,
} from '../utils/qrPlantLabels';
import {
  Check,
  Download,
  Droplets,
  MapPin,
  Printer,
  QrCode,
  Sprout,
  X,
} from 'lucide-react';

interface PlantQrLabelModalProps {
  initialPlantId?: string;
  onClose: () => void;
}

export const PlantQrLabelModal: React.FC<PlantQrLabelModalProps> = ({
  initialPlantId,
  onClose,
}) => {
  const { plants, farmLocation, t } = useApp();

  const [selectedPlantIds, setSelectedPlantIds] = useState<string[]>(() => {
    if (initialPlantId && plants.some((p) => p.id === initialPlantId)) {
      return [initialPlantId];
    }
    return plants.map((p) => p.id);
  });

  const [layout, setLayout] = useState<QrLabelLayout>('medium');
  const [theme, setTheme] = useState<QrLabelTheme>('botanical');
  const [copies, setCopies] = useState<1 | 2 | 4>(1);
  const [showScientificName, setShowScientificName] = useState<boolean>(true);
  const [showLocation, setShowLocation] = useState<boolean>(true);
  const [showWatering, setShowWatering] = useState<boolean>(true);
  const [customNote, setCustomNote] = useState<string>('');
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isExportingPng, setIsExportingPng] = useState<boolean>(false);

  const selectedPlants = useMemo(
    () => plants.filter((p) => selectedPlantIds.includes(p.id)),
    [plants, selectedPlantIds]
  );

  // Generate crisp QR data URLs whenever selected plants or theme changes
  useEffect(() => {
    let cancelled = false;
    const darkColor = theme === 'botanical' ? '#064e3b' : '#111827';

    const buildAll = async () => {
      const entries = await Promise.all(
        selectedPlants.map(async (plant) => {
          const url = buildPlantJournalQrUrl(plant.id);
          const dataUrl = await generateQrDataUrl(url, {
            width: 300,
            darkColor,
            lightColor: '#ffffff',
          });
          return [plant.id, dataUrl] as const;
        })
      );
      if (!cancelled) {
        const nextMap: Record<string, string> = {};
        for (const [id, dataUrl] of entries) {
          nextMap[id] = dataUrl;
        }
        setQrMap(nextMap);
      }
    };

    if (selectedPlants.length > 0) {
      buildAll().catch(() => {});
    } else {
      setQrMap({});
    }

    return () => {
      cancelled = true;
    };
  }, [selectedPlants, theme]);

  const expandedLabels = useMemo(() => {
    const items: Array<{ key: string; plant: Plant; copyIndex: number }> = [];
    for (const plant of selectedPlants) {
      for (let i = 0; i < copies; i++) {
        items.push({
          key: `${plant.id}-copy-${i}`,
          plant,
          copyIndex: i + 1,
        });
      }
    }
    return items;
  }, [selectedPlants, copies]);

  const togglePlant = (id: string) => {
    setSelectedPlantIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handlePrint = () => {
    if (selectedPlants.length === 0) return;
    window.print();
  };

  const handleDownloadPng = async () => {
    if (selectedPlants.length === 0 || isExportingPng) return;
    setIsExportingPng(true);
    try {
      const customization: QrLabelCustomization = {
        layout,
        theme,
        copies,
        showScientificName,
        showLocation,
        showWatering,
        customNote,
      };
      // Download primary or up to 3 selected plants as individual PNG tags
      const targets = selectedPlants.slice(0, 3);
      for (const plant of targets) {
        await exportPlantQrLabelPng(
          plant,
          customization,
          t('qrWaterEveryDays', { days: plant.wateringFrequencyDays }),
          t('qrScanHintText')
        );
      }
      setStatusMessage(t('qrPngSuccess'));
      window.setTimeout(() => setStatusMessage(null), 3200);
    } catch {
      setStatusMessage(null);
    } finally {
      setIsExportingPng(false);
    }
  };

  const gridColumnsClass =
    layout === 'compact'
      ? 'grid-cols-1 sm:grid-cols-3 print:grid-cols-3'
      : layout === 'medium'
      ? 'grid-cols-1 sm:grid-cols-2 print:grid-cols-2'
      : 'grid-cols-1 print:grid-cols-1';

  const modalContent = (
    <div
      id="printable-report-backdrop"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        id="printable-report-container"
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-zinc-900 rounded-3xl max-w-6xl w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden my-auto flex flex-col max-h-[94vh]"
      >
        {/* Top Toolbar (hidden during print) */}
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-zinc-900 dark:text-zinc-50 truncate">
                {t('qrModalTitle')}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-1">
                {t('qrModalSubtitle')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap justify-end shrink-0">
            {statusMessage && (
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 px-2">
                {statusMessage}
              </span>
            )}
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={selectedPlants.length === 0 || isExportingPng}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-bold hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>{t('qrDownloadPngBtn')}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={selectedPlants.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-4 h-4" />
              <span>{t('qrPrintBtn')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('close')}
              className="p-2 rounded-xl text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Workspace Split: Left Customization Sidebar + Right Printable A4 Sheet */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
          {/* Customization Controls (hidden when printing) */}
          <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-5 bg-zinc-50/60 dark:bg-zinc-900/50 print:hidden">
            {/* Plant Multi-Selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                  {t('qrSelectPlantsLabel')} ({selectedPlantIds.length}/{plants.length})
                </span>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedPlantIds(plants.map((p) => p.id))}
                    className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    {t('qrSelectAllBtn')}
                  </button>
                  <span className="text-zinc-300 dark:text-zinc-700">·</span>
                  <button
                    type="button"
                    onClick={() => setSelectedPlantIds([])}
                    className="font-semibold text-zinc-500 hover:underline cursor-pointer"
                  >
                    {t('qrClearSelectionBtn')}
                  </button>
                </div>
              </div>

              <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                {plants.map((plant) => {
                  const isChecked = selectedPlantIds.includes(plant.id);
                  return (
                    <button
                      key={plant.id}
                      type="button"
                      onClick={() => togglePlant(plant.id)}
                      className={`w-full flex items-center gap-2.5 p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                        isChecked
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-500/70 text-zinc-900 dark:text-zinc-100'
                          : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/70'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                          isChecked
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-zinc-300 dark:border-zinc-600'
                        }`}
                      >
                        {isChecked && <Check className="w-3 h-3" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold truncate">{plant.name}</div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {plant.location || farmLocation.name}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Layout Selector */}
            <div className="space-y-1.5">
              <span className="block text-xs font-bold text-zinc-800 dark:text-zinc-200">
                {t('qrLayoutLabel')}
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'compact', label: t('qrLayoutCompact') },
                    { id: 'medium', label: t('qrLayoutMedium') },
                    { id: 'large', label: t('qrLayoutLarge') },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLayout(item.id)}
                    className={`px-2.5 py-2 rounded-xl border text-[11px] font-semibold transition-colors cursor-pointer ${
                      layout === item.id
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Theme & Copies */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-zinc-800 dark:text-zinc-200">
                  {t('qrThemeLabel')}
                </span>
                <div className="flex flex-col gap-1.5">
                  {(
                    [
                      { id: 'botanical', label: t('qrThemeBotanical') },
                      { id: 'monochrome', label: t('qrThemeMono') },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTheme(item.id)}
                      className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold text-left transition-colors cursor-pointer ${
                        theme === item.id
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-zinc-800 dark:text-zinc-200">
                  {t('qrCopiesLabel')}
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {([1, 2, 4] as const).map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setCopies(count)}
                      className={`py-2 rounded-xl border text-xs font-bold tabular-nums cursor-pointer transition-colors ${
                        copies === count
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      {count}×
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Detail Field Toggles */}
            <div className="space-y-2">
              <span className="block text-xs font-bold text-zinc-800 dark:text-zinc-200">
                {t('qrFieldsLabel')}
              </span>
              <div className="space-y-1.5 text-xs">
                <label className="flex items-center gap-2 cursor-pointer text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={showScientificName}
                    onChange={(e) => setShowScientificName(e.target.checked)}
                    className="rounded accent-emerald-600"
                  />
                  <span>{t('qrFieldScientific')}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={showLocation}
                    onChange={(e) => setShowLocation(e.target.checked)}
                    className="rounded accent-emerald-600"
                  />
                  <span>{t('qrFieldLocation')}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={showWatering}
                    onChange={(e) => setShowWatering(e.target.checked)}
                    className="rounded accent-emerald-600"
                  />
                  <span>{t('qrFieldWatering')}</span>
                </label>
              </div>
            </div>

            {/* Custom Subtitle Note */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-zinc-800 dark:text-zinc-200">
                {t('qrCustomNoteLabel')}
              </label>
              <input
                type="text"
                maxLength={60}
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder={t('qrCustomNotePlaceholder')}
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </aside>

          {/* Printable A4 Sheet Preview */}
          <div className="lg:col-span-8 p-4 sm:p-6 bg-zinc-100 dark:bg-zinc-950/60 overflow-y-auto print:col-span-12 print:p-0 print:bg-white">
            <div
              id="printable-report"
              className="bg-white text-zinc-900 rounded-2xl border border-zinc-200 p-4 sm:p-6 shadow-xs print:border-0 print:rounded-none print:p-0 print:shadow-none"
            >
              {/* Print Header Strip */}
              <div className="flex items-center justify-between gap-4 pb-3 mb-4 border-b border-zinc-200">
                <div>
                  <h3 className="text-sm font-extrabold text-zinc-900">
                    {farmLocation.name}
                  </h3>
                  <p className="text-[11px] text-zinc-500">
                    {t('qrModalTitle')} · {expandedLabels.length}
                  </p>
                </div>
                <span className="text-[11px] font-medium text-zinc-500 tabular-nums">
                  {new Date().toLocaleDateString()}
                </span>
              </div>

              {expandedLabels.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-zinc-100 text-zinc-400 flex items-center justify-center mx-auto">
                    <Sprout className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-bold text-zinc-800">
                    {t('qrSheetEmptyTitle')}
                  </p>
                  <p className="text-xs text-zinc-500 max-w-xs mx-auto">
                    {t('qrSheetEmptyDesc')}
                  </p>
                </div>
              ) : (
                <div className={`grid gap-3 ${gridColumnsClass}`}>
                  {expandedLabels.map(({ key, plant }) => {
                    const qrSrc = qrMap[plant.id];
                    const isBotanical = theme === 'botanical';
                    const isCompact = layout === 'compact';
                    const isLarge = layout === 'large';

                    return (
                      <div
                        key={key}
                        className={`print-avoid-break rounded-xl border border-dashed bg-white flex flex-col justify-between ${
                          isBotanical ? 'border-emerald-500/70' : 'border-zinc-500'
                        } ${isCompact ? 'p-2.5' : isLarge ? 'p-5' : 'p-3.5'}`}
                      >
                        {/* Top Accent Strip */}
                        <div
                          className={`h-1.5 w-full rounded-xs mb-2.5 ${
                            isBotanical ? 'bg-emerald-600' : 'bg-zinc-900'
                          }`}
                        />

                        <div
                          className={`flex items-center gap-3 ${
                            isCompact ? 'flex-col text-center' : 'flex-row text-left'
                          }`}
                        >
                          {/* QR Code Graphic */}
                          <div
                            className={`shrink-0 rounded-lg border border-zinc-200 bg-white p-1 flex items-center justify-center ${
                              isCompact
                                ? 'w-24 h-24'
                                : isLarge
                                ? 'w-32 h-32'
                                : 'w-24 h-24'
                            }`}
                          >
                            {qrSrc ? (
                              <img
                                src={qrSrc}
                                alt={`QR ${plant.name}`}
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <QrCode className="w-8 h-8 text-zinc-300" />
                            )}
                          </div>

                          {/* Plant Text Block */}
                          <div className="min-w-0 flex-1 space-y-1">
                            <h4
                              className={`font-extrabold text-zinc-950 leading-snug ${
                                isLarge
                                  ? 'text-lg'
                                  : isCompact
                                  ? 'text-xs line-clamp-2'
                                  : 'text-sm line-clamp-2'
                              }`}
                            >
                              {plant.name}
                            </h4>

                            {showScientificName && plant.scientificName && (
                              <p className="text-[11px] italic text-zinc-500 truncate">
                                {plant.scientificName}
                              </p>
                            )}

                            <div className="space-y-0.5 text-[11px] text-zinc-700">
                              {showLocation && (plant.location || farmLocation.name) && (
                                <div
                                  className={`flex items-center gap-1 ${
                                    isCompact ? 'justify-center' : ''
                                  }`}
                                >
                                  <MapPin className="w-3 h-3 shrink-0 text-zinc-400" />
                                  <span className="truncate">
                                    {plant.location || farmLocation.name}
                                  </span>
                                </div>
                              )}
                              {showWatering && (
                                <div
                                  className={`flex items-center gap-1 tabular-nums ${
                                    isCompact ? 'justify-center' : ''
                                  }`}
                                >
                                  <Droplets className="w-3 h-3 shrink-0 text-zinc-400" />
                                  <span className="truncate">
                                    {t('qrWaterEveryDays', {
                                      days: plant.wateringFrequencyDays,
                                    })}
                                  </span>
                                </div>
                              )}
                            </div>

                            {customNote.trim() && (
                              <p
                                className={`text-[11px] font-semibold truncate ${
                                  isBotanical ? 'text-emerald-700' : 'text-zinc-800'
                                }`}
                              >
                                {customNote.trim()}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Label Footer */}
                        <div className="mt-2.5 pt-2 border-t border-zinc-200 flex items-center justify-between gap-2 text-[10px] text-zinc-500">
                          <span className="font-semibold truncate">
                            {t('qrScanHintText')}
                          </span>
                          <span className="font-mono tabular-nums shrink-0">
                            #{plant.id.slice(-6)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
