import { DropzoneError, DropzoneErrorCode, FileCategory } from './types';

const WINDOWS_RESERVED_NAMES = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);

export function sanitizeFilename(rawName: string): string {
  if (!rawName || typeof rawName !== 'string') return 'unnamed_file';

  // Strip directory path components and dangerous control / bidi override chars
  let name = rawName
    .replace(/\\/g, '/')
    .split('/')
    .pop() ?? 'unnamed_file';

  // eslint-disable-next-line no-control-regex
  name = name.replace(/[\u0000-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '');
  name = name.replace(/[<>:"|?*]/g, '_');
  name = name.replace(/^\.+/, '').trim();

  if (!name || name === '.' || name === '..') {
    return 'unnamed_file';
  }

  const lastDot = name.lastIndexOf('.');
  let base = lastDot > 0 ? name.slice(0, lastDot) : name;
  let ext = lastDot > 0 ? name.slice(lastDot) : '';

  if (WINDOWS_RESERVED_NAMES.has(base.toUpperCase())) {
    base = `_${base}`;
  }

  // Enforce safe maximum length while preserving extension
  const maxBaseLen = Math.max(16, 140 - ext.length);
  if (base.length > maxBaseLen) {
    base = base.slice(0, maxBaseLen);
  }
  if (ext.length > 20) {
    ext = ext.slice(0, 20);
  }

  return `${base}${ext}`.trim() || 'unnamed_file';
}

export function getFileExtension(name: string): string {
  const clean = sanitizeFilename(name);
  const idx = clean.lastIndexOf('.');
  if (idx <= 0 || idx === clean.length - 1) return '';
  return clean.slice(idx + 1).toLowerCase();
}

export function getFileCategory(name: string, mimeType: string): FileCategory {
  const ext = getFileExtension(name);
  const mime = (mimeType || '').toLowerCase();

  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg', 'bmp', 'heic', 'heif', 'ico', 'tiff'].includes(ext)) {
    return 'image';
  }
  if (mime.startsWith('video/') || ['mp4', 'mov', 'mkv', 'webm', 'avi', 'wmv', 'm4v', 'flv'].includes(ext)) {
    return 'video';
  }
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'opus', 'wma'].includes(ext)) {
    return 'audio';
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'tgz', 'dmg', 'iso'].includes(ext)) {
    return 'archive';
  }
  if (['fig', 'sketch', 'psd', 'ai', 'xd', 'indd', 'blend', 'obj', 'stl', 'glb', 'gltf'].includes(ext)) {
    return 'design';
  }
  if (
    ['js', 'ts', 'tsx', 'jsx', 'py', 'java', 'c', 'cpp', 'h', 'cs', 'go', 'rs', 'rb', 'php', 'swift', 'kt', 'html', 'css', 'scss', 'json', 'yaml', 'yml', 'xml', 'sql', 'sh', 'md', 'toml'].includes(ext)
  ) {
    return 'code';
  }
  if (
    mime.startsWith('text/') ||
    ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'csv', 'odt', 'ods', 'odp', 'pages', 'numbers', 'key'].includes(ext)
  ) {
    return 'document';
  }
  return 'other';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, exp);
  if (exp === 0) return `${Math.round(val)} B`;
  return `${val >= 100 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[exp]}`;
}

export function formatSpeed(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '0.0 MB/s';
  const mbps = bytesPerSecond / (1024 * 1024);
  if (mbps >= 1) {
    return `${mbps >= 100 ? mbps.toFixed(0) : mbps.toFixed(1)} MB/s`;
  }
  const kbps = bytesPerSecond / 1024;
  return `${kbps.toFixed(0)} KB/s`;
}

export function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return 'Calculating...';
  if (seconds < 1) return '< 1s';
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const remS = s % 60;
  if (m < 60) return remS > 0 ? `${m}m ${remS}s` : `${m}m`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return `${h}h ${remM}m`;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '0s';
  const totalSeconds = ms / 1000;
  if (totalSeconds < 10) return `${totalSeconds.toFixed(1)}s`;
  return formatEta(totalSeconds);
}

export function formatCountdown(remainingMs: number): string {
  if (remainingMs <= 0) return '00:00';
  const total = Math.ceil(remainingMs / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatTimestamp(ts: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString();
  }
}

export function formatPairingCode(code: string): string {
  const digits = code.replace(/\D/g, '').slice(0, 6);
  if (digits.length <= 3) return digits;
  return `${digits.slice(0, 3)} ${digits.slice(3)}`;
}

export function parsePairingInput(raw: string): { sessionId?: string; code?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return {};

  // Plain 6-digit code
  const digitsOnly = trimmed.replace(/\s+/g, '');
  if (/^\d{6}$/.test(digitsOnly)) {
    return { code: digitsOnly };
  }

  // URL containing ?pair=<sessionId> or ?code=<6digits>
  try {
    const url = new URL(trimmed);
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      const pairParam = url.searchParams.get('pair');
      if (pairParam && /^[a-zA-Z0-9_-]{16,128}$/.test(pairParam)) {
        return { sessionId: pairParam };
      }
      const codeParam = url.searchParams.get('code');
      if (codeParam && /^\d{6}$/.test(codeParam)) {
        return { code: codeParam };
      }
    }
  } catch {
    // Raw session ID token fallback
    if (/^[a-zA-Z0-9_-]{20,128}$/.test(trimmed)) {
      return { sessionId: trimmed };
    }
  }

  return {};
}

