import {
  ChunkSizeOption,
  ConnectionType,
  DropzoneError,
  DropzoneErrorCode,
  FileManifestItem,
  FileTransferState,
  SelectedFile,
  TransferProgressSnapshot,
  TransferStatus,
} from './types';
import {
  DISK_READ_BLOCK_BYTES,
  DISK_WRITE_COALESCE_BYTES,
  FileChunkManager,
} from './FileChunkManager';
import { IntegrityVerifier } from './IntegrityVerifier';
import { ParallelSha256Stream } from './HashWorker';
import { TransferProgressManager } from './TransferProgressManager';
import { createDropzoneError, sanitizeFilename } from './utils';

type ControlMessage =
  | { type: 'manifest'; files: FileManifestItem[] }
  | { type: 'file-start'; fileIndex: number; file: FileManifestItem }
  | { type: 'file-complete'; fileIndex: number; sha256: string; size: number }
  | { type: 'file-ack'; fileIndex: number; verified: boolean; sha256: string; error?: string }
  | { type: 'transfer-complete' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'cancel' }
  | { type: 'error'; code: DropzoneErrorCode; message?: string };

export interface DiskWriteTarget {
  mode: 'file' | 'directory';
  fileHandle?: FileSystemFileHandle;
  directoryHandle?: FileSystemDirectoryHandle;
}

interface ActiveReceiveContext {
  fileIndex: number;
  manifest: FileManifestItem;
  hasher: ParallelSha256Stream;
  receivedBytes: number;
  chunks: BlobPart[];
  writable: FileSystemWritableFileStream | null;
  writeBuffer: Uint8Array[];
  writeBufferBytes: number;
  savedDirectlyToDisk: boolean;
}

export class FileTransferEngine {
  private files: FileTransferState[] = [];
  private selectedFiles: SelectedFile[] = [];
  private manifest: FileManifestItem[] = [];
  private status: TransferStatus = 'pending';
  private currentFileIndex = 0;
  private isPaused = false;
  private cancelled = false;
  private remoteCancelled = false;
  private finished = false;
  private connectionType: ConnectionType = 'Connecting';
  private rttMs: number | null = null;
  private error: DropzoneError | null = null;

  private readonly progress = new TransferProgressManager();
  private lastEmitTime = 0;
  private activeReceive: ActiveReceiveContext | null = null;
  private ackPromises: Array<Promise<boolean>> = [];
  private ackResolvers = new Map<number, (msg: { verified: boolean; sha256: string; error?: string }) => void>();
  private pauseWaiters: Array<() => void> = [];
  private receiveQueue: Promise<void> = Promise.resolve();
  private generatedObjectUrls: string[] = [];

  constructor(
    private readonly role: 'sender' | 'receiver',
    private readonly channel: RTCDataChannel,
    private readonly onSnapshot: (snapshot: TransferProgressSnapshot) => void,
    private readonly options: {
      chunkSize?: ChunkSizeOption;
      sctpMaxMessageSize?: number;
      selectedFiles?: SelectedFile[];
      manifest?: FileManifestItem[];
      diskTarget?: DiskWriteTarget | null;
      autoTriggerDownload?: boolean;
    } = {},
  ) {
    this.selectedFiles = options.selectedFiles || [];
    this.manifest =
      options.manifest ||
      this.selectedFiles.map((f) => ({
        id: f.id,
        name: sanitizeFilename(f.name),
        size: f.size,
        mimeType: f.mimeType || 'application/octet-stream',
        extension: f.extension,
        category: f.category,
      }));

    this.files = this.manifest.map((f) => ({
      fileId: f.id,
      name: sanitizeFilename(f.name),
      size: f.size,
      mimeType: f.mimeType || 'application/octet-stream',
      extension: f.extension,
      category: f.category,
      transferredBytes: 0,
      speedBps: 0,
      etaSeconds: null,
      status: 'pending',
    }));

    this.bindChannel();
  }

