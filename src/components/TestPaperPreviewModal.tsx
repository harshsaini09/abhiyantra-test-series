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
  ChevronDown,
  ChevronUp,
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

type PreviewFilter = 'ALL' | 'MCQ' | 'MSQ' | 'NAT' | 'DESCRIPTIVE' | 'MISSING_SOL' | 'MISSING_OPT';

export function TestPaperPreviewModal({
  isOpen,
  onClose,
  test,
  onOpenEdit,
  onOpenDiagrams,
}: TestPaperPreviewModalProps) {
  const [filter, setFilter] = useState<PreviewFilter>('ALL');
  const [search, setSearch] = useState('');
  const [showAllSolutions, setShowAllSolutions] = useState(true);
  const [collapsedSolIds, setCollapsedSolIds] = useState<Record<string, boolean>>({});

  const questions = useMemo(() => (Array.isArray(test?.questions) ? test!.questions : []), [test]);

  const stats = useMemo(() => {
    let mcq = 0;
    let msq = 0;
    let nat = 0;
    let descriptive = 0;
    let missingSol = 0;
    let missingOpt = 0;
    let totalMarks = 0;

    questions.forEach((q) => {
      const t = (q.type || 'MCQ').toUpperCase();
      if (t === 'MSQ') msq++;
      else if (t === 'NAT') nat++;
      else if (t === 'DESCRIPTIVE') descriptive++;
      else mcq++;

      const sol = (q.solution || q.explanation || '').toString().trim();
      if (!sol) missingSol++;

      if (t !== 'NAT' && t !== 'DESCRIPTIVE' && (!Array.isArray(q.options) || q.options.length < 2)) {
        missingOpt++;
      }

      totalMarks += Number(q.marks) || (test?.examCategory === 'JEE_MAINS' ? 4 : 1);
    });

    return { mcq, msq, nat, descriptive, missingSol, missingOpt, totalMarks };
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
        if (filter === 'DESCRIPTIVE' && t !== 'DESCRIPTIVE') return false;
        if (filter === 'MISSING_SOL' && sol.length > 0) return false;
        if (
          filter === 'MISSING_OPT' &&
          !(t !== 'NAT' && t !== 'DESCRIPTIVE' && (!Array.isArray(q.options) || q.options.length < 2))
        ) {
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
    if (ans === null || ans === undefined || ans === '') return 'See step-by-step model marking scheme below';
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

  const breakdownParts = [
    stats.mcq > 0 ? `${stats.mcq} MCQ` : null,
    stats.msq > 0 ? `${stats.msq} MSQ` : null,
    stats.nat > 0 ? `${stats.nat} NAT` : null,
    stats.descriptive > 0 ? `${stats.descriptive} Desc` : null,
  ].filter(Boolean);

  const filterTabs: Array<{ id: PreviewFilter; label: string; warn?: boolean }> = [
    { id: 'ALL', label: `All (${questions.length})` },
    ...(stats.mcq > 0 ? [{ id: 'MCQ' as const, label: `MCQ (${stats.mcq})` }] : []),
    ...(stats.msq > 0 ? [{ id: 'MSQ' as const, label: `MSQ (${stats.msq})` }] : []),
    ...(stats.nat > 0 ? [{ id: 'NAT' as const, label: `NAT (${stats.nat})` }] : []),
    ...(stats.descriptive > 0 ? [{ id: 'DESCRIPTIVE' as const, label: `Written (${stats.descriptive})` }] : []),
    ...(stats.missingSol > 0
      ? [{ id: 'MISSING_SOL' as const, label: `No Sol (${stats.missingSol})`, warn: true }]
      : []),
    ...(stats.missingOpt > 0
      ? [{ id: 'MISSING_OPT' as const, label: `0-Opt (${stats.missingOpt})`, warn: true }]
      : []),
  ];

  return (
    <div className="fixed inset-0 z-[110] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4 overflow-hidden">
      <div className="bg-slate-100 w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] sm:max-w-5xl sm:rounded-3xl flex flex-col shadow-2xl sm:border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Ultra-Compact Single-Row Sticky Top Bar */}
        <div className="bg-white/95 backdrop-blur-xs border-b border-slate-200 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
              <Eye className="w-3 h-3" />
              <span className="hidden xs:inline">Preview</span>
            </span>
            <h2 className="text-xs sm:text-sm font-black text-slate-900 truncate">
              {test.title}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenDiagrams && (
              <button
                type="button"
                onClick={onOpenDiagrams}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 transition cursor-pointer whitespace-nowrap"
                title="Manage question diagrams"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Diagrams</span>
              </button>
            )}
            {onOpenEdit && (
              <button
                type="button"
                onClick={onOpenEdit}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200 transition cursor-pointer whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
              aria-label="Close Preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Full-Height Scrollable Body (Paper Overview + Filter Strip + Questions) */}
        <div className="flex-1 overflow-y-auto px-2.5 sm:px-5 py-3 sm:py-4 space-y-3">
          {/* Compact Full-Width Paper Overview & Filters Card (scrolls cleanly with paper) */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-3 sm:p-4 space-y-2.5 shadow-2xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-slate-100 text-slate-700">
                {test.examCategory || 'GATE'}
                {test.gatePaper ? ` · ${test.gatePaper}` : ''}
              </span>
              {test.category && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600">
                  {test.category.replace(/_/g, ' ')}
                </span>
              )}
              {test.isFree && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Free
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 ml-auto">
                <Layers className="w-3.5 h-3.5 text-indigo-500" />
                {questions.length} Qs
                {breakdownParts.length > 0 ? ` (${breakdownParts.join(' · ')})` : ''}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                <Award className="w-3.5 h-3.5 text-emerald-600" />
                {test.totalMarks || stats.totalMarks}M
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                <Clock className="w-3.5 h-3.5 text-amber-500" />
                {test.duration || 180}m
              </span>
            </div>

            <h3 className="text-sm sm:text-lg font-black text-slate-900 leading-snug">
              {test.title}
            </h3>

            {/* Single-Row Scrollable Filter Tabs + Search + Solutions Toggle */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {filterTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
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
                <button
                  type="button"
                  onClick={() => {
                    setShowAllSolutions((prev) => !prev);
                    setCollapsedSolIds({});
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  {showAllSolutions ? 'Hide Solutions' : 'Show Solutions'}
                </button>
              </div>

              <div className="relative w-full sm:w-56 shrink-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search Q or topic..."
                  className="w-full pl-8 pr-3 py-1 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          </div>

          {/* Questions List */}
          {filteredQuestions.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs sm:text-sm text-slate-500">
              No questions match the current preview filter.
            </div>
          ) : (
            filteredQuestions.map(({ q, idx }) => {
              const qType = (q.type || 'MCQ').toUpperCase();
              const qText = (q.question || q.questionText || q.text || '').toString();
              const solText = (q.solution || q.explanation || '').toString().trim();
              const hasOpts = Array.isArray(q.options) && q.options.length > 0;
              const solKey = `${q.id ?? idx}-${idx}`;
              const isSolOpen =
                solKey in collapsedSolIds ? !collapsedSolIds[solKey] : showAllSolutions;

              return (
                <article
                  key={solKey}
                  className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-3.5 sm:p-5 space-y-3"
                >
                  {/* Compact Question Meta Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 pb-2 border-b border-slate-100">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-black bg-slate-900 text-white">
                        Q{idx + 1}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                          qType === 'MSQ'
                            ? 'bg-purple-100 text-purple-800'
                            : qType === 'NAT'
                            ? 'bg-emerald-100 text-emerald-800'
                            : qType === 'DESCRIPTIVE'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {qType}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200">
                        {Number(q.marks) || (test.examCategory === 'JEE_MAINS' ? 4 : 1)}M
                      </span>
                      {q.topic && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600 truncate max-w-[200px] sm:max-w-xs">
                          {q.topic}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!solText ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                          <AlertTriangle className="w-3 h-3" />
                          No Solution
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedSolIds((prev) => ({
                              ...prev,
                              [solKey]: isSolOpen,
                            }))
                          }
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition cursor-pointer"
                        >
                          <Lightbulb className="w-3 h-3 text-amber-500" />
                          <span>{isSolOpen ? 'Hide Sol' : 'Solution'}</span>
                          {isSolOpen ? (
                            <ChevronUp className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Full-Width Question Body & Diagram */}
                  <div className="text-sm sm:text-[15px] text-slate-900 leading-relaxed space-y-2.5 min-w-0">
                    <RichContent content={qText} />
                    {q.imageUrl && (
                      <QuestionImage src={q.imageUrl} alt={`Question ${idx + 1} diagram`} />
                    )}
                  </div>

                  {/* Options Grid (for MCQ & MSQ) */}
                  {hasOpts && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt: string, optIdx: number) => {
                        const isCorrectOpt =
                          qType === 'MSQ'
                            ? Array.isArray(q.answer) && q.answer.includes(optIdx)
                            : Number(q.answer) === optIdx;
                        return (
                          <div
                            key={optIdx}
                            className={`flex items-start gap-2 px-3 py-2 rounded-xl border text-xs sm:text-sm min-w-0 ${
                              isCorrectOpt
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold ring-1 ring-emerald-200'
                                : 'bg-slate-50/70 border-slate-200 text-slate-700'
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

                  {/* Correct Answer Box (Rendered with RichContent so LaTeX renders cleanly!) */}
                  {(!hasOpts || qType === 'NAT' || qType === 'DESCRIPTIVE') && (
                    <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-950 flex items-start gap-2 min-w-0">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1 leading-relaxed">
                        <span className="font-extrabold text-emerald-900">Answer Key: </span>
                        <RichContent content={formatCorrectValue(q)} inline />
                      </div>
                    </div>
                  )}

                  {/* Step-by-Step Solution Box */}
                  {solText && isSolOpen && (
                    <div className="rounded-xl bg-indigo-50/50 border border-indigo-200/80 p-3 sm:p-3.5 space-y-1.5 min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-indigo-800 uppercase tracking-wider">
                        <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                        <span>Model Solution &amp; Marking Scheme</span>
                      </div>
                      <div className="text-xs sm:text-sm text-slate-800 leading-relaxed min-w-0">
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
                </article>
              );
            })
          )}
        </div>

        {/* Minimal Desktop-Only Footer (0px height on mobile for max reading area) */}
        <div className="hidden sm:flex bg-white border-t border-slate-200 px-5 py-2 items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-slate-500 font-medium">
            Read-only Faculty Preview — no attempt, timer, or student report card is recorded.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer"
          >
            Close Preview
          </button>
        </div>
      </div>
    </div>
  );
}
