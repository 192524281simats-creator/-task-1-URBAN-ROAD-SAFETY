import path from 'node:path';
import sharp from 'sharp';
import { PROCESSED_DIR } from './database.ts';
import type {
  ContourRegion,
  FeatureExtractionResult,
  LowLevelParams,
  LowLevelResult,
  SegmentationParams,
  SegmentationResult,
} from '../src/types/inspection.ts';

interface WorkingImage {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  gray: Float32Array;
}

const MAX_DIM = 560;

async function loadWorkingImage(filePath: string): Promise<WorkingImage> {
  const { data, info } = await sharp(filePath)
    .rotate()
    .resize({ width: MAX_DIM, height: MAX_DIM, fit: 'inside', withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const width = info.width;
  const height = info.height;
  const rgba = new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);
  const gray = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const idx = i * 4;
    gray[i] = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
  }
  return { width, height, rgba: new Uint8ClampedArray(rgba), gray };
}

function clampByte(v: number): number {
  if (v <= 0) return 0;
  if (v >= 255) return 255;
  return Math.round(v);
}

async function saveGrayPng(gray: Float32Array | Uint8Array, width: number, height: number, filename: string): Promise<string> {
  const rgb = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const val = clampByte(gray[i]);
    const o = i * 3;
    rgb[o] = val;
    rgb[o + 1] = val;
    rgb[o + 2] = val;
  }
  const outPath = path.join(PROCESSED_DIR, filename);
  await sharp(rgb, { raw: { width, height, channels: 3 } }).png({ compressionLevel: 6 }).toFile(outPath);
  return `/api/media/processed/${encodeURIComponent(filename)}`;
}

async function saveRgbPng(rgb: Uint8Array | Buffer, width: number, height: number, filename: string): Promise<string> {
  const outPath = path.join(PROCESSED_DIR, filename);
  await sharp(Buffer.from(rgb.buffer, rgb.byteOffset, rgb.byteLength), {
    raw: { width, height, channels: 3 },
  })
    .png({ compressionLevel: 6 })
    .toFile(outPath);
  return `/api/media/processed/${encodeURIComponent(filename)}`;
}

async function saveRgbaAsPng(rgba: Uint8ClampedArray, width: number, height: number, filename: string): Promise<string> {
  const outPath = path.join(PROCESSED_DIR, filename);
  await sharp(Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength), {
    raw: { width, height, channels: 4 },
  })
    .png({ compressionLevel: 6 })
    .toFile(outPath);
  return `/api/media/processed/${encodeURIComponent(filename)}`;
}

function buildGaussianKernel1D(size: number, sigma: number): Float32Array {
  const k = Math.max(3, size % 2 === 1 ? size : size + 1);
  const half = Math.floor(k / 2);
  const s = Math.max(0.5, sigma);
  const kernel = new Float32Array(k);
  let sum = 0;
  for (let i = -half; i <= half; i++) {
    const v = Math.exp(-(i * i) / (2 * s * s));
    kernel[i + half] = v;
    sum += v;
  }
  for (let i = 0; i < k; i++) kernel[i] /= sum;
  return kernel;
}

function gaussianBlurGray(src: Float32Array, width: number, height: number, size: number, sigma: number): Float32Array {
  const kernel = buildGaussianKernel1D(size, sigma);
  const half = Math.floor(kernel.length / 2);
  const tmp = new Float32Array(width * height);
  const out = new Float32Array(width * height);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let acc = 0;
      for (let i = -half; i <= half; i++) {
        const xx = Math.min(width - 1, Math.max(0, x + i));
        acc += src[row + xx] * kernel[i + half];
      }
      tmp[row + x] = acc;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let acc = 0;
      for (let i = -half; i <= half; i++) {
        const yy = Math.min(height - 1, Math.max(0, y + i));
        acc += tmp[yy * width + x] * kernel[i + half];
      }
      out[y * width + x] = acc;
    }
  }
  return out;
}

function gaussianBlurColor(rgba: Uint8ClampedArray, width: number, height: number, size: number, sigma: number): Uint8Array {
  const kernel = buildGaussianKernel1D(size, sigma);
  const half = Math.floor(kernel.length / 2);
  const tmp = new Float32Array(width * height * 3);
  const out = new Uint8Array(width * height * 3);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0;
      for (let i = -half; i <= half; i++) {
        const xx = Math.min(width - 1, Math.max(0, x + i));
        const idx = (y * width + xx) * 4;
        const w = kernel[i + half];
        r += rgba[idx] * w;
        g += rgba[idx + 1] * w;
        b += rgba[idx + 2] * w;
      }
      const o = (y * width + x) * 3;
      tmp[o] = r; tmp[o + 1] = g; tmp[o + 2] = b;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0;
      for (let i = -half; i <= half; i++) {
        const yy = Math.min(height - 1, Math.max(0, y + i));
        const idx = (yy * width + x) * 3;
        const w = kernel[i + half];
        r += tmp[idx] * w;
        g += tmp[idx + 1] * w;
        b += tmp[idx + 2] * w;
      }
      const o = (y * width + x) * 3;
      out[o] = clampByte(r); out[o + 1] = clampByte(g); out[o + 2] = clampByte(b);
    }
  }
  return out;
}

function boxSmoothColor(rgba: Uint8ClampedArray, width: number, height: number, size: number): Uint8Array {
  const half = Math.max(1, Math.floor(size / 2));
  const tmp = new Float32Array(width * height * 3);
  const out = new Uint8Array(width * height * 3);
  const count = half * 2 + 1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0;
      for (let i = -half; i <= half; i++) {
        const xx = Math.min(width - 1, Math.max(0, x + i));
        const idx = (y * width + xx) * 4;
        r += rgba[idx]; g += rgba[idx + 1]; b += rgba[idx + 2];
      }
      const o = (y * width + x) * 3;
      tmp[o] = r / count; tmp[o + 1] = g / count; tmp[o + 2] = b / count;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0;
      for (let i = -half; i <= half; i++) {
        const yy = Math.min(height - 1, Math.max(0, y + i));
        const idx = (yy * width + x) * 3;
        r += tmp[idx]; g += tmp[idx + 1]; b += tmp[idx + 2];
      }
      const o = (y * width + x) * 3;
      out[o] = clampByte(r / count); out[o + 1] = clampByte(g / count); out[o + 2] = clampByte(b / count);
    }
  }
  return out;
}

