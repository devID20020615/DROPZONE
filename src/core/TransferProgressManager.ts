export class TransferProgressManager {
  private startTimeMs = 0;
  private lastSampleTimeMs = 0;
  private lastSampleBytes = 0;
  private smoothedSpeedBps = 0;
  private readonly alpha = 0.28;

  start(): void {
    const now = performance.now();
    this.startTimeMs = now;
    this.lastSampleTimeMs = now;
    this.lastSampleBytes = 0;
    this.smoothedSpeedBps = 0;
  }

  sample(transferredBytes: number, totalBytes: number): {
    speedBps: number;
    averageSpeedBps: number;
    etaSeconds: number | null;
    elapsedMs: number;
    percent: number;
  } {
    const now = performance.now();
    const elapsedMs = this.startTimeMs > 0 ? Math.max(1, now - this.startTimeMs) : 0;
    const deltaMs = now - this.lastSampleTimeMs;

    if (deltaMs >= 180) {
      const deltaBytes = Math.max(0, transferredBytes - this.lastSampleBytes);
      const instantBps = (deltaBytes / deltaMs) * 1000;
      this.smoothedSpeedBps =
        this.smoothedSpeedBps === 0
          ? instantBps
          : this.alpha * instantBps + (1 - this.alpha) * this.smoothedSpeedBps;
      this.lastSampleTimeMs = now;
      this.lastSampleBytes = transferredBytes;
    }

    const averageSpeedBps = elapsedMs > 0 ? (transferredBytes / elapsedMs) * 1000 : 0;
    const effectiveSpeed = this.smoothedSpeedBps > 0 ? this.smoothedSpeedBps : averageSpeedBps;
    const remainingBytes = Math.max(0, totalBytes - transferredBytes);
    const etaSeconds =
      remainingBytes === 0
        ? 0
        : effectiveSpeed > 0
          ? remainingBytes / effectiveSpeed
          : null;

    const percent =
      totalBytes > 0
        ? Math.min(100, (transferredBytes / totalBytes) * 100)
        : 100;

    return {
      speedBps: this.smoothedSpeedBps,
      averageSpeedBps,
      etaSeconds,
      elapsedMs,
      percent,
    };
  }

  getElapsedMs(): number {
    return this.startTimeMs > 0 ? Math.max(0, performance.now() - this.startTimeMs) : 0;
  }
}
