import { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  FileText,
  Camera,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Loader2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Save,
  Download,
  ExternalLink,
  ShieldAlert,
  UserCheck,
  Image as ImageIcon,
  Lightbulb,
  BookOpen,
  Upload,
  Trash2,
  FileCheck2,
} from 'lucide-react';
import {
  fetchTestAnswerSheetsQueueApi,
  fetchAnswerSheetBlobUrlApi,
  inspectAnswerSheetApi,
  saveAnswerSheetReviewApi,
  uploadCheckedAnswerSheetApi,
  deleteCheckedAnswerSheetApi,
  type TestAnswerSheetQueueItem,
} from '../utils/api';
import type {
  AnswerSheetFileMeta,
  AnswerSheetQuestionRef,
  AnswerSheetSubmissionSummary,
  CheckedAnswerSheetMeta,
  FacultyGradingMeta,
  ReportGradingBreakdown,
} from '../types';
import RichContent from './RichContent';
import CheckedSheetViewerModal from './CheckedSheetViewerModal';
import PdfCanvasViewer from './PdfCanvasViewer';

interface AnswerSheetReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  // Test-Wise Batch Mode
  publishedTestId?: string;
  testTitle?: string;
  // Single Report-Card Mode
  singleSubmission?: AnswerSheetSubmissionSummary | null;
  singleStudentName?: string;
  singleStudentEmail?: string;
  singleMaxMarks?: number;
  singleScore?: number;
  onReviewSaved?: (
    submissionId: string,
    teacherScore: number | null,
    teacherRemarks: string | null,
    updatedReport?: { score: number; accuracy: number; facultyGrading: FacultyGradingMeta | null } | null
  ) => void;
}

type QueueFilter = 'ALL' | 'PENDING_REVIEW' | 'EVALUATED' | 'MISSING' | 'FLAGGED';
type PhoneQuestionViewMode = 'split' | 'all' | 'hidden';

