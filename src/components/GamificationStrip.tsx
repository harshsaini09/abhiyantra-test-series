import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, CheckCircle2, Flame, Shield, Sparkles, Target, X } from 'lucide-react';
import type { BadgeStatus, GamificationSummary } from '../types';
import { updateDailyGoalApi, applyStreakFreezeApi } from '../utils/api';
import BadgesGrid from './BadgesGrid';
import BadgeUnlockCelebrationModal from './BadgeUnlockCelebrationModal';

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
  const [previewBadge, setPreviewBadge] = useState<BadgeStatus | null>(null);

  const triggerTestAnimation = () => {
    const sample =
      summary.badges.find((b) => b.key === 'STREAK_7' && b.earned) ||
      summary.badges.find((b) => b.earned) ||
      summary.badges[0];
    if (sample) setPreviewBadge(sample);
  };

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
        className="grid grid-cols-2 md:grid-cols-3 gap-1.5 sm:gap-2.5 w-full min-w-0"
      >
        {/* 1. Daily Streak + Badges Tile */}
        <div className="rounded-xl sm:rounded-2xl border border-orange-200/80 bg-gradient-to-br from-orange-50/90 via-white to-amber-50/60 p-2 sm:p-3 shadow-2xs flex flex-col justify-between gap-1.5 min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <div
              className={`w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl flex items-center justify-center shrink-0 ${
                summary.currentStreak > 0
                  ? 'bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-400'
              }`}
            >
              <Flame className="w-3.5 h-3.5 sm:w-4.5 sm:h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-baseline gap-1">
                <span className="text-base sm:text-xl font-black text-slate-900 tabular-nums leading-none">
                  {summary.currentStreak}
                </span>
                <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wide text-orange-700 truncate">
                  {summary.currentStreak === 1 ? 'Day' : 'Days'}
                </span>
              </div>
              <p className="text-[10px] text-slate-600 truncate">
                {summary.streakActiveToday
                  ? 'Active today'
                  : summary.canFreezeMissedDay
                  ? 'Save streak!'
                  : `Best: ${summary.longestStreak}d`}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-1 pt-1 border-t border-orange-100 text-[10px]">
            {summary.canFreezeMissedDay ? (
              summary.isPro && summary.streakFreezesLeft > 0 ? (
                <button
                  type="button"
                  disabled={freezing}
                  onClick={handleUseFreeze}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white font-bold transition cursor-pointer disabled:opacity-50 truncate"
                >
                  <Shield className="w-2.5 h-2.5 shrink-0" />
                  <span className="truncate">{freezing ? '...' : `Freeze (${summary.streakFreezesLeft})`}</span>
                </button>
              ) : (
                <Link
                  to="/pricing"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold transition truncate"
                >
                  <Shield className="w-2.5 h-2.5 shrink-0" />
                  <span className="truncate">Freeze (Pro)</span>
                </Link>
              )
            ) : (
              <span className="text-slate-500 font-medium inline-flex items-center gap-1 truncate">
                <Shield className="w-2.5 h-2.5 text-sky-600 shrink-0" />
                <span className="truncate">
                  {summary.isPro ? `${summary.streakFreezesLeft} Freeze` : 'Pro Freeze'}
                </span>
              </span>
            )}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={triggerTestAnimation}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-100 hover:bg-amber-200 text-amber-800 font-extrabold cursor-pointer"
                title="Preview Badge Unlock Animation"
              >
                <Sparkles className="w-2.5 h-2.5" />
                <span>Test</span>
              </button>
              <button
                type="button"
                onClick={() => setShowBadgesModal(true)}
                className="inline-flex items-center gap-0.5 font-extrabold text-indigo-700 hover:text-indigo-900 cursor-pointer shrink-0"
              >
                <Award className="w-3 h-3" />
                <span>{earnedCount}/{summary.badges.length}</span>
              </button>
            </div>
          </div>
          {freezeMsg && <p className="text-[10px] font-semibold text-sky-700 leading-tight">{freezeMsg}</p>}
        </div>

        {/* 2. XP & Level Progress Tile */}
        <div className="rounded-xl sm:rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 via-white to-violet-50/50 p-2 sm:p-3 shadow-2xs flex flex-col justify-between gap-1.5 min-w-0">
          <div className="flex items-start justify-between gap-1">
            <div className="min-w-0">
              <div className="flex items-center gap-1 flex-wrap">
                <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-indigo-600 text-white leading-none">
                  Lvl {levelInfo.level}
                </span>
                <span className="text-xs sm:text-sm font-black text-slate-900 truncate">
                  {levelInfo.title}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 mt-0.5">
                <strong className="text-indigo-700 font-extrabold tabular-nums">
                  {summary.totalXp.toLocaleString('en-IN')} XP
                </strong>
              </p>
            </div>
            <Sparkles className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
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
        <div className="col-span-2 md:col-span-1 rounded-xl sm:rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/50 p-2 sm:p-3 shadow-2xs flex flex-col justify-between gap-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Target className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <div className="min-w-0 flex items-baseline gap-1.5 flex-wrap">
                <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wide text-emerald-800">
                  Goal
                </span>
                <span className="text-xs sm:text-sm font-black text-slate-900 tabular-nums">
                  {dailyGoal.done}/{dailyGoal.target} Qs
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {[10, 20, 30].map((val) => (
                <button
                  key={val}
                  type="button"
                  disabled={updatingGoal}
                  onClick={() => handleChangeGoal(val)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition cursor-pointer ${
                    dailyGoal.target === val
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300'
                  }`}
                >
                  {val}
                </button>
              ))}
              {dailyGoal.completed ? (
                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-black ml-0.5">
                  <CheckCircle2 className="w-3 h-3" />
                  Done
                </span>
              ) : (
                <Link
                  to={quickPracticePath}
                  className="px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black transition ml-0.5"
                >
                  Practice
                </Link>
              )}
            </div>
          </div>

          <div className="h-1.5 w-full rounded-full bg-emerald-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
              style={{ width: `${dailyGoal.progressPercent}%` }}
            />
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
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white flex items-center justify-center shadow-xs">
                    <Award className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-black text-slate-900 leading-tight">
                      Your Badges ({earnedCount}/{summary.badges.length})
                    </h3>
                    <p className="text-[11px] font-semibold text-slate-500">
                      Unlock milestones across streaks, mocks &amp; accuracy
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={triggerTestAnimation}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Test Animation</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBadgesModal(false)}
                    className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 via-orange-500 to-indigo-600 transition-all duration-500"
                  style={{ width: `${Math.round((earnedCount / Math.max(1, summary.badges.length)) * 100)}%` }}
                />
              </div>
            </div>
            <BadgesGrid badges={summary.badges} />
          </div>
        </div>
      )}
      {previewBadge && (
        <BadgeUnlockCelebrationModal
          badges={[previewBadge]}
          onClose={() => setPreviewBadge(null)}
          onViewAll={() => {
            setPreviewBadge(null);
            setShowBadgesModal(true);
          }}
        />
      )}
    </>
  );
}
