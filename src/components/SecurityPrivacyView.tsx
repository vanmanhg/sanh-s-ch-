import React, { useState } from 'react';
import QRCode from 'qrcode';
import {
  ShieldCheck,
  KeyRound,
  Lock,
  Unlock,
  RefreshCw,
  FileDown,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  LogIn,
  FileCheck2,
  Loader2,
  Smartphone,
  Server,
  Clock
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import { useSecurity } from '../context/SecurityContext';
import {
  disableVaultPinProtection,
  enableVaultPinProtection,
  eraseAllLocalUserData,
  lockPinVaultInMemory,
  maskEmail,
  rotateDeviceVaultKey,
  unlockVaultWithPin,
} from '../utils/clientCryptoVault';
import { eraseUserFirestoreData, exportUserFirestoreData } from '../lib/firebasePrivacy';
import { unsubscribeDeviceWebPush } from '../utils/workboxPushManager';

export const SecurityPrivacyView: React.FC = () => {
  const {
    t,
    localeTag,
    marketOrders,
    transactions,
    farmLocation,
    reloadEncryptedVault,
    resetStateAfterErasure,
  } = useApp();
  const { user, signInWithGoogle, signOutUser, isSigningIn } = useFirebaseAuth();
  const {
    status,
    vaultStatus,
    piiRevealed,
    refreshSecurityStatus,
    refreshVaultStatus,
    updatePreferences,
    requestSecurityVerification,
    toggleRevealPii,
    getAuthHeaders,
  } = useSecurity();

  const [activeSection, setActiveSection] = useState<'overview' | '2fa' | 'encryption' | 'compliance'>('overview');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // 2FA TOTP enrollment state
  const [setupLoading, setSetupLoading] = useState(false);
  const [setupData, setSetupData] = useState<{
    secretBase32: string;
    otpauthUri: string;
    qrDataUrl: string;
  } | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifying2fa, setVerifying2fa] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);

  // Disable 2FA inline form state
  const [showDisableForm, setShowDisableForm] = useState(false);
  const [disableCode, setDisableCode] = useState('');
  const [disabling2fa, setDisabling2fa] = useState(false);

  // Client AES-256-GCM Vault PIN state
  const [pinInput, setPinInput] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [rotateBusy, setRotateBusy] = useState(false);

  // Export & Erasure state
  const [exportBusy, setExportBusy] = useState(false);
  const [showEraseConfirm, setShowEraseConfirm] = useState(false);
  const [eraseText, setEraseText] = useState('');
  const [eraseBusy, setEraseBusy] = useState(false);

  const showToast = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => {
      setNotice(prev => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const getVaultSnapshotPayload = (): Record<string, unknown> => ({
    nongtro_orders: marketOrders,
    nongtro_txs: transactions,
    nongtro_loc: farmLocation,
  });

  // ==================== 2FA HANDLERS ====================
  const handleStart2faSetup = async () => {
    if (!user) return;
    setSetupLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/security/2fa/setup', { method: 'POST', headers });
      const data = await res.json();
      if (!res.ok || !data?.otpauthUri) {
        throw new Error(data?.error || 'Failed to initialize 2FA');
      }
      const qrDataUrl = await QRCode.toDataURL(data.otpauthUri, {
        width: 220,
        margin: 1,
        color: { dark: '#064e3b', light: '#ffffff' },
      });
      setSetupData({
        secretBase32: data.secretBase32,
        otpauthUri: data.otpauthUri,
        qrDataUrl,
      });
      setVerifyCode('');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Error');
    } finally {
      setSetupLoading(false);
    }
  };

  const handleVerifyEnable2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !verifyCode.trim()) return;
    setVerifying2fa(true);
    try {
      const headers = {
        'Content-Type': 'application/json',
        ...(await getAuthHeaders()),
      };
      const res = await fetch('/api/security/2fa/verify-enable', {
        method: 'POST',
        headers,
        body: JSON.stringify({ code: verifyCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data?.enabled) {
        throw new Error(data?.error || t('secChallengeInvalid'));
      }
      setSetupData(null);
      setVerifyCode('');
      setRecoveryCodes(Array.isArray(data.recoveryCodes) ? data.recoveryCodes : []);
      await refreshSecurityStatus();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : t('secChallengeInvalid'));
    } finally {
      setVerifying2fa(false);
    }
  };

  const handleDisable2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !disableCode.trim()) return;
    setDisabling2fa(true);
    try {
      const headers = {
        'Content-Type': 'application/json',
        ...(await getAuthHeaders()),
      };
      const res = await fetch('/api/security/2fa/disable', {
        method: 'POST',
        headers,
        body: JSON.stringify({ code: disableCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || t('secChallengeInvalid'));
      }
      setDisableCode('');
      setShowDisableForm(false);
      await refreshSecurityStatus();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : t('secChallengeInvalid'));
    } finally {
      setDisabling2fa(false);
    }
  };

  const handleDownloadRecoveryCodes = () => {
    if (!recoveryCodes?.length) return;
    const content = [
      'GreenFarm AI - 2FA Recovery Codes',
      `Account: ${user?.email || user?.uid || ''}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      ...recoveryCodes.map((c, idx) => `${idx + 1}. ${c}`),
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `greenfarm-2fa-recovery-codes.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // ==================== CLIENT VAULT HANDLERS ====================
  const handleEnableVaultPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim().length < 4) return;
    setPinBusy(true);
    try {
      const ok = await enableVaultPinProtection(pinInput.trim(), getVaultSnapshotPayload());
      if (ok) {
        setPinInput('');
        await reloadEncryptedVault();
        refreshVaultStatus();
        showToast('success', 'AES-256-GCM PBKDF2 PIN activated.');
      }
    } finally {
      setPinBusy(false);
    }
  };

  const handleUnlockVaultPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim()) return;
    setPinBusy(true);
    try {
      const ok = await unlockVaultWithPin(pinInput.trim());
      if (!ok) {
        showToast('error', t('secChallengeInvalid'));
        return;
      }
      setPinInput('');
      await reloadEncryptedVault();
      refreshVaultStatus();
    } finally {
      setPinBusy(false);
    }
  };

  const handleLockVaultNow = () => {
    lockPinVaultInMemory();
    refreshVaultStatus();
  };

  const handleRemoveVaultPin = async () => {
    setPinBusy(true);
    try {
      await disableVaultPinProtection(getVaultSnapshotPayload());
      await reloadEncryptedVault();
      refreshVaultStatus();
    } finally {
      setPinBusy(false);
    }
  };

  const handleRotateDeviceKey = async () => {
    setRotateBusy(true);
    try {
      const ok = await rotateDeviceVaultKey(getVaultSnapshotPayload());
      if (ok) {
        refreshVaultStatus();
        showToast('success', 'Device AES-256-GCM key rotated.');
      }
    } finally {
      setRotateBusy(false);
    }
  };

  // ==================== COMPLIANCE HANDLERS ====================
  const handleExportPersonalData = async () => {
    setExportBusy(true);
    try {
      let stepUpToken: string | undefined;
      if (user && status.totpEnabled) {
        const check = await requestSecurityVerification('export_data', t('secExportBtn'));
        if (!check.verified) {
          setExportBusy(false);
          return;
        }
        stepUpToken = check.stepUpToken;
      }

      let cloudSqlExport: Record<string, unknown> | null = null;
      let firestoreExport: Record<string, unknown> | null = null;

      if (user) {
        const headers: Record<string, string> = {
          ...(await getAuthHeaders()),
          ...(stepUpToken ? { 'x-security-stepup': stepUpToken } : {}),
        };
        const [sqlRes, fsData] = await Promise.all([
          fetch('/api/security/export', { headers }),
          exportUserFirestoreData(user.uid),
        ]);
        if (sqlRes.ok) {
          cloudSqlExport = await sqlRes.json();
        }
        firestoreExport = fsData as unknown as Record<string, unknown>;
      }

      const fullExport = {
        exportedAt: new Date().toISOString(),
        regulations: ['GDPR Art. 15 & Art. 20', 'Vietnam Decree 13/2023/ND-CP'],
        account: user
          ? {
              uid: user.uid,
              displayName: user.displayName,
              email: user.email,
              emailVerified: user.emailVerified,
            }
          : null,
        cloudSql: cloudSqlExport,
        firestore: firestoreExport,
        encryptedClientVaultData: {
          farmLocation,
          marketOrders,
          transactions,
        },
      };

      const blob = new Blob([JSON.stringify(fullExport, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `greenfarm-personal-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      showToast('success', t('secExportSuccess'));
      if (user) {
        refreshSecurityStatus().catch(() => {});
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExportBusy(false);
    }
  };

  const handleEraseAllData = async () => {
    const confirmWord = t('secEraseConfirmWord').trim().toUpperCase();
    if (eraseText.trim().toUpperCase() !== confirmWord) return;

    setEraseBusy(true);
    try {
      let stepUpToken: string | undefined;
      if (user && status.totpEnabled) {
        const check = await requestSecurityVerification('erase_data', t('secEraseTitle'));
        if (!check.verified) {
          setEraseBusy(false);
          return;
        }
        stepUpToken = check.stepUpToken;
      }

      const pushEndpoint = await unsubscribeDeviceWebPush().catch(() => null);

      if (user) {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          ...(await getAuthHeaders()),
          ...(stepUpToken ? { 'x-security-stepup': stepUpToken } : {}),
        };
        const res = await fetch('/api/security/erase', {
          method: 'POST',
          headers,
          body: JSON.stringify({ pushEndpoint, stepUpToken }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data?.error || 'Server erasure failed');
        }
        await eraseUserFirestoreData(user.uid);
      }

      await eraseAllLocalUserData();
      resetStateAfterErasure();
      setShowEraseConfirm(false);
      setEraseText('');
      refreshVaultStatus();

      if (user) {
        await signOutUser();
      }
      showToast('success', t('secEraseSuccess'));
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erasure failed');
    } finally {
      setEraseBusy(false);
    }
  };

  const formatTimestamp = (iso: string | null) => {
    if (!iso) return '—';
    try {
      return new Intl.DateTimeFormat(localeTag, {
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-6 space-y-6">
      {/* Top Header & Sub-Navigation */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              {t('secPageTitle')}
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
            {t('secPageSubtitle')}
          </p>
        </div>

        {/* Segmented Control */}
        <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-x-auto shrink-0">
          {([
            { id: 'overview', label: t('secTabOverview') },
            { id: '2fa', label: t('secTab2fa') },
            { id: 'encryption', label: t('secTabEncryption') },
            { id: 'compliance', label: t('secTabCompliance') },
          ] as const).map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSection(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeSection === tab.id
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            notice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Auth Gate Notice when signed out */}
      {!user && (
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              {t('secSignInRequiredTitle')}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-2xl">
              {t('secSignInRequiredDesc')}
            </p>
          </div>
          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={isSigningIn}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {isSigningIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
            <span>{t('secSignInBtn')}</span>
          </button>
        </div>
      )}

      {/* Summary Posture Metrics Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
          <div className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center justify-between">
            <span>{t('secPostureVaultTitle')}</span>
            <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-base font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
            {vaultStatus.pinLocked ? t('secPostureVaultLocked') : t('secPostureVaultActive')}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            {vaultStatus.algorithm} · {vaultStatus.keyStorage} · {vaultStatus.encryptedRecordsCount}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
          <div className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center justify-between">
            <span>{t('secPosture2faTitle')}</span>
            <KeyRound className={`w-4 h-4 ${status.totpEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}`} />
          </div>
          <div className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            {status.totpEnabled ? t('secPosture2faOn') : t('secPosture2faOff')}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            {user ? maskEmail(user.email) : t('secSignInRequiredTitle')}
            {status.totpEnabled ? ` · ${status.recoveryCodesRemaining}/8` : ''}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
          <div className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center justify-between">
            <span>{t('secPostureComplianceTitle')}</span>
            <FileCheck2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            {t('secPostureComplianceVal')}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            GDPR · Nghị định 13/2023/NĐ-CP
          </div>
        </div>
      </div>

      {/* ==================== SECTION 1: TWO-FACTOR AUTHENTICATION ==================== */}
      {(activeSection === 'overview' || activeSection === '2fa') && (
        <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-100 dark:border-zinc-800">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{t('sec2faCardTitle')}</span>
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('sec2faCardDesc')}
              </p>
            </div>

            {user && !status.totpEnabled && !setupData && (
              <button
                type="button"
                onClick={handleStart2faSetup}
                disabled={setupLoading}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {setupLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                <span>{t('sec2faSetupBtn')}</span>
              </button>
            )}

            {user && status.totpEnabled && (
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{t('sec2faEnabledBadge')}</span>
                </span>
              </div>
            )}
          </div>

          {/* 2FA Enrollment QR + Verification Flow */}
          {user && setupData && !status.totpEnabled && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 flex flex-col items-center gap-3 text-center">
                <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  {t('sec2faScanQrLabel')}
                </p>
                <img
                  src={setupData.qrDataUrl}
                  alt="2FA QR Code"
                  className="w-44 h-44 rounded-xl bg-white p-2 border border-zinc-200"
                />
                <div className="w-full space-y-1 text-left">
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                    {t('sec2faManualKeyLabel')}
                  </span>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 font-mono text-xs text-zinc-800 dark:text-zinc-200 truncate">
                      {setupData.secretBase32}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(setupData.secretBase32).catch(() => {});
                        setCopiedSecret(true);
                        setTimeout(() => setCopiedSecret(false), 2000);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {copiedSecret ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedSecret ? t('sec2faCopiedLabel') : t('sec2faCopyKeyBtn')}</span>
                    </button>
                  </div>
                </div>
              </div>

              <form onSubmit={handleVerifyEnable2fa} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block">
                    {t('sec2faVerifyCodeLabel')}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={8}
                    value={verifyCode}
                    onChange={e => setVerifyCode(e.target.value)}
                    placeholder="123456"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-mono text-sm tracking-widest tabular-nums text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={verifying2fa || verifyCode.trim().length < 6}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {verifying2fa && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{t('sec2faVerifyEnableBtn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSetupData(null)}
                    className="px-4 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-xs font-semibold cursor-pointer"
                  >
                    {t('cancel')}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* One-time Recovery Codes Panel */}
          {recoveryCodes && recoveryCodes.length > 0 && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 space-y-3">
              <div className="space-y-1">
                <h4 className="text-xs font-bold text-amber-900 dark:text-amber-200">
                  {t('sec2faRecoveryTitle')}
                </h4>
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  {t('sec2faRecoveryDesc')}
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {recoveryCodes.map(code => (
                  <code
                    key={code}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-amber-200 dark:border-amber-800 font-mono text-xs text-center font-bold text-zinc-900 dark:text-zinc-100 tabular-nums"
                  >
                    {code}
                  </code>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(recoveryCodes.join('\n')).catch(() => {});
                    setCopiedCodes(true);
                    setTimeout(() => setCopiedCodes(false), 2000);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-amber-300 dark:border-amber-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer flex items-center gap-1"
                >
                  {copiedCodes ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCodes ? t('sec2faCopiedLabel') : t('sec2faCopyAllCodes')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadRecoveryCodes}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-amber-300 dark:border-amber-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer flex items-center gap-1"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>{t('sec2faDownloadCodes')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRecoveryCodes(null)}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer ml-auto"
                >
                  {t('sec2faDismissCodes')}
                </button>
              </div>
            </div>
          )}

          {/* Active 2FA Controls */}
          {user && status.totpEnabled && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    {t('sec2faStepUpLabel')}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {t('sec2faStepUpDesc')} · <span className="tabular-nums">{t('sec2faBackupRemaining', { count: status.recoveryCodesRemaining })}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updatePreferences({ stepUpRequiredForTx: !status.stepUpRequiredForTx })
                  }
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    status.stepUpRequiredForTx
                      ? 'bg-emerald-600 text-white'
                      : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {status.stepUpRequiredForTx ? t('onLabel') : t('offLabel')}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={async () => {
                    const res = await requestSecurityVerification(
                      'test_challenge',
                      t('sec2faTestChallengeBtn')
                    );
                    if (res.verified) {
                      showToast('success', t('sec2faTestChallengeSuccess'));
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  {t('sec2faTestChallengeBtn')}
                </button>

                <button
                  type="button"
                  onClick={() => setShowDisableForm(prev => !prev)}
                  className="px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                >
                  {t('sec2faDisableBtn')}
                </button>
              </div>

              {showDisableForm && (
                <form
                  onSubmit={handleDisable2fa}
                  className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 flex flex-col sm:flex-row sm:items-center gap-3"
                >
                  <input
                    type="text"
                    required
                    value={disableCode}
                    onChange={e => setDisableCode(e.target.value)}
                    placeholder={t('sec2faDisableTitle')}
                    className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 font-mono text-xs tabular-nums"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="submit"
                      disabled={disabling2fa || !disableCode.trim()}
                      className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {disabling2fa ? '...' : t('sec2faDisableBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowDisableForm(false);
                        setDisableCode('');
                      }}
                      className="px-3 py-2 rounded-xl bg-zinc-200 dark:bg-zinc-700 text-xs font-semibold cursor-pointer"
                    >
                      {t('cancel')}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </section>
      )}

      {/* ==================== SECTION 2: DATA ENCRYPTION & PII PROTECTION ==================== */}
      {(activeSection === 'overview' || activeSection === 'encryption') && (
        <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-5">
          <div className="pb-4 border-b border-zinc-100 dark:border-zinc-800 space-y-1">
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>{t('secVaultCardTitle')}</span>
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('secVaultCardDesc')}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Client AES-256-GCM Vault Controls */}
            <div className="space-y-4">
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
                <div className="py-2 flex items-center justify-between">
                  <span className="text-zinc-500 dark:text-zinc-400">{t('secVaultAlgoLabel')}</span>
                  <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                    {vaultStatus.algorithm}
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <span className="text-zinc-500 dark:text-zinc-400">{t('secVaultKeyStorageLabel')}</span>
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {vaultStatus.keyStorage}
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <span className="text-zinc-500 dark:text-zinc-400">{t('secVaultRecordsLabel')}</span>
                  <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                    {vaultStatus.encryptedRecordsCount} / 3
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <span className="text-zinc-500 dark:text-zinc-400">{t('secVaultLastSyncLabel')}</span>
                  <span className="font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                    {formatTimestamp(vaultStatus.lastEncryptedAt)}
                  </span>
                </div>
              </div>

              {/* Vault PIN Lock / Unlock Controls */}
              <div className="pt-2 space-y-2.5">
                <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  {t('secVaultPinTitle')}
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('secVaultPinDesc')}
                </p>

                {!vaultStatus.pinEnabled ? (
                  <form onSubmit={handleEnableVaultPin} className="flex flex-wrap items-center gap-2">
                    <input
                      type="password"
                      minLength={4}
                      value={pinInput}
                      onChange={e => setPinInput(e.target.value)}
                      placeholder={t('secVaultPinPlaceholder')}
                      className="flex-1 min-w-[160px] px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={pinBusy || pinInput.trim().length < 4}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      {t('secVaultSetPinBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={handleRotateDeviceKey}
                      disabled={rotateBusy}
                      className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${rotateBusy ? 'animate-spin' : ''}`} />
                      <span>{t('secVaultRotateKeyBtn')}</span>
                    </button>
                  </form>
                ) : vaultStatus.pinLocked ? (
                  <form onSubmit={handleUnlockVaultPin} className="flex items-center gap-2">
                    <input
                      type="password"
                      value={pinInput}
                      onChange={e => setPinInput(e.target.value)}
                      placeholder={t('secVaultPinPlaceholder')}
                      className="flex-1 px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={pinBusy || !pinInput.trim()}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      <span>{t('secVaultUnlockBtn')}</span>
                    </button>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleLockVaultNow}
                      className="px-3.5 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>{t('secVaultLockBtn')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveVaultPin}
                      disabled={pinBusy}
                      className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer"
                    >
                      {t('secVaultRemovePinBtn')}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* PII Masking & Server Cryptography Spec */}
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-700 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                      {t('secVaultPiiToggleLabel')}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {t('secVaultPiiToggleDesc')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleRevealPii(t('secVaultPiiToggleLabel'))}
                    className="px-3.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {piiRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{piiRevealed ? t('secVaultPiiHideBtn') : t('secVaultPiiRevealBtn')}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div className="font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{t('secServerCryptoTitle')}</span>
                </div>
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-zinc-500 dark:text-zinc-400">{t('secServerCryptoServerCipher')}</span>
                    <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                      {status.encryption.serverCipher}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-zinc-500 dark:text-zinc-400">{t('secServerCryptoTransport')}</span>
                    <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                      {status.encryption.transportSecurity}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between">
                    <span className="text-zinc-500 dark:text-zinc-400">{t('secServerCryptoOAuth')}</span>
                    <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                      {status.encryption.oauthTokenPolicy}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ==================== SECTION 3: REGULATORY COMPLIANCE & AUDIT LOGS ==================== */}
      {(activeSection === 'overview' || activeSection === 'compliance') && (
        <>
          <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-5">
            <div className="pb-4 border-b border-zinc-100 dark:border-zinc-800 space-y-1">
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{t('secConsentTitle')}</span>
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('secConsentDesc')}
              </p>
            </div>

            {/* Granular Consent Switches */}
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    {t('secConsentEssentialLabel')}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {t('secConsentEssentialDesc')}
                  </div>
                </div>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                  {t('onLabel')}
                </span>
              </div>

              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    {t('secConsentAiLabel')}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {t('secConsentAiDesc')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updatePreferences({ consentAiDiagnosis: !status.consents.aiDiagnosis })
                  }
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                    status.consents.aiDiagnosis
                      ? 'bg-emerald-600 text-white'
                      : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {status.consents.aiDiagnosis ? t('onLabel') : t('offLabel')}
                </button>
              </div>

              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    {t('secConsentLocationLabel')}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {t('secConsentLocationDesc')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updatePreferences({
                      consentLocationWeather: !status.consents.locationWeather,
                    })
                  }
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                    status.consents.locationWeather
                      ? 'bg-emerald-600 text-white'
                      : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {status.consents.locationWeather ? t('onLabel') : t('offLabel')}
                </button>
              </div>

              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    {t('secConsentPushLabel')}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {t('secConsentPushDesc')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updatePreferences({ consentPushAlerts: !status.consents.pushAlerts })
                  }
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                    status.consents.pushAlerts
                      ? 'bg-emerald-600 text-white'
                      : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {status.consents.pushAlerts ? t('onLabel') : t('offLabel')}
                </button>
              </div>
            </div>

            {/* Data Portability & Right to Erasure Actions */}
            <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-700 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    {t('secExportTitle')}
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {t('secExportDesc')}
                  </p>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={handleExportPersonalData}
                    disabled={exportBusy}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    {exportBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
                    <span>{t('secExportBtn')}</span>
                  </button>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/60 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-bold text-rose-900 dark:text-rose-200 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>{t('secEraseTitle')}</span>
                  </div>
                  <p className="text-xs text-rose-800/80 dark:text-rose-300/80">
                    {t('secEraseDesc')}
                  </p>
                </div>

                {!showEraseConfirm ? (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowEraseConfirm(true)}
                      className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>{t('secEraseStartBtn')}</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <label className="text-[11px] font-semibold text-rose-800 dark:text-rose-300 block">
                      {t('secEraseConfirmLabel')} ({t('secEraseConfirmWord')})
                    </label>
                    <input
                      type="text"
                      value={eraseText}
                      onChange={e => setEraseText(e.target.value)}
                      placeholder={t('secEraseConfirmWord')}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-rose-300 dark:border-rose-800 text-xs font-mono"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleEraseAllData}
                        disabled={
                          eraseBusy ||
                          eraseText.trim().toUpperCase() !==
                            t('secEraseConfirmWord').trim().toUpperCase()
                        }
                        className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        {eraseBusy ? '...' : t('secEraseFinalBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowEraseConfirm(false);
                          setEraseText('');
                        }}
                        className="px-3 py-2 rounded-xl bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-xs font-semibold cursor-pointer"
                      >
                        {t('cancel')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Security Audit Log Table */}
          <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{t('secAuditTitle')}</span>
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('secAuditDesc')}
              </p>
            </div>

            {status.auditLogs.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-500 dark:text-zinc-400 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-xl">
                {t('secAuditEmpty')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400">
                      <th className="py-2.5 pr-4 font-semibold">{t('secAuditColTime')}</th>
                      <th className="py-2.5 pr-4 font-semibold">{t('secAuditColEvent')}</th>
                      <th className="py-2.5 pr-4 font-semibold">{t('secAuditColDetail')}</th>
                      <th className="py-2.5 font-semibold text-right">{t('secAuditColOrigin')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {status.auditLogs.map(log => (
                      <tr key={log.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                        <td className="py-2.5 pr-4 font-mono text-zinc-500 dark:text-zinc-400 whitespace-nowrap tabular-nums">
                          {formatTimestamp(log.createdAt)}
                        </td>
                        <td className="py-2.5 pr-4 font-mono font-semibold text-zinc-800 dark:text-zinc-200 whitespace-nowrap">
                          {log.eventType}
                        </td>
                        <td className="py-2.5 pr-4 text-zinc-600 dark:text-zinc-300">
                          {log.summary}
                        </td>
                        <td className="py-2.5 font-mono text-zinc-500 dark:text-zinc-400 text-right tabular-nums">
                          {log.ipHint || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
