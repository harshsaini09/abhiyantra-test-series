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

// Top-to-Bottom progression: Level 1 (Beginner) at top -> Level 6 (Grandmaster) at bottom
const RANK_TIERS: RankTierDef[] = [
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

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-6">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-600 hover:text-indigo-700 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Dashboard</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-[11px] font-extrabold text-indigo-700">
            <Mountain className="w-3.5 h-3.5" />
            XP Rank Ladder
          </span>
        </div>

        {/* Hero Summary Card */}
        <section className="rounded-2xl sm:rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-violet-950 text-white p-4 sm:p-6 shadow-lg space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-wider">
                  Level {currentLevel}
                </span>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight">{currentTitle}</h1>
              </div>
              <p className="text-xs text-indigo-200 font-semibold">
                {nextTitle
                  ? `${xpNeededForNext.toLocaleString('en-IN')} XP needed to reach ${nextTitle}`
                  : 'Highest Rank Conquered!'}
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-xl sm:text-3xl font-black text-amber-300 tabular-nums leading-none">
                {loading ? '...' : totalXp.toLocaleString('en-IN')}
              </p>
              <p className="text-[10px] font-bold text-indigo-300 uppercase tracking-wider mt-1">Total XP</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="h-2.5 w-full rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 via-pink-500 to-indigo-400 transition-all duration-700"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-semibold text-indigo-200">
              <span>{progressPct}% through Level {currentLevel}</span>
              <span>{nextTitle ? `Next: ${nextTitle}` : 'Max Level'}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/10 text-[10px] sm:text-[11px] font-bold text-indigo-100">
            <span className="text-indigo-300 uppercase tracking-wider mr-0.5">Earn XP:</span>
            <span className="px-2.5 py-0.5 rounded-full bg-white/10">+10 / Correct Q</span>
            <span className="px-2.5 py-0.5 rounded-full bg-white/10">+25 / Test</span>
            <span className="px-2.5 py-0.5 rounded-full bg-white/10">+50 / Full Mock</span>
            <span className="px-2.5 py-0.5 rounded-full bg-white/10">+20 / Daily Goal</span>
          </div>
        </section>

        {/* Zig-Zag S-Curve Ladder (Level 1 Top -> Level 6 Bottom, clean breathing room) */}
        <section className="pt-2 pb-1">
          {RANK_TIERS.map((tier, idx) => {
            const isUnlocked = totalXp >= tier.minXp;
            const isCurrent = currentLevel === tier.level;
            const nextTier = idx < RANK_TIERS.length - 1 ? RANK_TIERS[idx + 1] : null;

            // Connector goes DOWN from current tier (idx) to nextTier (idx + 1)
            let segmentFillPct = 0;
            let isActiveClimbSegment = false;
            if (nextTier) {
              if (totalXp >= nextTier.minXp) {
                segmentFillPct = 100;
              } else if (totalXp > tier.minXp) {
                const span = Math.max(1, nextTier.minXp - tier.minXp);
                segmentFillPct = Math.min(100, Math.max(0, Math.round(((totalXp - tier.minXp) / span) * 100)));
                isActiveClimbSegment = true;
              }
            }

            const startX = tier.side === 'right' ? 285 : 115;
            const endX = nextTier?.side === 'right' ? 285 : 115;
            // Draw path top-down (from tier -> nextTier) so progress fills downward as you scroll!
            const curveD = `M ${startX} 0 C ${startX} 30, ${endX} 30, ${endX} 60`;
            const xpRemaining = Math.max(0, tier.minXp - totalXp);
            const alignRight = tier.side === 'right';

            return (
              <div key={tier.level}>
                <div className={`flex ${alignRight ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`w-[86%] sm:w-[62%] rounded-2xl border p-3.5 sm:p-4 transition-all relative ${
                      isCurrent
                        ? `${tier.ring} border-indigo-400 ring-2 ring-indigo-500/25 shadow-md`
                        : isUnlocked
                        ? `${tier.ring} shadow-xs`
                        : 'bg-white/85 border-slate-200 opacity-85'
                    }`}
                  >
                    {isCurrent && (
                      <span className="absolute -top-2.5 left-3.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-600 text-white text-[9px] font-black uppercase tracking-wider shadow-xs">
                        <Sparkles className="w-2.5 h-2.5 text-amber-300" />
                        You Are Here
                      </span>
                    )}

                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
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
                        {nextTier && (
                          <p className="text-[10px] font-bold text-indigo-700 text-right">
                            {progressPct}% → {nextTier.title}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {nextTier && (
                  <div className="relative h-12 sm:h-16 w-full my-1">
                    <svg
                      viewBox="0 0 400 60"
                      preserveAspectRatio="none"
                      className="w-full h-full overflow-visible"
                      aria-hidden="true"
                    >
                      <defs>
                        <linearGradient id={`grad-${tier.level}`} x1="0%" y1="0%" x2="100%" y2="100%">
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
                          Climbing · {segmentFillPct}% → {nextTier.title}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>

        {/* Start Test CTA */}
        <Link
          to="/test-series"
          className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-extrabold shadow-md transition"
        >
          <Rocket className="w-4 h-4" />
          <span>Start a Test &amp; Earn XP</span>
        </Link>

        {/* Pace Estimator Calculator at the Bottom */}
        <section className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Rocket className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-black text-slate-900">XP Pace Estimator</h3>
                <p className="text-[11px] text-slate-500 font-medium">See how fast you can reach the next rank</p>
              </div>
            </div>
            <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
              {([1, 2, 3] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setTestsPerDay(n)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                    testsPerDay === n
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {n} test/day
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                Next Rank ({nextTitle || 'Maxed'})
              </p>
              <p className="text-sm font-black text-slate-900 mt-0.5">
                {nextTitle ? `~${daysToNext} ${daysToNext === 1 ? 'day' : 'days'}` : 'Conquered'}
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                At ~{xpPerDay} XP/day ({xpNeededForNext.toLocaleString('en-IN')} XP left)
              </p>
            </div>
            <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-3">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700">
                Grandmaster (7,500 XP)
              </p>
              <p className="text-sm font-black text-slate-900 mt-0.5">
                {xpToGrandmaster > 0 ? `~${daysToGrandmaster} days` : 'Conquered'}
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                {xpToGrandmaster > 0
                  ? `${xpToGrandmaster.toLocaleString('en-IN')} XP remaining`
                  : 'Top 1% Summit reached!'}
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
