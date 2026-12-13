import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import { saveDiagnosisToFirestore, TreatmentStep } from '../lib/firebaseDiagnoses';
import sampleDurianImg from '../assets/images/sample_durian_tree_1795531141389.jpg';
import sampleMonsteraImg from '../assets/images/sample_monstera_leaf_1795531143010.jpg';
import sampleCherryTomatoImg from '../assets/images/sample_cherry_tomato_1795531142667.jpg';
import sampleChiliPepperImg from '../assets/images/sample_chili_pepper_1795531143285.jpg';
import {
  Camera,
  Upload,
  Sparkles,
  CheckCircle2,
  Droplets,
  Sun,
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  Plus,
  HelpCircle,
  AlertTriangle,
  Thermometer,
  Sprout,
  CalendarClock,
  Smartphone,
  GitCompareArrows,
  Eye,
  Stethoscope,
  Activity,
  Leaf,
  Layers,
  Cloud,
  CloudOff,
  MessageCircle,
  Loader2,
  Check,
  Clock
} from 'lucide-react';
import { PlantCameraModal } from './PlantCameraModal';
import {
  analyzePlantPhotoOffline,
  ChromaticMetrics,
  enqueueOutboxMutation,
  getOfflineScanRecords,
  OfflineScanRecord,
  saveOfflineScanAndEnqueue,
  subscribeOutboxChanges
} from '../utils/offlineOutbox';

interface PlantIdentifyViewProps {
  onAddedToGarden: () => void;
  onGoToChatbot?: (initialPrompt?: string) => void;
}

interface PossibleMatch {
  name: string;
  scientificName: string;
  confidence: number;
  differenceHint: string;
}

interface DifferentialDiagnosis {
  name: string;
  pathogenType: string;
  likelihood: string;
  distinguishingSign: string;
}

interface IdentifyResultData {
  isPlant?: boolean;
  confidence?: number;
  name: string;
  scientificName: string;
  family: string;
  description: string;
  identifyingFeatures?: string[];
  possibleMatches?: PossibleMatch[];
  uncertainReason?: string;
  lightRequirement: string;
  waterRequirement: string;
  wateringFrequencyDays: number;
  soilType: string;
  temperature: string;
  humidity: string;
  fertilizerSchedule: string;
  careLevel: string;
  toxicity: string;
  quickTips?: string[];
  isHealthy?: boolean;
  diseaseName?: string;
  pathogenType?: string;
  severity?: 'Khỏe mạnh' | 'Nhẹ' | 'Trung bình' | 'Nghiêm trọng';
  affectedAreaPercent?: number;
  impactAssessment?: string;
  spreadRisk?: 'low' | 'medium' | 'high';
  quarantineRecommended?: boolean;
  urgencyLevel?: 'urgent' | 'monitor' | 'safe' | string;
  immediateAction?: string;
  firstAidTiming?: string;
  symptoms?: string[];
  causes?: string;
  differentialDiagnoses?: DifferentialDiagnosis[];
  treatmentSteps?: TreatmentStep[];
  organicTreatment?: string[];
  chemicalTreatment?: string[];
  prevention?: string[];
  followUpDays?: number;
  isOfflineScreening?: boolean;
  chromaticMetrics?: ChromaticMetrics;
}

const prepareImageDataUrl = (
  sourceDataUrl: string,
  maxDim: number,
  quality: number
): Promise<{ dataUrl: string; isNearBlack: boolean }> => {
  return new Promise((resolve) => {
    const img = new Image();
    if (sourceDataUrl.startsWith('http')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      const naturalW = img.naturalWidth || img.width;
      const naturalH = img.naturalHeight || img.height;
      if (naturalW < 16 || naturalH < 16) {
        resolve({ dataUrl: sourceDataUrl, isNearBlack: true });
        return;
      }

      const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
      const w = Math.max(1, Math.round(naturalW * scale));
      const h = Math.max(1, Math.round(naturalH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ dataUrl: sourceDataUrl, isNearBlack: false });
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);

      // Check average pixel luminance so uninitialized/black camera frames are caught immediately
      let isNearBlack = false;
      try {
        const probeSize = 24;
        const probeCanvas = document.createElement('canvas');
        probeCanvas.width = probeSize;
        probeCanvas.height = probeSize;
        const pCtx = probeCanvas.getContext('2d');
        if (pCtx) {
          pCtx.drawImage(canvas, 0, 0, probeSize, probeSize);
          const pixels = pCtx.getImageData(0, 0, probeSize, probeSize).data;
          let sumLum = 0;
          const totalPixels = probeSize * probeSize;
          for (let i = 0; i < pixels.length; i += 4) {
            sumLum += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
          }
          if (sumLum / totalPixels < 6) {
            isNearBlack = true;
          }
        }
      } catch {
        isNearBlack = false;
      }

      resolve({
        dataUrl: canvas.toDataURL('image/jpeg', quality),
        isNearBlack,
      });
    };
    img.onerror = () => resolve({ dataUrl: sourceDataUrl, isNearBlack: false });
    img.src = sourceDataUrl;
  });
};

