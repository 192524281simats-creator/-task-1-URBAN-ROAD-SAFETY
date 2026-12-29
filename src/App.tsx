import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Info, Menu, Upload, X, AlertCircle } from 'lucide-react';
import { NAV_ITEMS, Sidebar } from './components/Sidebar';
import { DashboardPage } from './pages/DashboardPage';
import { UploadPage } from './pages/UploadPage';
import { LowLevelPage } from './pages/LowLevelPage';
import { FeaturesPage } from './pages/FeaturesPage';
import { SegmentationPage } from './pages/SegmentationPage';
import { ClassificationPage } from './pages/ClassificationPage';
import { DamageAnalysisPage } from './pages/DamageAnalysisPage';
import { ResultsPage } from './pages/ResultsPage';
import { ReportsPage } from './pages/ReportsPage';
import { HistoryPage } from './pages/HistoryPage';
import { AboutPage } from './pages/AboutPage';
import { extractApiError, getDashboard, getHealth, getHistory } from './services/api';
import type { DashboardSummary, HealthResponse, InspectionSession, NavPage } from './types/inspection';

interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

const SESSION_AWARE_PAGES = new Set<NavPage>([
  'low-level',
  'features',
  'segmentation',
  'classification',
  'damage',
  'results',
  'reports',
]);

export default function App() {
  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [sessions, setSessions] = useState<InspectionSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const notify = useCallback((type: ToastMessage['type'], message: string) => {
    const id = Date.now();
    setToast({ id, type, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  }, []);

  const refreshAll = useCallback(
    async (selectId?: string) => {
      try {
        const [dashData, histData] = await Promise.all([getDashboard(), getHistory()]);
        setDashboard(dashData);
        setSessions(histData.sessions);
        if (selectId) {
          setActiveSessionId(selectId);
        } else {
          setActiveSessionId((prev) => {
            if (prev && histData.sessions.some((s) => s.id === prev)) return prev;
            return histData.sessions[0]?.id ?? null;
          });
        }
      } catch (err) {
        notify('error', extractApiError(err, 'Failed to sync with backend API.'));
      } finally {
        setLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const h = await getHealth();
        if (active) setHealth(h);
      } catch {
        if (active) setHealth(null);
      }
      if (active) await refreshAll();
    })();
    return () => {
      active = false;
    };
  }, [refreshAll]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;
  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activePage) ?? NAV_ITEMS[0];

  const handleSelectSession = (sessionId: string, page?: NavPage) => {
    setActiveSessionId(sessionId);
    if (page) setActivePage(page);
  };

  return (
    <div className="min-h-screen bg-[#090F1A] text-slate-100">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        health={health}
        sessionCount={sessions.length}
      />

      {/* Main Content Area */}
      <div className="lg:pl-64 flex min-h-screen flex-col">
        {/* Clean Single-Row Top Bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-800/80 bg-[#090F1A]/90 px-4 sm:px-6 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 whitespace-nowrap">UrbanInspect AI</span>
              <span className="hidden sm:inline text-slate-600">/</span>
              <span className="font-semibold text-white truncate whitespace-nowrap">{activeNavMeta.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {SESSION_AWARE_PAGES.has(activePage) && sessions.length > 0 && (
              <select
                value={activeSessionId ?? ''}
                onChange={(e) => setActiveSessionId(e.target.value)}
                aria-label="Active inspection image"
                className="hidden sm:block max-w-[230px] rounded-lg border border-slate-700 bg-[#0E1626] px-3 py-1.5 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none truncate"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id} · {s.originalFilename}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setActivePage('upload')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Image
            </button>
          </div>
        </header>

        {/* Inline Toast Banner */}
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 max-w-sm">
            <div
              role="status"
              className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs shadow-xl backdrop-blur-md ${
                toast.type === 'success'
                  ? 'border-emerald-500/40 bg-[#0C1F1C]/95 text-emerald-100'
                  : toast.type === 'error'
                  ? 'border-rose-500/40 bg-[#241016]/95 text-rose-100'
                  : 'border-cyan-500/40 bg-[#0C1929]/95 text-cyan-100'
              }`}
            >
              {toast.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : toast.type === 'error' ? (
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
              ) : (
                <Info className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
              )}
              <span className="leading-snug flex-1">{toast.message}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Active Page Content */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
          {SESSION_AWARE_PAGES.has(activePage) && sessions.length > 0 && (
            <div className="sm:hidden mb-4">
              <label htmlFor="mobile-session-select" className="block text-[11px] text-slate-400 mb-1">
                Active Inspection Session
              </label>
              <select
                id="mobile-session-select"
                value={activeSessionId ?? ''}
                onChange={(e) => setActiveSessionId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0E1626] px-3 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id} · {s.originalFilename}
                  </option>
                ))}
              </select>
            </div>
          )}

          {activePage === 'dashboard' && (
            <DashboardPage
              summary={dashboard}
              loading={loading}
              onNavigate={setActivePage}
              onSelectSession={handleSelectSession}
            />
          )}
          {activePage === 'upload' && (
            <UploadPage
              sessions={sessions}
              onRefresh={refreshAll}
              onSelectSession={handleSelectSession}
              onNotify={notify}
            />
          )}
          {activePage === 'low-level' && (
            <LowLevelPage
              session={activeSession}
              onRefresh={refreshAll}
              onNavigate={setActivePage}
              onNotify={notify}
            />
          )}
          {activePage === 'features' && (
            <FeaturesPage
              session={activeSession}
              onRefresh={refreshAll}
              onNavigate={setActivePage}
              onNotify={notify}
            />
          )}
          {activePage === 'segmentation' && (
            <SegmentationPage
              session={activeSession}
              onRefresh={refreshAll}
              onNavigate={setActivePage}
              onNotify={notify}
            />
          )}
          {activePage === 'classification' && (
            <ClassificationPage
              session={activeSession}
              onRefresh={refreshAll}
              onNavigate={setActivePage}
              onNotify={notify}
            />
          )}
          {activePage === 'damage' && (
            <DamageAnalysisPage
              session={activeSession}
              onRefresh={refreshAll}
              onNavigate={setActivePage}
              onNotify={notify}
            />
          )}
          {activePage === 'results' && (
            <ResultsPage
              session={activeSession}
              onRefresh={refreshAll}
              onNavigate={setActivePage}
              onNotify={notify}
            />
          )}
          {activePage === 'reports' && (
            <ReportsPage
              session={activeSession}
              sessions={sessions}
              onRefresh={refreshAll}
              onNavigate={setActivePage}
              onSelectSession={handleSelectSession}
              onNotify={notify}
            />
          )}
          {activePage === 'history' && (
            <HistoryPage
              sessions={sessions}
              onRefresh={refreshAll}
              onSelectSession={handleSelectSession}
              onNotify={notify}
            />
          )}
          {activePage === 'about' && <AboutPage />}
        </main>

        <footer className="border-t border-slate-800/70 px-6 py-4 text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span>UrbanInspect AI · Multi-Level Visual Analysis System for Urban Infrastructure</span>
          <span>Computer Vision outputs are deterministic; classification results are experimental baselines requiring human review.</span>
        </footer>
      </div>
    </div>
  );
}
