import { useEffect, useState } from 'react';
import { CalendarClock, Crown, Loader2, Medal, TrendingUp } from 'lucide-react';
import type { ExamCountdownAndSyllabus, LeaderboardPayload } from '../types';
import { fetchLeaderboardApi } from '../utils/api';
import { ACADEMIC_CLASS_OPTIONS, formatAcademicClassLabel } from '../utils/academicClasses';

export interface LeaderboardTrackOption {
  key: string;
  label: string;
}

interface CountdownAndLeaderboardProps {
  countdownSyllabus?: ExamCountdownAndSyllabus | null;
  examCategory?: string | null;
  academicClass?: string | null;
  availableTracks?: LeaderboardTrackOption[];
  isAdminView?: boolean;
  onLeaderboardLoaded?: (lb: LeaderboardPayload | null) => void;
}

function formatMarksVal(v?: number): string {
  const n = Number(v || 0);
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}

export default function CountdownAndLeaderboard({
  countdownSyllabus,
  examCategory,
  academicClass,
  availableTracks = [],
  isAdminView = false,
  onLeaderboardLoaded,
}: CountdownAndLeaderboardProps) {
  const [period, setPeriod] = useState<'daily' | 'weekly'>('daily');
  const [selectedTrack, setSelectedTrack] = useState<string>(examCategory || 'GATE');
  const [selectedClass, setSelectedClass] = useState<string>(academicClass || 'CLASS_12');
  const [didAutoFallback, setDidAutoFallback] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardPayload | null>(null);
  const [loadingLb, setLoadingLb] = useState(true);

  useEffect(() => {
    if (examCategory) {
      setSelectedTrack(examCategory);
      setDidAutoFallback(false);
    }
  }, [examCategory]);

  useEffect(() => {
    if (academicClass) {
      setSelectedClass(academicClass);
    }
  }, [academicClass]);

  useEffect(() => {
    let active = true;
    setLoadingLb(true);
    const classParam = isAdminView && selectedTrack === 'OTHER' ? selectedClass : undefined;
    fetchLeaderboardApi(period, selectedTrack, classParam)
      .then((res) => {
        if (!active) return;
        if (
          !isAdminView &&
          !didAutoFallback &&
          availableTracks.length > 1 &&
          (!res || res.totalParticipants === 0)
        ) {
          const alt = availableTracks.find((t) => t.key !== selectedTrack);
          if (alt) {
            setDidAutoFallback(true);
            setSelectedTrack(alt.key);
            return;
          }
        }
        setLeaderboard(res);
        onLeaderboardLoaded?.(res);
      })
      .finally(() => {
        if (active) setLoadingLb(false);
      });
    return () => {
      active = false;
    };
  }, [period, selectedTrack, selectedClass, isAdminView, didAutoFallback, availableTracks.length]);

  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const pct = countdownSyllabus?.syllabusPercent ?? 0;
  const dashOffset = circumference - (pct / 100) * circumference;

  return (
    <section
      aria-label="Exam Countdown, Syllabus Progress, and Leaderboard"
      className="grid grid-cols-1 lg:grid-cols-12 gap-2 sm:gap-2.5 w-full min-w-0"
    >
      {/* Left: Ultra-Compact Exam Countdown + Syllabus Progress Ring */}
      {countdownSyllabus && (
        <div className="lg:col-span-5 rounded-xl sm:rounded-2xl border border-slate-200 bg-white px-3 py-2 sm:p-3.5 shadow-2xs flex items-center justify-between gap-2.5 min-w-0">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[9px] font-extrabold uppercase tracking-wider">
                <CalendarClock className="w-2.5 h-2.5" />
                <span>{countdownSyllabus.examLabel}</span>
              </span>
              <span className="text-[10px] text-slate-500 font-medium">
                {countdownSyllabus.examDateLabel}
              </span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums leading-none">
                {countdownSyllabus.daysRemaining}
              </span>
              <span className="text-[11px] font-extrabold text-slate-600">Days Left</span>
              <span className="text-[10px] font-semibold text-emerald-700 truncate">
                · {countdownSyllabus.completedTests}/{countdownSyllabus.totalTests} tests
              </span>
            </div>
          </div>

          {/* Mini Syllabus Progress Ring */}
          <div className="relative w-12 h-12 sm:w-14 sm:h-14 shrink-0 flex items-center justify-center">
            <svg className="w-12 h-12 sm:w-14 sm:h-14 -rotate-90" viewBox="0 0 84 84">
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
              <span className="text-[11px] sm:text-xs font-black text-slate-900 tabular-nums leading-none">
                {pct}%
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Right: Daily / Weekly Leaderboard (First Name Only + Around Your Rank) */}
      <div
        className={`${
          countdownSyllabus ? 'lg:col-span-7' : 'lg:col-span-12'
        } rounded-xl sm:rounded-2xl border border-slate-200 bg-white px-3 py-2 sm:p-3.5 shadow-2xs space-y-2 min-w-0 max-w-full overflow-hidden`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Crown className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">
                {selectedTrack === 'IIT_JAM'
                  ? 'IIT JAM'
                  : selectedTrack === 'JEE_MAINS'
                  ? 'JEE Mains'
                  : selectedTrack === 'OTHER'
                  ? (isAdminView ? selectedClass : academicClass)
                    ? formatAcademicClassLabel(isAdminView ? selectedClass : academicClass)
                    : 'Boards'
                  : 'GATE'}{' '}
                Leaderboard
              </h3>
              <p className="text-[11px] text-slate-500">
                {isAdminView
                  ? `${leaderboard?.totalParticipants || 0} active students (Admin View)`
                  : leaderboard?.myRank
                  ? `Your Rank: #${leaderboard.myRank} of ${leaderboard.totalParticipants}`
                  : `${leaderboard?.totalParticipants || 0} active learners`}
              </p>
            </div>
          </div>

          {/* Period + Multi-Track + Admin Class Toggles */}
          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-1.5 w-full sm:w-auto max-w-full min-w-0">
            {availableTracks.length > 1 && (
              <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-0.5 text-[11px] font-bold max-w-full min-w-0">
                {availableTracks.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => {
                      setDidAutoFallback(true);
                      setSelectedTrack(t.key);
                    }}
                    className={`px-2 py-1 rounded-lg transition cursor-pointer whitespace-nowrap ${
                      selectedTrack === t.key
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between sm:justify-end gap-1.5 w-full sm:w-auto min-w-0">
              {isAdminView && selectedTrack === 'OTHER' && (
                <select
                  aria-label="Select Class for Leaderboard"
                  value={selectedClass}
                  onChange={(e) => setSelectedClass(e.target.value)}
                  className="rounded-xl bg-indigo-50 border border-indigo-200 px-2.5 py-1 text-[11px] font-extrabold text-indigo-800 outline-none cursor-pointer min-w-0 max-w-[160px]"
                >
                  {ACADEMIC_CLASS_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              )}

              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-bold shrink-0 ml-auto sm:ml-0">
                <button
                  type="button"
                  onClick={() => setPeriod('daily')}
                  className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                    period === 'daily' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Daily
                </button>
                <button
                  type="button"
                  onClick={() => setPeriod('weekly')}
                  className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                    period === 'weekly' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Weekly
                </button>
              </div>
            </div>
          </div>
        </div>

        {loadingLb ? (
          <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
            <span>Loading standings...</span>
          </div>
        ) : !leaderboard || leaderboard.aroundMe.length === 0 ? (
          <div className="py-3 px-3 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
            Complete a test {period === 'daily' ? 'today' : 'this week'} to claim #1 on the leaderboard!
          </div>
        ) : (
          <div className="space-y-1.5">
            {(leaderboard.pointsToNextRank ?? leaderboard.xpToNextRank) !== null && leaderboard.nextRankTargetName && (
              <div className="px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-900 flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>
                  Only <strong>{leaderboard.pointsToNextRank ?? leaderboard.xpToNextRank} pts</strong> behind{' '}
                  <strong>{leaderboard.nextRankTargetName}</strong> — 1 rank up!
                </span>
              </div>
            )}

            <div
              className={`divide-y divide-slate-100 rounded-xl border border-slate-200 ${
                isAdminView ? 'max-h-60 overflow-y-auto' : 'overflow-hidden'
              }`}
            >
              {leaderboard.aroundMe.map((row) => (
                <div
                  key={`${row.rank}_${row.firstName}`}
                  className={`px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs ${
                    row.isMe
                      ? 'bg-indigo-50/90 font-extrabold text-indigo-950'
                      : 'bg-white text-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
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
                  <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 tabular-nums">
                    <span className="text-[10px] font-bold text-slate-500 whitespace-nowrap">
                      {row.testsCount} {row.testsCount === 1 ? 'Test' : 'Tests'}
                    </span>
                    <span className="font-black text-indigo-700">
                      {row.totalMaxMarks !== undefined && row.totalMaxMarks > 0
                        ? `${formatMarksVal(row.totalScore)}/${formatMarksVal(row.totalMaxMarks)}`
                        : `${row.xp} XP`}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-extrabold">
                      {row.avgAccuracy}%
                    </span>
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
