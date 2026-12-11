import { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import {
  Smartphone,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Lock,
  Upload,
  RefreshCw,
  FileText,
  ShieldCheck,
  ExternalLink,
  FileUp,
} from 'lucide-react';
import {
  createAnswerSheetQrTokenApi,
  fetchAnswerSheetStatusApi,
  uploadAnswerSheetPartApi,
  finalizeAnswerSheetApi,
} from '../utils/api';
import type { AnswerSheetQuestionRef, AnswerSheetSubmissionSummary } from '../types';
import { ActionButtonLoadingContent } from './ActionWaveLoader';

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

const RAW_CHUNK_SIZE = 1.4 * 1024 * 1024; // ~1.4MB raw -> ~1.9MB base64 (safely below Vercel 4.5MB payload cap)
const MAX_PDF_BYTES = 24 * 1024 * 1024; // 24 MB cap

function formatCountdown(ms: number): string {
  if (ms <= 0) return '00:00';
  const totalSec = Math.ceil(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

export default function AnswerSheetUploader({
  submissionId,
  testTitle,
  initialDeadlineAt,
  initialServerNow,
  initialStatus = 'PENDING',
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

  // Single Main PDF selection & preview URL
  const [selectedPdf, setSelectedPdf] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // QR Code Handoff state
  const [showQrPanel, setShowQrPanel] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrLoading, setQrLoading] = useState(false);

  // Submission progress
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [finalMeta, setFinalMeta] = useState<AnswerSheetSubmissionSummary | null>(null);

  // Clean up object URL when selected PDF changes or unmounts
  useEffect(() => {
    if (!selectedPdf) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedPdf);
    setPreviewUrl(url);
    return () => {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    };
  }, [selectedPdf]);

  // Countdown tick synced with server clock
  useEffect(() => {
    if (status !== 'PENDING') return;
    const interval = setInterval(() => {
      const serverNow = Date.now() + clockOffsetMs;
      const rem = Math.max(0, deadlineAtMs - serverNow);
      setRemainingMs(rem);
      if (rem <= 0) {
        setStatus('EXPIRED');
      }
    }, 500);
    return () => clearInterval(interval);
  }, [status, deadlineAtMs, clockOffsetMs]);

  const onFinalizedRef = useRef(onFinalized);
  onFinalizedRef.current = onFinalized;
  const finalizedNotifiedRef = useRef(false);

  // Sync status from server on mount & while QR handoff is open
  useEffect(() => {
    let active = true;
    const syncStatus = async () => {
      try {
        const res = await fetchAnswerSheetStatusApi(submissionId, handoffToken);
        if (!active) return;
        const s = res.submission;
        if (s) {
          setStatus(s.status);
          setDeadlineAtMs(new Date(s.uploadDeadlineAt).getTime());
          setClockOffsetMs(new Date(res.serverNow).getTime() - Date.now());
          if (s.status === 'FINALIZED') {
            setFinalMeta(s);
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
  }, [submissionId, handoffToken, showQrPanel, status]);

  const handleSelectPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('Please select a valid PDF (.pdf) file.');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setErrorMsg('PDF size must be 24 MB or less. Try compressing or lowering scan DPI slightly.');
      e.target.value = '';
      return;
    }
    try {
      const headerSlice = await file.slice(0, 5).text();
      if (!headerSlice.startsWith('%PDF-')) {
        setErrorMsg('This file does not appear to be a valid PDF document.');
        e.target.value = '';
        return;
      }
    } catch {
      // ignore if slice fails on older browsers
    }

    setSelectedPdf(file);
    e.target.value = '';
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
    if (!selectedPdf) {
      setErrorMsg('Please choose your main answer sheet PDF file before submitting.');
      return;
    }

    try {
      setSubmitting(true);
      const buffer = await selectedPdf.arrayBuffer();
      const totalChunks = Math.max(1, Math.ceil(buffer.byteLength / RAW_CHUNK_SIZE));
      for (let c = 0; c < totalChunks; c++) {
        setUploadProgressText(
          totalChunks > 1
            ? `Uploading PDF part ${c + 1} of ${totalChunks}...`
            : 'Uploading Answer Sheet PDF...'
        );
        const start = c * RAW_CHUNK_SIZE;
        const end = Math.min(buffer.byteLength, start + RAW_CHUNK_SIZE);
        const sliceB64 = arrayBufferToBase64(buffer.slice(start, end));
        await uploadAnswerSheetPartApi(
          submissionId,
          {
            fileKey: 'pdf_main',
            fileName: selectedPdf.name || 'answer_sheet.pdf',
            mimeType: 'application/pdf',
            pageOrder: 0,
            chunkIndex: c,
            totalChunks,
            chunkBase64: sliceB64,
            captureMethod: 'PDF_UPLOAD',
          },
          handoffToken
        );
      }

      setUploadProgressText('Verifying & locking PDF submission...');
      const res = await finalizeAnswerSheetApi(submissionId, 'PDF_UPLOAD', handoffToken);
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
      <div className="bg-emerald-50 border-2 border-emerald-200 rounded-3xl p-5 sm:p-7 text-emerald-950 space-y-3 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base sm:text-lg font-extrabold text-emerald-950">
                Main Answer Sheet PDF Submitted &amp; Locked
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-200 text-emerald-900">
                <Lock className="w-3 h-3 inline mr-1" />
                Locked for Faculty Review
              </span>
            </div>
            <p className="text-xs sm:text-sm text-emerald-800 mt-0.5">
              Your answer sheet PDF for <strong>{testTitle}</strong> has been securely recorded. Only Teachers &amp; Admins can inspect and evaluate submitted sheets.
            </p>
          </div>
        </div>
        {finalMeta && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-emerald-200/80 text-xs">
            <div className="bg-white/80 rounded-xl p-2.5 border border-emerald-200/60">
              <span className="text-emerald-700 font-semibold block text-[10px] uppercase">Mode</span>
              <span className="font-bold text-slate-900">Main PDF Upload</span>
            </div>
            <div className="bg-white/80 rounded-xl p-2.5 border border-emerald-200/60">
              <span className="text-emerald-700 font-semibold block text-[10px] uppercase">Files</span>
              <span className="font-bold text-slate-900">
                {finalMeta.fileCount || finalMeta.files?.length || 1} PDF
              </span>
            </div>
            <div className="bg-white/80 rounded-xl p-2.5 border border-emerald-200/60">
              <span className="text-emerald-700 font-semibold block text-[10px] uppercase">Submitted In</span>
              <span className="font-bold text-slate-900">
                {finalMeta.uploadDelaySeconds !== null && finalMeta.uploadDelaySeconds !== undefined
                  ? `${Math.floor(finalMeta.uploadDelaySeconds / 60)}m ${finalMeta.uploadDelaySeconds % 60}s`
                  : 'Recorded'}
              </span>
            </div>
            <div className="bg-white/80 rounded-xl p-2.5 border border-emerald-200/60">
              <span className="text-emerald-700 font-semibold block text-[10px] uppercase">Teacher Marks</span>
              <span className="font-bold text-slate-900">
                {finalMeta.teacherScore !== null && finalMeta.teacherScore !== undefined
                  ? `${finalMeta.teacherScore} Marks`
                  : 'Pending Evaluation'}
              </span>
            </div>
          </div>
        )}
        {finalMeta?.teacherRemarks && (
          <div className="bg-white/90 rounded-xl p-3 border border-emerald-200 text-xs text-slate-800">
            <strong className="text-emerald-900">Faculty Remarks:</strong> {finalMeta.teacherRemarks}
          </div>
        )}
      </div>
    );
  }

  if (status === 'EXPIRED' || remainingMs <= 0) {
    return (
      <div className="bg-rose-50 border-2 border-rose-200 rounded-3xl p-5 sm:p-7 text-rose-950 space-y-2 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-rose-600 text-white flex items-center justify-center shrink-0">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-extrabold">Answer Sheet Upload Window Closed</h3>
            <p className="text-xs sm:text-sm text-rose-800">
              The post-test upload deadline expired before a finalized PDF was locked. Only your auto-graded CBT score is saved. Contact your teacher for any valid extension.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const isUrgent = remainingMs < 2 * 60 * 1000;

  return (
    <div className="bg-white border-2 border-indigo-200 rounded-2xl sm:rounded-3xl shadow-md overflow-hidden w-full max-w-full min-w-0">
      {/* Header + Server-Synced Countdown */}
      <div className="bg-gradient-to-r from-indigo-950 via-slate-900 to-indigo-900 text-white p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 min-w-0">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-500/25 border border-indigo-400/30 text-indigo-200">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Official Answer Sheet Upload</span>
          </div>
          <h3 className="text-lg sm:text-xl font-extrabold tracking-tight">
            Upload Your Main Answer Sheet PDF
          </h3>
          <p className="text-xs text-slate-300">
            Scan all written answer pages into <strong>one single PDF</strong> and upload it before the countdown ends.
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
          <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-3.5 sm:p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 sm:gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-xs sm:text-sm font-extrabold text-slate-900">
                  On a Laptop? Scan QR to Upload PDF from Your Phone
                </h4>
                <p className="text-[11px] sm:text-xs text-slate-600">
                  Opens this exact submission on your phone so you can directly pick and upload your scanned PDF.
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
                  <span>{showQrPanel ? 'Refresh Phone QR' : 'Upload from Phone via QR'}</span>
                </>
              )}
            </button>
          </div>
        )}

        {showQrPanel && qrDataUrl && (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center gap-5">
            <img
              src={qrDataUrl}
              alt="Scan with Phone to Upload PDF"
              className="w-40 h-40 rounded-xl border border-slate-300 bg-white p-1"
            />
            <div className="space-y-2 text-center sm:text-left">
              <h5 className="text-sm font-extrabold text-slate-900">
                Scan QR with Phone Camera to Upload Your Main PDF
              </h5>
              <p className="text-xs text-slate-600 max-w-md">
                Open the link on your phone and upload your single combined answer sheet PDF before the timer expires.
              </p>
              <div className="inline-flex items-center gap-2 text-xs font-bold text-indigo-700 bg-indigo-100 px-3 py-1 rounded-full">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Waiting for phone PDF upload...</span>
              </div>
            </div>
          </div>
        )}

        {/* Single Main PDF Upload Dropzone */}
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          onChange={handleSelectPdf}
          className="hidden"
        />

        <div
          onClick={() => !submitting && fileInputRef.current?.click()}
          className="rounded-2xl border-2 border-dashed border-indigo-300 hover:border-indigo-500 bg-indigo-50/35 hover:bg-indigo-50/60 p-6 sm:p-8 text-center space-y-3 cursor-pointer transition"
        >
          <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
            <FileUp className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-sm sm:text-base font-black text-slate-900">
              {selectedPdf ? 'Change Selected PDF File' : 'Select Main Answer Sheet PDF'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Combine all your written answer pages into <strong>1 single PDF</strong> (max 24 MB) and select it here.
            </p>
          </div>
          <span className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-indigo-700 text-white text-xs font-bold transition shadow-xs">
            <FileText className="w-4 h-4" />
            <span>{selectedPdf ? 'Choose Different PDF (.pdf)' : 'Choose PDF File (.pdf)'}</span>
          </span>
        </div>

        {/* Selected PDF Preview Strip */}
        {selectedPdf && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-extrabold text-emerald-950 truncate">
                  {selectedPdf.name}
                </p>
                <p className="text-[11px] font-semibold text-emerald-700">
                  {formatFileSize(selectedPdf.size)} · Ready to upload &amp; lock
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {previewUrl && (
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-emerald-200 hover:bg-emerald-100/60 text-emerald-900 text-xs font-bold transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Preview PDF</span>
                </a>
              )}
              <button
                type="button"
                disabled={submitting}
                onClick={() => setSelectedPdf(null)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-bold transition cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Final Submit Button */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-[11px] text-slate-500">
            Your PDF is uploaded cleanly in chunks so even mobile data stays reliable. Once locked, your teacher will evaluate it right alongside the question paper.
          </p>
          <button
            type="button"
            disabled={submitting || !selectedPdf}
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
                label={uploadProgressText || 'Uploading & Locking PDF...'}
                size="sm"
              />
            ) : (
              <>
                <Upload className="w-4 h-4" />
                <span>Upload &amp; Lock Main Answer PDF</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
