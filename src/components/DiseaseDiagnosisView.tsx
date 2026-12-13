import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import {
  deleteDiagnosisFromFirestore,
  DiagnosisPayload,
  SavedDiseaseDiagnosis,
  saveDiagnosisToFirestore,
  subscribeUserDiagnoses,
  TreatmentStep,
  updateDiagnosisStatusInFirestore,
} from '../lib/firebaseDiagnoses';
import sampleLeafSpotImg from '../assets/images/sample_leaf_spot_1795250569621.jpg';
import samplePowderyMildewImg from '../assets/images/sample_powdery_mildew_1795250569406.jpg';
import sampleMealybugPestImg from '../assets/images/sample_mealybug_pest_1795250568974.jpg';
import {
  Camera,
  Upload,
  AlertTriangle,
  Sparkles,
  ShieldCheck,
  ShieldAlert,
  Stethoscope,
  RefreshCw,
  Leaf,
  Layers,
  HelpCircle,
  BookOpen,
  MessageCircle,
  Cloud,
  CheckCircle2,
  Clock,
  Trash2,
  LogIn,
  Loader2,
  Sprout,
  BookmarkCheck,
  Check,
  WifiOff,
  CalendarClock,
  Smartphone,
  GitCompareArrows,
  Activity,
  Sun,
  Droplets,
  Thermometer,
  Plus,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PlantCameraModal } from './PlantCameraModal';
import {
  analyzePlantPhotoOffline,
  saveOfflineScanAndEnqueue,
} from '../utils/offlineOutbox';

interface DiseaseDiagnosisViewProps {
  onGoToChatbot: (initialPrompt?: string) => void;
  onGoToLibrary: () => void;
}

interface DifferentialDiagnosis {
  name: string;
  pathogenType: string;
  likelihood: string;
  distinguishingSign: string;
}

interface DiagnosisViewResult extends DiagnosisPayload {
  isPlantDetected?: boolean;
  unclearReason?: string;
  affectedAreaPercent?: number;
  impactAssessment?: string;
  spreadRisk?: 'low' | 'medium' | 'high';
  quarantineRecommended?: boolean;
  urgencyLevel?: 'urgent' | 'monitor' | 'safe' | string;
  immediateAction?: string;
  firstAidTiming?: string;
  differentialDiagnoses?: DifferentialDiagnosis[];
  scientificName?: string;
  family?: string;
  description?: string;
  identifyingFeatures?: string[];
  lightRequirement?: string;
  waterRequirement?: string;
  wateringFrequencyDays?: number;
  soilType?: string;
  temperature?: string;
  humidity?: string;
  fertilizerSchedule?: string;
  careLevel?: string;
  toxicity?: string;
  quickTips?: string[];
}

type AffectedPartKey = 'whole' | 'leaf' | 'stem' | 'root' | 'flower_fruit';
type HistoryFilterKey = 'all' | 'active' | 'treating' | 'resolved';

const SAMPLE_DISEASES = [
  {
    titleKey: 'diagSample1Title',
    cropKey: 'diagSample1Crop',
    part: 'leaf' as AffectedPartKey,
    url: sampleLeafSpotImg,
    noteKey: 'diagSample1Note',
  },
  {
    titleKey: 'diagSample2Title',
    cropKey: 'diagSample2Crop',
    part: 'leaf' as AffectedPartKey,
    url: samplePowderyMildewImg,
    noteKey: 'diagSample2Note',
  },
  {
    titleKey: 'diagSample3Title',
    cropKey: 'diagSample3Crop',
    part: 'stem' as AffectedPartKey,
    url: sampleMealybugPestImg,
    noteKey: 'diagSample3Note',
  },
];

