import React, { useMemo, useState } from 'react';
import { Download, ExternalLink, Search, Trash2 } from 'lucide-react';
import {
  deleteHistorySession,
  extractApiError,
  getCsvExportUrl,
  getReportDownloadUrl,
} from '../services/api';
import type { InfrastructureCategory, InspectionSession, NavPage } from '../types/inspection';

interface HistoryPageProps {
  sessions: InspectionSession[];
  onRefresh: () => Promise<void>;
  onSelectSession: (sessionId: string, page?: NavPage) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({
  sessions,
  onRefresh,
  onSelectSession,
  onNotify,
}) => {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | InfrastructureCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'uploaded' | 'partial' | 'completed'>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sessions.filter((s) => {
      const cat = s.infrastructureClassification?.predictedCategory ?? s.expectedCategory;
      if (categoryFilter !== 'all' && cat !== categoryFilter && s.expectedCategory !== categoryFilter) {
        return false;
      }
      if (statusFilter !== 'all' && s.processingStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        s.id.toLowerCase().includes(q) ||
        s.originalFilename.toLowerCase().includes(q) ||
        s.expectedCategory.toLowerCase().includes(q)
      );
    });
  }, [sessions, query, categoryFilter, statusFilter]);

  const handleDelete = async (sessionId: string) => {
    setDeleting(true);
    try {
      await deleteHistorySession(sessionId);
      setConfirmDeleteId(null);
      await onRefresh();
      onNotify('info', `Deleted inspection session ${sessionId} and associated files.`);
    } catch (err) {
      onNotify('error', extractApiError(err, 'Failed to delete session.'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="glass-panel rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-white">Inspection History</h1>
            <p className="mt-1 text-sm text-slate-400">
              Persistent SQLite log of real uploaded images, processing stages, damage screening outcomes, and generated PDF reports.
            </p>
          </div>
          {sessions.length > 0 && (
            <a
              href={getCsvExportUrl()}
              download="urbaninspect-summary.csv"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/70 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-cyan-300" />
              Export CSV
            </a>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search session ID or filename..."
              className="w-full rounded-lg border border-slate-700 bg-[#0B1220] pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | InfrastructureCategory)}
            aria-label="Filter by category"
            className="rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
          >
            <option value="all">All Categories</option>
            <option value="Road">Road</option>
            <option value="Bridge">Bridge</option>
            <option value="Building">Building</option>
            <option value="Public Infrastructure">Public Infrastructure</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'uploaded' | 'partial' | 'completed')}
            aria-label="Filter by processing status"
            className="rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="uploaded">Uploaded Only</option>
            <option value="partial">Partially Processed</option>
            <option value="completed">Completed Pipeline</option>
          </select>
        </div>

        {sessions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-700/80 py-12 text-center text-sm text-slate-400">
            No inspection sessions stored in SQLite yet. Upload an infrastructure image to start recording history.
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-700/80 py-10 text-center text-sm text-slate-400">
            No sessions match your current search or filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-left text-slate-400">
                  <th className="py-2.5 pr-4">Session ID</th>
                  <th className="py-2.5 pr-4">Filename</th>
                  <th className="py-2.5 pr-4">Category</th>
                  <th className="py-2.5 pr-4">Stages</th>
                  <th className="py-2.5 pr-4">Damage Screening</th>
                  <th className="py-2.5 pr-4">Uploaded</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filtered.map((s) => {
                  const doneCount = Object.values(s.stages).filter((v) => v === 'completed').length;
                  const latestReport = s.reports[0];
                  const effectiveDamage = s.damageAnalysis
                    ? s.damageAnalysis.manualReview.overrideDamageStatus ?? s.damageAnalysis.status
                    : 'Not Analyzed';
                  return (
                    <tr key={s.id} className="hover:bg-slate-800/35">
                      <td className="py-3 pr-4 font-mono text-cyan-300 whitespace-nowrap">{s.id}</td>
                      <td className="py-3 pr-4 text-slate-200 max-w-[190px] truncate">{s.originalFilename}</td>
                      <td className="py-3 pr-4 text-slate-300 whitespace-nowrap">
                        {s.infrastructureClassification?.predictedCategory ?? s.expectedCategory}
                      </td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {doneCount}/5
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <span
                          className={
                            effectiveDamage === 'Potentially Damaged'
                              ? 'text-amber-300 font-medium'
                              : effectiveDamage === 'Not Identified as Damaged'
                              ? 'text-emerald-300 font-medium'
                              : 'text-slate-400'
                          }
                        >
                          {effectiveDamage}
                        </span>
                      </td>
                      <td className="py-3 pr-4 font-mono text-slate-400 whitespace-nowrap">
                        {s.createdAt.replace('T', ' ').slice(0, 16)}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectSession(s.id, 'results')}
                            className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-slate-200 hover:bg-slate-800 cursor-pointer"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Open
                          </button>
                          {latestReport && (
                            <a
                              href={getReportDownloadUrl(latestReport.id)}
                              download={latestReport.filename}
                              className="inline-flex items-center gap-1 rounded border border-cyan-500/40 px-2 py-1 text-cyan-200 hover:bg-cyan-500/15"
                              title="Download latest PDF report"
                            >
                              <Download className="h-3 w-3" />
                              PDF
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(s.id)}
                            aria-label={`Delete ${s.id}`}
                            className="rounded border border-slate-700 p-1 text-slate-400 hover:border-rose-500/50 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Inline Delete Confirmation Dialog */}
      {confirmDeleteId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm session deletion"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-[#0E1626] p-6 space-y-4">
            <h2 className="text-base font-semibold text-white">Delete Inspection Session?</h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              This will permanently remove session <span className="font-mono text-cyan-300">{confirmDeleteId}</span>, all processed images, and any generated PDF reports from the server and SQLite database.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                disabled={deleting}
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDelete(confirmDeleteId)}
                disabled={deleting}
                className="rounded-lg bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-50 cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
