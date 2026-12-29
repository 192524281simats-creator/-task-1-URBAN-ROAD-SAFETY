from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict

import cv2
import numpy as np

from database import PROCESSED_DIR


def _resize_working(img: np.ndarray, max_dim: int = 560) -> np.ndarray:
    h, w = img.shape[:2]
    scale = min(1.0, max_dim / max(h, w))
    if scale < 1.0:
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    return img


def run_low_level_vision(session_id: str, file_path: Path, params: Dict[str, Any]) -> Dict[str, Any]:
    filter_type = params.get("filterType", "gaussian")
    kernel_size = int(params.get("kernelSize", 3))
    if kernel_size not in (3, 5, 7):
        kernel_size = 3
    sigma = float(params.get("sigma", 1.4))
    sharpen_strength = float(params.get("sharpenStrength", 0.85))
    canny_low = int(params.get("cannyLow", 55))
    canny_high = max(canny_low + 15, int(params.get("cannyHigh", 140)))

    bgr = cv2.imread(str(file_path))
    if bgr is None:
        raise ValueError("Unable to decode image with OpenCV.")
    bgr = _resize_working(bgr)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)

    # Selected filter
    if filter_type == "median":
        filtered = cv2.medianBlur(bgr, kernel_size)
    elif filter_type == "bilateral":
        filtered = cv2.bilateralFilter(bgr, d=kernel_size * 2 + 1, sigmaColor=40, sigmaSpace=sigma * 20)
    else:
        filtered = cv2.GaussianBlur(bgr, (kernel_size, kernel_size), sigma)

    smoothed = cv2.blur(bgr, (kernel_size, kernel_size))

    k = sharpen_strength
    kernel = np.array([[0, -k, 0], [-k, 1 + 4 * k, -k], [0, -k, 0]], dtype=np.float32)
    sharpened = cv2.filter2D(bgr, -1, kernel)

    canny_edges = cv2.Canny(cv2.GaussianBlur(gray, (5, 5), 1.2), canny_low, canny_high)

    sobel_x = cv2.Sobel(gray, cv2.CV_64F, 1, 0, ksize=3)
    sobel_y = cv2.Sobel(gray, cv2.CV_64F, 0, 1, ksize=3)
    mag = np.sqrt(sobel_x**2 + sobel_y**2)
    mag_norm = np.clip((mag / (mag.max() or 1.0)) * 255.0, 0, 255).astype(np.uint8)
    grad_color = cv2.applyColorMap(mag_norm, cv2.COLORMAP_OCEAN)

    files = {
        "orig": f"{session_id}_ll_orig.png",
        "filtered": f"{session_id}_ll_filtered.png",
        "smoothed": f"{session_id}_ll_smoothed.png",
        "sharpened": f"{session_id}_ll_sharpened.png",
        "canny": f"{session_id}_ll_canny.png",
        "sobelx": f"{session_id}_ll_sobelx.png",
        "sobely": f"{session_id}_ll_sobely.png",
        "gradmag": f"{session_id}_ll_gradmag.png",
    }
    cv2.imwrite(str(PROCESSED_DIR / files["orig"]), bgr)
    cv2.imwrite(str(PROCESSED_DIR / files["filtered"]), filtered)
    cv2.imwrite(str(PROCESSED_DIR / files["smoothed"]), smoothed)
    cv2.imwrite(str(PROCESSED_DIR / files["sharpened"]), sharpened)
    cv2.imwrite(str(PROCESSED_DIR / files["canny"]), canny_edges)
    cv2.imwrite(str(PROCESSED_DIR / files["sobelx"]), cv2.convertScaleAbs(sobel_x))
    cv2.imwrite(str(PROCESSED_DIR / files["sobely"]), cv2.convertScaleAbs(sobel_y))
    cv2.imwrite(str(PROCESSED_DIR / files["gradmag"]), grad_color)

    filt_gray = cv2.cvtColor(filtered, cv2.COLOR_BGR2GRAY)
    orig_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    filt_var = float(cv2.Laplacian(filt_gray, cv2.CV_64F).var())
    noise_red = max(0.0, min(100.0, ((orig_var - filt_var) / orig_var) * 100.0)) if orig_var > 0 else 0.0
    edge_pixels = int(np.count_nonzero(canny_edges))
    edge_density = (edge_pixels / max(1, gray.size)) * 100.0

    mse = float(np.mean((gray.astype(np.float64) - filt_gray.astype(np.float64)) ** 2))
    psnr = 10 * np.log10((255.0**2) / mse) if mse > 1e-4 else 99.0

    h, w = gray.shape
    return {
        "params": {
            "filterType": filter_type,
            "kernelSize": kernel_size,
            "sigma": sigma,
            "sharpenStrength": sharpen_strength,
            "cannyLow": canny_low,
            "cannyHigh": canny_high,
        },
        "originalUrl": f"/api/media/processed/{files['orig']}",
        "filteredUrl": f"/api/media/processed/{files['filtered']}",
        "smoothedUrl": f"/api/media/processed/{files['smoothed']}",
        "sharpenedUrl": f"/api/media/processed/{files['sharpened']}",
        "cannyUrl": f"/api/media/processed/{files['canny']}",
        "sobelXUrl": f"/api/media/processed/{files['sobelx']}",
        "sobelYUrl": f"/api/media/processed/{files['sobely']}",
        "gradientMagnitudeUrl": f"/api/media/processed/{files['gradmag']}",
        "metrics": {
            "workingWidth": w,
            "workingHeight": h,
            "originalPsnrEstimate": round(float(psnr), 2),
            "noiseReductionRatio": round(noise_red, 1),
            "cannyEdgePixels": edge_pixels,
            "cannyEdgeDensityPct": round(edge_density, 2),
            "meanGradientMagnitude": round(float(mag.mean()), 2),
            "maxGradientMagnitude": round(float(mag.max()), 2),
            "sharpnessLaplacianVariance": round(orig_var, 1),
        },
        "observations": [
            f"{filter_type.title()} filter ({kernel_size}x{kernel_size}) reduced Laplacian energy by {noise_red:.1f}%.",
            f"Canny ({canny_low}/{canny_high}) isolated {edge_pixels:,} edge pixels ({edge_density:.2f}%).",
            "Edges capture both normal structural lines and possible surface anomalies; edges alone do not prove damage.",
        ],
        "completedAt": datetime.now(timezone.utc).isoformat(),
    }