function medianFilterColor(rgba: Uint8ClampedArray, width: number, height: number, kernelSize: number): Uint8Array {
  const radius = kernelSize >= 5 ? 2 : 1;
  const winLen = (radius * 2 + 1) ** 2;
  const mid = winLen >> 1;
  const rs = new Uint8Array(winLen);
  const gs = new Uint8Array(winLen);
  const bs = new Uint8Array(winLen);
  const out = new Uint8Array(width * height * 3);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let k = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        const yy = Math.min(height - 1, Math.max(0, y + dy));
        for (let dx = -radius; dx <= radius; dx++) {
          const xx = Math.min(width - 1, Math.max(0, x + dx));
          const idx = (yy * width + xx) * 4;
          rs[k] = rgba[idx]; gs[k] = rgba[idx + 1]; bs[k] = rgba[idx + 2];
          k++;
        }
      }
      rs.sort(); gs.sort(); bs.sort();
      const o = (y * width + x) * 3;
      out[o] = rs[mid]; out[o + 1] = gs[mid]; out[o + 2] = bs[mid];
    }
  }
  return out;
}

function bilateralFilterColor(rgba: Uint8ClampedArray, width: number, height: number, sigmaSpatial: number, sigmaRange: number): Uint8Array {
  const radius = 2;
  const out = new Uint8Array(width * height * 3);
  const inv2s = 1 / (2 * Math.max(1, sigmaSpatial) ** 2);
  const inv2r = 1 / (2 * Math.max(8, sigmaRange) ** 2);

  // Precompute spatial weights
  const sw: number[] = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      sw.push(Math.exp(-(dx * dx + dy * dy) * inv2s));
    }
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cIdx = (y * width + x) * 4;
      const cr = rgba[cIdx], cg = rgba[cIdx + 1], cb = rgba[cIdx + 2];
      let sr = 0, sg = 0, sb = 0, wSum = 0, ki = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        const yy = Math.min(height - 1, Math.max(0, y + dy));
        for (let dx = -radius; dx <= radius; dx++) {
          const xx = Math.min(width - 1, Math.max(0, x + dx));
          const nIdx = (yy * width + xx) * 4;
          const dr = rgba[nIdx] - cr;
          const dg = rgba[nIdx + 1] - cg;
          const db = rgba[nIdx + 2] - cb;
          const w = sw[ki++] * Math.exp(-(dr * dr + dg * dg + db * db) * inv2r);
          sr += rgba[nIdx] * w; sg += rgba[nIdx + 1] * w; sb += rgba[nIdx + 2] * w;
          wSum += w;
        }
      }
      const o = (y * width + x) * 3;
      out[o] = clampByte(sr / wSum); out[o + 1] = clampByte(sg / wSum); out[o + 2] = clampByte(sb / wSum);
    }
  }
  return out;
}

function sharpenColor(rgba: Uint8ClampedArray, width: number, height: number, strength: number): Uint8Array {
  const k = Math.max(0.2, Math.min(2.5, strength));
  const out = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ym = Math.max(0, y - 1);
      const yp = Math.min(height - 1, y + 1);
      const xm = Math.max(0, x - 1);
      const xp = Math.min(width - 1, x + 1);
      const c = (y * width + x) * 4;
      const t = (ym * width + x) * 4;
      const b = (yp * width + x) * 4;
      const l = (y * width + xm) * 4;
      const r = (y * width + xp) * 4;
      const o = (y * width + x) * 3;
      for (let ch = 0; ch < 3; ch++) {
        const val = rgba[c + ch] * (1 + 4 * k) - k * (rgba[t + ch] + rgba[b + ch] + rgba[l + ch] + rgba[r + ch]);
        out[o + ch] = clampByte(val);
      }
    }
  }
  return out;
}

function computeSobel(gray: Float32Array, width: number, height: number) {
  const gx = new Float32Array(width * height);
  const gy = new Float32Array(width * height);
  const mag = new Float32Array(width * height);
  const angle = new Float32Array(width * height);

  let maxMag = 0;
  let sumMag = 0;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const tl = gray[(y - 1) * width + (x - 1)];
      const tc = gray[(y - 1) * width + x];
      const tr = gray[(y - 1) * width + (x + 1)];
      const ml = gray[y * width + (x - 1)];
      const mr = gray[y * width + (x + 1)];
      const bl = gray[(y + 1) * width + (x - 1)];
      const bc = gray[(y + 1) * width + x];
      const br = gray[(y + 1) * width + (x + 1)];

      const sx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const sy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const m = Math.hypot(sx, sy);

      const i = y * width + x;
      gx[i] = sx;
      gy[i] = sy;
      mag[i] = m;
      angle[i] = Math.atan2(sy, sx);
      if (m > maxMag) maxMag = m;
      sumMag += m;
    }
  }

  return { gx, gy, mag, angle, maxMag, meanMag: sumMag / Math.max(1, (width - 2) * (height - 2)) };
}

function computeLaplacianVariance(gray: Float32Array, width: number, height: number): number {
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const c = gray[y * width + x];
      const lap = gray[(y - 1) * width + x] + gray[(y + 1) * width + x] + gray[y * width + x - 1] + gray[y * width + x + 1] - 4 * c;
      sum += lap;
      sumSq += lap * lap;
      n++;
    }
  }
  const mean = sum / Math.max(1, n);
  return Math.max(0, sumSq / Math.max(1, n) - mean * mean);
}

function computeCanny(gray: Float32Array, width: number, height: number, lowThresh: number, highThresh: number): { edges: Uint8Array; count: number } {
  const blurred = gaussianBlurGray(gray, width, height, 5, 1.2);
  const { mag, angle } = computeSobel(blurred, width, height);
  const nms = new Float32Array(width * height);

  // Non-maximum suppression
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      let deg = (angle[i] * 180) / Math.PI;
      if (deg < 0) deg += 180;
      const m = mag[i];
      let q = 0, r = 0;

      if ((deg >= 0 && deg < 22.5) || (deg >= 157.5 && deg <= 180)) {
        q = mag[i + 1];
        r = mag[i - 1];
      } else if (deg >= 22.5 && deg < 67.5) {
        q = mag[(y + 1) * width + (x - 1)];
        r = mag[(y - 1) * width + (x + 1)];
      } else if (deg >= 67.5 && deg < 112.5) {
        q = mag[(y + 1) * width + x];
        r = mag[(y - 1) * width + x];
      } else {
        q = mag[(y - 1) * width + (x - 1)];
        r = mag[(y + 1) * width + (x + 1)];
      }

      if (m >= q && m >= r) nms[i] = m;
    }
  }

  // Double threshold + hysteresis
  const state = new Uint8Array(width * height); // 0=none, 1=weak, 2=strong
  const stack: number[] = [];
  const lo = Math.max(5, Math.min(lowThresh, highThresh - 5));
  const hi = Math.max(lo + 5, highThresh);

  for (let i = 0; i < width * height; i++) {
    if (nms[i] >= hi) {
      state[i] = 2;
      stack.push(i);
    } else if (nms[i] >= lo) {
      state[i] = 1;
    }
  }

  while (stack.length > 0) {
    const idx = stack.pop()!;
    const x = idx % width;
    const y = (idx - x) / width;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= height) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= width) continue;
        const nIdx = yy * width + xx;
        if (state[nIdx] === 1) {
          state[nIdx] = 2;
          stack.push(nIdx);
        }
      }
    }
  }

  const edges = new Uint8Array(width * height);
  let count = 0;
  for (let i = 0; i < width * height; i++) {
    if (state[i] === 2) {
      edges[i] = 255;
      count++;
    }
  }
  return { edges, count };
}

