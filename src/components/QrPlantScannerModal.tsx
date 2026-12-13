import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { useApp } from '../context/AppContext';
import {
  decodeQrFromImageFile,
  getNativeQrDetector,
  parsePlantIdFromQrPayload,
} from '../utils/qrPlantLabels';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Flashlight,
  Image as ImageIcon,
  Link2,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Sprout,
  SwitchCamera,
  Upload,
  X,
} from 'lucide-react';

interface QrPlantScannerModalProps {
  onClose: () => void;
  onScanSuccess: (plantId: string, entryId?: string) => void;
}

type ScannerMode = 'camera' | 'photo' | 'manual';
type CameraBlockReason =
  | 'permission_denied'
  | 'no_camera'
  | 'in_use'
  | 'unavailable'
  | null;

export const QrPlantScannerModal: React.FC<QrPlantScannerModalProps> = ({
  onClose,
  onScanSuccess,
}) => {
  const { plants, t } = useApp();

  const [mode, setMode] = useState<ScannerMode>('camera');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState<boolean>(false);
  const [torchOn, setTorchOn] = useState<boolean>(false);
  const [cameraBlockReason, setCameraBlockReason] = useState<CameraBlockReason>(null);
  const [cameraRetryNonce, setCameraRetryNonce] = useState<number>(0);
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
  const lastUnmatchedHintRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const captureInputRef = useRef<HTMLInputElement | null>(null);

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
    setTorchSupported(false);
    setTorchOn(false);
  }, []);

  // Close modal with Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopCamera();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, stopCamera]);

  const handleDecodedString = useCallback(
    (rawPayload: string): boolean => {
      if (hasMatchedRef.current) return true;
      const parsed = parsePlantIdFromQrPayload(rawPayload, plants);
      if (!parsed) {
        setScanError(t('qrScannerNoPlantMatch'));
        return false;
      }

      hasMatchedRef.current = true;
      stopCamera();
      setScanError(null);
      setMatchedName(parsed.plant?.name || parsed.plantId);
      window.setTimeout(() => {
        onScanSuccess(parsed.plantId, parsed.entryId);
      }, 180);
      return true;
    },
    [plants, stopCamera, onScanSuccess, t]
  );

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (!track || !torchSupported) return;
    const nextTorch = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: nextTorch } as MediaTrackConstraintSet],
      });
      setTorchOn(nextTorch);
    } catch {
      // Ignore unsupported hardware constraint errors
    }
  };

  // Monitor browser camera permission updates while modal is open
  useEffect(() => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.permissions ||
      typeof navigator.permissions.query !== 'function'
    ) {
      return;
    }

    let active = true;
    let statusObj: PermissionStatus | null = null;

    navigator.permissions
      .query({ name: 'camera' as PermissionName })
      .then((permStatus) => {
        if (!active) return;
        statusObj = permStatus;
        if (permStatus.state === 'denied') {
          setCameraBlockReason('permission_denied');
        }
        permStatus.onchange = () => {
          if (!active) return;
          if (permStatus.state === 'granted') {
            setCameraBlockReason(null);
            setCameraRetryNonce((n) => n + 1);
          } else if (permStatus.state === 'denied') {
            stopCamera();
            setIsStartingCamera(false);
            setCameraBlockReason('permission_denied');
          }
        };
      })
      .catch(() => {
        // Safari/Firefox may not support permissions.query({ name: 'camera' })
      });

    return () => {
      active = false;
      if (statusObj) {
        statusObj.onchange = null;
      }
    };
  }, [stopCamera]);

  // Live Camera Loop with constraint fallback & permission classification
  useEffect(() => {
    if (mode !== 'camera') {
      stopCamera();
      return;
    }

    let cancelled = false;
    setCameraBlockReason(null);
    setScanError(null);
    setIsStartingCamera(true);

    const classifyCameraError = (err: unknown): CameraBlockReason => {
      const name = (err as { name?: string })?.name || '';
      const message = String((err as { message?: string })?.message || '').toLowerCase();

      if (
        name === 'NotAllowedError' ||
        name === 'PermissionDeniedError' ||
        message.includes('permission') ||
        message.includes('denied')
      ) {
        return 'permission_denied';
      }
      if (
        name === 'NotFoundError' ||
        name === 'DevicesNotFoundError' ||
        message.includes('not found') ||
        message.includes('requested device not found')
      ) {
        return 'no_camera';
      }
      if (
        name === 'NotReadableError' ||
        name === 'TrackStartError' ||
        name === 'AbortError'
      ) {
        return 'in_use';
      }
      return 'unavailable';
    };

    const requestCameraStream = async (): Promise<MediaStream> => {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch (primaryErr) {
        const errName = (primaryErr as { name?: string })?.name || '';
        if (errName === 'OverconstrainedError' || errName === 'ConstraintNotSatisfiedError') {
          return await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
        throw primaryErr;
      }
    };

    const startCamera = async () => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (!cancelled) {
          setIsStartingCamera(false);
          setCameraBlockReason('unavailable');
        }
        return;
      }

      try {
        const stream = await requestCameraStream();

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()?.[0];
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          try {
            const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {
              torch?: boolean;
            };
            setTorchSupported(Boolean(caps?.torch));
          } catch {
            setTorchSupported(false);
          }
        }

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        setIsStartingCamera(false);

        const nativeDetector = getNativeQrDetector();
        let isNativeBusy = false;
        let lastJsQrMs = 0;

        const processCandidatePayload = (payload: string) => {
          const matched = handleDecodedString(payload);
          if (!matched) {
            lastUnmatchedHintRef.current = Date.now();
          }
          return matched;
        };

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

              if (nativeDetector && !isNativeBusy) {
                isNativeBusy = true;
                nativeDetector
                  .detect(c)
                  .then((codes) => {
                    if (cancelled || hasMatchedRef.current) return;
                    const raw = codes.find((b) => Boolean(b.rawValue))?.rawValue;
                    if (raw) {
                      processCandidatePayload(raw);
                    }
                  })
                  .catch(() => {})
                  .finally(() => {
                    isNativeBusy = false;
                  });
              }

              const now = performance.now();
              if (now - lastJsQrMs >= 110) {
                lastJsQrMs = now;
                const frame = ctx.getImageData(0, 0, width, height);
                const decoded = jsQR(frame.data, width, height, {
                  inversionAttempts: 'attemptBoth',
                });
                if (decoded?.data) {
                  const matched = processCandidatePayload(decoded.data);
                  if (matched) return;
                } else if (
                  lastUnmatchedHintRef.current > 0 &&
                  Date.now() - lastUnmatchedHintRef.current > 3500
                ) {
                  lastUnmatchedHintRef.current = 0;
                  setScanError(null);
                }
              }
            }
          }

          if (!cancelled && !hasMatchedRef.current) {
            rafRef.current = requestAnimationFrame(scanFrame);
          }
        };

        rafRef.current = requestAnimationFrame(scanFrame);
      } catch (err) {
        if (!cancelled) {
          setIsStartingCamera(false);
          setCameraBlockReason(classifyCameraError(err));
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [mode, facingMode, cameraRetryNonce, stopCamera, handleDecodedString]);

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

  const quickMatchingPlants = useMemo(() => {
    const q = manualInput.trim().replace(/^#/, '').toLowerCase();
    if (!q) return plants.slice(0, 8);
    return plants
      .filter(
        (p) =>
          p.id.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          p.scientificName.toLowerCase().includes(q) ||
          (p.location || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [plants, manualInput]);

  const cameraFallbackCopy = useMemo(() => {
    switch (cameraBlockReason) {
      case 'permission_denied':
        return {
          title: t('qrScannerPermDeniedTitle'),
          desc: t('qrScannerPermDeniedDesc'),
          isPermission: true,
        };
      case 'no_camera':
        return {
          title: t('qrScannerCameraTab'),
          desc: t('qrScannerNoCameraDesc'),
          isPermission: false,
        };
      case 'in_use':
        return {
          title: t('qrScannerCameraTab'),
          desc: t('qrScannerCameraBusyDesc'),
          isPermission: false,
        };
      default:
        return {
          title: t('qrScannerCameraTab'),
          desc: t('qrScannerCameraUnavailable'),
          isPermission: false,
        };
    }
  }, [cameraBlockReason, t]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('qrScannerTitle')}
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
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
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
              className={`min-h-[40px] flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                mode === 'camera'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Camera className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t('qrScannerCameraTab')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setScanError(null);
                setMode('photo');
              }}
              className={`min-h-[40px] flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                mode === 'photo'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t('qrScannerPhotoTab')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setScanError(null);
                setMode('manual');
              }}
              className={`min-h-[40px] flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                mode === 'manual'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t('qrScannerManualTab')}</span>
            </button>
          </div>
        </div>

        {/* Hidden OS Camera Photo Capture & Gallery Upload Inputs */}
        <input
          ref={captureInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handlePhotoSelected}
          className="hidden"
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handlePhotoSelected}
          className="hidden"
        />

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
              {cameraBlockReason ? (
                <div className="space-y-3">
                  <div className="rounded-2xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/30 p-5 text-center space-y-3">
                    <div className="w-11 h-11 rounded-2xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto">
                      {cameraFallbackCopy.isPermission ? (
                        <ShieldAlert className="w-5 h-5" />
                      ) : (
                        <CameraOff className="w-5 h-5" />
                      )}
                    </div>

                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
                        {cameraFallbackCopy.title}
                      </h3>
                      <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed max-w-sm mx-auto">
                        {cameraFallbackCopy.desc}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setCameraRetryNonce((n) => n + 1)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 text-xs font-bold hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{t('qrScannerRetryCamBtn')}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isDecodingPhoto}
                        onClick={() => captureInputRef.current?.click()}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                      >
                        {isDecodingPhoto ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Camera className="w-3.5 h-3.5" />
                        )}
                        <span>{t('qrScannerCapturePhotoBtn')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setMode('manual')}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-bold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>{t('qrScannerManualTab')}</span>
                      </button>
                    </div>
                  </div>

                  {/* Direct 1-click Garden Plant Log Jump List when camera is unavailable */}
                  {plants.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                        {t('qrScannerQuickPickTitle')}
                      </p>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                        {plants.slice(0, 6).map((plant) => (
                          <button
                            key={plant.id}
                            type="button"
                            onClick={() => handleDecodedString(plant.id)}
                            className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/50 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/40 hover:border-emerald-300 dark:hover:border-emerald-700 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Sprout className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                {plant.name}
                              </span>
                            </div>
                            <span className="text-[11px] font-mono font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
                              #{plant.id.slice(-6)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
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

                  {/* Camera Hardware Controls */}
                  {!isStartingCamera && (
                    <div className="flex items-center justify-end gap-2">
                      {torchSupported && (
                        <button
                          type="button"
                          onClick={toggleTorch}
                          className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            torchOn
                              ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300'
                              : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700'
                          }`}
                        >
                          <Flashlight className="w-3.5 h-3.5" />
                          <span>{t('qrScannerTorchBtn')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setFacingMode((prev) =>
                            prev === 'environment' ? 'user' : 'environment'
                          )
                        }
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <SwitchCamera className="w-3.5 h-3.5" />
                        <span>{t('qrScannerFlipCamBtn')}</span>
                      </button>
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
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  disabled={isDecodingPhoto}
                  onClick={() => captureInputRef.current?.click()}
                  className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-emerald-600 dark:border-emerald-500 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <Camera className="w-4 h-4" />
                  <span>{t('qrScannerCapturePhotoBtn')}</span>
                </button>
                <button
                  type="button"
                  disabled={isDecodingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>{t('qrScannerUploadBtn')}</span>
                </button>
              </div>
            </div>
          )}

          {mode === 'manual' && (
            <div className="space-y-3">
              <form onSubmit={handleManualSubmit} className="space-y-3">
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => {
                    setScanError(null);
                    setManualInput(e.target.value);
                  }}
                  placeholder={t('qrScannerManualPlaceholder')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={!manualInput.trim()}
                    className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>{t('qrScannerOpenBtn')}</span>
                  </button>
                </div>
              </form>

              {quickMatchingPlants.length > 0 && (
                <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-1.5 max-h-52 overflow-y-auto">
                  {quickMatchingPlants.map((plant) => (
                    <button
                      key={plant.id}
                      type="button"
                      onClick={() => handleDecodedString(plant.id)}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/50 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/40 hover:border-emerald-300 dark:hover:border-emerald-700 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Sprout className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                            {plant.name}
                          </div>
                          {plant.location && (
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                              {plant.location}
                            </div>
                          )}
                        </div>
                      </div>
                      <span className="text-[11px] font-mono font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
                        #{plant.id.slice(-6)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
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
