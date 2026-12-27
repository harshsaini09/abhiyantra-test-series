import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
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
  Trophy,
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
  perk: string;
  side: 'left' | 'right';
  icon: 'compass' | 'zap' | 'swords' | 'shield' | 'flame' | 'crown';
  gradient: string;
  ring: string;
  badgeBg: string;
  glow: string;
}

// Ordered Top (Summit Peak) -> Bottom (Base Camp) so climbing feels like ascending a mountain
const RANK_TIERS: RankTierDef[] = [
  {
    level: 6,
    title: 'Grandmaster',
    minXp: 7500,
    tagline: 'Peak of the Summit · Elite Top 1% Discipline',
    perk: 'Ultimate prestige crest across all tracks & leaderboards',
    side: 'right',
    icon: 'crown',
    gradient: 'from-amber-400 via-orange-500 to-rose-500',
    ring: 'border-amber-300 bg-gradient-to-br from-amber-50 via-yellow-50/80 to-orange-50',
    badgeBg: 'bg-amber-100 text-amber-800 border-amber-200',
    glow: 'shadow-amber-200/70',
  },
  {
    level: 5,
    title: 'Topper',
    minXp: 3500,
    tagline: 'High-Altitude Contender · Exam Ready',
    perk: 'Consistent high-accuracy & multi-mock mastery',
    side: 'left',
    icon: 'flame',
    gradient: 'from-purple-600 via-fuchsia-500 to-pink-500',
    ring: 'border-purple-300 bg-gradient-to-br from-purple-50 via-fuchsia-50/70 to-white',
    badgeBg: 'bg-purple-100 text-purple-800 border-purple-200',
    glow: 'shadow-purple-200/70',
  },
  {
    level: 4,
    title: 'Ranker',
    minXp: 1500,
    tagline: 'Serious Competitor · Momentum Locked In',
    perk: 'Strong daily habit & competitive leaderboard standing',
    side: 'right',
    icon: 'shield',
    gradient: 'from-indigo-600 via-violet-600 to-purple-600',
    ring: 'border-indigo-300 bg-gradient-to-br from-indigo-50 via-violet-50/70 to-white',
    badgeBg: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    glow: 'shadow-indigo-200/70',
  },
  {
    level: 3,
    title: 'Challenger',
    minXp: 600,
    tagline: 'Stepping Into Timed Exam Battles',
    perk: 'Building speed, accuracy & negative-mark control',
    side: 'left',
    icon: 'swords',
    gradient: 'from-cyan-500 via-blue-600 to-indigo-600',
    ring: 'border-cyan-300 bg-gradient-to-br from-cyan-50 via-sky-50/70 to-white',
    badgeBg: 'bg-cyan-100 text-cyan-800 border-cyan-200',
    glow: 'shadow-cyan-200/70',
  },
  {
    level: 2,
    title: 'Learner',
    minXp: 200,
    tagline: 'First Milestones Cleared',
    perk: 'Daily practice rhythm & concept clarity',
    side: 'right',
    icon: 'zap',
    gradient: 'from-emerald-500 via-teal-500 to-cyan-600',
    ring: 'border-emerald-300 bg-gradient-to-br from-emerald-50 via-teal-50/70 to-white',
    badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    glow: 'shadow-emerald-200/70',
  },
  {
    level: 1,
    title: 'Beginner',
    minXp: 0,
    tagline: 'Base Camp · Every Topper Started Here',
    perk: 'Take your first test to ignite your ascent',
    side: 'left',
    icon: 'compass',
    gradient: 'from-slate-600 to-slate-800',
    ring: 'border-slate-300 bg-gradient-to-br from-slate-50 via-white to-sky-50/40',
    badgeBg: 'bg-slate-100 text-slate-700 border-slate-200',
    glow: 'shadow-slate-200/70',
  },
];