function renderGradientColormap(mag: Float32Array, maxMag: number, width: number, height: number): Uint8Array {
  const rgb = new Uint8Array(width * height * 3);
  const scale = maxMag > 1 ? 255 / (maxMag * 0.72) : 1;
  for (let i = 0; i < width * height; i++) {
    const norm = Math.min(1, (mag[i] * scale) / 255);
    const o = i * 3;
    // Deep navy -> electric blue -> cyan -> white
    if (norm < 0.35) {
      const t = norm / 0.35;
      rgb[o] = clampByte(8 + t * 14);
      rgb[o + 1] = clampByte(18 + t * 72);
      rgb[o + 2] = clampByte(42 + t * 128);
    } else if (norm < 0.72) {
      const t = (norm - 0.35) / 0.37;
      rgb[o] = clampByte(22 + t * 34);
      rgb[o + 1] = clampByte(90 + t * 135);
      rgb[o + 2] = clampByte(170 + t * 78);
    } else {
      const t = (norm - 0.72) / 0.28;
      rgb[o] = clampByte(56 + t * 199);
      rgb[o + 1] = clampByte(225 + t * 30);
      rgb[o + 2] = clampByte(248 + t * 7);
    }
  }
  return rgb;
}

function renderDirectionColormap(angle: Float32Array, mag: Float32Array, maxMag: number, width: number, height: number): Uint8Array {
  const rgb = new Uint8Array(width * height * 3);
  const normScale = maxMag > 1 ? 1 / (maxMag * 0.45) : 1;
  for (let i = 0; i < width * height; i++) {
    const v = Math.min(1, mag[i] * normScale);
    let h = ((angle[i] + Math.PI) / (2 * Math.PI)) * 6;
    const sector = Math.floor(h) % 6;
    const f = h - Math.floor(h);
    const p = 0;
    const q = 1 - f;
    const t = f;
    let r = 0, g = 0, b = 0;
    switch (sector) {
      case 0: r = 1; g = t; b = p; break;
      case 1: r = q; g = 1; b = p; break;
      case 2: r = p; g = 1; b = t; break;
      case 3: r = p; g = q; b = 1; break;
      case 4: r = t; g = p; b = 1; break;
      default: r = 1; g = p; b = q; break;
    }
    const o = i * 3;
    rgb[o] = clampByte(r * v * 255);
    rgb[o + 1] = clampByte(g * v * 255);
    rgb[o + 2] = clampByte(b * v * 255);
  }
  return rgb;
}

function drawLineRgb(rgb: Uint8Array, width: number, height: number, x0: number, y0: number, x1: number, y1: number, r: number, g: number, b: number) {
  let ix0 = Math.round(x0), iy0 = Math.round(y0);
  const ix1 = Math.round(x1), iy1 = Math.round(y1);
  const dx = Math.abs(ix1 - ix0);
  const dy = -Math.abs(iy1 - iy0);
  const sx = ix0 < ix1 ? 1 : -1;
  const sy = iy0 < iy1 ? 1 : -1;
  let err = dx + dy;

  for (let steps = 0; steps < 64; steps++) {
    if (ix0 >= 0 && ix0 < width && iy0 >= 0 && iy0 < height) {
      const o = (iy0 * width + ix0) * 3;
      rgb[o] = Math.max(rgb[o], r);
      rgb[o + 1] = Math.max(rgb[o + 1], g);
      rgb[o + 2] = Math.max(rgb[o + 2], b);
    }
    if (ix0 === ix1 && iy0 === iy1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; ix0 += sx; }
    if (e2 <= dx) { err += dx; iy0 += sy; }
  }
}

function drawRectRgb(rgb: Uint8Array, width: number, height: number, x: number, y: number, w: number, h: number, r: number, g: number, b: number) {
  drawLineRgbFast(rgb, width, height, x, y, x + w, y, r, g, b);
  drawLineRgbFast(rgb, width, height, x, y + h, x + w, y + h, r, g, b);
  drawLineRgbFast(rgb, width, height, x, y, x, y + h, r, g, b);
  drawLineRgbFast(rgb, width, height, x + w, y, x + w, y + h, r, g, b);
}

function drawLineRgbFast(rgb: Uint8Array, width: number, height: number, x0: number, y0: number, x1: number, y1: number, r: number, g: number, b: number) {
  const minX = Math.max(0, Math.min(x0, x1));
  const maxX = Math.min(width - 1, Math.max(x0, x1));
  const minY = Math.max(0, Math.min(y0, y1));
  const maxY = Math.min(height - 1, Math.max(y0, y1));
  if (minY === maxY) {
    for (let x = minX; x <= maxX; x++) {
      const o = (minY * width + x) * 3;
      rgb[o] = r; rgb[o + 1] = g; rgb[o + 2] = b;
    }
  } else {
    for (let y = minY; y <= maxY; y++) {
      const o = (y * width + minX) * 3;
      rgb[o] = r; rgb[o + 1] = g; rgb[o + 2] = b;
    }
  }
}

