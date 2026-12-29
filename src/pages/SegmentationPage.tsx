import React, { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import { BeforeAfterSlider } from '../components/BeforeAfterSlider';
import { EmptySessionState } from '../components/EmptySessionState';
import { ImageTile } from '../components/ImageTile';
import { extractApiError, runSegmentation } from '../services/api';
import type { InspectionSession, NavPage, SegmentationParams } from '../types/inspection';

interface SegmentationPageProps {
  session: InspectionSession | null;
  onRefresh: (sessionId?: string) => Promise<void>;
  onNavigate: (page: NavPage) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const DEFAULT_SEG: SegmentationParams = {
  method: 'otsu',
  binaryThreshold: 115,
  adaptiveBlockSize: 11,
  adaptiveC: 10,
  invertMask: true,
  minContourArea: 90,
};

export const SegmentationPage: React.FC<SegmentationPageProps> = ({
  session,
  onRefresh,
  onNavigate,
  onNotify,
}) => {
  const [params, setParams] = useState<SegmentationParams>(DEFAULT_SEG);
  const [running, setRunning] = useState(false);
  const [compareMode, setCompareMode] = useState<'highlight' | 'contour' | 'mask'>('highlight');
  const [onlyCandidates, setOnlyCandidates] = useState(false);

  useEffect(() => {
    if (session?.segmentation?.params) {
      setParams(session.segmentation.params);
    } else {
      setParams(DEFAULT_SEG);
    }
  }, [session?.id, session?.segmentation?.completedAt]);

  if (!session) {
    return (
      <EmptySessionState
        title="No Image Selected for Segmentation"
        description="Upload an infrastructure image to run Binary, Adaptive, or Otsu thresholding, contour boundary detection, and candidate anomaly highlighting."
        onNavigate={onNavigate}
      />
    );
  }

  const handleRun = async () => {
    setRunning(true);
    try {
      await runSegmentation(session.id, params);
      await onRefresh(session.id);
      onNotify('success', 'Image segmentation and contour analysis completed.');
    } catch (err) {
      onNotify('error', extractApiError(err, 'Segmentation failed.'));
    } finally {
      setRunning(false);
    }
  };

  const seg = session.segmentation;
  const visibleRegions = seg
    ? onlyCandidates
      ? seg.regions.filter((r) => r.isCandidateAnomaly)
      : seg.regions
    : [];

  return (
    <div className="space-y-6">
      <section className="glass-panel rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-white">Image Segmentation & Contour Analysis</h1>
            <p className="mt-1 text-sm text-slate-400">
              Isolates distinct regions and irregular contours from{' '}
              <span className="text-slate-200 font-medium">{session.originalFilename}</span>. Segmented areas are visual candidates, not confirmed structural damage.
            </p>
          </div>
          <button
            type="button"
            disabled={running}
            onClick={() => void handleRun()}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="h-4 w-4" />
            {running ? 'Segmenting...' : seg ? 'Re-run Segmentation' : 'Run Segmentation'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 pt-2 border-t border-slate-800/80">
          <div>
            <label htmlFor="seg-method" className="block text-xs font-medium text-slate-300 mb-1.5">
              Threshold Method
            </label>
            <select
              id="seg-method"
              value={params.method}
              onChange={(e) =>
                setParams((p) => ({ ...p, method: e.target.value as SegmentationParams['method'] }))
              }
              className="w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
            >
              <option value="otsu">Otsu Automatic Threshold</option>
              <option value="binary">Global Binary Threshold</option>
              <option value="adaptive">Adaptive Local Mean</option>
            </select>
          </div>

          {params.method === 'binary' && (
            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <label htmlFor="bin-thresh" className="font-medium text-slate-300">
                  Binary Threshold
                </label>
                <span className="font-mono tabular-nums text-cyan-300">{params.binaryThreshold}</span>
              </div>
              <input
                id="bin-thresh"
                type="range"
                min={15}
                max={240}
                value={params.binaryThreshold}
                onChange={(e) => setParams((p) => ({ ...p, binaryThreshold: Number(e.target.value) }))}
                className="w-full accent-cyan-400 cursor-pointer"
              />
            </div>
          )}

          {params.method === 'adaptive' && (
            <>
              <div>
                <label htmlFor="adapt-block" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Adaptive Window Size
                </label>
                <select
                  id="adapt-block"
                  value={params.adaptiveBlockSize}
                  onChange={(e) =>
                    setParams((p) => ({ ...p, adaptiveBlockSize: Number(e.target.value) as 11 | 15 | 21 }))
                  }
                  className="w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                >
                  <option value={11}>11 × 11 px</option>
                  <option value={15}>15 × 15 px</option>
                  <option value={21}>21 × 21 px</option>
                </select>
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <label htmlFor="adapt-c" className="font-medium text-slate-300">
                    Adaptive Constant (C)
                  </label>
                  <span className="font-mono tabular-nums text-cyan-300">{params.adaptiveC}</span>
                </div>
                <input
                  id="adapt-c"
                  type="range"
                  min={-15}
                  max={35}
                  value={params.adaptiveC}
                  onChange={(e) => setParams((p) => ({ ...p, adaptiveC: Number(e.target.value) }))}
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>
            </>
          )}

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <label htmlFor="min-area" className="font-medium text-slate-300">
                Min Contour Area (px)
              </label>
              <span className="font-mono tabular-nums text-cyan-300">{params.minContourArea}</span>
            </div>
            <input
              id="min-area"
              type="range"
              min={25}
              max={1500}
              step={25}
              value={params.minContourArea}
              onChange={(e) => setParams((p) => ({ ...p, minContourArea: Number(e.target.value) }))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          <div className="flex items-end pb-1">
            <label className="inline-flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={params.invertMask}
                onChange={(e) => setParams((p) => ({ ...p, invertMask: e.target.checked }))}
                className="h-4 w-4 accent-cyan-400 rounded cursor-pointer"
              />
              Invert mask (isolate dark cracks/regions)
            </label>
          </div>
        </div>
      </section>

      {!seg ? (
        <div className="glass-panel rounded-xl px-6 py-12 text-center">
          <p className="text-sm text-slate-300">Segmentation has not been performed on this image yet.</p>
          <p className="mt-1 text-xs text-slate-500">
            Select a thresholding method above and click Run Segmentation.
          </p>
        </div>
      ) : (
        <>
          <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="glass-panel rounded-xl px-4 py-4">
              <div className="text-xs text-slate-400">Computed Threshold</div>
              <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-white">
                {seg.computedThreshold}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 uppercase">{seg.params.method}</div>
            </div>
            <div className="glass-panel rounded-xl px-4 py-4">
              <div className="text-xs text-slate-400">Foreground Coverage</div>
              <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-white">
                {seg.foregroundCoveragePct}%
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">Binary mask share</div>
            </div>
            <div className="glass-panel rounded-xl px-4 py-4">
              <div className="text-xs text-slate-400">Filtered Contours</div>
              <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-white">
                {seg.totalContours}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 font-mono">
                Largest: {seg.largestContourArea.toLocaleString()} px
              </div>
            </div>
            <div className="glass-panel rounded-xl px-4 py-4">
              <div className="text-xs text-slate-400">Candidate Anomalies</div>
              <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-amber-300">
                {seg.candidateAnomalyCount}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">Require manual check</div>
            </div>
          </section>

          <section className="glass-panel rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-white">Region Highlight Comparator</h2>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B1220] border border-slate-800">
                {(['highlight', 'contour', 'mask'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setCompareMode(m)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer whitespace-nowrap ${
                      compareMode === m ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {m === 'highlight' ? 'Candidates' : m === 'contour' ? 'Contours' : 'Binary Mask'}
                  </button>
                ))}
              </div>
            </div>
            <BeforeAfterSlider
              beforeUrl={seg.originalUrl}
              afterUrl={
                compareMode === 'highlight'
                  ? seg.highlightUrl
                  : compareMode === 'contour'
                  ? seg.contourUrl
                  : seg.maskUrl
              }
              beforeLabel="Original"
              afterLabel={
                compareMode === 'highlight'
                  ? 'Candidate Anomalies'
                  : compareMode === 'contour'
                  ? 'Contours Overlay'
                  : 'Binary Mask'
              }
            />
          </section>

          <section className="glass-panel rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-white">Segmentation Visualizations</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <ImageTile url={seg.originalUrl} label="Original Image" caption="Reference surface" />
              <ImageTile
                url={seg.maskUrl}
                label="Binary Segmentation Mask"
                caption={`${seg.params.method.toUpperCase()} T=${seg.computedThreshold}`}
              />
              <ImageTile
                url={seg.contourUrl}
                label="Contour Boundaries"
                caption={`${seg.totalContours} detected regions + bounding boxes`}
              />
              <ImageTile
                url={seg.highlightUrl}
                label="Highlighted Candidate Regions"
                caption="Amber overlay marks irregular contours only"
              />
            </div>
          </section>

          {/* Contour Metrics Table */}
          <section className="glass-panel rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">Contour Geometry & Irregularity Table</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Showing up to top 24 regions ordered by candidate status and pixel area.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyCandidates}
                  onChange={(e) => setOnlyCandidates(e.target.checked)}
                  className="h-3.5 w-3.5 accent-cyan-400 cursor-pointer"
                />
                Show candidate anomalies only
              </label>
            </div>

            {visibleRegions.length === 0 ? (
              <div className="text-xs text-slate-400 py-6 text-center">
                No contours match the current filter criteria.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-left text-slate-400">
                      <th className="py-2.5 pr-3">ID</th>
                      <th className="py-2.5 pr-3 text-right">Area (px)</th>
                      <th className="py-2.5 pr-3 text-right">Share</th>
                      <th className="py-2.5 pr-3">BBox [x,y,w×h]</th>
                      <th className="py-2.5 pr-3">Centroid</th>
                      <th className="py-2.5 pr-3 text-right">Aspect</th>
                      <th className="py-2.5 pr-3 text-right">Circ.</th>
                      <th className="py-2.5 pr-3 text-right">Edge %</th>
                      <th className="py-2.5 pr-3">Assessment</th>
                      <th className="py-2.5">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {visibleRegions.map((reg) => (
                      <tr key={reg.id} className="hover:bg-slate-800/35">
                        <td className="py-2.5 pr-3 font-mono text-cyan-300">#{reg.id}</td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-white">{reg.area.toLocaleString()}</td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-300">{reg.areaPct}%</td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                          {reg.bbox.x},{reg.bbox.y},{reg.bbox.w}×{reg.bbox.h}
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                          ({reg.centroid.x},{reg.centroid.y})
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-300">{reg.aspectRatio}</td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-300">{reg.circularity}</td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-300">{reg.edgeOverlapRatio}%</td>
                        <td className={`py-2.5 pr-3 whitespace-nowrap font-medium ${reg.isCandidateAnomaly ? 'text-amber-300' : 'text-slate-400'}`}>
                          {reg.isCandidateAnomaly ? 'Candidate Anomaly' : 'Regular'}
                        </td>
                        <td className="py-2.5 text-slate-400 max-w-[260px]">{reg.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="pt-3 border-t border-slate-800/80 space-y-1">
              {seg.observations.map((obs, idx) => (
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
