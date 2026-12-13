import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { useApp } from '../context/AppContext';
import {
  AR_PLANT_CATALOGUE,
  createMonsteraModel,
  createTomatoModel,
  createRoseModel,
  createSnakePlantModel,
  createBonsaiModel,
} from '../utils/arPlantModels';
import {
  completeLocalCarePlannerTask,
  LocalCarePlan,
  LocalCareTask,
  OverlayTaskType,
  PlantCareOverlayInfo,
  readLocalCarePlannerSnapshot,
  resolvePlantCareOverlayInfo,
} from '../utils/localCareOverlay';
import { subscribeOutboxChanges } from '../utils/offlineOutbox';
import {
  Bug,
  CalendarClock,
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  Compass,
  Download,
  Droplets,
  Eye,
  EyeOff,
  HelpCircle,
  Maximize2,
  Move,
  RotateCw,
  Scissors,
  Share2,
  Sparkles,
  Sprout,
  SwitchCamera,
  Trash2,
  X,
} from 'lucide-react';

interface PlacedPlantInstance {
  id: string;
  plantDefId: string;
  name: string;
  scientificName?: string;
  category?: string;
  gardenPlantId?: string;
  group: THREE.Group;
  scale: number;
  rotationY: number;
  position: { x: number; y: number; z: number };
  baseHeightMeters: number;
  baseWidthMeters: number;
}

interface ARGardenOverlayViewProps {
  initialPlantName?: string;
  onBackToGarden?: () => void;
}

const getTaskIcon = (taskType: OverlayTaskType) => {
  switch (taskType) {
    case 'fertilize':
      return Sprout;
    case 'prune':
      return Scissors;
    case 'pest_check':
      return Bug;
    default:
      return Droplets;
  }
};