export async function runLowLevelVision(
  sessionId: string,
  filePath: string,
  inputParams?: Partial<LowLevelParams>
): Promise<LowLevelResult> {
  const params: LowLevelParams = {
    filterType: inputParams?.filterType === 'median' || inputParams?.filterType === 'bilateral' ? inputParams.filterType : 'gaussian',
    kernelSize: inputParams?.kernelSize === 5 || inputParams?.kernelSize === 7 ? inputParams.kernelSize : 3,
    sigma: Number.isFinite(Number(inputParams?.sigma)) ? Math.max(0.6, Math.min(3.5, Number(inputParams?.sigma))) : 1.4,
    sharpenStrength: Number.isFinite(Number(inputParams?.sharpenStrength)) ? Math.max(0.2, Math.min(2.2, Number(inputParams?.sharpenStrength))) : 0.85,
    cannyLow: Number.isFinite(Number(inputParams?.cannyLow)) ? Math.max(10, Math.min(220, Math.round(Number(inputParams?.cannyLow)))) : 55,
    cannyHigh: Number.isFinite(Number(inputParams?.cannyHigh)) ? Math.max(30, Math.min(350, Math.round(Number(inputParams?.cannyHigh)))) : 140,
  };
  if (params.cannyHigh <= params.cannyLow + 10) {
    params.cannyHigh = Math.min(350, params.cannyLow + 40);
  }

  const img = await loadWorkingImage(filePath);
  const { width, height, rgba, gray } = img;

  const originalUrl = await saveRgbaAsPng(rgba, width, height, `${sessionId}_ll_orig.png`);

  // Selected filter
  let filteredRgb: Uint8Array;
  if (params.filterType === 'median') {
    filteredRgb = medianFilterColor(rgba, width, height, params.kernelSize);
  } else if (params.filterType === 'bilateral') {
    filteredRgb = bilateralFilterColor(rgba, width, height, params.sigma * 1.4, 34);
  } else {
    filteredRgb = gaussianBlurColor(rgba, width, height, params.kernelSize, params.sigma);
  }
  const filteredUrl = await saveRgbPng(filteredRgb, width, height, `${sessionId}_ll_filtered.png`);

  // Explicit smoothing output (box smoothing)
  const smoothedRgb = boxSmoothColor(rgba, width, height, Math.max(3, params.kernelSize));
  const smoothedUrl = await saveRgbPng(smoothedRgb, width, height, `${sessionId}_ll_smoothed.png`);

  // Sharpening via Laplacian convolution kernel
  const sharpenedRgb = sharpenColor(rgba, width, height, params.sharpenStrength);
  const sharpenedUrl = await saveRgbPng(sharpenedRgb, width, height, `${sessionId}_ll_sharpened.png`);

  // Compute filtered grayscale for noise-reduction measurement
  const filteredGray = new Float32Array(width * height);
  let mse = 0;
  for (let i = 0; i < width * height; i++) {
    const o = i * 3;
    filteredGray[i] = 0.299 * filteredRgb[o] + 0.587 * filteredRgb[o + 1] + 0.114 * filteredRgb[o + 2];
    const diff = gray[i] - filteredGray[i];
    mse += diff * diff;
  }
  mse /= Math.max(1, width * height);
  const psnr = mse > 0.0001 ? 10 * Math.log10((255 * 255) / mse) : 99;

  const origLapVar = computeLaplacianVariance(gray, width, height);
  const filtLapVar = computeLaplacianVariance(filteredGray, width, height);
  const noiseReductionRatio = origLapVar > 0 ? Math.max(0, Math.min(100, ((origLapVar - filtLapVar) / origLapVar) * 100)) : 0;

  // Canny edge detection
  const canny = computeCanny(gray, width, height, params.cannyLow, params.cannyHigh);
  const cannyUrl = await saveGrayPng(canny.edges, width, height, `${sessionId}_ll_canny.png`);

  // Sobel gradient analysis
  const sobel = computeSobel(gaussianBlurGray(gray, width, height, 3, 0.9), width, height);
  const sobelXDisplay = new Float32Array(width * height);
  const sobelYDisplay = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    sobelXDisplay[i] = Math.min(255, Math.abs(sobel.gx[i]) * 0.7);
    sobelYDisplay[i] = Math.min(255, Math.abs(sobel.gy[i]) * 0.7);
  }
  const sobelXUrl = await saveGrayPng(sobelXDisplay, width, height, `${sessionId}_ll_sobelx.png`);
  const sobelYUrl = await saveGrayPng(sobelYDisplay, width, height, `${sessionId}_ll_sobely.png`);
  const gradMapRgb = renderGradientColormap(sobel.mag, sobel.maxMag, width, height);
  const gradientMagnitudeUrl = await saveRgbPng(gradMapRgb, width, height, `${sessionId}_ll_gradmag.png`);

  const edgeDensityPct = (canny.count / Math.max(1, width * height)) * 100;

  const observations: string[] = [
    `${params.filterType.charAt(0).toUpperCase() + params.filterType.slice(1)} filtering (kernel ${params.kernelSize}x${params.kernelSize}) reduced high-frequency Laplacian energy by ${noiseReductionRatio.toFixed(1)}%.`,
    `Canny edge detection (thresholds ${params.cannyLow}/${params.cannyHigh}) detected ${canny.count.toLocaleString()} edge pixels (${edgeDensityPct.toFixed(2)}% of frame).`,
    `Sobel gradient analysis shows mean magnitude ${sobel.meanMag.toFixed(1)} and peak ${sobel.maxMag.toFixed(1)}.`,
    'Note: Detected edges capture both normal structural boundaries (seams, curbs, windows) and potential surface discontinuities; edges alone do not confirm damage.',
  ];

  return {
    params,
    originalUrl,
    filteredUrl,
    smoothedUrl,
    sharpenedUrl,
    cannyUrl,
    sobelXUrl,
    sobelYUrl,
    gradientMagnitudeUrl,
    metrics: {
      workingWidth: width,
      workingHeight: height,
      originalPsnrEstimate: Number(psnr.toFixed(2)),
      noiseReductionRatio: Number(noiseReductionRatio.toFixed(1)),
      cannyEdgePixels: canny.count,
      cannyEdgeDensityPct: Number(edgeDensityPct.toFixed(2)),
      meanGradientMagnitude: Number(sobel.meanMag.toFixed(2)),
      maxGradientMagnitude: Number(sobel.maxMag.toFixed(2)),
      sharpnessLaplacianVariance: Number(origLapVar.toFixed(1)),
    },
    observations,
    completedAt: new Date().toISOString(),
  };
}

