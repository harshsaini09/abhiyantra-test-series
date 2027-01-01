import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { GoogleLogin } from '@react-oauth/google';
import { ArrowLeft, Loader2, Lock, ShieldCheck, X } from 'lucide-react';
import Navbar from './Navbar';
import { useAuth } from '../context/AuthContext';

interface AuthGateModalProps {
  open: boolean;
  title?: string;
  description?: string;
  onClose: () => void;
  onAuthenticated?: () => void;
}

export function AuthGateModal({
  open,
  title = 'Sign in with Google to Continue',
  description = 'Browsing is open to everyone, but you must sign in with your email ID before attempting tests, accessing courses, or running code in the Python IDE.',
  onClose,
  onAuthenticated,
}: AuthGateModalProps) {
  const { login } = useAuth();
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setAuthError(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl bg-white border border-slate-200 shadow-2xl p-4 sm:p-6 space-y-5 relative my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign-in prompt"
          className="absolute top-4 right-4 p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600">
              Account Required
            </span>
            <h3 className="text-base sm:text-lg font-black text-slate-900 leading-snug">
              {title}
            </h3>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{description}</p>

        <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 flex flex-col items-center gap-3">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Free &amp; instant sign-in with your Google email ID</span>
          </div>
          {authError && (
            <p className="text-xs font-bold text-rose-600 text-center">{authError}</p>
          )}
          <GoogleLogin
            onSuccess={async (credentialResponse) => {
              setAuthError(null);
              if (credentialResponse.credential) {
                const ok = await login(credentialResponse.credential);
                if (ok) {
                  onClose();
                  onAuthenticated?.();
                } else {
                  setAuthError('Sign in could not be verified. Please try again.');
                }
              }
            }}
            onError={() => {
              setAuthError('Google Sign-In window closed or failed. Please try again.');
            }}
            shape="pill"
            size="large"
            text="continue_with"
          />
        </div>
      </div>
    </div>
  );
}

interface RequireAuthViewProps {
  title?: string;
  description?: string;
  backTo?: string;
  backLabel?: string;
  children: ReactNode;
}

export function RequireAuthView({
  title = 'Sign In Required to Access',
  description = 'You can browse our platform freely, but please sign in with your Google email ID to start tests, watch course lectures, or run code in the IDE.',
  backTo = '/',
  backLabel = 'Back to Home',
  children,
}: RequireAuthViewProps) {
  const { user, loading, login } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <Navbar />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-600">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
            <span>Checking your session...</span>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 flex flex-col">
        <Navbar />
        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200 shadow-lg p-6 sm:p-8 text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" />
            </div>

            <div className="space-y-2">
              <span className="inline-block px-3 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-extrabold uppercase tracking-wider">
                Mandatory Login Prerequisite
              </span>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900">{title}</h1>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{description}</p>
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 flex flex-col items-center gap-2.5">
              <GoogleLogin
                onSuccess={async (credentialResponse) => {
                  if (credentialResponse.credential) {
                    await login(credentialResponse.credential);
                  }
                }}
                onError={() => {
                  console.error('Google Sign In failed');
                }}
                shape="pill"
                size="large"
                text="signin_with"
              />
              <span className="text-[11px] text-slate-500">
                Sign in with your Google email ID (free) to unlock access.
              </span>
            </div>

            <Link
              to={backTo}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-indigo-700 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{backLabel}</span>
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return <>{children}</>;
}
