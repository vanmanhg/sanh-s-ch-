import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  RotateCw,
  Sprout,
  X,
} from 'lucide-react';

// ============================================================================
// Brand Identity Lockup
// ============================================================================
interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 'md', className = '' }) => {
  const boxClass =
    size === 'sm'
      ? 'w-8 h-8 rounded-lg'
      : size === 'lg'
      ? 'w-11 h-11 rounded-2xl'
      : 'w-9 h-9 rounded-xl';
  const iconClass =
    size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-5 h-5';

  return (
    <span
      className={`inline-flex items-center justify-center bg-emerald-600 dark:bg-emerald-500 text-white shrink-0 ${boxClass} ${className}`}
      aria-hidden="true"
    >
      <Sprout className={iconClass} />
    </span>
  );
};

// ============================================================================
// Card Primitive (Single-Elevation, 1px Hairline Border)
// ============================================================================
type CardTone = 'default' | 'water' | 'weather' | 'warning' | 'danger';

interface AppCardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md' | 'lg';
  muted?: boolean;
  tone?: CardTone;
}

export const AppCard: React.FC<AppCardProps> = ({
  children,
  padding = 'md',
  muted = false,
  tone = 'default',
  className = '',
  ...rest
}) => {
  const padClass =
    padding === 'none'
      ? ''
      : padding === 'sm'
      ? 'p-3.5 sm:p-4'
      : padding === 'lg'
      ? 'p-5 sm:p-6'
      : 'p-4 sm:p-5';

  const toneClasses: Record<CardTone, string> = {
    default: muted
      ? 'border-slate-200 dark:border-[#232d3b] bg-slate-50 dark:bg-[#18202b]'
      : 'border-slate-200 dark:border-[#232d3b] bg-white dark:bg-[#11161d]',
    water:
      'border-sky-300 dark:border-sky-400/50 bg-sky-50/90 dark:bg-[#0b2538]',
    weather:
      'border-slate-200 dark:border-[#2d3b4e] bg-white dark:bg-[#121923]',
    warning:
      'border-amber-300 dark:border-amber-500/55 bg-amber-50/90 dark:bg-[#241608]',
    danger:
      'border-rose-300 dark:border-rose-500/55 bg-rose-50/90 dark:bg-[#2a0d16]',
  };

  return (
    <div
      className={`rounded-2xl border ${toneClasses[tone]} ${padClass} transition-colors ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};

// ============================================================================
// Button Primitive (Accessible Touch Targets & Consistent Padding)
// ============================================================================
type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'outline'
  | 'ghost'
  | 'danger'
  | 'water'
  | 'warning';
type ButtonSize = 'sm' | 'md' | 'lg';

interface AppButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: React.ReactNode;
}

export const AppButton: React.FC<AppButtonProps> = ({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  children,
  className = '',
  disabled,
  type = 'button',
  ...rest
}) => {
  const variantClasses: Record<ButtonVariant, string> = {
    primary:
      'bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white border border-transparent dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:text-slate-950',
    secondary:
      'bg-slate-100 hover:bg-slate-200 text-slate-900 border border-transparent dark:bg-[#1d2633] dark:hover:bg-[#263244] dark:text-slate-100',
    outline:
      'bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 dark:bg-[#161d27] dark:hover:bg-[#1f2937] dark:text-slate-100 dark:border-slate-600',
    ghost:
      'bg-transparent hover:bg-slate-100 text-slate-700 border border-transparent dark:hover:bg-[#1d2633] dark:text-slate-200',
    danger:
      'bg-rose-600 hover:bg-rose-700 text-white border border-transparent dark:bg-rose-500 dark:hover:bg-rose-400 dark:text-white',
    water:
      'bg-sky-600 hover:bg-sky-700 text-white border border-transparent dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950',
    warning:
      'bg-amber-600 hover:bg-amber-700 text-white border border-transparent dark:bg-amber-400 dark:hover:bg-amber-300 dark:text-slate-950',
  };

  const sizeClasses: Record<ButtonSize, string> = {
    sm: 'min-h-[38px] px-3.5 py-1.5 text-xs rounded-xl gap-1.5',
    md: 'min-h-[42px] px-4 py-2 text-xs sm:text-sm rounded-xl gap-2',
    lg: 'min-h-[46px] px-5 py-2.5 text-sm rounded-xl gap-2',
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950 disabled:opacity-55 disabled:cursor-not-allowed ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : icon}
      {children}
    </button>
  );
};

// ============================================================================
// Form Input & Select Primitives
// ============================================================================
interface AppInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const AppInput: React.FC<AppInputProps> = ({
  label,
  hint,
  error,
  id,
  className = '',
  ...rest
}) => {
  const inputId = id || React.useId();
  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-xs font-semibold text-slate-700 dark:text-zinc-200"
        >
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl border text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-600 dark:focus:border-emerald-400 ${
          error
            ? 'border-rose-400 dark:border-rose-500'
            : 'border-slate-200 dark:border-zinc-700'
        } ${className}`}
        {...rest}
      />
      {error ? (
        <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
      ) : hint ? (
        <p className="text-xs text-slate-500 dark:text-zinc-400">{hint}</p>
      ) : null}
    </div>
  );
};

