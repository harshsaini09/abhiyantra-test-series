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
  perk: string;
  side: 'left' | 'right';
  icon: 'compass' | 'zap' | 'swords' | 'shield' | 'flame' | 'crown';
  rimGradient: string;
  cardSurface: string;
  badgeBg: string;
  glowColor: string;
}

const RANK_TIERS: RankTierDef[] = [
  {
    level: 1,
    title: 'Beginner',
    minXp: 0,
    tagline: 'Base Camp · Every Topper Starts Here',
    perk: 'Unlocks your personal XP Journey & daily goal tracking.',
    side: 'left',
    icon: 'compass',
    rimGradient: 'from-slate-400 via-slate-600 to-slate-800',
    cardSurface: 'border-slate-200/90 bg-white/95',
    badgeBg: 'bg-slate-100 text-slate-700 border-slate-200',
    glowColor: 'shadow-slate-300/40',
  },
  {
    level: 2,
    title: 'Learner',
    minXp: 200,
    tagline: 'First Milestones · Building Momentum',
    perk: 'Marks your first consistent practice streak.',
    side: 'right',
    icon: 'zap',
    rimGradient: 'from-emerald-400 via-teal-500 to-cyan-600',
    cardSurface: 'border-emerald-200 bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/60',
    badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    glowColor: 'shadow-emerald-200/60',
  },
  {
    level: 3,
    title: 'Challenger',
    minXp: 600,
    tagline: 'Timed Exam Battles · Accuracy Focus',
    perk: 'Proves speed & negative-mark discipline under pressure.',
    side: 'left',
    icon: 'swords',
    rimGradient: 'from-cyan-400 via-blue-500 to-indigo-600',
    cardSurface: 'border-cyan-200 bg-gradient-to-br from-cyan-50/90 via-white to-sky-50/60',
    badgeBg: 'bg-cyan-100 text-cyan-800 border-cyan-200',
    glowColor: 'shadow-cyan-200/60',
  },
  {
    level: 4,
    title: 'Ranker',
    minXp: 1500,
    tagline: 'Competitive Rhythm · Strong Daily Habit',
    perk: 'Top-tier consistency across daily & weekly leaderboards.',
    side: 'right',
    icon: 'shield',
    rimGradient: 'from-indigo-400 via-violet-600 to-purple-700',
    cardSurface: 'border-indigo-200 bg-gradient-to-br from-indigo-50/90 via-white to-violet-50/70',
    badgeBg: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    glowColor: 'shadow-indigo-300/60',
  },
  {
    level: 5,
    title: 'Topper',
    minXp: 3500,
    tagline: 'Exam Ready · High-Accuracy Mastery',
    perk: 'Elite exam-mode command & multi-mock endurance.',
    side: 'left',
    icon: 'flame',
    rimGradient: 'from-purple-500 via-fuchsia-500 to-pink-500',
    cardSurface: 'border-purple-200 bg-gradient-to-br from-purple-50/90 via-white to-fuchsia-50/70',
    badgeBg: 'bg-purple-100 text-purple-800 border-purple-200',
    glowColor: 'shadow-purple-300/60',
  },
  {
    level: 6,
    title: 'Grandmaster',
    minXp: 7500,
    tagline: 'Summit Peak · Elite Top 1% Consistency',
    perk: 'The Golden Crown — highest prestige on Abhiyantra.',
    side: 'right',
    icon: 'crown',
    rimGradient: 'from-amber-300 via-orange-500 to-rose-500',
    cardSurface: 'border-amber-300 bg-gradient-to-br from-amber-50/95 via-yellow-50/70 to-orange-50/80',
    badgeBg: 'bg-amber-100 text-amber-800 border-amber-200',
    glowColor: 'shadow-amber-300/70',
  },
];

