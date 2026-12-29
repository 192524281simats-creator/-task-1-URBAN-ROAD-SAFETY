import React from 'react';
import {
  ArrowRight,
  BarChart,
  Building2,
  CheckCircle2,
  FileText,
  Layers,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart as ReBarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardSummary, NavPage } from '../types/inspection';

interface DashboardPageProps {
  summary: DashboardSummary | null;
  loading: boolean;
  onNavigate: (page: NavPage) => void;
  onSelectSession: (sessionId: string, page?: NavPage) => void;
}

const DAMAGE_COLORS: Record<string, string> = {
  'Potentially Damaged': '#F59E0B',
  'Not Damaged': '#10B981',
  'Uncertain / Review': '#38BDF8',
  'Not Analyzed': '#475569',
};

const CATEGORY_COLORS = ['#22D3EE', '#38BDF8', '#60A5FA', '#818CF8'];

export const DashboardPage: React.FC<DashboardPageProps> = ({
  summary,
  loading,
  onNavigate,
  onSelectSession,
}) => {
  const s: DashboardSummary = summary ?? {
    totalImages: 0,
    roadCount: 0,
    bridgeCount: 0,
    buildingCount: 0,
    publicInfraCount: 0,
    potentiallyDamagedCount: 0,
    notDamagedCount: 0,
    uncertainCount: 0,
    unanalyzedCount: 0,
    completedSessions: 0,
    totalReports: 0,
    categoryBreakdown: [
      { category: 'Road', count: 0 },
      { category: 'Bridge', count: 0 },
      { category: 'Building', count: 0 },
      { category: 'Public Infra', count: 0 },
    ],
    damageBreakdown: [
      { status: 'Potentially Damaged', count: 0 },
      { status: 'Not Damaged', count: 0 },
      { status: 'Uncertain / Review', count: 0 },
      { status: 'Not Analyzed', count: 0 },
    ],
    recentActivity: [],
    pipelineCounts: {
      uploaded: 0,
      lowLevel: 0,
      features: 0,
      segmentation: 0,
      infraClassification: 0,
      damageAnalysis: 0,
      reports: 0,
    },
  };

  const kpiCards = [
    { label: 'Total Uploaded Images', value: s.totalImages, note: 'Stored in SQLite' },
    { label: 'Road Images', value: s.roadCount, note: 'Pavements & asphalt' },
    { label: 'Bridge Images', value: s.bridgeCount, note: 'Spans & decks' },
    { label: 'Building Images', value: s.buildingCount, note: 'Facades & structures' },
    { label: 'Public Infrastructure', value: s.publicInfraCount, note: 'Footpaths & fixtures' },
    { label: 'Potentially Damaged', value: s.potentiallyDamagedCount, note: 'Flagged for review' },
    { label: 'Not Identified Damaged', value: s.notDamagedCount, note: 'Below screening cue' },
    { label: 'Completed Inspections', value: s.completedSessions, note: `${s.totalReports} PDF reports` },
  ];

  const pipelineSteps: Array<{ step: string; label: string; count: number; target: NavPage }> = [
    { step: '01', label: 'Image Upload', count: s.pipelineCounts.uploaded, target: 'upload' },
    { step: '02', label: 'Low-Level Vision', count: s.pipelineCounts.lowLevel, target: 'low-level' },
    { step: '03', label: 'Feature Extraction', count: s.pipelineCounts.features, target: 'features' },
    { step: '04', label: 'Segmentation', count: s.pipelineCounts.segmentation, target: 'segmentation' },
    { step: '05', label: 'Infra Classification', count: s.pipelineCounts.infraClassification, target: 'classification' },
    { step: '06', label: 'Damage Analysis', count: s.pipelineCounts.damageAnalysis, target: 'damage' },
    { step: '07', label: 'Inspection Reports', count: s.pipelineCounts.reports, target: 'reports' },
  ];

  return (
    <div className="space-y-6">
      {/* Intro Banner */}
      <section className="glass-panel rounded-xl px-6 py-6 flex flex-col md:flex-row md:items-center md:justify-between gap-5">
        <div className="max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Urban Infrastructure Visual Inspection
          </h1>
          <p className="mt-2 text-sm text-slate-300 leading-relaxed">
            Multi-level computer vision pipeline covering filtering, Canny and Sobel edge analysis, HOG and LBP feature extraction, threshold segmentation, contour detection, and experimental damage screening for roads, bridges, buildings, and public infrastructure.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('upload')}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 cursor-pointer whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            Upload Images
          </button>
          <button
            type="button"
            onClick={() => onNavigate('results')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/70 px-4 py-2.5 text-sm font-medium text-slate-100 transition-colors hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Layers className="h-4 w-4 text-cyan-300" />
            Compare Results
          </button>
        </div>
      </section>

      {/* KPI Grid (Real Zero-Initialized SQLite Metrics) */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-4" aria-label="Inspection summary metrics">
        {kpiCards.map((item) => (
          <div key={item.label} className="glass-panel rounded-xl px-4 py-4">
            <div className="text-xs font-medium text-slate-400">{item.label}</div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-white">
              {loading ? '—' : item.value}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">{item.note}</div>
          </div>
        ))}
      </section>

      {/* Charts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="glass-panel rounded-xl p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-white">Infrastructure Categories</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Distribution of uploaded and classified assets
              </p>
            </div>
            <Building2 className="h-4 w-4 text-cyan-300 shrink-0" />
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ReBarChart data={s.categoryBreakdown} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                <XAxis dataKey="category" tick={{ fill: '#94A3B8', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: 'rgba(56,189,248,0.08)' }}
                  contentStyle={{
                    backgroundColor: '#0E1626',
                    border: '1px solid rgba(148,163,184,0.2)',
                    borderRadius: '8px',
                    color: '#F1F5F9',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={52}>
                  {s.categoryBreakdown.map((entry, idx) => (
                    <Cell key={entry.category} fill={CATEGORY_COLORS[idx % CATEGORY_COLORS.length]} />
                  ))}
                </Bar>
              </ReBarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-panel rounded-xl p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-white">Damage Screening Summary</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Includes experimental screening and manual review overrides
              </p>
            </div>
            <ShieldAlert className="h-4 w-4 text-amber-300 shrink-0" />
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ReBarChart data={s.damageBreakdown} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                <XAxis dataKey="status" tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: 'rgba(56,189,248,0.08)' }}
                  contentStyle={{
                    backgroundColor: '#0E1626',
                    border: '1px solid rgba(148,163,184,0.2)',
                    borderRadius: '8px',
                    color: '#F1F5F9',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={52}>
                  {s.damageBreakdown.map((entry) => (
                    <Cell key={entry.status} fill={DAMAGE_COLORS[entry.status] || '#38BDF8'} />
                  ))}
                </Bar>
              </ReBarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Processing Pipeline Overview */}
      <section className="glass-panel rounded-xl p-5">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-white">Inspection Processing Pipeline</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Completed sessions across each stage in the database
            </p>
          </div>
          <BarChart className="h-4 w-4 text-cyan-300 shrink-0" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {pipelineSteps.map((st) => (
            <button
              key={st.step}
              type="button"
              onClick={() => onNavigate(st.target)}
              className="glass-subtle rounded-lg px-3 py-3 text-left transition-colors hover:border-cyan-400/40 hover:bg-slate-800/50 cursor-pointer"
            >
              <div className="font-mono text-[11px] text-cyan-300">{st.step}</div>
              <div className="mt-1 text-xs font-semibold text-slate-200 leading-snug">{st.label}</div>
              <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-white">{st.count}</div>
            </button>
          ))}
        </div>
      </section>

      {/* Recent Inspection Activity */}
      <section className="glass-panel rounded-xl p-5">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-white">Recent Inspection Activity</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Live database records — starts empty until images are uploaded
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:text-cyan-200 cursor-pointer whitespace-nowrap"
          >
            View All History
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {s.recentActivity.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-700/80 py-10 px-4 text-center">
            <p className="text-sm text-slate-300">No inspection sessions recorded yet.</p>
            <p className="text-xs text-slate-500 mt-1">
              Upload one or more road, bridge, building, or public infrastructure images to begin real analysis.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload First Image
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-left text-xs font-medium text-slate-400">
                  <th className="py-2.5 pr-4">Session ID</th>
                  <th className="py-2.5 pr-4">Image Filename</th>
                  <th className="py-2.5 pr-4">Category</th>
                  <th className="py-2.5 pr-4">Damage Screening</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {s.recentActivity.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-800/35 transition-colors">
                    <td className="py-3 pr-4 font-mono text-xs text-cyan-300 whitespace-nowrap">{row.id}</td>
                    <td className="py-3 pr-4 text-slate-200 max-w-[220px] truncate">{row.filename}</td>
                    <td className="py-3 pr-4 text-slate-300 whitespace-nowrap">{row.category}</td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          row.damageStatus === 'Potentially Damaged'
                            ? 'text-amber-300'
                            : row.damageStatus === 'Not Identified as Damaged'
                            ? 'text-emerald-300'
                            : 'text-slate-400'
                        }`}
                      >
                        {row.damageStatus}
                      </span>
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap text-xs text-slate-300 capitalize">
                      {row.processingStatus}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectSession(row.id, 'results')}
                        className="text-xs font-medium text-cyan-300 hover:text-cyan-200 cursor-pointer"
                      >
                        Open Results
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Quick Academic Notice */}
      <section className="glass-subtle rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <CheckCircle2 className="h-5 w-5 text-cyan-300 shrink-0" />
        <p className="text-xs text-slate-300 leading-relaxed">
          All image processing, HOG/LBP feature extraction, segmentation, contours, and PDF reports operate on real uploaded images stored in SQLite. Category and damage classification run as clearly labeled experimental baselines until a labelled training dataset and validated model are supplied.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="sm:ml-auto inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:text-cyan-200 whitespace-nowrap cursor-pointer shrink-0"
        >
          <FileText className="h-3.5 w-3.5" />
          Reports & Exports
        </button>
      </section>
    </div>
  );
};
