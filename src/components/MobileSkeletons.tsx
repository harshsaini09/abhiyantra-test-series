import React from 'react';

export const TestCardsSkeleton: React.FC<{ count?: number }> = ({ count = 6 }) => (
  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="bg-white rounded-3xl border border-slate-200/80 p-5 space-y-4 animate-pulse"
      >
        <div className="flex items-center gap-2">
          <div className="h-5 w-16 rounded-md bg-slate-200" />
          <div className="h-5 w-24 rounded-md bg-slate-100" />
        </div>
        <div className="space-y-2">
          <div className="h-5 w-4/5 rounded-lg bg-slate-200" />
          <div className="h-3.5 w-3/5 rounded-lg bg-slate-100" />
        </div>
        <div className="h-14 rounded-2xl bg-slate-100" />
        <div className="flex gap-2">
          <div className="h-10 flex-1 rounded-2xl bg-indigo-100" />
          <div className="h-10 w-24 rounded-2xl bg-slate-100" />
        </div>
      </div>
    ))}
  </div>
);

export const CourseCardsSkeleton: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="bg-white rounded-3xl border border-slate-200/80 p-5 space-y-4 animate-pulse"
      >
        <div className="flex items-center justify-between">
          <div className="h-5 w-24 rounded-full bg-emerald-100" />
          <div className="h-4 w-16 rounded bg-slate-100" />
        </div>
        <div className="space-y-2">
          <div className="h-6 w-3/4 rounded-lg bg-slate-200" />
          <div className="h-4 w-full rounded bg-slate-100" />
          <div className="h-4 w-2/3 rounded bg-slate-100" />
        </div>
        <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
          <div className="h-4 w-28 rounded bg-slate-100" />
          <div className="h-8 w-24 rounded-xl bg-emerald-100" />
        </div>
      </div>
    ))}
  </div>
);

export const AnnouncementListSkeleton: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="space-y-3.5">
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 flex items-center gap-3.5 animate-pulse"
      >
        <div className="w-14 h-14 rounded-2xl bg-amber-100 shrink-0" />
        <div className="flex-1 space-y-2 min-w-0">
          <div className="h-4 w-32 rounded-full bg-slate-200" />
          <div className="h-5 w-3/4 rounded bg-slate-200" />
          <div className="h-3.5 w-1/2 rounded bg-slate-100" />
        </div>
      </div>
    ))}
  </div>
);
