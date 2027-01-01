import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Navbar from '../components/Navbar';
import { AuthGateModal } from '../components/AuthGate';
import { ActionButtonLoadingContent } from '../components/ActionWaveLoader';
import { TestCardsSkeleton } from '../components/MobileSkeletons';
import QuickStartSheet from '../components/QuickStartSheet';
import { useAuth } from '../context/AuthContext';
import {
  fetchOfficialTestSeriesApi,
  fetchOfficialTestByIdApi,
  uploadOfficialTestSeriesApi,
  updateTestSeriesApi,
  deleteTestSeriesApi,
  toggleOfficialTestAccessApi,
  uploadTestRevisionNotesApi,
  deleteTestRevisionNotesApi,
  getTestRevisionNotesUrl,
  fetchPricingPlansApi,
  fetchReportCardsApi,
  getCachedOfficialTestSeries,
  invalidateOfficialTestSeriesCache,
} from '../utils/api';

const PaymentModal = lazy(() => import('../components/PaymentModal').then((m) => ({ default: m.PaymentModal })));
const AttachDiagramsModal = lazy(() => import('../components/AttachDiagramsModal').then((m) => ({ default: m.AttachDiagramsModal })));
const TestPaperPreviewModal = lazy(() => import('../components/TestPaperPreviewModal').then((m) => ({ default: m.TestPaperPreviewModal })));
const AnswerSheetReviewModal = lazy(() => import('../components/AnswerSheetReviewModal'));
import type { PreviewTestPayload } from '../components/TestPaperPreviewModal';
import type { AcademicClassCode, PricingPlan, SavedReportCard } from '../types';
import { ACADEMIC_CLASS_OPTIONS, formatAcademicClassLabel } from '../utils/academicClasses';
import { hasExamPassAccess, hasRankPushAccess } from '../utils/passAccess';
import { useLivePlanCatalog } from '../utils/useLivePlans';
import {
  Layers,
  Sparkles,
  Clock,
  ShieldCheck,
  Upload,
  Play,
  Trash2,
  Lock,
  Unlock,
  FileJson,
  AlertCircle,
  Loader2,
  X,
  Search,
  CheckCircle,
  GraduationCap,
  Atom,
  Calculator,
  Copy,
  Check,
  Image as ImageIcon,
  Edit3,
  BookOpen,
  Eye,
  Camera,
  FileText,
} from 'lucide-react';
import { buildObjectiveAiPrompt, SCHOOL_SUBJECTIVE_AI_PROMPT } from '../utils/sampleData';
import { getGatePaperBadge } from '../utils/gatePapers';

interface OfficialTestItem {
  id: string;
  title: string;
  description: string | null;
  category: string;
  examCategory?: string;
  gatePaper?: string | null;
  academicClass?: string | null;
  subject: string | null;
  totalQuestions: number;
  totalMarks: number;
  durationMinutes: number;
  creatorRole: string;
  isOfficial?: boolean;
  isFree?: boolean;
  requiresAnswerSheet?: boolean;
  uploadWindowMinutes?: number;
  opensAt?: string | null;
  scheduleClosesAt?: string | null;
  isTimeLocked?: boolean;
  pendingGradingCount?: number;
  hasRevisionNotes?: boolean;
  revisionNotesFileName?: string | null;
  revisionNotesSizeBytes?: number | null;
  matchingReelSlug?: string | null;
  _count?: {
    answerSheetSubmissions: number;
  };
  createdAt: string;
  creator?: {
    name: string;
    email: string;
    avatarUrl?: string | null;
  };
}

function toIstDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const ist = new Date(d.getTime() + 330 * 60_000);
  return ist.toISOString().slice(0, 16);
}

