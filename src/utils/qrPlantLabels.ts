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

export const buildPlantJournalQrUrl = (plantId: string): string => {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://greenfarm.app';
  const url = new URL(origin);
  url.searchParams.set('tab', 'journal');
  url.searchParams.set('plantId', plantId);
  return url.toString();
};

export interface ParsedQrPlantMatch {
  plantId: string;
  plant?: Plant;
}

export const parsePlantIdFromQrPayload = (
  rawValue: string,
  plants: Plant[]
): ParsedQrPlantMatch | null => {
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  const findPlant = (candidateId: string): Plant | undefined =>
    plants.find((p) => p.id === candidateId);

  // 1. Check URL query parameter (?tab=journal&plantId=...)
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/?')) {
    try {
      const parsed = new URL(
        trimmed.startsWith('/?') ? `https://local.invalid${trimmed}` : trimmed
      );
      const idFromQuery = parsed.searchParams.get('plantId');
      if (idFromQuery) {
        return {
          plantId: idFromQuery,
          plant: findPlant(idFromQuery),
        };
      }
      if (parsed.hash && parsed.hash.includes('plantId=')) {
        const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
        const idFromHash = hashParams.get('plantId');
        if (idFromHash) {
          return {
            plantId: idFromHash,
            plant: findPlant(idFromHash),
          };
        }
      }
    } catch {
      // Continue to fallback parsers
    }
  }

  // 2. Custom URI format: nongtro:plant:<id>
  const uriMatch = trimmed.match(/^nongtro:plant:([^\s?#]+)$/i);
  if (uriMatch?.[1]) {
    const id = decodeURIComponent(uriMatch[1]);
    return {
      plantId: id,
      plant: findPlant(id),
    };
  }

  // 3. JSON payload {"plantId": "..."}
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const json = JSON.parse(trimmed) as { plantId?: unknown };
      if (typeof json.plantId === 'string' && json.plantId.trim()) {
        const id = json.plantId.trim();
        return {
          plantId: id,
          plant: findPlant(id),
        };
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  // 4. Direct match against plant ID
  const directById = plants.find((p) => p.id === trimmed);
  if (directById) {
    return {
      plantId: directById.id,
      plant: directById,
    };
  }

  // 5. Fallback match against plant name (case-insensitive)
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

export const decodeQrFromImageFile = (file: File): Promise<string | null> => {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const maxSide = 1400;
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
        const imageData = ctx.getImageData(0, 0, width, height);
        const result = jsQR(imageData.data, width, height, {
          inversionAttempts: 'attemptBoth',
        });

        URL.revokeObjectURL(objectUrl);
        resolve(result?.data || null);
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
