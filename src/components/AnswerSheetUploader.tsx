import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import QRCode from 'qrcode';
import {
  Camera,
  Smartphone,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Lock,
  Upload,
  RefreshCw,
  ShieldCheck,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  ZoomIn,
  X,
} from 'lucide-react';
import {
  createAnswerSheetQrTokenApi,
  fetchAnswerSheetStatusApi,
  uploadAnswerSheetPartApi,
  finalizeAnswerSheetApi,
} from '../utils/api';
import {
  scanDrawableToDocument,
  scanImageFileToDocument,
  rotateDataUrl90,
  type ScanFilterMode,
} from '../utils/documentScanner';
import type { AnswerSheetQuestionRef, AnswerSheetSubmissionSummary } from '../types';
import { ActionButtonLoadingContent } from './ActionWaveLoader';
import RichContent from './RichContent';

interface CapturedQuestionPage {
  id: string;
  questionNumber: number;
  fileName: string;
  mimeType: 'image/jpeg';
  dataUrl: string;
  sizeBytes: number;
  scanMode: ScanFilterMode;
}

interface AnswerSheetUploaderProps {
  submissionId: string;
  testTitle: string;
  initialDeadlineAt: string;
  initialServerNow?: string;
  initialStatus?: string;
  initialQuestions?: AnswerSheetQuestionRef[];
  handoffToken?: string;
  allowQrHandoff?: boolean;
  onFinalized?: (submission: AnswerSheetSubmissionSummary) => void;
}

const MAX_TOTAL_PAGES = 60;