function fromIstDatetimeLocalValue(val: string): string | null {
  if (!val || !val.trim()) return null;
  const d = new Date(`${val.trim()}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function formatIstUnlockLabel(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function inferSubjectFromTitle(title?: string, examCategory?: string): string {
  if (!title) return examCategory === 'JEE_MAINS' ? 'Mathematics' : 'Core Engineering';
  const lower = title.toLowerCase();
  if (lower.includes('mathematics') || lower.includes('maths') || lower.includes('math')) return 'Mathematics';
  if (lower.includes('physics')) return 'Physics';
  if (lower.includes('chemistry')) return 'Chemistry';
  if (lower.includes('artificial intelligence') || lower.includes('ai mock') || lower.includes('search —') || lower.includes('da:')) return 'Artificial Intelligence (AI)';
  if (lower.includes('data structures') || lower.includes('algorithms')) return 'Data Structures & Algorithms';
  if (lower.includes('database') || lower.includes('dbms')) return 'Database Management Systems (DBMS)';
  if (lower.includes('operating system') || lower.includes('os ')) return 'Operating Systems';
  if (lower.includes('computer network') || lower.includes('cn ')) return 'Computer Networks';
  if (lower.includes('theory of computation') || lower.includes('toc')) return 'Theory of Computation';
  if (lower.includes('compiler')) return 'Compiler Design';
  if (lower.includes('digital logic')) return 'Digital Logic';
  if (lower.includes('general aptitude') || lower.includes('aptitude')) return 'General Aptitude';
  if (lower.includes('machine learning') || lower.includes('ml ')) return 'Machine Learning';
  return examCategory === 'JEE_MAINS' ? 'Mathematics' : 'Technical Subject';
}

function isGateMathOrAptitudeTest(item: {
  gatePaper?: string | null;
  subject?: string | null;
  title?: string;
}): boolean {
  const gp = (item.gatePaper || '').toUpperCase();
  const subj = (item.subject || '').toLowerCase();
  const title = (item.title || '').toLowerCase();
  return (
    !gp ||
    gp === 'ENG_MATH' ||
    gp === 'GEN_APT' ||
    gp === 'APTITUDE' ||
    gp === 'ALL' ||
    subj.includes('engineering mathematics') ||
    subj.includes('general aptitude') ||
    subj.includes('probability') ||
    subj.includes('statistics') ||
    subj.includes('linear algebra') ||
    subj.includes('vector space') ||
    subj.includes('calculus') ||
    title.includes('engineering mathematics') ||
    title.includes('general aptitude')
  );
}

function getNormalizedGateSubject(
  item: {
    category?: string;
    examCategory?: string;
    subject?: string | null;
    title?: string;
  },
  section: 'MATH' | 'CORE'
): string {
  const subj = (item.subject || '').trim();
  const lower = `${subj} ${item.title || ''}`.toLowerCase();

  if (section === 'MATH') {
    if (lower.includes('aptitude')) return 'General Aptitude';
    if (lower.includes('probability') || lower.includes('statistics')) return 'Probability & Statistics';
    if (lower.includes('linear algebra') || lower.includes('vector space')) return 'Linear Algebra';
    if (lower.includes('calculus')) return 'Calculus';
    return 'Engineering Mathematics';
  }

  if (item.category === 'FULL_MOCK') return 'Full Mocks';
  if (lower.includes('machine learning')) return 'Machine Learning';
  if (lower.includes('pdsa') || lower.includes('data structures') || lower.includes('algorithms') || lower.includes('programming in python')) {
    return 'PDSA';
  }
  if (lower.includes('artificial intelligence') || subj.toLowerCase() === 'ai') {
    return 'Artificial Intelligence';
  }
  if (lower.includes('database') || lower.includes('dbms')) return 'DBMS';
  return subj || inferSubjectFromTitle(item.title, item.examCategory);
}

interface TestSeriesPageProps {
  portalMode?: 'COMPETITIVE' | 'ACADEMICS';
}

export const TestSeriesPage: React.FC<TestSeriesPageProps> = ({ portalMode = 'COMPETITIVE' }) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const highlightedTestId = searchParams.get('testId');
  const { user, targetExam } = useAuth();
  const isAcademics = portalMode === 'ACADEMICS';

  const isMasterAdmin = user?.role === 'ADMIN' || ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user?.email?.toLowerCase() || '');
  const isTeacher = user?.role === 'TEACHER';
  const isTeacherOrAdmin = isMasterAdmin || isTeacher;
  const onlyPendingGrading = isTeacherOrAdmin && searchParams.get('filter') === 'pending-grading';
  const setPendingGradingFilter = (enabled: boolean) => {
    const next = new URLSearchParams(searchParams);
    if (enabled) {
      next.set('filter', 'pending-grading');
    } else {
      next.delete('filter');
    }
    setSearchParams(next, { replace: true });
  };
  const examQueryParam = searchParams.get('exam');
  const hasBothTracks =
    !isTeacherOrAdmin &&
    Boolean(user?.academicClass) &&
    Boolean(user?.targetExam && (user.targetExam === 'GATE' || user.targetExam === 'JEE_MAINS' || user.targetExam === 'IIT_JAM'));
  // Strict portal isolation: Academics only ever uses 'OTHER'; Competitive uses 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'ALL' (plus 'OTHER' for Dual-Track students)
  const [examFilter, setExamFilter] = useState<'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER' | 'ALL'>(
    isAcademics
      ? 'OTHER'
      : hasBothTracks && examQueryParam === 'OTHER'
      ? 'OTHER'
      : examQueryParam === 'IIT_JAM'
      ? 'IIT_JAM'
      : examQueryParam === 'JEE_MAINS'
      ? 'JEE_MAINS'
      : targetExam === 'JEE_MAINS'
      ? 'JEE_MAINS'
      : targetExam === 'IIT_JAM'
      ? 'IIT_JAM'
      : 'GATE'
  );
  const effectiveAcademics = isAcademics || examFilter === 'OTHER';
  const hasAccess =
    isTeacherOrAdmin ||
    effectiveAcademics ||
    hasExamPassAccess(user, examFilter === 'ALL' ? (targetExam === 'JEE_MAINS' ? 'JEE_MAINS' : targetExam === 'IIT_JAM' ? 'IIT_JAM' : 'GATE') : examFilter);
  const { planMap } = useLivePlanCatalog();
  const jamTestsLivePrice = planMap['jam-complete-pass']?.price ?? 99;
  const jamComboLivePrice = planMap['jam-lectures-combo-pass']?.price ?? 299;
  const examLivePrice =
    examFilter === 'JEE_MAINS'
      ? planMap['jee-complete-pass']?.price ?? 299
      : examFilter === 'IIT_JAM'
      ? jamTestsLivePrice
      : planMap['gate-complete-pass']?.price ?? 299;

  useEffect(() => {
    if (isAcademics) {
      setExamFilter('OTHER');
    } else if (hasBothTracks && examQueryParam === 'OTHER') {
      setExamFilter('OTHER');
    } else if (examQueryParam === 'IIT_JAM' || examQueryParam === 'JEE_MAINS' || examQueryParam === 'GATE') {
      setExamFilter(examQueryParam);
    } else {
      setExamFilter(targetExam === 'JEE_MAINS' ? 'JEE_MAINS' : targetExam === 'IIT_JAM' ? 'IIT_JAM' : 'GATE');
    }
  }, [targetExam, isAcademics, hasBothTracks, examQueryParam]);

  // Guard: If logged-in student is in Competitive portal, lock strictly to their competitive track (or OTHER for Dual-Track)
  useEffect(() => {
    if (isAcademics) {
      if (examFilter !== 'OTHER') setExamFilter('OTHER');
      return;
    }
    if (examFilter === 'OTHER') {
      if (!hasBothTracks) {
        setExamFilter(user?.targetExam === 'JEE_MAINS' ? 'JEE_MAINS' : user?.targetExam === 'IIT_JAM' ? 'IIT_JAM' : 'GATE');
      }
      return;
    }
    if (!isTeacherOrAdmin && user?.targetExam && (user.targetExam === 'GATE' || user.targetExam === 'JEE_MAINS' || user.targetExam === 'IIT_JAM')) {
      if (examFilter !== user.targetExam) {
        setExamFilter(user.targetExam);
      }
    }
  }, [examFilter, user, isTeacherOrAdmin, isAcademics, hasBothTracks]);

  // Tests & loading states (instant SWR hydration from localStorage)
  const [tests, setTests] = useState<OfficialTestItem[]>(() => getCachedOfficialTestSeries(examFilter) || []);
  const [loading, setLoading] = useState<boolean>(() => !getCachedOfficialTestSeries(examFilter));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [launchingAction, setLaunchingAction] = useState<{ testId: string; mode: 'exam' | 'practice' } | null>(null);
  const [quickStartState, setQuickStartState] = useState<{ testData: any; mode: 'exam' | 'practice' } | null>(null);
  const [pendingUploadCard, setPendingUploadCard] = useState<{
    testTitle: string;
    uploadDeadlineAt: string;
  } | null>(null);
  const [uploadNowMs, setUploadNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!user || isTeacherOrAdmin || (!isAcademics && !hasBothTracks)) {
      setPendingUploadCard(null);
      return;
    }
    let active = true;
    fetchReportCardsApi(undefined, 'OTHER')
      .then((cards) => {
        if (!active || !Array.isArray(cards)) return;
        const now = Date.now();
        const match = cards.find(
          (rc: any) =>
            rc?.answerSheetSubmission?.status === 'PENDING' &&
            new Date(rc.answerSheetSubmission.uploadDeadlineAt).getTime() > now
        );
        if (match?.answerSheetSubmission) {
          setPendingUploadCard({
            testTitle: match.testTitle,
            uploadDeadlineAt: match.answerSheetSubmission.uploadDeadlineAt,
          });
        } else {
          setPendingUploadCard(null);
        }
      })
      .catch(() => {
        // optional banner
      });
    return () => {
      active = false;
    };
  }, [user, isTeacherOrAdmin, isAcademics]);

  useEffect(() => {
    if (!pendingUploadCard) return;
    const id = window.setInterval(() => setUploadNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [pendingUploadCard]);

  // GATE Branch filter for teachers/admins or student track
  const [gateBranchFilter, setGateBranchFilter] = useState<'ALL' | 'DA' | 'AE' | 'CE'>(
    user?.gateSubject === 'AE' ? 'AE' : user?.gateSubject === 'CE' ? 'CE' : user?.gateSubject === 'DA' ? 'DA' : 'ALL'
  );
  const [uploadGatePaper, setUploadGatePaper] = useState<string>('DA');
  const [editGatePaper, setEditGatePaper] = useState<string>('DA');

  // Filters & search
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [gateSectionTab, setGateSectionTab] = useState<'ALL' | 'CORE' | 'MATH'>('ALL');
  const [mathSubjectTab, setMathSubjectTab] = useState<string>('ALL');
  const [coreSubjectTab, setCoreSubjectTab] = useState<string>('ALL');
  const [streamSubjectTab, setStreamSubjectTab] = useState<string>('ALL');
  const [jeeClassTab, setJeeClassTab] = useState<'ALL' | 'CLASS_11' | 'CLASS_12'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [studentReportMap, setStudentReportMap] = useState<Record<string, SavedReportCard>>({});

  // Payment modal state
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [boosterPlan, setBoosterPlan] = useState<PricingPlan | null>(null);

  // Upload modal state (Teachers / Admins)
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  // Upload form fields
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadDescription, setUploadDescription] = useState('');
  const [uploadExamCategory, setUploadExamCategory] = useState<'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER'>(
    isAcademics ? 'OTHER' : targetExam === 'JEE_MAINS' ? 'JEE_MAINS' : targetExam === 'IIT_JAM' ? 'IIT_JAM' : 'GATE'
  );
  const [uploadAcademicClass, setUploadAcademicClass] = useState<AcademicClassCode>('CLASS_12');
  const [uploadCategory, setUploadCategory] = useState<'FULL_MOCK' | 'SUBJECT_PACK' | 'TOPIC_TEST'>('FULL_MOCK');
  const [uploadSubject, setUploadSubject] = useState('');
  const [uploadIsFree, setUploadIsFree] = useState<boolean>(isAcademics);
  const [uploadRequiresAnswerSheet, setUploadRequiresAnswerSheet] = useState<boolean>(isAcademics);
  const [uploadWindowMinutes, setUploadWindowMinutes] = useState<number>(10);
  const [uploadOpensAt, setUploadOpensAt] = useState<string>('');
  const [uploadClosesAt, setUploadClosesAt] = useState<string>('');
  const [uploadDuration, setUploadDuration] = useState<number>(180);
  const [perQuestionMinutes, setPerQuestionMinutes] = useState<number>(2.77);

  // Sync upload modal defaults if user switches between Competitive and School portals
  useEffect(() => {
    setUploadExamCategory(
      isAcademics
        ? 'OTHER'
        : targetExam === 'JEE_MAINS'
        ? 'JEE_MAINS'
        : targetExam === 'IIT_JAM'
        ? 'IIT_JAM'
        : 'GATE'
    );
    setUploadIsFree(isAcademics);
    setUploadRequiresAnswerSheet(isAcademics);
  }, [isAcademics, targetExam]);
  const [totalMarks, setTotalMarks] = useState<number>(0);
  const [parsedQuestions, setParsedQuestions] = useState<any[] | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  // Admin access toggling state
  const [togglingAccessId, setTogglingAccessId] = useState<string | null>(null);

  // Revision Notes PDF modal & viewer state
  const [notesModalTest, setNotesModalTest] = useState<OfficialTestItem | null>(null);
  const [notesUploading, setNotesUploading] = useState(false);
  const [notesDeleting, setNotesDeleting] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);
  const notesFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleOpenRevisionNotes = (test: OfficialTestItem, hasAccessForTest: boolean) => {
    if (!test.hasRevisionNotes) return;
    if (!isTeacherOrAdmin && !hasAccessForTest) {
      setIsPaymentModalOpen(true);
      return;
    }
    const url = getTestRevisionNotesUrl(test.id);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleUploadRevisionNotesFile = async (file: File) => {
    if (!notesModalTest) return;
    setNotesError(null);
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setNotesError('Please select a valid PDF (.pdf) file.');
      return;
    }
    if (file.size > Math.floor(3.2 * 1024 * 1024)) {
      setNotesError('PDF size must be 3.2 MB or smaller.');
      return;
    }
    setNotesUploading(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read PDF file.'));
        reader.readAsDataURL(file);
      });
      const res = await uploadTestRevisionNotesApi(notesModalTest.id, {
        fileName: file.name,
        pdfBase64: base64,
      });
      setTests((prev) =>
        prev.map((t) =>
          t.id === notesModalTest.id
            ? {
                ...t,
                hasRevisionNotes: res.hasRevisionNotes,
                revisionNotesFileName: res.revisionNotesFileName,
                revisionNotesSizeBytes: res.revisionNotesSizeBytes,
              }
            : t
        )
      );
      setNotesModalTest((prev) =>
        prev
          ? {
              ...prev,
              hasRevisionNotes: res.hasRevisionNotes,
              revisionNotesFileName: res.revisionNotesFileName,
              revisionNotesSizeBytes: res.revisionNotesSizeBytes,
            }
          : null
      );
      invalidateOfficialTestSeriesCache();
    } catch (err: any) {
      setNotesError(err.message || 'Failed to upload revision notes PDF.');
    } finally {
      setNotesUploading(false);
      if (notesFileInputRef.current) notesFileInputRef.current.value = '';
    }
  };

  const handleDeleteRevisionNotes = async () => {
    if (!notesModalTest) return;
    setNotesError(null);
    setNotesDeleting(true);
    try {
      await deleteTestRevisionNotesApi(notesModalTest.id);
      setTests((prev) =>
        prev.map((t) =>
          t.id === notesModalTest.id
            ? { ...t, hasRevisionNotes: false, revisionNotesFileName: null, revisionNotesSizeBytes: null }
            : t
        )
      );
      setNotesModalTest((prev) =>
        prev ? { ...prev, hasRevisionNotes: false, revisionNotesFileName: null, revisionNotesSizeBytes: null } : null
      );
      invalidateOfficialTestSeriesCache();
    } catch (err: any) {
      setNotesError(err.message || 'Failed to remove revision notes PDF.');
    } finally {
      setNotesDeleting(false);
    }
  };

  const handleToggleAccess = async (testId: string, currentIsFree: boolean) => {
    try {
      setTogglingAccessId(testId);
      const newStatus = !currentIsFree;
      // Optimistic update
      setTests((prev) =>
        prev.map((t) => (t.id === testId ? { ...t, isFree: newStatus } : t))
      );
      await toggleOfficialTestAccessApi(testId, newStatus);
      invalidateOfficialTestSeriesCache();
    } catch (err: any) {
      // Revert on error
      setTests((prev) =>
        prev.map((t) => (t.id === testId ? { ...t, isFree: currentIsFree } : t))
      );
      alert(`Failed to update test access level: ${err?.message || 'Error'}`);
    } finally {
      setTogglingAccessId(null);
    }
  };

  // Diagram Manager Modal state
  const [diagramModalOpen, setDiagramModalOpen] = useState(false);
  const [diagramModalTestId, setDiagramModalTestId] = useState<string | undefined>(undefined);
  const [diagramModalTitle, setDiagramModalTitle] = useState<string>('');
  const [diagramModalQuestions, setDiagramModalQuestions] = useState<any[]>([]);
  const [loadingDiagramQuestions, setLoadingDiagramQuestions] = useState(false);

  // Full Test Paper Preview Modal State (Teachers & Admins Only)
  const [previewTest, setPreviewTest] = useState<PreviewTestPayload | null>(null);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);

  // Answer Sheet Batch Evaluation Modal State (Teachers & Admins Only)
  const [sheetQueueTest, setSheetQueueTest] = useState<{ id: string; title: string } | null>(null);

  const handleOpenPreviewModal = async (testMeta: OfficialTestItem) => {
    try {
      setLoadingPreviewId(testMeta.id);
      const res = await fetchOfficialTestByIdApi(testMeta.id);
      if (res && res.test) {
        setPreviewTest(res.test);
        setPreviewModalOpen(true);
      } else {
        alert('Could not load questions for preview.');
      }
    } catch (err: any) {
      alert(err?.message || 'Failed to load test paper preview.');
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const handleOpenDiagramManagerForTest = async (testId: string, title: string) => {
    try {
      setLoadingDiagramQuestions(true);
      const res = await fetchOfficialTestByIdApi(testId);
      if (res && res.test && Array.isArray(res.test.questions)) {
        setDiagramModalTestId(testId);
        setDiagramModalTitle(title);
        setDiagramModalQuestions(res.test.questions);
        setDiagramModalOpen(true);
      } else {
        alert('Could not find questions for this test.');
      }
    } catch (err: any) {
      alert(`Failed to load test questions: ${err?.message || 'Error'}`);
    } finally {
      setLoadingDiagramQuestions(false);
    }
  };

  const handleOpenDiagramManagerForUpload = () => {
    if (!parsedQuestions || parsedQuestions.length === 0) return;
    setDiagramModalTestId(undefined);
    setDiagramModalTitle(uploadTitle || 'Uploaded Test Paper');
    setDiagramModalQuestions(parsedQuestions);
    setDiagramModalOpen(true);
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [copiedPromptKind, setCopiedPromptKind] = useState<'objective' | 'subjective' | null>(null);

  const handleCopyPrompt = async (kind: 'objective' | 'subjective' = isAcademics ? 'subjective' : 'objective') => {
    try {
      const promptText =
        kind === 'subjective'
          ? SCHOOL_SUBJECTIVE_AI_PROMPT
          : buildObjectiveAiPrompt(
              uploadExamCategory === 'GATE' || uploadExamCategory === 'JEE_MAINS' || uploadExamCategory === 'IIT_JAM'
                ? uploadExamCategory
                : 'AUTO'
            );
      await navigator.clipboard.writeText(promptText);
      setCopiedPrompt(true);
      setCopiedPromptKind(kind);
      setTimeout(() => {
        setCopiedPrompt(false);
        setCopiedPromptKind(null);
      }, 2000);
    } catch {
      // ignore
    }
  };

  const resetUploadForm = () => {
    setIsUploadModalOpen(false);
    setParsedQuestions(null);
    setFileName('');
    setUploadError(null);
    setUploadSuccess(null);
    setUploadTitle('');
    setUploadDescription('');
    setUploadSubject('');
    setUploadExamCategory(
      isAcademics
        ? 'OTHER'
        : targetExam === 'JEE_MAINS'
        ? 'JEE_MAINS'
        : targetExam === 'IIT_JAM'
        ? 'IIT_JAM'
        : 'GATE'
    );
    setUploadIsFree(isAcademics);
    setUploadRequiresAnswerSheet(isAcademics);
    setUploadWindowMinutes(10);
    setUploadOpensAt('');
    setUploadClosesAt('');
    setUploadDuration(180);
    setPerQuestionMinutes(2.77);
    setTotalMarks(0);
  };

  // ─── Edit Test Series State (Admin / Teacher) ───
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingTestId, setEditingTestId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editExamCategory, setEditExamCategory] = useState<'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER'>('GATE');
  const [editAcademicClass, setEditAcademicClass] = useState<AcademicClassCode>('CLASS_12');
  const [editCategory, setEditCategory] = useState<'FULL_MOCK' | 'SUBJECT_PACK' | 'TOPIC_TEST'>('FULL_MOCK');
  const [editSubject, setEditSubject] = useState('');
  const [editDuration, setEditDuration] = useState(180);
  const [editPerQuestionMinutes, setEditPerQuestionMinutes] = useState(2.77);
  const [editTotalMarks, setEditTotalMarks] = useState(100);
  const [editTotalQuestions, setEditTotalQuestions] = useState(0);
  const [editDiagramCount, setEditDiagramCount] = useState(0);
  const [editIsFree, setEditIsFree] = useState(false);
  const [editRequiresAnswerSheet, setEditRequiresAnswerSheet] = useState(false);
  const [editUploadWindowMinutes, setEditUploadWindowMinutes] = useState(10);
  const [editOpensAt, setEditOpensAt] = useState<string>('');
  const [editClosesAt, setEditClosesAt] = useState<string>('');
  const [editingLoading, setEditingLoading] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editSuccess, setEditSuccess] = useState<string | null>(null);

  const resetEditForm = () => {
    setIsEditModalOpen(false);
    setEditingTestId(null);
    setEditError(null);
    setEditSuccess(null);
  };

  const handleOpenEditModal = async (test: any) => {
    setEditingTestId(test.id);
    setEditTitle(test.title || '');
    setEditDescription(test.description || '');
    setEditExamCategory(test.examCategory === 'JEE_MAINS' ? 'JEE_MAINS' : test.examCategory === 'IIT_JAM' ? 'IIT_JAM' : test.examCategory === 'OTHER' ? 'OTHER' : 'GATE');
    setEditAcademicClass((test.academicClass as AcademicClassCode) || 'CLASS_12');
    setEditGatePaper(
      test.gatePaper === 'ENG_MATH' || test.gatePaper === 'ALL' || !test.gatePaper
        ? 'ENG_MATH'
        : test.gatePaper
    );
    setEditCategory((test.category as any) || 'FULL_MOCK');
    setEditSubject(test.subject || '');
    const qCount = Number(test.totalQuestions) || 1;
    setEditTotalQuestions(qCount);
    const dur = Number(test.durationMinutes) || 180;
    setEditDuration(dur);
    setEditPerQuestionMinutes(Number((dur / qCount).toFixed(2)));
    setEditTotalMarks(Number(test.totalMarks) || 100);
    setEditIsFree(Boolean(test.isFree));
    setEditRequiresAnswerSheet(Boolean(test.requiresAnswerSheet));
    setEditUploadWindowMinutes(Number(test.uploadWindowMinutes) || 10);
    setEditOpensAt(toIstDatetimeLocalValue(test.opensAt));
    setEditClosesAt(toIstDatetimeLocalValue(test.scheduleClosesAt));
    setEditDiagramCount(0);
    setEditError(null);
    setEditSuccess(null);
    setIsEditModalOpen(true);

    try {
      const full = await fetchOfficialTestByIdApi(test.id);
      if (full?.test?.questions && Array.isArray(full.test.questions)) {
        const count = full.test.questions.filter((q: any) => Boolean(q.imageUrl || q.solutionImageUrl)).length;
        setEditDiagramCount(count);
      }
    } catch {
      // Non-critical diagram count fetch
    }
  };

  const handleEditPerQuestionMinutesChange = (minutesPerQ: number) => {
    const validMinutes = Math.max(0.1, Number(minutesPerQ) || 0.1);
    setEditPerQuestionMinutes(validMinutes);
    if (editTotalQuestions > 0) {
      setEditDuration(Math.max(1, Math.round(validMinutes * editTotalQuestions)));
    }
  };

  const handleEditDurationChange = (totalMinutes: number) => {
    const validTotal = Math.max(1, Number(totalMinutes) || 1);
    setEditDuration(validTotal);
    if (editTotalQuestions > 0) {
      setEditPerQuestionMinutes(Number((validTotal / editTotalQuestions).toFixed(2)));
    }
  };

  const applyEditPacingPreset = (minutesPerQ: number) => {
    handleEditPerQuestionMinutesChange(minutesPerQ);
  };

  const handleEditExamCategoryChange = (newExam: 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER') => {
    setEditExamCategory(newExam);
    if (newExam === 'OTHER') {
      setEditIsFree(true);
      setEditRequiresAnswerSheet(true);
    } else {
      setEditRequiresAnswerSheet(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTestId) return;

    try {
      setEditingLoading(true);
      setEditError(null);
      setEditSuccess(null);

      await updateTestSeriesApi(editingTestId, {
        title: editTitle.trim(),
        description: editDescription.trim(),
        category: editCategory,
        examCategory: editExamCategory,
        gatePaper: editExamCategory === 'GATE' ? editGatePaper : null,
        academicClass: editExamCategory === 'OTHER' ? editAcademicClass : null,
        subject: editSubject.trim() || undefined,
        durationMinutes: Number(editDuration) || 180,
        totalMarks: Number(editTotalMarks) || 100,
        isFree: editIsFree,
        requiresAnswerSheet: editRequiresAnswerSheet,
        uploadWindowMinutes: Math.max(1, Math.min(120, Number(editUploadWindowMinutes) || 10)),
        opensAt: fromIstDatetimeLocalValue(editOpensAt),
        scheduleClosesAt: fromIstDatetimeLocalValue(editClosesAt),
      });

      setEditSuccess('Test series updated successfully!');
      setTimeout(() => {
        setIsEditModalOpen(false);
        setEditSuccess(null);
        setEditingTestId(null);
        invalidateOfficialTestSeriesCache();
        loadOfficialTests(true);
      }, 1200);
    } catch (err: any) {
      setEditError(err.message || 'Failed to update test series.');
    } finally {
      setEditingLoading(false);
    }
  };

  // Fetch official tests with Stale-While-Revalidate caching
  const loadOfficialTests = async (forceRefresh = false) => {
    const queryFilter = effectiveAcademics ? 'OTHER' : examFilter === 'ALL' ? 'COMPETITIVE' : examFilter;
    const queryGatePaper =
      !effectiveAcademics && examFilter === 'GATE'
        ? isTeacherOrAdmin || !user
          ? gateBranchFilter !== 'ALL'
            ? gateBranchFilter
            : undefined
          : user?.gateSubject || undefined
        : undefined;
    try {
      const cached = !forceRefresh ? getCachedOfficialTestSeries(queryFilter, queryGatePaper) : null;
      if (cached && cached.length > 0) {
        setTests(cached);
        setLoading(false);
      } else {
        setTests([]);
        setLoading(true);
      }
      if (onlyPendingGrading || forceRefresh) {
        invalidateOfficialTestSeriesCache();
      }
      setLoadError(null);
      const res = await fetchOfficialTestSeriesApi(queryFilter, queryGatePaper);
      setTests(res.tests || []);
    } catch (err: any) {
      console.warn('Failed to load official test series:', err);
      setLoadError(err?.message || 'Unable to load test series right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOfficialTests();
  }, [examFilter, gateBranchFilter, user?.id, user?.targetExam, user?.gateSubject, user?.academicClass]);

  useEffect(() => {
    setCoreSubjectTab('ALL');
  }, [gateBranchFilter]);

  useEffect(() => {
    setStreamSubjectTab('ALL');
    setJeeClassTab('ALL');
  }, [examFilter]);

  useEffect(() => {
    if (!user || isTeacherOrAdmin) {
      setStudentReportMap({});
      return;
    }
    let active = true;
    const reportCategory = effectiveAcademics ? 'OTHER' : examFilter === 'ALL' ? user.targetExam || 'GATE' : examFilter;
    const reportScope = effectiveAcademics ? 'ACADEMICS' : 'COMPETITIVE';
    fetchReportCardsApi(undefined, reportCategory, reportScope)
      .then((cards) => {
        if (!active || !Array.isArray(cards)) return;
        const map: Record<string, SavedReportCard> = {};
        for (const card of cards) {
          if (card.publishedTestId && !map[card.publishedTestId]) {
            map[card.publishedTestId] = card;
          }
          const titleKey = (card.testTitle || '').trim().toLowerCase();
          if (titleKey && !map[`title:${titleKey}`]) {
            map[`title:${titleKey}`] = card;
          }
        }
        setStudentReportMap(map);
      })
      .catch(() => {
        // non-blocking progress lookup
      });
    return () => {
      active = false;
    };
  }, [user, isTeacherOrAdmin, effectiveAcademics, examFilter]);

  useEffect(() => {
    if (!highlightedTestId || loading || tests.length === 0) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`test-card-${highlightedTestId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 150);
    return () => window.clearTimeout(timer);
  }, [highlightedTestId, loading, tests.length]);

  const resolvePlanIdForExam = (cat?: string | null): string => {
    const c = (cat || examFilter || user?.targetExam || targetExam || 'GATE').toUpperCase();
    if (c === 'IIT_JAM') return 'jam-complete-pass';
    if (c === 'JEE_MAINS') return 'jee-complete-pass';
    return 'gate-complete-pass';
  };

  useEffect(() => {
    const activeExam = examFilter === 'ALL' ? (user?.targetExam || targetExam) : examFilter;
    fetchPricingPlansApi(activeExam)
      .then((data) => {
        if (data.plans && data.plans.length > 0) {
          setBoosterPlan(data.plans[0]);
        }
      })
      .catch(() => {});
  }, [user?.targetExam, targetExam, examFilter]);

  // Sync Duration when Per-Question Time is modified
  const handlePerQuestionMinutesChange = (minutesPerQ: number) => {
    const validMinutes = Math.max(0.1, Number(minutesPerQ) || 0.1);
    setPerQuestionMinutes(validMinutes);
    if (parsedQuestions && parsedQuestions.length > 0) {
      setUploadDuration(Math.max(1, Math.round(validMinutes * parsedQuestions.length)));
    }
  };

  // Sync Per-Question Time when Duration is modified
  const handleDurationChange = (totalMinutes: number) => {
    const validTotal = Math.max(1, Number(totalMinutes) || 1);
    setUploadDuration(validTotal);
    if (parsedQuestions && parsedQuestions.length > 0) {
      setPerQuestionMinutes(Number((validTotal / parsedQuestions.length).toFixed(2)));
    }
  };

  const applyPacingPreset = (minutesPerQ: number) => {
    handlePerQuestionMinutesChange(minutesPerQ);
  };

  const handleExamCategoryChange = (newExam: 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER') => {
    setUploadExamCategory(newExam);
    if (newExam === 'OTHER') {
      setUploadIsFree(true);
      setUploadRequiresAnswerSheet(true);
    } else {
      setUploadRequiresAnswerSheet(false);
    }
    if (parsedQuestions && parsedQuestions.length > 0) {
      // Recalculate marks and standard pacing if appropriate
      const newMarks = parsedQuestions.reduce((sum, q) => {
        const m = Number(q.marks) || Number(q.mark) || Number(q.weightage);
        if (m && !isNaN(m) && m > 0) return sum + m;
        return sum + (newExam === 'JEE_MAINS' ? 4 : 1);
      }, 0);
      setTotalMarks(newMarks);
    }
  };

  // Handle JSON file selection with auto-fetch and auto-fill
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setUploadError(null);
    setUploadSuccess(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const rawContent = event.target?.result as string;
        const parsed = JSON.parse(rawContent);

        // 1. Extract Questions array
        let questions: any[] = [];
        if (Array.isArray(parsed)) {
          questions = parsed;
        } else if (parsed && Array.isArray(parsed.questions)) {
          questions = parsed.questions;
        } else if (parsed && Array.isArray(parsed.test?.questions)) {
          questions = parsed.test.questions;
        } else if (parsed && Array.isArray(parsed.testData?.questions)) {
          questions = parsed.testData.questions;
        } else if (parsed && Array.isArray(parsed.data?.questions)) {
          questions = parsed.data.questions;
        } else if (parsed && Array.isArray(parsed.items)) {
          questions = parsed.items;
        } else if (parsed && typeof parsed.questions === 'object' && parsed.questions !== null) {
          questions = Object.values(parsed.questions);
        }

        if (questions.length === 0) {
          setUploadError('Invalid JSON file: No questions array found in this paper.');
          setParsedQuestions(null);
          return;
        }

        const count = questions.length;

        // 2. Auto-detect Target Examination (isolated strictly by portalMode)
        const textToAnalyze = `${file.name} ${parsed.title || ''} ${parsed.description || ''} ${parsed.subject || ''} ${parsed.test?.title || ''}`.toLowerCase();
        let detectedExam: 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER' = isAcademics ? 'OTHER' : 'GATE';
        if (isAcademics) {
          detectedExam = 'OTHER';
        } else if (
          parsed.examCategory === 'IIT_JAM' ||
          parsed.targetExam === 'IIT_JAM' ||
          parsed.test?.examCategory === 'IIT_JAM' ||
          parsed.testData?.examCategory === 'IIT_JAM' ||
          /\b(iit[\s_-]*jam)\b/i.test(String(parsed.title || parsed.testTitle || ''))
        ) {
          detectedExam = 'IIT_JAM';
        } else if (
          parsed.examCategory === 'JEE_MAINS' ||
          parsed.targetExam === 'JEE_MAINS' ||
          parsed.test?.examCategory === 'JEE_MAINS' ||
          parsed.testData?.examCategory === 'JEE_MAINS'
        ) {
          detectedExam = 'JEE_MAINS';
        } else if (
          parsed.examCategory === 'GATE' ||
          parsed.targetExam === 'GATE' ||
          parsed.test?.examCategory === 'GATE' ||
          parsed.testData?.examCategory === 'GATE'
        ) {
          detectedExam = 'GATE';
        } else if (/jee|mains|iit-jee|jee-main|pcm/i.test(textToAnalyze)) {
          detectedExam = 'JEE_MAINS';
        } else if (/gate|gate-cs|gate-da|gate-me|gate-ee|gate-ec/i.test(textToAnalyze)) {
          detectedExam = 'GATE';
        } else if (count === 75) {
          detectedExam = 'JEE_MAINS';
        } else if (count === 65) {
          detectedExam = 'GATE';
        } else {
          detectedExam = (examFilter === 'JEE_MAINS' || examFilter === 'GATE' ? examFilter : undefined) || (targetExam === 'JEE_MAINS' ? 'JEE_MAINS' : 'GATE');
        }

        // 3. Auto-calculate Total Marks
        const computedMarks = questions.reduce((sum, q) => {
          const m = Number(q.marks) || Number(q.mark) || Number(q.weightage);
          if (m && !isNaN(m) && m > 0) return sum + m;
          return sum + (detectedExam === 'JEE_MAINS' ? 4 : 1);
        }, 0);

        // 4. Auto-detect Subject
        let detectedSubject = parsed.subject || parsed.test?.subject || parsed.testData?.subject || '';
        if (!detectedSubject) {
          const subjectCounts = new Map<string, number>();
          for (const q of questions) {
            const sub = typeof q.subject === 'string' ? q.subject.trim() : (q.subject?.name ? String(q.subject.name).trim() : null);
            if (sub && !sub.toLowerCase().includes('general aptitude')) {
              subjectCounts.set(sub, (subjectCounts.get(sub) || 0) + 1);
            }
          }
          if (subjectCounts.size === 1) {
            detectedSubject = Array.from(subjectCounts.keys())[0];
          } else if (subjectCounts.size > 1) {
            const sorted = Array.from(subjectCounts.entries()).sort((a, b) => b[1] - a[1]);
            if (sorted[0][1] >= count * 0.6) {
              detectedSubject = sorted[0][0];
            } else if (detectedExam === 'JEE_MAINS') {
              detectedSubject = 'Physics, Chemistry & Math';
            } else {
              detectedSubject = 'Full Syllabus Mix';
            }
          }
        }

        // 5. Auto-fetch or calculate Per-Question Time and Total Duration
        let calculatedDuration = 180;
        let calculatedPerQMin = detectedExam === 'JEE_MAINS' ? 2.4 : 2.77;

        const rawDuration =
          parsed.duration ||
          parsed.durationMinutes ||
          parsed.totalDuration ||
          parsed.time ||
          parsed.test?.duration ||
          parsed.test?.durationMinutes ||
          parsed.testData?.duration;

        const rawPerQSec =
          parsed.perQuestionTime ||
          parsed.timePerQuestion ||
          parsed.secondsPerQuestion ||
          parsed.perQuestionSeconds ||
          parsed.test?.perQuestionTime ||
          parsed.test?.timePerQuestion;

        const rawPerQMin = parsed.minutesPerQuestion || parsed.perQuestionMinutes || parsed.test?.perQuestionMinutes;

        const individualQuestionTimes = questions
          .map((q) => Number(q.timeInSeconds || q.timeLimit || q.durationSeconds || q.allottedSeconds || (q.durationMinutes ? q.durationMinutes * 60 : 0)))
          .filter((t) => t > 0);

        if (rawDuration && Number(rawDuration) > 0) {
          calculatedDuration = Math.round(Number(rawDuration));
          calculatedPerQMin = Number((calculatedDuration / count).toFixed(2));
        } else if (rawPerQSec && Number(rawPerQSec) > 0) {
          calculatedPerQMin = Number((Number(rawPerQSec) / 60).toFixed(2));
          calculatedDuration = Math.max(5, Math.round(calculatedPerQMin * count));
        } else if (rawPerQMin && Number(rawPerQMin) > 0) {
          calculatedPerQMin = Number(Number(rawPerQMin).toFixed(2));
          calculatedDuration = Math.max(5, Math.round(calculatedPerQMin * count));
        } else if (individualQuestionTimes.length === count) {
          const sumSec = individualQuestionTimes.reduce((a, b) => a + b, 0);
          calculatedDuration = Math.max(5, Math.round(sumSec / 60));
          calculatedPerQMin = Number((calculatedDuration / count).toFixed(2));
        } else {
          // Standard Examination Formulas
          if (count === 65 && detectedExam === 'GATE') {
            calculatedDuration = 180;
            calculatedPerQMin = 2.77;
          } else if (count === 60 && detectedExam === 'IIT_JAM') {
            calculatedDuration = 180;
            calculatedPerQMin = 3.0;
          } else if (count === 75 && detectedExam === 'JEE_MAINS') {
            calculatedDuration = 180;
            calculatedPerQMin = 2.4;
          } else if (detectedExam === 'JEE_MAINS') {
            calculatedPerQMin = 2.4;
            calculatedDuration = Math.max(5, Math.round(count * 2.4));
          } else if (detectedExam === 'IIT_JAM') {
            calculatedPerQMin = 3.0;
            calculatedDuration = Math.max(5, Math.round(count * 3.0));
          } else if (detectedExam === 'OTHER') {
            calculatedPerQMin = 2.0;
            calculatedDuration = Math.max(15, Math.round(count * 2.0));
          } else {
            calculatedPerQMin = 2.77;
            calculatedDuration = Math.max(5, Math.round(count * (180 / 65)));
          }
        }

        // 6. Infer Category
        let detectedCategory: 'FULL_MOCK' | 'SUBJECT_PACK' | 'TOPIC_TEST' = 'FULL_MOCK';
        if (parsed.category === 'SUBJECT_PACK' || parsed.category === 'TOPIC_TEST' || parsed.category === 'FULL_MOCK') {
          detectedCategory = parsed.category;
        } else if (count >= 50 || (detectedExam === 'GATE' && count >= 60) || (detectedExam === 'IIT_JAM' && count >= 55) || (detectedExam === 'JEE_MAINS' && count >= 70)) {
          detectedCategory = 'FULL_MOCK';
        } else if (count >= 15) {
          detectedCategory = 'SUBJECT_PACK';
        } else {
          detectedCategory = 'TOPIC_TEST';
        }

        // 7. Format clean Title
        let cleanTitle = parsed.title || parsed.test?.title || parsed.testData?.title || parsed.name || '';
        if (!cleanTitle) {
          const baseName = file.name
            .replace(/\.[^/.]+$/, '')
            .replace(/[-_]+/g, ' ')
            .trim();
          cleanTitle = baseName
            .split(' ')
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' ');
        }

        // 8. Format clean Description
        let cleanDesc = parsed.description || parsed.test?.description || parsed.testData?.description || '';
        if (!cleanDesc) {
          cleanDesc = `Official ${detectedExam === 'JEE_MAINS' ? 'JEE Mains (NTA Pattern)' : detectedExam === 'IIT_JAM' ? 'IIT JAM (Official Pattern)' : 'GATE (IIT Pattern)'} ${
            detectedCategory === 'FULL_MOCK' ? 'Full Mock Test' : detectedSubject ? `${detectedSubject} Test` : 'Mock Test'
          } containing ${count} questions (${computedMarks} Marks). Allocated test duration: ${calculatedDuration} minutes (~${calculatedPerQMin} min/question).`;
        }

        // 9. Normalize questions to ensure solution, explanation, questionText and unique numeric ids are populated
        const usedQIds = new Set<number>();
        const normalizedQuestions = questions.map((q: any, idx: number) => {
          const sol = (q.solution || q.explanation || q.detailedSolution || q.solutionText || q.rationale || '').toString().trim();
          const qText = (q.question || q.questionText || q.text || q.statement || '').toString().trim();
          let qId = typeof q.id === 'number' && Number.isFinite(q.id) && !usedQIds.has(q.id) ? q.id : idx + 1;
          while (usedQIds.has(qId)) qId += 1;
          usedQIds.add(qId);
          return {
            ...q,
            id: qId,
            question: qText,
            questionText: qText,
            solution: sol,
            explanation: sol,
          };
        });

        setParsedQuestions(normalizedQuestions);
        setUploadExamCategory(detectedExam);
        const hasDescriptiveQuestions = normalizedQuestions.some((q: any) => q.type === 'DESCRIPTIVE');
        const wantsAnswerSheet =
          parsed.requiresAnswerSheet === true || hasDescriptiveQuestions || detectedExam === 'OTHER';
        if (detectedExam === 'OTHER') {
          setUploadIsFree(true);
        }
        setUploadRequiresAnswerSheet(wantsAnswerSheet);
        if (typeof parsed.uploadWindowMinutes === 'number' && parsed.uploadWindowMinutes > 0) {
          setUploadWindowMinutes(parsed.uploadWindowMinutes);
        }
        if (typeof parsed.academicClass === 'string' && ACADEMIC_CLASS_OPTIONS.some((c) => c.code === parsed.academicClass)) {
          setUploadAcademicClass(parsed.academicClass as AcademicClassCode);
        }
        setTotalMarks(computedMarks);
        setUploadTitle(cleanTitle);
        setUploadDescription(cleanDesc);
        setUploadSubject(detectedSubject);
        setUploadCategory(detectedCategory);
        setUploadDuration(calculatedDuration);
        setPerQuestionMinutes(calculatedPerQMin);
      } catch (err: any) {
        setUploadError(`Failed to parse JSON file: ${err.message}`);
        setParsedQuestions(null);
      }
    };
    reader.onerror = () => {
      setUploadError('Failed to read the selected file.');
    };
    reader.readAsText(file);
  };

  // Submit official test upload
  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsedQuestions || parsedQuestions.length === 0) {
      setUploadError('Please select a valid JSON test paper file.');
      return;
    }

    try {
      setUploading(true);
      setUploadError(null);

      const res = await uploadOfficialTestSeriesApi({
        title: uploadTitle.trim() || (uploadExamCategory === 'JEE_MAINS' ? 'Official JEE Mains Test Paper' : uploadExamCategory === 'OTHER' ? 'Official Test Paper' : 'Official GATE Test Paper'),
        description: uploadDescription.trim(),
        category: uploadCategory,
        examCategory: uploadExamCategory,
        gatePaper: uploadExamCategory === 'GATE' ? uploadGatePaper : null,
        academicClass: uploadExamCategory === 'OTHER' ? uploadAcademicClass : null,
        subject: uploadSubject.trim() || undefined,
        isFree: uploadIsFree,
        requiresAnswerSheet: uploadRequiresAnswerSheet,
        uploadWindowMinutes: Math.max(1, Math.min(120, Number(uploadWindowMinutes) || 10)),
        opensAt: fromIstDatetimeLocalValue(uploadOpensAt),
        scheduleClosesAt: fromIstDatetimeLocalValue(uploadClosesAt),
        testData: {
          title: uploadTitle.trim(),
          description: uploadDescription.trim(),
          examCategory: uploadExamCategory,
          gatePaper: uploadExamCategory === 'GATE' ? uploadGatePaper : null,
          duration: Number(uploadDuration) || 180,
          questions: parsedQuestions,
        },
      });

      const qbCount = res?.qbResult?.newInserted;
      setUploadSuccess(
        qbCount && qbCount > 0
          ? `Test paper published to Test Series & ${qbCount} new questions synced to Question Bank!`
          : 'Test paper published successfully to Test Series and synced to Question Bank!'
      );
      setTimeout(() => {
        setIsUploadModalOpen(false);
        setUploadSuccess(null);
        setParsedQuestions(null);
        setFileName('');
        invalidateOfficialTestSeriesCache();
        loadOfficialTests(true);
      }, 1500);
    } catch (err: any) {
      setUploadError(err.message || 'Failed to upload test series.');
    } finally {
      setUploading(false);
    }
  };

  const [nowMs, setNowMs] = useState(() => Date.now());
  const hasUpcomingUnlock = tests.some(
    (t) => Boolean(t.opensAt && new Date(t.opensAt).getTime() > nowMs)
  );
  useEffect(() => {
    if (!hasUpcomingUnlock) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasUpcomingUnlock]);

  const [pendingAuthLaunch, setPendingAuthLaunch] = useState<{ testId: string; mode: 'exam' | 'practice' } | null>(null);
  const [queuedPostAuthLaunch, setQueuedPostAuthLaunch] = useState<{ testId: string; mode: 'exam' | 'practice' } | null>(null);

  useEffect(() => {
    if (user && queuedPostAuthLaunch) {
      const target = queuedPostAuthLaunch;
      setQueuedPostAuthLaunch(null);
      void handleLaunchOfficialTest(target.testId, target.mode);
    }
  }, [user, queuedPostAuthLaunch]);

  // Launch official test paper in CBT Exam
  const handleLaunchOfficialTest = async (testId: string, mode: 'exam' | 'practice') => {
    if (!user) {
      setPendingAuthLaunch({ testId, mode });
      return;
    }
    const targetTest = tests.find((t) => t.id === testId);
    if (!isTeacherOrAdmin && targetTest?.opensAt && Date.now() < new Date(targetTest.opensAt).getTime()) {
      alert(`This test is locked until ${formatIstUnlockLabel(targetTest.opensAt)} IST.`);
      return;
    }
    if (!isTeacherOrAdmin && targetTest && targetTest.examCategory !== 'OTHER' && !targetTest.isFree) {
      const blockedByPaywall =
        targetTest.category === 'RANK_PUSH'
          ? !hasRankPushAccess(user)
          : !hasExamPassAccess(user, targetTest.examCategory);
      if (blockedByPaywall) {
        const desiredPlanId =
          targetTest.category === 'RANK_PUSH' ? 'gate-rank-push-pass' : resolvePlanIdForExam(targetTest.examCategory);
        const live = planMap[desiredPlanId];
        if (live) setBoosterPlan(live);
        setIsPaymentModalOpen(true);
        return;
      }
    }
    try {
      setLaunchingId(testId);
      setLaunchingAction({ testId, mode });
      const res = await fetchOfficialTestByIdApi(testId);
      if (res && res.test) {
        if (mode === 'practice') {
          navigate('/test', { state: { testData: res.test, mode: 'practice', portalMode: effectiveAcademics ? 'ACADEMICS' : portalMode } });
        } else {
          setQuickStartState({ testData: res.test, mode });
        }
      } else {
        alert('Could not load test paper details.');
      }
    } catch (err: any) {
      alert(err.message || 'Failed to start test.');
    } finally {
      setLaunchingId(null);
      setLaunchingAction(null);
    }
  };

  // Delete official test paper (Teachers / Admins only)
  const handleDeleteTest = async (testId: string, title: string) => {
    if (!window.confirm(`Are you sure you want to delete official test "${title}"?`)) {
      return;
    }
    try {
      await deleteTestSeriesApi(testId);
      invalidateOfficialTestSeriesCache();
      setTests((prev) => prev.filter((t) => t.id !== testId));
    } catch (err: any) {
      alert(err.message || 'Failed to delete test.');
    }
  };

  const portalScopedTests = tests.filter((t) =>
    effectiveAcademics ? t.examCategory === 'OTHER' : t.examCategory !== 'OTHER'
  );
  const testsWithPendingCount = isTeacherOrAdmin
    ? portalScopedTests.filter((t) => (t.pendingGradingCount || 0) > 0).length
    : 0;
  const totalPendingSheetsCount = isTeacherOrAdmin
    ? portalScopedTests.reduce((sum, t) => sum + (t.pendingGradingCount || 0), 0)
    : 0;

  // Base scoped tests (before category tab filter, used for live category counts)
  const baseScopedTests = tests.filter((t) => {
    if (onlyPendingGrading && (t.pendingGradingCount || 0) <= 0) {
      return false;
    }
    if (effectiveAcademics) {
      if (t.examCategory !== 'OTHER') return false;
      if (!isTeacherOrAdmin && user?.role === 'STUDENT' && user.academicClass) {
        if (t.academicClass && t.academicClass !== 'ALL' && t.academicClass !== user.academicClass) {
          return false;
        }
      }
    } else {
      if (t.examCategory === 'OTHER') return false;
      if (examFilter !== 'ALL' && t.examCategory !== examFilter) {
        return false;
      }
      const isAllowedExam =
        isTeacherOrAdmin ||
        !user?.targetExam ||
        t.examCategory === user.targetExam;
      if (!isAllowedExam) return false;
    }

    if (examFilter === 'GATE' || t.examCategory === 'GATE') {
      if (!isTeacherOrAdmin && user?.targetExam === 'GATE') {
        if (!user.gateSubject) {
          return !t.gatePaper || t.gatePaper === 'ENG_MATH' || t.gatePaper === 'ALL';
        }
        const studentPaper = user.gateSubject.toUpperCase();
        const isBranchMatch =
          !t.gatePaper ||
          t.gatePaper === studentPaper ||
          t.gatePaper === 'ALL' ||
          t.gatePaper === 'ENG_MATH';
        if (!isBranchMatch) return false;
      } else if ((isTeacherOrAdmin || !user) && examFilter === 'GATE' && gateBranchFilter !== 'ALL') {
        const branchPaper = gateBranchFilter.toUpperCase();
        const isBranchMatch =
          !t.gatePaper ||
          t.gatePaper === 'ALL' ||
          t.gatePaper === 'ENG_MATH' ||
          t.gatePaper === branchPaper;
        if (!isBranchMatch) return false;
      }
    }

    const matchesQuery =
      searchQuery.trim() === '' ||
      t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (t.subject && t.subject.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (t.description && t.description.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesQuery;
  });

  const categoryCounts = {
    ALL: baseScopedTests.length,
    FULL_MOCK: baseScopedTests.filter((t) => t.category === 'FULL_MOCK').length,
    SUBJECT_PACK: baseScopedTests.filter((t) => t.category === 'SUBJECT_PACK').length,
    TOPIC_TEST: baseScopedTests.filter((t) => t.category === 'TOPIC_TEST').length,
    RANK_PUSH: baseScopedTests.filter((t) => t.category === 'RANK_PUSH').length,
  };

  // Filtered test items — strictly isolated per portal
  const filteredTests = baseScopedTests
    .filter((t) => effectiveAcademics || selectedCategory === 'ALL' || t.category === selectedCategory)
    .sort((a, b) => {
      if (onlyPendingGrading) {
        return (b.pendingGradingCount || 0) - (a.pendingGradingCount || 0);
      }
      if (a.isFree !== b.isFree) {
        return a.isFree ? -1 : 1;
      }
      if (effectiveAcademics) {
        const dayMatchA = a.title.match(/\bDay\s+(\d+)\b/i);
        const dayMatchB = b.title.match(/\bDay\s+(\d+)\b/i);
        if (dayMatchA && dayMatchB) {
          return Number(dayMatchA[1]) - Number(dayMatchB[1]);
        }
        if (dayMatchA || dayMatchB) {
          return dayMatchA ? -1 : 1;
        }
      }
      return 0;
    });

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar portalOverride={portalMode} />

      {pendingUploadCard &&
        new Date(pendingUploadCard.uploadDeadlineAt).getTime() > uploadNowMs && (() => {
          const remainingSec = Math.max(
            0,
            Math.ceil((new Date(pendingUploadCard.uploadDeadlineAt).getTime() - uploadNowMs) / 1000)
          );
          const mins = Math.floor(remainingSec / 60);
          const secs = remainingSec % 60;
          const timeText = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
          return (
            <div className="bg-amber-50 border-b border-amber-200 px-4 py-3">
              <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-amber-900">
                  <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Pending Answer Sheet Upload for <strong>{pendingUploadCard.testTitle}</strong> —{' '}
                    <span className="font-mono font-black text-rose-700">{timeText}</span> left
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(hasBothTracks ? '/report-cards' : '/academics/report-cards')}
                  className="px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                >
                  Resume Answer Sheet Upload &rarr;
                </button>
              </div>
            </div>
          );
        })()}

      {/* Compact Hero Header */}
      <section className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white py-3.5 sm:py-5 px-4 sm:px-6 border-b border-indigo-900/50 relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(99,102,241,0.2),transparent_60%)] pointer-events-none" />

        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-5 relative z-10">
          <div className="space-y-1 text-center sm:text-left max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
              {examFilter === 'JEE_MAINS' ? (
                <>
                  <Atom className="w-3 h-3 text-cyan-400" />
                  <span>JEE Mains 2026/2027 · +4 / -1 NTA Pattern</span>
                </>
              ) : examFilter === 'IIT_JAM' ? (
                <>
                  <Sparkles className="w-3 h-3 text-violet-400" />
                  <span>IIT JAM 2026/2027 · MCQ · MSQ · NAT</span>
                </>
              ) : examFilter === 'OTHER' ? (
                <>
                  <BookOpen className="w-3 h-3 text-amber-400" />
                  <span>Class 8th–12th, B.Tech &amp; Custom Exams</span>
                </>
              ) : (
                <>
                  <GraduationCap className="w-3 h-3 text-indigo-400" />
                  <span>GATE 2026/2027 · TCS-iON CBT Pattern</span>
                </>
              )}
            </div>

            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
              {examFilter === 'JEE_MAINS'
                ? 'Official JEE Mains Test Series'
                : examFilter === 'IIT_JAM'
                ? 'Official IIT JAM Test Series'
                : examFilter === 'OTHER'
                ? 'Class 8th–12th, B.Tech & Custom Exams'
                : 'Official GATE Test Series'}
            </h1>

            <p className="hidden sm:block text-xs sm:text-sm text-slate-300 line-clamp-1">
              {examFilter === 'JEE_MAINS'
                ? 'Authentic NTA CBT mocks, sectional packs, and Class 11–12 chapter tests with detailed solutions.'
                : examFilter === 'IIT_JAM'
                ? 'Authentic 60-question IIT JAM mocks and subject packs with real-time rank and topic analytics.'
                : examFilter === 'OTHER'
                ? 'Dynamic teacher-curated papers with custom marking, multiple sections, and instant feedback.'
                : 'Authentic 65-question GATE mocks, subject packs, and topic drills with step-by-step solutions.'}
            </p>
          </div>

          {/* Action CTAs on Hero */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto shrink-0 justify-center">
            {isTeacherOrAdmin && (
              <button
                onClick={() => setIsUploadModalOpen(true)}
                className="px-4 py-2 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-bold rounded-xl text-xs shadow-md shadow-emerald-500/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload JSON</span>
              </button>
            )}

            {!effectiveAcademics && (!hasAccess ? (
              <button
                onClick={() => {
                  const live = planMap[resolvePlanIdForExam(examFilter)];
                  if (live) setBoosterPlan(live);
                  setIsPaymentModalOpen(true);
                }}
                className="px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-bold rounded-xl text-xs shadow-md shadow-amber-500/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{examFilter === 'IIT_JAM' ? `Unlock IIT JAM (₹${jamTestsLivePrice} / ₹${jamComboLivePrice})` : `Unlock All Papers (₹${examLivePrice})`}</span>
              </button>
            ) : (
              <div className="px-3 py-1.5 bg-emerald-950/60 border border-emerald-500/30 rounded-xl text-emerald-300 text-xs font-semibold flex items-center gap-1.5">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>All Official Series Unlocked</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 max-w-6xl w-full mx-auto p-3 sm:p-5 space-y-3.5 sm:space-y-4 overflow-x-hidden">
        {/* Filter & Search Bar */}
        {(() => {
          const categoryOptions = !effectiveAcademics
            ? [
                { id: 'ALL', label: `All (${categoryCounts.ALL})`, desktopLabel: `All Series (${categoryCounts.ALL})`, count: categoryCounts.ALL },
                {
                  id: 'FULL_MOCK',
                  label: `Full Mocks (${categoryCounts.FULL_MOCK})`,
                  desktopLabel: `${
                    examFilter === 'JEE_MAINS'
                      ? 'Full Mocks'
                      : examFilter === 'IIT_JAM'
                      ? 'Full Mocks (60 Qs)'
                      : 'Full Mocks (65 Qs)'
                  } (${categoryCounts.FULL_MOCK})`,
                  count: categoryCounts.FULL_MOCK,
                },
                {
                  id: 'SUBJECT_PACK',
                  label: `${examFilter === 'JEE_MAINS' ? 'Sectional' : 'Subject Packs'} (${categoryCounts.SUBJECT_PACK})`,
                  desktopLabel: `${examFilter === 'JEE_MAINS' ? 'Sectional Mocks' : 'Subject Packs'} (${categoryCounts.SUBJECT_PACK})`,
                  count: categoryCounts.SUBJECT_PACK,
                },
                {
                  id: 'TOPIC_TEST',
                  label: `${examFilter === 'JEE_MAINS' ? 'Chapter Tests' : 'Topic Tests'} (${categoryCounts.TOPIC_TEST})`,
                  desktopLabel: `${examFilter === 'JEE_MAINS' ? 'Chapter Tests' : 'Topic Tests'} (${categoryCounts.TOPIC_TEST})`,
                  count: categoryCounts.TOPIC_TEST,
                },
                ...(examFilter === 'GATE' && (isTeacherOrAdmin || hasRankPushAccess(user))
                  ? [{ id: 'RANK_PUSH', label: `🔥 Rank Push (${categoryCounts.RANK_PUSH})`, desktopLabel: `🔥 Rank Push (${categoryCounts.RANK_PUSH})`, count: categoryCounts.RANK_PUSH }]
                  : []),
              ].filter((cat) => cat.id === 'ALL' || cat.count > 0 || selectedCategory === cat.id)
            : [];

          const handleCategorySelect = (catId: string) => {
            setSelectedCategory(catId);
            setGateSectionTab('ALL');
            setMathSubjectTab('ALL');
            setCoreSubjectTab('ALL');
            setStreamSubjectTab('ALL');
            setJeeClassTab('ALL');
          };

          const handleExamSelect = (nextExam: 'GATE' | 'IIT_JAM' | 'JEE_MAINS' | 'OTHER' | 'ALL') => {
            setExamFilter(nextExam);
            setSelectedCategory('ALL');
            if ((!user || hasBothTracks) && examQueryParam && nextExam !== 'ALL') {
              const next = new URLSearchParams(searchParams);
              next.set('exam', nextExam);
              setSearchParams(next, { replace: true });
            }
          };

          const dualCompExam =
            user?.targetExam === 'IIT_JAM'
              ? ('IIT_JAM' as const)
              : user?.targetExam === 'JEE_MAINS'
              ? ('JEE_MAINS' as const)
              : ('GATE' as const);
          const dualCompLabel =
            dualCompExam === 'IIT_JAM' ? '🔬 IIT JAM' : dualCompExam === 'JEE_MAINS' ? '⚛️ JEE Mains' : '🎓 GATE';
          const dualBoardLabel = user?.academicClass
            ? `📚 ${formatAcademicClassLabel(user.academicClass)}`
            : '📚 Board Tests';

          return (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-2.5 sm:p-3 shadow-xs space-y-2 md:space-y-0">
              {/* Mobile Compact Controls (< md): Zero wasted whitespace */}
              <div className="flex flex-col gap-2 md:hidden">
                {!isAcademics && hasBothTracks && (
                  <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 gap-1">
                    <button
                      type="button"
                      onClick={() => handleExamSelect(dualCompExam)}
                      className={`flex-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        examFilter !== 'OTHER' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {dualCompLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExamSelect('OTHER')}
                      className={`flex-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        examFilter === 'OTHER' ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {dualBoardLabel}
                    </button>
                  </div>
                )}
                {(isTeacherOrAdmin || !user || isAcademics) && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {isAcademics ? (
                      <div className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-600 text-white flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Class 8th–12th &amp; B.Tech</span>
                      </div>
                    ) : (
                      <select
                        aria-label="Select Exam"
                        value={examFilter}
                        onChange={(e) => handleExamSelect(e.target.value as 'GATE' | 'IIT_JAM' | 'JEE_MAINS' | 'ALL')}
                        className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="GATE">🎓 GATE</option>
                        <option value="IIT_JAM">IIT JAM</option>
                        <option value="JEE_MAINS">⚛️ JEE Mains</option>
                        {isTeacherOrAdmin && <option value="ALL">All Competitive</option>}
                      </select>
                    )}

                    {examFilter === 'GATE' && (isTeacherOrAdmin || !user) && (
                      <select
                        aria-label="Select GATE Paper"
                        value={gateBranchFilter}
                        onChange={(e) => setGateBranchFilter(e.target.value as 'ALL' | 'DA' | 'AE' | 'CE')}
                        className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="ALL">All Papers</option>
                        <option value="DA">🤖 DA</option>
                        <option value="AE">🚀 AE</option>
                        <option value="CE">🏗️ CE</option>
                      </select>
                    )}

                    {isTeacherOrAdmin && (testsWithPendingCount > 0 || onlyPendingGrading) && (
                      <button
                        type="button"
                        onClick={() => setPendingGradingFilter(!onlyPendingGrading)}
                        className={`ml-auto px-2.5 py-1.5 rounded-xl text-[11px] font-black transition flex items-center gap-1 cursor-pointer whitespace-nowrap border ${
                          onlyPendingGrading
                            ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-xs'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        <span>Needs Grading</span>
                        <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-slate-950/10">
                          {testsWithPendingCount} &bull; {totalPendingSheetsCount}
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {/* Single-row Search + Category Dropdown on Mobile */}
                <div className="flex items-center gap-2 w-full">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search tests or subjects..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50 focus:bg-white"
                    />
                  </div>
                  {!effectiveAcademics && categoryOptions.length > 1 && (
                    <select
                      aria-label="Filter by category"
                      value={selectedCategory}
                      onChange={(e) => handleCategorySelect(e.target.value)}
                      className="shrink-0 max-w-[44%] px-2.5 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 text-xs font-bold text-indigo-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {categoryOptions.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {/* Desktop / Tablet Controls (md+): Fast 1-click pills + Search */}
              <div className="hidden md:flex flex-row items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  {!isAcademics && hasBothTracks && (
                    <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 gap-1">
                      <button
                        type="button"
                        onClick={() => handleExamSelect(dualCompExam)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                          examFilter !== 'OTHER' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {dualCompLabel}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExamSelect('OTHER')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                          examFilter === 'OTHER' ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {dualBoardLabel}
                      </button>
                    </div>
                  )}
                  {isAcademics ? (
                    <div className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-600 text-white shadow-xs flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Class 8th–12th &amp; B.Tech Exams</span>
                    </div>
                  ) : (isTeacherOrAdmin || !user) ? (
                    <div className="flex flex-wrap items-center bg-slate-100 p-1 rounded-xl border border-slate-200 gap-1">
                      <button
                        type="button"
                        onClick={() => handleExamSelect('GATE')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                          examFilter === 'GATE' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <GraduationCap className="w-3.5 h-3.5" />
                        <span>GATE</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExamSelect('IIT_JAM')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                          examFilter === 'IIT_JAM' ? 'bg-violet-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <span>IIT JAM</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExamSelect('JEE_MAINS')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                          examFilter === 'JEE_MAINS' ? 'bg-cyan-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Atom className="w-3.5 h-3.5" />
                        <span>JEE Mains</span>
                      </button>
                      {isTeacherOrAdmin && (
                        <button
                          type="button"
                          onClick={() => handleExamSelect('ALL')}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                            examFilter === 'ALL' ? 'bg-slate-800 text-white shadow-xs' : 'text-slate-500 hover:text-slate-900'
                          }`}
                        >
                          <span>All Competitive</span>
                        </button>
                      )}
                    </div>
                  ) : null}

                  {examFilter === 'GATE' && (
                    isTeacherOrAdmin || !user ? (
                      <div className="flex flex-wrap items-center bg-slate-100 p-1 rounded-xl border border-slate-200 gap-1">
                        {(['ALL', 'DA', 'AE', 'CE'] as const).map((branch) => (
                          <button
                            key={branch}
                            type="button"
                            onClick={() => setGateBranchFilter(branch)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                              gateBranchFilter === branch ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {branch === 'ALL' ? 'All Papers' : branch === 'DA' ? '🤖 DA' : branch === 'AE' ? '🚀 AE' : '🏗️ CE'}
                          </button>
                        ))}
                      </div>
                    ) : user?.gateSubject ? (
                      <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                        <span className="font-extrabold">{getGatePaperBadge(user.gateSubject).emoji} {getGatePaperBadge(user.gateSubject).label}</span>
                      </div>
                    ) : null
                  )}

                  {!effectiveAcademics && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {categoryOptions.map((cat) => (
                        <button
                          key={cat.id}
                          onClick={() => handleCategorySelect(cat.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                            selectedCategory === cat.id
                              ? 'bg-indigo-600 text-white shadow-xs'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {cat.desktopLabel}
                        </button>
                      ))}
                    </div>
                  )}

                  {isTeacherOrAdmin && (testsWithPendingCount > 0 || onlyPendingGrading) && (
                    <div className="flex flex-wrap items-center bg-slate-100 p-1 rounded-xl border border-slate-200 gap-1">
                      <button
                        type="button"
                        onClick={() => setPendingGradingFilter(true)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-black transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                          onlyPendingGrading
                            ? 'bg-amber-500 text-slate-950 shadow-xs'
                            : 'text-slate-700 hover:bg-amber-50 hover:text-amber-900'
                        }`}
                      >
                        <span>Needs Grading</span>
                        <span
                          className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                            onlyPendingGrading ? 'bg-slate-950/15 text-slate-950' : 'bg-amber-500 text-slate-950'
                          }`}
                        >
                          {testsWithPendingCount} &bull; {totalPendingSheetsCount}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingGradingFilter(false)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                          !onlyPendingGrading ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        All Tests
                      </button>
                    </div>
                  )}
                </div>

                {/* Desktop Search Input */}
                <div className="relative w-64 lg:w-72 shrink-0">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search by test name or subject..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50 focus:bg-white"
                  />
                </div>
              </div>
            </div>
          );
        })()}

        {/* Active Pending Grading Queue Summary Banner */}
        {isTeacherOrAdmin && onlyPendingGrading && !loading && (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse shrink-0" />
              <div>
                <p className="text-xs sm:text-sm font-black text-amber-950">
                  {totalPendingSheetsCount > 0
                    ? `${totalPendingSheetsCount} Written Sheet${totalPendingSheetsCount === 1 ? '' : 's'} Pending Check across ${testsWithPendingCount} Test${testsWithPendingCount === 1 ? '' : 's'}`
                    : 'All Written Sheets Checked!'}
                </p>
                <p className="text-[11px] text-amber-800">
                  {totalPendingSheetsCount > 0
                    ? 'Showing only tests with unreviewed student answer sheets, sorted by pending count.'
                    : 'No unreviewed finalized sheets remaining in this portal.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPendingGradingFilter(false)}
              className="px-3.5 py-1.5 rounded-xl bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 text-xs font-black transition cursor-pointer shrink-0 self-start sm:self-auto"
            >
              Show All Tests
            </button>
          </div>
        )}

        {/* Test Cards Grid */}
        {loading ? (
          <TestCardsSkeleton count={6} />
        ) : filteredTests.length === 0 ? (
          onlyPendingGrading ? (
            <div className="bg-white rounded-3xl border border-emerald-200 p-10 sm:p-12 text-center shadow-xs space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200">
                <CheckCircle className="w-8 h-8" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="text-xl font-black text-slate-900">All Written Sheets Graded!</h2>
                <p className="text-xs sm:text-sm text-slate-500">
                  There are currently no unreviewed finalized answer sheets awaiting your evaluation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingGradingFilter(false)}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-sm transition cursor-pointer"
              >
                Show All Tests
              </button>
            </div>
          ) : (
          <div className="bg-white rounded-3xl border border-slate-200/80 p-10 sm:p-14 text-center shadow-xs space-y-6">
            <div className="w-20 h-20 rounded-3xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto border border-indigo-100 shadow-inner">
              <Layers className="w-10 h-10" />
            </div>

            <div className="space-y-2 max-w-md mx-auto">
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                {loadError && tests.length === 0
                  ? 'Unable to Load Test Series'
                  : tests.length === 0
                  ? `${examFilter === 'IIT_JAM' ? 'IIT JAM' : examFilter === 'JEE_MAINS' ? 'JEE Mains' : examFilter === 'OTHER' ? 'School & College' : 'GATE'} Test Series Under Preparation`
                  : 'No Matching Tests Found'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                {loadError && tests.length === 0
                  ? loadError
                  : tests.length === 0
                  ? `Faculty mock tests for ${examFilter === 'IIT_JAM' ? 'IIT JAM' : examFilter === 'JEE_MAINS' ? 'JEE Mains' : examFilter === 'OTHER' ? 'School & College' : 'GATE'} are being curated. Check back soon or upload new papers if you are an instructor.`
                  : 'Try adjusting your search query or switching categories.'}
              </p>
            </div>

            {loadError && tests.length === 0 ? (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => void loadOfficialTests(true)}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs sm:text-sm shadow-md transition-all cursor-pointer"
                >
                  <span>Retry Loading</span>
                </button>
              </div>
            ) : !isAcademics && !isTeacherOrAdmin && (user?.targetExam === 'OTHER' || user?.targetExam === 'SKILLS') ? (
              <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => navigate(user.targetExam === 'SKILLS' ? '/skills' : '/academics/test-series')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs sm:text-sm transition-all cursor-pointer"
                >
                  <span>{user.targetExam === 'SKILLS' ? 'Go to Skill Courses' : 'Go to Board & College Tests'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/settings')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl text-xs sm:text-sm transition-all cursor-pointer"
                >
                  <span>Enroll in Competitive Exam</span>
                </button>
              </div>
            ) : tests.length > 0 ? (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('ALL');
                    setGateSectionTab('ALL');
                    setMathSubjectTab('ALL');
                    setCoreSubjectTab('ALL');
                    setStreamSubjectTab('ALL');
                    setJeeClassTab('ALL');
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl text-xs sm:text-sm transition-all cursor-pointer"
                >
                  <span>Clear Filters</span>
                </button>
              </div>
            ) : null}

            {isTeacherOrAdmin && (
              <div className="pt-2">
                <button
                  onClick={() => setIsUploadModalOpen(true)}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs sm:text-sm shadow-md transition-all cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Upload First Test Series (.json)</span>
                </button>
              </div>
            )}
          </div>
          )
        ) : (() => {
          const isEngMathItem = isGateMathOrAptitudeTest;

          const getMatchedReport = (test: OfficialTestItem): SavedReportCard | undefined => {
            if (isTeacherOrAdmin || !user) return undefined;
            return studentReportMap[test.id] || studentReportMap[`title:${test.title.trim().toLowerCase()}`];
          };

          const renderTestCard = (test: OfficialTestItem) => {
            const matchedReport = getMatchedReport(test);
            const isOtherTest = test.examCategory === 'OTHER';
            const isTimeLocked =
              !isTeacherOrAdmin &&
              Boolean(test.opensAt && nowMs < new Date(test.opensAt).getTime());
            const isRankPushTest = test.category === 'RANK_PUSH';
            const canTakeThisTest =
              !isTimeLocked &&
              (isTeacherOrAdmin ||
                (isRankPushTest
                  ? hasRankPushAccess(user)
                  : isOtherTest || Boolean(test.isFree) || hasExamPassAccess(user, test.examCategory)));
            const isHighlighted = Boolean(highlightedTestId && test.id === highlightedTestId);
            const pendingCount = isTeacherOrAdmin ? test.pendingGradingCount || 0 : 0;
            const isNeedsGradingHighlight = pendingCount > 0;
            return (
              <div
                id={`test-card-${test.id}`}
                key={test.id}
                className={`bg-white rounded-2xl border p-3.5 sm:p-4 shadow-xs hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between gap-2.5 relative overflow-hidden ${
                  isHighlighted
                    ? 'border-emerald-500 ring-2 ring-emerald-500/70 shadow-lg'
                    : isNeedsGradingHighlight
                    ? 'border-amber-400 ring-2 ring-amber-400/70 shadow-lg'
                    : canTakeThisTest
                    ? 'border-slate-200/90 hover:border-indigo-300'
                    : 'border-slate-200 bg-slate-50/40'
                }`}
              >
                <div className="space-y-2">
                  {/* Admin / Faculty Management Toolbar (Dedicated Full-Width Row) */}
                  {isTeacherOrAdmin && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5 pb-2 border-b border-slate-100">
                      <button
                        onClick={() => handleToggleAccess(test.id, Boolean(test.isFree))}
                        disabled={togglingAccessId === test.id}
                        className={`px-2.5 py-1 rounded-lg transition cursor-pointer flex items-center gap-1.5 text-[11px] font-bold border whitespace-nowrap shrink-0 ${
                          test.isFree
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                        }`}
                        title={
                          test.isFree
                            ? 'Currently Free for all students. Click to LOCK for Paid/Pro students.'
                            : 'Currently Locked for Paid/Pro students. Click to make FREE for all students.'
                        }
                      >
                        {togglingAccessId === test.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : test.isFree ? (
                          <>
                            <Unlock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>Free</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span>Pro Pass</span>
                          </>
                        )}
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setNotesError(null);
                            setNotesModalTest(test);
                          }}
                          className={`px-2.5 py-1 rounded-lg transition cursor-pointer flex items-center gap-1 text-[11px] font-bold border whitespace-nowrap shrink-0 ${
                            test.hasRevisionNotes
                              ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                              : 'text-slate-500 bg-slate-100 hover:bg-slate-200 hover:text-slate-700 border-slate-200/80'
                          }`}
                          title={test.hasRevisionNotes ? `Revision Notes PDF: ${test.revisionNotesFileName || 'Uploaded'}` : 'Upload Revision Notes PDF'}
                        >
                          <FileText className={`w-3.5 h-3.5 shrink-0 ${test.hasRevisionNotes ? 'text-emerald-600' : 'text-slate-400'}`} />
                          <span>Notes</span>
                        </button>
                        <button
                          onClick={() => handleOpenDiagramManagerForTest(test.id, test.title)}
                          disabled={loadingDiagramQuestions}
                          className="px-2.5 py-1 text-indigo-700 bg-indigo-50/80 hover:bg-indigo-100 border border-indigo-200/80 rounded-lg transition cursor-pointer flex items-center gap-1 text-[11px] font-bold whitespace-nowrap shrink-0"
                          title="Attach or Manage Diagrams for this Paper"
                        >
                          <ImageIcon className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <span>Diagrams</span>
                        </button>
                        <button
                          onClick={() => handleOpenEditModal(test)}
                          className="px-2.5 py-1 text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200/80 rounded-lg transition cursor-pointer flex items-center gap-1 text-[11px] font-bold whitespace-nowrap shrink-0"
                          title="Edit Test Series Specifications"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                          <span>Edit</span>
                        </button>
                        <button
                          onClick={() => handleDeleteTest(test.id, test.title)}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer shrink-0"
                          title="Delete Official Test"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Full-Width Badges Row + Top-Right Student Notes Button */}
                  <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap min-w-0 flex-1">
                    {isNeedsGradingHighlight && (
                      <span className="px-2.5 py-1 rounded-lg text-[11px] font-black border bg-amber-100 text-amber-950 border-amber-300 whitespace-nowrap inline-flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-600 animate-pulse" />
                        <span>
                          {pendingCount} {pendingCount === 1 ? 'Copy' : 'Copies'} Pending Check
                        </span>
                      </span>
                    )}
                    {test.examCategory === 'JEE_MAINS' ? (
                      <span className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold tracking-wide border bg-cyan-50 text-cyan-800 border-cyan-200 whitespace-nowrap inline-flex items-center gap-1">
                        <span>⚛️</span>
                        <span>JEE Mains</span>
                      </span>
                    ) : test.examCategory === 'IIT_JAM' ? (
                      <span className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold tracking-wide border bg-violet-50 text-violet-800 border-violet-200 whitespace-nowrap inline-flex items-center gap-1">
                        <span>🔬</span>
                        <span>IIT JAM</span>
                      </span>
                    ) : test.examCategory === 'OTHER' ? (
                      <span className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold tracking-wide border bg-amber-50 text-amber-800 border-amber-200 whitespace-nowrap inline-flex items-center gap-1">
                        <span>📚</span>
                        <span>{test.academicClass ? formatAcademicClassLabel(test.academicClass) : 'Boards'}</span>
                      </span>
                    ) : (
                      <span className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold tracking-wide border whitespace-nowrap inline-flex items-center gap-1 ${getGatePaperBadge(test.gatePaper).badgeClass}`}>
                        <span>{getGatePaperBadge(test.gatePaper).emoji}</span>
                        <span>{getGatePaperBadge(test.gatePaper).label}</span>
                      </span>
                    )}
                    {!isTeacherOrAdmin && (test.isFree || isOtherTest) && (
                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap inline-flex items-center gap-1">
                        <Unlock className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                        <span>Free</span>
                      </span>
                    )}
                    {matchedReport && (
                      <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap inline-flex items-center gap-1">
                        <CheckCircle className="w-3 h-3 text-emerald-600 shrink-0" />
                        <span>Done &bull; {matchedReport.score}/{matchedReport.maxMarks}</span>
                      </span>
                    )}
                    <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200/80 whitespace-nowrap">
                      {test.category === 'FULL_MOCK'
                        ? (test.examCategory === 'JEE_MAINS' ? 'Full Mock' : test.examCategory === 'IIT_JAM' ? 'Full 60-Q Mock' : test.examCategory === 'OTHER' ? 'Mock Test' : 'Full 65-Q Mock')
                        : test.category === 'SUBJECT_PACK'
                        ? (test.examCategory === 'JEE_MAINS' ? 'Sectional Mock' : 'Subject Pack')
                        : (test.examCategory === 'JEE_MAINS' ? 'Chapter Test' : 'Topic Test')}
                    </span>
                    {test.examCategory === 'JEE_MAINS' && (test.academicClass === 'CLASS_11' || test.academicClass === 'CLASS_12') && (
                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap">
                        {test.academicClass === 'CLASS_11' ? 'Class 11' : 'Class 12'}
                      </span>
                    )}
                    {(test.subject || inferSubjectFromTitle(test.title, test.examCategory)) && (
                      <span className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-50 text-slate-600 border border-slate-200/60 whitespace-nowrap truncate max-w-[180px]">
                        {test.subject || inferSubjectFromTitle(test.title, test.examCategory)}
                      </span>
                    )}
                  </div>
                  {!isTeacherOrAdmin && test.hasRevisionNotes && (
                    <button
                      type="button"
                      onClick={() => handleOpenRevisionNotes(test, canTakeThisTest)}
                      className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shadow-2xs ${
                        !canTakeThisTest && !isTimeLocked
                          ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                          : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                      }`}
                      title={
                        !canTakeThisTest && !isTimeLocked
                          ? 'Pro Pass required to open Revision Notes PDF'
                          : `Open Revision Notes PDF${test.revisionNotesFileName ? `: ${test.revisionNotesFileName}` : ''}`
                      }
                    >
                      {!canTakeThisTest && !isTimeLocked ? (
                        <Lock className="w-3 h-3 text-amber-600 shrink-0" />
                      ) : (
                        <FileText className="w-3 h-3 text-indigo-600 shrink-0" />
                      )}
                      <span>Notes</span>
                    </button>
                  )}
                  </div>

                  {/* Title & Description */}
                  <div>
                    <h3 className="font-bold text-sm sm:text-[15px] text-slate-900 tracking-tight leading-snug line-clamp-2">
                      {test.title}
                    </h3>
                    <p className="text-[11px] text-slate-500 line-clamp-1 mt-1">
                      {test.description || `Official mock paper for ${test.examCategory === 'JEE_MAINS' ? 'JEE Mains' : test.examCategory === 'IIT_JAM' ? 'IIT JAM' : 'GATE'} preparation.`}
                    </p>
                    {test.matchingReelSlug && (
                      <button
                        type="button"
                        onClick={() => navigate(`/reels?video=${encodeURIComponent(test.matchingReelSlug!)}`)}
                        className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-extrabold transition cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current shrink-0" />
                        <span>PYQ Reel dekho</span>
                      </button>
                    )}
                  </div>

                  {/* Test Metrics Grid */}
                  <div className="grid grid-cols-3 divide-x divide-slate-200/80 py-1.5 px-2 bg-slate-50/80 rounded-xl border border-slate-200/60 text-center">
                    <div className="px-1">
                      <span className="block text-[9px] text-slate-400 font-semibold uppercase tracking-wider">Questions</span>
                      <span className="font-bold text-xs text-slate-800 block">{test.totalQuestions}</span>
                    </div>
                    <div className="px-1">
                      <span className="block text-[9px] text-slate-400 font-semibold uppercase tracking-wider">Marks</span>
                      <span className="font-bold text-xs text-slate-800 block">{test.totalMarks}</span>
                    </div>
                    <div className="px-1">
                      <span className="block text-[9px] text-slate-400 font-semibold uppercase tracking-wider">Duration</span>
                      <span className="font-bold text-xs text-slate-800 block">{test.durationMinutes}m</span>
                    </div>
                  </div>
                </div>

                {/* Card Action Buttons */}
                <div className="pt-1">
                  {isTeacherOrAdmin ? (
                    <div className="space-y-2">
                      {test.opensAt && nowMs < new Date(test.opensAt).getTime() && (
                        <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-amber-800 bg-amber-50 py-1.5 px-2.5 rounded-xl border border-amber-200">
                          <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>Scheduled: {formatIstUnlockLabel(test.opensAt)} IST (Locked for Students)</span>
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={loadingPreviewId === test.id}
                        onClick={() => handleOpenPreviewModal(test)}
                        className={`relative overflow-hidden w-full py-2.5 sm:py-3 px-4 rounded-2xl text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md transition cursor-pointer disabled:opacity-70 whitespace-nowrap ${
                          loadingPreviewId === test.id
                            ? 'bg-slate-950 cursor-wait scale-[0.98]'
                            : 'bg-slate-900 hover:bg-indigo-700'
                        }`}
                      >
                        {loadingPreviewId === test.id ? (
                          <ActionButtonLoadingContent tone="indigo" label="Loading Preview..." size="xs" />
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5 shrink-0" />
                            <span>Preview Full Test Paper ({test.totalQuestions} Qs)</span>
                          </>
                        )}
                      </button>

                      {(test.requiresAnswerSheet || (test._count?.answerSheetSubmissions || 0) > 0) && (
                        <button
                          type="button"
                          onClick={() => setSheetQueueTest({ id: test.id, title: test.title })}
                          className={`w-full py-2 px-3 sm:px-4 rounded-xl font-black text-xs flex items-center justify-center gap-2 transition cursor-pointer sm:whitespace-nowrap text-center ${
                            pendingCount > 0
                              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-sm'
                              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold'
                          }`}
                        >
                          <Camera className={`w-3.5 h-3.5 shrink-0 ${pendingCount > 0 ? 'text-slate-950' : 'text-emerald-700'}`} />
                          <span>
                            {pendingCount > 0
                              ? `Grade ${pendingCount} Pending Sheet${pendingCount === 1 ? '' : 's'} (${test._count?.answerSheetSubmissions || pendingCount} total)`
                              : `View Answer Sheets (${test._count?.answerSheetSubmissions || 0})`}
                          </span>
                        </button>
                      )}
                    </div>
                  ) : isTimeLocked ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-center gap-1.5 text-xs font-extrabold text-slate-700 bg-slate-100 py-2.5 px-3 rounded-2xl border border-slate-200">
                        <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>Locked &bull; Opens {formatIstUnlockLabel(test.opensAt)} IST</span>
                      </div>
                    </div>
                  ) : canTakeThisTest ? (
                    <div className="space-y-2">
                      {(test.isFree || isOtherTest) && !hasExamPassAccess(user, test.examCategory) && !isTeacherOrAdmin && (
                        <div className="flex items-center justify-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 py-1 rounded-lg border border-emerald-200">
                          <Unlock className="w-3 h-3 text-emerald-600 shrink-0" />
                          <span>{isOtherTest ? 'Free Test Paper · No Pass Needed' : 'Free Sample Mock · No Pass Needed'}</span>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          disabled={launchingId === test.id}
                          onClick={() => handleLaunchOfficialTest(test.id, 'exam')}
                          className={`relative overflow-hidden flex-1 min-w-[120px] py-2 px-3.5 rounded-xl text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm shadow-indigo-600/20 transition cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                            launchingAction?.testId === test.id && launchingAction.mode === 'exam'
                              ? 'bg-slate-900 cursor-wait scale-[0.98]'
                              : 'bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800'
                          }`}
                        >
                          {launchingAction?.testId === test.id && launchingAction.mode === 'exam' ? (
                            <ActionButtonLoadingContent tone="indigo" label="Loading Exam..." size="xs" />
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5 shrink-0 fill-current" />
                              <span>{matchedReport ? 'Re-attempt' : 'Start CBT Exam'}</span>
                            </>
                          )}
                        </button>
                        {matchedReport && (
                          <button
                            type="button"
                            onClick={() =>
                              navigate(
                                `${test.examCategory === 'OTHER' ? '/academics/report-cards' : '/report-cards'}?reportId=${encodeURIComponent(matchedReport.id)}`
                              )
                            }
                            className="py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition cursor-pointer whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5 shrink-0" />
                            <span>Inspect</span>
                          </button>
                        )}
                        <button
                          disabled={launchingId === test.id}
                          onClick={() => handleLaunchOfficialTest(test.id, 'practice')}
                          className={`relative overflow-hidden py-2 px-3.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                            launchingAction?.testId === test.id && launchingAction.mode === 'practice'
                              ? 'bg-slate-800 text-white cursor-wait scale-[0.98]'
                              : 'bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700'
                          }`}
                        >
                          {launchingAction?.testId === test.id && launchingAction.mode === 'practice' ? (
                            <ActionButtonLoadingContent tone="indigo" label="Opening..." size="xs" />
                          ) : (
                            <span>Practice</span>
                          )}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-amber-700 bg-amber-50 py-1.5 rounded-xl border border-amber-200/60">
                        <Lock className="w-3.5 h-3.5 text-amber-600" />
                        <span>Included in Pro Pass</span>
                      </div>
                      <button
                        onClick={() => {
                          const desiredPlanId =
                            test.category === 'RANK_PUSH' ? 'gate-rank-push-pass' : resolvePlanIdForExam(test.examCategory);
                          const live = planMap[desiredPlanId];
                          if (live) setBoosterPlan(live);
                          setIsPaymentModalOpen(true);
                        }}
                        className="w-full py-2.5 px-3 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-amber-500/20 transition cursor-pointer active:scale-98"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          Unlock for{' '}
                          {test.examCategory === 'IIT_JAM'
                            ? `₹${jamTestsLivePrice}`
                            : test.examCategory === 'JEE_MAINS'
                            ? `₹${planMap['jee-complete-pass']?.price ?? 299}`
                            : `₹${planMap['gate-complete-pass']?.price ?? 299}`}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          };

          if (examFilter === 'GATE') {
            const engMathTests = filteredTests.filter(isEngMathItem);
            const coreTests = filteredTests.filter((t) => !isEngMathItem(t));
            const activeGateLabel =
              isTeacherOrAdmin || !user
                ? gateBranchFilter !== 'ALL'
                  ? `${getGatePaperBadge(gateBranchFilter).emoji} ${getGatePaperBadge(gateBranchFilter).label}`
                  : 'All GATE Branches'
                : user?.gateSubject
                ? `${getGatePaperBadge(user.gateSubject).emoji} ${getGatePaperBadge(user.gateSubject).label}`
                : 'All GATE Branches';

            const buildSubjectGroups = (list: OfficialTestItem[], section: 'MATH' | 'CORE') => {
              const counts = new Map<string, number>();
              for (const item of list) {
                const label = getNormalizedGateSubject(item, section);
                counts.set(label, (counts.get(label) || 0) + 1);
              }
              return Array.from(counts.entries()).map(([label, count]) => ({ label, count }));
            };

            const mathSubjects = buildSubjectGroups(engMathTests, 'MATH');
            const coreSubjects = buildSubjectGroups(coreTests, 'CORE');
            const activeMathSubject = mathSubjects.some((s) => s.label === mathSubjectTab) ? mathSubjectTab : 'ALL';
            const activeCoreSubject = coreSubjects.some((s) => s.label === coreSubjectTab) ? coreSubjectTab : 'ALL';

            const visibleMathTests =
              activeMathSubject === 'ALL'
                ? engMathTests
                : engMathTests.filter((t) => getNormalizedGateSubject(t, 'MATH') === activeMathSubject);
            const visibleCoreTests =
              activeCoreSubject === 'ALL'
                ? coreTests
                : coreTests.filter((t) => getNormalizedGateSubject(t, 'CORE') === activeCoreSubject);

            const mathDoneCount = visibleMathTests.filter((t) => Boolean(getMatchedReport(t))).length;
            const coreDoneCount = visibleCoreTests.filter((t) => Boolean(getMatchedReport(t))).length;

            const renderGateSection = (opts: {
              emoji: string;
              title: string;
              subtitle: string;
              allCount: number;
              visibleTests: OfficialTestItem[];
              subjects: { label: string; count: number }[];
              activeSubject: string;
              onSelectSubject: (label: string) => void;
              doneCount: number;
              emptyMessage: string;
              tone: 'emerald' | 'indigo';
            }) => {
              const isEmerald = opts.tone === 'emerald';
              const activeChipClass = isEmerald
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                : 'bg-indigo-600 text-white border-indigo-600 shadow-xs';
              const idleChipClass = isEmerald
                ? 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300 hover:text-emerald-700'
                : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300 hover:text-indigo-700';
              const badgeClass = isEmerald
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-indigo-50 text-indigo-700 border-indigo-200';
              const progressFillClass = isEmerald ? 'bg-emerald-500' : 'bg-indigo-600';

              return (
                <section className="space-y-3 min-w-0">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-slate-200">
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <h2 className="text-sm sm:text-lg font-extrabold text-slate-900 flex items-center gap-1.5 truncate">
                          <span>{opts.emoji}</span>
                          <span className="truncate">{opts.title}</span>
                        </h2>
                        <p className="hidden sm:block text-xs text-slate-500 mt-0.5">{opts.subtitle}</p>
                      </div>
                      <span className={`sm:hidden shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badgeClass}`}>
                        {opts.visibleTests.length} {opts.visibleTests.length === 1 ? 'Test' : 'Tests'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                      {!isTeacherOrAdmin && user && opts.visibleTests.length > 0 && (
                        <div className="flex items-center gap-2 flex-1 sm:flex-initial px-2.5 py-1 rounded-xl sm:rounded-full bg-white border border-slate-200 text-[11px] font-bold text-slate-700">
                          <span className="shrink-0">{opts.doneCount} / {opts.visibleTests.length} Done</span>
                          <div className="flex-1 sm:w-20 h-1.5 rounded-full bg-slate-100 overflow-hidden min-w-[60px]">
                            <div
                              className={`h-full ${progressFillClass} rounded-full transition-all`}
                              style={{ width: `${Math.round((opts.doneCount / opts.visibleTests.length) * 100)}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-extrabold text-slate-500 sm:hidden shrink-0">
                            {Math.round((opts.doneCount / opts.visibleTests.length) * 100)}%
                          </span>
                        </div>
                      )}
                      <span className={`hidden sm:inline-flex px-3 py-1 rounded-full text-xs font-bold border ${badgeClass}`}>
                        {opts.visibleTests.length} {opts.visibleTests.length === 1 ? 'Test' : 'Tests'}
                      </span>
                    </div>
                  </div>

                  {opts.subjects.length > 1 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap pb-0.5">
                      <button
                        type="button"
                        onClick={() => opts.onSelectSubject('ALL')}
                        className={`shrink-0 px-2.5 py-1 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          opts.activeSubject === 'ALL' ? activeChipClass : idleChipClass
                        }`}
                      >
                        All ({opts.allCount})
                      </button>
                      {opts.subjects.map((sub) => (
                        <button
                          key={sub.label}
                          type="button"
                          onClick={() => opts.onSelectSubject(sub.label)}
                          className={`shrink-0 px-2.5 py-1 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            opts.activeSubject === sub.label ? activeChipClass : idleChipClass
                          }`}
                        >
                          {sub.label} ({sub.count})
                        </button>
                      ))}
                    </div>
                  )}

                  {opts.visibleTests.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 text-center text-xs sm:text-sm text-slate-500">
                      {opts.emptyMessage}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
                      {opts.visibleTests.map(renderTestCard)}
                    </div>
                  )}
                </section>
              );
            };

            return (
              <div className="space-y-4">
                {/* Above-the-fold 1-Click Section Switcher */}
                <div className="bg-white rounded-2xl border border-slate-200/90 p-2 sm:p-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setGateSectionTab('MATH')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer ${
                        gateSectionTab === 'MATH'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                      }`}
                    >
                      <span>📐</span>
                      <span>Engg. Maths &amp; Aptitude ({engMathTests.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setGateSectionTab('CORE')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer ${
                        gateSectionTab === 'CORE'
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'bg-slate-100 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700'
                      }`}
                    >
                      <span>📘</span>
                      <span>Core ({coreTests.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setGateSectionTab('ALL')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer ${
                        gateSectionTab === 'ALL'
                          ? 'bg-slate-900 text-white shadow-sm'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      <span>✨</span>
                      <span>Both</span>
                    </button>
                  </div>
                  <span className="hidden sm:inline text-[11px] font-medium text-slate-500 px-1">
                    Quick section filter
                  </span>
                </div>

                {/* Section 1 (Top): Engineering Mathematics & Aptitude (Common for All GATE Branches) */}
                {(gateSectionTab === 'ALL' || gateSectionTab === 'MATH') &&
                  renderGateSection({
                    emoji: '📐',
                    title: 'Engineering Mathematics & Aptitude',
                    subtitle: 'Common for all GATE branches (DA, AE, CE). Included with every GATE Pass.',
                    allCount: engMathTests.length,
                    visibleTests: visibleMathTests,
                    subjects: mathSubjects,
                    activeSubject: activeMathSubject,
                    onSelectSubject: setMathSubjectTab,
                    doneCount: mathDoneCount,
                    emptyMessage: 'No Engineering Mathematics or Aptitude tests match the current filter.',
                    tone: 'emerald',
                  })}

                {/* Section 2 (Below): Core Subject */}
                {(gateSectionTab === 'ALL' || gateSectionTab === 'CORE') &&
                  renderGateSection({
                    emoji: '📘',
                    title: `Core Subject — ${activeGateLabel}`,
                    subtitle: 'Full mocks and subject tests for your core GATE paper.',
                    allCount: coreTests.length,
                    visibleTests: visibleCoreTests,
                    subjects: coreSubjects,
                    activeSubject: activeCoreSubject,
                    onSelectSubject: setCoreSubjectTab,
                    doneCount: coreDoneCount,
                    emptyMessage: 'No Core Subject tests match the current filter.',
                    tone: 'indigo',
                  })}
              </div>
            );
          }

          const isJeeView = !effectiveAcademics && examFilter === 'JEE_MAINS';
          const jeeClassCounts = {
            ALL: filteredTests.length,
            CLASS_11: filteredTests.filter((t) => t.academicClass === 'CLASS_11').length,
            CLASS_12: filteredTests.filter((t) => t.academicClass === 'CLASS_12').length,
          };
          const classScopedTests =
            isJeeView && jeeClassTab !== 'ALL'
              ? filteredTests.filter((t) => t.academicClass === jeeClassTab || t.academicClass === 'ALL')
              : filteredTests;

          const streamSubjectCounts = new Map<string, number>();
          for (const item of classScopedTests) {
            const subLabel = (item.subject || inferSubjectFromTitle(item.title, item.examCategory) || 'General').trim();
            streamSubjectCounts.set(subLabel, (streamSubjectCounts.get(subLabel) || 0) + 1);
          }
          const streamSubjects = Array.from(streamSubjectCounts.entries()).map(([label, count]) => ({ label, count }));
          const activeStreamSubject = streamSubjects.some((s) => s.label === streamSubjectTab) ? streamSubjectTab : 'ALL';
          const visibleStreamTests =
            activeStreamSubject === 'ALL'
              ? classScopedTests
              : classScopedTests.filter(
                  (t) => (t.subject || inferSubjectFromTitle(t.title, t.examCategory) || 'General').trim() === activeStreamSubject
                );
          const streamDoneCount = visibleStreamTests.filter((t) => Boolean(getMatchedReport(t))).length;
          const streamHeader = effectiveAcademics
            ? {
                emoji: '📚',
                title: user?.academicClass ? `${formatAcademicClassLabel(user.academicClass)} Test Series` : 'School & College Test Series',
                subtitle: 'Mock tests and subject papers for your class.',
              }
            : examFilter === 'IIT_JAM'
            ? {
                emoji: '🔬',
                title: 'IIT JAM Test Series',
                subtitle: 'Mock tests and subject tests for IIT JAM.',
              }
            : examFilter === 'JEE_MAINS'
            ? {
                emoji: '⚛️',
                title: 'JEE Mains Test Series',
                subtitle: 'Mock tests and chapter tests for JEE Mains.',
              }
            : {
                emoji: '🎯',
                title: 'Competitive Test Series',
                subtitle: 'Official mock tests across all exam tracks.',
              };

          return (
            <div className="space-y-3 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-slate-200">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-lg font-extrabold text-slate-900 flex items-center gap-1.5 truncate">
                      <span>{streamHeader.emoji}</span>
                      <span className="truncate">{streamHeader.title}</span>
                    </h2>
                    <p className="hidden sm:block text-xs text-slate-500 mt-0.5">{streamHeader.subtitle}</p>
                  </div>
                  <span className="sm:hidden shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-bold border bg-indigo-50 text-indigo-700 border-indigo-200">
                    {visibleStreamTests.length} {visibleStreamTests.length === 1 ? 'Test' : 'Tests'}
                  </span>
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                  {!isTeacherOrAdmin && user && visibleStreamTests.length > 0 && (
                    <div className="flex items-center gap-2 flex-1 sm:flex-initial px-2.5 py-1 rounded-xl sm:rounded-full bg-white border border-slate-200 text-[11px] font-bold text-slate-700">
                      <span className="shrink-0">{streamDoneCount} / {visibleStreamTests.length} Done</span>
                      <div className="flex-1 sm:w-20 h-1.5 rounded-full bg-slate-100 overflow-hidden min-w-[60px]">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all"
                          style={{ width: `${Math.round((streamDoneCount / visibleStreamTests.length) * 100)}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-extrabold text-slate-500 sm:hidden shrink-0">
                        {Math.round((streamDoneCount / visibleStreamTests.length) * 100)}%
                      </span>
                    </div>
                  )}
                  <span className="hidden sm:inline-flex px-3 py-1 rounded-full text-xs font-bold border bg-indigo-50 text-indigo-700 border-indigo-200">
                    {visibleStreamTests.length} {visibleStreamTests.length === 1 ? 'Test' : 'Tests'}
                  </span>
                </div>
              </div>

              {isJeeView && jeeClassCounts.CLASS_11 > 0 && jeeClassCounts.CLASS_12 > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap pb-0.5">
                  {[
                    { id: 'ALL' as const, label: `All Classes (${jeeClassCounts.ALL})` },
                    { id: 'CLASS_11' as const, label: `Class 11 (${jeeClassCounts.CLASS_11})` },
                    { id: 'CLASS_12' as const, label: `Class 12 (${jeeClassCounts.CLASS_12})` },
                  ].map((cls) => (
                    <button
                      key={cls.id}
                      type="button"
                      onClick={() => {
                        setJeeClassTab(cls.id);
                        setStreamSubjectTab('ALL');
                      }}
                      className={`shrink-0 px-2.5 sm:px-3 py-1 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        jeeClassTab === cls.id
                          ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {cls.label}
                    </button>
                  ))}
                </div>
              )}

              {streamSubjects.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap pb-0.5">
                  <button
                    type="button"
                    onClick={() => setStreamSubjectTab('ALL')}
                    className={`shrink-0 px-2.5 sm:px-3 py-1 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      activeStreamSubject === 'ALL'
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300 hover:text-indigo-700'
                    }`}
                  >
                    All ({classScopedTests.length})
                  </button>
                  {streamSubjects.map((sub) => (
                    <button
                      key={sub.label}
                      type="button"
                      onClick={() => setStreamSubjectTab(sub.label)}
                      className={`shrink-0 px-2.5 sm:px-3 py-1 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        activeStreamSubject === sub.label
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300 hover:text-indigo-700'
                      }`}
                    >
                      {sub.label} ({sub.count})
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
                {visibleStreamTests.map(renderTestCard)}
              </div>
            </div>
          );
        })()}
      </main>

      {/* Upload JSON Modal for Teachers & Admins */}
      {isUploadModalOpen && (
        <div className="fixed inset-0 z-[100] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 md:p-6 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full max-h-[92dvh] sm:max-h-[85dvh] my-auto shrink-0 flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <form onSubmit={handleUploadSubmit} className="flex flex-col flex-1 min-h-0">
              {/* Fixed Header */}
              <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 bg-white shrink-0 z-10">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    <Upload className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm sm:text-base text-slate-900 truncate">Upload Official Test Series</h3>
                    <p className="text-[10px] sm:text-[11px] text-slate-500 truncate">Publish faculty test paper from JSON file</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={resetUploadForm}
                  className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="overflow-y-auto px-4 sm:px-6 py-4 space-y-4 flex-1 overscroll-contain">
                {/* File Dropzone */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Select Test JSON File
                  </label>
                  <input
                    type="file"
                    ref={fileInputRef}
                    accept=".json,application/json"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-indigo-200 hover:border-indigo-500 bg-indigo-50/30 hover:bg-indigo-50/60 rounded-2xl p-5 sm:p-6 text-center cursor-pointer transition space-y-2"
                  >
                    <FileJson className="w-7 h-7 sm:w-8 sm:h-8 text-indigo-500 mx-auto" />
                    <div className="text-xs font-semibold text-slate-700">
                      {fileName ? (
                        <span className="text-indigo-700 font-bold">{fileName}</span>
                      ) : (
                        <span>Click to select or drop .json file</span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400">
                      Auto-detects questions, per-question pacing, examination type, and calculates duration.
                    </p>
                  </div>

                  {/* AI Prompt Generator Banner for Faculty (Objective & Subjective School/College) */}
                  <div className="mt-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200/90 text-xs space-y-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <span className="text-slate-700 text-[11px] font-bold block">
                          Need AI Prompt for ChatGPT / Gemini to create JSON?
                        </span>
                        <span className="text-slate-500 text-[10px] block">
                          Have a paper PDF/photo? Just paste &amp; upload! Creating from syllabus? Mention Class, Subject, Marks &amp; Time.
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyPrompt('subjective')}
                        className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold border border-amber-300 rounded-lg text-[11px] shadow-2xs transition cursor-pointer shrink-0"
                      >
                        {copiedPrompt && copiedPromptKind === 'subjective' ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span className="text-emerald-700">Copied Written Prompt!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3 text-amber-700" />
                            <span>Copy School/College Written Prompt</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyPrompt('objective')}
                        className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-white hover:bg-indigo-50 text-indigo-700 font-bold border border-indigo-200 rounded-lg text-[11px] shadow-2xs transition cursor-pointer shrink-0"
                      >
                        {copiedPrompt && copiedPromptKind === 'objective' ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span className="text-emerald-700">Copied Objective Prompt!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3 text-indigo-600" />
                            <span>Copy Objective (GATE/JEE) Prompt</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Auto-Fetched Test Specifications & Blueprint Card */}
                {parsedQuestions && (
                  <div className="bg-gradient-to-br from-indigo-50/90 via-white to-blue-50/70 border border-indigo-200 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-xs animate-in fade-in duration-200">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs">
                          <Calculator className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-xs font-bold text-slate-900">Auto-Fetched Paper Blueprint</h4>
                          <p className="text-[10px] text-slate-500">Auto-calculated from uploaded question paper</p>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-emerald-100 text-emerald-800 border border-emerald-200">
                        ✓ Auto-Calculated
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                      <div className="bg-white p-2.5 rounded-xl border border-slate-200/80 shadow-2xs">
                        <span className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider">Questions</span>
                        <span className="font-extrabold text-sm sm:text-base text-slate-900">{parsedQuestions.length} Qs</span>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-slate-200/80 shadow-2xs">
                        <span className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider">Total Marks</span>
                        <span className="font-extrabold text-sm sm:text-base text-indigo-700">{totalMarks} M</span>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-slate-200/80 shadow-2xs">
                        <span className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider">Per-Q Time</span>
                        <span className="font-extrabold text-sm sm:text-base text-amber-700">{perQuestionMinutes} min</span>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-slate-200/80 shadow-2xs">
                        <span className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider">Duration</span>
                        <span className="font-extrabold text-sm sm:text-base text-emerald-700">{uploadDuration} min</span>
                      </div>
                    </div>

                    {/* Diagram Management Action Trigger */}
                    <div className="pt-2 border-t border-indigo-100 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5 text-xs text-slate-600 font-medium">
                        <ImageIcon className="w-4 h-4 text-indigo-600" />
                        <span>
                          Diagrams:{' '}
                          <strong className="text-indigo-700">
                            {parsedQuestions.filter((q) => Boolean(q.imageUrl || q.solutionImageUrl)).length}
                          </strong>{' '}
                          / {parsedQuestions.length} attached
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleOpenDiagramManagerForUpload}
                        className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>Attach / Review Diagrams</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Target Examination */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Target Examination *
                  </label>
                  <select
                    value={uploadExamCategory}
                    disabled={isAcademics}
                    onChange={(e: any) => handleExamCategoryChange(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-bold text-slate-800 disabled:bg-slate-100"
                  >
                    {isAcademics ? (
                      <option value="OTHER">📚 School 8th–12th, B.Tech &amp; Custom Exams</option>
                    ) : (
                      <>
                        <option value="GATE">🎓 GATE Examination (IIT Pattern)</option>
                        <option value="JEE_MAINS">⚛️ JEE Mains Examination (NTA Pattern)</option>
                        <option value="IIT_JAM">🔬 IIT JAM Examination (M.Sc. Entrance)</option>
                      </>
                    )}
                  </select>
                </div>

                {/* Target Class / Level Selector (Only for OTHER / School & College) */}
                {uploadExamCategory === 'OTHER' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Target Class / Level (Student Isolation) *
                    </label>
                    <select
                      value={uploadAcademicClass}
                      onChange={(e) => setUploadAcademicClass(e.target.value as AcademicClassCode)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-amber-300 bg-amber-50/40 focus:outline-none focus:ring-2 focus:ring-amber-500 font-semibold text-slate-800"
                    >
                      {ACADEMIC_CLASS_OPTIONS.map((cls) => (
                        <option key={cls.code} value={cls.code}>
                          {cls.label} — {cls.subtitle}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Test Title */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Test Series Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                    placeholder={uploadExamCategory === 'JEE_MAINS' ? 'e.g. JEE Mains 2026 All India Full Mock #1' : uploadExamCategory === 'IIT_JAM' ? 'e.g. IIT JAM 2026 All India Full Mock #1' : 'e.g. GATE CS 2026 All India Full Mock #1'}
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                  />
                </div>

                {/* Description */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Description / Instructions
                  </label>
                  <textarea
                    rows={2}
                    value={uploadDescription}
                    onChange={(e) => setUploadDescription(e.target.value)}
                    placeholder="Brief note or guidelines for students..."
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none font-medium text-slate-700"
                  />
                </div>

                {/* Category & Subject Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Category
                    </label>
                    <select
                      value={uploadCategory}
                      onChange={(e: any) => setUploadCategory(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-semibold"
                    >
                      <option value="FULL_MOCK">
                        {uploadExamCategory === 'JEE_MAINS' ? 'Full 75-Q Mock' : uploadExamCategory === 'IIT_JAM' ? 'Full 60-Q Mock' : uploadExamCategory === 'OTHER' ? 'Full Mock Test' : 'Full 65-Q Mock'}
                      </option>
                      <option value="SUBJECT_PACK">Subject Pack</option>
                      <option value="TOPIC_TEST">Topic Test</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Subject
                    </label>
                    <input
                      type="text"
                      value={uploadSubject}
                      onChange={(e) => setUploadSubject(e.target.value)}
                      placeholder="e.g. Algorithms"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                    />
                  </div>
                </div>

                {/* GATE Paper Branch Selector (Only for GATE) */}
                {uploadExamCategory === 'GATE' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      GATE Paper (Specialization Branch)
                    </label>
                    <select
                      value={uploadGatePaper}
                      onChange={(e) => setUploadGatePaper(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-semibold"
                    >
                      <option value="DA">🤖 Data Science &amp; Artificial Intelligence (DA)</option>
                      <option value="AE">🚀 Aerospace Engineering (AE)</option>
                      <option value="CE">🏗️ Civil Engineering (CE)</option>
                      <option value="ENG_MATH">📐 Common Engineering / Maths (Visible to ALL GATE Branches: DA, AE &amp; CE)</option>
                    </select>
                  </div>
                )}

                {/* Auto-Calculated Timing & Pacing Controls */}
                <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200/90 space-y-3">
                  <div className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between">
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5 shrink-0">
                      <Clock className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span>Pacing &amp; Duration Calculator</span>
                    </span>
                    <span className="text-[10px] text-slate-500 font-medium sm:text-right">
                      Auto-syncs pacing &amp; total duration
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-bold text-slate-700">
                          Per-Question Time (Minutes)
                        </label>
                        <span className="text-[10px] text-amber-700 font-bold">
                          ~{Math.round(perQuestionMinutes * 60)}s / Q
                        </span>
                      </div>
                      <input
                        type="number"
                        step="any"
                        min="0.01"
                        value={perQuestionMinutes}
                        onChange={(e) => handlePerQuestionMinutesChange(Number(e.target.value))}
                        className="w-full px-3 py-2 text-xs font-bold text-slate-800 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-bold text-slate-700">
                          Total Duration (Minutes)
                        </label>
                        <span className="text-[10px] text-emerald-700 font-bold">
                          {Math.floor(uploadDuration / 60)}h {uploadDuration % 60}m
                        </span>
                      </div>
                      <input
                        type="number"
                        min="1"
                        value={uploadDuration}
                        onChange={(e) => handleDurationChange(Number(e.target.value))}
                        className="w-full px-3 py-2 text-xs font-bold text-slate-800 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  {/* Quick Presets */}
                  <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-200/70">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mr-1">Presets:</span>
                    <button
                      type="button"
                      onClick={() => applyPacingPreset(uploadExamCategory === 'JEE_MAINS' ? 2.4 : uploadExamCategory === 'IIT_JAM' ? 3.0 : 2.77)}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white hover:bg-indigo-50 hover:text-indigo-700 text-slate-600 border border-slate-200 transition cursor-pointer"
                    >
                      Exam Standard ({uploadExamCategory === 'JEE_MAINS' ? '2.4 min' : uploadExamCategory === 'IIT_JAM' ? '3.0 min' : '2.77 min'})
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPacingPreset(2.0)}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white hover:bg-indigo-50 hover:text-indigo-700 text-slate-600 border border-slate-200 transition cursor-pointer"
                    >
                      2.0 min/Q
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPacingPreset(2.5)}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white hover:bg-indigo-50 hover:text-indigo-700 text-slate-600 border border-slate-200 transition cursor-pointer"
                    >
                      2.5 min/Q
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPacingPreset(3.0)}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white hover:bg-indigo-50 hover:text-indigo-700 text-slate-600 border border-slate-200 transition cursor-pointer"
                    >
                      3.0 min/Q
                    </button>
                  </div>
                </div>

                {/* Access Control & Subscription Lock Selection */}
                {uploadExamCategory === 'OTHER' ? (
                  <div className="bg-emerald-50 p-3.5 rounded-2xl border border-emerald-200 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                        <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                        Free for All Students
                      </span>
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md uppercase bg-emerald-100 text-emerald-800 border border-emerald-200">
                        100% Free
                      </span>
                    </div>
                    <p className="text-[11px] text-emerald-700">
                      All test papers in the 'Other' category are automatically available to all students at zero cost without any pass requirement.
                    </p>
                  </div>
                ) : (
                  <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200/90 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                        Student Access &amp; Subscription Lock
                      </span>
                      <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md uppercase border ${
                        uploadIsFree
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : 'bg-amber-100 text-amber-800 border-amber-200'
                      }`}>
                        {uploadIsFree ? 'Free for All' : 'Pro Pass Required'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setUploadIsFree(false)}
                        className={`px-3 py-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                          !uploadIsFree
                            ? 'bg-white text-indigo-900 border-indigo-500 shadow-xs ring-1 ring-indigo-500'
                            : 'bg-white/60 text-slate-600 border-slate-200 hover:bg-white'
                        }`}
                      >
                        <Lock className="w-3.5 h-3.5 text-amber-600" />
                        <span>🔒 Pro Pass / Paid Only</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setUploadIsFree(true)}
                        className={`px-3 py-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                          uploadIsFree
                            ? 'bg-white text-emerald-900 border-emerald-500 shadow-xs ring-1 ring-emerald-500'
                            : 'bg-white/60 text-slate-600 border-slate-200 hover:bg-white'
                        }`}
                      >
                        <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                        <span>🔓 Free for All Students</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {uploadIsFree
                        ? 'Every student (including free accounts) can take this paper at zero cost.'
                        : 'Locked for students with an active Pro Pass or Test Series Subscription.'}
                    </p>
                  </div>
                )}

                {/* Answer Sheet Upload Requirement Toggle (Default ON for 'OTHER' subjects) */}
                <div className="bg-indigo-50/70 p-3.5 rounded-2xl border border-indigo-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-indigo-600" />
                        Require Written Answer Sheet Upload (Camera / PDF)
                      </span>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        {uploadRequiresAnswerSheet
                          ? `Students get ${uploadWindowMinutes} min after submitting to upload photos or a phone PDF. Only Teachers/Admins can view submitted sheets.`
                          : 'Off — standard CBT test only (automatically enabled for Other category tests).'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setUploadRequiresAnswerSheet((v) => !v)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer shrink-0 ${
                        uploadRequiresAnswerSheet
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-white text-slate-600 border border-slate-300'
                      }`}
                    >
                      {uploadRequiresAnswerSheet ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  {uploadRequiresAnswerSheet && (
                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-indigo-200/70">
                      <label className="text-[11px] font-bold text-slate-700">
                        Post-Submit Upload Time Limit (Minutes)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={120}
                        value={uploadWindowMinutes}
                        onChange={(e) => setUploadWindowMinutes(Math.max(1, Math.min(120, Number(e.target.value) || 10)))}
                        className="w-20 px-2.5 py-1 rounded-lg border border-indigo-300 bg-white text-xs font-extrabold text-slate-900 text-center"
                      />
                    </div>
                  )}
                </div>

                {/* Scheduled Opening Date & Time (IST) */}
                <div className="p-3.5 rounded-2xl border border-amber-200/90 bg-amber-50/50 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-extrabold text-slate-800">
                        Scheduled Opening Date &amp; Time (IST)
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Optional. Leave empty to open immediately; otherwise students remain locked until this date &amp; time.
                      </p>
                    </div>
                    {uploadOpensAt && (
                      <button
                        type="button"
                        onClick={() => setUploadOpensAt('')}
                        className="text-[11px] font-bold text-rose-600 hover:underline shrink-0 cursor-pointer"
                      >
                        Unlock Now
                      </button>
                    )}
                  </div>
                  <input
                    type="datetime-local"
                    value={uploadOpensAt}
                    onChange={(e) => setUploadOpensAt(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs font-bold text-slate-800"
                  />
                  {uploadOpensAt && (
                    <div className="pt-2 space-y-1.5 border-t border-amber-200/70">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-extrabold text-slate-700">
                          Schedule End Date &amp; Time (Optional, IST)
                        </p>
                        {uploadClosesAt && (
                          <button
                            type="button"
                            onClick={() => setUploadClosesAt('')}
                            className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                          >
                            Clear End Time
                          </button>
                        )}
                      </div>
                      <input
                        type="datetime-local"
                        value={uploadClosesAt}
                        onChange={(e) => setUploadClosesAt(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
                      />
                      <p className="text-[10px] text-slate-500">
                        After this time, unattempted students see it locked in Schedule (Test Series stays open).
                      </p>
                    </div>
                  )}
                </div>

                {/* Errors & Success Alerts */}
                {uploadError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                    <span>{uploadError}</span>
                  </div>
                )}
                {uploadSuccess && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-700 text-xs flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 shrink-0 text-emerald-600" />
                    <span>{uploadSuccess}</span>
                  </div>
                )}
              </div>

              {/* Fixed Footer */}
              <div className="flex items-center justify-end gap-2 px-4 sm:px-6 py-3 sm:py-3.5 border-t border-slate-100 shrink-0 bg-slate-50/90 rounded-b-2xl sm:rounded-b-3xl z-10">
                <button
                  type="button"
                  onClick={resetUploadForm}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200/80 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading || !parsedQuestions}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md transition cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Publishing...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5" />
                      <span>Publish Test Series</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ═══ EDIT TEST SERIES MODAL (Teachers & Admins) ═══ */}
      {isEditModalOpen && (
        <div className="fixed inset-0 z-[100] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 md:p-6 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full max-h-[92dvh] sm:max-h-[85dvh] my-auto shrink-0 flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <form onSubmit={handleEditSubmit} className="flex flex-col flex-1 min-h-0">
              {/* Fixed Header */}
              <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 bg-white shrink-0 z-10">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    <Edit3 className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm sm:text-base text-slate-900 truncate">Edit Test Series Details</h3>
                    <p className="text-[10px] sm:text-[11px] text-slate-500 truncate">Modify test paper specifications, marks, and duration</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={resetEditForm}
                  className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="overflow-y-auto px-4 sm:px-6 py-4 space-y-4 flex-1 overscroll-contain">
                {/* Live Test Specifications & Blueprint Card */}
                <div className="bg-gradient-to-br from-indigo-50/90 via-white to-blue-50/70 border border-indigo-200 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs">
                        <Calculator className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-slate-900">Paper Blueprint &amp; Live Metrics</h4>
                        <p className="text-[10px] text-slate-500">Specifications for active test series</p>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-indigo-100 text-indigo-800 border border-indigo-200">
                      Live Paper
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    <div className="bg-white p-2.5 rounded-xl border border-slate-200/80 shadow-2xs">
                      <span className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider">Questions</span>
                      <span className="font-extrabold text-sm sm:text-base text-slate-900">{editTotalQuestions} Qs</span>
                    </div>
                    <div className="bg-white p-2.5 rounded-xl border border-slate-200/80 shadow-2xs">
                      <span className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider">Total Marks</span>
                      <span className="font-extrabold text-sm sm:text-base text-indigo-700">{editTotalMarks} M</span>
                    </div>
                    <div className="bg-white p-2.5 rounded-xl border border-slate-200/80 shadow-2xs">
                      <span className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider">Per-Q Time</span>
                      <span className="font-extrabold text-sm sm:text-base text-amber-700">{editPerQuestionMinutes} min</span>
                    </div>
                    <div className="bg-white p-2.5 rounded-xl border border-slate-200/80 shadow-2xs">
                      <span className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider">Duration</span>
                      <span className="font-extrabold text-sm sm:text-base text-emerald-700">{editDuration} min</span>
                    </div>
                  </div>

                  {/* Diagram Management Action Trigger */}
                  <div className="pt-2 border-t border-indigo-100 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5 text-xs text-slate-600 font-medium">
                      <ImageIcon className="w-4 h-4 text-indigo-600" />
                      <span>
                        Diagrams:{' '}
                        <strong className="text-indigo-700">{editDiagramCount}</strong> attached
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (editingTestId) {
                          handleOpenDiagramManagerForTest(editingTestId, editTitle);
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Attach / Review Diagrams</span>
                    </button>
                  </div>
                </div>

                {/* Target Examination */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Target Examination *
                  </label>
                  <select
                    value={editExamCategory}
                    disabled={isAcademics}
                    onChange={(e: any) => handleEditExamCategoryChange(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-bold text-slate-800 disabled:bg-slate-100"
                  >
                    {isAcademics ? (
                      <option value="OTHER">📚 School 8th–12th, B.Tech &amp; Custom Exams</option>
                    ) : (
                      <>
                        <option value="GATE">🎓 GATE Examination (IIT Pattern)</option>
                        <option value="JEE_MAINS">⚛️ JEE Mains Examination (NTA Pattern)</option>
                        <option value="IIT_JAM">🔬 IIT JAM Examination (M.Sc. Entrance)</option>
                      </>
                    )}
                  </select>
                </div>

                {/* Target Class / Level Selector (Only for OTHER / School & College) */}
                {editExamCategory === 'OTHER' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Target Class / Level (Student Isolation) *
                    </label>
                    <select
                      value={editAcademicClass}
                      onChange={(e) => setEditAcademicClass(e.target.value as AcademicClassCode)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-amber-300 bg-amber-50/40 focus:outline-none focus:ring-2 focus:ring-amber-500 font-semibold text-slate-800"
                    >
                      {ACADEMIC_CLASS_OPTIONS.map((cls) => (
                        <option key={cls.code} value={cls.code}>
                          {cls.label} — {cls.subtitle}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* GATE Paper Branch Selector (Only for GATE) */}
                {editExamCategory === 'GATE' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      GATE Paper (Specialization Branch)
                    </label>
                    <select
                      value={editGatePaper}
                      onChange={(e) => setEditGatePaper(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-semibold"
                    >
                      <option value="DA">🤖 Data Science &amp; Artificial Intelligence (DA)</option>
                      <option value="AE">🚀 Aerospace Engineering (AE)</option>
                      <option value="CE">🏗️ Civil Engineering (CE)</option>
                      <option value="ENG_MATH">📐 Common Engineering / Maths (Visible to ALL GATE Branches: DA, AE &amp; CE)</option>
                    </select>
                  </div>
                )}

                {/* Test Title */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Test Series Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium text-slate-900"
                  />
                </div>

                {/* Description */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Description / Instructions
                  </label>
                  <textarea
                    rows={2}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none font-medium text-slate-700"
                  />
                </div>

                {/* Category, Subject & Total Marks Row */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Category
                    </label>
                    <select
                      value={editCategory}
                      onChange={(e: any) => setEditCategory(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-semibold"
                    >
                      <option value="FULL_MOCK">
                        {editExamCategory === 'JEE_MAINS' ? 'Full 75-Q Mock' : editExamCategory === 'IIT_JAM' ? 'Full 60-Q Mock' : editExamCategory === 'OTHER' ? 'Full Mock Test' : 'Full 65-Q Mock'}
                      </option>
                      <option value="SUBJECT_PACK">Subject Pack</option>
                      <option value="TOPIC_TEST">Topic Test</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Subject
                    </label>
                    <input
                      type="text"
                      value={editSubject}
                      onChange={(e) => setEditSubject(e.target.value)}
                      placeholder="e.g. Mathematics"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Total Marks
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={editTotalMarks}
                      onChange={(e) => setEditTotalMarks(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs font-bold text-indigo-700 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                {/* Timing & Pacing Controls */}
                <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200/90 space-y-3">
                  <div className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between">
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5 shrink-0">
                      <Clock className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span>Pacing &amp; Duration Calculator</span>
                    </span>
                    <span className="text-[10px] text-slate-500 font-medium sm:text-right">
                      Auto-syncs pacing &amp; total duration
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-bold text-slate-700">
                          Per-Question Time (Minutes)
                        </label>
                        <span className="text-[10px] text-amber-700 font-bold">
                          ~{Math.round(editPerQuestionMinutes * 60)}s / Q
                        </span>
                      </div>
                      <input
                        type="number"
                        step="any"
                        min="0.01"
                        value={editPerQuestionMinutes}
                        onChange={(e) => handleEditPerQuestionMinutesChange(Number(e.target.value))}
                        className="w-full px-3 py-2 text-xs font-bold text-slate-800 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-bold text-slate-700">
                          Total Duration (Minutes)
                        </label>
                        <span className="text-[10px] text-emerald-700 font-bold">
                          {Math.floor(editDuration / 60)}h {editDuration % 60}m
                        </span>
                      </div>
                      <input
                        type="number"
                        min="1"
                        value={editDuration}
                        onChange={(e) => handleEditDurationChange(Number(e.target.value))}
                        className="w-full px-3 py-2 text-xs font-bold text-slate-800 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  {/* Quick Presets */}
                  <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-200/70">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mr-1">Presets:</span>
                    <button
                      type="button"
                      onClick={() => applyEditPacingPreset(editExamCategory === 'JEE_MAINS' ? 2.4 : editExamCategory === 'IIT_JAM' ? 3.0 : 2.77)}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white hover:bg-indigo-50 hover:text-indigo-700 text-slate-600 border border-slate-200 transition cursor-pointer"
                    >
                      Exam Standard ({editExamCategory === 'JEE_MAINS' ? '2.4 min' : editExamCategory === 'IIT_JAM' ? '3.0 min' : '2.77 min'})
                    </button>
                    <button
                      type="button"
                      onClick={() => applyEditPacingPreset(2.0)}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white hover:bg-indigo-50 hover:text-indigo-700 text-slate-600 border border-slate-200 transition cursor-pointer"
                    >
                      2.0 min/Q
                    </button>
                    <button
                      type="button"
                      onClick={() => applyEditPacingPreset(2.5)}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white hover:bg-indigo-50 hover:text-indigo-700 text-slate-600 border border-slate-200 transition cursor-pointer"
                    >
                      2.5 min/Q
                    </button>
                    <button
                      type="button"
                      onClick={() => applyEditPacingPreset(3.0)}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white hover:bg-indigo-50 hover:text-indigo-700 text-slate-600 border border-slate-200 transition cursor-pointer"
                    >
                      3.0 min/Q
                    </button>
                  </div>
                </div>

                {/* Access Control & Subscription Lock Selection */}
                {editExamCategory === 'OTHER' ? (
                  <div className="bg-emerald-50 p-3.5 rounded-2xl border border-emerald-200 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                        <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                        Free for All Students
                      </span>
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md uppercase bg-emerald-100 text-emerald-800 border border-emerald-200">
                        100% Free
                      </span>
                    </div>
                    <p className="text-[11px] text-emerald-700">
                      All test papers in the 'Other' category are automatically available to all students at zero cost without any pass requirement.
                    </p>
                  </div>
                ) : (
                  <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200/90 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                        Student Access &amp; Subscription Lock
                      </span>
                      <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md uppercase border ${
                        editIsFree
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : 'bg-amber-100 text-amber-800 border-amber-200'
                      }`}>
                        {editIsFree ? 'Free for All' : 'Pro Pass Required'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setEditIsFree(false)}
                        className={`px-3 py-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                          !editIsFree
                            ? 'bg-white text-indigo-900 border-indigo-500 shadow-xs ring-1 ring-indigo-500'
                            : 'bg-white/60 text-slate-600 border-slate-200 hover:bg-white'
                        }`}
                      >
                        <Lock className="w-3.5 h-3.5 text-amber-600" />
                        <span>🔒 Pro Pass / Paid Only</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditIsFree(true)}
                        className={`px-3 py-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                          editIsFree
                            ? 'bg-white text-emerald-900 border-emerald-500 shadow-xs ring-1 ring-emerald-500'
                            : 'bg-white/60 text-slate-600 border-slate-200 hover:bg-white'
                        }`}
                      >
                        <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                        <span>🔓 Free for All Students</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {editIsFree
                        ? 'Every student (including free accounts) can take this paper at zero cost.'
                        : 'Locked for students with an active Pro Pass or Test Series Subscription.'}
                    </p>
                  </div>
                )}

                {/* Answer Sheet Upload Requirement Toggle (Edit) */}
                <div className="bg-indigo-50/70 p-3.5 rounded-2xl border border-indigo-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-indigo-600" />
                        Require Written Answer Sheet Upload (Camera / PDF)
                      </span>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        {editRequiresAnswerSheet
                          ? `Students get ${editUploadWindowMinutes} min after submitting to upload photos or a phone PDF.`
                          : 'Disabled — standard CBT test only.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditRequiresAnswerSheet((v) => !v)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer shrink-0 ${
                        editRequiresAnswerSheet
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-white text-slate-600 border border-slate-300'
                      }`}
                    >
                      {editRequiresAnswerSheet ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  {editRequiresAnswerSheet && (
                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-indigo-200/70">
                      <label className="text-[11px] font-bold text-slate-700">
                        Post-Submit Upload Time Limit (Minutes)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={120}
                        value={editUploadWindowMinutes}
                        onChange={(e) => setEditUploadWindowMinutes(Math.max(1, Math.min(120, Number(e.target.value) || 10)))}
                        className="w-20 px-2.5 py-1 rounded-lg border border-indigo-300 bg-white text-xs font-extrabold text-slate-900 text-center"
                      />
                    </div>
                  )}
                </div>

                {/* Scheduled Opening Date & Time (IST) */}
                <div className="p-3.5 rounded-2xl border border-amber-200/90 bg-amber-50/50 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-extrabold text-slate-800">
                        Scheduled Opening Date &amp; Time (IST)
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Students remain strictly locked until this IST date &amp; time. Clear to unlock immediately.
                      </p>
                    </div>
                    {editOpensAt && (
                      <button
                        type="button"
                        onClick={() => setEditOpensAt('')}
                        className="text-[11px] font-bold text-rose-600 hover:underline shrink-0 cursor-pointer"
                      >
                        Unlock Now
                      </button>
                    )}
                  </div>
                  <input
                    type="datetime-local"
                    value={editOpensAt}
                    onChange={(e) => setEditOpensAt(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs font-bold text-slate-800"
                  />
                  {editOpensAt && (
                    <div className="pt-2 space-y-1.5 border-t border-amber-200/70">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-extrabold text-slate-700">
                          Schedule End Date &amp; Time (Optional, IST)
                        </p>
                        {editClosesAt && (
                          <button
                            type="button"
                            onClick={() => setEditClosesAt('')}
                            className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                          >
                            Clear End Time
                          </button>
                        )}
                      </div>
                      <input
                        type="datetime-local"
                        value={editClosesAt}
                        onChange={(e) => setEditClosesAt(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
                      />
                      <p className="text-[10px] text-slate-500">
                        After this time, unattempted students see it locked in Schedule (Test Series stays open).
                      </p>
                    </div>
                  )}
                </div>

                {/* Errors & Success Alerts */}
                {editError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                    <span>{editError}</span>
                  </div>
                )}
                {editSuccess && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-700 text-xs flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 shrink-0 text-emerald-600" />
                    <span>{editSuccess}</span>
                  </div>
                )}
              </div>

              {/* Fixed Footer */}
              <div className="flex items-center justify-end gap-2 px-4 sm:px-6 py-3 sm:py-3.5 border-t border-slate-100 shrink-0 bg-slate-50/90 rounded-b-2xl sm:rounded-b-3xl z-10">
                <button
                  type="button"
                  onClick={resetEditForm}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200/80 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editingLoading}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md transition cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  {editingLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving Changes...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Save Changes</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payment Modal for Single Pro Pass (Lazy Loaded) */}
      {isPaymentModalOpen && (
        <Suspense fallback={null}>
          <PaymentModal
            isOpen={isPaymentModalOpen}
            onClose={() => setIsPaymentModalOpen(false)}
            selectedPlan={boosterPlan}
            onSuccess={() => {
              invalidateOfficialTestSeriesCache();
              loadOfficialTests(true);
            }}
          />
        </Suspense>
      )}

      {/* Attach & Manage Diagrams Modal (Lazy Loaded) */}
      {diagramModalOpen && (
        <Suspense fallback={null}>
          <AttachDiagramsModal
            isOpen={diagramModalOpen}
            onClose={() => setDiagramModalOpen(false)}
            testTitle={diagramModalTitle}
            questions={diagramModalQuestions}
            testId={diagramModalTestId}
            onSave={(updatedQuestions) => {
              if (!diagramModalTestId) {
                // Updated in-memory questions before publishing
                setParsedQuestions(updatedQuestions);
              } else {
                // Updated already-published test in DB
                setEditDiagramCount(
                  updatedQuestions.filter((q) => Boolean(q.imageUrl || q.solutionImageUrl)).length
                );
                invalidateOfficialTestSeriesCache();
                loadOfficialTests(true);
              }
            }}
          />
        </Suspense>
      )}
      {/* Full Test Paper Preview Modal for Faculty & Admins (Lazy Loaded) */}
      {previewModalOpen && previewTest && (
        <Suspense fallback={null}>
          <TestPaperPreviewModal
            isOpen={previewModalOpen}
            onClose={() => setPreviewModalOpen(false)}
            test={previewTest}
            onOpenEdit={() => {
              const match = tests.find((t) => t.id === previewTest.id);
              setPreviewModalOpen(false);
              if (match) handleOpenEditModal(match);
            }}
            onOpenDiagrams={() => {
              const targetId = previewTest.id;
              const targetTitle = previewTest.title;
              setPreviewModalOpen(false);
              handleOpenDiagramManagerForTest(targetId, targetTitle);
            }}
          />
        </Suspense>
      )}

      {/* Faculty & Admin Test-Wise Answer Sheet Evaluation Modal (Lazy Loaded) */}
      {isTeacherOrAdmin && sheetQueueTest && (
        <Suspense fallback={null}>
          <AnswerSheetReviewModal
            isOpen={Boolean(sheetQueueTest)}
            onClose={() => {
              setSheetQueueTest(null);
              invalidateOfficialTestSeriesCache();
              loadOfficialTests(true);
            }}
            publishedTestId={sheetQueueTest.id}
            testTitle={sheetQueueTest.title}
          />
        </Suspense>
      )}

      <QuickStartSheet
        isOpen={Boolean(quickStartState)}
        testData={quickStartState?.testData || null}
        portalMode={effectiveAcademics ? 'ACADEMICS' : portalMode}
        initialMode={quickStartState?.mode || 'exam'}
        onClose={() => setQuickStartState(null)}
      />

      {/* Teacher / Admin: Revision Notes PDF Upload Modal */}
      {isTeacherOrAdmin && notesModalTest && (
        <div className="fixed inset-0 z-[100] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-sm text-slate-900 truncate">Revision Notes (PDF)</h3>
                  <p className="text-[11px] text-slate-500 truncate">{notesModalTest.title}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setNotesModalTest(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              {notesModalTest.hasRevisionNotes ? (
                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-emerald-900 truncate">
                      {notesModalTest.revisionNotesFileName || 'revision-notes.pdf'}
                    </p>
                    {notesModalTest.revisionNotesSizeBytes ? (
                      <p className="text-[10px] text-emerald-700 font-medium">
                        {(notesModalTest.revisionNotesSizeBytes / 1024).toFixed(0)} KB · Live for students
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenRevisionNotes(notesModalTest, true)}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-emerald-200 text-emerald-700 hover:bg-emerald-100 text-[11px] font-bold transition cursor-pointer flex items-center gap-1"
                    >
                      <Eye className="w-3 h-3" />
                      <span>View</span>
                    </button>
                    <button
                      type="button"
                      disabled={notesDeleting}
                      onClick={handleDeleteRevisionNotes}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-red-200 text-red-600 hover:bg-red-50 text-[11px] font-bold transition cursor-pointer flex items-center gap-1 disabled:opacity-50"
                    >
                      {notesDeleting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                  No revision notes PDF uploaded yet. Students will see the <strong>Notes</strong> button in the top-right corner once uploaded.
                </div>
              )}

              <div>
                <input
                  ref={notesFileInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadRevisionNotesFile(f);
                  }}
                />
                <button
                  type="button"
                  disabled={notesUploading}
                  onClick={() => notesFileInputRef.current?.click()}
                  className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-60"
                >
                  {notesUploading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Uploading PDF...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      <span>{notesModalTest.hasRevisionNotes ? 'Replace Revision Notes PDF' : 'Upload Revision Notes PDF'}</span>
                    </>
                  )}
                </button>
                <p className="text-[10px] text-slate-400 text-center mt-1.5">
                  PDF only · Max 3.2 MB · Opens in new tab for viewing &amp; download
                </p>
              </div>

              {notesError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{notesError}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <AuthGateModal
        open={Boolean(pendingAuthLaunch)}
        title="Sign in to Attempt This Test"
        description="Browsing the test series is free for everyone, but you must sign in with your Google email ID before starting any test (including free & School/College tests)."
        onClose={() => setPendingAuthLaunch(null)}
        onAuthenticated={() => {
          const target = pendingAuthLaunch;
          setPendingAuthLaunch(null);
          if (target) {
            setQueuedPostAuthLaunch(target);
          }
        }}
      />
    </div>
  );
};

export default TestSeriesPage;
