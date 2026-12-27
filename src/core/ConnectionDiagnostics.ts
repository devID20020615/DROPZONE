import { DiagnosticCheck, TurnConfig } from './types';
import { supportsDirectoryPicker, supportsFileSystemAccess, supportsWebRTC } from './DeviceManager';
import { testFirestoreConnection } from './firebase';
import { buildIceServers } from './WebRTCManager';
import { isValidTurnUrl } from './utils';

export class ConnectionDiagnostics {
  static async runAll(turn?: TurnConfig, usePublicRelay: boolean = true): Promise<DiagnosticCheck[]> {
    const results: DiagnosticCheck[] = [];

    // 1. WebRTC DataChannel support
    const webrtcOk = supportsWebRTC();
    results.push({
      id: 'webrtc',
      label: 'WebRTC DataChannel API',
      status: webrtcOk ? 'pass' : 'fail',
      detail: webrtcOk
        ? 'Supported for direct encrypted peer-to-peer transfers.'
        : 'Not available in this browser. Switch to Chrome, Edge, Firefox, or Safari.',
    });

    // 2. Web Crypto API
    const cryptoOk = typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function';
    results.push({
      id: 'crypto',
      label: 'Web Crypto API',
      status: cryptoOk ? 'pass' : 'fail',
      detail: cryptoOk
        ? 'Available for secure session IDs and capability token hashing.'
        : 'Unavailable. Secure pairing requires HTTPS or localhost.',
    });

    // 3. File System Access API
    const fsaOk = supportsFileSystemAccess();
    const dirOk = supportsDirectoryPicker();
    results.push({
      id: 'fsa',
      label: 'Direct-to-Disk Streaming',
      status: fsaOk ? 'pass' : 'warn',
      detail: fsaOk
        ? `Available (${dirOk ? 'files and folders' : 'single files'}). Saves large transfers straight to disk.`
        : 'Not supported by this browser. Transfers will use safe Blob download fallback.',
    });

    // 4. Camera / QR scanning
    const cameraApiOk =
      typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
    results.push({
      id: 'camera',
      label: 'Camera QR Scanner',
      status: cameraApiOk ? 'pass' : 'warn',
      detail: cameraApiOk
        ? 'Camera API ready. Permission will be requested only when scanning.'
        : 'Unavailable here. You can still pair with the 6-digit code.',
    });

    // 5. IndexedDB history
    const idbOk = typeof indexedDB !== 'undefined';
    results.push({
      id: 'indexeddb',
      label: 'Local Transfer History',
      status: idbOk ? 'pass' : 'warn',
      detail: idbOk
        ? 'IndexedDB ready for local metadata-only history.'
        : 'Unavailable (history will not persist across reloads).',
    });

    // 6. Firestore temporary signaling check
    const signalingOk = await testFirestoreConnection();
    results.push({
      id: 'signaling',
      label: 'Firestore Signaling Service',
      status: signalingOk ? 'pass' : 'fail',
      detail: signalingOk
        ? 'Signaling endpoint reachable for session handshakes.'
        : 'Could not reach Firestore signaling. Check your network connection.',
    });

    // 7. STUN / TURN ICE Gathering Probe
    const iceResult = await this.probeIceGathering(turn, usePublicRelay);
    results.push(iceResult);

    return results;
  }

  private static async probeIceGathering(
    turn?: TurnConfig,
    usePublicRelay: boolean = true,
  ): Promise<DiagnosticCheck> {
    if (!supportsWebRTC()) {
      return {
        id: 'ice',
        label: 'NAT Traversal (STUN / TURN)',
        status: 'fail',
        detail: 'Skipped because WebRTC is unavailable.',
      };
    }

    const customTurnActive = Boolean(turn?.enabled && turn.url && isValidTurnUrl(turn.url));
    const relayConfigured = customTurnActive || usePublicRelay;

    return new Promise((resolve) => {
      let hasHost = false;
      let hasSrflx = false;
      let hasRelay = false;
      let settled = false;

      let pc: RTCPeerConnection;
      try {
        pc = new RTCPeerConnection({
          iceServers: buildIceServers(turn, usePublicRelay),
        });
      } catch {
        resolve({
          id: 'ice',
          label: 'NAT Traversal (STUN / TURN)',
          status: 'fail',
          detail: 'Failed to initialize peer connection with configured ICE servers.',
        });
        return;
      }

      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          pc.close();
        } catch {
          // Ignore close error
        }

        const found: string[] = [];
        if (hasHost) found.push('local LAN');
        if (hasSrflx) found.push('STUN reflexive');
        if (hasRelay) found.push('TURN relay');

        if (hasRelay) {
          resolve({
            id: 'ice',
            label: 'NAT Traversal (STUN / TURN)',
            status: 'pass',
            detail: `Gathered ${found.join(', ')} candidates. Ready for both Wi-Fi and mobile data (4G/5G) transfers.`,
          });
        } else if (hasSrflx) {
          const warnMissingTurn = relayConfigured;
          resolve({
            id: 'ice',
            label: 'NAT Traversal (STUN / TURN)',
            status: warnMissingTurn ? 'warn' : 'pass',
            detail: warnMissingTurn
              ? `Gathered ${found.join(', ')} candidates, but no TURN relay candidate responded. Wi-Fi works; mobile data may fail if your carrier blocks direct P2P or port 80/443 relay traffic.`
              : `Gathered ${found.join(', ')} candidates. Enable Mobile data relay fallback (or add a custom TURN server) for strict 4G/5G networks.`,
          });
        } else if (hasHost) {
          resolve({
            id: 'ice',
            label: 'NAT Traversal (STUN / TURN)',
            status: 'warn',
            detail: 'Only local LAN candidates gathered. Same-Wi-Fi transfers can work, but mobile data / cross-network transfers require STUN/TURN access.',
          });
        } else {
          resolve({
            id: 'ice',
            label: 'NAT Traversal (STUN / TURN)',
            status: 'fail',
            detail: 'No ICE candidates gathered. Firewall or VPN may be blocking WebRTC traffic.',
          });
        }
      };

      const timer = window.setTimeout(finish, 4500);

      pc.onicecandidate = (e) => {
        if (!e.candidate) {
          finish();
          return;
        }
        const raw = e.candidate.candidate || '';
        if (raw.includes(' typ host')) hasHost = true;
        if (raw.includes(' typ srflx')) hasSrflx = true;
        if (raw.includes(' typ relay')) hasRelay = true;
      };

      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') finish();
      };

      try {
        pc.createDataChannel('diag');
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer))
          .catch(() => finish());
      } catch {
        finish();
      }
    });
  }
}
