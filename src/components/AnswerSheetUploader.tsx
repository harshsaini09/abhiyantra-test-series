import { useState, useEffect, useRef, useCallback } from 'react';
import QRCode from 'qrcode';
import {
  Camera,
  FileUp,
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
} from 'lucide-react';
import {
  createAnswerSheetQrTokenApi,
  fetchAnswerSheetStatusApi,
  uploadAnswerSheetPartApi,
  finalizeAnswerSheetApi,
} from '../utils/api';
import type { AnswerSheetSubmissionSummary } from '../types';
import { ActionButtonLoadingContent } from './ActionWaveLoader';

interface CapturedPage {
  id: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  sizeBytes: number;
}

interface AnswerSheetUploaderProps {
  submissionId: string;
  testTitle: string;
  initialDeadlineAt: string;
  initialServerNow?: string;
  initialStatus?: string;
  handoffToken?: string;
  allowQrHandoff?: boolean;
  onFinalized?: (submission: AnswerSheetSubmissionSummary) => void;
}

const RAW_CHUNK_SIZE = 1.4 * 1024 * 1024; // ~1.4MB raw -> ~1.9MB base64 (safely below Vercel 4.5MB body cap)

function formatCountdown(ms: number): string {
  if (ms <= 0) return '00:00';
  const totalSec = Math.ceil(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

async function compressImageFileToJpeg(file: File): Promise<CapturedPage> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = bitmapUrl;
    });
    const maxDim = 1800;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas not supported');
    ctx.drawImage(img, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    const base64Len = dataUrl.split(',')[1]?.length || 0;
    return {
      id: `page_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      fileName: file.name.replace(/\.[^.]+$/, '') + '.jpg',
      mimeType: 'image/jpeg',
      dataUrl,
      sizeBytes: Math.round((base64Len * 3) / 4),
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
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

  const [modeTab, setModeTab] = useState<'camera' | 'pdf'>('camera');
  const [capturedPages, setCapturedPages] = useState<CapturedPage[]>([]);
  const [selectedPdf, setSelectedPdf] = useState<File | null>(null);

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

    const poll =
      showQrPanel && status === 'PENDING' ? setInterval(syncStatus, 4000) : null;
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
      setCameraError('Live browser camera is unavailable on this browser. Use "Take Photo with Phone Camera" below.');
      return;
    }
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
    } catch (err: any) {
      setCameraError(
        err?.name === 'NotAllowedError'
          ? 'Camera permission denied. Please allow camera access or use the direct Phone Camera Shutter button below.'
          : 'Could not open rear camera stream. Use the direct Phone Camera Shutter button below.'
      );
    }
  };

  const captureFromVideo = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const maxDim = 1800;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const w = Math.max(1, Math.round(video.videoWidth * scale));
    const h = Math.max(1, Math.round(video.videoHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const base64Len = dataUrl.split(',')[1]?.length || 0;
    setCapturedPages((prev) => {
      if (prev.length >= 25) return prev;
      return [
        ...prev,
        {
          id: `cam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          fileName: `answer_page_${Date.now().toString(36)}_${prev.length + 1}.jpg`,
          mimeType: 'image/jpeg',
          dataUrl,
          sizeBytes: Math.round((base64Len * 3) / 4),
        },
      ];
    });
  };

  const handleCameraInputFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    try {
      const processed: CapturedPage[] = [];
      for (let i = 0; i < files.length && i < 25; i++) {
        processed.push(await compressImageFileToJpeg(files[i]));
      }
      setCapturedPages((prev) => [...prev, ...processed].slice(0, 25));
    } catch {
      setErrorMsg('Failed to process selected image. Please try another photo.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSelectPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('Please select a valid PDF (.pdf) file.');
      return;
    }
    if (file.size > 24 * 1024 * 1024) {
      setErrorMsg('PDF size must be 24 MB or less. Try lowering scan resolution slightly.');
      return;
    }
    // Check PDF magic header %PDF-
    try {
      const headerSlice = await file.slice(0, 5).text();
      if (!headerSlice.startsWith('%PDF-')) {
        setErrorMsg('This file is not a valid PDF document.');
        return;
      }
    } catch {
      // ignore if slice fails
    }
    setSelectedPdf(file);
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
    if (modeTab === 'camera' && capturedPages.length === 0) {
      setErrorMsg('Please capture at least 1 answer sheet page before submitting.');
      return;
    }
    if (modeTab === 'pdf' && !selectedPdf) {
      setErrorMsg('Please choose a PDF answer sheet file first.');
      return;
    }

    try {
      setSubmitting(true);
      if (modeTab === 'camera') {
        for (let idx = 0; idx < capturedPages.length; idx++) {
          const p = capturedPages[idx];
          setUploadProgressText(`Uploading page ${idx + 1} of ${capturedPages.length}...`);
          await uploadAnswerSheetPartApi(
            submissionId,
            {
              fileKey: `page_${idx + 1}`,
              fileName: `page_${idx + 1}.jpg`,
              mimeType: 'image/jpeg',
              pageOrder: idx,
              chunkIndex: 0,
              totalChunks: 1,
              chunkBase64: p.dataUrl,
              captureMethod: 'LIVE_CAMERA',
            },
            handoffToken
          );
        }
      } else if (selectedPdf) {
        const buffer = await selectedPdf.arrayBuffer();
        const totalChunks = Math.max(1, Math.ceil(buffer.byteLength / RAW_CHUNK_SIZE));
        for (let c = 0; c < totalChunks; c++) {
          setUploadProgressText(`Uploading PDF part ${c + 1} of ${totalChunks}...`);
          const start = c * RAW_CHUNK_SIZE;
          const end = Math.min(buffer.byteLength, start + RAW_CHUNK_SIZE);
          const sliceB64 = arrayBufferToBase64(buffer.slice(start, end));
          await uploadAnswerSheetPartApi(
            submissionId,
            {
              fileKey: 'pdf_main',
              fileName: selectedPdf.name,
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
      }

      setUploadProgressText('Verifying & locking submission...');
      const res = await finalizeAnswerSheetApi(
        submissionId,
        modeTab === 'camera' ? 'LIVE_CAMERA' : 'PDF_UPLOAD',
        handoffToken
      );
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
              <h3 className="text-lg font-extrabold text-emerald-950">Answer Sheet Submitted &amp; Locked</h3>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-200 text-emerald-900">
                <Lock className="w-3 h-3 inline mr-1" />
                Locked for Faculty Review
              </span>
            </div>
            <p className="text-xs sm:text-sm text-emerald-800 mt-0.5">
              Your written answer sheet for <strong>{testTitle}</strong> has been securely recorded. Only Teachers &amp; Admins can inspect and grade submitted sheets.
            </p>
          </div>
        </div>
        {finalMeta && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-emerald-200/80 text-xs">
            <div className="bg-white/80 rounded-xl p-2.5 border border-emerald-200/60">
              <span className="text-emerald-700 font-semibold block text-[10px] uppercase">Mode</span>
              <span className="font-bold text-slate-900">
                {finalMeta.captureMethod === 'PDF_UPLOAD' ? 'PDF Upload' : 'Live Camera'}
              </span>
            </div>
            <div className="bg-white/80 rounded-xl p-2.5 border border-emerald-200/60">
              <span className="text-emerald-700 font-semibold block text-[10px] uppercase">Files</span>
              <span className="font-bold text-slate-900">{finalMeta.fileCount ?? 1} file(s)</span>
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
              The post-submission window for uploading your written answer sheet has ended and is now locked to prevent late submissions. Contact your teacher if you faced an emergency.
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
            <span>Timed Answer Sheet Upload</span>
          </div>
          <h3 className="text-lg sm:text-xl font-extrabold tracking-tight">
            Submit Your Written Answer Sheet
          </h3>
          <p className="text-xs text-slate-300">
            Capture live photos page-by-page or upload a PDF created by your phone camera before the timer runs out.
          </p>
        </div>

        <div
          className={`px-4 py-3 rounded-2xl border text-center shrink-0 ${
            isUrgent
              ? 'bg-rose-500/20 border-rose-400 text-rose-100 animate-pulse'
              : 'bg-white/10 border-white/20 text-white'
          }`}
        >
          <span className="text-[10px] font-bold uppercase tracking-wider block opacity-80">Time Remaining</span>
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
                  On a Laptop? Scan QR with Your Phone Camera
                </h4>
                <p className="text-[11px] sm:text-xs text-slate-600">
                  Open this timed upload window directly on your phone so you can click live photos or pick your phone PDF.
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
            <img src={qrDataUrl} alt="Scan with Phone Camera" className="w-40 h-40 rounded-xl border border-slate-300 bg-white p-1" />
            <div className="space-y-2 text-center sm:text-left">
              <h5 className="text-sm font-extrabold text-slate-900">Scan with Your Phone to Upload</h5>
              <p className="text-xs text-slate-600 max-w-md">
                Point your phone camera at this QR code. It links securely to this exact submission and automatically expires when the 10-minute timer ends. This screen will auto-update once your phone completes submission.
              </p>
              <div className="inline-flex items-center gap-2 text-xs font-bold text-indigo-700 bg-indigo-100 px-3 py-1 rounded-full">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Waiting for phone upload...</span>
              </div>
            </div>
          </div>
        )}

        {/* Mode Switch Tabs */}
        <div className="grid grid-cols-2 gap-1.5 sm:gap-2 bg-slate-100 p-1.5 rounded-2xl">
          <button
            type="button"
            onClick={() => setModeTab('camera')}
            className={`py-2 px-2 sm:py-2.5 sm:px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 transition cursor-pointer min-w-0 ${
              modeTab === 'camera'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Camera className="w-4 h-4 shrink-0" />
            <span className="truncate">Live Camera Photos</span>
          </button>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              setModeTab('pdf');
            }}
            className={`py-2 px-2 sm:py-2.5 sm:px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 transition cursor-pointer min-w-0 ${
              modeTab === 'pdf'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileUp className="w-4 h-4 shrink-0" />
            <span className="truncate">Upload Phone PDF</span>
          </button>
        </div>

        {/* Mode 1: Live Camera Capture */}
        {modeTab === 'camera' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              {!cameraActive ? (
                <button
                  type="button"
                  onClick={startLiveCamera}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-2 transition cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>Open Live Camera Viewfinder</span>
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
                <span>Take Photo with Phone Camera</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  multiple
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
                <div className="p-3 bg-slate-900/90 flex items-center justify-between">
                  <span className="text-xs text-slate-200 font-medium">
                    Pages captured: <strong>{capturedPages.length}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={captureFromVideo}
                    className="px-5 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black flex items-center gap-2 shadow-lg cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Capture Page {capturedPages.length + 1}</span>
                  </button>
                </div>
              </div>
            )}

            {capturedPages.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-700">
                  Captured Answer Sheet Pages ({capturedPages.length}/25):
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {capturedPages.map((p, i) => (
                    <div key={p.id} className="relative group rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
                      <img src={p.dataUrl} alt={`Page ${i + 1}`} className="w-full h-36 object-cover" />
                      <div className="p-1.5 flex items-center justify-between text-[11px] bg-white border-t border-slate-200">
                        <span className="font-bold text-slate-800">Page {i + 1}</span>
                        <button
                          type="button"
                          onClick={() => setCapturedPages((prev) => prev.filter((item) => item.id !== p.id))}
                          className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          title="Remove Page"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Mode 2: PDF Upload */}
        {modeTab === 'pdf' && (
          <div className="space-y-3">
            <label className="block border-2 border-dashed border-slate-300 hover:border-indigo-400 rounded-2xl p-6 text-center bg-slate-50/70 hover:bg-indigo-50/30 transition cursor-pointer">
              <FileText className="w-10 h-10 text-indigo-600 mx-auto mb-2" />
              <p className="text-xs sm:text-sm font-bold text-slate-800">
                {selectedPdf ? selectedPdf.name : 'Select PDF Created from Phone Camera Photos'}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                {selectedPdf
                  ? `${(selectedPdf.size / (1024 * 1024)).toFixed(2)} MB • Ready to upload`
                  : 'PDF files up to 24 MB (.pdf)'}
              </p>
              <input
                type="file"
                accept="application/pdf,.pdf"
                onChange={handleSelectPdf}
                className="hidden"
              />
            </label>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Final Submit Button */}
        <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-[11px] text-slate-500">
            Once submitted, your answer sheet is permanently locked and visible only to Teachers &amp; Admins.
          </p>
          <button
            type="button"
            disabled={submitting || (modeTab === 'camera' ? capturedPages.length === 0 : !selectedPdf)}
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
                <span>Submit & Lock Answer Sheet</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