  private bindChannel(): void {
    this.channel.binaryType = 'arraybuffer';
    this.channel.onmessage = (event) => {
      if (this.finished) return;
      if (typeof event.data === 'string') {
        this.handleControlMessage(event.data);
      } else if (event.data instanceof ArrayBuffer) {
        const buffer = event.data;
        // Fast path: when writing in-memory Blob (no async disk handle), process synchronously with zero microtask stall!
        if (this.activeReceive && !this.activeReceive.writable) {
          this.handleIncomingChunkSync(buffer);
        } else {
          this.receiveQueue = this.receiveQueue
            .then(() => this.handleIncomingChunkAsync(buffer))
            .catch((err) => {
              console.error('Chunk write error:', err);
              this.fail(createDropzoneError(DropzoneErrorCode.INSUFFICIENT_STORAGE));
            });
        }
      }
    };

    this.channel.onclose = () => {
      if (!this.finished && !this.cancelled && !this.remoteCancelled) {
        const code =
          this.role === 'sender'
            ? DropzoneErrorCode.RECEIVER_DISCONNECTED
            : DropzoneErrorCode.SENDER_DISCONNECTED;
        this.fail(createDropzoneError(code));
      }
    };
  }

  setConnectionPath(type: ConnectionType, rttMs: number | null): void {
    this.connectionType = type;
    this.rttMs = rttMs;
    this.emit(true);
  }

  private sendControl(msg: ControlMessage): void {
    if (this.channel.readyState === 'open') {
      try {
        this.channel.send(JSON.stringify(msg));
      } catch (err) {
        console.warn('Control message send failed:', err);
      }
    }
  }

  async startSending(): Promise<void> {
    if (this.role !== 'sender') return;
    // Auto-negotiate highest safe SCTP chunk size (default 192 KB, up to 240 KB)
    const chunkSize = FileChunkManager.negotiateChunkSize(
      this.options.chunkSize || 196608,
      this.options.sctpMaxMessageSize,
    );

    this.status = 'transferring';
    this.progress.start();
    this.emit(true);

    // Send full manifest immediately (covers >25 files summarized in Firestore)
    this.sendControl({ type: 'manifest', files: this.manifest });

    try {
      for (let i = 0; i < this.selectedFiles.length; i++) {
        if (this.cancelled || this.remoteCancelled || this.finished) break;

        this.currentFileIndex = i;
        const selected = this.selectedFiles[i];
        const fileState = this.files[i];
        const safeName = sanitizeFilename(selected.name);

        fileState.status = 'transferring';
        this.emit(true);

        const itemManifest: FileManifestItem = {
          id: selected.id,
          name: safeName,
          size: selected.size,
          mimeType: selected.mimeType || 'application/octet-stream',
          extension: selected.extension,
          category: selected.category,
        };
        this.sendControl({ type: 'file-start', fileIndex: i, file: itemManifest });

        const hasher = new ParallelSha256Stream();
        let blockOffset = 0;
        let chunkSeq = 0;

        // Read 2 MB blocks at a time from disk, slice synchronously into 192–240 KB SCTP frames
        while (blockOffset < selected.size) {
          if (this.cancelled || this.remoteCancelled || this.finished) break;
          await this.waitIfPaused();
          if (this.cancelled || this.remoteCancelled || this.finished) break;

          const blockEnd = Math.min(blockOffset + DISK_READ_BLOCK_BYTES, selected.size);
          let blockBuffer: ArrayBuffer;
          try {
            blockBuffer = await selected.file.slice(blockOffset, blockEnd).arrayBuffer();
          } catch {
            hasher.dispose();
            this.fail(createDropzoneError(DropzoneErrorCode.FILE_ACCESS_DENIED));
            return;
          }

          const blockBytes = new Uint8Array(blockBuffer);
          // Hand off entire 2 MB block to SHA-256 Web Worker in parallel (zero main-thread hashing stall!)
          hasher.updateCopy(blockBytes);

          let innerOffset = 0;
          while (innerOffset < blockBytes.byteLength) {
            if (this.cancelled || this.remoteCancelled || this.finished) break;
            if (this.isPaused) {
              await this.waitIfPaused();
              if (this.cancelled || this.remoteCancelled || this.finished) break;
            }

            if (this.channel.readyState !== 'open') break;
            await FileChunkManager.waitForBufferDrain(
              this.channel,
              () => this.cancelled || this.remoteCancelled || this.channel.readyState !== 'open',
            );
            if (this.cancelled || this.remoteCancelled || this.channel.readyState !== 'open') break;

            const innerEnd = Math.min(innerOffset + chunkSize, blockBytes.byteLength);
            const sliceView = blockBytes.subarray(innerOffset, innerEnd);
            const frame = FileChunkManager.encodeChunkSlice(i, chunkSeq++, sliceView);
            this.channel.send(frame);

            innerOffset = innerEnd;
            fileState.transferredBytes = blockOffset + innerOffset;
            this.emit(false);
          }

          blockOffset = blockEnd;
        }

        if (this.cancelled || this.remoteCancelled || this.finished) {
          hasher.dispose();
          break;
        }

        fileState.status = 'verifying';
        this.emit(true);

        // Compute final SHA-256 on worker and pipeline ACK wait while next file immediately begins streaming!
        const ackPromise = this.finalizeSentFileAsync(i, selected.size, hasher, fileState);
        this.ackPromises.push(ackPromise);
      }

      if (this.cancelled || this.remoteCancelled || this.finished) return;

      // Wait for all pipelined SHA-256 acknowledgements before declaring overall completion
      const results = await Promise.all(this.ackPromises);
      if (this.cancelled || this.remoteCancelled || this.finished) return;

      if (results.some((ok) => !ok)) {
        this.fail(createDropzoneError(DropzoneErrorCode.INTEGRITY_FAILED));
        return;
      }

      this.status = 'completed';
      this.finished = true;
      this.sendControl({ type: 'transfer-complete' });
      this.emit(true);
    } catch (err) {
      if (!this.finished && !this.cancelled && !this.remoteCancelled) {
        console.error('Sender transfer error:', err);
        this.fail(createDropzoneError(DropzoneErrorCode.WEBRTC_FAILED));
      }
    }
  }

