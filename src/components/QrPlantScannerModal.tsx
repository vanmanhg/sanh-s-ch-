import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { useApp } from '../context/AppContext';
import {
  decodeQrFromImageFile,
  parsePlantIdFromQrPayload,
} from '../utils/qrPlantLabels';
import {
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  Link2,
  Loader2,
  QrCode,
  Upload,
  X,
} from 'lucide-react';

interface QrPlantScannerModalProps {
  onClose: () => void;
  onScanSuccess: (plantId: string) => void;
}

type ScannerMode = 'camera' | 'photo' | 'manual';

export const QrPlantScannerModal: React.FC<QrPlantScannerModalProps> = ({
  onClose,
  onScanSuccess,
}) => {
  const { plants, t } = useApp();

  const [mode, setMode] = useState<ScannerMode>('camera');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStartingCamera, setIsStartingCamera] = useState<boolean>(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [matchedName, setMatchedName] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState<string>('');
  const [isDecodingPhoto, setIsDecodingPhoto] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const hasMatchedRef = useRef<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleDecodedString = useCallback(
    (rawPayload: string) => {
      if (hasMatchedRef.current) return;
      const parsed = parsePlantIdFromQrPayload(rawPayload, plants);
      if (!parsed) {
        setScanError(t('qrScannerNoPlantMatch'));
        return;
      }

      hasMatchedRef.current = true;
      stopCamera();
      setScanError(null);
      setMatchedName(parsed.plant?.name || parsed.plantId);
      window.setTimeout(() => {
        onScanSuccess(parsed.plantId);
        onClose();
      }, 450);
    },
    [plants, stopCamera, onScanSuccess, onClose, t]
  );

  // Live Camera Loop when mode === 'camera'
  useEffect(() => {
    if (mode !== 'camera') {
      stopCamera();
      return;
    }

    let cancelled = false;
    setCameraError(null);
    setScanError(null);
    setIsStartingCamera(true);

    const startCamera = async () => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setIsStartingCamera(false);
        setCameraError(t('qrScannerCameraUnavailable'));
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        setIsStartingCamera(false);

        const scanFrame = () => {
          if (cancelled || hasMatchedRef.current) return;
          const v = videoRef.current;
          const c = canvasRef.current;

          if (v && c && v.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
            const width = v.videoWidth;
            const height = v.videoHeight;
            if (c.width !== width || c.height !== height) {
              c.width = width;
              c.height = height;
            }
            const ctx = c.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, width, height);
              const frame = ctx.getImageData(0, 0, width, height);
              const decoded = jsQR(frame.data, width, height, {
                inversionAttempts: 'dontInvert',
              });
              if (decoded?.data) {
                handleDecodedString(decoded.data);
                return;
              }
            }
          }

          rafRef.current = requestAnimationFrame(scanFrame);
        };

        rafRef.current = requestAnimationFrame(scanFrame);
      } catch {
        if (!cancelled) {
          setIsStartingCamera(false);
          setCameraError(t('qrScannerCameraUnavailable'));
        }
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [mode, stopCamera, handleDecodedString, t]);

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsDecodingPhoto(true);
    setScanError(null);
    try {
      const decodedPayload = await decodeQrFromImageFile(file);
      if (!decodedPayload) {
        setScanError(t('qrScannerNotRecognized'));
        return;
      }
      handleDecodedString(decodedPayload);
    } finally {
      setIsDecodingPhoto(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setScanError(null);
    if (!manualInput.trim()) return;
    handleDecodedString(manualInput);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-zinc-900 rounded-3xl max-w-lg w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden my-auto"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-zinc-900 dark:text-zinc-50 truncate">
                {t('qrScannerTitle')}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {t('qrScannerSubtitle')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="p-2 rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setScanError(null);
                setMode('camera');
              }}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg transition-colors cursor-pointer ${
                mode === 'camera'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span className="truncate">{t('qrScannerCameraTab')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setScanError(null);
                setMode('photo');
              }}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg transition-colors cursor-pointer ${
                mode === 'photo'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span className="truncate">{t('qrScannerPhotoTab')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setScanError(null);
                setMode('manual');
              }}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg transition-colors cursor-pointer ${
                mode === 'manual'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span className="truncate">{t('qrScannerManualTab')}</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {matchedName && (
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center gap-3 text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="text-sm font-bold">
                {t('qrScannerMatchedToast', { name: matchedName })}
              </span>
            </div>
          )}

          {mode === 'camera' && (
            <div className="space-y-3">
              {cameraError ? (
                <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/50 p-6 text-center space-y-3">
                  <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300">
                    {cameraError}
                  </p>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMode('photo')}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                    >
                      {t('qrScannerPhotoTab')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('manual')}
                      className="px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      {t('qrScannerManualTab')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="relative rounded-2xl overflow-hidden bg-zinc-950 aspect-4/3 border border-zinc-800 flex items-center justify-center">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                  {/* Reticle overlay */}
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="w-48 h-48 rounded-2xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                  </div>
                  {isStartingCamera && (
                    <div className="absolute inset-0 bg-zinc-950/80 flex flex-col items-center justify-center gap-2 text-white text-xs">
                      <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
                      <span>{t('qrScannerStartingCamera')}</span>
                    </div>
                  )}
                </div>
              )}
              <canvas ref={canvasRef} className="hidden" />
            </div>
          )}

          {mode === 'photo' && (
            <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/40 p-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                {isDecodingPhoto ? (
                  <Loader2 className="w-6 h-6 animate-spin" />
                ) : (
                  <Upload className="w-6 h-6" />
                )}
              </div>
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 max-w-sm mx-auto">
                {t('qrScannerUploadPrompt')}
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoSelected}
                className="hidden"
              />
              <button
                type="button"
                disabled={isDecodingPhoto}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
              >
                <ImageIcon className="w-4 h-4" />
                <span>{t('qrScannerUploadBtn')}</span>
              </button>
            </div>
          )}

          {mode === 'manual' && (
            <form onSubmit={handleManualSubmit} className="space-y-3">
              <input
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder={t('qrScannerManualPlaceholder')}
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!manualInput.trim()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <QrCode className="w-4 h-4" />
                  <span>{t('qrScannerOpenBtn')}</span>
                </button>
              </div>
            </form>
          )}

          {scanError && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
              {scanError}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
