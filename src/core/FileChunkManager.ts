/**
 * Turbo binary wire framing and high-throughput bufferedAmount backpressure controller.
 *
 * Frame format:
 *   [0]     uint8  frameType  (0x01 = file chunk)
 *   [1..4]  uint32 fileIndex  (big-endian)
 *   [5..8]  uint32 chunkSeq   (big-endian)
 *   [9..]   bytes  raw file slice payload
 */

export const CHUNK_FRAME_TYPE = 0x01;
export const CHUNK_HEADER_BYTES = 9;
// Saturated SCTP pipeline watermarks for fast LAN / Wi-Fi 6 / Thunderbolt links
export const BUFFER_HIGH_WATERMARK = 8 * 1024 * 1024; // 8 MB
export const BUFFER_LOW_WATERMARK = 2 * 1024 * 1024; // 2 MB
export const DISK_READ_BLOCK_BYTES = 2 * 1024 * 1024; // 2 MB read-ahead block
export const DISK_WRITE_COALESCE_BYTES = 2 * 1024 * 1024; // 2 MB coalesced disk writes

export interface DecodedChunkFrame {
  fileIndex: number;
  chunkSeq: number;
  payload: Uint8Array;
}

export class FileChunkManager {
  static encodeChunkSlice(
    fileIndex: number,
    chunkSeq: number,
    src: Uint8Array,
  ): ArrayBuffer {
    const frame = new Uint8Array(CHUNK_HEADER_BYTES + src.byteLength);
    const view = new DataView(frame.buffer);
    view.setUint8(0, CHUNK_FRAME_TYPE);
    view.setUint32(1, fileIndex, false);
    view.setUint32(5, chunkSeq, false);
    frame.set(src, CHUNK_HEADER_BYTES);
    return frame.buffer;
  }

  static encodeChunk(fileIndex: number, chunkSeq: number, payload: ArrayBuffer): ArrayBuffer {
    return this.encodeChunkSlice(fileIndex, chunkSeq, new Uint8Array(payload));
  }

  static decodeChunk(buffer: ArrayBuffer): DecodedChunkFrame | null {
    if (buffer.byteLength < CHUNK_HEADER_BYTES) return null;
    const view = new DataView(buffer);
    const type = view.getUint8(0);
    if (type !== CHUNK_FRAME_TYPE) return null;
    const fileIndex = view.getUint32(1, false);
    const chunkSeq = view.getUint32(5, false);
    const payload = new Uint8Array(buffer, CHUNK_HEADER_BYTES);
    return { fileIndex, chunkSeq, payload };
  }

  /**
   * Computes safe maximum chunk size negotiated by the WebRTC SCTP transport.
   * Caps at requested size (up to 240 KB) and falls back cleanly on tighter stacks.
   */
  static negotiateChunkSize(requested: number, sctpMaxMessageSize?: number): number {
    const hardCap =
      sctpMaxMessageSize && sctpMaxMessageSize > 16384
        ? Math.min(245760, Math.floor(sctpMaxMessageSize) - CHUNK_HEADER_BYTES - 64)
        : 196608;
    // Align to 16 KB boundary, floor at 16 KB
    const raw = Math.max(16384, Math.min(requested, hardCap));
    return Math.max(16384, Math.floor(raw / 16384) * 16384);
  }

  static waitForBufferDrain(
    channel: RTCDataChannel,
    shouldAbort: () => boolean,
  ): Promise<void> {
    if (channel.bufferedAmount < BUFFER_HIGH_WATERMARK || shouldAbort()) {
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        channel.removeEventListener('bufferedamountlow', onLow);
        clearInterval(poll);
        resolve();
      };

      const onLow = () => {
        if (channel.bufferedAmount <= BUFFER_LOW_WATERMARK || shouldAbort()) {
          done();
        }
      };

      channel.bufferedAmountLowThreshold = BUFFER_LOW_WATERMARK;
      channel.addEventListener('bufferedamountlow', onLow);

      // Fast 12ms poll fallback so the pipe never idles if a browser skips the event
      const poll = window.setInterval(() => {
        if (
          channel.readyState !== 'open' ||
          channel.bufferedAmount <= BUFFER_LOW_WATERMARK ||
          shouldAbort()
        ) {
          done();
        }
      }, 12);
    });
  }
}