  private async finalizeSentFileAsync(
    fileIndex: number,
    expectedSize: number,
    hasher: ParallelSha256Stream,
    fileState: FileTransferState,
  ): Promise<boolean> {
    const localHash = await hasher.digestHex();
    if (this.cancelled || this.remoteCancelled || this.finished) return false;

    fileState.sha256 = localHash;
    this.sendControl({
      type: 'file-complete',
      fileIndex,
      sha256: localHash,
      size: expectedSize,
    });

    const ack = await this.waitForFileAck(fileIndex);
    if (this.cancelled || this.remoteCancelled || this.finished) return false;

    fileState.remoteSha256 = ack.sha256;
    fileState.verified = ack.verified;
    if (ack.verified) {
      fileState.status = 'completed';
      fileState.transferredBytes = fileState.size;
      this.emit(true);
      return true;
    }

    fileState.status = 'mismatch';
    fileState.error = ack.error || 'SHA-256 verification mismatch.';
    this.emit(true);
    return false;
  }

  private waitForFileAck(
    fileIndex: number,
  ): Promise<{ verified: boolean; sha256: string; error?: string }> {
    return new Promise((resolve) => {
      const timeout = window.setTimeout(() => {
        if (this.ackResolvers.has(fileIndex)) {
          this.ackResolvers.delete(fileIndex);
          resolve({ verified: false, sha256: '', error: 'Timed out waiting for integrity acknowledgement.' });
        }
      }, 60000);

      this.ackResolvers.set(fileIndex, (result) => {
        clearTimeout(timeout);
        resolve(result);
      });
    });
  }