function formatCountdown(ms: number): string {
  if (ms <= 0) return '00:00';
  const totalSec = Math.ceil(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function AnswerSheetUploader({
  submissionId,
  testTitle,
  initialDeadlineAt,
  initialServerNow,
  initialStatus = 'PENDING',
  initialQuestions = [],
  handoffToken,
  allowQrHandoff = true,
  onFinalized,
}: AnswerSheetUploaderProps) {
  const [status, setStatus] = useState<string>(initialStatus);
  const [deadlineAtMs, setDeadlineAtMs] = useState<number>(() => new Date(initialDeadlineAt).getTime());
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(() =>
    initialServerNow ? new Date(initialServerNow).getTime() - Date.now() : 0
  );
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    Math.max(0, new Date(initialDeadlineAt).getTime() - (initialServerNow ? new Date(initialServerNow).getTime() : Date.now()))
  );

  // Question-wise references & palette state
  const [questions, setQuestions] = useState<AnswerSheetQuestionRef[]>(initialQuestions);
  const [questionScope, setQuestionScope] = useState<'WRITTEN' | 'ALL'>(() =>
    initialQuestions.some((q) => q.type === 'DESCRIPTIVE' || q.type === 'SUBJECTIVE') ? 'WRITTEN' : 'ALL'
  );
  const [activeQuestionNumber, setActiveQuestionNumber] = useState<number>(() => {
    const firstWritten = initialQuestions.find((q) => q.type === 'DESCRIPTIVE' || q.type === 'SUBJECTIVE');
    return firstWritten?.questionNumber || initialQuestions[0]?.questionNumber || 1;
  });

  // Per-question scanned pages keyed by real 1-based questionNumber
  const [pagesByQuestion, setPagesByQuestion] = useState<Record<number, CapturedQuestionPage[]>>({});
  const [scanMode, setScanMode] = useState<ScanFilterMode>('document');
  const [processingScan, setProcessingScan] = useState(false);
  const [zoomedPage, setZoomedPage] = useState<CapturedQuestionPage | null>(null);

  // Live Camera WebRTC state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // QR Code Handoff state
  const [showQrPanel, setShowQrPanel] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrLoading, setQrLoading] = useState(false);

  // Submission progress
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [finalMeta, setFinalMeta] = useState<AnswerSheetSubmissionSummary | null>(null);

  const hasWrittenQuestions = useMemo(
    () => questions.some((q) => q.type === 'DESCRIPTIVE' || q.type === 'SUBJECTIVE'),
    [questions]
  );

  const visibleQuestions = useMemo<AnswerSheetQuestionRef[]>(() => {
    if (questions.length === 0) {
      return [
        {
          questionNumber: 1,
          type: 'DESCRIPTIVE',
          marks: 0,
          questionText: 'Scan your written answer sheet pages for Question 1.',
        },
      ];
    }
    if (questionScope === 'WRITTEN' && hasWrittenQuestions) {
      return questions.filter((q) => q.type === 'DESCRIPTIVE' || q.type === 'SUBJECTIVE');
    }
    return questions;
  }, [questions, questionScope, hasWrittenQuestions]);

  // Keep activeQuestionNumber aligned within visibleQuestions
  useEffect(() => {
    if (visibleQuestions.length === 0) return;
    if (!visibleQuestions.some((q) => q.questionNumber === activeQuestionNumber)) {
      setActiveQuestionNumber(visibleQuestions[0].questionNumber);
    }
  }, [visibleQuestions, activeQuestionNumber]);

  const activeQuestion = useMemo(
    () =>
      visibleQuestions.find((q) => q.questionNumber === activeQuestionNumber) || visibleQuestions[0],
    [visibleQuestions, activeQuestionNumber]
  );

  const activeIndexInPalette = visibleQuestions.findIndex(
    (q) => q.questionNumber === activeQuestion?.questionNumber
  );

  const totalCapturedPages = useMemo(
    () => Object.values(pagesByQuestion).reduce((sum, list) => sum + list.length, 0),
    [pagesByQuestion]
  );

  const answeredQuestionCount = useMemo(
    () => Object.values(pagesByQuestion).filter((list) => list.length > 0).length,
    [pagesByQuestion]
  );

  const activePages = pagesByQuestion[activeQuestionNumber] || [];

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  // Countdown tick synced with server clock
  useEffect(() => {
    if (status !== 'PENDING') return;
    const interval = setInterval(() => {
      const serverNow = Date.now() + clockOffsetMs;
      const rem = Math.max(0, deadlineAtMs - serverNow);
      setRemainingMs(rem);
      if (rem <= 0) {
        setStatus('EXPIRED');
        stopCamera();
      }
    }, 500);
    return () => clearInterval(interval);
  }, [status, deadlineAtMs, clockOffsetMs, stopCamera]);

  const onFinalizedRef = useRef(onFinalized);
  onFinalizedRef.current = onFinalized;
  const finalizedNotifiedRef = useRef(false);

  // Sync status & server question list on mount & while QR handoff is open
  useEffect(() => {
    let active = true;
    const syncStatus = async () => {
      try {
        const res = await fetchAnswerSheetStatusApi(submissionId, handoffToken);
        if (!active) return;
        const s = res.submission;
        if (Array.isArray(res.questions) && res.questions.length > 0) {
          setQuestions((prev) => {
            if (prev.length === 0) {
              const hasDesc = res.questions!.some(
                (q) => q.type === 'DESCRIPTIVE' || q.type === 'SUBJECTIVE'
              );
              setQuestionScope(hasDesc ? 'WRITTEN' : 'ALL');
              const firstDesc = res.questions!.find(
                (q) => q.type === 'DESCRIPTIVE' || q.type === 'SUBJECTIVE'
              );
              setActiveQuestionNumber(firstDesc?.questionNumber || res.questions![0].questionNumber);
            }
            return res.questions!;
          });
        }
        if (s) {
          setStatus(s.status);
          setDeadlineAtMs(new Date(s.uploadDeadlineAt).getTime());
          setClockOffsetMs(new Date(res.serverNow).getTime() - Date.now());
          if (s.status === 'FINALIZED') {
            setFinalMeta(s);
            stopCamera();
            if (!finalizedNotifiedRef.current) {
              finalizedNotifiedRef.current = true;
              onFinalizedRef.current?.(s);
            }
          }
        }
      } catch {
        // ignore transient poll errors
      }
    };
    syncStatus();

    const poll = showQrPanel && status === 'PENDING' ? setInterval(syncStatus, 4000) : null;
    return () => {
      active = false;
      if (poll) clearInterval(poll);
    };
  }, [submissionId, handoffToken, showQrPanel, status, stopCamera]);

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {});
    }
  }, [cameraActive]);

  const startLiveCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Live browser camera is unavailable here. Use "Scan Photo for Q.' +
          activeQuestionNumber +
          '" below.'
      );
      return;
    }
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 2560 },
          height: { ideal: 1440 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
    } catch (err: any) {
      setCameraError(
        err?.name === 'NotAllowedError'
          ? 'Camera permission denied. Allow camera access or use the direct Phone Shutter button below.'
          : 'Could not open rear camera stream. Use the direct Phone Shutter button below.'
      );
    }
  };

  const appendPagesToQuestion = (qNum: number, newPages: CapturedQuestionPage[]) => {
    setPagesByQuestion((prev) => {
      const currentTotal = Object.values(prev).reduce((s, l) => s + l.length, 0);
      const room = Math.max(0, MAX_TOTAL_PAGES - currentTotal);
      if (room === 0) return prev;
      const existing = prev[qNum] || [];
      return {
        ...prev,
        [qNum]: [...existing, ...newPages.slice(0, room)],
      };
    });
  };

  const captureFromVideo = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    if (totalCapturedPages >= MAX_TOTAL_PAGES) {
      setErrorMsg(`Maximum ${MAX_TOTAL_PAGES} scanned pages reached across this submission.`);
      return;
    }
    setErrorMsg(null);
    try {
      setProcessingScan(true);
      const scanned = scanDrawableToDocument(
        video,
        video.videoWidth,
        video.videoHeight,
        scanMode
      );
      const qNum = activeQuestionNumber;
      const pageCount = (pagesByQuestion[qNum]?.length || 0) + 1;
      appendPagesToQuestion(qNum, [
        {
          id: `cam_q${qNum}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          questionNumber: qNum,
          fileName: `Q${qNum}_scan_page_${pageCount}.jpg`,
          mimeType: 'image/jpeg',
          dataUrl: scanned.dataUrl,
          sizeBytes: scanned.sizeBytes,
          scanMode,
        },
      ]);
    } catch {
      setErrorMsg('Failed to process scanned camera frame. Try again.');
    } finally {
      setProcessingScan(false);
    }
  };

  const handleCameraInputFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    const qNum = activeQuestionNumber;
    const room = Math.max(0, MAX_TOTAL_PAGES - totalCapturedPages);
    if (room === 0) {
      setErrorMsg(`Maximum ${MAX_TOTAL_PAGES} scanned pages reached.`);
      e.target.value = '';
      return;
    }
    try {
      setProcessingScan(true);
      const processed: CapturedQuestionPage[] = [];
      const existingLen = pagesByQuestion[qNum]?.length || 0;
      for (let i = 0; i < files.length && i < room; i++) {
        const scanned = await scanImageFileToDocument(files[i], scanMode);
        processed.push({
          id: `file_q${qNum}_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
          questionNumber: qNum,
          fileName: `Q${qNum}_scan_page_${existingLen + i + 1}.jpg`,
          mimeType: 'image/jpeg',
          dataUrl: scanned.dataUrl,
          sizeBytes: scanned.sizeBytes,
          scanMode,
        });
      }
      appendPagesToQuestion(qNum, processed);
    } catch {
      setErrorMsg('Failed to scan selected photo. Please use a valid JPEG/PNG/WebP image.');
    } finally {
      setProcessingScan(false);
      e.target.value = '';
    }
  };

  const handleRotatePage = async (qNum: number, pageId: string) => {
    const list = pagesByQuestion[qNum] || [];
    const target = list.find((p) => p.id === pageId);
    if (!target) return;
    try {
      const rotated = await rotateDataUrl90(target.dataUrl);
      setPagesByQuestion((prev) => ({
        ...prev,
        [qNum]: (prev[qNum] || []).map((p) =>
          p.id === pageId ? { ...p, dataUrl: rotated.dataUrl, sizeBytes: rotated.sizeBytes } : p
        ),
      }));
    } catch {
      // ignore
    }
  };

  const handleRemovePage = (qNum: number, pageId: string) => {
    setPagesByQuestion((prev) => ({
      ...prev,
      [qNum]: (prev[qNum] || []).filter((p) => p.id !== pageId),
    }));
  };

  const handleGenerateQr = async () => {
    try {
      setQrLoading(true);
      setErrorMsg(null);
      const { token } = await createAnswerSheetQrTokenApi(submissionId);
      const url = `${window.location.origin}/upload-sheet?submissionId=${encodeURIComponent(submissionId)}&token=${encodeURIComponent(token)}`;
      const qr = await QRCode.toDataURL(url, { width: 220, margin: 2 });
      setQrDataUrl(qr);
      setShowQrPanel(true);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not generate phone QR link.');
    } finally {
      setQrLoading(false);
    }
  };

  const handleSubmitAndLock = async () => {
    setErrorMsg(null);
    if (totalCapturedPages === 0) {
      setErrorMsg('Please scan at least 1 handwritten answer page for a question before submitting.');
      return;
    }

    // Flatten question-wise pages in numerical order
    const orderedQuestions = Object.keys(pagesByQuestion)
      .map(Number)
      .filter((n) => (pagesByQuestion[n]?.length || 0) > 0)
      .sort((a, b) => a - b);

    const flatUploads: Array<{ qNum: number; pIdx: number; page: CapturedQuestionPage; globalIdx: number }> = [];
    let globalIdx = 0;
    for (const qNum of orderedQuestions) {
      const list = pagesByQuestion[qNum] || [];
      list.forEach((page, pIdx) => {
        flatUploads.push({ qNum, pIdx, page, globalIdx });
        globalIdx += 1;
      });
    }

    try {
      setSubmitting(true);
      for (let i = 0; i < flatUploads.length; i++) {
        const { qNum, pIdx, page, globalIdx: gOrder } = flatUploads[i];
        setUploadProgressText(
          `Uploading Q.${qNum} (Page ${pIdx + 1}) • ${i + 1}/${flatUploads.length}...`
        );
        const randKey = Math.random().toString(36).slice(2, 6);
        await uploadAnswerSheetPartApi(
          submissionId,
          {
            fileKey: `q_${qNum}_p_${pIdx + 1}_${randKey}`,
            fileName: `Q${qNum}_Page_${pIdx + 1}.jpg`,
            mimeType: 'image/jpeg',
            pageOrder: gOrder,
            chunkIndex: 0,
            totalChunks: 1,
            chunkBase64: page.dataUrl,
            captureMethod: 'LIVE_CAMERA',
          },
          handoffToken
        );
      }

      setUploadProgressText('Verifying & locking question-wise sheets...');
      const res = await finalizeAnswerSheetApi(submissionId, 'LIVE_CAMERA', handoffToken);
      stopCamera();
      setStatus('FINALIZED');
      setFinalMeta(res.submission);
      onFinalized?.(res.submission);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Submission failed. Check your connection and try again.');
    } finally {
      setSubmitting(false);
      setUploadProgressText(null);
    }
  };

  if (status === 'FINALIZED') {
    return (
      <div className="bg-emerald-50 border-2 border-emerald-200 rounded-3xl p-6 sm:p-8 text-emerald-950 space-y-3 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-lg font-extrabold text-emerald-950">
                Question-Wise Answer Sheets Submitted &amp; Locked
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-200 text-emerald-900">
                <Lock className="w-3 h-3 inline mr-1" />
                Locked for Faculty Review
              </span>
            </div>
            <p className="text-xs sm:text-sm text-emerald-800 mt-0.5">
              Your high-resolution scanned answers for <strong>{testTitle}</strong> have been saved question-wise. Teachers will inspect each page right alongside the question text.
            </p>
          </div>
        </div>
        {finalMeta && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-emerald-200/80 text-xs">
            <div className="bg-white/80 rounded-xl p-2.5 border border-emerald-200/60">
              <span className="text-emerald-700 font-semibold block text-[10px] uppercase">Mode</span>
              <span className="font-bold text-slate-900">Question-Wise HD Scan</span>
            </div>
            <div className="bg-white/80 rounded-xl p-2.5 border border-emerald-200/60">
              <span className="text-emerald-700 font-semibold block text-[10px] uppercase">Scanned Pages</span>
              <span className="font-bold text-slate-900">{finalMeta.fileCount ?? 1} page(s)</span>
            </div>
            <div className="bg-white/80 rounded-xl p-2.5 border border-emerald-200/60">
              <span className="text-emerald-700 font-semibold block text-[10px] uppercase">Upload Delay</span>
              <span className="font-bold text-slate-900">
                {finalMeta.uploadDelaySeconds !== undefined && finalMeta.uploadDelaySeconds !== null
                  ? `${Math.floor(finalMeta.uploadDelaySeconds / 60)}m ${finalMeta.uploadDelaySeconds % 60}s`
                  : 'On Time'}
              </span>
            </div>
            <div className="bg-white/80 rounded-xl p-2.5 border border-emerald-200/60">
              <span className="text-emerald-700 font-semibold block text-[10px] uppercase">Faculty Score</span>
              <span className="font-bold text-slate-900">
                {finalMeta.teacherScore !== undefined && finalMeta.teacherScore !== null
                  ? `${finalMeta.teacherScore} Marks`
                  : 'Pending Evaluation'}
              </span>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (status === 'EXPIRED' || remainingMs <= 0) {
    return (
      <div className="bg-rose-50 border-2 border-rose-200 rounded-3xl p-6 sm:p-8 text-rose-950 space-y-2 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-rose-600 text-white flex items-center justify-center shrink-0">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-extrabold">Upload Time Limit Expired</h3>
            <p className="text-xs sm:text-sm text-rose-800">
              The post-submission window for uploading your question-wise answer sheets has ended and is now locked. Contact your teacher if you faced an issue.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const isUrgent = remainingMs < 120_000;

  return (
    <div className="bg-white rounded-2xl sm:rounded-3xl border-2 border-indigo-200 shadow-lg overflow-hidden w-full max-w-full min-w-0">
      {/* Header with Live Server Countdown */}
      <div className="bg-gradient-to-r from-indigo-950 via-slate-900 to-indigo-900 text-white p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 min-w-0">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-500/25 border border-indigo-400/30 text-indigo-200">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Question-Wise HD Answer Scanner</span>
          </div>
          <h3 className="text-lg sm:text-xl font-extrabold tracking-tight">
            Scan Answers Question by Question
          </h3>
          <p className="text-xs text-slate-300">
            Pick a question number (1, 2, 3...) below and scan its answer pages. Photos are automatically converted into crisp high-resolution PDF-style scanned copies.
          </p>
        </div>

        <div
          className={`px-4 py-3 rounded-2xl border text-center shrink-0 ${
            isUrgent
              ? 'bg-rose-500/20 border-rose-400 text-rose-100 animate-pulse'
              : 'bg-white/10 border-white/20 text-white'
          }`}
        >
          <span className="text-[10px] font-bold uppercase tracking-wider block opacity-80">
            Time Remaining
          </span>
          <div className="text-2xl font-black font-mono flex items-center justify-center gap-1.5">
            <Clock className="w-5 h-5" />
            <span>{formatCountdown(remainingMs)}</span>
          </div>
        </div>
      </div>

      <div className="p-3.5 sm:p-6 space-y-4 sm:space-y-5 min-w-0">
        {/* Desktop QR Handoff Strip */}
        {allowQrHandoff && (
          <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-xs sm:text-sm font-extrabold text-slate-900">
                  On a Laptop? Scan QR to Use Your Phone Camera
                </h4>
                <p className="text-[11px] sm:text-xs text-slate-600">
                  Opens the exact same 1, 2, 3, 4 question-wise HD scanner directly on your phone camera.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={qrLoading}
              onClick={handleGenerateQr}
              className={`relative overflow-hidden px-4 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-2 transition cursor-pointer shrink-0 disabled:opacity-75 ${
                qrLoading ? 'bg-slate-900 cursor-wait scale-[0.98]' : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              {qrLoading ? (
                <ActionButtonLoadingContent tone="indigo" label="Generating QR..." size="xs" />
              ) : (
                <>
                  <Smartphone className="w-4 h-4" />
                  <span>{showQrPanel ? 'Refresh Phone QR' : 'Use Phone Camera via QR'}</span>
                </>
              )}
            </button>
          </div>
        )}

        {showQrPanel && qrDataUrl && (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center gap-5">
            <img
              src={qrDataUrl}
              alt="Scan with Phone Camera"
              className="w-40 h-40 rounded-xl border border-slate-300 bg-white p-1"
            />
            <div className="space-y-2 text-center sm:text-left">
              <h5 className="text-sm font-extrabold text-slate-900">
                Scan with Your Phone to Capture Question-Wise Sheets
              </h5>
              <p className="text-xs text-slate-600 max-w-md">
                Point your phone camera at this QR code to scan every question&rsquo;s sheet with your mobile camera before the timer ends.
              </p>
              <div className="inline-flex items-center gap-2 text-xs font-bold text-indigo-700 bg-indigo-100 px-3 py-1 rounded-full">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Waiting for phone submission...</span>
              </div>
            </div>
          </div>
        )}

        {/* Question Palette Card (1, 2, 3, 4... just like CBT Test Series) */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-black uppercase tracking-wider text-slate-700">
                Select Question Number
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold">
                {answeredQuestionCount}/{visibleQuestions.length} Qs • {totalCapturedPages} page(s)
              </span>
            </div>

            {hasWrittenQuestions && (
              <div className="inline-flex items-center bg-white border border-slate-200 rounded-xl p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setQuestionScope('WRITTEN')}
                  className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                    questionScope === 'WRITTEN'
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Written Qs
                </button>
                <button
                  type="button"
                  onClick={() => setQuestionScope('ALL')}
                  className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                    questionScope === 'ALL'
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All Qs ({questions.length})
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5 sm:gap-2">
            {visibleQuestions.map((q) => {
              const count = pagesByQuestion[q.questionNumber]?.length || 0;
              const isActive = q.questionNumber === activeQuestionNumber;
              return (
                <button
                  key={q.questionNumber}
                  type="button"
                  onClick={() => setActiveQuestionNumber(q.questionNumber)}
                  className={`relative min-w-[44px] h-10 px-2.5 rounded-xl text-xs font-black transition flex items-center justify-center gap-1 cursor-pointer border ${
                    isActive
                      ? 'bg-indigo-600 text-white border-indigo-700 ring-2 ring-indigo-300 shadow-sm'
                      : count > 0
                      ? 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700'
                      : 'bg-white text-slate-800 border-slate-300 hover:border-indigo-400 hover:bg-indigo-50/40'
                  }`}
                  title={`Question ${q.questionNumber}${count > 0 ? ` (${count} page scanned)` : ''}`}
                >
                  <span>{q.questionNumber}</span>
                  {count > 0 && (
                    <span
                      className={`text-[9px] px-1 py-0.2 rounded-full font-extrabold ${
                        isActive ? 'bg-white text-indigo-700' : 'bg-emerald-900/35 text-white'
                      }`}
                    >
                      {count}p
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Question Prompt Box (Shows Question Text while Scanning) */}
        {activeQuestion && (
          <div className="rounded-2xl border-2 border-indigo-100 bg-white p-3.5 sm:p-4 space-y-2 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-black">
                  Q.{activeQuestion.questionNumber}
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold">
                  {activeQuestion.type}
                </span>
                {activeQuestion.marks > 0 && (
                  <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                    {activeQuestion.marks} Mark{activeQuestion.marks > 1 ? 's' : ''}
                  </span>
                )}
                {activeQuestion.section && (
                  <span className="text-[11px] font-semibold text-slate-500">
                    Section {activeQuestion.section}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={activeIndexInPalette <= 0}
                  onClick={() => {
                    if (activeIndexInPalette > 0) {
                      setActiveQuestionNumber(visibleQuestions[activeIndexInPalette - 1].questionNumber);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  disabled={activeIndexInPalette < 0 || activeIndexInPalette >= visibleQuestions.length - 1}
                  onClick={() => {
                    if (activeIndexInPalette >= 0 && activeIndexInPalette < visibleQuestions.length - 1) {
                      setActiveQuestionNumber(visibleQuestions[activeIndexInPalette + 1].questionNumber);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-xs font-bold text-indigo-800 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="text-xs sm:text-sm text-slate-800 font-medium leading-relaxed max-h-40 overflow-y-auto pr-1">
              <RichContent content={activeQuestion.questionText || `Question ${activeQuestion.questionNumber}`} />
            </div>
          </div>
        )}

        {/* Scan Quality Filter Bar (High-Res Scanned Copy like PDF) */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100/90 border border-slate-200 rounded-2xl p-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>Scan Filter:</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'document', label: 'HD Document Scan (PDF Look)' },
                { id: 'color', label: 'Magic Color Scan' },
                { id: 'original', label: 'Original HD' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScanMode(opt.id)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                  scanMode === opt.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Camera / Photo Scanner Controls for Active Question */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            {!cameraActive ? (
              <button
                type="button"
                onClick={startLiveCamera}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-2 transition cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>Open Live Camera for Q.{activeQuestionNumber}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="px-4 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold cursor-pointer"
              >
                Close Viewfinder
              </button>
            )}

            <label className="px-4 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold flex items-center gap-2 transition cursor-pointer">
              <Camera className="w-4 h-4" />
              <span>
                {processingScan
                  ? 'Enhancing Scan...'
                  : `Scan Photo for Q.${activeQuestionNumber}`}
              </span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                multiple
                disabled={processingScan}
                onChange={handleCameraInputFiles}
                className="hidden"
              />
            </label>
          </div>

          {cameraError && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
              {cameraError}
            </div>
          )}

          {cameraActive && (
            <div className="relative rounded-2xl overflow-hidden bg-black border border-slate-300">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="w-full max-h-[380px] object-contain mx-auto"
              />
              <div className="p-3 bg-slate-900/95 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-200 font-medium">
                  Q.{activeQuestionNumber} scanned: <strong>{activePages.length} page(s)</strong>
                </span>
                <button
                  type="button"
                  disabled={processingScan}
                  onClick={captureFromVideo}
                  className="px-5 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black flex items-center gap-2 shadow-lg cursor-pointer disabled:opacity-60"
                >
                  <Camera className="w-4 h-4" />
                  <span>
                    {processingScan
                      ? 'Scanning...'
                      : `Scan Page ${activePages.length + 1} for Q.${activeQuestionNumber}`}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Scanned Pages Attached to Active Question */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-700">
                Scanned Answer Pages for Q.{activeQuestionNumber} ({activePages.length}):
              </p>
              {activePages.length > 0 && activeIndexInPalette < visibleQuestions.length - 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveQuestionNumber(visibleQuestions[activeIndexInPalette + 1].questionNumber)
                  }
                  className="text-xs font-extrabold text-indigo-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Go to Q.{visibleQuestions[activeIndexInPalette + 1].questionNumber}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {activePages.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 text-center text-xs text-slate-500">
                No scanned sheet attached for <strong>Q.{activeQuestionNumber}</strong> yet. Use the camera above to scan your answer page(s).
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {activePages.map((p, i) => (
                  <div
                    key={p.id}
                    className="relative group rounded-xl border border-slate-200 overflow-hidden bg-slate-50 shadow-2xs"
                  >
                    <button
                      type="button"
                      onClick={() => setZoomedPage(p)}
                      className="w-full block relative cursor-zoom-in"
                      title="Preview High-Res Scan"
                    >
                      <img
                        src={p.dataUrl}
                        alt={`Q.${activeQuestionNumber} Page ${i + 1}`}
                        className="w-full h-40 object-cover bg-white"
                      />
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-900/80 text-white text-[9px] font-bold">
                        {p.scanMode === 'document'
                          ? 'HD SCAN'
                          : p.scanMode === 'color'
                          ? 'COLOR SCAN'
                          : 'ORIGINAL'}
                      </span>
                      <span className="absolute bottom-1.5 right-1.5 p-1 rounded-full bg-slate-900/75 text-white">
                        <ZoomIn className="w-3.5 h-3.5" />
                      </span>
                    </button>
                    <div className="p-1.5 flex items-center justify-between text-[11px] bg-white border-t border-slate-200">
                      <span className="font-bold text-slate-800 truncate">
                        Q.{activeQuestionNumber} P.{i + 1} · {Math.round(p.sizeBytes / 1024)}KB
                      </span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleRotatePage(activeQuestionNumber, p.id)}
                          className="p-1 text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                          title="Rotate 90°"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemovePage(activeQuestionNumber, p.id)}
                          className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          title="Remove Page"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Final Submit Button */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-[11px] text-slate-500">
            Scan all attempted questions first, then lock. Your teacher will review each sheet right next to the question.
          </p>
          <button
            type="button"
            disabled={submitting || processingScan || totalCapturedPages === 0}
            onClick={handleSubmitAndLock}
            className={`relative overflow-hidden w-full sm:w-auto px-4 sm:px-6 py-3 rounded-2xl text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-md transition cursor-pointer shrink-0 ${
              submitting
                ? 'bg-slate-900 cursor-wait scale-[0.98]'
                : 'bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50'
            }`}
          >
            {submitting ? (
              <ActionButtonLoadingContent
                tone="emerald"
                label={uploadProgressText || 'Uploading & Locking...'}
                size="sm"
              />
            ) : (
              <>
                <Upload className="w-4 h-4" />
                <span>
                  Submit &amp; Lock ({totalCapturedPages} Page{totalCapturedPages === 1 ? '' : 's'})
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* High-Res Scanned Page Lightbox Preview */}
      {zoomedPage && (
        <div
          className="fixed inset-0 z-[120] bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setZoomedPage(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-3xl w-full max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs sm:text-sm font-black text-slate-900">
                Q.{zoomedPage.questionNumber} — High-Res Scan Preview ({Math.round(zoomedPage.sizeBytes / 1024)} KB)
              </span>
              <button
                type="button"
                onClick={() => setZoomedPage(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-slate-900 p-3 flex items-center justify-center">
              <img
                src={zoomedPage.dataUrl}
                alt={zoomedPage.fileName}
                className="max-w-full max-h-[75dvh] object-contain bg-white rounded shadow-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