export const PlantIdentifyView: React.FC<PlantIdentifyViewProps> = ({
  onAddedToGarden,
  onGoToChatbot,
}) => {
  const { addPlant, isOffline, language, t } = useApp();
  const { user: firebaseUser } = useFirebaseAuth();
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [thumbnailPreview, setThumbnailPreview] = useState<string | undefined>(undefined);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [identifyResult, setIdentifyResult] = useState<IdentifyResultData | null>(null);
  const [resultSection, setResultSection] = useState<'care' | 'health'>('care');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successAdded, setSuccessAdded] = useState<boolean>(false);
  const [scheduleCreated, setScheduleCreated] = useState<boolean>(false);
  const [isCreatingSchedule, setIsCreatingSchedule] = useState<boolean>(false);
  const [isSavingDiagnosis, setIsSavingDiagnosis] = useState<boolean>(false);
  const [savedDiagnosisId, setSavedDiagnosisId] = useState<string | null>(null);
  const [cloudSaveError, setCloudSaveError] = useState<string | null>(null);
  const [treatmentScheduled, setTreatmentScheduled] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [failedSamples, setFailedSamples] = useState<Record<number, boolean>>({});

  // Disambiguation refinement state
  const [focusPart, setFocusPart] = useState<'whole' | 'leaf' | 'flower' | 'fruit' | 'stem'>('whole');
  const [userHint, setUserHint] = useState<string>('');
  const [offlineScans, setOfflineScans] = useState<OfflineScanRecord[]>([]);
  const [queuedNoticeText, setQueuedNoticeText] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const refreshScans = async () => {
      const list = await getOfflineScanRecords();
      if (active) setOfflineScans(list);
    };
    void refreshScans();
    const unsub = subscribeOutboxChanges(() => {
      void refreshScans();
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Live Camera Modal state
  const [showCameraModal, setShowCameraModal] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);

  const SAMPLE_PLANTS = [
    {
      name: t('pidSample1'),
      url: sampleDurianImg
    },
    {
      name: t('pidSample2'),
      url: sampleMonsteraImg
    },
    {
      name: t('pidSample3'),
      url: sampleCherryTomatoImg
    },
    {
      name: t('pidSample4'),
      url: sampleChiliPepperImg
    }
  ];

  const openLiveCamera = () => {
    setShowCameraModal(true);
  };

  const closeLiveCamera = () => {
    setShowCameraModal(false);
  };

  const focusPartLabels: Record<typeof focusPart, string> = {
    whole: t('identifyFocusWhole'),
    leaf: t('identifyFocusLeaf'),
    flower: t('identifyFocusFlower'),
    fruit: t('identifyFocusFruit'),
    stem: t('identifyFocusStem')
  };

  const runIdentification = async (
    overrideImage?: string,
    overrideHint?: string
  ) => {
    const targetImage = overrideImage || selectedImage;
    if (!targetImage) return;

    setIsAnalyzing(true);
    setErrorMsg(null);
    setIdentifyResult(null);
    setSuccessAdded(false);
    setScheduleCreated(false);
    setSavedDiagnosisId(null);
    setCloudSaveError(null);
    setTreatmentScheduled(false);
    setQueuedNoticeText(null);

    const runOfflineScreeningFlow = async (imageForScan: string, activeHintText: string) => {
      const screening = await analyzePlantPhotoOffline(
        imageForScan,
        focusPartLabels[focusPart],
        language,
        activeHintText
      );
      setIdentifyResult(screening);
      setResultSection(screening.isHealthy ? 'care' : 'health');

      // Queue compressed photo in IndexedDB for cloud AI refinement when back online
      let queueImage = imageForScan;
      if (!queueImage.startsWith('data:')) {
        try {
          const compact = await prepareImageDataUrl(queueImage, 640, 0.7);
          queueImage = compact.dataUrl;
        } catch {}
      } else if (queueImage.length > 220000) {
        try {
          const compact = await prepareImageDataUrl(queueImage, 640, 0.65);
          queueImage = compact.dataUrl;
        } catch {}
      }

      if (queueImage.startsWith('data:')) {
        await saveOfflineScanAndEnqueue({
          imageBase64: queueImage,
          thumbnailDataUrl: thumbnailPreview,
          focusPart: focusPartLabels[focusPart],
          userHint: activeHintText || undefined,
          language,
          screening,
        });
        setOfflineScans(await getOfflineScanRecords());
        setQueuedNoticeText(t('identifyOfflineQueuedBanner'));
      }
    };

    try {
      const activeHint = (overrideHint ?? userHint).trim();
      if (isOffline) {
        await runOfflineScreeningFlow(targetImage, activeHint);
        return;
      }

      let base64Data = targetImage;
      if (!targetImage.startsWith('data:')) {
        const res = await fetch(targetImage);
        if (!res.ok) throw new Error(t('pidLoadSampleErr'));
        const blob = await res.blob();
        const rawUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error(t('pidReadImgErr')));
          reader.readAsDataURL(blob);
        });
        const prepared = await prepareImageDataUrl(rawUrl, 1280, 0.88);
        base64Data = prepared.dataUrl;
        const compact = await prepareImageDataUrl(rawUrl, 240, 0.65);
        if (compact.dataUrl.length <= 145000) {
          setThumbnailPreview(compact.dataUrl);
        }
      }

      try {
        const response = await fetch('/api/gemini/plant-vision', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: base64Data,
            language,
            focusPart: focusPartLabels[focusPart],
            userHint: activeHint || undefined
          })
        });

        const data = await response.json();
        if (!response.ok || !data?.result) {
          throw new Error(data?.error || t('pidServerErr'));
        }

        const parsed = data.result as IdentifyResultData;
        setIdentifyResult(parsed);
        setResultSection(parsed.isHealthy === false ? 'health' : 'care');
      } catch (networkErr: any) {
        // Automatic client-side fallback when offline or unstable field signal occurs mid-request
        if (!navigator.onLine || String(networkErr?.message || '').toLowerCase().includes('fetch')) {
          await runOfflineScreeningFlow(base64Data, activeHint);
        } else {
          throw networkErr;
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || t('pidAnalyzeFallbackErr'));
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handlePreparedImage = async (rawDataUrl: string, autoIdentify = true) => {
    const { dataUrl, isNearBlack } = await prepareImageDataUrl(rawDataUrl, 1280, 0.88);
    const compact = await prepareImageDataUrl(rawDataUrl, 240, 0.65);
    setSelectedImage(dataUrl);
    setThumbnailPreview(compact.dataUrl.length <= 145000 ? compact.dataUrl : undefined);
    setIdentifyResult(null);
    setErrorMsg(null);
    setSuccessAdded(false);
    setScheduleCreated(false);
    setSavedDiagnosisId(null);
    setCloudSaveError(null);
    setTreatmentScheduled(false);

    if (isNearBlack) {
      setErrorMsg(t('identifyDarkImageError'));
      return;
    }

    if (autoIdentify) {
      await runIdentification(dataUrl);
    }
  };

  const processSelectedFile = (file: File) => {
    if (file.type && !file.type.startsWith('image/')) {
      setErrorMsg(t('pidInvalidImageFile'));
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      await handlePreparedImage(String(reader.result), true);
    };
    reader.readAsDataURL(file);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processSelectedFile(file);
    e.target.value = '';
  };

  const handleSelectSample = (url: string) => {
    setSelectedImage(url);
    setThumbnailPreview(undefined);
    setIdentifyResult(null);
    setErrorMsg(null);
    setSuccessAdded(false);
    setScheduleCreated(false);
    setSavedDiagnosisId(null);
    setCloudSaveError(null);
    setTreatmentScheduled(false);
  };

  const inferCategory = (name: string): 'indoor' | 'vegetable' | 'fruit' | 'flower' | 'herb' | 'bonsai' => {
    const lower = name.toLowerCase();
    if (lower.includes('cà chua') || lower.includes('ớt') || lower.includes('rau') || lower.includes('cải') || lower.includes('tomato') || lower.includes('chili')) {
      return 'vegetable';
    }
    if (lower.includes('sầu riêng') || lower.includes('xoài') || lower.includes('bưởi') || lower.includes('cam') || lower.includes('chanh') || lower.includes('durian') || lower.includes('mango')) {
      return 'fruit';
    }
    if (lower.includes('hoa') || lower.includes('hồng') || lower.includes('lan') || lower.includes('rose') || lower.includes('orchid')) {
      return 'flower';
    }
    if (lower.includes('bạc hà') || lower.includes('húng') || lower.includes('sả') || lower.includes('mint') || lower.includes('basil')) {
      return 'herb';
    }
    if (lower.includes('bonsai') || lower.includes('mai')) {
      return 'bonsai';
    }
    return 'indoor';
  };

  const handleAddIdentifiedPlant = () => {
    if (!identifyResult || successAdded) return;

    addPlant({
      name: identifyResult.name || t('pidNewPlantDefault'),
      scientificName: identifyResult.scientificName || 'Plantae',
      category: inferCategory(String(identifyResult.name || '')),
      imageUrl: selectedImage || sampleCherryTomatoImg,
      wateringFrequencyDays: Math.max(1, Number(identifyResult.wateringFrequencyDays) || 2),
      lastWatered: new Date().toISOString(),
      sunlight: /trực tiếp|direct|full/i.test(identifyResult.lightRequirement || '') ? 'full_sun' : 'partial_sun',
      soilType: identifyResult.soilType || t('pidDefaultSoil'),
      difficulty:
        /khó|hard|difficult/i.test(identifyResult.careLevel || '')
          ? 'hard'
          : /trung bình|medium|moderate/i.test(identifyResult.careLevel || '')
          ? 'medium'
          : 'easy',
      healthScore:
        identifyResult.isHealthy === false
          ? Math.max(45, 100 - Math.round((identifyResult.affectedAreaPercent || 20) * 0.8))
          : 95,
      soilMoisturePercent: 65,
      minMoistureThreshold: 45,
      maxMoistureThreshold: 78,
      location: t('pidMainGarden'),
      notes: identifyResult.description || t('pidIdentifiedNote')
    });

    setSuccessAdded(true);
    setTimeout(() => {
      onAddedToGarden();
    }, 1100);
  };

  const handleCreatePeriodicSchedule = async () => {
    if (!identifyResult || isCreatingSchedule || scheduleCreated) return;
    setIsCreatingSchedule(true);

    const payload = {
      plantName: identifyResult.name || t('pidNewPlantDefault'),
      scientificName: identifyResult.scientificName || '',
      plantCategory: inferCategory(String(identifyResult.name || '')),
      location: t('pidMainGarden'),
      sunlight: /trực tiếp|direct|full/i.test(identifyResult.lightRequirement || '') ? 'full_sun' : 'partial_sun',
      environmentNotes: identifyResult.soilType || '',
      temperatureRange: identifyResult.temperature || '22°C - 32°C',
      humidityLevel: identifyResult.humidity || '60% - 80%',
      wateringFrequencyDays: Math.max(1, Number(identifyResult.wateringFrequencyDays) || 2),
      fertilizingFrequencyDays: 14,
      pruningFrequencyDays: 30,
      pestCheckFrequencyDays: 7,
      recommendedWaterAmount: identifyResult.waterRequirement || t('acpRecDefaultWater'),
      recommendedFertilizer: identifyResult.fertilizerSchedule || t('acpRecDefaultFert'),
      pruningInstructions: t('pidDefaultPrune'),
      specialCareNotes: (identifyResult.quickTips || [])[0] || identifyResult.description || '',
      notificationEnabled: true,
      notificationTime: '07:00'
    };

    try {
      let authHeader: Record<string, string> = { 'x-user-id': 'current_farmer' };
      const currentUser = firebaseUser;
      if (currentUser) {
        try {
          const token = await currentUser.getIdToken();
          authHeader = { Authorization: `Bearer ${token}` };
        } catch {}
      }
      const res = await fetch('/api/care-plans', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeader
        },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error('Cloud SQL fallback');
    } catch {
      try {
        const existing = JSON.parse(localStorage.getItem('nongtro_care_plans') || '[]');
        const nextPlan = { ...payload, id: Date.now(), userId: 'current_farmer', isActive: true };
        localStorage.setItem('nongtro_care_plans', JSON.stringify([nextPlan, ...existing]));
      } catch {}
    } finally {
      setIsCreatingSchedule(false);
      setScheduleCreated(true);
    }
  };

  const handleSelectLookalike = async (match: PossibleMatch) => {
    const confirmHint = `${match.name} (${match.scientificName})`;
    setUserHint(confirmHint);
    await runIdentification(undefined, confirmHint);
  };

  const handleSaveDiagnosisCloud = async () => {
    if (!firebaseUser || !identifyResult || isSavingDiagnosis || savedDiagnosisId) return;
    setIsSavingDiagnosis(true);
    setCloudSaveError(null);
    const payload = {
      plantName: identifyResult.name || t('pidDefaultPlant'),
      scientificName: identifyResult.scientificName || undefined,
      diseaseName:
        identifyResult.diseaseName ||
        (identifyResult.isHealthy === false ? t('pidDefaultDiseasePending') : t('pidDefaultHealthyName')),
      pathogenType: identifyResult.pathogenType || (identifyResult.isHealthy === false ? t('pidDefaultPathogen') : t('pidHealthyBadge')),
      severity: identifyResult.severity || (identifyResult.isHealthy === false ? 'Trung bình' : 'Khỏe mạnh'),
      confidence: Math.max(0, Math.min(100, Math.round(Number(identifyResult.confidence) || 85))),
      isHealthy: identifyResult.isHealthy !== false,
      affectedAreaPercent:
        typeof identifyResult.affectedAreaPercent === 'number'
          ? identifyResult.affectedAreaPercent
          : undefined,
      spreadRisk: identifyResult.spreadRisk,
      quarantineRecommended: identifyResult.quarantineRecommended,
      immediateAction: identifyResult.immediateAction || undefined,
      firstAidTiming: identifyResult.firstAidTiming || undefined,
      causes: identifyResult.causes || identifyResult.description || '',
      symptoms: Array.isArray(identifyResult.symptoms) ? identifyResult.symptoms : [],
      treatmentSteps: Array.isArray(identifyResult.treatmentSteps) ? identifyResult.treatmentSteps : undefined,
      organicTreatment: Array.isArray(identifyResult.organicTreatment) ? identifyResult.organicTreatment : [],
      chemicalTreatment: Array.isArray(identifyResult.chemicalTreatment) ? identifyResult.chemicalTreatment : [],
      prevention: Array.isArray(identifyResult.prevention) ? identifyResult.prevention : [],
      lightRequirement: identifyResult.lightRequirement || undefined,
      waterRequirement: identifyResult.waterRequirement || undefined,
      wateringFrequencyDays: identifyResult.wateringFrequencyDays || undefined,
      soilType: identifyResult.soilType || undefined,
      fertilizerSchedule: identifyResult.fertilizerSchedule || undefined,
      farmerNotes: userHint.trim() || undefined,
      thumbnailDataUrl: thumbnailPreview,
      followUpDays: Number(identifyResult.followUpDays) || 5,
    };
    try {
      if (isOffline) {
        await enqueueOutboxMutation({
          kind: 'diagnosisRecord',
          entityLabel: `${payload.plantName} · ${payload.diseaseName}`,
          payload,
        });
        setSavedDiagnosisId('offline_queued');
        setQueuedNoticeText(t('identifyDiagnosisQueuedOffline'));
        return;
      }
      const id = await saveDiagnosisToFirestore(firebaseUser, payload);
      setSavedDiagnosisId(id);
    } catch {
      await enqueueOutboxMutation({
        kind: 'diagnosisRecord',
        entityLabel: `${payload.plantName} · ${payload.diseaseName}`,
        payload,
      });
      setSavedDiagnosisId('offline_queued');
      setQueuedNoticeText(t('identifyDiagnosisQueuedOffline'));
    } finally {
      setIsSavingDiagnosis(false);
    }
  };

  const handleScheduleFollowUpTreatment = async () => {
    if (!identifyResult || treatmentScheduled) return;
    const payload = {
      plantName: identifyResult.name || t('pidTreatPlantDefault'),
      plantCategory: inferCategory(String(identifyResult.name || '')),
      location: t('pidMainGarden'),
      sunlight: /trực tiếp|direct|full/i.test(identifyResult.lightRequirement || '') ? 'full_sun' : 'partial_sun',
      wateringFrequencyDays: Math.max(1, Number(identifyResult.wateringFrequencyDays) || 2),
      fertilizingFrequencyDays: 14,
      pruningFrequencyDays: 14,
      pestCheckFrequencyDays: Math.max(2, Math.min(14, Number(identifyResult.followUpDays) || 3)),
      recommendedWaterAmount: identifyResult.waterRequirement || t('pidDefaultWaterTreat'),
      recommendedFertilizer: identifyResult.fertilizerSchedule || t('pidDefaultFertTreat'),
      pruningInstructions: identifyResult.organicTreatment?.[0] || t('pidDefaultPruneTreat'),
      specialCareNotes: t('pidScheduleNotePrefix', {
        disease: identifyResult.diseaseName || '',
        causes: identifyResult.causes || '',
      }).slice(0, 280),
      notificationEnabled: true,
      notificationTime: '07:00',
    };
    try {
      let authHeader: Record<string, string> = { 'x-user-id': 'current_farmer' };
      if (firebaseUser) {
        try {
          const token = await firebaseUser.getIdToken();
          authHeader = { Authorization: `Bearer ${token}` };
        } catch {}
      }
      const res = await fetch('/api/care-plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error('fallback');
    } catch {
      try {
        const existing = JSON.parse(localStorage.getItem('nongtro_care_plans') || '[]');
        localStorage.setItem(
          'nongtro_care_plans',
          JSON.stringify([{ ...payload, id: Date.now(), userId: 'current_farmer', isActive: true }, ...existing])
        );
      } catch {}
    }
    setTreatmentScheduled(true);
  };

  const getLocalizedSeverity = (sev?: IdentifyResultData['severity']) => {
    if (sev === 'Khỏe mạnh') return t('diagnosisSeverityHealthy');
    if (sev === 'Nhẹ') return t('diagnosisSeverityMild');
    if (sev === 'Nghiêm trọng') return t('diagnosisSeveritySevere');
    return t('diagnosisSeverityModerate');
  };

  const getSpreadRiskLabel = (risk?: 'low' | 'medium' | 'high') => {
    if (risk === 'high') return t('diagnosisSpreadHigh');
    if (risk === 'low') return t('diagnosisSpreadLow');
    return t('diagnosisSpreadMedium');
  };

  const confidenceValue = typeof identifyResult?.confidence === 'number'
    ? Math.max(0, Math.min(100, Math.round(identifyResult.confidence)))
    : null;
  const isUncertainResult = Boolean(
    identifyResult && (identifyResult.isPlant === false || (confidenceValue !== null && confidenceValue < 65))
  );

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 py-6 space-y-6">
      {/* Title & Introduction */}
      <div className="text-center space-y-1.5">
        <div className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 text-xs font-bold mb-1">
          <Sparkles className="w-3.5 h-3.5" />
          <span>{t('identifyBadge')}</span>
        </div>
        <h2 className="text-xl sm:text-2xl font-extrabold text-zinc-900 dark:text-zinc-100">
          {t('identifyTitle')}
        </h2>
        <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 max-w-lg mx-auto">
          {t('identifySubtitle')}
        </p>
      </div>

      {/* Upload & Camera Box */}
      <div className="bg-white dark:bg-zinc-900 rounded-3xl p-5 sm:p-8 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-5">
        <input
          type="file"
          ref={fileInputRef}
          accept="image/*"
          onChange={handleFileUpload}
          className="hidden"
        />
        <input
          type="file"
          ref={nativeCameraInputRef}
          accept="image/*"
          capture="environment"
          onChange={handleFileUpload}
          className="hidden"
        />

        {!selectedImage ? (
          <div
            onDragOver={e => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={e => {
              e.preventDefault();
              setIsDragging(false);
            }}
            onDrop={e => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) processSelectedFile(file);
            }}
            className={`border-2 border-dashed rounded-2xl p-8 sm:p-10 text-center transition-colors space-y-4 ${
              isDragging
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30'
                : 'border-emerald-300 dark:border-emerald-800/60 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20'
            }`}
          >
            <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-100 dark:bg-emerald-900/60 flex items-center justify-center text-emerald-700 dark:text-emerald-300">
              <Camera className="w-8 h-8" />
            </div>
            <div>
              <p className="font-extrabold text-sm sm:text-base text-zinc-800 dark:text-zinc-200">
                {isDragging ? t('identifyDropActive') : t('identifyDropPrompt')}
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                {t('identifySupportedFormats')}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={openLiveCamera}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
              >
                <Camera className="w-4 h-4" />
                <span>{t('identifyOpenCamera')}</span>
              </button>
              <button
                type="button"
                onClick={() => nativeCameraInputRef.current?.click()}
                className="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Smartphone className="w-4 h-4 text-emerald-600" />
                <span>{t('identifyNativeCamera')}</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Upload className="w-4 h-4 text-emerald-600" />
                <span>{t('identifyChooseGallery')}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="relative rounded-2xl overflow-hidden max-h-80 w-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700">
              <img
                src={selectedImage}
                alt={t('identifyResult')}
                referrerPolicy="no-referrer"
                className="w-full h-80 object-cover"
              />
              <div className="absolute top-3 right-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={openLiveCamera}
                  className="px-3 py-1.5 rounded-xl bg-black/70 text-white text-xs font-bold backdrop-blur-xs hover:bg-black/90 cursor-pointer flex items-center gap-1"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{t('identifyRetake')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedImage(null);
                    setIdentifyResult(null);
                    setErrorMsg(null);
                    setSuccessAdded(false);
                    setScheduleCreated(false);
                    setUserHint('');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-black/70 text-white text-xs font-bold backdrop-blur-xs hover:bg-black/90 cursor-pointer"
                >
                  {t('identifyChooseOther')}
                </button>
              </div>
            </div>

            {/* Focus Part & Hint Controls for Accurate Species Disambiguation */}
            <div className="rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                  {t('identifyFocusLabel')}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['whole', 'leaf', 'flower', 'fruit', 'stem'] as const).map((part) => (
                    <button
                      key={part}
                      type="button"
                      onClick={() => setFocusPart(part)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        focusPart === part
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {focusPartLabels[part]}
                    </button>
                  ))}
                </div>
              </div>

              <input
                type="text"
                maxLength={150}
                value={userHint}
                onChange={(e) => setUserHint(e.target.value)}
                placeholder={t('identifyHintPlaceholder')}
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {errorMsg && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-800 dark:text-rose-200">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
                <button
                  type="button"
                  onClick={() => runIdentification()}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold shrink-0 cursor-pointer"
                >
                  {t('identifyRetry')}
                </button>
              </div>
            )}

            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => runIdentification()}
                disabled={isAnalyzing}
                className="w-full sm:w-auto px-8 py-3 rounded-xl bg-emerald-600 text-white font-extrabold text-sm shadow-md hover:bg-emerald-700 transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isAnalyzing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>{t('analyzingAI')}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>{t('identifyRunBtn')}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Quick Sample Presets */}
        <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800">
          <p className="text-xs font-bold text-zinc-500 mb-2 flex items-center gap-1">
            <HelpCircle className="w-3.5 h-3.5" />
            <span>{t('identifySamplesLabel')}</span>
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {SAMPLE_PLANTS.map((sample, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSelectSample(sample.url)}
                className="flex items-center gap-2 p-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:border-emerald-500 text-left transition-colors cursor-pointer group"
              >
                {!failedSamples[idx] ? (
                  <img
                    src={sample.url}
                    alt={sample.name}
                    referrerPolicy="no-referrer"
                    onError={() => setFailedSamples(prev => ({ ...prev, [idx]: true }))}
                    className="w-10 h-10 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                    <Sprout className="w-5 h-5" />
                  </div>
                )}
                <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 group-hover:text-emerald-600 line-clamp-1">
                  {sample.name}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Offline Chromatic Screening & Cloud AI Refinement History */}
        {offlineScans.length > 0 && (
          <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-zinc-700 dark:text-zinc-300">
              <span className="flex items-center gap-1.5">
                <CloudOff className="w-3.5 h-3.5 text-amber-600" />
                <span>{t('identifyOfflineHistoryTitle')}</span>
              </span>
              <span className="text-[11px] font-medium text-zinc-500 tabular-nums">
                {offlineScans.length}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {offlineScans.slice(0, 4).map(scan => (
                <div
                  key={scan.id}
                  className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/40 flex items-center justify-between gap-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {scan.thumbnailDataUrl ? (
                      <img
                        src={scan.thumbnailDataUrl}
                        alt={scan.offlinePlantName}
                        className="w-10 h-10 rounded-lg object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                        <Leaf className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                        {scan.status === 'refined_by_ai' && scan.refinedResult?.name
                          ? String(scan.refinedResult.name)
                          : scan.offlinePlantName}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {scan.status === 'refined_by_ai'
                          ? t('identifyScanRefinedStatus')
                          : t('identifyScanQueuedStatus')}
                      </div>
                    </div>
                  </div>
                  {scan.status === 'refined_by_ai' && scan.refinedResult && (
                    <button
                      type="button"
                      onClick={() => {
                        const refined = scan.refinedResult as unknown as IdentifyResultData;
                        setIdentifyResult(refined);
                        setResultSection(refined.isHealthy === false ? 'health' : 'care');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shrink-0 cursor-pointer"
                    >
                      {t('identifyOpenRefinedBtn')}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Unified Identification + Disease Diagnosis Result Box */}
      {identifyResult && (
        <div className="bg-white dark:bg-zinc-900 rounded-3xl p-5 sm:p-7 border border-emerald-200 dark:border-emerald-900/60 shadow-sm space-y-5">
          {queuedNoticeText && (
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <CloudOff className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{queuedNoticeText}</span>
            </div>
          )}

          {/* Offline Chromatic Pixel Screening Telemetry Strip */}
          {identifyResult.isOfflineScreening && identifyResult.chromaticMetrics && (
            <div className="rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 p-4 space-y-2">
              <div className="text-xs font-bold text-zinc-800 dark:text-zinc-100 flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-emerald-600" />
                <span>{t('identifyChromaticMetricsTitle')}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
                <div className="p-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <div className="text-[11px] text-zinc-500">{t('identifyMetricGreen')}</div>
                  <div className="font-bold text-emerald-700 dark:text-emerald-400">
                    {identifyResult.chromaticMetrics.chlorophyllGreenPct}%
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <div className="text-[11px] text-zinc-500">{t('identifyMetricYellow')}</div>
                  <div className="font-bold text-amber-700 dark:text-amber-400">
                    {identifyResult.chromaticMetrics.chlorosisYellowPct}%
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <div className="text-[11px] text-zinc-500">{t('identifyMetricBrown')}</div>
                  <div className="font-bold text-rose-700 dark:text-rose-400">
                    {identifyResult.chromaticMetrics.necroticBrownPct}%
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                  <div className="text-[11px] text-zinc-500">{t('identifyMetricPale')}</div>
                  <div className="font-bold text-zinc-700 dark:text-zinc-300">
                    {identifyResult.chromaticMetrics.palePatchPct}%
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Low-confidence / unclear plant warning */}
          {isUncertainResult && (
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-4 flex items-start gap-3 text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs sm:text-sm">
                <p className="font-bold">{t('identifyUncertainTitle')}</p>
                {identifyResult.uncertainReason && (
                  <p className="opacity-90">{identifyResult.uncertainReason}</p>
                )}
              </div>
            </div>
          )}

          {/* Header Summary & Actions */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-zinc-100 dark:border-zinc-800">
            <div className="space-y-1 min-w-0">
              <h3 className="text-lg sm:text-xl font-extrabold text-zinc-900 dark:text-zinc-100 [text-wrap:balance]">
                {identifyResult.name}
              </h3>
              <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="italic">{identifyResult.scientificName}</span>
                <span aria-hidden="true">·</span>
                <span>{identifyResult.family}</span>
                {identifyResult.careLevel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {identifyResult.careLevel}
                    </span>
                  </>
                )}
                {confidenceValue !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-bold text-zinc-800 dark:text-zinc-200 tabular-nums">
                      {t('identifyConfidence', { pct: confidenceValue })}
                    </span>
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCreatePeriodicSchedule}
                disabled={isCreatingSchedule || scheduleCreated}
                className={`min-h-[40px] px-4 py-2 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                  scheduleCreated
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                    : 'bg-zinc-50 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700'
                }`}
              >
                <CalendarClock className="w-4 h-4 text-emerald-600" />
                <span>{scheduleCreated ? t('identifyScheduleDone') : t('identifyCreateSchedule')}</span>
              </button>

              <button
                type="button"
                onClick={handleAddIdentifiedPlant}
                disabled={successAdded}
                className={`min-h-[40px] px-5 py-2 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-all cursor-pointer ${
                  successAdded
                    ? 'bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                }`}
              >
                {successAdded ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>{t('visionAddPlantSuccess')}</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    <span>{t('addToGarden')}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 3-Pillar Unified AI Snapshot: Plant Name · Disease Status · Immediate Action */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                <Sprout className="w-4 h-4 shrink-0" />
                <span>{t('visionSummaryPlantLabel')}</span>
              </div>
              <div className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100 leading-snug">
                {identifyResult.name}
              </div>
              <div className="text-[11px] text-zinc-600 dark:text-zinc-400 flex flex-wrap items-center gap-x-1.5">
                <span className="italic">{identifyResult.scientificName}</span>
                {confidenceValue !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold tabular-nums">
                      {t('identifyConfidence', { pct: confidenceValue })}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div
              className={`p-4 rounded-2xl border space-y-1.5 ${
                identifyResult.isHealthy === false
                  ? 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60'
                  : 'bg-zinc-50 dark:bg-zinc-800/60 border-zinc-200 dark:border-zinc-700/70'
              }`}
            >
              <div
                className={`flex items-center gap-1.5 text-xs font-semibold ${
                  identifyResult.isHealthy === false
                    ? 'text-rose-800 dark:text-rose-300'
                    : 'text-emerald-800 dark:text-emerald-300'
                }`}
              >
                {identifyResult.isHealthy === false ? (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                ) : (
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                )}
                <span>{t('visionSummaryDiseaseLabel')}</span>
              </div>
              <div className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100 leading-snug">
                {identifyResult.diseaseName || t('visionHealthySummary')}
              </div>
              <div className="text-[11px] text-zinc-600 dark:text-zinc-400 flex flex-wrap items-center gap-x-1.5 tabular-nums">
                <span className="font-semibold">{getLocalizedSeverity(identifyResult.severity)}</span>
                <span aria-hidden="true">·</span>
                <span>{t('diagnosisAffectedArea')}: {identifyResult.affectedAreaPercent ?? 0}%</span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 space-y-1.5 flex flex-col justify-between">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-amber-900 dark:text-amber-300">
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>{t('visionSummaryActionLabel')}</span>
                  </span>
                  {identifyResult.firstAidTiming && (
                    <span className="text-[11px] font-bold">{identifyResult.firstAidTiming}</span>
                  )}
                </div>
                <p className="text-xs text-zinc-800 dark:text-zinc-200 leading-relaxed line-clamp-3">
                  {identifyResult.immediateAction ||
                    identifyResult.treatmentSteps?.[0]?.detail ||
                    identifyResult.organicTreatment?.[0] ||
                    identifyResult.quickTips?.[0] ||
                    identifyResult.waterRequirement}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResultSection(resultSection === 'health' ? 'care' : 'health')}
                className="self-start text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer pt-1"
              >
                {resultSection === 'health' ? t('visionViewCareBtn') : t('visionViewTreatmentBtn')}
              </button>
            </div>
          </div>

          {/* Dual Result Section Switcher (Species & Care vs Health & Treatment) */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-zinc-100 dark:bg-zinc-800/80 rounded-xl w-fit">
            <button
              type="button"
              onClick={() => setResultSection('care')}
              className={`min-h-[38px] px-4 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 ${
                resultSection === 'care'
                  ? 'bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-300 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <Sprout className="w-4 h-4" />
              <span>{t('visionCareTab')}</span>
            </button>

            <button
              type="button"
              onClick={() => setResultSection('health')}
              className={`min-h-[38px] px-4 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 ${
                resultSection === 'health'
                  ? 'bg-white dark:bg-zinc-900 text-rose-700 dark:text-rose-300 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <Stethoscope className="w-4 h-4" />
              <span>{t('visionHealthTab', { status: getLocalizedSeverity(identifyResult.severity) })}</span>
            </button>
          </div>

          {resultSection === 'care' ? (
            <div className="space-y-5">
              <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
                {identifyResult.description}
              </p>

              {/* Observed Botanical Traits */}
              {identifyResult.identifyingFeatures && identifyResult.identifyingFeatures.length > 0 && (
                <div className="p-4 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/50 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    <Eye className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>{t('identifyFeaturesTitle')}</span>
                  </div>
                  <ul className="space-y-1 text-xs text-emerald-950 dark:text-emerald-100">
                    {identifyResult.identifyingFeatures.map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-emerald-600 font-bold">•</span>
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Similar Lookalike Species Comparison */}
              {identifyResult.possibleMatches && identifyResult.possibleMatches.length > 0 && (
                <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700/70 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200">
                    <GitCompareArrows className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>{t('identifyLookalikesTitle')}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {identifyResult.possibleMatches.map((match, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-col justify-between gap-2"
                      >
                        <div className="space-y-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                              {match.name}
                            </span>
                            <span className="text-[11px] font-semibold text-zinc-500 tabular-nums shrink-0">
                              {match.confidence}%
                            </span>
                          </div>
                          <p className="text-[11px] italic text-zinc-500 dark:text-zinc-400">
                            {match.scientificName}
                          </p>
                          <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-snug">
                            {match.differenceHint}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={isAnalyzing}
                          onClick={() => handleSelectLookalike(match)}
                          className="self-start px-2.5 py-1 rounded-lg border border-emerald-600/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {t('identifyUseThisSpecies')}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Key Care Parameters */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-950/30 border border-sky-100 dark:border-sky-900/40 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-sky-800 dark:text-sky-300">
                    <Droplets className="w-4 h-4 text-sky-500" />
                    <span>{t('visionWaterAndFreqLabel')}</span>
                  </div>
                  <p className="text-xs text-sky-900 dark:text-sky-200">
                    {identifyResult.waterRequirement} ({identifyResult.wateringFrequencyDays || 2}d)
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/40 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                    <Sun className="w-4 h-4 text-amber-500" />
                    <span>{t('visionLightAndTempLabel')}</span>
                  </div>
                  <p className="text-xs text-amber-900 dark:text-amber-200">
                    {identifyResult.lightRequirement}
                  </p>
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1 tabular-nums">
                    <Thermometer className="w-3 h-3" />
                    <span>{identifyResult.temperature || '22°C - 32°C'} · {identifyResult.humidity || '60% - 80%'}</span>
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/40 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                    <Sprout className="w-4 h-4 text-emerald-600" />
                    <span>{t('visionFertilizerLabel')}</span>
                  </div>
                  <p className="text-xs text-emerald-900 dark:text-emerald-200">
                    {identifyResult.fertilizerSchedule}
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200">
                    <ShieldAlert className="w-4 h-4 text-emerald-600" />
                    <span>{t('visionSoilAndSafetyLabel')}</span>
                  </div>
                  <p className="text-xs text-zinc-700 dark:text-zinc-300">
                    {identifyResult.soilType} · {identifyResult.toxicity}
                  </p>
                </div>
              </div>

              {/* Quick Tips */}
              {identifyResult.quickTips && identifyResult.quickTips.length > 0 && (
                <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 space-y-2">
                  <h4 className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                    {t('visionCareTipsTitle')}
                  </h4>
                  <ul className="space-y-1.5">
                    {identifyResult.quickTips.map((tip: string, idx: number) => (
                      <li key={idx} className="text-xs text-zinc-600 dark:text-zinc-300 flex items-start gap-2">
                        <span className="text-emerald-600 font-bold">•</span>
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {/* Disease Header & Actions */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <span
                      className={`font-bold ${
                        identifyResult.isHealthy === false
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {identifyResult.pathogenType || t('pidHealthyBadge')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                      {identifyResult.name}
                    </span>
                    {identifyResult.followUpDays ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          +{identifyResult.followUpDays}d
                        </span>
                      </>
                    ) : null}
                  </div>
                  <h4 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100">
                    {identifyResult.diseaseName || t('visionHealthySummary')}
                  </h4>
                  {identifyResult.impactAssessment && (
                    <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                      {identifyResult.impactAssessment}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {firebaseUser && !savedDiagnosisId && identifyResult.isPlant !== false && (
                    <button
                      type="button"
                      disabled={isSavingDiagnosis}
                      onClick={handleSaveDiagnosisCloud}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {isSavingDiagnosis ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Cloud className="w-3.5 h-3.5" />}
                      <span>{t('visionSaveDiagnosisCloud')}</span>
                    </button>
                  )}

                  {savedDiagnosisId && (
                    <div className="min-h-[38px] px-3 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-semibold text-xs flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{t('visionDiagnosisSavedCloud')}</span>
                    </div>
                  )}

                  {identifyResult.isHealthy === false && (
                    <button
                      type="button"
                      disabled={treatmentScheduled}
                      onClick={handleScheduleFollowUpTreatment}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer ${
                        treatmentScheduled
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-amber-600 text-white hover:bg-amber-700'
                      }`}
                    >
                      {treatmentScheduled ? <Check className="w-3.5 h-3.5" /> : <CalendarClock className="w-3.5 h-3.5" />}
                      <span>{treatmentScheduled ? t('visionScheduleTreatmentDone') : t('visionScheduleTreatmentBtn')}</span>
                    </button>
                  )}

                  {onGoToChatbot && (
                    <button
                      type="button"
                      onClick={() =>
                        onGoToChatbot(
                          t('pidAskChatbotPrompt', {
                            name: identifyResult.name,
                            sci: identifyResult.scientificName,
                            disease: identifyResult.diseaseName || '',
                            severity: getLocalizedSeverity(identifyResult.severity),
                          })
                        )
                      }
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>{t('visionAskDoctorBtn')}</span>
                    </button>
                  )}
                </div>
              </div>

              {cloudSaveError && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-800 dark:text-rose-200 font-semibold">
                  {cloudSaveError}
                </div>
              )}

              {/* Severity, Affected Area & Spread Risk */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/70 space-y-1.5">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 font-medium flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-rose-500" />
                    <span>{t('diagnosisSeverityLabel')}</span>
                  </div>
                  <div
                    className={`text-base font-bold flex items-center gap-1.5 ${
                      identifyResult.severity === 'Nghiêm trọng'
                        ? 'text-rose-600 dark:text-rose-400'
                        : identifyResult.severity === 'Trung bình'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {identifyResult.severity === 'Nghiêm trọng' ? (
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                    ) : identifyResult.severity === 'Trung bình' ? (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                    )}
                    <span>{getLocalizedSeverity(identifyResult.severity)}</span>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-500 dark:text-zinc-400 font-medium">
                      {t('diagnosisAffectedArea')}
                    </span>
                    <span className="font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                      {identifyResult.affectedAreaPercent ?? 0}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        (identifyResult.affectedAreaPercent ?? 0) >= 45
                          ? 'bg-rose-600'
                          : (identifyResult.affectedAreaPercent ?? 0) >= 15
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(4, identifyResult.affectedAreaPercent ?? 0))}%` }}
                    />
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/70 space-y-1.5">
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 font-medium">
                    {t('diagnosisSpreadRisk')}
                  </div>
                  <div
                    className={`text-sm font-bold ${
                      identifyResult.spreadRisk === 'high'
                        ? 'text-rose-600 dark:text-rose-400'
                        : identifyResult.spreadRisk === 'low'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {getSpreadRiskLabel(identifyResult.spreadRisk)}
                  </div>
                </div>
              </div>

              {identifyResult.quarantineRecommended && identifyResult.isHealthy === false && (
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/70 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-900 dark:text-rose-200">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span className="font-semibold leading-relaxed">{t('diagnosisQuarantineAlert')}</span>
                </div>
              )}

              {/* Step-by-Step Treatment Roadmap */}
              {identifyResult.treatmentSteps && identifyResult.treatmentSteps.length > 0 && (
                <div className="space-y-3">
                  <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-600" />
                    <span>{t('visionTreatmentRoadmapTitle')}</span>
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {identifyResult.treatmentSteps.map((step, idx) => (
                      <div
                        key={idx}
                        className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/70 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="w-6 h-6 rounded-lg bg-emerald-600 text-white text-xs font-bold tabular-nums flex items-center justify-center">
                            {step.stepNumber || idx + 1}
                          </span>
                          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            {step.timing}
                          </span>
                        </div>
                        <h5 className="font-bold text-xs sm:text-sm text-zinc-900 dark:text-zinc-100">
                          {step.title}
                        </h5>
                        <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                          {step.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Symptoms & Causes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {identifyResult.symptoms && identifyResult.symptoms.length > 0 && (
                  <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 space-y-2">
                    <h4 className="text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-500" />
                      <span>{t('visionSymptomsTitle')}</span>
                    </h4>
                    <ul className="space-y-1.5">
                      {identifyResult.symptoms.map((s, idx) => (
                        <li key={idx} className="text-xs text-zinc-600 dark:text-zinc-300 flex items-start gap-2">
                          <span className="text-rose-500 font-bold">•</span>
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {identifyResult.causes && (
                  <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 space-y-2">
                    <h4 className="text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-indigo-500" />
                      <span>{t('visionCausesTitle')}</span>
                    </h4>
                    <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                      {identifyResult.causes}
                    </p>
                  </div>
                )}
              </div>

              {/* Differential Diagnoses */}
              {identifyResult.differentialDiagnoses && identifyResult.differentialDiagnoses.length > 0 && (
                <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 space-y-3">
                  <h4 className="text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                    <GitCompareArrows className="w-4 h-4 text-sky-600" />
                    <span>{t('diagnosisDifferentialTitle')}</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {identifyResult.differentialDiagnoses.map((diff, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700/70 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-zinc-900 dark:text-zinc-100">{diff.name}</span>
                          <span className="text-zinc-500 dark:text-zinc-400 shrink-0">
                            {diff.pathogenType} · {diff.likelihood}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                          {diff.distinguishingSign}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Organic Solutions */}
              {identifyResult.organicTreatment && identifyResult.organicTreatment.length > 0 && (
                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 space-y-2">
                  <div className="flex items-center gap-2">
                    <Leaf className="w-4 h-4 text-emerald-600" />
                    <h4 className="font-bold text-xs sm:text-sm text-emerald-950 dark:text-emerald-200">
                      {t('visionOrganicRemediesTitle')}
                    </h4>
                  </div>
                  <ul className="space-y-1.5 pl-1">
                    {identifyResult.organicTreatment.map((step, idx) => (
                      <li key={idx} className="text-xs text-emerald-900 dark:text-emerald-100 flex items-start gap-2">
                        <span className="font-bold text-emerald-600">✓</span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Chemical Solutions */}
              {identifyResult.chemicalTreatment && identifyResult.chemicalTreatment.length > 0 && (
                <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 space-y-2">
                  <h4 className="font-bold text-xs text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-amber-600" />
                    <span>{t('visionChemicalRemediesTitle')}</span>
                  </h4>
                  <ul className="space-y-1.5 pl-1">
                    {identifyResult.chemicalTreatment.map((med, idx) => (
                      <li key={idx} className="text-xs text-amber-900 dark:text-amber-100 flex items-start gap-2">
                        <span className="font-bold text-amber-600">!</span>
                        <span>{med}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Prevention */}
              {identifyResult.prevention && identifyResult.prevention.length > 0 && (
                <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 space-y-2">
                  <h4 className="text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>{t('visionPreventionTitle')}</span>
                  </h4>
                  <ul className="space-y-1.5">
                    {identifyResult.prevention.map((prev, idx) => (
                      <li key={idx} className="text-xs text-zinc-600 dark:text-zinc-300 flex items-start gap-2">
                        <span className="text-emerald-600 font-bold">•</span>
                        <span>{prev}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* LIVE CAMERA MODAL */}
      <PlantCameraModal
        isOpen={showCameraModal}
        title={t('identifyModalTitle')}
        accent="emerald"
        focusOptions={(['whole', 'leaf', 'flower', 'fruit', 'stem'] as const).map(part => ({
          key: part,
          label: focusPartLabels[part],
        }))}
        selectedFocusKey={focusPart}
        onSelectFocusKey={key => setFocusPart(key as typeof focusPart)}
        onCapture={rawDataUrl => handlePreparedImage(rawDataUrl, true)}
        onClose={closeLiveCamera}
        onFallbackNativeCamera={() => nativeCameraInputRef.current?.click()}
        onFallbackGallery={() => fileInputRef.current?.click()}
      />
    </div>
  );
};
