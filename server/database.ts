import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  DamageAnalysisResult,
  DashboardSummary,
  FeatureExtractionResult,
  InfrastructureCategory,
  InfrastructureClassificationResult,
  InspectionSession,
  LowLevelResult,
  ManualReviewStatus,
  ReportRecord,
  SegmentationResult,
  StageKey,
} from '../src/types/inspection.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'urbaninspect.sqlite');

export const UPLOADS_DIR = path.resolve(process.cwd(), 'storage', 'uploads');
export const PROCESSED_DIR = path.resolve(process.cwd(), 'storage', 'processed');
export const REPORTS_DIR = path.resolve(process.cwd(), 'storage', 'reports');

let db: DatabaseSync | null = null;

export function ensureStorageDirs(): void {
  for (const dir of [DATA_DIR, UPLOADS_DIR, PROCESSED_DIR, REPORTS_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function getDb(): DatabaseSync {
  if (db) return db;
  ensureStorageDirs();
  db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      original_filename TEXT NOT NULL,
      stored_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      expected_category TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      processing_status TEXT NOT NULL DEFAULT 'uploaded',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stage_outputs (
      session_id TEXT NOT NULL,
      stage_key TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      completed_at TEXT NOT NULL,
      PRIMARY KEY (session_id, stage_key),
      FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      filename TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
    );
  `);

  return db;
}

interface SessionRow {
  id: string;
  original_filename: string;
  stored_filename: string;
  mime_type: string;
  file_size_bytes: number;
  width: number;
  height: number;
  expected_category: string;
  notes: string;
  processing_status: string;
  created_at: string;
  updated_at: string;
}

interface StageRow {
  session_id: string;
  stage_key: string;
  payload_json: string;
  completed_at: string;
}

interface ReportRow {
  id: string;
  session_id: string;
  filename: string;
  file_size_bytes: number;
  created_at: string;
}

function hydrateSession(row: SessionRow, stageRows: StageRow[], reportRows: ReportRow[]): InspectionSession {
  const stageMap = new Map<string, string>();
  for (const s of stageRows) {
    stageMap.set(s.stage_key, s.payload_json);
  }

  const parse = <T,>(key: StageKey): T | null => {
    const raw = stageMap.get(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  };

  const lowLevel = parse<LowLevelResult>('low_level');
  const features = parse<FeatureExtractionResult>('features');
  const segmentation = parse<SegmentationResult>('segmentation');
  const infrastructureClassification = parse<InfrastructureClassificationResult>('infrastructure_classification');
  const damageAnalysis = parse<DamageAnalysisResult>('damage_analysis');

  const stages: Record<StageKey, 'not_performed' | 'completed'> = {
    low_level: lowLevel ? 'completed' : 'not_performed',
    features: features ? 'completed' : 'not_performed',
    segmentation: segmentation ? 'completed' : 'not_performed',
    infrastructure_classification: infrastructureClassification ? 'completed' : 'not_performed',
    damage_analysis: damageAnalysis ? 'completed' : 'not_performed',
  };

  const completedCount = Object.values(stages).filter((v) => v === 'completed').length;
  const processingStatus: 'uploaded' | 'partial' | 'completed' =
    completedCount === 5 ? 'completed' : completedCount > 0 ? 'partial' : 'uploaded';

  return {
    id: row.id,
    originalFilename: row.original_filename,
    storedFilename: row.stored_filename,
    originalUrl: `/api/media/uploads/${encodeURIComponent(row.stored_filename)}`,
    mimeType: row.mime_type,
    fileSizeBytes: row.file_size_bytes,
    width: row.width,
    height: row.height,
    expectedCategory: row.expected_category as InfrastructureCategory,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    processingStatus,
    stages,
    lowLevel,
    features,
    segmentation,
    infrastructureClassification,
    damageAnalysis,
    reports: reportRows.map((r) => ({
      id: r.id,
      sessionId: r.session_id,
      filename: r.filename,
      fileSizeBytes: r.file_size_bytes,
      downloadUrl: `/api/report/download/${encodeURIComponent(r.id)}`,
      createdAt: r.created_at,
    })),
  };
}

export function createSession(params: {
  id: string;
  originalFilename: string;
  storedFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  width: number;
  height: number;
  expectedCategory: InfrastructureCategory;
  notes?: string;
}): InspectionSession {
  const database = getDb();
  const now = new Date().toISOString();
  database
    .prepare(
      `INSERT INTO sessions (
        id, original_filename, stored_filename, mime_type, file_size_bytes,
        width, height, expected_category, notes, processing_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'uploaded', ?, ?)`
    )
    .run(
      params.id,
      params.originalFilename,
      params.storedFilename,
      params.mimeType,
      params.fileSizeBytes,
      params.width,
      params.height,
      params.expectedCategory,
      params.notes ?? '',
      now,
      now
    );

  return getSessionById(params.id)!;
}

export function getSessionById(id: string): InspectionSession | null {
  const database = getDb();
  const row = database.prepare('SELECT * FROM sessions WHERE id = ?').get(id) as SessionRow | undefined;
  if (!row) return null;

  const stages = database.prepare('SELECT * FROM stage_outputs WHERE session_id = ?').all(id) as unknown as StageRow[];
  const reports = database
    .prepare('SELECT * FROM reports WHERE session_id = ? ORDER BY created_at DESC')
    .all(id) as unknown as ReportRow[];

  return hydrateSession(row, stages, reports);
}

export function listSessions(): InspectionSession[] {
  const database = getDb();
  const rows = database.prepare('SELECT * FROM sessions ORDER BY created_at DESC').all() as unknown as SessionRow[];
  const allStages = database.prepare('SELECT * FROM stage_outputs').all() as unknown as StageRow[];
  const allReports = database.prepare('SELECT * FROM reports ORDER BY created_at DESC').all() as unknown as ReportRow[];

  const stageBySession = new Map<string, StageRow[]>();
  for (const s of allStages) {
    const list = stageBySession.get(s.session_id) ?? [];
    list.push(s);
    stageBySession.set(s.session_id, list);
  }

  const reportBySession = new Map<string, ReportRow[]>();
  for (const r of allReports) {
    const list = reportBySession.get(r.session_id) ?? [];
    list.push(r);
    reportBySession.set(r.session_id, list);
  }

  return rows.map((row) => hydrateSession(row, stageBySession.get(row.id) ?? [], reportBySession.get(row.id) ?? []));
}

export function updateSessionCategory(id: string, category: InfrastructureCategory, notes?: string): void {
  const database = getDb();
  const now = new Date().toISOString();
  if (typeof notes === 'string') {
    database
      .prepare('UPDATE sessions SET expected_category = ?, notes = ?, updated_at = ? WHERE id = ?')
      .run(category, notes, now, id);
  } else {
    database
      .prepare('UPDATE sessions SET expected_category = ?, updated_at = ? WHERE id = ?')
      .run(category, now, id);
  }
}

export function saveStageOutput<T>(sessionId: string, stageKey: StageKey, payload: T): void {
  const database = getDb();
  const now = new Date().toISOString();
  database
    .prepare(
      `INSERT INTO stage_outputs (session_id, stage_key, payload_json, completed_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(session_id, stage_key) DO UPDATE SET
         payload_json = excluded.payload_json,
         completed_at = excluded.completed_at`
    )
    .run(sessionId, stageKey, JSON.stringify(payload), now);

  const stageCountRow = database
    .prepare('SELECT COUNT(*) as cnt FROM stage_outputs WHERE session_id = ?')
    .get(sessionId) as { cnt: number };

  const status = stageCountRow.cnt >= 5 ? 'completed' : stageCountRow.cnt > 0 ? 'partial' : 'uploaded';
  database.prepare('UPDATE sessions SET processing_status = ?, updated_at = ? WHERE id = ?').run(status, now, sessionId);
}

export function saveManualDamageReview(
  sessionId: string,
  reviewStatus: ManualReviewStatus,
  reviewerNotes: string,
  overrideDamageStatus: DamageAnalysisResult['status'] | null
): DamageAnalysisResult | null {
  const session = getSessionById(sessionId);
  if (!session || !session.damageAnalysis) return null;

  const updated: DamageAnalysisResult = {
    ...session.damageAnalysis,
    manualReview: {
      status: reviewStatus,
      reviewerNotes,
      reviewedAt: new Date().toISOString(),
      overrideDamageStatus,
    },
  };
  saveStageOutput(sessionId, 'damage_analysis', updated);
  return updated;
}

export function createReportRecord(record: {
  id: string;
  sessionId: string;
  filename: string;
  fileSizeBytes: number;
}): ReportRecord {
  const database = getDb();
  const now = new Date().toISOString();
  database
    .prepare('INSERT INTO reports (id, session_id, filename, file_size_bytes, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(record.id, record.sessionId, record.filename, record.fileSizeBytes, now);

  return {
    id: record.id,
    sessionId: record.sessionId,
    filename: record.filename,
    fileSizeBytes: record.fileSizeBytes,
    downloadUrl: `/api/report/download/${encodeURIComponent(record.id)}`,
    createdAt: now,
  };
}

export function getReportById(id: string): ReportRow | null {
  const database = getDb();
  const row = database.prepare('SELECT * FROM reports WHERE id = ?').get(id) as ReportRow | undefined;
  return row ?? null;
}

export function deleteSession(id: string): boolean {
  const session = getSessionById(id);
  if (!session) return false;

  const database = getDb();
  database.prepare('DELETE FROM sessions WHERE id = ?').run(id);

  // Safely clean up confined files belonging to this session
  safeUnlinkInside(UPLOADS_DIR, session.storedFilename);

  // Remove processed files prefixed with session id
  if (fs.existsSync(PROCESSED_DIR)) {
    const entries = fs.readdirSync(PROCESSED_DIR);
    for (const file of entries) {
      if (file.startsWith(`${id}_`)) {
        safeUnlinkInside(PROCESSED_DIR, file);
      }
    }
  }

  for (const report of session.reports) {
    safeUnlinkInside(REPORTS_DIR, report.filename);
  }

  return true;
}

export function clearAllSessions(): number {
  const all = listSessions();
  let count = 0;
  for (const s of all) {
    if (deleteSession(s.id)) count += 1;
  }
  return count;
}

export function safeResolveInside(baseDir: string, filename: string): string | null {
  if (!filename || filename.includes('\0')) return null;
  const baseName = path.basename(filename);
  if (baseName !== filename || baseName === '.' || baseName === '..') return null;
  const resolved = path.resolve(baseDir, baseName);
  const normalizedBase = path.resolve(baseDir) + path.sep;
  if (!resolved.startsWith(normalizedBase)) return null;
  return resolved;
}

function safeUnlinkInside(baseDir: string, filename: string): void {
  const resolved = safeResolveInside(baseDir, filename);
  if (resolved && fs.existsSync(resolved)) {
    try {
      fs.unlinkSync(resolved);
    } catch {
      // Ignore cleanup errors on already-removed files
    }
  }
}

export function getDashboardSummary(): DashboardSummary {
  const sessions = listSessions();

  let roadCount = 0;
  let bridgeCount = 0;
  let buildingCount = 0;
  let publicInfraCount = 0;
  let potentiallyDamagedCount = 0;
  let notDamagedCount = 0;
  let uncertainCount = 0;
  let unanalyzedCount = 0;
  let completedSessions = 0;
  let totalReports = 0;

  let lowLevelCount = 0;
  let featuresCount = 0;
  let segmentationCount = 0;
  let infraClassCount = 0;
  let damageCount = 0;

  for (const s of sessions) {
    const effectiveCategory = s.infrastructureClassification?.predictedCategory ?? s.expectedCategory;
    if (effectiveCategory === 'Road') roadCount += 1;
    else if (effectiveCategory === 'Bridge') bridgeCount += 1;
    else if (effectiveCategory === 'Building') buildingCount += 1;
    else publicInfraCount += 1;

    if (s.stages.low_level === 'completed') lowLevelCount += 1;
    if (s.stages.features === 'completed') featuresCount += 1;
    if (s.stages.segmentation === 'completed') segmentationCount += 1;
    if (s.stages.infrastructure_classification === 'completed') infraClassCount += 1;
    if (s.stages.damage_analysis === 'completed') damageCount += 1;

    if (s.processingStatus === 'completed') completedSessions += 1;
    totalReports += s.reports.length;

    if (!s.damageAnalysis) {
      unanalyzedCount += 1;
    } else {
      const effectiveDamage = s.damageAnalysis.manualReview.overrideDamageStatus ?? s.damageAnalysis.status;
      if (effectiveDamage === 'Potentially Damaged') potentiallyDamagedCount += 1;
      else if (effectiveDamage === 'Not Identified as Damaged') notDamagedCount += 1;
      else uncertainCount += 1;
    }
  }

  return {
    totalImages: sessions.length,
    roadCount,
    bridgeCount,
    buildingCount,
    publicInfraCount,
    potentiallyDamagedCount,
    notDamagedCount,
    uncertainCount,
    unanalyzedCount,
    completedSessions,
    totalReports,
    categoryBreakdown: [
      { category: 'Road', count: roadCount },
      { category: 'Bridge', count: bridgeCount },
      { category: 'Building', count: buildingCount },
      { category: 'Public Infra', count: publicInfraCount },
    ],
    damageBreakdown: [
      { status: 'Potentially Damaged', count: potentiallyDamagedCount },
      { status: 'Not Damaged', count: notDamagedCount },
      { status: 'Uncertain / Review', count: uncertainCount },
      { status: 'Not Analyzed', count: unanalyzedCount },
    ],
    recentActivity: sessions.slice(0, 6).map((s) => ({
      id: s.id,
      filename: s.originalFilename,
      category: s.infrastructureClassification?.predictedCategory ?? s.expectedCategory,
      processingStatus: s.processingStatus,
      damageStatus: s.damageAnalysis
        ? s.damageAnalysis.manualReview.overrideDamageStatus ?? s.damageAnalysis.status
        : 'Pending Analysis',
      createdAt: s.createdAt,
    })),
    pipelineCounts: {
      uploaded: sessions.length,
      lowLevel: lowLevelCount,
      features: featuresCount,
      segmentation: segmentationCount,
      infraClassification: infraClassCount,
      damageAnalysis: damageCount,
      reports: totalReports,
    },
  };
}