export default function AnswerSheetReviewModal({
  isOpen,
  onClose,
  publishedTestId,
  testTitle,
  singleSubmission,
  singleStudentName,
  singleStudentEmail,
  singleMaxMarks,
  singleScore,
  onReviewSaved,
}: AnswerSheetReviewModalProps) {
  const isBatchMode = Boolean(publishedTestId);

  const [loadingQueue, setLoadingQueue] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [testMeta, setTestMeta] = useState<{ title: string; totalMarks: number; uploadWindowMinutes: number } | null>(null);
  const [referenceQuestions, setReferenceQuestions] = useState<AnswerSheetQuestionRef[]>([]);
  const [singleDetailedFiles, setSingleDetailedFiles] = useState<AnswerSheetFileMeta[] | null>(null);
  const [singleGradingBreakdown, setSingleGradingBreakdown] = useState<ReportGradingBreakdown | null>(null);
  const [expandedSolutions, setExpandedSolutions] = useState<Record<number, boolean>>({});
  const [items, setItems] = useState<TestAnswerSheetQueueItem[]>([]);
  const [filter, setFilter] = useState<QueueFilter>('ALL');
  const [selectedIdx, setSelectedIdx] = useState<number>(0);

  // Mobile-first Question Paper Preview + Desktop Split Panel state
  const [phoneQMode, setPhoneQMode] = useState<PhoneQuestionViewMode>('split');
  const [activeQNum, setActiveQNum] = useState<number>(1);
  const [desktopQuestionFilter, setDesktopQuestionFilter] = useState<number | 'ALL'>('ALL');
  const [showDesktopQuestions, setShowDesktopQuestions] = useState<boolean>(true);
  const [mobileQueueOpen, setMobileQueueOpen] = useState<boolean>(false);

  // Blob URL cache keyed by `${submissionId}:${fileKey}` + ref for guaranteed unmount cleanup
  const [blobCache, setBlobCache] = useState<Record<string, { url: string; mimeType: string }>>({});
  const blobCacheRef = useRef<Record<string, { url: string; mimeType: string }>>({});
  blobCacheRef.current = blobCache;
  const [loadingFileKey, setLoadingFileKey] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  // Faculty Evaluation form state
  const [scoreDraft, setScoreDraft] = useState<string>('');
  const [remarksDraft, setRemarksDraft] = useState<string>('');
  const [savingReview, setSavingReview] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [checkedOverrideById, setCheckedOverrideById] = useState<Record<string, CheckedAnswerSheetMeta | null>>({});
  const [uploadingChecked, setUploadingChecked] = useState(false);
  const [checkedProgressText, setCheckedProgressText] = useState<string | null>(null);
  const [checkedError, setCheckedError] = useState<string | null>(null);
  const [viewingCheckedOpen, setViewingCheckedOpen] = useState(false);
  const checkedInputRef = useRef<HTMLInputElement | null>(null);

  // Load batch queue when opened in Test-Wise mode
  useEffect(() => {
    if (!isOpen || !publishedTestId) return;
    let mounted = true;
    setLoadingQueue(true);
    setQueueError(null);
    setExpandedSolutions({});
    setDesktopQuestionFilter('ALL');
    setPhoneQMode('split');
    setMobileQueueOpen(false);
    fetchTestAnswerSheetsQueueApi(publishedTestId)
      .then((res) => {
        if (!mounted) return;
        setTestMeta({
          title: res.test.title,
          totalMarks: res.test.totalMarks,
          uploadWindowMinutes: res.test.uploadWindowMinutes,
        });
        const qs = res.test.questions || [];
        setReferenceQuestions(qs);
        if (qs.length > 0) setActiveQNum(qs[0].questionNumber);
        const loadedItems = res.items || [];
        setItems(loadedItems);
        const hasPendingReview = loadedItems.some(
          (it: TestAnswerSheetQueueItem) =>
            it.submission?.status === 'FINALIZED' &&
            (it.submission.teacherScore === null || it.submission.teacherScore === undefined)
        );
        setFilter(hasPendingReview ? 'PENDING_REVIEW' : 'ALL');
        setSelectedIdx(0);
      })
      .catch((err: any) => {
        if (mounted) setQueueError(err?.message || 'Failed to load student answer sheets.');
      })
      .finally(() => {
        if (mounted) setLoadingQueue(false);
      });
    return () => {
      mounted = false;
    };
  }, [isOpen, publishedTestId]);

  // Load question references & detailed file metadata when opened in Single Student mode
  useEffect(() => {
    if (!isOpen || isBatchMode || !singleSubmission?.id) {
      setSingleDetailedFiles(null);
      setSingleGradingBreakdown(null);
      return;
    }
    let mounted = true;
    setExpandedSolutions({});
    setDesktopQuestionFilter('ALL');
    setPhoneQMode('split');
    inspectAnswerSheetApi(singleSubmission.id)
      .then((res) => {
        if (!mounted || !res?.submission) return;
        if (Array.isArray(res.submission.questions)) {
          setReferenceQuestions(res.submission.questions);
          if (res.submission.questions.length > 0) {
            setActiveQNum(res.submission.questions[0].questionNumber);
          }
        }
        if (Array.isArray(res.submission.files)) {
          setSingleDetailedFiles(res.submission.files);
        }
        if (res.submission.reportCard?.gradingBreakdown) {
          setSingleGradingBreakdown(res.submission.reportCard.gradingBreakdown);
        }
      })
      .catch(() => {
        // non-fatal; still displays submission files
      });
    return () => {
      mounted = false;
    };
  }, [isOpen, isBatchMode, singleSubmission?.id]);

  // Revoke object URLs on close or unmount
  useEffect(() => {
    if (!isOpen) {
      Object.values(blobCacheRef.current).forEach((entry) => {
        try {
          URL.revokeObjectURL(entry.url);
        } catch {}
      });
      setBlobCache({});
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      Object.values(blobCacheRef.current).forEach((entry) => {
        try {
          URL.revokeObjectURL(entry.url);
        } catch {}
      });
    };
  }, []);

  const filteredItems = useMemo(() => {
    return items.filter((it) => {
      const s = it.submission;
      if (filter === 'PENDING_REVIEW') {
        return s?.status === 'FINALIZED' && (s.teacherScore === null || s.teacherScore === undefined);
      }
      if (filter === 'EVALUATED') {
        return s?.status === 'FINALIZED' && s.teacherScore !== null && s.teacherScore !== undefined;
      }
      if (filter === 'MISSING') {
        return !s || s.status === 'EXPIRED' || s.status === 'PENDING';
      }
      if (filter === 'FLAGGED') {
        return Boolean(s?.isSuspectTimestamp);
      }
      return true;
    });
  }, [items, filter]);

  const activeItem: TestAnswerSheetQueueItem | null = isBatchMode
    ? filteredItems[selectedIdx] || filteredItems[0] || null
    : singleSubmission
    ? {
        reportCardId: singleSubmission.reportCardId || '',
        testTitle: testTitle || singleSubmission.testTitle || 'Exam Paper',
        mode: 'EXAM',
        score: singleScore ?? 0,
        maxMarks: singleMaxMarks ?? 100,
        accuracy: 0,
        submittedAt: singleSubmission.finalizedAt || '',
        student: {
          id: '',
          name: singleStudentName || 'Student',
          email: singleStudentEmail || '',
        },
        submission: {
          ...singleSubmission,
          files: (singleSubmission.files || singleSubmission.filesJson || []) as AnswerSheetFileMeta[],
        },
      }
    : null;

  const activeSub = activeItem?.submission || null;
  const activeBreakdown: ReportGradingBreakdown | null = isBatchMode
    ? activeItem?.gradingBreakdown || null
    : singleGradingBreakdown;
  const isSplitWrittenMode = Boolean(activeBreakdown && activeBreakdown.hasDescriptive);
  const activeFiles: AnswerSheetFileMeta[] = useMemo(() => {
    if (!activeSub) return [];
    const baseList =
      !isBatchMode && singleDetailedFiles && singleDetailedFiles.length > 0
        ? singleDetailedFiles
        : ((activeSub.files || activeSub.filesJson || []) as AnswerSheetFileMeta[]);
    const list = baseList.map((f) => {
      const m = String(f.fileKey || '').match(/^q_(\d+)_/);
      const inferredQ = f.questionNumber ?? (m ? Number(m[1]) : undefined);
      return { ...f, questionNumber: inferredQ };
    });
    return [...list].sort((a, b) => {
      const qa = a.questionNumber ?? Number.MAX_SAFE_INTEGER;
      const qb = b.questionNumber ?? Number.MAX_SAFE_INTEGER;
      if (qa !== qb) return qa - qb;
      return (a.pageOrder || 0) - (b.pageOrder || 0);
    });
  }, [activeSub, isBatchMode, singleDetailedFiles]);

  const activePreviewQ = useMemo(() => {
    if (referenceQuestions.length === 0) return null;
    return (
      referenceQuestions.find((q) => q.questionNumber === activeQNum) || referenceQuestions[0]
    );
  }, [referenceQuestions, activeQNum]);

  const activeQIndex = useMemo(() => {
    if (!activePreviewQ) return -1;
    return referenceQuestions.findIndex((q) => q.questionNumber === activePreviewQ.questionNumber);
  }, [referenceQuestions, activePreviewQ]);

  const hasQuestionWiseLegacy = activeFiles.some(
    (f) => typeof f.questionNumber === 'number' && f.questionNumber >= 1
  );

  // Populate grading draft whenever active student or breakdown changes
  useEffect(() => {
    setSaveNotice(null);
    setFileError(null);
    if (activeSub) {
      if (activeSub.teacherScore !== undefined && activeSub.teacherScore !== null) {
        if (isSplitWrittenMode && activeBreakdown) {
          const w =
            activeBreakdown.writtenScore !== null && activeBreakdown.writtenScore !== undefined
              ? activeBreakdown.writtenScore
              : Math.max(0, Math.round((activeSub.teacherScore - activeBreakdown.objectiveScore) * 100) / 100);
          setScoreDraft(String(w));
        } else {
          setScoreDraft(String(activeSub.teacherScore));
        }
      } else {
        setScoreDraft('');
      }
      setRemarksDraft(activeSub.teacherRemarks || '');
    } else {
      setScoreDraft('');
      setRemarksDraft('');
    }
  }, [activeSub?.id, activeBreakdown?.objectiveScore, activeBreakdown?.writtenScore, isSplitWrittenMode]);

  // Automatically fetch blob URLs for active submission's files
  useEffect(() => {
    if (!isOpen || !activeSub || activeSub.status !== 'FINALIZED' || activeFiles.length === 0) return;
    let cancelled = false;

    const loadAllFiles = async () => {
      for (const f of activeFiles) {
        const cacheKey = `${activeSub.id}:${f.fileKey}`;
        if (blobCacheRef.current[cacheKey]) continue;
        try {
          setLoadingFileKey(cacheKey);
          const { blobUrl, mimeType } = await fetchAnswerSheetBlobUrlApi(activeSub.id, f.fileKey);
          if (cancelled) {
            URL.revokeObjectURL(blobUrl);
            return;
          }
          setBlobCache((prev) => ({ ...prev, [cacheKey]: { url: blobUrl, mimeType } }));
        } catch (err: any) {
          if (!cancelled) setFileError(err?.message || `Could not load ${f.fileName}`);
        } finally {
          if (!cancelled) setLoadingFileKey(null);
        }
      }
    };

    loadAllFiles();
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeSub?.id, activeSub?.status, activeFiles]);

  const handleDownloadQuestionPaper = () => {
    if (referenceQuestions.length === 0) return;
    const paperTitle = (testMeta?.title || activeItem?.testTitle || 'Question_Paper').trim();
    const maxM = testMeta?.totalMarks ?? activeItem?.maxMarks ?? referenceQuestions.reduce((s, q) => s + (Number(q.marks) || 0), 0);
    const lines: string[] = [
      '============================================================',
      paperTitle,
      `Total Questions: ${referenceQuestions.length}  |  Maximum Marks: ${maxM}`,
      '============================================================',
      '',
    ];

    referenceQuestions.forEach((q) => {
      const metaParts = [
        `${q.marks} Mark${q.marks > 1 ? 's' : ''}`,
        q.negativeMarks ? `Negative: -${q.negativeMarks}` : 'No Negative',
        q.type || 'DESCRIPTIVE',
      ];
      if (q.section) metaParts.push(`Section: ${q.section}`);
      if (q.subject) metaParts.push(`Subject: ${q.subject}`);
      if (q.topic) metaParts.push(`Topic: ${q.topic}`);

      lines.push(`Q.${q.questionNumber} [${metaParts.join(' | ')}]`);
      lines.push(q.questionText || '');

      if (Array.isArray(q.options) && q.options.length > 0) {
        q.options.forEach((opt, i) => {
          const letter = String.fromCharCode(65 + i);
          lines.push(`  (${letter}) ${opt}`);
        });
      }

      if (q.correctAnswer !== undefined && q.correctAnswer !== null && q.correctAnswer !== '') {
        const ansStr = Array.isArray(q.correctAnswer)
          ? q.correctAnswer.join(', ')
          : String(q.correctAnswer);
        lines.push(`Answer Key: ${ansStr}`);
      }

      if (q.solution) {
        lines.push(`Solution / Marking Hint: ${q.solution}`);
      }

      lines.push('------------------------------------------------------------');
      lines.push('');
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeName = paperTitle.replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '') || 'Question_Paper';
    link.download = `${safeName}_Questions.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const activeCheckedFile: CheckedAnswerSheetMeta | null = activeSub
    ? activeSub.id in checkedOverrideById
      ? checkedOverrideById[activeSub.id]
      : activeSub.checkedFile || null
    : null;

  const handleUploadCheckedFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeSub) return;
    setCheckedError(null);
    try {
      setUploadingChecked(true);
      const { checkedFile } = await uploadCheckedAnswerSheetApi(activeSub.id, file, (label) =>
        setCheckedProgressText(label)
      );
      setCheckedOverrideById((prev) => ({ ...prev, [activeSub.id]: checkedFile }));
      setItems((prev) =>
        prev.map((it) =>
          it.submission?.id === activeSub.id
            ? { ...it, submission: { ...it.submission, checkedFile } }
            : it
        )
      );
    } catch (err: any) {
      setCheckedError(err?.message || 'Failed to upload checked answer sheet.');
    } finally {
      setUploadingChecked(false);
      setCheckedProgressText(null);
    }
  };

  const handleRemoveCheckedFile = async () => {
    if (!activeSub) return;
    setCheckedError(null);
    try {
      setUploadingChecked(true);
      await deleteCheckedAnswerSheetApi(activeSub.id);
      setCheckedOverrideById((prev) => ({ ...prev, [activeSub.id]: null }));
      setItems((prev) =>
        prev.map((it) =>
          it.submission?.id === activeSub.id
            ? { ...it, submission: { ...it.submission, checkedFile: null } }
            : it
        )
      );
    } catch (err: any) {
      setCheckedError(err?.message || 'Failed to remove checked answer sheet.');
    } finally {
      setUploadingChecked(false);
    }
  };

  if (!isOpen) return null;

  const handleSaveEvaluation = async (goNext: boolean) => {
    if (!activeSub || !activeItem) return;
    const trimmedScore = scoreDraft.trim();
    const numericScore = trimmedScore === '' ? null : Number(trimmedScore);
    if (numericScore !== null && (!Number.isFinite(numericScore) || numericScore < 0)) {
      alert('Please enter a valid non-negative score.');
      return;
    }
    if (numericScore !== null && isSplitWrittenMode && activeBreakdown) {
      if (numericScore > activeBreakdown.descriptiveMaxMarks + 0.001) {
        alert(`Written marks cannot exceed ${activeBreakdown.descriptiveMaxMarks}.`);
        return;
      }
    } else if (numericScore !== null && activeItem.maxMarks > 0 && numericScore > activeItem.maxMarks + 0.001) {
      alert(`Total marks cannot exceed ${activeItem.maxMarks}.`);
      return;
    }

    try {
      setSavingReview(true);
      setSaveNotice(null);
      const res = await saveAnswerSheetReviewApi(
        activeSub.id,
        isSplitWrittenMode
          ? { writtenScore: numericScore, teacherRemarks: remarksDraft.trim() }
          : { teacherScore: numericScore, teacherRemarks: remarksDraft.trim() }
      );

      const savedScore = res.submission.teacherScore ?? null;
      const savedRemarks = res.submission.teacherRemarks ?? null;
      const savedReviewedAt = res.submission.reviewedAt ?? null;
      const savedReport = res.reportCard ?? null;

      if (!isBatchMode && savedReport) {
        setSingleGradingBreakdown((prev) =>
          prev
            ? {
                ...prev,
                writtenScore: savedReport.facultyGrading ? savedReport.facultyGrading.writtenScore : null,
                totalScore: savedReport.score,
              }
            : prev
        );
      }

      setItems((prev) =>
        prev.map((it) =>
          it.submission && it.submission.id === activeSub.id
            ? {
                ...it,
                score: savedReport ? savedReport.score : it.score,
                accuracy: savedReport ? savedReport.accuracy : it.accuracy,
                gradingBreakdown: it.gradingBreakdown
                  ? {
                      ...it.gradingBreakdown,
                      writtenScore: savedReport?.facultyGrading ? savedReport.facultyGrading.writtenScore : null,
                      totalScore: savedReport ? savedReport.score : it.gradingBreakdown.totalScore,
                    }
                  : it.gradingBreakdown,
                submission: {
                  ...it.submission,
                  teacherScore: savedScore,
                  teacherRemarks: savedRemarks,
                  reviewedAt: savedReviewedAt,
                },
              }
            : it
        )
      );
      onReviewSaved?.(activeSub.id, savedScore, savedRemarks, savedReport);
      setSaveNotice('Saved!');

      if (goNext && isBatchMode) {
        if (filter === 'PENDING_REVIEW') {
          setSelectedIdx((i) => Math.max(0, Math.min(i, Math.max(0, filteredItems.length - 2))));
        } else if (selectedIdx < filteredItems.length - 1) {
          setSelectedIdx((i) => i + 1);
        }
      }
    } catch (err: any) {
      alert(err?.message || 'Failed to save marks & remarks.');
    } finally {
      setSavingReview(false);
    }
  };

  const toggleSolution = (qNum: number) => {
    setExpandedSolutions((prev) => ({ ...prev, [qNum]: !prev[qNum] }));
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-none sm:rounded-3xl shadow-2xl w-full max-w-7xl h-[100dvh] sm:h-[92dvh] flex flex-col overflow-hidden border-0 sm:border border-slate-200">
        {/* Top Modal Header */}
        <div className="px-3.5 py-2.5 sm:px-5 sm:py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-indigo-300">
              <UserCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Faculty &amp; Admin • Answer Sheet Evaluator</span>
            </div>
            <h2 className="text-sm sm:text-base font-extrabold truncate mt-0.5">
              {testMeta?.title || testTitle || 'Student Answer Sheet'}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {referenceQuestions.length > 0 && (
              <button
                type="button"
                onClick={() => setShowDesktopQuestions((v) => !v)}
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600/80 hover:bg-indigo-500 text-white text-xs font-bold transition cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>{showDesktopQuestions ? 'Hide Question Paper' : 'Show Question Paper'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
              aria-label="Close evaluator"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>

        {/* Batch Filter Bar + Phone Student Switcher */}
        {isBatchMode && (
          <div className="bg-slate-50 border-b border-slate-200 shrink-0">
            {/* Scrollable Queue Filter Chips */}
            <div className="px-3 sm:px-5 py-2 flex items-center gap-1.5 overflow-x-auto border-b border-slate-200/70">
              {(
                [
                  { id: 'ALL', label: `All (${items.length})` },
                  {
                    id: 'PENDING_REVIEW',
                    label: `Needs Check (${
                      items.filter(
                        (i) =>
                          i.submission?.status === 'FINALIZED' &&
                          (i.submission.teacherScore === null || i.submission.teacherScore === undefined)
                      ).length
                    })`,
                  },
                  {
                    id: 'EVALUATED',
                    label: `Graded (${
                      items.filter(
                        (i) =>
                          i.submission?.status === 'FINALIZED' &&
                          i.submission.teacherScore !== null &&
                          i.submission.teacherScore !== undefined
                      ).length
                    })`,
                  },
                  {
                    id: 'MISSING',
                    label: `No Sheet (${
                      items.filter((i) => !i.submission || i.submission.status !== 'FINALIZED').length
                    })`,
                  },
                  {
                    id: 'FLAGGED',
                    label: `Flagged (${items.filter((i) => i.submission?.isSuspectTimestamp).length})`,
                  },
                ] as { id: QueueFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setFilter(tab.id);
                    setSelectedIdx(0);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                    filter === tab.id
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Phone-Only Compact Student Switcher Strip */}
            {filteredItems.length > 0 && activeItem && (
              <div className="md:hidden px-3 py-1.5 bg-white">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={selectedIdx <= 0}
                    onClick={() => setSelectedIdx((i) => Math.max(0, i - 1))}
                    className="p-1.5 rounded-lg bg-slate-100 text-slate-700 disabled:opacity-35 cursor-pointer"
                    aria-label="Previous student"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setMobileQueueOpen((o) => !o)}
                    className="flex-1 min-w-0 flex items-center justify-center gap-1.5 px-2 py-1 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <span className="text-xs font-extrabold text-slate-900 truncate">
                      {activeItem.student.name}
                    </span>
                    <span className="text-[10px] font-bold text-slate-500 shrink-0">
                      ({selectedIdx + 1}/{filteredItems.length})
                    </span>
                    <ChevronDown className={`w-3.5 h-3.5 text-slate-500 transition-transform ${mobileQueueOpen ? 'rotate-180' : ''}`} />
                  </button>

                  <button
                    type="button"
                    disabled={selectedIdx >= filteredItems.length - 1}
                    onClick={() => setSelectedIdx((i) => Math.min(filteredItems.length - 1, i + 1))}
                    className="p-1.5 rounded-lg bg-slate-100 text-slate-700 disabled:opacity-35 cursor-pointer"
                    aria-label="Next student"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {mobileQueueOpen && (
                  <div className="mt-1.5 max-h-40 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 bg-slate-50">
                    {filteredItems.map((it, idx) => (
                      <button
                        key={it.reportCardId || idx}
                        type="button"
                        onClick={() => {
                          setSelectedIdx(idx);
                          setMobileQueueOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2 flex items-center justify-between text-xs cursor-pointer ${
                          idx === selectedIdx ? 'bg-indigo-50 font-extrabold text-indigo-900' : 'text-slate-700'
                        }`}
                      >
                        <span className="truncate">{it.student.name}</span>
                        <span className="text-[10px] font-bold shrink-0 ml-2">
                          {it.submission?.teacherScore !== null && it.submission?.teacherScore !== undefined
                            ? `${it.submission.teacherScore} M`
                            : it.submission?.status === 'FINALIZED'
                            ? 'Needs Check'
                            : 'No Sheet'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Workspace Body */}
        <div className="flex-1 flex min-h-0 overflow-hidden flex-col md:flex-row">
          {/* Desktop Left Queue Sidebar (Test-Wise Mode Only) */}
          {isBatchMode && (
            <aside className="hidden md:block w-64 border-r border-slate-200 bg-slate-50/70 overflow-y-auto shrink-0 divide-y divide-slate-200/70">
              {loadingQueue ? (
                <div className="p-8 text-center">
                  <Loader2 className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
                  <p className="text-xs text-slate-500 mt-2">Loading submissions...</p>
                </div>
              ) : queueError ? (
                <div className="p-4 text-xs text-rose-600 font-semibold">{queueError}</div>
              ) : filteredItems.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No student submissions in this filter.
                </div>
              ) : (
                filteredItems.map((item, idx) => {
                  const sub = item.submission;
                  const isActive = idx === selectedIdx;
                  return (
                    <button
                      key={item.reportCardId || idx}
                      type="button"
                      onClick={() => setSelectedIdx(idx)}
                      className={`w-full text-left p-3.5 transition cursor-pointer ${
                        isActive ? 'bg-indigo-50 border-l-4 border-l-indigo-600' : 'hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-slate-900 truncate">{item.student.name}</span>
                        {sub?.isSuspectTimestamp && (
                          <span title="PDF pre-exam timestamp warning" className="shrink-0">
                            <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">{item.student.email}</p>
                      <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                        {!sub || sub.status === 'PENDING' || sub.status === 'EXPIRED' ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700">
                            {sub?.status === 'PENDING' ? 'Uploading...' : 'No Sheet'}
                          </span>
                        ) : sub.teacherScore !== null && sub.teacherScore !== undefined ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            Graded: {sub.teacherScore}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800">
                            {sub.fileCount || 1} file(s) • Needs Check
                          </span>
                        )}
                        {sub?.uploadDelaySeconds !== undefined && sub?.uploadDelaySeconds !== null && (
                          <span className="text-[10px] text-slate-500 font-medium">
                            +{Math.floor(sub.uploadDelaySeconds / 60)}m{sub.uploadDelaySeconds % 60}s
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </aside>
          )}

          {/* Main Area: Center PDF Viewer + Right Question Paper Split (Desktop) & Top Sticky Q-Paper Split (Phone) */}
          <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-slate-100/80">
            {!activeItem ? (
              <div className="flex-1 flex items-center justify-center p-8 text-center text-slate-500 text-sm">
                Select a student attempt to inspect their answer sheet alongside the question paper.
              </div>
            ) : (
              <>
                {/* Compact Student Info + Audit Strip */}
                <div className="px-3.5 py-2 sm:px-5 sm:py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="hidden md:inline text-sm font-extrabold text-slate-900">
                        {activeItem.student.name}
                      </span>
                      {activeItem.student.email && (
                        <span className="hidden md:inline text-xs text-slate-500">
                          ({activeItem.student.email})
                        </span>
                      )}
                      {activeSub?.captureMethod && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-[10px] sm:text-[11px] font-bold text-slate-700">
                          {activeSub.captureMethod === 'PDF_UPLOAD' ? (
                            <FileText className="w-3 h-3 text-rose-600" />
                          ) : (
                            <Camera className="w-3 h-3 text-indigo-600" />
                          )}
                          {activeSub.captureMethod === 'PDF_UPLOAD' ? 'Main PDF' : 'Scanned Sheets'}
                        </span>
                      )}
                      <span className="text-[10px] sm:text-[11px] text-slate-600">
                        Auto CBT: <strong>{(Number(activeItem.score) || 0).toFixed(1)}/{Number(activeItem.maxMarks) || 0}</strong>
                      </span>
                      {activeSub?.uploadDelaySeconds !== undefined && activeSub?.uploadDelaySeconds !== null && (
                        <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] text-emerald-700 font-bold">
                          <Clock className="w-3 h-3" />
                          +{Math.floor(activeSub.uploadDelaySeconds / 60)}m {activeSub.uploadDelaySeconds % 60}s
                        </span>
                      )}
                    </div>
                  </div>

                  {activeSub?.isSuspectTimestamp && (
                    <div className="px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-bold flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>{activeSub.suspectReason || 'PDF creation timestamp predates test session.'}</span>
                    </div>
                  )}
                </div>

                {/* Split Content Wrapper: Mobile Stacked Sticky Q-Paper + PDF | Desktop Side-by-Side PDF + Q-Paper */}
                <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
                  {/* PHONE-FIRST STICKY QUESTION PAPER PREVIEW (Visible on < md right above the PDF) */}
                  {referenceQuestions.length > 0 && (
                    <div className="md:hidden bg-indigo-50/90 border-b-2 border-indigo-200 shrink-0 flex flex-col">
                      <div className="px-3 py-1.5 flex items-center justify-between gap-2 bg-indigo-100/80 border-b border-indigo-200/80">
                        <span className="text-[11px] font-black text-indigo-950 flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-indigo-700" />
                          <span>Question Paper ({referenceQuestions.length} Qs)</span>
                        </span>
                        <div className="flex items-center gap-1 text-[10px] font-bold">
                          <button
                            type="button"
                            onClick={handleDownloadQuestionPaper}
                            title="Download Question Paper (.txt)"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white text-indigo-800 border border-indigo-200 hover:bg-indigo-50 transition cursor-pointer"
                          >
                            <Download className="w-2.5 h-2.5" />
                            <span>Paper</span>
                          </button>
                          {(
                            [
                              { id: 'split', label: 'Split' },
                              { id: 'all', label: 'All Qs' },
                              { id: 'hidden', label: 'Hide Q' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setPhoneQMode(opt.id)}
                              className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                                phoneQMode === opt.id
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-white text-indigo-800 border border-indigo-200'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {phoneQMode === 'split' && activePreviewQ && (
                        <div className="p-2.5 space-y-2 max-h-[34dvh] overflow-y-auto">
                          {/* Question Jump Strip */}
                          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                            {referenceQuestions.map((q) => {
                              const active = q.questionNumber === activePreviewQ.questionNumber;
                              return (
                                <button
                                  key={q.questionNumber}
                                  type="button"
                                  onClick={() => setActiveQNum(q.questionNumber)}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border shrink-0 transition cursor-pointer ${
                                    active
                                      ? 'bg-indigo-600 text-white border-indigo-600'
                                      : 'bg-white text-slate-700 border-indigo-200'
                                  }`}
                                >
                                  Q.{q.questionNumber} ({q.marks}M)
                                </button>
                              );
                            })}
                          </div>

                          {/* Active Question Preview Card */}
                          <div className="bg-white rounded-xl border border-indigo-200 p-2.5 space-y-2 shadow-2xs">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="px-2 py-0.5 rounded bg-indigo-700 text-white text-[10px] font-black">
                                  Q.{activePreviewQ.questionNumber}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                                  {activePreviewQ.marks} Mark{activePreviewQ.marks > 1 ? 's' : ''}
                                </span>
                                {activePreviewQ.type && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                                    {activePreviewQ.type}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={activeQIndex <= 0}
                                  onClick={() =>
                                    activeQIndex > 0 &&
                                    setActiveQNum(referenceQuestions[activeQIndex - 1].questionNumber)
                                  }
                                  className="p-1 rounded bg-slate-100 text-slate-700 disabled:opacity-35 cursor-pointer"
                                  aria-label="Previous question"
                                >
                                  <ChevronLeft className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={activeQIndex >= referenceQuestions.length - 1}
                                  onClick={() =>
                                    activeQIndex < referenceQuestions.length - 1 &&
                                    setActiveQNum(referenceQuestions[activeQIndex + 1].questionNumber)
                                  }
                                  className="p-1 rounded bg-slate-100 text-slate-700 disabled:opacity-35 cursor-pointer"
                                  aria-label="Next question"
                                >
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                                {activePreviewQ.solution && (
                                  <button
                                    type="button"
                                    onClick={() => toggleSolution(activePreviewQ.questionNumber)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-100 text-amber-950 text-[10px] font-bold cursor-pointer"
                                  >
                                    <Lightbulb className="w-3 h-3 text-amber-700" />
                                    <span>
                                      {expandedSolutions[activePreviewQ.questionNumber] ? 'Hide Key' : 'Answer Key'}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="text-xs text-slate-900 leading-relaxed">
                              <RichContent content={activePreviewQ.questionText} />
                            </div>

                            {activePreviewQ.solution && expandedSolutions[activePreviewQ.questionNumber] && (
                              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-slate-900 space-y-1">
                                <span className="text-[10px] font-black uppercase text-amber-800 block">
                                  Model Marking Key:
                                </span>
                                <RichContent content={activePreviewQ.solution} />
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {phoneQMode === 'all' && (
                        <div className="p-2.5 space-y-2.5 max-h-[48dvh] overflow-y-auto">
                          {referenceQuestions.map((q) => {
                            const solOpen = Boolean(expandedSolutions[q.questionNumber]);
                            return (
                              <div
                                key={q.questionNumber}
                                className="bg-white rounded-xl border border-indigo-200 p-2.5 space-y-1.5 text-xs"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5">
                                    <span className="px-2 py-0.5 rounded bg-indigo-700 text-white text-[10px] font-black">
                                      Q.{q.questionNumber}
                                    </span>
                                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                                      {q.marks}M
                                    </span>
                                  </div>
                                  {q.solution && (
                                    <button
                                      type="button"
                                      onClick={() => toggleSolution(q.questionNumber)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-950 text-[10px] font-bold cursor-pointer"
                                    >
                                      <Lightbulb className="w-3 h-3 text-amber-700" />
                                      <span>{solOpen ? 'Hide Key' : 'Answer Key'}</span>
                                    </button>
                                  )}
                                </div>
                                <div className="text-slate-900 leading-relaxed">
                                  <RichContent content={q.questionText} />
                                </div>
                                {q.solution && solOpen && (
                                  <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-slate-900">
                                    <RichContent content={q.solution} />
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* CENTER / MAIN STUDENT PDF & FILES VIEWER */}
                  <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-4 min-w-0 min-h-0">
                    {!activeSub || activeSub.status !== 'FINALIZED' ? (
                      <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-10 text-center space-y-2">
                        <Clock className="w-10 h-10 text-slate-300 mx-auto" />
                        <h4 className="text-sm font-extrabold text-slate-800">
                          {activeSub?.status === 'PENDING'
                            ? 'Upload Window Still Open (Waiting for Student PDF)'
                            : 'No Answer Sheet Submitted'}
                        </h4>
                        <p className="text-xs text-slate-500 max-w-md mx-auto">
                          {activeSub?.status === 'EXPIRED'
                            ? 'The post-submit deadline passed without a finalized PDF submission.'
                            : 'This student has not uploaded a written answer sheet yet.'}
                        </p>
                      </div>
                    ) : activeFiles.length === 0 ? (
                      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                        Submission locked, but no file metadata found.
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {fileError && (
                          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-semibold">
                            {fileError}
                          </div>
                        )}

                        {activeFiles.map((file, fIdx) => {
                          const cacheKey = `${activeSub.id}:${file.fileKey}`;
                          const loaded = blobCache[cacheKey];
                          const isPdf = file.mimeType === 'application/pdf';
                          const legacyQRef =
                            hasQuestionWiseLegacy && file.questionNumber
                              ? referenceQuestions.find((q) => q.questionNumber === file.questionNumber)
                              : undefined;

                          return (
                            <div
                              key={file.fileKey}
                              className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
                            >
                              {legacyQRef && (
                                <div className="px-4 py-2.5 bg-indigo-50/70 border-b border-indigo-200 text-xs text-slate-900">
                                  <span className="font-black text-indigo-800 mr-2">
                                    Q.{legacyQRef.questionNumber} ({legacyQRef.marks}M):
                                  </span>
                                  <RichContent content={legacyQRef.questionText} />
                                </div>
                              )}

                              <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-2 font-bold text-slate-800 min-w-0 flex-1 truncate">
                                  {isPdf ? (
                                    <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                                  ) : (
                                    <ImageIcon className="w-4 h-4 text-indigo-600 shrink-0" />
                                  )}
                                  <span className="truncate">
                                    {isPdf ? file.fileName : `Page ${fIdx + 1} (${file.fileName})`}
                                  </span>
                                  <span className="text-[11px] font-medium text-slate-500 shrink-0">
                                    · {(file.sizeBytes / 1024).toFixed(0)} KB
                                  </span>
                                </div>

                                {loaded && (
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <a
                                      href={loaded.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-indigo-700 text-white font-bold text-[11px] transition"
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                      <span>Open Full PDF</span>
                                    </a>
                                    <a
                                      href={loaded.url}
                                      download={file.fileName}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px] transition"
                                    >
                                      <Download className="w-3 h-3" />
                                      <span>Download</span>
                                    </a>
                                  </div>
                                )}
                              </div>

                              {!loaded ? (
                                <div className="py-16 text-center">
                                  <Loader2 className="w-7 h-7 animate-spin text-indigo-600 mx-auto" />
                                  <p className="text-xs text-slate-500 mt-2">
                                    {loadingFileKey === cacheKey
                                      ? 'Decrypting & streaming answer sheet...'
                                      : 'Loading file...'}
                                  </p>
                                </div>
                              ) : isPdf ? (
                                <PdfCanvasViewer
                                  blobUrl={loaded.url}
                                  fileName={file.fileName}
                                  maxHeightClass="h-[54dvh] md:h-[62dvh]"
                                />
                              ) : (
                                <div className="p-3 bg-slate-900 flex justify-center">
                                  <img
                                    src={loaded.url}
                                    alt={`Page ${fIdx + 1}`}
                                    className="max-h-[720px] w-auto object-contain rounded-lg shadow-md bg-white"
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* DESKTOP RIGHT SIDE-BY-SIDE QUESTION PAPER + MODEL ANSWER PANEL */}
                  {showDesktopQuestions && referenceQuestions.length > 0 && (
                    <aside className="hidden md:flex w-88 lg:w-[420px] border-l border-slate-200 bg-indigo-50/40 flex-col min-h-0 shrink-0">
                      <div className="px-4 py-3 bg-indigo-100/80 border-b border-indigo-200 space-y-2 shrink-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black text-indigo-950 flex items-center gap-1.5">
                            <BookOpen className="w-4 h-4 text-indigo-700" />
                            <span>Official Question Paper ({referenceQuestions.length} Qs)</span>
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[11px] font-bold text-indigo-800">
                              Max: {testMeta?.totalMarks ?? activeItem.maxMarks} M
                            </span>
                            <button
                              type="button"
                              onClick={handleDownloadQuestionPaper}
                              title="Download full question paper with marks, options & answer key (.txt)"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-extrabold transition cursor-pointer shadow-2xs"
                            >
                              <Download className="w-3 h-3" />
                              <span>Download</span>
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setDesktopQuestionFilter('ALL')}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition ${
                              desktopQuestionFilter === 'ALL'
                                ? 'bg-slate-900 text-white'
                                : 'bg-white text-slate-700 border border-indigo-200 hover:bg-indigo-50'
                            }`}
                          >
                            All Qs
                          </button>
                          {referenceQuestions.map((q) => (
                            <button
                              key={q.questionNumber}
                              type="button"
                              onClick={() => setDesktopQuestionFilter(q.questionNumber)}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition ${
                                desktopQuestionFilter === q.questionNumber
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-white text-indigo-800 border border-indigo-200 hover:bg-indigo-50'
                              }`}
                            >
                              Q.{q.questionNumber}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
                        {referenceQuestions
                          .filter(
                            (q) =>
                              desktopQuestionFilter === 'ALL' ||
                              q.questionNumber === desktopQuestionFilter
                          )
                          .map((q) => {
                            const solOpen = Boolean(expandedSolutions[q.questionNumber]);
                            return (
                              <div
                                key={q.questionNumber}
                                className="bg-white rounded-2xl border border-indigo-200/80 p-3.5 space-y-2 shadow-2xs"
                              >
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="px-2 py-0.5 rounded-lg bg-indigo-700 text-white text-[11px] font-black">
                                      Q.{q.questionNumber}
                                    </span>
                                    <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 text-[10px] font-bold">
                                      {q.marks} Mark{q.marks > 1 ? 's' : ''}
                                    </span>
                                    {q.type && (
                                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                                        {q.type}
                                      </span>
                                    )}
                                  </div>
                                  {q.solution && (
                                    <button
                                      type="button"
                                      onClick={() => toggleSolution(q.questionNumber)}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 text-[10px] font-bold transition cursor-pointer"
                                    >
                                      <Lightbulb className="w-3 h-3 text-amber-700" />
                                      <span>{solOpen ? 'Hide Key' : 'Answer Key'}</span>
                                    </button>
                                  )}
                                </div>

                                <div className="text-xs text-slate-900 leading-relaxed">
                                  <RichContent content={q.questionText} />
                                </div>

                                {q.solution && solOpen && (
                                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-slate-900 space-y-1">
                                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 block">
                                      Model Marking Key:
                                    </span>
                                    <RichContent content={q.solution} />
                                  </div>
                                )}
                              </div>
                            );
                          })}
                      </div>
                    </aside>
                  )}
                </div>

                {/* Bottom Sticky Faculty Marks & Remarks Bar (Thumb-Friendly on Phone) */}
                {activeSub && (
                  <div className="px-3.5 py-2.5 sm:px-5 sm:py-3.5 bg-white border-t border-slate-200 shrink-0 space-y-2">
                    {/* Upload / Manage Checked Answer Sheet Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <input
                        ref={checkedInputRef}
                        type="file"
                        accept="application/pdf,.pdf,image/*"
                        onChange={handleUploadCheckedFile}
                        className="hidden"
                      />
                      {activeCheckedFile ? (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                            <FileCheck2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="truncate max-w-[180px] sm:max-w-xs">
                              Checked: {activeCheckedFile.fileName}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setViewingCheckedOpen(true)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold border border-indigo-200 cursor-pointer"
                          >
                            View
                          </button>
                          <button
                            type="button"
                            disabled={uploadingChecked}
                            onClick={() => checkedInputRef.current?.click()}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer disabled:opacity-50"
                          >
                            Replace
                          </button>
                          <button
                            type="button"
                            disabled={uploadingChecked}
                            onClick={handleRemoveCheckedFile}
                            className="p-1 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                            title="Remove checked sheet"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={uploadingChecked}
                            onClick={() => checkedInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition cursor-pointer disabled:opacity-60"
                          >
                            {uploadingChecked ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Upload className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {uploadingChecked
                                ? checkedProgressText || 'Uploading Checked Sheet...'
                                : 'Upload Checked Answer Sheet (PDF / Image)'}
                            </span>
                          </button>
                          <span className="hidden sm:inline text-[11px] text-slate-400">
                            Visible only to this student
                          </span>
                        </div>
                      )}
                      {checkedError && (
                        <span className="text-[11px] font-bold text-rose-600">{checkedError}</span>
                      )}
                    </div>

                    {isSplitWrittenMode && activeBreakdown && (
                      <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                        {activeBreakdown.hasObjective && (
                          <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold tabular-nums">
                            Auto MCQ: {activeBreakdown.objectiveScore} / {activeBreakdown.objectiveMaxMarks}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-extrabold tabular-nums">
                          Final Total:{' '}
                          {scoreDraft.trim() !== '' && Number.isFinite(Number(scoreDraft))
                            ? Math.round((activeBreakdown.objectiveScore + Number(scoreDraft)) * 100) / 100
                            : activeBreakdown.totalScore}{' '}
                          / {activeBreakdown.maxMarks}
                        </span>
                      </div>
                    )}

                    <div className="flex flex-col md:flex-row items-stretch md:items-end gap-2 sm:gap-3">
                      <div className="flex items-end gap-2 flex-1">
                        <div className="w-32 sm:w-40 shrink-0">
                          <label className="block text-[10px] sm:text-[11px] font-bold text-slate-600 mb-0.5 sm:mb-1">
                            {isSplitWrittenMode && activeBreakdown
                              ? `Written Marks (/ ${activeBreakdown.descriptiveMaxMarks})`
                              : `Marks (/ ${activeItem.maxMarks})`}
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            min={0}
                            max={
                              isSplitWrittenMode && activeBreakdown
                                ? activeBreakdown.descriptiveMaxMarks
                                : activeItem.maxMarks || undefined
                            }
                            value={scoreDraft}
                            onChange={(e) => setScoreDraft(e.target.value)}
                            placeholder={
                              isSplitWrittenMode && activeBreakdown
                                ? `0 - ${activeBreakdown.descriptiveMaxMarks}`
                                : 'e.g. 42'
                            }
                            className="w-full px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl border border-slate-300 text-xs font-extrabold focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>

                        <div className="flex-1 min-w-0">
                          <label className="block text-[10px] sm:text-[11px] font-bold text-slate-600 mb-0.5 sm:mb-1">
                            Faculty Remarks (Optional)
                          </label>
                          <input
                            type="text"
                            value={remarksDraft}
                            onChange={(e) => setRemarksDraft(e.target.value)}
                            placeholder="Good derivation; minor error in Q.3..."
                            className="w-full px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl border border-slate-300 text-xs font-medium focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 shrink-0">
                        {saveNotice && (
                          <span className="text-xs font-bold text-emerald-700 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-4 h-4" />
                            {saveNotice}
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={savingReview}
                          onClick={() => handleSaveEvaluation(false)}
                          className="flex-1 md:flex-none px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                        >
                          {savingReview ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          <span>Save Marks</span>
                        </button>
                        {isBatchMode && selectedIdx < filteredItems.length - 1 && (
                          <button
                            type="button"
                            disabled={savingReview}
                            onClick={() => handleSaveEvaluation(true)}
                            className="flex-1 md:flex-none px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer disabled:opacity-50"
                          >
                            <span>Save &amp; Next</span>
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
      <CheckedSheetViewerModal
        isOpen={viewingCheckedOpen}
        onClose={() => setViewingCheckedOpen(false)}
        submissionId={activeSub?.id || null}
        testTitle={activeItem?.testTitle || 'Checked Answer Sheet'}
        checkedFile={activeCheckedFile}
        teacherScore={activeSub?.teacherScore}
        maxMarks={activeItem?.maxMarks}
        teacherRemarks={activeSub?.teacherRemarks}
      />
    </div>
  );
}
