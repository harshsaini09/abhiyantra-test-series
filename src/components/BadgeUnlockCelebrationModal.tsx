import { useState } from 'react';
import { Award, ChevronRight, Crown, Flame, Sparkles, Target, Trophy, X, Zap } from 'lucide-react';
import type { BadgeStatus } from '../types';

const CONFETTI_COLORS = [
  '#f59e0b',
  '#ec4899',
  '#6366f1',
  '#10b981',
  '#06b6d4',
  '#f97316',
  '#a855f7',
  '#eab308',
];

const CONFETTI_PIECES = Array.from({ length: 30 }, (_, i) => ({
  id: i,
  left: `${(i * 3.3 + (i % 4) * 1.5) % 98}%`,
  delay: `${(i % 7) * 0.1}s`,
  duration: `${2.2 + (i % 5) * 0.35}s`,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  size: 7 + (i % 4) * 2,
  rotate: (i * 47) % 360,
}));

function getBadgeTheme(icon: BadgeStatus['icon']) {
  if (icon === 'flame') {
    return {
      glow: 'from-orange-500/40 via-amber-400/25 to-rose-500/30',
      ring: 'from-orange-500 via-amber-400 to-rose-500',
      pill: 'bg-orange-500/20 text-orange-200 border-orange-400/40',
      btn: 'from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600',
    };
  }
  if (icon === 'crown') {
    return {
      glow: 'from-purple-500/40 via-fuchsia-400/25 to-amber-400/30',
      ring: 'from-purple-500 via-fuchsia-500 to-amber-400',
      pill: 'bg-purple-500/20 text-purple-200 border-purple-400/40',
      btn: 'from-purple-600 to-fuchsia-600 hover:from-purple-700 hover:to-fuchsia-700',
    };
  }
  if (icon === 'target') {
    return {
      glow: 'from-emerald-500/40 via-teal-400/25 to-cyan-500/30',
      ring: 'from-emerald-500 via-teal-400 to-cyan-500',
      pill: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
      btn: 'from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700',
    };
  }
  if (icon === 'trophy') {
    return {
      glow: 'from-amber-400/40 via-yellow-300/25 to-indigo-500/30',
      ring: 'from-amber-400 via-yellow-400 to-orange-500',
      pill: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
      btn: 'from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600',
    };
  }
  return {
    glow: 'from-indigo-500/40 via-violet-400/25 to-cyan-400/30',
    ring: 'from-indigo-500 via-violet-500 to-cyan-400',
    pill: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40',
    btn: 'from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700',
  };
}

function LargeBadgeIcon({ icon }: { icon: BadgeStatus['icon'] }) {
  const cls = 'w-12 h-12 sm:w-14 sm:h-14 text-white drop-shadow-md';
  if (icon === 'flame') return <Flame className={cls} />;
  if (icon === 'crown') return <Crown className={cls} />;
  if (icon === 'target') return <Target className={cls} />;
  if (icon === 'trophy') return <Trophy className={cls} />;
  if (icon === 'award') return <Award className={cls} />;
  return <Zap className={cls} />;
}

interface BadgeUnlockCelebrationModalProps {
  badges: BadgeStatus[];
  onClose: (acknowledgedKeys: string[]) => void;
  onViewAll?: (acknowledgedKeys: string[]) => void;
}

