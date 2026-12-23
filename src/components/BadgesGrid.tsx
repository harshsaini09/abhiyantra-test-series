import { Award, Crown, Flame, Lock, Target, Trophy, Zap } from 'lucide-react';
import type { BadgeStatus } from '../types';

function BadgeIcon({ icon, earned }: { icon: BadgeStatus['icon']; earned: boolean }) {
  const cls = `w-5 h-5 ${earned ? '' : 'opacity-40'}`;
  if (icon === 'flame') return <Flame className={cls} />;
  if (icon === 'crown') return <Crown className={cls} />;
  if (icon === 'target') return <Target className={cls} />;
  if (icon === 'trophy') return <Trophy className={cls} />;
  if (icon === 'award') return <Award className={cls} />;
  return <Zap className={cls} />;
}

export default function BadgesGrid({ badges }: { badges: BadgeStatus[] }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3 w-full min-w-0">
      {badges.map((b) => (
        <div
          key={b.key}
          className={`rounded-2xl border p-3 flex flex-col justify-between gap-2 transition min-w-0 ${
            b.earned
              ? 'bg-gradient-to-br from-amber-50 via-white to-indigo-50/70 border-amber-200 shadow-2xs'
              : 'bg-slate-50/70 border-slate-200/80 text-slate-400'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                b.earned
                  ? 'bg-amber-100 text-amber-600 border border-amber-200'
                  : 'bg-slate-200/70 text-slate-400'
              }`}
            >
              <BadgeIcon icon={b.icon} earned={b.earned} />
            </div>
            {!b.earned && <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
          </div>
          <div className="min-w-0">
            <p className={`text-xs font-extrabold truncate ${b.earned ? 'text-slate-900' : 'text-slate-500'}`}>
              {b.title}
            </p>
            <p className="text-[10px] leading-snug text-slate-500 line-clamp-2 mt-0.5">{b.description}</p>
          </div>
          <span
            className={`inline-block self-start px-2 py-0.5 rounded-full text-[10px] font-bold ${
              b.earned ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200/80 text-slate-600'
            }`}
          >
            {b.earned && b.unlockedAt
              ? `Earned ${new Date(b.unlockedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
              : b.progressText}
          </span>
        </div>
      ))}
    </div>
  );
}
