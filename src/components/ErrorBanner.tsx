import { AlertCircle, AlertTriangle, RefreshCw, X } from 'lucide-react';
import type { TokiError } from '../types/toki';

interface ErrorBannerProps {
  error: TokiError;
  onRetry?: () => void;
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
  onDismiss: () => void;
}

export function ErrorBanner({ error, onRetry, secondaryAction, onDismiss }: ErrorBannerProps) {
  const isRateOrQuota = error.code === 'QUOTA_EXCEEDED' || error.code === 'RATE_LIMITED';

  return (
    <div
      role="alert"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
        isRateOrQuota
          ? 'border-amber-400/35 bg-amber-950/35 text-amber-100'
          : 'border-rose-500/30 bg-rose-950/35 text-rose-100'
      }`}
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        {isRateOrQuota ? (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
        ) : (
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
        )}
        <p className="leading-relaxed">{error.message}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {secondaryAction && (
          <button
            type="button"
            onClick={secondaryAction.onClick}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/[0.12] whitespace-nowrap cursor-pointer"
          >
            {secondaryAction.label}
          </button>
        )}
        {error.retryable && onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              isRateOrQuota
                ? 'bg-amber-400/20 text-amber-100 hover:bg-amber-400/35'
                : 'bg-rose-500/20 text-rose-100 hover:bg-rose-500/35'
            }`}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            আবার চেষ্টা
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="বার্তা বন্ধ করুন"
          className={`inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl transition-colors hover:bg-white/10 hover:text-white cursor-pointer ${
            isRateOrQuota ? 'text-amber-300' : 'text-rose-300'
          }`}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