export function createDropzoneError(code: DropzoneErrorCode, overrideMessage?: string): DropzoneError {
  const catalog: Record<DropzoneErrorCode, { title: string; message: string; recovery: string }> = {
    [DropzoneErrorCode.QR_PERMISSION_DENIED]: {
      title: 'Camera permission denied',
      message: 'Dropzzone needs camera access to scan QR pairing codes.',
      recovery: 'Allow camera access in your browser site settings, or enter the 6-digit pairing code manually.',
    },
    [DropzoneErrorCode.CAMERA_UNAVAILABLE]: {
      title: 'Camera unavailable',
      message: 'No accessible camera was found on this device.',
      recovery: 'Use the 6-digit pairing code tab to connect manually instead.',
    },
    [DropzoneErrorCode.INVALID_CODE]: {
      title: 'Invalid pairing code',
      message: 'We could not find an active session matching that 6-digit code.',
      recovery: 'Double-check the digits shown on the sender device and try again.',
    },
    [DropzoneErrorCode.EXPIRED_CODE]: {
      title: 'Pairing session expired',
      message: 'This temporary pairing code or QR link has expired for your security.',
      recovery: 'Ask the sender to start a new sharing session to generate a fresh code.',
    },
    [DropzoneErrorCode.RATE_LIMITED]: {
      title: 'Too many incorrect attempts',
      message: 'Joining has been paused temporarily after repeated invalid attempts.',
      recovery: 'Wait a minute before trying again, or scan the sender QR code directly.',
    },
    [DropzoneErrorCode.SESSION_FULL]: {
      title: 'Session already in use',
      message: 'Each pairing code is single-use and another device has already joined this session.',
      recovery: 'Ask the sender to start a new session to share with this device.',
    },
    [DropzoneErrorCode.RECEIVER_DISCONNECTED]: {
      title: 'Receiver disconnected',
      message: 'The receiving device lost connection before the transfer finished.',
      recovery: 'Confirm the receiver keeps the browser tab open and connected, then start a new transfer.',
    },
    [DropzoneErrorCode.SENDER_DISCONNECTED]: {
      title: 'Sender disconnected',
      message: 'The sending device closed or lost connection before the transfer finished.',
      recovery: 'Ask the sender to keep Dropzzone open and share the files again.',
    },
    [DropzoneErrorCode.WEBRTC_FAILED]: {
      title: 'Direct connection failed',
      message: 'Your networks prevented a direct peer-to-peer WebRTC link from being established.',
      recovery: 'Connect both devices to the same Wi-Fi network, or configure an optional TURN relay server in Settings.',
    },
    [DropzoneErrorCode.TURN_UNAVAILABLE]: {
      title: 'Relay server unavailable',
      message: 'Direct peer-to-peer failed and no working TURN relay server is reachable.',
      recovery: 'Verify your custom TURN URL and credentials in Settings, or switch both devices onto a less restrictive network.',
    },
    [DropzoneErrorCode.UNSUPPORTED_BROWSER]: {
      title: 'Browser feature unavailable',
      message: 'This browser does not support required WebRTC DataChannel APIs.',
      recovery: 'Open Dropzzone in a modern version of Chrome, Edge, Firefox, or Safari.',
    },
    [DropzoneErrorCode.FILE_ACCESS_DENIED]: {
      title: 'File access denied',
      message: 'Your browser could not read or write the selected file.',
      recovery: 'Check file permissions and re-select the file before trying again.',
    },
    [DropzoneErrorCode.INSUFFICIENT_STORAGE]: {
      title: 'Insufficient device storage',
      message: 'There is not enough free disk space or browser memory to save this transfer.',
      recovery: 'Free up space on your device, or switch save mode to Direct to Disk on desktop Chrome/Edge.',
    },
    [DropzoneErrorCode.TRANSFER_CANCELLED]: {
      title: 'Transfer cancelled',
      message: 'The transfer was cancelled before all files were received and verified.',
      recovery: 'No partial files were marked complete. Start a new session whenever you are ready.',
    },
    [DropzoneErrorCode.INTEGRITY_FAILED]: {
      title: 'Integrity verification failed',
      message: 'One or more received files did not match the sender SHA-256 checksum.',
      recovery: 'Do not use the corrupted file. Delete it and send the file again over a stable connection.',
    },
    [DropzoneErrorCode.DECLINED]: {
      title: 'Transfer declined',
      message: 'The transfer request was declined. No file bytes were exchanged.',
      recovery: 'Start a new session if you meant to accept the transfer.',
    },
    [DropzoneErrorCode.SIGNALING_ERROR]: {
      title: 'Signaling unavailable',
      message: 'Could not reach the temporary Firestore signaling service to coordinate pairing.',
      recovery: 'Check your internet connection and retry in a moment.',
    },
  };

  const entry = catalog[code];
  return {
    code,
    title: entry.title,
    message: overrideMessage || entry.message,
    recovery: entry.recovery,
  };
}

export function isValidTurnUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return /^(turns?|stuns?):[a-zA-Z0-9.-]+(:\d{1,5})?(\?transport=(udp|tcp))?$/i.test(trimmed);
}
