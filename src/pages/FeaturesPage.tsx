import React, { useState } from 'react';
import { Play } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptySessionState } from '../components/EmptySessionState';
import { ImageTile } from '../components/ImageTile';
import { extractApiError, runFeatures } from '../services/api';
import type { InspectionSession, NavPage } from '../types/inspection';

interface FeaturesPageProps {
  session: InspectionSession | null;
  onRefresh: (sessionId?: string) => Promise<void>;
  onNavigate: (page: NavPage) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const FeaturesPage: React.FC<FeaturesPageProps> = ({
  session,
  onRefresh,
  onNavigate,
  onNotify,
}) => {
  const [running, setRunning] = useState(false);

  if (!session) {
    return (
      <EmptySessionState
        title="No Image Selected for Feature Extraction"
        description="Upload an infrastructure image to extract Histogram of Oriented Gradients (HOG), Local Binary Patterns (LBP), Sobel orientation distributions, and GLCM texture statistics."
        onNavigate={onNavigate}
      />
    );
  }

  const handleRun = async () => {
    setRunning(true);
    try {
      await runFeatures(session.id);
      await onRefresh(session.id);
      onNotify('success', 'HOG, LBP, gradient, and texture features extracted.');
    } catch (err) {
      onNotify('error', extractApiError(err, 'Feature extraction failed.'));
    } finally {
      setRunning(false);
    }
  };

  const feat = session.features;

  return (
    <div className="space-y-6">
      <section className="glass-panel rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white">Feature Extraction (HOG, LBP & Texture)</h1>
          <p className="mt-1 text-sm text-slate-400">
            Quantitative visual descriptors extracted directly from{' '}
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
          {running ? 'Extracting...' : feat ? 'Re-extract Features' : 'Extract Features'}
        </button>
      </section>

      {!feat ? (
        <div className="glass-panel rounded-xl px-6 py-12 text-center">
          <p className="text-sm text-slate-300">Feature extraction has not been run for this session yet.</p>
          <p className="mt-1 text-xs text-slate-500">
            Click Extract Features to compute HOG vectors, LBP maps, Sobel directions, and surface texture statistics.
          </p>
        </div>
      ) : (
        <>
          {/* HOG Section */}
          <section className="glass-panel rounded-xl p-6 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-white">
                Histogram of Oriented Gradients (HOG)
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Captures local edge gradient orientations and structural shape profiles across normalized spatial cells.
              </p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
              <ImageTile
                url={feat.hog.visualizationUrl}
                label="HOG Orientation Field"
                caption={`${feat.hog.cellsX}×${feat.hog.cellsY} cells · ${feat.hog.blocksCount} normalized 2×2 blocks`}
              />
              <div className="flex flex-col justify-between gap-4">
                <div className="grid grid-cols-3 gap-3">
                  <div className="glass-subtle rounded-lg px-3.5 py-3">
                    <div className="text-[11px] text-slate-400">Vector Length</div>
                    <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-white">
                      {feat.hog.featureVectorLength.toLocaleString()}
                    </div>
                  </div>
                  <div className="glass-subtle rounded-lg px-3.5 py-3">
                    <div className="text-[11px] text-slate-400">Grid Cells</div>
                    <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-white">
                      {feat.hog.cellsX}×{feat.hog.cellsY}
                    </div>
                  </div>
                  <div className="glass-subtle rounded-lg px-3.5 py-3">
                    <div className="text-[11px] text-slate-400">Bins / Cell</div>
                    <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-white">
                      {feat.hog.binsPerCell}
                    </div>
                  </div>
                </div>

                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={feat.hog.orientationBins} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                      <XAxis dataKey="angle" tick={{ fill: '#94A3B8', fontSize: 10 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0E1626',
                          border: '1px solid rgba(148,163,184,0.2)',
                          borderRadius: '8px',
                          color: '#F1F5F9',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="value" fill="#22D3EE" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="glass-subtle rounded-lg p-3">
                  <div className="text-[11px] text-slate-400 mb-1">
                    Normalized Feature Vector Sample (first 24 of {feat.hog.featureVectorLength.toLocaleString()} dims)
                  </div>
                  <div className="font-mono text-[11px] text-cyan-200 leading-relaxed break-words">
                    [{feat.hog.sampleVector.join(', ')}]
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* LBP Section */}
          <section className="glass-panel rounded-xl p-6 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-white">Local Binary Pattern (LBP)</h2>
              <p className="mt-1 text-xs text-slate-400">
                Encodes 8-neighbor micro-texture transitions around each pixel to characterize pavement roughness, spalling, and concrete finish.
              </p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
              <ImageTile
                url={feat.lbp.visualizationUrl}
                label="LBP Texture Code Map"
                caption={`8-bit local binary representation · ${feat.lbp.uniformRatio}% uniform patterns`}
              />
              <div className="flex flex-col justify-between gap-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="glass-subtle rounded-lg px-3 py-2.5">
                    <div className="text-[11px] text-slate-400">Mean</div>
                    <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-white">{feat.lbp.mean}</div>
                  </div>
                  <div className="glass-subtle rounded-lg px-3 py-2.5">
                    <div className="text-[11px] text-slate-400">Std Dev</div>
                    <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-white">{feat.lbp.stdDev}</div>
                  </div>
                  <div className="glass-subtle rounded-lg px-3 py-2.5">
                    <div className="text-[11px] text-slate-400">Entropy</div>
                    <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-white">{feat.lbp.entropy}</div>
                  </div>
                  <div className="glass-subtle rounded-lg px-3 py-2.5">
                    <div className="text-[11px] text-slate-400">Uniform</div>
                    <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-white">{feat.lbp.uniformRatio}%</div>
                  </div>
                </div>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={feat.lbp.histogram} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                      <XAxis dataKey="bucket" tick={{ fill: '#94A3B8', fontSize: 9 }} axisLine={false} tickLine={false} interval={1} />
                      <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <Tooltip
                        formatter={(val) => [`${val}%`, 'Share']}
                        contentStyle={{
                          backgroundColor: '#0E1626',
                          border: '1px solid rgba(148,163,184,0.2)',
                          borderRadius: '8px',
                          color: '#F1F5F9',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="ratio" fill="#38BDF8" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </section>

          {/* Gradient & Texture Statistics */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="glass-panel rounded-xl p-6 space-y-4">
              <h2 className="text-base font-semibold text-white">Sobel Gradient Visualizations</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ImageTile
                  url={feat.gradient.magnitudeUrl}
                  label="Gradient Magnitude"
                  caption={`Mean ${feat.gradient.meanMagnitude} · Max ${feat.gradient.maxMagnitude}`}
                />
                <ImageTile
                  url={feat.gradient.directionUrl}
                  label="Orientation Color Wheel"
                  caption={`Dominant angle ~${feat.gradient.dominantAngleDeg}°`}
                />
              </div>
              <div className="grid grid-cols-3 gap-3 text-center pt-1">
                <div className="glass-subtle rounded-lg py-2.5 px-2">
                  <div className="text-[11px] text-slate-400">Horizontal</div>
                  <div className="font-mono text-sm font-semibold tabular-nums text-cyan-300">
                    {feat.gradient.horizontalEnergyRatio}%
                  </div>
                </div>
                <div className="glass-subtle rounded-lg py-2.5 px-2">
                  <div className="text-[11px] text-slate-400">Vertical</div>
                  <div className="font-mono text-sm font-semibold tabular-nums text-sky-300">
                    {feat.gradient.verticalEnergyRatio}%
                  </div>
                </div>
                <div className="glass-subtle rounded-lg py-2.5 px-2">
                  <div className="text-[11px] text-slate-400">Diagonal</div>
                  <div className="font-mono text-sm font-semibold tabular-nums text-indigo-300">
                    {feat.gradient.diagonalEnergyRatio}%
                  </div>
                </div>
              </div>
            </div>

            <div className="glass-panel rounded-xl p-6 space-y-4">
              <h2 className="text-base font-semibold text-white">Texture & Surface Statistics</h2>
              <table className="w-full text-sm">
                <tbody className="divide-y divide-slate-800/70">
                  {[
                    ['Mean Intensity', feat.texture.meanIntensity.toFixed(2)],
                    ['Intensity Std Deviation', feat.texture.stdIntensity.toFixed(2)],
                    ['Global Variance', feat.texture.variance.toFixed(1)],
                    ['Local Texture Variation (3×3 std)', feat.texture.localTextureVariation.toFixed(2)],
                    ['Grayscale Entropy', `${feat.texture.entropy.toFixed(3)} bits`],
                    ['GLCM-16 Contrast', feat.texture.contrast.toFixed(3)],
                    ['GLCM-16 Homogeneity', feat.texture.homogeneity.toFixed(3)],
                    ['GLCM-16 Energy', feat.texture.energy.toFixed(4)],
                    ['Dark Pixel Ratio (< 60)', `${feat.texture.darkPixelRatio}%`],
                    ['Bright Pixel Ratio (> 200)', `${feat.texture.brightPixelRatio}%`],
                  ].map(([label, val]) => (
                    <tr key={label}>
                      <td className="py-2 text-xs text-slate-300">{label}</td>
                      <td className="py-2 text-right font-mono text-xs tabular-nums text-white">{val}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="glass-subtle rounded-xl px-5 py-4 space-y-1">
            <h3 className="text-xs font-semibold text-slate-300">Feature Observations</h3>
            {feat.observations.map((obs, idx) => (
              <p key={idx} className="text-xs text-slate-400 leading-relaxed">
                · {obs}
              </p>
            ))}
          </section>
        </>
      )}
    </div>
  );
};
