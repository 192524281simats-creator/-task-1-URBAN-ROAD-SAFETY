import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { v4 as uuidv4 } from 'uuid';
import { PROCESSED_DIR, REPORTS_DIR, UPLOADS_DIR, createReportRecord, safeResolveInside } from './database.ts';
import type { InspectionSession, ReportRecord } from '../src/types/inspection.ts';

function resolveMediaPath(url: string | undefined): string | null {
  if (!url) return null;
  const parts = url.split('/');
  const filename = decodeURIComponent(parts[parts.length - 1] || '');
  if (url.includes('/api/media/uploads/')) {
    return safeResolveInside(UPLOADS_DIR, filename);
  }
  if (url.includes('/api/media/processed/')) {
    return safeResolveInside(PROCESSED_DIR, filename);
  }
  return null;
}

function drawSectionHeading(doc: PDFKit.PDFDocument, title: string) {
  if (doc.y > 680) doc.addPage();
  doc.moveDown(0.7);
  doc
    .font('Helvetica-Bold')
    .fontSize(12)
    .fillColor('#0E7490')
    .text(title);
  doc
    .moveTo(doc.page.margins.left, doc.y + 2)
    .lineTo(doc.page.width - doc.page.margins.right, doc.y + 2)
    .strokeColor('#CBD5E1')
    .lineWidth(0.75)
    .stroke();
  doc.moveDown(0.5);
  doc.font('Helvetica').fontSize(9.5).fillColor('#1E293B');
}

function drawKeyValueRow(doc: PDFKit.PDFDocument, label: string, value: string) {
  const left = doc.page.margins.left;
  const y = doc.y;
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#334155').text(label, left, y, { width: 170 });
  doc.font('Helvetica').fontSize(9).fillColor('#0F172A').text(value, left + 175, y, { width: doc.page.width - doc.page.margins.left - doc.page.margins.right - 175 });
  doc.y = Math.max(doc.y, y + 14);
}

function drawImagePair(
  doc: PDFKit.PDFDocument,
  leftItem: { label: string; url?: string },
  rightItem: { label: string; url?: string }
) {
  if (doc.y > 540) doc.addPage();
  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const gap = 14;
  const boxW = (pageWidth - gap) / 2;
  const boxH = 145;
  const startY = doc.y;

  const items = [
    { item: leftItem, x: doc.page.margins.left },
    { item: rightItem, x: doc.page.margins.left + boxW + gap },
  ];

  for (const { item, x } of items) {
    doc.rect(x, startY, boxW, boxH).strokeColor('#CBD5E1').lineWidth(0.6).stroke();
    const filePath = resolveMediaPath(item.url);
    if (filePath && fs.existsSync(filePath)) {
      try {
        doc.image(filePath, x + 4, startY + 4, { fit: [boxW - 8, boxH - 8], align: 'center', valign: 'center' });
      } catch {
        doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#64748B').text('Image unavailable', x + 10, startY + 64, { width: boxW - 20, align: 'center' });
      }
    } else {
      doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#64748B').text('Not Performed', x + 10, startY + 64, { width: boxW - 20, align: 'center' });
    }
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#334155').text(item.label, x, startY + boxH + 4, { width: boxW, align: 'center' });
  }

  doc.y = startY + boxH + 22;
}

