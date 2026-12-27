import {
  Award,
  Crown,
  Flag,
  Flame,
  Gem,
  Lock,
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
  Zap,
} from 'lucide-react';
import type { BadgeStatus } from '../types';

function BadgeIcon({ icon, earned }: { icon: BadgeStatus['icon']; earned: boolean }) {
  const cls = `w-5 h-5 ${earned ? 'text-white drop-shadow-xs' : 'opacity-45'}`;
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

function getEarnedCardStyle(icon: BadgeStatus['icon']) {
  if (icon === 'flame' || icon === 'rocket') {
    return {
      card: 'bg-gradient-to-br from-orange-50 via-amber-50/80 to-rose-50 border-orange-300 shadow-sm shadow-orange-100',
      medallion: 'bg-gradient-to-br from-orange-500 to-rose-500 ring-2 ring-orange-200',
      pill: 'bg-orange-100 text-orange-800 border border-orange-200',
    };
  }
  if (icon === 'crown' || icon === 'moon') {
    return {
      card: 'bg-gradient-to-br from-purple-50 via-fuchsia-50/70 to-indigo-50/70 border-purple-300 shadow-sm shadow-purple-100',
      medallion: 'bg-gradient-to-br from-purple-600 to-indigo-600 ring-2 ring-purple-200',
      pill: 'bg-purple-100 text-purple-800 border border-purple-200',
    };
  }
  if (icon === 'target' || icon === 'shield' || icon === 'flag') {
    return {
      card: 'bg-gradient-to-br from-emerald-50 via-teal-50/80 to-cyan-50 border-emerald-300 shadow-sm shadow-emerald-100',
      medallion: 'bg-gradient-to-br from-emerald-500 to-teal-600 ring-2 ring-emerald-200',
      pill: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
    };
  }
  if (icon === 'trophy' || icon === 'sun' || icon === 'medal' || icon === 'star') {
    return {
      card: 'bg-gradient-to-br from-amber-50 via-yellow-50/90 to-orange-50 border-amber-300 shadow-sm shadow-amber-100',
      medallion: 'bg-gradient-to-br from-amber-500 to-orange-500 ring-2 ring-amber-200',
      pill: 'bg-amber-100 text-amber-800 border border-amber-200',
    };
  }
  if (icon === 'gem' || icon === 'sparkles') {
    return {
      card: 'bg-gradient-to-br from-cyan-50 via-sky-50/90 to-indigo-50 border-cyan-300 shadow-sm shadow-cyan-100',
      medallion: 'bg-gradient-to-br from-cyan-500 to-blue-600 ring-2 ring-cyan-200',
      pill: 'bg-cyan-100 text-cyan-800 border border-cyan-200',
    };
  }
  return {
    card: 'bg-gradient-to-br from-indigo-50 via-violet-50/80 to-sky-50 border-indigo-300 shadow-sm shadow-indigo-100',
    medallion: 'bg-gradient-to-br from-indigo-600 to-violet-600 ring-2 ring-indigo-200',
    pill: 'bg-indigo-100 text-indigo-800 border border-indigo-200',
  };
}

export default function BadgesGrid({ badges }: { badges: BadgeStatus[] }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3 w-full min-w-0">
      {badges.map((b) => {
        const style = getEarnedCardStyle(b.icon);
        return (
          <div
            key={b.key}
            className={`relative rounded-2xl border p-3 flex flex-col justify-between gap-2.5 transition-all min-w-0 ${
              b.earned
                ? `${style.card} hover:-translate-y-0.5 hover:shadow-md`
                : 'bg-slate-50/80 border-slate-200/80 text-slate-400'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  b.earned ? style.medallion : 'bg-slate-200/70 text-slate-400'
                }`}
              >
                <BadgeIcon icon={b.icon} earned={b.earned} />
              </div>
              {b.earned ? (
                <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
            </div>
            <div className="min-w-0">
              <p className={`text-xs font-black truncate ${b.earned ? 'text-slate-900' : 'text-slate-500'}`}>
                {b.title}
              </p>
              <p className="text-[10px] leading-snug text-slate-600 line-clamp-2 mt-0.5">{b.description}</p>
            </div>
            <span
              className={`inline-block self-start px-2 py-0.5 rounded-full text-[10px] font-bold ${
                b.earned ? style.pill : 'bg-slate-200/80 text-slate-600'
              }`}
            >
              {b.earned && b.unlockedAt
                ? `Earned ${new Date(b.unlockedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
                : b.progressText}
            </span>
          </div>
        );
      })}
    </div>
  );
}
