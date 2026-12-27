import { DeviceInfo, DropzoneErrorCode, FileManifestItem, PairingSession } from './types';
import { generatePeerToken, sha256Hex } from './IntegrityVerifier';
import { MAX_MULTI_PEERS, SESSION_TTL_MS, SignalingService } from './SignalingService';
import { createDropzoneError } from './utils';

const ATTEMPT_WINDOW_MS = 60_000;
const MAX_LOCAL_ATTEMPTS = 5;

let localFailedTimestamps: number[] = [];

export class PairingManager {
  static buildPairingUrl(sessionId: string): string {
    if (typeof window === 'undefined') return `?pair=${sessionId}`;
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('pair', sessionId);
    return url.toString();
  }

  static checkLocalRateLimit(): { blocked: boolean; waitSeconds: number } {
    const now = Date.now();
    localFailedTimestamps = localFailedTimestamps.filter((ts) => now - ts < ATTEMPT_WINDOW_MS);
    if (localFailedTimestamps.length >= MAX_LOCAL_ATTEMPTS) {
      const oldest = localFailedTimestamps[0];
      const waitSeconds = Math.max(1, Math.ceil((ATTEMPT_WINDOW_MS - (now - oldest)) / 1000));
      return { blocked: true, waitSeconds };
    }
    return { blocked: false, waitSeconds: 0 };
  }

  static recordLocalFailure(): void {
    localFailedTimestamps.push(Date.now());
  }

  static resetLocalFailures(): void {
    localFailedTimestamps = [];
  }

  static async createSenderSession(
    manifest: FileManifestItem[],
    senderDevice: DeviceInfo,
    allowMulti: boolean = false,
  ): Promise<{
    sessionId: string;
    code: string;
    pairingUrl: string;
    expiresAtMs: number;
    peerToken: string;
    peerTokenHash: string;
    allowMulti: boolean;
    maxPeers: number;
  }> {
    const peerToken = generatePeerToken();
    const peerTokenHash = await sha256Hex(peerToken);
    const created = await SignalingService.createSession(
      manifest,
      senderDevice,
      peerTokenHash,
      {
        ttlMs: SESSION_TTL_MS,
        allowMulti,
        maxPeers: allowMulti ? MAX_MULTI_PEERS : 1,
      },
    );
    return {
      ...created,
      pairingUrl: this.buildPairingUrl(created.sessionId),
      peerToken,
      peerTokenHash,
    };
  }

  static async lookupAndPreviewByCode(
    rawCode: string,
  ): Promise<{ session: PairingSession; code: string }> {
    const rate = this.checkLocalRateLimit();
    if (rate.blocked) {
      throw createDropzoneError(
        DropzoneErrorCode.RATE_LIMITED,
        `Too many incorrect attempts. Please wait ${rate.waitSeconds} seconds before trying again.`,
      );
    }

    const cleanCode = rawCode.replace(/\D/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      this.recordLocalFailure();
      throw createDropzoneError(DropzoneErrorCode.INVALID_CODE);
    }

    try {
      const { sessionId, code } = await SignalingService.resolvePairingCode(cleanCode);
      const session = await SignalingService.getSession(sessionId);
      if (session.roomLocked) {
        throw createDropzoneError(DropzoneErrorCode.SESSION_FULL, 'The sender locked this room to new devices.');
      }
      this.resetLocalFailures();
      return { session, code };
    } catch (err) {
      if (
        err &&
        typeof err === 'object' &&
        'code' in err &&
        err.code === DropzoneErrorCode.INVALID_CODE
      ) {
        this.recordLocalFailure();
        await SignalingService.recordFailedCodeAttempt(cleanCode);
      }
      throw err;
    }
  }

  static async lookupAndPreviewBySessionId(sessionId: string): Promise<PairingSession> {
    const session = await SignalingService.getSession(sessionId);
    if (session.roomLocked) {
      throw createDropzoneError(DropzoneErrorCode.SESSION_FULL, 'The sender locked this room to new devices.');
    }
    return session;
  }

  static async joinSessionAsPeer(
    sessionId: string,
    code: string,
    receiverDevice: DeviceInfo,
  ): Promise<{
    session: PairingSession;
    peerId: string;
    peerToken: string;
    peerTokenHash: string;
  }> {
    const peerToken = generatePeerToken();
    const peerTokenHash = await sha256Hex(peerToken);
    const { session, peerId } = await SignalingService.joinSessionAsPeer(
      sessionId,
      code,
      receiverDevice,
      peerTokenHash,
    );
    return { session, peerId, peerToken, peerTokenHash };
  }
}
