import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { Plant } from '../types';

export type QrLabelLayout = 'compact' | 'medium' | 'large';
export type QrLabelTheme = 'botanical' | 'monochrome';

export interface QrLabelCustomization {
  layout: QrLabelLayout;
  theme: QrLabelTheme;
  copies: 1 | 2 | 4;
  showScientificName: boolean;
  showLocation: boolean;
  showWatering: boolean;
  customNote: string;
}

export const buildPlantJournalQrUrl = (plantId: string, entryId?: string): string => {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://greenfarm.app';
  const url = new URL(origin);
  url.searchParams.set('tab', 'journal');
  url.searchParams.set('plantId', plantId);
  if (entryId && entryId.trim()) {
    url.searchParams.set('entryId', entryId.trim());
  }
  return url.toString();
};

export interface ParsedQrPlantMatch {
  plantId: string;
  plant?: Plant;
  entryId?: string;
}

interface NativeBarcodeDetectorResult {
  rawValue?: string;
}

interface NativeBarcodeDetector {
  detect(source: CanvasImageSource): Promise<NativeBarcodeDetectorResult[]>;
}

type BarcodeDetectorConstructor = new (options?: {
  formats?: string[];
}) => NativeBarcodeDetector;

export const getNativeQrDetector = (): NativeBarcodeDetector | null => {
  if (typeof window === 'undefined') return null;
  const Detector = (
    window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }
  ).BarcodeDetector;
  if (!Detector) return null;
  try {
    return new Detector({ formats: ['qr_code'] });
  } catch {
    return null;
  }
};

