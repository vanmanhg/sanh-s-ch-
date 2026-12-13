import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Aperture,
  Camera,
  CheckCircle2,
  Flashlight,
  RefreshCw,
  Smartphone,
  Sun,
  SwitchCamera,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

export interface CameraFocusOption {
  key: string;
  label: string;
}

interface PlantCameraModalProps {
  isOpen: boolean;
  title: string;
  accent?: 'emerald' | 'rose';
  focusOptions?: CameraFocusOption[];
  selectedFocusKey?: string;
  onSelectFocusKey?: (key: string) => void;
  onCapture: (rawDataUrl: string) => void | Promise<void>;
  onClose: () => void;
  onFallbackNativeCamera: () => void;
  onFallbackGallery: () => void;
}

type LightingQuality = 'checking' | 'good' | 'dark' | 'bright';

export const PlantCameraModal: React.FC<PlantCameraModalProps> = ({
  isOpen,
  title,
  accent = 'emerald',
  focusOptions,
  selectedFocusKey,
  onSelectFocusKey,
  onCapture,
  onClose,
  onFallbackNativeCamera,
  onFallbackGallery,
}) => {
  const { t } = useApp();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const probeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isCameraReady, setIsCameraReady] = useState<boolean>(false);
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState<boolean>(false);
  const [torchOn, setTorchOn] = useState<boolean>(false);
  const [digitalZoom, setDigitalZoom] = useState<1 | 1.5 | 2>(1);
  const [lightingQuality, setLightingQuality] = useState<LightingQuality>('checking');
  const [isCapturing, setIsCapturing] = useState<boolean>(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setIsCameraReady(false);
    setTorchSupported(false);
    setTorchOn(false);
    setLightingQuality('checking');
  }, []);

  const startStream = useCallback(
    async (facing: 'environment' | 'user') => {
      stopStream();
      setCameraError(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(t('camUnsupportedErr'));
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: facing },
              width: { ideal: 1280 },
              height: { ideal: 960 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()[0];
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

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      } catch {
        setCameraError(t('camPermissionErr'));
      }
    },
    [stopStream, t]
  );

  useEffect(() => {
    if (isOpen) {
      setDigitalZoom(1);
      void startStream(cameraFacing);
    } else {
      stopStream();
      setCameraError(null);
    }

    return () => {
      stopStream();
    };
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopStream();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, stopStream]);

  // Real-time center-frame luminance probe to warn farmer before capturing overly dark/overexposed shots
  useEffect(() => {
    if (!isOpen || !isCameraReady) return;

    const sampleLighting = () => {
      const video = videoRef.current;
      if (!video || video.videoWidth < 16 || video.videoHeight < 16) return;
      try {
        if (!probeCanvasRef.current) {
          const c = document.createElement('canvas');
          c.width = 24;
          c.height = 24;
          probeCanvasRef.current = c;
        }
        const pCtx = probeCanvasRef.current.getContext('2d');
        if (!pCtx) return;
        pCtx.drawImage(video, 0, 0, 24, 24);
        const pixels = pCtx.getImageData(0, 0, 24, 24).data;
        let sum = 0;
        const count = 24 * 24;
        for (let i = 0; i < pixels.length; i += 4) {
          sum += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
        }
        const mean = sum / count;
        if (mean < 38) {
          setLightingQuality('dark');
        } else if (mean > 228) {
          setLightingQuality('bright');
        } else {
          setLightingQuality('good');
        }
      } catch {
        setLightingQuality('good');
      }
    };

    const timer = window.setInterval(sampleLighting, 700);
    return () => window.clearInterval(timer);
  }, [isOpen, isCameraReady]);

  const handleFlipCamera = async () => {
    const nextFacing = cameraFacing === 'environment' ? 'user' : 'environment';
    setCameraFacing(nextFacing);
    await startStream(nextFacing);
  };

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const nextTorch = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: nextTorch } as MediaTrackConstraintSet],
      });
      setTorchOn(nextTorch);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleClose = () => {
    stopStream();
    onClose();
  };

  const handleCaptureClick = async () => {
    const video = videoRef.current;
    if (!video || !isCameraReady || video.videoWidth === 0 || video.videoHeight === 0 || isCapturing) {
      setCameraError(t('identifyDarkImageError'));
      return;
    }

    setIsCapturing(true);
    try {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const cropW = Math.round(vw / digitalZoom);
      const cropH = Math.round(vh / digitalZoom);
      const sx = Math.round((vw - cropW) / 2);
      const sy = Math.round((vh - cropH) / 2);

      const canvas = document.createElement('canvas');
      canvas.width = cropW;
      canvas.height = cropH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, cropW, cropH);
      const rawDataUrl = canvas.toDataURL('image/jpeg', 0.92);

      stopStream();
      onClose();
      await onCapture(rawDataUrl);
    } finally {
      setIsCapturing(false);
    }
  };

  if (!isOpen) return null;

  const isRose = accent === 'rose';
  const primaryBtnClass = isRose
    ? 'bg-rose-600 hover:bg-rose-700'
    : 'bg-emerald-600 hover:bg-emerald-700';
  const focusActiveClass = isRose
    ? 'bg-rose-600 text-white border-rose-600'
    : 'bg-emerald-600 text-white border-emerald-600';
  const accentIconClass = isRose ? 'text-rose-600' : 'text-emerald-600';
  const cornerBorderClass = isRose ? 'border-rose-400' : 'border-emerald-400';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="bg-white dark:bg-zinc-900 rounded-3xl max-w-lg w-full overflow-hidden border border-zinc-200 dark:border-zinc-800 shadow-2xl">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-sm text-zinc-900 dark:text-zinc-100 min-w-0">
            <Camera className={`w-4 h-4 shrink-0 ${accentIconClass}`} />
            <span className="truncate">{title}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {!cameraError && torchSupported && (
              <button
                type="button"
                onClick={handleToggleTorch}
                aria-label={t('camTorchToggle')}
                title={t('camTorchToggle')}
                className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                  torchOn
                    ? 'bg-amber-500 text-white'
                    : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                <Flashlight className="w-4 h-4" />
              </button>
            )}
            {!cameraError && (
              <button
                type="button"
                onClick={handleFlipCamera}
                aria-label={t('cameraFlip')}
                title={t('cameraFlip')}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <SwitchCamera className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              aria-label={t('close')}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3.5">
          {cameraError ? (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-5 text-center space-y-3 text-xs text-rose-800 dark:text-rose-200">
              <AlertTriangle className="w-8 h-8 text-rose-600 mx-auto" />
              <p className="font-semibold leading-relaxed">{cameraError}</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    onFallbackNativeCamera();
                  }}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-white font-bold flex items-center gap-1.5 cursor-pointer ${primaryBtnClass}`}
                >
                  <Smartphone className="w-4 h-4" />
                  <span>{t('identifyNativeCamera')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    onFallbackGallery();
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>{t('identifyChooseGallery')}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Live Viewfinder with Reticle & Lighting Guidance */}
              <div className="relative rounded-2xl overflow-hidden bg-black aspect-[4/3]">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  onLoadedMetadata={() => {
                    if (videoRef.current && videoRef.current.videoWidth > 0) {
                      setIsCameraReady(true);
                    }
                  }}
                  onPlaying={() => {
                    if (videoRef.current && videoRef.current.videoWidth > 0) {
                      setIsCameraReady(true);
                    }
                  }}
                  style={{ transform: `scale(${digitalZoom})` }}
                  className="w-full h-full object-cover transition-transform duration-200"
                />

                {/* Viewfinder framing corners */}
                {isCameraReady && (
                  <div className="pointer-events-none absolute inset-6 sm:inset-8">
                    <div className={`absolute top-0 left-0 w-7 h-7 border-t-2 border-l-2 rounded-tl-lg ${cornerBorderClass}`} />
                    <div className={`absolute top-0 right-0 w-7 h-7 border-t-2 border-r-2 rounded-tr-lg ${cornerBorderClass}`} />
                    <div className={`absolute bottom-0 left-0 w-7 h-7 border-b-2 border-l-2 rounded-bl-lg ${cornerBorderClass}`} />
                    <div className={`absolute bottom-0 right-0 w-7 h-7 border-b-2 border-r-2 rounded-br-lg ${cornerBorderClass}`} />
                  </div>
                )}

                {/* Bottom scrim with lighting guidance & zoom controls */}
                {isCameraReady && (
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/45 to-transparent px-3.5 py-2.5 flex items-center justify-between gap-2 text-[11px] text-white">
                    <div className="flex items-center gap-1.5 min-w-0 font-medium">
                      {lightingQuality === 'dark' ? (
                        <>
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span className="truncate text-amber-200">{t('camLightDarkHint')}</span>
                        </>
                      ) : lightingQuality === 'bright' ? (
                        <>
                          <Sun className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                          <span className="truncate text-amber-200">{t('camLightBrightHint')}</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="truncate">
                            {selectedFocusKey === 'leaf'
                              ? t('camGuideLeafHint')
                              : t('camGuideCenterHint')}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <ZoomIn className="w-3.5 h-3.5 text-zinc-300" />
                      {([1, 1.5, 2] as const).map(z => (
                        <button
                          key={z}
                          type="button"
                          onClick={() => setDigitalZoom(z)}
                          className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-bold cursor-pointer transition-colors ${
                            digitalZoom === z
                              ? 'bg-white text-zinc-900'
                              : 'bg-black/40 text-zinc-200 hover:bg-black/70'
                          }`}
                        >
                          {z}x
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {!isCameraReady && (
                  <div className="absolute inset-0 bg-zinc-950/80 flex flex-col items-center justify-center gap-2 text-white text-xs">
                    <RefreshCw className="w-5 h-5 animate-spin text-emerald-400" />
                    <span>{t('identifyCameraWait')}</span>
                  </div>
                )}
              </div>

              {/* Optional quick part focus selector right in viewfinder */}
              {focusOptions && focusOptions.length > 0 && onSelectFocusKey && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {focusOptions.map(opt => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => onSelectFocusKey(opt.key)}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                        selectedFocusKey === opt.key
                          ? focusActiveClass
                          : 'bg-zinc-50 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Bottom Thumb-Zone Action Controls */}
              <div className="flex items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={handleClose}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  {t('close')}
                </button>
                <button
                  type="button"
                  disabled={!isCameraReady || isCapturing}
                  onClick={handleCaptureClick}
                  className={`flex-1 min-h-[46px] py-2.5 px-5 rounded-xl text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap ${primaryBtnClass}`}
                >
                  <Aperture className="w-4 h-4 shrink-0" />
                  <span>{t('camCaptureAndAnalyze')}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
