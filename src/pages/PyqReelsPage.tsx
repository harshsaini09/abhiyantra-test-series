import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Flame,
  Loader2,
  Lock,
  Pause,
  Pin,
  Play,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import Navbar from '../components/Navbar';
import { AdminReelsManager } from '../components/AdminReelsManager';
import {
  fetchPyqReelsApi,
  fetchTestRevisionNotesBlobUrlApi,
  getTestRevisionNotesUrl,
  trackReelEventApi,
} from '../utils/api';
import { hasExamPassAccess } from '../utils/passAccess';
import type { PyqReelItem } from '../types';

import { formatReelExamLabel } from '../utils/reels';
export { formatReelExamLabel };

const EXAM_FILTER_CHIPS: Array<{ key: string; label: string }> = [
  { key: 'ALL', label: 'Sab' },
  { key: 'JEE', label: 'JEE' },
  { key: 'GATE', label: 'GATE' },
  { key: 'IIT_JAM', label: 'IIT JAM' },
  { key: 'CLASS_12', label: 'Class 12' },
  { key: 'CLASS_10', label: 'Class 10' },
];

function getLinkedTestPath(reel: PyqReelItem): string {
  if (reel.linkedTest) {
    const t = reel.linkedTest;
    if (t.examCategory === 'OTHER') {
      return `/academics/test-series?testId=${encodeURIComponent(t.id)}`;
    }
    return `/test-series?exam=${encodeURIComponent(t.examCategory)}&testId=${encodeURIComponent(t.id)}`;
  }
  if (reel.exam === 'CLASS_10' || reel.exam === 'CLASS_12') {
    return '/academics/test-series';
  }
  const mapped =
    reel.exam === 'JEE_MAIN' || reel.exam === 'JEE_ADVANCED'
      ? 'JEE_MAINS'
      : reel.exam === 'IIT_JAM'
      ? 'IIT_JAM'
      : 'GATE';
  return `/test-series?exam=${encodeURIComponent(mapped)}`;
}