interface AppSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
}

export const AppSelect: React.FC<AppSelectProps> = ({
  label,
  id,
  children,
  className = '',
  ...rest
}) => {
  const selectId = id || React.useId();
  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={selectId}
          className="block text-xs font-semibold text-slate-700 dark:text-zinc-200"
        >
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-600 dark:focus:border-emerald-400 ${className}`}
        {...rest}
      >
        {children}
      </select>
    </div>
  );
};

// ============================================================================
// Modal Primitive (Responsive Bottom Sheet on Mobile, Centered Dialog on Desktop)
// ============================================================================
interface AppModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
}

export const AppModal: React.FC<AppModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidthClass = 'max-w-lg',
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        className={`relative z-10 w-full ${maxWidthClass} bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-zinc-800 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 dark:text-zinc-100 truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[40px] min-w-[40px] rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1">{children}</div>

        {footer && (
          <div className="px-5 py-3.5 border-t border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/50 flex items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// Navigation Item & Section Header
// ============================================================================
interface AppNavItemProps {
  active?: boolean;
  icon: React.ReactNode;
  label: string;
  badge?: string | null;
  onClick: () => void;
}

export const AppNavItem: React.FC<AppNavItemProps> = ({
  active = false,
  icon,
  label,
  badge,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
      active
        ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-zinc-950 font-bold'
        : 'text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100'
    }`}
  >
    <span className="shrink-0">{icon}</span>
    <span>{label}</span>
    {badge && (
      <span
        className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full tabular-nums ${
          active
            ? 'bg-white text-emerald-800 dark:bg-zinc-950 dark:text-emerald-300'
            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
        }`}
      >
        {badge}
      </span>
    )}
  </button>
);

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  subtitle,
  action,
}) => (
  <div className="flex items-start justify-between gap-3">
    <div className="min-w-0">
      <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-zinc-100">
        {title}
      </h2>
      {subtitle && (
        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
          {subtitle}
        </p>
      )}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

// ============================================================================
// Async UI States: LoadingState, EmptyState, ErrorState
// ============================================================================
interface LoadingStateProps {
  label?: string;
  rows?: number;
}

export const LoadingState: React.FC<LoadingStateProps> = ({
  label,
  rows = 3,
}) => (
  <div className="space-y-2.5 py-2" role="status" aria-live="polite">
    {Array.from({ length: rows }).map((_, idx) => (
      <div
        key={idx}
        className="h-11 rounded-xl bg-slate-100 dark:bg-zinc-800/70 animate-pulse"
      />
    ))}
    {label && (
      <p className="text-xs text-slate-500 dark:text-zinc-400 text-center pt-1">
        {label}
      </p>
    )}
  </div>
);

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}) => (
  <div className="flex flex-col items-center justify-center text-center py-8 px-4 rounded-xl border border-dashed border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/40">
    {icon && (
      <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-3">
        {icon}
      </div>
    )}
    <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
      {title}
    </h3>
    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 max-w-sm leading-relaxed">
      {description}
    </p>
    {actionLabel && onAction && (
      <div className="mt-4">
        <AppButton size="sm" onClick={onAction}>
          {actionLabel}
        </AppButton>
      </div>
    )}
  </div>
);

interface ErrorStateProps {
  title: string;
  description: string;
  retryLabel?: string;
  onRetry?: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title,
  description,
  retryLabel,
  onRetry,
}) => (
  <div
    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30"
    role="alert"
  >
    <div className="flex items-start gap-3 min-w-0">
      <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
      <div className="min-w-0">
        <h3 className="text-xs sm:text-sm font-bold text-rose-900 dark:text-rose-200">
          {title}
        </h3>
        <p className="text-xs text-rose-700 dark:text-rose-300 mt-0.5 break-words">
          {description}
        </p>
      </div>
    </div>
    {retryLabel && onRetry && (
      <AppButton
        size="sm"
        variant="outline"
        onClick={onRetry}
        icon={<RotateCw className="w-3.5 h-3.5" />}
      >
        {retryLabel}
      </AppButton>
    )}
  </div>
);

// ============================================================================
// Resilient Image (Zero-Broken-Image Policy)
// ============================================================================
interface ResilientImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export const ResilientImage: React.FC<ResilientImageProps> = ({
  src,
  alt,
  className = '',
  fallbackLabel,
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-emerald-50 to-slate-100 dark:from-emerald-950/50 dark:to-zinc-800 text-emerald-700 dark:text-emerald-300 p-2 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Sprout className="w-5 h-5 opacity-80" />
        {fallbackLabel && (
          <span className="text-[10px] font-semibold mt-1 text-center line-clamp-1">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
