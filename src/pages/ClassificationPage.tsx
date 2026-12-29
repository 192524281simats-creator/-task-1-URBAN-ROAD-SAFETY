import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Play } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptySessionState } from '../components/EmptySessionState';
import { extractApiError, resolveAssetUrl, runInfraClassification } from '../services/api';
import type { InfrastructureCategory, InspectionSession, NavPage } from '../types/inspection';

interface ClassificationPageProps {
  session: InspectionSession | null;
  onRefresh: (sessionId?: string) => Promise<void>;
  onNavigate: (page: NavPage) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const CATEGORIES: InfrastructureCategory[] = ['Road', 'Bridge', 'Building', 'Public Infrastructure'];

export const ClassificationPage: React.FC<ClassificationPageProps> = ({
  session,
  onRefresh,
  onNavigate,
  onNotify,
}) => {
  const [running, setRunning] = useState(false);
  const [expected, setExpected] = useState<InfrastructureCategory>(session?.expectedCategory ?? 'Road');

  React.useEffect(() => {
    if (session) setExpected(session.expectedCategory);
  }, [session?.id, session?.expectedCategory]);

  if (!session) {
    return (
      <EmptySessionState
        title="No Image Selected for Infrastructure Classification"
        description="Upload an infrastructure image to evaluate category prototype scores across Road, Bridge, Building, and Public Infrastructure."
        onNavigate={onNavigate}
      />
    );
  }

  const handleRun = async () => {
    setRunning(true);
    try {
      await runInfraClassification(session.id, expected);
      await onRefresh(session.id);
      onNotify('success', 'Experimental infrastructure classification completed.');
    } catch (err) {
      onNotify('error', extractApiError(err, 'Classification failed.'));
    } finally {
      setRunning(false);
    }
  };

  const cls = session.infrastructureClassification;

  return (
    <div className="space-y-6">
      <section className="glass-panel rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white">Infrastructure Classification</h1>
          <p className="mt-1 text-sm text-slate-400">
            Compares extracted orientation, spectral, and texture cues against category prototypes for{' '}
            <span className="text-slate-200 font-medium">{session.originalFilename}</span>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <select
            value={expected}
            onChange={(e) => setExpected(e.target.value as InfrastructureCategory)}
            aria-label="Expected infrastructure category"
            className="rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                Expected: {c}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={running}
            onClick={() => void handleRun()}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Play className="h-4 w-4" />
            {running ? 'Classifying...' : cls ? 'Re-run Classification' : 'Classify Infrastructure'}
          </button>
        </div>
      </section>

      {/* Honest Baseline Notice */}
      <section className="glass-subtle rounded-xl px-5 py-4 flex items-start gap-3">
        <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-300 leading-relaxed">
          <strong className="text-amber-200">Experimental Baseline Disclosure:</strong> No trained deep-learning infrastructure dataset/model is bundled in this project. Scores represent transparent linear similarity scores over real extracted HOG, Sobel orientation, LBP, and spectral features — not calibrated model accuracy.
        </div>
      </section>

      {!cls ? (
        <div className="glass-panel rounded-xl px-6 py-12 text-center">
          <p className="text-sm text-slate-300">Infrastructure classification has not been run yet.</p>
          <p className="mt-1 text-xs text-slate-500">
            Click Classify Infrastructure above (feature extraction runs automatically if missing).
          </p>
        </div>
      ) : (
        <>
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Image + Outcome Summary */}
            <div className="glass-panel rounded-xl overflow-hidden flex flex-col">
              <div className="aspect-[16/10] bg-[#060B14]">
                <img
                  src={resolveAssetUrl(session.originalUrl)}
                  alt={session.originalFilename}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="p-5 space-y-3 flex-1">
                <div>
                  <div className="text-xs text-slate-400">Baseline Predicted Category</div>
                  <div className="mt-1 text-2xl font-bold text-white">{cls.predictedCategory}</div>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  {cls.matchesExpected ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      <span className="text-emerald-300">Matches expected ({cls.expectedCategory})</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                      <span className="text-amber-300">Differs from expected ({cls.expectedCategory})</span>
                    </>
                  )}
                </div>
                {cls.isUncertain && (
                  <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-lg p-3">
                    Uncertain prediction: Top two baseline scores are closely separated. Verify manually or supply a trained multi-class CNN model.
                  </p>
                )}
                <div className="pt-2 border-t border-slate-800/70 text-[11px] text-slate-400 space-y-1">
                  <div>Method: {cls.modelType}</div>
                  <div>Metric: {cls.scoreType}</div>
                </div>
              </div>
            </div>

            {/* Category Scores Chart */}
            <div className="glass-panel rounded-xl p-6 lg:col-span-2 flex flex-col justify-between gap-5">
              <div>
                <h2 className="text-base font-semibold text-white">Category Prototype Similarity Scores</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Normalized softmax scores across all four infrastructure classes (experimental baseline).
                </p>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={cls.categoryScores} layout="vertical" margin={{ top: 0, right: 20, left: 24, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" horizontal={false} />
                    <XAxis type="number" domain={[0, 100]} tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} unit="%" />
                    <YAxis type="category" dataKey="category" tick={{ fill: '#E2E8F0', fontSize: 12 }} width={135} axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(val) => [`${val}%`, 'Similarity Score']}
                      contentStyle={{
                        backgroundColor: '#0E1626',
                        border: '1px solid rgba(148,163,184,0.2)',
                        borderRadius: '8px',
                        color: '#F1F5F9',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="score" radius={[0, 6, 6, 0]} maxBarSize={30}>
                      {cls.categoryScores.map((entry, idx) => (
                        <Cell key={entry.category} fill={idx === 0 ? '#22D3EE' : '#334155'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 pt-2 border-t border-slate-800/70">
                {cls.categoryScores.map((entry) => (
                  <div key={entry.category} className="text-xs text-slate-300 flex flex-col sm:flex-row sm:justify-between gap-1">
                    <span className="font-semibold text-slate-200">{entry.category}</span>
                    <span className="text-slate-400 sm:text-right">{entry.rationale}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="glass-panel rounded-xl p-6 space-y-3">
            <h2 className="text-base font-semibold text-white">Extracted Features Driving This Estimate</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-left text-xs text-slate-400">
                    <th className="py-2 pr-4">Visual Feature</th>
                    <th className="py-2 pr-4 text-right">Measured Value</th>
                    <th className="py-2">Structural Interpretation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {cls.featureHighlights.map((f) => (
                    <tr key={f.feature}>
                      <td className="py-2.5 pr-4 text-xs font-medium text-slate-200">{f.feature}</td>
                      <td className="py-2.5 pr-4 text-right font-mono text-xs tabular-nums text-cyan-300">{f.value}</td>
                      <td className="py-2.5 text-xs text-slate-400">{f.influence}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
