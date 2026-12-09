import React from 'react';

export type ActionWaveTone = 'emerald' | 'indigo' | 'amber' | 'slate' | 'rose' | 'light';

const BAR_COLORS: Record<ActionWaveTone, [string, string, string, string]> = {
  emerald: ['bg-emerald-300', 'bg-emerald-200', 'bg-teal-200', 'bg-emerald-300'],
  indigo: ['bg-indigo-200', 'bg-sky-200', 'bg-cyan-200', 'bg-indigo-200'],
  amber: ['bg-amber-200', 'bg-yellow-100', 'bg-orange-200', 'bg-amber-200'],
  slate: ['bg-slate-600', 'bg-indigo-500', 'bg-slate-500', 'bg-indigo-600'],
  rose: ['bg-rose-200', 'bg-amber-200', 'bg-rose-100', 'bg-rose-200'],
  light: ['bg-white/95', 'bg-white/75', 'bg-white/90', 'bg-white/75'],
};

const SWEEP_COLORS: Record<ActionWaveTone, string> = {
  emerald: 'via-emerald-300/35',
  indigo: 'via-sky-300/35',
  amber: 'via-amber-200/40',
  slate: 'via-indigo-400/20',
  rose: 'via-rose-300/35',
  light: 'via-white/30',
};

/**
 * Compact 4-bar equalizer wave indicator (no circular spinner) for action buttons.
 */
export const ActionWaveBars: React.FC<{
  tone?: ActionWaveTone;
  size?: 'xs' | 'sm';
  className?: string;
}> = ({ tone = 'light', size = 'sm', className = '' }) => {
  const colors = BAR_COLORS[tone];
  const heightClass = size === 'xs' ? 'h-3' : 'h-3.5';

  return (
    <span
      aria-hidden="true"
      className={`relative z-10 inline-flex items-end gap-[2.5px] ${heightClass} shrink-0 ${className}`}
    >
      <span
        className={`w-[2.5px] h-full rounded-full ${colors[0]} animate-submit-bar`}
        style={{ animationDelay: '0ms' }}
      />
      <span
        className={`w-[2.5px] h-full rounded-full ${colors[1]} animate-submit-bar`}
        style={{ animationDelay: '140ms' }}
      />
      <span
        className={`w-[2.5px] h-full rounded-full ${colors[2]} animate-submit-bar`}
        style={{ animationDelay: '280ms' }}
      />
      <span
        className={`w-[2.5px] h-full rounded-full ${colors[3]} animate-submit-bar`}
        style={{ animationDelay: '420ms' }}
      />
    </span>
  );
};

/**
 * Diagonal shimmering sweep overlay for buttons using `relative overflow-hidden`.
 */
export const ActionSweepOverlay: React.FC<{
  tone?: ActionWaveTone;
}> = ({ tone = 'light' }) => (
  <span
    aria-hidden="true"
    className={`pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent ${SWEEP_COLORS[tone]} to-transparent skew-x-[-20deg] animate-submit-sweep`}
  />
);

/**
 * Inline button label+bars helper when showing instant click / async loading feedback.
 */
export const ActionButtonLoadingContent: React.FC<{
  label: string;
  tone?: ActionWaveTone;
  size?: 'xs' | 'sm';
}> = ({ label, tone = 'light', size = 'sm' }) => (
  <>
    <ActionSweepOverlay tone={tone} />
    <ActionWaveBars tone={tone} size={size} />
    <span className="relative z-10 font-bold tracking-tight whitespace-nowrap">{label}</span>
  </>
);
