import React, { useMemo, useState } from 'react';
import { FileText, Play } from 'lucide-react';
import { BeforeAfterSlider } from '../components/BeforeAfterSlider';
import { EmptySessionState } from '../components/EmptySessionState';
import { ImageTile } from '../components/ImageTile';
import { extractApiError, generateReport, runProcessAll } from '../services/api';
import type { InspectionSession, NavPage } from '../types/inspection';

interface ResultsPageProps {
  session: InspectionSession | null;
  onRefresh: (sessionId?: string) => Promise<void>;
  onNavigate: (page: NavPage) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const ResultsPage: React.FC<ResultsPageProps> = ({
  session,
  onRefresh,
  onNavigate,
  onNotify,
}) => {
  const [runningAll, setRunningAll] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [leftKey, setLeftKey] = useState('original');
  const [rightKey, setRightKey] = useState('canny');
  const [viewMode, setViewMode] = useState<'slider' | 'side-by-side'>('slider');

  const galleryItems = useMemo(() => {
    if (!session) return [];
    const items: Array<{ key: string; label: string; url: string; caption: string }> = [
      { key: 'original', label: 'Original Image', url: session.originalUrl, caption: `${session.width}×${session.height} px source` },
    ];
    if (session.lowLevel) {
      items.push(
        { key: 'filtered', label: `Filtered (${session.lowLevel.params.filterType})`, url: session.lowLevel.filteredUrl, caption: 'Noise reduction filter' },
        { key: 'smoothed', label: 'Smoothed Image', url: session.lowLevel.smoothedUrl, caption: 'Box smoothing filter' },
        { key: 'sharpened', label: 'Sharpened Image', url: session.lowLevel.sharpenedUrl, caption: 'Laplacian enhancement' },
        { key: 'canny', label: 'Canny Edges', url: session.lowLevel.cannyUrl, caption: `${session.lowLevel.metrics.cannyEdgeDensityPct}% edge density` },
        { key: 'gradient', label: 'Sobel Gradient', url: session.lowLevel.gradientMagnitudeUrl, caption: `Mean mag ${session.lowLevel.metrics.meanGradientMagnitude}` }
      );
    }
    if (session.features) {
      items.push(
        { key: 'hog', label: 'HOG Visualization', url: session.features.hog.visualizationUrl, caption: `${session.features.hog.featureVectorLength.toLocaleString()} feature dims` },
        { key: 'lbp', label: 'LBP Texture Map', url: session.features.lbp.visualizationUrl, caption: `Entropy ${session.features.lbp.entropy} bits` },
        { key: 'graddir', label: 'Gradient Direction', url: session.features.gradient.directionUrl, caption: `Dominant ${session.features.gradient.dominantAngleDeg}°` }
      );
    }
    if (session.segmentation) {
      items.push(
        { key: 'mask', label: 'Segmentation Mask', url: session.segmentation.maskUrl, caption: `${session.segmentation.params.method.toUpperCase()} T=${session.segmentation.computedThreshold}` },
        { key: 'contours', label: 'Contour Boundaries', url: session.segmentation.contourUrl, caption: `${session.segmentation.totalContours} contours` },
        { key: 'highlight', label: 'Candidate Anomalies', url: session.segmentation.highlightUrl, caption: `${session.segmentation.candidateAnomalyCount} irregular regions` }
      );
    }
    return items;
  }, [session]);

  if (!session) {
    return (
      <EmptySessionState
        title="No Inspection Results to Compare Yet"
        description="Upload an infrastructure image and run the analysis pipeline to view all processed outputs side by side."
        onNavigate={onNavigate}
      />
    );
  }

  const leftItem = galleryItems.find((g) => g.key === leftKey) ?? galleryItems[0];
  const rightItem = galleryItems.find((g) => g.key === rightKey) ?? galleryItems[Math.min(1, galleryItems.length - 1)];

  const handleRunAll = async () => {
    setRunningAll(true);
    try {
      await runProcessAll(session.id);
      await onRefresh(session.id);
      onNotify('success', 'All 5 visual analysis stages completed.');
    } catch (err) {
      onNotify('error', extractApiError(err, 'Pipeline run failed.'));
    } finally {
      setRunningAll(false);
    }
  };

  const handleGeneratePdf = async () => {
    setGeneratingPdf(true);
    try {
      await generateReport(session.id);
      await onRefresh(session.id);
      onNotify('success', 'PDF inspection report generated and ready for download.');
      onNavigate('reports');
    } catch (err) {
      onNotify('error', extractApiError(err, 'PDF report generation failed.'));
    } finally {
      setGeneratingPdf(false);
    }
  };

  const comparisonRows = [
    {
      method: 'Noise Filtering & Smoothing',
      purpose: 'Suppress camera grain and surface speckle',
      output: session.lowLevel ? `${session.lowLevel.params.filterType.toUpperCase()} + Box Smooth` : 'Not Performed',
      observation: session.lowLevel
        ? `Reduced Laplacian energy by ${session.lowLevel.metrics.noiseReductionRatio}% (PSNR est. ${session.lowLevel.metrics.originalPsnrEstimate} dB).`
        : 'Run Low-Level Vision to populate.',
    },
    {
      method: 'Sharpening (Laplacian Kernel)',
      purpose: 'Emphasize fine edges and surface boundaries',
      output: session.lowLevel ? `Strength ${session.lowLevel.params.sharpenStrength}` : 'Not Performed',
      observation: session.lowLevel
        ? `Original Laplacian variance measured ${session.lowLevel.metrics.sharpnessLaplacianVariance}.`
        : 'Run Low-Level Vision to populate.',
    },
    {
      method: 'Canny Edge Detection',
      purpose: 'Identify crack-like edges and structural outlines',
      output: session.lowLevel ? `${session.lowLevel.metrics.cannyEdgePixels.toLocaleString()} px` : 'Not Performed',
      observation: session.lowLevel
        ? `${session.lowLevel.metrics.cannyEdgeDensityPct}% density at ${session.lowLevel.params.cannyLow}/${session.lowLevel.params.cannyHigh} thresholds.`
        : 'Run Low-Level Vision to populate.',
    },
    {
      method: 'Sobel Gradient Analysis',
      purpose: 'Measure directional intensity change magnitude',
      output: session.lowLevel ? `Mean ${session.lowLevel.metrics.meanGradientMagnitude}` : 'Not Performed',
      observation: session.features
        ? `H: ${session.features.gradient.horizontalEnergyRatio}% · V: ${session.features.gradient.verticalEnergyRatio}% · D: ${session.features.gradient.diagonalEnergyRatio}%.`
        : 'Run Feature Extraction for orientation shares.',
    },
    {
      method: 'HOG Descriptor',
      purpose: 'Encode local gradient orientation and shape',
      output: session.features ? `${session.features.hog.featureVectorLength.toLocaleString()} dims` : 'Not Performed',
      observation: session.features
        ? `${session.features.hog.cellsX}×${session.features.hog.cellsY} cells across ${session.features.hog.blocksCount} normalized blocks.`
        : 'Run Feature Extraction to populate.',
    },
    {
      method: 'LBP & Texture Metrics',
      purpose: 'Quantify surface roughness and micro-texture',
      output: session.features ? `Entropy ${session.features.lbp.entropy} bits` : 'Not Performed',
      observation: session.features
        ? `Uniform ratio ${session.features.lbp.uniformRatio}% · GLCM contrast ${session.features.texture.contrast}.`
        : 'Run Feature Extraction to populate.',
    },
    {
      method: 'Segmentation & Contours',
      purpose: 'Isolate irregular candidate visual anomalies',
      output: session.segmentation ? `${session.segmentation.totalContours} contours` : 'Not Performed',
      observation: session.segmentation
        ? `${session.segmentation.candidateAnomalyCount} irregular candidate regions (${session.segmentation.foregroundCoveragePct}% mask coverage).`
        : 'Run Image Segmentation to populate.',
    },
  ];

  return (
    <div className="space-y-6">
      <section className="glass-panel rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white">Results & Side-by-Side Comparison</h1>
          <p className="mt-1 text-sm text-slate-400">
            Evidence gallery and synthesis for{' '}
            <span className="text-slate-200 font-medium">{session.originalFilename}</span> ({session.id}).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            disabled={runningAll}
            onClick={() => void handleRunAll()}
            className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5" />
            {runningAll ? 'Running All Stages...' : 'Run Full Pipeline'}
          </button>
          <button
            type="button"
            disabled={generatingPdf}
            onClick={() => void handleGeneratePdf()}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5" />
            {generatingPdf ? 'Generating PDF...' : 'Generate Inspection Report'}
          </button>
        </div>
      </section>

      {/* Interactive Image Comparator */}
      {galleryItems.length >= 2 && (
        <section className="glass-panel rounded-xl p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">Interactive Output Comparator</h2>
              <p className="text-xs text-slate-400 mt-0.5">Select any two generated visualizations to compare directly.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={leftItem.key}
                onChange={(e) => setLeftKey(e.target.value)}
                aria-label="Left comparison image"
                className="rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-1.5 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
              >
                {galleryItems.map((g) => (
                  <option key={g.key} value={g.key}>
                    A: {g.label}
                  </option>
                ))}
              </select>
              <select
                value={rightItem.key}
                onChange={(e) => setRightKey(e.target.value)}
                aria-label="Right comparison image"
                className="rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-1.5 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
              >
                {galleryItems.map((g) => (
                  <option key={g.key} value={g.key}>
                    B: {g.label}
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#0B1220] border border-slate-800">
                <button
                  type="button"
                  onClick={() => setViewMode('slider')}
                  className={`px-2.5 py-1 rounded text-xs cursor-pointer ${
                    viewMode === 'slider' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400'
                  }`}
                >
                  Slider
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('side-by-side')}
                  className={`px-2.5 py-1 rounded text-xs cursor-pointer ${
                    viewMode === 'side-by-side' ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400'
                  }`}
                >
                  Side by Side
                </button>
              </div>
            </div>
          </div>

          {viewMode === 'slider' ? (
            <BeforeAfterSlider
              beforeUrl={leftItem.url}
              afterUrl={rightItem.url}
              beforeLabel={leftItem.label}
              afterLabel={rightItem.label}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <ImageTile url={leftItem.url} label={`A: ${leftItem.label}`} caption={leftItem.caption} />
              <ImageTile url={rightItem.url} label={`B: ${rightItem.label}`} caption={rightItem.caption} />
            </div>
          )}
        </section>
      )}

      {/* Three-Tier Distinction Summary */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="text-xs font-semibold text-cyan-300">1. Computer Vision Observations</div>
          <p className="text-xs text-slate-300 leading-relaxed">
            {session.lowLevel && session.segmentation
              ? `Measured ${session.lowLevel.metrics.cannyEdgeDensityPct}% Canny edge density, ${session.segmentation.totalContours} contours, and ${session.segmentation.candidateAnomalyCount} irregular regions via deterministic image processing.`
              : 'Complete Low-Level Vision and Segmentation stages to record deterministic image measurements.'}
          </p>
        </div>
        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="text-xs font-semibold text-amber-300">2. Experimental Damage Indications</div>
          <p className="text-xs text-slate-300 leading-relaxed">
            {session.damageAnalysis
              ? `Baseline screening: ${session.damageAnalysis.status}. Severity: Unassessed. Category estimate: ${session.infrastructureClassification?.predictedCategory ?? 'Not Performed'}.`
              : 'Not Performed — run Damage Analysis for experimental baseline screening.'}
          </p>
        </div>
        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="text-xs font-semibold text-emerald-300">3. Human-Confirmed Findings</div>
          <p className="text-xs text-slate-300 leading-relaxed">
            {session.damageAnalysis?.manualReview.reviewedAt
              ? `Review status: ${session.damageAnalysis.manualReview.status}. Finding: ${session.damageAnalysis.manualReview.overrideDamageStatus ?? session.damageAnalysis.status}. ${session.damageAnalysis.manualReview.reviewerNotes}`
              : 'Pending human review — confirm or reject candidate anomalies inside Damage Analysis.'}
          </p>
        </div>
      </section>

      {/* Complete Inspection Evidence Gallery */}
      <section className="glass-panel rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-white">Inspection Evidence Gallery ({galleryItems.length} outputs)</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {galleryItems.map((item) => (
            <ImageTile key={item.key} url={item.url} label={item.label} caption={item.caption} />
          ))}
        </div>
      </section>

      {/* Processing Comparison Table */}
      <section className="glass-panel rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-white">Processing Methods Comparison Table</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-left text-slate-400">
                <th className="py-2.5 pr-4">Processing Method</th>
                <th className="py-2.5 pr-4">Purpose</th>
                <th className="py-2.5 pr-4">Output</th>
                <th className="py-2.5">Observations</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {comparisonRows.map((row) => (
                <tr key={row.method}>
                  <td className="py-3 pr-4 font-medium text-slate-200 whitespace-nowrap">{row.method}</td>
                  <td className="py-3 pr-4 text-slate-400">{row.purpose}</td>
                  <td className="py-3 pr-4 font-mono text-cyan-300 whitespace-nowrap">{row.output}</td>
                  <td className="py-3 text-slate-300">{row.observation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
