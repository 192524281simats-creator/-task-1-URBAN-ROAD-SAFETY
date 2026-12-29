# UrbanInspect AI — Multi-Level Visual Analysis System for Urban Infrastructure

**Tagline:** Intelligent Multi-Level Visual Analysis for Urban Infrastructure

UrbanInspect AI inspects uploaded photographs of roads, bridges, buildings, footpaths, and public infrastructure to perform deterministic image processing, feature extraction, segmentation, contour analysis, experimental screening baselines, SQLite history storage, and PDF/CSV report generation.

## Architecture Overview

- **Live Integrated Full-Stack Runtime (runs immediately on port `3000`)**:
  - Frontend: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React, Recharts, Axios (`src/`).
  - Backend: Express + TypeScript (`server.ts`) implementing genuine pixel-level computer vision algorithms via `sharp` (`server/cvEngine.ts`), transparent experimental baselines (`server/classifiers.ts`), SQLite persistence via `node:sqlite` (`server/database.ts`), and multi-page PDF reports with embedded processed PNGs via `pdfkit` (`server/reportGenerator.ts`).
- **Standalone Academic Python Reference Backend (`backend/`)**:
  - Complete modular Python 3.11+ Flask + OpenCV + scikit-image + scikit-learn + SQLite3 + ReportLab implementation mirroring the same `/api/*` contract for local VS Code academic submission.

## Running Locally (Live Integrated Mode)

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Leave `VITE_API_BASE_URL` empty in `.env` so the frontend calls the same-origin `/api/*` routes.

## Running Locally with the Standalone Python Flask Backend (Windows VS Code)

1. Open terminal in `backend/`:
   ```powershell
   python -m venv .venv
   .venv\Scripts\activate
   pip install -r requirements.txt
   python app.py
   ```
   The Flask API starts on `http://localhost:8000`.

2. In the project root, set `VITE_API_BASE_URL=http://localhost:8000` in `.env` and start Vite:
   ```powershell
   npm install
   npx vite --port 3000
   ```

## Academic Honesty & Model Limitations

- **Zero fabricated data**: The dashboard starts at `0` for every metric and history is empty until real images are uploaded.
- **Deterministic CV modules** (filtering, smoothing, sharpening, Canny edges, Sobel gradients, HOG, LBP, GLCM texture, Otsu/Binary/Adaptive thresholding, contours) run genuinely on every uploaded image.
- **Classification & Damage Analysis**: No labelled urban infrastructure or damage dataset is supplied. Both modules run clearly labeled experimental baselines and support manual inspector verification overrides persisted in SQLite. Structural severity remains `Unassessed` until a validated engineering rubric is provided.
- To upgrade to trained ML/DL models, place a validated classifier trained on datasets such as **SDNET2018**, **Crack500**, or **RDD2022** inside `models/`.
