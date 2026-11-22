import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import {
  buildGardenCareCsv,
  createDriveFolder,
  deleteDriveFilePermanently,
  downloadDriveFileContent,
  DRIVE_FOLDER_MIME,
  DriveAboutInfo,
  DriveApiError,
  DriveCategoryFilter,
  DriveFileItem,
  ensureGardenDriveFolder,
  formatFileSize,
  GardenBackupPayload,
  getDriveAbout,
  listDriveFiles,
  renameDriveFile,
  trashDriveFile,
  updateDriveFileContent,
  uploadFileToDrive,
} from '../lib/googleDrive';
import { GoogleSignInButton } from './GoogleSignInButton';
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronRight,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileJson,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

interface FolderCrumb {
  id: string;
  name: string;
}

type ConfirmActionState =
  | {
      kind: 'backup_create';
      fileName: string;
      folderName: string;
      folderId?: string;
    }
  | {
      kind: 'backup_overwrite';
      targetFile: DriveFileItem;
    }
  | {
      kind: 'export_csv';
      fileName: string;
      folderName: string;
    }
  | {
      kind: 'rename';
      file: DriveFileItem;
      newName: string;
    }
  | {
      kind: 'delete';
      files: DriveFileItem[];
      mode: 'trash' | 'permanent';
    }
  | {
      kind: 'restore';
      fileName: string;
      payload: GardenBackupPayload;
    };

interface PreviewModalState {
  file: DriveFileItem;
  mime: string;
  textContent?: string;
  imageUrl?: string;
  backupPayload?: GardenBackupPayload | null;
}

