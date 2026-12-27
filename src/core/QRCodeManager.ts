import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { DropzoneErrorCode } from './types';
import { createDropzoneError } from './utils';

export interface QRScannerHandle {
  stop: () => void;
}

export class QRCodeManager {
  static async generateDataUrl(text: string, isDark: boolean = false): Promise<string> {
    return QRCode.toDataURL(text, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 320,
      color: {
        // High-contrast QR always scans reliably on phone cameras
        dark: isDark ? '#F2F4F8' : '#0E0F12',
        light: isDark ? '#15171C' : '#FFFFFF',
      },
    });
  }

  static async generateSvgString(text: string): Promise<string> {
    return QRCode.toString(text, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 2,
      color: {
        dark: '#0E0F12',
        light: '#FFFFFF',
      },
    });
  }

  static async startCameraScanner(
    videoEl: HTMLVideoElement,
    onDecoded: (rawText: string) => void,
    onError: (err: ReturnType<typeof createDropzoneError>) => void,
  ): Promise<QRScannerHandle> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      onError(createDropzoneError(DropzoneErrorCode.CAMERA_UNAVAILABLE));
      return { stop: () => {} };
    }

    let stream: MediaStream | null = null;
    let rafId: number | null = null;
    let stopped = false;
    let lastScanTime = 0;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const cleanup = () => {
      stopped = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
        stream = null;
      }
      videoEl.srcObject = null;
    };

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        onError(createDropzoneError(DropzoneErrorCode.QR_PERMISSION_DENIED));
      } else {
        onError(createDropzoneError(DropzoneErrorCode.CAMERA_UNAVAILABLE));
      }
      return { stop: cleanup };
    }

    if (stopped) {
      cleanup();
      return { stop: cleanup };
    }

    videoEl.srcObject = stream;
    videoEl.setAttribute('playsinline', 'true');
    try {
      await videoEl.play();
    } catch {
      onError(createDropzoneError(DropzoneErrorCode.CAMERA_UNAVAILABLE));
      cleanup();
      return { stop: cleanup };
    }

    const tick = (now: number) => {
      if (stopped) return;
      if (now - lastScanTime >= 160 && videoEl.readyState >= videoEl.HAVE_ENOUGH_DATA && ctx) {
        lastScanTime = now;
        const w = Math.min(videoEl.videoWidth, 640);
        const scale = videoEl.videoWidth > 0 ? w / videoEl.videoWidth : 1;
        const h = Math.round(videoEl.videoHeight * scale);
        if (w > 0 && h > 0) {
          canvas.width = w;
          canvas.height = h;
          ctx.drawImage(videoEl, 0, 0, w, h);
          const imageData = ctx.getImageData(0, 0, w, h);
          const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: 'dontInvert',
          });
          if (decoded?.data) {
            cleanup();
            onDecoded(decoded.data);
            return;
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return { stop: cleanup };
  }
}
