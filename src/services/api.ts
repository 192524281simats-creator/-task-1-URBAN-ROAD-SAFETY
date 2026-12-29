import axios from 'axios';
import type {
  DamageAnalysisResult,
  DamageStatus,
  DashboardSummary,
  FeatureExtractionResult,
  HealthResponse,
  InfrastructureCategory,
  InfrastructureClassificationResult,
  InspectionSession,
  LowLevelParams,
  LowLevelResult,
  ManualReviewStatus,
  ReportRecord,
  SegmentationParams,
  SegmentationResult,
} from '../types/inspection';

const RAW_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || '';
export const API_BASE_URL = RAW_BASE.replace(/\/+$/, '');

const client = axios.create({
  baseURL: API_BASE_URL || undefined,
  timeout: 60000,
});

export function resolveAssetUrl(relativePath: string | undefined): string {
  if (!relativePath) return '';
  if (/^https?:\/\//i.test(relativePath)) return relativePath;
  return `${API_BASE_URL}${relativePath}`;
}

export function extractApiError(err: unknown, fallback = 'Request failed. Please try again.'): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { error?: string; message?: string } | undefined;
    if (data?.error) return data.error;
    if (data?.message) return data.message;
    if (err.code === 'ECONNABORTED') return 'Processing timed out. Try a smaller image.';
    if (!err.response) return 'Cannot reach backend server. Check that the server is running.';
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export async function getHealth(): Promise<HealthResponse> {
  const { data } = await client.get<HealthResponse>('/api/health');
  return data;
}

export async function getDashboard(): Promise<DashboardSummary> {
  const { data } = await client.get<DashboardSummary>('/api/dashboard');
  return data;
}

export async function uploadImages(
  files: File[],
  category: InfrastructureCategory,
  notes: string,
  onProgress?: (percent: number) => void
): Promise<{
  sessions: InspectionSession[];
  uploadedCount: number;
  errors: Array<{ filename: string; error: string }>;
}> {
  const form = new FormData();
  for (const file of files) {
    form.append('images', file);
  }
  form.append('category', category);
  form.append('notes', notes);

  const { data } = await client.post('/api/upload', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (evt) => {
      if (onProgress && evt.total) {
        onProgress(Math.round((evt.loaded * 100) / evt.total));
      }
    },
  });
  return data;
}

export async function updateSessionMeta(
  sessionId: string,
  category: InfrastructureCategory,
  notes?: string
): Promise<InspectionSession> {
  const { data } = await client.patch<InspectionSession>(`/api/sessions/${encodeURIComponent(sessionId)}`, {
    category,
    notes,
  });
  return data;
}

export async function clearAllSessions(): Promise<{ deletedCount: number }> {
  const { data } = await client.delete<{ deletedCount: number }>('/api/sessions');
  return data;
}

export async function runLowLevel(
  sessionId: string,
  params: LowLevelParams
): Promise<{ sessionId: string; result: LowLevelResult; session: InspectionSession }> {
  const { data } = await client.post('/api/low-level', { sessionId, params });
  return data;
}

export async function runFeatures(
  sessionId: string
): Promise<{ sessionId: string; result: FeatureExtractionResult; session: InspectionSession }> {
  const { data } = await client.post('/api/features', { sessionId });
  return data;
}

export async function runSegmentation(
  sessionId: string,
  params: SegmentationParams
): Promise<{ sessionId: string; result: SegmentationResult; session: InspectionSession }> {
  const { data } = await client.post('/api/segmentation', { sessionId, params });
  return data;
}

export async function runInfraClassification(
  sessionId: string,
  expectedCategory?: InfrastructureCategory
): Promise<{ sessionId: string; result: InfrastructureClassificationResult; session: InspectionSession }> {
  const { data } = await client.post('/api/infrastructure-classification', { sessionId, expectedCategory });
  return data;
}

export async function runDamageAnalysis(
  sessionId: string
): Promise<{ sessionId: string; result: DamageAnalysisResult; session: InspectionSession }> {
  const { data } = await client.post('/api/damage-analysis', { sessionId });
  return data;
}

export async function submitManualReview(
  sessionId: string,
  reviewStatus: ManualReviewStatus,
  reviewerNotes: string,
  overrideDamageStatus: DamageStatus | null
): Promise<{ sessionId: string; result: DamageAnalysisResult; session: InspectionSession }> {
  const { data } = await client.post('/api/damage-analysis/verify', {
    sessionId,
    reviewStatus,
    reviewerNotes,
    overrideDamageStatus,
  });
  return data;
}

export async function runProcessAll(
  sessionId: string,
  lowLevelParams?: Partial<LowLevelParams>,
  segmentationParams?: Partial<SegmentationParams>
): Promise<{ session: InspectionSession }> {
  const { data } = await client.post('/api/process-all', {
    sessionId,
    lowLevelParams,
    segmentationParams,
  });
  return data;
}

export async function getSessionResults(sessionId: string): Promise<InspectionSession> {
  const { data } = await client.get<InspectionSession>(`/api/results/${encodeURIComponent(sessionId)}`);
  return data;
}

export async function getHistory(): Promise<{ sessions: InspectionSession[] }> {
  const { data } = await client.get<{ sessions: InspectionSession[] }>('/api/history');
  return data;
}

export async function deleteHistorySession(sessionId: string): Promise<{ deleted: boolean }> {
  const { data } = await client.delete<{ deleted: boolean }>(`/api/history/${encodeURIComponent(sessionId)}`);
  return data;
}

export async function generateReport(
  sessionId: string
): Promise<{ report: ReportRecord; session: InspectionSession }> {
  const { data } = await client.post(`/api/report/${encodeURIComponent(sessionId)}`);
  return data;
}

export function getReportDownloadUrl(reportId: string): string {
  return `${API_BASE_URL}/api/report/download/${encodeURIComponent(reportId)}`;
}

export function getCsvExportUrl(): string {
  return `${API_BASE_URL}/api/export/csv`;
}
