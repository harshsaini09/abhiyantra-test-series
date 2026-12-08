import React from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Clock, PlayCircle, Video } from 'lucide-react';

interface VideoLessonPlayerProps {
  title: string;
  description?: string | null;
  youtubeUrl?: string | null;
  durationLabel?: string | null;
  isCompleted?: boolean;
  onToggleComplete?: () => void;
  savingProgress?: boolean;
  hasPrev?: boolean;
  hasNext?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  canMarkComplete?: boolean;
}

export function extractYouTubeVideoId(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const u = new URL(trimmed);
    const host = u.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const vParam = u.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;
      const parts = u.pathname.split('/').filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
      if (embedIdx !== -1 && parts[embedIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[embedIdx + 1])) {
        return parts[embedIdx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

export const VideoLessonPlayer: React.FC<VideoLessonPlayerProps> = ({
  title,
  description,
  youtubeUrl,
  durationLabel,
  isCompleted = false,
  onToggleComplete,
  savingProgress = false,
  hasPrev = false,
  hasNext = false,
  onPrev,
  onNext,
  canMarkComplete = false,
}) => {
  const videoId = extractYouTubeVideoId(youtubeUrl);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
      {/* Custom React Wrapper Header */}
      <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 border-b border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <PlayCircle className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="text-xs sm:text-sm font-bold truncate">{title}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {durationLabel && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 text-[11px] font-semibold">
              <Clock className="w-3 h-3" />
              {durationLabel}
            </span>
          )}
          {canMarkComplete && onToggleComplete && (
            <button
              type="button"
              disabled={savingProgress}
              onClick={onToggleComplete}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                isCompleted
                  ? 'bg-emerald-500 text-white hover:bg-emerald-600'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700 border border-slate-700'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{isCompleted ? 'Completed' : 'Mark Complete'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Video Surface */}
      {videoId ? (
        <div className="aspect-video w-full bg-black relative">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1`}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            className="w-full h-full border-0"
          />
        </div>
      ) : (
        <div className="aspect-video w-full bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 flex flex-col items-center justify-center p-6 text-center text-white">
          <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center mb-3">
            <Video className="w-6 h-6 text-emerald-300" />
          </div>
          <p className="text-sm sm:text-base font-extrabold">Video Lecture Slot Ready</p>
          <p className="mt-1 text-xs text-slate-300 max-w-md">
            Lecture recording will be linked here soon (Unlisted YouTube player). Meanwhile, you can practice directly in the interactive Python workspace!
          </p>
        </div>
      )}

      {/* Custom Lesson Controls & Description Footer */}
      <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-600 flex-1 min-w-[200px]">
          {description || 'Follow the lesson structure and run code in the interactive Python editor.'}
        </p>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={!hasPrev}
            onClick={onPrev}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Prev</span>
          </button>
          <button
            type="button"
            disabled={!hasNext}
            onClick={onNext}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <span>Next</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
