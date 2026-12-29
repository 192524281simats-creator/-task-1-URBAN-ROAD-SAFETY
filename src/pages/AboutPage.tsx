import React from 'react';

const SECTIONS: Array<{ title: string; body: string | string[] }> = [
  {
    title: '01. Introduction',
    body: 'UrbanInspect AI is an academic multi-level visual analysis platform built for inspecting photographs of urban infrastructure — including roads, bridges, buildings, footpaths, and public fixtures. It combines deterministic low-level image processing, local descriptor extraction, threshold-based segmentation, contour geometry analysis, transparent experimental screening baselines, SQLite history storage, and automated PDF report generation.',
  },
  {
    title: '02. Problem Statement',
    body: 'Manual visual inspection of civil infrastructure across large municipal networks is slow, subjective, and difficult to document consistently. Unassisted human screening can overlook early-stage surface cracks, spalling, or texture anomalies across hundreds of inspection photos, while opaque black-box classifiers risk overstating certainty when trained on limited or mismatched datasets.',
  },
  {
    title: '03. Project Objectives',
    body: 'To develop a multi-level visual analysis system that uses image-processing and computer vision techniques to analyse urban infrastructure images, extract visual features, segment potential irregular regions, classify infrastructure categories, and identify possible signs of damage for further inspection — while clearly separating measured visual evidence from experimental screening indications.',
  },
  {
    title: '04. Existing System',
    body: 'Traditional workflows rely on ad-hoc photo storage, manual spreadsheet logs, and subjective eye inspection without standardized edge/texture measurements or traceable preprocessing steps. Commercial black-box solutions often require proprietary hardware or large labelled datasets and rarely expose intermediate OpenCV visualizations for academic review.',
  },
  {
    title: '05. Proposed System',
    body: 'UrbanInspect AI implements a transparent 7-stage pipeline: (1) validated image upload, (2) low-level filtering, smoothing, sharpening, Canny edges, and Sobel gradients, (3) HOG, LBP, gradient, and texture feature extraction, (4) Binary, Adaptive, and Otsu segmentation with contour highlighting, (5) experimental infrastructure category estimation, (6) visual-evidence damage screening with manual inspector verification, and (7) SQLite persistence with downloadable PDF and CSV reports.',
  },
  {
    title: '06. Technologies Used',
    body: [
      'Frontend: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React, Recharts, Axios.',
      'Live Integrated Backend: Express.js (TypeScript), Sharp raw pixel buffers, custom CV kernels (Gaussian, Median, Bilateral, Sobel, 5-stage Canny, HOG, LBP, GLCM, Otsu/Adaptive thresholding, connected-component contours), SQLite (node:sqlite), and PDFKit.',
      'Included Standalone Academic Reference Backend (backend/): Python 3.11+, Flask, Flask-CORS, OpenCV (cv2), NumPy, Pillow, scikit-image, scikit-learn, SQLite3, and ReportLab.',
    ],
  },
  {
    title: '07. System Architecture',
    body: 'React SPA Dashboard → Centralized Axios API Service → REST Backend (/api/*) → Image Processing, Feature Extraction, Segmentation & Experimental Classifiers → Confined File Storage (uploads/, processed/, reports/) + Parameterized SQLite Database → PDF & CSV Report Generator.',
  },
  {
    title: '08. Module Description',
    body: [
      'Upload Module: Multi-file drag-and-drop JPG/JPEG/PNG validation, dimension extraction, secure UUID storage, replace/remove controls.',
      'Low-Level Vision Module: Gaussian, Median, and Bilateral filtering; box smoothing; Laplacian sharpening; adjustable Canny hysteresis edges; Sobel X, Y, and magnitude colormaps.',
      'Feature Extraction Module: 9-bin L2-normalized HOG descriptor visualization, 8-neighbor LBP texture map and histogram, Sobel orientation distribution, and GLCM-16 surface statistics.',
      'Segmentation & Contours Module: Binary, Adaptive local-mean, and Otsu automatic thresholding with morphological cleanup, connected-component boundary extraction, geometric metrics, and irregular candidate highlighting.',
      'Classification & Damage Analysis Modules: Clearly labeled experimental baselines paired with manual inspector review overrides saved directly in SQLite.',
      'Reports & History Modules: Multi-page PDF generation with embedded real output images, Not Performed markers for skipped stages, CSV summary exports, and searchable SQLite session management.',
    ],
  },
  {
    title: '09. Applications',
    body: [
      'Municipal road pavement and asphalt crack screening.',
      'Bridge deck, girder, and concrete surface documentation.',
      'Building facade spalling and weathering pre-screening.',
      'Footpath, curb, and public infrastructure condition auditing.',
      'Academic teaching and laboratory demonstration of multi-level computer vision pipelines.',
    ],
  },
  {
    title: '10. Advantages',
    body: [
      'Full mathematical transparency across every intermediate image output.',
      'Zero fabricated dashboard statistics, fake accuracy claims, or mock history.',
      'Human-in-the-loop verification records distinguish confirmed damage from false positives.',
      'Automated PDF evidence dossiers and CSV exports ready for academic submission.',
      'Includes both a live zero-setup integrated runtime and a standalone Python/Flask/OpenCV backend package.',
    ],
  },
  {
    title: '11. Limitations',
    body: [
      'No labelled multi-class urban infrastructure or damage dataset is bundled; category and damage modules operate strictly as experimental baselines.',
      'Shadows, painted lane markings, water stains, expansion joints, and vegetation can trigger edge and contour false positives.',
      'Single 2D photographs cannot detect subsurface delamination, internal rebar corrosion, or structural load capacity.',
      'Severity scoring remains marked Unassessed until a validated engineering rubric is supplied.',
    ],
  },
  {
    title: '12. Future Scope',
    body: [
      'Train and cross-validate CNN/ViT models (e.g., ResNet, EfficientNet, YOLOv8-Seg) on public datasets such as SDNET2018, Crack500, and RDD2022.',
      'Add crack width calibration using known pixel-to-millimeter reference markers or stereo photogrammetry.',
      'Integrate drone imagery geotagging and GIS corridor mapping for municipal maintenance scheduling.',
      'Define civil-engineering severity scoring rubrics validated against expert ground-truth inspections.',
    ],
  },
  {
    title: '13. Conclusion',
    body: 'UrbanInspect AI demonstrates how classical multi-level computer vision — filtering, edge and gradient operators, HOG/LBP texture descriptors, and threshold-based contour segmentation — can be structured into an honest, end-to-end engineering inspection workbench that supports reproducible analysis, transparent reporting, and informed human review.',
  },
];