export async function generateInspectionPdfReport(session: InspectionSession): Promise<ReportRecord> {
  const reportId = `RPT-${uuidv4().slice(0, 8).toUpperCase()}`;
  const filename = `${session.id}_${reportId}.pdf`;
  const outputPath = path.join(REPORTS_DIR, filename);

  await new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 44,
      info: {
        Title: `UrbanInspect AI Report — ${session.originalFilename}`,
        Author: 'UrbanInspect AI Inspection System',
        Subject: 'Multi-Level Visual Analysis for Urban Infrastructure',
      },
    });

    const stream = fs.createWriteStream(outputPath);
    doc.pipe(stream);

    // Header Banner
    doc.rect(0, 0, doc.page.width, 86).fill('#0B1424');
    doc.font('Helvetica-Bold').fontSize(20).fillColor('#FFFFFF').text('UrbanInspect AI', 44, 24);
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor('#67E8F9')
      .text('Multi-Level Visual Analysis System for Urban Infrastructure', 44, 49);
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#CBD5E1')
      .text(`Report ID: ${reportId}`, doc.page.width - 210, 28, { width: 166, align: 'right' });
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#94A3B8')
      .text(`Generated: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`, doc.page.width - 210, 42, { width: 166, align: 'right' });

    doc.y = 104;

    // 1. Metadata
    drawSectionHeading(doc, '1. Inspection Session & Image Metadata');
    drawKeyValueRow(doc, 'Session ID', session.id);
    drawKeyValueRow(doc, 'Uploaded Filename', session.originalFilename);
    drawKeyValueRow(doc, 'Image Dimensions', `${session.width} x ${session.height} px`);
    drawKeyValueRow(doc, 'File Size / Type', `${(session.fileSizeBytes / 1024).toFixed(1)} KB (${session.mimeType})`);
    drawKeyValueRow(doc, 'Expected Category', session.expectedCategory);
    drawKeyValueRow(doc, 'Upload Timestamp', session.createdAt.replace('T', ' ').slice(0, 19) + ' UTC');
    drawKeyValueRow(doc, 'Overall Processing Status', session.processingStatus.toUpperCase());
    if (session.notes) drawKeyValueRow(doc, 'Inspector Notes', session.notes);

    // 2. Pipeline Status Summary
    drawSectionHeading(doc, '2. Analysis Stage Completion Summary');
    drawKeyValueRow(doc, 'Low-Level Vision', session.stages.low_level === 'completed' ? 'Completed' : 'Not Performed');
    drawKeyValueRow(doc, 'Feature Extraction (HOG/LBP)', session.stages.features === 'completed' ? 'Completed' : 'Not Performed');
    drawKeyValueRow(doc, 'Image Segmentation & Contours', session.stages.segmentation === 'completed' ? 'Completed' : 'Not Performed');
    drawKeyValueRow(doc, 'Infrastructure Classification', session.stages.infrastructure_classification === 'completed' ? 'Completed' : 'Not Performed');
    drawKeyValueRow(doc, 'Damage Analysis', session.stages.damage_analysis === 'completed' ? 'Completed' : 'Not Performed');

    // 3. Low-Level Vision
    drawSectionHeading(doc, '3. Low-Level Computer Vision Processing');
    if (session.lowLevel) {
      const ll = session.lowLevel;
      drawKeyValueRow(doc, 'Filter Method', `${ll.params.filterType.toUpperCase()} (kernel ${ll.params.kernelSize}x${ll.params.kernelSize}, sigma ${ll.params.sigma})`);
      drawKeyValueRow(doc, 'Sharpening Strength', String(ll.params.sharpenStrength));
      drawKeyValueRow(doc, 'Canny Thresholds', `Low: ${ll.params.cannyLow} / High: ${ll.params.cannyHigh}`);
      drawKeyValueRow(doc, 'Canny Edge Density', `${ll.metrics.cannyEdgePixels.toLocaleString()} px (${ll.metrics.cannyEdgeDensityPct}%)`);
      drawKeyValueRow(doc, 'Mean Gradient Magnitude', `${ll.metrics.meanGradientMagnitude} (Peak: ${ll.metrics.maxGradientMagnitude})`);
      drawKeyValueRow(doc, 'Noise Reduction Ratio', `${ll.metrics.noiseReductionRatio}% (PSNR est. ${ll.metrics.originalPsnrEstimate} dB)`);
      doc.moveDown(0.4);
      drawImagePair(
        doc,
        { label: 'Original Image', url: ll.originalUrl },
        { label: `Filtered (${ll.params.filterType})`, url: ll.filteredUrl }
      );
      drawImagePair(
        doc,
        { label: 'Smoothed Image', url: ll.smoothedUrl },
        { label: 'Sharpened Image', url: ll.sharpenedUrl }
      );
      drawImagePair(
        doc,
        { label: `Canny Edges (${ll.params.cannyLow}/${ll.params.cannyHigh})`, url: ll.cannyUrl },
        { label: 'Sobel Gradient Magnitude', url: ll.gradientMagnitudeUrl }
      );
    } else {
      doc.text('Not Performed — run the Low-Level Vision module to populate filtering, sharpening, Canny, and Sobel outputs.');
    }

    // 4. Feature Extraction
    drawSectionHeading(doc, '4. Feature Extraction (HOG, LBP, Gradient & Texture)');
    if (session.features) {
      const ft = session.features;
      drawKeyValueRow(doc, 'HOG Feature Vector', `${ft.hog.featureVectorLength.toLocaleString()} dimensions (${ft.hog.cellsX}x${ft.hog.cellsY} cells, ${ft.hog.blocksCount} blocks)`);
      drawKeyValueRow(doc, 'LBP Texture Summary', `Mean ${ft.lbp.mean} | Std ${ft.lbp.stdDev} | Entropy ${ft.lbp.entropy} bits | Uniform ${ft.lbp.uniformRatio}%`);
      drawKeyValueRow(doc, 'Gradient Orientation', `Dominant ${ft.gradient.dominantAngleDeg}° | H: ${ft.gradient.horizontalEnergyRatio}% | V: ${ft.gradient.verticalEnergyRatio}% | D: ${ft.gradient.diagonalEnergyRatio}%`);
      drawKeyValueRow(doc, 'Texture Statistics', `Mean I: ${ft.texture.meanIntensity} | Std: ${ft.texture.stdIntensity} | Local Var: ${ft.texture.localTextureVariation} | Contrast: ${ft.texture.contrast}`);
      drawKeyValueRow(doc, 'Surface Tone Ratios', `Dark Pixels: ${ft.texture.darkPixelRatio}% | Bright Pixels: ${ft.texture.brightPixelRatio}%`);
      doc.moveDown(0.4);
      drawImagePair(
        doc,
        { label: 'HOG Orientation Visualization', url: ft.hog.visualizationUrl },
        { label: 'LBP Texture Pattern Map', url: ft.lbp.visualizationUrl }
      );
      drawImagePair(
        doc,
        { label: 'Sobel Gradient Magnitude', url: ft.gradient.magnitudeUrl },
        { label: 'Gradient Direction Wheel', url: ft.gradient.directionUrl }
      );
    } else {
      doc.text('Not Performed — run Feature Extraction to generate HOG, LBP, gradient, and texture descriptors.');
    }

    // 5. Image Segmentation & Contours
    drawSectionHeading(doc, '5. Image Segmentation & Contour Analysis');
    if (session.segmentation) {
      const seg = session.segmentation;
      drawKeyValueRow(doc, 'Threshold Method', `${seg.params.method.toUpperCase()} (Computed T = ${seg.computedThreshold})`);
      drawKeyValueRow(doc, 'Foreground Coverage', `${seg.foregroundCoveragePct}%`);
      drawKeyValueRow(doc, 'Total Contours (filtered)', `${seg.totalContours} (min area ${seg.params.minContourArea} px)`);
      drawKeyValueRow(doc, 'Candidate Visual Anomalies', `${seg.candidateAnomalyCount} irregular regions`);
      doc.moveDown(0.4);
      drawImagePair(
        doc,
        { label: 'Segmentation Binary Mask', url: seg.maskUrl },
        { label: 'Contour Boundaries Overlay', url: seg.contourUrl }
      );
      drawImagePair(
        doc,
        { label: 'Original Reference', url: seg.originalUrl },
        { label: 'Highlighted Candidate Anomalies', url: seg.highlightUrl }
      );

      if (seg.regions.length > 0) {
        if (doc.y > 600) doc.addPage();
        doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0F172A').text('Top Detected Contour Regions (max 8):');
        doc.moveDown(0.25);
        for (const reg of seg.regions.slice(0, 8)) {
          doc
            .font('Helvetica')
            .fontSize(8.2)
            .fillColor(reg.isCandidateAnomaly ? '#9A3412' : '#334155')
            .text(
              `#${reg.id} | Area: ${reg.area} px (${reg.areaPct}%) | BBox: [${reg.bbox.x},${reg.bbox.y},${reg.bbox.w}x${reg.bbox.h}] | Circ: ${reg.circularity} | AR: ${reg.aspectRatio} | ${reg.isCandidateAnomaly ? 'CANDIDATE ANOMALY' : 'Regular'}`
            );
        }
      }
    } else {
      doc.text('Not Performed — run Image Segmentation to compute threshold masks, contours, and candidate anomaly regions.');
    }

    // 6. Infrastructure Classification
    drawSectionHeading(doc, '6. Infrastructure Category Classification');
    if (session.infrastructureClassification) {
      const ic = session.infrastructureClassification;
      drawKeyValueRow(doc, 'Predicted Category', ic.predictedCategory);
      drawKeyValueRow(doc, 'Expected Category', `${ic.expectedCategory} (${ic.matchesExpected ? 'Matches' : 'Differs'})`);
      drawKeyValueRow(doc, 'Prediction Certainty', ic.isUncertain ? 'Uncertain (Low Margin)' : 'Clear Baseline Separation');
      drawKeyValueRow(doc, 'Model / Baseline', ic.modelType);
      drawKeyValueRow(doc, 'Score Type', ic.scoreType);
      doc.moveDown(0.25);
      for (const s of ic.categoryScores) {
        doc.font('Helvetica').fontSize(8.5).fillColor('#334155').text(`- ${s.category}: ${s.score}% (${s.rationale})`);
      }
    } else {
      doc.text('Not Performed — run Infrastructure Classification to generate category prototype scores.');
    }

    // 7. Damage Analysis
    drawSectionHeading(doc, '7. Potential Damage Analysis & Manual Review');
    if (session.damageAnalysis) {
      const da = session.damageAnalysis;
      drawKeyValueRow(doc, 'Automated Screening Status', da.status);
      drawKeyValueRow(doc, 'Severity Label', da.severityLabel);
      drawKeyValueRow(doc, 'Classification Method', da.classificationMethod);
      drawKeyValueRow(doc, 'Candidate Regions / Coverage', `${da.candidateRegionCount} regions (${da.irregularAreaCoveragePct}% of image)`);
      drawKeyValueRow(doc, 'Manual Review Status', da.manualReview.status);
      if (da.manualReview.overrideDamageStatus) {
        drawKeyValueRow(doc, 'Human-Confirmed Finding', da.manualReview.overrideDamageStatus);
      }
      if (da.manualReview.reviewerNotes) {
        drawKeyValueRow(doc, 'Reviewer Notes', da.manualReview.reviewerNotes);
      }
      doc.moveDown(0.3);
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#0F172A').text('Extracted Visual Evidence:');
      for (const item of da.evidenceItems) {
        doc
          .font('Helvetica')
          .fontSize(8.3)
          .fillColor(item.indicatesAnomaly ? '#9A3412' : '#334155')
          .text(`- ${item.signal}: ${item.measuredValue} [${item.indicatesAnomaly ? 'Cue Flagged' : 'Within Range'}] — ${item.interpretation}`);
      }
      doc.moveDown(0.3);
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#0F172A').text('Manual Inspection Recommendation:');
      doc.font('Helvetica').fontSize(8.8).fillColor('#334155').text(da.manualInspectionRecommendation);
    } else {
      doc.text('Not Performed — run Damage Analysis to evaluate extracted visual evidence.');
    }

    // 8. Limitations & Disclaimer
    drawSectionHeading(doc, '8. Limitations & Academic Disclaimer');
    doc
      .font('Helvetica')
      .fontSize(8.6)
      .fillColor('#334155')
      .text(
        'This report separates deterministic computer vision measurements (filtering, Canny edges, Sobel gradients, HOG descriptors, LBP textures, thresholding, and contour extraction) from experimental classification baselines. Because no labelled multi-class urban damage dataset or validated deep-learning model was supplied, infrastructure category predictions and damage screening statuses represent experimental visual indications only. Shadows, wet surfaces, paint markings, vegetation, and joints can produce false-positive edges and contours. All findings require verification by a qualified civil inspector before maintenance decisions are made.'
      );

    doc.end();
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });

  const stat = fs.statSync(outputPath);
  return createReportRecord({
    id: reportId,
    sessionId: session.id,
    filename,
    fileSizeBytes: stat.size,
  });
}
