import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  DeviceInfo,
  DropzoneErrorCode,
  FileManifestItem,
  PairingSession,
  PeerSessionRecord,
  SessionStatus,
} from './types';
import { db, handleFirestoreError, OperationType } from './firebase';
import { generatePairingCode, generatePeerId, generateSessionId } from './IntegrityVerifier';
import { createDropzoneError, sanitizeFilename } from './utils';

export const SESSION_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const MAX_CODE_ATTEMPTS = 5;
export const MAX_SIGNALING_MANIFEST_ITEMS = 25;
export const MAX_MULTI_PEERS = 6;

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function clampString(value: string, maxLen: number): string {
  return (value || '').slice(0, maxLen);
}

function sanitizeManifestForSignaling(manifest: FileManifestItem[]): FileManifestItem[] {
  return manifest.slice(0, MAX_SIGNALING_MANIFEST_ITEMS).map((item) => ({
    id: clampString(item.id, 64),
    name: clampString(sanitizeFilename(item.name), 160),
    size: Math.max(0, Math.floor(item.size)),
    mimeType: clampString(item.mimeType || 'application/octet-stream', 120),
    extension: clampString(item.extension || '', 20),
    category: item.category,
  }));
}

function sanitizeDeviceForSignaling(device: DeviceInfo): DeviceInfo {
  return {
    name: clampString(device.name.trim() || 'Device', 48),
    category: device.category,
    browser: clampString(device.browser || 'Browser', 32),
    platform: clampString(device.platform || 'Web', 32),
    tempId: clampString(device.tempId, 32),
  };
}

function mapDocToSession(id: string, data: Record<string, unknown>): PairingSession {
  return {
    id,
    code: String(data.code || ''),
    status: (data.status as SessionStatus) || 'waiting',
    senderTokenHash: String(data.senderTokenHash || ''),
    receiverTokenHash: data.receiverTokenHash ? String(data.receiverTokenHash) : null,
    senderDevice: data.senderDevice as DeviceInfo,
    receiverDevice: (data.receiverDevice as DeviceInfo | null) ?? null,
    manifest: Array.isArray(data.manifest) ? (data.manifest as FileManifestItem[]) : [],
    totalFiles: Number(data.totalFiles || 0),
    totalBytes: Number(data.totalBytes || 0),
    allowMulti: Boolean(data.allowMulti),
    maxPeers: Number(data.maxPeers || (data.allowMulti ? MAX_MULTI_PEERS : 1)),
    roomLocked: Boolean(data.roomLocked),
    offer: data.offer ? String(data.offer) : null,
    answer: data.answer ? String(data.answer) : null,
    createdAtMs: toMillis(data.createdAt),
    expiresAtMs: toMillis(data.expiresAt),
  };
}

