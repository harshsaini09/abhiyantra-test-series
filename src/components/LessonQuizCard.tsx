import React, { useEffect, useState } from 'react';
import { CheckCircle2, HelpCircle, RotateCcw, XCircle } from 'lucide-react';
import type { LessonQuizQuestion } from '../utils/coursesApi';

interface LessonQuizCardProps {
  lessonId: string;
  questions: LessonQuizQuestion[];
}

export const LessonQuizCard: React.FC<LessonQuizCardProps> = ({ lessonId, questions }) => {
  const [selected, setSelected] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    setSelected({});
    setSubmitted(false);
  }, [lessonId]);

  if (!questions || questions.length === 0) return null;

  const correctCount = questions.reduce(
    (acc, q, idx) => (selected[idx] === q.answerIndex ? acc + 1 : acc),
    0
  );

  return (
    <div className="bg-white rounded-2xl border border-indigo-200/80 p-4 sm:p-5 space-y-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600">
            <HelpCircle className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-extrabold text-slate-900">
              Lesson Practice Quiz ({questions.length} Questions)
            </h3>
            <p className="text-[11px] text-slate-500">Test your understanding of this lecture</p>
          </div>
        </div>

        {submitted ? (
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-extrabold">
              Score: {correctCount} / {questions.length}
            </span>
            <button
              type="button"
              onClick={() => {
                setSelected({});
                setSubmitted(false);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={Object.keys(selected).length === 0}
            onClick={() => setSubmitted(true)}
            className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            Check Answers
          </button>
        )}
      </div>

      <div className="space-y-4 max-h-[380px] overflow-y-auto pr-1">
        {questions.map((q, qIdx) => {
          const picked = selected[qIdx];
          return (
            <div key={qIdx} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
              <pre className="text-xs font-sans font-bold text-slate-900 whitespace-pre-wrap break-words leading-relaxed">
                {qIdx + 1}. {q.question}
              </pre>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {q.options.map((opt, oIdx) => {
                  const isPicked = picked === oIdx;
                  const isCorrectOpt = q.answerIndex === oIdx;
                  let cls =
                    'bg-white border-slate-200 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40';
                  if (submitted) {
                    if (isCorrectOpt) {
                      cls = 'bg-emerald-50 border-emerald-400 text-emerald-900 font-bold';
                    } else if (isPicked && !isCorrectOpt) {
                      cls = 'bg-rose-50 border-rose-400 text-rose-900 font-semibold';
                    } else {
                      cls = 'bg-white border-slate-200 text-slate-400';
                    }
                  } else if (isPicked) {
                    cls = 'bg-indigo-50 border-indigo-500 text-indigo-900 font-bold shadow-2xs';
                  }

                  return (
                    <button
                      key={oIdx}
                      type="button"
                      disabled={submitted}
                      onClick={() => setSelected((prev) => ({ ...prev, [qIdx]: oIdx }))}
                      className={`text-left px-3 py-2 rounded-lg border text-xs transition flex items-center justify-between gap-2 cursor-pointer disabled:cursor-default ${cls}`}
                    >
                      <span className="break-words">{opt}</span>
                      {submitted && isCorrectOpt && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      )}
                      {submitted && isPicked && !isCorrectOpt && (
                        <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