export async function runFeatureExtraction(sessionId: string, filePath: string): Promise<FeatureExtractionResult> {
  const img = await loadWorkingImage(filePath);
  const { width, height, rgba, gray } = img;

  // 1. Gradients
  const smooth = gaussianBlurGray(gray, width, height, 3, 0.8);
  const sobel = computeSobel(smooth, width, height);

  let magSum = 0;
  let magSq = 0;
  let horizEnergy = 0;
  let vertEnergy = 0;
  let diagEnergy = 0;
  let strongEdgeCount = 0;
  const globalBins = new Float32Array(9);

  for (let i = 0; i < width * height; i++) {
    const m = sobel.mag[i];
    magSum += m;
    magSq += m * m;
    if (m > 75) strongEdgeCount++;

    let deg = (sobel.angle[i] * 180) / Math.PI;
    if (deg < 0) deg += 180; // unsigned 0..180
    const binIdx = Math.min(8, Math.floor(deg / 20));
    globalBins[binIdx] += m;

    if (deg < 25 || deg > 155) vertEnergy += m; // horizontal gradient = vertical edge
    else if (deg >= 65 && deg <= 115) horizEnergy += m; // vertical gradient = horizontal edge
    else diagEnergy += m;
  }

  const nPix = Math.max(1, width * height);
  const meanMag = magSum / nPix;
  const stdMag = Math.sqrt(Math.max(0, magSq / nPix - meanMag * meanMag));
  const totalOrient = Math.max(1e-5, horizEnergy + vertEnergy + diagEnergy);

  let domBin = 0;
  for (let b = 1; b < 9; b++) {
    if (globalBins[b] > globalBins[domBin]) domBin = b;
  }

  // 2. HOG (8x8 or 12x12 cells, 9 unsigned bins, 2x2 block L2 normalization)
  const cellSize = width >= 400 || height >= 400 ? 12 : 8;
  const cellsX = Math.max(2, Math.floor(width / cellSize));
  const cellsY = Math.max(2, Math.floor(height / cellSize));
  const numBins = 9;
  const cellHists = new Float32Array(cellsX * cellsY * numBins);

  for (let cy = 0; cy < cellsY; cy++) {
    for (let cx = 0; cx < cellsX; cx++) {
      const base = (cy * cellsX + cx) * numBins;
      for (let py = 0; py < cellSize; py++) {
        const y = cy * cellSize + py;
        for (let px = 0; px < cellSize; px++) {
          const x = cx * cellSize + px;
          const idx = y * width + x;
          const m = sobel.mag[idx];
          let deg = (sobel.angle[idx] * 180) / Math.PI;
          if (deg < 0) deg += 180;
          const binPos = (deg / 180) * numBins;
          const b0 = Math.floor(binPos) % numBins;
          const b1 = (b0 + 1) % numBins;
          const frac = binPos - Math.floor(binPos);
          cellHists[base + b0] += m * (1 - frac);
          cellHists[base + b1] += m * frac;
        }
      }
    }
  }

  // Block L2-Hys normalization (2x2 cells)
  const blocksX = Math.max(1, cellsX - 1);
  const blocksY = Math.max(1, cellsY - 1);
  const hogVector: number[] = [];
  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      const block: number[] = [];
      let normSq = 1e-6;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const base = ((by + dy) * cellsX + (bx + dx)) * numBins;
          for (let b = 0; b < numBins; b++) {
            const v = cellHists[base + b];
            block.push(v);
            normSq += v * v;
          }
        }
      }
      const norm = Math.sqrt(normSq);
      let clippedSq = 1e-6;
      for (let i = 0; i < block.length; i++) {
        block[i] = Math.min(0.2, block[i] / norm);
        clippedSq += block[i] * block[i];
      }
      const norm2 = Math.sqrt(clippedSq);
      for (let i = 0; i < block.length; i++) {
        hogVector.push(block[i] / norm2);
      }
    }
  }

  // Render HOG visualization PNG
  const hogCanvas = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const dim = clampByte(gray[i] * 0.16);
    const o = i * 3;
    hogCanvas[o] = Math.max(6, Math.round(dim * 0.6));
    hogCanvas[o + 1] = Math.max(12, Math.round(dim * 0.85));
    hogCanvas[o + 2] = Math.max(22, dim + 8);
  }
  let maxCellVal = 1;
  for (let i = 0; i < cellHists.length; i++) if (cellHists[i] > maxCellVal) maxCellVal = cellHists[i];

  const halfCell = cellSize * 0.46;
  for (let cy = 0; cy < cellsY; cy++) {
    for (let cx = 0; cx < cellsX; cx++) {
      const centerX = cx * cellSize + cellSize / 2;
      const centerY = cy * cellSize + cellSize / 2;
      const base = (cy * cellsX + cx) * numBins;
      for (let b = 0; b < numBins; b++) {
        const strength = cellHists[base + b] / maxCellVal;
        if (strength < 0.08) continue;
        // Draw line perpendicular to gradient (along the edge direction)
        const theta = ((b + 0.5) * Math.PI) / numBins + Math.PI / 2;
        const len = halfCell * (0.4 + 0.6 * strength);
        const dx = Math.cos(theta) * len;
        const dy = Math.sin(theta) * len;
        const r = clampByte(strength * 90);
        const g = clampByte(strength * 235);
        const bl = clampByte(strength * 255);
        drawLineRgb(hogCanvas, width, height, centerX - dx, centerY - dy, centerX + dx, centerY + dy, r, g, bl);
      }
    }
  }
  const hogVisUrl = await saveRgbPng(hogCanvas, width, height, `${sessionId}_feat_hog.png`);

  // 3. LBP (Local Binary Pattern, 8 neighbors)
  const lbpImage = new Uint8Array(width * height);
  const lbpHist256 = new Float32Array(256);
  const offsets = [
    [-1, -1], [0, -1], [1, -1], [1, 0],
    [1, 1], [0, 1], [-1, 1], [-1, 0],
  ];
  let uniformCount = 0;
  let lbpTotal = 0;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const c = gray[y * width + x];
      let code = 0;
      for (let k = 0; k < 8; k++) {
        const nVal = gray[(y + offsets[k][1]) * width + (x + offsets[k][0])];
        if (nVal >= c) code |= 1 << (7 - k);
      }
      lbpImage[y * width + x] = code;
      lbpHist256[code]++;
      lbpTotal++;

      // Count bitwise circular transitions for uniformity check
      let transitions = 0;
      for (let k = 0; k < 8; k++) {
        const b1 = (code >> k) & 1;
        const b2 = (code >> ((k + 1) % 8)) & 1;
        if (b1 !== b2) transitions++;
      }
      if (transitions <= 2) uniformCount++;
    }
  }

  let lbpMean = 0;
  let lbpEnergy = 0;
  let lbpEntropy = 0;
  for (let v = 0; v < 256; v++) {
    const p = lbpHist256[v] / Math.max(1, lbpTotal);
    lbpMean += v * p;
    lbpEnergy += p * p;
    if (p > 0) lbpEntropy -= p * Math.log2(p);
  }
  let lbpVar = 0;
  for (let v = 0; v < 256; v++) {
    const p = lbpHist256[v] / Math.max(1, lbpTotal);
    lbpVar += p * (v - lbpMean) ** 2;
  }

  const lbpBuckets: Array<{ bucket: string; count: number; ratio: number }> = [];
  for (let g = 0; g < 16; g++) {
    let sum = 0;
    for (let i = g * 16; i < (g + 1) * 16; i++) sum += lbpHist256[i];
    lbpBuckets.push({
      bucket: `${g * 16}-${(g + 1) * 16 - 1}`,
      count: Math.round(sum),
      ratio: Number(((sum / Math.max(1, lbpTotal)) * 100).toFixed(2)),
    });
  }
  const lbpVisUrl = await saveGrayPng(lbpImage, width, height, `${sessionId}_feat_lbp.png`);

  // Gradient maps
  const magVisUrl = await saveRgbPng(renderGradientColormap(sobel.mag, sobel.maxMag, width, height), width, height, `${sessionId}_feat_gradmag.png`);
  const dirVisUrl = await saveRgbPng(renderDirectionColormap(sobel.angle, sobel.mag, sobel.maxMag, width, height), width, height, `${sessionId}_feat_graddir.png`);

  // 4. Texture & Color cues
  const intensityHist = new Float32Array(256);
  let sumI = 0, darkCnt = 0, brightCnt = 0;
  let sumR = 0, sumG = 0, sumB = 0, satSum = 0, neutralCnt = 0, skyBlueTopCnt = 0, topTotal = 0;
  const topCutoff = Math.floor(height * 0.3);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const gVal = gray[i];
      sumI += gVal;
      intensityHist[clampByte(gVal)]++;
      if (gVal < 60) darkCnt++;
      if (gVal > 200) brightCnt++;

      const idx = i * 4;
      const r = rgba[idx], g = rgba[idx + 1], b = rgba[idx + 2];
      sumR += r; sumG += g; sumB += b;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
      satSum += sat;
      if (sat < 0.18) neutralCnt++;
      if (y < topCutoff) {
        topTotal++;
        if (b > r + 12 && b > 110) skyBlueTopCnt++;
      }
    }
  }

  const meanI = sumI / nPix;
  let varI = 0;
  let grayEntropy = 0;
  for (let i = 0; i < nPix; i++) {
    const d = gray[i] - meanI;
    varI += d * d;
  }
  varI /= nPix;
  const stdI = Math.sqrt(varI);

  for (let v = 0; v < 256; v++) {
    const p = intensityHist[v] / nPix;
    if (p > 0) grayEntropy -= p * Math.log2(p);
  }

  // Simplified horizontal GLCM (16 gray levels) for contrast, homogeneity, energy
  const levels = 16;
  const glcm = new Float32Array(levels * levels);
  let pairs = 0;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width - 1; x += 2) {
      const a = Math.min(levels - 1, Math.floor(gray[y * width + x] / 16));
      const b = Math.min(levels - 1, Math.floor(gray[y * width + x + 1] / 16));
      glcm[a * levels + b]++;
      pairs++;
    }
  }
  let glcmContrast = 0, glcmHomogeneity = 0, glcmEnergy = 0;
  for (let a = 0; a < levels; a++) {
    for (let b = 0; b < levels; b++) {
      const p = glcm[a * levels + b] / Math.max(1, pairs);
      const diff = a - b;
      glcmContrast += diff * diff * p;
      glcmHomogeneity += p / (1 + Math.abs(diff));
      glcmEnergy += p * p;
    }
  }

  // Local texture variation (mean 3x3 std deviation sampled every 2 pixels)
  let localStdSum = 0, localSamples = 0;
  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 1; x < width - 1; x += 2) {
      let m = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          m += gray[(y + dy) * width + (x + dx)];
        }
      }
      m /= 9;
      let lv = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const d = gray[(y + dy) * width + (x + dx)] - m;
          lv += d * d;
        }
      }
      localStdSum += Math.sqrt(lv / 9);
      localSamples++;
    }
  }
  const localTextureVariation = localStdSum / Math.max(1, localSamples);

  const globalBinSum = Array.from(globalBins).reduce((a, b) => a + b, 0) || 1;
  const orientationBins = Array.from(globalBins).map((val, idx) => ({
    angle: `${idx * 20}–${(idx + 1) * 20}°`,
    value: Number(((val / globalBinSum) * 100).toFixed(2)),
  }));

  const observations: string[] = [
    `HOG extracted ${hogVector.length.toLocaleString()} normalized descriptors across ${cellsX}×${cellsY} cells (${blocksX * blocksY} overlapping 2×2 blocks).`,
    `LBP texture encoding achieved entropy ${lbpEntropy.toFixed(2)} bits with ${((uniformCount / Math.max(1, lbpTotal)) * 100).toFixed(1)}% uniform micro-patterns.`,
    `Dominant edge orientation lies in ${orientationBins[domBin].angle}; horizontal edge share is ${((horizEnergy / totalOrient) * 100).toFixed(1)}% and vertical share is ${((vertEnergy / totalOrient) * 100).toFixed(1)}%.`,
    `Surface texture contrast (GLCM-16) is ${glcmContrast.toFixed(2)} with homogeneity ${glcmHomogeneity.toFixed(3)} and local std variation ${localTextureVariation.toFixed(2)}.`,
  ];

  return {
    hog: {
      visualizationUrl: hogVisUrl,
      featureVectorLength: hogVector.length,
      cellsX,
      cellsY,
      blocksCount: blocksX * blocksY,
      binsPerCell: numBins,
      sampleVector: hogVector.slice(0, 24).map((v) => Number(v.toFixed(4))),
      orientationBins,
    },
    lbp: {
      visualizationUrl: lbpVisUrl,
      histogram: lbpBuckets,
      mean: Number(lbpMean.toFixed(2)),
      stdDev: Number(Math.sqrt(Math.max(0, lbpVar)).toFixed(2)),
      entropy: Number(lbpEntropy.toFixed(3)),
      energy: Number(lbpEnergy.toFixed(4)),
      uniformRatio: Number(((uniformCount / Math.max(1, lbpTotal)) * 100).toFixed(2)),
    },
    gradient: {
      magnitudeUrl: magVisUrl,
      directionUrl: dirVisUrl,
      meanMagnitude: Number(meanMag.toFixed(2)),
      stdMagnitude: Number(stdMag.toFixed(2)),
      maxMagnitude: Number(sobel.maxMag.toFixed(2)),
      dominantAngleDeg: domBin * 20 + 10,
      horizontalEnergyRatio: Number(((horizEnergy / totalOrient) * 100).toFixed(2)),
      verticalEnergyRatio: Number(((vertEnergy / totalOrient) * 100).toFixed(2)),
      diagonalEnergyRatio: Number(((diagEnergy / totalOrient) * 100).toFixed(2)),
      edgeDensityPct: Number(((strongEdgeCount / nPix) * 100).toFixed(2)),
    },
    texture: {
      meanIntensity: Number(meanI.toFixed(2)),
      stdIntensity: Number(stdI.toFixed(2)),
      variance: Number(varI.toFixed(1)),
      localTextureVariation: Number(localTextureVariation.toFixed(2)),
      entropy: Number(grayEntropy.toFixed(3)),
      contrast: Number(glcmContrast.toFixed(3)),
      homogeneity: Number(glcmHomogeneity.toFixed(3)),
      energy: Number(glcmEnergy.toFixed(4)),
      darkPixelRatio: Number(((darkCnt / nPix) * 100).toFixed(2)),
      brightPixelRatio: Number(((brightCnt / nPix) * 100).toFixed(2)),
    },
    colorCueSummary: {
      meanR: Number((sumR / nPix).toFixed(1)),
      meanG: Number((sumG / nPix).toFixed(1)),
      meanB: Number((sumB / nPix).toFixed(1)),
      saturationMean: Number(((satSum / nPix) * 100).toFixed(1)),
      grayNeutralRatio: Number(((neutralCnt / nPix) * 100).toFixed(1)),
      skyBlueTopRatio: Number(((skyBlueTopCnt / Math.max(1, topTotal)) * 100).toFixed(1)),
    },
    observations,
    completedAt: new Date().toISOString(),
  };
}

