import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import {
  buildGardenDigestEmail,
  createGmailDraft,
  deleteGmailMessagePermanently,
  getGmailMessageDetail,
  getGmailProfile,
  GmailApiError,
  GmailMailboxTab,
  GmailMessageDetail,
  GmailMessageSummary,
  GmailProfile,
  listGmailMessages,
  sendGmailMessage,
  trashGmailMessage,
} from '../lib/gmail';
import { GoogleSignInButton } from './GoogleSignInButton';
import {
  AlertTriangle,
  FileEdit,
  Inbox,
  Loader2,
  Mail,
  PenSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  Sprout,
  Star,
  Trash2,
  X,
} from 'lucide-react';

type GmailConfirmState =
  | {
      kind: 'send';
      to: string;
      subject: string;
      body: string;
      threadId?: string;
    }
  | {
      kind: 'draft';
      to: string;
      subject: string;
      body: string;
    }
  | {
      kind: 'delete';
      messages: GmailMessageSummary[];
      mode: 'trash' | 'permanent';
    };

export const GmailView: React.FC = () => {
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

  const [profile, setProfile] = useState<GmailProfile | null>(null);
  const [mailbox, setMailbox] = useState<GmailMailboxTab>('INBOX');
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeMessage, setActiveMessage] = useState<GmailMessageDetail | null>(null);

  const [searchInput, setSearchInput] = useState<string>('');
  const [appliedQuery, setAppliedQuery] = useState<string>('');
  const [isLoadingList, setIsLoadingList] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [isLoadingDetail, setIsLoadingDetail] = useState<boolean>(false);
  const [isWorking, setIsWorking] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Compose modal state
  const [showComposeModal, setShowComposeModal] = useState<boolean>(false);
  const [composeTo, setComposeTo] = useState<string>('');
  const [composeSubject, setComposeSubject] = useState<string>('');
  const [composeBody, setComposeBody] = useState<string>('');
  const [composeThreadId, setComposeThreadId] = useState<string | undefined>(undefined);

  // Mandatory explicit confirmation state
  const [confirmState, setConfirmState] = useState<GmailConfirmState | null>(null);

  const handleApiFailure = useCallback(
    (err: unknown) => {
      if (err instanceof GmailApiError && err.isAuthError) {
        clearWorkspaceToken();
        setErrorMsg(err.message);
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Gmail operation failed.');
    },
    [clearWorkspaceToken]
  );

  const loadMailbox = useCallback(
    async (token: string, tab: GmailMailboxTab, query: string) => {
      setIsLoadingList(true);
      setErrorMsg(null);
      try {
        const [profileRes, listRes] = await Promise.all([
          getGmailProfile(token).catch(() => null),
          listGmailMessages(token, { mailbox: tab, query, maxResults: 20 }),
        ]);
        if (profileRes) setProfile(profileRes);
        setMessages(listRes.messages);
        setNextPageToken(listRes.nextPageToken);
        setSelectedIds([]);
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
    loadMailbox(workspaceToken, mailbox, appliedQuery);
  }, [workspaceToken, mailbox, appliedQuery, loadMailbox]);

  const handleSelectMessage = async (msg: GmailMessageSummary) => {
    if (!workspaceToken) return;
    setIsLoadingDetail(true);
    setErrorMsg(null);
    try {
      const detail = await getGmailMessageDetail(workspaceToken, msg.id);
      setActiveMessage(detail);
    } catch (err) {
      handleApiFailure(err);
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleLoadMore = async () => {
    if (!workspaceToken || !nextPageToken || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const res = await listGmailMessages(workspaceToken, {
        mailbox,
        query: appliedQuery,
        maxResults: 20,
        pageToken: nextPageToken,
      });
      setMessages(prev => [...prev, ...res.messages]);
      setNextPageToken(res.nextPageToken);
    } catch (err) {
      handleApiFailure(err);
    } finally {
      setIsLoadingMore(false);
    }
  };

  const openBlankCompose = () => {
    setComposeTo('');
    setComposeSubject('');
    setComposeBody('');
    setComposeThreadId(undefined);
    setShowComposeModal(true);
  };

  const openDigestCompose = () => {
    const digest = buildGardenDigestEmail(plants, weatherAlerts, farmLocation.name);
    setComposeTo(profile?.emailAddress || user?.email || '');
    setComposeSubject(digest.subject);
    setComposeBody(digest.body);
    setComposeThreadId(undefined);
    setShowComposeModal(true);
  };

  const openReplyCompose = (msg: GmailMessageDetail) => {
    const replySubject = msg.subject.toLowerCase().startsWith('re:')
      ? msg.subject
      : `Re: ${msg.subject}`;
    setComposeTo(msg.from);
    setComposeSubject(replySubject);
    setComposeBody(`\n\n--- ${msg.from} ---\n${msg.textBody.slice(0, 600)}`);
    setComposeThreadId(msg.threadId);
    setShowComposeModal(true);
  };

  const executeConfirmedAction = async () => {
    if (!confirmState || !workspaceToken) return;
    setIsWorking(true);
    setErrorMsg(null);
    try {
      if (confirmState.kind === 'send') {
        await sendGmailMessage(workspaceToken, {
          to: confirmState.to,
          subject: confirmState.subject,
          body: confirmState.body,
          threadId: confirmState.threadId,
        });
        setShowComposeModal(false);
        setNoticeMsg(`${confirmState.subject} → ${confirmState.to}`);
      } else if (confirmState.kind === 'draft') {
        await createGmailDraft(workspaceToken, {
          to: confirmState.to,
          subject: confirmState.subject,
          body: confirmState.body,
        });
        setShowComposeModal(false);
        setNoticeMsg(confirmState.subject || '(Draft)');
      } else if (confirmState.kind === 'delete') {
        for (const msg of confirmState.messages) {
          if (confirmState.mode === 'permanent') {
            await deleteGmailMessagePermanently(workspaceToken, msg.id);
          } else {
            await trashGmailMessage(workspaceToken, msg.id);
          }
          if (activeMessage?.id === msg.id) {
            setActiveMessage(null);
          }
        }
        setSelectedIds([]);
      }

      setConfirmState(null);
      await loadMailbox(workspaceToken, mailbox, appliedQuery);
    } catch (err) {
      handleApiFailure(err);
    } finally {
      setIsWorking(false);
    }
  };

  const selectedMessages = useMemo(
    () => messages.filter(m => selectedIds.includes(m.id)),
    [messages, selectedIds]
  );

  const toggleSelectMessage = (id: string) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]));
  };

  const formatDisplayDate = (ms: number, fallback: string) => {
    if (!ms) return fallback;
    return new Date(ms).toLocaleDateString(localeTag, {
      month: 'short',
      day: 'numeric',
    });
  };

  if (needsWorkspaceAuth) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 sm:p-10 text-center space-y-5">
          <div className="w-12 h-12 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 flex items-center justify-center mx-auto">
            <Mail className="w-6 h-6 text-rose-600 dark:text-rose-400" />
          </div>

          <div className="space-y-2 max-w-lg mx-auto">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              {t('gmailConnectTitle')}
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              {t('gmailConnectDesc')}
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
              label={user ? t('gmailReconnectBtn') : t('driveSignInBtn')}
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
      {/* Header & Primary Actions */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                {t('gmailTitle')}
              </h1>
              <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                {t('gmailSubtitle')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openBlankCompose}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <PenSquare className="w-4 h-4" />
              <span>{t('gmailComposeBtn')}</span>
            </button>

            <button
              type="button"
              onClick={openDigestCompose}
              className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Sprout className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>{t('gmailSendDigestBtn')}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                workspaceToken && loadMailbox(workspaceToken, mailbox, appliedQuery)
              }
              disabled={isLoadingList || isWorking}
              className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
              title={t('driveRefreshBtn')}
            >
              <RefreshCw className={`w-4 h-4 ${isLoadingList ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Account summary strip */}
        <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-400">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">
              {profile?.emailAddress || user?.email || 'Gmail'}
            </span>
            {typeof profile?.messagesTotal === 'number' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {t('gmailTotalMessages')}: {profile.messagesTotal.toLocaleString(localeTag)}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Status Banners */}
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

      {/* Mailbox Filter & Search Toolbar */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'INBOX', label: t('gmailInboxTab'), icon: Inbox },
              { id: 'SENT', label: t('gmailSentTab'), icon: Send },
              { id: 'DRAFT', label: t('gmailDraftsTab'), icon: FileEdit },
              { id: 'STARRED', label: t('gmailStarredTab'), icon: Star },
            ] as { id: GmailMailboxTab; label: string; icon: React.ComponentType<{ className?: string }> }[]
          ).map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setAppliedQuery('');
                  setSearchInput('');
                  setMailbox(tab.id);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  mailbox === tab.id && !appliedQuery
                    ? 'bg-emerald-600 text-white'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}

          {selectedMessages.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setConfirmState({
                  kind: 'delete',
                  messages: selectedMessages,
                  mode: 'trash',
                })
              }
              className="ml-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="tabular-nums">
                {t('driveTrashSelectedBtn')} ({selectedMessages.length})
              </span>
            </button>
          )}
        </div>

        <form
          onSubmit={e => {
            e.preventDefault();
            setAppliedQuery(searchInput.trim());
          }}
          className="w-full md:w-80 relative"
        >
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchInput}
            onChange={e => setSearchInput(e.target.value)}
            placeholder={t('gmailSearchPlaceholder')}
            className="w-full pl-9 pr-8 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs text-zinc-900 dark:text-zinc-100"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setAppliedQuery('');
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </form>
      </div>

      {/* Split Inbox List + Reading Pane */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Message List */}
        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col">
          {isLoadingList ? (
            <div className="p-10 flex items-center justify-center gap-2 text-xs text-zinc-500">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
              <span>{t('driveRefreshBtn')}...</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Mail className="w-8 h-8 text-zinc-300 dark:text-zinc-700 mx-auto" />
              <h3 className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
                {t('gmailEmptyTitle')}
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{t('gmailEmptyDesc')}</p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-[620px] overflow-y-auto">
              {messages.map(msg => {
                const isSelected = selectedIds.includes(msg.id);
                const isActive = activeMessage?.id === msg.id;
                return (
                  <div
                    key={msg.id}
                    className={`p-3.5 flex items-start gap-2.5 transition-colors ${
                      isActive
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                        : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectMessage(msg.id)}
                      aria-label={msg.subject}
                      className="mt-1 w-4 h-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                    />
                    <button
                      type="button"
                      onClick={() => handleSelectMessage(msg)}
                      className="flex-1 min-w-0 text-left cursor-pointer space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs truncate ${
                            msg.isUnread
                              ? 'font-bold text-zinc-900 dark:text-zinc-50'
                              : 'font-medium text-zinc-600 dark:text-zinc-400'
                          }`}
                        >
                          {msg.from}
                        </span>
                        <span className="text-[11px] text-zinc-400 tabular-nums shrink-0">
                          {formatDisplayDate(msg.internalDateMs, msg.date)}
                        </span>
                      </div>
                      <div
                        className={`text-xs truncate ${
                          msg.isUnread
                            ? 'font-bold text-zinc-900 dark:text-zinc-100'
                            : 'font-semibold text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        {msg.subject}
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-2">
                        {msg.snippet}
                      </p>
                    </button>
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

        {/* Reading Pane */}
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 min-h-[360px] flex flex-col">
          {isLoadingDetail ? (
            <div className="flex-1 flex items-center justify-center gap-2 text-xs text-zinc-500">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
              <span>{t('driveRefreshBtn')}...</span>
            </div>
          ) : !activeMessage ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center space-y-2 py-12">
              <Mail className="w-8 h-8 text-zinc-300 dark:text-zinc-700" />
              <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs">
                {t('gmailSelectPrompt')}
              </p>
            </div>
          ) : (
            <div className="space-y-4 flex-1 flex flex-col">
              <div className="pb-4 border-b border-zinc-100 dark:border-zinc-800 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-50">
                    {activeMessage.subject}
                  </h2>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openReplyCompose(activeMessage)}
                      className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 cursor-pointer"
                    >
                      <Reply className="w-3.5 h-3.5" />
                      <span>{t('gmailReplyBtn')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          kind: 'delete',
                          messages: [activeMessage],
                          mode: 'trash',
                        })
                      }
                      className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      title={t('driveDeleteBtn')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="text-xs text-zinc-600 dark:text-zinc-400 space-y-0.5">
                  <div>
                    <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                      {activeMessage.from}
                    </span>
                  </div>
                  {activeMessage.to && (
                    <div className="text-[11px] truncate">
                      {t('gmailToLabel')}: {activeMessage.to}
                    </div>
                  )}
                  {activeMessage.date && (
                    <div className="text-[11px] text-zinc-400 tabular-nums">
                      {activeMessage.date}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto max-h-[440px]">
                <pre className="whitespace-pre-wrap break-words font-sans text-xs sm:text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed">
                  {activeMessage.textBody}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* COMPOSE / REPLY MODAL */}
      {showComposeModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl max-w-lg w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {t('gmailComposeBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setShowComposeModal(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  {t('gmailToLabel')}
                </label>
                <input
                  type="email"
                  required
                  value={composeTo}
                  onChange={e => setComposeTo(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  {t('gmailSubjectLabel')}
                </label>
                <input
                  type="text"
                  required
                  value={composeSubject}
                  onChange={e => setComposeSubject(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  {t('gmailBodyLabel')}
                </label>
                <textarea
                  rows={8}
                  value={composeBody}
                  onChange={e => setComposeBody(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 resize-y"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-zinc-100 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  setConfirmState({
                    kind: 'draft',
                    to: composeTo,
                    subject: composeSubject,
                    body: composeBody,
                  })
                }
                className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer"
              >
                {t('gmailSaveDraftBtn')}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowComposeModal(false)}
                  className="px-3.5 py-2 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-300 cursor-pointer"
                >
                  {t('driveCancelBtn')}
                </button>
                <button
                  type="button"
                  disabled={!composeTo.trim() || !composeSubject.trim()}
                  onClick={() =>
                    setConfirmState({
                      kind: 'send',
                      to: composeTo.trim(),
                      subject: composeSubject.trim(),
                      body: composeBody,
                      threadId: composeThreadId,
                    })
                  }
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t('gmailSendBtn')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MANDATORY EXPLICIT USER CONFIRMATION MODAL FOR SEND / DRAFT / DELETE */}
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
                  {confirmState.kind === 'send' && t('gmailConfirmSendTitle')}
                  {confirmState.kind === 'draft' && t('gmailConfirmDraftTitle')}
                  {confirmState.kind === 'delete' &&
                    t('gmailConfirmDeleteTitle', { count: confirmState.messages.length })}
                </h3>

                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  {confirmState.kind === 'send' && t('gmailConfirmSendDesc')}
                  {confirmState.kind === 'draft' &&
                    t('gmailConfirmDraftDesc', {
                      to: confirmState.to || '—',
                      subject: confirmState.subject || '(No Subject)',
                    })}
                  {confirmState.kind === 'delete' && t('gmailConfirmDeleteDesc')}
                </p>
              </div>
            </div>

            {confirmState.kind === 'send' && (
              <div className="rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700 p-3 space-y-1 text-xs">
                <div className="truncate">
                  <strong className="text-zinc-700 dark:text-zinc-300">{t('gmailToLabel')}: </strong>
                  <span className="text-zinc-900 dark:text-zinc-100">{confirmState.to}</span>
                </div>
                <div className="truncate">
                  <strong className="text-zinc-700 dark:text-zinc-300">{t('gmailSubjectLabel')}: </strong>
                  <span className="text-zinc-900 dark:text-zinc-100">{confirmState.subject}</span>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-3 pt-1">
                  {confirmState.body}
                </p>
              </div>
            )}

            {confirmState.kind === 'delete' && (
              <div className="space-y-3">
                <ul className="max-h-32 overflow-y-auto rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700 p-2.5 space-y-1 text-xs text-zinc-800 dark:text-zinc-200">
                  {confirmState.messages.map(item => (
                    <li key={item.id} className="truncate font-medium">
                      • {item.subject} ({item.from})
                    </li>
                  ))}
                </ul>

                <div className="space-y-2 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer text-zinc-700 dark:text-zinc-300">
                    <input
                      type="radio"
                      name="gmailDeleteMode"
                      checked={confirmState.mode === 'trash'}
                      onChange={() => setConfirmState({ ...confirmState, mode: 'trash' })}
                      className="accent-emerald-600"
                    />
                    <span>{t('gmailTrashRadio')}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-rose-700 dark:text-rose-400">
                    <input
                      type="radio"
                      name="gmailDeleteMode"
                      checked={confirmState.mode === 'permanent'}
                      onChange={() => setConfirmState({ ...confirmState, mode: 'permanent' })}
                      className="accent-rose-600"
                    />
                    <span>{t('gmailPermanentRadio')}</span>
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
