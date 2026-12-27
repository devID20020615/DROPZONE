import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Dropzzone ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4 text-center">
            <h1 className="font-display text-xl font-semibold">Something went wrong</h1>
            <p className="text-sm text-[var(--ink-secondary)]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[42px] px-5 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium cursor-pointer"
            >
              Reload Dropzzone
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
