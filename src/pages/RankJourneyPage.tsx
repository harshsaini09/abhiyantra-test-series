import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Compass,
  Crown,
  Flame,
  Lock,
  Mountain,
  Rocket,
  Shield,
  Sparkles,
  Swords,
  Zap,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { fetchGamificationSummaryApi } from '../utils/api';
import type { GamificationSummary } from '../types';

interface RankTierDef {
  level: number;
  title: string;
  minXp: number;
  tagline: string;
  side: 'left' | 'right';
  icon: 'compass' | 'zap' | 'swords' | 'shield' | 'flame' | 'crown';
  gradient: string;
  ring: string;
  badgeBg: string;
}

const RANK_TIERS: RankTierDef[] = [
  {
    level: 6,
    title: 'Grandmaster',
    minXp: 7500,
    tagline: 'Summit Peak · Elite Top 1% Consistency',
    side: 'right',
    icon: 'crown',
    gradient: 'from-amber-400 via-orange-500 to-rose-500',
    ring: 'border-amber-300 bg-gradient-to-br from-amber-50 to-orange-50/70',
    badgeBg: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  {
    level: 5,
    title: 'Topper',
    minXp: 3500,
    tagline: 'Exam Ready · High-Accuracy Mastery',
    side: 'left',
    icon: 'flame',
    gradient: 'from-purple-600 via-fuchsia-500 to-pink-500',
    ring: 'border-purple-300 bg-gradient-to-br from-purple-50 to-fuchsia-50/60',
    badgeBg: 'bg-purple-100 text-purple-800 border-purple-200',
  },
  {
    level: 4,
    title: 'Ranker',
    minXp: 1500,
    tagline: 'Competitive Rhythm · Strong Daily Habit',
    side: 'right',
    icon: 'shield',
    gradient: 'from-indigo-600 via-violet-600 to-purple-600',
    ring: 'border-indigo-300 bg-gradient-to-br from-indigo-50 to-violet-50/60',
    badgeBg: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  },
  {
    level: 3,
    title: 'Challenger',
    minXp: 600,
    tagline: 'Timed Exam Battles · Accuracy Focus',
    side: 'left',
    icon: 'swords',
    gradient: 'from-cyan-500 via-blue-600 to-indigo-600',
    ring: 'border-cyan-300 bg-gradient-to-br from-cyan-50 to-sky-50/60',
    badgeBg: 'bg-cyan-100 text-cyan-800 border-cyan-200',
  },
  {
    level: 2,
    title: 'Learner',
    minXp: 200,
    tagline: 'First Milestones · Building Momentum',
    side: 'right',
    icon: 'zap',
    gradient: 'from-emerald-500 via-teal-500 to-cyan-600',
    ring: 'border-emerald-300 bg-gradient-to-br from-emerald-50 to-teal-50/60',
    badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  {
    level: 1,
    title: 'Beginner',
    minXp: 0,
    tagline: 'Base Camp · Every Topper Starts Here',
    side: 'left',
    icon: 'compass',
    gradient: 'from-slate-600 to-slate-800',
    ring: 'border-slate-300 bg-white',
    badgeBg: 'bg-slate-100 text-slate-700 border-slate-200',
  },
];

function TierIcon({ icon }: { icon: RankTierDef['icon'] }) {
  const cls = 'w-5 h-5 text-white';
  if (icon === 'crown') return <Crown className={cls} />;
  if (icon === 'flame') return <Flame className={cls} />;
  if (icon === 'shield') return <Shield className={cls} />;
  if (icon === 'swords') return <Swords className={cls} />;
  if (icon === 'zap') return <Zap className={cls} />;
  return <Compass className={cls} />;
}

export default function RankJourneyPage() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<GamificationSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [testsPerDay, setTestsPerDay] = useState<1 | 2 | 3>(1);

  useEffect(() => {
    let cancelled = false;
    if (!user) {
      setLoading(false);
      return;
    }
    fetchGamificationSummaryApi()
      .then((res) => {
        if (!cancelled) {
          setSummary(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const totalXp = summary?.totalXp ?? 0;
  const currentLevel = summary?.levelInfo.level ?? 1;
  const currentTitle = summary?.levelInfo.title ?? 'Beginner';
  const nextTitle = summary?.levelInfo.nextLevelTitle ?? null;
  const xpNeededForNext = summary?.levelInfo.xpNeededForNext ?? 200;
  const progressPct = summary?.levelInfo.progressPercent ?? 0;

  const xpPerDay = testsPerDay * 140;
  const daysToNext = nextTitle ? Math.max(1, Math.ceil(xpNeededForNext / xpPerDay)) : 0;
  const xpToGrandmaster = Math.max(0, 7500 - totalXp);
  const daysToGrandmaster = xpToGrandmaster > 0 ? Math.max(1, Math.ceil(xpToGrandmaster / xpPerDay)) : 0;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-3xl w-full mx-auto px-3.5 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-5">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-indigo-700 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Dashboard</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[11px] font-extrabold text-indigo-700">
            <Mountain className="w-3.5 h-3.5" />
            XP Ascent Ladder
          </span>
        </div>

        {/* Balanced Hero Card */}
        <section className="rounded-2xl sm:rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-violet-950 text-white p-4 sm:p-5 shadow-lg space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-wider">
                  Level {currentLevel}
                </span>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight">{currentTitle}</h1>
                <span className="text-sm sm:text-base font-black text-amber-300 tabular-nums">
                  · {loading ? '...' : `${totalXp.toLocaleString('en-IN')} XP`}
                </span>
              </div>

              <div className="space-y-1 max-w-md">
                <div className="h-2 w-full rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 via-pink-500 to-indigo-400 transition-all duration-700"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-indigo-200">
                  <span>{progressPct}% completed</span>
                  <span>
                    {nextTitle
                      ? `${xpNeededForNext.toLocaleString('en-IN')} XP to ${nextTitle}`
                      : 'Summit Conquered!'}
                  </span>
                </div>
              </div>
            </div>

            {/* Interactive Pace Simulator */}
            <div className="rounded-xl bg-white/10 border border-white/15 p-3 sm:min-w-[250px] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-200 flex items-center gap-1">
                  <Rocket className="w-3 h-3 text-amber-300" />
                  Pace Estimator
                </span>
                <div className="inline-flex rounded-lg bg-slate-900/60 p-0.5 border border-white/10">
                  {([1, 2, 3] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setTestsPerDay(n)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold transition cursor-pointer ${
                        testsPerDay === n ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {n}/day
                    </button>
                  ))}
                </div>
              </div>
              <div className="text-[11px] text-slate-200 leading-snug space-y-0.5">
                {nextTitle ? (
                  <p>
                    <strong className="text-white">~{xpPerDay} XP/day:</strong>{' '}
                    <strong className="text-amber-300">{nextTitle}</strong> in{' '}
                    <strong className="text-white">~{daysToNext} {daysToNext === 1 ? 'day' : 'days'}</strong>
                  </p>
                ) : (
                  <p className="text-amber-300 font-bold">Highest rank reached!</p>
                )}
                {xpToGrandmaster > 0 && (
                  <p className="text-indigo-200">
                    Grandmaster: <strong className="text-white">~{daysToGrandmaster} days</strong> ({xpToGrandmaster.toLocaleString('en-IN')} XP left)
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-white/10 text-[10px] font-bold text-indigo-100">
            <span className="text-indigo-300 uppercase tracking-wider mr-0.5">Earn:</span>
            <span className="px-2 py-0.5 rounded-full bg-white/10">+10 XP / Correct Q</span>
            <span className="px-2 py-0.5 rounded-full bg-white/10">+25 XP / Test</span>
            <span className="px-2 py-0.5 rounded-full bg-white/10">+50 XP / Full Mock</span>
            <span className="px-2 py-0.5 rounded-full bg-white/10">+20 XP / Daily Goal</span>
          </div>
        </section>

        {/* Zig-Zag S-Curve Ladder (Rich Info + Clean Proportions) */}
        <section className="py-1">
          {RANK_TIERS.map((tier, idx) => {
            const isUnlocked = totalXp >= tier.minXp;
            const isCurrent = currentLevel === tier.level;
            const nextUpperTier = idx > 0 ? RANK_TIERS[idx - 1] : null;
            const lowerTier = idx < RANK_TIERS.length - 1 ? RANK_TIERS[idx + 1] : null;

            let segmentFillPct = 0;
            let isActiveClimbSegment = false;
            if (lowerTier) {
              if (totalXp >= tier.minXp) {
                segmentFillPct = 100;
              } else if (totalXp > lowerTier.minXp) {
                const span = Math.max(1, tier.minXp - lowerTier.minXp);
                segmentFillPct = Math.min(100, Math.max(0, Math.round(((totalXp - lowerTier.minXp) / span) * 100)));
                isActiveClimbSegment = true;
              }
            }

            const startX = tier.side === 'right' ? 285 : 115;
            const endX = lowerTier?.side === 'right' ? 285 : 115;
            const curveD = `M ${endX} 52 C ${endX} 26, ${startX} 26, ${startX} 0`;
            const xpRemaining = Math.max(0, tier.minXp - totalXp);
            const alignRight = tier.side === 'right';

            return (
              <div key={tier.level}>
                <div className={`flex ${alignRight ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`w-[86%] sm:w-[62%] rounded-2xl border p-3 sm:p-4 transition-all relative ${
                      isCurrent
                        ? `${tier.ring} border-indigo-400 ring-2 ring-indigo-500/25 shadow-md`
                        : isUnlocked
                        ? `${tier.ring} shadow-xs`
                        : 'bg-white/80 border-slate-200 opacity-85'
                    }`}
                  >
                    {isCurrent && (
                      <span className="absolute -top-2.5 left-3.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[9px] font-black uppercase tracking-wider shadow-xs">
                        <Sparkles className="w-2.5 h-2.5 text-amber-300" />
                        You Are Here
                      </span>
                    )}

                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-br ${
                            isUnlocked ? tier.gradient : 'from-slate-300 to-slate-400'
                          } flex items-center justify-center shrink-0 shadow-xs`}
                        >
                          <TierIcon icon={tier.icon} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-black uppercase text-slate-500">Lvl {tier.level}</span>
                            <h2 className="text-sm sm:text-base font-black text-slate-900">{tier.title}</h2>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold border ${
                                isUnlocked ? tier.badgeBg : 'bg-slate-100 text-slate-500 border-slate-200'
                              }`}
                            >
                              {tier.minXp.toLocaleString('en-IN')} XP
                            </span>
                          </div>
                          <p className="text-[11px] font-medium text-slate-600 truncate mt-0.5">{tier.tagline}</p>
                        </div>
                      </div>

                      <div className="shrink-0">
                        {isUnlocked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>{isCurrent ? 'Active' : 'Done'}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">
                            <Lock className="w-2.5 h-2.5" />
                            <span>{xpRemaining.toLocaleString('en-IN')} XP</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {isCurrent && (
                      <div className="mt-2.5 space-y-1">
                        <div className="h-1.5 w-full rounded-full bg-indigo-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-600 via-violet-500 to-amber-500 transition-all duration-700"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                        {nextUpperTier && (
                          <p className="text-[10px] font-bold text-indigo-700 text-right">
                            {progressPct}% → {nextUpperTier.title}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {lowerTier && (
                  <div className="relative h-9 sm:h-12 w-full">
                    <svg
                      viewBox="0 0 400 52"
                      preserveAspectRatio="none"
                      className="w-full h-full overflow-visible"
                      aria-hidden="true"
                    >
                      <defs>
                        <linearGradient id={`grad-${tier.level}`} x1="0%" y1="100%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#4f46e5" />
                          <stop offset="100%" stopColor="#f59e0b" />
                        </linearGradient>
                      </defs>
                      <path
                        d={curveD}
                        fill="none"
                        stroke="#cbd5e1"
                        strokeWidth="3.5"
                        strokeDasharray="6 6"
                        strokeLinecap="round"
                      />
                      {segmentFillPct > 0 && (
                        <path
                          d={curveD}
                          pathLength={100}
                          fill="none"
                          stroke={`url(#grad-${tier.level})`}
                          strokeWidth="4.5"
                          strokeLinecap="round"
                          strokeDasharray="100"
                          strokeDashoffset={100 - segmentFillPct}
                        />
                      )}
                    </svg>

                    {isActiveClimbSegment && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <span className="px-2.5 py-0.5 rounded-full bg-white border border-indigo-400 shadow-xs text-[10px] font-black text-indigo-700">
                          Climbing · {segmentFillPct}% → {tier.title}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>

        {/* Bottom CTA */}
        <Link
          to="/test-series"
          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-extrabold shadow-sm transition"
        >
          <Rocket className="w-4 h-4" />
          <span>Start a Test &amp; Earn XP</span>
        </Link>
      </main>
    </div>
  );
}
