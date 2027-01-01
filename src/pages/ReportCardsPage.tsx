import { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Award,
  Calendar,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  Clock,
  Search,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  Bookmark,
  AlertTriangle,
  BarChart3,
  Play,
  Flame,
  RotateCcw,
  Trash2,
  ShieldCheck,
  Layers,
  Plus,
  Loader2,
  Users,
  Eye,
  ArrowLeft,
  UserCheck,
  FileText,
  Upload,
  X,
  RefreshCw,
  FileCheck2,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import ReportCardTestReview from '../components/ReportCardTestReview';
import { ActionButtonLoadingContent } from '../components/ActionWaveLoader';
const AnswerSheetReviewModal = lazy(() => import('../components/AnswerSheetReviewModal'));
const AnswerSheetUploader = lazy(() => import('../components/AnswerSheetUploader'));
const CheckedSheetViewerModal = lazy(() => import('../components/CheckedSheetViewerModal'));
import { useAuth } from '../context/AuthContext';
import { GoogleLogin } from '@react-oauth/google';
import {
  fetchReportCardsApi,
  fetchReportCardDetailApi,
  fetchStudentsReportSummaryApi,
  fetchMistakesApi,
  updateMistakeStatusApi,
  fetchBookmarksApi,
  toggleBookmarkApi,
  updateBookmarkNoteApi,
  fetchAnalyticsSummaryApi,
  computeQuestionHash,
  doesBookmarkMatchQuestion,
  syncLocalReportCardsToCloud,
  getLocalReportCards,
  getLocalMistakes,
  getLocalBookmarks,
  computeLocalAnalyticsSummary,
  fetchPersonalTestSeriesApi,
  fetchPersonalTestByIdApi,
  deleteTestSeriesApi,
  clearDashboardHomeCache,
  type StudentReportSummary,
} from '../utils/api';
import type {
  SavedReportCard,
  MistakeEntry,
  BookmarkItem,
  AnalyticsSummary,
  Question,
  TestData,
  ReportScope,
} from '../types';
import { formatDurationHuman } from '../utils/scoring';
import { formatPassScopeLabel, hasExamPassAccess } from '../utils/passAccess';
import RichContent from '../components/RichContent';
import { QuestionImage } from '../components/ImageLightbox';

type TabView = 'history' | 'analytics' | 'mistakes' | 'bookmarks' | 'personal-series';
type FilterMode = 'ALL' | 'EXAM' | 'PRACTICE';
type SortOption = 'newest' | 'oldest' | 'highest_score' | 'highest_accuracy';
type MistakeFilter = 'ALL' | 'NEEDS_REVIEW' | 'MASTERED' | 'MOST_MISSED';

export default function ReportCardsPage({ portalMode = 'COMPETITIVE' }: { portalMode?: 'COMPETITIVE' | 'ACADEMICS' }) {
  const { user, login, targetExam } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isAcademics = portalMode === 'ACADEMICS';
  const initialTab = (searchParams.get('tab') as TabView) || 'history';

  // Admin & Faculty Role Flags
  const isMasterAdmin =
    user?.role === 'ADMIN' ||
    (user?.email &&
      ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user.email.toLowerCase().trim()));
  const isTeacherOrAdmin = Boolean(isMasterAdmin || user?.role === 'TEACHER');

  // Navigation State
  const [activeTab, setActiveTab] = useState<TabView>(initialTab);

  useEffect(() => {
    const paramTab = searchParams.get('tab') as TabView | null;
    const allowedTabs: TabView[] = isTeacherOrAdmin
      ? ['history', 'analytics', 'mistakes']
      : ['history', 'analytics', 'mistakes', 'bookmarks', 'personal-series'];
    if (paramTab && allowedTabs.includes(paramTab)) {
      setActiveTab(paramTab);
    } else if (isTeacherOrAdmin && !allowedTabs.includes(activeTab)) {
      setActiveTab('history');
    }
  }, [searchParams, isTeacherOrAdmin]);

  // Faculty/Admin Student Inspector State
  const [studentsList, setStudentsList] = useState<StudentReportSummary[]>([]);
  const [loadingStudents, setLoadingStudents] = useState<boolean>(false);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [adminScope, setAdminScope] = useState<'ALL' | 'COMPETITIVE' | 'ACADEMICS'>('ALL');
  const [refreshNonce, setRefreshNonce] = useState<number>(0);
  const [studentSearchQuery, setStudentSearchQuery] = useState<string>('');
  const [studentTrackFilter, setStudentTrackFilter] = useState<'ALL' | 'DA' | 'AE' | 'CE' | 'JEE' | 'JAM' | 'BOARD'>('ALL');
  const [inspectSheetCard, setInspectSheetCard] = useState<SavedReportCard | null>(null);
  const [viewingCheckedCard, setViewingCheckedCard] = useState<SavedReportCard | null>(null);

  const hasBothTracks =
    !isTeacherOrAdmin &&
    Boolean(user?.academicClass) &&
    Boolean(user?.targetExam && user.targetExam !== 'OTHER' && user.targetExam !== 'SKILLS');

  const [studentPortalScope, setStudentPortalScope] = useState<'ALL' | 'COMPETITIVE' | 'ACADEMICS'>(() =>
    isAcademics ? 'ACADEMICS' : hasBothTracks ? 'ALL' : 'COMPETITIVE'
  );

  useEffect(() => {
    setStudentPortalScope(isAcademics ? 'ACADEMICS' : hasBothTracks ? 'ALL' : 'COMPETITIVE');
  }, [isAcademics, hasBothTracks]);

  const activeScope: ReportScope = isTeacherOrAdmin
    ? adminScope
    : studentPortalScope;

  // Personal Test Series State
  const [personalTests, setPersonalTests] = useState<any[]>([]);
  const [loadingPersonal, setLoadingPersonal] = useState(false);
  const [launchingTestId, setLaunchingTestId] = useState<string | null>(null);
  const [launchingPersonalAction, setLaunchingPersonalAction] = useState<{ id: string; mode: 'exam' | 'practice' } | null>(null);
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);
  const [loadingRetestId, setLoadingRetestId] = useState<string | null>(null);
  const [launchingMistakes, setLaunchingMistakes] = useState(false);
  const [launchingBookmarks, setLaunchingBookmarks] = useState(false);

  const loadPersonalTests = async () => {
    if (!user) return;
    try {
      setLoadingPersonal(true);
      const res = await fetchPersonalTestSeriesApi(isAcademics ? 'OTHER' : targetExam);
      setPersonalTests(res.tests || []);
    } catch (err) {
      console.warn('Failed to load personal test series:', err);
    } finally {
      setLoadingPersonal(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'personal-series') {
      loadPersonalTests();
    }
  }, [activeTab, user, targetExam, isAcademics]);

  const handleLaunchPersonalTest = async (testId: string, mode: 'exam' | 'practice') => {
    try {
      setLaunchingTestId(testId);
      setLaunchingPersonalAction({ id: testId, mode });
      const res = await fetchPersonalTestByIdApi(testId);
      if (res && res.test) {
        navigate('/test-instructions', { state: { testData: res.test, mode, portalMode } });
      }
    } catch (err: any) {
      alert(err.message || 'Failed to launch personal test.');
    } finally {
      setLaunchingTestId(null);
      setLaunchingPersonalAction(null);
    }
  };

  const handleDeletePersonalTest = async (testId: string, testTitle: string) => {
    if (!window.confirm(`Are you sure you want to delete "${testTitle}" from your personal test series?`)) {
      return;
    }
    try {
      await deleteTestSeriesApi(testId);
      setPersonalTests(prev => prev.filter(t => t.id !== testId));
    } catch (err: any) {
      alert(err.message || 'Failed to delete test.');
    }
  };

  const initialLocalScope = isAcademics ? 'ACADEMICS' : hasBothTracks ? 'ALL' : 'COMPETITIVE';

  // Instant Stale-While-Revalidate initialization (only for Students / Guests, never for Admin/Teacher)
  const [reportCards, setReportCards] = useState<SavedReportCard[]>(() =>
    isTeacherOrAdmin ? [] : getLocalReportCards(initialLocalScope)
  );
  const [loading, setLoading] = useState<boolean>(() =>
    isTeacherOrAdmin
      ? false
      : getLocalReportCards(initialLocalScope).length === 0 && getLocalMistakes(initialLocalScope).length === 0
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMode, setSelectedMode] = useState<FilterMode>('ALL');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  // Detail View State
  const [selectedCard, setSelectedCard] = useState<SavedReportCard | null>(null);
  const [studentUploadCard, setStudentUploadCard] = useState<SavedReportCard | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const hasPendingUpload = useMemo(
    () =>
      !isTeacherOrAdmin &&
      reportCards.some(
        (rc) =>
          rc.answerSheetSubmission?.status === 'PENDING' &&
          new Date(rc.answerSheetSubmission.uploadDeadlineAt).getTime() > nowMs
      ),
    [isTeacherOrAdmin, reportCards, nowMs]
  );

  useEffect(() => {
    if (!hasPendingUpload) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasPendingUpload]);

  // Analytics State - immediate local estimate for students (scoped to active portal)
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(() => {
    if (isTeacherOrAdmin) return null;
    const local = getLocalReportCards(initialLocalScope);
    return local.length > 0 ? computeLocalAnalyticsSummary(local) : null;
  });

  // Mistakes State - instant local cache for students (scoped to active portal)
  const [mistakes, setMistakes] = useState<MistakeEntry[]>(() =>
    isTeacherOrAdmin ? [] : getLocalMistakes(initialLocalScope)
  );
  const [mistakeFilter, setMistakeFilter] = useState<MistakeFilter>('NEEDS_REVIEW');
  const [selectedMistakeSubject, setSelectedMistakeSubject] = useState<string>('ALL');
  const [expandedMistakes, setExpandedMistakes] = useState<Set<string>>(new Set());

  // Bookmarks State - instant local cache for students
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() =>
    isTeacherOrAdmin ? [] : getLocalBookmarks()
  );
  const [selectedBookmarkSubject, setSelectedBookmarkSubject] = useState<string>('ALL');
  const [expandedBookmarks, setExpandedBookmarks] = useState<Set<string>>(new Set());
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState<string>('');

  // Auto-refresh on tab/window focus (debounced 5s) so newly submitted student tests appear immediately
  useEffect(() => {
    let lastFocusRefresh = Date.now();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFocusRefresh > 5000) {
        lastFocusRefresh = Date.now();
        setRefreshNonce((n) => n + 1);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Initial Data Fetch (Branches cleanly between Student Self-View vs Faculty/Admin Inspector)
  useEffect(() => {
    let mounted = true;

    if (isTeacherOrAdmin) {
      // Load Student Directory for Faculty/Admin Inspector scoped to active inspector pill
      setLoadingStudents(true);
      fetchStudentsReportSummaryApi(adminScope)
        .then((list) => {
          if (mounted) {
            setStudentsList(list);
          }
        })
        .catch((err) => {
          console.error('Error loading students list:', err);
        })
        .finally(() => {
          if (mounted) setLoadingStudents(false);
        });

      return () => {
        mounted = false;
      };
    }

    // Student / Guest Flow: sync local report cards & load own scoped cloud data
    if (user) {
      syncLocalReportCardsToCloud().catch(() => {});
    }

    const loadStudentData = async () => {
      try {
        const studentScope = studentPortalScope;
        const [cards, mList, bList, aSummary] = await Promise.all([
          fetchReportCardsApi(undefined, studentScope === 'ACADEMICS' ? 'OTHER' : undefined, studentScope),
          fetchMistakesApi(undefined, studentScope),
          fetchBookmarksApi(studentScope),
          fetchAnalyticsSummaryApi(undefined, studentScope),
        ]);
        if (mounted) {
          setReportCards(cards);
          setMistakes(mList);
          setBookmarks(bList);
          setAnalytics(aSummary);
          setLoading(false);
        }
      } catch (err) {
        console.error('Error loading student data:', err);
        if (mounted) setLoading(false);
      }
    };

    loadStudentData();

    return () => {
      mounted = false;
    };
  }, [user, isTeacherOrAdmin, studentPortalScope, adminScope, refreshNonce]);

  // Faculty/Admin: Load selected student's report cards, analytics, and mistakes in exact matching scope
  useEffect(() => {
    if (!isTeacherOrAdmin) return;
    let mounted = true;

    setSelectedCard(null);
    setInspectSheetCard(null);
    setSearchQuery('');
    setSelectedMode('ALL');
    setMistakeFilter('ALL');
    setSelectedMistakeSubject('ALL');
    setExpandedMistakes(new Set());

    if (!selectedStudentId) {
      setReportCards([]);
      setMistakes([]);
      setAnalytics(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    Promise.all([
      fetchReportCardsApi(selectedStudentId, undefined, adminScope),
      fetchMistakesApi(selectedStudentId, adminScope),
      fetchAnalyticsSummaryApi(selectedStudentId, adminScope),
    ])
      .then(([cards, mList, aSummary]) => {
        if (mounted) {
          setReportCards(cards);
          setMistakes(mList);
          setAnalytics(aSummary);
        }
      })
      .catch((err) => {
        console.error('Error loading inspected student report data:', err);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [isTeacherOrAdmin, selectedStudentId, adminScope, refreshNonce]);

  const selectedStudent = useMemo(
    () => studentsList.find((s) => s.id === selectedStudentId) || null,
    [studentsList, selectedStudentId]
  );

  const filteredStudents = useMemo(() => {
    const q = studentSearchQuery.trim().toLowerCase();
    return studentsList.filter((s) => {
      if (q) {
        const nameMatch = (s.name || '').toLowerCase().includes(q);
        const emailMatch = (s.email || '').toLowerCase().includes(q);
        if (!nameMatch && !emailMatch) return false;
      }
      if (studentTrackFilter !== 'ALL') {
        if (studentTrackFilter === 'JEE') {
          if (s.targetExam !== 'JEE_MAINS') return false;
        } else if (studentTrackFilter === 'JAM') {
          if (s.targetExam !== 'IIT_JAM') return false;
        } else if (studentTrackFilter === 'BOARD') {
          if (s.targetExam !== 'OTHER') return false;
        } else {
          if (s.targetExam !== 'GATE' || (s.gateSubject || '').toUpperCase() !== studentTrackFilter) {
            return false;
          }
        }
      }
      return true;
    });
  }, [studentsList, studentSearchQuery, studentTrackFilter]);

  const targetReportId = searchParams.get('reportId');

  useEffect(() => {
    if (!targetReportId || isTeacherOrAdmin) return;
    let active = true;
    fetchReportCardDetailApi(targetReportId)
      .then((detail) => {
        if (active && detail) {
          setSelectedCard(detail);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [targetReportId, isTeacherOrAdmin]);

  // Handle open full report card detail
  const handleOpenDetail = async (rc: SavedReportCard) => {
    setLoadingDetailId(rc.id);
    if (rc.detailedReviewJson && rc.detailedReviewJson.length > 0) {
      await new Promise((resolve) => setTimeout(resolve, 60));
      setSelectedCard(rc);
      setLoadingDetailId(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      try {
        const fullDetail = await fetchReportCardDetailApi(rc.id);
        setSelectedCard(fullDetail || rc);
      } catch {
        setSelectedCard(rc);
      } finally {
        setLoadingDetailId(null);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const toggleMistakeExpand = (id: string) => {
    setExpandedMistakes((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleBookmarkExpand = (id: string) => {
    setExpandedBookmarks((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Toggle Mistake Status (Needs Review <-> Mastered)
  const handleToggleMistakeStatus = async (m: MistakeEntry) => {
    const newStatus = m.status === 'MASTERED' ? 'NEEDS_REVIEW' : 'MASTERED';
    setMistakes((prev) =>
      prev.map((item) => (item.id === m.id ? { ...item, status: newStatus } : item))
    );
    try {
      await updateMistakeStatusApi(m.id, newStatus);
    } catch {
      setMistakes((prev) =>
        prev.map((item) => (item.id === m.id ? { ...item, status: m.status } : item))
      );
    }
  };

  // Retest Mistakes
  const handleRetestMistakes = async (mistakesToTest: MistakeEntry[]) => {
    if (mistakesToTest.length === 0) return;
    setLaunchingMistakes(true);
    await new Promise((resolve) => setTimeout(resolve, 60));
    const questions: Question[] = mistakesToTest.map((m, idx) => ({
      ...m.questionSnapshotJson,
      id: idx + 1,
    }));

    const retestExamCat =
      activeScope === 'ACADEMICS'
        ? 'OTHER'
        : mistakesToTest[0]?.examCategory === 'OTHER'
        ? 'OTHER'
        : targetExam === 'JEE_MAINS'
        ? 'JEE_MAINS'
        : targetExam === 'IIT_JAM'
        ? 'IIT_JAM'
        : 'GATE';
    const retestPortal = retestExamCat === 'OTHER' ? 'ACADEMICS' : portalMode;

    const testData: TestData = {
      title: `Mistake Retest (${questions.length} Questions)`,
      examCategory: retestExamCat,
      subject: mistakesToTest[0]?.subject || 'Mistake Retest',
      topic: 'Adaptive Revision',
      duration: Math.max(10, Math.round((questions.length * 162) / 60)), // ~2.7 min per question in minutes
      questions,
    };

    navigate('/test', { state: { testData, mode: 'exam', portalMode: retestPortal } });
  };

  // Retest Full Test from Report Card
  const handleRetestFullTest = async (rc: SavedReportCard) => {
    setLoadingRetestId(rc.id);
    try {
      let questions: Question[] = [];

      if (rc.detailedReviewJson && rc.detailedReviewJson.length > 0) {
        questions = rc.detailedReviewJson
          .map((qr, idx) => {
            const q = qr.question || {};
            const sol = (q.solution || (q as any).explanation || (q as any).detailedSolution || (q as any).solutionText || (q as any).rationale || '').toString().trim();
            const qText = (q.question || (q as any).questionText || (q as any).text || (q as any).statement || '').toString().trim();
            return {
              ...q,
              id: idx + 1,
              question: qText || q.question,
              solution: sol,
              explanation: sol,
            };
          })
          .filter((q) => q && q.question);
      }

      if (questions.length === 0) {
        try {
          const fullDetail = await fetchReportCardDetailApi(rc.id);
          if (fullDetail?.detailedReviewJson && fullDetail.detailedReviewJson.length > 0) {
            questions = fullDetail.detailedReviewJson
              .map((qr, idx) => {
                const q = qr.question || {};
                const sol = (q.solution || (q as any).explanation || (q as any).detailedSolution || (q as any).solutionText || (q as any).rationale || '').toString().trim();
                const qText = (q.question || (q as any).questionText || (q as any).text || (q as any).statement || '').toString().trim();
                return {
                  ...q,
                  id: idx + 1,
                  question: qText || q.question,
                  solution: sol,
                  explanation: sol,
                };
              })
              .filter((q) => q && q.question);
          }
        } catch {
          // ignore
        }
      }

      if (questions.length === 0) {
        alert('Could not retrieve questions for this test attempt.');
        return;
      }

      await new Promise((resolve) => setTimeout(resolve, 60));

      const testData: TestData = {
        title: rc.testTitle,
        examCategory: (rc.examCategory || (isAcademics ? 'OTHER' : targetExam)) as any,
        subject: questions[0]?.subject || (targetExam === 'JEE_MAINS' ? 'JEE Mains Test' : targetExam === 'IIT_JAM' ? 'IIT JAM Test' : 'GATE Test'),
        topic: questions[0]?.topic || 'Retest',
        duration: rc.allocatedSeconds ? Math.max(1, Math.round(rc.allocatedSeconds / 60)) : Math.max(10, Math.round((questions.length * 162) / 60)),
        questions,
      };

      navigate('/test', {
        state: {
          testData,
          mode: String(rc.mode || 'exam').toLowerCase() === 'practice' ? 'practice' : 'exam',
          portalMode: rc.examCategory === 'OTHER' ? 'ACADEMICS' : portalMode,
        },
      });
    } finally {
      setLoadingRetestId(null);
    }
  };

  // Practice Bookmarks
  const handlePracticeBookmarks = async (bookmarksToTest: BookmarkItem[]) => {
    if (bookmarksToTest.length === 0) return;
    setLaunchingBookmarks(true);
    await new Promise((resolve) => setTimeout(resolve, 60));
    const questions: Question[] = bookmarksToTest.map((b, idx) => ({
      ...b.questionSnapshotJson,
      id: idx + 1,
    }));

    const bmExamCat =
      activeScope === 'ACADEMICS'
        ? 'OTHER'
        : bookmarksToTest[0]?.examCategory === 'OTHER'
        ? 'OTHER'
        : targetExam === 'JEE_MAINS'
        ? 'JEE_MAINS'
        : targetExam === 'IIT_JAM'
        ? 'IIT_JAM'
        : 'GATE';
    const bmPortal = bmExamCat === 'OTHER' ? 'ACADEMICS' : portalMode;

    const testData: TestData = {
      title: `Bookmarked Questions Practice (${questions.length} Qs)`,
      examCategory: bmExamCat,
      subject: bookmarksToTest[0]?.subject || 'Bookmarks',
      topic: 'Saved Review',
      duration: Math.max(10, Math.round((questions.length * 162) / 60)),
      questions,
    };

    navigate('/test', { state: { testData, mode: 'practice', portalMode: bmPortal } });
  };

  // Practice a specific topic
  const handlePracticeTopic = (subjectName: string, topicName: string) => {
    // Gather matching questions from past reviews or mistakes
    const matchingQuestions: Question[] = [];
    const seenHashes = new Set<string>();

    reportCards.forEach((rc) => {
      (rc.detailedReviewJson || []).forEach((qr) => {
        const q = qr.question;
        if (q && q.subject === subjectName && q.topic === topicName) {
          const hash = computeQuestionHash(q);
          if (!seenHashes.has(hash)) {
            seenHashes.add(hash);
            matchingQuestions.push({ ...q, id: matchingQuestions.length + 1 });
          }
        }
      });
    });

    if (matchingQuestions.length === 0) {
      alert(`No saved questions found in local bank for "${topicName}". Try custom test builder or question bank!`);
      return;
    }

    const topicExamCat =
      activeScope === 'ACADEMICS'
        ? 'OTHER'
        : targetExam === 'JEE_MAINS'
        ? 'JEE_MAINS'
        : targetExam === 'IIT_JAM'
        ? 'IIT_JAM'
        : 'GATE';
    const topicPortal = topicExamCat === 'OTHER' ? 'ACADEMICS' : portalMode;

    const testData: TestData = {
      title: `Targeted Practice: ${topicName}`,
      examCategory: topicExamCat,
      subject: subjectName,
      topic: topicName,
      duration: Math.max(10, Math.round((matchingQuestions.length * 162) / 60)),
      questions: matchingQuestions,
    };

    navigate('/test', { state: { testData, mode: 'practice', portalMode: topicPortal } });
  };

  // Deduplicate identical submissions within 15 seconds (matching backend metrics rule)
  const uniqueReportCards = useMemo(() => {
    const deduped: SavedReportCard[] = [];
    for (const item of reportCards) {
      const isDupe = deduped.some((d) => {
        if (d.publishedTestId && item.publishedTestId && d.publishedTestId !== item.publishedTestId) return false;
        if (d.testTitle !== item.testTitle) return false;
        if (d.mode !== item.mode) return false;
        if (Math.abs(d.score - item.score) > 0.01) return false;
        const diff = Math.abs(new Date(d.submittedAt).getTime() - new Date(item.submittedAt).getTime());
        return diff < 15000;
      });
      if (!isDupe) deduped.push(item);
    }
    return deduped;
  }, [reportCards]);

  const matchesActiveScope = (examCategory?: string | null) => {
    const cat = String(examCategory || 'GATE').toUpperCase();
    if (activeScope === 'ACADEMICS') return cat === 'OTHER';
    if (activeScope === 'COMPETITIVE') return cat !== 'OTHER';
    return true;
  };

  // Single scoped dataset driving KPI boxes, Test History badge, and history cards
  const portalReportCards = useMemo(
    () => uniqueReportCards.filter((rc) => matchesActiveScope(rc.examCategory)),
    [uniqueReportCards, activeScope]
  );

  // Filtered and sorted report cards
  const filteredReportCards = useMemo(() => {
    let list = [...portalReportCards];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((rc) => rc.testTitle.toLowerCase().includes(q));
    }

    if (selectedMode !== 'ALL') {
      list = list.filter((rc) => rc.mode === selectedMode);
    }

    list.sort((a, b) => {
      if (sortBy === 'newest') {
        return new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime();
      }
      if (sortBy === 'oldest') {
        return new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime();
      }
      if (sortBy === 'highest_score') {
        return b.score - a.score;
      }
      if (sortBy === 'highest_accuracy') {
        return b.accuracy - a.accuracy;
      }
      return 0;
    });

    return list;
  }, [portalReportCards, searchQuery, selectedMode, sortBy]);

  const activeMistakesCount = useMemo(
    () => mistakes.filter((m) => m.status === 'NEEDS_REVIEW').length,
    [mistakes]
  );

  const overallStats = useMemo(() => {
    if (portalReportCards.length === 0) return null;
    const totalTests = portalReportCards.length;
    const avgScorePercent =
      portalReportCards.reduce((acc, curr) => acc + (curr.maxMarks > 0 ? (curr.score / curr.maxMarks) * 100 : 0), 0) /
      totalTests;
    const avgAccuracy = portalReportCards.reduce((acc, curr) => acc + (Number(curr.accuracy) || 0), 0) / totalTests;
    const highestScore = Math.max(...portalReportCards.map((r) => Number(r.score) || 0));
    const totalTimeSeconds = portalReportCards.reduce((acc, curr) => acc + (curr.timeTakenSeconds || 0), 0);

    return {
      totalTests,
      avgScorePercent: Math.max(0, avgScorePercent).toFixed(1),
      avgAccuracy: Math.max(0, avgAccuracy).toFixed(1),
      highestScore: highestScore.toFixed(2),
      totalTimeSeconds,
    };
  }, [portalReportCards]);

  // Filtered Mistakes
  const filteredMistakes = useMemo(() => {
    return mistakes.filter((m) => {
      if (mistakeFilter === 'NEEDS_REVIEW' && m.status !== 'NEEDS_REVIEW') return false;
      if (mistakeFilter === 'MASTERED' && m.status !== 'MASTERED') return false;
      if (mistakeFilter === 'MOST_MISSED' && m.wrongCount < 2) return false;
      if (selectedMistakeSubject !== 'ALL' && m.subject !== selectedMistakeSubject) return false;
      return true;
    });
  }, [mistakes, mistakeFilter, selectedMistakeSubject]);

  const mistakeSubjects = useMemo(() => {
    const set = new Set<string>();
    mistakes.forEach((m) => {
      if (m.subject) set.add(m.subject);
    });
    return Array.from(set);
  }, [mistakes]);

  // Filtered Bookmarks
  const filteredBookmarks = useMemo(() => {
    return bookmarks.filter((b) => {
      if (selectedBookmarkSubject !== 'ALL' && b.subject !== selectedBookmarkSubject) return false;
      return true;
    });
  }, [bookmarks, selectedBookmarkSubject]);

  const bookmarkSubjects = useMemo(() => {
    const set = new Set<string>();
    bookmarks.forEach((b) => {
      if (b.subject) set.add(b.subject);
    });
    return Array.from(set);
  }, [bookmarks]);

  if (selectedCard) {
    return (
      <ReportCardTestReview
        reportCard={selectedCard}
        user={user}
        inspectedStudentName={
          isTeacherOrAdmin && selectedStudent ? selectedStudent.name || selectedStudent.email : undefined
        }
        onBack={() => setSelectedCard(null)}
        onRetest={isTeacherOrAdmin ? undefined : handleRetestFullTest}
        retesting={loadingRetestId === selectedCard.id}
        onAnswerSheetFinalized={(updatedSub) => {
          setReportCards((prev) =>
            prev.map((item) =>
              item.id === selectedCard.id ? { ...item, answerSheetSubmission: updatedSub } : item
            )
          );
          setSelectedCard((prev) =>
            prev ? { ...prev, answerSheetSubmission: updatedSub } : null
          );
        }}
        bookmarks={isTeacherOrAdmin ? [] : bookmarks}
        onToggleBookmark={
          isTeacherOrAdmin
            ? undefined
            : async (question) => {
                const prevBookmarks = bookmarks;
                const wasBookmarked = prevBookmarks.some((b) => doesBookmarkMatchQuestion(b, question));
                if (wasBookmarked) {
                  setBookmarks((prev) => prev.filter((b) => !doesBookmarkMatchQuestion(b, question)));
                } else {
                  const optimisticBookmark: BookmarkItem = {
                    id: `bm_opt_${Date.now()}`,
                    userId: user?.id || 'student',
                    questionHash: computeQuestionHash(question),
                    questionSnapshotJson: question,
                    subject: question.subject || 'General / Unassigned',
                    topic: question.topic || 'General',
                    note: '',
                    createdAt: new Date().toISOString(),
                  };
                  setBookmarks((prev) => [optimisticBookmark, ...prev]);
                }
                try {
                  const res = await toggleBookmarkApi(question);
                  if (res.bookmarked && res.item) {
                    setBookmarks((prev) => [
                      res.item!,
                      ...prev.filter((b) => !doesBookmarkMatchQuestion(b, question)),
                    ]);
                  } else if (!res.bookmarked) {
                    setBookmarks((prev) => prev.filter((b) => !doesBookmarkMatchQuestion(b, question)));
                  }
                } catch (err) {
                  console.error('Failed to toggle bookmark:', err);
                  setBookmarks(prevBookmarks);
                }
              }
        }
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col w-full max-w-full overflow-x-clip">
      <Navbar portalOverride={portalMode} />

      {/* ─────────────────────────────────────────────────────────────
          SIGNED OUT ZERO STATE
          ───────────────────────────────────────────────────────────── */}
      {!user && reportCards.length === 0 ? (
        <main className="flex-1 max-w-5xl mx-auto px-4 py-12 w-full flex flex-col items-center justify-center">
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xl p-5 sm:p-12 text-center max-w-2xl w-full">
            <div className="w-20 h-20 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center mx-auto mb-6 text-indigo-600 shadow-inner">
              <Trophy className="w-10 h-10" />
            </div>

            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-bold uppercase tracking-wider mb-3">
              <Sparkles className="w-3.5 h-3.5" />
              Abhiyantra Cloud Student Hub
            </div>

            <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight mb-3">
              Sign In to Access Your Report Cards
            </h1>

            <p className="text-slate-600 text-sm leading-relaxed mb-8 max-w-lg mx-auto">
              Save your completed {targetExam === 'JEE_MAINS' ? 'JEE Mains' : targetExam === 'GATE' ? 'GATE' : 'GATE & JEE Mains'} mock tests permanently, track your score progression over time, review in-depth
              solutions, and sync your results securely across all your devices.
            </p>

            <div className="flex justify-center mb-8">
              <GoogleLogin
                onSuccess={(res) => {
                  if (res.credential) login(res.credential);
                }}
                onError={() => console.error('Google Sign In failed')}
                shape="pill"
                size="large"
                text="continue_with"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left border-t border-slate-100 pt-8">
              <div className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-slate-800">Permanent Cloud History</h4>
                  <p className="text-[11px] text-slate-500">PostgreSQL database stores every test attempt and answer.</p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                <Target className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-slate-800">Smart Weakness Analytics</h4>
                  <p className="text-[11px] text-slate-500">Auto-identifies weak topics and tracks score progression.</p>
                </div>
              </div>
            </div>
          </div>
        </main>
      ) : (
        /* ─────────────────────────────────────────────────────────────
            SIGNED IN MAIN VIEW: 4 Tabs Suite
            ───────────────────────────────────────────────────────────── */
        <main className="flex-1 max-w-6xl mx-auto px-3 sm:px-4 py-6 sm:py-8 w-full max-w-full overflow-x-clip space-y-6 sm:space-y-8 min-w-0">
          {/* Welcome Header */}
          <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
            <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 text-xs font-bold uppercase tracking-wider mb-2">
                  <Award className="w-3.5 h-3.5 text-indigo-400" />
                  {isTeacherOrAdmin
                    ? isMasterAdmin
                      ? 'Master Admin • Student Report Inspector'
                      : 'Faculty Portal • Student Report Inspector'
                    : 'Official Student Portal'}
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                  {isTeacherOrAdmin
                    ? selectedStudent
                      ? `Inspecting: ${selectedStudent.name}`
                      : 'Student Performance & Report Cards'
                    : user
                    ? `Welcome back, ${user.name}`
                    : 'Student Revision & Analytics'}
                </h1>
                <p className="text-slate-300 text-xs sm:text-sm mt-1">
                  {isTeacherOrAdmin
                    ? selectedStudent
                      ? `Viewing complete report cards, marks obtained, weak topics, and question-by-question responses for ${selectedStudent.email}.`
                      : 'Select any student below to inspect their tests taken, marks, accuracy trends, and full answer sheets.'
                    : 'Track your tests, revise past mistakes with one-click retests, and target your weak topics.'}
                </p>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                {isMasterAdmin && (
                  <button
                    onClick={() => navigate('/admin/payments')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/35 text-indigo-200 text-xs font-bold border border-indigo-400/30 transition-all shadow-xs cursor-pointer"
                    title="Master Admin Payments Dashboard"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-indigo-300" />
                    <span>Admin Payments</span>
                  </button>
                )}
                {!isTeacherOrAdmin && (
                  <>
                    {hasExamPassAccess(user, isAcademics ? 'OTHER' : targetExam) && user?.isSubscribed ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/20 text-emerald-300 text-xs font-bold border border-emerald-400/30">
                        <CheckCircle className="w-3.5 h-3.5" />
                        <span>{formatPassScopeLabel(user).toUpperCase()} ACTIVE</span>
                      </span>
                    ) : !isAcademics ? (
                      <Link
                        to="/pricing"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-slate-950 text-xs font-black transition-all shadow-xs"
                      >
                        <Sparkles className="w-3.5 h-3.5 fill-current text-slate-950" />
                        <span>Get {targetExam === 'JEE_MAINS' ? 'JEE Pass' : targetExam === 'IIT_JAM' ? 'JAM Pass' : 'GATE Pass'}</span>
                      </Link>
                    ) : null}
                    <Link
                      to={isAcademics ? '/academics/test-series' : '/test-series'}
                      className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md transition"
                    >
                      Take Another Test
                    </Link>
                  </>
                )}
                {isTeacherOrAdmin && (
                  <>
                    <Link
                      to={isAcademics ? '/academics/test-series' : '/test-series'}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md transition"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview Test Series</span>
                    </Link>
                    {!isAcademics && (
                      <Link
                        to="/question-bank"
                        className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-xl text-xs font-bold transition"
                      >
                        Question Bank
                      </Link>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          {/* ─────────────────────────────────────────────────────────────
              FACULTY & ADMIN: STUDENT SELECTOR & DIRECTORY BAR
              ───────────────────────────────────────────────────────────── */}
          {isTeacherOrAdmin && (
            <div className="bg-white rounded-2xl sm:rounded-3xl border border-indigo-200/80 shadow-xs p-4 sm:p-6 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                      {selectedStudent ? 'Switch Student' : 'Select a Student to Inspect'}
                    </h2>
                    <p className="text-[11px] sm:text-xs text-slate-500">
                      {studentsList.length} registered student{studentsList.length === 1 ? '' : 's'} •{' '}
                      {studentsList.filter((s) => s.totalTests > 0).length} with submitted attempts
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRefreshNonce((n) => n + 1)}
                    disabled={loadingStudents || loading}
                    title="Refresh live student metrics"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingStudents || loading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>

                  {selectedStudent && (
                    <button
                      onClick={() => setSelectedStudentId('')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>All Students Overview</span>
                    </button>
                  )}

                  <select
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="min-w-[240px] max-w-full sm:max-w-xs bg-indigo-50/70 border border-indigo-200 text-slate-900 text-xs font-bold rounded-xl px-3 py-2 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                  >
                    <option value="">-- All Students Overview ({studentsList.length}) --</option>
                    {studentsList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.totalTests} {s.totalTests === 1 ? 'test' : 'tests'}) — {s.email}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedStudent ? (
                <div className="space-y-3 pt-3 border-t border-slate-100 bg-slate-50/70 -mx-4 -mb-4 sm:-mx-6 sm:-mb-6 px-4 py-3.5 sm:px-6 rounded-b-2xl sm:rounded-b-3xl">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-indigo-600 text-white font-extrabold text-sm flex items-center justify-center shrink-0">
                        {(selectedStudent.name || selectedStudent.email || 'S').charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-extrabold text-slate-900 truncate">
                            {selectedStudent.name}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700">
                            {selectedStudent.targetExam === 'JEE_MAINS'
                              ? 'JEE Mains'
                              : selectedStudent.targetExam === 'IIT_JAM'
                              ? 'IIT JAM'
                              : selectedStudent.targetExam === 'OTHER'
                              ? selectedStudent.academicClass?.replace('_', ' ') || 'School / Board'
                              : selectedStudent.targetExam === 'SKILLS'
                              ? 'Skills'
                              : `GATE ${selectedStudent.gateSubject || 'DA'}`}
                          </span>
                          {selectedStudent.isSubscribed && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                              PRO
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 truncate">{selectedStudent.email}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 text-xs font-bold flex-wrap">
                      <div className="text-slate-600">
                        Tests: <span className="text-slate-900">{loading ? selectedStudent.totalTests : portalReportCards.length}</span>
                      </div>
                      <div className="text-slate-600">
                        Avg Score: <span className="text-indigo-700">{overallStats ? `${overallStats.avgScorePercent}%` : `${selectedStudent.avgScorePercent}%`}</span>
                      </div>
                      <div className="text-slate-600">
                        Avg Accuracy: <span className="text-emerald-700">{overallStats ? `${overallStats.avgAccuracy}%` : `${selectedStudent.avgAccuracy}%`}</span>
                      </div>
                      <div className="text-slate-600">
                        Active Mistakes: <span className="text-amber-700">{loading ? selectedStudent.mistakeCount : activeMistakesCount}</span>
                      </div>
                    </div>
                  </div>

                  {/* Scope Filter Pills: Every number on the page stays 100% synchronized to the active scope */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/70">
                    <span className="text-[11px] font-bold text-slate-500 mr-1">Exam Scope:</span>
                    {(
                      [
                        {
                          id: 'ALL',
                          label: `All Tests (${selectedStudent.categoryCounts?.all ?? portalReportCards.length})`,
                        },
                        {
                          id: 'COMPETITIVE',
                          label: `Competitive (${selectedStudent.categoryCounts?.competitive ?? 0})`,
                        },
                        {
                          id: 'ACADEMICS',
                          label: `School & Board (${selectedStudent.categoryCounts?.academics ?? 0})`,
                        },
                      ] as const
                    ).map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setAdminScope(pill.id)}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold transition cursor-pointer ${
                          adminScope === pill.id
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-4 pt-2 border-t border-slate-100">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                    <div className="relative flex-1 max-w-md">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Search student by name or email..."
                        value={studentSearchQuery}
                        onChange={(e) => setStudentSearchQuery(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-hidden focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {(['ALL', 'DA', 'AE', 'CE', 'JEE', 'JAM', 'BOARD'] as const).map((track) => (
                        <button
                          key={track}
                          onClick={() => setStudentTrackFilter(track)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                            studentTrackFilter === track
                              ? 'bg-indigo-600 text-white shadow-xs'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {track === 'ALL'
                            ? 'All Tracks'
                            : track === 'JEE'
                            ? 'JEE Mains'
                            : track === 'JAM'
                            ? 'IIT JAM'
                            : track === 'BOARD'
                            ? 'School & Board'
                            : `GATE ${track}`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-500 mr-1">Directory Metric Scope:</span>
                    {(
                      [
                        { id: 'ALL', label: 'All Exams Combined' },
                        { id: 'COMPETITIVE', label: 'Competitive Only' },
                        { id: 'ACADEMICS', label: 'School & Board Only' },
                      ] as const
                    ).map((sOpt) => (
                      <button
                        key={sOpt.id}
                        type="button"
                        onClick={() => setAdminScope(sOpt.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                          adminScope === sOpt.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {sOpt.label}
                      </button>
                    ))}
                  </div>

                  {loadingStudents ? (
                    <div className="py-12 text-center space-y-2">
                      <Loader2 className="w-7 h-7 animate-spin text-indigo-600 mx-auto" />
                      <p className="text-xs font-semibold text-slate-500">Loading students report summary...</p>
                    </div>
                  ) : filteredStudents.length === 0 ? (
                    <div className="py-10 text-center border-2 border-dashed border-slate-200 rounded-2xl text-xs text-slate-500">
                      No students match your search filter.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-2xl border border-slate-200">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 text-slate-500 uppercase text-[10px] font-extrabold tracking-wider border-b border-slate-200">
                            <th className="py-3 px-4">Student</th>
                            <th className="py-3 px-3">Track / Plan</th>
                            <th className="py-3 px-3 text-center">Tests</th>
                            <th className="py-3 px-3 text-center">Avg Score</th>
                            <th className="py-3 px-3 text-center">Avg Acc</th>
                            <th className="py-3 px-3 text-center">Best Score</th>
                            <th className="py-3 px-3">Last Active</th>
                            <th className="py-3 px-4 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredStudents.map((stu) => (
                            <tr
                              key={stu.id}
                              onClick={() => setSelectedStudentId(stu.id)}
                              className="hover:bg-indigo-50/50 transition cursor-pointer"
                            >
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-2.5">
                                  <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-extrabold text-xs flex items-center justify-center shrink-0">
                                    {(stu.name || stu.email || 'S').charAt(0).toUpperCase()}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="font-bold text-slate-900 truncate max-w-[180px]">{stu.name}</div>
                                    <div className="text-[11px] text-slate-500 truncate max-w-[200px]">{stu.email}</div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-3">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                                    {stu.targetExam === 'JEE_MAINS'
                                      ? 'JEE Mains'
                                      : stu.targetExam === 'IIT_JAM'
                                      ? 'IIT JAM'
                                      : stu.targetExam === 'OTHER'
                                      ? stu.academicClass?.replace('_', ' ') || 'School / Board'
                                      : stu.targetExam === 'SKILLS'
                                      ? 'Skills'
                                      : `GATE ${stu.gateSubject || 'DA'}`}
                                  </span>
                                  {stu.isSubscribed && (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 font-extrabold text-[10px]">
                                      PRO
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-3 text-center font-extrabold text-slate-800">
                                {stu.totalTests}
                              </td>
                              <td className="py-3 px-3 text-center font-bold text-indigo-700">
                                {stu.totalTests > 0 ? `${stu.avgScorePercent}%` : '—'}
                              </td>
                              <td className="py-3 px-3 text-center font-bold text-emerald-700">
                                {stu.totalTests > 0 ? `${stu.avgAccuracy}%` : '—'}
                              </td>
                              <td className="py-3 px-3 text-center font-bold text-amber-700">
                                {stu.totalTests > 0 ? stu.bestScore.toFixed(2) : '—'}
                              </td>
                              <td className="py-3 px-3 text-slate-500 whitespace-nowrap">
                                {stu.lastAttemptAt
                                  ? new Date(stu.lastAttemptAt).toLocaleDateString(undefined, {
                                      month: 'short',
                                      day: 'numeric',
                                      year: 'numeric',
                                    })
                                  : 'No attempts'}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedStudentId(stu.id);
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] transition cursor-pointer"
                                >
                                  <UserCheck className="w-3.5 h-3.5" />
                                  <span>Inspect</span>
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Dual-Track Student Scope Filter (Competitive + School & Boards) */}
          {!isTeacherOrAdmin && hasBothTracks && (
            <div className="bg-white rounded-2xl border border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center gap-2 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 mr-1">Report Track:</span>
              {(
                [
                  { id: 'ALL', label: 'All Reports' },
                  {
                    id: 'COMPETITIVE',
                    label: targetExam === 'JEE_MAINS' ? 'JEE Mains' : targetExam === 'IIT_JAM' ? 'IIT JAM' : 'GATE',
                  },
                  { id: 'ACADEMICS', label: 'School & Boards' },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStudentPortalScope(pill.id)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold transition cursor-pointer ${
                    studentPortalScope === pill.id
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          )}

          {/* Tab Navigation Bar & Content (Hidden in Teacher/Admin Overview until a student is selected) */}
          {(!isTeacherOrAdmin || Boolean(selectedStudentId)) && (
          <>
          <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto">
            <button
              onClick={() => setActiveTab('history')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
                activeTab === 'history'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
              }`}
            >
              <Trophy className="w-4 h-4" />
              <span>Test History ({portalReportCards.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('analytics')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
                activeTab === 'analytics'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              <span>Weakness & Analytics</span>
            </button>

            <button
              onClick={() => setActiveTab('mistakes')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
                activeTab === 'mistakes'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
              }`}
            >
              <Flame className="w-4 h-4 text-amber-400" />
              <span>Mistake Notebook ({activeMistakesCount})</span>
            </button>

            {!isTeacherOrAdmin && (
              <>
                <button
                  onClick={() => setActiveTab('bookmarks')}
                  className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
                    activeTab === 'bookmarks'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  <Bookmark className="w-4 h-4" />
                  <span>Bookmarks ({bookmarks.length})</span>
                </button>

                <button
                  onClick={() => setActiveTab('personal-series')}
                  className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition cursor-pointer whitespace-nowrap ${
                    activeTab === 'personal-series'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  <Layers className="w-4 h-4 text-purple-400" />
                  <span>My Personal Test Series {personalTests.length > 0 ? `(${personalTests.length})` : ''}</span>
                </button>
              </>
            )}
          </div>

          {/* ─────────────────────────────────────────────────────────────
              TAB 1: TEST HISTORY
              ───────────────────────────────────────────────────────────── */}
          {activeTab === 'history' && (
            <div className="space-y-6">
              {overallStats && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-5 shadow-xs flex items-center gap-2.5 sm:gap-4">
                    <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center font-bold shrink-0">
                      <Trophy className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] sm:text-xs font-medium text-slate-500 truncate">Total Tests</p>
                      <p className="text-lg sm:text-2xl font-extrabold text-slate-900">{overallStats.totalTests}</p>
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-5 shadow-xs flex items-center gap-2.5 sm:gap-4">
                    <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-600 flex items-center justify-center font-bold shrink-0">
                      <Target className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] sm:text-xs font-medium text-slate-500 truncate">Avg Accuracy</p>
                      <p className="text-lg sm:text-2xl font-extrabold text-emerald-600">{overallStats.avgAccuracy}%</p>
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-5 shadow-xs flex items-center gap-2.5 sm:gap-4">
                    <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-purple-50 border border-purple-100 text-purple-600 flex items-center justify-center font-bold shrink-0">
                      <TrendingUp className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] sm:text-xs font-medium text-slate-500 truncate">Avg Score %</p>
                      <p className="text-lg sm:text-2xl font-extrabold text-purple-600">{overallStats.avgScorePercent}%</p>
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-5 shadow-xs flex items-center gap-2.5 sm:gap-4">
                    <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-amber-50 border border-amber-100 text-amber-600 flex items-center justify-center font-bold shrink-0">
                      <Award className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] sm:text-xs font-medium text-slate-500 truncate">Highest Score</p>
                      <p className="text-lg sm:text-2xl font-extrabold text-amber-600">{overallStats.highestScore}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Search & List */}
              <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs p-3.5 sm:p-6 space-y-4 sm:space-y-6 w-full max-w-full min-w-0 overflow-hidden">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4 min-w-0">
                  <div className="relative flex-1 sm:max-w-md min-w-0">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search past tests by title..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 sm:py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-hidden focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
                    <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-bold max-w-full overflow-x-auto">
                      {(['ALL', 'EXAM', 'PRACTICE'] as FilterMode[]).map((mode) => (
                        <button
                          key={mode}
                          onClick={() => setSelectedMode(mode)}
                          className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                            selectedMode === mode
                              ? 'bg-white text-indigo-700 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>

                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortOption)}
                      className="bg-slate-50 border border-slate-200 text-slate-700 text-xs font-medium rounded-xl px-3 py-2.5 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="newest">Newest First</option>
                      <option value="oldest">Oldest First</option>
                      <option value="highest_score">Highest Score</option>
                      <option value="highest_accuracy">Highest Accuracy</option>
                    </select>
                  </div>
                </div>

                {loading ? (
                  <div className="py-16 text-center space-y-3">
                    <div className="w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto" />
                    <p className="text-xs font-medium text-slate-500">Loading your report card history...</p>
                  </div>
                ) : filteredReportCards.length === 0 ? (
                  <div className="py-16 text-center border-2 border-dashed border-slate-200 rounded-2xl p-6">
                    <Trophy className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                    <h3 className="text-base font-bold text-slate-800">No report cards found</h3>
                    <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-5">
                      {searchQuery || selectedMode !== 'ALL'
                        ? 'No past test attempts match the selected filters.'
                        : isTeacherOrAdmin
                        ? `${selectedStudent?.name || 'This student'} has not completed any mock tests yet.`
                        : `You haven’t completed any ${targetExam === 'JEE_MAINS' ? 'JEE Mains' : targetExam === 'GATE' ? 'GATE' : 'mock'} tests yet. Take a sample or custom test to see your report cards here!`}
                    </p>
                    {!isTeacherOrAdmin && (
                      <Link
                        to={isAcademics ? '/academics/test-series' : '/test-series'}
                        className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition"
                      >
                        Take Your First Mock Test
                      </Link>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {filteredReportCards.map((rc) => {
                      const percent = rc.maxMarks > 0 ? (rc.score / rc.maxMarks) * 100 : 0;
                      const avgQTime =
                        rc.totalQuestions > 0 ? Math.round(rc.timeTakenSeconds / rc.totalQuestions) : 0;

                      return (
                        <div
                          key={rc.id}
                          className="py-4 sm:py-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 sm:gap-4 hover:bg-slate-50/60 p-2 sm:p-3 rounded-2xl transition w-full min-w-0 overflow-hidden"
                        >
                          <div className="space-y-1.5 min-w-0 w-full flex-1">
                            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-extrabold tracking-wide border ${
                                  rc.examCategory === 'JEE_MAINS'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : rc.examCategory === 'IIT_JAM'
                                    ? 'bg-violet-50 text-violet-800 border-violet-200'
                                    : rc.examCategory === 'OTHER'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                }`}
                              >
                                {rc.examCategory === 'JEE_MAINS' ? '⚛️ JEE Mains' : rc.examCategory === 'IIT_JAM' ? '🔬 IIT JAM' : rc.examCategory === 'OTHER' ? '📚 Other' : '🎓 GATE'}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wide ${
                                  rc.mode === 'EXAM'
                                    ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                    : 'bg-purple-50 text-purple-700 border border-purple-200'
                                }`}
                              >
                                {rc.mode}
                              </span>
                              <span className="text-[11px] sm:text-xs text-slate-400 flex items-center gap-1 font-medium">
                                <Calendar className="w-3.5 h-3.5" />
                                {new Date(rc.submittedAt).toLocaleDateString(undefined, {
                                  year: 'numeric',
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                              <span className="text-slate-300">•</span>
                              <span className="text-[11px] sm:text-xs text-slate-500 flex items-center gap-1 font-medium">
                                <Clock className="w-3.5 h-3.5" />
                                {formatDurationHuman(rc.timeTakenSeconds)}
                              </span>
                              {avgQTime > 0 && (
                                <>
                                  <span className="text-slate-300 hidden sm:inline">•</span>
                                  <span className="text-[11px] sm:text-xs text-blue-600 font-medium hidden sm:inline">
                                    ⏱ ~{Math.floor(avgQTime / 60)}m {avgQTime % 60}s / Q
                                  </span>
                                </>
                              )}
                            </div>

                            <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                              {rc.testTitle}
                            </h3>

                            <div className="flex items-center gap-2 sm:gap-3 text-xs font-medium pt-0.5 flex-wrap">
                              <span className="text-emerald-700 font-bold">{rc.correctCount} Correct</span>
                              <span className="text-slate-300">/</span>
                              <span className="text-red-600 font-bold">{rc.incorrectCount} Incorrect</span>
                              <span className="text-slate-300">/</span>
                              <span className="text-slate-500">{rc.unattemptedCount} Unattempted</span>
                              {rc.facultyGrading && rc.facultyGrading.objectiveMaxMarks > 0 && rc.facultyGrading.descriptiveMaxMarks > 0 && (
                                <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-extrabold">
                                  MCQ: {rc.facultyGrading.objectiveScore}/{rc.facultyGrading.objectiveMaxMarks} + Written: {rc.facultyGrading.writtenScore}/{rc.facultyGrading.descriptiveMaxMarks}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Score metrics & action buttons - Stacked & responsive on mobile */}
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-6 w-full md:w-auto justify-between md:justify-end border-t md:border-t-0 pt-2.5 md:pt-0 border-slate-100 min-w-0">
                            <div className="flex items-center justify-between sm:flex-col sm:items-end gap-1 min-w-0 flex-wrap">
                              <span className="text-lg sm:text-xl font-extrabold text-slate-900">
                                {(Number(rc.score) || 0).toFixed(2)}
                                <span className="text-xs font-semibold text-slate-400"> / {Number(rc.maxMarks) || 0}</span>
                              </span>
                              <span
                                className={`text-xs font-bold ${
                                  percent >= 60 ? 'text-emerald-600' : percent >= 35 ? 'text-amber-600' : 'text-red-500'
                                }`}
                              >
                                {(Number(percent) || 0).toFixed(1)}% Score • {(Number(rc.accuracy) || 0).toFixed(0)}% Acc
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end min-w-0">
                              <button
                                disabled={loadingDetailId === rc.id || loadingRetestId === rc.id}
                                onClick={() => handleOpenDetail(rc)}
                                className={`relative overflow-hidden w-full sm:w-auto px-3 py-2 rounded-xl text-xs font-bold transition shadow-xs cursor-pointer text-center sm:whitespace-nowrap flex items-center justify-center gap-2 ${
                                  loadingDetailId === rc.id
                                    ? 'bg-slate-800 text-white cursor-wait scale-[0.98]'
                                    : 'bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700'
                                }`}
                              >
                                {loadingDetailId === rc.id ? (
                                  <ActionButtonLoadingContent tone="indigo" label="Opening Report..." size="xs" />
                                ) : (
                                  <span>{isTeacherOrAdmin ? 'Inspect Full Report & Answers →' : 'View Report & Solutions →'}</span>
                                )}
                              </button>

                              {isTeacherOrAdmin && rc.answerSheetSubmission && (() => {
                                const sub = rc.answerSheetSubmission;
                                const deadlineMs = sub.uploadDeadlineAt
                                  ? new Date(sub.uploadDeadlineAt).getTime()
                                  : 0;
                                const isExpired =
                                  sub.status === 'EXPIRED' ||
                                  (sub.status === 'PENDING' && deadlineMs > 0 && nowMs > deadlineMs);
                                const isGraded =
                                  sub.status === 'FINALIZED' &&
                                  sub.teacherScore !== null &&
                                  sub.teacherScore !== undefined;
                                return (
                                  <button
                                    type="button"
                                    onClick={() => setInspectSheetCard(rc)}
                                    className={`w-full sm:w-auto px-3 py-2 rounded-xl text-xs font-bold transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer shrink-0 border sm:whitespace-nowrap text-center ${
                                      isGraded
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                        : sub.status === 'FINALIZED'
                                        ? 'bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700'
                                        : isExpired
                                        ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                                        : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                                    }`}
                                  >
                                    <FileText className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                      {isGraded
                                        ? `Sheet Graded (${sub.teacherScore})`
                                        : sub.status === 'FINALIZED'
                                        ? 'View Answer Sheet'
                                        : isExpired
                                        ? 'Not Uploaded'
                                        : 'Sheet Uploading...'}
                                    </span>
                                  </button>
                                );
                              })()}

                              {!isTeacherOrAdmin && rc.answerSheetSubmission && (() => {
                                const sub = rc.answerSheetSubmission;
                                const remainingMs = Math.max(
                                  0,
                                  new Date(sub.uploadDeadlineAt).getTime() - nowMs
                                );
                                if (sub.status === 'PENDING' && remainingMs > 0) {
                                  const totalSec = Math.ceil(remainingMs / 1000);
                                  const mins = Math.floor(totalSec / 60);
                                  const secs = totalSec % 60;
                                  const timeText = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => setStudentUploadCard(rc)}
                                      className="flex-1 sm:flex-none px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-extrabold transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap animate-pulse"
                                      title="Resume uploading your written answer sheet before the timer expires"
                                    >
                                      <Upload className="w-3.5 h-3.5 shrink-0" />
                                      <span>Upload Sheet ({timeText})</span>
                                    </button>
                                  );
                                }
                                if (sub.status === 'FINALIZED') {
                                  return (
                                    <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto min-w-0">
                                      <span className="px-3 py-2 rounded-xl text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5 min-w-0 max-w-full">
                                        <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                                        <span className="truncate">
                                          {sub.teacherScore !== null && sub.teacherScore !== undefined
                                            ? `Sheet Graded (${sub.teacherScore})`
                                            : 'Sheet Uploaded'}
                                        </span>
                                      </span>
                                      {sub.checkedFile && (
                                        <button
                                          type="button"
                                          onClick={() => setViewingCheckedCard(rc)}
                                          className="flex-1 sm:flex-none px-3 py-2 rounded-xl text-xs font-extrabold bg-indigo-600 hover:bg-indigo-700 text-white transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                                        >
                                          <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                                          <span>View Checked Sheet</span>
                                        </button>
                                      )}
                                    </div>
                                  );
                                }
                                return (
                                  <span className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-500 border border-slate-200 flex items-center gap-1.5 shrink-0">
                                    <Clock className="w-3.5 h-3.5" />
                                    <span>Upload Expired</span>
                                  </span>
                                );
                              })()}

                              {!isTeacherOrAdmin && (
                                <button
                                  disabled={loadingRetestId === rc.id || loadingDetailId === rc.id}
                                  onClick={() => handleRetestFullTest(rc)}
                                  className={`relative overflow-hidden flex-1 sm:flex-none px-3.5 py-2 rounded-xl text-xs font-bold transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                                    loadingRetestId === rc.id
                                      ? 'bg-slate-900 text-white cursor-wait scale-[0.98]'
                                      : 'bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-60'
                                  }`}
                                >
                                  {loadingRetestId === rc.id ? (
                                    <ActionButtonLoadingContent tone="indigo" label="Preparing Retest..." size="xs" />
                                  ) : (
                                    <>
                                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                      <span>Retest</span>
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ─────────────────────────────────────────────────────────────
              TAB 2: WEAKNESS & ANALYTICS
              ───────────────────────────────────────────────────────────── */}
          {activeTab === 'analytics' && (
            <div className="space-y-6">
              {/* Trend Chart Section */}
              <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <TrendingUp className="w-5 h-5 text-indigo-600" />
                      Score & Accuracy Progression Trend
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Track your performance improvement across consecutive test attempts.
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-semibold">
                    <span className="flex items-center gap-1.5 text-indigo-600">
                      <span className="w-3 h-3 rounded-full bg-indigo-600" /> Score %
                    </span>
                    <span className="flex items-center gap-1.5 text-emerald-600">
                      <span className="w-3 h-3 rounded-full bg-emerald-500" /> Accuracy %
                    </span>
                  </div>
                </div>

                {analytics && analytics.trends.length > 0 ? (
                  <div className="mt-4 overflow-x-auto pb-2">
                    <div className="h-52 min-w-full w-max relative flex items-end gap-3 pt-16 pb-2 border-b border-slate-200 px-1">
                      {analytics.trends.map((pt, idx) => {
                        const scoreHeight = Math.max(8, Math.min(100, pt.scorePercent));
                        const accHeight = Math.max(8, Math.min(100, pt.accuracy));
                        return (
                          <div key={idx} className="flex-1 min-w-[42px] flex flex-col items-center h-full justify-end group relative">
                            {/* Hover Tooltip */}
                            <div className="absolute -top-12 bg-slate-900 text-white text-[10px] rounded-lg p-2 whitespace-nowrap opacity-0 group-hover:opacity-100 transition pointer-events-none z-20 shadow-lg">
                              <p className="font-bold">{pt.testTitle}</p>
                              <p>Score: {pt.scorePercent}% • Acc: {pt.accuracy}%</p>
                            </div>

                            <div className="w-full flex items-end justify-center gap-1 h-full">
                              <div
                                style={{ height: `${scoreHeight}%` }}
                                className="w-3 sm:w-5 bg-indigo-600 rounded-t-md transition-all group-hover:bg-indigo-500"
                              />
                              <div
                                style={{ height: `${accHeight}%` }}
                                className="w-3 sm:w-5 bg-emerald-500 rounded-t-md transition-all group-hover:bg-emerald-400"
                              />
                            </div>
                            <span className="text-[10px] text-slate-400 mt-2 truncate w-full text-center">
                              {pt.date}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="py-12 text-center text-xs text-slate-400">
                    Complete at least one test to visualize your score progression.
                  </div>
                )}
              </div>

              {/* Priority Revision Topics Callout */}
              {analytics && analytics.weakTopics.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-3xl p-6 text-amber-900 space-y-4">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                    <h3 className="font-bold text-sm sm:text-base">
                      Priority Revision Required ({analytics.weakTopics.length} Weak Topics &lt; 50% Accuracy)
                    </h3>
                  </div>
                  <p className="text-xs text-amber-800 leading-relaxed">
                    Based on your test attempts, you are dropping marks frequently in these topics. Launch a targeted practice session right now to build mastery:
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {analytics.weakTopics.map((wt, i) => (
                      <div
                        key={i}
                        className="p-3.5 bg-white rounded-2xl border border-amber-200 shadow-xs flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <span className="text-[10px] font-bold text-slate-400 uppercase block truncate">
                            {wt.subject}
                          </span>
                          <h4 className="text-xs font-bold text-slate-900 truncate">{wt.topic}</h4>
                          <span className="text-[11px] font-bold text-red-600">
                            {wt.accuracy}% Accuracy ({wt.correct}/{wt.attempted} correct)
                          </span>
                        </div>
                        {!isTeacherOrAdmin && (
                          <button
                            onClick={() => handlePracticeTopic(wt.subject, wt.topic)}
                            className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition shrink-0 flex items-center gap-1 cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            Practice
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Subject & Topic Mastery Table */}
              <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs p-3.5 sm:p-6 space-y-4">
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Target className="w-5 h-5 text-indigo-600" />
                  Subject & Topic Mastery Breakdown
                </h2>

                {analytics && analytics.subjectMastery.length > 0 ? (
                  <div className="space-y-4">
                    {analytics.subjectMastery.map((sub) => (
                      <div key={sub.subject} className="border border-slate-200 rounded-2xl overflow-hidden">
                        <div className="bg-slate-50 p-4 flex items-center justify-between flex-wrap gap-3 border-b border-slate-200">
                          <div>
                            <span className="text-xs text-slate-400 font-bold uppercase tracking-wider block">Subject</span>
                            <h3 className="text-base font-bold text-slate-900">{sub.subject}</h3>
                          </div>
                          <div className="flex items-center gap-3">
                            <span
                              className={`px-3 py-1 rounded-full text-xs font-bold ${
                                sub.status === 'STRONG'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : sub.status === 'MODERATE'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-red-100 text-red-800'
                              }`}
                            >
                              {sub.status}: {sub.accuracy}% Accuracy
                            </span>
                          </div>
                        </div>

                        <div className="divide-y divide-slate-100">
                          {sub.topics.map((top) => (
                            <div
                              key={top.topic}
                              className="p-3.5 sm:px-5 flex items-center justify-between flex-wrap gap-3 hover:bg-slate-50/50"
                            >
                              <div className="min-w-0 flex-1">
                                <h4 className="text-xs font-bold text-slate-800">{top.topic}</h4>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 mt-0.5">
                                  <span>{top.attempted} attempted</span>
                                  <span>•</span>
                                  <span className="text-emerald-700 font-semibold">{top.correct} correct</span>
                                  <span>•</span>
                                  <span className="text-red-600 font-semibold">{top.incorrect} wrong</span>
                                  {top.avgTimeSeconds > 0 && (
                                    <>
                                      <span>•</span>
                                      <span className="text-blue-600 font-medium">⏱ ~{top.avgTimeSeconds}s / Q</span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-3 shrink-0">
                                <span
                                  className={`px-2.5 py-0.5 rounded text-[10px] font-bold ${
                                    top.status === 'STRONG'
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : top.status === 'MODERATE'
                                      ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                      : 'bg-red-50 text-red-700 border border-red-200'
                                  }`}
                                >
                                  {top.accuracy}%
                                </span>
                                {!isTeacherOrAdmin && (
                                  <button
                                    onClick={() => handlePracticeTopic(sub.subject, top.topic)}
                                    className="px-3 py-1 bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                                  >
                                    <Play className="w-3 h-3 fill-current" />
                                    Practice
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 text-center py-8">
                    Take tests to see subject & topic mastery analysis.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ─────────────────────────────────────────────────────────────
              TAB 3: MISTAKE NOTEBOOK
              ───────────────────────────────────────────────────────────── */}
          {activeTab === 'mistakes' && (
            <div className="space-y-6">
              {/* Action & Filter Header */}
              <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <Flame className="w-5 h-5 text-amber-500" />
                    {isTeacherOrAdmin ? 'Student Mistake Notebook' : 'Automatic Mistake Notebook'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isTeacherOrAdmin
                      ? 'Questions answered incorrectly by this student across submitted mock tests.'
                      : 'Questions answered incorrectly in tests are captured here. Retest and master them to cement your concepts.'}
                  </p>
                </div>

                {!isTeacherOrAdmin && (
                  <div className="flex items-center gap-3 w-full md:w-auto">
                    <button
                      onClick={() => handleRetestMistakes(filteredMistakes.filter((m) => m.status === 'NEEDS_REVIEW'))}
                      disabled={launchingMistakes || filteredMistakes.filter((m) => m.status === 'NEEDS_REVIEW').length === 0}
                      className={`relative overflow-hidden w-full md:w-auto px-5 py-2.5 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition shadow-md cursor-pointer ${
                        launchingMistakes ? 'bg-slate-900 cursor-wait scale-[0.98]' : 'bg-indigo-600 hover:bg-indigo-700'
                      }`}
                    >
                      {launchingMistakes ? (
                        <ActionButtonLoadingContent tone="indigo" label="Launching Retest..." size="xs" />
                      ) : (
                        <>
                          <Play className="w-4 h-4 fill-current" />
                          <span>Retest My Mistakes ({filteredMistakes.filter((m) => m.status === 'NEEDS_REVIEW').length})</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* Filters row */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200">
                <div className="flex items-center gap-2 flex-wrap">
                  {(['ALL', 'NEEDS_REVIEW', 'MASTERED', 'MOST_MISSED'] as MistakeFilter[]).map((f) => (
                    <button
                      key={f}
                      onClick={() => setMistakeFilter(f)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        mistakeFilter === f
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {f === 'ALL'
                        ? 'All Mistakes'
                        : f === 'NEEDS_REVIEW'
                        ? 'Needs Review'
                        : f === 'MASTERED'
                        ? 'Mastered'
                        : 'Most Missed (2+)'}
                    </button>
                  ))}
                </div>

                {mistakeSubjects.length > 0 && (
                  <select
                    value={selectedMistakeSubject}
                    onChange={(e) => setSelectedMistakeSubject(e.target.value)}
                    className="w-full sm:w-auto max-w-full min-w-0 bg-slate-50 border border-slate-200 text-slate-700 text-xs font-medium rounded-xl px-3 py-1.5 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="ALL">All Subjects</option>
                    {mistakeSubjects.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                )}
              </div>

              {/* Mistakes List */}
              {filteredMistakes.length === 0 ? (
                <div className="py-16 text-center border-2 border-dashed border-slate-200 rounded-3xl bg-white p-6">
                  <CheckCircle className="w-12 h-12 text-emerald-400 mx-auto mb-3" />
                  <h3 className="text-base font-bold text-slate-800">No mistakes in this filter!</h3>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
                    {mistakeFilter === 'NEEDS_REVIEW'
                      ? 'Awesome work! You have no pending mistakes needing review.'
                      : 'No questions match the current filter.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredMistakes.map((m) => {
                    const isExpanded = expandedMistakes.has(m.id);
                    const q = m.questionSnapshotJson;
                    if (!q) return null;
                    const qContent = q.question || (q as any).questionText || '';

                    return (
                      <div
                        key={m.id}
                        className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
                      >
                        <div className="p-4 sm:p-5 flex flex-col sm:flex-row items-stretch sm:items-start justify-between gap-3 sm:gap-4">
                          <div className="space-y-2 flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  m.status === 'MASTERED'
                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                    : 'bg-red-100 text-red-800 border border-red-200'
                                }`}
                              >
                                {m.status === 'MASTERED' ? '✓ Mastered' : 'Needs Review'}
                              </span>

                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1">
                                <RotateCcw className="w-3 h-3" />
                                Missed {m.wrongCount} time{m.wrongCount > 1 ? 's' : ''}
                              </span>

                              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                {m.subject}
                              </span>

                              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600">
                                {m.topic}
                              </span>
                            </div>

                            <div className="text-sm font-medium text-slate-800 leading-relaxed pt-1">
                              <RichContent content={qContent} />
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {!isTeacherOrAdmin && (
                              <button
                                onClick={() => handleToggleMistakeStatus(m)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                                  m.status === 'MASTERED'
                                    ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                                }`}
                              >
                                {m.status === 'MASTERED' ? 'Mark Needs Review' : '✓ Mark Mastered'}
                              </button>
                            )}

                            <button
                              onClick={() => toggleMistakeExpand(m.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                            >
                              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>

                        {/* Collapsible Solution Box */}
                        {isExpanded && (
                          <div className="p-4 sm:p-5 border-t border-slate-100 bg-slate-50 space-y-4">
                            {/* Visuals */}
                            {q.imageUrl && (
                              <div className="max-w-md">
                                <QuestionImage src={q.imageUrl} alt="Diagram" />
                              </div>
                            )}

                            {q.options && q.options.length > 0 && (
                              <div className="space-y-1.5">
                                <span className="text-xs font-bold text-slate-500 block">Options:</span>
                                {q.options.map((opt, idx) => (
                                  <div
                                    key={idx}
                                    className="p-2 rounded-lg bg-white border border-slate-200 text-xs flex items-start gap-2"
                                  >
                                    <span className="font-bold shrink-0">{String.fromCharCode(65 + idx)}.</span>
                                    <div className="flex-1 min-w-0">
                                      <RichContent content={opt} />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}

                            <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-100 space-y-1.5 text-xs text-indigo-950">
                              <span className="font-bold text-indigo-900 block">Official Solution:</span>
                              <RichContent content={q.solution || (q as any).explanation || (q as any).detailedSolution || (q as any).solutionText || (q as any).rationale || 'No detailed solution stored.'} />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ─────────────────────────────────────────────────────────────
              TAB 4: BOOKMARKS
              ───────────────────────────────────────────────────────────── */}
          {activeTab === 'bookmarks' && (
            <div className="space-y-6">
              <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <Bookmark className="w-5 h-5 text-indigo-600" />
                    Bookmarked Revision Bank
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Questions you pinned for quick revision from test reviews or the question bank.
                  </p>
                </div>

                <div className="flex items-center gap-3 w-full md:w-auto">
                  <button
                    onClick={() => handlePracticeBookmarks(filteredBookmarks)}
                    disabled={launchingBookmarks || filteredBookmarks.length === 0}
                    className={`relative overflow-hidden w-full md:w-auto px-5 py-2.5 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition shadow-md cursor-pointer ${
                      launchingBookmarks ? 'bg-slate-900 cursor-wait scale-[0.98]' : 'bg-indigo-600 hover:bg-indigo-700'
                    }`}
                  >
                    {launchingBookmarks ? (
                      <ActionButtonLoadingContent tone="indigo" label="Opening Practice..." size="xs" />
                    ) : (
                      <>
                        <Play className="w-4 h-4 fill-current" />
                        <span>Practice Bookmarked Questions ({filteredBookmarks.length})</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {bookmarkSubjects.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200">
                  <span className="text-xs font-bold text-slate-700">Filter by Subject:</span>
                  <select
                    value={selectedBookmarkSubject}
                    onChange={(e) => setSelectedBookmarkSubject(e.target.value)}
                    className="w-full sm:w-auto max-w-full min-w-0 bg-slate-50 border border-slate-200 text-slate-700 text-xs font-medium rounded-xl px-3 py-1.5 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="ALL">All Subjects</option>
                    {bookmarkSubjects.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              )}

              {bookmarks.length === 0 ? (
                <div className="py-16 text-center border-2 border-dashed border-slate-200 rounded-3xl bg-white p-6">
                  <Bookmark className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                  <h3 className="text-base font-bold text-slate-800">No bookmarked questions yet</h3>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-4">
                    Click the bookmark icon on any question during or after completing a test to save it here for fast revision.
                  </p>
                  <Link
                    to={isAcademics ? '/academics/test-series' : '/test-series'}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition"
                  >
                    Start a Practice Test
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredBookmarks.map((b) => {
                    const isExpanded = expandedBookmarks.has(b.id);
                    const q = b.questionSnapshotJson;
                    if (!q) return null;
                    const bContent = q.question || (q as any).questionText || '';

                    return (
                      <div
                        key={b.id}
                        className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
                      >
                        <div className="p-4 sm:p-5 flex flex-col sm:flex-row items-stretch sm:items-start justify-between gap-3 sm:gap-4">
                          <div className="space-y-2 flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                {b.subject}
                              </span>
                              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600">
                                {b.topic}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                Saved {new Date(b.createdAt).toLocaleDateString()}
                              </span>
                            </div>

                            <div className="text-sm font-medium text-slate-800 leading-relaxed pt-1">
                              <RichContent content={bContent} />
                            </div>

                            {/* Note snippet or editor */}
                            {editingNoteId === b.id ? (
                              <div className="flex flex-wrap items-center gap-2 mt-2">
                                <input
                                  type="text"
                                  value={noteDraft}
                                  onChange={(e) => setNoteDraft(e.target.value)}
                                  placeholder="Add a short personal note..."
                                  className="text-xs px-3 py-1.5 border border-slate-300 rounded-lg flex-1 min-w-[160px]"
                                />
                                <button
                                  onClick={async () => {
                                    try {
                                      await updateBookmarkNoteApi(b.id, noteDraft);
                                      setBookmarks((prev) =>
                                        prev.map((item) => (item.id === b.id ? { ...item, note: noteDraft } : item))
                                      );
                                      setEditingNoteId(null);
                                    } catch {
                                      alert('Failed to save note.');
                                    }
                                  }}
                                  className="px-3 py-1.5 bg-indigo-600 text-white text-xs font-bold rounded-lg cursor-pointer shrink-0"
                                >
                                  Save Note
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2 text-xs text-slate-600 mt-2">
                                <span className="italic">
                                  {b.note ? `Note: "${b.note}"` : 'No note attached.'}
                                </span>
                                <button
                                  onClick={() => {
                                    setEditingNoteId(b.id);
                                    setNoteDraft(b.note || '');
                                  }}
                                  className="text-indigo-600 hover:underline text-[11px] font-bold cursor-pointer"
                                >
                                  {b.note ? 'Edit Note' : '+ Add Note'}
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              onClick={async () => {
                                await toggleBookmarkApi(q);
                                setBookmarks((prev) => prev.filter((item) => item.id !== b.id));
                              }}
                              className="p-1.5 rounded-lg text-amber-600 hover:text-red-600 hover:bg-slate-100 transition cursor-pointer"
                              title="Remove Bookmark"
                            >
                              <Bookmark className="w-4 h-4 fill-current" />
                            </button>

                            <button
                              onClick={() => toggleBookmarkExpand(b.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                            >
                              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>

                        {/* Collapsible Solution */}
                        {isExpanded && (
                          <div className="p-4 sm:p-5 border-t border-slate-100 bg-slate-50 space-y-3 text-xs">
                            {q.options && (
                              <div className="space-y-1">
                                <span className="font-bold text-slate-500">Options:</span>
                                {q.options.map((opt, idx) => (
                                  <div key={idx} className="p-2 bg-white rounded border border-slate-200">
                                    <span className="font-bold mr-1">{String.fromCharCode(65 + idx)}.</span>
                                    <RichContent content={opt} />
                                  </div>
                                ))}
                              </div>
                            )}
                            <div className="p-3 bg-indigo-50 border border-indigo-100 rounded-xl text-indigo-950 space-y-1">
                              <span className="font-bold text-indigo-900 block">Solution:</span>
                              <RichContent content={q.solution || (q as any).explanation || (q as any).detailedSolution || (q as any).solutionText || (q as any).rationale || 'No detailed solution stored.'} />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB: MY PERSONAL TEST SERIES */}
          {activeTab === 'personal-series' && (
            <div className="space-y-6">
              {/* Header Banner */}
              <div className="bg-gradient-to-r from-indigo-900 via-slate-900 to-indigo-950 rounded-3xl p-6 sm:p-8 text-white flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-md border border-indigo-800/40">
                <div className="space-y-2 max-w-xl">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                    ₹299 Full Pro Pass Feature
                  </div>
                  <h2 className="text-2xl font-black tracking-tight text-white">
                    My Personal Test Series
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    Custom tests crafted by you using the Question Bank and Custom Test Builder. Retake them anytime in authentic CBT exam or practice mode.
                  </p>
                </div>
                <button
                  onClick={() => navigate('/custom-builder')}
                  className="px-5 py-3 rounded-2xl bg-indigo-500 hover:bg-indigo-600 active:bg-indigo-700 text-white font-bold text-xs sm:text-sm shadow-md transition-all flex items-center gap-2 shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Build New Custom Test</span>
                </button>
              </div>

              {loadingPersonal ? (
                <div className="bg-white rounded-3xl p-12 border border-slate-200/80 flex flex-col items-center justify-center gap-3">
                  <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
                  <p className="text-xs font-bold text-slate-600">Loading your personal test series...</p>
                </div>
              ) : personalTests.length === 0 ? (
                <div className="bg-white rounded-3xl p-10 sm:p-14 border border-slate-200/80 text-center space-y-4">
                  <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto border border-indigo-100">
                    <Layers className="w-8 h-8" />
                  </div>
                  <div className="space-y-1 max-w-md mx-auto">
                    <h3 className="text-lg font-bold text-slate-900">No Personal Tests Saved Yet</h3>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Use the Custom Test Builder to select specific subjects, question types, and difficulty levels, then click "Save to My Personal Test Series" to practice here anytime.
                    </p>
                  </div>
                  <button
                    onClick={() => navigate('/custom-builder')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Create Your First Test
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {personalTests.map((t) => (
                    <div
                      key={t.id}
                      className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs hover:border-indigo-300 hover:shadow-md transition flex flex-col justify-between space-y-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                              t.examCategory === 'JEE_MAINS'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : t.examCategory === 'IIT_JAM'
                                ? 'bg-violet-50 text-violet-800 border-violet-200'
                                : t.examCategory === 'OTHER'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            }`}>
                              {t.examCategory === 'JEE_MAINS' ? '⚛️ JEE Mains' : t.examCategory === 'IIT_JAM' ? '🔬 IIT JAM' : t.examCategory === 'OTHER' ? '📚 Other' : '🎓 GATE'}
                            </span>
                            <span className="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                              {t.category || 'CUSTOM'}
                            </span>
                          </div>
                          <button
                            onClick={() => handleDeletePersonalTest(t.id, t.title)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer"
                            title="Delete Test"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        <div>
                          <h4 className="font-bold text-sm text-slate-900 line-clamp-1">{t.title}</h4>
                          <p className="text-xs text-slate-500 line-clamp-2 mt-1">
                            {t.description || 'Personal custom test paper created from Question Bank.'}
                          </p>
                        </div>
                        <div className="grid grid-cols-3 gap-2 py-2 border-y border-slate-100 text-center">
                          <div>
                            <span className="block text-[10px] text-slate-400 font-semibold uppercase">Questions</span>
                            <span className="font-bold text-xs text-slate-800">{t.totalQuestions}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-slate-400 font-semibold uppercase">Total Marks</span>
                            <span className="font-bold text-xs text-slate-800">{t.totalMarks}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] text-slate-400 font-semibold uppercase">Duration</span>
                            <span className="font-bold text-xs text-slate-800">{t.durationMinutes}m</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          disabled={launchingTestId === t.id}
                          onClick={() => handleLaunchPersonalTest(t.id, 'exam')}
                          className={`relative overflow-hidden flex-1 py-2.5 px-3 rounded-xl text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer disabled:opacity-60 ${
                            launchingPersonalAction?.id === t.id && launchingPersonalAction?.mode === 'exam'
                              ? 'bg-slate-900 cursor-wait scale-[0.98]'
                              : 'bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800'
                          }`}
                        >
                          {launchingPersonalAction?.id === t.id && launchingPersonalAction?.mode === 'exam' ? (
                            <ActionButtonLoadingContent tone="indigo" label="Loading Test..." size="xs" />
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5" />
                              <span>CBT Exam</span>
                            </>
                          )}
                        </button>
                        <button
                          disabled={launchingTestId === t.id}
                          onClick={() => handleLaunchPersonalTest(t.id, 'practice')}
                          className={`relative overflow-hidden flex-1 py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60 ${
                            launchingPersonalAction?.id === t.id && launchingPersonalAction?.mode === 'practice'
                              ? 'bg-slate-800 text-white cursor-wait scale-[0.98]'
                              : 'bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700'
                          }`}
                        >
                          {launchingPersonalAction?.id === t.id && launchingPersonalAction?.mode === 'practice' ? (
                            <ActionButtonLoadingContent tone="indigo" label="Opening..." size="xs" />
                          ) : (
                            <span>Practice</span>
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          </>
          )}
        </main>
      )}

      {/* Student Resume Answer Sheet Upload Modal (Survives Browser Close / Network Drop) */}
      {!isTeacherOrAdmin && studentUploadCard && studentUploadCard.answerSheetSubmission && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto"
          onClick={() => setStudentUploadCard(null)}
        >
          <div
            className="w-full max-w-3xl bg-white rounded-3xl border border-slate-200 shadow-2xl p-4 sm:p-6 space-y-4 my-auto max-h-[92vh] overflow-y-auto relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-600">
                  Resume Answer Sheet Upload
                </span>
                <h3 className="text-base sm:text-lg font-black text-slate-900">
                  {studentUploadCard.testTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setStudentUploadCard(null)}
                aria-label="Close upload modal"
                className="p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <Suspense
              fallback={
                <div className="p-8 flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
                  <span>Loading Answer Sheet Uploader...</span>
                </div>
              }
            >
              <AnswerSheetUploader
                submissionId={studentUploadCard.answerSheetSubmission.id}
                testTitle={studentUploadCard.testTitle}
                initialDeadlineAt={studentUploadCard.answerSheetSubmission.uploadDeadlineAt}
                initialStatus={studentUploadCard.answerSheetSubmission.status}
                onFinalized={(updatedSub) => {
                  clearDashboardHomeCache();
                  setReportCards((prev) =>
                    prev.map((item) =>
                      item.id === studentUploadCard.id
                        ? { ...item, answerSheetSubmission: updatedSub }
                        : item
                    )
                  );
                  setStudentUploadCard((prev) =>
                    prev ? { ...prev, answerSheetSubmission: updatedSub } : null
                  );
                }}
              />
            </Suspense>
          </div>
        </div>
      )}

      {/* Faculty & Admin Single Answer Sheet Inspection Modal (Lazy Loaded) */}
      {isTeacherOrAdmin && inspectSheetCard && inspectSheetCard.answerSheetSubmission && (
        <Suspense fallback={null}>
          <AnswerSheetReviewModal
            isOpen={Boolean(inspectSheetCard)}
            onClose={() => setInspectSheetCard(null)}
            testTitle={inspectSheetCard.testTitle}
            singleSubmission={inspectSheetCard.answerSheetSubmission}
            singleStudentName={selectedStudent?.name || 'Student'}
            singleStudentEmail={selectedStudent?.email || ''}
            singleScore={inspectSheetCard.score}
            singleMaxMarks={inspectSheetCard.maxMarks}
            onReviewSaved={(subId, teacherScore, teacherRemarks, updatedReport) => {
              setReportCards((prev) =>
                prev.map((item) =>
                  item.answerSheetSubmission?.id === subId
                    ? {
                        ...item,
                        score: updatedReport ? updatedReport.score : item.score,
                        accuracy: updatedReport ? updatedReport.accuracy : item.accuracy,
                        facultyGrading: updatedReport ? updatedReport.facultyGrading : item.facultyGrading,
                        answerSheetSubmission: {
                          ...item.answerSheetSubmission,
                          teacherScore,
                          teacherRemarks,
                          reviewedAt: new Date().toISOString(),
                        },
                      }
                    : item
                )
              );
              setInspectSheetCard((prev) =>
                prev && prev.answerSheetSubmission?.id === subId
                  ? {
                      ...prev,
                      score: updatedReport ? updatedReport.score : prev.score,
                      accuracy: updatedReport ? updatedReport.accuracy : prev.accuracy,
                      facultyGrading: updatedReport ? updatedReport.facultyGrading : prev.facultyGrading,
                      answerSheetSubmission: {
                        ...prev.answerSheetSubmission,
                        teacherScore,
                        teacherRemarks,
                        reviewedAt: new Date().toISOString(),
                      },
                    }
                  : prev
              );
            }}
          />
        </Suspense>
      )}

      {/* Student Checked Answer Sheet Viewer Modal */}
      {!isTeacherOrAdmin && viewingCheckedCard && viewingCheckedCard.answerSheetSubmission && (
        <Suspense fallback={null}>
          <CheckedSheetViewerModal
            isOpen={Boolean(viewingCheckedCard)}
            onClose={() => setViewingCheckedCard(null)}
            submissionId={viewingCheckedCard.answerSheetSubmission.id}
            testTitle={viewingCheckedCard.testTitle}
            checkedFile={viewingCheckedCard.answerSheetSubmission.checkedFile}
            teacherScore={viewingCheckedCard.answerSheetSubmission.teacherScore}
            maxMarks={viewingCheckedCard.maxMarks}
            teacherRemarks={viewingCheckedCard.answerSheetSubmission.teacherRemarks}
          />
        </Suspense>
      )}
    </div>
  );
}
