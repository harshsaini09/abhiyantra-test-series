import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Link2,
  Loader2,
  Unlink,
  UploadCloud,
  Video,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '../utils/api';
import { useAuth } from '../context/AuthContext';

export interface YoutubeStatusResponse {
  success: boolean;
  configured: boolean;
  hasClientId: boolean;
  hasClientSecret: boolean;
  expectedRedirectUri: string;
  connected: boolean;
  channelId: string | null;
  channelTitle: string | null;
  channelHandle: string | null;
  connectedEmail: string | null;
  updatedAt: string | null;
}

function formatBytesMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

function detectLocalVideoDuration(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const video = document.createElement('video');
      video.preload = 'metadata';
      const objectUrl = URL.createObjectURL(file);
      const cleanup = () => {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // ignore
        }
      };
      video.onloadedmetadata = () => {
        const secs = Math.round(video.duration || 0);
        cleanup();
        if (!Number.isFinite(secs) || secs <= 0) {
          resolve(null);
          return;
        }
        const mins = Math.max(1, Math.round(secs / 60));
        resolve(`${mins} min`);
      };
      video.onerror = () => {
        cleanup();
        resolve(null);
      };
      video.src = objectUrl;
    } catch {
      resolve(null);
    }
  });
}

export function YoutubeChannelBanner({
  returnPath,
  onStatusChange,
}: {
  returnPath: string;
  onStatusChange?: (status: YoutubeStatusResponse | null) => void;
}) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const isMasterAdmin =
    user?.role === 'ADMIN' ||
    ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user?.email?.toLowerCase() || '');

  const [status, setStatus] = useState<YoutubeStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadStatus = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/youtube/status', {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      const data = (await res.json()) as YoutubeStatusResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not load YouTube status.');
      setStatus(data);
      onStatusChange?.(data);
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to check YouTube channel status.' });
      onStatusChange?.(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const ytOk = params.get('yt_connected');
    const ytErr = params.get('yt_error');
    if (ytOk === '1') {
      setNotice({
        type: 'ok',
        text: 'YouTube channel connected! Teachers can now upload lectures directly from this website.',
      });
      params.delete('yt_connected');
      navigate(`${location.pathname}${params.toString() ? `?${params.toString()}` : ''}`, { replace: true });
      void loadStatus();
    } else if (ytErr) {
      setNotice({ type: 'err', text: ytErr });
      params.delete('yt_error');
      navigate(`${location.pathname}${params.toString() ? `?${params.toString()}` : ''}`, { replace: true });
    }
  }, [location.search]);

  const handleConnect = async () => {
    try {
      setConnecting(true);
      setNotice(null);
      const res = await fetch(
        `/api/youtube/auth-url?returnTo=${encodeURIComponent(returnPath)}`,
        {
          headers: getAuthHeaders(),
          credentials: 'include',
        }
      );
      const data = await res.json();
      if (!res.ok || !data.url) {
        throw new Error(data?.error || 'Could not start YouTube connection.');
      }
      window.location.href = data.url;
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to initiate YouTube OAuth.' });
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      setDisconnecting(true);
      const res = await fetch('/api/youtube/disconnect', {
        method: 'DELETE',
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error || 'Disconnect failed.');
      }
      setNotice({ type: 'ok', text: 'YouTube channel disconnected.' });
      await loadStatus();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to disconnect YouTube.' });
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              status?.connected
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-rose-100 text-rose-600'
            }`}
          >
            <Video className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-xs font-black text-slate-900">
                Direct Website → YouTube Upload
              </p>
              {loading ? (
                <span className="text-[10px] font-bold text-slate-400">Checking...</span>
              ) : status?.connected ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Connected: {status.channelTitle || 'YouTube Channel'}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                  <AlertTriangle className="w-3 h-3" />
                  <span>Not Connected Yet</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-600 mt-0.5">
              {status?.connected
                ? `Uploads go straight to ${status.channelHandle || status.channelTitle || 'your channel'} as Unlisted — teachers don’t need YouTube login.`
                : !status?.hasClientSecret
                ? 'Add GOOGLE_CLIENT_SECRET in Vercel / .env, then click Connect YouTube Channel once.'
                : isMasterAdmin
                ? 'Click Connect YouTube Channel once so all teachers can upload lecture videos directly from here.'
                : 'Ask Master Admin to connect the YouTube channel once to enable direct file uploads.'}
            </p>
          </div>
        </div>

        {!loading && isMasterAdmin && (
          <div className="flex items-center gap-2 shrink-0">
            {status?.connected ? (
              <>
                <button
                  type="button"
                  disabled={connecting}
                  onClick={() => void handleConnect()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-[11px] font-bold cursor-pointer disabled:opacity-60"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Switch Channel</span>
                </button>
                <button
                  type="button"
                  disabled={disconnecting}
                  onClick={() => void handleDisconnect()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-rose-200 hover:bg-rose-50 text-rose-600 text-[11px] font-bold cursor-pointer disabled:opacity-60"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  <span>{disconnecting ? '...' : 'Disconnect'}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={connecting || !status?.hasClientSecret}
                onClick={() => void handleConnect()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black shadow-xs cursor-pointer disabled:opacity-50"
              >
                {connecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Video className="w-3.5 h-3.5" />}
                <span>Connect YouTube Channel</span>
              </button>
            )}
          </div>
        )}
      </div>

      {!loading && status && !status.hasClientSecret && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900 space-y-1">
          <p className="font-extrabold">Admin Setup Required in Google Cloud &amp; Vercel:</p>
          <p>
            1. Add <code className="px-1 py-0.5 rounded bg-amber-100 font-mono">GOOGLE_CLIENT_SECRET</code> in Vercel Env &amp; <code className="px-1 py-0.5 rounded bg-amber-100 font-mono">.env</code>.
          </p>
          <p className="break-all">
            2. Add Authorized Redirect URI in Google Cloud OAuth Client:{' '}
            <code className="px-1 py-0.5 rounded bg-amber-100 font-mono">{status.expectedRedirectUri}</code>
          </p>
        </div>
      )}

      {notice && (
        <div
          className={`px-3 py-2 rounded-xl text-[11px] font-semibold border ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          {notice.text}
        </div>
      )}
    </div>
  );
}

