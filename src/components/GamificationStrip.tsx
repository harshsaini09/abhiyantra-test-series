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
        className="grid grid-cols-2 md:grid-cols-3 gap-2 sm:gap-3 w-full min-w-0"
      >
        {/* 1. Daily Streak + Badges Tile */}
        <div className="rounded-2xl border border-orange-200/80 bg-gradient-to-br from-orange-50/90 via-white to-amber-50/60 p-2.5 sm:p-3.5 shadow-2xs flex flex-col justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`w-8 h-8 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 ${
                summary.currentStreak > 0
                  ? 'bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-400'
              }`}
            >
              <Flame className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-baseline gap-1">
                <span className="text-lg sm:text-2xl font-black text-slate-900 tabular-nums leading-none">
                  {summary.currentStreak}
                </span>
                <span className="text-[10px] sm:text-xs font-extrabold uppercase tracking-wide text-orange-700 truncate">
                  {summary.currentStreak === 1 ? 'Day' : 'Days'}
                </span>
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-600 mt-0.5 truncate">
                {summary.streakActiveToday
                  ? 'Active today'
                  : summary.canFreezeMissedDay
                  ? 'Save streak!'
                  : `Best: ${summary.longestStreak}d`}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-orange-100 text-[10px] sm:text-[11px]">
            {summary.canFreezeMissedDay ? (
              summary.isPro && summary.streakFreezesLeft > 0 ? (
                <button
                  type="button"
                  disabled={freezing}
                  onClick={handleUseFreeze}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white font-bold transition cursor-pointer disabled:opacity-50 truncate"
                >
                  <Shield className="w-3 h-3 shrink-0" />
                  <span className="truncate">{freezing ? '...' : `Freeze (${summary.streakFreezesLeft})`}</span>
                </button>
              ) : (
                <Link
                  to="/pricing"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold transition truncate"
                >
                  <Shield className="w-3 h-3 shrink-0" />
                  <span className="truncate">Freeze (Pro)</span>
                </Link>
              )
            ) : (
              <span className="text-slate-500 font-medium inline-flex items-center gap-1 truncate">
                <Shield className="w-3 h-3 text-sky-600 shrink-0" />
                <span className="truncate">
                  {summary.isPro ? `${summary.streakFreezesLeft} Freeze` : 'Pro Freeze'}
                </span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowBadgesModal(true)}
              className="inline-flex items-center gap-1 font-extrabold text-indigo-700 hover:text-indigo-900 cursor-pointer shrink-0"
            >
              <Award className="w-3 h-3" />
              <span>{earnedCount}/{summary.badges.length}</span>
            </button>
          </div>
          {freezeMsg && <p className="text-[10px] font-semibold text-sky-700 leading-tight">{freezeMsg}</p>}
        </div>

        {/* 2. XP & Level Progress Tile */}
        <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 via-white to-violet-50/50 p-2.5 sm:p-3.5 shadow-2xs flex flex-col justify-between gap-2 min-w-0">
          <div className="flex items-start justify-between gap-1.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1 flex-wrap">
                <span className="px-1.5 py-0.5 rounded-md text-[9px] sm:text-[10px] font-black uppercase tracking-wider bg-indigo-600 text-white">
                  Lvl {levelInfo.level}
                </span>
                <span className="text-xs sm:text-sm font-black text-slate-900 truncate">
                  {levelInfo.title}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-600 mt-1">
                <strong className="text-indigo-700 font-extrabold tabular-nums">
                  {summary.totalXp.toLocaleString('en-IN')} XP
                </strong>
              </p>
            </div>
            <Sparkles className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
          </div>

          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-full bg-indigo-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-violet-500 transition-all duration-500"
                style={{ width: `${levelInfo.progressPercent}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-slate-600">
              <span>{levelInfo.progressPercent}%</span>
              <span className="truncate">
                {levelInfo.nextLevelTitle
                  ? `${levelInfo.xpNeededForNext} to ${levelInfo.nextLevelTitle}`
                  : 'Max Level!'}
              </span>
            </div>
          </div>
        </div>

        {/* 3. Daily Goal Compact Bar */}
        <div className="col-span-2 md:col-span-1 rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/50 p-2.5 sm:p-3.5 shadow-2xs flex flex-col justify-between gap-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Target className="w-4 h-4 text-emerald-600 shrink-0" />
              <div className="min-w-0 flex items-baseline gap-1.5 flex-wrap">
                <span className="text-[11px] font-extrabold uppercase tracking-wide text-emerald-800">
                  Daily Goal
                </span>
                <span className="text-sm sm:text-base font-black text-slate-900 tabular-nums">
                  {dailyGoal.done}/{dailyGoal.target} Qs
                </span>
              </div>
            </div>

            {dailyGoal.completed ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black shrink-0">
                <CheckCircle2 className="w-3 h-3" />
                Done!
              </span>
            ) : (
              <Link
                to={quickPracticePath}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black transition shrink-0"
              >
                Practice
              </Link>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="h-1.5 w-full rounded-full bg-emerald-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
                style={{ width: `${dailyGoal.progressPercent}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-slate-500">
              <span>Target (~10m):</span>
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
                    {val}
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
