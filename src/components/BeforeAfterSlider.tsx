import React, { useRef, useState } from 'react';
import { MoveHorizontal } from 'lucide-react';
import { resolveAssetUrl } from '../services/api';

interface BeforeAfterSliderProps {
  beforeUrl: string;
  afterUrl: string;
  beforeLabel: string;
  afterLabel: string;
  heightClass?: string;
}

export const BeforeAfterSlider: React.FC<BeforeAfterSliderProps> = ({
  beforeUrl,
  afterUrl,
  beforeLabel,
  afterLabel,
  heightClass = 'h-[340px] sm:h-[400px]',
}) => {
  const [position, setPosition] = useState(50);
  const containerRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const updateFromClientX = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    setPosition(pct);
  };

  return (
    <div className="space-y-3">
      <div
        ref={containerRef}
        className={`relative w-full overflow-hidden rounded-lg border border-slate-700/60 bg-[#060B14] select-none touch-none ${heightClass}`}
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          updateFromClientX(e.clientX);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
      >
        {/* After image (full background) */}
        <img
          src={resolveAssetUrl(afterUrl)}
          alt={afterLabel}
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-contain bg-[#060B14]"
          draggable={false}
        />

        {/* Before image clipped to slider position */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          <img
            src={resolveAssetUrl(beforeUrl)}
            alt={beforeLabel}
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-contain bg-[#060B14]"
            draggable={false}
          />
        </div>

        {/* Vertical divider line + handle */}
        <div
          className="pointer-events-none absolute top-0 bottom-0 w-px bg-cyan-400/90"
          style={{ left: `${position}%` }}
        >
          <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full border border-cyan-300/80 bg-[#090F1A]/90 text-cyan-300 shadow-lg">
            <MoveHorizontal className="h-4 w-4" />
          </div>
        </div>

        {/* Scrimmed corner labels */}
        <div className="pointer-events-none absolute bottom-3 left-3 rounded bg-slate-950/80 px-2.5 py-1 text-xs font-medium text-slate-100">
          {beforeLabel}
        </div>
        <div className="pointer-events-none absolute bottom-3 right-3 rounded bg-slate-950/80 px-2.5 py-1 text-xs font-medium text-cyan-200">
          {afterLabel}
        </div>
      </div>

      <div className="flex items-center gap-3 text-xs text-slate-400">
        <span className="whitespace-nowrap">{beforeLabel}</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(position)}
          onChange={(e) => setPosition(Number(e.target.value))}
          aria-label="Before and after comparison position"
          className="flex-1 accent-cyan-400 cursor-pointer"
        />
        <span className="font-mono tabular-nums text-slate-300 w-10 text-right">{Math.round(position)}%</span>
        <span className="whitespace-nowrap text-cyan-300">{afterLabel}</span>
      </div>
    </div>
  );
};
