import React, { useState } from 'react';
import { CheckCircle2, Circle, Download, FileSpreadsheet, FileText } from 'lucide-react';
import { EmptySessionState } from '../components/EmptySessionState';
import {
  extractApiError,
  generateReport,
  getCsvExportUrl,
  getReportDownloadUrl,
} from '../services/api';
import type { InspectionSession, NavPage } from '../types/inspection';

interface ReportsPageProps {
  session: InspectionSession | null;
  sessions: InspectionSession[];
  onRefresh: (sessionId?: string) => Promise<void>;
  onNavigate: (page: NavPage) => void;
  onSelectSession: (sessionId: string, page?: NavPage) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const ReportsPage: React.FC<ReportsPageProps> = ({
  session,
  sessions,
  onRefresh,
  onNavigate,
  onSelectSession,
  onNotify,
}) => {
  const [generating, setGenerating] = useState(false);

  const allReports = sessions.flatMap((s) =>
    s.reports.map((r) => ({ ...r, originalFilename: s.originalFilename, category: s.expectedCategory }))
  );

  const handleGenerate = async () => {
    if (!session) return;
    setGenerating(true);
    try {
      const { report } = await generateReport(session.id);
      await onRefresh(session.id);
      onNotify('success', `Generated PDF report ${report.id}.`);
    } catch (err) {
      onNotify('error', extractApiError(err, 'Failed to generate PDF inspection report.'));
    } finally {
      setGenerating(false);
    }
  };

  const checklist = session
    ? [
        { label: 'Metadata & Original Image', done: true },
        { label: 'Low-Level Filtering, Canny Edges & Sobel Gradients', done: session.stages.low_level === 'completed' },
        { label: 'HOG, LBP, Gradient & Texture Descriptors', done: session.stages.features === 'completed' },
        { label: 'Segmentation Mask, Contours & Candidate Regions', done: session.stages.segmentation === 'completed' },
        { label: 'Infrastructure Category Classification (Baseline)', done: session.stages.infrastructure_classification === 'completed' },
        { label: 'Damage Screening & Manual Review Findings', done: session.stages.damage_analysis === 'completed' },
      ]
    : [];

  return (
    <div className="space-y-6">
      <section className="glass-panel rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white">Inspection Reports & Exports</h1>
          <p className="mt-1 text-sm text-slate-400">
            Generate structured PDF inspection reports with embedded visualizations or export session summaries as CSV.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <a
            href={getCsvExportUrl()}
            download="urbaninspect-summary.csv"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/70 px-4 py-2 text-xs font-medium text-slate-100 hover:bg-slate-800 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4 text-cyan-300" />
            Export CSV Summary
          </a>
        </div>
      </section>

      {!session ? (
        <EmptySessionState
          title="Select or Upload an Image to Generate a PDF Report"
          description="Upload an infrastructure image first so the report generator can compile real analysis metrics and processed visualizations."
          onNavigate={onNavigate}
        />
      ) : (
        <section className="glass-panel rounded-xl p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-white">
                Generate PDF Report for {session.originalFilename}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 font-mono">
                {session.id} · {session.width}×{session.height} px · {session.expectedCategory}
              </p>
            </div>
            <button
              type="button"
              disabled={generating}
              onClick={() => void handleGenerate()}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <FileText className="h-4 w-4" />
              {generating ? 'Generating PDF...' : 'Generate Infrastructure Inspection Report'}
            </button>
          </div>

          <div className="pt-3 border-t border-slate-800/80">
            <h3 className="text-xs font-semibold text-slate-300 mb-3">
              Sections Included in Report (incomplete stages are marked Not Performed)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {checklist.map((item) => (
                <div key={item.label} className="flex items-center gap-2.5 text-xs">
                  {item.done ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Circle className="h-4 w-4 text-slate-500 shrink-0" />
                  )}
                  <span className={item.done ? 'text-slate-200' : 'text-slate-400'}>
                    {item.label}
                  </span>
                  <span className={`ml-auto font-mono text-[11px] ${item.done ? 'text-emerald-300' : 'text-slate-500'}`}>
                    {item.done ? 'Included' : 'Not Performed'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Generated PDF Reports Archive */}
      <section className="glass-panel rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-white">
          Generated PDF Reports ({allReports.length})
        </h2>
        {allReports.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-700/80 py-10 px-4 text-center text-sm text-slate-400">
            No PDF inspection reports generated yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-left text-slate-400">
                  <th className="py-2.5 pr-4">Report ID</th>
                  <th className="py-2.5 pr-4">Session</th>
                  <th className="py-2.5 pr-4">Source Image</th>
                  <th className="py-2.5 pr-4">Category</th>
                  <th className="py-2.5 pr-4 text-right">PDF Size</th>
                  <th className="py-2.5 pr-4">Generated At</th>
                  <th className="py-2.5 text-right">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {allReports.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-800/35">
                    <td className="py-3 pr-4 font-mono text-cyan-300 whitespace-nowrap">{r.id}</td>
                    <td className="py-3 pr-4">
                      <button
                        type="button"
                        onClick={() => onSelectSession(r.sessionId, 'results')}
                        className="font-mono text-slate-300 hover:text-cyan-200 cursor-pointer"
                      >
                        {r.sessionId}
                      </button>
                    </td>
                    <td className="py-3 pr-4 text-slate-200 max-w-[200px] truncate">{r.originalFilename}</td>
                    <td className="py-3 pr-4 text-slate-300 whitespace-nowrap">{r.category}</td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {(r.fileSizeBytes / 1024).toFixed(1)} KB
                    </td>
                    <td className="py-3 pr-4 font-mono text-slate-400 whitespace-nowrap">
                      {r.createdAt.replace('T', ' ').slice(0, 16)} UTC
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <a
                        href={getReportDownloadUrl(r.id)}
                        download={r.filename}
                        className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download PDF
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
