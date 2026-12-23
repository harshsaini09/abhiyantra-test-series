import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, CheckCircle2, Flame, Shield, Sparkles, Target, X } from 'lucide-react';
import type { GamificationSummary } from '../types';
import { updateDailyGoalApi, applyStreakFreezeApi } from '../utils/api';
import BadgesGrid from './BadgesGrid';

interface GamificationStripProps {
  summary: GamificationSummary;
  onUpdated: (next: GamificationSummary) => void;
  quickPracticePath: string;
}

export default function GamificationStrip({
  summary,
  onUpdated,
  quickPracticePath,
}: GamificationStripProps) {
  const [freezing, setFreezing] = useState(false);
  const [freezeMsg, setFreezeMsg] = useState<string | null>(null);
  const [updatingGoal, setUpdatingGoal] = useState(false);
  const [showBadgesModal, setShowBadgesModal] = useState(false);

  const earnedCount = summary.badges.filter((b) => b.earned).length;
  const { levelInfo, dailyGoal } = summary;

  const handleUseFreeze = async () => {
    try {
      setFreezing(true);
      setFreezeMsg(null);
      const res = await applyStreakFreezeApi();
      if (res.ok && res.summary) {
        onUpdated(res.summary);
        setFreezeMsg('Streak Freeze applied! Complete a test today to keep going.');
      } else {
        setFreezeMsg(res.error || 'Could not apply freeze.');
      }
    } finally {
      setFreezing(false);
    }
  };

  const handleChangeGoal = async (target: number) => {
    if (target === dailyGoal.target) return;
    try {
      setUpdatingGoal(true);
      const next = await updateDailyGoalApi(target);
      if (next) onUpdated(next);
    } finally {
      setUpdatingGoal(false);
    }
  };

  return (
    <>
      <section
        aria-label="Daily Streak, XP Level, and Daily Goal"
        className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4 w-full min-w-0"
      >
        {/* 1. Daily Streak Card */}
        <div className="rounded-2xl border border-orange-200/80 bg-gradient-to-br from-orange-50/90 via-white to-amber-50/60 p-4 shadow-2xs flex flex-col justify-between gap-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                  summary.currentStreak > 0
                    ? 'bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-400'
                }`}
              >
                <Flame className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl sm:text-3xl font-black text-slate-900 tabular-nums leading-none">
                    {summary.currentStreak}
                  </span>
                  <span className="text-xs font-extrabold uppercase tracking-wide text-orange-700">
                    {summary.currentStreak === 1 ? 'Day Streak' : 'Days Streak'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5 truncate">
                  {summary.streakActiveToday
                    ? 'Active today • Keep it up!'
                    : summary.canFreezeMissedDay
                    ? 'Missed yesterday — save your streak!'
                    : `Best: ${summary.longestStreak} days • Take 1 test today`}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-orange-100 text-[11px]">
            {summary.canFreezeMissedDay ? (
              summary.isPro && summary.streakFreezesLeft > 0 ? (
                <button
                  type="button"
                  disabled={freezing}
                  onClick={handleUseFreeze}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold transition cursor-pointer disabled:opacity-50"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>{freezing ? 'Freezing...' : `Use Streak Freeze (${summary.streakFreezesLeft} left)`}</span>
                </button>
              ) : (
                <Link
                  to="/pricing"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold transition"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Unlock Streak Freeze (Pro)</span>
                </Link>
              )
            ) : (
              <span className="text-slate-500 font-medium inline-flex items-center gap-1">
                <Shield className="w-3.5 h-3.5 text-sky-600" />
                {summary.isPro
                  ? `${summary.streakFreezesLeft} Streak Freeze${summary.streakFreezesLeft === 1 ? '' : 's'} ready`
                  : 'Pro includes Streak Freeze'}
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowBadgesModal(true)}
              className="inline-flex items-center gap-1 font-extrabold text-indigo-700 hover:text-indigo-900 cursor-pointer shrink-0"
            >
              <Award className="w-3.5 h-3.5" />
              <span>{earnedCount}/{summary.badges.length} Badges</span>
            </button>
          </div>
          {freezeMsg && <p className="text-[11px] font-semibold text-sky-700">{freezeMsg}</p>}
        </div>

        {/* 2. XP & Level Progress Card */}
        <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 via-white to-violet-50/50 p-4 shadow-2xs flex flex-col justify-between gap-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-600 text-white">
                  Lvl {levelInfo.level}
                </span>
                <span className="text-base sm:text-lg font-black text-slate-900 truncate">
                  {levelInfo.title}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 mt-0.5">
                <strong className="text-indigo-700 font-extrabold tabular-nums">
                  {summary.totalXp.toLocaleString('en-IN')} XP
                </strong>{' '}
                total earned
              </p>
            </div>
            <Sparkles className="w-5 h-5 text-indigo-500 shrink-0" />
          </div>

          <div className="space-y-1.5">
            <div className="h-2.5 w-full rounded-full bg-indigo-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-violet-500 transition-all duration-500"
                style={{ width: `${levelInfo.progressPercent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
              <span>{levelInfo.progressPercent}%</span>
              <span className="truncate">
                {levelInfo.nextLevelTitle
                  ? `${levelInfo.xpNeededForNext} XP to ${levelInfo.nextLevelTitle}`
                  : 'Max Level Reached!'}
              </span>
            </div>
          </div>
        </div>

        {/* 3. Daily Goal Card */}
        <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/50 p-4 shadow-2xs flex flex-col justify-between gap-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Target className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="text-xs font-extrabold uppercase tracking-wide text-emerald-800">
                  Daily Goal (~10 min)
                </span>
              </div>
              <p className="text-lg sm:text-xl font-black text-slate-900 tabular-nums mt-0.5">
                {dailyGoal.done}{' '}
                <span className="text-xs font-semibold text-slate-500">/ {dailyGoal.target} questions</span>
              </p>
            </div>

            {dailyGoal.completed ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-600 text-white text-[10px] font-black shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Done!
              </span>
            ) : (
              <Link
                to={quickPracticePath}
                className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black transition shrink-0"
              >
                Practice
              </Link>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="h-2.5 w-full rounded-full bg-emerald-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
                style={{ width: `${dailyGoal.progressPercent}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-slate-500">
              <span>Target:</span>
              <div className="flex items-center gap-1">
                {[10, 20, 30].map((val) => (
                  <button
                    key={val}
                    type="button"
                    disabled={updatingGoal}
                    onClick={() => handleChangeGoal(val)}
                    className={`px-2 py-0.5 rounded-md border transition cursor-pointer ${
                      dailyGoal.target === val
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300'
                    }`}
                  >
                    {val} Qs
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Badges Modal */}
      {showBadgesModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setShowBadgesModal(false)}
        >
          <div
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-3xl w-full max-h-[85dvh] overflow-y-auto p-4 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Award className="w-5 h-5 text-amber-500" />
                <h3 className="text-base sm:text-lg font-black text-slate-900">
                  Your Badges ({earnedCount}/{summary.badges.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowBadgesModal(false)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <BadgesGrid badges={summary.badges} />
          </div>
        </div>
      )}
    </>
  );
}
