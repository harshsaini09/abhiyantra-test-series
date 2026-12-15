import React from 'react';
import { Check } from 'lucide-react';

/**
 * Static shopping-mall style hang-tag with a top metallic hook & eyelet hole.
 * Intentionally still (no animation) to indicate a student has already submitted this test.
 */
export const DoneHangTag: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    className={`absolute -top-2.5 right-3.5 sm:right-4 z-10 flex flex-col items-center select-none pointer-events-none ${className}`}
    aria-label="Test Done"
    title="You have already submitted this test"
  >
    <svg width="18" height="14" viewBox="0 0 20 16" fill="none" className="-mb-1.5 drop-shadow-2xs">
      <path
        d="M10 1.5C7.8 1.5 6.5 3 6.5 5C6.5 6.8 8 7.8 10 8.5V14.5"
        stroke="#64748b"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="10" cy="1.8" r="1.3" fill="#475569" />
    </svg>
    <div className="relative bg-emerald-600 text-white px-2 pt-2 pb-1 rounded-b-lg rounded-t-sm shadow-md border border-emerald-700/70 flex flex-col items-center rotate-[3deg] origin-top">
      <span className="w-1.5 h-1.5 rounded-full bg-white ring-1 ring-emerald-800/40 mb-0.5" />
      <div className="flex items-center gap-0.5">
        <Check className="w-2.5 h-2.5 stroke-[3]" />
        <span className="text-[9px] font-black tracking-widest uppercase leading-none">DONE</span>
      </div>
    </div>
  </div>
);

/**
 * Compact static hang-tag pill for dense schedule list rows.
 */
export const DoneMiniTag: React.FC = () => (
  <span
    className="inline-flex items-center gap-1 shrink-0 bg-emerald-600 text-white px-1.5 py-0.5 rounded-md shadow-2xs border border-emerald-700/60 rotate-[2deg] select-none"
    title="Test submitted"
  >
    <span className="w-1 h-1 rounded-full bg-white" />
    <span className="text-[8px] font-black tracking-wider uppercase leading-none">DONE</span>
  </span>
);
