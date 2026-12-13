import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useFirebaseAuth } from './FirebaseAuthContext';
import {
  getVaultStatusSnapshot,
  VaultStatusSnapshot,
} from '../utils/clientCryptoVault';

export interface SecurityAuditEntry {
  id: number;
  eventType: string;
  summary: string;
  ipHint?: string | null;
  createdAt: string | null;
}

export interface PrivacyConsents {
  essential: boolean;
  aiDiagnosis: boolean;
  locationWeather: boolean;
  pushAlerts: boolean;
  updatedAt: string | null;
}

export interface SecurityStatusState {
  loading: boolean;
  totpEnabled: boolean;
  emailVerified: boolean;
  stepUpRequiredForTx: boolean;
  recoveryCodesRemaining: number;
  consents: PrivacyConsents;
  encryption: {
    serverCipher: string;
    masterKeyConfigured: boolean;
    transportSecurity: string;
    oauthTokenPolicy: string;
  };
  auditLogs: SecurityAuditEntry[];
}

export interface PendingChallenge {
  actionKey: string;
  actionLabel: string;
}

interface SecurityContextValue {
  status: SecurityStatusState;
  vaultStatus: VaultStatusSnapshot;
  piiRevealed: boolean;
  setPiiRevealed: (val: boolean) => void;
  refreshSecurityStatus: () => Promise<void>;
  refreshVaultStatus: () => void;
  updatePreferences: (patch: {
    consentAiDiagnosis?: boolean;
    consentLocationWeather?: boolean;
    consentPushAlerts?: boolean;
    stepUpRequiredForTx?: boolean;
  }) => Promise<boolean>;
  requestSecurityVerification: (actionKey: string, actionLabel: string) => Promise<{
    verified: boolean;
    stepUpToken?: string;
  }>;
  toggleRevealPii: (label: string) => Promise<void>;
  pendingChallenge: PendingChallenge | null;
  submitChallengeCode: (code: string) => Promise<{ ok: boolean; error?: string }>;
  cancelChallenge: () => void;
  getAuthHeaders: () => Promise<Record<string, string>>;
}

const LOCAL_CONSENT_KEY = 'nongtro_privacy_consents';

const loadLocalConsents = (): PrivacyConsents => {
  try {
    const raw = localStorage.getItem(LOCAL_CONSENT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        essential: true,
        aiDiagnosis: parsed.aiDiagnosis !== false,
        locationWeather: parsed.locationWeather !== false,
        pushAlerts: Boolean(parsed.pushAlerts),
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
      };
    }
  } catch {}
  return {
    essential: true,
    aiDiagnosis: true,
    locationWeather: true,
    pushAlerts: false,
    updatedAt: null,
  };
};

const SecurityContext = createContext<SecurityContextValue | undefined>(undefined);

