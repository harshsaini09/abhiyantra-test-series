/**
 * Safely exits browser fullscreen mode (with vendor-prefix fallbacks) if currently active.
 */
export async function exitDocumentFullscreen(): Promise<void> {
  if (typeof document === 'undefined') return;
  try {
    const doc = document as any;
    const activeFsElement =
      doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement;
    if (!activeFsElement) return;

    if (doc.exitFullscreen) {
      await doc.exitFullscreen().catch(() => {});
    } else if (doc.webkitExitFullscreen) {
      doc.webkitExitFullscreen();
    } else if (doc.mozCancelFullScreen) {
      doc.mozCancelFullScreen();
    } else if (doc.msExitFullscreen) {
      doc.msExitFullscreen();
    }
  } catch {
    // Ignore errors when fullscreen cannot be exited programmatically
  }
}

/**
 * Checks whether the browser document is currently in fullscreen mode.
 */
export function isDocumentFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as any;
  return Boolean(
    doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement
  );
}
