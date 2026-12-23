import { useEffect, useState } from 'react';
import { ArrowRight, Award, Check, Flame, RotateCcw, Share2, Sparkles, TrendingUp } from 'lucide-react';
import type { GamificationDelta, RankPrediction } from '../types';
import { shareResultCard } from '../utils/shareResultCard';

interface ResultDramaBannerProps {
  studentName?: string;
  testTitle?: string;
  examLabel?: string;
  totalScore: number;
  maxMarks: number;
  accuracy: number;
  totalIncorrect: number;
  rankPrediction?: RankPrediction | null;
  gamificationDelta?: GamificationDelta | null;
  onRetryMistakes?: () => void;
  onNextTest: () => void;
  nextTestLabel?: string;
}

const CONFETTI_PIECES = Array.from({ length: 22 }, (_, i) => ({
  id: i,
  left: `${(i * 4.5 + 3) % 96}%`,
  delay: `${(i % 7) * 0.08}s`,
  duration: `${1.4 + (i % 5) * 0.22}s`,
  color: ['#4f46e5', '#10b981', '#f59e0b', '#ec4899', '#06b6d4'][i % 5],
}));

export default function ResultDramaBanner({
  studentName = 'Student',
  testTitle = 'Mock Test',
  examLabel = 'Abhiyantra Test',
  totalScore,
  maxMarks,
  accuracy,
  totalIncorrect,
  rankPrediction,
  gamificationDelta,
  onRetryMistakes,
  onNextTest,
  nextTestLabel = 'Next Test',
}: ResultDramaBannerProps) {
  const [animatedScore, setAnimatedScore] = useState(0);
  const [shareState, setShareState] = useState<'idle' | 'sharing' | 'done'>('idle');

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setAnimatedScore(totalScore);
      return;
    }

    let frame = 0;
    const start = performance.now();
    const duration = 850;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setAnimatedScore(Number((totalScore * eased).toFixed(2)));
      if (t < 1) frame = requestAnimationFrame(step);
      else setAnimatedScore(totalScore);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [totalScore]);

  const showConfetti = Boolean(
    gamificationDelta?.justCompletedDailyGoal ||
      gamificationDelta?.leveledUp ||
      (gamificationDelta?.newlyUnlockedBadges?.length || 0) > 0
  );

  const percentileBeat = rankPrediction
    ? rankPrediction.estimatedPercentile
    : Math.min(99, Math.max(5, Number(((totalScore / Math.max(1, maxMarks)) * 88 + accuracy * 0.1).toFixed(1))));

  const handleShare = async () => {
    try {
      setShareState('sharing');
      await shareResultCard({
        studentName,
        testTitle,
        examLabel: rankPrediction?.examLabel || examLabel,
        score: totalScore,
        maxMarks,
        accuracy,
        percentileBeat,
        streakDays: gamificationDelta?.currentStreak,
        levelTitle: gamificationDelta?.levelInfo?.title,
      });
      setShareState('done');
      setTimeout(() => setShareState('idle'), 2500);
    } catch {
      setShareState('idle');
    }
  };

  return (
    <section
      aria-label="Test Completion Highlights"
      className="relative rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-950 via-slate-900 to-indigo-900 text-white p-4 sm:p-6 shadow-lg overflow-hidden w-full max-w-full min-w-0 print:hidden"
    >
      {/* Lightweight CSS Confetti when Daily Goal / Level Up / Badge unlocked */}
      {showConfetti && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <style>{`
            @keyframes abh-confetti-fall {
              0% { transform: translateY(-12px) rotate(0deg); opacity: 1; }
              100% { transform: translateY(240px) rotate(320deg); opacity: 0; }
            }
          `}</style>
          {CONFETTI_PIECES.map((c) => (
            <span
              key={c.id}
              style={{
                left: c.left,
                backgroundColor: c.color,
                animation: `abh-confetti-fall ${c.duration} ease-out ${c.delay} 1 forwards`,
              }}
              className="absolute top-0 w-2 h-3 rounded-xs opacity-0"
            />
          ))}
        </div>
      )}

      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Left: Animated Score + Outperformed % + XP/Streak Pills */}
        <div className="space-y-2.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-[11px] font-extrabold">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>
                You outperformed ~{percentileBeat}% of students{rankPrediction ? '' : ' (Est.)'}
              </span>
            </span>

            {gamificationDelta && (
              <>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/30 text-amber-200 text-[11px] font-extrabold">
                  <Sparkles className="w-3.5 h-3.5" />
                  +{gamificationDelta.xpEarned} XP
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-500/20 border border-orange-400/30 text-orange-200 text-[11px] font-extrabold">
                  <Flame className="w-3.5 h-3.5" />
                  {gamificationDelta.currentStreak}-Day Streak
                </span>
              </>
            )}
          </div>

          <div className="flex items-baseline gap-2.5 flex-wrap">
            <span className="text-3xl sm:text-5xl font-black tracking-tight text-white tabular-nums">
              {Number.isInteger(totalScore) ? Math.round(animatedScore) : animatedScore.toFixed(2)}
            </span>
            <span className="text-lg sm:text-2xl font-bold text-slate-400">/ {maxMarks}</span>
            {gamificationDelta?.justCompletedDailyGoal && (
              <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500 text-white text-xs font-black">
                Daily Goal Crushed! (+20 XP)
              </span>
            )}
            {gamificationDelta?.leveledUp && (
              <span className="px-2.5 py-0.5 rounded-lg bg-violet-500 text-white text-xs font-black">
                Level Up: {gamificationDelta.levelInfo.title}!
              </span>
            )}
          </div>

          {/* Newly Unlocked Badges */}
          {gamificationDelta && gamificationDelta.newlyUnlockedBadges.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {gamificationDelta.newlyUnlockedBadges.map((b) => (
                <span
                  key={b.key}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/10 border border-amber-300/30 text-amber-200 text-xs font-bold"
                >
                  <Award className="w-3.5 h-3.5 text-amber-300" />
                  Badge Unlocked: {b.title}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Right: Clear Next Actions + Shareable Card */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={shareState === 'sharing'}
            onClick={handleShare}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs sm:text-sm font-bold transition cursor-pointer"
          >
            {shareState === 'done' ? <Check className="w-4 h-4 text-emerald-300" /> : <Share2 className="w-4 h-4" />}
            <span>{shareState === 'done' ? 'Card Saved!' : 'Share Result'}</span>
          </button>
          {totalIncorrect > 0 && onRetryMistakes && (
            <button
              type="button"
              onClick={onRetryMistakes}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black transition shadow-sm cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Retry {totalIncorrect} Mistake{totalIncorrect === 1 ? '' : 's'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onNextTest}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-indigo-50 text-indigo-950 text-xs sm:text-sm font-black transition shadow-sm cursor-pointer"
          >
            <span>{nextTestLabel}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  );
}
