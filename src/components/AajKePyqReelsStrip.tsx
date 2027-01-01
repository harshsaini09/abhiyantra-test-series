import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Film, Play, Pin } from 'lucide-react';
import { fetchPyqReelsApi } from '../utils/api';
import { formatReelExamLabel } from '../pages/PyqReelsPage';
import type { PyqReelItem } from '../types';

export default function AajKePyqReelsStrip() {
  const [reels, setReels] = useState<PyqReelItem[]>([]);

  useEffect(() => {
    let active = true;
    fetchPyqReelsApi({ limit: 4 })
      .then((res) => {
        if (active && Array.isArray(res?.items)) {
          setReels(res.items.slice(0, 4));
        }
      })
      .catch(() => {
        // non-fatal homepage strip
      });
    return () => {
      active = false;
    };
  }, []);

  if (reels.length === 0) return null;

  return (
    <section className="rounded-2xl border border-rose-200/80 bg-gradient-to-r from-white via-rose-50/40 to-indigo-50/50 p-3.5 sm:p-4 shadow-2xs space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
            <Film className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-black text-slate-900 truncate">
              Aaj ke PYQ Reels
            </h2>
            <p className="text-[11px] text-slate-500 truncate">
              60-sec PYQ concepts + seedha Chapter Test &amp; Notes
            </p>
          </div>
        </div>
        <Link
          to="/reels"
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-rose-600 text-white text-[11px] font-extrabold transition shrink-0"
        >
          <span>View All</span>
          <ArrowRight className="w-3 h-3" />
        </Link>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        {reels.map((r) => (
          <Link
            key={r.id}
            to={`/reels?video=${encodeURIComponent(r.slug)}`}
            className="group relative rounded-xl overflow-hidden bg-slate-950 aspect-[9/14] border border-slate-200/80 shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
          >
            <img
              src={`https://i.ytimg.com/vi/${r.youtubeVideoId}/hqdefault.jpg`}
              alt={r.title}
              loading="lazy"
              className="absolute inset-0 w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/20 to-slate-950/35" />

            <div className="relative z-10 p-2 flex items-center justify-between gap-1">
              <span className="px-1.5 py-0.5 rounded bg-indigo-600/90 text-white text-[9px] font-black uppercase truncate">
                {formatReelExamLabel(r.exam)}
              </span>
              {r.isPinned && (
                <span className="w-5 h-5 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
                  <Pin className="w-2.5 h-2.5" />
                </span>
              )}
            </div>

            <div className="relative z-10 flex items-center justify-center pointer-events-none">
              <div className="w-9 h-9 rounded-full bg-white/25 backdrop-blur-sm border border-white/40 text-white flex items-center justify-center group-hover:bg-rose-600 group-hover:border-rose-500 transition">
                <Play className="w-4 h-4 fill-current ml-0.5" />
              </div>
            </div>

            <div className="relative z-10 p-2.5 space-y-0.5">
              {r.yearLabel && (
                <p className="text-[9px] font-bold text-amber-300 truncate">{r.yearLabel}</p>
              )}
              <p className="text-[11px] font-extrabold text-white line-clamp-2 leading-tight">
                {r.title}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
