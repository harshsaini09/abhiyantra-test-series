import { useEffect, useState } from 'react';
import { Award, Download, FileCheck2, Loader2, MessageSquare, X, ZoomIn, ZoomOut } from 'lucide-react';
import { fetchCheckedAnswerSheetBlobUrlApi } from '../utils/api';
import type { CheckedAnswerSheetMeta } from '../types';
import PdfCanvasViewer from './PdfCanvasViewer';

interface CheckedSheetViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  submissionId: string | null;
  testTitle: string;
  checkedFile?: CheckedAnswerSheetMeta | null;
  teacherScore?: number | null;
  maxMarks?: number | null;
  teacherRemarks?: string | null;
}

export default function CheckedSheetViewerModal({
  isOpen,
  onClose,
  submissionId,
  testTitle,
  checkedFile,
  teacherScore,
  maxMarks,
  teacherRemarks,
}: CheckedSheetViewerModalProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('application/pdf');
  const [pageCount, setPageCount] = useState<number>(0);
  const [zoomPercent, setZoomPercent] = useState<number>(100);

  useEffect(() => {
    if (!isOpen || !submissionId) return;
    let active = true;
    let createdUrl: string | null = null;
    setLoading(true);
    setErrorMsg(null);
    setBlobUrl(null);
    setPageCount(0);
    setZoomPercent(100);

    fetchCheckedAnswerSheetBlobUrlApi(submissionId)
      .then((res) => {
        if (!active) {
          URL.revokeObjectURL(res.blobUrl);
          return;
        }
        createdUrl = res.blobUrl;
        setBlobUrl(res.blobUrl);
        setMimeType(res.mimeType || checkedFile?.mimeType || 'application/pdf');
      })
      .catch((err: any) => {
        if (active) setErrorMsg(err?.message || 'Could not load checked answer sheet.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) {
        try {
          URL.revokeObjectURL(createdUrl);
        } catch {}
      }
    };
  }, [isOpen, submissionId, checkedFile?.mimeType, checkedFile?.fileName]);

  if (!isOpen || !submissionId) return null;

  const isPdf = mimeType.includes('pdf') || (checkedFile?.fileName || '').toLowerCase().endsWith('.pdf');
  const downloadName = checkedFile?.fileName || 'checked_answer_sheet.pdf';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white w-full max-w-4xl h-[92dvh] rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-3.5 py-3 sm:px-6 sm:py-4 bg-gradient-to-r from-emerald-950 via-slate-900 to-indigo-950 text-white flex items-center justify-between gap-2 sm:gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-extrabold text-emerald-300 uppercase tracking-wider">
              <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Evaluated &amp; Checked Sheet</span>
            </div>
            <h3 className="text-xs sm:text-base font-black truncate mt-0.5">{testTitle}</h3>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {blobUrl && (
              <a
                href={blobUrl}
                download={downloadName}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Marks, Remarks & Zoom Strip */}
        <div className="px-3.5 py-2 sm:px-6 bg-emerald-50/90 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            {teacherScore !== null && teacherScore !== undefined && (
              <span className="inline-flex items-center gap-1.5 font-extrabold text-emerald-900">
                <Award className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Sheet Score: {teacherScore}
                  {maxMarks ? ` / ${maxMarks}` : ''}
                </span>
              </span>
            )}
            {teacherRemarks && (
              <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium truncate">
                <MessageSquare className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span className="truncate">{teacherRemarks}</span>
              </span>
            )}
          </div>

          {!loading && !errorMsg && blobUrl && (
            <div className="flex items-center gap-1.5 shrink-0">
              {pageCount > 0 && (
                <span className="text-[11px] font-bold text-slate-600 mr-1">
                  {pageCount} Page{pageCount > 1 ? 's' : ''}
                </span>
              )}
              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.max(70, z - 20))}
                className="p-1 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                title="Zoom out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-bold text-slate-700 w-10 text-center">{zoomPercent}%</span>
              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.min(200, z + 20))}
                className="p-1 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                title="Zoom in"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Inline Page Viewer (Works identically on Mobile & Desktop) */}
        <div className="flex-1 min-h-0 bg-slate-200/80 overflow-hidden">
          {loading ? (
            <div className="h-full flex flex-col items-center justify-center gap-2 text-slate-600">
              <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
              <p className="text-xs font-bold">Loading checked answer sheet...</p>
            </div>
          ) : errorMsg ? (
            <div className="h-full flex items-center justify-center p-4">
              <div className="p-5 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold text-rose-700 max-w-md text-center">
                {errorMsg}
              </div>
            </div>
          ) : blobUrl && isPdf ? (
            <PdfCanvasViewer
              blobUrl={blobUrl}
              fileName={downloadName}
              maxHeightClass="h-full"
              externalZoomPercent={zoomPercent}
              hideToolbar
              onPagesRendered={setPageCount}
            />
          ) : blobUrl ? (
            <div className="h-full overflow-auto p-3 sm:p-5 flex items-center justify-center">
              <img
                src={blobUrl}
                alt="Checked Answer Sheet"
                style={{ width: `${zoomPercent}%`, maxWidth: '100%' }}
                className="h-auto object-contain rounded-xl shadow-md bg-white"
              />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
