import React from 'react';
import { Upload } from 'lucide-react';
import type { NavPage } from '../types/inspection';

interface EmptySessionStateProps {
  title: string;
  description: string;
  onNavigate: (page: NavPage) => void;
}

export const EmptySessionState: React.FC<EmptySessionStateProps> = ({
  title,
  description,
  onNavigate,
}) => (
  <div className="glass-panel rounded-xl px-6 py-16 text-center">
    <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-slate-700/70 bg-slate-900/80 text-cyan-300">
      <Upload className="h-5 w-5" />
    </div>
    <h2 className="text-lg font-semibold text-slate-100">{title}</h2>
    <p className="mx-auto mt-2 max-w-md text-sm text-slate-400 leading-relaxed">{description}</p>
    <button
      type="button"
      onClick={() => onNavigate('upload')}
      className="mt-6 inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 cursor-pointer whitespace-nowrap"
    >
      <Upload className="h-4 w-4" />
      Upload Infrastructure Image
    </button>
  </div>
);
