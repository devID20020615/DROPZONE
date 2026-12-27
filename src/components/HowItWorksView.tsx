import { ArrowLeft, ArrowRight, ShieldAlert } from 'lucide-react';
import { AppView } from '../core/types';

interface HowItWorksViewProps {
  onNavigate: (view: AppView) => void;
}

export function HowItWorksView({ onNavigate }: HowItWorksViewProps) {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-12">
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
          How direct transfer works
        </h1>
        <p className="text-base text-[var(--ink-secondary)] max-w-2xl leading-relaxed">
          Dropzzone separates temporary device pairing from actual file movement so your files go
          straight from one browser to the other.
        </p>
      </div>

      <div className="grid md:grid-cols-3 gap-8 border-t border-[var(--border)] pt-10">
        <div className="space-y-2.5">
          <p className="font-mono text-xs text-[var(--accent)]">01</p>
          <h2 className="font-display text-lg font-semibold text-[var(--ink)]">Select &amp; pair</h2>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            Pick one or multiple files on the sender device to create a temporary session ID, a
            scannable QR code, and a single-use 6-digit code that expires after 10 minutes.
          </p>
        </div>

        <div className="space-y-2.5">
          <p className="font-mono text-xs text-[var(--accent)]">02</p>
          <h2 className="font-display text-lg font-semibold text-[var(--ink)]">Approve both sides</h2>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            The receiver scans or enters the code, inspects sender details and file names, and
            explicitly clicks Accept. The sender then confirms the joining device before linking.
          </p>
        </div>

        <div className="space-y-2.5">
          <p className="font-mono text-xs text-[var(--accent)]">03</p>
          <h2 className="font-display text-lg font-semibold text-[var(--ink)]">Stream &amp; verify</h2>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
            WebRTC negotiates a direct encrypted DataChannel. Files stream in 64 KB binary chunks
            with flow control and are checked byte-for-byte with SHA-256 on arrival.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 space-y-6">
        <h2 className="font-display text-xl font-semibold text-[var(--ink)]">
          What crosses the network
        </h2>
        <div className="grid sm:grid-cols-2 gap-6">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-[var(--ink)]">Temporary Signaling (Firestore)</h3>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              Session ID, hashed capability tokens, device name/platform, file names/sizes for
              consent, WebRTC SDP offers/answers, and ICE candidates. Cleaned up automatically when
              a session finishes, declines, or cancels.
            </p>
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-[var(--ink)]">File Data (WebRTC DataChannel)</h3>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              Encrypted directly between browsers with DTLS. On strict corporate firewalls or
              symmetric NATs, an optional custom TURN server in Settings can relay encrypted packets
              without storing files.
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-6 flex items-start gap-3.5">
        <ShieldAlert className="w-5 h-5 text-[var(--warning)] shrink-0 mt-0.5" />
        <div className="space-y-1.5 text-sm text-[var(--ink-secondary)] leading-relaxed">
          <p className="font-semibold text-[var(--ink)]">Honest security &amp; network note</p>
          <p>
            WebRTC DTLS encrypts file traffic in transit, and pairing codes limit unauthorized
            joins. However, browser-based DTLS alone does not guarantee immunity against every
            possible signaling server compromise—always verify the sender device name, file list,
            and count before accepting. Direct peer-to-peer transfer speeds depend on Wi-Fi quality,
            network congestion, and browser memory limits.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => onNavigate('send')}
          className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium transition-colors cursor-pointer"
        >
          <span>Send Files</span>
          <ArrowRight className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('receive')}
          className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-raised)] text-[var(--ink)] text-sm font-medium transition-colors cursor-pointer"
        >
          <span>Receive Files</span>
        </button>
      </div>
    </div>
  );
}
