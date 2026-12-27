import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Search,
  Trash2,
} from 'lucide-react';
import { TransferHistoryRecord } from '../core/types';
import { shortenHash } from '../core/IntegrityVerifier';
import { formatBytes, formatDuration, formatSpeed, formatTimestamp } from '../core/utils';
import { DeviceCategoryIcon } from './Icons';

interface HistoryViewProps {
  records: TransferHistoryRecord[];
  onDeleteRecord: (id: string) => void;
  onClearHistory: () => void;
  onStartTransfer: () => void;
}

export function HistoryView({
  records,
  onDeleteRecord,
  onClearHistory,
  onStartTransfer,
}: HistoryViewProps) {
  const [filter, setFilter] = useState<'all' | 'sent' | 'received'>('all');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((rec) => {
      if (filter !== 'all' && rec.direction !== filter) return false;
      if (!q) return true;
      return (
        rec.peerName.toLowerCase().includes(q) ||
        rec.files.some((f) => f.name.toLowerCase().includes(q))
      );
    });
  }, [records, filter, query]);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
            Transfer history
          </h1>
          <p className="text-sm text-[var(--ink-muted)]">
            Stored locally on this device in IndexedDB. File contents are never stored here.
          </p>
        </div>

        {records.length > 0 && (
          <div>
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
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] hover:border-[var(--danger)]/40 text-xs font-medium text-[var(--ink-secondary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear history</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Filters */}
      {records.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-lg bg-[var(--surface-raised)] border border-[var(--border)] self-start">
            {(['all', 'sent', 'received'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === tab
                    ? 'bg-[var(--surface)] text-[var(--ink)] border border-[var(--border)]'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink)] border border-transparent'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search filename or device..."
              className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Records or Empty State */}
      {records.length === 0 ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] py-16 px-6 text-center space-y-4">
          <p className="font-display text-lg font-semibold text-[var(--ink)]">
            No transfers yet
          </p>
          <p className="text-sm text-[var(--ink-muted)] max-w-sm mx-auto">
            Completed, failed, and cancelled transfer summaries will appear here locally on this
            device.
          </p>
          <button
            type="button"
            onClick={onStartTransfer}
            className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium transition-colors cursor-pointer"
          >
            <ArrowUpRight className="w-4 h-4" />
            <span>Send Files</span>
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] py-12 px-6 text-center text-sm text-[var(--ink-muted)]">
          No transfers match your current filter.
        </div>
      ) : (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden divide-y divide-[var(--border)]">
          {filtered.map((rec) => {
            const expanded = expandedId === rec.id;
            const title =
              rec.files.length === 1
                ? rec.files[0].name
                : `${rec.files[0]?.name || 'Files'} + ${rec.files.length - 1} more`;

            const statusColor =
              rec.status === 'completed'
                ? 'text-[var(--success)]'
                : rec.status === 'cancelled'
                  ? 'text-[var(--ink-muted)]'
                  : 'text-[var(--danger)]';

            return (
              <div key={rec.id} className="transition-colors hover:bg-[var(--surface-raised)]/40">
                <div className="px-5 py-4 flex items-center gap-4">
                  <div className="w-10 h-10 rounded-lg bg-[var(--surface-raised)] border border-[var(--border)] flex items-center justify-center text-[var(--ink-secondary)] shrink-0">
                    {rec.direction === 'sent' ? (
                      <ArrowUpRight className="w-4 h-4 text-[var(--accent)]" />
                    ) : (
                      <ArrowDownLeft className="w-4 h-4 text-[var(--success)]" />
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : rec.id)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <p className="text-sm font-medium text-[var(--ink)] truncate">{title}</p>
                    <p className="text-xs text-[var(--ink-muted)] flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                      <span className="capitalize">{rec.direction}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <DeviceCategoryIcon category={rec.peerCategory} className="w-3 h-3" />
                        {rec.peerName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{formatBytes(rec.totalBytes)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatTimestamp(rec.timestamp)}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`capitalize font-medium ${statusColor}`}>{rec.status}</span>
                    </p>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : rec.id)}
                      aria-label="Toggle transfer details"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-raised)] cursor-pointer"
                    >
                      {expanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRecord(rec.id)}
                      aria-label="Delete record"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="px-5 pb-5 pt-2 border-t border-[var(--border)] bg-[var(--surface-raised)]/30 space-y-3">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--ink-secondary)]">
                      <span>Connection: <strong className="text-[var(--ink)] font-medium">{rec.connectionType}</strong></span>
                      <span>Duration: <strong className="font-mono text-[var(--ink)] font-medium">{formatDuration(rec.durationMs)}</strong></span>
                      <span>Avg speed: <strong className="font-mono text-[var(--ink)] font-medium">{formatSpeed(rec.averageSpeedBps)}</strong></span>
                      <span>Peer platform: <strong className="text-[var(--ink)] font-medium">{rec.peerPlatform}</strong></span>
                    </div>

                    <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
                      {rec.files.map((f, idx) => (
                        <li
                          key={`${rec.id}_${idx}`}
                          className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-[var(--ink)] truncate max-w-[60%]">{f.name}</span>
                          <span className="font-mono text-[var(--ink-muted)]">
                            {formatBytes(f.size)}
                            {f.sha256 ? ` · ${shortenHash(f.sha256)}` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
