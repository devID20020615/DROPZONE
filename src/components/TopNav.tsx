import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { AppView } from '../core/types';

interface TopNavProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  disableNavigation?: boolean;
}

const NAV_LINKS: Array<{ label: string; view: AppView }> = [
  { label: 'How It Works', view: 'how-it-works' },
  { label: 'History', view: 'history' },
  { label: 'Settings', view: 'settings' },
];

export function TopNav({ activeView, onNavigate, disableNavigation = false }: TopNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (view: AppView) => {
    setMobileOpen(false);
    onNavigate(view);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur-md">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => !disableNavigation && handleNav('home')}
          className={`flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 ${
            disableNavigation ? 'opacity-80 cursor-default' : 'cursor-pointer'
          }`}
        >
          <span className="font-display text-lg font-bold tracking-[-0.015em] text-[var(--ink)]">
            Dropzzone
          </span>
        </button>

        {/* Zone 2: Concise single-line nav links */}
        <nav aria-label="Primary" className="hidden md:flex items-center gap-7">
          {NAV_LINKS.map((link) => {
            const isActive = activeView === link.view;
            return (
              <button
                key={link.view}
                type="button"
                disabled={disableNavigation}
                onClick={() => handleNav(link.view)}
                className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  isActive
                    ? 'text-[var(--ink)] border-[var(--accent)]'
                    : 'text-[var(--ink-secondary)] border-transparent hover:text-[var(--ink)] hover:border-[var(--border-strong)]'
                }`}
              >
                {link.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={disableNavigation}
            onClick={() => handleNav('send')}
            className="hidden sm:inline-flex items-center justify-center min-h-[38px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            Send Files
          </button>

          <button
            type="button"
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            disabled={disableNavigation}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-raised)] transition-colors cursor-pointer disabled:opacity-45"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile slide-down drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 space-y-1">
          {NAV_LINKS.map((link) => {
            const isActive = activeView === link.view;
            return (
              <button
                key={link.view}
                type="button"
                onClick={() => handleNav(link.view)}
                className={`w-full text-left px-3 py-3 min-h-[44px] rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--ink)]'
                }`}
              >
                {link.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => handleNav('send')}
            className="w-full mt-2 min-h-[44px] px-4 py-2.5 rounded-lg bg-[var(--accent)] text-white text-sm font-medium"
          >
            Send Files
          </button>
        </div>
      )}
    </header>
  );
}
