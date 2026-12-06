import { useMemo, useState } from 'react';
import {
  X,
  CheckCircle2,
  Search,
  AlertTriangle,
  Eye,
  Edit3,
  Image as ImageIcon,
  Clock,
  Layers,
  Award,
  Lightbulb,
} from 'lucide-react';
import RichContent from './RichContent';
import { QuestionImage } from './ImageLightbox';
import type { NATAnswer } from '../types';

export interface PreviewTestPayload {
  id: string;
  title: string;
  description?: string;
  duration?: number;
  totalQuestions?: number;
  totalMarks?: number;
  category?: string;
  examCategory?: string;
  gatePaper?: string | null;
  subject?: string;
  isFree?: boolean;
  questions: any[];
}

interface TestPaperPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  test: PreviewTestPayload | null;
  onOpenEdit?: () => void;
  onOpenDiagrams?: () => void;
}

type PreviewFilter = 'ALL' | 'MCQ' | 'MSQ' | 'NAT' | 'MISSING_SOL' | 'MISSING_OPT';

export function TestPaperPreviewModal({
  isOpen,
  onClose,
  test,
  onOpenEdit,
  onOpenDiagrams,
}: TestPaperPreviewModalProps) {
  const [filter, setFilter] = useState<PreviewFilter>('ALL');
  const [search, setSearch] = useState('');

  const questions = useMemo(() => (Array.isArray(test?.questions) ? test!.questions : []), [test]);

  const stats = useMemo(() => {
    let mcq = 0;
    let msq = 0;
    let nat = 0;
    let missingSol = 0;
    let missingOpt = 0;
    let totalMarks = 0;

    questions.forEach((q) => {
      const t = (q.type || 'MCQ').toUpperCase();
      if (t === 'MSQ') msq++;
      else if (t === 'NAT') nat++;
      else mcq++;

      const sol = (q.solution || q.explanation || '').toString().trim();
      if (!sol) missingSol++;

      if (t !== 'NAT' && t !== 'DESCRIPTIVE' && (!Array.isArray(q.options) || q.options.length < 2)) {
        missingOpt++;
      }

      totalMarks += Number(q.marks) || (test?.examCategory === 'JEE_MAINS' ? 4 : 1);
    });

    return { mcq, msq, nat, missingSol, missingOpt, totalMarks };
  }, [questions, test?.examCategory]);

  const filteredQuestions = useMemo(() => {
    const qLower = search.trim().toLowerCase();
    return questions
      .map((q, idx) => ({ q, idx }))
      .filter(({ q }) => {
        const t = (q.type || 'MCQ').toUpperCase();
        const sol = (q.solution || q.explanation || '').toString().trim();
        if (filter === 'MCQ' && t !== 'MCQ') return false;
        if (filter === 'MSQ' && t !== 'MSQ') return false;
        if (filter === 'NAT' && t !== 'NAT') return false;
        if (filter === 'MISSING_SOL' && sol.length > 0) return false;
        if (filter === 'MISSING_OPT' && !(t !== 'NAT' && t !== 'DESCRIPTIVE' && (!Array.isArray(q.options) || q.options.length < 2))) {
          return false;
        }
        if (qLower) {
          const hay = `${q.question || q.questionText || ''} ${q.subject || ''} ${q.topic || ''} ${sol}`.toLowerCase();
          if (!hay.includes(qLower)) return false;
        }
        return true;
      });
  }, [questions, filter, search]);

  if (!isOpen || !test) return null;

  const formatCorrectValue = (q: any): string => {
    const ans = q.answer;
    if (ans === null || ans === undefined) return 'Not specified';
    if (typeof ans === 'object' && !Array.isArray(ans) && 'min' in ans && 'max' in ans) {
      const range = ans as NATAnswer;
      return `${range.min} to ${range.max}`;
    }
    if (Array.isArray(ans)) {
      return ans.map((i) => String.fromCharCode(65 + Number(i))).join(', ');
    }
    if (q.type === 'MCQ' && Array.isArray(q.options) && q.options.length > 0 && typeof ans === 'number') {
      return `${String.fromCharCode(65 + ans)}) ${q.options[ans] ?? ''}`;
    }
    return String(ans);
  };

  return (
    <div className="fixed inset-0 z-[110] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5 overflow-hidden">
      <div className="bg-slate-50 rounded-2xl sm:rounded-3xl max-w-5xl w-full max-h-[94vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Sticky Modal Header */}
        <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-4 flex flex-col gap-3 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  <Eye className="w-3.5 h-3.5" />
                  Faculty Full Paper Preview
                </span>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700">
                  {test.examCategory || 'GATE'}
                  {test.gatePaper ? ` · ${test.gatePaper}` : ''}
                </span>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700">
                  {test.category || 'TEST SERIES'}
                </span>
                {test.isFree && (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Free Paper
                  </span>
                )}
              </div>
              <h2 className="text-base sm:text-xl font-black text-slate-900 leading-snug">
                {test.title}
              </h2>
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 font-semibold pt-0.5">
                <span className="flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5 text-indigo-500" />
                  {questions.length} Questions ({stats.mcq} MCQ · {stats.msq} MSQ · {stats.nat} NAT)
                </span>
                <span className="flex items-center gap-1">
                  <Award className="w-3.5 h-3.5 text-emerald-600" />
                  {test.totalMarks || stats.totalMarks} Total Marks
                </span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  {test.duration || 180}m
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {onOpenDiagrams && (
                <button
                  type="button"
                  onClick={onOpenDiagrams}
                  className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 transition cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span className="hidden xs:inline">Diagrams</span>
                </button>
              )}
              {onOpenEdit && (
                <button
                  type="button"
                  onClick={onOpenEdit}
                  className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200 transition cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
                aria-label="Close Preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Quality Filter & Search Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'ALL', label: `All (${questions.length})` },
                  { id: 'MCQ', label: `MCQ (${stats.mcq})` },
                  { id: 'MSQ', label: `MSQ (${stats.msq})` },
                  { id: 'NAT', label: `NAT (${stats.nat})` },
                  { id: 'MISSING_SOL', label: `Missing Solution (${stats.missingSol})`, warn: stats.missingSol > 0 },
                  ...(stats.missingOpt > 0
                    ? [{ id: 'MISSING_OPT' as const, label: `0-Opt Questions (${stats.missingOpt})`, warn: true }]
                    : []),
                ] as Array<{ id: PreviewFilter; label: string; warn?: boolean }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer flex items-center gap-1 ${
                    filter === tab.id
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : tab.warn
                      ? 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab.warn && <AlertTriangle className="w-3 h-3" />}
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search question or topic..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
        </div>

        {/* Scrollable Questions List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {filteredQuestions.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              No questions match the current preview filter.
            </div>
          ) : (
            filteredQuestions.map(({ q, idx }) => {
              const qType = (q.type || 'MCQ').toUpperCase();
              const qText = (q.question || q.questionText || q.text || '').toString();
              const solText = (q.solution || q.explanation || '').toString().trim();
              const hasOpts = Array.isArray(q.options) && q.options.length > 0;

              return (
                <div
                  key={`${q.id ?? idx}-${idx}`}
                  className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-6 space-y-4"
                >
                  {/* Question Header Badges */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-slate-900 text-white">
                        Q{idx + 1}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                          qType === 'MSQ'
                            ? 'bg-purple-100 text-purple-800'
                            : qType === 'NAT'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {qType}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                        +{Number(q.marks) || (test.examCategory === 'JEE_MAINS' ? 4 : 1)} Marks
                      </span>
                      {q.subject && (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {q.subject}
                        </span>
                      )}
                      {q.topic && (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-600">
                          {q.topic}
                        </span>
                      )}
                    </div>

                    {!solText && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                        <AlertTriangle className="w-3 h-3" />
                        No Solution Provided
                      </span>
                    )}
                  </div>

                  {/* Question Body & Diagram */}
                  <div className="text-sm sm:text-base text-slate-900 leading-relaxed space-y-3">
                    <RichContent content={qText} />
                    {q.imageUrl && (
                      <QuestionImage src={q.imageUrl} alt={`Question ${idx + 1} diagram`} />
                    )}
                  </div>

                  {/* Options Grid (for MCQ & MSQ) */}
                  {hasOpts && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {q.options.map((opt: string, optIdx: number) => {
                        const isCorrectOpt =
                          qType === 'MSQ'
                            ? Array.isArray(q.answer) && q.answer.includes(optIdx)
                            : Number(q.answer) === optIdx;
                        return (
                          <div
                            key={optIdx}
                            className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs sm:text-sm ${
                              isCorrectOpt
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold ring-1 ring-emerald-200'
                                : 'bg-slate-50/80 border-slate-200 text-slate-700'
                            }`}
                          >
                            <span className="font-extrabold shrink-0">
                              {String.fromCharCode(65 + optIdx)}.
                            </span>
                            <div className="flex-1 min-w-0">
                              <RichContent content={opt} inline />
                            </div>
                            {isCorrectOpt && (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Correct Answer Box (for NAT, DESCRIPTIVE, or 0-option Subjective) */}
                  {(!hasOpts || qType === 'NAT' || qType === 'DESCRIPTIVE') && (
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-900 flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">Answer Key: </span>
                        <span className="font-mono font-bold">{formatCorrectValue(q)}</span>
                      </div>
                    </div>
                  )}

                  {/* Step-by-Step Solution Box */}
                  {solText && (
                    <div className="rounded-xl bg-indigo-50/50 border border-indigo-200/80 p-3.5 sm:p-4 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-800 uppercase tracking-wider">
                        <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                        <span>Step-by-Step Solution</span>
                      </div>
                      <div className="text-xs sm:text-sm text-slate-800 leading-relaxed">
                        <RichContent content={solText} />
                      </div>
                      {q.solutionImageUrl && (
                        <QuestionImage
                          src={q.solutionImageUrl}
                          alt={`Question ${idx + 1} solution diagram`}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Sticky Footer */}
        <div className="bg-white border-t border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-slate-500 font-medium">
            Read-only Faculty Preview — no attempt, timer, or student report card is recorded.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer"
          >
            Close Preview
          </button>
        </div>
      </div>
    </div>
  );
}
