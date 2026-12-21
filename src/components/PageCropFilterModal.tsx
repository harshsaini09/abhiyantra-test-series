import { useEffect, useRef, useState } from 'react';
import { Check, Crop, RotateCw, Sparkles, Undo2, X } from 'lucide-react';
import {
  cropAndScanDataUrl,
  rotateDataUrl90,
  type NormalizedCropRect,
  type ScanFilterMode,
  type ScannedPageOutput,
} from '../utils/documentScanner';

interface PageCropFilterModalProps {
  isOpen: boolean;
  rawDataUrl: string | null;
  initialFilter?: ScanFilterMode;
  pageLabel?: string;
  onCancel: () => void;
  onConfirm: (output: ScannedPageOutput, rawUsed: string) => void;
}

const DEFAULT_CROP: NormalizedCropRect = { x: 0.04, y: 0.04, w: 0.92, h: 0.92 };
const MIN_CROP_SIZE = 0.15;

export default function PageCropFilterModal({
  isOpen,
  rawDataUrl,
  initialFilter = 'color',
  pageLabel = 'Scanned Page',
  onCancel,
  onConfirm,
}: PageCropFilterModalProps) {
  const [workingRaw, setWorkingRaw] = useState<string>(rawDataUrl || '');
  const [crop, setCrop] = useState<NormalizedCropRect>(DEFAULT_CROP);
  const [scanMode, setScanMode] = useState<ScanFilterMode>(initialFilter);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [processing, setProcessing] = useState(false);
  const [showCropBox, setShowCropBox] = useState(true);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    handle: 'move' | 'nw' | 'ne' | 'sw' | 'se';
    startX: number;
    startY: number;
    startCrop: NormalizedCropRect;
  } | null>(null);

  useEffect(() => {
    if (!isOpen || !rawDataUrl) {
      setWorkingRaw('');
      setPreviewUrl('');
      return;
    }
    setWorkingRaw(rawDataUrl);
    setCrop(DEFAULT_CROP);
    setScanMode(initialFilter);
    setShowCropBox(true);
  }, [isOpen, rawDataUrl, initialFilter]);

  // Live preview of selected filter at compact display resolution to save mobile RAM
  useEffect(() => {
    if (!isOpen || !workingRaw) return;
    let active = true;
    if (scanMode === 'original') {
      setPreviewUrl(workingRaw);
      return;
    }
    cropAndScanDataUrl(workingRaw, { x: 0, y: 0, w: 1, h: 1 }, 'color', 900)
      .then((res) => {
        if (active) setPreviewUrl(res.dataUrl);
      })
      .catch(() => {
        if (active) setPreviewUrl(workingRaw);
      });
    return () => {
      active = false;
    };
  }, [isOpen, workingRaw, scanMode]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      const stage = stageRef.current;
      if (!drag || !stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dx = (e.clientX - drag.startX) / rect.width;
      const dy = (e.clientY - drag.startY) / rect.height;
      const s = drag.startCrop;

      if (drag.handle === 'move') {
        const nx = Math.max(0, Math.min(1 - s.w, s.x + dx));
        const ny = Math.max(0, Math.min(1 - s.h, s.y + dy));
        setCrop({ x: nx, y: ny, w: s.w, h: s.h });
        return;
      }

      let x = s.x;
      let y = s.y;
      let r = s.x + s.w;
      let b = s.y + s.h;

      if (drag.handle.includes('w')) x = Math.max(0, Math.min(r - MIN_CROP_SIZE, s.x + dx));
      if (drag.handle.includes('e')) r = Math.min(1, Math.max(x + MIN_CROP_SIZE, s.x + s.w + dx));
      if (drag.handle.includes('n')) y = Math.max(0, Math.min(b - MIN_CROP_SIZE, s.y + dy));
      if (drag.handle.includes('s')) b = Math.min(1, Math.max(y + MIN_CROP_SIZE, s.y + s.h + dy));

      setCrop({ x, y, w: r - x, h: b - y });
    };

    const onPointerUp = () => {
      dragRef.current = null;
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  if (!isOpen || !workingRaw) return null;

  const startDrag = (handle: 'move' | 'nw' | 'ne' | 'sw' | 'se', e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: crop,
    };
  };

  const handleRotate = async () => {
    try {
      setProcessing(true);
      const rotated = await rotateDataUrl90(workingRaw);
      setWorkingRaw(rotated.dataUrl);
      setCrop(DEFAULT_CROP);
    } catch (err) {
      console.error('Image rotation failed:', err);
      alert('Could not rotate this image on your browser. Please retry or select another photo.');
    } finally {
      setProcessing(false);
    }
  };

  const handleApplyAndSave = async () => {
    try {
      setProcessing(true);
      const activeCrop = showCropBox ? crop : { x: 0, y: 0, w: 1, h: 1 };
      const output = await cropAndScanDataUrl(workingRaw, activeCrop, scanMode);
      onConfirm(output, workingRaw);
    } catch (err) {
      console.error('Image processing failed:', err);
      alert('Could not process this page (browser memory limit). Try Original mode or a smaller photo.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs flex flex-col">
      {/* Top Bar */}
      <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800 shrink-0">
        <div>
          <p className="text-sm font-extrabold">{pageLabel}</p>
          <p className="text-[11px] text-slate-400">Drag corners to crop &bull; Pick Magic Color or Original</p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          aria-label="Cancel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Crop Stage */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-3 sm:p-6 overflow-hidden select-none">
        <div ref={stageRef} className="relative inline-block max-w-full max-h-full shadow-2xl">
          <img
            src={previewUrl || workingRaw}
            alt="Scan preview"
            draggable={false}
            className="max-w-full max-h-[62dvh] sm:max-h-[68dvh] w-auto h-auto block rounded-lg"
          />

          {showCropBox && (
            <div
              onPointerDown={(e) => startDrag('move', e)}
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.w * 100}%`,
                height: `${crop.h * 100}%`,
                touchAction: 'none',
                boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.58)',
              }}
              className="absolute border-2 border-emerald-400 cursor-move"
            >
              {/* Grid lines */}
              <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none opacity-35">
                <div className="border-r border-b border-white/70" />
                <div className="border-r border-b border-white/70" />
                <div className="border-b border-white/70" />
                <div className="border-r border-b border-white/70" />
                <div className="border-r border-b border-white/70" />
                <div className="border-b border-white/70" />
              </div>

              {/* 4 Corner Handles */}
              {(
                [
                  { h: 'nw', pos: '-top-2.5 -left-2.5 cursor-nwse-resize' },
                  { h: 'ne', pos: '-top-2.5 -right-2.5 cursor-nesw-resize' },
                  { h: 'sw', pos: '-bottom-2.5 -left-2.5 cursor-nesw-resize' },
                  { h: 'se', pos: '-bottom-2.5 -right-2.5 cursor-nwse-resize' },
                ] as const
              ).map(({ h, pos }) => (
                <div
                  key={h}
                  onPointerDown={(e) => startDrag(h, e)}
                  style={{ touchAction: 'none' }}
                  className={`absolute ${pos} w-6 h-6 rounded-full bg-emerald-400 border-2 border-slate-950 shadow-md`}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Controls Footer */}
      <div className="bg-slate-900 border-t border-slate-800 px-4 py-3.5 space-y-3 shrink-0">
        {/* Filter + Tools Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 max-w-xl mx-auto">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-800 border border-slate-700">
            <button
              type="button"
              onClick={() => setScanMode('color')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                scanMode === 'color'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Magic Color</span>
            </button>
            <button
              type="button"
              onClick={() => setScanMode('original')}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                scanMode === 'original'
                  ? 'bg-white text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Original
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowCropBox((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                showCropBox
                  ? 'bg-indigo-600 border-indigo-500 text-white'
                  : 'bg-slate-800 border-slate-700 text-slate-300'
              }`}
            >
              <Crop className="w-3.5 h-3.5" />
              <span>{showCropBox ? 'Crop On' : 'Full Page'}</span>
            </button>
            <button
              type="button"
              onClick={() => setCrop({ x: 0, y: 0, w: 1, h: 1 })}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-800 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
              title="Reset crop to full image"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={handleRotate}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-800 border border-slate-700 text-slate-300 hover:text-white cursor-pointer disabled:opacity-50"
              title="Rotate 90°"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Rotate</span>
            </button>
          </div>
        </div>

        {/* Save / Cancel Row */}
        <div className="flex items-center gap-2 max-w-xl mx-auto">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={processing}
            onClick={handleApplyAndSave}
            className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs sm:text-sm font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Check className="w-4 h-4" />
            <span>{processing ? 'Applying Filter & Cropping...' : 'Apply & Save Page'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
