import { useEffect, useState } from 'react';
import { Award, Download, FileCheck2, Loader2, MessageSquare, X } from 'lucide-react';
import { fetchCheckedAnswerSheetBlobUrlApi } from '../utils/api';
import type { CheckedAnswerSheetMeta } from '../types';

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

  useEffect(() => {
    if (!isOpen || !submissionId) return;
    let active = true;
    let createdUrl: string | null = null;
    setLoading(true);
    setErrorMsg(null);
    setBlobUrl(null);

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
  }, [isOpen, submissionId, checkedFile?.mimeType]);

  if (!isOpen || !submissionId) return null;

  const isPdf = mimeType.includes('pdf') || (checkedFile?.fileName || '').toLowerCase().endsWith('.pdf');
  const downloadName = checkedFile?.fileName || 'checked_answer_sheet.pdf';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white w-full max-w-4xl h-[92dvh] rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 sm:px-6 sm:py-4 bg-gradient-to-r from-emerald-950 via-slate-900 to-indigo-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-extrabold text-emerald-300 uppercase tracking-wider">
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>Evaluated &amp; Checked Answer Sheet</span>
            </div>
            <h3 className="text-sm sm:text-base font-black truncate mt-0.5">{testTitle}</h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {blobUrl && (
              <a
                href={blobUrl}
                download={downloadName}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition"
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

        {/* Marks & Faculty Remarks Strip */}
        {(teacherScore !== null && teacherScore !== undefined) || teacherRemarks ? (
          <div className="px-4 py-2.5 sm:px-6 bg-emerald-50/90 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            {teacherScore !== null && teacherScore !== undefined && (
              <span className="inline-flex items-center gap-1.5 font-extrabold text-emerald-900">
                <Award className="w-4 h-4 text-emerald-600" />
                <span>
                  Sheet Score: {teacherScore}
                  {maxMarks ? ` / ${maxMarks}` : ''}
                </span>
              </span>
            )}
            {teacherRemarks && (
              <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                <MessageSquare className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>{teacherRemarks}</span>
              </span>
            )}
          </div>
        ) : null}

        {/* File Viewer */}
        <div className="flex-1 min-h-0 bg-slate-100 flex items-center justify-center overflow-auto p-2 sm:p-4">
          {loading ? (
            <div className="text-center space-y-2 text-slate-600">
              <Loader2 className="w-7 h-7 animate-spin mx-auto text-indigo-600" />
              <p className="text-xs font-bold">Loading your checked answer sheet...</p>
            </div>
          ) : errorMsg ? (
            <div className="p-5 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold text-rose-700 max-w-md text-center">
              {errorMsg}
            </div>
          ) : blobUrl ? (
            isPdf ? (
              <iframe
                src={blobUrl}
                title="Checked Answer Sheet PDF"
                className="w-full h-full rounded-xl border border-slate-300 bg-white"
              />
            ) : (
              <img
                src={blobUrl}
                alt="Checked Answer Sheet"
                className="max-w-full max-h-full object-contain rounded-xl shadow-md"
              />
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}
