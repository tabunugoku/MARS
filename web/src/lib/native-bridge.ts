interface MarsNativeBridge {
  setReaderState?: (reading: boolean, interceptVolume: boolean) => void;
  openServerSettings?: () => void;
  getAppVersion?: () => string;
}

declare global {
  interface Window {
    MarsNative?: MarsNativeBridge;
  }
}

export function isNativeApp(): boolean {
  return typeof window !== "undefined" && typeof window.MarsNative === "object" && window.MarsNative !== null;
}

export function setNativeReaderState(reading: boolean, interceptVolume: boolean): void {
  try {
    window.MarsNative?.setReaderState?.(reading, interceptVolume);
  } catch {
    // Ignore bridge failures in non-native environments.
  }
}

export function openNativeServerSettings(): void {
  try {
    window.MarsNative?.openServerSettings?.();
  } catch {
    // Ignore bridge failures in non-native environments.
  }
}
