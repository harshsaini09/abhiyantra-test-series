import { useState, useEffect, useRef } from 'react';
import {
  Camera,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Lock,
  Upload,
  FileText,
  ShieldCheck,
  ExternalLink,
  Crop,
  ImagePlus,
  Sparkles,
} from 'lucide-react';
import {
  fetchAnswerSheetStatusApi,
  uploadAnswerSheetPartApi,
  finalizeAnswerSheetApi,
} from '../utils/api';
import {
  buildPdfFromJpegPages,
  cropAndScanDataUrl,
  fileToPreviewDataUrl,
  type ScanFilterMode,
} from '../utils/documentScanner';
import type { AnswerSheetQuestionRef, AnswerSheetSubmissionSummary } from '../types';
import { ActionButtonLoadingContent } from './ActionWaveLoader';
import PageCropFilterModal from './PageCropFilterModal';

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

interface ScannedPageItem {
  id: string;
  rawDataUrl: string;
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  scanMode: ScanFilterMode;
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

  // Scanned Camera Pages (with Crop + Magic Color) OR Direct PDF selection
  const [scannedPages, setScannedPages] = useState<ScannedPageItem[]>([]);
  const [selectedPdf, setSelectedPdf] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);

  // Crop & Filter Modal state
  const [cropDraft, setCropDraft] = useState<{
    rawDataUrl: string;
    editingId?: string;
    initialFilter: ScanFilterMode;
  } | null>(null);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  // Sync status from server on mount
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
        // ignore transient errors
      }
    };
    syncStatus();
    return () => {
      active = false;
    };
  }, [submissionId, handoffToken]);

  const handlePhotoFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setErrorMsg(null);
    setSelectedPdf(null);

    try {
      setProcessingPhoto(true);
      if (files.length === 1) {
        const preview = await fileToPreviewDataUrl(files[0], 1400);
        setCropDraft({
          rawDataUrl: preview.dataUrl,
          initialFilter: 'color',
        });
      } else {
        const added: ScannedPageItem[] = [];
        for (let idx = 0; idx < files.length; idx++) {
          const f = files[idx];
          const preview = await fileToPreviewDataUrl(f, 1500);
          const scanned = await cropAndScanDataUrl(preview.dataUrl, { x: 0, y: 0, w: 1, h: 1 }, 'color');
          added.push({
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            rawDataUrl: preview.dataUrl,
            dataUrl: scanned.dataUrl,
            width: scanned.width,
            height: scanned.height,
            sizeBytes: scanned.sizeBytes,
            scanMode: scanned.scanMode,
          });
          if (idx < files.length - 1) {
            await new Promise((resolve) => setTimeout(resolve, 30));
          }
        }
        setScannedPages((prev) => [...prev, ...added]);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not process the captured photo.');
    } finally {
      setProcessingPhoto(false);
    }
  };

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
      const tailStart = Math.max(0, file.size - 8192);
      const tailSlice = await file.slice(tailStart, file.size).text();
      if (!tailSlice.includes('%%EOF')) {
        setErrorMsg('This PDF file appears incomplete or corrupted (missing PDF end marker). Please re-export the PDF or use the Camera Scanner.');
        e.target.value = '';
        return;
      }
    } catch {
      // ignore if slice fails on older browsers
    }

    setScannedPages([]);
    setSelectedPdf(file);
    e.target.value = '';
  };

  const handleSubmitAndLock = async () => {
    setErrorMsg(null);
    let pdfToUpload: File | null = selectedPdf;

    if (!pdfToUpload && scannedPages.length === 0) {
      setErrorMsg('Please scan pages with your camera or choose a PDF file before submitting.');
      return;
    }

    try {
      setSubmitting(true);
      if (!pdfToUpload && scannedPages.length > 0) {
        setUploadProgressText(`Building ${scannedPages.length}-page Answer Sheet PDF...`);
        pdfToUpload = buildPdfFromJpegPages(scannedPages, 'answer_sheet_scanned.pdf');
        if (pdfToUpload.size > MAX_PDF_BYTES) {
          throw new Error('Combined PDF exceeds 24 MB. Please remove extra pages or crop tightly.');
        }
      }

      if (!pdfToUpload) return;

      const captureMethod = scannedPages.length > 0 ? 'LIVE_CAMERA' : 'PDF_UPLOAD';
      const totalBytes = pdfToUpload.size;
      const pdfFileName = pdfToUpload.name || 'answer_sheet.pdf';
      const totalChunks = Math.max(1, Math.ceil(totalBytes / RAW_CHUNK_SIZE));
      for (let c = 0; c < totalChunks; c++) {
        setUploadProgressText(
          totalChunks > 1
            ? `Uploading PDF part ${c + 1} of ${totalChunks}...`
            : 'Uploading Answer Sheet PDF...'
        );
        const start = c * RAW_CHUNK_SIZE;
        const end = Math.min(totalBytes, start + RAW_CHUNK_SIZE);
        // Stream only the active 1.4 MB slice instead of buffering the entire PDF in mobile RAM
        const sliceBuffer = await pdfToUpload.slice(start, end).arrayBuffer();
        const sliceB64 = arrayBufferToBase64(sliceBuffer);
        await uploadAnswerSheetPartApi(
          submissionId,
          {
            fileKey: 'pdf_main',
            fileName: pdfFileName,
            mimeType: 'application/pdf',
            pageOrder: 0,
            chunkIndex: c,
            totalChunks,
            chunkBase64: sliceB64,
            captureMethod,
          },
          handoffToken
        );
      }

      pdfToUpload = null;
      setUploadProgressText('Verifying & locking PDF submission...');
      const res = await finalizeAnswerSheetApi(submissionId, captureMethod, handoffToken);
      setScannedPages([]);
      setSelectedPdf(null);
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
              <span className="font-bold text-slate-900">
                {finalMeta.captureMethod === 'LIVE_CAMERA' ? 'Camera Scan PDF' : 'Main PDF Upload'}
              </span>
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
  const totalScannedSize = scannedPages.reduce((acc, p) => acc + p.sizeBytes, 0);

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
            Scan with Camera or Upload PDF
          </h3>
          <p className="text-xs text-slate-300">
            Capture pages directly with your phone camera (with <strong>Crop &amp; Magic Color</strong>) or upload a single PDF before the timer ends.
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
        {/* Hidden Inputs: Native Camera, Gallery Photos, and PDF Picker */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handlePhotoFilesSelected}
          className="hidden"
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handlePhotoFilesSelected}
          className="hidden"
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          onChange={handleSelectPdf}
          className="hidden"
        />

        {/* Primary Capture & Upload Controls */}
        <div className="rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50/35 p-5 sm:p-6 text-center space-y-3.5">
          <div className="space-y-1">
            <p className="text-sm sm:text-base font-black text-slate-900">
              Capture Answer Pages with Phone Camera
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Snap each written page using your phone camera, crop edges, and apply <strong>Magic Color</strong> for a crisp PDF scan.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              disabled={submitting || processingPhoto}
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-black shadow-md shadow-indigo-600/20 transition cursor-pointer disabled:opacity-60"
            >
              <Camera className="w-4 h-4" />
              <span>{scannedPages.length > 0 ? 'Scan Next Page (Camera)' : 'Open Phone Camera'}</span>
            </button>

            <button
              type="button"
              disabled={submitting || processingPhoto}
              onClick={() => galleryInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold transition cursor-pointer disabled:opacity-60"
            >
              <ImagePlus className="w-4 h-4 text-indigo-600" />
              <span>Add Photo from Gallery</span>
            </button>

            <button
              type="button"
              disabled={submitting || processingPhoto}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer disabled:opacity-60"
            >
              <FileText className="w-4 h-4" />
              <span>{selectedPdf ? 'Change PDF (.pdf)' : 'Choose PDF (.pdf)'}</span>
            </button>
          </div>

          {processingPhoto && (
            <p className="text-xs font-bold text-indigo-700 animate-pulse">
              Preparing image for crop &amp; Magic Color...
            </p>
          )}
        </div>

        {/* Scanned Camera Pages Grid */}
        {scannedPages.length > 0 && (
          <div className="space-y-3 rounded-2xl bg-slate-50 border border-slate-200 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs sm:text-sm font-extrabold text-slate-900">
                  Scanned Pages ({scannedPages.length})
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                  {formatFileSize(totalScannedSize)} · Auto-combines into 1 PDF
                </span>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setScannedPages([])}
                className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer disabled:opacity-50"
              >
                Clear All Pages
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {scannedPages.map((page, idx) => (
                <div
                  key={page.id}
                  className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col shadow-2xs"
                >
                  <div className="relative aspect-[3/4] bg-slate-100 overflow-hidden">
                    <img
                      src={page.dataUrl}
                      alt={`Page ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md bg-slate-900/80 text-white text-[10px] font-black">
                      Page {idx + 1}
                    </span>
                    <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-600/90 text-white text-[9px] font-bold">
                      {page.scanMode === 'color' && <Sparkles className="w-2.5 h-2.5" />}
                      {page.scanMode === 'color' ? 'Magic Color' : 'Original'}
                    </span>
                  </div>

                  <div className="p-2 flex items-center justify-between gap-1 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() =>
                        setCropDraft({
                          rawDataUrl: page.rawDataUrl,
                          editingId: page.id,
                          initialFilter: page.scanMode,
                        })
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1 py-1 px-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-[10px] font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      <Crop className="w-3 h-3" />
                      <span>Crop / Filter</span>
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() =>
                        setScannedPages((prev) => prev.filter((p) => p.id !== page.id))
                      }
                      className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer disabled:opacity-50"
                      title="Remove page"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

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
            Scanned pages automatically combine into 1 clean PDF and upload in chunks so even mobile data stays reliable.
          </p>
          <button
            type="button"
            disabled={submitting || (!selectedPdf && scannedPages.length === 0)}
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
                <span>
                  {scannedPages.length > 0
                    ? `Create PDF (${scannedPages.length} Page${scannedPages.length > 1 ? 's' : ''}) & Submit`
                    : 'Upload & Lock Main Answer PDF'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Crop & Magic Color Modal */}
      <PageCropFilterModal
        isOpen={Boolean(cropDraft)}
        rawDataUrl={cropDraft?.rawDataUrl || null}
        initialFilter={cropDraft?.initialFilter || 'color'}
        pageLabel={
          cropDraft?.editingId
            ? `Edit Page ${scannedPages.findIndex((p) => p.id === cropDraft.editingId) + 1}`
            : `Scan Page ${scannedPages.length + 1}`
        }
        onCancel={() => setCropDraft(null)}
        onConfirm={(output, rawUsed) => {
          if (cropDraft?.editingId) {
            setScannedPages((prev) =>
              prev.map((p) =>
                p.id === cropDraft.editingId
                  ? {
                      ...p,
                      rawDataUrl: rawUsed,
                      dataUrl: output.dataUrl,
                      width: output.width,
                      height: output.height,
                      sizeBytes: output.sizeBytes,
                      scanMode: output.scanMode,
                    }
                  : p
              )
            );
          } else {
            setScannedPages((prev) => [
              ...prev,
              {
                id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
                rawDataUrl: rawUsed,
                dataUrl: output.dataUrl,
                width: output.width,
                height: output.height,
                sizeBytes: output.sizeBytes,
                scanMode: output.scanMode,
              },
            ]);
          }
          setCropDraft(null);
        }}
      />
    </div>
  );
}
