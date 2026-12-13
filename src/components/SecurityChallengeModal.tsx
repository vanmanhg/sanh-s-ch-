import React, { useState } from 'react';
import { ShieldCheck, KeyRound, X, Loader2, AlertCircle } from 'lucide-react';
import { useSecurity } from '../context/SecurityContext';
import { useApp } from '../context/AppContext';

export const SecurityChallengeModal: React.FC = () => {
  const { pendingChallenge, submitChallengeCode, cancelChallenge } = useSecurity();
  const { t } = useApp();
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!pendingChallenge) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    const res = await submitChallengeCode(code.trim());
    setSubmitting(false);
    if (res.ok) {
      setCode('');
      setErrorMsg(null);
    } else {
      setErrorMsg(res.error || t('secChallengeInvalid'));
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white dark:bg-zinc-900 rounded-2xl max-w-md w-full border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                {t('secChallengeTitle')}
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {pendingChallenge.actionLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setCode('');
              setErrorMsg(null);
              cancelChallenge();
            }}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
            {t('secChallengeDesc')}
          </p>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
              <span>{t('secChallengeInputLabel')}</span>
            </label>
            <input
              type="text"
              autoFocus
              required
              value={code}
              onChange={e => setCode(e.target.value)}
              placeholder={t('secChallengePlaceholder')}
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm font-mono tracking-wider text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 tabular-nums"
            />
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setCode('');
                setErrorMsg(null);
                cancelChallenge();
              }}
              className="px-4 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-xs font-bold hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting || !code.trim()}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{t('secChallengeConfirmBtn')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
