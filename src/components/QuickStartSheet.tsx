import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Clock,
  FileCheck2,
  ListChecks,
  Play,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { TestData } from '../types';
import { ActionButtonLoadingContent } from './ActionWaveLoader';

interface QuickStartSheetProps {
  isOpen: boolean;
  testData: TestData | null;
  portalMode?: 'COMPETITIVE' | 'ACADEMICS';
  initialMode?: 'exam' | 'practice';
  onClose: () => void;
  onLaunch?: (mode: 'exam' | 'practice') => void | Promise<void>;
}

export default function QuickStartSheet({
  isOpen,
  testData,
  portalMode,
  initialMode = 'exam',
  onClose,
  onLaunch,
}: QuickStartSheetProps) {
  const navigate = useNavigate();
  const [launchingMode, setLaunchingMode] = useState<'exam' | 'practice' | 'details' | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setLaunchingMode(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !launchingMode) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, launchingMode, onClose]);

  const resolvedPortal: 'COMPETITIVE' | 'ACADEMICS' =
    portalMode || (testData?.examCategory === 'OTHER' ? 'ACADEMICS' : 'COMPETITIVE');

  const stats = useMemo(() => {
    if (!testData?.questions) {
      return { totalQuestions: 0, totalMarks: 0, hasDescriptive: false };
    }
    let totalMarks = 0;
    let hasDescriptive = false;
    for (const q of testData.questions) {
      totalMarks += Number(q.marks || 0);
      if (q.type === 'DESCRIPTIVE') hasDescriptive = true;
    }
    return {
      totalQuestions: testData.questions.length,
      totalMarks,
      hasDescriptive,
    };
  }, [testData]);

  if (!isOpen || !testData) return null;

  const triggerLaunch = async (mode: 'exam' | 'practice') => {
    if (launchingMode) return;
    setLaunchingMode(mode);
    if (onLaunch) {
      try {
        await onLaunch(mode);
      } finally {
        setLaunchingMode(null);
      }
      return;
    }
    window.setTimeout(() => {
      onClose();
      navigate('/test', { state: { testData, mode, portalMode: resolvedPortal } });
    }, 60);
  };

  const openFullInstructions = () => {
    if (launchingMode) return;
    setLaunchingMode('details');
    window.setTimeout(() => {
      onClose();
      navigate('/test-instructions', {
        state: { testData, mode: initialMode, portalMode: resolvedPortal },
      });
    }, 50);
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Quick start ${testData.title}`}
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity"
        onClick={() => !launchingMode && onClose()}
      />

      {/* Slide-Up Mobile Sheet / Centered Desktop Modal */}
      <div className="relative z-10 w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl border-t sm:border border-slate-200 shadow-2xl p-4 sm:p-6 pb-6 sm:pb-6 space-y-4 animate-in slide-in-from-bottom-4 duration-200">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto sm:hidden" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold">
                <Sparkles className="w-3 h-3" />
                <span>Quick Launch</span>
              </span>
              {testData.subject && (
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold truncate max-w-[200px]">
                  {testData.subject}
                </span>
              )}
            </div>
            <h3 className="text-base sm:text-lg font-black text-slate-900 leading-snug">
              {testData.title}
            </h3>
          </div>

          <button
            type="button"
            disabled={Boolean(launchingMode)}
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Close quick start sheet"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Key Exam Facts Grid */}
        <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-2xl p-3 border border-slate-200 text-center">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 flex items-center justify-center gap-1">
              <ListChecks className="w-3.5 h-3.5 text-indigo-600" />
              Questions
            </span>
            <span className="text-sm sm:text-base font-black text-slate-900 mt-0.5 block">
              {stats.totalQuestions}
            </span>
          </div>
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">Total Marks</span>
            <span className="text-sm sm:text-base font-black text-indigo-700 mt-0.5 block">
              {stats.totalMarks}
            </span>
          </div>
          <div>
            <span className="text-[11px] font-semibold text-slate-500 flex items-center justify-center gap-1">
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              Duration
            </span>
            <span className="text-sm sm:text-base font-black text-slate-900 mt-0.5 block">
              {testData.duration} min
            </span>
          </div>
        </div>

        {/* Exam Rules Summary (Replaces separate page + checkbox) */}
        <div className="rounded-2xl bg-indigo-50/70 border border-indigo-200/80 p-3 flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed">
          {testData.requiresAnswerSheet || stats.hasDescriptive ? (
            <FileCheck2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
          )}
          <div>
            <p>
              <strong>One-Tap Undertaking:</strong> Tapping Start enters Exam Mode (fullscreen &amp; anti-tab-switch proctoring; auto-exits fullscreen when you submit).
            </p>
            {(testData.requiresAnswerSheet || stats.hasDescriptive) && (
              <p className="text-amber-800 font-semibold mt-1">
                Written answer sheet upload opens for 10 minutes right after test submission.
              </p>
            )}
          </div>
        </div>

        {/* Thumb-Friendly 1-Tap Launch CTA Row */}
        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <button
            type="button"
            disabled={Boolean(launchingMode)}
            onClick={() => void triggerLaunch('exam')}
            className={`relative overflow-hidden flex-1 min-h-[48px] py-3.5 px-5 rounded-2xl text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg transition cursor-pointer ${
              launchingMode === 'exam'
                ? 'bg-slate-900 cursor-wait scale-[0.98]'
                : 'bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] shadow-indigo-600/25'
            }`}
          >
            {launchingMode === 'exam' ? (
              <ActionButtonLoadingContent tone="indigo" label="Starting Exam..." size="sm" />
            ) : (
              <>
                <Play className="w-4 h-4 fill-current shrink-0" />
                <span>Agree &amp; Start Exam</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={Boolean(launchingMode)}
            onClick={() => void triggerLaunch('practice')}
            className={`relative overflow-hidden sm:w-auto min-h-[48px] py-3 px-5 rounded-2xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer ${
              launchingMode === 'practice'
                ? 'bg-slate-800 text-white cursor-wait scale-[0.98]'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
            }`}
          >
            {launchingMode === 'practice' ? (
              <ActionButtonLoadingContent tone="indigo" label="Opening Practice..." size="xs" />
            ) : (
              <span>Practice Mode</span>
            )}
          </button>
        </div>

        <div className="text-center pt-0.5">
          <button
            type="button"
            disabled={Boolean(launchingMode)}
            onClick={openFullInstructions}
            className="text-xs font-semibold text-slate-500 hover:text-indigo-600 underline underline-offset-2 cursor-pointer"
          >
            {launchingMode === 'details' ? 'Opening syllabus details...' : 'View full syllabus & topic breakdown'}
          </button>
        </div>
      </div>
    </div>
  );
}
