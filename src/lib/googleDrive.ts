import { Plant } from '../types';

export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  createdTime?: string;
  webViewLink?: string;
  thumbnailLink?: string;
  iconLink?: string;
  parents?: string[];
  starred?: boolean;
  trashed?: boolean;
  description?: string;
}

export interface DriveAboutInfo {
  user?: {
    displayName?: string;
    emailAddress?: string;
    photoLink?: string;
  };
  storageQuota?: {
    limit?: string;
    usage?: string;
    usageInDrive?: string;
    usageInDriveTrash?: string;
  };
}

export interface DriveListResult {
  files: DriveFileItem[];
  nextPageToken?: string;
}

export interface GardenBackupPayload {
  app: string;
  version: number;
  exportedAt: string;
  farmName?: string;
  plants: Plant[];
}

export type DriveCategoryFilter = 'all' | 'folders' | 'backups' | 'images' | 'docs';

export class DriveApiError extends Error {
  status: number;
  isAuthError: boolean;

  constructor(message: string, status: number, isAuthError = false) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
    this.isAuthError = isAuthError;
  }
}

async function handleDriveResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `Google Drive request failed (${res.status})`;
    let reason = '';
    try {
      const errJson = await res.json();
      detail = errJson?.error?.message || detail;
      reason = errJson?.error?.errors?.[0]?.reason || '';
    } catch {
      // keep default detail
    }
    const isAuthError =
      res.status === 401 ||
      (res.status === 403 &&
        (reason === 'insufficientPermissions' ||
          detail.toLowerCase().includes('insufficient') ||
          detail.toLowerCase().includes('invalid credentials')));
    throw new DriveApiError(detail, res.status, isAuthError);
  }
  if (res.status === 204) {
    return {} as T;
  }
  return (await res.json()) as T;
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function getDriveAbout(accessToken: string): Promise<DriveAboutInfo> {
  const res = await fetch(
    'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress,photoLink),storageQuota(limit,usage,usageInDrive,usageInDriveTrash)',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  return handleDriveResponse<DriveAboutInfo>(res);
}

export async function listDriveFiles(
  accessToken: string,
  options: {
    folderId?: string | null;
    searchQuery?: string;
    categoryFilter?: DriveCategoryFilter;
    pageSize?: number;
    pageToken?: string;
  } = {}
): Promise<DriveListResult> {
  const {
    folderId = 'root',
    searchQuery = '',
    categoryFilter = 'all',
    pageSize = 40,
    pageToken,
  } = options;

  const clauses: string[] = ['trashed = false'];
  const trimmedSearch = searchQuery.trim();

  if (trimmedSearch) {
    clauses.push(`name contains '${escapeDriveQueryValue(trimmedSearch)}'`);
  } else if (folderId) {
    clauses.push(`'${escapeDriveQueryValue(folderId)}' in parents`);
  }

  if (categoryFilter === 'folders') {
    clauses.push(`mimeType = '${DRIVE_FOLDER_MIME}'`);
  } else if (categoryFilter === 'images') {
    clauses.push(`mimeType contains 'image/'`);
  } else if (categoryFilter === 'backups') {
    clauses.push(`(mimeType = 'application/json' or mimeType = 'text/csv' or name contains 'nongtro')`);
  } else if (categoryFilter === 'docs') {
    clauses.push(
      `(mimeType = 'application/vnd.google-apps.document' or mimeType = 'application/vnd.google-apps.spreadsheet' or mimeType = 'application/pdf' or mimeType contains 'text/')`
    );
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: String(pageSize),
    orderBy: 'folder,modifiedTime desc',
    fields:
      'nextPageToken,files(id,name,mimeType,size,modifiedTime,createdTime,webViewLink,thumbnailLink,iconLink,parents,starred,trashed,description)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  if (pageToken) {
    params.set('pageToken', pageToken);
  }

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return handleDriveResponse<DriveListResult>(res);
}

export async function findFolderByName(
  accessToken: string,
  folderName: string,
  parentId = 'root'
): Promise<DriveFileItem | null> {
  const q = `trashed = false and mimeType = '${DRIVE_FOLDER_MIME}' and name = '${escapeDriveQueryValue(
    folderName
  )}' and '${escapeDriveQueryValue(parentId)}' in parents`;
  const params = new URLSearchParams({
    q,
    pageSize: '1',
    fields: 'files(id,name,mimeType,webViewLink,parents)',
  });
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await handleDriveResponse<DriveListResult>(res);
  return data.files?.[0] || null;
}

export async function createDriveFolder(
  accessToken: string,
  folderName: string,
  parentId = 'root'
): Promise<DriveFileItem> {
  const metadata = {
    name: folderName.trim(),
    mimeType: DRIVE_FOLDER_MIME,
    parents: parentId ? [parentId] : undefined,
  };
  const res = await fetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,modifiedTime,webViewLink,parents',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(metadata),
    }
  );
  return handleDriveResponse<DriveFileItem>(res);
}

