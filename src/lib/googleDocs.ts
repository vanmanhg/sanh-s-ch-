import { Plant, WeatherAlert } from '../types';

export const GOOGLE_DOC_MIME = 'application/vnd.google-apps.document';

export interface GoogleDocSummary {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface GoogleDocParagraph {
  text: string;
  styleType: string;
}

export interface GoogleDocContent {
  documentId: string;
  title: string;
  revisionId?: string;
  plainText: string;
  bodyEndIndex: number;
  paragraphs: GoogleDocParagraph[];
}

export class DocsApiError extends Error {
  status: number;
  isAuthError: boolean;

  constructor(message: string, status: number, isAuthError = false) {
    super(message);
    this.name = 'DocsApiError';
    this.status = status;
    this.isAuthError = isAuthError;
  }
}

async function handleDocsResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `Google Docs request failed (${res.status})`;
    let reason = '';
    try {
      const errJson = await res.json();
      detail = errJson?.error?.message || detail;
      reason = errJson?.error?.errors?.[0]?.reason || '';
    } catch {
      // keep default
    }
    const isAuthError =
      res.status === 401 ||
      (res.status === 403 &&
        (reason === 'insufficientPermissions' ||
          detail.toLowerCase().includes('insufficient') ||
          detail.toLowerCase().includes('invalid credentials')));
    throw new DocsApiError(detail, res.status, isAuthError);
  }
  if (res.status === 204) {
    return {} as T;
  }
  return (await res.json()) as T;
}

function escapeDriveQuery(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function listGoogleDocs(
  accessToken: string,
  options: { searchQuery?: string; pageSize?: number; pageToken?: string } = {}
): Promise<{ docs: GoogleDocSummary[]; nextPageToken?: string }> {
  const { searchQuery = '', pageSize = 30, pageToken } = options;
  const clauses = [`trashed = false`, `mimeType = '${GOOGLE_DOC_MIME}'`];
  if (searchQuery.trim()) {
    clauses.push(`name contains '${escapeDriveQuery(searchQuery.trim())}'`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: String(pageSize),
    orderBy: 'modifiedTime desc',
    fields: 'nextPageToken,files(id,name,modifiedTime,webViewLink)',
  });
  if (pageToken) {
    params.set('pageToken', pageToken);
  }

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await handleDocsResponse<{
    files?: GoogleDocSummary[];
    nextPageToken?: string;
  }>(res);
  return { docs: data.files || [], nextPageToken: data.nextPageToken };
}

interface RawDocStructuralElement {
  endIndex?: number;
  paragraph?: {
    paragraphStyle?: { namedStyleType?: string };
    elements?: { textRun?: { content?: string } }[];
  };
  table?: {
    tableRows?: {
      tableCells?: {
        content?: RawDocStructuralElement[];
      }[];
    }[];
  };
}

function extractParagraphsFromElements(elements: RawDocStructuralElement[] = []): {
  paragraphs: GoogleDocParagraph[];
  maxEndIndex: number;
} {
  const paragraphs: GoogleDocParagraph[] = [];
  let maxEndIndex = 1;

  for (const el of elements) {
    if (typeof el.endIndex === 'number' && el.endIndex > maxEndIndex) {
      maxEndIndex = el.endIndex;
    }

    if (el.paragraph) {
      const styleType = el.paragraph.paragraphStyle?.namedStyleType || 'NORMAL_TEXT';
      const lineText = (el.paragraph.elements || [])
        .map(run => run.textRun?.content || '')
        .join('')
        .replace(/\n$/, '');
      paragraphs.push({ text: lineText, styleType });
    } else if (el.table) {
      for (const row of el.table.tableRows || []) {
        const cellTexts: string[] = [];
        for (const cell of row.tableCells || []) {
          const nested = extractParagraphsFromElements(cell.content || []);
          const joined = nested.paragraphs.map(p => p.text).filter(Boolean).join(' ');
          if (joined) cellTexts.push(joined);
        }
        if (cellTexts.length > 0) {
          paragraphs.push({ text: cellTexts.join(' | '), styleType: 'NORMAL_TEXT' });
        }
      }
    }
  }

  return { paragraphs, maxEndIndex };
}

export async function getGoogleDoc(
  accessToken: string,
  documentId: string
): Promise<GoogleDocContent> {
  const res = await fetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const raw = await handleDocsResponse<{
    documentId: string;
    title?: string;
    revisionId?: string;
    body?: { content?: RawDocStructuralElement[] };
  }>(res);

  const { paragraphs, maxEndIndex } = extractParagraphsFromElements(raw.body?.content || []);
  const plainText = paragraphs.map(p => p.text).join('\n').replace(/\n+$/, '');

  return {
    documentId: raw.documentId,
    title: raw.title || 'Untitled Document',
    revisionId: raw.revisionId,
    plainText,
    bodyEndIndex: maxEndIndex,
    paragraphs,
  };
}

export async function createGoogleDoc(
  accessToken: string,
  title: string,
  initialBodyText?: string
): Promise<GoogleDocContent> {
  const createRes = await fetch('https://docs.googleapis.com/v1/documents', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title: title.trim() }),
  });
  const created = await handleDocsResponse<{ documentId: string; title?: string }>(createRes);

  const trimmedBody = initialBodyText?.trim();
  if (trimmedBody) {
    const batchRes = await fetch(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(created.documentId)}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: [
            {
              insertText: {
                location: { index: 1 },
                text: `${trimmedBody}\n`,
              },
            },
          ],
        }),
      }
    );
    await handleDocsResponse<Record<string, unknown>>(batchRes);
  }

  return getGoogleDoc(accessToken, created.documentId);
}

