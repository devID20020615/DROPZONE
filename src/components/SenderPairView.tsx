import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Link2,
  Loader2,
  Lock,
  Pause,
  Play,
  ShieldCheck,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import {
  DeviceInfo,
  PairingSession,
  PeerSessionRecord,
  TransferProgressSnapshot,
} from '../core/types';
import { QRCodeManager } from '../core/QRCodeManager';
import { formatBytes, formatCountdown, formatEta, formatPairingCode, formatSpeed } from '../core/utils';
import { DeviceCategoryIcon } from './Icons';

interface SenderPairViewProps {
  session: PairingSession;
  pairingUrl: string;
  myDevice: DeviceInfo;
  peers: PeerSessionRecord[];
  peerSnapshots: Record<string, TransferProgressSnapshot>;
  onApprovePeer: (peerId: string) => void;
  onApproveAll: () => void;
  onDeclinePeer: (peerId: string) => void;
  onTogglePeerPause: (peerId: string) => void;
  onCancelPeer: (peerId: string) => void;
  onToggleRoomLock: () => void;
  onToggleAllowMulti: () => void;
  onDone: () => void;
  onCancelSession: () => void;
}

export function SenderPairView({
  session,
  pairingUrl,
  peers,
  peerSnapshots,
  onApprovePeer,
  onApproveAll,
  onDeclinePeer,
  onTogglePeerPause,
  onCancelPeer,
  onToggleRoomLock,
  onToggleAllowMulti,
  onDone,
  onCancelSession,
}: SenderPairViewProps) {
  const [qrUrl, setQrUrl] = useState<string>('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [remainingMs, setRemainingMs] = useState(() => Math.max(0, session.expiresAtMs - Date.now()));

  useEffect(() => {
    let active = true;
    QRCodeManager.generateDataUrl(pairingUrl, false)
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) setQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [pairingUrl]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setRemainingMs(Math.max(0, session.expiresAtMs - Date.now()));
    }, 500);
    return () => clearInterval(interval);
  }, [session.expiresAtMs]);

  const copyText = async (value: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(value);
      if (type === 'code') {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 1800);
      } else {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 1800);
      }
    } catch {
      // Clipboard blocked
    }
  };

  const pendingPeers = peers.filter(
    (p) => p.status === 'paired' || p.status === 'receiver_accepted',
  );
  const activeOrDonePeers = peers.filter(
    (p) => p.status !== 'declined' && p.status !== 'cancelled',
  );
  const completedCount = activeOrDonePeers.filter(
    (p) => peerSnapshots[p.peerId]?.status === 'completed' || p.status === 'completed',
  ).length;
  const anyActiveTransfer = Object.values(peerSnapshots).some(
    (s) => s.status === 'transferring' || s.status === 'verifying' || s.status === 'paused',
  );
  const showQrPanel = session.allowMulti || activeOrDonePeers.length === 0;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
            {session.allowMulti ? 'Multi-device sharing room' : activeOrDonePeers.length > 0 ? 'Device ready to connect' : 'Ready to share'}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--ink-muted)] flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              {session.totalFiles} {session.totalFiles === 1 ? 'file' : 'files'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{formatBytes(session.totalBytes)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[var(--ink-secondary)]">
              Expires in {formatCountdown(remainingMs)}
            </span>
            {activeOrDonePeers.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[var(--accent)] font-medium">
                  {activeOrDonePeers.length}/{session.maxPeers || 6} devices
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {completedCount > 0 && !anyActiveTransfer && (
            <button
              type="button"
              onClick={onDone}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Finish</span>
            </button>
          )}
          <button
            type="button"
            onClick={onCancelSession}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] hover:border-[var(--danger)]/40 text-sm font-medium text-[var(--ink-secondary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Close room</span>
          </button>
        </div>
      </div>

      {/* Room controls strip */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-sm text-[var(--ink-secondary)]">
          <Users className="w-4 h-4 text-[var(--accent)] shrink-0" />
          <span>
            {session.allowMulti
              ? `Open for up to ${session.maxPeers || 6} receivers`
              : 'Single-device mode'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleAllowMulti}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--surface-raised)] text-xs font-medium text-[var(--ink)] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Users className="w-3.5 h-3.5" />
            <span>{session.allowMulti ? 'Switch to 1 device' : 'Allow more devices'}</span>
          </button>

          {session.allowMulti && (
            <button
              type="button"
              onClick={onToggleRoomLock}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--surface-raised)] text-xs font-medium text-[var(--ink)] transition-colors whitespace-nowrap cursor-pointer"
            >
              {session.roomLocked ? (
                <>
                  <Unlock className="w-3.5 h-3.5 text-[var(--warning)]" />
                  <span>Unlock room</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>Lock room</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* QR & 6-Digit Pairing Panel */}
      {showQrPanel && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 grid md:grid-cols-12 gap-8 items-center">
          <div className="md:col-span-5 flex flex-col items-center">
            <div className="w-52 h-52 sm:w-56 sm:h-56 rounded-xl bg-white p-3 border border-[var(--border)] flex items-center justify-center">
              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt="Pairing QR code"
                  className="w-full h-full object-contain rounded-sm"
                />
              ) : (
                <Loader2 className="w-6 h-6 text-[#111318] animate-spin" />
              )}
            </div>
            <p className="text-xs text-[var(--ink-muted)] mt-3 text-center">
              {session.roomLocked
                ? 'Room is locked to new devices.'
                : 'Scan this code with any receiving device.'}
            </p>
          </div>

          <div className="md:col-span-7 flex flex-col items-center md:items-start text-center md:text-left space-y-5">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--ink-muted)]">
                {session.allowMulti ? 'Shared room pairing code' : 'Or enter this pairing code'}
              </p>
              <div className="font-mono text-4xl sm:text-5xl font-semibold tracking-[0.12em] text-[var(--ink)] select-all tabular-nums">
                {formatPairingCode(session.code)}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5">
              <button
                type="button"
                onClick={() => copyText(session.code, 'code')}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg bg-[var(--surface-raised)] hover:bg-[var(--border)] border border-[var(--border)] text-sm font-medium text-[var(--ink)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-4 h-4 text-[var(--success)]" />
                    <span>Code copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy code</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => copyText(pairingUrl, 'link')}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-[var(--border-strong)] bg-transparent hover:bg-[var(--surface-raised)] text-sm font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-4 h-4 text-[var(--success)]" />
                    <span>Link copied</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-4 h-4" />
                    <span>Copy link</span>
                  </>
                )}
              </button>
            </div>

            <div className="pt-4 border-t border-[var(--border)] w-full flex items-center justify-center md:justify-start gap-2.5 text-sm text-[var(--ink-secondary)]">
              <span className="w-2 h-2 rounded-full bg-[var(--accent)] animate-subtle-pulse shrink-0" />
              <span>
                {activeOrDonePeers.length === 0
                  ? 'Waiting for devices to join...'
                  : 'Listening for additional receivers...'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Joined / Active Devices Queue */}
      {activeOrDonePeers.length > 0 && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium text-[var(--ink-muted)]">
              Connected devices ({activeOrDonePeers.length})
            </span>
            {pendingPeers.length > 1 && (
              <button
                type="button"
                onClick={onApproveAll}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Approve all ({pendingPeers.length})</span>
              </button>
            )}
          </div>

          <ul className="divide-y divide-[var(--border)]">
            {activeOrDonePeers.map((peer) => {
              const snap = peerSnapshots[peer.peerId];
              const awaitingApproval =
                peer.status === 'paired' || peer.status === 'receiver_accepted';
              const isConnecting =
                (peer.status === 'sender_approved' || peer.status === 'ready') && !snap;
              const isDone = snap?.status === 'completed' || peer.status === 'completed';

              return (
                <li key={peer.peerId} className="p-5 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-[var(--surface-raised)] border border-[var(--border)] flex items-center justify-center text-[var(--ink)] shrink-0">
                        <DeviceCategoryIcon
                          category={peer.receiverDevice.category}
                          className="w-5 h-5"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--ink)] truncate">
                          {peer.receiverDevice.name}
                        </p>
                        <p className="text-xs text-[var(--ink-muted)] flex flex-wrap items-center gap-x-2">
                          <span>
                            {peer.receiverDevice.platform} · {peer.receiverDevice.browser}
                          </span>
                          {snap && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  snap.connectionType === 'Direct P2P'
                                    ? 'text-[var(--success)] font-medium'
                                    : snap.connectionType === 'TURN Relay'
                                      ? 'text-[var(--warning)] font-medium'
                                      : ''
                                }
                              >
                                {snap.connectionType}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Action buttons per peer */}
                    <div className="flex items-center gap-2 shrink-0">
                      {awaitingApproval && (
                        <>
                          <button
                            type="button"
                            onClick={() => onApprovePeer(peer.peerId)}
                            className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Approve &amp; Send</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeclinePeer(peer.peerId)}
                            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] text-xs font-medium text-[var(--ink-secondary)] whitespace-nowrap cursor-pointer"
                          >
                            <span>Decline</span>
                          </button>
                        </>
                      )}

                      {isConnecting && (
                        <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
                          <span>Linking (direct or mobile relay)...</span>
                        </span>
                      )}

                      {snap && !isDone && snap.status !== 'failed' && snap.status !== 'cancelled' && (
                        <>
                          <button
                            type="button"
                            onClick={() => onTogglePeerPause(peer.peerId)}
                            className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--surface-raised)] text-xs font-medium text-[var(--ink)] cursor-pointer"
                          >
                            {snap.isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                            <span>{snap.isPaused ? 'Resume' : 'Pause'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onCancelPeer(peer.peerId)}
                            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[var(--danger)]/35 bg-[var(--danger-soft)] text-[var(--danger)] cursor-pointer"
                            aria-label="Cancel transfer to device"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </>
                      )}

                      {isDone && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--success)]">
                          <ShieldCheck className="w-4 h-4" />
                          <span>Verified</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Per-peer live progress bar */}
                  {snap && (
                    <div className="space-y-1.5">
                      <div className="h-2 w-full rounded-full bg-[var(--surface-raised)] overflow-hidden">
                        <div
                          className={`h-full w-full origin-left transition-transform duration-150 ${
                            isDone ? 'bg-[var(--success)]' : 'bg-[var(--accent)]'
                          }`}
                          style={{
                            transform: `scaleX(${Math.max(0.01, Math.min(1, snap.percent / 100))})`,
                          }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                        <span>
                          {snap.percent.toFixed(1)}% · {formatBytes(snap.transferredBytes)} / {formatBytes(snap.totalBytes)}
                        </span>
                        <span>
                          {isDone
                            ? `Avg ${formatSpeed(snap.averageSpeedBps)}`
                            : snap.isPaused
                              ? 'Paused'
                              : `${formatSpeed(snap.speedBps)} · ${formatEta(snap.etaSeconds)}`}
                        </span>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