  private handleControlMessage(raw: string): void {
    let msg: ControlMessage;
    try {
      msg = JSON.parse(raw) as ControlMessage;
    } catch {
      return;
    }

    switch (msg.type) {
      case 'manifest': {
        if (this.role === 'receiver' && Array.isArray(msg.files)) {
          this.manifest = msg.files;
          this.files = msg.files.map((f) => ({
            fileId: f.id,
            name: sanitizeFilename(f.name),
            size: Math.max(0, Number(f.size) || 0),
            mimeType: f.mimeType || 'application/octet-stream',
            extension: f.extension || '',
            category: f.category || 'other',
            transferredBytes: 0,
            speedBps: 0,
            etaSeconds: null,
            status: 'pending',
          }));
          if (this.status === 'pending') {
            this.status = 'transferring';
            this.progress.start();
          }
          this.emit(true);
        }
        break;
      }
      case 'file-start': {
        if (this.role === 'receiver') {
          this.receiveQueue = this.receiveQueue.then(() =>
            this.beginIncomingFile(msg.fileIndex, msg.file),
          );
        }
        break;
      }
      case 'file-complete': {
        if (this.role === 'receiver') {
          this.receiveQueue = this.receiveQueue.then(() =>
            this.finalizeIncomingFile(msg.fileIndex, msg.sha256, msg.size),
          );
        }
        break;
      }
      case 'file-ack': {
        if (this.role === 'sender') {
          const resolver = this.ackResolvers.get(msg.fileIndex);
          if (resolver) {
            this.ackResolvers.delete(msg.fileIndex);
            resolver({ verified: msg.verified, sha256: msg.sha256, error: msg.error });
          }
        }
        break;
      }
      case 'transfer-complete': {
        if (this.role === 'receiver') {
          this.receiveQueue = this.receiveQueue.then(() => {
            if (!this.finished && !this.cancelled && this.status !== 'failed' && this.status !== 'mismatch') {
              this.status = 'completed';
              this.finished = true;
              this.emit(true);
            }
          });
        }
        break;
      }
      case 'pause': {
        this.isPaused = true;
        if (this.status === 'transferring') this.status = 'paused';
        this.emit(true);
        break;
      }
      case 'resume': {
        this.isPaused = false;
        if (this.status === 'paused') this.status = 'transferring';
        this.releasePauseWaiters();
        this.emit(true);
        break;
      }
      case 'cancel': {
        this.remoteCancelled = true;
        this.status = 'cancelled';
        this.finished = true;
        this.error = createDropzoneError(DropzoneErrorCode.TRANSFER_CANCELLED);
        this.releasePauseWaiters();
        this.abortActiveWritable();
        this.emit(true);
        break;
      }
      case 'error': {
        this.fail(createDropzoneError(msg.code, msg.message));
        break;
      }
    }
  }

  private async beginIncomingFile(fileIndex: number, file: FileManifestItem): Promise<void> {
    if (this.cancelled || this.finished) return;
    if (this.status === 'pending') {
      this.status = 'transferring';
      this.progress.start();
    }

    const safeName = sanitizeFilename(file.name);
    this.currentFileIndex = fileIndex;

    if (!this.files[fileIndex]) {
      this.files[fileIndex] = {
        fileId: file.id,
        name: safeName,
        size: file.size,
        mimeType: file.mimeType || 'application/octet-stream',
        extension: file.extension || '',
        category: file.category || 'other',
        transferredBytes: 0,
        speedBps: 0,
        etaSeconds: null,
        status: 'transferring',
      };
    } else {
      this.files[fileIndex].status = 'transferring';
    }

    let writable: FileSystemWritableFileStream | null = null;
    let savedDirectlyToDisk = false;

    const target = this.options.diskTarget;
    if (target) {
      try {
        if (target.mode === 'file' && target.fileHandle && fileIndex === 0) {
          writable = await target.fileHandle.createWritable();
          savedDirectlyToDisk = true;
        } else if (target.mode === 'directory' && target.directoryHandle) {
          const handle = await target.directoryHandle.getFileHandle(safeName, { create: true });
          writable = await handle.createWritable();
          savedDirectlyToDisk = true;
        }
      } catch (err) {
        console.warn('Direct disk stream unavailable, using Blob fallback:', err);
        writable = null;
        savedDirectlyToDisk = false;
      }
    }

    this.activeReceive = {
      fileIndex,
      manifest: { ...file, name: safeName },
      hasher: new ParallelSha256Stream(),
      receivedBytes: 0,
      chunks: [],
      writable,
      writeBuffer: [],
      writeBufferBytes: 0,
      savedDirectlyToDisk,
    };

    this.emit(true);
  }

  private handleIncomingChunkSync(buffer: ArrayBuffer): void {
    const ctx = this.activeReceive;
    if (!ctx || this.cancelled || this.finished) return;
    const frame = FileChunkManager.decodeChunk(buffer);
    if (!frame || frame.fileIndex !== ctx.fileIndex) return;

    // Copy once into a compact typed slice owned by this Blob chunk
    const copy = new Uint8Array(frame.payload.byteLength);
    copy.set(frame.payload);

    ctx.hasher.updateCopy(copy);
    ctx.chunks.push(copy);
    ctx.receivedBytes += copy.byteLength;

    const fileState = this.files[ctx.fileIndex];
    if (fileState) {
      fileState.transferredBytes = ctx.receivedBytes;
    }

    this.emit(false);
  }