const prepareDiagnosisImageDataUrl = (
  sourceDataUrl: string,
  maxDim: number,
  quality: number
): Promise<{ dataUrl: string; isNearBlack: boolean }> => {
  return new Promise(resolve => {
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

export const DiseaseDiagnosisView: React.FC<DiseaseDiagnosisViewProps> = ({
  onGoToChatbot,
  onGoToLibrary,
}) => {
  const { plants, addPlant, addCareLog, isOffline, language, localeTag, t } = useApp();
  const { user, authReady, isSigningIn, signInWithGoogle } = useFirebaseAuth();

  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [thumbnailPreview, setThumbnailPreview] = useState<string | undefined>(undefined);
  const [affectedPart, setAffectedPart] = useState<AffectedPartKey>('leaf');
  const [farmerNotes, setFarmerNotes] = useState<string>('');
  const [linkedPlantId, setLinkedPlantId] = useState<string>('');
  const [isDiagnosing, setIsDiagnosing] = useState<boolean>(false);
  const [diagnosisError, setDiagnosisError] = useState<string | null>(null);
  const [diagnosisResult, setDiagnosisResult] = useState<DiagnosisViewResult | null>(null);
  const [savedCareLogDone, setSavedCareLogDone] = useState<boolean>(false);
  const [addedPlantDone, setAddedPlantDone] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isSpeakingTreatment, setIsSpeakingTreatment] = useState<boolean>(false);
  const [completedStepMap, setCompletedStepMap] = useState<Record<string, number[]>>(() => {
    try {
      const raw = localStorage.getItem('nongtro_diag_checklist_v1');
      return raw ? (JSON.parse(raw) as Record<string, number[]>) : {};
    } catch {
      return {};
    }
  });

  // Firebase Firestore cloud history state
  const [cloudHistory, setCloudHistory] = useState<SavedDiseaseDiagnosis[]>([]);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilterKey>('all');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [isSavingCloud, setIsSavingCloud] = useState<boolean>(false);
  const [savedCloudId, setSavedCloudId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Live Camera Modal state
  const [showCameraModal, setShowCameraModal] = useState<boolean>(false);
  const [treatmentScheduled, setTreatmentScheduled] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (!authReady || !user) {
      setCloudHistory([]);
      return;
    }

    setCloudError(null);
    const unsub = subscribeUserDiagnoses(
      user.uid,
      records => {
        setCloudHistory(records);
      },
      err => {
        console.error('Diagnoses subscription error:', err);
        setCloudError(t('diagCloudSyncErr'));
      }
    );
    return () => unsub();
  }, [authReady, user]);

  const stopSpeechPlayback = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeakingTreatment(false);
  };

  const handleToggleSpeakTreatment = (result: DiagnosisViewResult) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (isSpeakingTreatment) {
      stopSpeechPlayback();
      return;
    }

    const stepSummary = (result.treatmentSteps || [])
      .slice(0, 3)
      .map(s => `${s.stepNumber}. ${s.title}: ${s.detail}`)
      .join('. ');

    const spokenLines = [
      `${result.plantName}. ${result.diseaseName}.`,
      result.immediateAction || '',
      stepSummary,
    ]
      .filter(Boolean)
      .join(' ');

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(spokenLines);
    utterance.lang = localeTag;
    utterance.rate = 0.98;
    utterance.onend = () => setIsSpeakingTreatment(false);
    utterance.onerror = () => setIsSpeakingTreatment(false);
    setIsSpeakingTreatment(true);
    window.speechSynthesis.speak(utterance);
  };

  const activeChecklistKey = diagnosisResult
    ? savedCloudId || `${diagnosisResult.plantName}::${diagnosisResult.diseaseName}`
    : '';
  const activeCompletedSteps = activeChecklistKey ? completedStepMap[activeChecklistKey] || [] : [];

  const handleToggleTreatmentStep = (stepNum: number) => {
    if (!activeChecklistKey) return;
    setCompletedStepMap(prev => {
      const current = prev[activeChecklistKey] || [];
      const exists = current.includes(stepNum);
      const nextList = exists ? current.filter(n => n !== stepNum) : [...current, stepNum];
      const next = { ...prev, [activeChecklistKey]: nextList };
      try {
        localStorage.setItem('nongtro_diag_checklist_v1', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const openLiveCamera = () => {
    setShowCameraModal(true);
  };

  const closeLiveCamera = () => {
    setShowCameraModal(false);
  };

  const runDiagnosis = async (
    overrideImage?: string,
    overrideNotes?: string,
    overridePart?: AffectedPartKey,
    overrideThumb?: string
  ) => {
    const targetImage = overrideImage || selectedImage;
    if (!targetImage) return;

    const activeNotes = overrideNotes !== undefined ? overrideNotes : farmerNotes;
    const activePart = overridePart || affectedPart;

    setIsDiagnosing(true);
    setDiagnosisError(null);
    setSavedCloudId(null);
    setSavedCareLogDone(false);
    setAddedPlantDone(false);
    setTreatmentScheduled(false);
    stopSpeechPlayback();

    const linkedPlant = plants.find(p => p.id === linkedPlantId);

    try {
      let base64Data = targetImage;
      let thumbForCloud = overrideThumb ?? thumbnailPreview;

      if (!targetImage.startsWith('data:')) {
        const res = await fetch(targetImage);
        if (!res.ok) throw new Error(t('diagLoadSampleErr'));
        const blob = await res.blob();
        const rawUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error(t('diagReadImgErr')));
          reader.readAsDataURL(blob);
        });
        const prepared = await prepareDiagnosisImageDataUrl(rawUrl, 1280, 0.88);
        base64Data = prepared.dataUrl;
        const compact = await prepareDiagnosisImageDataUrl(rawUrl, 240, 0.65);
        if (compact.dataUrl.length <= 145000) {
          thumbForCloud = compact.dataUrl;
          setThumbnailPreview(compact.dataUrl);
        }
      }

      const runOfflineDiagnosisFlow = async (imageForScan: string, thumbUrl?: string) => {
        const partLabel = partOptions.find(p => p.key === activePart)?.label || t('diagnosisPartWhole');
        const combinedHint = [linkedPlant?.name, activeNotes].filter(Boolean).join(' · ');
        const screening = await analyzePlantPhotoOffline(
          imageForScan,
          partLabel,
          language,
          combinedHint
        );

        const offlineResult: DiagnosisViewResult = {
          plantId: linkedPlantId || undefined,
          plantName: linkedPlant?.name || screening.name,
          scientificName: linkedPlant?.scientificName || screening.scientificName,
          family: screening.family,
          description: screening.description,
          lightRequirement: screening.lightRequirement,
          waterRequirement: screening.waterRequirement,
          wateringFrequencyDays: screening.wateringFrequencyDays,
          soilType: screening.soilType,
          temperature: screening.temperature,
          humidity: screening.humidity,
          fertilizerSchedule: screening.fertilizerSchedule,
          careLevel: screening.careLevel,
          toxicity: screening.toxicity,
          quickTips: screening.quickTips,
          diseaseName: screening.diseaseName,
          pathogenType: screening.pathogenType,
          severity: screening.severity,
          confidence: screening.confidence,
          isHealthy: screening.isHealthy,
          affectedAreaPercent: screening.affectedAreaPercent,
          spreadRisk: screening.spreadRisk,
          quarantineRecommended: screening.quarantineRecommended,
          urgencyLevel: screening.urgencyLevel,
          immediateAction: screening.immediateAction,
          firstAidTiming: screening.firstAidTiming,
          impactAssessment: screening.impactAssessment,
          causes: screening.causes,
          symptoms: screening.symptoms,
          differentialDiagnoses: screening.differentialDiagnoses,
          treatmentSteps: screening.treatmentSteps,
          organicTreatment: screening.organicTreatment,
          chemicalTreatment: screening.chemicalTreatment,
          prevention: screening.prevention,
          followUpDays: screening.followUpDays,
          isPlantDetected: true,
        };
        setDiagnosisResult(offlineResult);

        let queueImage = imageForScan;
        if (queueImage.startsWith('data:') && queueImage.length > 220000) {
          try {
            const compact = await prepareDiagnosisImageDataUrl(queueImage, 640, 0.65);
            queueImage = compact.dataUrl;
          } catch {}
        }
        if (queueImage.startsWith('data:')) {
          await saveOfflineScanAndEnqueue({
            imageBase64: queueImage,
            thumbnailDataUrl: thumbUrl,
            focusPart: partLabel,
            userHint: combinedHint || undefined,
            language,
            screening,
          });
        }
      };

      if (isOffline) {
        await runOfflineDiagnosisFlow(base64Data, thumbForCloud);
        return;
      }

      const response = await fetch('/api/gemini/plant-vision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64Data,
          notes: activeNotes,
          language,
          affectedPart: activePart,
          plantContext: linkedPlant
            ? {
                name: linkedPlant.name,
                scientificName: linkedPlant.scientificName,
                soilMoisturePercent: linkedPlant.soilMoisturePercent,
              }
            : undefined,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || t('diagServerErr'));
      }

      if (!data.result) {
        throw new Error(t('diagIncompleteErr'));
      }

      const resolvedPlantName = data.result.plantName || data.result.name || linkedPlant?.name || t('diagDefaultPlant');
      const normalizedAffectedArea =
        typeof data.result.affectedAreaPercent === 'number'
          ? data.result.affectedAreaPercent
          : Boolean(data.result.isHealthy)
          ? 0
          : 20;
      const normalizedSpreadRisk: 'low' | 'medium' | 'high' =
        data.result.spreadRisk === 'high' || data.result.spreadRisk === 'low'
          ? data.result.spreadRisk
          : 'medium';
      const resolvedSciName = data.result.scientificName || linkedPlant?.scientificName || '';
      const resolvedImmediateAction =
        String(data.result.immediateAction || '').trim() ||
        (Array.isArray(data.result.treatmentSteps) && data.result.treatmentSteps[0]?.detail) ||
        (Array.isArray(data.result.organicTreatment) && data.result.organicTreatment[0]) ||
        '';
      const resolvedFirstAidTiming =
        String(data.result.firstAidTiming || '').trim() ||
        (Array.isArray(data.result.treatmentSteps) && data.result.treatmentSteps[0]?.timing) ||
        '';

      const firestorePayload: DiagnosisPayload = {
        plantId: linkedPlantId || undefined,
        plantName: resolvedPlantName,
        scientificName: resolvedSciName || undefined,
        diseaseName: data.result.diseaseName || t('diagMonitorMore'),
        pathogenType: data.result.pathogenType || t('diagOfflinePathogen'),
        severity: data.result.severity || 'Trung bình',
        confidence: Number(data.result.confidence) || 85,
        isHealthy: Boolean(data.result.isHealthy),
        affectedAreaPercent: normalizedAffectedArea,
        spreadRisk: normalizedSpreadRisk,
        quarantineRecommended: Boolean(data.result.quarantineRecommended) && !Boolean(data.result.isHealthy),
        immediateAction: resolvedImmediateAction || undefined,
        firstAidTiming: resolvedFirstAidTiming || undefined,
        causes: data.result.causes || '',
        symptoms: Array.isArray(data.result.symptoms) ? data.result.symptoms : [],
        treatmentSteps: Array.isArray(data.result.treatmentSteps) ? data.result.treatmentSteps : undefined,
        organicTreatment: Array.isArray(data.result.organicTreatment) ? data.result.organicTreatment : [],
        chemicalTreatment: Array.isArray(data.result.chemicalTreatment) ? data.result.chemicalTreatment : [],
        prevention: Array.isArray(data.result.prevention) ? data.result.prevention : [],
        lightRequirement: data.result.lightRequirement || undefined,
        waterRequirement: data.result.waterRequirement || undefined,
        wateringFrequencyDays: Number(data.result.wateringFrequencyDays) || 2,
        soilType: data.result.soilType || undefined,
        fertilizerSchedule: data.result.fertilizerSchedule || undefined,
        farmerNotes: activeNotes || undefined,
        thumbnailDataUrl: thumbForCloud,
        followUpDays: Number(data.result.followUpDays) || 5,
      };

      const parsedResult: DiagnosisViewResult = {
        ...firestorePayload,
        isPlantDetected: data.result.isPlantDetected !== false && data.result.isPlant !== false,
        unclearReason: data.result.unclearReason || '',
        impactAssessment: data.result.impactAssessment || '',
        urgencyLevel: data.result.urgencyLevel,
        differentialDiagnoses: Array.isArray(data.result.differentialDiagnoses)
          ? data.result.differentialDiagnoses
          : [],
        family: data.result.family || '',
        description: data.result.description || '',
        identifyingFeatures: Array.isArray(data.result.identifyingFeatures)
          ? data.result.identifyingFeatures
          : [],
        temperature: data.result.temperature || '',
        humidity: data.result.humidity || '',
        careLevel: data.result.careLevel || '',
        toxicity: data.result.toxicity || '',
        quickTips: Array.isArray(data.result.quickTips) ? data.result.quickTips : [],
      };

      setDiagnosisResult(parsedResult);

      if (user && parsedResult.isPlantDetected !== false) {
        setIsSavingCloud(true);
        try {
          const id = await saveDiagnosisToFirestore(user, firestorePayload);
          setSavedCloudId(id);
        } catch (cloudErr) {
          console.warn('Auto-save to Firestore failed:', cloudErr);
          setCloudError(t('diagCloudAutoSaveErr'));
        } finally {
          setIsSavingCloud(false);
        }
      }
    } catch (err: any) {
      setDiagnosisError(err?.message || t('diagAnalyzeFallbackErr'));
    } finally {
      setIsDiagnosing(false);
    }
  };

  const handlePreparedImage = async (rawDataUrl: string, autoAnalyze: boolean = true) => {
    const preparedAi = await prepareDiagnosisImageDataUrl(rawDataUrl, 1280, 0.88);
    if (preparedAi.isNearBlack) {
      setDiagnosisError(t('identifyDarkImageError'));
      return;
    }

    const compactThumb = await prepareDiagnosisImageDataUrl(rawDataUrl, 240, 0.65);
    const validThumb = compactThumb.dataUrl.length <= 145000 ? compactThumb.dataUrl : undefined;

    setSelectedImage(preparedAi.dataUrl);
    setThumbnailPreview(validThumb);
    setDiagnosisResult(null);
    setDiagnosisError(null);
    setSavedCloudId(null);
    setSavedCareLogDone(false);
    setTreatmentScheduled(false);

    if (autoAnalyze) {
      await runDiagnosis(preparedAi.dataUrl, farmerNotes, affectedPart, validThumb);
    }
  };

  const processSelectedFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setDiagnosisError(t('diagInvalidImageFile'));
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

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processSelectedFile(file);
    }
  };

  const handleSelectSample = async (sample: typeof SAMPLE_DISEASES[0]) => {
    const sampleNote = t(sample.noteKey);
    setSelectedImage(sample.url);
    setThumbnailPreview(undefined);
    setFarmerNotes(sampleNote);
    setAffectedPart(sample.part);
    setDiagnosisResult(null);
    setDiagnosisError(null);
    setSavedCloudId(null);
    setSavedCareLogDone(false);
    setTreatmentScheduled(false);
    await runDiagnosis(sample.url, sampleNote, sample.part);
  };

  const handleSaveToCloud = async (resultToSave: DiagnosisViewResult) => {
    if (!user) return;
    setIsSavingCloud(true);
    setCloudError(null);
    try {
      const id = await saveDiagnosisToFirestore(user, {
        plantId: linkedPlantId || undefined,
        plantName: resultToSave.plantName,
        scientificName: resultToSave.scientificName,
        diseaseName: resultToSave.diseaseName,
        pathogenType: resultToSave.pathogenType,
        severity: resultToSave.severity,
        confidence: resultToSave.confidence,
        isHealthy: resultToSave.isHealthy,
        affectedAreaPercent: resultToSave.affectedAreaPercent,
        spreadRisk: resultToSave.spreadRisk,
        quarantineRecommended: resultToSave.quarantineRecommended,
        immediateAction: resultToSave.immediateAction,
        firstAidTiming: resultToSave.firstAidTiming,
        causes: resultToSave.causes,
        symptoms: resultToSave.symptoms,
        treatmentSteps: resultToSave.treatmentSteps,
        organicTreatment: resultToSave.organicTreatment,
        chemicalTreatment: resultToSave.chemicalTreatment,
        prevention: resultToSave.prevention,
        lightRequirement: resultToSave.lightRequirement,
        waterRequirement: resultToSave.waterRequirement,
        wateringFrequencyDays: resultToSave.wateringFrequencyDays,
        soilType: resultToSave.soilType,
        fertilizerSchedule: resultToSave.fertilizerSchedule,
        farmerNotes: farmerNotes || undefined,
        thumbnailDataUrl: thumbnailPreview,
        followUpDays: resultToSave.followUpDays,
      });
      setSavedCloudId(id);
    } catch (err) {
      console.error('Error saving diagnosis to Firestore:', err);
      setCloudError(t('diagCloudSaveErr'));
    } finally {
      setIsSavingCloud(false);
    }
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

  const handleAddDiagnosedPlantToGarden = () => {
    if (!diagnosisResult || addedPlantDone) return;
    addPlant({
      name: diagnosisResult.plantName || t('diagNewPlantDefault'),
      scientificName: diagnosisResult.scientificName || 'Plantae',
      category: inferCategory(diagnosisResult.plantName || ''),
      imageUrl: selectedImage || sampleLeafSpotImg,
      wateringFrequencyDays: Math.max(1, Number(diagnosisResult.wateringFrequencyDays) || 2),
      lastWatered: new Date().toISOString(),
      sunlight: /trực tiếp|direct|full/i.test(diagnosisResult.lightRequirement || '') ? 'full_sun' : 'partial_sun',
      soilType: diagnosisResult.soilType || t('diagDefaultSoil'),
      difficulty:
        /khó|hard|difficult/i.test(diagnosisResult.careLevel || '')
          ? 'hard'
          : /trung bình|medium|moderate/i.test(diagnosisResult.careLevel || '')
          ? 'medium'
          : 'easy',
      healthScore: diagnosisResult.isHealthy
        ? 95
        : Math.max(45, 100 - Math.round((diagnosisResult.affectedAreaPercent || 20) * 0.8)),
      soilMoisturePercent: 60,
      minMoistureThreshold: 45,
      maxMoistureThreshold: 78,
      location: t('diagMainGarden'),
      notes: diagnosisResult.description || t('diagDefaultNotes', { disease: diagnosisResult.diseaseName }),
    });
    setAddedPlantDone(true);
  };

  const handleSaveTreatmentToGardenLog = () => {
    if (!linkedPlantId || !diagnosisResult) return;
    const summarySteps =
      diagnosisResult.treatmentSteps && diagnosisResult.treatmentSteps.length > 0
        ? diagnosisResult.treatmentSteps.map(s => `${s.title} (${s.timing})`).join(' -> ')
        : diagnosisResult.organicTreatment.slice(0, 2).join('; ');

    addCareLog(linkedPlantId, {
      date: new Date().toISOString(),
      type: 'pest_control',
      notes: t('diagCareLogPrefix', { disease: diagnosisResult.diseaseName, steps: summarySteps }),
    });
    setSavedCareLogDone(true);
  };

  const handleScheduleFollowUpTreatment = async () => {
    if (!diagnosisResult || treatmentScheduled) return;
    const payload = {
      plantName: diagnosisResult.plantName || t('diagTreatPlantDefault'),
      plantCategory: 'indoor',
      location: t('diagQuarantineLoc'),
      sunlight: 'partial_sun',
      wateringFrequencyDays: 2,
      fertilizingFrequencyDays: 14,
      pruningFrequencyDays: 14,
      pestCheckFrequencyDays: Math.max(2, Math.min(14, Number(diagnosisResult.followUpDays) || 3)),
      recommendedWaterAmount: t('diagDefaultWaterTreat'),
      recommendedFertilizer: t('diagDefaultFertTreat'),
      pruningInstructions: diagnosisResult.organicTreatment?.[0] || t('diagDefaultPruneTreat'),
      specialCareNotes: t('diagScheduleNotePrefix', {
        disease: diagnosisResult.diseaseName,
        causes: diagnosisResult.causes || '',
      }).slice(0, 280),
      notificationEnabled: true,
      notificationTime: '07:00',
    };
    try {
      let authHeader: Record<string, string> = { 'x-user-id': 'current_farmer' };
      if (user) {
        try {
          const token = await user.getIdToken();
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

  const handleCycleCloudStatus = async (item: SavedDiseaseDiagnosis) => {
    if (item.status === 'resolved') return;
    const nextStatus = item.status === 'active' ? 'treating' : 'resolved';
    try {
      await updateDiagnosisStatusInFirestore(item.id, nextStatus, item.farmerNotes);
    } catch {
      setCloudError(t('diagCloudUpdateErr'));
    }
  };

  const handleDeleteCloudRecord = async (id: string) => {
    try {
      await deleteDiagnosisFromFirestore(id);
      setConfirmDeleteId(null);
      if (savedCloudId === id) {
        setSavedCloudId(null);
      }
    } catch {
      setCloudError(t('diagCloudDeleteErr'));
    }
  };

  const loadHistoryRecordIntoView = (record: SavedDiseaseDiagnosis) => {
    if (record.thumbnailDataUrl) {
      setSelectedImage(record.thumbnailDataUrl);
    }
    setFarmerNotes(record.farmerNotes || '');
    setLinkedPlantId(record.plantId || '');
    setDiagnosisResult({
      ...record,
      isPlantDetected: true,
    });
    setSavedCloudId(record.id);
    setDiagnosisError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const getLocalizedSeverity = (sev: DiagnosisPayload['severity']) => {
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

  const filteredCloudHistory = useMemo(() => {
    if (historyFilter === 'all') return cloudHistory;
    return cloudHistory.filter(item => item.status === historyFilter);
  }, [cloudHistory, historyFilter]);

  const partOptions: Array<{ key: AffectedPartKey; label: string }> = [
    { key: 'whole', label: t('diagnosisPartWhole') },
    { key: 'leaf', label: t('diagnosisPartLeaf') },
    { key: 'stem', label: t('diagnosisPartStem') },
    { key: 'root', label: t('diagnosisPartRoot') },
    { key: 'flower_fruit', label: t('diagnosisPartFlowerFruit') },
  ];

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-6 space-y-6">
      {/* Header (clean typography, zero pills) */}
      <div className="text-center space-y-2 max-w-2xl mx-auto">
        <div className="flex items-center justify-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-400">
          <Stethoscope className="w-4 h-4" />
          <span>{t('diagnosisBadge')}</span>
        </div>
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 [text-wrap:balance]">
          {t('diagnosisTitle')}
        </h2>
        <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
          {t('diagnosisSubtitle')}
        </p>
      </div>

      {/* Offline Info Strip */}
      {isOffline && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-4 py-3 flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{t('diagnosisOfflineNote')}</span>
        </div>
      )}

      {/* Upload & Camera Card */}
      <div className="bg-white dark:bg-zinc-900 rounded-3xl p-5 sm:p-7 border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-5">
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

        {/* Affected Plant Part Segmented Control */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              {t('diagnosisPartLabel')}
            </label>
            {affectedPart === 'leaf' && (
              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                {t('diagLeafGuideHint')}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-zinc-100 dark:bg-zinc-800/80 rounded-xl w-fit">
            {partOptions.map(opt => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setAffectedPart(opt.key)}
                className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  affectedPart === opt.key
                    ? 'bg-white dark:bg-zinc-900 text-rose-700 dark:text-rose-300 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {!selectedImage ? (
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`border-2 border-dashed rounded-2xl p-7 sm:p-10 text-center space-y-4 transition-colors ${
              isDragging
                ? 'border-rose-500 bg-rose-100/60 dark:bg-rose-950/40'
                : 'border-rose-300 dark:border-rose-900/60 bg-rose-50/20 dark:bg-rose-950/10'
            }`}
          >
            <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-100 dark:bg-rose-900/60 flex items-center justify-center text-rose-600 dark:text-rose-300">
              <Camera className="w-8 h-8" />
            </div>
            <div>
              <p className="font-bold text-sm sm:text-base text-zinc-800 dark:text-zinc-200">
                {isDragging ? t('diagnosisDropActive') : t('diagnosisDropPrompt')}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                {t('diagnosisDropHint')}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={openLiveCamera}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors whitespace-nowrap shrink-0"
              >
                <Camera className="w-4 h-4" />
                <span>{t('takePhoto')}</span>
              </button>
              <button
                type="button"
                onClick={() => nativeCameraInputRef.current?.click()}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-zinc-200 text-white dark:text-zinc-900 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <Smartphone className="w-4 h-4" />
                <span>{t('identifyNativeCamera')}</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4 text-rose-600" />
                <span>{t('uploadPhoto')}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="relative rounded-2xl overflow-hidden max-h-96 min-h-[240px] w-full bg-zinc-950/90 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center">
              <img
                src={selectedImage}
                alt={t('diagnosisResult')}
                referrerPolicy="no-referrer"
                className="w-full max-h-96 object-contain"
              />
              <div className="absolute top-3 right-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={openLiveCamera}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-black/75 text-white text-xs font-bold backdrop-blur-xs hover:bg-black/90 cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{t('identifyRetake')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopSpeechPlayback();
                    setSelectedImage(null);
                    setThumbnailPreview(undefined);
                    setDiagnosisResult(null);
                    setDiagnosisError(null);
                    setSavedCloudId(null);
                  }}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-black/75 text-white text-xs font-bold backdrop-blur-xs hover:bg-black/90 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {t('identifyChooseOther')}
                </button>
              </div>
            </div>

            {/* Optional Garden Plant Link & Farmer Notes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  {t('diagnosisLinkPlantLabel')}
                </label>
                <select
                  value={linkedPlantId}
                  onChange={e => setLinkedPlantId(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs text-zinc-800 dark:text-zinc-200"
                >
                  <option value="">{t('diagnosisAutoDetectOption')}</option>
                  {plants.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.soilMoisturePercent ?? 50}%)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  {t('diagnosisNotesLabel')}
                </label>
                <input
                  type="text"
                  placeholder={t('diagnosisNotesPlaceholder')}
                  value={farmerNotes}
                  onChange={e => setFarmerNotes(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs text-zinc-800 dark:text-zinc-200"
                />
              </div>
            </div>

            {diagnosisError && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-800 dark:text-rose-200">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{diagnosisError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => runDiagnosis()}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold shrink-0 cursor-pointer whitespace-nowrap"
                >
                  {t('identifyRetry')}
                </button>
              </div>
            )}

            {isDiagnosing && (
              <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 p-4 flex items-center gap-3">
                <Loader2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 animate-spin shrink-0" />
                <div className="space-y-0.5 text-xs">
                  <div className="font-bold text-emerald-950 dark:text-emerald-200">
                    {t('diagProgressTitle')}
                  </div>
                  <p className="text-emerald-800 dark:text-emerald-300">
                    {t('diagProgressDesc')}
                  </p>
                </div>
              </div>
            )}

            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => runDiagnosis()}
                disabled={isDiagnosing}
                className="w-full sm:w-auto min-h-[48px] px-8 py-3 rounded-xl bg-rose-600 text-white font-bold text-sm shadow-xs hover:bg-rose-700 transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {isDiagnosing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>{t('diagnosisRunningBtn')}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>{t('diagnosisRunBtn')}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Samples */}
        <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800">
          <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-2.5 flex items-center gap-1.5">
            <HelpCircle className="w-3.5 h-3.5" />
            <span>{t('diagnosisSamplesLabel')}</span>
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {SAMPLE_DISEASES.map((sample, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSelectSample(sample)}
                className="flex items-center gap-3 p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:border-rose-400 dark:hover:border-rose-600 text-left transition-colors cursor-pointer group min-h-[60px]"
              >
                {!failedImages[`sample-${idx}`] ? (
                  <img
                    src={sample.url}
                    alt={t(sample.titleKey)}
                    referrerPolicy="no-referrer"
                    onError={() => setFailedImages(prev => ({ ...prev, [`sample-${idx}`]: true }))}
                    className="w-12 h-12 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
                    <Leaf className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-zinc-800 dark:text-zinc-200 group-hover:text-rose-600 truncate">
                    {t(sample.titleKey)}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">{t(sample.cropKey)}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Diagnosis Output Card */}
      {diagnosisResult && (
        <div className="bg-white dark:bg-zinc-900 rounded-3xl p-5 sm:p-7 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-6">
          {/* Warning if image was unclear or not plant */}
          {diagnosisResult.isPlantDetected === false && (
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <div className="font-bold text-amber-950 dark:text-amber-200">
                  {t('diagnosisUnclearTitle')}
                </div>
                <p className="text-amber-800 dark:text-amber-300 leading-relaxed">
                  {diagnosisResult.unclearReason || t('identifyDarkImageError')}
                </p>
              </div>
            </div>
          )}

          {/* Header of Result: Unboxed metadata kicker + disease title + actions */}
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-5 border-b border-zinc-100 dark:border-zinc-800">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <span
                  className={`font-bold ${
                    diagnosisResult.isHealthy
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {diagnosisResult.pathogenType}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                  {diagnosisResult.plantName}
                  {diagnosisResult.scientificName ? (
                    <span className="italic font-normal text-zinc-500 dark:text-zinc-400">
                      {' '}({diagnosisResult.scientificName})
                    </span>
                  ) : null}
                </span>
                {diagnosisResult.family ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{diagnosisResult.family}</span>
                  </>
                ) : null}
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {t('identifyConfidence', { pct: diagnosisResult.confidence })}
                </span>
                {diagnosisResult.followUpDays ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {t('diagFollowUpInDays', { days: diagnosisResult.followUpDays })}
                    </span>
                  </>
                ) : null}
              </div>

              <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 [text-wrap:balance]">
                {diagnosisResult.diseaseName}
              </h3>

              {diagnosisResult.impactAssessment && (
                <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed max-w-2xl">
                  {diagnosisResult.impactAssessment}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {user && !savedCloudId && diagnosisResult.isPlantDetected !== false && (
                <button
                  type="button"
                  disabled={isSavingCloud}
                  onClick={() => handleSaveToCloud(diagnosisResult)}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  {isSavingCloud ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Cloud className="w-3.5 h-3.5" />}
                  <span>{t('diagSaveCloudBtn')}</span>
                </button>
              )}

              {savedCloudId && (
                <div className="min-h-[40px] px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{t('diagSavedFirebaseBadge')}</span>
                </div>
              )}

              {!linkedPlantId && diagnosisResult.isPlantDetected !== false && (
                <button
                  type="button"
                  disabled={addedPlantDone}
                  onClick={handleAddDiagnosedPlantToGarden}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    addedPlantDone
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                      : 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200'
                  }`}
                >
                  {addedPlantDone ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>{addedPlantDone ? t('visionAddPlantSuccess') : t('visionAddPlantBtn')}</span>
                </button>
              )}

              {linkedPlantId && (
                <button
                  type="button"
                  disabled={savedCareLogDone}
                  onClick={handleSaveTreatmentToGardenLog}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    savedCareLogDone
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                  }`}
                >
                  {savedCareLogDone ? <Check className="w-3.5 h-3.5" /> : <BookmarkCheck className="w-3.5 h-3.5" />}
                  <span>{savedCareLogDone ? t('diagCareLogSaved') : t('diagSaveCareLog')}</span>
                </button>
              )}

              {!diagnosisResult.isHealthy && (
                <button
                  type="button"
                  disabled={treatmentScheduled}
                  onClick={handleScheduleFollowUpTreatment}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    treatmentScheduled
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-amber-600 text-white hover:bg-amber-700'
                  }`}
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  <span>{treatmentScheduled ? t('diagTreatScheduledDone') : t('diagScheduleTreatBtn')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  onGoToChatbot(
                    t('diagAskDrPrompt', {
                      plant: diagnosisResult.plantName,
                      disease: diagnosisResult.diseaseName,
                      severity: diagnosisResult.severity,
                    })
                  )
                }
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 text-white font-bold text-xs flex items-center gap-1.5 hover:bg-emerald-700 cursor-pointer whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>{t('diagAskDoctorBtn')}</span>
              </button>

              <button
                type="button"
                onClick={onGoToLibrary}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 font-bold text-xs flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>{t('diagOpenLibraryBtn')}</span>
              </button>
            </div>
          </div>

          {/* 3-Pillar Unified Snapshot: Identified Plant · Disease Name · Immediate Treatment */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                <Sprout className="w-4 h-4 shrink-0" />
                <span>{t('visionSummaryPlantLabel')}</span>
              </div>
              <div className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100 leading-snug">
                {diagnosisResult.plantName}
              </div>
              <div className="text-[11px] text-zinc-600 dark:text-zinc-400 flex flex-wrap items-center gap-x-1.5">
                {diagnosisResult.scientificName && (
                  <span className="italic">{diagnosisResult.scientificName}</span>
                )}
                {diagnosisResult.family && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{diagnosisResult.family}</span>
                  </>
                )}
              </div>
            </div>

            <div
              className={`p-4 rounded-2xl border space-y-1.5 ${
                !diagnosisResult.isHealthy
                  ? 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60'
                  : 'bg-zinc-50 dark:bg-zinc-800/60 border-zinc-200 dark:border-zinc-700/70'
              }`}
            >
              <div
                className={`flex items-center gap-1.5 text-xs font-semibold ${
                  !diagnosisResult.isHealthy
                    ? 'text-rose-800 dark:text-rose-300'
                    : 'text-emerald-800 dark:text-emerald-300'
                }`}
              >
                {!diagnosisResult.isHealthy ? (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                ) : (
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                )}
                <span>{t('visionSummaryDiseaseLabel')}</span>
              </div>
              <div className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100 leading-snug">
                {diagnosisResult.diseaseName}
              </div>
              <div className="text-[11px] text-zinc-600 dark:text-zinc-400 flex flex-wrap items-center gap-x-1.5 tabular-nums">
                <span className="font-semibold">{diagnosisResult.pathogenType}</span>
                <span aria-hidden="true">·</span>
                <span>{getLocalizedSeverity(diagnosisResult.severity)}</span>
                <span aria-hidden="true">·</span>
                <span>{diagnosisResult.confidence}%</span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 space-y-2.5 flex flex-col justify-between">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-amber-900 dark:text-amber-300">
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>{t('visionSummaryActionLabel')}</span>
                  </span>
                  {diagnosisResult.firstAidTiming && (
                    <span className="text-[11px] font-bold">{diagnosisResult.firstAidTiming}</span>
                  )}
                </div>
                <p className="text-xs text-zinc-800 dark:text-zinc-200 leading-relaxed">
                  {diagnosisResult.immediateAction ||
                    diagnosisResult.treatmentSteps?.[0]?.detail ||
                    diagnosisResult.organicTreatment?.[0] ||
                    diagnosisResult.impactAssessment}
                </p>
              </div>
              {typeof window !== 'undefined' && 'speechSynthesis' in window && (
                <button
                  type="button"
                  onClick={() => handleToggleSpeakTreatment(diagnosisResult)}
                  className="self-start min-h-[34px] px-3 py-1 rounded-lg bg-amber-100/90 dark:bg-amber-900/50 text-amber-950 dark:text-amber-200 text-[11px] font-bold flex items-center gap-1.5 hover:bg-amber-200/80 dark:hover:bg-amber-900 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isSpeakingTreatment ? (
                    <>
                      <VolumeX className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('diagStopListeningBtn')}</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('diagListenTreatmentBtn')}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Severity & Impact Metrics Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Severity */}
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/70 space-y-1.5">
              <div className="text-xs text-zinc-500 dark:text-zinc-400 font-medium flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-rose-500" />
                <span>{t('diagnosisSeverityLabel')}</span>
              </div>
              <div
                className={`text-base font-bold flex items-center gap-1.5 ${
                  diagnosisResult.severity === 'Nghiêm trọng'
                    ? 'text-rose-600 dark:text-rose-400'
                    : diagnosisResult.severity === 'Trung bình'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {diagnosisResult.severity === 'Nghiêm trọng' ? (
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                ) : diagnosisResult.severity === 'Trung bình' ? (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                ) : (
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                )}
                <span>{getLocalizedSeverity(diagnosisResult.severity)}</span>
              </div>
            </div>

            {/* Affected Tissue Area Percentage */}
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-500 dark:text-zinc-400 font-medium">
                  {t('diagnosisAffectedArea')}
                </span>
                <span className="font-mono font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                  {diagnosisResult.affectedAreaPercent ?? 0}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    (diagnosisResult.affectedAreaPercent ?? 0) >= 45
                      ? 'bg-rose-600'
                      : (diagnosisResult.affectedAreaPercent ?? 0) >= 15
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(4, diagnosisResult.affectedAreaPercent ?? 0))}%` }}
                />
              </div>
            </div>

            {/* Spread Risk */}
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/70 space-y-1.5">
              <div className="text-xs text-zinc-500 dark:text-zinc-400 font-medium">
                {t('diagnosisSpreadRisk')}
              </div>
              <div
                className={`text-sm font-bold ${
                  diagnosisResult.spreadRisk === 'high'
                    ? 'text-rose-600 dark:text-rose-400'
                    : diagnosisResult.spreadRisk === 'low'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {getSpreadRiskLabel(diagnosisResult.spreadRisk)}
              </div>
            </div>
          </div>

          {/* Quarantine Recommendation Alert */}
          {diagnosisResult.quarantineRecommended && !diagnosisResult.isHealthy && (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/70 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-900 dark:text-rose-200">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span className="font-semibold leading-relaxed">{t('diagnosisQuarantineAlert')}</span>
            </div>
          )}

          {/* Structured Step-by-Step Treatment Roadmap (Interactive Field Checklist) */}
          {diagnosisResult.treatmentSteps && diagnosisResult.treatmentSteps.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-600" />
                  <span>{t('diagRoadmapTitle')}</span>
                </h4>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {t('diagChecklistProgress', {
                    done: diagnosisResult.treatmentSteps.filter((s, idx) =>
                      activeCompletedSteps.includes(s.stepNumber || idx + 1)
                    ).length,
                    total: diagnosisResult.treatmentSteps.length,
                  })}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {diagnosisResult.treatmentSteps.map((step: TreatmentStep, idx: number) => {
                  const stepNum = step.stepNumber || idx + 1;
                  const isDone = activeCompletedSteps.includes(stepNum);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleToggleTreatmentStep(stepNum)}
                      aria-pressed={isDone}
                      className={`text-left p-4 rounded-2xl border space-y-2 flex flex-col justify-between transition-colors cursor-pointer ${
                        isDone
                          ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
                          : 'bg-zinc-50 dark:bg-zinc-800/60 border-zinc-200 dark:border-zinc-700/70 hover:border-emerald-400 dark:hover:border-emerald-700'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`w-6 h-6 rounded-lg text-xs font-bold tabular-nums flex items-center justify-center ${
                              isDone
                                ? 'bg-emerald-700 text-white'
                                : 'bg-emerald-600 text-white'
                            }`}
                          >
                            {isDone ? <Check className="w-3.5 h-3.5" /> : stepNum}
                          </span>
                          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            {step.timing}
                          </span>
                        </div>
                        <h5
                          className={`font-bold text-xs sm:text-sm ${
                            isDone
                              ? 'line-through text-zinc-500 dark:text-zinc-400'
                              : 'text-zinc-900 dark:text-zinc-100'
                          }`}
                        >
                          {step.title}
                        </h5>
                        <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                          {step.detail}
                        </p>
                      </div>
                      <div className="pt-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        {isDone ? t('diagStepDoneLabel') : t('diagStepMarkDone')}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Symptoms & Causes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 space-y-2">
              <h4 className="text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                <span>{t('diagSymptomsTitle')}</span>
              </h4>
              <ul className="space-y-1.5">
                {diagnosisResult.symptoms?.map((s: string, idx: number) => (
                  <li key={idx} className="text-xs text-zinc-600 dark:text-zinc-300 flex items-start gap-2">
                    <span className="text-rose-500 font-bold">•</span>
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 space-y-2">
              <h4 className="text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-indigo-500" />
                <span>{t('diagCausesTitle')}</span>
              </h4>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {diagnosisResult.causes}
              </p>
            </div>
          </div>

          {/* Differential Diagnoses */}
          {diagnosisResult.differentialDiagnoses && diagnosisResult.differentialDiagnoses.length > 0 && (
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 space-y-3">
              <h4 className="text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                <GitCompareArrows className="w-4 h-4 text-sky-600" />
                <span>{t('diagnosisDifferentialTitle')}</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {diagnosisResult.differentialDiagnoses.map((diff, idx) => (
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

          {/* Organic Solution */}
          <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 space-y-2">
            <div className="flex items-center gap-2">
              <Leaf className="w-5 h-5 text-emerald-600" />
              <h4 className="font-bold text-sm text-emerald-950 dark:text-emerald-200">
                {t('diagOrganicTitle')}
              </h4>
            </div>
            <ul className="space-y-1.5 pl-1">
              {diagnosisResult.organicTreatment?.map((step: string, idx: number) => (
                <li key={idx} className="text-xs text-emerald-900 dark:text-emerald-100 flex items-start gap-2">
                  <span className="font-bold text-emerald-600">✓</span>
                  <span>{step}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Chemical Solution */}
          {diagnosisResult.chemicalTreatment?.length > 0 && (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 space-y-2">
              <h4 className="font-bold text-xs text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-600" />
                <span>{t('diagChemicalTitle')}</span>
              </h4>
              <ul className="space-y-1.5 pl-1">
                {diagnosisResult.chemicalTreatment.map((med: string, idx: number) => (
                  <li key={idx} className="text-xs text-amber-900 dark:text-amber-100 flex items-start gap-2">
                    <span className="font-bold text-amber-600">!</span>
                    <span>{med}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Prevention */}
          {diagnosisResult.prevention?.length > 0 && (
            <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 space-y-2">
              <h4 className="text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>{t('diagPreventionTitle')}</span>
              </h4>
              <ul className="space-y-1.5">
                {diagnosisResult.prevention.map((prev: string, idx: number) => (
                  <li key={idx} className="text-xs text-zinc-600 dark:text-zinc-300 flex items-start gap-2">
                    <span className="text-emerald-600 font-bold">•</span>
                    <span>{prev}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Identified Plant Species & Detailed Care Guide */}
          {(diagnosisResult.waterRequirement || diagnosisResult.lightRequirement || diagnosisResult.soilType) && (
            <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <Sprout className="w-4 h-4 text-emerald-600" />
                  <span>{t('visionCareGuideCardTitle')}</span>
                </h4>
                {diagnosisResult.careLevel && (
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {diagnosisResult.careLevel}
                  </span>
                )}
              </div>

              {diagnosisResult.description && (
                <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                  {diagnosisResult.description}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-950/30 border border-sky-100 dark:border-sky-900/40 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-sky-800 dark:text-sky-300">
                    <Droplets className="w-4 h-4 text-sky-500" />
                    <span>{t('visionWaterAndFreqLabel')}</span>
                  </div>
                  <p className="text-xs text-sky-900 dark:text-sky-200">
                    {diagnosisResult.waterRequirement} ({diagnosisResult.wateringFrequencyDays || 2}d)
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/40 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                    <Sun className="w-4 h-4 text-amber-500" />
                    <span>{t('visionLightAndTempLabel')}</span>
                  </div>
                  <p className="text-xs text-amber-900 dark:text-amber-200">
                    {diagnosisResult.lightRequirement}
                  </p>
                  {(diagnosisResult.temperature || diagnosisResult.humidity) && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1 tabular-nums">
                      <Thermometer className="w-3 h-3" />
                      <span>
                        {diagnosisResult.temperature || '22°C - 32°C'} · {diagnosisResult.humidity || '60% - 80%'}
                      </span>
                    </p>
                  )}
                </div>

                <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/40 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                    <Sprout className="w-4 h-4 text-emerald-600" />
                    <span>{t('visionFertilizerLabel')}</span>
                  </div>
                  <p className="text-xs text-emerald-900 dark:text-emerald-200">
                    {diagnosisResult.fertilizerSchedule}
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200">
                    <ShieldAlert className="w-4 h-4 text-emerald-600" />
                    <span>{t('visionSoilAndSafetyLabel')}</span>
                  </div>
                  <p className="text-xs text-zinc-700 dark:text-zinc-300">
                    {diagnosisResult.soilType}{diagnosisResult.toxicity ? ` · ${diagnosisResult.toxicity}` : ''}
                  </p>
                </div>
              </div>

              {diagnosisResult.quickTips && diagnosisResult.quickTips.length > 0 && (
                <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 space-y-2">
                  <h5 className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                    {t('visionCareTipsTitle')}
                  </h5>
                  <ul className="space-y-1.5">
                    {diagnosisResult.quickTips.map((tip: string, idx: number) => (
                      <li key={idx} className="text-xs text-zinc-600 dark:text-zinc-300 flex items-start gap-2">
                        <span className="text-emerald-600 font-bold">•</span>
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Firebase Cloud Diagnosis History */}
      <section className="bg-white dark:bg-zinc-900 rounded-3xl p-5 sm:p-6 border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Cloud className="w-5 h-5 text-sky-600" />
              <span>{t('diagnosisHistoryTitle')}</span>
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('diagnosisHistorySubtitle')}
            </p>
          </div>
          {user && (
            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {t('diagSavedRecordsCount', { count: cloudHistory.length })}
            </span>
          )}
        </div>

        {/* Status Filter Tabs */}
        {user && cloudHistory.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800/80 rounded-xl w-fit">
            {(
              [
                { key: 'all', label: t('diagnosisFilterAll') },
                { key: 'active', label: t('diagnosisFilterActive') },
                { key: 'treating', label: t('diagnosisFilterTreating') },
                { key: 'resolved', label: t('diagnosisFilterResolved') },
              ] as Array<{ key: HistoryFilterKey; label: string }>
            ).map(tab => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setHistoryFilter(tab.key)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  historyFilter === tab.key
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {cloudError && (
          <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200 font-semibold">
            {cloudError}
          </div>
        )}

        {!user ? (
          <div className="rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="space-y-1 text-center sm:text-left">
              <div className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {t('diagCloudSignInTitle')}
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('diagCloudSignInDesc')}
              </p>
            </div>
            <button
              type="button"
              onClick={signInWithGoogle}
              disabled={isSigningIn}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-2 cursor-pointer shrink-0 disabled:opacity-60 whitespace-nowrap"
            >
              {isSigningIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
              <span>{t('signInGoogle')}</span>
            </button>
          </div>
        ) : filteredCloudHistory.length === 0 ? (
          <div className="rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800 p-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
            {t('diagHistoryEmpty')}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredCloudHistory.map(item => (
              <div
                key={item.id}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 p-3.5 flex gap-3 justify-between"
              >
                <div
                  onClick={() => loadHistoryRecordIntoView(item)}
                  className="flex gap-3 min-w-0 flex-1 cursor-pointer"
                >
                  {item.thumbnailDataUrl ? (
                    <img
                      src={item.thumbnailDataUrl}
                      alt={item.diseaseName}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-xl object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                      <Sprout className="w-6 h-6" />
                    </div>
                  )}

                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 flex-wrap">
                      <span
                        className={`font-bold ${
                          item.status === 'resolved'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : item.status === 'treating'
                            ? 'text-sky-700 dark:text-sky-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {item.status === 'resolved'
                          ? t('diagnosisFilterResolved')
                          : item.status === 'treating'
                          ? t('diagnosisFilterTreating')
                          : t('diagnosisFilterActive')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="flex items-center gap-1 tabular-nums">
                        <Clock className="w-3 h-3" />
                        {new Date(item.createdAtMs).toLocaleDateString(localeTag)}
                      </span>
                    </div>

                    <div className="font-bold text-xs text-zinc-900 dark:text-zinc-100 truncate">
                      {item.diseaseName}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate tabular-nums">
                      {item.plantName} · {getLocalizedSeverity(item.severity)} ({item.confidence}%)
                    </div>
                  </div>
                </div>

                <div className="flex flex-col items-end justify-between gap-1 shrink-0">
                  {item.status !== 'resolved' && (
                    <button
                      type="button"
                      onClick={() => handleCycleCloudStatus(item)}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
                    >
                      {item.status === 'active' ? t('diagStatusStartTreat') : t('diagStatusMarkResolved')}
                    </button>
                  )}

                  {confirmDeleteId === item.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleDeleteCloudRecord(item.id)}
                        className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                      >
                        {t('diagDeleteBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-1.5 py-1 rounded-lg bg-zinc-200 dark:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-[10px] font-bold cursor-pointer"
                      >
                        {t('svcCancel')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(item.id)}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 cursor-pointer"
                      title={t('diagDeleteRecordTitle')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* LIVE CAMERA CAPTURE MODAL */}
      <PlantCameraModal
        isOpen={showCameraModal}
        title={t('diagCameraModalTitle')}
        accent="rose"
        focusOptions={partOptions}
        selectedFocusKey={affectedPart}
        onSelectFocusKey={key => setAffectedPart(key as AffectedPartKey)}
        onCapture={rawDataUrl => handlePreparedImage(rawDataUrl, true)}
        onClose={closeLiveCamera}
        onFallbackNativeCamera={() => nativeCameraInputRef.current?.click()}
        onFallbackGallery={() => fileInputRef.current?.click()}
      />
    </div>
  );
};
