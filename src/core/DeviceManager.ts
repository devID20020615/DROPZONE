import { AppSettings, ChunkSizeOption, DeviceCategory, DeviceInfo, DownloadPreference, ThemeMode } from './types';

const SETTINGS_KEY = 'dropzone:settings:v1';
const THEME_KEY = 'dropzone:theme';

function detectPlatform(): { platform: string; category: DeviceCategory } {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const platformStr = typeof navigator !== 'undefined' ? (navigator.platform || '') : '';

  if (/iPad/i.test(ua) || (platformStr === 'MacIntel' && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1)) {
    return { platform: 'iPadOS', category: 'tablet' };
  }
  if (/iPhone|iPod/i.test(ua)) {
    return { platform: 'iOS', category: 'mobile' };
  }
  if (/Android/i.test(ua)) {
    const isMobile = /Mobile/i.test(ua);
    return { platform: 'Android', category: isMobile ? 'mobile' : 'tablet' };
  }
  if (/CrOS/i.test(ua)) {
    return { platform: 'ChromeOS', category: 'laptop' };
  }
  if (/Win/i.test(ua) || /Win/i.test(platformStr)) {
    return { platform: 'Windows', category: 'desktop' };
  }
  if (/Mac/i.test(ua) || /Mac/i.test(platformStr)) {
    return { platform: 'macOS', category: 'laptop' };
  }
  if (/Linux/i.test(ua) || /Linux/i.test(platformStr)) {
    return { platform: 'Linux', category: 'desktop' };
  }
  return { platform: 'Web Device', category: 'desktop' };
}

function detectBrowser(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/OPR\//i.test(ua) || /Opera/i.test(ua)) return 'Opera';
  if (/Firefox\//i.test(ua) || /FxiOS/i.test(ua)) return 'Firefox';
  if (/CriOS/i.test(ua) || /Chrome\//i.test(ua)) return 'Chrome';
  if (/Safari\//i.test(ua)) return 'Safari';
  return 'Browser';
}

function defaultDeviceName(platform: string, category: DeviceCategory): string {
  switch (platform) {
    case 'Windows':
      return 'Windows PC';
    case 'macOS':
      return 'Mac';
    case 'Linux':
      return 'Linux PC';
    case 'Android':
      return category === 'tablet' ? 'Android Tablet' : 'Android Phone';
    case 'iOS':
      return 'iPhone';
    case 'iPadOS':
      return 'iPad';
    case 'ChromeOS':
      return 'Chromebook';
    default:
      return 'This Device';
  }
}

export function supportsFileSystemAccess(): boolean {
  return typeof window !== 'undefined' && 'showSaveFilePicker' in window;
}

export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

export function supportsWebRTC(): boolean {
  return typeof window !== 'undefined' && typeof RTCPeerConnection !== 'undefined';
}

export function getDefaultSettings(): AppSettings {
  const { platform, category } = detectPlatform();
  const savedTheme = (() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  })() as ThemeMode;

  return {
    deviceName: defaultDeviceName(platform, category),
    theme: savedTheme,
    downloadPreference: supportsFileSystemAccess() ? 'stream' : 'blob',
    chunkSize: 196608,
    autoAccept: false,
    usePublicRelay: true,
    turn: {
      enabled: false,
      url: '',
      username: '',
      credential: '',
    },
  };
}

export function loadSettings(): AppSettings {
  const defaults = getDefaultSettings();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const validChunkSizes: ChunkSizeOption[] = [65536, 131072, 196608, 245760];
    const chunkSize = validChunkSizes.includes(parsed.chunkSize as ChunkSizeOption)
      ? (parsed.chunkSize as ChunkSizeOption)
      : defaults.chunkSize;
    const theme: ThemeMode = parsed.theme === 'light' ? 'light' : 'dark';
    const downloadPreference: DownloadPreference =
      parsed.downloadPreference === 'stream' && supportsFileSystemAccess() ? 'stream' : 'blob';

    return {
      deviceName:
        typeof parsed.deviceName === 'string' && parsed.deviceName.trim().length > 0
          ? parsed.deviceName.trim().slice(0, 48)
          : defaults.deviceName,
      theme,
      downloadPreference,
      chunkSize,
      // Auto-accept stays disabled by default on reload unless explicitly opted in
      autoAccept: false,
      usePublicRelay:
        typeof parsed.usePublicRelay === 'boolean' ? parsed.usePublicRelay : true,
      turn: {
        enabled: Boolean(parsed.turn?.enabled),
        url: typeof parsed.turn?.url === 'string' ? parsed.turn.url.trim().slice(0, 200) : '',
        username: typeof parsed.turn?.username === 'string' ? parsed.turn.username.trim().slice(0, 120) : '',
        credential: typeof parsed.turn?.credential === 'string' ? parsed.turn.credential.slice(0, 200) : '',
      },
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({
        deviceName: settings.deviceName.trim().slice(0, 48),
        theme: settings.theme,
        downloadPreference: settings.downloadPreference,
        chunkSize: settings.chunkSize,
        autoAccept: false,
        usePublicRelay: Boolean(settings.usePublicRelay),
        turn: {
          enabled: Boolean(settings.turn.enabled),
          url: settings.turn.url.trim().slice(0, 200),
          username: settings.turn.username.trim().slice(0, 120),
          credential: settings.turn.credential.slice(0, 200),
        },
      }),
    );
    localStorage.setItem(THEME_KEY, settings.theme);
  } catch {
    // Ignore storage quota errors for preferences
  }
  applyTheme(settings.theme);
}

export function applyTheme(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  if (theme === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
}

let tempDeviceId: string | null = null;

export function getCurrentDeviceInfo(customName?: string): DeviceInfo {
  const { platform, category } = detectPlatform();
  const browser = detectBrowser();
  if (!tempDeviceId) {
    const arr = new Uint8Array(6);
    crypto.getRandomValues(arr);
    tempDeviceId = Array.from(arr)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  const settings = loadSettings();
  return {
    name: (customName || settings.deviceName || defaultDeviceName(platform, category)).trim().slice(0, 48),
    category,
    browser,
    platform,
    tempId: tempDeviceId,
  };
}