  private async handleIncomingChunkAsync(buffer: ArrayBuffer): Promise<void> {
    const ctx = this.activeReceive;
    if (!ctx || this.cancelled || this.finished) return;
    const frame = FileChunkManager.decodeChunk(buffer);
    if (!frame || frame.fileIndex !== ctx.fileIndex) return;

    const copy = new Uint8Array(frame.payload.byteLength);
    copy.set(frame.payload);

    ctx.hasher.updateCopy(copy);

    if (ctx.writable) {
      // Coalesce into 2 MB disk writes to slash filesystem syscall latency
      ctx.writeBuffer.push(copy);
      ctx.writeBufferBytes += copy.byteLength;
      if (ctx.writeBufferBytes >= DISK_WRITE_COALESCE_BYTES) {
        await this.flushDiskWriteBuffer(ctx);
      }
    } else {
      ctx.chunks.push(copy);
    }

    ctx.receivedBytes += copy.byteLength;
    const fileState = this.files[ctx.fileIndex];
    if (fileState) {
      fileState.transferredBytes = ctx.receivedBytes;
    }

    this.emit(false);
  }

  private async flushDiskWriteBuffer(ctx: ActiveReceiveContext): Promise<void> {
    if (!ctx.writable || ctx.writeBufferBytes === 0) return;
    const merged = new Uint8Array(ctx.writeBufferBytes);
    let pos = 0;
    for (const part of ctx.writeBuffer) {
      merged.set(part, pos);
      pos += part.byteLength;
    }
    ctx.writeBuffer = [];
    ctx.writeBufferBytes = 0;
    await ctx.writable.write(merged);
  }

  private async finalizeIncomingFile(
    fileIndex: number,
    expectedSha256: string,
    expectedSize: number,
  ): Promise<void> {
    const ctx = this.activeReceive;
    if (!ctx || ctx.fileIndex !== fileIndex) return;

    const fileState = this.files[fileIndex];
    if (fileState) {
      fileState.status = 'verifying';
      this.emit(true);
    }

    if (ctx.writable) {
      await this.flushDiskWriteBuffer(ctx);
    }

    const actualSha256 = await ctx.hasher.digestHex();
    const sizeMatches = ctx.receivedBytes === expectedSize;
    const hashMatches = IntegrityVerifier.verify(expectedSha256, actualSha256);
    const verified = sizeMatches && hashMatches;

    if (ctx.writable) {
      try {
        if (verified) {
          await ctx.writable.close();
        } else {
          await ctx.writable.abort();
        }
      } catch (err) {
        console.warn('Writable stream close error:', err);
      }
    }

    let downloadUrl: string | undefined;
    if (!ctx.savedDirectlyToDisk && verified) {
      const blob = new Blob(ctx.chunks, {
        type: ctx.manifest.mimeType || 'application/octet-stream',
      });
      ctx.chunks = [];
      downloadUrl = URL.createObjectURL(blob);
      this.generatedObjectUrls.push(downloadUrl);

      if (this.options.autoTriggerDownload !== false) {
        this.triggerBrowserDownload(downloadUrl, ctx.manifest.name);
      }
    } else {
      ctx.chunks = [];
    }

    this.activeReceive = null;

    if (fileState) {
      fileState.sha256 = actualSha256;
      fileState.remoteSha256 = expectedSha256;
      fileState.verified = verified;
      fileState.downloadUrl = downloadUrl;
      fileState.savedDirectlyToDisk = ctx.savedDirectlyToDisk;
      fileState.transferredBytes = verified ? expectedSize : ctx.receivedBytes;
      fileState.status = verified ? 'completed' : 'mismatch';
      if (!verified) {
        fileState.error = !sizeMatches
          ? 'Received file size did not match sender.'
          : 'SHA-256 checksum mismatch.';
      }
    }

    this.sendControl({
      type: 'file-ack',
      fileIndex,
      verified,
      sha256: actualSha256,
      error: verified ? undefined : 'Integrity verification failed.',
    });

    if (!verified) {
      this.fail(createDropzoneError(DropzoneErrorCode.INTEGRITY_FAILED));
      return;
    }

    this.emit(true);
  }