export default function BadgeUnlockCelebrationModal({
  badges,
  onClose,
  onViewAll,
}: BadgeUnlockCelebrationModalProps) {
  const [index, setIndex] = useState(0);
  if (!badges.length) return null;

  const safeIndex = Math.min(index, badges.length - 1);
  const current = badges[safeIndex];
  const theme = getBadgeTheme(current.icon);
  const allKeys = badges.map((b) => b.key);
  const hasMore = safeIndex < badges.length - 1;

  return (
    <div
      className="fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-hidden"
      onClick={() => onClose(allKeys)}
    >
      <style>{`
        @keyframes abh-badge-zoom {
          0% { opacity: 0; transform: scale(0.55) translateY(18px); }
          65% { opacity: 1; transform: scale(1.04) translateY(-2px); }
          100% { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes abh-badge-confetti {
          0% { transform: translateY(-20px) rotate(0deg); opacity: 1; }
          100% { transform: translateY(100vh) rotate(540deg); opacity: 0; }
        }
        @keyframes abh-badge-pulse-ring {
          0%, 100% { transform: scale(1); opacity: 0.7; }
          50% { transform: scale(1.12); opacity: 1; }
        }
      `}</style>

      {/* Confetti Shower */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        {CONFETTI_PIECES.map((c) => (
          <span
            key={c.id}
            style={{
              position: 'absolute',
              top: '-12px',
              left: c.left,
              width: `${c.size}px`,
              height: `${Math.round(c.size * 1.4)}px`,
              backgroundColor: c.color,
              borderRadius: '2px',
              transform: `rotate(${c.rotate}deg)`,
              animation: `abh-badge-confetti ${c.duration} ease-out ${c.delay} infinite`,
            }}
          />
        ))}
      </div>

      {/* Zoom-in Celebration Card */}
      <div
        key={current.key}
        onClick={(e) => e.stopPropagation()}
        style={{ animation: 'abh-badge-zoom 0.45s cubic-bezier(0.22, 1, 0.36, 1) forwards' }}
        className="relative w-full max-w-md rounded-3xl bg-gradient-to-b from-slate-900 via-slate-900 to-indigo-950 border border-white/15 shadow-2xl p-6 sm:p-8 text-center text-white overflow-hidden"
      >
        {/* Ambient Glow */}
        <div
          className={`pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-72 rounded-full bg-gradient-to-br ${theme.glow} blur-3xl`}
          aria-hidden="true"
        />

        <button
          type="button"
          onClick={() => onClose(allKeys)}
          aria-label="Close celebration"
          className="absolute top-4 right-4 p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="relative z-10 flex flex-col items-center space-y-4">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider border ${theme.pill}`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            New Badge Unlocked{badges.length > 1 ? ` · ${safeIndex + 1} of ${badges.length}` : ''}
          </span>

          {/* Glowing Medallion */}
          <div className="relative my-2 flex items-center justify-center">
            <div
              style={{ animation: 'abh-badge-pulse-ring 2.2s ease-in-out infinite' }}
              className={`absolute w-32 h-32 rounded-full bg-gradient-to-br ${theme.ring} opacity-30 blur-md`}
            />
            <div
              className={`relative w-24 h-24 sm:w-28 sm:h-28 rounded-3xl bg-gradient-to-br ${theme.ring} p-[3px] shadow-2xl`}
            >
              <div className="w-full h-full rounded-[21px] bg-slate-950/35 backdrop-blur-xs flex items-center justify-center">
                <LargeBadgeIcon icon={current.icon} />
              </div>
            </div>
          </div>

          <div className="space-y-1.5 max-w-xs">
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              {current.title}
            </h2>
            <p className="text-xs sm:text-sm font-medium text-slate-300 leading-relaxed">
              {current.description}
            </p>
          </div>

          {current.unlockedAt && (
            <span className="text-[11px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 px-3 py-1 rounded-full">
              Earned on{' '}
              {new Date(current.unlockedAt).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </span>
          )}

          <div className="w-full pt-2 flex flex-col sm:flex-row gap-2.5">
            {hasMore ? (
              <button
                type="button"
                onClick={() => setIndex((i) => i + 1)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-3 px-4 rounded-2xl bg-gradient-to-r ${theme.btn} text-white text-sm font-black shadow-lg transition cursor-pointer`}
              >
                <span>Next Badge ({safeIndex + 2}/{badges.length})</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onClose(allKeys)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-3 px-4 rounded-2xl bg-gradient-to-r ${theme.btn} text-white text-sm font-black shadow-lg transition cursor-pointer`}
              >
                <Sparkles className="w-4 h-4" />
                <span>Awesome! Continue</span>
              </button>
            )}

            {onViewAll && (
              <button
                type="button"
                onClick={() => onViewAll(allKeys)}
                className="inline-flex items-center justify-center gap-1.5 py-3 px-4 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs sm:text-sm font-bold transition cursor-pointer"
              >
                <span>View All Badges</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
