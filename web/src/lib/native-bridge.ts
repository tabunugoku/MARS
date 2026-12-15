interface MarsNativePort {
  postMessage: (message: string) => void;
}

declare global {
  interface Window {
    MarsNative?: Partial<MarsNativePort>;
  }
}

export function isNativeApp(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.MarsNative === "object" &&
    window.MarsNative !== null &&
    typeof window.MarsNative.postMessage === "function"
  );
}

function sendNativeMessage(payload: Record<string, unknown>): void {
  if (!isNativeApp()) return;
  try {
    window.MarsNative?.postMessage?.(JSON.stringify(payload));
  } catch {
    // Ignore bridge failures in non-native environments.
  }
}

export function setNativeReaderState(reading: boolean, interceptVolume: boolean): void {
  sendNativeMessage({ type: "readerState", reading, interceptVolume });
}

export function openNativeServerSettings(): void {
  sendNativeMessage({ type: "openServerSettings" });
}
