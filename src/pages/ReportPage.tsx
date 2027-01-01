// ============================================================
// Report Card & Solution Review Page
// ============================================================
import { lazy, Suspense, useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import {
  Trophy,
  Target,
  CheckCircle,
  XCircle,
  MinusCircle,
  TrendingUp,
  Clock,
  Printer,
  RotateCcw,
  PlusCircle,
  ChevronDown,
  ChevronUp,
  Database,
  Wrench,
  Award,
  Bookmark,
  AlertTriangle,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { hasExamPassAccess } from '../utils/passAccess';
import BadgeUnlockCelebrationModal from '../components/BadgeUnlockCelebrationModal';
import { ActionButtonLoadingContent } from '../components/ActionWaveLoader';
import { GoogleLogin } from '@react-oauth/google';
import { formatDurationHuman } from '../utils/scoring';
import type {
  TestResults,
  QuestionResult,
  Question,
  SavedReportCard,
  AnswerSheetSubmissionSummary,
  BookmarkItem,
  BadgeStatus,
} from '../types';
import {
  toggleBookmarkApi,
  fetchBookmarksApi,
  computeQuestionHash,
  doesBookmarkMatchQuestion,
  getLocalBookmarks,
  initAnswerSheetApi,
  acknowledgeBadgesApi,
} from '../utils/api';
import RichContent from '../components/RichContent';
import { QuestionImage } from '../components/ImageLightbox';
import Navbar from '../components/Navbar';
import AnswerSheetUploader from '../components/AnswerSheetUploader';
import RankPredictorCard from '../components/RankPredictorCard';
import ResultDramaBanner from '../components/ResultDramaBanner';
import { computeFallbackRankPrediction } from '../utils/rankPredictor';
import { useLivePlanCatalog } from '../utils/useLivePlans';
const CheckedSheetViewerModal = lazy(() => import('../components/CheckedSheetViewerModal'));
import { exitDocumentFullscreen } from '../utils/fullscreen';

type FilterTab = 'all' | 'correct' | 'incorrect' | 'unattempted';

export default function ReportPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const navState = (location.state as {
    results?: TestResults;
    savedReportCard?: SavedReportCard | null;
    portalMode?: 'COMPETITIVE' | 'ACADEMICS';
  } | null) || {};
  const results = navState.results;
  const savedReportCard = navState.savedReportCard;
  const isAcademics =
    navState.portalMode === 'ACADEMICS' ||
    results?.examCategory === 'OTHER' ||
    results?.testData?.examCategory === 'OTHER';
  const resolvedPortal: 'COMPETITIVE' | 'ACADEMICS' = isAcademics ? 'ACADEMICS' : 'COMPETITIVE';

  const { user, login, stagePendingResults } = useAuth();
  const { planMap } = useLivePlanCatalog();
  const class10LivePrice = planMap['class-10-pass']?.price ?? 149;
  const class12LivePrice = planMap['class-12-pcm-pass']?.price ?? 199;
  const gateLivePrice = planMap['gate-complete-pass']?.price ?? 299;
  const allAccessLivePrice = planMap['complete-pro-pass']?.price ?? 499;
  const isTeacherOrAdmin = user?.role === 'TEACHER' || user?.role === 'ADMIN' || ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user?.email?.toLowerCase() || '');
  const [saveStatus, setSaveStatus] = useState<'saving' | 'saved' | 'idle'>('idle');
  const [answerSheetSub, setAnswerSheetSub] = useState<AnswerSheetSubmissionSummary | null>(
    () => savedReportCard?.answerSheetSubmission || null
  );
  const [sheetServerNow, setSheetServerNow] = useState<string | undefined>(savedReportCard?.serverNow);
  const [viewingCheckedSheet, setViewingCheckedSheet] = useState(false);

  useEffect(() => {
    if (
      !isTeacherOrAdmin &&
      user &&
      results?.testData?.requiresAnswerSheet &&
      savedReportCard?.id &&
      !savedReportCard.id.startsWith('local_rc_') &&
      !answerSheetSub
    ) {
      initAnswerSheetApi(savedReportCard.id)
        .then((res) => {
          setAnswerSheetSub(res.submission);
          setSheetServerNow(res.serverNow);
        })
        .catch(() => {});
    }
  }, [isTeacherOrAdmin, user, results?.testData?.requiresAnswerSheet, savedReportCard?.id, answerSheetSub]);

  const [activeFilter, setActiveFilter] = useState<FilterTab>('all');
  const [expandedQuestions, setExpandedQuestions] = useState<Set<number>>(new Set());
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() => getLocalBookmarks());
  const [celebratingBadges, setCelebratingBadges] = useState<BadgeStatus[]>([]);

  useEffect(() => {
    const delta = savedReportCard?.gamificationDelta;
    const pending = delta?.uncelebratedBadges?.length
      ? delta.uncelebratedBadges
      : delta?.newlyUnlockedBadges || [];
    if (pending.length > 0) {
      setCelebratingBadges(pending);
    }
  }, [savedReportCard]);
  const [navLoadingAction, setNavLoadingAction] = useState<
    'banner-reports' | 'retake' | 'reports' | 'qbank' | 'builder' | 'upload-another' | null
  >(null);

  const navigateWithLoader = (
    action: 'banner-reports' | 'retake' | 'reports' | 'qbank' | 'builder' | 'upload-another',
    to: string,
    state?: any
  ) => {
    setNavLoadingAction(action);
    window.setTimeout(() => {
      navigate(to, state ? { state } : undefined);
    }, 60);
  };

  // Ensure normal window mode when arriving on the report screen
  useEffect(() => {
    void exitDocumentFullscreen();
  }, []);

  // Load existing bookmarks
  useEffect(() => {
    fetchBookmarksApi()
      .then((items) => {
        setBookmarks(items);
      })
      .catch(() => {});
  }, []);

  const handleToggleBookmark = async (q: Question) => {
    const qHash = computeQuestionHash(q);
    const wasMatched = bookmarks.some((b) => doesBookmarkMatchQuestion(b, q));
    const snapshotBefore = bookmarks;
    if (wasMatched) {
      setBookmarks((prev) => prev.filter((b) => !doesBookmarkMatchQuestion(b, q)));
    } else {
      const optimisticItem: BookmarkItem = {
        id: `bm_opt_${Date.now()}`,
        userId: user?.id || 'student',
        questionHash: qHash,
        questionSnapshotJson: q,
        subject: q.subject || 'General / Unassigned',
        topic: q.topic || 'General',
        note: '',
        createdAt: new Date().toISOString(),
      };
      setBookmarks((prev) => [optimisticItem, ...prev]);
    }
    try {
      const res = await toggleBookmarkApi(q);
      if (res.bookmarked && res.item) {
        setBookmarks((prev) => [res.item!, ...prev.filter((b) => !doesBookmarkMatchQuestion(b, q))]);
      } else if (!res.bookmarked) {
        setBookmarks((prev) => prev.filter((b) => !doesBookmarkMatchQuestion(b, q)));
      }
    } catch {
      setBookmarks(snapshotBefore);
    }
  };

  const stagedReportRef = useRef<TestResults | null>(null);
  // Check save status from initial submission
  useEffect(() => {
    if (results) {
      setSaveStatus('saved');
      if (!user && stagedReportRef.current !== results) {
        stagedReportRef.current = results;
        stagePendingResults(results);
      }
    }
  }, [user, results, stagePendingResults]);

  // ---- No results guard ----
  if (!results) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <Navbar />
        <div className="flex-1 flex items-center justify-center p-4">
          <div className="text-center space-y-4">
            <Trophy className="w-16 h-16 text-slate-300 mx-auto" />
            <h2 className="text-2xl font-semibold text-slate-700">No test results found</h2>
            <p className="text-slate-500">
              It looks like you haven't taken a test yet or the results have expired.
            </p>
            <Link
              to="/"
              className="inline-block mt-4 px-6 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium"
            >
              Go to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ---- Helpers ----
  const toggleQuestion = (id: number) => {
    setExpandedQuestions((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filteredQuestions: QuestionResult[] = results.questionResults.filter((qr) => {
    if (activeFilter === 'correct') return qr.isCorrect;
    if (activeFilter === 'incorrect') return qr.isAttempted && !qr.isCorrect;
    if (activeFilter === 'unattempted') return !qr.isAttempted;
    return true;
  });

  const counts = {
    all: results.questionResults.length,
    correct: results.totalCorrect,
    incorrect: results.totalIncorrect,
    unattempted: results.totalUnattempted,
  };

  // ---- Score badge color ----
  const percentColor =
    results.percentage >= 60
      ? 'text-green-600'
      : results.percentage >= 33
        ? 'text-yellow-600'
        : 'text-red-600';

  // ---- Breakdown rows ----
  const breakdownRows = [
    ...Object.entries(results.byType).map(([label, data]) => ({ category: 'Question Type', label, ...data })),
    ...Object.entries(results.byMarks).map(([label, data]) => ({ category: 'Mark Value', label, ...data })),
    ...(results.bySubject
      ? Object.entries(results.bySubject).map(([label, data]) => ({ category: 'Subject', label, ...data }))
      : []),
  ];

  // ─── Time Analysis Metrics ───
  let timeCorrect = 0, countCorrect = 0;
  let timeIncorrect = 0, countIncorrect = 0;
  let timeUnattempted = 0, countUnattempted = 0;

  results.questionResults.forEach((qr) => {
    const t = qr.timeSpentSeconds || 0;
    if (qr.isAttempted && qr.isCorrect) {
      timeCorrect += t;
      countCorrect += 1;
    } else if (qr.isAttempted && !qr.isCorrect) {
      timeIncorrect += t;
      countIncorrect += 1;
    } else {
      timeUnattempted += t;
      countUnattempted += 1;
    }
  });

  const avgTimeCorrect = countCorrect > 0 ? Math.round(timeCorrect / countCorrect) : 0;
  const avgTimeIncorrect = countIncorrect > 0 ? Math.round(timeIncorrect / countIncorrect) : 0;
  const avgTimeUnattempted = countUnattempted > 0 ? Math.round(timeUnattempted / countUnattempted) : 0;

  const timeSinkQuestions = results.questionResults
    .filter((qr) => (!qr.isCorrect || !qr.isAttempted) && (qr.timeSpentSeconds || 0) >= 90)
    .sort((a, b) => (b.timeSpentSeconds || 0) - (a.timeSpentSeconds || 0))
    .slice(0, 4);

  // ================================================================
  // Render
  // ================================================================
  return (
    <div className="min-h-screen bg-slate-50 print:bg-white flex flex-col w-full max-w-full overflow-x-clip">
      <div className="print:hidden">
        <Navbar />
      </div>
      {/* ---- Header ---- */}
      <header className="bg-gradient-to-r from-indigo-800 via-indigo-700 to-blue-700 text-white py-6 sm:py-8 px-3 sm:px-4 print:py-4 print:bg-white print:text-slate-900 border-b print:border-slate-300 w-full max-w-full overflow-hidden min-w-0">
        <div className="max-w-6xl mx-auto text-center space-y-2 sm:space-y-3 w-full min-w-0">
          {/* Official Abhiyantra Brand Logo */}
          <div className="flex items-center justify-center gap-2.5 sm:gap-3 min-w-0">
            <img
              src="/logo.avif"
              onError={(e) => {
                const target = e.currentTarget;
                if (!target.src.endsWith('/favicon.svg')) {
                  target.src = '/favicon.svg';
                }
              }}
              alt="Abhiyantra Logo"
              decoding="async"
              className="w-10 h-10 sm:w-12 sm:h-12 object-contain rounded-xl bg-white/10 print:bg-slate-100 p-1.5 shadow-md border border-white/20 print:border-slate-300 shrink-0"
            />
            <div className="text-left min-w-0 flex-1 sm:flex-initial">
              <span className="text-[10px] sm:text-xs uppercase font-extrabold tracking-wider text-indigo-200 print:text-indigo-700 block truncate">
                abhiyantra educational institute
              </span>
              <h1 className="text-base sm:text-2xl md:text-3xl font-bold tracking-tight text-white print:text-slate-900 break-words line-clamp-2 sm:line-clamp-none">
                {results.examCategory === 'JEE_MAINS'
                  ? 'JEE Mains Examination Report Card'
                  : results.examCategory === 'IIT_JAM'
                  ? 'IIT JAM Examination Report Card'
                  : results.examCategory === 'OTHER'
                  ? 'Examination Report Card'
                  : 'GATE Examination Report Card'}
              </h1>
            </div>
          </div>
          <p className="text-indigo-100 print:text-slate-600 text-xs sm:text-base font-medium break-words px-2">{results.testData.title}</p>
          {(results.testData.subject || results.testData.topic) && (
            <p className="text-indigo-200 print:text-slate-500 text-[11px] sm:text-xs font-semibold truncate px-2">
              {[results.testData.subject, results.testData.topic].filter(Boolean).join(' • ')}
            </p>
          )}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-3 sm:px-4 py-6 sm:py-8 space-y-6 sm:space-y-10 w-full max-w-full overflow-x-clip min-w-0">
        {/* ================================================================
            Timed Answer Sheet Upload Panel (Live Camera & Phone PDF Upload)
            ================================================================ */}
        {!isTeacherOrAdmin && user && answerSheetSub && (
          <div className="print:hidden">
            <AnswerSheetUploader
              submissionId={answerSheetSub.id}
              testTitle={results.testData.title}
              initialDeadlineAt={answerSheetSub.uploadDeadlineAt}
              initialServerNow={sheetServerNow}
              initialStatus={answerSheetSub.status}
              initialQuestions={(results.testData.questions || []).map((q, idx) => ({
                questionNumber: idx + 1,
                questionId: q.id ?? idx + 1,
                type: String(q.type || 'DESCRIPTIVE').toUpperCase(),
                marks: Number(q.marks) || 1,
                section: q.section,
                subject: q.subject,
                topic: q.topic,
                questionText: q.question || (q as any).questionText || '',
              }))}
              allowQrHandoff={true}
              onFinalized={(updated) => setAnswerSheetSub(updated)}
            />
            {answerSheetSub.checkedFile && (
              <div className="mt-3 p-4 rounded-2xl bg-indigo-50 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs sm:text-sm font-extrabold text-indigo-950">
                    Checked Answer Sheet Available ({answerSheetSub.checkedFile.fileName})
                  </p>
                  {answerSheetSub.teacherRemarks && (
                    <p className="text-xs text-indigo-800 mt-0.5">{answerSheetSub.teacherRemarks}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setViewingCheckedSheet(true)}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black transition cursor-pointer shrink-0"
                >
                  View Checked Sheet
                </button>
              </div>
            )}
            {viewingCheckedSheet && (
              <Suspense fallback={null}>
                <CheckedSheetViewerModal
                  isOpen={viewingCheckedSheet}
                  onClose={() => setViewingCheckedSheet(false)}
                  submissionId={answerSheetSub.id}
                  testTitle={results.testData.title}
                  checkedFile={answerSheetSub.checkedFile}
                  teacherScore={answerSheetSub.teacherScore}
                  maxMarks={results.maxMarks}
                  teacherRemarks={answerSheetSub.teacherRemarks}
                />
              </Suspense>
            )}
          </div>
        )}

        {/* ================================================================
            Security Strike Auto-Submit Termination Banner
            ================================================================ */}
        {(results as any)?.autoSubmittedReason === 'SECURITY_STRIKE_LIMIT_EXCEEDED' && (
          <div className="bg-red-50 border-l-4 border-red-500 rounded-r-2xl p-4 sm:p-5 shadow-xs flex items-start gap-3.5 print:border-red-600">
            <div className="w-10 h-10 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-6 h-6 text-red-600 animate-pulse" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm sm:text-base font-bold text-red-900 flex items-center gap-2">
                <span>Exam Terminated Early &amp; Auto-Submitted</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-red-200 text-red-800">
                  2 Strikes Exceeded
                </span>
              </h3>
              <p className="text-xs text-red-700 leading-relaxed">
                This examination was automatically submitted by the proctoring engine because repeated application switching or minimizing the exam window was detected (Strike 2/2). Questions answered up to the moment of termination have been evaluated above.
              </p>
            </div>
          </div>
        )}

        {/* ================================================================
            0. Cloud Sync & Google Auth Callout Banner
            ================================================================ */}
        {user ? (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 sm:p-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4 shadow-xs print:hidden w-full max-w-full min-w-0 overflow-hidden">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <CheckCircle className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm font-bold text-emerald-950 truncate">
                  {saveStatus === 'saving' ? 'Saving report card to your account...' : '✓ Saved to your Report Cards'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={navLoadingAction !== null}
              onClick={() => navigateWithLoader('banner-reports', isAcademics ? '/academics/report-cards' : '/report-cards')}
              className={`relative overflow-hidden px-3.5 sm:px-4 py-2 text-white rounded-xl text-xs font-bold transition shadow-xs w-full sm:w-auto text-center shrink-0 flex items-center justify-center gap-2 cursor-pointer ${
                navLoadingAction === 'banner-reports'
                  ? 'bg-slate-900 cursor-wait scale-[0.98]'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              {navLoadingAction === 'banner-reports' ? (
                <ActionButtonLoadingContent tone="emerald" label="Loading Report Cards..." size="xs" />
              ) : (
                <span>View in All Report Cards →</span>
              )}
            </button>
          </div>
        ) : (
          <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-2xl p-3 sm:p-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4 shadow-xs print:hidden w-full max-w-full min-w-0 overflow-hidden">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <Award className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm font-bold text-amber-950 truncate">
                  Sign in with Google to save this report card
                </p>
                <p className="text-[10px] sm:text-xs text-amber-800 break-words line-clamp-1 sm:line-clamp-none">
                  Signing in automatically preserves this attempt and unlocks your permanent history.
                </p>
              </div>
            </div>
            <div className="shrink-0 flex justify-center sm:justify-end w-full sm:w-auto">
              <GoogleLogin
                onSuccess={(res) => {
                  if (res.credential) login(res.credential);
                }}
                onError={() => console.error('Google Sign In failed')}
                shape="pill"
                size="medium"
                text="signin_with"
              />
            </div>
          </div>
        )}

        {/* One-Click Upgrade CTA for Free-Tier Users */}
        {(!user || !user.isSubscribed || !hasExamPassAccess(user, results.testData?.examCategory)) && (
          <div className="bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 rounded-2xl p-4 sm:p-5 text-white flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shadow-md print:hidden">
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs sm:text-sm font-black tracking-tight">
                Unlock Full Test Series, Mistake Notebook &amp; All-Access Pass
              </p>
              <p className="text-[11px] sm:text-xs text-indigo-100 font-medium">
                Packs starting at ₹{class10LivePrice} (Class 10), ₹{class12LivePrice} (Class 12 PCM), ₹{gateLivePrice} (GATE / JEE) or ₹{allAccessLivePrice} All-Access.
              </p>
            </div>
            <Link
              to="/store"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 text-xs font-black transition shrink-0 shadow-xs"
            >
              <span>Upgrade in Store</span>
              <TrendingUp className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* ================================================================
            0.5 Instant Result Drama & Exam-Specific Rank Predictor
            ================================================================ */}
        {(() => {
          const pred =
            savedReportCard?.rankPrediction ||
            (results
              ? computeFallbackRankPrediction({
                  examCategory: results.testData.examCategory || results.examCategory || user?.targetExam,
                  gatePaper: (results.testData as any).gatePaper || savedReportCard?.gatePaper || user?.gateSubject,
                  category: (results.testData as any).category,
                  totalQuestions: results.questionResults.length,
                  maxMarks: results.maxMarks,
                  score: results.totalScore,
                  accuracy: results.accuracy,
                  correctCount: results.totalCorrect,
                  incorrectCount: results.totalIncorrect,
                  unattemptedCount: results.totalUnattempted,
                  positiveMarks: results.positiveMarks,
                  negativeMarks: results.negativeMarks,
                })
              : null);

          const mistakeQuestions = results
            ? results.questionResults
                .filter((qr) => qr.isAttempted && !qr.isCorrect)
                .map((qr, i) => ({ ...qr.question, id: i + 1 }))
            : [];

          const handleRetryMistakes = () => {
            if (!results || mistakeQuestions.length === 0) return;
            const retryTest = {
              ...results.testData,
              id: undefined,
              title: `Mistakes Retry — ${results.testData.title}`,
              totalQuestions: mistakeQuestions.length,
              totalMarks: mistakeQuestions.reduce((acc, q) => acc + (Number(q.marks) || 1), 0),
              duration: Math.max(10, mistakeQuestions.length * 2),
              questions: mistakeQuestions,
            };
            navigate('/test', {
              state: {
                testData: retryTest,
                mode: 'PRACTICE',
                examCategory: results.examCategory || results.testData.examCategory,
              },
            });
          };

          return (
            <div className="space-y-4">
              {results && (
                <ResultDramaBanner
                  studentName={user?.name || 'Student'}
                  testTitle={results.testData.title}
                  examLabel={
                    results.examCategory === 'JEE_MAINS'
                      ? 'JEE Mains'
                      : results.examCategory === 'IIT_JAM'
                      ? 'IIT JAM'
                      : results.examCategory === 'OTHER'
                      ? 'Board Exam'
                      : 'GATE'
                  }
                  totalScore={results.totalScore}
                  maxMarks={results.maxMarks}
                  accuracy={results.accuracy}
                  totalIncorrect={mistakeQuestions.length}
                  rankPrediction={pred}
                  gamificationDelta={savedReportCard?.gamificationDelta}
                  onRetryMistakes={mistakeQuestions.length > 0 ? handleRetryMistakes : undefined}
                  onNextTest={() => navigate(isAcademics ? '/academics/test-series' : '/test-series')}
                  nextTestLabel={isAcademics ? 'Next Test' : 'Browse Next Test'}
                />
              )}
              {pred && <RankPredictorCard prediction={pred} />}
            </div>
          );
        })()}

        {/* ================================================================
            1. Score Summary Cards
            ================================================================ */}
        <section className="w-full max-w-full min-w-0 overflow-hidden">
          <h2 className="text-lg sm:text-xl font-semibold text-slate-800 mb-3 sm:mb-4 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-indigo-600 shrink-0" />
            Score Summary
          </h2>

          <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4 min-w-0">
            {/* Total Score */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-5 col-span-2 lg:col-span-1 flex flex-col items-center justify-center min-w-0">
              <Trophy className="w-8 h-8 sm:w-10 sm:h-10 text-indigo-500 mb-1.5 sm:mb-2" />
              <p className="text-xs sm:text-sm text-slate-500 font-medium">Total Score</p>
              <p className="text-3xl sm:text-4xl font-bold text-indigo-700">
                {results.totalScore} <span className="text-lg sm:text-xl text-slate-400">/ {results.maxMarks}</span>
              </p>
            </div>

            {/* Percentage */}
            <SummaryCard
              icon={<Target className="w-6 h-6 text-indigo-500" />}
              label="Percentage"
              value={`${results.percentage.toFixed(2)}%`}
              valueClass={percentColor}
            />

            {/* Accuracy */}
            <SummaryCard
              icon={<Target className="w-6 h-6 text-blue-500" />}
              label="Accuracy"
              value={`${results.accuracy.toFixed(2)}%`}
              valueClass="text-blue-600"
            />

            {/* Correct */}
            <SummaryCard
              icon={<CheckCircle className="w-6 h-6 text-green-500" />}
              label="Correct"
              value={String(results.totalCorrect)}
              valueClass="text-green-600"
            />

            {/* Incorrect */}
            <SummaryCard
              icon={<XCircle className="w-6 h-6 text-red-500" />}
              label="Incorrect"
              value={String(results.totalIncorrect)}
              valueClass="text-red-600"
            />

            {/* Unattempted */}
            <SummaryCard
              icon={<MinusCircle className="w-6 h-6 text-slate-400" />}
              label="Unattempted"
              value={String(results.totalUnattempted)}
              valueClass="text-slate-500"
            />

            {/* Positive Marks */}
            <SummaryCard
              icon={<PlusCircle className="w-6 h-6 text-green-500" />}
              label="Positive Marks"
              value={`+${results.positiveMarks}`}
              valueClass="text-green-600"
            />

            {/* Negative Marks */}
            <SummaryCard
              icon={<MinusCircle className="w-6 h-6 text-red-500" />}
              label="Negative Marks"
              value={String(results.negativeMarks)}
              valueClass="text-red-600"
            />

            {/* Time Taken */}
            <SummaryCard
              icon={<Clock className="w-6 h-6 text-blue-500" />}
              label="Time Taken"
              value={formatDurationHuman(results.timeTaken)}
              valueClass="text-blue-600"
            />
          </div>
        </section>

        {/* ================================================================
            Time Analysis & Time-Sink Alerts
            ================================================================ */}
        <section className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 space-y-4 sm:space-y-6 w-full max-w-full min-w-0 overflow-hidden">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-base sm:text-lg font-bold text-slate-800 flex items-center gap-2">
              <Clock className="w-5 h-5 text-blue-600 shrink-0" />
              Per-Question Time Insights
            </h2>
            <span className="text-xs text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full font-medium">
              {results.examCategory === 'JEE_MAINS'
                ? 'JEE Benchmark: ~2.4 min / question'
                : results.examCategory === 'OTHER'
                ? 'Pacing Benchmark'
                : 'GATE Benchmark: ~2.7 min / question'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-100">
              <p className="text-xs font-semibold text-emerald-800 uppercase tracking-wide">Avg Time on Correct</p>
              <p className="text-2xl font-bold text-emerald-700 mt-1">
                {Math.floor(avgTimeCorrect / 60)}m {avgTimeCorrect % 60}s
              </p>
              <p className="text-[11px] text-emerald-600 mt-1">Across {countCorrect} correct questions</p>
            </div>

            <div className="p-4 rounded-xl bg-red-50 border border-red-100">
              <p className="text-xs font-semibold text-red-800 uppercase tracking-wide">Avg Time on Incorrect</p>
              <p className="text-2xl font-bold text-red-700 mt-1">
                {Math.floor(avgTimeIncorrect / 60)}m {avgTimeIncorrect % 60}s
              </p>
              <p className="text-[11px] text-red-600 mt-1">Across {countIncorrect} incorrect attempts</p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">Avg Time on Unattempted</p>
              <p className="text-2xl font-bold text-slate-700 mt-1">
                {Math.floor(avgTimeUnattempted / 60)}m {avgTimeUnattempted % 60}s
              </p>
              <p className="text-[11px] text-slate-500 mt-1">Across {countUnattempted} skipped questions</p>
            </div>
          </div>

          {/* Time-Sink Alert */}
          {timeSinkQuestions.length > 0 && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
              <div className="flex items-center gap-2 font-bold text-amber-900 text-sm mb-2">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                <span>Time-Sink Alert: High-Time Questions Without Marks</span>
              </div>
              <p className="text-xs text-amber-800 mb-3 leading-relaxed">
                You spent 1.5+ minutes on these questions but missed positive marks. In actual {results.examCategory === 'JEE_MAINS' ? 'JEE Mains' : results.examCategory === 'OTHER' ? 'examination' : 'GATE'} papers, recognizing stuck questions early and skipping them frees up crucial minutes for easy scoring opportunities.
              </p>
              <div className="flex flex-wrap gap-2">
                {timeSinkQuestions.map((ts) => (
                  <div
                    key={ts.questionId}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-slate-800 shadow-xs"
                  >
                    <span>Q{ts.questionId}</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-100 text-amber-800 font-bold">
                      ⏱ {Math.floor((ts.timeSpentSeconds || 0) / 60)}m {(ts.timeSpentSeconds || 0) % 60}s
                    </span>
                    <span className={`text-[10px] font-bold ${ts.isAttempted ? 'text-red-600' : 'text-slate-500'}`}>
                      {ts.isAttempted ? 'Wrong' : 'Skipped'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* ================================================================
            2. Performance Breakdown Table
            ================================================================ */}
        <section className="w-full max-w-full min-w-0 overflow-hidden">
          <h2 className="text-lg sm:text-xl font-semibold text-slate-800 mb-3 sm:mb-4 flex items-center gap-2">
            <Target className="w-5 h-5 text-indigo-600" />
            Performance Breakdown
          </h2>

          <div className="overflow-x-auto w-full max-w-full bg-white rounded-xl shadow-sm border border-slate-200">
            <table className="w-full min-w-[440px] sm:min-w-[540px] text-xs sm:text-sm text-left">
              <thead>
                <tr className="bg-slate-100 text-slate-600 uppercase text-[10px] sm:text-xs tracking-wider">
                  <th className="px-2.5 sm:px-4 py-2.5 sm:py-3">Category</th>
                  <th className="px-2 sm:px-4 py-2.5 sm:py-3 text-center">Total</th>
                  <th className="px-2 sm:px-4 py-2.5 sm:py-3 text-center">Correct</th>
                  <th className="px-2 sm:px-4 py-2.5 sm:py-3 text-center">Incorrect</th>
                  <th className="px-2 sm:px-4 py-2.5 sm:py-3 text-center">Unattempted</th>
                  <th className="px-2 sm:px-4 py-2.5 sm:py-3 text-center">Marks Obtained</th>
                  <th className="px-2 sm:px-4 py-2.5 sm:py-3 text-center">Max Marks</th>
                </tr>
              </thead>
              <tbody>
                {breakdownRows.map((row, idx) => (
                  <tr
                    key={`${row.category}-${row.label}`}
                    className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}
                  >
                    <td className="px-2.5 sm:px-4 py-2 sm:py-3 font-medium text-slate-700">
                      <span>{row.label}</span>
                      <span className="ml-1 sm:ml-2 text-[10px] sm:text-xs text-slate-400 font-normal">({row.category})</span>
                    </td>
                    <td className="px-2 sm:px-4 py-2 sm:py-3 text-center text-slate-600">{row.total}</td>
                    <td className="px-2 sm:px-4 py-2 sm:py-3 text-center text-green-600 font-medium">{row.correct}</td>
                    <td className="px-2 sm:px-4 py-2 sm:py-3 text-center text-red-600 font-medium">{row.incorrect}</td>
                    <td className="px-2 sm:px-4 py-2 sm:py-3 text-center text-slate-400">{row.unattempted}</td>
                    <td className="px-2 sm:px-4 py-2 sm:py-3 text-center font-semibold text-slate-700">{row.marksObtained}</td>
                    <td className="px-2 sm:px-4 py-2 sm:py-3 text-center text-slate-500">{row.maxMarks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* ================================================================
            3. Question-by-Question Review
            ================================================================ */}
        <section className="w-full max-w-full min-w-0 overflow-hidden">
          <h2 className="text-lg sm:text-xl font-semibold text-slate-800 mb-3 sm:mb-4 flex items-center gap-2">
            <CheckCircle className="w-5 h-5 text-indigo-600 shrink-0" />
            Question-by-Question Review
          </h2>

          {/* Filter Tabs */}
          <div className="flex flex-wrap gap-1.5 sm:gap-2 mb-4 sm:mb-6">
            {([
              { key: 'all' as FilterTab, label: 'All', color: 'bg-indigo-100 text-indigo-700 border-indigo-300', active: 'bg-indigo-600 text-white' },
              { key: 'correct' as FilterTab, label: 'Correct', color: 'bg-green-100 text-green-700 border-green-300', active: 'bg-green-600 text-white' },
              { key: 'incorrect' as FilterTab, label: 'Incorrect', color: 'bg-red-100 text-red-700 border-red-300', active: 'bg-red-600 text-white' },
              { key: 'unattempted' as FilterTab, label: 'Unattempted', color: 'bg-slate-100 text-slate-600 border-slate-300', active: 'bg-slate-600 text-white' },
            ]).map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveFilter(tab.key)}
                className={`px-3 py-1.5 sm:px-4 sm:py-2 rounded-full text-xs sm:text-sm font-medium border transition-colors ${
                  activeFilter === tab.key ? tab.active : tab.color
                }`}
              >
                {tab.label} ({counts[tab.key]})
              </button>
            ))}
          </div>

          {/* Question Cards */}
          <div className="space-y-4">
            {filteredQuestions.length === 0 && (
              <p className="text-center text-slate-400 py-8">No questions in this category.</p>
            )}

            {filteredQuestions.map((qr) => {
              const isExpanded = expandedQuestions.has(qr.questionId);

              // Status badge
              let statusBadge: React.ReactNode;
              if (qr.isCorrect) {
                statusBadge = (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-green-100 text-green-700">
                    <CheckCircle className="w-3.5 h-3.5" /> Correct ✓
                  </span>
                );
              } else if (qr.isAttempted) {
                statusBadge = (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-700">
                    <XCircle className="w-3.5 h-3.5" /> Incorrect ✗
                  </span>
                );
              } else {
                statusBadge = (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-500">
                    <MinusCircle className="w-3.5 h-3.5" /> Unattempted
                  </span>
                );
              }

              // Type badge color
              const typeBadgeClass =
                qr.question.type === 'MCQ'
                  ? 'bg-blue-100 text-blue-700'
                  : qr.question.type === 'MSQ'
                    ? 'bg-purple-100 text-purple-700'
                    : 'bg-emerald-100 text-emerald-700';

              // Marks badge
              const marksBadgeClass =
                qr.marksAwarded > 0
                  ? 'bg-green-100 text-green-700'
                  : qr.marksAwarded < 0
                    ? 'bg-red-100 text-red-700'
                    : 'bg-slate-100 text-slate-500';

              return (
                <div
                  key={qr.questionId}
                  className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden w-full max-w-full min-w-0"
                >
                  {/* Collapsible header */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => toggleQuestion(qr.questionId)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleQuestion(qr.questionId);
                      }
                    }}
                    className="w-full flex items-center justify-between gap-2 sm:gap-3 px-3 sm:px-5 py-3.5 sm:py-4 hover:bg-slate-50 transition-colors text-left cursor-pointer select-none min-w-0"
                  >
                    <div className="flex items-center gap-1.5 sm:gap-2.5 flex-wrap min-w-0 flex-1">
                      <span className="font-semibold text-slate-700 text-sm sm:text-base">Q{qr.questionId}</span>
                      <span className={`px-2 py-0.5 rounded text-xs font-semibold ${typeBadgeClass}`}>
                        {qr.question.type}
                      </span>
                      {statusBadge}
                      <span className={`px-2 py-0.5 rounded text-xs font-semibold ${marksBadgeClass}`}>
                        {qr.marksAwarded > 0 ? '+' : ''}{qr.marksAwarded} marks
                      </span>
                      {qr.timeSpentSeconds !== undefined && qr.timeSpentSeconds > 0 && (
                        <span className="px-2 py-0.5 rounded text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {Math.floor(qr.timeSpentSeconds / 60)}m {qr.timeSpentSeconds % 60}s
                        </span>
                      )}
                      {qr.question.subject && (
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 max-w-full break-words">
                          {qr.question.subject}
                        </span>
                      )}
                      {qr.question.topic && (
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200 max-w-full break-words">
                          {qr.question.topic}
                        </span>
                      )}
                      {qr.question.difficulty && (
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-extrabold border uppercase ${
                            String(qr.question.difficulty).toUpperCase() === 'EASY'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : String(qr.question.difficulty).toUpperCase() === 'HARD'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {String(qr.question.difficulty).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleBookmark(qr.question);
                        }}
                        className={`p-1.5 rounded-lg border transition cursor-pointer ${
                          bookmarks.some((b) => doesBookmarkMatchQuestion(b, qr.question))
                            ? 'bg-amber-50 text-amber-600 border-amber-300'
                            : 'bg-slate-50 text-slate-400 hover:text-slate-600 border-slate-200'
                        }`}
                        title={bookmarks.some((b) => doesBookmarkMatchQuestion(b, qr.question)) ? 'Bookmarked' : 'Bookmark this question'}
                      >
                        <Bookmark
                          className="w-4 h-4"
                          fill={bookmarks.some((b) => doesBookmarkMatchQuestion(b, qr.question)) ? 'currentColor' : 'none'}
                        />
                      </button>
                      {isExpanded ? (
                        <ChevronUp className="w-5 h-5 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                  </div>

                  {/* Expanded content */}
                  {isExpanded && (
                    <div className="px-3 sm:px-5 pb-4 sm:pb-5 space-y-3.5 sm:space-y-4 border-t border-slate-100 pt-3.5 sm:pt-4 min-w-0 overflow-x-hidden">
                      {/* Question Visuals: Image */}
                      {qr.question.imageUrl && (
                        <div className="max-w-md w-full overflow-hidden">
                          <QuestionImage src={qr.question.imageUrl} alt={`Question ${qr.question.id} Diagram`} />
                        </div>
                      )}

                      {/* Question text with LaTeX Math & Code syntax highlighting */}
                      <div className="text-slate-800 leading-relaxed font-medium text-sm sm:text-base min-w-0 max-w-full overflow-x-clip break-words">
                        <RichContent content={qr.question.question} />
                      </div>

                      {/* Options list (for MCQ / MSQ) */}
                      {qr.question.options && (
                        <div className="space-y-2">
                          {qr.question.options.map((opt, idx) => {
                            const letter = String.fromCharCode(65 + idx);
                            // Determine if this option was selected by user
                            const isSelected = qr.userResponse.selectedOptions?.includes(idx) ?? false;
                            // Determine if this option is part of the correct answer
                            let isCorrectOption = false;
                            if (qr.question.type === 'MCQ') {
                              isCorrectOption = idx === (qr.question.answer as number);
                            } else if (qr.question.type === 'MSQ') {
                              isCorrectOption = Array.isArray(qr.question.answer)
                                ? (qr.question.answer as number[]).includes(idx)
                                : Number(qr.question.answer) === idx;
                            }

                            let optClass = 'bg-slate-50 text-slate-700 border-slate-200';
                            if (isCorrectOption) {
                              optClass = 'bg-emerald-50 text-emerald-900 border-emerald-300 font-medium';
                            }
                            if (isSelected && !qr.isCorrect) {
                              optClass = isCorrectOption
                                ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                                : 'bg-red-50 text-red-900 border-red-300 font-medium';
                            }
                            if (isSelected && qr.isCorrect) {
                              optClass = 'bg-emerald-50 text-emerald-900 border-emerald-300 font-medium';
                            }

                            return (
                              <div
                                key={idx}
                                className={`flex items-start gap-2 sm:gap-2.5 px-2.5 sm:px-3.5 py-2 sm:py-2.5 rounded-xl border min-w-0 max-w-full overflow-hidden ${optClass}`}
                              >
                                <span className="font-bold shrink-0">{letter})</span>
                                <div className="flex-1 min-w-0 overflow-x-clip break-words">
                                  <RichContent content={opt} />
                                </div>
                                {isCorrectOption && (
                                  <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 ml-auto mt-0.5" />
                                )}
                                {isSelected && !isCorrectOption && (
                                  <XCircle className="w-4 h-4 text-red-500 shrink-0 ml-auto mt-0.5" />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* NAT answer display */}
                      {qr.question.type === 'NAT' && (
                        <div className="space-y-2">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-slate-500">Your Answer:</span>
                            <span
                              className={`font-semibold ${
                                qr.isCorrect ? 'text-green-600' : qr.isAttempted ? 'text-red-600' : 'text-slate-400'
                              }`}
                            >
                              {qr.userAnswer}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-slate-500">Correct Answer:</span>
                            <span className="font-semibold text-green-600">{qr.correctAnswer}</span>
                          </div>
                        </div>
                      )}

                      {/* For MCQ/MSQ — user and correct answer summary (non-option view) */}
                      {qr.question.type !== 'NAT' && (
                        <div className="space-y-1 text-sm">
                          <p>
                            <span className="font-medium text-slate-500">Your Answer: </span>
                            <span
                              className={`font-semibold ${
                                qr.isCorrect ? 'text-green-600' : qr.isAttempted ? 'text-red-600' : 'text-slate-400'
                              }`}
                            >
                              {qr.userAnswer}
                            </span>
                          </p>
                          <p>
                            <span className="font-medium text-slate-500">Correct Answer: </span>
                            <span className="font-semibold text-green-600">{qr.correctAnswer}</span>
                          </p>
                        </div>
                      )}

                      {/* Solution / Explanation */}
                      {(qr.question.solution || qr.question.explanation || (qr.question as any).detailedSolution) && (
                        <div className="bg-indigo-50/70 border border-indigo-200/80 rounded-xl p-3.5 sm:p-4.5 space-y-2.5 min-w-0 max-w-full overflow-hidden">
                          <p className="text-xs font-bold uppercase tracking-wider text-indigo-700">Official Solution &amp; Explanation</p>
                          {qr.question.solutionImageUrl && (
                            <div className="max-w-md w-full overflow-hidden">
                              <QuestionImage src={qr.question.solutionImageUrl} alt="Solution Diagram" />
                            </div>
                          )}
                          <div className="text-xs sm:text-sm text-slate-800 leading-relaxed min-w-0 max-w-full overflow-x-clip break-words">
                            <RichContent content={qr.question.solution || qr.question.explanation || (qr.question as any).detailedSolution || ''} />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* ================================================================
            4. Action Buttons
            ================================================================ */}
        <section className="flex flex-col sm:flex-row flex-wrap gap-2.5 sm:gap-4 justify-center pt-4 pb-8 print:hidden">
          <button
            disabled={navLoadingAction !== null}
            onClick={() =>
              navigateWithLoader('retake', '/test', {
                testData: results.testData,
                mode: results.mode,
                portalMode: resolvedPortal,
              })
            }
            className={`relative overflow-hidden w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 sm:px-6 py-2.5 sm:py-3 text-white rounded-xl transition-all font-semibold shadow-xs text-xs sm:text-sm cursor-pointer ${
              navLoadingAction === 'retake'
                ? 'bg-slate-900 cursor-wait scale-[0.98]'
                : 'bg-indigo-600 hover:bg-indigo-700'
            }`}
          >
            {navLoadingAction === 'retake' ? (
              <ActionButtonLoadingContent tone="indigo" label="Opening Test..." size="xs" />
            ) : (
              <>
                <RotateCcw className="w-4 h-4 sm:w-5 sm:h-5" />
                <span>Retake Test</span>
              </>
            )}
          </button>

          <button
            onClick={() => window.print()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 sm:px-6 py-2.5 sm:py-3 bg-white text-slate-700 border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors font-medium shadow-xs text-xs sm:text-sm cursor-pointer"
          >
            <Printer className="w-4 h-4 sm:w-5 sm:h-5" />
            Print Report Card
          </button>

          <button
            disabled={navLoadingAction !== null}
            onClick={() => navigateWithLoader('reports', isAcademics ? '/academics/report-cards' : '/report-cards')}
            className={`relative overflow-hidden w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 sm:px-6 py-2.5 sm:py-3 rounded-xl transition-all font-semibold shadow-xs text-xs sm:text-sm cursor-pointer ${
              navLoadingAction === 'reports'
                ? 'bg-slate-900 text-white border border-slate-900 cursor-wait scale-[0.98]'
                : 'bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100'
            }`}
          >
            {navLoadingAction === 'reports' ? (
              <ActionButtonLoadingContent tone="indigo" label="Opening Reports..." size="xs" />
            ) : (
              <>
                <Award className="w-4 h-4 sm:w-5 sm:h-5" />
                <span>My Report Cards</span>
              </>
            )}
          </button>

          {!isAcademics && isTeacherOrAdmin && (
            <>
              <button
                disabled={navLoadingAction !== null}
                onClick={() => navigateWithLoader('qbank', '/question-bank')}
                className={`relative overflow-hidden w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 sm:px-6 py-2.5 sm:py-3 border rounded-xl transition-all font-medium shadow-xs text-xs sm:text-sm cursor-pointer ${
                  navLoadingAction === 'qbank'
                    ? 'bg-slate-900 text-white border-slate-900 cursor-wait'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {navLoadingAction === 'qbank' ? (
                  <ActionButtonLoadingContent tone="indigo" label="Opening..." size="xs" />
                ) : (
                  <>
                    <Database className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-600" />
                    <span>Question Bank</span>
                  </>
                )}
              </button>

              <button
                disabled={navLoadingAction !== null}
                onClick={() => navigateWithLoader('builder', '/custom-builder')}
                className={`relative overflow-hidden w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 sm:px-6 py-2.5 sm:py-3 border rounded-xl transition-all font-medium shadow-xs text-xs sm:text-sm cursor-pointer ${
                  navLoadingAction === 'builder'
                    ? 'bg-slate-900 text-white border-slate-900 cursor-wait'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {navLoadingAction === 'builder' ? (
                  <ActionButtonLoadingContent tone="indigo" label="Opening..." size="xs" />
                ) : (
                  <>
                    <Wrench className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-600" />
                    <span>Custom Test Builder</span>
                  </>
                )}
              </button>

              <button
                disabled={navLoadingAction !== null}
                onClick={() => navigateWithLoader('upload-another', isAcademics ? '/academics/my-tests' : '/my-personal-tests')}
                className={`relative overflow-hidden w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 sm:px-6 py-2.5 sm:py-3 border rounded-xl transition-all font-medium shadow-xs text-xs sm:text-sm cursor-pointer ${
                  navLoadingAction === 'upload-another'
                    ? 'bg-slate-900 text-white border-slate-900 cursor-wait'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {navLoadingAction === 'upload-another' ? (
                  <ActionButtonLoadingContent tone="indigo" label="Opening..." size="xs" />
                ) : (
                  <>
                    <PlusCircle className="w-4 h-4 sm:w-5 sm:h-5" />
                    <span>Upload Another Test</span>
                  </>
                )}
              </button>
            </>
          )}
        </section>
      </main>
      {celebratingBadges.length > 0 && (
        <BadgeUnlockCelebrationModal
          badges={celebratingBadges}
          onClose={(keys) => {
            setCelebratingBadges([]);
            void acknowledgeBadgesApi(keys);
          }}
          onViewAll={(keys) => {
            setCelebratingBadges([]);
            void acknowledgeBadgesApi(keys);
            navigate('/settings');
          }}
        />
      )}
    </div>
  );
}

// ---- Small reusable card component ----
function SummaryCard({
  icon,
  label,
  value,
  valueClass = 'text-slate-800',
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 sm:p-5 flex items-center gap-2.5 sm:gap-4 min-w-0 overflow-hidden">
      <div className="shrink-0">{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="text-xs sm:text-sm text-slate-500 font-medium truncate">{label}</p>
        <p className={`text-lg sm:text-2xl font-bold break-words ${valueClass}`}>{value}</p>
      </div>
    </div>
  );
}
