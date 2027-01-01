import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Flame,
  Sparkles,
  CheckCircle2,
  XCircle,
  ChevronDown,
  ChevronUp,
  Bookmark,
  Lightbulb,
  Loader2,
  RotateCcw,
  GraduationCap,
  Atom,
  Lock,
  Film,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchBloomscrollFeedApi,
  fetchHierarchy,
  toggleBookmarkApi,
  fetchBookmarksApi,
} from '../utils/api';
import { getGatePaperBadge } from '../utils/gatePapers';
import RichContent from '../components/RichContent';
import { QuestionImage } from '../components/ImageLightbox';
import type { QuestionBankItem, SubjectWithTopics, NATAnswer } from '../types';

interface CardAnswerState {
  selectedOptions: number[];
  natInput: string;
  checked: boolean;
  isCorrect: boolean | null;
  showSolution: boolean;
}

const GATE_MATH_SUBJECTS = [
  'engineering mathematics',
  'linear algebra',
  'calculus and optimization',
  'probability and statistics',
];

const isGateMathForBranch = (name?: string | null, branch?: string | null) => {
  const clean = (name || '').trim().toLowerCase();
  if ((branch || '').toUpperCase() === 'DA') {
    return GATE_MATH_SUBJECTS.some((m) => clean.includes(m));
  }
  return clean === 'engineering mathematics';
};

type FeedQuestionItem = QuestionBankItem & { _instanceKey: string };

