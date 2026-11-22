import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import {
  appendTextToGoogleDoc,
  buildGardenHandbookContent,
  createGoogleDoc,
  deleteGoogleDocPermanently,
  DocsApiError,
  getGoogleDoc,
  GoogleDocContent,
  GoogleDocSummary,
  listGoogleDocs,
  replaceGoogleDocContent,
  trashGoogleDoc,
} from '../lib/googleDocs';
import { GoogleSignInButton } from './GoogleSignInButton';
import {
  AlertTriangle,
  BookOpenCheck,
  Edit3,
  ExternalLink,
  FilePlus2,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';

type DocsConfirmState =
  | {
      kind: 'create';
      title: string;
      body: string;
    }
  | {
      kind: 'append';
      documentId: string;
      title: string;
      appendText: string;
    }
  | {
      kind: 'update';
      documentId: string;
      title: string;
      newBody: string;
    }
  | {
      kind: 'delete';
      doc: GoogleDocSummary;
      mode: 'trash' | 'permanent';
    };

export const GoogleDocsView: React.FC = () => {
  const { plants, weatherAlerts, farmLocation, t, localeTag } = useApp();
  const {
    user,
    driveAccessToken: workspaceToken,
    needsDriveAuth: needsWorkspaceAuth,
    isSigningIn,
    authError,
    connectGoogleDrive: connectGoogleWorkspace,
    clearDriveAccessToken: clearWorkspaceToken,
  } = useFirebaseAuth();

  const [docs, setDocs] = useState<GoogleDocSummary[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [activeDoc, setActiveDoc] = useState<GoogleDocContent | null>(null);
  const [activeDocLink, setActiveDocLink] = useState<string | undefined>(undefined);

  const [searchInput, setSearchInput] = useState<string>('');
  const [appliedSearch, setAppliedSearch] = useState<string>('');
  const [isLoadingList, setIsLoadingList] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [isLoadingDoc, setIsLoadingDoc] = useState<boolean>(false);
  const [isWorking, setIsWorking] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Editor & Composer modal state
  const [isEditingDoc, setIsEditingDoc] = useState<boolean>(false);
  const [editDraftBody, setEditDraftBody] = useState<string>('');
  const [showNewDocModal, setShowNewDocModal] = useState<boolean>(false);
  const [newDocTitle, setNewDocTitle] = useState<string>('');
  const [newDocBody, setNewDocBody] = useState<string>('');

  // Mandatory explicit confirmation state
  const [confirmState, setConfirmState] = useState<DocsConfirmState | null>(null);

  const handleApiFailure = useCallback(
    (err: unknown) => {
      if (err instanceof DocsApiError && err.isAuthError) {
        clearWorkspaceToken();
        setErrorMsg(err.message);
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Google Docs operation failed.');
    },
    [clearWorkspaceToken]
  );

  const loadDocsList = useCallback(
    async (token: string, query: string) => {
      setIsLoadingList(true);
      setErrorMsg(null);
      try {
        const res = await listGoogleDocs(token, { searchQuery: query, pageSize: 30 });
        setDocs(res.docs);
        setNextPageToken(res.nextPageToken);
      } catch (err) {
        handleApiFailure(err);
      } finally {
        setIsLoadingList(false);
      }
    },
    [handleApiFailure]
  );

  useEffect(() => {
    if (!workspaceToken) return;
    loadDocsList(workspaceToken, appliedSearch);
  }, [workspaceToken, appliedSearch, loadDocsList]);

  const handleSelectDoc = async (docSummary: GoogleDocSummary) => {
    if (!workspaceToken) return;
    setIsLoadingDoc(true);
    setIsEditingDoc(false);
    setErrorMsg(null);
    try {
      const content = await getGoogleDoc(workspaceToken, docSummary.id);
      setActiveDoc(content);
      setActiveDocLink(docSummary.webViewLink);
      setEditDraftBody(content.plainText);
    } catch (err) {
      handleApiFailure(err);
    } finally {
      setIsLoadingDoc(false);
    }
  };

  const handleLoadMore = async () => {
    if (!workspaceToken || !nextPageToken || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const res = await listGoogleDocs(workspaceToken, {
        searchQuery: appliedSearch,
        pageSize: 30,
        pageToken: nextPageToken,
      });
      setDocs(prev => [...prev, ...res.docs]);
      setNextPageToken(res.nextPageToken);
    } catch (err) {
      handleApiFailure(err);
    } finally {
      setIsLoadingMore(false);
    }
  };

  const openBlankNewDoc = () => {
    setNewDocTitle('');
    setNewDocBody('');
    setShowNewDocModal(true);
  };

  const openHandbookModal = () => {
    const handbook = buildGardenHandbookContent(plants, weatherAlerts, farmLocation.name);
    setNewDocTitle(handbook.title);
    setNewDocBody(handbook.body);
    setShowNewDocModal(true);
  };

  const executeConfirmedAction = async () => {
    if (!confirmState || !workspaceToken) return;
    setIsWorking(true);
    setErrorMsg(null);
    try {
      if (confirmState.kind === 'create') {
        const created = await createGoogleDoc(workspaceToken, confirmState.title, confirmState.body);
        setShowNewDocModal(false);
        setActiveDoc(created);
        setActiveDocLink(`https://docs.google.com/document/d/${created.documentId}/edit`);
        setEditDraftBody(created.plainText);
        setIsEditingDoc(false);
        setNoticeMsg(created.title);
      } else if (confirmState.kind === 'append') {
        const updated = await appendTextToGoogleDoc(
          workspaceToken,
          confirmState.documentId,
          confirmState.appendText
        );
        setActiveDoc(updated);
        setEditDraftBody(updated.plainText);
        setNoticeMsg(updated.title);
      } else if (confirmState.kind === 'update') {
        const updated = await replaceGoogleDocContent(
          workspaceToken,
          confirmState.documentId,
          confirmState.newBody
        );
        setActiveDoc(updated);
        setEditDraftBody(updated.plainText);
        setIsEditingDoc(false);
        setNoticeMsg(updated.title);
      } else if (confirmState.kind === 'delete') {
        if (confirmState.mode === 'permanent') {
          await deleteGoogleDocPermanently(workspaceToken, confirmState.doc.id);
        } else {
          await trashGoogleDoc(workspaceToken, confirmState.doc.id);
        }
        if (activeDoc?.documentId === confirmState.doc.id) {
          setActiveDoc(null);
          setActiveDocLink(undefined);
          setIsEditingDoc(false);
        }
      }

      setConfirmState(null);
      await loadDocsList(workspaceToken, appliedSearch);
    } catch (err) {
      handleApiFailure(err);
    } finally {
      setIsWorking(false);
    }
  };

  const docStats = useMemo(() => {
    const text = isEditingDoc ? editDraftBody : activeDoc?.plainText || '';
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    return { words, chars: text.length };
  }, [activeDoc, isEditingDoc, editDraftBody]);

  if (needsWorkspaceAuth) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 sm:p-10 text-center space-y-5">
          <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 flex items-center justify-center mx-auto">
            <FileText className="w-6 h-6 text-blue-600 dark:text-blue-400" />
          </div>

          <div className="space-y-2 max-w-lg mx-auto">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              {t('docsConnectTitle')}
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              {t('docsConnectDesc')}
            </p>
          </div>

          {(errorMsg || authError) && (
            <div className="max-w-md mx-auto p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg || authError}
            </div>
          )}

          <div className="pt-1 flex flex-col items-center gap-3">
            <GoogleSignInButton
              onClick={() => connectGoogleWorkspace(Boolean(user))}
              disabled={isSigningIn}
              label={user ? t('docsReconnectBtn') : t('driveSignInBtn')}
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
      {/* Header & Quick Actions */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                {t('docsTitle')}
              </h1>
              <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                {t('docsSubtitle')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openHandbookModal}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <BookOpenCheck className="w-4 h-4" />
              <span>{t('docsHandbookBtn')}</span>
            </button>

            <button
              type="button"
              onClick={openBlankNewDoc}
              className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>{t('docsNewDocBtn')}</span>
            </button>

            <button
              type="button"
              onClick={() => workspaceToken && loadDocsList(workspaceToken, appliedSearch)}
              disabled={isLoadingList || isWorking}
              className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
              title={t('driveRefreshBtn')}
            >
              <RefreshCw className={`w-4 h-4 ${isLoadingList ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Search Input */}
        <form
          onSubmit={e => {
            e.preventDefault();
            setAppliedSearch(searchInput.trim());
          }}
          className="pt-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center gap-2"
        >
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              placeholder={t('docsSearchPlaceholder')}
              className="w-full pl-9 pr-8 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs text-zinc-900 dark:text-zinc-100"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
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

      {/* Split Document List & Document Viewer/Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Google Docs List */}
        <div className="lg:col-span-4 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col">
          {isLoadingList ? (
            <div className="p-10 flex items-center justify-center gap-2 text-xs text-zinc-500">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
              <span>{t('driveRefreshBtn')}...</span>
            </div>
          ) : docs.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <FileText className="w-8 h-8 text-zinc-300 dark:text-zinc-700 mx-auto" />
              <h3 className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
                {t('docsEmptyTitle')}
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{t('docsEmptyDesc')}</p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-[620px] overflow-y-auto">
              {docs.map(docItem => {
                const isActive = activeDoc?.documentId === docItem.id;
                return (
                  <div
                    key={docItem.id}
                    className={`p-3.5 flex items-center justify-between gap-2 transition-colors ${
                      isActive
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectDoc(docItem)}
                      className="flex items-start gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {docItem.name}
                        </div>
                        {docItem.modifiedTime && (
                          <div className="text-[11px] text-zinc-400 tabular-nums mt-0.5">
                            {new Date(docItem.modifiedTime).toLocaleDateString(localeTag, {
                              year: 'numeric',
                              month: 'short',
                              day: 'numeric',
                            })}
                          </div>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {docItem.webViewLink && (
                        <a
                          href={docItem.webViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          title={t('docsOpenDocsBtn')}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            kind: 'delete',
                            doc: docItem,
                            mode: 'trash',
                          })
                        }
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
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
                className="px-4 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer disabled:opacity-50"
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

        {/* Right: Document Reader / Editor */}
        <div className="lg:col-span-8 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 min-h-[420px] flex flex-col">
          {isLoadingDoc ? (
            <div className="flex-1 flex items-center justify-center gap-2 text-xs text-zinc-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              <span>{t('driveRefreshBtn')}...</span>
            </div>
          ) : !activeDoc ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center space-y-2 py-12">
              <FileText className="w-8 h-8 text-zinc-300 dark:text-zinc-700" />
              <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs">
                {t('docsSelectPrompt')}
              </p>
            </div>
          ) : (
            <div className="space-y-4 flex-1 flex flex-col">
              {/* Document Toolbar */}
              <div className="pb-3 border-b border-zinc-100 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-50 truncate">
                    {activeDoc.title}
                  </h2>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {t('docsWordCount', { words: docStats.words, chars: docStats.chars })}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {!isEditingDoc ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEditDraftBody(activeDoc.plainText);
                          setIsEditingDoc(true);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{t('docsEditBtn')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const snapshot = buildGardenHandbookContent(
                            plants,
                            weatherAlerts,
                            farmLocation.name
                          );
                          setConfirmState({
                            kind: 'append',
                            documentId: activeDoc.documentId,
                            title: activeDoc.title,
                            appendText: snapshot.body,
                          });
                        }}
                        className="px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t('docsAppendSnapshotBtn')}</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setIsEditingDoc(false)}
                        className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer"
                      >
                        {t('driveCancelBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            kind: 'update',
                            documentId: activeDoc.documentId,
                            title: activeDoc.title,
                            newBody: editDraftBody,
                          })
                        }
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{t('docsSaveChangesBtn')}</span>
                      </button>
                    </>
                  )}

                  {activeDocLink && (
                    <a
                      href={activeDocLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      title={t('docsOpenDocsBtn')}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>

              {/* Document Body Viewer / Editor */}
              {isEditingDoc ? (
                <textarea
                  value={editDraftBody}
                  onChange={e => setEditDraftBody(e.target.value)}
                  rows={16}
                  className="w-full flex-1 p-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs sm:text-sm font-mono text-zinc-900 dark:text-zinc-100 leading-relaxed resize-y"
                />
              ) : (
                <div className="flex-1 overflow-y-auto max-h-[500px] p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
                  {activeDoc.paragraphs.length === 0 || !activeDoc.plainText.trim() ? (
                    <p className="text-xs text-zinc-400 italic">(Empty document)</p>
                  ) : (
                    activeDoc.paragraphs.map((para, idx) => {
                      if (!para.text) {
                        return <div key={idx} className="h-2" />;
                      }
                      if (para.styleType === 'TITLE' || para.styleType === 'HEADING_1') {
                        return (
                          <h3
                            key={idx}
                            className="text-base font-bold text-zinc-900 dark:text-zinc-50 pt-1"
                          >
                            {para.text}
                          </h3>
                        );
                      }
                      if (para.styleType === 'HEADING_2' || para.styleType === 'HEADING_3') {
                        return (
                          <h4
                            key={idx}
                            className="text-sm font-bold text-zinc-800 dark:text-zinc-200 pt-1"
                          >
                            {para.text}
                          </h4>
                        );
                      }
                      return (
                        <p
                          key={idx}
                          className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap"
                        >
                          {para.text}
                        </p>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* NEW DOCUMENT / GARDEN HANDBOOK COMPOSER MODAL */}
      {showNewDocModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl max-w-lg w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {t('docsNewDocBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setShowNewDocModal(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  {t('docsDocTitleLabel')}
                </label>
                <input
                  type="text"
                  required
                  value={newDocTitle}
                  onChange={e => setNewDocTitle(e.target.value)}
                  placeholder="Garden Care Notes"
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  {t('docsDocBodyLabel')}
                </label>
                <textarea
                  rows={9}
                  value={newDocBody}
                  onChange={e => setNewDocBody(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 resize-y"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-zinc-100 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewDocModal(false)}
                className="px-3.5 py-2 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                {t('driveCancelBtn')}
              </button>
              <button
                type="button"
                disabled={!newDocTitle.trim()}
                onClick={() =>
                  setConfirmState({
                    kind: 'create',
                    title: newDocTitle.trim(),
                    body: newDocBody,
                  })
                }
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>{t('docsNewDocBtn')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MANDATORY EXPLICIT CONFIRMATION MODAL FOR CREATE / APPEND / UPDATE / DELETE */}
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
                  {confirmState.kind === 'create' && t('docsConfirmCreateTitle')}
                  {confirmState.kind === 'append' && t('docsConfirmAppendTitle')}
                  {confirmState.kind === 'update' && t('docsConfirmUpdateTitle')}
                  {confirmState.kind === 'delete' &&
                    t('docsConfirmDeleteTitle', { title: confirmState.doc.name })}
                </h3>

                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  {confirmState.kind === 'create' &&
                    t('docsConfirmCreateDesc', { title: confirmState.title })}
                  {confirmState.kind === 'append' &&
                    t('docsConfirmAppendDesc', { title: confirmState.title })}
                  {confirmState.kind === 'update' &&
                    t('docsConfirmUpdateDesc', { title: confirmState.title })}
                  {confirmState.kind === 'delete' && t('docsConfirmDeleteDesc')}
                </p>
              </div>
            </div>

            {confirmState.kind === 'delete' && (
              <div className="space-y-2 text-xs pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-zinc-700 dark:text-zinc-300">
                  <input
                    type="radio"
                    name="docsDeleteMode"
                    checked={confirmState.mode === 'trash'}
                    onChange={() => setConfirmState({ ...confirmState, mode: 'trash' })}
                    className="accent-emerald-600"
                  />
                  <span>{t('driveTrashRadio')}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-rose-700 dark:text-rose-400">
                  <input
                    type="radio"
                    name="docsDeleteMode"
                    checked={confirmState.mode === 'permanent'}
                    onChange={() => setConfirmState({ ...confirmState, mode: 'permanent' })}
                    className="accent-rose-600"
                  />
                  <span>{t('drivePermanentRadio')}</span>
                </label>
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