export const ARGardenOverlayView: React.FC<ARGardenOverlayViewProps> = ({
  initialPlantName,
  onBackToGarden,
}) => {
  const {
    t,
    language,
    plants: userGardenPlants,
    waterPlant,
    fertilizePlant,
  } = useApp();

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const careOverlayRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Stream & Sensor states
  const [hasCameraStream, setHasCameraStream] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [orientationData, setOrientationData] = useState<{
    alpha: number;
    beta: number;
    gamma: number;
  }>({
    alpha: 0,
    beta: 0,
    gamma: 0,
  });
  const [hasSensorPermission, setHasSensorPermission] = useState<boolean>(false);

  // AR Selected Plant & Placed Instances
  const [selectedCatalogueId, setSelectedCatalogueId] = useState<string>('ar-monstera');
  const [placedPlants, setPlacedPlants] = useState<PlacedPlantInstance[]>([]);
  const placedPlantsRef = useRef<PlacedPlantInstance[]>([]);
  const [activeInstanceId, setActiveInstanceId] = useState<string | null>(null);

  // Real-time Care Overlay state from Local Care Planner + Garden Schedules
  const [showCareOverlay, setShowCareOverlay] = useState<boolean>(true);
  const [careSnapshot, setCareSnapshot] = useState<{
    plans: LocalCarePlan[];
    tasks: LocalCareTask[];
  }>({ plans: [], tasks: [] });

  // Sunlight Mode Simulation & UI Modals/Toast
  const [sunlightTime, setSunlightTime] = useState<'morning' | 'noon' | 'afternoon'>('morning');
  const [showHelpModal, setShowHelpModal] = useState<boolean>(false);
  const [capturedSnapshot, setCapturedSnapshot] = useState<string | null>(null);
  const [arToast, setArToast] = useState<string | null>(null);

  // Three.js References
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraThreeRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const dirLightRef = useRef<THREE.DirectionalLight | null>(null);
  const animFrameIdRef = useRef<number | null>(null);

  // Raycaster for tapping on detected plants or ground plane
  const raycasterRef = useRef(new THREE.Raycaster());
  const mouseVecRef = useRef(new THREE.Vector2());
  const groundPlaneRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));

  const showNoticeToast = useCallback((text: string) => {
    setArToast(text);
    window.setTimeout(() => {
      setArToast((prev) => (prev === text ? null : prev));
    }, 3600);
  }, []);

  // Load & subscribe to real-time Local Care Planner data (localStorage + IndexedDB outbox updates)
  const refreshLocalCareData = useCallback(async () => {
    const snap = await readLocalCarePlannerSnapshot();
    setCareSnapshot(snap);
  }, []);

  useEffect(() => {
    void refreshLocalCareData();
    const unsubOutbox = subscribeOutboxChanges(() => {
      void refreshLocalCareData();
    });
    const handleStorage = (e: StorageEvent) => {
      if (
        !e.key ||
        e.key === 'nongtro_care_tasks' ||
        e.key === 'nongtro_care_plans'
      ) {
        void refreshLocalCareData();
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => {
      unsubOutbox();
      window.removeEventListener('storage', handleStorage);
    };
  }, [refreshLocalCareData]);

  // Keep ref in sync with placedPlants for 60fps Three.js screen projection
  useEffect(() => {
    placedPlantsRef.current = placedPlants;
  }, [placedPlants]);

  // Resolve real-time care task overlay for every detected/placed plant
  const careOverlayById = useMemo<Record<string, PlantCareOverlayInfo>>(() => {
    const map: Record<string, PlantCareOverlayInfo> = {};
    for (const inst of placedPlants) {
      map[inst.id] = resolvePlantCareOverlayInfo({
        plantName: inst.name,
        scientificName: inst.scientificName,
        category: inst.category,
        gardenPlantId: inst.gardenPlantId,
        gardenPlants: userGardenPlants,
        plans: careSnapshot.plans,
        tasks: careSnapshot.tasks,
        language,
      });
    }
    return map;
  }, [placedPlants, userGardenPlants, careSnapshot, language]);

  // Auto-select catalogue plant if initialPlantName is passed
  useEffect(() => {
    if (initialPlantName) {
      const q = initialPlantName.toLowerCase();
      const match = AR_PLANT_CATALOGUE.find(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.scientificName.toLowerCase().includes(q) ||
          (p.nameVi && p.nameVi.toLowerCase().includes(q)) ||
          (p.nameEn && p.nameEn.toLowerCase().includes(q)) ||
          q.includes(p.name.toLowerCase())
      );
      if (match) {
        setSelectedCatalogueId(match.id);
      }
    }
  }, [initialPlantName]);

  // Initialize Camera Stream
  const startCamera = useCallback(async () => {
    setCameraError(null);
    try {
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach((track) => track.stop());
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('MediaDevices unavailable');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => {
          videoRef.current?.play().catch(() => {});
          setHasCameraStream(true);
        };
      }
    } catch {
      setCameraError(t('arCamFallbackError'));
      setHasCameraStream(false);
    }
  }, [facingMode, t]);

  useEffect(() => {
    void startCamera();
    return () => {
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [startCamera]);

  // Request & Listen to Device Orientation Sensors
  const requestSensorPermission = async () => {
    if (
      typeof DeviceOrientationEvent !== 'undefined' &&
      typeof (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> })
        .requestPermission === 'function'
    ) {
      try {
        const response = await (
          DeviceOrientationEvent as unknown as { requestPermission: () => Promise<string> }
        ).requestPermission();
        if (response === 'granted') {
          setHasSensorPermission(true);
        }
      } catch {
        // Ignore denied sensor permission
      }
    } else {
      setHasSensorPermission(true);
    }
  };

  useEffect(() => {
    const handleOrientation = (event: DeviceOrientationEvent) => {
      const alpha = event.alpha || 0;
      const beta = event.beta || 0;
      const gamma = event.gamma || 0;

      setOrientationData({ alpha, beta, gamma });

      if (cameraThreeRef.current) {
        const radBeta = THREE.MathUtils.degToRad(beta - 45);
        const radGamma = THREE.MathUtils.degToRad(gamma);

        cameraThreeRef.current.rotation.x = THREE.MathUtils.clamp(
          radBeta,
          -Math.PI / 3,
          Math.PI / 4
        );
        cameraThreeRef.current.rotation.z = -THREE.MathUtils.clamp(
          radGamma,
          -Math.PI / 4,
          Math.PI / 4
        );
      }
    };

    window.addEventListener('deviceorientation', handleOrientation);
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, []);

  // Spawn a plant in the Three.js scene (linked with optional Garden Plant ID)
  const spawnPlantInstance = useCallback(
    (
      plantDefId: string,
      posX: number = 0,
      posZ: number = 0,
      targetScene?: THREE.Scene,
      overrides?: {
        name?: string;
        scientificName?: string;
        category?: string;
        gardenPlantId?: string;
      }
    ) => {
      const scene = targetScene || sceneRef.current;
      if (!scene) return;

      const def = AR_PLANT_CATALOGUE.find((p) => p.id === plantDefId) || AR_PLANT_CATALOGUE[0];
      const group = def.createModel();

      group.position.set(posX, 0, posZ);
      group.scale.set(1, 1, 1);
      scene.add(group);

      const instId = `plant-inst-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      group.userData.instanceId = instId;

      const newInst: PlacedPlantInstance = {
        id: instId,
        plantDefId: def.id,
        name: overrides?.name || def.name,
        scientificName: overrides?.scientificName || def.scientificName,
        category: overrides?.category || def.category,
        gardenPlantId: overrides?.gardenPlantId,
        group,
        scale: 1.0,
        rotationY: 0,
        position: { x: posX, y: 0, z: posZ },
        baseHeightMeters: def.defaultHeightMeters,
        baseWidthMeters: def.defaultWidthMeters,
      };

      setPlacedPlants((prev) => [...prev, newInst]);
      setActiveInstanceId(newInst.id);
    },
    []
  );

  // Initialize Three.js Scene + 60fps Care Overlay 3D-to-2D Projection
  useEffect(() => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 100);
    camera.position.set(0, 1.4, 1.8);
    camera.lookAt(0, 0, 0);
    cameraThreeRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    rendererRef.current = renderer;

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.85);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xfff8eb, 1.4);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.camera.near = 0.5;
    dirLight.shadow.camera.far = 15;
    dirLight.shadow.camera.left = -3;
    dirLight.shadow.camera.right = 3;
    dirLight.shadow.camera.top = 3;
    dirLight.shadow.camera.bottom = -3;
    dirLight.shadow.bias = -0.001;
    scene.add(dirLight);
    dirLightRef.current = dirLight;

    const grid = new THREE.GridHelper(6, 12, 0x10b981, 0x34d399);
    grid.position.y = 0;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.35;
    scene.add(grid);

    const anchorVec = new THREE.Vector3();

    const animate = () => {
      renderer.render(scene, camera);

      const cw = canvas.clientWidth || width;
      const ch = canvas.clientHeight || height;

      for (const inst of placedPlantsRef.current) {
        const el = careOverlayRefs.current[inst.id];
        if (!el) continue;

        anchorVec.set(
          inst.position.x,
          inst.baseHeightMeters * inst.scale + 0.14,
          inst.position.z
        );
        anchorVec.project(camera);

        if (anchorVec.z >= 1 || anchorVec.z < -1) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }

        const rawX = (anchorVec.x * 0.5 + 0.5) * cw;
        const rawY = (-anchorVec.y * 0.5 + 0.5) * ch;
        const clampedX = Math.max(115, Math.min(cw - 115, rawX));
        const clampedY = Math.max(96, Math.min(ch - 185, rawY));

        el.style.transform = `translate(-50%, -100%) translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0)`;
        el.style.opacity = '1';
        el.style.pointerEvents = 'auto';
      }

      animFrameIdRef.current = requestAnimationFrame(animate);
    };
    animate();

    const handleResize = () => {
      if (!canvas) return;
      const w = canvas.parentElement?.clientWidth || window.innerWidth;
      const h = canvas.parentElement?.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // Spawn initial detected/sample plant (matching initialPlantName or first garden/catalogue plant)
    const matchedInitialGarden = initialPlantName
      ? userGardenPlants.find(
          (p) =>
            p.name.toLowerCase().includes(initialPlantName.toLowerCase()) ||
            p.scientificName.toLowerCase().includes(initialPlantName.toLowerCase())
        )
      : userGardenPlants[0];

    const initialCatDef = initialPlantName
      ? AR_PLANT_CATALOGUE.find(
          (p) =>
            p.name.toLowerCase().includes(initialPlantName.toLowerCase()) ||
            p.scientificName.toLowerCase().includes(initialPlantName.toLowerCase())
        ) || AR_PLANT_CATALOGUE[0]
      : AR_PLANT_CATALOGUE[0];

    spawnPlantInstance(initialCatDef.id, 0, 0, scene, matchedInitialGarden
      ? {
          name: matchedInitialGarden.name,
          scientificName: matchedInitialGarden.scientificName,
          category: matchedInitialGarden.category,
          gardenPlantId: matchedInitialGarden.id,
        }
      : undefined
    );

    return () => {
      window.removeEventListener('resize', handleResize);
      if (animFrameIdRef.current) cancelAnimationFrame(animFrameIdRef.current);
      renderer.dispose();
    };
    // Run once on mount for WebGL lifecycle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ensure initialPlantName spawns/selects cleanly if changed dynamically
  useEffect(() => {
    if (!dirLightRef.current) return;
    const light = dirLightRef.current;
    if (sunlightTime === 'morning') {
      light.position.set(3, 4, 2);
      light.color.setHex(0xfff1d6);
      light.intensity = 1.3;
    } else if (sunlightTime === 'noon') {
      light.position.set(0.5, 6, 0.5);
      light.color.setHex(0xffffff);
      light.intensity = 1.7;
    } else {
      light.position.set(-3.5, 2.5, 1.5);
      light.color.setHex(0xffc58d);
      light.intensity = 1.5;
    }
  }, [sunlightTime]);

  // Close open modals on Escape
  useEffect(() => {
    if (!capturedSnapshot && !showHelpModal) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCapturedSnapshot(null);
        setShowHelpModal(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [capturedSnapshot, showHelpModal]);

  // Handle tap on camera canvas: select detected plant if tapped directly, or move/place on ground plane
  const handleCanvasTap = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>
  ) => {
    if (!canvasRef.current || !cameraThreeRef.current || !sceneRef.current) return;

    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();

    let clientX = 0;
    let clientY = 0;

    if ('touches' in e && e.touches.length > 0) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else if ('clientX' in e) {
      clientX = e.clientX;
      clientY = e.clientY;
    }

    mouseVecRef.current.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    mouseVecRef.current.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    raycasterRef.current.setFromCamera(mouseVecRef.current, cameraThreeRef.current);

    // 1. Check direct hit on placed 3D plant models first so user can focus any detected plant
    const groupHits = raycasterRef.current.intersectObjects(
      placedPlants.map((p) => p.group),
      true
    );
    if (groupHits.length > 0) {
      let obj: THREE.Object3D | null = groupHits[0].object;
      while (obj && !obj.userData?.instanceId) {
        obj = obj.parent;
      }
      if (obj?.userData?.instanceId && obj.userData.instanceId !== activeInstanceId) {
        setActiveInstanceId(String(obj.userData.instanceId));
        return;
      }
    }

    // 2. Move active plant on ground plane or spawn selected catalogue plant
    const intersectPoint = new THREE.Vector3();
    const hit = raycasterRef.current.ray.intersectPlane(groundPlaneRef.current, intersectPoint);

    if (hit) {
      if (activeInstanceId) {
        const target = placedPlants.find((p) => p.id === activeInstanceId);
        if (target) {
          target.group.position.set(intersectPoint.x, 0, intersectPoint.z);
          target.position = { x: intersectPoint.x, y: 0, z: intersectPoint.z };
          setPlacedPlants([...placedPlants]);
        }
      } else {
        spawnPlantInstance(selectedCatalogueId, intersectPoint.x, intersectPoint.z);
      }
    }
  };

  const handleScaleChange = (scaleValue: number) => {
    if (!activeInstanceId) return;
    const target = placedPlants.find((p) => p.id === activeInstanceId);
    if (!target) return;

    target.scale = scaleValue;
    target.group.scale.set(scaleValue, scaleValue, scaleValue);
    setPlacedPlants([...placedPlants]);
  };

  const handleRotate = () => {
    if (!activeInstanceId) return;
    const target = placedPlants.find((p) => p.id === activeInstanceId);
    if (!target) return;

    target.rotationY = (target.rotationY + Math.PI / 4) % (Math.PI * 2);
    target.group.rotation.y = target.rotationY;
    setPlacedPlants([...placedPlants]);
  };

  const handleRemoveActivePlant = () => {
    if (!activeInstanceId || !sceneRef.current) return;
    const target = placedPlants.find((p) => p.id === activeInstanceId);
    if (target) {
      sceneRef.current.remove(target.group);
      setPlacedPlants((prev) => prev.filter((p) => p.id !== activeInstanceId));
      setActiveInstanceId(null);
    }
  };

  const handleClearAll = () => {
    if (!sceneRef.current) return;
    placedPlants.forEach((p) => sceneRef.current?.remove(p.group));
    setPlacedPlants([]);
    setActiveInstanceId(null);
  };

  // Mark next care task complete directly from the AR Care Overlay
  const handleCompleteOverlayCare = async (
    inst: PlacedPlantInstance,
    care: PlantCareOverlayInfo
  ) => {
    if (care.matchedTaskId) {
      await completeLocalCarePlannerTask(care.matchedTaskId);
    }
    if (care.matchedGardenPlantId) {
      if (care.taskType === 'fertilize') {
        fertilizePlant(care.matchedGardenPlantId);
      } else if (care.taskType === 'water') {
        waterPlant(care.matchedGardenPlantId);
      }
    }
    await refreshLocalCareData();
    showNoticeToast(t('arCareDoneToast', { name: inst.name }));
  };

  const handleCaptureSnapshot = () => {
    if (!videoRef.current || !canvasRef.current) return;

    const snapCanvas = document.createElement('canvas');
    snapCanvas.width = canvasRef.current.width;
    snapCanvas.height = canvasRef.current.height;
    const ctx = snapCanvas.getContext('2d');
    if (!ctx) return;

    if (hasCameraStream) {
      ctx.drawImage(videoRef.current, 0, 0, snapCanvas.width, snapCanvas.height);
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, snapCanvas.width, snapCanvas.height);
    }

    ctx.drawImage(canvasRef.current, 0, 0, snapCanvas.width, snapCanvas.height);

    ctx.font = 'bold 24px sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.fillText('Nông Trợ Xanh AI · AR Care Overlay', 30, snapCanvas.height - 35);

    const dataUrl = snapCanvas.toDataURL('image/jpeg', 0.92);
    setCapturedSnapshot(dataUrl);
  };

  const activePlant = placedPlants.find((p) => p.id === activeInstanceId);
  const activeCareInfo = activePlant ? careOverlayById[activePlant.id] : undefined;
  const currentHeightCm = activePlant
    ? Math.round(activePlant.baseHeightMeters * activePlant.scale * 100)
    : 85;
  const currentWidthCm = activePlant
    ? Math.round(activePlant.baseWidthMeters * activePlant.scale * 100)
    : 65;

  // Keep factory exports referenced seamlessly for tree-shaking safety
  void createMonsteraModel;
  void createTomatoModel;
  void createRoseModel;
  void createSnakePlantModel;
  void createBonsaiModel;

  return (
    <div className="relative w-full h-[calc(100vh-120px)] min-h-[580px] bg-zinc-950 overflow-hidden select-none flex flex-col justify-between">
      {/* 1. Live Camera Feed Video Element (Background) */}
      <video
        ref={videoRef}
        playsInline
        autoPlay
        muted
        className={`absolute inset-0 w-full h-full object-cover z-0 pointer-events-none transition-opacity duration-300 ${
          hasCameraStream ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Fallback Garden Realistic Backdrop if Camera Disabled or Denied */}
      {!hasCameraStream && (
        <div className="absolute inset-0 z-0 bg-gradient-to-b from-sky-950/80 via-emerald-950/70 to-zinc-950 flex items-center justify-center pointer-events-none">
          <div className="text-center p-6 space-y-2 opacity-80">
            <div className="w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto mb-2">
              <CameraOff className="w-8 h-8" />
            </div>
            <p className="text-sm font-bold text-zinc-200">
              {t('arSimBackdropTitle')}
            </p>
            <p className="text-xs text-zinc-400 max-w-sm mx-auto">
              {cameraError || t('arSimBackdropDesc')}
            </p>
          </div>
        </div>
      )}

      {/* 2. Three.js Transparent AR Overlay Canvas */}
      <canvas
        ref={canvasRef}
        onClick={handleCanvasTap}
        onTouchEnd={handleCanvasTap}
        className="absolute inset-0 w-full h-full z-10 cursor-crosshair touch-none"
      />

      {/* 2b. Real-Time 3D-Projected Care Overlay Cards on Detected Plants */}
      {showCareOverlay && (
        <div className="absolute inset-0 z-15 pointer-events-none overflow-hidden">
          {placedPlants.map((inst) => {
            const care = careOverlayById[inst.id];
            if (!care) return null;

            const isActive = inst.id === activeInstanceId;
            const TaskIcon = getTaskIcon(care.taskType);

            const urgencyClasses =
              care.urgency === 'overdue'
                ? 'border-rose-400/80 text-rose-200'
                : care.urgency === 'today'
                ? 'border-amber-400/80 text-amber-200'
                : 'border-emerald-400/70 text-emerald-200';

            const sourceLabel =
              care.source === 'care_planner'
                ? t('arCareSourcePlanner')
                : care.source === 'garden_schedule'
                ? t('arCareSourceGarden')
                : t('arCareSourceGuide');

            return (
              <div
                key={inst.id}
                ref={(node) => {
                  careOverlayRefs.current[inst.id] = node;
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveInstanceId(inst.id);
                }}
                style={{ opacity: 0 }}
                className={`absolute top-0 left-0 max-w-[260px] rounded-2xl bg-zinc-950/88 backdrop-blur-md border px-3 py-2.5 text-white shadow-2xl transition-opacity duration-150 cursor-pointer ${urgencyClasses} ${
                  isActive ? 'ring-2 ring-emerald-400/80' : 'opacity-90'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-zinc-100 truncate">
                      {inst.name.split('(')[0].trim()}
                    </div>
                    <div className="text-[10px] text-zinc-400 truncate">
                      {sourceLabel}
                    </div>
                  </div>
                  <CalendarClock className="w-3.5 h-3.5 text-zinc-400 shrink-0 mt-0.5" />
                </div>

                <div className="mt-1.5 flex items-center gap-1.5 text-xs font-extrabold">
                  <TaskIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="tabular-nums leading-snug">{care.primaryText}</span>
                </div>

                <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-zinc-300">
                  <span className="truncate tabular-nums">{care.detailText}</span>
                  {(care.matchedTaskId || care.matchedGardenPlantId) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleCompleteOverlayCare(inst, care);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                      <span>{t('arCareMarkDoneBtn')}</span>
                    </button>
                  )}
                </div>

                {/* Anchor stem indicator pointing onto detected 3D canopy */}
                <div
                  aria-hidden="true"
                  className="mx-auto mt-1.5 -mb-4 w-2 h-2 rotate-45 bg-zinc-950/90 border-r border-b border-emerald-400/60"
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Non-blocking AR Toast Feedback */}
      {arToast && (
        <div
          role="status"
          className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-emerald-950/95 border border-emerald-500/70 text-emerald-100 text-xs font-bold shadow-2xl flex items-center gap-2 whitespace-nowrap"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{arToast}</span>
        </div>
      )}

      {/* 3. Top HUD: Status, Care Overlay Toggle, Sensors, Sunlight, Camera Controls */}
      <div className="relative z-20 p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2 pointer-events-auto">
        {/* Sensor & Level HUD */}
        <div className="flex flex-wrap items-center gap-2">
          {onBackToGarden && (
            <button
              type="button"
              onClick={onBackToGarden}
              className="min-h-[40px] px-3 py-1.5 rounded-2xl bg-black/65 hover:bg-black/85 backdrop-blur-md text-white border border-white/10 text-xs font-semibold flex items-center gap-1.5 shadow-lg cursor-pointer transition-colors whitespace-nowrap shrink-0"
              title={t('arBackGardenTitle')}
            >
              <span>← {t('arBackGardenShort')}</span>
            </button>
          )}
          <div className="min-h-[40px] px-3 py-1.5 rounded-2xl bg-black/65 backdrop-blur-md text-white border border-white/10 text-xs font-semibold flex items-center gap-2 shadow-lg tabular-nums">
            <Compass className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{Math.round(orientationData.alpha)}°</span>
            <span className="text-zinc-500">|</span>
            <span className="text-emerald-300">
              {t('arTiltLabel')}: {Math.round(orientationData.beta)}°
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowCareOverlay((prev) => !prev)}
            className={`min-h-[40px] px-3 py-1.5 rounded-2xl border text-xs font-bold flex items-center gap-1.5 shadow-lg cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              showCareOverlay
                ? 'bg-emerald-600/90 hover:bg-emerald-600 text-white border-emerald-400/80'
                : 'bg-black/65 hover:bg-black/85 text-zinc-300 border-white/15'
            }`}
          >
            {showCareOverlay ? (
              <Eye className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <EyeOff className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              {t('arCareOverlayToggle')} ·{' '}
              {showCareOverlay ? t('arCareOverlayOn') : t('arCareOverlayOff')}
            </span>
          </button>

          {!hasSensorPermission && (
            <button
              type="button"
              onClick={requestSensorPermission}
              className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-emerald-600/80 hover:bg-emerald-600 text-white text-xs font-bold shadow-md cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>{t('arEnableSensorsBtn')}</span>
            </button>
          )}
        </div>

        {/* Sunlight Direction Simulation */}
        <div className="flex items-center gap-1 bg-black/65 backdrop-blur-md p-1 rounded-2xl border border-white/10 text-xs text-white">
          <button
            type="button"
            onClick={() => setSunlightTime('morning')}
            className={`min-h-[34px] px-2.5 py-1 rounded-xl font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              sunlightTime === 'morning'
                ? 'bg-amber-500 text-amber-950'
                : 'text-zinc-300 hover:text-white'
            }`}
            title={t('arSunMorningTitle')}
          >
            {t('arSunMorning')}
          </button>
          <button
            type="button"
            onClick={() => setSunlightTime('noon')}
            className={`min-h-[34px] px-2.5 py-1 rounded-xl font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              sunlightTime === 'noon'
                ? 'bg-amber-400 text-amber-950'
                : 'text-zinc-300 hover:text-white'
            }`}
            title={t('arSunNoonTitle')}
          >
            {t('arSunNoon')}
          </button>
          <button
            type="button"
            onClick={() => setSunlightTime('afternoon')}
            className={`min-h-[34px] px-2.5 py-1 rounded-xl font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              sunlightTime === 'afternoon'
                ? 'bg-orange-500 text-white'
                : 'text-zinc-300 hover:text-white'
            }`}
            title={t('arSunAfternoonTitle')}
          >
            {t('arSunAfternoon')}
          </button>
        </div>

        {/* Top Right: Camera Switch & Help */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
            }
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-2xl bg-black/65 backdrop-blur-md text-white border border-white/10 hover:bg-black/85 transition-colors cursor-pointer"
            title={t('arSwitchCameraTitle')}
            aria-label={t('arSwitchCameraTitle')}
          >
            <SwitchCamera className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowHelpModal(true)}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-2xl bg-black/65 backdrop-blur-md text-white border border-white/10 hover:bg-black/85 transition-colors cursor-pointer"
            title={t('arHelpBtnTitle')}
            aria-label={t('arHelpBtnTitle')}
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 4. Active Plant Real-Time Dimension & Care Status Bar */}
      <div className="relative z-20 px-4 pointer-events-none flex flex-wrap items-center justify-between gap-2">
        {activePlant ? (
          <div className="bg-black/75 backdrop-blur-md border border-emerald-500/40 px-3.5 py-2 rounded-2xl text-white text-xs space-y-0.5 shadow-xl pointer-events-auto">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-extrabold text-emerald-400">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{activePlant.name}</span>
              {activeCareInfo && (
                <>
                  <span aria-hidden="true" className="text-zinc-500">
                    ·
                  </span>
                  <span className="text-amber-300 font-bold tabular-nums">
                    {activeCareInfo.primaryText}
                  </span>
                </>
              )}
            </div>
            <div className="text-[11px] text-zinc-300 tabular-nums">
              {t('arDimSizeLabel')}:{' '}
              <strong>
                {t('arDimHeightShort')} {currentHeightCm} cm
              </strong>{' '}
              ·{' '}
              <strong>
                {t('arDimWidthShort')} {currentWidthCm} cm
              </strong>
            </div>
          </div>
        ) : (
          <div className="bg-black/65 backdrop-blur-md px-3.5 py-1.5 rounded-2xl text-zinc-300 text-xs border border-white/10 pointer-events-auto flex items-center gap-2">
            <Move className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{t('arTapGroundHint')}</span>
          </div>
        )}

        {placedPlants.length > 0 && (
          <div className="flex items-center gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={handleClearAll}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-rose-900/80 hover:bg-rose-800 text-rose-200 border border-rose-500/40 text-xs font-bold flex items-center gap-1 cursor-pointer shadow-md whitespace-nowrap shrink-0 tabular-nums"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                {t('arClearAllBtn')} ({placedPlants.length})
              </span>
            </button>
          </div>
        )}
      </div>

      {/* 5. Bottom Controls: Plant Palette & AR Manipulation Bar */}
      <div className="relative z-20 p-3 sm:p-4 space-y-3 pointer-events-auto">
        {activePlant && (
          <div className="bg-black/75 backdrop-blur-xl border border-white/15 rounded-3xl p-3 sm:p-4 text-white shadow-2xl flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-1 min-w-[200px]">
              <span className="text-xs font-bold text-zinc-400 flex items-center gap-1 whitespace-nowrap">
                <Maximize2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>{t('arScaleLabel')}</span>
              </span>
              <input
                type="range"
                min="0.4"
                max="2.2"
                step="0.05"
                value={activePlant.scale}
                onChange={(e) => handleScaleChange(parseFloat(e.target.value))}
                className="flex-1 accent-emerald-500 cursor-pointer"
              />
              <span className="text-xs font-extrabold text-emerald-300 w-12 text-right tabular-nums">
                {Math.round(activePlant.scale * 100)}%
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRotate}
                className="min-h-[40px] px-3 py-2 rounded-2xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-md whitespace-nowrap shrink-0"
                title={t('arRotateTitle')}
              >
                <RotateCw className="w-4 h-4 text-emerald-400" />
                <span>{t('arRotateBtn')}</span>
              </button>

              <button
                type="button"
                onClick={handleRemoveActivePlant}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-2xl bg-zinc-800 hover:bg-rose-900/60 text-zinc-300 hover:text-rose-400 transition-colors cursor-pointer"
                title={t('arRemovePlantTitle')}
                aria-label={t('arRemovePlantTitle')}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Plant Selection Ribbon */}
        <div className="bg-black/80 backdrop-blur-xl border border-white/15 rounded-3xl p-2.5 sm:p-3 shadow-2xl space-y-2">
          <div className="flex items-center justify-between gap-2 px-2">
            <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1.5 truncate">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t('arPalettePrompt')}</span>
            </span>

            <button
              type="button"
              onClick={handleCaptureSnapshot}
              className="min-h-[36px] px-3 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs flex items-center gap-1.5 cursor-pointer shadow-md whitespace-nowrap shrink-0"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{t('arCaptureBtn')}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
            {/* User Garden Plants prioritized first with live Care Overlay data */}
            {userGardenPlants.map((up) => {
              const previewCare = resolvePlantCareOverlayInfo({
                plantName: up.name,
                scientificName: up.scientificName,
                category: up.category,
                gardenPlantId: up.id,
                gardenPlants: userGardenPlants,
                plans: careSnapshot.plans,
                tasks: careSnapshot.tasks,
                language,
              });

              return (
                <button
                  key={up.id}
                  type="button"
                  onClick={() => {
                    let modelKey = 'ar-monstera';
                    if (up.category === 'vegetable' || up.category === 'herb') modelKey = 'ar-tomato';
                    if (up.category === 'flower') modelKey = 'ar-rose';
                    if (up.category === 'bonsai') modelKey = 'ar-bonsai';
                    if (up.name.toLowerCase().includes('lưỡi hổ')) modelKey = 'ar-sansevieria';
                    spawnPlantInstance(modelKey, 0.35, 0, undefined, {
                      name: up.name,
                      scientificName: up.scientificName,
                      category: up.category,
                      gardenPlantId: up.id,
                    });
                  }}
                  className="min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-2xl bg-zinc-900/90 text-zinc-100 border border-emerald-500/40 hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Sprout className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div className="text-left">
                    <div className="text-xs font-bold">{up.name}</div>
                    <div className="text-[10px] text-emerald-300 font-medium tabular-nums">
                      {previewCare.dueLabel}
                    </div>
                  </div>
                </button>
              );
            })}

            {AR_PLANT_CATALOGUE.map((plant) => (
              <button
                key={plant.id}
                type="button"
                onClick={() => {
                  setSelectedCatalogueId(plant.id);
                  spawnPlantInstance(plant.id, 0, 0);
                }}
                className={`min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-2xl border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedCatalogueId === plant.id
                    ? 'bg-emerald-600/90 text-white border-emerald-400 shadow-md font-bold'
                    : 'bg-zinc-900/80 text-zinc-300 border-white/10 hover:bg-zinc-800'
                }`}
              >
                <span className="text-xl">{plant.icon}</span>
                <div className="text-left">
                  <div className="text-xs">{plant.name.split('(')[0]}</div>
                  <div className="text-[10px] text-zinc-400 font-normal tabular-nums">
                    {Math.round(plant.defaultHeightMeters * 100)} cm · {plant.category}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Snapshot Preview Modal */}
      {capturedSnapshot && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setCapturedSnapshot(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 max-w-lg w-full space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <h3 className="font-extrabold text-sm sm:text-base text-zinc-100 flex items-center gap-2">
                <Camera className="w-5 h-5 text-emerald-400" />
                <span>{t('arSnapshotModalTitle')}</span>
              </h3>
              <button
                type="button"
                onClick={() => setCapturedSnapshot(null)}
                className="p-1.5 rounded-xl text-zinc-400 hover:text-white cursor-pointer"
                aria-label={t('close')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl overflow-hidden border border-zinc-800 max-h-[50vh] flex items-center justify-center bg-black">
              <img
                src={capturedSnapshot}
                alt={t('arSnapshotModalTitle')}
                referrerPolicy="no-referrer"
                className="w-full h-auto object-contain max-h-[50vh]"
              />
            </div>

            <div className="flex items-center gap-2 pt-2">
              <a
                href={capturedSnapshot}
                download="ar-garden-snapshot.jpg"
                className="min-h-[40px] flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>{t('arDownloadPhotoBtn')}</span>
              </a>

              <button
                type="button"
                onClick={() => {
                  setCapturedSnapshot(null);
                  showNoticeToast(t('arSnapshotSavedToast'));
                }}
                className="min-h-[40px] px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Share2 className="w-4 h-4" />
                <span>{t('arSaveGardenBtn')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AR Guidance Help Modal */}
      {showHelpModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setShowHelpModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl text-zinc-200"
          >
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <div className="flex items-center gap-2 text-emerald-400">
                <Sparkles className="w-5 h-5" />
                <h3 className="font-extrabold text-base">
                  {t('arHelpModalTitle')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="text-zinc-400 hover:text-white cursor-pointer"
                aria-label={t('close')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs leading-relaxed text-zinc-300">
              <div className="flex gap-2.5">
                <span className="w-6 h-6 rounded-full bg-emerald-950 text-emerald-400 flex items-center justify-center shrink-0 font-bold text-xs tabular-nums">
                  1
                </span>
                <p>
                  <strong>{t('arHelpStep1Title')}</strong> {t('arHelpStep1Body')}
                </p>
              </div>

              <div className="flex gap-2.5">
                <span className="w-6 h-6 rounded-full bg-emerald-950 text-emerald-400 flex items-center justify-center shrink-0 font-bold text-xs tabular-nums">
                  2
                </span>
                <p>
                  <strong>{t('arHelpStep2Title')}</strong> {t('arHelpStep2Body')}
                </p>
              </div>

              <div className="flex gap-2.5">
                <span className="w-6 h-6 rounded-full bg-emerald-950 text-emerald-400 flex items-center justify-center shrink-0 font-bold text-xs tabular-nums">
                  3
                </span>
                <p>
                  <strong>{t('arHelpStep3Title')}</strong> {t('arHelpStep3Body')}
                </p>
              </div>

              <div className="flex gap-2.5">
                <span className="w-6 h-6 rounded-full bg-emerald-950 text-emerald-400 flex items-center justify-center shrink-0 font-bold text-xs tabular-nums">
                  4
                </span>
                <p>
                  <strong>{t('arHelpStep4Title')}</strong> {t('arHelpStep4Body')}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowHelpModal(false)}
              className="min-h-[40px] w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
            >
              {t('arHelpGotItBtn')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