export const AboutPage: React.FC = () => (
  <div className="space-y-6">
    <section className="glass-panel rounded-xl p-6">
      <h1 className="text-2xl font-bold text-white">About UrbanInspect AI</h1>
      <p className="mt-2 text-sm text-slate-300 max-w-3xl leading-relaxed">
        Academic Computer Vision project documentation for Task 2 — Multi-Level Visual Analysis System for Urban Infrastructure.
      </p>
    </section>

    <section className="glass-panel rounded-xl p-6">
      <h2 className="text-sm font-semibold text-cyan-300 mb-4">Urban Infrastructure Inspection Pipeline</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
        {[
          ['01', 'Upload Image', 'Road, bridge, building, public infra'],
          ['02', 'Low-Level Vision', 'Filtering, smoothing, sharpening, edges'],
          ['03', 'Feature Extraction', 'HOG, LBP, gradients & texture'],
          ['04', 'Segmentation', 'Thresholding, regions & contours'],
          ['05', 'Infra Classification', 'Experimental category baseline'],
          ['06', 'Damage Analysis', 'Evidence screening & human review'],
          ['07', 'Reports & History', 'SQLite records, PDF & CSV exports'],
        ].map(([num, title, desc]) => (
          <div key={num} className="glass-subtle rounded-lg p-3">
            <div className="font-mono text-[11px] text-cyan-300">{num}</div>
            <div className="mt-1 text-xs font-semibold text-slate-100">{title}</div>
            <div className="mt-1 text-[11px] text-slate-400 leading-snug">{desc}</div>
          </div>
        ))}
      </div>
    </section>

    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {SECTIONS.map((sec) => (
        <section key={sec.title} className="glass-panel rounded-xl p-5 space-y-2.5">
          <h2 className="text-base font-semibold text-white">{sec.title}</h2>
          {Array.isArray(sec.body) ? (
            <ul className="space-y-1.5 text-sm text-slate-300 leading-relaxed">
              {sec.body.map((line) => (
                <li key={line}>· {line}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-300 leading-relaxed">{sec.body}</p>
          )}
        </section>
      ))}
    </div>
  </div>
);