function mapDocToPeer(peerId: string, data: Record<string, unknown>): PeerSessionRecord {
  return {
    peerId,
    status: (data.status as SessionStatus) || 'paired',
    receiverTokenHash: String(data.receiverTokenHash || ''),
    receiverDevice: data.receiverDevice as DeviceInfo,
    offer: data.offer ? String(data.offer) : null,
    answer: data.answer ? String(data.answer) : null,
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export interface CreateSessionResult {
  sessionId: string;
  code: string;
  expiresAtMs: number;
  allowMulti: boolean;
  maxPeers: number;
}

export class SignalingService {
  static async createSession(
    manifest: FileManifestItem[],
    senderDevice: DeviceInfo,
    senderTokenHash: string,
    options?: { ttlMs?: number; allowMulti?: boolean; maxPeers?: number },
  ): Promise<CreateSessionResult> {
    const ttlMs = options?.ttlMs ?? SESSION_TTL_MS;
    const allowMulti = Boolean(options?.allowMulti);
    const maxPeers = allowMulti ? Math.min(MAX_MULTI_PEERS, Math.max(2, options?.maxPeers ?? MAX_MULTI_PEERS)) : 1;

    const sessionId = generateSessionId();
    const expiresAtMs = Date.now() + ttlMs;
    const expiresAt = Timestamp.fromMillis(expiresAtMs);
    const totalFiles = manifest.length;
    const totalBytes = manifest.reduce((sum, f) => sum + f.size, 0);
    const signalingManifest = sanitizeManifestForSignaling(manifest);
    const cleanDevice = sanitizeDeviceForSignaling(senderDevice);

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generatePairingCode();
      const codeRef = doc(db, 'pairingCodes', code);
      try {
        const existingCode = await getDoc(codeRef);
        if (existingCode.exists()) {
          const data = existingCode.data();
          const expired = toMillis(data.expiresAt) < Date.now();
          if (!expired && !data.used) {
            continue;
          }
          try {
            await deleteDoc(codeRef);
          } catch {
            continue;
          }
        }
      } catch {
        // Proceed to batch write
      }

      const sessionRef = doc(db, 'sessions', sessionId);
      const batch = writeBatch(db);
      batch.set(sessionRef, {
        code,
        status: 'waiting',
        senderTokenHash,
        senderDevice: cleanDevice,
        manifest: signalingManifest,
        totalFiles,
        totalBytes,
        allowMulti,
        maxPeers,
        roomLocked: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        expiresAt,
      });
      batch.set(codeRef, {
        sessionId,
        senderTokenHash,
        allowMulti,
        attempts: 0,
        used: false,
        createdAt: serverTimestamp(),
        expiresAt,
      });

      try {
        await batch.commit();
        return { sessionId, code, expiresAtMs, allowMulti, maxPeers };
      } catch (err) {
        if (attempt === 4) {
          handleFirestoreError(err, OperationType.WRITE, `sessions/${sessionId}`);
        }
      }
    }

    throw createDropzoneError(DropzoneErrorCode.SIGNALING_ERROR);
  }

  static async resolvePairingCode(code: string): Promise<{ sessionId: string; code: string }> {
    const clean = code.replace(/\D/g, '');
    if (!/^\d{6}$/.test(clean)) {
      throw createDropzoneError(DropzoneErrorCode.INVALID_CODE);
    }

    const codeRef = doc(db, 'pairingCodes', clean);
    let snap;
    try {
      snap = await getDoc(codeRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `pairingCodes/${clean}`);
    }

    if (!snap.exists()) {
      throw createDropzoneError(DropzoneErrorCode.INVALID_CODE);
    }

    const data = snap.data();
    const expiresAtMs = toMillis(data.expiresAt);
    if (Date.now() > expiresAtMs) {
      throw createDropzoneError(DropzoneErrorCode.EXPIRED_CODE);
    }
    if (Number(data.attempts || 0) >= MAX_CODE_ATTEMPTS) {
      throw createDropzoneError(DropzoneErrorCode.RATE_LIMITED);
    }
    if (Boolean(data.used) && !Boolean(data.allowMulti)) {
      throw createDropzoneError(DropzoneErrorCode.SESSION_FULL);
    }

    return {
      sessionId: String(data.sessionId),
      code: clean,
    };
  }

  static async recordFailedCodeAttempt(code: string): Promise<void> {
    const clean = code.replace(/\D/g, '');
    if (!/^\d{6}$/.test(clean)) return;
    const codeRef = doc(db, 'pairingCodes', clean);
    try {
      const snap = await getDoc(codeRef);
      if (snap.exists() && Number(snap.data().attempts || 0) < MAX_CODE_ATTEMPTS) {
        await updateDoc(codeRef, { attempts: increment(1) });
      }
    } catch {
      // Best effort; client-side limiter also applies
    }
  }

  static async getSession(sessionId: string): Promise<PairingSession> {
    if (!/^[a-f0-9]{40}$/.test(sessionId)) {
      throw createDropzoneError(DropzoneErrorCode.INVALID_CODE, 'Invalid session link format.');
    }

    const ref = doc(db, 'sessions', sessionId);
    let snap;
    try {
      snap = await getDoc(ref);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `sessions/${sessionId}`);
    }

    if (!snap.exists()) {
      throw createDropzoneError(DropzoneErrorCode.EXPIRED_CODE, 'This pairing session no longer exists or has already ended.');
    }

    const session = mapDocToSession(snap.id, snap.data());
    if (Date.now() > session.expiresAtMs || session.status === 'expired') {
      throw createDropzoneError(DropzoneErrorCode.EXPIRED_CODE);
    }
    if (session.status === 'cancelled') {
      throw createDropzoneError(DropzoneErrorCode.TRANSFER_CANCELLED, 'The sender cancelled this pairing session.');
    }

    return session;
  }

  static async joinSessionAsPeer(
    sessionId: string,
    code: string,
    receiverDevice: DeviceInfo,
    receiverTokenHash: string,
  ): Promise<{ session: PairingSession; peerId: string }> {
    const session = await this.getSession(sessionId);
    if (session.roomLocked) {
      throw createDropzoneError(DropzoneErrorCode.SESSION_FULL, 'The sender locked this room to new devices.');
    }

    const peerId = generatePeerId();
    const cleanDevice = sanitizeDeviceForSignaling(receiverDevice);
    const peerRef = doc(db, 'sessions', sessionId, 'peers', peerId);

    try {
      const batch = writeBatch(db);
      batch.set(peerRef, {
        status: 'receiver_accepted',
        receiverTokenHash,
        receiverDevice: cleanDevice,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      // Lock single-device pairing code once joined; keep multi-device code open!
      if (!session.allowMulti && /^\d{6}$/.test(code)) {
        batch.update(doc(db, 'pairingCodes', code), { used: true });
      }
      await batch.commit();
      return { session, peerId };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `sessions/${sessionId}/peers/${peerId}`);
    }
  }

  static async setRoomSettings(
    sessionId: string,
    updates: { allowMulti?: boolean; maxPeers?: number; roomLocked?: boolean },
  ): Promise<void> {
    const ref = doc(db, 'sessions', sessionId);
    try {
      await updateDoc(ref, {
        ...updates,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn('Room update skipped:', err);
    }
  }

  static async approvePeerBySender(sessionId: string, peerId: string): Promise<void> {
    const ref = doc(db, 'sessions', sessionId, 'peers', peerId);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const current = snap.data().status as SessionStatus;
        if (current === 'sender_approved' || current === 'ready' || current === 'transferring') return;
        const nextStatus: SessionStatus = current === 'receiver_accepted' ? 'ready' : 'sender_approved';
        tx.update(ref, { status: nextStatus, updatedAt: serverTimestamp() });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sessions/${sessionId}/peers/${peerId}`);
    }
  }

  static async setPeerStatus(sessionId: string, peerId: string, status: SessionStatus): Promise<void> {
    const ref = doc(db, 'sessions', sessionId, 'peers', peerId);
    try {
      await updateDoc(ref, { status, updatedAt: serverTimestamp() });
    } catch {
      // Ignore terminal update errors during teardown
    }
  }

  static async setPeerOffer(sessionId: string, peerId: string, offerSdp: string): Promise<void> {
    const ref = doc(db, 'sessions', sessionId, 'peers', peerId);
    try {
      await updateDoc(ref, {
        offer: clampString(offerSdp, 32000),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sessions/${sessionId}/peers/${peerId}`);
    }
  }

  static async setPeerAnswer(sessionId: string, peerId: string, answerSdp: string): Promise<void> {
    const ref = doc(db, 'sessions', sessionId, 'peers', peerId);
    try {
      await updateDoc(ref, {
        answer: clampString(answerSdp, 32000),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sessions/${sessionId}/peers/${peerId}`);
    }
  }

  static async addPeerIceCandidate(
    sessionId: string,
    peerId: string,
    role: 'sender' | 'receiver',
    candidate: RTCIceCandidateInit,
  ): Promise<void> {
    if (!candidate.candidate) return;
    const subCol = role === 'sender' ? 'senderCandidates' : 'receiverCandidates';
    const colRef = collection(db, 'sessions', sessionId, 'peers', peerId, subCol);
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    try {
      await setDoc(doc(colRef, id), {
        candidate: clampString(candidate.candidate, 2048),
        sdpMid: candidate.sdpMid ? clampString(candidate.sdpMid, 32) : '',
        sdpMLineIndex: typeof candidate.sdpMLineIndex === 'number' ? candidate.sdpMLineIndex : 0,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn('ICE candidate write skipped:', err);
    }
  }

  static subscribePeerCandidates(
    sessionId: string,
    peerId: string,
    peerRole: 'sender' | 'receiver',
    onCandidate: (candidate: RTCIceCandidateInit) => void,
    onError: (err: Error) => void,
  ): Unsubscribe {
    const subCol = peerRole === 'sender' ? 'senderCandidates' : 'receiverCandidates';
    const q = query(collection(db, 'sessions', sessionId, 'peers', peerId, subCol), limit(80));
    const seen = new Set<string>();
    return onSnapshot(
      q,
      (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'added' && !seen.has(change.doc.id)) {
            seen.add(change.doc.id);
            const data = change.doc.data();
            if (typeof data.candidate === 'string' && data.candidate.length > 0) {
              onCandidate({
                candidate: data.candidate,
                sdpMid: typeof data.sdpMid === 'string' && data.sdpMid ? data.sdpMid : null,
                sdpMLineIndex: typeof data.sdpMLineIndex === 'number' ? data.sdpMLineIndex : 0,
              });
            }
          }
        });
      },
      (error) => onError(error),
    );
  }

  static subscribePeers(
    sessionId: string,
    onUpdate: (peers: PeerSessionRecord[]) => void,
    onError: (err: Error) => void,
  ): Unsubscribe {
    const q = query(collection(db, 'sessions', sessionId, 'peers'), limit(12));
    return onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => mapDocToPeer(d.id, d.data()));
        list.sort((a, b) => a.createdAtMs - b.createdAtMs);
        onUpdate(list);
      },
      (error) => onError(error),
    );
  }

  static subscribePeer(
    sessionId: string,
    peerId: string,
    onUpdate: (peer: PeerSessionRecord | null) => void,
    onError: (err: Error) => void,
  ): Unsubscribe {
    const ref = doc(db, 'sessions', sessionId, 'peers', peerId);
    return onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          onUpdate(null);
          return;
        }
        onUpdate(mapDocToPeer(snap.id, snap.data()));
      },
      (error) => onError(error),
    );
  }

  static async setStatus(sessionId: string, status: SessionStatus): Promise<void> {
    const ref = doc(db, 'sessions', sessionId);
    try {
      await updateDoc(ref, { status, updatedAt: serverTimestamp() });
    } catch {
      // Ignore terminal update errors during cleanup
    }
  }

  static subscribeSession(
    sessionId: string,
    onUpdate: (session: PairingSession | null) => void,
    onError: (err: Error) => void,
  ): Unsubscribe {
    const ref = doc(db, 'sessions', sessionId);
    return onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          onUpdate(null);
          return;
        }
        onUpdate(mapDocToSession(snap.id, snap.data()));
      },
      (error) => onError(error),
    );
  }

  static async cleanupPeer(sessionId: string, peerId: string): Promise<void> {
    for (const subCol of ['senderCandidates', 'receiverCandidates'] as const) {
      try {
        const snap = await getDocs(
          query(collection(db, 'sessions', sessionId, 'peers', peerId, subCol), limit(100)),
        );
        if (!snap.empty) {
          const batch = writeBatch(db);
          snap.docs.forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
      } catch {
        // Ignore cleanup errors
      }
    }
    try {
      await deleteDoc(doc(db, 'sessions', sessionId, 'peers', peerId));
    } catch {
      // Ignore cleanup errors
    }
  }

  static async cleanupSession(sessionId: string, code?: string): Promise<void> {
    if (!sessionId) return;
    try {
      const peersSnap = await getDocs(query(collection(db, 'sessions', sessionId, 'peers'), limit(20)));
      for (const peerDoc of peersSnap.docs) {
        await this.cleanupPeer(sessionId, peerDoc.id);
      }
    } catch {
      // Ignore cleanup errors
    }
    try {
      await deleteDoc(doc(db, 'sessions', sessionId));
    } catch {
      // Ignore cleanup errors
    }
    if (code && /^\d{6}$/.test(code)) {
      try {
        await deleteDoc(doc(db, 'pairingCodes', code));
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}
