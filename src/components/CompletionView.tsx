import { useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  History,
  ShieldCheck,
} from 'lucide-react';
import { TransferDirection, TransferProgressSnapshot } from '../core/types';
import { shortenHash } from '../core/IntegrityVerifier';
import { formatBytes, formatDuration, formatSpeed, sanitizeFilename } from '../core/utils';
import { FileCategoryIcon } from './Icons';

interface CompletionViewProps {
  direction: TransferDirection;
  peerName: string;
  snapshot: TransferProgressSnapshot;
  onSendMore: () => void;
  onReceiveAnother?: () => void;
  onViewHistory: () => void;
}

export function CompletionView({
  direction,
  peerName,
  snapshot,
  onSendMore,
  onReceiveAnother,
  onViewHistory,
}: CompletionViewProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyHash = async (fileId: string, hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedId(fileId);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const anyDirectDisk = snapshot.files.some((f) => f.savedDirectlyToDisk);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-16 space-y-8">
      <div className="text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-full bg-[var(--success-soft)] text-[var(--success)] flex items-center justify-center">
          <CheckCircle2 className="w-7 h-7" />
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
          {direction === 'sent' ? 'Files sent & verified' : 'Files received & verified'}
        </h1>
        <p className="text-sm sm:text-base text-[var(--ink-secondary)]">
          {snapshot.totalFiles} {snapshot.totalFiles === 1 ? 'file' : 'files'}{' '}
          {direction === 'sent' ? 'delivered directly to' : 'received directly from'}{' '}
          <span className="font-medium text-[var(--ink)]">{peerName}</span> via{' '}
          {snapshot.connectionType}.
        </p>
      </div>

      {/* Summary metrics strip */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] grid grid-cols-3 divide-x divide-[var(--border)] text-center">
        <div className="py-5 px-3">
          <p className="text-xs text-[var(--ink-muted)]">Total size</p>
          <p className="font-mono text-base sm:text-lg font-semibold text-[var(--ink)] mt-1 tabular-nums">
            {formatBytes(snapshot.totalBytes)}
          </p>
        </div>
        <div className="py-5 px-3">
          <p className="text-xs text-[var(--ink-muted)]">Duration</p>
          <p className="font-mono text-base sm:text-lg font-semibold text-[var(--ink)] mt-1 tabular-nums">
            {formatDuration(snapshot.elapsedMs)}
          </p>
        </div>
        <div className="py-5 px-3">
          <p className="text-xs text-[var(--ink-muted)]">Average speed</p>
          <p className="font-mono text-base sm:text-lg font-semibold text-[var(--ink)] mt-1 tabular-nums">
            {formatSpeed(snapshot.averageSpeedBps)}
          </p>
        </div>
      </div>

      {/* Verified file list */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between">
          <span className="text-xs font-medium text-[var(--ink-muted)]">
            SHA-256 verification summary
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--success)] font-medium">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>All checksums matched</span>
          </span>
        </div>

        <ul className="divide-y divide-[var(--border)]">
          {snapshot.files.map((file) => (
            <li key={file.fileId} className="px-5 py-3.5 flex flex-wrap sm:flex-nowrap items-center gap-3.5">
              <FileCategoryIcon
                category={file.category}
                className="w-4 h-4 text-[var(--ink-muted)] shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[var(--ink)] truncate">{file.name}</p>
                <p className="text-xs text-[var(--ink-muted)] font-mono flex items-center gap-2 mt-0.5">
                  <span>{formatBytes(file.size)}</span>
                  {file.sha256 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>SHA-256 {shortenHash(file.sha256)}</span>
                    </>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {file.sha256 && (
                  <button
                    type="button"
                    onClick={() => copyHash(file.fileId, file.sha256!)}
                    className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1 rounded-md border border-[var(--border)] hover:bg-[var(--surface-raised)] text-xs text-[var(--ink-secondary)] cursor-pointer"
                  >
                    {copiedId === file.fileId ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Hash</span>
                      </>
                    )}
                  </button>
                )}

                {direction === 'received' && file.downloadUrl && (
                  <a
                    href={file.downloadUrl}
                    download={sanitizeFilename(file.name)}
                    className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Save</span>
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>

      {direction === 'received' && (
        <p className="text-xs text-[var(--ink-muted)] text-center leading-relaxed">
          {anyDirectDisk
            ? 'Files were streamed directly to the file or folder you selected on this device.'
            : 'Files were saved to your browser Downloads folder. If an automatic download was blocked, use the Save buttons above before leaving this page.'}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <button
          type="button"
          onClick={onSendMore}
          className="inline-flex items-center gap-2 min-h-[46px] px-6 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          <ArrowUpRight className="w-4 h-4" />
          <span>Send More Files</span>
        </button>

        {onReceiveAnother && (
          <button
            type="button"
            onClick={onReceiveAnother}
            className="inline-flex items-center gap-2 min-h-[46px] px-5 py-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-raised)] text-[var(--ink)] text-sm font-medium transition-colors cursor-pointer"
          >
            <span>Receive Another</span>
          </button>
        )}

        <button
          type="button"
          onClick={onViewHistory}
          className="inline-flex items-center gap-2 min-h-[46px] px-5 py-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-raised)] text-[var(--ink)] text-sm font-medium transition-colors cursor-pointer"
        >
          <History className="w-4 h-4" />
          <span>View History</span>
        </button>
      </div>
    </div>
  );
}