export function DirectYoutubeUploadButton({
  lectureTitle,
  lectureDescription,
  channelConnected,
  onUploaded,
}: {
  lectureTitle: string;
  lectureDescription?: string;
  channelConnected: boolean;
  onUploaded: (youtubeUrl: string, videoId: string, detectedDuration?: string | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  const [uploading, setUploading] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [uploadedBytes, setUploadedBytes] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [fileName, setFileName] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successId, setSuccessId] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (xhrRef.current) {
        xhrRef.current.abort();
      }
    };
  }, []);

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setSuccessId(null);
    setFileName(file.name);
    setTotalBytes(file.size);
    setUploadedBytes(0);
    setProgressPct(0);
    setUploading(true);

    try {
      const detectedDuration = await detectLocalVideoDuration(file);
      const initRes = await fetch('/api/youtube/init-upload', {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          title: lectureTitle.trim() || file.name.replace(/\.[^.]+$/, ''),
          description: lectureDescription?.trim() || 'Uploaded from Abhiyantra Platform',
          fileSize: file.size,
          mimeType: file.type || 'video/mp4',
        }),
      });
      const initData = await initRes.json();
      if (!initRes.ok || !initData.uploadUrl) {
        throw new Error(initData?.error || 'Could not initiate YouTube upload.');
      }

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhrRef.current = xhr;
        xhr.open('PUT', initData.uploadUrl, true);
        xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');

        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable && evt.total > 0) {
            setUploadedBytes(evt.loaded);
            setTotalBytes(evt.total);
            setProgressPct(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
          }
        };

        xhr.onload = () => {
          xhrRef.current = null;
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              const resp = JSON.parse(xhr.responseText || '{}');
              const videoId = String(resp.id || '').trim();
              if (!videoId) {
                reject(new Error('Upload finished, but YouTube did not return a Video ID.'));
                return;
              }
              const ytUrl = `https://youtu.be/${videoId}`;
              setProgressPct(100);
              setSuccessId(videoId);
              onUploaded(ytUrl, videoId, detectedDuration);
              resolve();
            } catch {
              reject(new Error('Invalid response received from YouTube after upload.'));
            }
          } else {
            let errText = `YouTube upload failed (${xhr.status})`;
            try {
              const parsed = JSON.parse(xhr.responseText || '{}');
              errText = parsed?.error?.message || errText;
            } catch {
              // ignore
            }
            reject(new Error(errText));
          }
        };

        xhr.onerror = () => {
          xhrRef.current = null;
          reject(new Error('Network error while uploading directly to YouTube.'));
        };

        xhr.onabort = () => {
          xhrRef.current = null;
          reject(new Error('Upload cancelled.'));
        };

        xhr.send(file);
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleCancel = () => {
    if (xhrRef.current) {
      xhrRef.current.abort();
    }
  };

  return (
    <div className="space-y-1.5">
      <input
        ref={inputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={handleFilePicked}
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={uploading || !channelConnected}
          onClick={() => inputRef.current?.click()}
          title={
            channelConnected
              ? 'Select an MP4/MOV video file to upload directly to connected YouTube channel as Unlisted'
              : 'Connect YouTube Channel in the banner above first'
          }
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-extrabold transition cursor-pointer disabled:opacity-50 ${
            channelConnected
              ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-2xs'
              : 'bg-slate-200 text-slate-600'
          }`}
        >
          {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}
          <span>{uploading ? `Uploading ${progressPct}%...` : 'Upload Video File → YouTube'}</span>
        </button>

        {uploading && (
          <button
            type="button"
            onClick={handleCancel}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
          >
            <X className="w-3 h-3" />
            <span>Cancel</span>
          </button>
        )}

        {successId && !uploading && (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Uploaded Unlisted ({successId}) — Click Save Lecture</span>
          </span>
        )}
      </div>

      {uploading && (
        <div className="rounded-lg bg-slate-100 border border-slate-200 p-2 space-y-1">
          <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-slate-700">
            <span className="truncate">{fileName}</span>
            <span className="shrink-0">
              {formatBytesMb(uploadedBytes)} / {formatBytesMb(totalBytes)} ({progressPct}%)
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full bg-rose-600 rounded-full transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {errorMsg && (
        <p className="text-[11px] font-semibold text-rose-600">{errorMsg}</p>
      )}
    </div>
  );
}
