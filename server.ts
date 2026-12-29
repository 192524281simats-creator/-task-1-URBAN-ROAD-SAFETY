import express from 'express';
import cors from 'cors';
import multer from 'multer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { createServer as createViteServer } from 'vite';
import {
  PROCESSED_DIR,
  REPORTS_DIR,
  UPLOADS_DIR,
  clearAllSessions,
  createSession,
  deleteSession,
  ensureStorageDirs,
  getDashboardSummary,
  getDb,
  getReportById,
  getSessionById,
  listSessions,
  safeResolveInside,
  saveManualDamageReview,
  saveStageOutput,
  updateSessionCategory,
} from './server/database.ts';
import { runFeatureExtraction, runLowLevelVision, runSegmentation } from './server/cvEngine.ts';
import { runDamageAnalysis, runInfrastructureClassification } from './server/classifiers.ts';
import { generateInspectionPdfReport } from './server/reportGenerator.ts';
import type { DamageStatus, InfrastructureCategory, ManualReviewStatus } from './src/types/inspection.ts';

const PORT = Number(process.env.PORT || 3000);
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const ALLOWED_CATEGORIES: InfrastructureCategory[] = [
  'Road',
  'Bridge',
  'Building',
  'Public Infrastructure',
];
const ALLOWED_EXTS = new Set(['.jpg', '.jpeg', '.png']);
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/jpg']);
const ALLOWED_REVIEW_STATUSES: ManualReviewStatus[] = [
  'Pending Review',
  'Confirmed Damage',
  'Rejected (False Positive)',
  'Needs Field Visit',
];
const ALLOWED_DAMAGE_STATUSES: DamageStatus[] = [
  'Potentially Damaged',
  'Not Identified as Damaged',
  'Uncertain / Requires Manual Inspection',
];

function sanitizeCategory(raw: unknown): InfrastructureCategory {
  if (typeof raw === 'string' && ALLOWED_CATEGORIES.includes(raw as InfrastructureCategory)) {
    return raw as InfrastructureCategory;
  }
  return 'Road';
}

function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

