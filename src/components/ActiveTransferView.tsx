import { CheckCircle2, Loader2, Pause, Play, ShieldCheck, ShieldX, X } from 'lucide-react';
import { DeviceInfo, TransferDirection, TransferProgressSnapshot } from '../core/types';
import { shortenHash } from '../core/IntegrityVerifier';
import { formatBytes, formatDuration, formatEta, formatSpeed } from '../core/utils';
import { DeviceCategoryIcon, FileCategoryIcon } from './Icons';

interface ActiveTransferViewProps {
  direction: TransferDirection;
  myDevice: DeviceInfo;
  peerDevice: DeviceInfo;
  snapshot: TransferProgressSnapshot;
  onTogglePause: () => void;
  onCancel: () => void;
}

export function ActiveTransferView({
  direction,
  myDevice,
  peerDevice,
  snapshot,
  onTogglePause,
  onCancel,
}: ActiveTransferViewProps) {
  const senderDevice = direction === 'sent' ? myDevice : peerDevice;
  const receiverDevice = direction === 'sent' ? peerDevice : myDevice;
  const currentFile = snapshot.files[snapshot.currentFileIndex] || snapshot.files[0];

  const isDirect = snapshot.connectionType === 'Direct P2P';
  const isRelay = snapshot.connectionType === 'TURN Relay';
  const isActive = snapshot.status === 'transferring' && !snapshot.isPaused;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
            {snapshot.isPaused
              ? 'Transfer paused'
              : direction === 'sent'
                ? 'Sending files...'
                : 'Receiving files...'}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--ink-muted)] flex flex-wrap items-center gap-2">
            <span
              className={
                isDirect
                  ? 'text-[var(--success)] font-medium'
                  : isRelay
                    ? 'text-[var(--warning)] font-medium'
                    : 'text-[var(--ink-secondary)]'
              }
            >
              {isRelay ? 'TURN Relay (encrypted)' : snapshot.connectionType}
            </span>
            {snapshot.rttMs !== null && snapshot.rttMs !== undefined && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{snapshot.rttMs} ms RTT</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>DTLS encrypted</span>
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onTogglePause}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-raised)] text-sm font-medium text-[var(--ink)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {snapshot.isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            <span>{snapshot.isPaused ? 'Resume' : 'Pause'}</span>
          </button>

          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-[var(--danger)]/35 bg-[var(--danger-soft)] hover:bg-[var(--danger)]/20 text-[var(--danger)] text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Cancel</span>
          </button>
        </div>
      </div>

      {/* Live device link + progress surface */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 space-y-8">
        {/* Devices schematic */}
        <div className="flex items-center justify-between gap-4 sm:gap-6">
          <div className="flex flex-col items-center gap-2 w-24 sm:w-32 shrink-0">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-[var(--surface-raised)] border border-[var(--border)] flex items-center justify-center text-[var(--ink)]">
              <DeviceCategoryIcon category={senderDevice.category} className="w-6 h-6" />
            </div>
            <p className="text-xs font-medium text-[var(--ink)] truncate max-w-full">
              {senderDevice.name}
            </p>
            <p className="text-[11px] text-[var(--ink-muted)]">Sender</p>
          </div>

          <div className="flex-1 flex flex-col items-center gap-2 min-w-0">
            <svg viewBox="0 0 220 20" className="w-full h-5 text-[var(--accent)]" fill="none" aria-hidden="true">
              <line
                x1="4"
                y1="10"
                x2="216"
                y2="10"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeDasharray="6 6"
                className={isActive ? 'animate-transfer-dash' : ''}
                opacity={snapshot.isPaused ? 0.35 : 1}
              />
            </svg>
            <span className="font-mono text-xs text-[var(--ink-secondary)]">
              {isActive ? formatSpeed(snapshot.speedBps) : snapshot.isPaused ? 'Paused' : 'Negotiating'}
            </span>
          </div>

          <div className="flex flex-col items-center gap-2 w-24 sm:w-32 shrink-0">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-[var(--surface-raised)] border border-[var(--border)] flex items-center justify-center text-[var(--ink)]">
              <DeviceCategoryIcon category={receiverDevice.category} className="w-6 h-6" />
            </div>
            <p className="text-xs font-medium text-[var(--ink)] truncate max-w-full">
              {receiverDevice.name}
            </p>
            <p className="text-[11px] text-[var(--ink-muted)]">Receiver</p>
          </div>
        </div>

        {/* Overall progress bar (compositor-friendly transform scaleX) */}
        <div className="space-y-2.5">
          <div className="flex items-baseline justify-between gap-4">
            <p className="text-sm font-medium text-[var(--ink)] truncate">
              {currentFile ? currentFile.name : 'Preparing transfer...'}
            </p>
            <span className="font-mono text-lg font-semibold text-[var(--ink)] tabular-nums shrink-0">
              {snapshot.percent.toFixed(1)}%
            </span>
          </div>

          <div className="h-2.5 w-full rounded-full bg-[var(--surface-raised)] overflow-hidden">
            <div
              className="h-full w-full bg-[var(--accent)] origin-left transition-transform duration-150"
              style={{ transform: `scaleX(${Math.max(0.005, Math.min(1, snapshot.percent / 100))})` }}
            />
          </div>
        </div>

        {/* Real measured telemetry grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 pt-5 border-t border-[var(--border)]">
          <div>
            <p className="text-xs text-[var(--ink-muted)]">Speed</p>
            <p className="font-mono text-base font-semibold text-[var(--ink)] mt-1 tabular-nums">
              {formatSpeed(snapshot.speedBps)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--ink-muted)]">Transferred</p>
            <p className="font-mono text-base font-semibold text-[var(--ink)] mt-1 tabular-nums">
              {formatBytes(snapshot.transferredBytes)}
              <span className="text-xs font-normal text-[var(--ink-muted)]">
                {' '}
                / {formatBytes(snapshot.totalBytes)}
              </span>
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--ink-muted)]">Remaining</p>
            <p className="font-mono text-base font-semibold text-[var(--ink)] mt-1 tabular-nums">
              {snapshot.isPaused ? 'Paused' : formatEta(snapshot.etaSeconds)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[var(--ink-muted)]">Files · Elapsed</p>
            <p className="font-mono text-base font-semibold text-[var(--ink)] mt-1 tabular-nums">
              {snapshot.completedFilesCount}/{snapshot.totalFiles}
              <span className="text-xs font-normal text-[var(--ink-muted)]">
                {' '}
                · {formatDuration(snapshot.elapsedMs)}
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* File queue */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        <div className="px-5 py-3 border-b border-[var(--border)] text-xs font-medium text-[var(--ink-muted)]">
          Transfer queue ({snapshot.completedFilesCount} of {snapshot.totalFiles} verified)
        </div>
        <ul className="divide-y divide-[var(--border)] max-h-[260px] overflow-y-auto">
          {snapshot.files.map((file) => {
            const pct = file.size > 0 ? Math.min(100, (file.transferredBytes / file.size) * 100) : 100;
            return (
              <li key={file.fileId} className="px-5 py-3.5 flex items-center gap-3.5">
                <FileCategoryIcon
                  category={file.category}
                  className="w-4 h-4 text-[var(--ink-muted)] shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium text-[var(--ink)] truncate">{file.name}</span>
                    <span className="font-mono text-xs text-[var(--ink-muted)] shrink-0 tabular-nums">
                      {file.status === 'completed'
                        ? formatBytes(file.size)
                        : `${pct.toFixed(0)}%`}
                    </span>
                  </div>
                  <div className="text-xs text-[var(--ink-muted)] flex items-center gap-2">
                    {file.status === 'completed' && (
                      <span className="inline-flex items-center gap-1 text-[var(--success)]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Verified
                      </span>
                    )}
                    {file.status === 'verifying' && (
                      <span className="inline-flex items-center gap-1 text-[var(--accent)]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Verifying SHA-256
                      </span>
                    )}
                    {file.status === 'mismatch' && (
                      <span className="inline-flex items-center gap-1 text-[var(--danger)]">
                        <ShieldX className="w-3.5 h-3.5" />
                        Hash mismatch
                      </span>
                    )}
                    {file.status === 'transferring' && (
                      <span>{formatBytes(file.transferredBytes)} of {formatBytes(file.size)}</span>
                    )}
                    {file.status === 'pending' && <span>Queued</span>}
                    {file.sha256 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono inline-flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" />
                          {shortenHash(file.sha256)}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <p className="text-xs text-[var(--ink-muted)] text-center">
        Keep both browser tabs open until verification finishes. Closing a tab ends the session.
      </p>
    </div>
  );
}