export async function appendTextToGoogleDoc(
  accessToken: string,
  documentId: string,
  textToAppend: string
): Promise<GoogleDocContent> {
  const latest = await getGoogleDoc(accessToken, documentId);
  const insertIndex = Math.max(1, latest.bodyEndIndex - 1);
  const prefix = latest.plainText.trim().length > 0 ? '\n\n' : '';

  const res = await fetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: insertIndex },
              text: `${prefix}${textToAppend.trim()}\n`,
            },
          },
        ],
      }),
    }
  );
  await handleDocsResponse<Record<string, unknown>>(res);
  return getGoogleDoc(accessToken, documentId);
}

export async function replaceGoogleDocContent(
  accessToken: string,
  documentId: string,
  newBodyText: string
): Promise<GoogleDocContent> {
  const latest = await getGoogleDoc(accessToken, documentId);
  const requests: Record<string, unknown>[] = [];

  if (latest.bodyEndIndex > 2) {
    requests.push({
      deleteContentRange: {
        range: {
          startIndex: 1,
          endIndex: latest.bodyEndIndex - 1,
        },
      },
    });
  }

  const sanitized = newBodyText.trimEnd();
  if (sanitized.length > 0) {
    requests.push({
      insertText: {
        location: { index: 1 },
        text: `${sanitized}\n`,
      },
    });
  }

  if (requests.length > 0) {
    const res = await fetch(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ requests }),
      }
    );
    await handleDocsResponse<Record<string, unknown>>(res);
  }

  return getGoogleDoc(accessToken, documentId);
}

export async function trashGoogleDoc(accessToken: string, documentId: string): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(documentId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed: true }),
    }
  );
  await handleDocsResponse<Record<string, unknown>>(res);
}

export async function deleteGoogleDocPermanently(
  accessToken: string,
  documentId: string
): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(documentId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  await handleDocsResponse<Record<string, never>>(res);
}

export function buildGardenHandbookContent(
  plants: Plant[],
  weatherAlerts: WeatherAlert[],
  farmName: string
): { title: string; body: string } {
  const dateStr = new Date().toISOString().split('T')[0];
  const lines: string[] = [
    `Garden Care Handbook - ${farmName}`,
    `Updated: ${dateStr}`,
    `Total Plants Tracked: ${plants.length}`,
    '',
    '1. Plant Inventory & Care Profiles',
  ];

  plants.forEach((p, idx) => {
    lines.push(
      `${idx + 1}. ${p.name}${p.scientificName ? ` (${p.scientificName})` : ''}`,
      `   - Category: ${p.category} | Health: ${p.healthScore}% | Soil Moisture: ${
        p.soilMoisturePercent ?? 50
      }%`,
      `   - Watering Schedule: Every ${p.wateringFrequencyDays} day(s) | Sunlight: ${p.sunlight}`,
      p.notes ? `   - Care Notes: ${p.notes}` : ''
    );
  });

  if (weatherAlerts.length > 0) {
    lines.push('', '2. Active Weather & Protection Advisories');
    weatherAlerts.forEach(alert => {
      lines.push(`- [${alert.level.toUpperCase()}] ${alert.title}: ${alert.recommendedAction}`);
    });
  }

  return {
    title: `Garden Care Handbook - ${farmName} (${dateStr})`,
    body: lines.filter(line => line !== '').join('\n'),
  };
}