ensureStorageDirs();
getDb();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXTS.has(ext) ? ext : '.jpg';
    cb(null, `${uuidv4()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 12 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTS.has(ext) || !ALLOWED_MIMES.has(file.mimetype.toLowerCase())) {
      cb(new Error('Only JPG, JPEG, and PNG image files are supported.'));
      return;
    }
    cb(null, true);
  },
});

async function startServer() {
  const app = express();
  app.use(cors({ origin: true }));
  app.use(express.json({ limit: '2mb' }));

  // 1. Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      engine: 'Integrated Express + TypeScript CV Engine + SQLite + PDFKit',
      database: 'SQLite connected',
      storageReady: fs.existsSync(UPLOADS_DIR) && fs.existsSync(PROCESSED_DIR) && fs.existsSync(REPORTS_DIR),
      models: {
        infrastructureClassifier: 'Experimental Feature-Based Linear Baseline',
        damageClassifier: 'Experimental Visual-Evidence Baseline',
        trainedModelLoaded: false,
      },
      timestamp: new Date().toISOString(),
    });
  });

  // 2. Dashboard summary (real SQLite aggregates, zero when empty)
  app.get('/api/dashboard', (_req, res) => {
    try {
      res.json(getDashboardSummary());
    } catch (err) {
      console.error('Dashboard error:', err);
      res.status(500).json({ error: 'Failed to load dashboard metrics.' });
    }
  });

  // 3. Secure media streaming
  app.get('/api/media/:bucket/:filename', (req, res) => {
    const { bucket, filename } = req.params;
    const baseDir =
      bucket === 'uploads' ? UPLOADS_DIR : bucket === 'processed' ? PROCESSED_DIR : null;
    if (!baseDir) {
      res.status(400).json({ error: 'Invalid media bucket.' });
      return;
    }
    const resolved = safeResolveInside(baseDir, filename);
    if (!resolved || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    res.sendFile(resolved);
  });

  // 4. Upload infrastructure images (single or multiple)
  app.post('/api/upload', (req, res) => {
    upload.array('images', 12)(req, res, async (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Upload validation failed.' });
        return;
      }
      const files = (req.files as Express.Multer.File[]) || [];
      if (files.length === 0) {
        res.status(400).json({ error: 'Please select at least one JPG, JPEG, or PNG image.' });
        return;
      }

      const category = sanitizeCategory(req.body?.category);
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 500) : '';
      const created = [];
      const errors: Array<{ filename: string; error: string }> = [];

      for (const file of files) {
        try {
          const meta = await sharp(file.path).metadata();
          if (!meta.width || !meta.height || (meta.format !== 'jpeg' && meta.format !== 'png')) {
            fs.unlinkSync(file.path);
            errors.push({ filename: file.originalname, error: 'File is not a valid JPEG or PNG image.' });
            continue;
          }
          const sessionId = `UI-${uuidv4().slice(0, 8).toUpperCase()}`;
          const session = createSession({
            id: sessionId,
            originalFilename: path.basename(file.originalname).slice(0, 180),
            storedFilename: file.filename,
            mimeType: meta.format === 'png' ? 'image/png' : 'image/jpeg',
            fileSizeBytes: file.size,
            width: meta.width,
            height: meta.height,
            expectedCategory: category,
            notes,
          });
          created.push(session);
        } catch {
          if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
          errors.push({ filename: file.originalname, error: 'Failed to decode uploaded image.' });
        }
      }

      if (created.length === 0) {
        res.status(400).json({ error: errors[0]?.error || 'No valid images uploaded.', errors });
        return;
      }

      res.status(201).json({
        sessions: created,
        uploadedCount: created.length,
        errors,
      });
    });
  });

  // Update expected category / notes
  app.patch('/api/sessions/:sessionId', (req, res) => {
    const session = getSessionById(req.params.sessionId);
    if (!session) {
      res.status(404).json({ error: 'Inspection session not found.' });
      return;
    }
    const category = sanitizeCategory(req.body?.category ?? session.expectedCategory);
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 500) : undefined;
    updateSessionCategory(session.id, category, notes);
    res.json(getSessionById(session.id));
  });

  // Clear all uploaded sessions
  app.delete('/api/sessions', (_req, res) => {
    const deletedCount = clearAllSessions();
    res.json({ deletedCount });
  });

  // 5. Low-level vision
  app.post('/api/low-level', async (req, res) => {
    try {
      const sessionId = String(req.body?.sessionId || '');
      const session = getSessionById(sessionId);
      if (!session) {
        res.status(404).json({ error: 'Inspection session not found.' });
        return;
      }
      const filePath = safeResolveInside(UPLOADS_DIR, session.storedFilename);
      if (!filePath || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Source image file is missing on server.' });
        return;
      }
      const result = await runLowLevelVision(session.id, filePath, req.body?.params);
      saveStageOutput(session.id, 'low_level', result);
      res.json({ sessionId: session.id, result, session: getSessionById(session.id) });
    } catch (err) {
      console.error('Low-level vision error:', err);
      res.status(500).json({ error: 'Low-level image processing failed.' });
    }
  });

  // 6. Feature extraction
  app.post('/api/features', async (req, res) => {
    try {
      const sessionId = String(req.body?.sessionId || '');
      const session = getSessionById(sessionId);
      if (!session) {
        res.status(404).json({ error: 'Inspection session not found.' });
        return;
      }
      const filePath = safeResolveInside(UPLOADS_DIR, session.storedFilename);
      if (!filePath || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Source image file is missing on server.' });
        return;
      }
      const result = await runFeatureExtraction(session.id, filePath);
      saveStageOutput(session.id, 'features', result);
      res.json({ sessionId: session.id, result, session: getSessionById(session.id) });
    } catch (err) {
      console.error('Feature extraction error:', err);
      res.status(500).json({ error: 'Feature extraction failed.' });
    }
  });

  // 7. Image segmentation & contour analysis
  app.post('/api/segmentation', async (req, res) => {
    try {
      const sessionId = String(req.body?.sessionId || '');
      const session = getSessionById(sessionId);
      if (!session) {
        res.status(404).json({ error: 'Inspection session not found.' });
        return;
      }
      const filePath = safeResolveInside(UPLOADS_DIR, session.storedFilename);
      if (!filePath || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Source image file is missing on server.' });
        return;
      }
      const result = await runSegmentation(session.id, filePath, req.body?.params);
      saveStageOutput(session.id, 'segmentation', result);
      res.json({ sessionId: session.id, result, session: getSessionById(session.id) });
    } catch (err) {
      console.error('Segmentation error:', err);
      res.status(500).json({ error: 'Image segmentation failed.' });
    }
  });

  // 8. Infrastructure classification
  app.post('/api/infrastructure-classification', async (req, res) => {
    try {
      const sessionId = String(req.body?.sessionId || '');
      const session = getSessionById(sessionId);
      if (!session) {
        res.status(404).json({ error: 'Inspection session not found.' });
        return;
      }
      const filePath = safeResolveInside(UPLOADS_DIR, session.storedFilename);
      if (!filePath || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Source image file is missing on server.' });
        return;
      }
      const expectedCategory = req.body?.expectedCategory
        ? sanitizeCategory(req.body.expectedCategory)
        : session.expectedCategory;
      if (expectedCategory !== session.expectedCategory) {
        updateSessionCategory(session.id, expectedCategory);
      }

      let features = session.features;
      if (!features) {
        features = await runFeatureExtraction(session.id, filePath);
        saveStageOutput(session.id, 'features', features);
      }
      const result = runInfrastructureClassification(expectedCategory, features, session.lowLevel);
      saveStageOutput(session.id, 'infrastructure_classification', result);
      res.json({ sessionId: session.id, result, session: getSessionById(session.id) });
    } catch (err) {
      console.error('Infrastructure classification error:', err);
      res.status(500).json({ error: 'Infrastructure classification failed.' });
    }
  });

  // 9. Damage analysis
  app.post('/api/damage-analysis', async (req, res) => {
    try {
      const sessionId = String(req.body?.sessionId || '');
      const session = getSessionById(sessionId);
      if (!session) {
        res.status(404).json({ error: 'Inspection session not found.' });
        return;
      }
      const filePath = safeResolveInside(UPLOADS_DIR, session.storedFilename);
      if (!filePath || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Source image file is missing on server.' });
        return;
      }

      let lowLevel = session.lowLevel;
      let features = session.features;
      let segmentation = session.segmentation;

      if (!lowLevel) {
        lowLevel = await runLowLevelVision(session.id, filePath);
        saveStageOutput(session.id, 'low_level', lowLevel);
      }
      if (!features) {
        features = await runFeatureExtraction(session.id, filePath);
        saveStageOutput(session.id, 'features', features);
      }
      if (!segmentation) {
        segmentation = await runSegmentation(session.id, filePath);
        saveStageOutput(session.id, 'segmentation', segmentation);
      }

      const result = runDamageAnalysis(lowLevel, features, segmentation);
      saveStageOutput(session.id, 'damage_analysis', result);
      res.json({ sessionId: session.id, result, session: getSessionById(session.id) });
    } catch (err) {
      console.error('Damage analysis error:', err);
      res.status(500).json({ error: 'Damage analysis failed.' });
    }
  });

  // Manual inspector verification override
  app.post('/api/damage-analysis/verify', (req, res) => {
    const sessionId = String(req.body?.sessionId || '');
    const statusRaw = req.body?.reviewStatus;
    const notes = typeof req.body?.reviewerNotes === 'string' ? req.body.reviewerNotes.slice(0, 800) : '';
    const overrideRaw = req.body?.overrideDamageStatus;

    if (!ALLOWED_REVIEW_STATUSES.includes(statusRaw)) {
      res.status(400).json({ error: 'Invalid manual review status.' });
      return;
    }
    const overrideDamage =
      overrideRaw && ALLOWED_DAMAGE_STATUSES.includes(overrideRaw) ? (overrideRaw as DamageStatus) : null;

    const updated = saveManualDamageReview(sessionId, statusRaw as ManualReviewStatus, notes, overrideDamage);
    if (!updated) {
      res.status(404).json({ error: 'Damage analysis result not found for this session.' });
      return;
    }
    res.json({ sessionId, result: updated, session: getSessionById(sessionId) });
  });

  // 10. Process all stages end-to-end
  app.post('/api/process-all', async (req, res) => {
    try {
      const sessionId = String(req.body?.sessionId || '');
      const session = getSessionById(sessionId);
      if (!session) {
        res.status(404).json({ error: 'Inspection session not found.' });
        return;
      }
      const filePath = safeResolveInside(UPLOADS_DIR, session.storedFilename);
      if (!filePath || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Source image file is missing on server.' });
        return;
      }

      const lowLevel = await runLowLevelVision(session.id, filePath, req.body?.lowLevelParams);
      saveStageOutput(session.id, 'low_level', lowLevel);

      const features = await runFeatureExtraction(session.id, filePath);
      saveStageOutput(session.id, 'features', features);

      const segmentation = await runSegmentation(session.id, filePath, req.body?.segmentationParams);
      saveStageOutput(session.id, 'segmentation', segmentation);

      const infra = runInfrastructureClassification(session.expectedCategory, features, lowLevel);
      saveStageOutput(session.id, 'infrastructure_classification', infra);

      const damage = runDamageAnalysis(lowLevel, features, segmentation);
      saveStageOutput(session.id, 'damage_analysis', damage);

      res.json({ session: getSessionById(session.id) });
    } catch (err) {
      console.error('Process-all error:', err);
      res.status(500).json({ error: 'Full pipeline processing failed.' });
    }
  });

  // 11. Results retrieval
  app.get('/api/results/:sessionId', (req, res) => {
    const session = getSessionById(req.params.sessionId);
    if (!session) {
      res.status(404).json({ error: 'Inspection session not found.' });
      return;
    }
    res.json(session);
  });

  // 12. History list & delete
  app.get('/api/history', (_req, res) => {
    res.json({ sessions: listSessions() });
  });

  app.delete('/api/history/:sessionId', (req, res) => {
    const deleted = deleteSession(req.params.sessionId);
    if (!deleted) {
      res.status(404).json({ error: 'Inspection session not found.' });
      return;
    }
    res.json({ deleted: true, sessionId: req.params.sessionId });
  });

  // 13. Report generation & download
  app.post('/api/report/:sessionId', async (req, res) => {
    try {
      const session = getSessionById(req.params.sessionId);
      if (!session) {
        res.status(404).json({ error: 'Inspection session not found.' });
        return;
      }
      const report = await generateInspectionPdfReport(session);
      res.status(201).json({ report, session: getSessionById(session.id) });
    } catch (err) {
      console.error('PDF report error:', err);
      res.status(500).json({ error: 'Failed to generate PDF inspection report.' });
    }
  });

  app.get('/api/report/download/:reportId', (req, res) => {
    const report = getReportById(req.params.reportId);
    if (!report) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    const resolved = safeResolveInside(REPORTS_DIR, report.filename);
    if (!resolved || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'PDF report file missing on server.' });
      return;
    }
    res.download(resolved, report.filename);
  });

  // 14. CSV summary export
  app.get('/api/export/csv', (_req, res) => {
    const sessions = listSessions();
    const header = [
      'Session ID',
      'Filename',
      'Width',
      'Height',
      'File Size (KB)',
      'Expected Category',
      'Predicted Category',
      'Processing Status',
      'Canny Edge Density (%)',
      'Total Contours',
      'Candidate Anomalies',
      'Damage Screening Status',
      'Manual Review Status',
      'Human Override',
      'Reports Generated',
      'Uploaded At',
    ];
    const rows = sessions.map((s) => [
      s.id,
      s.originalFilename,
      s.width,
      s.height,
      (s.fileSizeBytes / 1024).toFixed(1),
      s.expectedCategory,
      s.infrastructureClassification?.predictedCategory ?? 'Not Performed',
      s.processingStatus,
      s.lowLevel?.metrics.cannyEdgeDensityPct ?? 'N/A',
      s.segmentation?.totalContours ?? 'N/A',
      s.segmentation?.candidateAnomalyCount ?? 'N/A',
      s.damageAnalysis?.status ?? 'Not Performed',
      s.damageAnalysis?.manualReview.status ?? 'N/A',
      s.damageAnalysis?.manualReview.overrideDamageStatus ?? 'None',
      s.reports.length,
      s.createdAt,
    ]);

    const csv = [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="urbaninspect-summary.csv"');
    res.send(csv);
  });

  // Vite middleware in dev / static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`UrbanInspect AI server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
