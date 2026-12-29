export type InfrastructureCategory =
  | 'Road'
  | 'Bridge'
  | 'Building'
  | 'Public Infrastructure';

export type DamageStatus =
  | 'Potentially Damaged'
  | 'Not Identified as Damaged'
  | 'Uncertain / Requires Manual Inspection';

export type ManualReviewStatus =
  | 'Pending Review'
  | 'Confirmed Damage'
  | 'Rejected (False Positive)'
  | 'Needs Field Visit';

export type StageKey =
  | 'low_level'
  | 'features'
  | 'segmentation'
  | 'infrastructure_classification'
  | 'damage_analysis';

export type StageState = 'not_performed' | 'completed';

export interface LowLevelParams {
  filterType: 'gaussian' | 'median' | 'bilateral';
  kernelSize: 3 | 5 | 7;
  sigma: number;
  sharpenStrength: number;
  cannyLow: number;
  cannyHigh: number;
}

export interface LowLevelResult {
  params: LowLevelParams;
  originalUrl: string;
  filteredUrl: string;
  smoothedUrl: string;
  sharpenedUrl: string;
  cannyUrl: string;
  sobelXUrl: string;
  sobelYUrl: string;
  gradientMagnitudeUrl: string;
  metrics: {
    workingWidth: number;
    workingHeight: number;
    originalPsnrEstimate: number;
    noiseReductionRatio: number;
    cannyEdgePixels: number;
    cannyEdgeDensityPct: number;
    meanGradientMagnitude: number;
    maxGradientMagnitude: number;
    sharpnessLaplacianVariance: number;
  };
  observations: string[];
  completedAt: string;
}

export interface FeatureExtractionResult {
  hog: {
    visualizationUrl: string;
    featureVectorLength: number;
    cellsX: number;
    cellsY: number;
    blocksCount: number;
    binsPerCell: number;
    sampleVector: number[];
    orientationBins: Array<{ angle: string; value: number }>;
  };
  lbp: {
    visualizationUrl: string;
    histogram: Array<{ bucket: string; count: number; ratio: number }>;
    mean: number;
    stdDev: number;
    entropy: number;
    energy: number;
    uniformRatio: number;
  };
  gradient: {
    magnitudeUrl: string;
    directionUrl: string;
    meanMagnitude: number;
    stdMagnitude: number;
    maxMagnitude: number;
    dominantAngleDeg: number;
    horizontalEnergyRatio: number;
    verticalEnergyRatio: number;
    diagonalEnergyRatio: number;
    edgeDensityPct: number;
  };
  texture: {
    meanIntensity: number;
    stdIntensity: number;
    variance: number;
    localTextureVariation: number;
    entropy: number;
    contrast: number;
    homogeneity: number;
    energy: number;
    darkPixelRatio: number;
    brightPixelRatio: number;
  };
  colorCueSummary: {
    meanR: number;
    meanG: number;
    meanB: number;
    saturationMean: number;
    grayNeutralRatio: number;
    skyBlueTopRatio: number;
  };
  observations: string[];
  completedAt: string;
}

export interface ContourRegion {
  id: number;
  area: number;
  areaPct: number;
  perimeter: number;
  bbox: { x: number; y: number; w: number; h: number };
  centroid: { x: number; y: number };
  aspectRatio: number;
  circularity: number;
  irregularityScore: number;
  meanIntensity: number;
  edgeOverlapRatio: number;
  isCandidateAnomaly: boolean;
  reason: string;
}

export interface SegmentationParams {
  method: 'otsu' | 'binary' | 'adaptive';
  binaryThreshold: number;
  adaptiveBlockSize: 11 | 15 | 21;
  adaptiveC: number;
  invertMask: boolean;
  minContourArea: number;
}

export interface SegmentationResult {
  params: SegmentationParams;
  originalUrl: string;
  maskUrl: string;
  contourUrl: string;
  highlightUrl: string;
  computedThreshold: number;
  foregroundCoveragePct: number;
  totalContours: number;
  candidateAnomalyCount: number;
  largestContourArea: number;
  regions: ContourRegion[];
  observations: string[];
  completedAt: string;
}

export interface InfrastructureClassificationResult {
  predictedCategory: InfrastructureCategory;
  expectedCategory: InfrastructureCategory;
  matchesExpected: boolean;
  modelType: string;
  modelDisclaimer: string;
  scoreType: string;
  isUncertain: boolean;
  categoryScores: Array<{
    category: InfrastructureCategory;
    score: number;
    rationale: string;
  }>;
  featureHighlights: Array<{
    feature: string;
    value: string;
    influence: string;
  }>;
  completedAt: string;
}

export interface DamageEvidenceItem {
  signal: string;
  measuredValue: string;
  thresholdNote: string;
  indicatesAnomaly: boolean;
  interpretation: string;
}

export interface DamageAnalysisResult {
  status: DamageStatus;
  severityLabel: 'Unassessed (Requires Validated Rubric)';
  classificationMethod: string;
  modelDisclaimer: string;
  evidenceScoreExperimental: number;
  evidenceItems: DamageEvidenceItem[];
  candidateRegionCount: number;
  irregularAreaCoveragePct: number;
  reasons: string[];
  manualInspectionRecommendation: string;
  manualReview: {
    status: ManualReviewStatus;
    reviewerNotes: string;
    reviewedAt: string | null;
    overrideDamageStatus: DamageStatus | null;
  };
  completedAt: string;
}

export interface ReportRecord {
  id: string;
  sessionId: string;
  filename: string;
  downloadUrl: string;
  createdAt: string;
  fileSizeBytes: number;
}

export interface InspectionSession {
  id: string;
  originalFilename: string;
  storedFilename: string;
  originalUrl: string;
  mimeType: string;
  fileSizeBytes: number;
  width: number;
  height: number;
  expectedCategory: InfrastructureCategory;
  notes: string;
  createdAt: string;
  updatedAt: string;
  processingStatus: 'uploaded' | 'partial' | 'completed';
  stages: Record<StageKey, StageState>;
  lowLevel: LowLevelResult | null;
  features: FeatureExtractionResult | null;
  segmentation: SegmentationResult | null;
  infrastructureClassification: InfrastructureClassificationResult | null;
  damageAnalysis: DamageAnalysisResult | null;
  reports: ReportRecord[];
}

export interface DashboardSummary {
  totalImages: number;
  roadCount: number;
  bridgeCount: number;
  buildingCount: number;
  publicInfraCount: number;
  potentiallyDamagedCount: number;
  notDamagedCount: number;
  uncertainCount: number;
  unanalyzedCount: number;
  completedSessions: number;
  totalReports: number;
  categoryBreakdown: Array<{ category: string; count: number }>;
  damageBreakdown: Array<{ status: string; count: number }>;
  recentActivity: Array<{
    id: string;
    filename: string;
    category: InfrastructureCategory;
    processingStatus: string;
    damageStatus: string;
    createdAt: string;
  }>;
  pipelineCounts: {
    uploaded: number;
    lowLevel: number;
    features: number;
    segmentation: number;
    infraClassification: number;
    damageAnalysis: number;
    reports: number;
  };
}

export interface HealthResponse {
  status: string;
  engine: string;
  database: string;
  storageReady: boolean;
  models: {
    infrastructureClassifier: string;
    damageClassifier: string;
    trainedModelLoaded: boolean;
  };
  timestamp: string;
}

export type NavPage =
  | 'dashboard'
  | 'upload'
  | 'low-level'
  | 'features'
  | 'segmentation'
  | 'classification'
  | 'damage'
  | 'results'
  | 'reports'
  | 'history'
  | 'about';