export default function BloomscrollPage() {
  const navigate = useNavigate();
  const { user, targetExam } = useAuth();

  const isMasterAdmin =
    user?.role === 'ADMIN' ||
    ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user?.email?.toLowerCase() || '');
  const isTeacher = user?.role === 'TEACHER';
  const isTeacherOrAdmin = isMasterAdmin || isTeacher;

  // Strictly lock students to their enrolled track & branch
  const isStudentLocked = Boolean(user && user.role === 'STUDENT' && !isTeacherOrAdmin && user.targetExam);
  const studentLockedExam: 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER' =
    user?.targetExam === 'JEE_MAINS'
      ? 'JEE_MAINS'
      : user?.targetExam === 'IIT_JAM'
      ? 'IIT_JAM'
      : user?.targetExam === 'OTHER'
      ? 'OTHER'
      : 'GATE';
  const studentLockedPaper: string | null =
    studentLockedExam === 'GATE' ? (user?.gateSubject || null) : null;

  // Faculty preview controls (students cannot override)
  const [previewExam, setPreviewExam] = useState<'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER'>(
    isStudentLocked
      ? studentLockedExam
      : targetExam === 'JEE_MAINS'
      ? 'JEE_MAINS'
      : targetExam === 'IIT_JAM'
      ? 'IIT_JAM'
      : targetExam === 'OTHER'
      ? 'OTHER'
      : 'GATE'
  );
  const [previewGatePaper, setPreviewGatePaper] = useState<'DA' | 'AE' | 'CE'>(
    user?.gateSubject === 'AE' ? 'AE' : user?.gateSubject === 'CE' ? 'CE' : 'DA'
  );

  useEffect(() => {
    if (user) {
      if (user.targetExam === 'JEE_MAINS' || user.targetExam === 'IIT_JAM' || user.targetExam === 'OTHER' || user.targetExam === 'GATE') {
        setPreviewExam(user.targetExam);
      }
      if (user.gateSubject === 'AE' || user.gateSubject === 'CE' || user.gateSubject === 'DA') {
        setPreviewGatePaper(user.gateSubject);
      }
    }
  }, [user?.id, user?.targetExam, user?.gateSubject]);

  const effectiveExam = isStudentLocked ? studentLockedExam : previewExam;
  const effectiveGatePaper =
    effectiveExam === 'GATE'
      ? isStudentLocked
        ? studentLockedPaper
        : previewGatePaper
      : null;

  const [gateSectionMode, setGateSectionMode] = useState<'ALL' | 'CORE' | 'MATH'>('ALL');
  const [selectedSubjectId, setSelectedSubjectId] = useState<number | undefined>(undefined);
  const [selectedTopicId, setSelectedTopicId] = useState<number | undefined>(undefined);
  const [subjects, setSubjects] = useState<SubjectWithTopics[]>([]);

  const [questions, setQuestions] = useState<FeedQuestionItem[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);

  const [answerStates, setAnswerStates] = useState<Record<string, CardAnswerState>>({});
  const [streak, setStreak] = useState(0);
  const [solvedCount, setSolvedCount] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [bookmarkedHashes, setBookmarkedHashes] = useState<Set<string>>(new Set());

  const feedContainerRef = useRef<HTMLDivElement>(null);
  const seenIdsRef = useRef<Set<number>>(new Set());
  const slideSeqRef = useRef(0);
  const isFetchingMoreRef = useRef(false);

  // Sync subject list strictly for active track & branch
  useEffect(() => {
    if (!isTeacherOrAdmin && user?.role === 'STUDENT' && !user?.targetExam) return;
    if (effectiveExam === 'GATE' && !effectiveGatePaper) return;
    setSelectedSubjectId(undefined);
    setSelectedTopicId(undefined);
    setGateSectionMode('ALL');
    fetchHierarchy(effectiveExam, effectiveGatePaper || undefined)
      .then((list) => {
        const strictlyFiltered = list.filter((s) => {
          if (s.examCategory && s.examCategory !== effectiveExam) return false;
          if (effectiveExam === 'GATE' && effectiveGatePaper) {
            const branch = effectiveGatePaper.toUpperCase();
            const sp = (s.gatePaper || '').toUpperCase();
            if (sp === branch) return true;
            if (!s.gatePaper && s.name === 'General Aptitude') return true;
            if (branch !== 'DA' && !s.gatePaper && s.name === 'Engineering Mathematics') return true;
            return false;
          }
          return true;
        });
        setSubjects(strictlyFiltered);
      })
      .catch(() => setSubjects([]));
  }, [effectiveExam, effectiveGatePaper, isTeacherOrAdmin, user?.role, user?.targetExam]);

  // Load user bookmarks
  useEffect(() => {
    if (!user) return;
    fetchBookmarksApi()
      .then((res) => {
        if (Array.isArray(res)) {
          setBookmarkedHashes(new Set(res.map((b: any) => b.questionHash)));
        }
      })
      .catch(() => {});
  }, [user]);

  // Enforce strict client-side guard on fetched questions as an extra safety net
  const filterStrictlyForTrack = useCallback(
    (items: QuestionBankItem[]) => {
      return items.filter((q) => {
        const qExam = q.subject?.examCategory || 'GATE';
        if (qExam !== effectiveExam) return false;
        if (effectiveExam === 'GATE' && effectiveGatePaper) {
          const branch = effectiveGatePaper.toUpperCase();
          const qPaper = (q.gatePaper || q.subject?.gatePaper || '').toUpperCase();
          if (qPaper === branch || qPaper === 'ALL') return true;
          if (!q.gatePaper && q.subject?.name === 'General Aptitude') return true;
          if (branch !== 'DA' && !q.gatePaper && q.subject?.name === 'Engineering Mathematics') return true;
          return false;
        }
        return true;
      });
    },
    [effectiveExam, effectiveGatePaper]
  );

  const displayedSubjects = subjects.filter((s) => {
    if (s._count && s._count.questions === 0) return false;
    if (effectiveExam !== 'GATE' || gateSectionMode === 'ALL') return true;
    const isEngMath = isGateMathForBranch(s.name, effectiveGatePaper);
    return gateSectionMode === 'MATH' ? isEngMath : !isEngMath;
  });

  const availableTopics =
    (selectedSubjectId ? displayedSubjects.find((s) => s.id === selectedSubjectId)?.topics : undefined) || [];

  // Initial feed load whenever track/branch/section/subject/topic changes
  const loadInitialFeed = useCallback(async () => {
    if (!isTeacherOrAdmin && user?.role === 'STUDENT' && !user?.targetExam) {
      setLoadingInitial(false);
      return;
    }
    if (effectiveExam === 'GATE' && !effectiveGatePaper) {
      setLoadingInitial(false);
      return;
    }
    setLoadingInitial(true);
    seenIdsRef.current = new Set();
    setQuestions([]);
    setCurrentIndex(0);
    setAnswerStates({});
    try {
      const res = await fetchBloomscrollFeedApi({
        examCategory: effectiveExam,
        gatePaper: effectiveGatePaper,
        subjectId: selectedSubjectId,
        topicId: selectedTopicId,
        sectionMode: effectiveExam === 'GATE' ? gateSectionMode : undefined,
        limit: 15,
      });
      const safe = filterStrictlyForTrack(res.questions || []).map((q) => {
        slideSeqRef.current += 1;
        seenIdsRef.current.add(q.id);
        return { ...q, _instanceKey: `${q.id}_${slideSeqRef.current}` };
      });
      setQuestions(safe);
    } catch (err) {
      console.error('Failed to load Bloomscroll feed:', err);
    } finally {
      setLoadingInitial(false);
    }
  }, [effectiveExam, effectiveGatePaper, gateSectionMode, selectedSubjectId, selectedTopicId, filterStrictlyForTrack, isTeacherOrAdmin, user?.role, user?.targetExam]);

  useEffect(() => {
    loadInitialFeed();
  }, [loadInitialFeed]);

  // Infinite scroll append
  const loadMoreQuestions = useCallback(async () => {
    if (isFetchingMoreRef.current || loadingInitial) return;
    isFetchingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const excludeList = Array.from(seenIdsRef.current);
      let res = await fetchBloomscrollFeedApi({
        examCategory: effectiveExam,
        gatePaper: effectiveGatePaper,
        subjectId: selectedSubjectId,
        topicId: selectedTopicId,
        sectionMode: effectiveExam === 'GATE' ? gateSectionMode : undefined,
        excludeIds: excludeList,
        limit: 15,
      });

      let safe = filterStrictlyForTrack(res.questions || []);

      // If all unique questions in this pool have been seen, loop seamlessly with fresh instance keys
      if (safe.length === 0 && excludeList.length > 0) {
        seenIdsRef.current = new Set();
        res = await fetchBloomscrollFeedApi({
          examCategory: effectiveExam,
          gatePaper: effectiveGatePaper,
          subjectId: selectedSubjectId,
          topicId: selectedTopicId,
          sectionMode: effectiveExam === 'GATE' ? gateSectionMode : undefined,
          limit: 15,
        });
        safe = filterStrictlyForTrack(res.questions || []);
      }

      if (safe.length > 0) {
        const stamped: FeedQuestionItem[] = safe.map((q) => {
          slideSeqRef.current += 1;
          seenIdsRef.current.add(q.id);
          return { ...q, _instanceKey: `${q.id}_${slideSeqRef.current}` };
        });
        setQuestions((prev) => [...prev, ...stamped]);
      }
    } catch (err) {
      console.warn('Bloomscroll append error:', err);
    } finally {
      isFetchingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [effectiveExam, effectiveGatePaper, gateSectionMode, selectedSubjectId, selectedTopicId, loadingInitial, filterStrictlyForTrack]);

  // Track visible slide index & trigger prefetch near end
  const handleScroll = () => {
    const el = feedContainerRef.current;
    if (!el || el.clientHeight === 0) return;
    const idx = Math.round(el.scrollTop / el.clientHeight);
    if (idx !== currentIndex) {
      setCurrentIndex(idx);
    }
    if (questions.length > 0 && idx >= questions.length - 4) {
      void loadMoreQuestions();
    }
  };

  const scrollToSlide = useCallback(
    (targetIdx: number) => {
      const el = feedContainerRef.current;
      if (!el) return;
      const clamped = Math.max(0, Math.min(questions.length - 1, targetIdx));
      el.scrollTo({ top: clamped * el.clientHeight, behavior: 'smooth' });
    },
    [questions.length]
  );

  // Keyboard navigation (ArrowUp / ArrowDown)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        scrollToSlide(currentIndex + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        scrollToSlide(currentIndex - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentIndex, scrollToSlide]);

  const getState = (instanceKey: string): CardAnswerState =>
    answerStates[instanceKey] || {
      selectedOptions: [],
      natInput: '',
      checked: false,
      isCorrect: null,
      showSolution: false,
    };

  const gradeQuestion = (q: QuestionBankItem, selected: number[], natStr: string): boolean => {
    if (q.type === 'MCQ') {
      return selected.length === 1 && Number(q.answer) === selected[0];
    }
    if (q.type === 'MSQ') {
      const expected = Array.isArray(q.answer) ? [...q.answer].sort((a, b) => a - b) : [];
      const actual = [...selected].sort((a, b) => a - b);
      return expected.length === actual.length && expected.every((v, i) => v === actual[i]);
    }
    // NAT
    const val = parseFloat(natStr.trim());
    if (isNaN(val)) return false;
    if (typeof q.answer === 'object' && q.answer !== null && !Array.isArray(q.answer)) {
      const range = q.answer as NATAnswer;
      return val >= range.min && val <= range.max;
    }
    const target = Number(q.answer);
    return Math.abs(val - target) <= 0.01;
  };

  const handleMcqTap = (q: FeedQuestionItem, optIdx: number) => {
    const prev = getState(q._instanceKey);
    if (prev.checked) return;
    const isCorrect = gradeQuestion(q, [optIdx], '');
    setAnswerStates((s) => ({
      ...s,
      [q._instanceKey]: { ...prev, selectedOptions: [optIdx], checked: true, isCorrect, showSolution: true },
    }));
    setSolvedCount((c) => c + 1);
    if (isCorrect) {
      setCorrectCount((c) => c + 1);
      setStreak((st) => st + 1);
    } else {
      setStreak(0);
    }
  };

  const handleMsqToggle = (instanceKey: string, optIdx: number) => {
    const prev = getState(instanceKey);
    if (prev.checked) return;
    const exists = prev.selectedOptions.includes(optIdx);
    const nextSel = exists
      ? prev.selectedOptions.filter((i) => i !== optIdx)
      : [...prev.selectedOptions, optIdx];
    setAnswerStates((s) => ({
      ...s,
      [instanceKey]: { ...prev, selectedOptions: nextSel },
    }));
  };

  const handleCheckSubmit = (q: FeedQuestionItem) => {
    const prev = getState(q._instanceKey);
    if (prev.checked) return;
    const isCorrect = gradeQuestion(q, prev.selectedOptions, prev.natInput);
    setAnswerStates((s) => ({
      ...s,
      [q._instanceKey]: { ...prev, checked: true, isCorrect, showSolution: true },
    }));
    setSolvedCount((c) => c + 1);
    if (isCorrect) {
      setCorrectCount((c) => c + 1);
      setStreak((st) => st + 1);
    } else {
      setStreak(0);
    }
  };

  const toggleSolution = (instanceKey: string) => {
    const prev = getState(instanceKey);
    if (!prev.checked) return;
    setAnswerStates((s) => ({
      ...s,
      [instanceKey]: { ...prev, showSolution: !prev.showSolution },
    }));
  };

  const handleBookmark = async (q: QuestionBankItem) => {
    if (!user) {
      alert('Please sign in to save bookmarks.');
      return;
    }
    const wasBookmarked = bookmarkedHashes.has(q.contentHash);
    setBookmarkedHashes((prev) => {
      const next = new Set(prev);
      if (wasBookmarked) next.delete(q.contentHash);
      else next.add(q.contentHash);
      return next;
    });
    try {
      await toggleBookmarkApi({
        id: q.id,
        contentHash: q.contentHash,
        type: q.type,
        marks: q.marks,
        subject: q.subject.name,
        topic: q.topic.name,
        question: q.questionText,
        options: q.options,
        answer: q.answer as any,
        solution: q.solution,
        imageUrl: q.imageUrl,
        solutionImageUrl: q.solutionImageUrl,
      });
    } catch {
      // revert on failure
      setBookmarkedHashes((prev) => {
        const next = new Set(prev);
        if (wasBookmarked) next.add(q.contentHash);
        else next.delete(q.contentHash);
        return next;
      });
    }
  };

  const trackBadge =
    effectiveExam === 'JEE_MAINS'
      ? { emoji: '⚛️', label: 'JEE Mains', cls: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/30' }
      : effectiveExam === 'IIT_JAM'
      ? { emoji: '🔬', label: 'IIT JAM', cls: 'bg-violet-500/20 text-violet-200 border-violet-400/30' }
      : effectiveExam === 'OTHER'
      ? { emoji: '📚', label: 'School & College', cls: 'bg-amber-500/20 text-amber-200 border-amber-400/30' }
      : {
          emoji: getGatePaperBadge(effectiveGatePaper).emoji,
          label: getGatePaperBadge(effectiveGatePaper).label,
          cls: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/30',
        };

  return (
    <div className="h-[100dvh] w-full bg-slate-950 text-white flex flex-col overflow-hidden select-none">
      {/* ─── Sticky Glass Top HUD ─── */}
      <header className="shrink-0 z-30 bg-slate-900/90 backdrop-blur-md border-b border-slate-800/80 px-3 sm:px-6 py-2.5">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition cursor-pointer"
              title="Back to Home"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-emerald-400" />
              <span className="font-black text-sm sm:text-base tracking-tight bg-gradient-to-r from-emerald-300 to-cyan-300 bg-clip-text text-transparent">
                Bloomscroll
              </span>
              <button
                type="button"
                onClick={() => navigate('/reels')}
                className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/35 text-rose-200 text-[10px] font-extrabold cursor-pointer transition"
              >
                <Film className="w-3 h-3" />
                <span>PYQ Reels</span>
              </button>
            </div>

            {/* Locked Track Badge (or Teacher/Admin Preview Switcher) */}
            {isTeacherOrAdmin ? (
              <div className="flex items-center gap-1 bg-slate-800 p-0.5 rounded-lg border border-slate-700 text-[11px] font-bold overflow-x-auto no-scrollbar max-w-full">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewExam('GATE');
                    setPreviewGatePaper('DA');
                    setSelectedSubjectId(undefined);
                  }}
                  className={`px-2 py-1 rounded-md transition cursor-pointer ${
                    previewExam === 'GATE' && previewGatePaper === 'DA'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  🤖 DA
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewExam('GATE');
                    setPreviewGatePaper('AE');
                    setSelectedSubjectId(undefined);
                  }}
                  className={`px-2 py-1 rounded-md transition cursor-pointer ${
                    previewExam === 'GATE' && previewGatePaper === 'AE'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  🚀 AE
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewExam('GATE');
                    setPreviewGatePaper('CE');
                    setSelectedSubjectId(undefined);
                  }}
                  className={`px-2 py-1 rounded-md transition cursor-pointer ${
                    previewExam === 'GATE' && previewGatePaper === 'CE'
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  🏗️ CE
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewExam('JEE_MAINS');
                    setSelectedSubjectId(undefined);
                  }}
                  className={`px-2 py-1 rounded-md transition cursor-pointer ${
                    previewExam === 'JEE_MAINS'
                      ? 'bg-cyan-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  ⚛️ JEE
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewExam('IIT_JAM');
                    setSelectedSubjectId(undefined);
                  }}
                  className={`px-2 py-1 rounded-md transition cursor-pointer ${
                    previewExam === 'IIT_JAM'
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  🔬 JAM
                </button>
              </div>
            ) : (
              <span className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border flex items-center gap-1 whitespace-nowrap ${trackBadge.cls}`}>
                <span>{trackBadge.emoji}</span>
                <span>{trackBadge.label}</span>
              </span>
            )}
          </div>

          {/* Right: Streak HUD */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-300 text-xs font-extrabold whitespace-nowrap">
              <Flame className={`w-3.5 h-3.5 ${streak > 0 ? 'text-amber-400 fill-amber-400' : 'text-slate-500'}`} />
              <span>{streak}</span>
              {solvedCount > 0 && (
                <span className="text-[10px] text-slate-300 font-semibold border-l border-slate-700 pl-2">
                  {correctCount}/{solvedCount}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Ultra-Compact Responsive Filter Strip (Core/Math -> Subject -> Topic) */}
        {(effectiveExam === 'GATE' || subjects.length > 0) && (
          <div className="max-w-3xl mx-auto pb-2 flex flex-wrap sm:flex-nowrap items-center gap-1.5">
            {effectiveExam === 'GATE' && (
              <div className="inline-flex items-center bg-slate-800/90 border border-slate-700 rounded-lg p-0.5 shrink-0 text-[10px] font-bold">
                {(
                  [
                    { id: 'ALL', label: 'All' },
                    { id: 'CORE', label: 'Core' },
                    { id: 'MATH', label: 'Math' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setGateSectionMode(tab.id);
                      if (tab.id === 'MATH') {
                        const mathSubs = subjects.filter(
                          (s) => isGateMathForBranch(s.name, effectiveGatePaper) && (!s._count || s._count.questions > 0)
                        );
                        setSelectedSubjectId(mathSubs.length === 1 ? mathSubs[0].id : undefined);
                      } else {
                        setSelectedSubjectId(undefined);
                      }
                      setSelectedTopicId(undefined);
                    }}
                    className={`px-2 py-1 rounded-md transition cursor-pointer ${
                      gateSectionMode === tab.id
                        ? tab.id === 'MATH'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {displayedSubjects.length > 0 && (
              <select
                value={selectedSubjectId ?? ''}
                onChange={(e) => {
                  setSelectedSubjectId(e.target.value ? Number(e.target.value) : undefined);
                  setSelectedTopicId(undefined);
                }}
                aria-label="Filter by subject"
                className="min-w-[125px] flex-1 sm:max-w-[180px] bg-slate-800/90 border border-slate-700 text-slate-200 text-[11px] font-semibold rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-emerald-500 truncate"
              >
                <option value="">All Subjects</option>
                {displayedSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}

            <select
              value={selectedTopicId ?? ''}
              onChange={(e) => setSelectedTopicId(e.target.value ? Number(e.target.value) : undefined)}
              disabled={!selectedSubjectId || availableTopics.length === 0}
              aria-label="Filter by topic"
              className="min-w-[125px] flex-1 sm:max-w-[180px] bg-slate-800/90 border border-slate-700 text-slate-200 text-[11px] font-semibold rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-emerald-500 truncate disabled:opacity-45"
            >
              <option value="">{selectedSubjectId ? 'All Topics' : 'Topic (pick subject)'}</option>
              {availableTopics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </header>

      {/* ─── Vertical Reels Snap Feed ─── */}
      {loadingInitial ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-slate-400">
          <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
          <p className="text-sm font-semibold">Loading your {trackBadge.label} Bloomscroll feed...</p>
        </div>
      ) : questions.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center">
            {effectiveExam === 'JEE_MAINS' ? (
              <Atom className="w-8 h-8 text-cyan-400" />
            ) : (
              <GraduationCap className="w-8 h-8 text-indigo-400" />
            )}
          </div>
          <div className="space-y-1.5 max-w-md">
            <h2 className="text-lg font-bold text-white">
              No {trackBadge.label} questions available yet
            </h2>
            <p className="text-xs sm:text-sm text-slate-400">
              {selectedSubjectId
                ? 'Try switching back to "All Subjects" to explore more questions in your branch.'
                : `Your feed is strictly locked to ${trackBadge.label}. New questions will appear here as soon as faculty publish them.`}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {(selectedSubjectId || selectedTopicId || gateSectionMode !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setGateSectionMode('ALL');
                  setSelectedSubjectId(undefined);
                  setSelectedTopicId(undefined);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Filters
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/')}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition cursor-pointer"
            >
              Back to Home
            </button>
          </div>
        </div>
      ) : (
        <div
          ref={feedContainerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-scroll snap-y snap-mandatory scroll-smooth no-scrollbar"
        >
          {questions.map((q, idx) => {
            const st = getState(q._instanceKey);
            const isBookmarked = bookmarkedHashes.has(q.contentHash);
            const hasSolution = Boolean((q.solution || q.explanation || '').trim());

            return (
              <section
                key={q._instanceKey}
                className="w-full min-h-full h-full snap-start snap-always flex flex-col justify-between px-3 sm:px-6 py-4 sm:py-6 max-w-3xl mx-auto"
              >
                {/* Card Body (Scrollable inside slide if question + solution is tall) */}
                <div className="flex-1 overflow-y-auto no-scrollbar bg-white text-slate-900 rounded-3xl shadow-2xl border border-slate-200/80 p-5 sm:p-7 flex flex-col justify-between gap-4">
                  <div className="space-y-4">
                    {/* Top Card Metadata */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-slate-900 text-white whitespace-nowrap">
                          #{idx + 1}
                        </span>
                        <span
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${
                            q.type === 'MCQ'
                              ? 'bg-blue-100 text-blue-800'
                              : q.type === 'MSQ'
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {q.type}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-700 whitespace-nowrap">
                          {q.marks} Mark{q.marks > 1 ? 's' : ''}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100 truncate max-w-[180px]">
                          {q.subject.name}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleBookmark(q)}
                        className={`p-2 rounded-xl border transition cursor-pointer shrink-0 ${
                          isBookmarked
                            ? 'bg-amber-50 border-amber-300 text-amber-600'
                            : 'bg-slate-50 border-slate-200 text-slate-400 hover:text-slate-700'
                        }`}
                        title={isBookmarked ? 'Bookmarked' : 'Bookmark Question'}
                      >
                        <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-current' : ''}`} />
                      </button>
                    </div>

                    {/* Question Diagram & Statement */}
                    {q.imageUrl && (
                      <div className="max-w-md mx-auto">
                        <QuestionImage src={q.imageUrl} alt="Question diagram" />
                      </div>
                    )}

                    <div className="text-sm sm:text-base font-medium text-slate-800 leading-relaxed select-text">
                      <RichContent content={q.questionText} />
                    </div>

                    {/* Interactive Answer Area */}
                    {q.type === 'NAT' ? (
                      <div className="space-y-2.5 pt-1">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            inputMode="decimal"
                            disabled={st.checked}
                            value={st.natInput}
                            onChange={(e) => {
                              const val = e.target.value;
                              setAnswerStates((s) => ({
                                ...s,
                                [q._instanceKey]: { ...getState(q._instanceKey), natInput: val },
                              }));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !st.checked && st.natInput.trim()) {
                                handleCheckSubmit(q);
                              }
                            }}
                            placeholder="Enter numerical answer..."
                            className="flex-1 min-w-0 px-4 py-3 rounded-2xl border border-slate-300 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                          />
                          {!st.checked && (
                            <button
                              type="button"
                              disabled={!st.natInput.trim()}
                              onClick={() => handleCheckSubmit(q)}
                              className="px-5 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition cursor-pointer disabled:opacity-40 whitespace-nowrap"
                            >
                              Check
                            </button>
                          )}
                        </div>
                        {st.checked && (
                          <div
                            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 ${
                              st.isCorrect
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-red-50 text-red-800 border border-red-200'
                            }`}
                          >
                            {st.isCorrect ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            ) : (
                              <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                            )}
                            <span>
                              {st.isCorrect ? 'Correct!' : 'Incorrect.'} Official Answer:{' '}
                              {typeof q.answer === 'object' && q.answer !== null && !Array.isArray(q.answer)
                                ? `${(q.answer as NATAnswer).min} to ${(q.answer as NATAnswer).max}`
                                : String(q.answer)}
                            </span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2 pt-1">
                        {(q.options || []).map((opt, optIdx) => {
                          const letter = String.fromCharCode(65 + optIdx);
                          const isSelected = st.selectedOptions.includes(optIdx);
                          const isRightOpt =
                            q.type === 'MCQ'
                              ? Number(q.answer) === optIdx
                              : Array.isArray(q.answer) && q.answer.includes(optIdx);

                          let cardCls =
                            'border-slate-200 bg-slate-50/70 hover:bg-indigo-50/60 hover:border-indigo-300 text-slate-800';
                          if (!st.checked && isSelected) {
                            cardCls = 'border-indigo-500 bg-indigo-50 text-indigo-900 ring-1 ring-indigo-500';
                          } else if (st.checked) {
                            if (isRightOpt) {
                              cardCls = 'border-emerald-500 bg-emerald-50 text-emerald-900 font-semibold';
                            } else if (isSelected && !isRightOpt) {
                              cardCls = 'border-red-400 bg-red-50 text-red-900';
                            } else {
                              cardCls = 'border-slate-200 bg-slate-50/50 text-slate-500 opacity-75';
                            }
                          }

                          return (
                            <button
                              key={optIdx}
                              type="button"
                              disabled={st.checked}
                              onClick={() =>
                                q.type === 'MCQ' ? handleMcqTap(q, optIdx) : handleMsqToggle(q._instanceKey, optIdx)
                              }
                              className={`w-full text-left px-3.5 py-2.5 sm:py-3 rounded-2xl border text-xs sm:text-sm transition flex items-start gap-2.5 cursor-pointer disabled:cursor-default ${cardCls}`}
                            >
                              <span className="w-6 h-6 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-[11px] font-extrabold shrink-0 mt-0.5">
                                {letter}
                              </span>
                              <span className="flex-1 min-w-0 leading-relaxed">
                                <RichContent content={opt} />
                              </span>
                              {st.checked && isRightOpt && (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-1" />
                              )}
                              {st.checked && isSelected && !isRightOpt && (
                                <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-1" />
                              )}
                            </button>
                          );
                        })}

                        {q.type === 'MSQ' && !st.checked && (
                          <button
                            type="button"
                            disabled={st.selectedOptions.length === 0}
                            onClick={() => handleCheckSubmit(q)}
                            className="w-full py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition cursor-pointer disabled:opacity-40 mt-1"
                          >
                            Check Selected Options
                          </button>
                        )}
                      </div>
                    )}

                    {/* Solution Drawer (Strictly locked until user submits an answer) */}
                    {hasSolution && (
                      <div className="pt-1">
                        {!st.checked ? (
                          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200/80 text-[11px] font-semibold text-slate-500">
                            <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>Submit your answer to unlock step-by-step solution</span>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => toggleSolution(q._instanceKey)}
                              className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-800 transition cursor-pointer"
                            >
                              <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                              <span>{st.showSolution ? 'Hide Solution' : 'Show Step-by-Step Solution'}</span>
                            </button>

                            {st.showSolution && (
                              <div className="mt-2.5 p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200/80 text-xs sm:text-sm text-slate-800 space-y-2 leading-relaxed select-text">
                                {q.solutionImageUrl && (
                                  <div className="max-w-sm">
                                    <QuestionImage src={q.solutionImageUrl} alt="Solution diagram" />
                                  </div>
                                )}
                                <RichContent content={q.solution || q.explanation || ''} />
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Card Footer */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="truncate">{q.topic.name}</span>
                    {st.checked && (
                      <button
                        type="button"
                        onClick={() => scrollToSlide(idx + 1)}
                        className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <span>Next Question</span>
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Bottom Swipe / Keyboard Hint */}
                <div className="pt-2.5 flex items-center justify-center gap-4 text-[11px] text-slate-400 font-semibold shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => scrollToSlide(idx - 1)}
                    className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                    title="Previous (↑)"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                  <span className="flex items-center gap-1.5">
                    {loadingMore && idx >= questions.length - 2 ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                        <span>Loading next batch...</span>
                      </>
                    ) : (
                      <span>Swipe up or press ↓ for next</span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => scrollToSlide(idx + 1)}
                    className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
                    title="Next (↓)"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
