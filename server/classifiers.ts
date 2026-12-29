import type {
  DamageAnalysisResult,
  DamageEvidenceItem,
  DamageStatus,
  FeatureExtractionResult,
  InfrastructureCategory,
  InfrastructureClassificationResult,
  LowLevelResult,
  SegmentationResult,
} from '../src/types/inspection.ts';

function softmax(values: number[]): number[] {
  const max = Math.max(...values);
  const exps = values.map((v) => Math.exp(v - max));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

/**
 * Transparent experimental feature-based baseline for infrastructure category indication.
 * Explicitly labeled as a non-trained baseline rather than a deep-learning classifier.
 */
export function runInfrastructureClassification(
  expectedCategory: InfrastructureCategory,
  features: FeatureExtractionResult,
  lowLevel: LowLevelResult | null
): InfrastructureClassificationResult {
  const h = features.gradient.horizontalEnergyRatio; // horizontal structural edges
  const v = features.gradient.verticalEnergyRatio; // vertical structural edges
  const d = features.gradient.diagonalEnergyRatio; // diagonal perspective edges
  const neutral = features.colorCueSummary.grayNeutralRatio;
  const sky = features.colorCueSummary.skyBlueTopRatio;
  const sat = features.colorCueSummary.saturationMean;
  const dark = features.texture.darkPixelRatio;
  const texVar = features.texture.localTextureVariation;
  const edgeD = lowLevel?.metrics.cannyEdgeDensityPct ?? features.gradient.edgeDensityPct;

  // Documented linear prototype weights over extracted visual cues (experimental heuristic baseline)
  const rawRoad =
    (neutral / 100) * 1.45 +
    (d / 100) * 1.85 +
    (dark / 100) * 1.15 -
    (sky / 100) * 0.9 -
    (v / 100) * 0.45 +
    (texVar > 8 && texVar < 24 ? 0.35 : 0);

  const rawBridge =
    (h / 100) * 1.5 +
    (d / 100) * 0.95 +
    (sky / 100) * 1.4 +
    (edgeD > 5 && edgeD < 20 ? 0.4 : 0) -
    (dark > 35 ? 0.35 : 0);

  const rawBuilding =
    (v / 100) * 1.7 +
    (h / 100) * 1.1 +
    (sky / 100) * 0.65 +
    (features.texture.homogeneity * 0.8) -
    (d / 100) * 0.7;

  const rawPublic =
    (sat / 100) * 1.55 +
    (edgeD / 25) * 0.6 +
    (texVar / 35) * 0.6 +
    (features.lbp.entropy / 8) * 0.45 -
    (neutral > 75 ? 0.4 : 0);

  const probs = softmax([rawRoad * 2.1, rawBridge * 2.1, rawBuilding * 2.1, rawPublic * 2.1]);

  const categories: Array<{
    category: InfrastructureCategory;
    score: number;
    rationale: string;
  }> = [
    {
      category: 'Road',
      score: Number((probs[0] * 100).toFixed(1)),
      rationale: `Diagonal perspective edges (${d.toFixed(1)}%), neutral asphalt ratio (${neutral.toFixed(1)}%), dark surface proportion (${dark.toFixed(1)}%).`,
    },
    {
      category: 'Bridge',
      score: Number((probs[1] * 100).toFixed(1)),
      rationale: `Horizontal span edge share (${h.toFixed(1)}%), upper-frame sky ratio (${sky.toFixed(1)}%), truss/diagonal energy (${d.toFixed(1)}%).`,
    },
    {
      category: 'Building',
      score: Number((probs[2] * 100).toFixed(1)),
      rationale: `Vertical facade alignment (${v.toFixed(1)}%), horizontal floors/openings (${h.toFixed(1)}%), surface homogeneity (${features.texture.homogeneity.toFixed(2)}).`,
    },
    {
      category: 'Public Infrastructure',
      score: Number((probs[3] * 100).toFixed(1)),
      rationale: `Color saturation cue (${sat.toFixed(1)}%), varied LBP texture entropy (${features.lbp.entropy.toFixed(2)} bits), mixed edge density (${edgeD.toFixed(1)}%).`,
    },
  ];

  const sorted = [...categories].sort((a, b) => b.score - a.score);
  const top = sorted[0];
  const runnerUp = sorted[1];
  const margin = top.score - runnerUp.score;
  const isUncertain = margin < 12 || top.score < 38;

  return {
    predictedCategory: top.category,
    expectedCategory,
    matchesExpected: top.category === expectedCategory,
    modelType: 'Experimental Feature-Based Linear Baseline (No Trained CNN Loaded)',
    modelDisclaimer:
      'No labelled multi-class urban infrastructure dataset or trained deep-learning model was supplied in models/. Predictions use transparent linear prototype scores computed from real HOG/gradient orientation ratios, LBP entropy, texture homogeneity, and spectral ratios.',
    scoreType: 'Normalized Softmax Similarity Score (Experimental — Not Calibrated Accuracy)',
    isUncertain,
    categoryScores: sorted,
    featureHighlights: [
      { feature: 'Horizontal Edge Energy', value: `${h.toFixed(1)}%`, influence: 'Elevated in bridges & multi-story facades' },
      { feature: 'Vertical Edge Energy', value: `${v.toFixed(1)}%`, influence: 'Elevated in building walls, columns & poles' },
      { feature: 'Diagonal Edge Energy', value: `${d.toFixed(1)}%`, influence: 'Elevated in perspective road surfaces & trusses' },
      { feature: 'Gray / Neutral Pixel Ratio', value: `${neutral.toFixed(1)}%`, influence: 'Asphalt and concrete surfaces' },
      { feature: 'Upper-Frame Sky Cue', value: `${sky.toFixed(1)}%`, influence: 'Outdoor bridge & skyline elevations' },
      { feature: 'LBP Texture Entropy', value: `${features.lbp.entropy.toFixed(2)} bits`, influence: 'Surface complexity across material regions' },
    ],
    completedAt: new Date().toISOString(),
  };
}

/**
 * Transparent experimental visual-evidence baseline for potential damage indication.
 * Explicitly avoids claiming confirmed structural damage or fabricated accuracy.
 */
export function runDamageAnalysis(
  lowLevel: LowLevelResult | null,
  features: FeatureExtractionResult,
  segmentation: SegmentationResult | null
): DamageAnalysisResult {
  const edgeDensity = lowLevel?.metrics.cannyEdgeDensityPct ?? features.gradient.edgeDensityPct;
  const textureVar = features.texture.localTextureVariation;
  const glcmContrast = features.texture.contrast;
  const lbpEntropy = features.lbp.entropy;
  const darkRatio = features.texture.darkPixelRatio;
  const brightRatio = features.texture.brightPixelRatio;
  const candidateCount = segmentation?.candidateAnomalyCount ?? 0;
  const irregularAreaPct = segmentation
    ? Number(
        segmentation.regions
          .filter((r) => r.isCandidateAnomaly)
          .reduce((acc, r) => acc + r.areaPct, 0)
          .toFixed(2)
      )
    : 0;
  const elongatedCandidates = segmentation
    ? segmentation.regions.filter((r) => r.isCandidateAnomaly && r.aspectRatio >= 2.4).length
    : 0;

  const evidenceItems: DamageEvidenceItem[] = [
    {
      signal: 'Crack-like Edge Density (Canny)',
      measuredValue: `${edgeDensity.toFixed(2)}%`,
      thresholdNote: 'Heuristic cue > 8.5%',
      indicatesAnomaly: edgeDensity > 8.5,
      interpretation:
        edgeDensity > 8.5
          ? 'Elevated edge density detected; may indicate branching surface cracks, rough spalling, or dense architectural textures.'
          : 'Moderate/low edge density consistent with relatively smooth structural surfaces.',
    },
    {
      signal: 'Irregular Candidate Contours',
      measuredValue: `${candidateCount} region${candidateCount === 1 ? '' : 's'} (${irregularAreaPct.toFixed(1)}% area)`,
      thresholdNote: 'Heuristic cue >= 2 irregular contours',
      indicatesAnomaly: candidateCount >= 2,
      interpretation:
        candidateCount >= 2
          ? 'Multiple irregular low-circularity segmented regions detected for manual inspection.'
          : 'Few or no irregular segmented anomalies isolated by current threshold parameters.',
    },
    {
      signal: 'Elongated Linear Discontinuities',
      measuredValue: `${elongatedCandidates} elongated contour${elongatedCandidates === 1 ? '' : 's'}`,
      thresholdNote: 'Aspect ratio >= 2.4',
      indicatesAnomaly: elongatedCandidates >= 1,
      interpretation:
        elongatedCandidates >= 1
          ? 'At least one narrow elongated contour resembles crack geometry (requires verifying against shadows/expansion joints).'
          : 'No prominent narrow elongated contours detected.',
    },
    {
      signal: 'Local Surface Texture Variation',
      measuredValue: `${textureVar.toFixed(2)} std (GLCM contrast ${glcmContrast.toFixed(2)})`,
      thresholdNote: 'Heuristic cue > 16.0 local std',
      indicatesAnomaly: textureVar > 16.0 || glcmContrast > 3.2,
      interpretation:
        textureVar > 16.0 || glcmContrast > 3.2
          ? 'High local intensity variance may reflect peeling, potholes, weathering, or textured aggregate.'
          : 'Uniform local intensity variation observed across the inspected frame.',
    },
    {
      signal: 'LBP Micro-Texture Entropy',
      measuredValue: `${lbpEntropy.toFixed(2)} bits`,
      thresholdNote: 'Heuristic cue > 6.7 bits',
      indicatesAnomaly: lbpEntropy > 6.7,
      interpretation:
        lbpEntropy > 6.7
          ? 'Complex micro-texture distribution suggests heterogeneous surface patterns.'
          : 'Regular local binary pattern distribution across surface patches.',
    },
    {
      signal: 'Extreme Dark / Bright Surface Ratios',
      measuredValue: `${darkRatio.toFixed(1)}% dark · ${brightRatio.toFixed(1)}% bright`,
      thresholdNote: 'Heuristic cue > 24% dark or > 20% bright',
      indicatesAnomaly: darkRatio > 24 || brightRatio > 20,
      interpretation:
        darkRatio > 24 || brightRatio > 20
          ? 'Noticeable deep-shadow or high-exposure patches that could mask cracks or indicate staining/efflorescence.'
          : 'Balanced tonal distribution suitable for surface visual inspection.',
    },
  ];

  // Aggregate evidence count into experimental status (NOT validated probability!)
  const positiveSignals = evidenceItems.filter((e) => e.indicatesAnomaly).length;
  const weightedPoints =
    (edgeDensity > 8.5 ? 20 : edgeDensity > 5.5 ? 10 : 0) +
    Math.min(30, candidateCount * 7) +
    Math.min(18, elongatedCandidates * 9) +
    (textureVar > 16 ? 14 : textureVar > 11 ? 7 : 0) +
    (lbpEntropy > 6.7 ? 10 : 0) +
    (darkRatio > 24 ? 8 : 0);
  const evidenceScore = Math.min(100, Math.round(weightedPoints));

  let status: DamageStatus;
  let reasons: string[];
  let recommendation: string;

  if (positiveSignals >= 3 && (candidateCount >= 2 || elongatedCandidates >= 1 || edgeDensity > 10)) {
    status = 'Potentially Damaged';
    reasons = evidenceItems.filter((e) => e.indicatesAnomaly).map((e) => `${e.signal}: ${e.measuredValue}`);
    recommendation =
      'Flagged by the experimental visual-evidence baseline. Schedule manual review of the highlighted candidate regions to distinguish genuine cracks, spalling, or potholes from shadows, road markings, vegetation, or lighting artifacts.';
  } else if (positiveSignals >= 2 || !segmentation || !lowLevel) {
    status = 'Uncertain / Requires Manual Inspection';
    reasons = [
      ...evidenceItems.filter((e) => e.indicatesAnomaly).map((e) => `${e.signal}: ${e.measuredValue}`),
      ...(!segmentation ? ['Segmentation stage was not completed prior to damage analysis.'] : []),
      ...(!lowLevel ? ['Low-level Canny/Sobel stage was not completed prior to damage analysis.'] : []),
    ];
    recommendation =
      'Visual evidence is mixed or incomplete. Review the contour overlay, adjust segmentation thresholds if lighting is uneven, and perform a human visual inspection before classifying.';
  } else {
    status = 'Not Identified as Damaged';
    reasons = [
      `Only ${positiveSignals} of ${evidenceItems.length} visual-anomaly cues exceeded experimental screening thresholds.`,
      'No widespread elongated crack-like contours or excessive texture spikes were isolated under current settings.',
    ];
    recommendation =
      'No strong visual anomalies detected by the experimental baseline. Routine field inspection is still recommended because hairline cracks, low-contrast deterioration, and subsurface defects cannot be ruled out from a single photograph.';
  }

  return {
    status,
    severityLabel: 'Unassessed (Requires Validated Rubric)',
    classificationMethod: 'Experimental Visual-Evidence Baseline (OpenCV/CV Metrics + Contour Heuristics)',
    modelDisclaimer:
      'No labelled infrastructure damage dataset or validated trained model is bundled with this app. Results are experimental screening indications based on actual image measurements — NOT verified engineering diagnoses or calibrated AI accuracy.',
    evidenceScoreExperimental: evidenceScore,
    evidenceItems,
    candidateRegionCount: candidateCount,
    irregularAreaCoveragePct: irregularAreaPct,
    reasons,
    manualInspectionRecommendation: recommendation,
    manualReview: {
      status: 'Pending Review',
      reviewerNotes: '',
      reviewedAt: null,
      overrideDamageStatus: null,
    },
    completedAt: new Date().toISOString(),
  };
}
