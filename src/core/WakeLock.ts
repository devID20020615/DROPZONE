interface WakeLockSentinelLike {
  released: boolean;
  release(): Promise<void>;
  addEventListener?: (type: 'release', listener: () => void) => void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request(type: 'screen'): Promise<WakeLockSentinelLike>;
  };
}

let activeSentinel: WakeLockSentinelLike | null = null;
let wanted = false;
let listenerBound = false;

function handleVisibilityChange(): void {
  if (document.visibilityState === 'visible' && wanted && !activeSentinel) {
    void requestSentinel();
  }
}

async function requestSentinel(): Promise<void> {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as unknown as NavigatorWithWakeLock;
  if (!nav.wakeLock || typeof nav.wakeLock.request !== 'function') return;
  if (activeSentinel && !activeSentinel.released) return;

  try {
    const sentinel = await nav.wakeLock.request('screen');
    if (!wanted) {
      await sentinel.release().catch(() => {});
      return;
    }
    activeSentinel = sentinel;
    sentinel.addEventListener?.('release', () => {
      if (activeSentinel === sentinel) {
        activeSentinel = null;
      }
    });
  } catch {
    // Unsupported or blocked by low-power mode — transfer continues normally
  }
}

/**
 * Keeps mobile screens awake during active WebRTC transfers so cellular radios
 * do not suspend mid-transfer. Silently no-ops on unsupported browsers.
 */
export function acquireWakeLock(): void {
  wanted = true;
  if (typeof document !== 'undefined' && !listenerBound) {
    listenerBound = true;
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }
  void requestSentinel();
}

export function releaseWakeLock(): void {
  wanted = false;
  if (activeSentinel) {
    const sentinel = activeSentinel;
    activeSentinel = null;
    void sentinel.release().catch(() => {});
  }
  if (typeof document !== 'undefined' && listenerBound) {
    listenerBound = false;
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  }
}
