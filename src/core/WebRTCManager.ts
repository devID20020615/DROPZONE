import { ConnectionType, DropzoneErrorCode, TurnConfig } from './types';
import { createDropzoneError, isValidTurnUrl } from './utils';

const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  {
    urls: [
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
      'stun:stun2.l.google.com:19302',
      'stun:stun.cloudflare.com:3478',
      'stun:stun.relay.metered.ca:80',
    ],
  },
];

// Public community TURN relay (Metered Open Relay Project) on ports 80/443 (UDP, TCP & TLS)
// Used automatically only when direct P2P hole-punching is blocked by mobile carrier CGNAT or strict firewalls.
const PUBLIC_TURN_SERVERS: RTCIceServer[] = [
  {
    urls: 'turn:openrelay.metered.ca:80',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:80?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turns:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

export function buildIceServers(turn?: TurnConfig, usePublicRelay: boolean = true): RTCIceServer[] {
  const servers: RTCIceServer[] = [...DEFAULT_STUN_SERVERS];

  // Prioritize custom user TURN server first when configured
  if (turn?.enabled && turn.url && isValidTurnUrl(turn.url)) {
    const entry: RTCIceServer = { urls: turn.url.trim() };
    if (turn.username.trim()) entry.username = turn.username.trim();
    if (turn.credential) entry.credential = turn.credential;
    servers.push(entry);
  }

  // Include public Open Relay TURN fallback so 4G/5G mobile data transfers work out of the box
  if (usePublicRelay) {
    servers.push(...PUBLIC_TURN_SERVERS);
  }

  return servers;
}

export interface WebRTCEvents {
  onIceCandidate: (candidate: RTCIceCandidateInit) => void;
  onDataChannelOpen: (channel: RTCDataChannel) => void;
  onConnectionStateChange: (state: RTCPeerConnectionState) => void;
  onConnectionTypeDetected: (type: ConnectionType, rttMs: number | null) => void;
  onRelayFallback?: (offerSdp: string) => void;
  onError: (error: ReturnType<typeof createDropzoneError>) => void;
}

export class WebRTCManager {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private pendingCandidates: RTCIceCandidateInit[] = [];
  private remoteDescriptionSet = false;
  private connectTimeout: number | null = null;
  private statsTimer: number | null = null;
  private closed = false;
  private triedRelayOnly = false;
  private readonly relayAvailable: boolean;
  private readonly iceServers: RTCIceServer[];

  constructor(
    private readonly role: 'sender' | 'receiver',
    private readonly events: WebRTCEvents,
    turn?: TurnConfig,
    usePublicRelay: boolean = true,
  ) {
    const customTurnValid = Boolean(turn?.enabled && turn.url && isValidTurnUrl(turn.url));
    this.relayAvailable = customTurnValid || usePublicRelay;
    this.iceServers = buildIceServers(turn, usePublicRelay);
  }

  private ensurePeerConnection(): RTCPeerConnection {
    if (this.pc) return this.pc;

    if (typeof RTCPeerConnection === 'undefined') {
      const err = createDropzoneError(DropzoneErrorCode.UNSUPPORTED_BROWSER);
      this.events.onError(err);
      throw err;
    }

    const pc = new RTCPeerConnection({
      iceServers: this.iceServers,
      iceCandidatePoolSize: 6,
      iceTransportPolicy: 'all',
    });

    pc.onicecandidate = (event) => {
      if (event.candidate && !this.closed) {
        this.events.onIceCandidate(event.candidate.toJSON());
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.closed) return;
      const state = pc.connectionState;
      this.events.onConnectionStateChange(state);

      if (state === 'connected') {
        this.clearConnectTimeout();
        this.startStatsPolling();
      } else if (state === 'failed') {
        // On mobile data CGNAT, retry automatically forcing encrypted TURN relay before failing
        if (this.role === 'sender' && this.relayAvailable && !this.triedRelayOnly) {
          this.tryForceRelayRestart();
          return;
        }
        this.clearConnectTimeout();
        const code = this.relayAvailable
          ? DropzoneErrorCode.TURN_UNAVAILABLE
          : DropzoneErrorCode.WEBRTC_FAILED;
        this.events.onError(createDropzoneError(code));
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (this.closed) return;
      if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
        this.inspectConnectionPath();
      } else if (
        pc.iceConnectionState === 'failed' &&
        this.role === 'sender' &&
        this.relayAvailable &&
        !this.triedRelayOnly
      ) {
        this.tryForceRelayRestart();
      }
    };

    if (this.role === 'receiver') {
      pc.ondatachannel = (event) => {
        this.attachDataChannel(event.channel);
      };
    }

    this.pc = pc;
    this.armConnectTimeout();
    return pc;
  }

  private async tryForceRelayRestart(): Promise<void> {
    if (!this.pc || this.closed || this.triedRelayOnly) return;
    this.triedRelayOnly = true;
    try {
      this.pc.setConfiguration({
        iceServers: this.iceServers,
        iceTransportPolicy: 'relay',
        iceCandidatePoolSize: 4,
      });
      const offer = await this.pc.createOffer({ iceRestart: true });
      await this.pc.setLocalDescription(offer);
      this.armConnectTimeout();
      if (offer.sdp && this.events.onRelayFallback) {
        this.events.onRelayFallback(offer.sdp);
      }
    } catch {
      this.clearConnectTimeout();
      this.events.onError(createDropzoneError(DropzoneErrorCode.TURN_UNAVAILABLE));
    }
  }

  private attachDataChannel(channel: RTCDataChannel): void {
    this.dc = channel;
    channel.binaryType = 'arraybuffer';
    channel.bufferedAmountLowThreshold = 2 * 1024 * 1024;

    channel.onopen = () => {
      if (this.closed) return;
      this.clearConnectTimeout();
      this.inspectConnectionPath();
      this.events.onDataChannelOpen(channel);
    };

    channel.onerror = () => {
      if (this.closed) return;
      this.events.onError(
        createDropzoneError(
          this.relayAvailable ? DropzoneErrorCode.TURN_UNAVAILABLE : DropzoneErrorCode.WEBRTC_FAILED,
        ),
      );
    };
  }

  async createOffer(): Promise<string> {
    const pc = this.ensurePeerConnection();
    const channel = pc.createDataChannel('dropzone-files', {
      ordered: true,
    });
    this.attachDataChannel(channel);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    return offer.sdp || '';
  }

  async handleOfferAndCreateAnswer(offerSdp: string): Promise<string> {
    const pc = this.ensurePeerConnection();
    this.armConnectTimeout();
    await pc.setRemoteDescription({ type: 'offer', sdp: offerSdp });
    this.remoteDescriptionSet = true;
    await this.flushPendingCandidates();

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    return answer.sdp || '';
  }

  async handleAnswer(answerSdp: string): Promise<void> {
    const pc = this.ensurePeerConnection();
    if (pc.signalingState !== 'have-local-offer') return;
    await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
    this.remoteDescriptionSet = true;
    await this.flushPendingCandidates();
  }

  async addRemoteIceCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    if (this.closed || !candidate.candidate) return;
    if (!this.pc || !this.remoteDescriptionSet) {
      this.pendingCandidates.push(candidate);
      return;
    }
    try {
      await this.pc.addIceCandidate(candidate);
    } catch (err) {
      console.warn('Ignored ICE candidate error:', err);
    }
  }

  private async flushPendingCandidates(): Promise<void> {
    if (!this.pc) return;
    const queue = this.pendingCandidates;
    this.pendingCandidates = [];
    for (const c of queue) {
      try {
        await this.pc.addIceCandidate(c);
      } catch (err) {
        console.warn('Ignored queued ICE candidate error:', err);
      }
    }
  }

  async restartIce(): Promise<string | null> {
    if (!this.pc || this.role !== 'sender' || this.closed) return null;
    try {
      const offer = await this.pc.createOffer({ iceRestart: true });
      await this.pc.setLocalDescription(offer);
      return offer.sdp || null;
    } catch {
      return null;
    }
  }

  async inspectConnectionPath(): Promise<{ type: ConnectionType; rttMs: number | null }> {
    if (!this.pc || this.closed) return { type: 'Unknown', rttMs: null };
    try {
      const stats = await this.pc.getStats();
      let nominatedPair: Record<string, unknown> | undefined;
      const localCandidates = new Map<string, Record<string, unknown>>();
      const remoteCandidates = new Map<string, Record<string, unknown>>();

      stats.forEach((report) => {
        const rec = report as unknown as Record<string, unknown>;
        if (report.type === 'local-candidate') {
          localCandidates.set(report.id, rec);
        } else if (report.type === 'remote-candidate') {
          remoteCandidates.set(report.id, rec);
        } else if (report.type === 'transport' && typeof rec.selectedCandidatePairId === 'string') {
          const found = stats.get(rec.selectedCandidatePairId);
          if (found) nominatedPair = found as unknown as Record<string, unknown>;
        } else if (
          report.type === 'candidate-pair' &&
          (rec.nominated === true || rec.state === 'succeeded') &&
          !nominatedPair
        ) {
          nominatedPair = rec;
        }
      });

      const pair = nominatedPair;
      if (!pair) {
        return { type: 'Connecting', rttMs: null };
      }

      const local = localCandidates.get(String(pair.localCandidateId || ''));
      const remote = remoteCandidates.get(String(pair.remoteCandidateId || ''));
      const localType = String(local?.candidateType || '');
      const remoteType = String(remote?.candidateType || '');
      const isRelay = localType === 'relay' || remoteType === 'relay';
      const type: ConnectionType = isRelay ? 'TURN Relay' : 'Direct P2P';

      const rttSeconds =
        typeof pair.currentRoundTripTime === 'number' ? pair.currentRoundTripTime : null;
      const rttMs = rttSeconds !== null ? Math.round(rttSeconds * 1000) : null;

      this.events.onConnectionTypeDetected(type, rttMs);
      return { type, rttMs };
    } catch {
      return { type: 'Unknown', rttMs: null };
    }
  }

  private startStatsPolling(): void {
    if (this.statsTimer !== null) return;
    this.inspectConnectionPath();
    this.statsTimer = window.setInterval(() => {
      this.inspectConnectionPath();
    }, 2500);
  }

  private armConnectTimeout(): void {
    this.clearConnectTimeout();
    // Generous 40s window for cellular 4G/5G NAT negotiation & relay fallback
    this.connectTimeout = window.setTimeout(() => {
      if (this.closed) return;
      if (this.dc?.readyState !== 'open') {
        if (this.role === 'sender' && this.relayAvailable && !this.triedRelayOnly) {
          this.tryForceRelayRestart();
          return;
        }
        const code = this.relayAvailable
          ? DropzoneErrorCode.TURN_UNAVAILABLE
          : DropzoneErrorCode.WEBRTC_FAILED;
        this.events.onError(createDropzoneError(code));
      }
    }, 40000);
  }

  private clearConnectTimeout(): void {
    if (this.connectTimeout !== null) {
      clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
  }

  getDataChannel(): RTCDataChannel | null {
    return this.dc;
  }

  getMaxMessageSize(): number | undefined {
    return this.pc?.sctp?.maxMessageSize;
  }

  getConnectionState(): RTCPeerConnectionState {
    return this.pc?.connectionState ?? 'new';
  }

  close(): void {
    this.closed = true;
    this.clearConnectTimeout();
    if (this.statsTimer !== null) {
      clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
    if (this.dc) {
      try {
        this.dc.close();
      } catch {
        // Ignore close errors
      }
      this.dc = null;
    }
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // Ignore close errors
      }
      this.pc = null;
    }
  }
}
