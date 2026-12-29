import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Play, Save } from 'lucide-react';
import { EmptySessionState } from '../components/EmptySessionState';
import { ImageTile } from '../components/ImageTile';
import { extractApiError, runDamageAnalysis, submitManualReview } from '../services/api';
import type { DamageStatus, InspectionSession, ManualReviewStatus, NavPage } from '../types/inspection';

interface DamageAnalysisPageProps {
  session: InspectionSession | null;
  onRefresh: (sessionId?: string) => Promise<void>;
  onNavigate: (page: NavPage) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const REVIEW_STATUSES: ManualReviewStatus[] = [
  'Pending Review',
  'Confirmed Damage',
  'Rejected (False Positive)',
  'Needs Field Visit',
];

const DAMAGE_OVERRIDE_OPTIONS: Array<{ label: string; value: DamageStatus | '' }> = [
  { label: 'Keep automated screening status', value: '' },
  { label: 'Potentially Damaged', value: 'Potentially Damaged' },
  { label: 'Not Identified as Damaged', value: 'Not Identified as Damaged' },
  { label: 'Uncertain / Requires Manual Inspection', value: 'Uncertain / Requires Manual Inspection' },
];

export const DamageAnalysisPage: React.FC<DamageAnalysisPageProps> = ({
  session,
  onRefresh,
  onNavigate,
  onNotify,
}) => {
  const [running, setRunning] = useState(false);
  const [savingReview, setSavingReview] = useState(false);
  const [reviewStatus, setReviewStatus] = useState<ManualReviewStatus>('Pending Review');
  const [reviewerNotes, setReviewerNotes] = useState('');
  const [overrideStatus, setOverrideStatus] = useState<DamageStatus | ''>('');

  useEffect(() => {
    if (session?.damageAnalysis?.manualReview) {
      setReviewStatus(session.damageAnalysis.manualReview.status);
      setReviewerNotes(session.damageAnalysis.manualReview.reviewerNotes);
      setOverrideStatus(session.damageAnalysis.manualReview.overrideDamageStatus ?? '');
    } else {
      setReviewStatus('Pending Review');
      setReviewerNotes('');
      setOverrideStatus('');
    }
  }, [session?.id, session?.damageAnalysis?.manualReview.reviewedAt]);

  if (!session) {
    return (
      <EmptySessionState
        title="No Image Selected for Damage Analysis"
        description="Upload an infrastructure photograph to run experimental visual-evidence damage screening and manual inspector verification."
        onNavigate={onNavigate}
      />
    );
  }

  const handleRun = async () => {
    setRunning(true);
    try {
      await runDamageAnalysis(session.id);
      await onRefresh(session.id);
      onNotify('success', 'Experimental damage screening completed.');
    } catch (err) {
      onNotify('error', extractApiError(err, 'Damage analysis failed.'));
    } finally {
      setRunning(false);
    }
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingReview(true);
    try {
      await submitManualReview(
        session.id,
        reviewStatus,
        reviewerNotes.trim(),
        overrideStatus === '' ? null : overrideStatus
      );
      await onRefresh(session.id);
      onNotify('success', 'Manual inspection verification saved to SQLite.');
    } catch (err) {
      onNotify('error', extractApiError(err, 'Failed to save manual review.'));
    } finally {
      setSavingReview(false);
    }
  };

  const da = session.damageAnalysis;
  const effectiveStatus = da ? da.manualReview.overrideDamageStatus ?? da.status : null;

  return (
    <div className="space-y-6">
      <section className="glass-panel rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white">Damage Analysis & Manual Verification</h1>
          <p className="mt-1 text-sm text-slate-400">
            Screens visual evidence (crack-like edges, texture variance, irregular contours) for{' '}
            <span className="text-slate-200 font-medium">{session.originalFilename}</span>.
          </p>
        </div>
        <button
          type="button"
          disabled={running}
          onClick={() => void handleRun()}
          className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Play className="h-4 w-4" />
          {running ? 'Analyzing...' : da ? 'Re-run Damage Screening' : 'Run Damage Analysis'}
        </button>
      </section>

      <section className="glass-subtle rounded-xl px-5 py-4 flex items-start gap-3">
        <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-300 leading-relaxed">
          <strong className="text-amber-200">Important Academic Disclaimer:</strong> This module implements an{' '}
          <span className="text-slate-100 font-medium">experimental visual-evidence baseline</span>, not a verified AI damage diagnosis. Edge density, irregular contours, and texture variation can be triggered by shadows, road markings, stains, or moisture. Structural severity remains marked <strong className="text-slate-100">Unassessed</strong> until a validated engineering rubric and labelled dataset are provided.
        </p>
      </section>

      {!da ? (
        <div className="glass-panel rounded-xl px-6 py-12 text-center">
          <p className="text-sm text-slate-300">Damage analysis has not been run for this image yet.</p>
          <p className="mt-1 text-xs text-slate-500">
            Click Run Damage Analysis above. Required low-level, feature, and segmentation stages will run automatically if missing.
          </p>
        </div>
      ) : (
        <>
          {/* Summary KPIs */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="glass-panel rounded-xl px-5 py-4">
              <div className="text-xs text-slate-400">Effective Screening Status</div>
              <div
                className={`mt-1.5 text-lg font-bold ${
                  effectiveStatus === 'Potentially Damaged'
                    ? 'text-amber-300'
                    : effectiveStatus === 'Not Identified as Damaged'
                    ? 'text-emerald-300'
                    : 'text-sky-300'
                }`}
              >
                {effectiveStatus}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                {da.manualReview.overrideDamageStatus
                  ? `Human override (baseline was: ${da.status})`
                  : 'Experimental baseline indication'}
              </div>
            </div>
            <div className="glass-panel rounded-xl px-5 py-4">
              <div className="text-xs text-slate-400">Candidate Regions</div>
              <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-white">
                {da.candidateRegionCount}
              </div>
              <div className="mt-1 text-[11px] text-slate-400 font-mono">
                {da.irregularAreaCoveragePct}% of image area
              </div>
            </div>
            <div className="glass-panel rounded-xl px-5 py-4">
              <div className="text-xs text-slate-400">Structural Severity</div>
              <div className="mt-1.5 text-base font-semibold text-slate-200">Unassessed</div>
              <div className="mt-1 text-[11px] text-slate-400">
                Requires validated scoring rubric
              </div>
            </div>
          </section>

          {/* Evidence & Candidate Overlay */}
          <section className="grid grid-cols-1 lg:grid-cols-5 gap-5">
            <div className="lg:col-span-2 space-y-4">
              {session.segmentation ? (
                <ImageTile
                  url={session.segmentation.highlightUrl}
                  label="Candidate Anomaly Regions"
                  caption="Amber regions highlight irregular contours flagged for inspector check."
                />
              ) : (
                <ImageTile url={session.originalUrl} label="Original Image" caption="Segmentation overlay unavailable." />
              )}
              <div className="glass-panel rounded-xl p-5 space-y-2">
                <h2 className="text-sm font-semibold text-white">Recommendation</h2>
                <p className="text-xs text-slate-300 leading-relaxed">{da.manualInspectionRecommendation}</p>
                <div className="pt-2 border-t border-slate-800/80 text-[11px] text-slate-400">
                  Method: {da.classificationMethod}
                </div>
              </div>
            </div>

            <div className="lg:col-span-3 glass-panel rounded-xl p-6 space-y-4">
              <h2 className="text-base font-semibold text-white">Extracted Visual Evidence</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-left text-slate-400">
                      <th className="py-2 pr-3">Evidence Signal</th>
                      <th className="py-2 pr-3 text-right">Measured</th>
                      <th className="py-2 pr-3">Cue</th>
                      <th className="py-2">Observation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {da.evidenceItems.map((item) => (
                      <tr key={item.signal}>
                        <td className="py-3 pr-3 font-medium text-slate-200">
                          {item.signal}
                          <div className="text-[10px] text-slate-500 mt-0.5">{item.thresholdNote}</div>
                        </td>
                        <td className="py-3 pr-3 text-right font-mono tabular-nums text-white whitespace-nowrap">
                          {item.measuredValue}
                        </td>
                        <td className="py-3 pr-3 whitespace-nowrap">
                          {item.indicatesAnomaly ? (
                            <span className="text-amber-300 font-medium">Flagged</span>
                          ) : (
                            <span className="text-emerald-300 font-medium">Normal</span>
                          )}
                        </td>
                        <td className="py-3 text-slate-400 leading-snug">{item.interpretation}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Manual Inspector Verification Form */}
          <section className="glass-panel rounded-xl p-6">
            <form onSubmit={(e) => void handleSaveReview(e)} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-white">Manual Inspector Verification</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Confirm, reject false positives, or override the experimental baseline indication. Saved directly to SQLite.
                  </p>
                </div>
                {da.manualReview.reviewedAt && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Reviewed {da.manualReview.reviewedAt.replace('T', ' ').slice(0, 16)} UTC
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="review-status" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Inspector Review Status
                  </label>
                  <select
                    id="review-status"
                    value={reviewStatus}
                    onChange={(e) => setReviewStatus(e.target.value as ManualReviewStatus)}
                    className="w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                  >
                    {REVIEW_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="review-override" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Human-Confirmed Finding Override
                  </label>
                  <select
                    id="review-override"
                    value={overrideStatus}
                    onChange={(e) => setOverrideStatus(e.target.value as DamageStatus | '')}
                    className="w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                  >
                    {DAMAGE_OVERRIDE_OPTIONS.map((opt) => (
                      <option key={opt.label} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="reviewer-notes" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Inspector Notes & Observations
                </label>
                <textarea
                  id="reviewer-notes"
                  rows={3}
                  value={reviewerNotes}
                  onChange={(e) => setReviewerNotes(e.target.value)}
                  maxLength={800}
                  placeholder="Document whether highlighted contours correspond to real structural cracking, shadows, joint lines, or debris..."
                  className="w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingReview}
                  className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-4 w-4" />
                  {savingReview ? 'Saving...' : 'Save Manual Verification'}
                </button>
              </div>
            </form>
          </section>
        </>
      )}
    </div>
  );
};