function computeOtsuThreshold(gray: Float32Array): number {
  const hist = new Float32Array(256);
  for (let i = 0; i < gray.length; i++) hist[clampByte(gray[i])]++;
  const total = gray.length;
  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = 120;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const betweenVar = wB * wF * (mB - mF) ** 2;
    if (betweenVar > maxVar) {
      maxVar = betweenVar;
      threshold = t;
    }
  }
  return threshold;
}

function applyMorphology(mask: Uint8Array, width: number, height: number, op: 'dilate' | 'erode'): Uint8Array {
  const out = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      let hit = op === 'dilate' ? 0 : 1;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const val = mask[(y + dy) * width + (x + dx)];
          if (op === 'dilate' && val > 0) { hit = 1; break; }
          if (op === 'erode' && val === 0) { hit = 0; break; }
        }
        if ((op === 'dilate' && hit === 1) || (op === 'erode' && hit === 0)) break;
      }
      out[y * width + x] = hit ? 255 : 0;
    }
  }
  return out;
}

export async function runSegmentation(
  sessionId: string,
  filePath: string,
  inputParams?: Partial<SegmentationParams>
): Promise<SegmentationResult> {
  const params: SegmentationParams = {
    method: inputParams?.method === 'binary' || inputParams?.method === 'adaptive' ? inputParams.method : 'otsu',
    binaryThreshold: Number.isFinite(Number(inputParams?.binaryThreshold))
      ? Math.max(10, Math.min(245, Math.round(Number(inputParams?.binaryThreshold))))
      : 115,
    adaptiveBlockSize: inputParams?.adaptiveBlockSize === 15 || inputParams?.adaptiveBlockSize === 21 ? inputParams.adaptiveBlockSize : 11,
    adaptiveC: Number.isFinite(Number(inputParams?.adaptiveC))
      ? Math.max(-20, Math.min(40, Math.round(Number(inputParams?.adaptiveC))))
      : 10,
    invertMask: inputParams?.invertMask !== undefined ? Boolean(inputParams.invertMask) : true,
    minContourArea: Number.isFinite(Number(inputParams?.minContourArea))
      ? Math.max(20, Math.min(5000, Math.round(Number(inputParams?.minContourArea))))
      : 90,
  };

  const img = await loadWorkingImage(filePath);
  const { width, height, rgba, gray } = img;
  const nPix = width * height;
  const originalUrl = await saveRgbaAsPng(rgba, width, height, `${sessionId}_seg_orig.png`);

  // Smooth slightly to reduce pixel speckle before thresholding
  const smooth = gaussianBlurGray(gray, width, height, 3, 0.9);
  let computedThreshold = params.binaryThreshold;
  const rawMask = new Uint8Array(nPix);

  if (params.method === 'otsu') {
    computedThreshold = computeOtsuThreshold(smooth);
    for (let i = 0; i < nPix; i++) {
      const hit = params.invertMask ? smooth[i] < computedThreshold : smooth[i] >= computedThreshold;
      rawMask[i] = hit ? 255 : 0;
    }
  } else if (params.method === 'binary') {
    computedThreshold = params.binaryThreshold;
    for (let i = 0; i < nPix; i++) {
      const hit = params.invertMask ? smooth[i] < computedThreshold : smooth[i] >= computedThreshold;
      rawMask[i] = hit ? 255 : 0;
    }
  } else {
    // Adaptive local mean using integral image
    const integral = new Float64Array((width + 1) * (height + 1));
    for (let y = 1; y <= height; y++) {
      let rowSum = 0;
      for (let x = 1; x <= width; x++) {
        rowSum += smooth[(y - 1) * width + (x - 1)];
        integral[y * (width + 1) + x] = integral[(y - 1) * (width + 1) + x] + rowSum;
      }
    }
    const half = Math.floor(params.adaptiveBlockSize / 2);
    let meanThreshAcc = 0;
    for (let y = 0; y < height; y++) {
      const y0 = Math.max(0, y - half);
      const y1 = Math.min(height - 1, y + half);
      for (let x = 0; x < width; x++) {
        const x0 = Math.max(0, x - half);
        const x1 = Math.min(width - 1, x + half);
        const area = (x1 - x0 + 1) * (y1 - y0 + 1);
        const sum =
          integral[(y1 + 1) * (width + 1) + (x1 + 1)] -
          integral[y0 * (width + 1) + (x1 + 1)] -
          integral[(y1 + 1) * (width + 1) + x0] +
          integral[y0 * (width + 1) + x0];
        const localT = sum / area - params.adaptiveC;
        meanThreshAcc += localT;
        const i = y * width + x;
        const hit = params.invertMask ? smooth[i] < localT : smooth[i] >= localT;
        rawMask[i] = hit ? 255 : 0;
      }
    }
    computedThreshold = Math.round(meanThreshAcc / nPix);
  }

  // Morphological opening + closing to clean isolated noise
  const cleaned = applyMorphology(applyMorphology(rawMask, width, height, 'erode'), width, height, 'dilate');
  const maskUrl = await saveGrayPng(cleaned, width, height, `${sessionId}_seg_mask.png`);

  // Edge map for overlap scoring
  const canny = computeCanny(gray, width, height, 50, 130);

  let foregroundPixels = 0;
  for (let i = 0; i < nPix; i++) if (cleaned[i] > 0) foregroundPixels++;

  // Connected-component contour extraction
  const labels = new Int32Array(nPix);
  const queue = new Int32Array(nPix);
  const regions: ContourRegion[] = [];
  let nextLabel = 1;
  const maxAreaAllowed = nPix * 0.65;

  const boundaryMask = new Uint8Array(nPix);
  const anomalyPixelMask = new Uint8Array(nPix);

  for (let start = 0; start < nPix; start++) {
    if (cleaned[start] === 0 || labels[start] !== 0) continue;

    let head = 0, tail = 0;
    queue[tail++] = start;
    labels[start] = nextLabel;

    let area = 0, perimeter = 0;
    let minX = width, minY = height, maxX = 0, maxY = 0;
    let sumX = 0, sumY = 0, sumIntensity = 0, edgeOverlap = 0;
    const componentPixels: number[] = [];

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % width;
      const y = (idx - x) / width;

      area++;
      sumX += x;
      sumY += y;
      sumIntensity += gray[idx];
      if (canny.edges[idx] > 0) edgeOverlap++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      componentPixels.push(idx);

      let isBorder = false;
      const neighbors = [
        x > 0 ? idx - 1 : -1,
        x < width - 1 ? idx + 1 : -1,
        y > 0 ? idx - width : -1,
        y < height - 1 ? idx + width : -1,
      ];
      for (const nIdx of neighbors) {
        if (nIdx === -1 || cleaned[nIdx] === 0) {
          isBorder = true;
        } else if (labels[nIdx] === 0) {
          labels[nIdx] = nextLabel;
          queue[tail++] = nIdx;
        }
      }
      if (isBorder) {
        perimeter++;
        boundaryMask[idx] = 255;
      }
    }

    if (area >= params.minContourArea && area <= maxAreaAllowed) {
      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const aspectRatio = bw > bh ? bw / Math.max(1, bh) : bh / Math.max(1, bw);
      const circularity = Math.min(1, (4 * Math.PI * area) / Math.max(1, perimeter * perimeter));
      const edgeOverlapRatio = edgeOverlap / Math.max(1, area);
      const areaPct = (area / nPix) * 100;

      // Irregularity heuristics: elongated crack-like shapes, low circularity, high edge overlap, compact medium anomalies
      const elongationTerm = Math.min(1, (aspectRatio - 1) / 4);
      const jaggedTerm = Math.max(0, 1 - circularity);
      const edgeTerm = Math.min(1, edgeOverlapRatio * 5);
      const irregularityScore = Math.min(100, Math.round((elongationTerm * 0.35 + jaggedTerm * 0.4 + edgeTerm * 0.25) * 100));

      const isCandidateAnomaly =
        irregularityScore >= 52 && areaPct <= 22 && (aspectRatio >= 1.7 || circularity <= 0.42 || edgeOverlapRatio >= 0.08);

      let reason = 'Uniform segmented region within normal geometric bounds.';
      if (isCandidateAnomaly) {
        if (aspectRatio >= 2.6 && circularity < 0.35) {
          reason = 'Elongated low-circularity linear discontinuity (crack-like visual candidate).';
        } else if (edgeOverlapRatio >= 0.1) {
          reason = 'High internal edge density overlapping segmented region (possible spalling or surface roughness).';
        } else {
          reason = 'Irregular boundary contour warranting manual visual inspection.';
        }
        for (const pIdx of componentPixels) anomalyPixelMask[pIdx] = 1;
      }

      regions.push({
        id: nextLabel,
        area,
        areaPct: Number(areaPct.toFixed(2)),
        perimeter,
        bbox: { x: minX, y: minY, w: bw, h: bh },
        centroid: { x: Math.round(sumX / area), y: Math.round(sumY / area) },
        aspectRatio: Number(aspectRatio.toFixed(2)),
        circularity: Number(circularity.toFixed(3)),
        irregularityScore,
        meanIntensity: Number((sumIntensity / area).toFixed(1)),
        edgeOverlapRatio: Number((edgeOverlapRatio * 100).toFixed(1)),
        isCandidateAnomaly,
        reason,
      });
    }

    nextLabel++;
  }

  regions.sort((a, b) => (Number(b.isCandidateAnomaly) - Number(a.isCandidateAnomaly)) || b.area - a.area);
  const topRegions = regions.slice(0, 24).map((r, idx) => ({ ...r, id: idx + 1 }));

  // Build Contour visualization PNG
  const contourRgb = new Uint8Array(nPix * 3);
  for (let i = 0; i < nPix; i++) {
    const idx = i * 4;
    const o = i * 3;
    contourRgb[o] = clampByte(rgba[idx] * 0.48);
    contourRgb[o + 1] = clampByte(rgba[idx + 1] * 0.52);
    contourRgb[o + 2] = clampByte(rgba[idx + 2] * 0.62);
    if (boundaryMask[i] > 0) {
      contourRgb[o] = 34;
      contourRgb[o + 1] = 211;
      contourRgb[o + 2] = 238;
    }
  }
  for (const reg of topRegions.slice(0, 14)) {
    drawRectRgb(contourRgb, width, height, reg.bbox.x, reg.bbox.y, reg.bbox.w, reg.bbox.h, 56, 189, 248);
  }
  const contourUrl = await saveRgbPng(contourRgb, width, height, `${sessionId}_seg_contours.png`);

  // Build Candidate Damage Region Highlight PNG
  const highlightRgb = new Uint8Array(nPix * 3);
  for (let i = 0; i < nPix; i++) {
    const idx = i * 4;
    const o = i * 3;
    if (anomalyPixelMask[i] > 0) {
      // Translucent amber-coral highlight blend
      highlightRgb[o] = clampByte(rgba[idx] * 0.45 + 245 * 0.55);
      highlightRgb[o + 1] = clampByte(rgba[idx + 1] * 0.45 + 115 * 0.55);
      highlightRgb[o + 2] = clampByte(rgba[idx + 2] * 0.45 + 48 * 0.55);
    } else {
      highlightRgb[o] = clampByte(rgba[idx] * 0.78);
      highlightRgb[o + 1] = clampByte(rgba[idx + 1] * 0.78);
      highlightRgb[o + 2] = clampByte(rgba[idx + 2] * 0.82);
    }
  }
  for (const reg of topRegions.filter((r) => r.isCandidateAnomaly).slice(0, 12)) {
    drawRectRgb(highlightRgb, width, height, reg.bbox.x, reg.bbox.y, reg.bbox.w, reg.bbox.h, 251, 146, 60);
    if (reg.bbox.w > 4 && reg.bbox.h > 4) {
      drawRectRgb(highlightRgb, width, height, Math.max(0, reg.bbox.x - 1), Math.max(0, reg.bbox.y - 1), Math.min(width - 1 - reg.bbox.x, reg.bbox.w + 2), Math.min(height - 1 - reg.bbox.y, reg.bbox.h + 2), 249, 115, 22);
    }
  }
  const highlightUrl = await saveRgbPng(highlightRgb, width, height, `${sessionId}_seg_highlight.png`);

  const candidateCount = regions.filter((r) => r.isCandidateAnomaly).length;
  const largestContourArea = regions.reduce((m, r) => Math.max(m, r.area), 0);
  const foregroundCoveragePct = (foregroundPixels / nPix) * 100;

  const observations: string[] = [
    `${params.method.toUpperCase()} thresholding used ${params.method === 'adaptive' ? `mean local threshold ~${computedThreshold}` : `threshold value ${computedThreshold}`} (${params.invertMask ? 'dark-feature foreground' : 'bright-feature foreground'}).`,
    `Segmented foreground occupies ${foregroundCoveragePct.toFixed(1)}% of the frame across ${regions.length} filtered contours (minimum area ${params.minContourArea} px).`,
    `${candidateCount} contour${candidateCount === 1 ? '' : 's'} met irregularity criteria as candidate visual anomalies for manual review.`,
    'Important: Segmented regions reflect intensity and geometric differences only (including shadows, markings, stains, or debris) and are NOT confirmed structural damage.',
  ];

  return {
    params,
    originalUrl,
    maskUrl,
    contourUrl,
    highlightUrl,
    computedThreshold,
    foregroundCoveragePct: Number(foregroundCoveragePct.toFixed(2)),
    totalContours: regions.length,
    candidateAnomalyCount: candidateCount,
    largestContourArea,
    regions: topRegions,
    observations,
    completedAt: new Date().toISOString(),
  };
}
