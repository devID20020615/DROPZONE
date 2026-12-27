import React, { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Laptop,
  Lock,
  ShieldCheck,
  Smartphone,
  Tablet,
  Users,
  Zap,
} from 'lucide-react';
import { AppView } from '../core/types';

interface HomeViewProps {
  onSend: (multiMode?: boolean) => void;
  onReceive: () => void;
  onNavigate: (view: AppView) => void;
}

type TopologyMode = 'direct' | 'broadcast' | 'multi-receive';

export function HomeView({ onSend, onReceive, onNavigate }: HomeViewProps) {
  const [topology, setTopology] = useState<TopologyMode>('direct');
  const [pointer, setPointer] = useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 40,
    active: false,
  });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setPointer({ x, y, active: true });
  };

  const handleMouseLeave = () => {
    setPointer((prev) => ({ ...prev, active: false }));
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative overflow-x-clip"
    >
      {/* Subtle reactive cursor spotlight + restrained hairline dot texture */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-500 hidden md:block"
        style={{
          opacity: pointer.active ? 1 : 0.45,
          background: `radial-gradient(640px circle at ${pointer.x}% ${pointer.y}%, rgba(59, 130, 246, 0.085), transparent 62%)`,
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[520px] opacity-[0.35] dark:opacity-[0.28]"
        style={{
          backgroundImage: 'radial-gradient(var(--border-strong) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
          maskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.9), transparent 88%)',
          WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.9), transparent 88%)',
        }}
      />

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 pt-12 sm:pt-16 lg:pt-20 pb-16 sm:pb-20 space-y-16 sm:space-y-20">
        {/* Balanced 2-Column Hero */}
        <section className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 xl:col-span-7 space-y-6 sm:space-y-7">
            <p className="text-xs font-medium tracking-[0.04em] text-[var(--ink-muted)]">
              Direct WebRTC DataChannel · Multi-device rooms · Zero cloud storage
            </p>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold leading-[1.08] tracking-[-0.025em] text-[var(--ink)] text-balance">
              Your files. Your devices. Directly.
            </h1>

            <p className="text-base sm:text-lg text-[var(--ink-secondary)] leading-relaxed max-w-xl">
              Share anything across PCs, laptops, Android, and iPhone at full peer-to-peer speed.
              No cloud uploads. No accounts. No unnecessary steps.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onSend(false)}
                className="group inline-flex items-center justify-center gap-2.5 min-h-[50px] px-7 py-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-all duration-150 active:scale-[0.985] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowUpRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                <span>Send Files</span>
              </button>

              <button
                type="button"
                onClick={onReceive}
                className="group inline-flex items-center justify-center gap-2.5 min-h-[50px] px-7 py-3 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-raised)] text-[var(--ink)] text-sm font-semibold transition-all duration-150 active:scale-[0.985] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowDownLeft className="w-4 h-4 transition-transform duration-150 group-hover:-translate-x-0.5 group-hover:translate-y-0.5" />
                <span>Receive Files</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--ink-muted)] pt-1">
              <span>DTLS encrypted</span>
              <span aria-hidden="true">·</span>
              <span>Wi-Fi &amp; mobile data (4G/5G)</span>
              <span aria-hidden="true">·</span>
              <span>Send to up to 6 devices</span>
            </div>
          </div>

          {/* Interactive Reactive Topology Preview */}
          <div className="lg:col-span-6 xl:col-span-5">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 space-y-6">
              {/* Interactive mode tabs */}
              <div
                role="tablist"
                aria-label="Transfer modes"
                className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[var(--surface-raised)] border border-[var(--border)]"
              >
                {([
                  { id: 'direct', label: '1 → 1 Direct' },
                  { id: 'broadcast', label: '1 → Many' },
                  { id: 'multi-receive', label: 'Multi-Sender' },
                ] as const).map((tab) => {
                  const active = topology === tab.id;
                  return (
                    <button
                      key={tab.id}
                      role="tab"
                      type="button"
                      aria-selected={active}
                      onClick={() => setTopology(tab.id)}
                      className={`min-h-[36px] px-2 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                        active
                          ? 'bg-[var(--surface)] text-[var(--ink)] border border-[var(--border)]'
                          : 'text-[var(--ink-muted)] hover:text-[var(--ink)] border border-transparent'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Clean animated SVG topology canvas */}
              <div className="h-[190px] flex items-center justify-center">
                {topology === 'direct' && (
                  <div className="w-full flex items-center justify-between gap-3 px-2 sm:px-4">
                    <div className="flex flex-col items-center gap-2 w-20 shrink-0">
                      <div className="w-14 h-14 rounded-xl bg-[var(--surface-raised)] border border-[var(--border)] flex items-center justify-center text-[var(--ink)] transition-transform duration-200 hover:-translate-y-0.5">
                        <Laptop className="w-6 h-6" />
                      </div>
                      <span className="text-xs font-medium text-[var(--ink-secondary)]">Sender</span>
                    </div>

                    <div className="flex-1 flex flex-col items-center gap-2 min-w-0">
                      <svg
                        viewBox="0 0 180 24"
                        className="w-full h-6 text-[var(--accent)]"
                        fill="none"
                        aria-hidden="true"
                      >
                        <line
                          x1="6"
                          y1="12"
                          x2="174"
                          y2="12"
                          stroke="currentColor"
                          strokeWidth="2.5"
                          strokeDasharray="6 6"
                          className="animate-transfer-dash"
                        />
                        <circle cx="8" cy="12" r="3.5" fill="currentColor" />
                        <circle cx="172" cy="12" r="3.5" fill="currentColor" />
                      </svg>
                      <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                        Direct P2P · DTLS
                      </span>
                    </div>

                    <div className="flex flex-col items-center gap-2 w-20 shrink-0">
                      <div className="w-14 h-14 rounded-xl bg-[var(--surface-raised)] border border-[var(--border)] flex items-center justify-center text-[var(--ink)] transition-transform duration-200 hover:-translate-y-0.5">
                        <Smartphone className="w-6 h-6" />
                      </div>
                      <span className="text-xs font-medium text-[var(--ink-secondary)]">Receiver</span>
                    </div>
                  </div>
                )}

                {topology === 'broadcast' && (
                  <div className="w-full grid grid-cols-12 items-center gap-2 px-1">
                    <div className="col-span-4 flex flex-col items-center gap-2">
                      <div className="w-14 h-14 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/40 flex items-center justify-center text-[var(--accent)]">
                        <Laptop className="w-6 h-6" />
                      </div>
                      <span className="text-xs font-medium text-[var(--ink-secondary)]">Sender</span>
                    </div>

                    <div className="col-span-4 flex items-center justify-center">
                      <svg
                        viewBox="0 0 110 130"
                        className="w-full h-[130px] text-[var(--accent)]"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M 4 65 C 46 65, 58 20, 106 20"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeDasharray="6 6"
                          className="animate-transfer-dash"
                        />
                        <path
                          d="M 4 65 L 106 65"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeDasharray="6 6"
                          className="animate-transfer-dash"
                        />
                        <path
                          d="M 4 65 C 46 65, 58 110, 106 110"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeDasharray="6 6"
                          className="animate-transfer-dash"
                        />
                      </svg>
                    </div>

                    <div className="col-span-4 flex flex-col items-center gap-2.5">
                      {[
                        { icon: Smartphone, label: 'Phone' },
                        { icon: Tablet, label: 'Tablet' },
                        { icon: Laptop, label: 'Laptop' },
                      ].map((node) => {
                        const Icon = node.icon;
                        return (
                          <div
                            key={node.label}
                            className="w-full max-w-[110px] px-2.5 py-2 rounded-lg bg-[var(--surface-raised)] border border-[var(--border)] flex items-center gap-2 text-xs text-[var(--ink-secondary)]"
                          >
                            <Icon className="w-3.5 h-3.5 text-[var(--ink)] shrink-0" />
                            <span className="truncate">{node.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {topology === 'multi-receive' && (
                  <div className="w-full grid grid-cols-12 items-center gap-2 px-1">
                    <div className="col-span-4 flex flex-col items-center gap-2.5">
                      {[
                        { icon: Smartphone, label: 'Android' },
                        { icon: Laptop, label: 'MacBook' },
                        { icon: Tablet, label: 'iPad' },
                      ].map((node) => {
                        const Icon = node.icon;
                        return (
                          <div
                            key={node.label}
                            className="w-full max-w-[110px] px-2.5 py-2 rounded-lg bg-[var(--surface-raised)] border border-[var(--border)] flex items-center gap-2 text-xs text-[var(--ink-secondary)]"
                          >
                            <Icon className="w-3.5 h-3.5 text-[var(--ink)] shrink-0" />
                            <span className="truncate">{node.label}</span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="col-span-4 flex items-center justify-center">
                      <svg
                        viewBox="0 0 110 130"
                        className="w-full h-[130px] text-[var(--success)]"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M 4 20 C 52 20, 64 65, 106 65"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeDasharray="6 6"
                          className="animate-transfer-dash"
                        />
                        <path
                          d="M 4 65 L 106 65"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeDasharray="6 6"
                          className="animate-transfer-dash"
                        />
                        <path
                          d="M 4 110 C 52 110, 64 65, 106 65"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeDasharray="6 6"
                          className="animate-transfer-dash"
                        />
                      </svg>
                    </div>

                    <div className="col-span-4 flex flex-col items-center gap-2">
                      <div className="w-14 h-14 rounded-xl bg-[var(--success-soft)] border border-[var(--success)]/40 flex items-center justify-center text-[var(--success)]">
                        <Laptop className="w-6 h-6" />
                      </div>
                      <span className="text-xs font-medium text-[var(--ink-secondary)]">You</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Contextual quick action */}
              <div className="pt-4 border-t border-[var(--border)] flex items-center justify-between gap-3">
                <p className="text-xs text-[var(--ink-muted)] truncate">
                  {topology === 'direct'
                    ? 'Fastest path between two devices'
                    : topology === 'broadcast'
                      ? 'Share one QR code with up to 6 devices'
                      : 'Pull transfers from several senders at once'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    if (topology === 'direct') onSend(false);
                    else if (topology === 'broadcast') onSend(true);
                    else onReceive();
                  }}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {topology === 'direct'
                    ? 'Start direct'
                    : topology === 'broadcast'
                      ? 'Start multi-send'
                      : 'Open receiver'}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Full-width 4-column capability strip */}
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] grid grid-cols-2 lg:grid-cols-4 overflow-hidden">
          <div className="p-5 sm:p-6">
            <p className="font-mono text-lg sm:text-xl font-semibold text-[var(--ink)] tabular-nums">
              240 KB
            </p>
            <p className="text-xs text-[var(--ink-muted)] mt-1">Turbo SCTP frame cap</p>
          </div>
          <div className="p-5 sm:p-6 border-l border-[var(--border)]">
            <p className="font-mono text-lg sm:text-xl font-semibold text-[var(--ink)] tabular-nums">
              6 peers
            </p>
            <p className="text-xs text-[var(--ink-muted)] mt-1">Simultaneous receivers</p>
          </div>
          <div className="p-5 sm:p-6 border-t lg:border-t-0 lg:border-l border-[var(--border)]">
            <p className="font-mono text-lg sm:text-xl font-semibold text-[var(--ink)]">
              SHA-256
            </p>
            <p className="text-xs text-[var(--ink-muted)] mt-1">Off-thread Web Worker</p>
          </div>
          <div className="p-5 sm:p-6 border-t border-l lg:border-t-0 border-[var(--border)]">
            <p className="font-mono text-lg sm:text-xl font-semibold text-[var(--ink)] tabular-nums">
              0 B
            </p>
            <p className="text-xs text-[var(--ink-muted)] mt-1">Files stored in cloud</p>
          </div>
        </section>

        {/* Three-column overview */}
        <section className="border-t border-[var(--border)] pt-12 grid md:grid-cols-3 gap-8 lg:gap-10">
          <div className="space-y-3">
            <Zap className="w-5 h-5 text-[var(--accent)]" />
            <h2 className="font-display text-base font-semibold text-[var(--ink)]">
              Engineered for peak throughput
            </h2>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              2 MB read-ahead blocks, 8 MB bufferedAmount pipelining, coalesced disk writes, and
              Web Worker SHA-256 keep modern Wi-Fi and LAN links saturated end to end.
            </p>
          </div>

          <div className="space-y-3">
            <Users className="w-5 h-5 text-[var(--accent)]" />
            <h2 className="font-display text-base font-semibold text-[var(--ink)]">
              Multi-device rooms
            </h2>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              Send the same batch to up to 6 devices from one QR code, or receive files from
              multiple senders in parallel—every device still gets explicit approval.
            </p>
          </div>

          <div className="space-y-3">
            <ShieldCheck className="w-5 h-5 text-[var(--accent)]" />
            <h2 className="font-display text-base font-semibold text-[var(--ink)]">
              Verified &amp; private by default
            </h2>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              WebRTC DTLS encrypts bytes in flight and Firestore carries temporary handshake
              metadata only. Every file is verified with SHA-256 before completion.
            </p>
          </div>
        </section>

        {/* Cross-platform compatibility strip */}
        <section className="border-t border-[var(--border)] pt-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <h3 className="font-display text-sm font-semibold text-[var(--ink)] flex items-center gap-2">
              <Lock className="w-4 h-4 text-[var(--accent)]" />
              <span>Works across every modern browser</span>
            </h3>
            <p className="text-sm text-[var(--ink-muted)]">
              Windows · macOS · Linux · Android · iPhone &amp; iPad — Chrome, Edge, Firefox, Safari
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[var(--ink-muted)]">
            <span className="inline-flex items-center gap-2 text-xs">
              <Laptop className="w-4 h-4" />
              <span>Desktop</span>
            </span>
            <span className="inline-flex items-center gap-2 text-xs">
              <Tablet className="w-4 h-4" />
              <span>Tablet</span>
            </span>
            <span className="inline-flex items-center gap-2 text-xs">
              <Smartphone className="w-4 h-4" />
              <span>Mobile</span>
            </span>
            <button
              type="button"
              onClick={() => onNavigate('how-it-works')}
              className="text-xs font-medium text-[var(--accent)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Learn how it works
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
