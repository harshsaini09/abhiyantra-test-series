import { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  FileText,
  Camera,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Loader2,
  ChevronRight,
  Save,
  Download,
  ExternalLink,
  ShieldAlert,
  UserCheck,
  Image as ImageIcon,
  Lightbulb,
  BookOpen,
} from 'lucide-react';
import {
  fetchTestAnswerSheetsQueueApi,
  fetchAnswerSheetBlobUrlApi,
  inspectAnswerSheetApi,
  saveAnswerSheetReviewApi,
  type TestAnswerSheetQueueItem,
} from '../utils/api';
import type {
  AnswerSheetFileMeta,
  AnswerSheetQuestionRef,
  AnswerSheetSubmissionSummary,
} from '../types';
import RichContent from './RichContent';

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
  onReviewSaved?: (submissionId: string, teacherScore: number | null, teacherRemarks: string | null) => void;
}

type QueueFilter = 'ALL' | 'PENDING_REVIEW' | 'EVALUATED' | 'MISSING' | 'FLAGGED';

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
  const [selectedQuestionFilter, setSelectedQuestionFilter] = useState<number | 'ALL'>('ALL');
  const [expandedSolutions, setExpandedSolutions] = useState<Record<number, boolean>>({});
  const [items, setItems] = useState<TestAnswerSheetQueueItem[]>([]);
  const [filter, setFilter] = useState<QueueFilter>('ALL');
  const [selectedIdx, setSelectedIdx] = useState<number>(0);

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

  // Load batch queue when opened in Test-Wise mode
  useEffect(() => {
    if (!isOpen || !publishedTestId) return;
    let mounted = true;
    setLoadingQueue(true);
    setQueueError(null);
    setSelectedQuestionFilter('ALL');
    setExpandedSolutions({});
    fetchTestAnswerSheetsQueueApi(publishedTestId)
      .then((res) => {
        if (!mounted) return;
        setTestMeta({
          title: res.test.title,
          totalMarks: res.test.totalMarks,
          uploadWindowMinutes: res.test.uploadWindowMinutes,
        });
        setReferenceQuestions(res.test.questions || []);
        setItems(res.items || []);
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
      return;
    }
    let mounted = true;
    setSelectedQuestionFilter('ALL');
    setExpandedSolutions({});
    inspectAnswerSheetApi(singleSubmission.id)
      .then((res) => {
        if (!mounted || !res?.submission) return;
        if (Array.isArray(res.submission.questions)) {
          setReferenceQuestions(res.submission.questions);
        }
        if (Array.isArray(res.submission.files)) {
          setSingleDetailedFiles(res.submission.files);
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

  const questionMap = useMemo(() => {
    const map = new Map<number, AnswerSheetQuestionRef>();
    for (const q of referenceQuestions) {
      map.set(q.questionNumber, q);
    }
    return map;
  }, [referenceQuestions]);

  const groupedByQuestion = useMemo(() => {
    const groups: Array<{ questionNumber: number | null; files: AnswerSheetFileMeta[] }> = [];
    const map = new Map<number | null, AnswerSheetFileMeta[]>();
    for (const f of activeFiles) {
      const key = typeof f.questionNumber === 'number' && f.questionNumber >= 1 ? f.questionNumber : null;
      const bucket = map.get(key) || [];
      bucket.push(f);
      map.set(key, bucket);
    }
    const keys = Array.from(map.keys()).sort((a, b) => {
      if (a === null) return 1;
      if (b === null) return -1;
      return a - b;
    });
    for (const k of keys) {
      groups.push({ questionNumber: k, files: map.get(k)! });
    }
    return groups;
  }, [activeFiles]);

  const hasQuestionWiseUploads = groupedByQuestion.some((g) => g.questionNumber !== null);

  // Populate grading draft whenever active student changes
  useEffect(() => {
    setSaveNotice(null);
    setFileError(null);
    if (activeSub) {
      setScoreDraft(activeSub.teacherScore !== undefined && activeSub.teacherScore !== null ? String(activeSub.teacherScore) : '');
      setRemarksDraft(activeSub.teacherRemarks || '');
    } else {
      setScoreDraft('');
      setRemarksDraft('');
    }
  }, [activeSub?.id]);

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

  // Revoke object URLs on unmount to avoid memory leaks (uses existing blobCacheRef)
  useEffect(() => {
    return () => {
      Object.values(blobCacheRef.current).forEach((entry) => {
        if (entry?.url) URL.revokeObjectURL(entry.url);
      });
    };
  }, []);

  if (!isOpen) return null;

  const handleSaveEvaluation = async (goNext = false) => {
    if (!activeSub) return;
    try {
      setSavingReview(true);
      setSaveNotice(null);
      const parsedScore = scoreDraft.trim() === '' ? null : Number(scoreDraft);
      if (parsedScore !== null && isNaN(parsedScore)) {
        alert('Please enter a valid number for Teacher Score.');
        return;
      }
      const res = await saveAnswerSheetReviewApi(activeSub.id, {
        teacherScore: parsedScore,
        teacherRemarks: remarksDraft.trim(),
      });

      const savedScore = res.submission.teacherScore ?? null;
      const savedRemarks = res.submission.teacherRemarks ?? null;

      setItems((prev) =>
        prev.map((it) =>
          it.submission?.id === activeSub.id
            ? {
                ...it,
                submission: {
                  ...it.submission,
                  teacherScore: savedScore,
                  teacherRemarks: savedRemarks,
                  reviewedAt: res.submission.reviewedAt || new Date().toISOString(),
                },
              }
            : it
        )
      );

      onReviewSaved?.(activeSub.id, savedScore, savedRemarks);
      setSaveNotice('Marks & remarks saved!');

      if (goNext && isBatchMode) {
        if (filter === 'PENDING_REVIEW') {
          // Removing from PENDING_REVIEW shifts the next student into current index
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

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl w-full max-w-6xl h-[92dvh] flex flex-col overflow-hidden border border-slate-200">
        {/* Top Modal Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-indigo-300">
              <UserCheck className="w-3.5 h-3.5" />
              <span>Faculty &amp; Admin Only • Private Answer Sheet Evaluator</span>
            </div>
            <h2 className="text-base sm:text-lg font-extrabold truncate mt-0.5">
              {testMeta?.title || testTitle || 'Student Answer Sheet'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Batch Filter Bar (Test-Wise Mode Only) */}
        {isBatchMode && (
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { id: 'ALL', label: `All Attempts (${items.length})` },
                  {
                    id: 'PENDING_REVIEW',
                    label: `Pending Review (${
                      items.filter((i) => i.submission?.status === 'FINALIZED' && (i.submission.teacherScore === null || i.submission.teacherScore === undefined)).length
                    })`,
                  },
                  {
                    id: 'EVALUATED',
                    label: `Evaluated (${
                      items.filter((i) => i.submission?.status === 'FINALIZED' && i.submission.teacherScore !== null && i.submission.teacherScore !== undefined).length
                    })`,
                  },
                  {
                    id: 'MISSING',
                    label: `No Sheet / Expired (${items.filter((i) => !i.submission || i.submission.status !== 'FINALIZED').length})`,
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
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    filter === tab.id
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Workspace Body */}
        <div className="flex-1 flex min-h-0 overflow-hidden flex-col md:flex-row">
          {/* Left Queue Sidebar (Test-Wise Mode Only) */}
          {isBatchMode && (
            <aside className="w-full md:w-72 border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/70 overflow-y-auto shrink-0 max-h-32 md:max-h-full divide-y divide-slate-200/70">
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

          {/* Right Main Viewer + Grading Panel */}
          <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-slate-100/70">
            {!activeItem ? (
              <div className="flex-1 flex items-center justify-center p-8 text-center text-slate-500 text-sm">
                Select a student attempt from the queue to view their answer sheet.
              </div>
            ) : (
              <>
                {/* Student + Audit Strip */}
                <div className="px-5 py-3.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-extrabold text-slate-900">{activeItem.student.name}</span>
                      {activeItem.student.email && (
                        <span className="text-xs text-slate-500">({activeItem.student.email})</span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-slate-600 mt-0.5 flex-wrap">
                      <span>
                        Auto CBT Score: <strong>{(Number(activeItem.score) || 0).toFixed(2)} / {Number(activeItem.maxMarks) || 0}</strong>
                      </span>
                      {activeSub?.captureMethod && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 font-semibold text-slate-700">
                          {activeSub.captureMethod === 'PDF_UPLOAD' ? <FileText className="w-3 h-3" /> : <Camera className="w-3 h-3" />}
                          {activeSub.captureMethod === 'PDF_UPLOAD' ? 'Phone PDF' : 'Live Camera'}
                        </span>
                      )}
                      {activeSub?.uploadDelaySeconds !== undefined && activeSub?.uploadDelaySeconds !== null && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                          <Clock className="w-3 h-3" />
                          Uploaded {Math.floor(activeSub.uploadDelaySeconds / 60)}m {activeSub.uploadDelaySeconds % 60}s after submit
                        </span>
                      )}
                    </div>
                  </div>

                  {activeSub?.isSuspectTimestamp && (
                    <div className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>{activeSub.suspectReason || 'PDF creation timestamp predates test session.'}</span>
                    </div>
                  )}
                </div>

                {/* Sheet Viewer Area */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                  {!activeSub || activeSub.status !== 'FINALIZED' ? (
                    <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
                      <Clock className="w-10 h-10 text-slate-300 mx-auto" />
                      <h4 className="text-sm font-extrabold text-slate-800">
                        {activeSub?.status === 'PENDING'
                          ? 'Upload Window Still Open (Waiting for Student)'
                          : 'No Answer Sheet Submitted'}
                      </h4>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        {activeSub?.status === 'EXPIRED'
                          ? 'The 10-minute upload deadline passed without a finalized submission.'
                          : 'This student has not uploaded a written answer sheet yet.'}
                      </p>
                    </div>
                  ) : activeFiles.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                      Submission locked, but no files metadata found.
                    </div>
                  ) : (
                    <div className="space-y-5">
                      {fileError && (
                        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-semibold">
                          {fileError}
                        </div>
                      )}

                      {/* Question-Wise Jump Filter Pills (Shows all Qs uploaded by this student) */}
                      {hasQuestionWiseUploads && (
                        <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap items-center gap-1.5 shadow-2xs">
                          <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 mr-1 inline-flex items-center gap-1">
                            <BookOpen className="w-3.5 h-3.5 text-indigo-600" />
                            <span>Jump to Q:</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setSelectedQuestionFilter('ALL')}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                              selectedQuestionFilter === 'ALL'
                                ? 'bg-slate-900 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            All Uploaded ({groupedByQuestion.length})
                          </button>
                          {groupedByQuestion
                            .filter((g) => g.questionNumber !== null)
                            .map((g) => (
                              <button
                                key={g.questionNumber}
                                type="button"
                                onClick={() => setSelectedQuestionFilter(g.questionNumber!)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                                  selectedQuestionFilter === g.questionNumber
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                                }`}
                              >
                                Q.{g.questionNumber} ({g.files.length}p)
                              </button>
                            ))}
                        </div>
                      )}

                      {groupedByQuestion
                        .filter(
                          (g) =>
                            selectedQuestionFilter === 'ALL' || g.questionNumber === selectedQuestionFilter
                        )
                        .map((group) => {
                          const qNum = group.questionNumber;
                          const refQ = qNum !== null ? questionMap.get(qNum) : undefined;
                          const solExpanded = qNum !== null ? Boolean(expandedSolutions[qNum]) : false;

                          return (
                            <div key={qNum ?? 'general'} className="space-y-3">
                              {/* Question Reference Banner right alongside student's scanned sheets */}
                              {qNum !== null && (
                                <div className="bg-indigo-50/80 border-2 border-indigo-200 rounded-2xl p-3.5 sm:p-4 space-y-2 shadow-2xs">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="px-2.5 py-1 rounded-lg bg-indigo-700 text-white text-xs font-black">
                                        Question {qNum}
                                      </span>
                                      {refQ?.type && (
                                        <span className="px-2 py-0.5 rounded-lg bg-white text-indigo-800 border border-indigo-200 text-[11px] font-bold">
                                          {refQ.type}
                                        </span>
                                      )}
                                      {refQ && refQ.marks > 0 && (
                                        <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-bold">
                                          {refQ.marks} Mark{refQ.marks > 1 ? 's' : ''}
                                        </span>
                                      )}
                                      {refQ?.topic && (
                                        <span className="text-[11px] font-semibold text-indigo-900/75">
                                          {refQ.topic}
                                        </span>
                                      )}
                                    </div>

                                    {refQ?.solution && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedSolutions((prev) => ({ ...prev, [qNum]: !solExpanded }))
                                        }
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 text-[11px] font-bold transition cursor-pointer"
                                      >
                                        <Lightbulb className="w-3.5 h-3.5 text-amber-700" />
                                        <span>{solExpanded ? 'Hide Answer Key' : 'Show Answer Key'}</span>
                                      </button>
                                    )}
                                  </div>

                                  {refQ ? (
                                    <div className="text-xs sm:text-sm text-slate-900 font-medium leading-relaxed bg-white/90 rounded-xl p-3 border border-indigo-100">
                                      <RichContent content={refQ.questionText} />
                                    </div>
                                  ) : (
                                    <p className="text-xs text-indigo-800 italic">
                                      Student uploaded answer sheet(s) tagged for Question {qNum}.
                                    </p>
                                  )}

                                  {refQ?.solution && solExpanded && (
                                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-slate-900 space-y-1">
                                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 block">
                                        Official Marking Key / Solution:
                                      </span>
                                      <RichContent content={refQ.solution} />
                                    </div>
                                  )}
                                </div>
                              )}

                              {group.files.map((file, fIdx) => {
                                const cacheKey = `${activeSub.id}:${file.fileKey}`;
                                const loaded = blobCache[cacheKey];
                                const isPdf = file.mimeType === 'application/pdf';

                                return (
                                  <div key={file.fileKey} className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                                    <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                                      <div className="flex items-center gap-2 font-bold text-slate-800 min-w-0 flex-1 truncate">
                                        {isPdf ? <FileText className="w-4 h-4 text-rose-600" /> : <ImageIcon className="w-4 h-4 text-indigo-600" />}
                                        <span>
                                          {qNum !== null
                                            ? `Q.${qNum} — Scanned Page ${fIdx + 1} (${file.fileName})`
                                            : isPdf
                                            ? file.fileName
                                            : `Page ${fIdx + 1} (${file.fileName})`}
                                        </span>
                                        <span className="text-[11px] font-medium text-slate-500">
                                          · {(file.sizeBytes / 1024).toFixed(0)} KB
                                        </span>
                                      </div>
                                      {loaded && (
                                        <div className="flex items-center gap-2 shrink-0">
                                          <a
                                            href={loaded.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-[11px]"
                                          >
                                            <ExternalLink className="w-3 h-3" />
                                            <span>Open Tab</span>
                                          </a>
                                          <a
                                            href={loaded.url}
                                            download={file.fileName}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px]"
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
                                          {loadingFileKey === cacheKey ? 'Decrypting & streaming sheet...' : 'Loading file...'}
                                        </p>
                                      </div>
                                    ) : isPdf ? (
                                      <iframe
                                        src={loaded.url}
                                        title={file.fileName}
                                        className="w-full h-[50dvh] sm:h-[540px] bg-slate-800"
                                      />
                                    ) : (
                                      <div className="p-3 bg-slate-900 flex justify-center">
                                        <img
                                          src={loaded.url}
                                          alt={qNum !== null ? `Q.${qNum} Page ${fIdx + 1}` : `Page ${fIdx + 1}`}
                                          className="max-h-[720px] w-auto object-contain rounded-lg shadow-md bg-white"
                                        />
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>

                {/* Bottom Sticky Faculty Marks & Remarks Bar */}
                {activeSub && (
                  <div className="px-5 py-3.5 bg-white border-t border-slate-200 shrink-0">
                    <div className="flex flex-col lg:flex-row items-stretch lg:items-end gap-3">
                      <div className="w-full lg:w-36">
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          Teacher Score (/ {activeItem.maxMarks})
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          value={scoreDraft}
                          onChange={(e) => setScoreDraft(e.target.value)}
                          placeholder="e.g. 18"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>

                      <div className="flex-1">
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          Evaluation Remarks / Feedback (Optional)
                        </label>
                        <input
                          type="text"
                          value={remarksDraft}
                          onChange={(e) => setRemarksDraft(e.target.value)}
                          placeholder="Good derivation steps; check sign error in Q3..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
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
                          className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                        >
                          {savingReview ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                          <span>Save Marks</span>
                        </button>
                        {isBatchMode && selectedIdx < filteredItems.length - 1 && (
                          <button
                            type="button"
                            disabled={savingReview}
                            onClick={() => handleSaveEvaluation(true)}
                            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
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
    </div>
  );
}
