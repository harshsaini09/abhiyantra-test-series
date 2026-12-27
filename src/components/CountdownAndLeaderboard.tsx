import { useEffect, useState } from 'react';
import { CalendarClock, Crown, Loader2, Medal, TrendingUp } from 'lucide-react';
import type { ExamCountdownAndSyllabus, LeaderboardPayload } from '../types';
import { fetchLeaderboardApi } from '../utils/api';

interface CountdownAndLeaderboardProps {
  countdownSyllabus?: ExamCountdownAndSyllabus | null;
  examCategory?: string | null;
  onLeaderboardLoaded?: (lb: LeaderboardPayload | null) => void;
}

export default function CountdownAndLeaderboard({
  countdownSyllabus,
  examCategory,
  onLeaderboardLoaded,
}: CountdownAndLeaderboardProps) {
  const [period, setPeriod] = useState<'weekly' | 'daily'>('weekly');
  const [leaderboard, setLeaderboard] = useState<LeaderboardPayload | null>(null);
  const [loadingLb, setLoadingLb] = useState(true);

  useEffect(() => {
    let active = true;
    setLoadingLb(true);
    fetchLeaderboardApi(period, examCategory)
      .then((res) => {
        if (!active) return;
        setLeaderboard(res);
        onLeaderboardLoaded?.(res);
      })
      .finally(() => {
        if (active) setLoadingLb(false);
      });
    return () => {
      active = false;
    };
  }, [period, examCategory]);

  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const pct = countdownSyllabus?.syllabusPercent ?? 0;
  const dashOffset = circumference - (pct / 100) * circumference;

  return (
    <section
      aria-label="Exam Countdown, Syllabus Progress, and Leaderboard"
      className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3 w-full min-w-0"
    >
      {/* Left: Compact Exam Countdown + Syllabus Progress Ring */}
      {countdownSyllabus && (
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 sm:p-4 shadow-2xs flex items-center justify-between gap-3 min-w-0">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-extrabold uppercase tracking-wider">
                <CalendarClock className="w-3 h-3" />
                <span>{countdownSyllabus.examLabel}</span>
              </span>
              <span className="text-[11px] text-slate-500 font-medium">
                {countdownSyllabus.examDateLabel}
              </span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl sm:text-3xl font-black text-slate-900 tabular-nums leading-none">
                {countdownSyllabus.daysRemaining}
              </span>
              <span className="text-xs font-extrabold text-slate-600">Days Left</span>
            </div>
            <p className="text-[11px] font-semibold text-emerald-700 truncate">
              {countdownSyllabus.completedTests}/{countdownSyllabus.totalTests} official tests done
            </p>
          </div>

          {/* Compact Syllabus Progress Ring */}
          <div className="relative w-16 h-16 sm:w-20 sm:h-20 shrink-0 flex items-center justify-center">
            <svg className="w-16 h-16 sm:w-20 sm:h-20 -rotate-90" viewBox="0 0 84 84">
              <circle
                cx="42"
                cy="42"
                r={radius}
                fill="none"
                stroke="#e2e8f0"
                strokeWidth="8"
              />
              <circle
                cx="42"
                cy="42"
                r={radius}
                fill="none"
                stroke="#4f46e5"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-all duration-700"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-xs sm:text-sm font-black text-slate-900 tabular-nums leading-none">
                {pct}%
              </span>
              <span className="text-[8px] font-bold uppercase tracking-wider text-slate-500 mt-0.5">
                Syllabus
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Right: Daily / Weekly Leaderboard (First Name Only + Around Your Rank) */}
      <div
        className={`${
          countdownSyllabus ? 'lg:col-span-7' : 'lg:col-span-12'
        } rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 sm:p-4 shadow-2xs space-y-2 min-w-0`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Crown className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">
                {leaderboard?.examCategory === 'IIT_JAM'
                  ? 'IIT JAM'
                  : leaderboard?.examCategory === 'JEE_MAINS'
                  ? 'JEE Mains'
                  : leaderboard?.examCategory === 'OTHER'
                  ? 'Boards'
                  : 'GATE'}{' '}
                Leaderboard
              </h3>
              <p className="text-[11px] text-slate-500">
                {leaderboard?.myRank
                  ? `Your Rank: #${leaderboard.myRank} of ${leaderboard.totalParticipants}`
                  : `${leaderboard?.totalParticipants || 0} active learners`}
              </p>
            </div>
          </div>

          {/* Period Toggle */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold shrink-0">
            <button
              type="button"
              onClick={() => setPeriod('weekly')}
              className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                period === 'weekly' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Weekly
            </button>
            <button
              type="button"
              onClick={() => setPeriod('daily')}
              className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                period === 'daily' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Daily
            </button>
          </div>
        </div>

        {loadingLb ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
            <span>Loading standings...</span>
          </div>
        ) : !leaderboard || leaderboard.aroundMe.length === 0 ? (
          <div className="py-4 px-3 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
            Complete a test {period === 'daily' ? 'today' : 'this week'} to claim #1 on the leaderboard!
          </div>
        ) : (
          <div className="space-y-1.5">
            {leaderboard.xpToNextRank !== null && leaderboard.nextRankTargetName && (
              <div className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-900 flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>
                  Only <strong>{leaderboard.xpToNextRank} XP</strong> behind{' '}
                  <strong>{leaderboard.nextRankTargetName}</strong> — 1 rank up!
                </span>
              </div>
            )}

            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
              {leaderboard.aroundMe.map((row) => (
                <div
                  key={`${row.rank}_${row.firstName}`}
                  className={`px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs ${
                    row.isMe
                      ? 'bg-indigo-50/90 font-extrabold text-indigo-950'
                      : 'bg-white text-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${
                        row.rank === 1
                          ? 'bg-amber-100 text-amber-800'
                          : row.rank === 2
                          ? 'bg-slate-200 text-slate-800'
                          : row.rank === 3
                          ? 'bg-orange-100 text-orange-800'
                          : row.isMe
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {row.rank <= 3 ? <Medal className="w-3.5 h-3.5" /> : `#${row.rank}`}
                    </span>
                    <span className="truncate">
                      {row.firstName} {row.isMe && <span className="text-[10px] text-indigo-600">(You)</span>}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 tabular-nums">
                    <span className="hidden sm:inline text-[11px] text-slate-500">
                      {row.avgAccuracy}% acc
                    </span>
                    <span className="font-black text-indigo-700">{row.xp} XP</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
