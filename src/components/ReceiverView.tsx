import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  HardDriveDownload,
  Keyboard,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  DownloadPreference,
  DropzoneError,
  DropzoneErrorCode,
  PairingSession,
} from '../core/types';
import { QRCodeManager, QRScannerHandle } from '../core/QRCodeManager';
import { supportsDirectoryPicker, supportsFileSystemAccess } from '../core/DeviceManager';
import { formatBytes, parsePairingInput } from '../core/utils';
import { DeviceCategoryIcon, FileCategoryIcon } from './Icons';
import { ErrorBanner } from './ErrorBanner';

interface ReceiverViewProps {
  previewSession: PairingSession | null;
  downloadPreference: DownloadPreference;
  isLookingUp: boolean;
  isAccepting: boolean;
  waitingForSenderApproval: boolean;
  error: DropzoneError | null;
  onLookupCode: (code: string) => void;
  onLookupSessionId: (sessionId: string) => void;
  onAcceptTransfer: (useDiskPicker: boolean) => void;
  onDeclineTransfer: () => void;
  onClearError: () => void;
  onBack: () => void;
}

export function ReceiverView({
  previewSession,
  downloadPreference,
  isLookingUp,
  isAccepting,
  waitingForSenderApproval,
  error,
  onLookupCode,
  onLookupSessionId,
  onAcceptTransfer,
  onDeclineTransfer,
  onClearError,
  onBack,
}: ReceiverViewProps) {
  const [mode, setMode] = useState<'code' | 'qr'>('code');
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [cameraError, setCameraError] = useState<DropzoneError | null>(null);
  const [saveDirectToDisk, setSaveDirectToDisk] = useState<boolean>(
    downloadPreference === 'stream' && supportsFileSystemAccess(),
  );
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scannerRef = useRef<QRScannerHandle | null>(null);

  const canUseDiskPicker =
    previewSession !== null &&
    ((previewSession.totalFiles === 1 && supportsFileSystemAccess()) ||
      (previewSession.totalFiles > 1 && supportsDirectoryPicker()));

  const largeFileRamWarning =
    previewSession !== null &&
    !saveDirectToDisk &&
    previewSession.totalBytes > 500 * 1024 * 1024;

  // Manage live camera scanner lifecycle
  useEffect(() => {
    if (mode !== 'qr' || previewSession) {
      scannerRef.current?.stop();
      scannerRef.current = null;
      return;
    }

    let cancelled = false;
    setCameraError(null);

    const start = async () => {
      if (!videoRef.current) return;
      const handle = await QRCodeManager.startCameraScanner(
        videoRef.current,
        (decoded) => {
          if (cancelled) return;
          const parsed = parsePairingInput(decoded);
          if (parsed.sessionId) {
            onLookupSessionId(parsed.sessionId);
          } else if (parsed.code) {
            onLookupCode(parsed.code);
          } else {
            setCameraError({
              code: DropzoneErrorCode.INVALID_CODE,
              title: 'Unrecognized QR code',
              message: 'This QR code does not contain a valid Dropzzone pairing link.',
              recovery: 'Point the camera at the QR code shown on the sender device, or enter the 6-digit code manually.',
            });
          }
        },
        (err) => {
          if (!cancelled) setCameraError(err);
        },
      );
      if (cancelled) {
        handle.stop();
      } else {
        scannerRef.current = handle;
      }
    };

    start();
    return () => {
      cancelled = true;
      scannerRef.current?.stop();
      scannerRef.current = null;
    };
  }, [mode, previewSession, onLookupCode, onLookupSessionId]);

  const handleDigitChange = (idx: number, val: string) => {
    const clean = val.replace(/\D/g, '');
    if (!clean) {
      const next = [...digits];
      next[idx] = '';
      setDigits(next);
      return;
    }

    if (clean.length > 1) {
      // Handle pasted digits
      const next = [...digits];
      for (let i = 0; i < clean.length && idx + i < 6; i++) {
        next[idx + i] = clean[i];
      }
      setDigits(next);
      const focusIdx = Math.min(5, idx + clean.length);
      inputRefs.current[focusIdx]?.focus();
      const full = next.join('');
      if (full.length === 6) {
        onLookupCode(full);
      }
      return;
    }

    const next = [...digits];
    next[idx] = clean;
    setDigits(next);
    if (idx < 5) {
      inputRefs.current[idx + 1]?.focus();
    }
    const full = next.join('');
    if (full.length === 6) {
      onLookupCode(full);
    }
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData('text');
    const parsed = parsePairingInput(text);
    if (parsed.sessionId) {
      e.preventDefault();
      onLookupSessionId(parsed.sessionId);
    } else if (parsed.code) {
      e.preventDefault();
      setDigits(parsed.code.split(''));
      onLookupCode(parsed.code);
    }
  };

  const submitCode = (e: React.FormEvent) => {
    e.preventDefault();
    onLookupCode(digits.join(''));
  };

  // Explicit receiver consent screen
  if (previewSession) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[var(--accent)]">Incoming transfer request</p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
            Review before accepting
          </h1>
          <p className="text-sm text-[var(--ink-muted)]">
            Transfers never start automatically. Confirm the sender and file list below.
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-[var(--border)] flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-[var(--surface-raised)] border border-[var(--border)] flex items-center justify-center text-[var(--ink)] shrink-0">
              <DeviceCategoryIcon category={previewSession.senderDevice.category} className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-lg font-semibold text-[var(--ink)] truncate">
                {previewSession.senderDevice.name}
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                {previewSession.senderDevice.platform} · {previewSession.senderDevice.browser}
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="font-mono text-sm font-semibold text-[var(--ink)]">
                {formatBytes(previewSession.totalBytes)}
              </p>
              <p className="text-xs text-[var(--ink-muted)]">
                {previewSession.totalFiles} {previewSession.totalFiles === 1 ? 'file' : 'files'}
              </p>
            </div>
          </div>

          <ul className="divide-y divide-[var(--border)] max-h-[260px] overflow-y-auto">
            {previewSession.manifest.map((file) => (
              <li key={file.id} className="px-5 py-3 flex items-center gap-3">
                <FileCategoryIcon
                  category={file.category}
                  className="w-4 h-4 text-[var(--ink-muted)] shrink-0"
                />
                <span className="text-sm text-[var(--ink)] truncate flex-1">{file.name}</span>
                <span className="font-mono text-xs text-[var(--ink-muted)] shrink-0">
                  {formatBytes(file.size)}
                </span>
              </li>
            ))}
          </ul>

          {previewSession.totalFiles > previewSession.manifest.length && (
            <div className="px-5 py-2.5 border-t border-[var(--border)] bg-[var(--surface-raised)]/50 text-xs text-[var(--ink-muted)]">
              Showing first {previewSession.manifest.length} of {previewSession.totalFiles} files.
              Full manifest syncs directly over the encrypted WebRTC DataChannel.
            </div>
          )}

          {/* Save option & honest RAM notice */}
          <div className="p-5 sm:p-6 border-t border-[var(--border)] space-y-4">
            {canUseDiskPicker && !waitingForSenderApproval && (
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveDirectToDisk}
                  onChange={(e) => setSaveDirectToDisk(e.target.checked)}
                  className="mt-1 w-4 h-4 rounded accent-[var(--accent)]"
                />
                <div className="space-y-0.5 text-sm">
                  <span className="font-medium text-[var(--ink)] inline-flex items-center gap-1.5">
                    <HardDriveDownload className="w-4 h-4 text-[var(--accent)]" />
                    <span>
                      {previewSession.totalFiles > 1
                        ? 'Choose destination folder (Direct to Disk)'
                        : 'Save directly to disk'}
                    </span>
                  </span>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Streams chunks straight to your drive without holding large files in browser memory.
                  </p>
                </div>
              </label>
            )}

            {largeFileRamWarning && (
              <div className="rounded-lg bg-[var(--warning-soft)] border border-[var(--warning)]/30 p-3.5 flex items-start gap-2.5 text-xs text-[var(--ink-secondary)]">
                <AlertTriangle className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
                <p>
                  This transfer exceeds 500 MB and your browser will assemble it in memory before
                  saving. Keep this tab open and close heavy tabs if memory is limited.
                </p>
              </div>
            )}

            {waitingForSenderApproval ? (
              <div className="flex items-center gap-2.5 text-sm text-[var(--ink-secondary)] py-2">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                <span>Accepted. Waiting for sender to confirm and open WebRTC link...</span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={isAccepting}
                  onClick={() => onAcceptTransfer(canUseDiskPicker && saveDirectToDisk)}
                  className="inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Check className="w-4 h-4" />
                  <span>{isAccepting ? 'Connecting...' : 'Accept Transfer'}</span>
                </button>
                <button
                  type="button"
                  disabled={isAccepting}
                  onClick={onDeclineTransfer}
                  className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] hover:border-[var(--danger)]/40 text-sm font-medium text-[var(--ink)] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <X className="w-4 h-4" />
                  <span>Decline</span>
                </button>
              </div>
            )}

            <p className="text-xs text-[var(--ink-muted)] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>Files are checked with SHA-256 and never executed by Dropzzone.</span>
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div className="space-y-2.5">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
          Receive files
        </h1>
        <p className="text-sm text-[var(--ink-secondary)]">
          Scan the sender QR code or enter their 6-digit pairing code.
        </p>
      </div>

      {/* Mode segmented toggle */}
      <div className="inline-flex p-1 rounded-lg bg-[var(--surface-raised)] border border-[var(--border)]">
        <button
          type="button"
          onClick={() => {
            onClearError();
            setMode('code');
          }}
          className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            mode === 'code'
              ? 'bg-[var(--surface)] text-[var(--ink)] border border-[var(--border)]'
              : 'text-[var(--ink-secondary)] hover:text-[var(--ink)] border border-transparent'
          }`}
        >
          <Keyboard className="w-4 h-4" />
          <span>Enter Pairing Code</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onClearError();
            setMode('qr');
          }}
          className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            mode === 'qr'
              ? 'bg-[var(--surface)] text-[var(--ink)] border border-[var(--border)]'
              : 'text-[var(--ink-secondary)] hover:text-[var(--ink)] border border-transparent'
          }`}
        >
          <Camera className="w-4 h-4" />
          <span>Scan QR Code</span>
        </button>
      </div>

      {error && (
        <ErrorBanner
          error={error}
          compact
          primaryActionLabel="Dismiss"
          onPrimaryAction={onClearError}
        />
      )}

      {mode === 'code' ? (
        <form
          onSubmit={submitCode}
          onPaste={handlePaste}
          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 space-y-6"
        >
          <div className="space-y-3">
            <label className="block text-sm font-medium text-[var(--ink-secondary)]">
              Enter 6-digit pairing code
            </label>
            <div className="grid grid-cols-6 gap-2 sm:gap-3">
              {digits.map((digit, idx) => (
                <input
                  key={idx}
                  ref={(el) => {
                    inputRefs.current[idx] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={digit}
                  onChange={(e) => handleDigitChange(idx, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(idx, e)}
                  aria-label={`Pairing code digit ${idx + 1}`}
                  className="w-full h-14 sm:h-16 rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] text-center font-mono text-2xl font-semibold text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-colors tabular-nums"
                />
              ))}
            </div>
            <p className="text-xs text-[var(--ink-muted)]">
              Tip: You can paste either the 6-digit code or the full pairing URL.
            </p>
          </div>

          <button
            type="submit"
            disabled={isLookingUp || digits.join('').length !== 6}
            className="w-full min-h-[48px] px-6 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isLookingUp ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Looking up session...</span>
              </>
            ) : (
              <span>Find Session</span>
            )}
          </button>
        </form>
      ) : (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          {cameraError ? (
            <div className="p-6">
              <ErrorBanner
                error={cameraError}
                compact
                primaryActionLabel="Enter code instead"
                onPrimaryAction={() => {
                  setCameraError(null);
                  setMode('code');
                }}
              />
            </div>
          ) : (
            <div className="relative bg-black aspect-[4/3] w-full flex items-center justify-center overflow-hidden">
              <video
                ref={videoRef}
                muted
                playsInline
                className="w-full h-full object-cover"
              />
              {/* Clean corner viewfinder */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-52 h-52 sm:w-60 sm:h-60 relative">
                  <span className="absolute top-0 left-0 w-7 h-7 border-t-2 border-l-2 border-white/90 rounded-tl-md" />
                  <span className="absolute top-0 right-0 w-7 h-7 border-t-2 border-r-2 border-white/90 rounded-tr-md" />
                  <span className="absolute bottom-0 left-0 w-7 h-7 border-b-2 border-l-2 border-white/90 rounded-bl-md" />
                  <span className="absolute bottom-0 right-0 w-7 h-7 border-b-2 border-r-2 border-white/90 rounded-br-md" />
                </div>
              </div>
              <p className="absolute bottom-4 left-4 right-4 text-center text-xs text-white/90 bg-black/55 rounded-md py-1.5 px-3">
                Align the sender QR code within the frame
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