function TierIcon({ icon, className }: { icon: RankTierDef['icon']; className?: string }) {
  const cls = className || 'w-6 h-6 text-white';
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

  // Pace estimator (~140 XP per typical 15-Q test with daily goal)
  const xpPerDay = testsPerDay * 140;
  const daysToNext = nextTitle ? Math.max(1, Math.ceil(xpNeededForNext / xpPerDay)) : 0;
  const xpToGrandmaster = Math.max(0, 7500 - totalXp);
  const daysToGrandmaster = xpToGrandmaster > 0 ? Math.max(1, Math.ceil(xpToGrandmaster / xpPerDay)) : 0;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Top Back Navigation */}
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-600 hover:text-indigo-700 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Dashboard</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-[11px] font-extrabold text-indigo-700">
            <Mountain className="w-3.5 h-3.5" />
            XP Ascent Ladder
          </span>
        </div>

        {/* Hero Command Card */}
        <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-violet-950 text-white p-5 sm:p-7 shadow-xl relative overflow-hidden">
          <div className="pointer-events-none absolute -top-20 -right-16 w-64 h-64 rounded-full bg-indigo-500/20 blur-3xl" />
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="space-y-2.5 min-w-0">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                <Trophy className="w-3.5 h-3.5" />
                Current Standing · Level {currentLevel}
              </div>
              <div className="flex items-baseline gap-3 flex-wrap">
                <h1 className="text-2xl sm:text-4xl font-black tracking-tight">{currentTitle}</h1>
                <span className="text-lg sm:text-2xl font-black text-indigo-300 tabular-nums">
                  {loading ? '...' : `${totalXp.toLocaleString('en-IN')} XP`}
                </span>
              </div>
              <div className="max-w-md space-y-1.5">
                <div className="h-2.5 w-full rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 via-pink-500 to-indigo-400 transition-all duration-700"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs font-semibold text-indigo-200">
                  <span>{progressPct}% through Level {currentLevel}</span>
                  <span>
                    {nextTitle
                      ? `${xpNeededForNext.toLocaleString('en-IN')} XP to ${nextTitle}`
                      : 'Summit Conquered!'}
                  </span>
                </div>
              </div>
            </div>

            {/* Interactive Pace Estimator */}
            <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-4 sm:min-w-[270px] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-200 flex items-center gap-1.5">
                  <Rocket className="w-3.5 h-3.5 text-amber-300" />
                  Rank Pace Simulator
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
              <div className="text-xs text-slate-200 space-y-1">
                {nextTitle ? (
                  <p>
                    At <strong className="text-white">{testsPerDay} test/day</strong> (~{xpPerDay} XP): reach{' '}
                    <strong className="text-amber-300">{nextTitle}</strong> in{' '}
                    <strong className="text-white">~{daysToNext} {daysToNext === 1 ? 'day' : 'days'}</strong>.
                  </p>
                ) : (
                  <p className="text-amber-300 font-bold">You have reached the highest rank: Grandmaster!</p>
                )}
                {xpToGrandmaster > 0 && (
                  <p className="text-[11px] text-indigo-200">
                    Summit (Grandmaster): <strong className="text-white">~{daysToGrandmaster} days</strong> ({xpToGrandmaster.toLocaleString('en-IN')} XP left)
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* How to Earn XP */}
          <div className="relative z-10 mt-5 pt-4 border-t border-white/10 flex flex-wrap items-center gap-2 text-[11px] font-bold text-indigo-100">
            <span className="text-indigo-300 uppercase tracking-wider text-[10px] font-extrabold mr-1">Earn XP:</span>
            <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/10">+10 XP / Correct Q</span>
            <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/10">+25 XP / Test</span>
            <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/10">+50 XP / Full Mock</span>
            <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/10">+20 XP / Daily Goal</span>
          </div>
        </section>

        {/* Serpentine S-Curve Winding Ladder (Level 6 Peak -> Level 1 Base) */}
        <section className="relative py-2">
          <div className="space-y-0">
            {RANK_TIERS.map((tier, idx) => {
              const isUnlocked = totalXp >= tier.minXp;
              const isCurrent = currentLevel === tier.level;
              const nextUpperTier = idx > 0 ? RANK_TIERS[idx - 1] : null; // Higher rank above this one
              const lowerTier = idx < RANK_TIERS.length - 1 ? RANK_TIERS[idx + 1] : null;

              // Connector goes FROM this tier (idx) DOWN TO lowerTier (idx + 1)
              // Compute how much of the connector between lowerTier and this tier is filled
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

              // S-curve coordinates in a 400x84 viewBox:
              // If current tier is 'right' (x=300) and lowerTier is 'left' (x=100) -> curve from (300,0) to (100,84)
              // If current tier is 'left' (x=100) and lowerTier is 'right' (x=300) -> curve from (100,0) to (300,84)
              const startX = tier.side === 'right' ? 300 : 100;
              const endX = lowerTier?.side === 'right' ? 300 : 100;
              // Draw path bottom-up (from lowerTier -> upper tier) so strokeDashoffset fills upward as you climb!
              const curveD = `M ${endX} 84 C ${endX} 42, ${startX} 42, ${startX} 0`;

              const xpRemaining = Math.max(0, tier.minXp - totalXp);
              const alignRight = tier.side === 'right';

              return (
                <div key={tier.level} className="relative">
                  {/* Station Row */}
                  <div
                    className={`flex flex-col md:flex-row items-stretch md:items-center ${
                      alignRight ? 'md:justify-end' : 'md:justify-start'
                    }`}
                  >
                    <div
                      className={`w-full md:w-[56%] rounded-3xl border-2 p-4 sm:p-5 transition-all relative ${
                        isCurrent
                          ? `${tier.ring} ring-4 ring-indigo-500/20 shadow-xl ${tier.glow}`
                          : isUnlocked
                          ? `${tier.ring} shadow-md`
                          : 'bg-white/75 border-slate-200/90 opacity-85'
                      }`}
                    >
                      {isCurrent && (
                        <div className="absolute -top-3 left-5 inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-black uppercase tracking-wider shadow-md">
                          <Sparkles className="w-3 h-3 text-amber-300" />
                          <span>You Are Here</span>
                        </div>
                      )}

                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div
                            className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br ${
                              isUnlocked ? tier.gradient : 'from-slate-300 to-slate-400'
                            } flex items-center justify-center shrink-0 shadow-md ring-2 ring-white`}
                          >
                            <TierIcon icon={tier.icon} className="w-6 h-6 sm:w-7 sm:h-7 text-white" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                                Level {tier.level}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                                  isUnlocked
                                    ? tier.badgeBg
                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                              >
                                {tier.minXp.toLocaleString('en-IN')} XP
                              </span>
                            </div>
                            <h2 className="text-lg sm:text-xl font-black text-slate-900 leading-tight mt-0.5">
                              {tier.title}
                            </h2>
                            <p className="text-xs font-semibold text-slate-600 mt-0.5">{tier.tagline}</p>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {isUnlocked ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">{isCurrent ? 'Active' : 'Conquered'}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold">
                              <Lock className="w-3.5 h-3.5" />
                              <span>{xpRemaining.toLocaleString('en-IN')} XP</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 pt-2.5 border-t border-slate-200/70 flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-600">
                        <span className="inline-flex items-center gap-1.5">
                          <Award className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                          <span>{tier.perk}</span>
                        </span>
                        {isCurrent && nextUpperTier && (
                          <span className="text-indigo-700 font-extrabold shrink-0">
                            {progressPct}% → {nextUpperTier.title}
                          </span>
                        )}
                      </div>

                      {isCurrent && (
                        <div className="mt-2 h-1.5 w-full rounded-full bg-indigo-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-600 via-violet-500 to-amber-500 transition-all duration-700"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Winding S-Curve SVG Connector to the lower rank */}
                  {lowerTier && (
                    <div className="relative h-14 sm:h-20 w-full flex items-center justify-center my-0.5">
                      <svg
                        viewBox="0 0 400 84"
                        preserveAspectRatio="none"
                        className="w-full h-full overflow-visible"
                        aria-hidden="true"
                      >
                        <defs>
                          <linearGradient id={`grad-${tier.level}`} x1="0%" y1="100%" x2="100%" y2="0%">
                            <stop offset="0%" stopColor="#4f46e5" />
                            <stop offset="50%" stopColor="#9333ea" />
                            <stop offset="100%" stopColor="#f59e0b" />
                          </linearGradient>
                        </defs>
                        {/* Base dashed track */}
                        <path
                          d={curveD}
                          fill="none"
                          stroke="#cbd5e1"
                          strokeWidth="4"
                          strokeDasharray="7 7"
                          strokeLinecap="round"
                        />
                        {/* Filled ascending progress track */}
                        {segmentFillPct > 0 && (
                          <path
                            d={curveD}
                            pathLength={100}
                            fill="none"
                            stroke={`url(#grad-${tier.level})`}
                            strokeWidth="5"
                            strokeLinecap="round"
                            strokeDasharray="100"
                            strokeDashoffset={100 - segmentFillPct}
                          />
                        )}
                      </svg>

                      {isActiveClimbSegment && (
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          <span className="px-3 py-1 rounded-full bg-white border-2 border-indigo-500 shadow-md text-[10px] font-black text-indigo-700">
                            Climbing · {segmentFillPct}% to {tier.title}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Bottom CTA */}
        <div className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs">
          <div className="text-center sm:text-left">
            <p className="text-sm font-black text-slate-900">Ready to climb to the next rank?</p>
            <p className="text-xs font-medium text-slate-500">
              Every question you solve in Exam or Practice mode pushes you higher on the ladder.
            </p>
          </div>
          <Link
            to="/test-series"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-extrabold shadow-sm transition shrink-0"
          >
            <Rocket className="w-4 h-4" />
            <span>Start a Test &amp; Earn XP</span>
          </Link>
        </div>
      </main>
    </div>
  );
}
