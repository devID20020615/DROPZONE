import { StreamingSha256 } from './IntegrityVerifier';

/**
 * Offloads incremental SHA-256 hashing onto a dedicated Web Worker CPU thread
 * so the main thread can saturate WebRTC DataChannel send/receive throughput.
 * Falls back transparently to main-thread StreamingSha256 if Workers are blocked.
 */

const WORKER_SCRIPT = `
const K = new Uint32Array([
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
]);

class WSha {
  constructor() {
    this.h0=0x6a09e667; this.h1=0xbb67ae85; this.h2=0x3c6ef372; this.h3=0xa54ff53a;
    this.h4=0x510e527f; this.h5=0x9b05688c; this.h6=0x1f83d9ab; this.h7=0x5be0cd19;
    this.block = new Uint8Array(64);
    this.w = new Uint32Array(64);
    this.blockLen = 0;
    this.totalBytes = 0;
  }
  update(buf) {
    const bytes = new Uint8Array(buf);
    let offset = 0;
    const len = bytes.length;
    this.totalBytes += len;
    if (this.blockLen > 0) {
      const need = 64 - this.blockLen;
      if (len < need) {
        this.block.set(bytes, this.blockLen);
        this.blockLen += len;
        return;
      }
      this.block.set(bytes.subarray(0, need), this.blockLen);
      this.compress(this.block, 0);
      this.blockLen = 0;
      offset = need;
    }
    while (offset + 64 <= len) {
      this.compress(bytes, offset);
      offset += 64;
    }
    if (offset < len) {
      this.block.set(bytes.subarray(offset), 0);
      this.blockLen = len - offset;
    }
  }
  compress(chunk, off) {
    const w = this.w;
    for (let i = 0; i < 16; i++) {
      const j = off + (i << 2);
      w[i] = ((chunk[j] << 24) | (chunk[j+1] << 16) | (chunk[j+2] << 8) | chunk[j+3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const x = w[i-15];
      const y = w[i-2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = (w[i-16] + s0 + w[i-7] + s1) >>> 0;
    }
    let a=this.h0, b=this.h1, c=this.h2, d=this.h3, e=this.h4, f=this.h5, g=this.h6, h=this.h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h=g; g=f; f=e; e=(d+temp1)>>>0; d=c; c=b; b=a; a=(temp1+temp2)>>>0;
    }
    this.h0=(this.h0+a)>>>0; this.h1=(this.h1+b)>>>0; this.h2=(this.h2+c)>>>0; this.h3=(this.h3+d)>>>0;
    this.h4=(this.h4+e)>>>0; this.h5=(this.h5+f)>>>0; this.h6=(this.h6+g)>>>0; this.h7=(this.h7+h)>>>0;
  }
  digest() {
    const bitLen = this.totalBytes * 8;
    this.block[this.blockLen++] = 0x80;
    if (this.blockLen > 56) {
      this.block.fill(0, this.blockLen, 64);
      this.compress(this.block, 0);
      this.blockLen = 0;
    }
    this.block.fill(0, this.blockLen, 56);
    const hi = Math.floor(bitLen / 0x100000000);
    const lo = bitLen >>> 0;
    this.block[56]=(hi>>>24)&255; this.block[57]=(hi>>>16)&255; this.block[58]=(hi>>>8)&255; this.block[59]=hi&255;
    this.block[60]=(lo>>>24)&255; this.block[61]=(lo>>>16)&255; this.block[62]=(lo>>>8)&255; this.block[63]=lo&255;
    this.compress(this.block, 0);
    return [this.h0,this.h1,this.h2,this.h3,this.h4,this.h5,this.h6,this.h7].map(v => v.toString(16).padStart(8,'0')).join('');
  }
}

const instances = new Map();
self.onmessage = (e) => {
  const m = e.data;
  if (m.op === 'init') {
    instances.set(m.id, new WSha());
  } else if (m.op === 'update') {
    const inst = instances.get(m.id);
    if (inst) inst.update(m.buf);
  } else if (m.op === 'digest') {
    const inst = instances.get(m.id);
    const hex = inst ? inst.digest() : '';
    instances.delete(m.id);
    self.postMessage({ id: m.id, hex });
  } else if (m.op === 'drop') {
    instances.delete(m.id);
  }
};
`;

let workerInstance: Worker | null = null;
let workerFailed = false;
let workerUrl: string | null = null;
let nextStreamId = 1;
const pendingDigests = new Map<number, (hex: string) => void>();

function getWorker(): Worker | null {
  if (workerFailed || typeof Worker === 'undefined' || typeof Blob === 'undefined') return null;
  if (workerInstance) return workerInstance;
  try {
    const blob = new Blob([WORKER_SCRIPT], { type: 'application/javascript' });
    workerUrl = URL.createObjectURL(blob);
    workerInstance = new Worker(workerUrl);
    workerInstance.onmessage = (e) => {
      const { id, hex } = e.data as { id: number; hex: string };
      const resolve = pendingDigests.get(id);
      if (resolve) {
        pendingDigests.delete(id);
        resolve(hex);
      }
    };
    workerInstance.onerror = () => {
      workerFailed = true;
      workerInstance = null;
      pendingDigests.forEach((resolve) => resolve(''));
      pendingDigests.clear();
    };
    return workerInstance;
  } catch {
    workerFailed = true;
    return null;
  }
}

export class ParallelSha256Stream {
  private readonly streamId: number | null;
  private readonly worker: Worker | null;
  private readonly fallback: StreamingSha256 | null;

  constructor() {
    this.worker = getWorker();
    if (this.worker) {
      this.streamId = nextStreamId++;
      this.fallback = null;
      this.worker.postMessage({ op: 'init', id: this.streamId });
    } else {
      this.streamId = null;
      this.fallback = new StreamingSha256();
    }
  }

  updateCopy(bytes: Uint8Array): void {
    if (this.worker && this.streamId !== null) {
      // Copy buffer slice cleanly and transfer ownership zero-copy to worker thread
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      this.worker.postMessage({ op: 'update', id: this.streamId, buf: copy.buffer }, [copy.buffer]);
    } else if (this.fallback) {
      this.fallback.update(bytes);
    }
  }

  async digestHex(): Promise<string> {
    if (this.worker && this.streamId !== null) {
      const id = this.streamId;
      return new Promise<string>((resolve) => {
        pendingDigests.set(id, resolve);
        this.worker!.postMessage({ op: 'digest', id });
      });
    }
    return this.fallback ? this.fallback.digestHex() : '';
  }

  dispose(): void {
    if (this.worker && this.streamId !== null) {
      pendingDigests.delete(this.streamId);
      this.worker.postMessage({ op: 'drop', id: this.streamId });
    }
  }
}

export function disposeHashWorker(): void {
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
  }
  if (workerUrl) {
    URL.revokeObjectURL(workerUrl);
    workerUrl = null;
  }
}
