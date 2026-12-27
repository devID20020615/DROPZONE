import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Moon,
  Sun,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  AppSettings,
  ChunkSizeOption,
  DeviceInfo,
  DiagnosticCheck,
  DownloadPreference,
  ThemeMode,
} from '../core/types';
import { supportsFileSystemAccess } from '../core/DeviceManager';
import { ConnectionDiagnostics } from '../core/ConnectionDiagnostics';
import { isValidTurnUrl } from '../core/utils';

interface SettingsViewProps {
  settings: AppSettings;
  deviceInfo: DeviceInfo;
  historyCount: number;
  onUpdateSettings: (next: AppSettings) => void;
  onClearHistory: () => void;
}

export function SettingsView({
  settings,
  deviceInfo,
  historyCount,
  onUpdateSettings,
  onClearHistory,
}: SettingsViewProps) {
  const [checks, setChecks] = useState<DiagnosticCheck[]>([]);
  const [runningDiag, setRunningDiag] = useState(false);
  const [turnError, setTurnError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const fsaSupported = supportsFileSystemAccess();

  const patch = (partial: Partial<AppSettings>) => {
    onUpdateSettings({ ...settings, ...partial });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1400);
  };

  const updateTurn = (partial: Partial<AppSettings['turn']>) => {
    const nextTurn = { ...settings.turn, ...partial };
    if (nextTurn.enabled && nextTurn.url.trim() && !isValidTurnUrl(nextTurn.url)) {
      setTurnError('Use a valid TURN/STUN URL such as turn:turn.example.com:3478 or turns:turn.example.com:5349.');
    } else {
      setTurnError(null);
    }
    patch({ turn: nextTurn });
  };

  const runDiagnostics = async () => {
    setRunningDiag(true);
    try {
      const results = await ConnectionDiagnostics.runAll(settings.turn, settings.usePublicRelay);
      setChecks(results);
    } finally {
      setRunningDiag(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
            Settings
          </h1>
          <p className="text-sm text-[var(--ink-muted)]">
            Preferences stay locally in this browser.
          </p>
        </div>
        {savedNotice && (
          <span className="text-xs font-medium text-[var(--success)]">Saved</span>
        )}
      </div>

      {/* Device Identity */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
        <h2 className="font-display text-base font-semibold text-[var(--ink)]">Device identity</h2>
        <div className="space-y-2">
          <label htmlFor="device-name-input" className="block text-sm text-[var(--ink-secondary)]">
            Display name shown during pairing
          </label>
          <input
            id="device-name-input"
            type="text"
            maxLength={48}
            value={settings.deviceName}
            onChange={(e) => patch({ deviceName: e.target.value })}
            placeholder="My Device"
            className="w-full max-w-md min-h-[44px] px-3.5 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>
        <p className="text-xs text-[var(--ink-muted)]">
          Detected: {deviceInfo.platform} · {deviceInfo.browser} · {deviceInfo.category} · Temporary ID{' '}
          <span className="font-mono">{deviceInfo.tempId}</span>
        </p>
      </section>

      {/* Appearance */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
        <h2 className="font-display text-base font-semibold text-[var(--ink)]">Appearance</h2>
        <div className="inline-flex p-1 rounded-lg bg-[var(--surface-raised)] border border-[var(--border)]">
          {([
            { id: 'dark', label: 'Dark', icon: Moon },
            { id: 'light', label: 'Light', icon: Sun },
          ] as Array<{ id: ThemeMode; label: string; icon: typeof Moon }>).map((opt) => {
            const Icon = opt.icon;
            const active = settings.theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => patch({ theme: opt.id })}
                className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--surface)] text-[var(--ink)] border border-[var(--border)]'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink)] border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Transfer Preferences */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5">
        <h2 className="font-display text-base font-semibold text-[var(--ink)]">
          Transfer preferences
        </h2>

        <div className="space-y-2">
          <label className="block text-sm text-[var(--ink-secondary)]">
            Default download mode (Receiver)
          </label>
          <div className="inline-flex p-1 rounded-lg bg-[var(--surface-raised)] border border-[var(--border)]">
            {([
              { id: 'stream', label: 'Direct to Disk', disabled: !fsaSupported },
              { id: 'blob', label: 'Browser Download', disabled: false },
            ] as Array<{ id: DownloadPreference; label: string; disabled: boolean }>).map((opt) => {
              const active = settings.downloadPreference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={opt.disabled}
                  onClick={() => patch({ downloadPreference: opt.id })}
                  className={`min-h-[40px] px-4 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    active
                      ? 'bg-[var(--surface)] text-[var(--ink)] border border-[var(--border)]'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink)] border border-transparent'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          {!fsaSupported && (
            <p className="text-xs text-[var(--ink-muted)]">
              Direct-to-disk streaming requires Chrome, Edge, or Opera on desktop. Browser Download
              is active on this browser.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <label className="block text-sm text-[var(--ink-secondary)]">
            Binary chunk size
          </label>
          <div className="inline-flex flex-wrap p-1 gap-1 rounded-lg bg-[var(--surface-raised)] border border-[var(--border)]">
            {([
              { size: 65536 as ChunkSizeOption, label: '64 KB' },
              { size: 131072 as ChunkSizeOption, label: '128 KB' },
              { size: 196608 as ChunkSizeOption, label: '192 KB Turbo' },
              { size: 245760 as ChunkSizeOption, label: '240 KB Max' },
            ]).map((opt) => (
              <button
                key={opt.size}
                type="button"
                onClick={() => patch({ chunkSize: opt.size })}
                className={`min-h-[40px] px-3.5 py-2 rounded-md font-mono text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  settings.chunkSize === opt.size
                    ? 'bg-[var(--surface)] text-[var(--ink)] border border-[var(--border)]'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink)] border border-transparent'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-[var(--ink-muted)]">
            Auto-capped to your browser WebRTC SCTP limit. 192 KB Turbo delivers peak LAN and Wi-Fi speeds with 2 MB read-ahead pipelining.
          </p>
        </div>

        <div className="pt-3 border-t border-[var(--border)] flex items-start justify-between gap-4">
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-[var(--ink)]">Auto-accept incoming transfers</p>
            <p className="text-xs text-[var(--ink-muted)]">
              Always disabled by default so every incoming file requires your explicit approval.
            </p>
          </div>
          <span className="font-mono text-xs text-[var(--ink-muted)] shrink-0 pt-0.5">Off</span>
        </div>
      </section>

      {/* Mobile data & cross-network relay fallback */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-[var(--ink)]">
              Mobile data &amp; cross-network relay
            </h2>
            <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
              Automatically falls back to a public Open Relay TURN server on ports 80/443 (UDP, TCP
              &amp; TLS) when 4G/5G mobile carrier NAT or strict firewalls block direct P2P links.
              Direct peer-to-peer is always attempted first. Relayed traffic stays DTLS-encrypted
              with zero file storage, though speeds depend on shared relay capacity.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 shrink-0 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.usePublicRelay}
              onChange={(e) => patch({ usePublicRelay: e.target.checked })}
              className="w-4 h-4 accent-[var(--accent)]"
            />
            <span className="text-sm text-[var(--ink)]">Enable</span>
          </label>
        </div>

        <div className="pt-5 border-t border-[var(--border)] flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-[var(--ink)]">
              Optional custom TURN relay
            </h2>
            <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
              For heavy daily mobile transfers or guaranteed uptime, add your own private TURN
              server. It takes priority over the shared public relay.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 shrink-0 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.turn.enabled}
              onChange={(e) => updateTurn({ enabled: e.target.checked })}
              className="w-4 h-4 accent-[var(--accent)]"
            />
            <span className="text-sm text-[var(--ink)]">Enable</span>
          </label>
        </div>

        <div className={`space-y-4 ${settings.turn.enabled ? '' : 'opacity-55'}`}>
          <div className="space-y-1.5">
            <label htmlFor="turn-url" className="block text-xs font-medium text-[var(--ink-secondary)]">
              TURN server URL
            </label>
            <input
              id="turn-url"
              type="text"
              disabled={!settings.turn.enabled}
              value={settings.turn.url}
              onChange={(e) => updateTurn({ url: e.target.value })}
              placeholder="turn:turn.yourdomain.com:3478"
              className="w-full min-h-[42px] px-3.5 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] font-mono text-xs text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none disabled:cursor-not-allowed"
            />
            {turnError && <p className="text-xs text-[var(--danger)]">{turnError}</p>}
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="turn-user" className="block text-xs font-medium text-[var(--ink-secondary)]">
                Username
              </label>
              <input
                id="turn-user"
                type="text"
                disabled={!settings.turn.enabled}
                value={settings.turn.username}
                onChange={(e) => updateTurn({ username: e.target.value })}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] font-mono text-xs text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none disabled:cursor-not-allowed"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="turn-cred" className="block text-xs font-medium text-[var(--ink-secondary)]">
                Credential
              </label>
              <input
                id="turn-cred"
                type="password"
                disabled={!settings.turn.enabled}
                value={settings.turn.credential}
                onChange={(e) => updateTurn({ credential: e.target.value })}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] font-mono text-xs text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none disabled:cursor-not-allowed"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Connection Diagnostics */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-[var(--ink)]">
              Connection diagnostics
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              Tests WebRTC, Firestore signaling, STUN/TURN candidate gathering, and browser APIs.
            </p>
          </div>
          <button
            type="button"
            disabled={runningDiag}
            onClick={runDiagnostics}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {runningDiag ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Running checks...</span>
              </>
            ) : (
              <>
                <Activity className="w-4 h-4" />
                <span>Run diagnostics</span>
              </>
            )}
          </button>
        </div>

        {checks.length > 0 && (
          <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)] pt-2">
            {checks.map((c) => (
              <li key={c.id} className="py-3 flex items-start gap-3">
                {c.status === 'pass' && (
                  <CheckCircle2 className="w-4 h-4 text-[var(--success)] shrink-0 mt-0.5" />
                )}
                {c.status === 'warn' && (
                  <AlertTriangle className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
                )}
                {c.status === 'fail' && (
                  <XCircle className="w-4 h-4 text-[var(--danger)] shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-medium text-[var(--ink)]">{c.label}</p>
                  <p className="text-xs text-[var(--ink-muted)] leading-relaxed">{c.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Data & Privacy */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
        <h2 className="font-display text-base font-semibold text-[var(--ink)]">
          Privacy, data &amp; about
        </h2>
        <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
          Dropzzone transfers files directly between peers over DTLS-encrypted WebRTC DataChannels.
          Signaling documents in Firestore carry pairing and connection handshake metadata only and
          are cleaned up after transfers end. WebRTC transport encryption does not eliminate every
          possible signaling-layer threat—verify device names and file details before accepting.
        </p>

        <div className="pt-3 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-[var(--ink-muted)]">
            Local history records stored: <span className="font-mono text-[var(--ink)]">{historyCount}</span>
          </p>

          {confirmClear ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClearHistory();
                  setConfirmClear(false);
                }}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[var(--danger)] text-white text-xs font-medium cursor-pointer"
              >
                Confirm clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[var(--border-strong)] text-xs font-medium text-[var(--ink-secondary)] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={historyCount === 0}
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] hover:border-[var(--danger)]/40 text-xs font-medium text-[var(--ink-secondary)] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear transfer history</span>
            </button>
          )}
        </div>

        <p className="text-xs text-[var(--ink-muted)] pt-2">
          Dropzzone · Cross-platform peer-to-peer WebRTC file sharing.
        </p>
      </section>
    </div>
  );
}
