import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Flame, Sparkles, Target, TrendingUp } from 'lucide-react';
import type { GamificationSummary, LeaderboardPayload } from '../types';

interface NearMissNudgesProps {
  gamification?: GamificationSummary | null;
  leaderboard?: LeaderboardPayload | null;
  quickPracticePath: string;
}

export default function NearMissNudges({
  gamification,
  leaderboard,
  quickPracticePath,
}: NearMissNudgesProps) {
  if (!gamification) return null;

  const nudges: Array<{
    id: string;
    icon: ReactNode;
    text: string;
    tone: string;
    ctaLabel: string;
  }> = [];

  const goalLeft = Math.max(0, gamification.dailyGoal.target - gamification.dailyGoal.done);
  if (goalLeft > 0 && goalLeft <= 12) {
    nudges.push({
      id: 'goal-near',
      icon: <Target className="w-4 h-4 text-emerald-600 shrink-0" />,
      text: `Sirf ${goalLeft} question${goalLeft === 1 ? '' : 's'} aur — aaj ka Daily Goal complete (+20 XP bonus)!`,
      tone: 'bg-emerald-50 border-emerald-200 text-emerald-950',
      ctaLabel: 'Finish Goal',
    });
  }

  if (gamification.levelInfo.nextLevelTitle && gamification.levelInfo.xpNeededForNext <= 120) {
    nudges.push({
      id: 'level-near',
      icon: <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />,
      text: `Bas ${gamification.levelInfo.xpNeededForNext} XP aur — unlock Level ${gamification.levelInfo.level + 1} (${gamification.levelInfo.nextLevelTitle})!`,
      tone: 'bg-indigo-50 border-indigo-200 text-indigo-950',
      ctaLabel: 'Earn XP',
    });
  }

  if (gamification.currentStreak === 6 && !gamification.streakActiveToday) {
    nudges.push({
      id: 'streak-7-near',
      icon: <Flame className="w-4 h-4 text-orange-600 shrink-0" />,
      text: 'Complete 1 test today to hit a 7-Day Streak & unlock the 7-Day Streak badge!',
      tone: 'bg-orange-50 border-orange-200 text-orange-950',
      ctaLabel: 'Keep Streak',
    });
  }

  if (leaderboard?.xpToNextRank && leaderboard.xpToNextRank <= 80 && leaderboard.nextRankTargetName) {
    nudges.push({
      id: 'rank-near',
      icon: <TrendingUp className="w-4 h-4 text-amber-600 shrink-0" />,
      text: `Bas ${leaderboard.xpToNextRank} XP aur — ${leaderboard.nextRankTargetName} se 1 rank upar aane ke liye!`,
      tone: 'bg-amber-50 border-amber-200 text-amber-950',
      ctaLabel: 'Climb Rank',
    });
  }

  if (nudges.length === 0) return null;

  const top = nudges[0];
  return (
    <div
      className={`rounded-2xl border px-3.5 py-2.5 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs w-full min-w-0 ${top.tone}`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {top.icon}
        <p className="text-xs sm:text-sm font-bold leading-snug">{top.text}</p>
      </div>
      <Link
        to={quickPracticePath}
        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition shrink-0 self-start sm:self-auto"
      >
        <span>{top.ctaLabel}</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </Link>
    </div>
  );
}