export const SecurityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, authReady } = useFirebaseAuth();

  const [status, setStatus] = useState<SecurityStatusState>(() => ({
    loading: false,
    totpEnabled: false,
    emailVerified: false,
    stepUpRequiredForTx: true,
    recoveryCodesRemaining: 0,
    consents: loadLocalConsents(),
    encryption: {
      serverCipher: 'AES-256-GCM',
      masterKeyConfigured: false,
      transportSecurity: 'TLS / HTTPS',
      oauthTokenPolicy: 'memory-only',
    },
    auditLogs: [],
  }));

  const [vaultStatus, setVaultStatus] = useState<VaultStatusSnapshot>(() => getVaultStatusSnapshot());
  const [piiRevealed, setPiiRevealed] = useState<boolean>(false);
  const [pendingChallenge, setPendingChallenge] = useState<PendingChallenge | null>(null);

  // Volatile in-memory step-up proof (never written to storage)
  const stepUpCacheRef = useRef<{ token: string; action: string; expiresAt: number } | null>(null);
  const resolverRef = useRef<((res: { verified: boolean; stepUpToken?: string }) => void) | null>(null);

  const refreshVaultStatus = useCallback(() => {
    setVaultStatus(getVaultStatusSnapshot());
  }, []);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    if (!user) return {};
    try {
      const token = await user.getIdToken();
      return { Authorization: `Bearer ${token}` };
    } catch {
      return {};
    }
  }, [user]);

  const refreshSecurityStatus = useCallback(async () => {
    refreshVaultStatus();
    if (!user) {
      setStatus(prev => ({
        ...prev,
        loading: false,
        totpEnabled: false,
        emailVerified: false,
        recoveryCodesRemaining: 0,
        consents: loadLocalConsents(),
        auditLogs: [],
      }));
      return;
    }

    setStatus(prev => ({ ...prev, loading: true }));
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/security/status', { headers });
      if (!res.ok) throw new Error('status_fetch_failed');
      const data = await res.json();
      if (data?.consents) {
        try {
          localStorage.setItem(LOCAL_CONSENT_KEY, JSON.stringify(data.consents));
        } catch {}
      }
      setStatus({
        loading: false,
        totpEnabled: Boolean(data.totpEnabled),
        emailVerified: Boolean(data.emailVerified),
        stepUpRequiredForTx: Boolean(data.stepUpRequiredForTx),
        recoveryCodesRemaining: Number(data.recoveryCodesRemaining || 0),
        consents: data.consents || loadLocalConsents(),
        encryption: data.encryption || {
          serverCipher: 'AES-256-GCM',
          masterKeyConfigured: false,
          transportSecurity: 'TLS / HTTPS',
          oauthTokenPolicy: 'memory-only',
        },
        auditLogs: Array.isArray(data.auditLogs) ? data.auditLogs : [],
      });
    } catch {
      setStatus(prev => ({ ...prev, loading: false }));
    }
  }, [user, getAuthHeaders, refreshVaultStatus]);

  useEffect(() => {
    if (!authReady) return;
    stepUpCacheRef.current = null;
    setPiiRevealed(false);
    refreshSecurityStatus();
  }, [authReady, user?.uid, refreshSecurityStatus]);

  useEffect(() => {
    const handler = () => refreshVaultStatus();
    window.addEventListener('nongtro-vault-updated', handler);
    return () => window.removeEventListener('nongtro-vault-updated', handler);
  }, [refreshVaultStatus]);

  const updatePreferences = useCallback(
    async (patch: {
      consentAiDiagnosis?: boolean;
      consentLocationWeather?: boolean;
      consentPushAlerts?: boolean;
      stepUpRequiredForTx?: boolean;
    }): Promise<boolean> => {
      const nowIso = new Date().toISOString();
      const nextConsents: PrivacyConsents = {
        ...status.consents,
        ...(typeof patch.consentAiDiagnosis === 'boolean' ? { aiDiagnosis: patch.consentAiDiagnosis } : {}),
        ...(typeof patch.consentLocationWeather === 'boolean' ? { locationWeather: patch.consentLocationWeather } : {}),
        ...(typeof patch.consentPushAlerts === 'boolean' ? { pushAlerts: patch.consentPushAlerts } : {}),
        updatedAt: nowIso,
      };
      try {
        localStorage.setItem(LOCAL_CONSENT_KEY, JSON.stringify(nextConsents));
      } catch {}

      setStatus(prev => ({
        ...prev,
        ...(typeof patch.stepUpRequiredForTx === 'boolean'
          ? { stepUpRequiredForTx: patch.stepUpRequiredForTx }
          : {}),
        consents: nextConsents,
      }));

      if (!user) return true;

      try {
        const headers = {
          'Content-Type': 'application/json',
          ...(await getAuthHeaders()),
        };
        const res = await fetch('/api/security/preferences', {
          method: 'POST',
          headers,
          body: JSON.stringify(patch),
        });
        if (!res.ok) return false;
        await refreshSecurityStatus();
        return true;
      } catch {
        return false;
      }
    },
    [status.consents, user, getAuthHeaders, refreshSecurityStatus]
  );

  const requestSecurityVerification = useCallback(
    async (
      actionKey: string,
      actionLabel: string
    ): Promise<{ verified: boolean; stepUpToken?: string }> => {
      if (!user || !status.totpEnabled) {
        return { verified: true };
      }

      const cached = stepUpCacheRef.current;
      if (
        cached &&
        cached.action === actionKey &&
        cached.expiresAt > Date.now() + 10000
      ) {
        return { verified: true, stepUpToken: cached.token };
      }

      return new Promise(resolve => {
        if (resolverRef.current) {
          resolverRef.current({ verified: false });
        }
        resolverRef.current = resolve;
        setPendingChallenge({ actionKey, actionLabel });
      });
    },
    [user, status.totpEnabled]
  );

  const { t } = useTranslation();

  const submitChallengeCode = useCallback(
    async (code: string): Promise<{ ok: boolean; error?: string }> => {
      if (!pendingChallenge || !user) {
        return { ok: false, error: t('secCtxInvalidSession') };
      }
      try {
        const headers = {
          'Content-Type': 'application/json',
          ...(await getAuthHeaders()),
        };
        const res = await fetch('/api/security/2fa/challenge', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            code: code.trim(),
            action: pendingChallenge.actionKey,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data?.verified) {
          return { ok: false, error: data?.error || t('secCtxInvalidCode') };
        }

        stepUpCacheRef.current = {
          token: data.stepUpToken,
          action: pendingChallenge.actionKey,
          expiresAt: Number(data.expiresAt) || Date.now() + 5 * 60 * 1000,
        };
        const resolve = resolverRef.current;
        resolverRef.current = null;
        setPendingChallenge(null);
        refreshSecurityStatus().catch(() => {});
        resolve?.({ verified: true, stepUpToken: data.stepUpToken });
        return { ok: true };
      } catch {
        return { ok: false, error: t('secCtxServerError') };
      }
    },
    [pendingChallenge, user, getAuthHeaders, refreshSecurityStatus, t]
  );

  const cancelChallenge = useCallback(() => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setPendingChallenge(null);
    resolve?.({ verified: false });
  }, []);

  const toggleRevealPii = useCallback(
    async (label: string) => {
      if (piiRevealed) {
        setPiiRevealed(false);
        return;
      }
      const check = await requestSecurityVerification('reveal_pii', label);
      if (check.verified) {
        setPiiRevealed(true);
      }
    },
    [piiRevealed, requestSecurityVerification]
  );

  return (
    <SecurityContext.Provider
      value={{
        status,
        vaultStatus,
        piiRevealed,
        setPiiRevealed,
        refreshSecurityStatus,
        refreshVaultStatus,
        updatePreferences,
        requestSecurityVerification,
        toggleRevealPii,
        pendingChallenge,
        submitChallengeCode,
        cancelChallenge,
        getAuthHeaders,
      }}
    >
      {children}
    </SecurityContext.Provider>
  );
};

export const useSecurity = (): SecurityContextValue => {
  const ctx = useContext(SecurityContext);
  if (!ctx) {
    throw new Error('useSecurity must be used within a SecurityProvider');
  }
  return ctx;
};
