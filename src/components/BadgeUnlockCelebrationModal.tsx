import { useState } from 'react';
import {
  Award,
  ChevronRight,
  Crown,
  Flag,
  Flame,
  Gem,
  Medal,
  MoonStar,
  Rocket,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  Swords,
  Target,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import type { BadgeStatus } from '../types';

const CONFETTI_COLORS = [
  '#f59e0b',
  '#ec4899',
  '#6366f1',
  '#10b981',
  '#06b6d4',
  '#f97316',
];

const CONFETTI_PIECES = Array.from({ length: 20 }, (_, i) => ({
  id: i,
  left: `${(i * 4.9 + (i % 3) * 1.4) % 96 + 2}%`,
  delay: `${(i % 5) * 0.12}s`,
  duration: `${2.8 + (i % 4) * 0.4}s`,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  size: 6 + (i % 3) * 2,
  rotate: (i * 43) % 360,
}));

function getBadgeTheme(icon: BadgeStatus['icon']) {
  if (icon === 'flame' || icon === 'rocket') {
    return {
      ring: 'from-orange-400 to-rose-500',
      pill: 'bg-orange-50/90 text-orange-700 border-orange-200',
      btn: 'bg-slate-900 hover:bg-slate-800',
    };
  }
  if (icon === 'crown' || icon === 'moon') {
    return {
      ring: 'from-purple-500 to-indigo-600',
      pill: 'bg-purple-50/90 text-purple-700 border-purple-200',
      btn: 'bg-slate-900 hover:bg-slate-800',
    };
  }
  if (icon === 'target' || icon === 'shield' || icon === 'flag') {
    return {
      ring: 'from-emerald-400 to-teal-500',
      pill: 'bg-emerald-50/90 text-emerald-700 border-emerald-200',
      btn: 'bg-slate-900 hover:bg-slate-800',
    };
  }
  if (icon === 'trophy' || icon === 'sun' || icon === 'medal' || icon === 'star') {
    return {
      ring: 'from-amber-400 to-orange-500',
      pill: 'bg-amber-50/90 text-amber-700 border-amber-200',
      btn: 'bg-slate-900 hover:bg-slate-800',
    };
  }
  if (icon === 'gem' || icon === 'sparkles') {
    return {
      ring: 'from-cyan-400 to-blue-600',
      pill: 'bg-cyan-50/90 text-cyan-700 border-cyan-200',
      btn: 'bg-slate-900 hover:bg-slate-800',
    };
  }
  return {
    ring: 'from-indigo-500 to-violet-500',
    pill: 'bg-indigo-50/90 text-indigo-700 border-indigo-200',
    btn: 'bg-slate-900 hover:bg-slate-800',
  };
}

function SleekBadgeIcon({ icon }: { icon: BadgeStatus['icon'] }) {
  const cls = 'w-7 h-7 text-white drop-shadow-xs';
  if (icon === 'flame') return <Flame className={cls} />;
  if (icon === 'crown') return <Crown className={cls} />;
  if (icon === 'target') return <Target className={cls} />;
  if (icon === 'trophy') return <Trophy className={cls} />;
  if (icon === 'award') return <Award className={cls} />;
  if (icon === 'sparkles') return <Sparkles className={cls} />;
  if (icon === 'shield') return <ShieldCheck className={cls} />;
  if (icon === 'sun') return <Sun className={cls} />;
  if (icon === 'moon') return <MoonStar className={cls} />;
  if (icon === 'rocket') return <Rocket className={cls} />;
  if (icon === 'swords') return <Swords className={cls} />;
  if (icon === 'medal') return <Medal className={cls} />;
  if (icon === 'gem') return <Gem className={cls} />;
  if (icon === 'flag') return <Flag className={cls} />;
  if (icon === 'star') return <Star className={cls} />;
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
      style={{ animation: 'abh-badge-backdrop 0.35s ease-out forwards' }}
      className="fixed inset-0 z-[100] bg-slate-900/25 backdrop-blur-md flex items-center justify-center p-4 overflow-hidden"
      onClick={() => onClose(allKeys)}
    >
      <style>{`
        @keyframes abh-badge-backdrop {
          0% { opacity: 0; }
          100% { opacity: 1; }
        }
        @keyframes abh-badge-zoom {
          0% { opacity: 0; transform: scale(0.9) translateY(10px); }
          100% { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes abh-badge-confetti {
          0% { transform: translateY(-16px) rotate(0deg); opacity: 0.85; }
          85% { opacity: 0.75; }
          100% { transform: translateY(100vh) rotate(420deg); opacity: 0; }
        }
      `}</style>

      {/* Soft Confetti Shower */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        {CONFETTI_PIECES.map((c) => (
          <span
            key={c.id}
            style={{
              position: 'absolute',
              top: '-10px',
              left: c.left,
              width: `${c.size}px`,
              height: `${Math.round(c.size * 1.3)}px`,
              backgroundColor: c.color,
              borderRadius: '2px',
              transform: `rotate(${c.rotate}deg)`,
              animation: `abh-badge-confetti ${c.duration} cubic-bezier(0.25, 0.46, 0.45, 0.94) ${c.delay} infinite`,
            }}
          />
        ))}
      </div>

      {/* Sleek Translucent Frosted-Glass Card */}
      <div
        key={current.key}
        onClick={(e) => e.stopPropagation()}
        style={{ animation: 'abh-badge-zoom 0.52s cubic-bezier(0.16, 1, 0.3, 1) forwards' }}
        className="relative w-full max-w-sm rounded-3xl bg-white/80 backdrop-blur-xl border border-white/80 shadow-[0_20px_60px_-15px_rgba(15,23,42,0.28)] p-6 text-center text-slate-900"
      >
        <button
          type="button"
          onClick={() => onClose(allKeys)}
          aria-label="Close celebration"
          className="absolute top-3.5 right-3.5 p-1.5 rounded-full hover:bg-slate-900/5 text-slate-400 hover:text-slate-700 transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex flex-col items-center space-y-3.5 pt-1">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${theme.pill}`}
          >
            <Sparkles className="w-3 h-3" />
            Badge Unlocked{badges.length > 1 ? ` · ${safeIndex + 1}/${badges.length}` : ''}
          </span>

          {/* Sleek Medallion */}
          <div
            className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${theme.ring} flex items-center justify-center shadow-lg ring-4 ring-white/80`}
          >
            <SleekBadgeIcon icon={current.icon} />
          </div>

          <div className="space-y-1 max-w-[260px]">
            <h2 className="text-xl font-black tracking-tight text-slate-900">
              {current.title}
            </h2>
            <p className="text-xs font-medium text-slate-600 leading-relaxed">
              {current.description}
            </p>
          </div>

          {current.unlockedAt && (
            <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50/90 border border-emerald-200/80 px-2.5 py-0.5 rounded-full">
              Earned{' '}
              {new Date(current.unlockedAt).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </span>
          )}

          <div className="w-full pt-1.5 flex items-center gap-2">
            {hasMore ? (
              <button
                type="button"
                onClick={() => setIndex((i) => i + 1)}
                className={`flex-1 inline-flex items-center justify-center gap-1 py-2.5 px-4 rounded-xl ${theme.btn} text-white text-xs font-bold shadow-sm transition cursor-pointer`}
              >
                <span>Next ({safeIndex + 2}/{badges.length})</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onClose(allKeys)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl ${theme.btn} text-white text-xs font-bold shadow-sm transition cursor-pointer`}
              >
                <span>Continue</span>
              </button>
            )}

            {onViewAll && (
              <button
                type="button"
                onClick={() => onViewAll(allKeys)}
                className="inline-flex items-center justify-center py-2.5 px-3.5 rounded-xl bg-white/70 hover:bg-white border border-slate-200/80 text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                View All
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
