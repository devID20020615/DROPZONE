import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Unsubscribe } from 'firebase/firestore';
import {
  AppSettings,
  AppView,
  DropzoneError,
  DropzoneErrorCode,
  FileManifestItem,
  PairingSession,
  PeerSessionRecord,
  SelectedFile,
  TransferDirection,
  TransferHistoryRecord,
  TransferProgressSnapshot,
} from './core/types';
import {
  applyTheme,
  getCurrentDeviceInfo,
  loadSettings,
  saveSettings,
  supportsDirectoryPicker,
  supportsFileSystemAccess,
} from './core/DeviceManager';
import { PairingManager } from './core/PairingManager';
import { MAX_MULTI_PEERS, SignalingService } from './core/SignalingService';
import { WebRTCManager } from './core/WebRTCManager';
import { DiskWriteTarget, FileTransferEngine } from './core/FileTransferEngine';
import { LocalHistoryManager } from './core/LocalHistoryManager';
import { acquireWakeLock, releaseWakeLock } from './core/WakeLock';
import { createDropzoneError, sanitizeFilename } from './core/utils';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopNav } from './components/TopNav';
import { Footer } from './components/Footer';
import { HomeView } from './components/HomeView';
import { HowItWorksView } from './components/HowItWorksView';
import { SenderSelectView } from './components/SenderSelectView';
import { SenderPairView } from './components/SenderPairView';
import { ReceiverView } from './components/ReceiverView';
import { ActiveTransferView } from './components/ActiveTransferView';
import { CompletionView } from './components/CompletionView';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';
import { ErrorBanner } from './components/ErrorBanner';

interface PeerRuntime {
  peerId: string;
  rtc: WebRTCManager;
  engine: FileTransferEngine | null;
  candUnsub: Unsubscribe | null;
  lastAppliedAnswer: string | null;
  historyLogged: boolean;
}