export async function ensureGardenDriveFolder(accessToken: string): Promise<DriveFileItem> {
  const folderName = 'Nông Trợ Xanh AI';
  const existing = await findFolderByName(accessToken, folderName, 'root');
  if (existing) return existing;
  return createDriveFolder(accessToken, folderName, 'root');
}

async function buildMultipartBody(
  metadata: Record<string, unknown>,
  data: Blob | string,
  mimeType: string
): Promise<{ body: Blob; boundary: string }> {
  const boundary = `nongtro_drive_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const metaPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}\r\n\r\n`;
  const closing = `\r\n--${boundary}--`;
  const contentPart = typeof data === 'string' ? new Blob([data], { type: mimeType }) : data;
  return {
    body: new Blob([metaPart, contentPart, closing]),
    boundary,
  };
}

export async function uploadFileToDrive(
  accessToken: string,
  input: {
    name: string;
    mimeType: string;
    data: Blob | string;
    parentId?: string | null;
    description?: string;
  }
): Promise<DriveFileItem> {
  const metadata: Record<string, unknown> = {
    name: input.name,
    mimeType: input.mimeType,
  };
  if (input.parentId) {
    metadata.parents = [input.parentId];
  }
  if (input.description) {
    metadata.description = input.description;
  }

  const { body, boundary } = await buildMultipartBody(metadata, input.data, input.mimeType);
  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink,parents,description',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  return handleDriveResponse<DriveFileItem>(res);
}

export async function updateDriveFileContent(
  accessToken: string,
  fileId: string,
  input: {
    data: Blob | string;
    mimeType: string;
    newName?: string;
    description?: string;
  }
): Promise<DriveFileItem> {
  const metadata: Record<string, unknown> = {};
  if (input.newName) metadata.name = input.newName;
  if (input.description) metadata.description = input.description;

  const { body, boundary } = await buildMultipartBody(metadata, input.data, input.mimeType);
  const res = await fetch(
    `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
      fileId
    )}?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink,parents,description`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  return handleDriveResponse<DriveFileItem>(res);
}

export async function renameDriveFile(
  accessToken: string,
  fileId: string,
  newName: string
): Promise<DriveFileItem> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      fileId
    )}?fields=id,name,mimeType,size,modifiedTime,webViewLink,parents`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: newName.trim() }),
    }
  );
  return handleDriveResponse<DriveFileItem>(res);
}

export async function downloadDriveFileContent(
  accessToken: string,
  file: Pick<DriveFileItem, 'id' | 'mimeType'>
): Promise<{ blob: Blob; resolvedMime: string }> {
  let url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`;
  let resolvedMime = file.mimeType || 'application/octet-stream';

  if (file.mimeType === 'application/vnd.google-apps.document') {
    resolvedMime = 'text/plain';
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      file.id
    )}/export?mimeType=${encodeURIComponent(resolvedMime)}`;
  } else if (file.mimeType === 'application/vnd.google-apps.spreadsheet') {
    resolvedMime = 'text/csv';
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      file.id
    )}/export?mimeType=${encodeURIComponent(resolvedMime)}`;
  } else if (file.mimeType === 'application/vnd.google-apps.presentation') {
    resolvedMime = 'text/plain';
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      file.id
    )}/export?mimeType=${encodeURIComponent(resolvedMime)}`;
  }

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    await handleDriveResponse<never>(res);
  }
  const blob = await res.blob();
  return { blob, resolvedMime };
}

export async function trashDriveFile(accessToken: string, fileId: string): Promise<DriveFileItem> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,trashed`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed: true }),
    }
  );
  return handleDriveResponse<DriveFileItem>(res);
}

export async function deleteDriveFilePermanently(accessToken: string, fileId: string): Promise<void> {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  await handleDriveResponse<Record<string, never>>(res);
}

export function buildGardenCareCsv(plants: Plant[]): string {
  const header = [
    'ID',
    'Name',
    'ScientificName',
    'Category',
    'HealthScore',
    'SoilMoisturePercent',
    'WateringFrequencyDays',
    'LastWatered',
    'LastFertilized',
    'Location',
    'Notes',
  ].join(',');

  const escapeCsv = (val: unknown) => {
    const str = String(val ?? '').replace(/"/g, '""');
    return `"${str}"`;
  };

  const rows = plants.map(p =>
    [
      escapeCsv(p.id),
      escapeCsv(p.name),
      escapeCsv(p.scientificName),
      escapeCsv(p.category),
      escapeCsv(p.healthScore),
      escapeCsv(p.soilMoisturePercent ?? 50),
      escapeCsv(p.wateringFrequencyDays),
      escapeCsv(p.lastWatered),
      escapeCsv(p.lastFertilized),
      escapeCsv(p.location || ''),
      escapeCsv(p.notes || ''),
    ].join(',')
  );

  return [header, ...rows].join('\n');
}

export function formatFileSize(bytesInput?: string | number): string {
  if (bytesInput === undefined || bytesInput === null || bytesInput === '') return '—';
  const bytes = typeof bytesInput === 'number' ? bytesInput : Number(bytesInput);
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}
