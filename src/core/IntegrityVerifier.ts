/**
 * Pure TypeScript incremental SHA-256 implementation (FIPS 180-4).
 * Allows streaming verification of arbitrarily large files chunk-by-chunk
 * with constant O(1) memory overhead instead of buffering full files in RAM.
 */

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(n: number, x: number): number {
  return (x >>> n) | (x << (32 - n));
}

export class StreamingSha256 {
  private h0 = 0x6a09e667;
  private h1 = 0xbb67ae85;
  private h2 = 0x3c6ef372;
  private h3 = 0xa54ff53a;
  private h4 = 0x510e527f;
  private h5 = 0x9b05688c;
  private h6 = 0x1f83d9ab;
  private h7 = 0x5be0cd19;

  private readonly block = new Uint8Array(64);
  private readonly w = new Uint32Array(64);
  private blockLen = 0;
  private totalBytes = 0;
  private finalized = false;

  update(input: ArrayBuffer | Uint8Array): void {
    if (this.finalized) {
      throw new Error('Cannot update finalized StreamingSha256 hasher.');
    }
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    let offset = 0;
    this.totalBytes += bytes.length;

    while (offset < bytes.length) {
      const copyLen = Math.min(64 - this.blockLen, bytes.length - offset);
      this.block.set(bytes.subarray(offset, offset + copyLen), this.blockLen);
      this.blockLen += copyLen;
      offset += copyLen;

      if (this.blockLen === 64) {
        this.compress(this.block);
        this.blockLen = 0;
      }
    }
  }

  private compress(chunk: Uint8Array): void {
    const w = this.w;
    for (let i = 0; i < 16; i++) {
      const j = i * 4;
      w[i] =
        ((chunk[j] << 24) |
          (chunk[j + 1] << 16) |
          (chunk[j + 2] << 8) |
          chunk[j + 3]) >>>
        0;
    }

    for (let i = 16; i < 64; i++) {
      const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
      const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = this.h0;
    let b = this.h1;
    let c = this.h2;
    let d = this.h3;
    let e = this.h4;
    let f = this.h5;
    let g = this.h6;
    let h = this.h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    this.h0 = (this.h0 + a) >>> 0;
    this.h1 = (this.h1 + b) >>> 0;
    this.h2 = (this.h2 + c) >>> 0;
    this.h3 = (this.h3 + d) >>> 0;
    this.h4 = (this.h4 + e) >>> 0;
    this.h5 = (this.h5 + f) >>> 0;
    this.h6 = (this.h6 + g) >>> 0;
    this.h7 = (this.h7 + h) >>> 0;
  }

  digestHex(): string {
    if (!this.finalized) {
      const bitLen = this.totalBytes * 8;
      this.block[this.blockLen++] = 0x80;

      if (this.blockLen > 56) {
        this.block.fill(0, this.blockLen, 64);
        this.compress(this.block);
        this.blockLen = 0;
      }

      this.block.fill(0, this.blockLen, 56);
      const highBits = Math.floor(bitLen / 0x100000000);
      const lowBits = bitLen >>> 0;

      this.block[56] = (highBits >>> 24) & 0xff;
      this.block[57] = (highBits >>> 16) & 0xff;
      this.block[58] = (highBits >>> 8) & 0xff;
      this.block[59] = highBits & 0xff;
      this.block[60] = (lowBits >>> 24) & 0xff;
      this.block[61] = (lowBits >>> 16) & 0xff;
      this.block[62] = (lowBits >>> 8) & 0xff;
      this.block[63] = lowBits & 0xff;

      this.compress(this.block);
      this.finalized = true;
    }

    return [this.h0, this.h1, this.h2, this.h3, this.h4, this.h5, this.h6, this.h7]
      .map((v) => v.toString(16).padStart(8, '0'))
      .join('');
  }
}

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  const hasher = new StreamingSha256();
  hasher.update(bytes);
  return hasher.digestHex();
}

function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  crypto.getRandomValues(out);
  return out;
}

export function generateSessionId(): string {
  const bytes = randomBytes(20);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generatePeerToken(): string {
  const bytes = randomBytes(24);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generatePeerId(): string {
  const bytes = randomBytes(12);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generatePairingCode(): string {
  // Rejection sampling avoids modulo bias across 000000-999999
  const max = 4294000000;
  const arr = new Uint32Array(1);
  let num = 0;
  do {
    crypto.getRandomValues(arr);
    num = arr[0];
  } while (num >= max);
  return String(num % 1000000).padStart(6, '0');
}

export function shortenHash(hash?: string): string {
  if (!hash || hash.length < 12) return hash || '—';
  return `${hash.slice(0, 8)}…${hash.slice(-6)}`;
}

export class IntegrityVerifier {
  static createStream(): StreamingSha256 {
    return new StreamingSha256();
  }

  static verify(expectedHex: string, actualHex: string): boolean {
    if (!expectedHex || !actualHex) return false;
    const a = expectedHex.toLowerCase();
    const b = actualHex.toLowerCase();
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
      diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
  }
}
