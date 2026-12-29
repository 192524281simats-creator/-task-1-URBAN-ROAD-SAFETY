import React, { useState } from 'react';
import { Expand, X } from 'lucide-react';
import { resolveAssetUrl } from '../services/api';

interface ImageTileProps {
  url: string;
  label: string;
  caption?: string;
  aspectClass?: string;
}

export const ImageTile: React.FC<ImageTileProps> = ({
  url,
  label,
  caption,
  aspectClass = 'aspect-[4/3]',
}) => {
  const [expanded, setExpanded] = useState(false);
  const [failed, setFailed] = useState(false);
  const src = resolveAssetUrl(url);

  return (
    <>
      <figure className="glass-subtle rounded-lg overflow-hidden">
        <div className={`relative w-full bg-[#060B14] ${aspectClass}`}>
          {!failed && src ? (
            <img
              src={src}
              alt={label}
              referrerPolicy="no-referrer"
              onError={() => setFailed(true)}
              className="h-full w-full object-contain"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center p-4 text-xs text-slate-500">
              Output unavailable
            </div>
          )}
          {!failed && src && (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              title={`Expand ${label}`}
              aria-label={`Expand ${label}`}
              className="absolute top-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-md bg-slate-950/75 text-slate-200 transition-colors hover:bg-slate-900 hover:text-cyan-300 cursor-pointer"
            >
              <Expand className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <figcaption className="px-3.5 py-2.5 border-t border-slate-800/80">
          <div className="text-xs font-semibold text-slate-200">{label}</div>
          {caption && <div className="mt-0.5 text-[11px] text-slate-400 leading-snug">{caption}</div>}
        </figcaption>
      </figure>

      {expanded && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm"
          onClick={() => setExpanded(false)}
          role="dialog"
          aria-modal="true"
          aria-label={label}
        >
          <div
            className="relative max-w-5xl w-full rounded-xl border border-slate-700/70 bg-[#0B1220] p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">{label}</h3>
                {caption && <p className="text-xs text-slate-400 mt-0.5">{caption}</p>}
              </div>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="flex h-8 w-8 items-center justify-center rounded-md text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
                aria-label="Close preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 flex max-h-[75vh] items-center justify-center overflow-hidden rounded-lg bg-[#060B14]">
              <img
                src={src}
                alt={label}
                referrerPolicy="no-referrer"
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
