import { useEffect, useState } from 'react';
import { Award, Download, FileCheck2, Loader2, MessageSquare, X, ZoomIn, ZoomOut } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { fetchCheckedAnswerSheetBlobUrlApi } from '../utils/api';
import type { CheckedAnswerSheetMeta } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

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

interface RenderedPdfPage {
  pageNumber: number;
  dataUrl: string;
  width: number;
  height: number;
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
  const [pdfPages, setPdfPages] = useState<RenderedPdfPage[]>([]);
  const [zoomPercent, setZoomPercent] = useState<number>(100);

  useEffect(() => {
    if (!isOpen || !submissionId) return;
    let active = true;
    let createdUrl: string | null = null;
    setLoading(true);
    setErrorMsg(null);
    setBlobUrl(null);
    setPdfPages([]);
    setZoomPercent(100);

    fetchCheckedAnswerSheetBlobUrlApi(submissionId)
      .then(async (res) => {
        if (!active) {
          URL.revokeObjectURL(res.blobUrl);
          return;
        }
        createdUrl = res.blobUrl;
        setBlobUrl(res.blobUrl);
        const resolvedMime = res.mimeType || checkedFile?.mimeType || 'application/pdf';
        setMimeType(resolvedMime);

        const isPdf = resolvedMime.includes('pdf') || (checkedFile?.fileName || '').toLowerCase().endsWith('.pdf');
        if (isPdf) {
          const resp = await fetch(res.blobUrl);
          const arrayBuffer = await resp.arrayBuffer();
          const pdfDoc = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
          const rendered: RenderedPdfPage[] = [];
          const renderScale = Math.min(2, Math.max(1.5, window.devicePixelRatio || 1.5));

          for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
            if (!active) return;
            const page = await pdfDoc.getPage(pageNum);
            const viewport = page.getViewport({ scale: renderScale });
            const canvas = document.createElement('canvas');
            canvas.width = Math.floor(viewport.width);
            canvas.height = Math.floor(viewport.height);
            const ctx = canvas.getContext('2d');
            if (!ctx) continue;
            await page.render({ canvasContext: ctx, viewport, canvas }).promise;
            rendered.push({
              pageNumber: pageNum,
              dataUrl: canvas.toDataURL('image/jpeg', 0.9),
              width: canvas.width,
              height: canvas.height,
            });
          }
          if (active) setPdfPages(rendered);
        }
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

          {!loading && !errorMsg && (pdfPages.length > 0 || blobUrl) && (
            <div className="flex items-center gap-1.5 shrink-0">
              {pdfPages.length > 0 && (
                <span className="text-[11px] font-bold text-slate-600 mr-1">
                  {pdfPages.length} Page{pdfPages.length > 1 ? 's' : ''}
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
        <div className="flex-1 min-h-0 bg-slate-200/80 overflow-auto p-2.5 sm:p-5">
          {loading ? (
            <div className="h-full flex flex-col items-center justify-center gap-2 text-slate-600">
              <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
              <p className="text-xs font-bold">Rendering your checked answer sheet...</p>
            </div>
          ) : errorMsg ? (
            <div className="h-full flex items-center justify-center">
              <div className="p-5 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold text-rose-700 max-w-md text-center">
                {errorMsg}
              </div>
            </div>
          ) : isPdf && pdfPages.length > 0 ? (
            <div className="space-y-4 flex flex-col items-center">
              {pdfPages.map((pg) => (
                <div
                  key={pg.pageNumber}
                  style={{ width: `${zoomPercent}%`, maxWidth: '100%' }}
                  className="bg-white rounded-xl shadow-md border border-slate-300 overflow-hidden"
                >
                  <div className="px-3 py-1 bg-slate-100 border-b border-slate-200 text-[10px] font-extrabold text-slate-500">
                    Page {pg.pageNumber} of {pdfPages.length}
                  </div>
                  <img
                    src={pg.dataUrl}
                    alt={`Checked Page ${pg.pageNumber}`}
                    className="w-full h-auto block"
                  />
                </div>
              ))}
            </div>
          ) : blobUrl ? (
            <div className="h-full flex items-center justify-center">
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