export const parsePlantIdFromQrPayload = (
  rawValue: string,
  plants: Plant[]
): ParsedQrPlantMatch | null => {
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  const findPlant = (candidateRaw: string): Plant | undefined => {
    const cleaned = candidateRaw.trim().replace(/^#/, '');
    if (!cleaned) return undefined;

    const exact = plants.find((p) => p.id === cleaned);
    if (exact) return exact;

    const lower = cleaned.toLowerCase();
    const caseInsensitive = plants.find((p) => p.id.toLowerCase() === lower);
    if (caseInsensitive) return caseInsensitive;

    if (lower.length >= 4) {
      const suffixMatches = plants.filter((p) =>
        p.id.toLowerCase().endsWith(lower)
      );
      if (suffixMatches.length === 1) {
        return suffixMatches[0];
      }
    }

    return undefined;
  };

  // 1. Check URL query/hash parameters (?tab=journal&plantId=...&entryId=... or ?id=...)
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/?')) {
    try {
      const parsed = new URL(
        trimmed.startsWith('/?') ? `https://local.invalid${trimmed}` : trimmed
      );
      const entryIdParam = parsed.searchParams.get('entryId')?.trim() || undefined;
      const plantIdParam = parsed.searchParams.get('plantId');
      if (plantIdParam) {
        const matched = findPlant(plantIdParam);
        return {
          plantId: matched?.id || plantIdParam.trim(),
          plant: matched,
          entryId: entryIdParam,
        };
      }

      const genericIdParam = parsed.searchParams.get('id');
      if (genericIdParam) {
        const matched = findPlant(genericIdParam);
        if (matched) {
          return {
            plantId: matched.id,
            plant: matched,
            entryId: entryIdParam,
          };
        }
      }

      if (parsed.hash) {
        const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
        const hashEntryId = hashParams.get('entryId')?.trim() || entryIdParam;
        const hashPlantId = hashParams.get('plantId');
        if (hashPlantId) {
          const matched = findPlant(hashPlantId);
          return {
            plantId: matched?.id || hashPlantId.trim(),
            plant: matched,
            entryId: hashEntryId,
          };
        }
        const hashGenericId = hashParams.get('id');
        if (hashGenericId) {
          const matched = findPlant(hashGenericId);
          if (matched) {
            return {
              plantId: matched.id,
              plant: matched,
              entryId: hashEntryId,
            };
          }
        }
      }
    } catch {
      // Continue to fallback parsers
    }
  }

  // 2. Custom URI format: nongtro:plant:<id>[:<entryId>] or nongtro://plant/<id>[/<entryId>]
  const uriMatch =
    trimmed.match(/^nongtro:plant:([^:\s?#]+)(?::([^\s?#]+))?$/i) ||
    trimmed.match(/^nongtro:\/\/plant\/([^/\s?#]+)(?:\/([^\s?#]+))?$/i);
  if (uriMatch?.[1]) {
    const id = decodeURIComponent(uriMatch[1]).trim();
    const entryId = uriMatch[2] ? decodeURIComponent(uriMatch[2]).trim() : undefined;
    const matched = findPlant(id);
    return {
      plantId: matched?.id || id,
      plant: matched,
      entryId,
    };
  }

  // 3. JSON payload {"plantId": "...", "entryId": "..."} or {"id": "..."}
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const json = JSON.parse(trimmed) as {
        plantId?: unknown;
        id?: unknown;
        entryId?: unknown;
      };
      const jsonEntryId =
        typeof json.entryId === 'string' && json.entryId.trim()
          ? json.entryId.trim()
          : undefined;
      if (typeof json.plantId === 'string' && json.plantId.trim()) {
        const id = json.plantId.trim();
        const matched = findPlant(id);
        return {
          plantId: matched?.id || id,
          plant: matched,
          entryId: jsonEntryId,
        };
      }
      if (typeof json.id === 'string' && json.id.trim()) {
        const matched = findPlant(json.id.trim());
        if (matched) {
          return {
            plantId: matched.id,
            plant: matched,
            entryId: jsonEntryId,
          };
        }
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  // 4. Direct / case-insensitive / #short-tag / suffix match against garden plant IDs
  const directById = findPlant(trimmed);
  if (directById) {
    return {
      plantId: directById.id,
      plant: directById,
    };
  }

  // 5. Fallback match against plant name or scientific name (case-insensitive)
  const lower = trimmed.toLowerCase();
  const directByName = plants.find(
    (p) =>
      p.name.toLowerCase() === lower ||
      p.scientificName.toLowerCase() === lower
  );
  if (directByName) {
    return {
      plantId: directByName.id,
      plant: directByName,
    };
  }

  return null;
};

export const generateQrDataUrl = async (
  value: string,
  options?: {
    width?: number;
    darkColor?: string;
    lightColor?: string;
  }
): Promise<string> => {
  return QRCode.toDataURL(value, {
    width: options?.width ?? 320,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: options?.darkColor ?? '#111827',
      light: options?.lightColor ?? '#ffffff',
    },
  });
};

const boostContrastGrayscale = (data: Uint8ClampedArray): Uint8ClampedArray => {
  const enhanced = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const stretched = Math.max(0, Math.min(255, Math.round((lum - 128) * 1.9 + 128)));
    enhanced[i] = stretched;
    enhanced[i + 1] = stretched;
    enhanced[i + 2] = stretched;
    enhanced[i + 3] = 255;
  }
  return enhanced;
};

export const decodeQrFromImageFile = (file: File): Promise<string | null> => {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = async () => {
      try {
        const maxSide = 1600;
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        if (width > maxSide || height > maxSide) {
          const scale = Math.min(maxSide / width, maxSide / height);
          width = Math.max(1, Math.round(width * scale));
          height = Math.max(1, Math.round(height * scale));
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(null);
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);

        // Pass 1: Hardware-accelerated native BarcodeDetector when available
        const nativeDetector = getNativeQrDetector();
        if (nativeDetector) {
          try {
            const barcodes = await nativeDetector.detect(canvas);
            const raw = barcodes.find((b) => Boolean(b.rawValue))?.rawValue;
            if (raw) {
              URL.revokeObjectURL(objectUrl);
              resolve(raw);
              return;
            }
          } catch {
            // Fall through to jsQR
          }
        }

        // Pass 2: Standard jsQR (supports both dark-on-light and inverted tags)
        const imageData = ctx.getImageData(0, 0, width, height);
        const result = jsQR(imageData.data, width, height, {
          inversionAttempts: 'attemptBoth',
        });
        if (result?.data) {
          URL.revokeObjectURL(objectUrl);
          resolve(result.data);
          return;
        }

        // Pass 3: Contrast-boosted grayscale retry for sunlit/low-contrast photos
        const boosted = boostContrastGrayscale(imageData.data);
        const retryResult = jsQR(boosted, width, height, {
          inversionAttempts: 'attemptBoth',
        });

        URL.revokeObjectURL(objectUrl);
        resolve(retryResult?.data || null);
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(null);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };

    img.src = objectUrl;
  });
};

const drawRoundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
};

const loadImageElement = (src: string): Promise<HTMLImageElement> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
};

export const exportPlantQrLabelPng = async (
  plant: Plant,
  customization: QrLabelCustomization,
  wateringLabelText: string,
  scanHintText: string
): Promise<string> => {
  const payload = buildPlantJournalQrUrl(plant.id);
  const darkHex = customization.theme === 'botanical' ? '#064e3b' : '#111827';
  const qrDataUrl = await generateQrDataUrl(payload, {
    width: 420,
    darkColor: darkHex,
    lightColor: '#ffffff',
  });
  const qrImage = await loadImageElement(qrDataUrl);

  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 460;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas context unavailable');
  }

  // Outer paper background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Dashed cut guide border
  ctx.strokeStyle = customization.theme === 'botanical' ? '#059669' : '#18181b';
  ctx.lineWidth = 4;
  ctx.setLineDash([12, 8]);
  drawRoundedRect(ctx, 20, 20, canvas.width - 40, canvas.height - 40, 24);
  ctx.stroke();
  ctx.setLineDash([]);

  // Accent top bar
  ctx.fillStyle = customization.theme === 'botanical' ? '#059669' : '#18181b';
  ctx.fillRect(48, 48, canvas.width - 96, 8);

  // Left QR code frame
  ctx.strokeStyle = '#e4e4e7';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 52, 84, 320, 320, 16);
  ctx.stroke();
  ctx.drawImage(qrImage, 64, 96, 296, 296);

  // Right typography column
  const textX = 412;
  const maxTextWidth = 492;
  let cursorY = 122;

  // Plant Name
  ctx.fillStyle = '#09090b';
  ctx.font = '800 38px system-ui, -apple-system, sans-serif';
  ctx.fillText(plant.name, textX, cursorY, maxTextWidth);
  cursorY += 38;

  // Scientific Name
  if (customization.showScientificName && plant.scientificName) {
    ctx.fillStyle = '#52525b';
    ctx.font = 'italic 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(plant.scientificName, textX, cursorY, maxTextWidth);
    cursorY += 42;
  } else {
    cursorY += 16;
  }

  // Details lines
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#27272a';
  if (customization.showLocation && plant.location) {
    ctx.fillText(plant.location, textX, cursorY, maxTextWidth);
    cursorY += 34;
  }

  if (customization.showWatering) {
    ctx.fillText(wateringLabelText, textX, cursorY, maxTextWidth);
    cursorY += 34;
  }

  if (customization.customNote.trim()) {
    ctx.fillStyle = customization.theme === 'botanical' ? '#047857' : '#3f3f46';
    ctx.font = '600 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(customization.customNote.trim(), textX, cursorY + 4, maxTextWidth);
  }

  // Bottom footer line
  ctx.fillStyle = '#71717a';
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${scanHintText}  ·  ID: ${plant.id}`, textX, 392, maxTextWidth);

  const safeName = plant.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '');
  const filename = `qr-label-${safeName || plant.id}.png`;

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  return filename;
};
