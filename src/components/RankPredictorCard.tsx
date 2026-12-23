import { useState } from 'react';
import { Award, ChevronDown, ChevronUp, Info, ShieldCheck } from 'lucide-react';
import type { RankPrediction } from '../types';

interface RankPredictorCardProps {
  prediction: RankPrediction;
  compact?: boolean;
}

export default function RankPredictorCard({ prediction, compact = false }: RankPredictorCardProps) {
  const [showFormula, setShowFormula] = useState(false);
  const { breakdown } = prediction;

  return (
    <section
      aria-label="Estimated Rank Predictor"
      className={`rounded-2xl border border-indigo-200 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white shadow-md overflow-hidden w-full max-w-full min-w-0 ${
        compact ? 'p-3.5 sm:p-4' : 'p-4 sm:p-6'
      }`}
    >
      {/* Top Row: Exam Pill + Estimated Badge */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 sm:mb-4">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center shrink-0">
            <Award className="w-4 h-4 text-amber-300" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs sm:text-sm font-extrabold tracking-tight text-white">
                {prediction.examLabel} Rank Predictor
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-400/20 text-amber-300 border border-amber-400/30">
                Estimated
              </span>
            </div>
            <p className="text-[11px] text-slate-300 truncate">
              {prediction.basisMode === 'LIVE_COHORT'
                ? `Live cohort (${prediction.cohortSampleSize} students) • ~${prediction.referencePool.toLocaleString('en-IN')} pool`
                : `Benchmark estimate • ${prediction.cohortSampleSize} real attempt${prediction.cohortSampleSize === 1 ? '' : 's'} so far`}
            </p>
          </div>
        </div>
      </div>

      {/* Hero Metrics FIRST & LARGE (Mobile-first 2-column grid) */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 mb-3 sm:mb-4">
        <div className="rounded-xl bg-white/10 border border-white/15 p-3 sm:p-4 min-w-0">
          <div className="text-2xl sm:text-4xl font-black tracking-tight text-emerald-300 tabular-nums leading-none">
            {prediction.estimatedPercentile.toFixed(2)}
            <span className="text-sm sm:text-lg font-bold text-emerald-200/80 ml-0.5">%ile</span>
          </div>
          <p className="mt-1.5 text-[11px] sm:text-xs font-semibold text-slate-200">
            Estimated Percentile
          </p>
        </div>

        <div className="rounded-xl bg-white/10 border border-white/15 p-3 sm:p-4 min-w-0">
          <div className="text-xl sm:text-3xl font-black tracking-tight text-amber-300 tabular-nums leading-tight break-words">
            {prediction.rankMin.toLocaleString('en-IN')} – {prediction.rankMax.toLocaleString('en-IN')}
          </div>
          <p className="mt-1.5 text-[11px] sm:text-xs font-semibold text-slate-200">
            Est. {prediction.examLabel} Rank Range
          </p>
        </div>
      </div>

      {/* Transparent 4-Metric Calculation Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
        <div className="rounded-xl bg-slate-950/50 border border-white/10 px-3 py-2 min-w-0">
          <p className="text-base sm:text-lg font-extrabold text-white tabular-nums">
            {breakdown.score} <span className="text-xs font-medium text-slate-400">/ {breakdown.maxMarks}</span>
          </p>
          <p className="text-[10px] sm:text-[11px] font-medium text-slate-300">
            Net Score (+{breakdown.positiveMarks})
          </p>
        </div>

        <div className="rounded-xl bg-slate-950/50 border border-white/10 px-3 py-2 min-w-0">
          <p className="text-base sm:text-lg font-extrabold text-sky-300 tabular-nums">
            {breakdown.accuracy.toFixed(1)}%
          </p>
          <p className="text-[10px] sm:text-[11px] font-medium text-slate-300">
            Accuracy ({breakdown.correctCount}/{breakdown.attemptedCount})
          </p>
        </div>

        <div className="rounded-xl bg-slate-950/50 border border-white/10 px-3 py-2 min-w-0">
          <p className="text-base sm:text-lg font-extrabold text-indigo-200 tabular-nums">
            {breakdown.attemptedCount} <span className="text-xs font-medium text-slate-400">/ {breakdown.totalQuestions}</span>
          </p>
          <p className="text-[10px] sm:text-[11px] font-medium text-slate-300">
            Attempted ({breakdown.unattemptedCount} left)
          </p>
        </div>

        <div className="rounded-xl bg-slate-950/50 border border-white/10 px-3 py-2 min-w-0">
          <p className="text-base sm:text-lg font-extrabold text-rose-300 tabular-nums">
            {breakdown.negativeMarks > 0 ? `-${breakdown.negativeMarks}` : '0'}
          </p>
          <p className="text-[10px] sm:text-[11px] font-medium text-slate-300">
            Negative ({breakdown.incorrectCount} wrong)
          </p>
        </div>
      </div>

      {/* Honest Disclaimer + Collapsible Calculation Breakdown */}
      <div className="mt-3 pt-2.5 border-t border-white/10 flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <p className="text-[11px] text-slate-300 leading-relaxed flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
            <span>{prediction.disclaimer}</span>
          </p>
          <button
            type="button"
            onClick={() => setShowFormula((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-200 hover:text-white shrink-0 cursor-pointer"
          >
            <span>Calculation</span>
            {showFormula ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {showFormula && (
          <div className="rounded-xl bg-slate-950/60 border border-white/10 p-3 text-[11px] text-slate-200 space-y-1.5">
            <div className="flex items-center gap-1.5 font-bold text-emerald-300">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Transparent Score &amp; Estimate Formula</span>
            </div>
            <p>
              • <strong>Net Score:</strong> +{breakdown.positiveMarks} (correct) − {breakdown.negativeMarks} (negative) = <strong>{breakdown.score} / {breakdown.maxMarks}</strong>
            </p>
            <p>
              • <strong>Accuracy:</strong> {breakdown.correctCount} correct ÷ {breakdown.attemptedCount} attempted × 100 = <strong>{breakdown.accuracy.toFixed(2)}%</strong>
            </p>
            <p>
              • <strong>Rank Range Band:</strong> Estimated from {prediction.examLabel} ({prediction.referencePool.toLocaleString('en-IN')} candidate pool) using{' '}
              {prediction.basisMode === 'LIVE_COHORT'
                ? `empirical peer percentile across ${prediction.cohortSampleSize} unique attempts (±14% band).`
                : `historical ${prediction.examLabel} score-to-percentile benchmarks until ${prediction.minCohortForLive}+ unique attempts are recorded (±22% band).`}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
