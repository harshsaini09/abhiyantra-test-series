import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { AuthProvider } from './context/AuthContext';
import './index.css';
import App from './App';

type BootWindow = Window & {
  __ABHIYANTRA_APP_MOUNTED__?: boolean;
  __ABHIYANTRA_CLEAR_BOOT_TIMER__?: () => void;
};

const bootWin = window as BootWindow;
bootWin.__ABHIYANTRA_APP_MOUNTED__ = true;
bootWin.__ABHIYANTRA_CLEAR_BOOT_TIMER__?.();

try {
  const currentUrl = new URL(window.location.href);
  if (currentUrl.searchParams.has('_r')) {
    currentUrl.searchParams.delete('_r');
    const cleanSearch = currentUrl.searchParams.toString();
    window.history.replaceState(
      null,
      '',
      currentUrl.pathname + (cleanSearch ? `?${cleanSearch}` : '') + currentUrl.hash
    );
  }
} catch {
  // ignore URL cleanup errors
}

async function hardRefreshAppShell() {
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
    }
  } catch {
    // ignore storage/SW errors
  }
  const url = new URL(window.location.href);
  url.searchParams.set('_r', String(Date.now()));
  window.location.replace(url.toString());
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  });
}

// Auto-recover from stale hashed chunk 404s right after a new deployment
function maybeReloadOnChunkMismatch() {
  try {
    const key = 'abhiyantra_preload_reload_ts';
    const lastTs = Number(sessionStorage.getItem(key) || '0');
    const now = Date.now();
    if (!lastTs || now - lastTs > 15000) {
      sessionStorage.setItem(key, String(now));
      void hardRefreshAppShell();
    }
  } catch {
    void hardRefreshAppShell();
  }
}

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  maybeReloadOnChunkMismatch();
});

window.addEventListener('unhandledrejection', (event) => {
  const msg = String(
    (event.reason as { message?: string } | undefined)?.message || event.reason || ''
  );
  if (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module')
  ) {
    maybeReloadOnChunkMismatch();
  }
});

class RootErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown) {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Unexpected render error',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4 text-center">
          <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h1 className="text-lg font-bold text-slate-900">Something went wrong</h1>
            <p className="mt-2 text-xs text-slate-500 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => void hardRefreshAppShell()}
              className="mt-4 inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const GOOGLE_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID ||
  '465825980892-br7qtrba4jqeun05hkcsc2oq9ku1f3ef.apps.googleusercontent.com';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootErrorBoundary>
      <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
        <AuthProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </AuthProvider>
      </GoogleOAuthProvider>
    </RootErrorBoundary>
  </StrictMode>
);
