import React from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Building2,
  FileText,
  History,
  Layers,
  LayoutDashboard,
  ScanLine,
  ShieldAlert,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import type { HealthResponse, NavPage } from '../types/inspection';

interface SidebarProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  health: HealthResponse | null;
  sessionCount: number;
}

export const NAV_ITEMS: Array<{
  id: NavPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'upload', label: 'Image Upload', icon: Upload },
  { id: 'low-level', label: 'Low-Level Vision', icon: SlidersHorizontal },
  { id: 'features', label: 'Feature Extraction', icon: Activity },
  { id: 'segmentation', label: 'Image Segmentation', icon: ScanLine },
  { id: 'classification', label: 'Infra Classification', icon: Building2 },
  { id: 'damage', label: 'Damage Analysis', icon: ShieldAlert },
  { id: 'results', label: 'Results & Comparison', icon: Layers },
  { id: 'reports', label: 'Inspection Reports', icon: FileText },
  { id: 'history', label: 'Inspection History', icon: History },
  { id: 'about', label: 'About Project', icon: BookOpen },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  onNavigate,
  mobileOpen,
  onCloseMobile,
  health,
  sessionCount,
}) => {
  const navContent = (
    <div className="flex h-full flex-col bg-[#0B1220] border-r border-slate-800/80">
      <div className="flex items-center justify-between px-5 py-5 border-b border-slate-800/70">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
              <BarChart3 className="h-4 w-4" />
            </div>
            <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap truncate">
              UrbanInspect AI
            </span>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-400 leading-snug">
            Multi-Level Visual Analysis
          </p>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer text-left ${
                isActive
                  ? 'bg-cyan-500/12 text-cyan-200 border border-cyan-400/25'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white border border-transparent'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-cyan-300' : 'text-slate-400'}`} />
              <span className="truncate whitespace-nowrap">{item.label}</span>
              {item.id === 'history' && sessionCount > 0 && (
                <span className="ml-auto font-mono tabular-nums text-[11px] text-slate-400">
                  {sessionCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-4 py-3.5 border-t border-slate-800/70 text-[11px] text-slate-400 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span>Backend API</span>
          <span className={health?.status === 'ok' ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
            {health?.status === 'ok' ? 'Connected' : 'Checking'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span>Storage</span>
          <span className="text-slate-300 font-mono">SQLite</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span>Trained ML Model</span>
          <span className="text-slate-300">Baseline Mode</span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block fixed inset-y-0 left-0 z-30 w-64">{navContent}</aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs" onClick={onCloseMobile} />
          <aside className="relative z-10 w-68 max-w-[85vw] h-full">{navContent}</aside>
        </div>
      )}
    </>
  );
};