function TierIcon({ icon, size = 'md' }: { icon: RankTierDef['icon']; size?: 'md' | 'lg' }) {
  const cls = size === 'lg' ? 'w-7 h-7 sm:w-8 sm:h-8 text-white drop-shadow' : 'w-5 h-5 text-white drop-shadow-xs';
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
  const [previewLevel, setPreviewLevel] = useState<number | null>(null);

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
  const currentTierObj = RANK_TIERS.find((t) => t.level === currentLevel) || RANK_TIERS[0];

  const xpPerDay = testsPerDay * 140;
  const daysToNext = nextTitle ? Math.max(1, Math.ceil(xpNeededForNext / xpPerDay)) : 0;
  const xpToGrandmaster = Math.max(0, 7500 - totalXp);
  const daysToGrandmaster = xpToGrandmaster > 0 ? Math.max(1, Math.ceil(xpToGrandmaster / xpPerDay)) : 0;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-indigo-50/35 to-amber-50/25 flex flex-col">
      <Navbar />

      <style>{`
        @keyframes abh-crest-shimmer {
          0% { transform: translateX(-140%) rotate(25deg); }
          100% { transform: translateX(220%) rotate(25deg); }
        }
        @keyframes abh-trail-flow {
          0% { stroke-dashoffset: 56; }
          100% { stroke-dashoffset: 0; }
        }
      `}</style>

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
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 border border-indigo-200/80 shadow-2xs text-[11px] font-extrabold text-indigo-700">
            <Mountain className="w-3.5 h-3.5" />
            XP Rank Ladder
          </span>
        </div>

        {/* Spotlight Hero Rank Crest Card */}
        <section className="rounded-3xl bg-gradient-to-br from-slate-950 via-indigo-950 to-violet-950 text-white p-5 sm:p-6 shadow-2xl relative overflow-hidden border border-white/10">
          <div className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full bg-indigo-500/25 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-amber-500/15 blur-3xl" />

          <div className="relative z-10 flex items-center gap-4 sm:gap-5">
            {/* Collectible 3D-feel Metallic Hero Crest */}
            <div className="relative shrink-0">
              <div
                className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br ${currentTierObj.rimGradient} p-[3px] shadow-xl`}
              >
                <div className="relative w-full h-full rounded-[13px] bg-slate-950/35 backdrop-blur-xs flex items-center justify-center overflow-hidden">
                  <TierIcon icon={currentTierObj.icon} size="lg" />
                  <span
                    style={{ animation: 'abh-crest-shimmer 3.2s ease-in-out infinite' }}
                    className="pointer-events-none absolute inset-y-0 w-6 bg-white/30 blur-[2px]"
                  />
                </div>
              </div>
              <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black uppercase tracking-wider shadow-md whitespace-nowrap">
                Lvl {currentLevel}
              </span>
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-baseline justify-between gap-2 flex-wrap">
                <h1 className="text-xl sm:text-3xl font-black tracking-tight text-white">{currentTitle}</h1>
                <span className="text-base sm:text-2xl font-black text-amber-300 tabular-nums">
                  {loading ? '...' : `${totalXp.toLocaleString('en-IN')} XP`}
                </span>
              </div>

              <div className="space-y-1">
                <div className="h-2.5 w-full rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 via-pink-500 to-indigo-400 transition-all duration-700"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-indigo-200">
                  <span>{progressPct}% through Level {currentLevel}</span>
                  <span>
                    {nextTitle
                      ? `${xpNeededForNext.toLocaleString('en-IN')} XP to ${nextTitle}`
                      : 'Summit Conquered!'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="relative z-10 flex flex-wrap items-center gap-2 pt-4 mt-4 border-t border-white/10 text-[10px] sm:text-[11px] font-bold text-indigo-100">
            <span className="text-indigo-300 uppercase tracking-wider mr-0.5">Earn XP:</span>
            <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/10">+10 / Correct Q</span>
            <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/10">+25 / Test</span>
            <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/10">+50 / Full Mock</span>
            <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/10">+20 / Daily Goal</span>
          </div>
        </section>

        {/* Hint for interactive tap */}
        <p className="text-center text-[11px] font-semibold text-slate-500">
          Tap any rank crest below to preview its perks &amp; unlock target
        </p>

        {/* Glowing Zig-Zag S-Curve Ladder (Level 1 -> Level 6) */}
        <section className="py-1">
          {RANK_TIERS.map((tier, idx) => {
            const isUnlocked = totalXp >= tier.minXp;
            const isCurrent = currentLevel === tier.level;
            const isPreviewed = previewLevel === tier.level;
            const nextTier = idx < RANK_TIERS.length - 1 ? RANK_TIERS[idx + 1] : null;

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
            const curveD = `M ${startX} 0 C ${startX} 32, ${endX} 32, ${endX} 64`;
            const xpRemaining = Math.max(0, tier.minXp - totalXp);
            const approxTestsLeft = Math.max(1, Math.ceil(xpRemaining / 140));
            const alignRight = tier.side === 'right';

            return (
              <div key={tier.level}>
                <div className={`flex ${alignRight ? 'justify-end' : 'justify-start'}`}>
                  <button
                    type="button"
                    onClick={() => setPreviewLevel(isPreviewed ? null : tier.level)}
                    className={`text-left w-[88%] sm:w-[64%] rounded-2xl border p-3.5 sm:p-4 transition-all relative cursor-pointer ${
                      isCurrent
                        ? `${tier.cardSurface} border-indigo-400 ring-2 ring-indigo-500/30 shadow-lg ${tier.glowColor}`
                        : isUnlocked
                        ? `${tier.cardSurface} shadow-md ${tier.glowColor} hover:-translate-y-0.5`
                        : isPreviewed
                        ? 'bg-white border-indigo-300 ring-2 ring-indigo-200 shadow-md'
                        : 'bg-white/85 border-slate-200/90 opacity-90 hover:opacity-100 hover:border-slate-300'
                    }`}
                  >
                    {isCurrent && (
                      <span className="absolute -top-2.5 left-3.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-600 text-white text-[9px] font-black uppercase tracking-wider shadow-md">
                        <Sparkles className="w-2.5 h-2.5 text-amber-300" />
                        You Are Here
                      </span>
                    )}

                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        {/* Metallic Crest Medallion with Shimmer */}
                        <div
                          className={`w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-gradient-to-br ${
                            isUnlocked || isPreviewed ? tier.rimGradient : 'from-slate-300 to-slate-400'
                          } p-[2px] shrink-0 shadow-sm`}
                        >
                          <div className="relative w-full h-full rounded-[10px] bg-slate-950/20 flex items-center justify-center overflow-hidden">
                            <TierIcon icon={tier.icon} />
                            {(isUnlocked || isPreviewed) && (
                              <span
                                style={{ animation: 'abh-crest-shimmer 3.8s ease-in-out infinite' }}
                                className="pointer-events-none absolute inset-y-0 w-4 bg-white/30 blur-[1px]"
                              />
                            )}
                          </div>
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

                    {/* Tap-to-Preview Drawer */}
                    {isPreviewed && (
                      <div className="mt-3 pt-2.5 border-t border-slate-200/80 text-[11px] text-slate-700 space-y-1">
                        <p className="font-semibold">{tier.perk}</p>
                        {!isUnlocked && (
                          <p className="text-indigo-700 font-bold">
                            Estimated effort: ~{approxTestsLeft} {approxTestsLeft === 1 ? 'test' : 'tests'} ({xpRemaining.toLocaleString('en-IN')} XP needed)
                          </p>
                        )}
                      </div>
                    )}
                  </button>
                </div>

                {/* Flowing Energy S-Curve Connector */}
                {nextTier && (
                  <div className="relative h-12 sm:h-16 w-full my-1">
                    <svg
                      viewBox="0 0 400 64"
                      preserveAspectRatio="none"
                      className="w-full h-full overflow-visible"
                      aria-hidden="true"
                    >
                      <defs>
                        <linearGradient id={`grad-${tier.level}`} x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#6366f1" />
                          <stop offset="50%" stopColor="#a855f7" />
                          <stop offset="100%" stopColor="#f59e0b" />
                        </linearGradient>
                      </defs>
                      {/* Thick Soft Base Track */}
                      <path
                        d={curveD}
                        fill="none"
                        stroke="#e2e8f0"
                        strokeWidth="8"
                        strokeLinecap="round"
                      />
                      {/* Glowing Progress Path */}
                      {segmentFillPct > 0 && (
                        <>
                          <path
                            d={curveD}
                            pathLength={100}
                            fill="none"
                            stroke={`url(#grad-${tier.level})`}
                            strokeWidth="8"
                            strokeLinecap="round"
                            strokeDasharray="100"
                            strokeDashoffset={100 - segmentFillPct}
                            style={{ filter: 'drop-shadow(0 2px 6px rgba(99,102,241,0.35))' }}
                          />
                          {/* Animated Flowing Energy Stream */}
                          <path
                            d={curveD}
                            fill="none"
                            stroke="rgba(255,255,255,0.65)"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeDasharray="8 20"
                            style={{ animation: 'abh-trail-flow 1.4s linear infinite' }}
                          />
                        </>
                      )}
                    </svg>

                    {isActiveClimbSegment && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <span className="px-3 py-0.5 rounded-full bg-white border-2 border-indigo-500 shadow-md text-[10px] font-black text-indigo-700">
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
          className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-2xl bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white text-xs sm:text-sm font-extrabold shadow-lg transition"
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