function DropzoneApp() {
  const [settings, setSettings] = useState<AppSettings>(() => {
    const loaded = loadSettings();
    applyTheme(loaded.theme);
    return loaded;
  });

  const deviceInfo = useMemo(
    () => getCurrentDeviceInfo(settings.deviceName),
    [settings.deviceName],
  );

  const [view, setView] = useState<AppView>('home');
  const [history, setHistory] = useState<TransferHistoryRecord[]>([]);
  const [selectedFiles, setSelectedFiles] = useState<SelectedFile[]>([]);
  const [allowMulti, setAllowMulti] = useState(false);

  // Active session & room peers
  const [role, setRole] = useState<'sender' | 'receiver' | null>(null);
  const [session, setSession] = useState<PairingSession | null>(null);
  const [pairingUrl, setPairingUrl] = useState('');
  const [peers, setPeers] = useState<PeerSessionRecord[]>([]);
  const [peerSnapshots, setPeerSnapshots] = useState<Record<string, TransferProgressSnapshot>>({});

  // Receiver state
  const [receiverPreview, setReceiverPreview] = useState<PairingSession | null>(null);
  const [receiverCodeUsed, setReceiverCodeUsed] = useState('');
  const [waitingForSenderApproval, setWaitingForSenderApproval] = useState(false);
  const [transferSnapshot, setTransferSnapshot] = useState<TransferProgressSnapshot | null>(null);

  // Loading & error states
  const [isCreatingSession, setIsCreatingSession] = useState(false);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isAccepting, setIsAccepting] = useState(false);
  const [receiveError, setReceiveError] = useState<DropzoneError | null>(null);
  const [fatalError, setFatalError] = useState<DropzoneError | null>(null);

  // Imperative refs
  const sessionUnsubRef = useRef<Unsubscribe | null>(null);
  const peersUnsubRef = useRef<Unsubscribe | null>(null);
  const receiverPeerUnsubRef = useRef<Unsubscribe | null>(null);
  const receiverCandUnsubRef = useRef<Unsubscribe | null>(null);
  const receiverRtcRef = useRef<WebRTCManager | null>(null);
  const receiverEngineRef = useRef<FileTransferEngine | null>(null);
  const lastHandledOfferRef = useRef<string | null>(null);
  const receiverHistoryLoggedRef = useRef(false);
  const receiverPeerIdRef = useRef<string | null>(null);
  const senderPeersRef = useRef<Map<string, PeerRuntime>>(new Map());
  const diskTargetRef = useRef<DiskWriteTarget | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  const activeCodeRef = useRef<string | undefined>(undefined);
  const selectedFilesRef = useRef<SelectedFile[]>([]);
  const settingsRef = useRef<AppSettings>(settings);
  const sessionRef = useRef<PairingSession | null>(null);
  const peersRef = useRef<PeerSessionRecord[]>([]);

  selectedFilesRef.current = selectedFiles;
  settingsRef.current = settings;
  sessionRef.current = session;
  peersRef.current = peers;

  useEffect(() => {
    LocalHistoryManager.getAllRecords().then(setHistory);
  }, []);

  const refreshHistory = useCallback(async () => {
    const records = await LocalHistoryManager.getAllRecords();
    setHistory(records);
  }, []);

  const disposeSenderPeer = useCallback((peerId: string) => {
    const rt = senderPeersRef.current.get(peerId);
    if (!rt) return;
    rt.candUnsub?.();
    rt.rtc.close();
    rt.engine?.disposeUrls();
    senderPeersRef.current.delete(peerId);
  }, []);

  const stopAllHandles = useCallback(
    (disposeDownloadUrls: boolean = false) => {
      sessionUnsubRef.current?.();
      sessionUnsubRef.current = null;
      peersUnsubRef.current?.();
      peersUnsubRef.current = null;
      receiverPeerUnsubRef.current?.();
      receiverPeerUnsubRef.current = null;
      receiverCandUnsubRef.current?.();
      receiverCandUnsubRef.current = null;

      receiverRtcRef.current?.close();
      receiverRtcRef.current = null;
      if (receiverEngineRef.current) {
        if (disposeDownloadUrls) receiverEngineRef.current.disposeUrls();
        receiverEngineRef.current = null;
      }

      Array.from(senderPeersRef.current.keys()).forEach((pid) => {
        disposeSenderPeer(pid);
      });

      lastHandledOfferRef.current = null;
      receiverHistoryLoggedRef.current = false;
      receiverPeerIdRef.current = null;
      releaseWakeLock();
    },
    [disposeSenderPeer],
  );

  const resetSessionState = useCallback(
    (disposeUrls: boolean = false) => {
      stopAllHandles(disposeUrls);
      setRole(null);
      setSession(null);
      setPairingUrl('');
      setPeers([]);
      setPeerSnapshots({});
      setReceiverPreview(null);
      setReceiverCodeUsed('');
      setWaitingForSenderApproval(false);
      setIsAccepting(false);
      setFatalError(null);
      setReceiveError(null);
      if (disposeUrls) setTransferSnapshot(null);
      diskTargetRef.current = null;
      activeSessionIdRef.current = null;
      activeCodeRef.current = undefined;
    },
    [stopAllHandles],
  );

  const revokeThumbnails = useCallback((files: SelectedFile[]) => {
    files.forEach((f) => {
      if (f.thumbnailUrl) URL.revokeObjectURL(f.thumbnailUrl);
    });
  }, []);

  useEffect(() => {
    return () => {
      stopAllHandles(true);
    };
  }, [stopAllHandles]);

  // Keep mobile screen awake while any transfer is actively streaming so cellular radios stay up
  const anyActiveTransfer =
    transferSnapshot?.status === 'transferring' ||
    transferSnapshot?.status === 'verifying' ||
    Object.values(peerSnapshots).some(
      (s) => s.status === 'transferring' || s.status === 'verifying',
    );

  useEffect(() => {
    if (anyActiveTransfer) {
      acquireWakeLock();
    } else {
      releaseWakeLock();
    }
  }, [anyActiveTransfer]);

  const recordHistory = useCallback(
    async (
      direction: TransferDirection,
      currentSession: PairingSession,
      peerName: string,
      peerCategory: PeerSessionRecord['receiverDevice']['category'],
      peerPlatform: string,
      snapshot: TransferProgressSnapshot,
    ) => {
      const record: TransferHistoryRecord = {
        id: `${currentSession.id}_${direction}_${peerName}_${Date.now()}`,
        sessionId: currentSession.id,
        direction,
        peerName,
        peerCategory,
        peerPlatform,
        files: snapshot.files.map((f) => ({
          name: f.name,
          size: f.size,
          mimeType: f.mimeType,
          extension: f.extension,
          sha256: f.sha256,
          verified: f.verified,
        })),
        totalFiles: snapshot.totalFiles,
        totalBytes: snapshot.totalBytes,
        durationMs: snapshot.elapsedMs,
        averageSpeedBps: snapshot.averageSpeedBps,
        connectionType: snapshot.connectionType,
        status:
          snapshot.status === 'completed'
            ? 'completed'
            : snapshot.status === 'cancelled'
              ? 'cancelled'
              : snapshot.status === 'mismatch'
                ? 'mismatch'
                : 'failed',
        timestamp: Date.now(),
      };
      await LocalHistoryManager.addRecord(record);
      await refreshHistory();
    },
    [refreshHistory],
  );

  // ---- SENDER: Per-peer WebRTC & Turbo Transfer orchestration ----
  const startSenderPeerHandshake = useCallback(
    async (currentSession: PairingSession, peer: PeerSessionRecord) => {
      if (senderPeersRef.current.has(peer.peerId)) return;

      const rtc = new WebRTCManager(
        'sender',
        {
          onIceCandidate: (candidate) => {
            SignalingService.addPeerIceCandidate(currentSession.id, peer.peerId, 'sender', candidate);
          },
          onDataChannelOpen: (channel) => {
            const rt = senderPeersRef.current.get(peer.peerId);
            if (!rt || rt.engine) return;

            const engine = new FileTransferEngine(
              'sender',
              channel,
              (snapshot) => {
                setPeerSnapshots((prev) => ({ ...prev, [peer.peerId]: snapshot }));
                const sess = sessionRef.current || currentSession;

                if (snapshot.status === 'completed' && !rt.historyLogged) {
                  rt.historyLogged = true;
                  recordHistory(
                    'sent',
                    sess,
                    peer.receiverDevice.name,
                    peer.receiverDevice.category,
                    peer.receiverDevice.platform,
                    snapshot,
                  );
                  SignalingService.setPeerStatus(sess.id, peer.peerId, 'completed');
                } else if (
                  (snapshot.status === 'failed' ||
                    snapshot.status === 'cancelled' ||
                    snapshot.status === 'mismatch') &&
                  !rt.historyLogged
                ) {
                  rt.historyLogged = true;
                  recordHistory(
                    'sent',
                    sess,
                    peer.receiverDevice.name,
                    peer.receiverDevice.category,
                    peer.receiverDevice.platform,
                    snapshot,
                  );
                  SignalingService.setPeerStatus(sess.id, peer.peerId, 'cancelled');
                }
              },
              {
                chunkSize: settingsRef.current.chunkSize,
                sctpMaxMessageSize: rtc.getMaxMessageSize(),
                selectedFiles: selectedFilesRef.current,
              },
            );

            rt.engine = engine;
            setPeerSnapshots((prev) => ({ ...prev, [peer.peerId]: engine.getSnapshot() }));
            SignalingService.setPeerStatus(currentSession.id, peer.peerId, 'transferring');
            engine.startSending();
          },
          onConnectionStateChange: (state) => {
            if (state === 'disconnected') {
              window.setTimeout(() => {
                const rt = senderPeersRef.current.get(peer.peerId);
                if (!rt || rt.rtc.getConnectionState() !== 'disconnected') return;
                rt.rtc.restartIce().then((newOffer) => {
                  if (newOffer) {
                    rt.lastAppliedAnswer = null;
                    SignalingService.setPeerOffer(currentSession.id, peer.peerId, newOffer);
                  }
                });
              }, 2500);
            }
          },
          onRelayFallback: (offerSdp) => {
            const rt = senderPeersRef.current.get(peer.peerId);
            if (rt) rt.lastAppliedAnswer = null;
            SignalingService.setPeerOffer(currentSession.id, peer.peerId, offerSdp);
          },
          onConnectionTypeDetected: (type, rttMs) => {
            senderPeersRef.current.get(peer.peerId)?.engine?.setConnectionPath(type, rttMs);
          },
          onError: () => {
            // Keep room alive for other connected peers in multi-device mode
            const active = peersRef.current.filter(
              (p) => p.status !== 'declined' && p.status !== 'cancelled',
            );
            if (!currentSession.allowMulti && active.length <= 1) {
              setFatalError(createDropzoneError(DropzoneErrorCode.WEBRTC_FAILED));
            }
          },
        },
        settingsRef.current.turn,
        settingsRef.current.usePublicRelay,
      );

      const candUnsub = SignalingService.subscribePeerCandidates(
        currentSession.id,
        peer.peerId,
        'receiver',
        (candidate) => rtc.addRemoteIceCandidate(candidate),
        (err) => console.warn('Sender ICE listener warning:', err),
      );

      senderPeersRef.current.set(peer.peerId, {
        peerId: peer.peerId,
        rtc,
        engine: null,
        candUnsub,
        lastAppliedAnswer: null,
        historyLogged: false,
      });

      try {
        const offerSdp = await rtc.createOffer();
        await SignalingService.setPeerOffer(currentSession.id, peer.peerId, offerSdp);
      } catch {
        disposeSenderPeer(peer.peerId);
      }
    },
    [disposeSenderPeer, recordHistory],
  );

  const attachSenderRoomListeners = useCallback(
    (sessionId: string) => {
      sessionUnsubRef.current?.();
      peersUnsubRef.current?.();

      sessionUnsubRef.current = SignalingService.subscribeSession(
        sessionId,
        (updated) => {
          if (!updated) return;
          setSession(updated);
          sessionRef.current = updated;
        },
        () => {
          setFatalError(createDropzoneError(DropzoneErrorCode.SIGNALING_ERROR));
        },
      );

      peersUnsubRef.current = SignalingService.subscribePeers(
        sessionId,
        (peerList) => {
          setPeers(peerList);
          peersRef.current = peerList;
          const currentSession = sessionRef.current;
          if (!currentSession) return;

          peerList.forEach((peer) => {
            if (peer.status === 'ready' && !senderPeersRef.current.has(peer.peerId)) {
              startSenderPeerHandshake(currentSession, peer);
            }
            const rt = senderPeersRef.current.get(peer.peerId);
            if (rt && peer.answer && peer.answer !== rt.lastAppliedAnswer) {
              rt.lastAppliedAnswer = peer.answer;
              rt.rtc.handleAnswer(peer.answer).catch((err) => {
                console.warn('Answer apply failed:', err);
              });
            }
          });
        },
        (err) => {
          console.warn('Peers listener warning:', err);
        },
      );
    },
    [startSenderPeerHandshake],
  );

  // ---- RECEIVER: Per-peer WebRTC & Turbo Receive orchestration ----
  const attachReceiverPeerListener = useCallback(
    (currentSession: PairingSession, peerId: string) => {
      receiverPeerUnsubRef.current?.();
      receiverPeerIdRef.current = peerId;

      receiverPeerUnsubRef.current = SignalingService.subscribePeer(
        currentSession.id,
        peerId,
        async (peer) => {
          if (!peer) {
            if (!receiverHistoryLoggedRef.current) {
              setFatalError(createDropzoneError(DropzoneErrorCode.SENDER_DISCONNECTED));
              stopAllHandles(false);
            }
            return;
          }

          if (peer.status === 'declined') {
            if (!receiverHistoryLoggedRef.current) {
              setFatalError(createDropzoneError(DropzoneErrorCode.DECLINED));
              stopAllHandles(false);
            }
            return;
          }

          if (peer.status === 'cancelled') {
            if (!receiverHistoryLoggedRef.current) {
              setFatalError(createDropzoneError(DropzoneErrorCode.TRANSFER_CANCELLED));
              stopAllHandles(false);
            }
            return;
          }

          // When sender publishes initial or restarted (relay fallback) SDP offer, answer it
          if (peer.offer && peer.offer !== lastHandledOfferRef.current) {
            lastHandledOfferRef.current = peer.offer;

            // Reuse existing RTCPeerConnection on ICE restart / forced TURN relay fallback
            if (receiverRtcRef.current) {
              try {
                const answerSdp = await receiverRtcRef.current.handleOfferAndCreateAnswer(peer.offer);
                await SignalingService.setPeerAnswer(currentSession.id, peerId, answerSdp);
              } catch (err) {
                console.warn('ICE restart answer failed:', err);
              }
              return;
            }

            const rtc = new WebRTCManager(
              'receiver',
              {
                onIceCandidate: (candidate) => {
                  SignalingService.addPeerIceCandidate(currentSession.id, peerId, 'receiver', candidate);
                },
                onDataChannelOpen: (channel) => {
                  if (receiverEngineRef.current) return;
                  const engine = new FileTransferEngine(
                    'receiver',
                    channel,
                    (snapshot) => {
                      setTransferSnapshot(snapshot);
                      if (snapshot.status === 'completed' && !receiverHistoryLoggedRef.current) {
                        receiverHistoryLoggedRef.current = true;
                        recordHistory(
                          'received',
                          currentSession,
                          currentSession.senderDevice.name,
                          currentSession.senderDevice.category,
                          currentSession.senderDevice.platform,
                          snapshot,
                        );
                        setView('complete');
                      } else if (
                        (snapshot.status === 'failed' ||
                          snapshot.status === 'cancelled' ||
                          snapshot.status === 'mismatch') &&
                        !receiverHistoryLoggedRef.current
                      ) {
                        receiverHistoryLoggedRef.current = true;
                        recordHistory(
                          'received',
                          currentSession,
                          currentSession.senderDevice.name,
                          currentSession.senderDevice.category,
                          currentSession.senderDevice.platform,
                          snapshot,
                        );
                        setFatalError(
                          snapshot.error || createDropzoneError(DropzoneErrorCode.WEBRTC_FAILED),
                        );
                      }
                    },
                    {
                      manifest: currentSession.manifest,
                      diskTarget: diskTargetRef.current,
                      autoTriggerDownload: true,
                    },
                  );
                  receiverEngineRef.current = engine;
                  setTransferSnapshot(engine.getSnapshot());
                  setView('transfer');
                },
                onConnectionStateChange: () => {},
                onConnectionTypeDetected: (type, rttMs) => {
                  receiverEngineRef.current?.setConnectionPath(type, rttMs);
                },
                onError: (err) => {
                  if (!receiverHistoryLoggedRef.current) {
                    setFatalError(err);
                    stopAllHandles(false);
                  }
                },
              },
              settingsRef.current.turn,
              settingsRef.current.usePublicRelay,
            );
            receiverRtcRef.current = rtc;

            receiverCandUnsubRef.current = SignalingService.subscribePeerCandidates(
              currentSession.id,
              peerId,
              'sender',
              (candidate) => rtc.addRemoteIceCandidate(candidate),
              (err) => console.warn('Receiver ICE listener warning:', err),
            );

            try {
              const answerSdp = await rtc.handleOfferAndCreateAnswer(peer.offer);
              await SignalingService.setPeerAnswer(currentSession.id, peerId, answerSdp);
            } catch {
              setFatalError(createDropzoneError(DropzoneErrorCode.WEBRTC_FAILED));
            }
          }
        },
        () => {
          if (!receiverHistoryLoggedRef.current) {
            setFatalError(createDropzoneError(DropzoneErrorCode.SIGNALING_ERROR));
          }
        },
      );
    },
    [recordHistory, stopAllHandles],
  );

  // ---- Receiver lookup helpers ----
  const handleLookupCode = useCallback(async (code: string) => {
    setIsLookingUp(true);
    setReceiveError(null);
    try {
      const { session: found, code: cleanCode } = await PairingManager.lookupAndPreviewByCode(code);
      setReceiverPreview(found);
      setReceiverCodeUsed(cleanCode);
    } catch (err) {
      if (err && typeof err === 'object' && 'code' in err && 'recovery' in err) {
        setReceiveError(err as DropzoneError);
      } else {
        setReceiveError(createDropzoneError(DropzoneErrorCode.SIGNALING_ERROR));
      }
    } finally {
      setIsLookingUp(false);
    }
  }, []);

  const handleLookupSessionId = useCallback(async (sessionId: string) => {
    setIsLookingUp(true);
    setReceiveError(null);
    try {
      const found = await PairingManager.lookupAndPreviewBySessionId(sessionId);
      setReceiverPreview(found);
      setReceiverCodeUsed(found.code);
    } catch (err) {
      if (err && typeof err === 'object' && 'code' in err && 'recovery' in err) {
        setReceiveError(err as DropzoneError);
      } else {
        setReceiveError(createDropzoneError(DropzoneErrorCode.SIGNALING_ERROR));
      }
    } finally {
      setIsLookingUp(false);
    }
  }, []);

  // Auto-handle QR pairing deep link (?pair=<sessionId>)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const pairId = params.get('pair');
    if (pairId && /^[a-f0-9]{40}$/.test(pairId)) {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('pair');
      window.history.replaceState({}, '', cleanUrl.toString());
      setView('receive');
      handleLookupSessionId(pairId);
    }
  }, [handleLookupSessionId]);

  // ---- Sender UI actions ----
  const handleAddFiles = (newFiles: SelectedFile[]) => {
    setSelectedFiles((prev) => [...prev, ...newFiles]);
  };

  const handleRemoveFile = (id: string) => {
    setSelectedFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.thumbnailUrl) URL.revokeObjectURL(target.thumbnailUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  const handleClearFiles = () => {
    setSelectedFiles((prev) => {
      revokeThumbnails(prev);
      return [];
    });
  };

  const handleStartSharing = async () => {
    if (selectedFiles.length === 0) return;
    setIsCreatingSession(true);
    setFatalError(null);

    const manifest: FileManifestItem[] = selectedFiles.map((f) => ({
      id: f.id,
      name: sanitizeFilename(f.name),
      size: f.size,
      mimeType: f.mimeType,
      extension: f.extension,
      category: f.category,
    }));

    try {
      const created = await PairingManager.createSenderSession(manifest, deviceInfo, allowMulti);
      const initialSession: PairingSession = {
        id: created.sessionId,
        code: created.code,
        status: 'waiting',
        senderTokenHash: created.peerTokenHash,
        senderDevice: deviceInfo,
        manifest: manifest.slice(0, 25),
        totalFiles: manifest.length,
        totalBytes: manifest.reduce((sum, f) => sum + f.size, 0),
        allowMulti: created.allowMulti,
        maxPeers: created.maxPeers,
        roomLocked: false,
        createdAtMs: Date.now(),
        expiresAtMs: created.expiresAtMs,
      };
      activeSessionIdRef.current = created.sessionId;
      activeCodeRef.current = created.code;
      setRole('sender');
      setSession(initialSession);
      sessionRef.current = initialSession;
      setPeers([]);
      setPeerSnapshots({});
      setPairingUrl(created.pairingUrl);
      attachSenderRoomListeners(created.sessionId);
      setView('pair-sender');
    } catch (err) {
      if (err && typeof err === 'object' && 'code' in err && 'recovery' in err) {
        setFatalError(err as DropzoneError);
      } else {
        setFatalError(createDropzoneError(DropzoneErrorCode.SIGNALING_ERROR));
      }
    } finally {
      setIsCreatingSession(false);
    }
  };

  const handleApprovePeer = async (peerId: string) => {
    if (!session) return;
    await SignalingService.approvePeerBySender(session.id, peerId);
  };

  const handleApproveAllPeers = async () => {
    if (!session) return;
    const waiting = peers.filter(
      (p) => p.status === 'paired' || p.status === 'receiver_accepted',
    );
    await Promise.all(
      waiting.map((p) => SignalingService.approvePeerBySender(session.id, p.peerId)),
    );
  };

  const handleDeclinePeer = async (peerId: string) => {
    if (!session) return;
    await SignalingService.setPeerStatus(session.id, peerId, 'declined');
    disposeSenderPeer(peerId);
  };

  const handleTogglePeerPause = (peerId: string) => {
    senderPeersRef.current.get(peerId)?.engine?.togglePause();
  };

  const handleCancelPeer = async (peerId: string) => {
    const rt = senderPeersRef.current.get(peerId);
    rt?.engine?.cancel();
    if (session) {
      await SignalingService.setPeerStatus(session.id, peerId, 'cancelled');
    }
    disposeSenderPeer(peerId);
  };

  const handleToggleRoomLock = async () => {
    if (!session) return;
    const nextLocked = !session.roomLocked;
    setSession({ ...session, roomLocked: nextLocked });
    await SignalingService.setRoomSettings(session.id, { roomLocked: nextLocked });
  };

  const handleToggleAllowMultiInRoom = async () => {
    if (!session) return;
    const nextAllow = !session.allowMulti;
    const nextMax = nextAllow ? MAX_MULTI_PEERS : 1;
    setSession({ ...session, allowMulti: nextAllow, maxPeers: nextMax });
    await SignalingService.setRoomSettings(session.id, { allowMulti: nextAllow, maxPeers: nextMax });
  };

  const handleSenderFinish = async () => {
    const id = activeSessionIdRef.current || session?.id;
    const code = activeCodeRef.current || session?.code;
    if (id) {
      await SignalingService.setStatus(id, 'completed');
      await SignalingService.cleanupSession(id, code);
    }
    // Prepare summary snapshot if single peer completed, otherwise go home/history cleanly
    const finishedSnaps = Object.values(peerSnapshots).filter((s) => s.status === 'completed');
    if (finishedSnaps.length === 1) {
      setTransferSnapshot(finishedSnaps[0]);
      setView('complete');
      stopAllHandles(false);
    } else {
      resetSessionState(true);
      setView('history');
    }
  };

  const handleCancelSession = async () => {
    const id = activeSessionIdRef.current || session?.id;
    const code = activeCodeRef.current || session?.code;
    receiverEngineRef.current?.cancel();
    senderPeersRef.current.forEach((rt) => rt.engine?.cancel());
    if (id) {
      if (role === 'receiver' && receiverPeerIdRef.current) {
        await SignalingService.setPeerStatus(id, receiverPeerIdRef.current, 'cancelled');
      } else {
        await SignalingService.setStatus(id, 'cancelled');
        await SignalingService.cleanupSession(id, code);
      }
    }
    resetSessionState(true);
    setView('home');
  };

  const handleDeclineReceiverPreview = async () => {
    resetSessionState(true);
    setView('home');
  };

  const handleAcceptTransfer = async (useDiskPicker: boolean) => {
    if (!receiverPreview) return;
    setIsAccepting(true);
    setReceiveError(null);
    receiverHistoryLoggedRef.current = false;

    if (useDiskPicker) {
      try {
        if (receiverPreview.totalFiles === 1 && supportsFileSystemAccess()) {
          const single = receiverPreview.manifest[0];
          const picker = window as unknown as {
            showSaveFilePicker: (opts?: { suggestedName?: string }) => Promise<FileSystemFileHandle>;
          };
          const handle = await picker.showSaveFilePicker({
            suggestedName: sanitizeFilename(single?.name || 'download'),
          });
          diskTargetRef.current = { mode: 'file', fileHandle: handle };
        } else if (receiverPreview.totalFiles > 1 && supportsDirectoryPicker()) {
          const picker = window as unknown as {
            showDirectoryPicker: (opts?: { mode?: 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
          };
          const dirHandle = await picker.showDirectoryPicker({ mode: 'readwrite' });
          diskTargetRef.current = { mode: 'directory', directoryHandle: dirHandle };
        }
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'AbortError') {
          setIsAccepting(false);
          return;
        }
        diskTargetRef.current = null;
      }
    } else {
      diskTargetRef.current = null;
    }

    try {
      const joined = await PairingManager.joinSessionAsPeer(
        receiverPreview.id,
        receiverCodeUsed,
        deviceInfo,
      );
      activeSessionIdRef.current = joined.session.id;
      activeCodeRef.current = joined.session.code;
      setRole('receiver');
      setSession(joined.session);
      sessionRef.current = joined.session;
      setWaitingForSenderApproval(true);
      attachReceiverPeerListener(joined.session, joined.peerId);
    } catch (err) {
      if (err && typeof err === 'object' && 'code' in err && 'recovery' in err) {
        setReceiveError(err as DropzoneError);
      } else {
        setReceiveError(createDropzoneError(DropzoneErrorCode.SIGNALING_ERROR));
      }
    } finally {
      setIsAccepting(false);
    }
  };

  const handleNavigate = (target: AppView) => {
    if (view === 'transfer' && transferSnapshot?.status === 'transferring') return;
    if (view === 'complete' || fatalError) {
      resetSessionState(true);
    }
    setFatalError(null);
    setReceiveError(null);
    setView(target);
  };

  const handleUpdateSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleDeleteHistoryRecord = async (id: string) => {
    await LocalHistoryManager.deleteRecord(id);
    await refreshHistory();
  };

  const handleClearHistory = async () => {
    await LocalHistoryManager.clearHistory();
    await refreshHistory();
  };

  const peerDevice =
    role === 'sender'
      ? peers[0]?.receiverDevice || {
          name: 'Receiver',
          category: 'mobile' as const,
          browser: 'Browser',
          platform: 'Device',
          tempId: 'peer',
        }
      : session?.senderDevice || {
          name: 'Sender',
          category: 'desktop' as const,
          browser: 'Browser',
          platform: 'Device',
          tempId: 'peer',
        };

  const lockNav = view === 'transfer' && !fatalError;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col">
      <TopNav
        activeView={view}
        onNavigate={handleNavigate}
        disableNavigation={lockNav}
      />

      <main className="flex-1">
        {fatalError ? (
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
            <ErrorBanner
              error={fatalError}
              primaryActionLabel={role === 'sender' ? 'Back to Sender' : 'Try Again'}
              onPrimaryAction={() => {
                const prevRole = role;
                resetSessionState(true);
                setView(prevRole === 'sender' ? 'send' : 'receive');
              }}
              onSecondaryAction={() => {
                resetSessionState(true);
                setView('home');
              }}
            />
          </div>
        ) : view === 'home' ? (
          <HomeView
            onSend={(multiMode) => {
              if (typeof multiMode === 'boolean') setAllowMulti(multiMode);
              handleNavigate('send');
            }}
            onReceive={() => handleNavigate('receive')}
            onNavigate={handleNavigate}
          />
        ) : view === 'how-it-works' ? (
          <HowItWorksView onNavigate={handleNavigate} />
        ) : view === 'send' ? (
          <SenderSelectView
            files={selectedFiles}
            allowMulti={allowMulti}
            isCreating={isCreatingSession}
            onToggleMulti={setAllowMulti}
            onAddFiles={handleAddFiles}
            onRemoveFile={handleRemoveFile}
            onClearAll={handleClearFiles}
            onStartSharing={handleStartSharing}
            onBack={() => handleNavigate('home')}
          />
        ) : view === 'pair-sender' && session ? (
          <SenderPairView
            session={session}
            pairingUrl={pairingUrl}
            myDevice={deviceInfo}
            peers={peers}
            peerSnapshots={peerSnapshots}
            onApprovePeer={handleApprovePeer}
            onApproveAll={handleApproveAllPeers}
            onDeclinePeer={handleDeclinePeer}
            onTogglePeerPause={handleTogglePeerPause}
            onCancelPeer={handleCancelPeer}
            onToggleRoomLock={handleToggleRoomLock}
            onToggleAllowMulti={handleToggleAllowMultiInRoom}
            onDone={handleSenderFinish}
            onCancelSession={handleCancelSession}
          />
        ) : view === 'receive' ? (
          <ReceiverView
            previewSession={receiverPreview}
            downloadPreference={settings.downloadPreference}
            isLookingUp={isLookingUp}
            isAccepting={isAccepting}
            waitingForSenderApproval={waitingForSenderApproval}
            error={receiveError}
            onLookupCode={handleLookupCode}
            onLookupSessionId={handleLookupSessionId}
            onAcceptTransfer={handleAcceptTransfer}
            onDeclineTransfer={handleDeclineReceiverPreview}
            onClearError={() => setReceiveError(null)}
            onBack={() => {
              resetSessionState(true);
              setView('home');
            }}
          />
        ) : view === 'transfer' && transferSnapshot ? (
          <ActiveTransferView
            direction="received"
            myDevice={deviceInfo}
            peerDevice={peerDevice}
            snapshot={transferSnapshot}
            onTogglePause={() => receiverEngineRef.current?.togglePause()}
            onCancel={handleCancelSession}
          />
        ) : view === 'complete' && transferSnapshot ? (
          <CompletionView
            direction={role === 'sender' ? 'sent' : 'received'}
            peerName={peerDevice.name}
            snapshot={transferSnapshot}
            onSendMore={() => {
              handleClearFiles();
              resetSessionState(true);
              setView('send');
            }}
            onReceiveAnother={
              role === 'receiver'
                ? () => {
                    resetSessionState(true);
                    setView('receive');
                  }
                : undefined
            }
            onViewHistory={() => {
              resetSessionState(true);
              setView('history');
            }}
          />
        ) : view === 'history' ? (
          <HistoryView
            records={history}
            onDeleteRecord={handleDeleteHistoryRecord}
            onClearHistory={handleClearHistory}
            onStartTransfer={() => handleNavigate('send')}
          />
        ) : view === 'settings' ? (
          <SettingsView
            settings={settings}
            deviceInfo={deviceInfo}
            historyCount={history.length}
            onUpdateSettings={handleUpdateSettings}
            onClearHistory={handleClearHistory}
          />
        ) : null}
      </main>

      <Footer onNavigate={handleNavigate} disableNavigation={lockNav} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DropzoneApp />
    </ErrorBoundary>
  );
}
