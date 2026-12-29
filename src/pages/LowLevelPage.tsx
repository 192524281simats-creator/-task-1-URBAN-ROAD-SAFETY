import React, { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import { BeforeAfterSlider } from '../components/BeforeAfterSlider';
import { EmptySessionState } from '../components/EmptySessionState';
import { ImageTile } from '../components/ImageTile';
import { extractApiError, runLowLevel } from '../services/api';
import type { InspectionSession, LowLevelParams, NavPage } from '../types/inspection';

interface LowLevelPageProps {
  session: InspectionSession | null;
  onRefresh: (sessionId?: string) => Promise<void>;
  onNavigate: (page: NavPage) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const DEFAULT_PARAMS: LowLevelParams = {
  filterType: 'gaussian',
  kernelSize: 3,
  sigma: 1.4,
  sharpenStrength: 0.85,
  cannyLow: 55,
  cannyHigh: 140,
};

export const LowLevelPage: React.FC<LowLevelPageProps> = ({
  session,
  onRefresh,
  onNavigate,
  onNotify,
}) => {
  const [params, setParams] = useState<LowLevelParams>(DEFAULT_PARAMS);
  const [running, setRunning] = useState(false);
  const [compareTarget, setCompareTarget] = useState<'filtered' | 'smoothed' | 'sharpened' | 'canny' | 'gradient'>('canny');

  useEffect(() => {
    if (session?.lowLevel?.params) {
      setParams(session.lowLevel.params);
    } else {
      setParams(DEFAULT_PARAMS);
    }
  }, [session?.id, session?.lowLevel?.completedAt]);

  if (!session) {
    return (
      <EmptySessionState
        title="No Image Selected for Low-Level Vision"
        description="Upload an infrastructure photograph first to run Gaussian, Median, or Bilateral filtering, smoothing, sharpening, Canny edge detection, and Sobel gradient analysis."
        onNavigate={onNavigate}
      />
    );
  }

  const handleRun = async () => {
    setRunning(true);
    try {
      await runLowLevel(session.id, params);
      await onRefresh(session.id);
      onNotify('success', 'Low-level computer vision processing completed.');
    } catch (err) {
      onNotify('error', extractApiError(err, 'Low-level processing failed.'));
    } finally {
      setRunning(false);
    }
  };

  const result = session.lowLevel;

  const compareUrl = result
    ? compareTarget === 'filtered'
      ? result.filteredUrl
      : compareTarget === 'smoothed'
      ? result.smoothedUrl
      : compareTarget === 'sharpened'
      ? result.sharpenedUrl
      : compareTarget === 'gradient'
      ? result.gradientMagnitudeUrl
      : result.cannyUrl
    : '';

  const compareLabels: Record<typeof compareTarget, string> = {
    filtered: `Filtered (${params.filterType})`,
    smoothed: 'Smoothed (Box Filter)',
    sharpened: 'Sharpened (Laplacian)',
    canny: 'Canny Edges',
    gradient: 'Sobel Gradient',
  };

  return (
    <div className="space-y-6">
      {/* Controls */}
      <section className="glass-panel rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-white">Low-Level Computer Vision</h1>
            <p className="mt-1 text-sm text-slate-400">
              Filtering, smoothing, sharpening, Canny edge detection, and Sobel gradient operators applied to{' '}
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
            {running ? 'Processing...' : result ? 'Re-run Low-Level Analysis' : 'Run Low-Level Analysis'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 pt-2 border-t border-slate-800/80">
          <div>
            <label htmlFor="filter-type" className="block text-xs font-medium text-slate-300 mb-1.5">
              Noise Reduction Filter
            </label>
            <select
              id="filter-type"
              value={params.filterType}
              onChange={(e) =>
                setParams((p) => ({ ...p, filterType: e.target.value as LowLevelParams['filterType'] }))
              }
              className="w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
            >
              <option value="gaussian">Gaussian Filter (smooth isotropic)</option>
              <option value="median">Median Filter (impulse speckle removal)</option>
              <option value="bilateral">Bilateral Filter (edge-preserving)</option>
            </select>
          </div>

          <div>
            <label htmlFor="kernel-size" className="block text-xs font-medium text-slate-300 mb-1.5">
              Filter Kernel Size
            </label>
            <select
              id="kernel-size"
              value={params.kernelSize}
              onChange={(e) =>
                setParams((p) => ({ ...p, kernelSize: Number(e.target.value) as 3 | 5 | 7 }))
              }
              className="w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
            >
              <option value={3}>3 × 3 kernel</option>
              <option value={5}>5 × 5 kernel</option>
              <option value={7}>7 × 7 kernel</option>
            </select>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <label htmlFor="sigma-slider" className="font-medium text-slate-300">
                Gaussian / Bilateral Sigma
              </label>
              <span className="font-mono tabular-nums text-cyan-300">{params.sigma.toFixed(1)}</span>
            </div>
            <input
              id="sigma-slider"
              type="range"
              min={0.6}
              max={3.5}
              step={0.1}
              value={params.sigma}
              onChange={(e) => setParams((p) => ({ ...p, sigma: Number(e.target.value) }))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <label htmlFor="sharpen-slider" className="font-medium text-slate-300">
                Sharpening Kernel Strength
              </label>
              <span className="font-mono tabular-nums text-cyan-300">{params.sharpenStrength.toFixed(2)}</span>
            </div>
            <input
              id="sharpen-slider"
              type="range"
              min={0.2}
              max={2.2}
              step={0.05}
              value={params.sharpenStrength}
              onChange={(e) => setParams((p) => ({ ...p, sharpenStrength: Number(e.target.value) }))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <label htmlFor="canny-low" className="font-medium text-slate-300">
                Canny Lower Threshold
              </label>
              <span className="font-mono tabular-nums text-cyan-300">{params.cannyLow}</span>
            </div>
            <input
              id="canny-low"
              type="range"
              min={10}
              max={200}
              step={5}
              value={params.cannyLow}
              onChange={(e) => {
                const next = Number(e.target.value);
                setParams((p) => ({
                  ...p,
                  cannyLow: next,
                  cannyHigh: Math.max(p.cannyHigh, next + 20),
                }));
              }}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <label htmlFor="canny-high" className="font-medium text-slate-300">
                Canny Upper Threshold
              </label>
              <span className="font-mono tabular-nums text-cyan-300">{params.cannyHigh}</span>
            </div>
            <input
              id="canny-high"
              type="range"
              min={30}
              max={340}
              step={5}
              value={params.cannyHigh}
              onChange={(e) => {
                const next = Number(e.target.value);
                setParams((p) => ({
                  ...p,
                  cannyHigh: Math.max(next, p.cannyLow + 20),
                }));
              }}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>
        </div>
      </section>

      {!result ? (
        <div className="glass-panel rounded-xl px-6 py-12 text-center">
          <p className="text-sm text-slate-300">
            Low-level vision has not been performed on this image yet.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Adjust the filter and Canny thresholds above, then click Run Low-Level Analysis.
          </p>
        </div>
      ) : (
        <>
          {/* Numeric metrics */}
          <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="glass-panel rounded-xl px-4 py-4">
              <div className="text-xs text-slate-400">Canny Edge Density</div>
              <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-white">
                {result.metrics.cannyEdgeDensityPct}%
              </div>
              <div className="mt-0.5 text-[11px] font-mono text-slate-500">
                {result.metrics.cannyEdgePixels.toLocaleString()} px
              </div>
            </div>
            <div className="glass-panel rounded-xl px-4 py-4">
              <div className="text-xs text-slate-400">Noise Reduction Ratio</div>
              <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-white">
                {result.metrics.noiseReductionRatio}%
              </div>
              <div className="mt-0.5 text-[11px] font-mono text-slate-500">
                PSNR est. {result.metrics.originalPsnrEstimate} dB
              </div>
            </div>
            <div className="glass-panel rounded-xl px-4 py-4">
              <div className="text-xs text-slate-400">Mean Sobel Gradient</div>
              <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-white">
                {result.metrics.meanGradientMagnitude}
              </div>
              <div className="mt-0.5 text-[11px] font-mono text-slate-500">
                Peak {result.metrics.maxGradientMagnitude}
              </div>
            </div>
            <div className="glass-panel rounded-xl px-4 py-4">
              <div className="text-xs text-slate-400">Laplacian Sharpness</div>
              <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-white">
                {result.metrics.sharpnessLaplacianVariance}
              </div>
              <div className="mt-0.5 text-[11px] font-mono text-slate-500">
                {result.metrics.workingWidth}×{result.metrics.workingHeight} working
              </div>
            </div>
          </section>

          {/* Interactive Before / After Slider */}
          <section className="glass-panel rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">Before & After Comparison Slider</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Drag the handle to compare the original infrastructure image against any low-level output.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0B1220] border border-slate-800">
                {(['filtered', 'smoothed', 'sharpened', 'canny', 'gradient'] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCompareTarget(key)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                      compareTarget === key
                        ? 'bg-cyan-500/20 text-cyan-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {key}
                  </button>
                ))}
              </div>
            </div>
            <BeforeAfterSlider
              beforeUrl={result.originalUrl}
              afterUrl={compareUrl}
              beforeLabel="Original"
              afterLabel={compareLabels[compareTarget]}
            />
          </section>

          {/* All Outputs Gallery */}
          <section className="glass-panel rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-white">Low-Level Processing Outputs</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <ImageTile url={result.originalUrl} label="Original Image" caption="Working normalized input" />
              <ImageTile
                url={result.filteredUrl}
                label={`Filtered (${result.params.filterType})`}
                caption={`Kernel ${result.params.kernelSize}×${result.params.kernelSize} noise attenuation`}
              />
              <ImageTile
                url={result.smoothedUrl}
                label="Smoothed Image"
                caption="Uniform averaging box filter"
              />
              <ImageTile
                url={result.sharpenedUrl}
                label="Sharpened Image"
                caption={`Laplacian kernel strength ${result.params.sharpenStrength}`}
              />
              <ImageTile
                url={result.cannyUrl}
                label="Canny Edge Output"
                caption={`Hysteresis ${result.params.cannyLow} / ${result.params.cannyHigh}`}
              />
              <ImageTile
                url={result.sobelXUrl}
                label="Sobel X (Vertical Edges)"
                caption="Horizontal intensity derivative"
              />
              <ImageTile
                url={result.sobelYUrl}
                label="Sobel Y (Horizontal Edges)"
                caption="Vertical intensity derivative"
              />
              <ImageTile
                url={result.gradientMagnitudeUrl}
                label="Gradient Magnitude Map"
                caption="Combined sqrt(Gx² + Gy²) heatmap"
              />
            </div>

            <div className="pt-3 border-t border-slate-800/80 space-y-1.5">
              <h3 className="text-xs font-semibold text-slate-300">Computer Vision Observations</h3>
              {result.observations.map((obs, idx) => (
                <p key={idx} className="text-xs text-slate-400 leading-relaxed">
                  · {obs}
                </p>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
};