  private triggerBrowserDownload(url: string, filename: string): void {
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = sanitizeFilename(filename);
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      window.setTimeout(() => {
        a.remove();
      }, 1500);
    } catch {
      // Manual download button remains available
    }
  }

  togglePause(): void {
    if (this.finished || this.cancelled) return;
    if (this.isPaused) {
      this.isPaused = false;
      this.status = 'transferring';
      this.sendControl({ type: 'resume' });
      this.releasePauseWaiters();
    } else {
      this.isPaused = true;
      this.status = 'paused';
      this.sendControl({ type: 'pause' });
    }
    this.emit(true);
  }

  cancel(): void {
    if (this.finished || this.cancelled) return;
    this.cancelled = true;
    this.finished = true;
    this.status = 'cancelled';
    this.error = createDropzoneError(DropzoneErrorCode.TRANSFER_CANCELLED);
    this.sendControl({ type: 'cancel' });
    this.releasePauseWaiters();
    this.ackResolvers.forEach((resolve) =>
      resolve({ verified: false, sha256: '', error: 'Cancelled' }),
    );
    this.ackResolvers.clear();
    this.abortActiveWritable();
    this.emit(true);
  }

  private fail(err: DropzoneError): void {
    if (this.finished) return;
    this.finished = true;
    this.status = err.code === DropzoneErrorCode.INTEGRITY_FAILED ? 'mismatch' : 'failed';
    this.error = err;
    this.releasePauseWaiters();
    this.ackResolvers.forEach((resolve) =>
      resolve({ verified: false, sha256: '', error: err.message }),
    );
    this.ackResolvers.clear();
    this.abortActiveWritable();
    this.emit(true);
  }

  private abortActiveWritable(): void {
    if (this.activeReceive) {
      this.activeReceive.hasher.dispose();
      if (this.activeReceive.writable) {
        this.activeReceive.writable.abort().catch(() => {});
        this.activeReceive.writable = null;
      }
      this.activeReceive.chunks = [];
      this.activeReceive.writeBuffer = [];
      this.activeReceive.writeBufferBytes = 0;
      this.activeReceive = null;
    }
  }

  private waitIfPaused(): Promise<void> {
    if (!this.isPaused || this.cancelled || this.remoteCancelled) return Promise.resolve();
    return new Promise((resolve) => {
      this.pauseWaiters.push(resolve);
    });
  }

  private releasePauseWaiters(): void {
    const waiters = this.pauseWaiters;
    this.pauseWaiters = [];
    waiters.forEach((w) => w());
  }

  getSnapshot(): TransferProgressSnapshot {
    const totalBytes = this.files.reduce((sum, f) => sum + f.size, 0);
    const transferredBytes = this.files.reduce((sum, f) => sum + f.transferredBytes, 0);
    const completedFilesCount = this.files.filter((f) => f.status === 'completed').length;
    const stats = this.progress.sample(transferredBytes, totalBytes);

    return {
      status: this.status,
      files: this.files.map((f) => ({ ...f })),
      currentFileIndex: this.currentFileIndex,
      completedFilesCount,
      totalFiles: this.files.length,
      transferredBytes,
      totalBytes,
      speedBps: this.isPaused ? 0 : stats.speedBps,
      averageSpeedBps: stats.averageSpeedBps,
      etaSeconds: this.status === 'completed' ? 0 : this.isPaused ? null : stats.etaSeconds,
      elapsedMs: stats.elapsedMs,
      percent: this.status === 'completed' ? 100 : stats.percent,
      isPaused: this.isPaused,
      connectionType: this.connectionType,
      rttMs: this.rttMs,
      error: this.error,
    };
  }

  private emit(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastEmitTime < 110) return;
    this.lastEmitTime = now;
    this.onSnapshot(this.getSnapshot());
  }

  disposeUrls(): void {
    this.generatedObjectUrls.forEach((url) => URL.revokeObjectURL(url));
    this.generatedObjectUrls = [];
  }
}