export default function PyqReelsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();

  const isMasterAdmin =
    user?.role === 'ADMIN' ||
    ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user?.email?.toLowerCase() || '');
  const isTeacher = user?.role === 'TEACHER';
  const isStaff = isMasterAdmin || isTeacher;
  const forceStudentPreview = searchParams.get('view') === 'student';
  const showStaffStudio = isStaff && !forceStudentPreview;

  const initialExamParam = (searchParams.get('exam') || 'ALL').toUpperCase();
  const initialChip = EXAM_FILTER_CHIPS.some((c) => c.key === initialExamParam) ? initialExamParam : 'ALL';
  const deepVideoSlug = searchParams.get('video') || '';

  const [selectedExam, setSelectedExam] = useState<string>(initialChip);
  const [reels, setReels] = useState<PyqReelItem[]>([]);
  const [totalReels, setTotalReels] = useState<number>(0);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [retryNonce, setRetryNonce] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [muted, setMuted] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('abhiyantra_reels_unmuted') !== '1';
    } catch {
      return true;
    }
  });
  const [paused, setPaused] = useState<boolean>(false);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [embedBlockedIds, setEmbedBlockedIds] = useState<Record<string, boolean>>({});
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const activeIframeRef = useRef<HTMLIFrameElement | null>(null);
  const viewedIdsRef = useRef<Set<string>>(new Set());

  // Respect prefers-reduced-motion (§5)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Preconnect to YouTube domains once for crisp embed startup (§5)
  useEffect(() => {
    const origins = ['https://www.youtube-nocookie.com', 'https://i.ytimg.com'];
    for (const href of origins) {
      if (!document.querySelector(`link[rel="preconnect"][href="${href}"]`)) {
        const l = document.createElement('link');
        l.rel = 'preconnect';
        l.href = href;
        document.head.appendChild(l);
      }
    }
  }, []);

  // Load initial feed (or when filter changes)
  useEffect(() => {
    if (showStaffStudio) return;
    let active = true;
    setLoading(true);
    setError(null);
    fetchPyqReelsApi({
      exam: selectedExam,
      video: deepVideoSlug || undefined,
      offset: 0,
      limit: 10,
    })
      .then((res) => {
        if (!active) return;
        setReels(res.items || []);
        setTotalReels(res.total || 0);
        setHasMore(Boolean(res.hasMore));
        const targetIdx = typeof res.activeIndex === 'number' ? res.activeIndex : 0;
        setActiveIndex(targetIdx);
        setPaused(false);
        if (targetIdx > 0) {
          requestAnimationFrame(() => {
            const el = cardRefs.current[targetIdx];
            if (el) el.scrollIntoView({ behavior: 'auto' });
          });
        } else if (containerRef.current) {
          containerRef.current.scrollTop = 0;
        }
      })
      .catch((err: any) => {
        if (active) setError(err?.message || 'Failed to load PYQ Reels.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedExam, deepVideoSlug, showStaffStudio, retryNonce]);

  // Load more pages as student scrolls near the end (§5)
  const loadNextPage = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchPyqReelsApi({
        exam: selectedExam,
        offset: reels.length,
        limit: 10,
      });
      setReels((prev) => {
        const existingIds = new Set(prev.map((x) => x.id));
        const fresh = (res.items || []).filter((x) => !existingIds.has(x.id));
        return [...prev, ...fresh];
      });
      setTotalReels(res.total || totalReels);
      setHasMore(Boolean(res.hasMore));
    } catch {
      // non-fatal pagination retry on next scroll
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, hasMore, selectedExam, reels.length, totalReels]);

  useEffect(() => {
    if (hasMore && reels.length > 0 && activeIndex >= reels.length - 3) {
      void loadNextPage();
    }
  }, [activeIndex, hasMore, reels.length, loadNextPage]);

  // IntersectionObserver (threshold ~0.6): ensures ONLY active card mounts an iframe (§5)
  useEffect(() => {
    const root = containerRef.current;
    if (!root || reels.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        let bestIdx: number | null = null;
        let bestRatio = 0.59;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= bestRatio) {
            const idxAttr = entry.target.getAttribute('data-reel-idx');
            const parsed = idxAttr ? Number(idxAttr) : NaN;
            if (Number.isFinite(parsed)) {
              bestRatio = entry.intersectionRatio;
              bestIdx = parsed;
            }
          }
        }
        if (bestIdx !== null && bestIdx !== activeIndex) {
          setActiveIndex(bestIdx);
          setPaused(false);
        }
      },
      { root, threshold: [0.6, 0.85] }
    );

    cardRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [reels.length, activeIndex]);

  // Track reel_view analytics when active card changes (§9)
  const activeReel = reels[activeIndex] || null;
  useEffect(() => {
    if (!activeReel) return;
    if (!viewedIdsRef.current.has(activeReel.id)) {
      viewedIdsRef.current.add(activeReel.id);
      trackReelEventApi({
        eventType: 'reel_view',
        reelId: activeReel.id,
        slug: activeReel.slug,
        exam: activeReel.exam,
      });
    }
  }, [activeReel?.id]);

  // Post command to active YouTube iframe without remounting
  const sendPlayerCommand = useCallback((func: string) => {
    try {
      activeIframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args: [] }),
        '*'
      );
    } catch {
      // ignore cross-origin postMessage noise
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      try {
        sessionStorage.setItem('abhiyantra_reels_unmuted', next ? '0' : '1');
      } catch {
        // ignore storage error
      }
      sendPlayerCommand(next ? 'mute' : 'unMute');
      return next;
    });
  }, [sendPlayerCommand]);

  const handleTogglePause = useCallback(() => {
    setPaused((prev) => {
      const next = !prev;
      sendPlayerCommand(next ? 'pauseVideo' : 'playVideo');
      return next;
    });
  }, [sendPlayerCommand]);

  const scrollToIndex = useCallback(
    (targetIdx: number) => {
      const clamped = Math.max(0, Math.min(reels.length - 1, targetIdx));
      const el = cardRefs.current[clamped];
      if (el) {
        el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth' });
      }
    },
    [reels.length, prefersReducedMotion]
  );

  // Desktop keyboard controls: ArrowUp / ArrowDown / Space / M (§4.2)
  useEffect(() => {
    if (showStaffStudio) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      } else if (e.key === ' ') {
        e.preventDefault();
        handleTogglePause();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        handleToggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, scrollToIndex, handleTogglePause, handleToggleMute, showStaffStudio]);

  const handleSelectExamChip = (chipKey: string) => {
    setSelectedExam(chipKey);
    const next = new URLSearchParams(searchParams);
    next.delete('video');
    if (chipKey === 'ALL') next.delete('exam');
    else next.set('exam', chipKey.toLowerCase());
    setSearchParams(next, { replace: true });
    trackReelEventApi({ eventType: 'reel_filter', filterChip: chipKey });
  };

  const handlePracticeTest = (reel: PyqReelItem) => {
    trackReelEventApi({
      eventType: 'reel_test_click',
      reelId: reel.id,
      slug: reel.slug,
      exam: reel.exam,
    });
    navigate(getLinkedTestPath(reel));
  };

  const handleOpenNotes = async (reel: PyqReelItem) => {
    trackReelEventApi({
      eventType: 'reel_notes_click',
      reelId: reel.id,
      slug: reel.slug,
      exam: reel.exam,
    });
    if (reel.notesUrl) {
      window.open(reel.notesUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    if (!reel.linkedTest) return;
    const t = reel.linkedTest;
    const canAccessNotes =
      isStaff || Boolean(t.isFree) || t.examCategory === 'OTHER' || hasExamPassAccess(user, t.examCategory);
    if (!canAccessNotes) {
      navigate(getLinkedTestPath(reel));
      return;
    }
    try {
      const { blobUrl } = await fetchTestRevisionNotesBlobUrlApi(t.id);
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
    } catch {
      window.open(getTestRevisionNotesUrl(t.id), '_blank', 'noopener,noreferrer');
    }
  };

  const handleShareReel = async (reel: PyqReelItem) => {
    trackReelEventApi({
      eventType: 'reel_share',
      reelId: reel.id,
      slug: reel.slug,
      exam: reel.exam,
    });
    const shareUrl = `${window.location.origin}/reels?video=${encodeURIComponent(reel.slug)}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: reel.title,
          text: `${formatReelExamLabel(reel.exam)}${reel.yearLabel ? ` (${reel.yearLabel})` : ''} — ${reel.title}`,
          url: shareUrl,
        });
        return;
      }
    } catch {
      // fall through to clipboard
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedSlug(reel.slug);
      setTimeout(() => setCopiedSlug((cur) => (cur === reel.slug ? null : cur)), 2200);
    } catch {
      window.prompt('Copy Reel share link:', shareUrl);
    }
  };

  const resolvedNotesLabel = useMemo(() => {
    if (!activeReel?.hasNotes) return null;
    if (activeReel.notesUrl || !activeReel.linkedTest) return 'Open Notes';
    const t = activeReel.linkedTest;
    const canAccess =
      isStaff || Boolean(t.isFree) || t.examCategory === 'OTHER' || hasExamPassAccess(user, t.examCategory);
    return canAccess ? 'Revision Notes PDF' : 'Unlock Revision Notes';
  }, [activeReel, isStaff, user]);

  // Direct Teacher & Admin Post/Manage Reels Studio (no Admin-only panel needed, no default student swipe mode)
  if (showStaffStudio) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <Navbar />
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-slate-200">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <button
                  type="button"
                  onClick={() => navigate('/')}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 transition cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Home
                </button>
                <span className="text-slate-300">•</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 uppercase">
                  Teacher &amp; Admin Access
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2">
                <Flame className="w-7 h-7 text-rose-500" />
                PYQ Reels Studio
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Post YouTube Shorts PYQs, link Chapter Tests &amp; Revision Notes, and manage student feed order.
              </p>
            </div>
            <Link
              to="/reels?view=student"
              className="self-start sm:self-center inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-xs transition shrink-0"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Preview Student Feed</span>
            </Link>
          </div>
          <AdminReelsManager />
        </main>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] w-full overflow-hidden bg-gradient-to-br from-slate-50 via-indigo-50/45 to-amber-50/35 flex flex-col lg:flex-row relative">
      {/* Slim Top Overlay Bar + Sticky Filter Chips */}
      <header className="fixed top-0 inset-x-0 z-30 pointer-events-none">
        <div className="max-w-6xl mx-auto px-2.5 sm:px-5 pt-2 sm:pt-3 flex flex-col items-center gap-1.5">
          <div className="w-full max-w-[420px] lg:max-w-5xl flex items-center justify-between gap-2 bg-white/85 backdrop-blur-md border border-slate-200/80 shadow-sm rounded-2xl px-2.5 py-1.5 pointer-events-auto">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-700 transition cursor-pointer shrink-0"
                aria-label="Go back"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <Link
                to="/"
                className="text-xs sm:text-sm font-black tracking-tight text-slate-900 truncate flex items-center gap-1.5"
              >
                <Flame className="w-4 h-4 text-rose-500 shrink-0" />
                <span>PYQ Reels</span>
              </Link>
              <Link
                to="/bloomscroll"
                className="ml-1 px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-indigo-50 text-[10px] font-bold text-slate-600 hover:text-indigo-700 transition whitespace-nowrap"
              >
                Q&amp;A Feed
              </Link>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleToggleMute}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border inline-flex items-center gap-1 transition cursor-pointer ${
                  muted
                    ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                    : 'bg-indigo-600 text-white border-indigo-600'
                }`}
                aria-label={muted ? 'Tap for sound' : 'Mute sound'}
              >
                {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                <span>{muted ? 'Tap for sound' : 'Sound On'}</span>
              </button>

              {isStaff && (
                <Link
                  to="/reels"
                  className="px-2.5 py-1 rounded-xl bg-slate-900 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 transition"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>Back to Studio</span>
                </Link>
              )}
            </div>
          </div>

          {/* Exam Filter Chips (Horizontally scrollable on mobile, updates URL cleanly) */}
          <div className="w-full max-w-[420px] lg:max-w-5xl flex items-center justify-start lg:justify-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 pointer-events-auto">
            {EXAM_FILTER_CHIPS.map((chip) => {
              const active = selectedExam === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => handleSelectExamChip(chip.key)}
                  className={`px-3 py-1 rounded-full text-[11px] font-extrabold whitespace-nowrap border transition cursor-pointer shrink-0 ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-white/90 backdrop-blur-sm text-slate-700 border-slate-200 hover:border-indigo-300'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Layout: Centered 9:16 Feed + Desktop Side Panel */}
      <main className="flex-1 w-full max-w-6xl mx-auto flex items-stretch justify-center lg:gap-8 lg:px-6 overflow-hidden">
        {/* Centered Reel Snap Container (max-w-420px on Desktop, edge-to-edge on 360px Mobile) */}
        <div className="relative w-full max-w-[420px] h-full flex flex-col">
          {loading ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-slate-500 px-6">
              <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
              <p className="text-xs font-bold">Loading PYQ Reels...</p>
            </div>
          ) : error ? (
            <div className="h-full flex flex-col items-center justify-center px-6 text-center space-y-3">
              <p className="text-sm font-black text-slate-900">Could not load PYQ Reels</p>
              <p className="text-xs text-slate-500">{error}</p>
              <button
                type="button"
                onClick={() => setRetryNonce((n) => n + 1)}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : reels.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center px-6 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center">
                <Sparkles className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-black text-slate-900">Is exam ke Reels jald aa rahe hain!</h2>
                <p className="text-xs text-slate-600 max-w-xs mx-auto">
                  Tab tak aap chapter-wise free aur official mock tests practice kar sakte hain.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {selectedExam !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => handleSelectExamChip('ALL')}
                    className="px-4 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-800 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                  >
                    Sab Reels Dekhein
                  </button>
                )}
                <Link
                  to="/test-series"
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black shadow-sm"
                >
                  Free Tests Try Karein &rarr;
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* Position Counter Pill on right edge */}
              <div className="absolute right-2.5 top-28 z-20 pointer-events-none">
                <span className="px-2 py-0.5 rounded-full bg-slate-950/65 backdrop-blur-sm border border-white/15 text-white text-[10px] font-black tabular-nums">
                  {activeIndex + 1} / {Math.max(reels.length, totalReels)}
                </span>
              </div>

              <div
                ref={containerRef}
                className="h-full w-full overflow-y-auto snap-y snap-mandatory no-scrollbar lg:py-20"
              >
                {reels.map((reel, idx) => {
                  const isActive = idx === activeIndex;
                  const isBlocked = Boolean(embedBlockedIds[reel.id]);
                  const posterUrl = `https://i.ytimg.com/vi/${reel.youtubeVideoId}/hqdefault.jpg`;
                  const embedSrc = `https://www.youtube-nocookie.com/embed/${reel.youtubeVideoId}?autoplay=${
                    paused ? 0 : 1
                  }&mute=${muted ? 1 : 0}&playsinline=1&rel=0&modestbranding=1&loop=1&playlist=${
                    reel.youtubeVideoId
                  }&enablejsapi=1`;

                  const linked = reel.linkedTest;
                  const notesLocked = Boolean(
                    !reel.notesUrl &&
                      linked &&
                      !isStaff &&
                      !linked.isFree &&
                      linked.examCategory !== 'OTHER' &&
                      !hasExamPassAccess(user, linked.examCategory)
                  );

                  return (
                    <div
                      key={reel.id}
                      ref={(el) => {
                        cardRefs.current[idx] = el;
                      }}
                      data-reel-idx={idx}
                      className="h-[100dvh] lg:h-[calc(100dvh-10rem)] w-full snap-start snap-always flex items-center justify-center relative shrink-0 lg:my-2"
                    >
                      <div className="relative w-full h-full lg:rounded-3xl overflow-hidden bg-slate-950 shadow-2xl border-0 lg:border lg:border-slate-200/80 flex flex-col justify-between">
                        {/* Video Stage (1 live iframe max in DOM; off-screen cards show light thumbnail poster) */}
                        {isActive && !isBlocked ? (
                          <iframe
                            ref={activeIframeRef}
                            key={`${reel.id}-${reel.youtubeVideoId}`}
                            src={embedSrc}
                            title={reel.title}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                            allowFullScreen
                            onError={() => setEmbedBlockedIds((prev) => ({ ...prev, [reel.id]: true }))}
                            className="absolute inset-0 w-full h-full border-0"
                          />
                        ) : (
                          <div className="absolute inset-0 w-full h-full bg-slate-950 flex items-center justify-center">
                            <img
                              src={posterUrl}
                              alt={reel.title}
                              loading="lazy"
                              className="w-full h-full object-cover opacity-90"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-transparent to-slate-950/45" />
                            {!isActive ? (
                              <div className="relative z-10 w-14 h-14 rounded-full bg-white/20 backdrop-blur-md border border-white/30 text-white flex items-center justify-center">
                                <Play className="w-6 h-6 fill-current ml-0.5" />
                              </div>
                            ) : (
                              <div className="relative z-10 px-4 py-3 rounded-2xl bg-slate-900/90 border border-white/20 text-center space-y-2 mx-6">
                                <p className="text-xs font-bold text-white">YouTube embed blocked or slow here</p>
                                <a
                                  href={`https://www.youtube.com/shorts/${reel.youtubeVideoId}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-extrabold"
                                >
                                  <span>YouTube par dekho</span>
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Top Safe Gradient (keeps top bar legible without covering center question!) */}
                        <div className="h-24 bg-gradient-to-b from-slate-950/65 to-transparent pointer-events-none relative z-10" />

                        {/* Center left untouched so PYQ question inside video stays 100% clear */}

                        {/* Bottom Safe-Area Funnel Overlay */}
                        <div className="relative z-10 bg-gradient-to-t from-slate-950 via-slate-950/90 to-transparent pt-10 pb-4 px-3.5 sm:px-4 space-y-2.5">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {reel.isPinned && (
                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-black uppercase">
                                  <Pin className="w-2.5 h-2.5" />
                                  Pinned
                                </span>
                              )}
                              <span className="px-2 py-0.5 rounded-md bg-indigo-500/90 text-white text-[10px] font-black uppercase tracking-wide">
                                {formatReelExamLabel(reel.exam)}
                                {reel.yearLabel ? ` · ${reel.yearLabel}` : ''}
                              </span>
                              {(reel.subject || reel.chapter) && (
                                <span className="px-2 py-0.5 rounded-md bg-white/15 backdrop-blur-xs text-slate-100 text-[10px] font-bold truncate max-w-[190px]">
                                  {[reel.subject, reel.chapter].filter(Boolean).join(' · ')}
                                </span>
                              )}
                            </div>

                            <h2 className="text-sm sm:text-[15px] font-extrabold text-white leading-snug line-clamp-2 drop-shadow-xs">
                              {reel.title}
                            </h2>
                          </div>

                          {/* Primary Full-Width CTA: Practice Chapter Test */}
                          <button
                            type="button"
                            onClick={() => handlePracticeTest(reel)}
                            className="w-full py-2.5 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.99] text-white text-xs sm:text-sm font-black shadow-lg shadow-indigo-950/50 flex items-center justify-center gap-2 transition cursor-pointer"
                          >
                            <BookOpen className="w-4 h-4 shrink-0" />
                            <span className="truncate">
                              {linked
                                ? `Chapter Test Do · ${linked.totalQuestions} Qs (${linked.isFree ? 'Free' : 'Pro'})`
                                : 'Chapter Test Do'}
                            </span>
                          </button>

                          {/* Secondary Row: Notes (only if exists) + Share + YouTube fallback */}
                          <div className="flex items-center gap-1.5">
                            {reel.hasNotes && (
                              <button
                                type="button"
                                onClick={() => handleOpenNotes(reel)}
                                className="flex-1 min-w-0 py-2 px-2.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/20 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                              >
                                {notesLocked ? (
                                  <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                                ) : (
                                  <FileText className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                                )}
                                <span className="truncate">Notes</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => void handleShareReel(reel)}
                              className="flex-1 min-w-0 py-2 px-2.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/20 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                            >
                              {copiedSlug === reel.slug ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                                  <span>Copied!</span>
                                </>
                              ) : (
                                <>
                                  <Share2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>Share</span>
                                </>
                              )}
                            </button>

                            <a
                              href={`https://www.youtube.com/shorts/${reel.youtubeVideoId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="YouTube par dekho"
                              className="py-2 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 transition shrink-0"
                            >
                              <span className="hidden min-[360px]:inline">YouTube</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {loadingMore && (
                  <div className="py-6 flex items-center justify-center gap-2 text-xs font-bold text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                    <span>Loading more Reels...</span>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Desktop Side Column: Navigation Arrows + "Is chapter ke tests" Panel (§4.2) */}
        {reels.length > 0 && activeReel && (
          <aside className="hidden lg:flex flex-col justify-center gap-5 w-[340px] shrink-0 py-20">
            {/* Up / Down + Pause Controls */}
            <div className="bg-white/90 backdrop-blur-md rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                  Reel Controls
                </span>
                <span className="text-xs font-black text-indigo-700 tabular-nums">
                  {activeIndex + 1} / {Math.max(reels.length, totalReels)}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={activeIndex <= 0}
                  onClick={() => scrollToIndex(activeIndex - 1)}
                  className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronUp className="w-4 h-4" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer"
                >
                  {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                  <span>{paused ? 'Play' : 'Pause'}</span>
                </button>
                <button
                  type="button"
                  disabled={activeIndex >= reels.length - 1}
                  onClick={() => scrollToIndex(activeIndex + 1)}
                  className="py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer disabled:cursor-not-allowed"
                >
                  <span>Next</span>
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[10px] text-slate-400 font-medium text-center">
                Shortcuts: &uarr; / &darr; switch &middot; Space play/pause &middot; M mute
              </p>
            </div>

            {/* Side Funnel Card: "Is chapter ke tests" */}
            <div className="bg-white/95 backdrop-blur-md rounded-2xl border border-indigo-200/80 shadow-md p-5 space-y-4">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-black uppercase tracking-wider">
                  <Sparkles className="w-3 h-3" />
                  Is chapter ke tests
                </span>
                <h3 className="text-base font-black text-slate-900 leading-snug">
                  {activeReel.linkedTest?.title || `${activeReel.chapter || activeReel.title} Practice`}
                </h3>
                <p className="text-xs text-slate-500">
                  {activeReel.linkedTest
                    ? `${activeReel.linkedTest.totalQuestions} Questions · ${activeReel.linkedTest.totalMarks} Marks · ${activeReel.linkedTest.durationMinutes}m`
                    : 'Concept dekh liya? Ab matching PYQ practice test attempt karein.'}
                </p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => handlePracticeTest(activeReel)}
                  className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black inline-flex items-center justify-center gap-2 shadow-sm transition cursor-pointer"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>
                    {activeReel.linkedTest
                      ? `Attempt Chapter Test (${activeReel.linkedTest.isFree ? 'Free' : 'Pro Pass'})`
                      : 'Open Matching Test Series'}
                  </span>
                </button>

                {activeReel.hasNotes && resolvedNotesLabel && (
                  <button
                    type="button"
                    onClick={() => handleOpenNotes(activeReel)}
                    className="w-full py-2.5 px-4 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    <span>{resolvedNotesLabel}</span>
                  </button>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleShareReel(activeReel)}
                    className="flex-1 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    {copiedSlug === activeReel.slug ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Share2 className="w-3.5 h-3.5" />}
                    <span>{copiedSlug === activeReel.slug ? 'Link Copied' : 'Copy Reel Link'}</span>
                  </button>
                  <a
                    href={`https://www.youtube.com/shorts/${activeReel.youtubeVideoId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1 transition"
                  >
                    <span>YouTube</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </aside>
        )}
      </main>
    </div>
  );
}
