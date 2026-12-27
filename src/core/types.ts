export type DeviceCategory = 'desktop' | 'laptop' | 'tablet' | 'mobile';

export interface DeviceInfo {
  name: string;
  category: DeviceCategory;
  browser: string;
  platform: string;
  tempId: string;
}

export type FileCategory =
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'pdf'
  | 'archive'
  | 'design'
  | 'code'
  | 'other';

export interface FileManifestItem {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  extension: string;
  category: FileCategory;
  relativePath?: string;
}

export interface SelectedFile extends FileManifestItem {
  file: File;
  thumbnailUrl?: string;
}

export type SessionStatus =
  | 'waiting'
  | 'paired'
  | 'sender_approved'
  | 'receiver_accepted'
  | 'ready'
  | 'transferring'
  | 'completed'
  | 'declined'
  | 'cancelled'
  | 'expired';

export interface PeerSessionRecord {
  peerId: string;
  status: SessionStatus;
  receiverTokenHash: string;
  receiverDevice: DeviceInfo;
  offer?: string | null;
  answer?: string | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PairingSession {
  id: string;
  code: string;
  status: SessionStatus;
  senderTokenHash: string;
  receiverTokenHash?: string | null;
  senderDevice: DeviceInfo;
  receiverDevice?: DeviceInfo | null;
  manifest: FileManifestItem[];
  totalFiles: number;
  totalBytes: number;
  allowMulti?: boolean;
  maxPeers?: number;
  roomLocked?: boolean;
  offer?: string | null;
  answer?: string | null;
  createdAtMs: number;
  expiresAtMs: number;
}

export type ConnectionType = 'Direct P2P' | 'TURN Relay' | 'Connecting' | 'Unknown';

export type TransferDirection = 'sent' | 'received';

export type TransferStatus =
  | 'pending'
  | 'transferring'
  | 'verifying'
  | 'completed'
  | 'paused'
  | 'failed'
  | 'cancelled'
  | 'mismatch';

export interface FileTransferState {
  fileId: string;
  name: string;
  size: number;
  mimeType: string;
  extension: string;
  category: FileCategory;
  transferredBytes: number;
  speedBps: number;
  etaSeconds: number | null;
  status: TransferStatus;
  sha256?: string;
  remoteSha256?: string;
  verified?: boolean;
  error?: string;
  downloadUrl?: string;
  savedDirectlyToDisk?: boolean;
}

export interface TransferProgressSnapshot {
  status: TransferStatus;
  files: FileTransferState[];
  currentFileIndex: number;
  completedFilesCount: number;
  totalFiles: number;
  transferredBytes: number;
  totalBytes: number;
  speedBps: number;
  averageSpeedBps: number;
  etaSeconds: number | null;
  elapsedMs: number;
  percent: number;
  isPaused: boolean;
  connectionType: ConnectionType;
  rttMs?: number | null;
  error?: DropzoneError | null;
}

export interface MultiPeerTransferItem {
  peerId: string;
  peerDevice: DeviceInfo;
  direction: TransferDirection;
  snapshot: TransferProgressSnapshot;
}

export interface TransferHistoryRecord {
  id: string;
  sessionId: string;
  direction: TransferDirection;
  peerName: string;
  peerCategory: DeviceCategory;
  peerPlatform: string;
  files: Array<{
    name: string;
    size: number;
    mimeType: string;
    extension: string;
    sha256?: string;
    verified?: boolean;
  }>;
  totalFiles: number;
  totalBytes: number;
  durationMs: number;
  averageSpeedBps: number;
  connectionType: ConnectionType;
  status: 'completed' | 'failed' | 'cancelled' | 'mismatch';
  timestamp: number;
}

export interface TurnConfig {
  enabled: boolean;
  url: string;
  username: string;
  credential: string;
}

export type ThemeMode = 'dark' | 'light';
export type DownloadPreference = 'stream' | 'blob';
export type ChunkSizeOption = 65536 | 131072 | 196608 | 245760;

export interface AppSettings {
  deviceName: string;
  theme: ThemeMode;
  downloadPreference: DownloadPreference;
  chunkSize: ChunkSizeOption;
  autoAccept: boolean;
  usePublicRelay: boolean;
  turn: TurnConfig;
}

export enum DropzoneErrorCode {
  QR_PERMISSION_DENIED = 'QR_PERMISSION_DENIED',
  CAMERA_UNAVAILABLE = 'CAMERA_UNAVAILABLE',
  INVALID_CODE = 'INVALID_CODE',
  EXPIRED_CODE = 'EXPIRED_CODE',
  RATE_LIMITED = 'RATE_LIMITED',
  SESSION_FULL = 'SESSION_FULL',
  RECEIVER_DISCONNECTED = 'RECEIVER_DISCONNECTED',
  SENDER_DISCONNECTED = 'SENDER_DISCONNECTED',
  WEBRTC_FAILED = 'WEBRTC_FAILED',
  TURN_UNAVAILABLE = 'TURN_UNAVAILABLE',
  UNSUPPORTED_BROWSER = 'UNSUPPORTED_BROWSER',
  FILE_ACCESS_DENIED = 'FILE_ACCESS_DENIED',
  INSUFFICIENT_STORAGE = 'INSUFFICIENT_STORAGE',
  TRANSFER_CANCELLED = 'TRANSFER_CANCELLED',
  INTEGRITY_FAILED = 'INTEGRITY_FAILED',
  DECLINED = 'DECLINED',
  SIGNALING_ERROR = 'SIGNALING_ERROR',
}

export interface DropzoneError {
  code: DropzoneErrorCode;
  title: string;
  message: string;
  recovery: string;
}

export interface DiagnosticCheck {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail' | 'pending';
  detail: string;
}

export type AppView =
  | 'home'
  | 'send'
  | 'pair-sender'
  | 'receive'
  | 'transfer'
  | 'complete'
  | 'history'
  | 'settings'
  | 'how-it-works';
