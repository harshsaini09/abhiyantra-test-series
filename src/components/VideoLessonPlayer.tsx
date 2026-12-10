import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  PlayCircle,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';

interface VideoLessonPlayerProps {
  title: string;
  description?: string | null;
  youtubeUrl?: string | null;
  streamKey?: string | null;
  watermarkText?: string | null;
  durationLabel?: string | null;
  isCompleted?: boolean;
  onToggleComplete?: () => void;
  savingProgress?: boolean;
  hasPrev?: boolean;
  hasNext?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  canMarkComplete?: boolean;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          host?: string;
          videoId: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (event: { target: YTPlayerInstance }) => void;
            onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
            onError?: () => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: {
        UNSTARTED: number;
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        CUED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  setVolume: (volume: number) => void;
  getVolume: () => number;
  setPlaybackRate: (suggestedRate: number) => void;
  getPlaybackRate: () => number;
  destroy: () => void;
}

const STREAM_SALT = 'ABH_PY_2026_SEC';

function decodeStreamKey(streamKey?: string | null): string | null {
  if (!streamKey) return null;
  try {
    const normalized = streamKey.replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
    const reversedHex = atob(normalized + pad);
    const hex = reversedHex.split('').reverse().join('');
    if (hex.length % 2 !== 0) return null;
    let decoded = '';
    for (let i = 0; i < hex.length; i += 2) {
      const byte = parseInt(hex.slice(i, i + 2), 16);
      if (Number.isNaN(byte)) return null;
      decoded += String.fromCharCode(byte ^ STREAM_SALT.charCodeAt((i / 2) % STREAM_SALT.length));
    }
    return /^[a-zA-Z0-9_-]{11}$/.test(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

export function extractYouTubeVideoId(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const u = new URL(trimmed);
    const host = u.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const vParam = u.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;
      const parts = u.pathname.split('/').filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
      if (embedIdx !== -1 && parts[embedIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[embedIdx + 1])) {
        return parts[embedIdx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

let ytApiLoadPromise: Promise<void> | null = null;
function ensurePlayerApiLoaded(): Promise<void> {
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve();
  }
  if (ytApiLoadPromise) return ytApiLoadPromise;

  ytApiLoadPromise = new Promise<void>((resolve, reject) => {
    let settled = false;
    const finishResolve = () => {
      if (settled) return;
      settled = true;
      window.clearInterval(poll);
      window.clearTimeout(timeoutId);
      resolve();
    };
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') {
        try {
          prevReady();
        } catch {
          // ignore
        }
      }
      finishResolve();
    };

    const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => {
        if (settled) return;
        settled = true;
        window.clearInterval(poll);
        window.clearTimeout(timeoutId);
        ytApiLoadPromise = null;
        reject(new Error('Failed to load video runtime'));
      };
      document.head.appendChild(tag);
    }

    const poll = window.setInterval(() => {
      if (window.YT && typeof window.YT.Player === 'function') {
        finishResolve();
      }
    }, 120);
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      window.clearInterval(poll);
      ytApiLoadPromise = null;
      reject(new Error('Video runtime timed out'));
    }, 12000);
  });

  return ytApiLoadPromise;
}

function formatTime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '00:00';
  const sec = Math.floor(totalSeconds);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const VideoLessonPlayer: React.FC<VideoLessonPlayerProps> = ({
  title,
  description,
  youtubeUrl,
  streamKey,
  watermarkText,
  durationLabel,
  isCompleted = false,
  onToggleComplete,
  savingProgress = false,
  hasPrev = false,
  hasNext = false,
  onPrev,
  onNext,
  canMarkComplete = false,
}) => {
  const videoId = useMemo(
    () => decodeStreamKey(streamKey) || extractYouTubeVideoId(youtubeUrl),
    [streamKey, youtubeUrl]
  );

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const playerHostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const maskTimerRef = useRef<number | null>(null);

  const [playerReady, setPlayerReady] = useState(false);
  const [playerError, setPlayerError] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [frameSettled, setFrameSettled] = useState(false);
  const [hasEnded, setHasEnded] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [transitionMaskActive, setTransitionMaskActive] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(100);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const settleTimerRef = useRef<number | null>(null);

  const triggerTransitionMask = useCallback(() => {
    setTransitionMaskActive(true);
    if (maskTimerRef.current) window.clearTimeout(maskTimerRef.current);
    maskTimerRef.current = window.setTimeout(() => {
      setTransitionMaskActive(false);
    }, 5500);
  }, []);

  const getFullscreenElement = () =>
    document.fullscreenElement ||
    (document as Document & { webkitFullscreenElement?: Element | null }).webkitFullscreenElement ||
    null;

  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(getFullscreenElement());
      setIsNativeFullscreen(active);
      setIsFullscreen(active);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange as EventListener);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange as EventListener);
    };
  }, []);

  // Lock page scroll while expanded/fullscreen (crucial for iPhone Safari viewport fullscreen)
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDownGlobal = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !getFullscreenElement()) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDownGlobal);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDownGlobal);
    };
  }, [isFullscreen]);

  useEffect(() => {
    setPlayerReady(false);
    setPlayerError(false);
    setIsPlaying(false);
    setIsBuffering(false);
    setFrameSettled(false);
    setHasEnded(false);
    setHasStarted(false);
    setTransitionMaskActive(true);
    setCurrentTime(0);
    setDuration(0);

    if (!videoId) return;

    let cancelled = false;

    const init = async () => {
      try {
        await ensurePlayerApiLoaded();
        if (cancelled || !playerHostRef.current || !window.YT?.Player) return;

        // Clear any leftover mount node inside playerHostRef
        playerHostRef.current.innerHTML = '';
        const mountEl = document.createElement('div');
        mountEl.className = 'w-full h-full';
        playerHostRef.current.appendChild(mountEl);

        const instance = new window.YT.Player(mountEl, {
          host: 'https://www.youtube-nocookie.com',
          videoId,
          playerVars: {
            autoplay: 0,
            controls: 0,
            disablekb: 1,
            fs: 0,
            iv_load_policy: 3,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (ev) => {
              if (cancelled) return;
              playerRef.current = ev.target;
              setPlayerReady(true);
              const d = ev.target.getDuration?.() || 0;
              if (d > 0) setDuration(d);
            },
            onStateChange: (ev) => {
              if (cancelled) return;
              const st = ev.data;
              // -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
              if (st === 1) {
                setIsPlaying(true);
                setIsBuffering(false);
                setHasEnded(false);
                setHasStarted(true);
                const d = ev.target.getDuration?.() || 0;
                if (d > 0) setDuration(d);
                triggerTransitionMask();
                if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
                settleTimerRef.current = window.setTimeout(() => {
                  if (!cancelled) setFrameSettled(true);
                }, 450);
              } else if (st === 2) {
                if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
                setIsPlaying(false);
                setIsBuffering(false);
                setTransitionMaskActive(true);
              } else if (st === 3) {
                setIsBuffering(true);
                triggerTransitionMask();
              } else if (st === 0) {
                if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
                setIsPlaying(false);
                setIsBuffering(false);
                setFrameSettled(false);
                setHasEnded(true);
                setTransitionMaskActive(true);
              }
            },
            onError: () => {
              if (!cancelled) setPlayerError(true);
            },
          },
        });

        playerRef.current = instance;
      } catch {
        if (!cancelled) setPlayerError(true);
      }
    };

    void init();

    return () => {
      cancelled = true;
      if (maskTimerRef.current) window.clearTimeout(maskTimerRef.current);
      if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
      try {
        playerRef.current?.destroy();
      } catch {
        // ignore
      }
      playerRef.current = null;
    };
  }, [videoId, triggerTransitionMask]);

  // Poll progress cleanly while active
  useEffect(() => {
    if (!playerReady || !isPlaying) return;
    const interval = window.setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      try {
        const cur = p.getCurrentTime?.() || 0;
        const dur = p.getDuration?.() || 0;
        setCurrentTime(cur);
        if (dur > 0) setDuration(dur);
      } catch {
        // ignore transient player read
      }
    }, 250);
    return () => window.clearInterval(interval);
  }, [playerReady, isPlaying]);

  const togglePlay = useCallback(() => {
    const p = playerRef.current;
    if (!p || !playerReady) return;
    if (isPlaying) {
      if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
      setIsPlaying(false);
      setTransitionMaskActive(true);
      p.pauseVideo();
    } else {
      triggerTransitionMask();
      p.playVideo();
    }
  }, [isPlaying, playerReady, triggerTransitionMask]);

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      const p = playerRef.current;
      if (!p || !playerReady) return;
      const cur = p.getCurrentTime?.() ?? currentTime;
      const dur = p.getDuration?.() ?? duration;
      const next = Math.max(0, Math.min(dur > 0 ? dur : cur + deltaSeconds, cur + deltaSeconds));
      triggerTransitionMask();
      p.seekTo(next, true);
      setCurrentTime(next);
    },
    [currentTime, duration, playerReady, triggerTransitionMask]
  );

  const handleSeekSlider = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    triggerTransitionMask();
    setCurrentTime(next);
    playerRef.current?.seekTo(next, true);
  };

  const toggleMute = () => {
    const p = playerRef.current;
    if (!p || !playerReady) return;
    if (isMuted) {
      p.unMute();
      setIsMuted(false);
    } else {
      p.mute();
      setIsMuted(true);
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextVol = Number(e.target.value);
    setVolume(nextVol);
    const p = playerRef.current;
    if (!p || !playerReady) return;
    p.setVolume(nextVol);
    if (nextVol === 0) {
      p.mute();
      setIsMuted(true);
    } else if (isMuted) {
      p.unMute();
      setIsMuted(false);
    }
  };

  const cyclePlaybackRate = () => {
    const rates = [0.75, 1, 1.25, 1.5, 2];
    const nextIdx = (rates.indexOf(playbackRate) + 1) % rates.length;
    const nextRate = rates[nextIdx];
    setPlaybackRate(nextRate);
    playerRef.current?.setPlaybackRate(nextRate);
  };

  const toggleFullscreen = async () => {
    const el = wrapperRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    if (!el) return;

    const nativeFsEl = getFullscreenElement();
    const docWithWebkit = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };

    if (!isFullscreen && !nativeFsEl) {
      let enteredNative = false;
      try {
        if (typeof el.requestFullscreen === 'function') {
          await el.requestFullscreen();
          enteredNative = Boolean(getFullscreenElement());
        } else if (typeof el.webkitRequestFullscreen === 'function') {
          await el.webkitRequestFullscreen();
          enteredNative = Boolean(getFullscreenElement());
        }
      } catch {
        enteredNative = false;
      }

      if (!enteredNative) {
        // Fallback for iPhone/iOS Safari & embedded webviews where element fullscreen is unsupported
        setIsNativeFullscreen(false);
        setIsFullscreen(true);
      }

      try {
        const orientationApi = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
        if (orientationApi?.lock) {
          await orientationApi.lock('landscape');
        }
      } catch {
        // Orientation lock unsupported outside Android Chrome fullscreen
      }
      return;
    }

    if (nativeFsEl) {
      try {
        if (typeof document.exitFullscreen === 'function') {
          await document.exitFullscreen();
        } else if (typeof docWithWebkit.webkitExitFullscreen === 'function') {
          await docWithWebkit.webkitExitFullscreen();
        }
      } catch {
        // fallback cleanly to clearing expanded state
      }
    }
    setIsNativeFullscreen(false);
    setIsFullscreen(false);
    try {
      screen.orientation?.unlock?.();
    } catch {
      // ignore
    }
  };

  const handleKeyboard = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!videoId || !playerReady) return;
    if (e.key === ' ' || e.key.toLowerCase() === 'k') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      seekBy(-10);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      seekBy(10);
    } else if (e.key.toLowerCase() === 'm') {
      e.preventDefault();
      toggleMute();
    } else if (e.key.toLowerCase() === 'f') {
      e.preventDefault();
      void toggleFullscreen();
    }
  };

  const blockCopyEvents = (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const showFullCurtain = !playerReady || !hasStarted || hasEnded || (!frameSettled && !hasStarted);
  const showPausedOverlay = hasStarted && !hasEnded && !isPlaying;
  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      ref={wrapperRef}
      tabIndex={0}
      onKeyDown={handleKeyboard}
      onContextMenu={blockCopyEvents}
      onDragStart={blockCopyEvents}
      className={`bg-slate-950 overflow-hidden shadow-sm select-none focus:outline-none ${
        isFullscreen
          ? isNativeFullscreen
            ? 'w-full h-full flex flex-col justify-between rounded-none border-0'
            : 'fixed inset-0 z-[200] w-screen h-[100dvh] flex flex-col justify-between rounded-none border-0'
          : 'rounded-2xl border border-slate-800'
      }`}
    >
      {/* Custom Abhiyantra Lecture Header */}
      <div
        className={`px-4 py-2.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 ${
          isFullscreen ? 'pt-[max(0.625rem,env(safe-area-inset-top))]' : ''
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <PlayCircle className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="text-xs sm:text-sm font-bold truncate">{title}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {durationLabel && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 text-[11px] font-semibold">
              <Clock className="w-3 h-3" />
              {durationLabel}
            </span>
          )}
          {canMarkComplete && onToggleComplete && !isFullscreen && (
            <button
              type="button"
              disabled={savingProgress}
              onClick={onToggleComplete}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                isCompleted
                  ? 'bg-emerald-500 text-white hover:bg-emerald-600'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700 border border-slate-700'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{isCompleted ? 'Completed' : 'Mark Complete'}</span>
            </button>
          )}
          {isFullscreen && (
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white text-xs font-bold transition cursor-pointer"
              title="Exit Fullscreen (Esc / F)"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Exit Fullscreen</span>
            </button>
          )}
        </div>
      </div>

      {/* Protected Video Surface */}
      {videoId && !playerError ? (
        <>
          <div className={`relative w-full bg-black overflow-hidden ${isFullscreen ? 'flex-1 min-h-0' : 'aspect-video'}`}>
            {/* Underlying iframe mounted via YT.Player with controls=0, disablekb=1, fs=0 */}
            <div
              ref={playerHostRef}
              className="w-full h-full pointer-events-none [&_iframe]:w-full [&_iframe]:h-full [&_iframe]:border-0 [&_iframe]:pointer-events-none"
            />

            {/* Full-Surface Anti-Copy & Click Shield (blocks right-click, hover overlays, Share/Copy Link, Channel link) */}
            <div
              onClick={togglePlay}
              onDoubleClick={() => void toggleFullscreen()}
              onContextMenu={blockCopyEvents}
              onDragStart={blockCopyEvents}
              onCopy={blockCopyEvents}
              className="absolute inset-0 z-10 cursor-pointer select-none"
              aria-label={isPlaying ? 'Pause lecture video' : 'Play lecture video'}
            />

            {/* Auto-fading Top & Bottom Masks (cover transient title/channel/copy/watch badges on play/pause/seek) */}
            <div
              className={`absolute top-0 left-0 right-0 h-16 z-20 px-4 pt-2.5 bg-gradient-to-b from-black via-black/80 to-transparent pointer-events-none transition-opacity duration-300 flex items-start justify-between ${
                (transitionMaskActive || showPausedOverlay) && !showFullCurtain ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/30 text-[10px] font-extrabold text-emerald-300 uppercase tracking-wider shrink-0">
                  <ShieldCheck className="w-3 h-3" />
                  Abhiyantra Stream
                </span>
                <span className="text-xs font-bold text-white/95 truncate">{title}</span>
              </div>
            </div>

            <div
              className={`absolute bottom-0 left-0 right-0 h-16 z-20 bg-gradient-to-t from-black via-black/80 to-transparent pointer-events-none transition-opacity duration-300 ${
                (transitionMaskActive || showPausedOverlay) && !showFullCurtain ? 'opacity-100' : 'opacity-0'
              }`}
            />

            {/* Subtle Student Deterrent Watermark */}
            {hasStarted && (
              <div className="absolute bottom-3 right-3 z-20 pointer-events-none select-none px-2 py-0.5 rounded bg-slate-950/45 text-[10px] font-semibold text-white/45 tracking-wide">
                Abhiyantra.in{watermarkText ? ` • ${watermarkText}` : ''}
              </div>
            )}

            {/* Buffering Spinner */}
            {playerReady && isBuffering && (
              <div className="absolute inset-0 z-20 pointer-events-none flex items-center justify-center bg-black/30">
                <div className="w-11 h-11 rounded-full border-3 border-emerald-400/30 border-t-emerald-400 animate-spin" />
              </div>
            )}

            {/* Transparent Pause Overlay: keeps video frame visible on pause (zero purple curtain) */}
            {showPausedOverlay && !showFullCurtain && (
              <div
                onClick={togglePlay}
                onContextMenu={blockCopyEvents}
                className="absolute inset-0 z-30 bg-black/20 flex items-center justify-center cursor-pointer transition-colors"
              >
                <button
                  type="button"
                  disabled={!playerReady}
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePlay();
                  }}
                  aria-label="Resume lecture"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-slate-950/85 hover:bg-emerald-500 border border-white/20 hover:border-emerald-300 text-white hover:text-slate-950 font-black text-xs sm:text-sm shadow-xl backdrop-blur-sm transition transform hover:scale-105 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Resume</span>
                </button>
              </div>
            )}

            {/* Neutral Charcoal Poster Curtain ONLY when Unstarted or Ended */}
            {showFullCurtain && (
              <div
                onClick={togglePlay}
                onContextMenu={blockCopyEvents}
                className="absolute inset-0 z-30 bg-slate-950/95 flex flex-col items-center justify-center p-6 text-center text-white cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[10px] font-extrabold uppercase tracking-wider mb-3">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Abhiyantra Secure Lecture
                </span>
                <h3 className="text-sm sm:text-base font-black text-white max-w-lg line-clamp-2 mb-4">
                  {title}
                </h3>
                <button
                  type="button"
                  disabled={!playerReady}
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePlay();
                  }}
                  className="inline-flex items-center gap-2.5 px-5 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm shadow-lg shadow-emerald-500/25 transition transform hover:scale-105 disabled:opacity-60 cursor-pointer"
                >
                  {hasEnded ? (
                    <>
                      <RotateCcw className="w-4 h-4" />
                      <span>Replay Lecture</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      <span>{playerReady ? 'Play Lecture' : 'Loading Player...'}</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Custom Abhiyantra Control Bar (always visible & works identically inside custom Fullscreen) */}
          <div
            className={`bg-slate-900 border-t border-slate-800 px-3.5 py-2.5 space-y-2 text-white ${
              isFullscreen ? 'pb-[max(0.75rem,env(safe-area-inset-bottom))]' : ''
            }`}
          >
            {/* Progress / Seek Slider */}
            <div className="flex items-center gap-2.5">
              <span className="text-[11px] font-mono text-slate-300 w-11 text-right shrink-0">
                {formatTime(currentTime)}
              </span>
              <div className="relative flex-1 flex items-center">
                <input
                  type="range"
                  min={0}
                  max={duration > 0 ? duration : 100}
                  step={0.5}
                  value={Math.min(currentTime, duration > 0 ? duration : 100)}
                  disabled={!playerReady || duration <= 0}
                  onChange={handleSeekSlider}
                  aria-label="Seek lecture timeline"
                  className="w-full h-1.5 rounded-lg appearance-none cursor-pointer accent-emerald-400 bg-slate-700"
                  style={{
                    background: `linear-gradient(to right, #34d399 ${progressPercent}%, #334155 ${progressPercent}%)`,
                  }}
                />
              </div>
              <span className="text-[11px] font-mono text-slate-400 w-11 shrink-0">
                {duration > 0 ? formatTime(duration) : durationLabel || '00:00'}
              </span>
            </div>

            {/* Playback Buttons */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!playerReady}
                  onClick={togglePlay}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition disabled:opacity-50 cursor-pointer"
                  title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                >
                  {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
                </button>

                <button
                  type="button"
                  disabled={!playerReady}
                  onClick={() => seekBy(-10)}
                  className="inline-flex items-center gap-0.5 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold transition disabled:opacity-40 cursor-pointer"
                  title="Back 10 seconds"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>10s</span>
                </button>

                <button
                  type="button"
                  disabled={!playerReady}
                  onClick={() => seekBy(10)}
                  className="inline-flex items-center gap-0.5 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold transition disabled:opacity-40 cursor-pointer"
                  title="Forward 10 seconds"
                >
                  <span>10s</span>
                  <RotateCw className="w-3.5 h-3.5" />
                </button>

                {/* Volume */}
                <div className="hidden sm:flex items-center gap-1.5 ml-1 pl-2 border-l border-slate-700">
                  <button
                    type="button"
                    disabled={!playerReady}
                    onClick={toggleMute}
                    className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 cursor-pointer"
                    title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
                  >
                    {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={isMuted ? 0 : volume}
                    disabled={!playerReady}
                    onChange={handleVolumeChange}
                    aria-label="Volume"
                    className="w-16 h-1 rounded-lg appearance-none cursor-pointer accent-emerald-400 bg-slate-700"
                  />
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!playerReady}
                  onClick={cyclePlaybackRate}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-extrabold transition cursor-pointer"
                  title="Playback speed"
                >
                  {playbackRate}x
                </button>

                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition cursor-pointer"
                  title={isFullscreen ? 'Exit Fullscreen (F)' : 'Fullscreen (F)'}
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="aspect-video w-full bg-slate-900 flex flex-col items-center justify-center p-6 text-center text-white">
          <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center mb-3">
            <Video className="w-6 h-6 text-emerald-300" />
          </div>
          <p className="text-sm sm:text-base font-extrabold">Video Lecture Slot Ready</p>
          <p className="mt-1 text-xs text-slate-300 max-w-md">
            Lecture recording will be linked here soon in the Abhiyantra Secure Lecture Player. Meanwhile, you can practice directly in the interactive Python workspace!
          </p>
        </div>
      )}

      {/* Custom Lesson Controls & Description Footer */}
      {!isFullscreen && (
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-600 flex-1 min-w-[200px]">
            {description || 'Follow the lesson structure and run code in the interactive Python editor.'}
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!hasPrev}
              onClick={onPrev}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={!hasNext}
              onClick={onNext}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
