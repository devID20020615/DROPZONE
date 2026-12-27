import { AppView } from '../core/types';

interface FooterProps {
  onNavigate: (view: AppView) => void;
  disableNavigation?: boolean;
}

export function Footer({ onNavigate, disableNavigation = false }: FooterProps) {
  return (
    <footer className="mt-auto border-t border-[var(--border)] bg-[var(--bg)]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-3 text-center sm:text-left">
          <span className="font-display text-sm font-bold tracking-[-0.01em] text-[var(--ink)]">
            Dropzzone
          </span>
          <span aria-hidden="true" className="hidden sm:inline text-[var(--border-strong)]">
            ·
          </span>
          <span className="text-xs text-[var(--ink-muted)]">
            Direct peer-to-peer WebRTC file sharing
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs">
          <button
            type="button"
            disabled={disableNavigation}
            onClick={() => onNavigate('how-it-works')}
            className="text-[var(--ink-muted)] hover:text-[var(--ink)] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-45"
          >
            How It Works
          </button>
          <button
            type="button"
            disabled={disableNavigation}
            onClick={() => onNavigate('history')}
            className="text-[var(--ink-muted)] hover:text-[var(--ink)] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-45"
          >
            History
          </button>
          <button
            type="button"
            disabled={disableNavigation}
            onClick={() => onNavigate('settings')}
            className="text-[var(--ink-muted)] hover:text-[var(--ink)] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-45"
          >
            Settings
          </button>
          <span aria-hidden="true" className="hidden sm:inline text-[var(--border-strong)]">
            |
          </span>
          <span className="text-[var(--ink-secondary)] font-medium whitespace-nowrap">
            Developed by: <span className="text-[var(--ink)]">Devid Saud</span>
          </span>
        </div>
      </div>
    </footer>
  );
}
