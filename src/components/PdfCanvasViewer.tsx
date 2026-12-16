import { useEffect, useState } from 'react';
import { AlertTriangle, Download, Loader2, ZoomIn, ZoomOut } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface RenderedPdfPage {
  pageNumber: number;
  dataUrl: string;
}

function extractEmbeddedJpegsFromTruncatedPdf(bytes: Uint8Array): string[] {
  const urls: string[] = [];
  let i = 0;
  while (i < bytes.length - 3) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0xd8 && bytes[i + 2] === 0xff) {
      let endPos = -1;
      for (let j = i + 3; j < bytes.length - 1; j++) {
        if (bytes[j] === 0xff && bytes[j + 1] === 0xd9) {
          endPos = j + 2;
          break;
        }
      }
      if (endPos !== -1) {
        if (endPos - i >= 5000) {
          const slice = bytes.slice(i, endPos);
          urls.push(URL.createObjectURL(new Blob([slice], { type: 'image/jpeg' })));
        }
        i = endPos;
        continue;
      } else if (bytes.length - i >= 10_000) {
        // Last truncated JPEG stream: append EOI marker (FF D9) so browser renders recovered portion
        const partial = bytes.slice(i);
        const patched = new Uint8Array(partial.length + 2);
        patched.set(partial, 0);
        patched[partial.length] = 0xff;
        patched[partial.length + 1] = 0xd9;
        urls.push(URL.createObjectURL(new Blob([patched], { type: 'image/jpeg' })));
        break;
      }
    }
    i++;
  }
  return urls;
}

interface PdfCanvasViewerProps {
  blobUrl: string;
  fileName?: string;
  maxHeightClass?: string;
  externalZoomPercent?: number;
  hideToolbar?: boolean;
  onPagesRendered?: (count: number) => void;
}

export default function PdfCanvasViewer({
  blobUrl,
  fileName = 'document.pdf',
  maxHeightClass = 'h-[58dvh] md:h-[64dvh]',
  externalZoomPercent,
  hideToolbar = false,
  onPagesRendered,
}: PdfCanvasViewerProps) {
  const [loading, setLoading] = useState(true);
  const [totalPages, setTotalPages] = useState(0);
  const [pages, setPages] = useState<RenderedPdfPage[]>([]);
  const [recoveredNotice, setRecoveredNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [internalZoom, setInternalZoom] = useState(100);

  const zoomPercent = externalZoomPercent ?? internalZoom;

  useEffect(() => {
    if (!blobUrl) return;
    let active = true;
    const createdUrls: string[] = [];
    setLoading(true);
    setErrorMsg(null);
    setRecoveredNotice(null);
    setPages([]);
    setTotalPages(0);

    (async () => {
      try {
        const resp = await fetch(blobUrl);
        if (!resp.ok) throw new Error('Failed to read PDF data.');
        const arrayBuffer = await resp.arrayBuffer();
        const bytes = new Uint8Array(arrayBuffer);

        if (bytes.length < 5 || String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-') {
          throw new Error('This file does not start with a valid %PDF- header.');
        }

        try {
          const pdfDoc = await pdfjsLib.getDocument({ data: bytes }).promise;
          if (!active) return;

          setTotalPages(pdfDoc.numPages);
          onPagesRendered?.(pdfDoc.numPages);
          const renderScale = Math.min(2, Math.max(1.4, window.devicePixelRatio || 1.5));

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
            if (!active) return;

            const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
            setPages((prev) => [...prev, { pageNumber: pageNum, dataUrl }]);
            if (pageNum === 1) {
              setLoading(false);
            }
          }
        } catch (pdfErr: any) {
          if (!active) return;
          const recoveredUrls = extractEmbeddedJpegsFromTruncatedPdf(bytes);
          if (recoveredUrls.length > 0) {
            createdUrls.push(...recoveredUrls);
            setTotalPages(recoveredUrls.length);
            onPagesRendered?.(recoveredUrls.length);
            setPages(
              recoveredUrls.map((url, idx) => ({
                pageNumber: idx + 1,
                dataUrl: url,
              }))
            );
            setRecoveredNotice(
              `PDF file had a truncated end marker — recovered ${recoveredUrls.length} embedded page(s) for evaluation.`
            );
            return;
          }
          throw pdfErr;
        }
      } catch (err: any) {
        if (!active) return;
        const rawMsg = String(err?.message || '');
        const isCorrupt =
          err?.name === 'InvalidPDFException' ||
          rawMsg.toLowerCase().includes('invalid pdf') ||
          rawMsg.toLowerCase().includes('missing pdf');
        setErrorMsg(
          isCorrupt
            ? 'This PDF file appears corrupted or incomplete (missing PDF end-of-file structure). Ask the student to re-upload a valid PDF.'
            : rawMsg || 'Could not render this PDF document.'
        );
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      createdUrls.forEach((u) => {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // ignore
        }
      });
    };
  }, [blobUrl]);

  return (
    <div className="flex flex-col bg-slate-200/80">
      {!hideToolbar && (
        <div className="px-3 py-1.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2 text-[11px]">
          <span className="font-bold text-slate-600">
            {totalPages > 0
              ? `Rendered ${pages.length} / ${totalPages} Page${totalPages > 1 ? 's' : ''}`
              : loading
              ? 'Loading PDF...'
              : 'PDF Preview'}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setInternalZoom((z) => Math.max(60, z - 20))}
              className="p-1 rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-bold text-slate-700 w-10 text-center">{zoomPercent}%</span>
            <button
              type="button"
              onClick={() => setInternalZoom((z) => Math.min(200, z + 20))}
              className="p-1 rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {recoveredNotice && (
        <div className="px-3 py-1.5 bg-amber-50 border-b border-amber-200 text-[11px] font-bold text-amber-800 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
          <span>{recoveredNotice}</span>
        </div>
      )}

      <div className={`${maxHeightClass} overflow-auto p-2.5 sm:p-4`}>
        {errorMsg ? (
          <div className="h-full flex items-center justify-center p-4">
            <div className="bg-white border border-rose-200 rounded-2xl p-5 max-w-md text-center space-y-3 shadow-xs">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <p className="text-xs font-bold text-rose-800">{errorMsg}</p>
              <a
                href={blobUrl}
                download={fileName}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Raw File ({fileName})</span>
              </a>
            </div>
          </div>
        ) : pages.length === 0 && loading ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-slate-600">
            <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
            <p className="text-xs font-bold">Rendering PDF pages...</p>
          </div>
        ) : (
          <div className="space-y-3 flex flex-col items-center">
            {pages.map((pg) => (
              <div
                key={pg.pageNumber}
                style={{ width: `${zoomPercent}%`, maxWidth: '100%' }}
                className="bg-white rounded-xl shadow-md border border-slate-300 overflow-hidden"
              >
                <div className="px-3 py-1 bg-slate-100 border-b border-slate-200 text-[10px] font-extrabold text-slate-500">
                  Page {pg.pageNumber} of {totalPages || pages.length}
                </div>
                <img
                  src={pg.dataUrl}
                  alt={`${fileName} — Page ${pg.pageNumber}`}
                  className="w-full h-auto block"
                />
              </div>
            ))}
            {loading && totalPages > pages.length && (
              <div className="py-3 flex items-center gap-2 text-xs font-semibold text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                <span>Rendering remaining pages...</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
