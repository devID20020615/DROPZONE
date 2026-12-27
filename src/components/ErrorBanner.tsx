import { AlertTriangle, RotateCcw, ArrowLeft } from 'lucide-react';
import { DropzoneError } from '../core/types';

interface ErrorBannerProps {
  error: DropzoneError;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  compact?: boolean;
}

export function ErrorBanner({
  error,
  primaryActionLabel = 'Try Again',
  onPrimaryAction,
  secondaryActionLabel = 'Back to Home',
  onSecondaryAction,
  compact = false,
}: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className={`rounded-xl border border-[var(--danger)]/35 bg-[var(--danger-soft)] ${
        compact ? 'p-4' : 'p-6 sm:p-8 max-w-xl mx-auto'
      }`}
    >
      <div className="flex items-start gap-3.5">
        <AlertTriangle className="w-5 h-5 text-[var(--danger)] shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1 space-y-2">
          <h3 className={`font-display font-semibold text-[var(--ink)] ${compact ? 'text-sm' : 'text-lg'}`}>
            {error.title}
          </h3>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">{error.message}</p>
          <p className="text-xs text-[var(--ink-muted)] leading-relaxed">{error.recovery}</p>

          {(onPrimaryAction || onSecondaryAction) && (
            <div className="flex flex-wrap items-center gap-3 pt-2">
              {onPrimaryAction && (
                <button
                  type="button"
                  onClick={onPrimaryAction}
                  className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{primaryActionLabel}</span>
                </button>
              )}
              {onSecondaryAction && (
                <button
                  type="button"
                  onClick={onSecondaryAction}
                  className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-raised)] text-[var(--ink)] text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{secondaryActionLabel}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