export const GoogleDriveView: React.FC = () => {
  const { plants, addPlant, farmLocation, t, localeTag } = useApp();
  const {
    user,
    driveAccessToken,
    needsDriveAuth,
    isSigningIn,
    authError,
    connectGoogleDrive,
    clearDriveAccessToken,
  } = useFirebaseAuth();

  const [aboutInfo, setAboutInfo] = useState<DriveAboutInfo | null>(null);
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [isWorking, setIsWorking] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [folderStack, setFolderStack] = useState<FolderCrumb[]>([{ id: 'root', name: '' }]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [appliedSearch, setAppliedSearch] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<DriveCategoryFilter>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Modals
  const [showNewFolderModal, setShowNewFolderModal] = useState<boolean>(false);
  const [newFolderName, setNewFolderName] = useState<string>('');
  const [renameDraft, setRenameDraft] = useState<{ file: DriveFileItem; value: string } | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmActionState | null>(null);
  const [previewState, setPreviewState] = useState<PreviewModalState | null>(null);

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const currentFolder = folderStack[folderStack.length - 1];

  const handleApiFailure = useCallback(
    (err: unknown) => {
      if (err instanceof DriveApiError && err.isAuthError) {
        clearDriveAccessToken();
        setErrorMsg(err.message);
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Google Drive operation failed.');
    },
    [clearDriveAccessToken]
  );

  const loadDriveWorkspace = useCallback(
    async (token: string, folderId: string, query: string, filter: DriveCategoryFilter) => {
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const [aboutRes, filesRes] = await Promise.all([
          getDriveAbout(token).catch(() => null),
          listDriveFiles(token, {
            folderId,
            searchQuery: query,
            categoryFilter: filter,
            pageSize: 40,
          }),
        ]);
        if (aboutRes) setAboutInfo(aboutRes);
        setFiles(filesRes.files || []);
        setNextPageToken(filesRes.nextPageToken);
        setSelectedIds([]);
      } catch (err) {
        handleApiFailure(err);
      } finally {
        setIsLoading(false);
      }
    },
    [handleApiFailure]
  );

  useEffect(() => {
    if (!driveAccessToken) return;
    loadDriveWorkspace(driveAccessToken, currentFolder.id, appliedSearch, categoryFilter);
  }, [driveAccessToken, currentFolder.id, appliedSearch, categoryFilter, loadDriveWorkspace]);

  // Revoke object URL when preview closes or changes
  useEffect(() => {
    return () => {
      if (previewState?.imageUrl) {
        URL.revokeObjectURL(previewState.imageUrl);
      }
    };
  }, [previewState]);

  const handleLoadMore = async () => {
    if (!driveAccessToken || !nextPageToken || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const res = await listDriveFiles(driveAccessToken, {
        folderId: currentFolder.id,
        searchQuery: appliedSearch,
        categoryFilter,
        pageSize: 40,
        pageToken: nextPageToken,
      });
      setFiles(prev => [...prev, ...(res.files || [])]);
      setNextPageToken(res.nextPageToken);
    } catch (err) {
      handleApiFailure(err);
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleOpenFolder = (folder: DriveFileItem) => {
    setAppliedSearch('');
    setSearchQuery('');
    setFolderStack(prev => [...prev, { id: folder.id, name: folder.name }]);
  };

  const handleCrumbClick = (index: number) => {
    setAppliedSearch('');
    setSearchQuery('');
    setFolderStack(prev => prev.slice(0, index + 1));
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driveAccessToken || !newFolderName.trim()) return;
    setIsWorking(true);
    setErrorMsg(null);
    try {
      await createDriveFolder(driveAccessToken, newFolderName.trim(), currentFolder.id);
      setNewFolderName('');
      setShowNewFolderModal(false);
      await loadDriveWorkspace(driveAccessToken, currentFolder.id, appliedSearch, categoryFilter);
    } catch (err) {
      handleApiFailure(err);
    } finally {
      setIsWorking(false);
    }
  };

  const handleLocalFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !driveAccessToken) return;
    setIsWorking(true);
    setErrorMsg(null);
    try {
      await uploadFileToDrive(driveAccessToken, {
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        data: file,
        parentId: currentFolder.id,
        description: 'Uploaded from Nông Trợ Xanh AI',
      });
      setNoticeMsg(`${file.name}`);
      await loadDriveWorkspace(driveAccessToken, currentFolder.id, appliedSearch, categoryFilter);
    } catch (err) {
      handleApiFailure(err);
    } finally {
      setIsWorking(false);
    }
  };

  const handlePreviewOrDownload = async (file: DriveFileItem) => {
    if (!driveAccessToken) return;
    setIsWorking(true);
    setErrorMsg(null);
    try {
      const { blob, resolvedMime } = await downloadDriveFileContent(driveAccessToken, file);
      const isImage = resolvedMime.startsWith('image/');
      const isTextLike =
        resolvedMime.includes('json') ||
        resolvedMime.startsWith('text/') ||
        file.name.toLowerCase().endsWith('.json') ||
        file.name.toLowerCase().endsWith('.csv');

      if (isImage) {
        const objectUrl = URL.createObjectURL(blob);
        setPreviewState({ file, mime: resolvedMime, imageUrl: objectUrl });
      } else if (isTextLike) {
        const text = await blob.text();
        let parsedBackup: GardenBackupPayload | null = null;
        if (file.name.toLowerCase().endsWith('.json') || resolvedMime.includes('json')) {
          try {
            const parsed = JSON.parse(text);
            if (parsed && Array.isArray(parsed.plants)) {
              parsedBackup = parsed as GardenBackupPayload;
            }
          } catch {
            // not a garden backup JSON
          }
        }
        setPreviewState({
          file,
          mime: resolvedMime,
          textContent: text,
          backupPayload: parsedBackup,
        });
      } else {
        // Trigger safe browser download for binary files
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (err) {
      handleApiFailure(err);
    } finally {
      setIsWorking(false);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmState) return;
    setIsWorking(true);
    setErrorMsg(null);
    try {
      if (confirmState.kind === 'restore') {
        const existingNames = new Set(plants.map(p => p.name.trim().toLowerCase()));
        let importedCount = 0;
        confirmState.payload.plants.forEach(p => {
          if (!p?.name || existingNames.has(p.name.trim().toLowerCase())) return;
          addPlant({
            name: p.name,
            scientificName: p.scientificName || '',
            category: p.category || 'herb',
            imageUrl:
              p.imageUrl ||
              'https://images.unsplash.com/photo-1466692476868-aef1dfb1e735?auto=format&fit=crop&w=800&q=80',
            wateringFrequencyDays: p.wateringFrequencyDays || 2,
            lastWatered: p.lastWatered || new Date().toISOString(),
            lastFertilized: p.lastFertilized || new Date().toISOString(),
            healthScore: p.healthScore ?? 90,
            sunlight: p.sunlight || 'partial_sun',
            soilType: p.soilType || 'Loam',
            notes: p.notes || '',
            location: p.location || farmLocation.name,
            difficulty: p.difficulty || 'easy',
            soilMoisturePercent: p.soilMoisturePercent ?? 55,
            minMoistureThreshold: p.minMoistureThreshold ?? 40,
            maxMoistureThreshold: p.maxMoistureThreshold ?? 75,
            recommendedWaterAmount: p.recommendedWaterAmount,
            growthHistory: Array.isArray(p.growthHistory) ? p.growthHistory : [],
          });
          importedCount += 1;
        });
        setNoticeMsg(`${confirmState.fileName}: +${importedCount}`);
        setConfirmState(null);
        setPreviewState(null);
        return;
      }

      if (!driveAccessToken) return;

      if (confirmState.kind === 'backup_create') {
        const targetFolder = await ensureGardenDriveFolder(driveAccessToken);
        const payload: GardenBackupPayload = {
          app: 'Nông Trợ Xanh AI',
          version: 1,
          exportedAt: new Date().toISOString(),
          farmName: farmLocation.name,
          plants,
        };
        await uploadFileToDrive(driveAccessToken, {
          name: confirmState.fileName,
          mimeType: 'application/json',
          data: JSON.stringify(payload, null, 2),
          parentId: targetFolder.id,
          description: `Garden backup (${plants.length} plants)`,
        });
        setNoticeMsg(confirmState.fileName);
      } else if (confirmState.kind === 'backup_overwrite') {
        const payload: GardenBackupPayload = {
          app: 'Nông Trợ Xanh AI',
          version: 1,
          exportedAt: new Date().toISOString(),
          farmName: farmLocation.name,
          plants,
        };
        await updateDriveFileContent(driveAccessToken, confirmState.targetFile.id, {
          data: JSON.stringify(payload, null, 2),
          mimeType: 'application/json',
          description: `Updated garden backup (${plants.length} plants)`,
        });
        setNoticeMsg(confirmState.targetFile.name);
      } else if (confirmState.kind === 'export_csv') {
        const targetFolder = await ensureGardenDriveFolder(driveAccessToken);
        const csvData = buildGardenCareCsv(plants);
        await uploadFileToDrive(driveAccessToken, {
          name: confirmState.fileName,
          mimeType: 'text/csv',
          data: csvData,
          parentId: targetFolder.id,
          description: `Care schedule export (${plants.length} plants)`,
        });
        setNoticeMsg(confirmState.fileName);
      } else if (confirmState.kind === 'rename') {
        await renameDriveFile(driveAccessToken, confirmState.file.id, confirmState.newName);
        setRenameDraft(null);
        setNoticeMsg(confirmState.newName);
      } else if (confirmState.kind === 'delete') {
        for (const item of confirmState.files) {
          if (confirmState.mode === 'permanent') {
            await deleteDriveFilePermanently(driveAccessToken, item.id);
          } else {
            await trashDriveFile(driveAccessToken, item.id);
          }
        }
        setSelectedIds([]);
      }

      setConfirmState(null);
      await loadDriveWorkspace(driveAccessToken, currentFolder.id, appliedSearch, categoryFilter);
    } catch (err) {
      handleApiFailure(err);
    } finally {
      setIsWorking(false);
    }
  };

  const quotaMetrics = useMemo(() => {
    const used = Number(aboutInfo?.storageQuota?.usage || 0);
    const limit = Number(aboutInfo?.storageQuota?.limit || 0);
    const percent = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
    return { used, limit, percent };
  }, [aboutInfo]);

  const selectedFiles = useMemo(
    () => files.filter(f => selectedIds.includes(f.id)),
    [files, selectedIds]
  );

  const toggleSelectFile = (fileId: string) => {
    setSelectedIds(prev =>
      prev.includes(fileId) ? prev.filter(id => id !== fileId) : [...prev, fileId]
    );
  };

  const renderFileIcon = (file: DriveFileItem) => {
    if (file.mimeType === DRIVE_FOLDER_MIME) {
      return <Folder className="w-5 h-5 text-amber-500 shrink-0" />;
    }
    if (file.mimeType.startsWith('image/')) {
      return <ImageIcon className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    }
    if (file.mimeType === 'application/json' || file.name.toLowerCase().endsWith('.json')) {
      return <FileJson className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />;
    }
    if (
      file.mimeType === 'text/csv' ||
      file.mimeType === 'application/vnd.google-apps.spreadsheet' ||
      file.name.toLowerCase().endsWith('.csv')
    ) {
      return <FileSpreadsheet className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />;
    }
    return <FileText className="w-5 h-5 text-zinc-500 dark:text-zinc-400 shrink-0" />;
  };

  if (needsDriveAuth) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 sm:p-10 text-center space-y-5">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center mx-auto">
            <HardDrive className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
          </div>

          <div className="space-y-2 max-w-lg mx-auto">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              {t('driveConnectTitle')}
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              {t('driveConnectDesc')}
            </p>
          </div>

          {(errorMsg || authError) && (
            <div className="max-w-md mx-auto p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg || authError}
            </div>
          )}

          <div className="pt-1 flex flex-col items-center gap-3">
            <GoogleSignInButton
              onClick={() => connectGoogleDrive(Boolean(user))}
              disabled={isSigningIn}
              label={user ? t('driveReconnectBtn') : t('driveSignInBtn')}
            />
            {user?.email && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{user.email}</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      {/* Header & Workspace Toolbar */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <HardDrive className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                  {t('driveTitle')}
                </h1>
                <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                  {t('driveSubtitle')}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setConfirmState({
                  kind: 'backup_create',
                  fileName: `nongtro-garden-backup-${new Date().toISOString().split('T')[0]}.json`,
                  folderName: 'Nông Trợ Xanh AI',
                })
              }
              disabled={isWorking}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{t('driveBackupGardenBtn')}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setConfirmState({
                  kind: 'export_csv',
                  fileName: `nongtro-care-schedule-${new Date().toISOString().split('T')[0]}.csv`,
                  folderName: 'Nông Trợ Xanh AI',
                })
              }
              disabled={isWorking}
              className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>{t('driveExportCsvBtn')}</span>
            </button>

            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              disabled={isWorking}
              className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
              <span>{t('driveUploadBtn')}</span>
            </button>
            <input
              ref={uploadInputRef}
              type="file"
              onChange={handleLocalFileSelected}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => setShowNewFolderModal(true)}
              disabled={isWorking}
              className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <FolderPlus className="w-4 h-4 text-amber-500" />
              <span>{t('driveNewFolderBtn')}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                driveAccessToken &&
                loadDriveWorkspace(driveAccessToken, currentFolder.id, appliedSearch, categoryFilter)
              }
              disabled={isLoading || isWorking}
              className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
              title={t('driveRefreshBtn')}
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Account & Storage Quota Bar */}
        <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="text-zinc-600 dark:text-zinc-400 flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">
              {aboutInfo?.user?.emailAddress || user?.email || 'Google Drive'}
            </span>
            {quotaMetrics.limit > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {t('driveStorageUsed')}: {formatFileSize(quotaMetrics.used)} /{' '}
                  {formatFileSize(quotaMetrics.limit)} ({quotaMetrics.percent}%)
                </span>
              </>
            )}
          </div>

          {quotaMetrics.limit > 0 && (
            <div className="w-full sm:w-56 h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all"
                style={{ width: `${quotaMetrics.percent}%` }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Notices & Errors */}
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-500 hover:text-rose-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {noticeMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-3">
          <span>{noticeMsg}</span>
          <button
            type="button"
            onClick={() => setNoticeMsg(null)}
            className="text-emerald-600 hover:text-emerald-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search, Breadcrumbs, Filters */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Breadcrumbs */}
          <div className="flex items-center gap-1 overflow-x-auto text-xs font-semibold">
            {folderStack.map((crumb, idx) => (
              <React.Fragment key={`${crumb.id}-${idx}`}>
                {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />}
                <button
                  type="button"
                  onClick={() => handleCrumbClick(idx)}
                  className={`px-2 py-1 rounded-lg whitespace-nowrap cursor-pointer transition-colors ${
                    idx === folderStack.length - 1 && !appliedSearch
                      ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 font-bold'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {idx === 0 ? t('driveRootFolder') : crumb.name}
                </button>
              </React.Fragment>
            ))}
          </div>

          {/* Search form */}
          <form
            onSubmit={e => {
              e.preventDefault();
              setAppliedSearch(searchQuery.trim());
            }}
            className="flex items-center gap-2 w-full md:w-80"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder={t('driveSearchPlaceholder')}
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs text-zinc-900 dark:text-zinc-100"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setAppliedSearch('');
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Category Filter Tabs & Bulk Selection Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: t('driveFilterAll') },
                { id: 'folders', label: t('driveFilterFolders') },
                { id: 'backups', label: t('driveFilterBackups') },
                { id: 'images', label: t('driveFilterPhotos') },
                { id: 'docs', label: t('driveFilterDocs') },
              ] as { id: DriveCategoryFilter; label: string }[]
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  categoryFilter === tab.id
                    ? 'bg-emerald-600 text-white'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {selectedFiles.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums">
                {t('driveSelectedCount', { count: selectedFiles.length })}
              </span>
              <button
                type="button"
                onClick={() =>
                  setConfirmState({
                    kind: 'delete',
                    files: selectedFiles,
                    mode: 'trash',
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('driveTrashSelectedBtn')}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* File List */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden">
        {isLoading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs text-zinc-500">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
            <span>{t('driveRefreshBtn')}...</span>
          </div>
        ) : files.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <HardDrive className="w-8 h-8 text-zinc-300 dark:text-zinc-700 mx-auto" />
            <h3 className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
              {t('driveEmptyTitle')}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
              {t('driveEmptyDesc')}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {files.map(file => {
              const isFolder = file.mimeType === DRIVE_FOLDER_MIME;
              const isBackupJson =
                !isFolder &&
                (file.name.toLowerCase().includes('nongtro') ||
                  file.name.toLowerCase().endsWith('.json'));
              const isSelected = selectedIds.includes(file.id);

              return (
                <div
                  key={file.id}
                  className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    isSelected
                      ? 'bg-emerald-50/60 dark:bg-emerald-950/30'
                      : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectFile(file.id)}
                      aria-label={file.name}
                      className="w-4 h-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                    />
                    {renderFileIcon(file)}
                    <div className="min-w-0 flex-1">
                      {isFolder ? (
                        <button
                          type="button"
                          onClick={() => handleOpenFolder(file)}
                          className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 hover:text-emerald-700 dark:hover:text-emerald-400 truncate block text-left cursor-pointer"
                        >
                          {file.name}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handlePreviewOrDownload(file)}
                          className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 hover:text-emerald-700 dark:hover:text-emerald-400 truncate block text-left cursor-pointer"
                        >
                          {file.name}
                        </button>
                      )}
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-2 tabular-nums">
                        <span>{isFolder ? t('driveFilterFolders') : formatFileSize(file.size)}</span>
                        {file.modifiedTime && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {new Date(file.modifiedTime).toLocaleDateString(localeTag, {
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric',
                              })}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Row Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 pl-7 sm:pl-0 shrink-0">
                    {!isFolder && (
                      <button
                        type="button"
                        onClick={() => handlePreviewOrDownload(file)}
                        disabled={isWorking}
                        className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 cursor-pointer"
                        title={t('drivePreviewBtn')}
                      >
                        {file.mimeType.startsWith('image/') ||
                        file.mimeType.includes('json') ||
                        file.mimeType.startsWith('text/') ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        <span className="hidden md:inline">{t('drivePreviewBtn')}</span>
                      </button>
                    )}

                    {isBackupJson && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            kind: 'backup_overwrite',
                            targetFile: file,
                          })
                        }
                        disabled={isWorking}
                        className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex items-center gap-1 cursor-pointer"
                        title={t('driveOverwriteBtn')}
                      >
                        <ArrowUpDown className="w-3.5 h-3.5" />
                        <span className="hidden lg:inline">{t('driveOverwriteBtn')}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setRenameDraft({ file, value: file.name })}
                      disabled={isWorking}
                      className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                      title={t('driveRenameBtn')}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    {file.webViewLink && (
                      <a
                        href={file.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        title={t('driveOpenExternalBtn')}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          kind: 'delete',
                          files: [file],
                          mode: 'trash',
                        })
                      }
                      disabled={isWorking}
                      className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      title={t('driveDeleteBtn')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {nextPageToken && (
          <div className="p-3 border-t border-zinc-100 dark:border-zinc-800 text-center">
            <button
              type="button"
              onClick={handleLoadMore}
              disabled={isLoadingMore}
              className="px-4 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer disabled:opacity-50"
            >
              {isLoadingMore ? (
                <Loader2 className="w-4 h-4 animate-spin inline" />
              ) : (
                t('driveRefreshBtn')
              )}
            </button>
          </div>
        )}
      </div>

      {/* NEW FOLDER MODAL */}
      {showNewFolderModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateFolder}
            className="bg-white dark:bg-zinc-900 rounded-2xl p-6 max-w-sm w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {t('driveNewFolderBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setShowNewFolderModal(false)}
                className="text-zinc-400 hover:text-zinc-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              autoFocus
              value={newFolderName}
              onChange={e => setNewFolderName(e.target.value)}
              placeholder="Nông Trợ Xanh AI"
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewFolderModal(false)}
                className="px-3.5 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                {t('driveCancelBtn')}
              </button>
              <button
                type="submit"
                disabled={isWorking || !newFolderName.trim()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {t('driveConfirmActionBtn')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* RENAME INPUT MODAL -> LEADS TO EXPLICIT CONFIRMATION */}
      {renameDraft && !confirmState && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={e => {
              e.preventDefault();
              const nextName = renameDraft.value.trim();
              if (!nextName || nextName === renameDraft.file.name) return;
              setConfirmState({
                kind: 'rename',
                file: renameDraft.file,
                newName: nextName,
              });
            }}
            className="bg-white dark:bg-zinc-900 rounded-2xl p-6 max-w-sm w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {t('driveRenameBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setRenameDraft(null)}
                className="text-zinc-400 hover:text-zinc-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              autoFocus
              value={renameDraft.value}
              onChange={e => setRenameDraft({ ...renameDraft, value: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameDraft(null)}
                className="px-3.5 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                {t('driveCancelBtn')}
              </button>
              <button
                type="submit"
                disabled={!renameDraft.value.trim() || renameDraft.value.trim() === renameDraft.file.name}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {t('driveRenameBtn')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* FILE PREVIEW MODAL */}
      {previewState && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl max-w-2xl w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-5 py-3.5 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                  {previewState.file.name}
                </h3>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {previewState.mime} · {formatFileSize(previewState.file.size)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewState(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              {previewState.imageUrl && (
                <img
                  src={previewState.imageUrl}
                  alt={previewState.file.name}
                  className="max-h-[55vh] mx-auto rounded-xl object-contain border border-zinc-200 dark:border-zinc-800"
                />
              )}

              {previewState.textContent !== undefined && (
                <pre className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-800 dark:text-zinc-200 overflow-x-auto max-h-[50vh] whitespace-pre-wrap break-words">
                  {previewState.textContent.slice(0, 12000)}
                </pre>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 bg-zinc-50 dark:bg-zinc-900">
              <div>
                {previewState.backupPayload && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({
                        kind: 'restore',
                        fileName: previewState.file.name,
                        payload: previewState.backupPayload!,
                      })
                    }
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{t('driveRestoreBtn')}</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewState(null)}
                className="px-4 py-2 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-xs font-bold text-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                {t('close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MANDATORY EXPLICIT USER CONFIRMATION MODAL FOR ALL MUTATING / DESTRUCTIVE DRIVE ACTIONS */}
      {confirmState && (
        <div className="fixed inset-0 z-[60] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-6 max-w-md w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  confirmState.kind === 'delete'
                    ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                    : 'bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>

              <div className="space-y-1.5 flex-1 min-w-0">
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  {confirmState.kind === 'delete' &&
                    t('driveConfirmDeleteTitle', { count: confirmState.files.length })}
                  {confirmState.kind === 'rename' && t('driveConfirmRenameTitle')}
                  {(confirmState.kind === 'backup_create' ||
                    confirmState.kind === 'backup_overwrite' ||
                    confirmState.kind === 'export_csv') &&
                    t('driveConfirmBackupTitle')}
                  {confirmState.kind === 'restore' && t('driveConfirmRestoreTitle')}
                </h3>

                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  {confirmState.kind === 'backup_create' &&
                    t('driveConfirmBackupDesc', {
                      name: confirmState.fileName,
                      folder: confirmState.folderName,
                      count: plants.length,
                    })}
                  {confirmState.kind === 'export_csv' &&
                    t('driveConfirmBackupDesc', {
                      name: confirmState.fileName,
                      folder: confirmState.folderName,
                      count: plants.length,
                    })}
                  {confirmState.kind === 'backup_overwrite' &&
                    t('driveConfirmOverwriteDesc', {
                      name: confirmState.targetFile.name,
                      count: plants.length,
                    })}
                  {confirmState.kind === 'rename' &&
                    t('driveConfirmRenameDesc', {
                      oldName: confirmState.file.name,
                      newName: confirmState.newName,
                    })}
                  {confirmState.kind === 'delete' && t('driveConfirmDeleteDesc')}
                  {confirmState.kind === 'restore' &&
                    t('driveConfirmRestoreDesc', {
                      name: confirmState.fileName,
                      count: confirmState.payload.plants.length,
                    })}
                </p>
              </div>
            </div>

            {confirmState.kind === 'delete' && (
              <div className="space-y-3">
                <ul className="max-h-32 overflow-y-auto rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700 p-2.5 space-y-1 text-xs text-zinc-800 dark:text-zinc-200">
                  {confirmState.files.map(item => (
                    <li key={item.id} className="truncate font-medium">
                      • {item.name}
                    </li>
                  ))}
                </ul>

                <div className="space-y-2 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer text-zinc-700 dark:text-zinc-300">
                    <input
                      type="radio"
                      name="driveDeleteMode"
                      checked={confirmState.mode === 'trash'}
                      onChange={() =>
                        setConfirmState({ ...confirmState, mode: 'trash' })
                      }
                      className="accent-emerald-600"
                    />
                    <span>{t('driveTrashRadio')}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-rose-700 dark:text-rose-400">
                    <input
                      type="radio"
                      name="driveDeleteMode"
                      checked={confirmState.mode === 'permanent'}
                      onChange={() =>
                        setConfirmState({ ...confirmState, mode: 'permanent' })
                      }
                      className="accent-rose-600"
                    />
                    <span>{t('drivePermanentRadio')}</span>
                  </label>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                disabled={isWorking}
                className="px-4 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
              >
                {t('driveCancelBtn')}
              </button>
              <button
                type="button"
                onClick={executeConfirmedAction}
                disabled={isWorking}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  confirmState.kind === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {isWorking && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{t('driveConfirmActionBtn')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
