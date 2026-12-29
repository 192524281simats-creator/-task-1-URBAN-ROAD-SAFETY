from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict

import cv2
import numpy as np
from skimage.feature import hog, local_binary_pattern

from database import PROCESSED_DIR


def extract_features(session_id: str, file_path: Path) -> Dict[str, Any]:
    bgr = cv2.imread(str(file_path))
    if bgr is None:
        raise ValueError("Unable to decode image.")
    h, w = bgr.shape[:2]
    scale = min(1.0, 560.0 / max(h, w))
    if scale < 1.0:
        bgr = cv2.resize(bgr, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)

    # HOG
    hog_vec, hog_img = hog(
        gray,
        orientations=9,
        pixels_per_cell=(12, 12),
        cells_per_block=(2, 2),
        visualize=True,
        block_norm="L2-Hys",
    )
    hog_vis = np.clip((hog_img / (hog_img.max() or 1.0)) * 255.0, 0, 255).astype(np.uint8)
    hog_file = f"{session_id}_feat_hog.png"
    cv2.imwrite(str(PROCESSED_DIR / hog_file), cv2.applyColorMap(hog_vis, cv2.COLORMAP_OCEAN))

    # LBP
    lbp = local_binary_pattern(gray, P=8, R=1, method="default")
    lbp_u8 = np.clip(lbp, 0, 255).astype(np.uint8)
    lbp_file = f"{session_id}_feat_lbp.png"
    cv2.imwrite(str(PROCESSED_DIR / lbp_file), lbp_u8)

    hist256, _ = np.histogram(lbp_u8.ravel(), bins=256, range=(0, 256))
    probs = hist256 / max(1, hist256.sum())
    lbp_entropy = float(-np.sum(probs[probs > 0] * np.log2(probs[probs > 0])))
    lbp_buckets = [
        {
            "bucket": f"{g * 16}-{(g + 1) * 16 - 1}",
            "count": int(hist256[g * 16 : (g + 1) * 16].sum()),
            "ratio": round(float(probs[g * 16 : (g + 1) * 16].sum() * 100.0), 2),
        }
        for g in range(16)
    ]

    # Sobel gradients
    gx = cv2.Sobel(gray, cv2.CV_64F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_64F, 0, 1, ksize=3)
    mag = np.sqrt(gx**2 + gy**2)
    ang = (np.degrees(np.arctan2(gy, gx)) + 180.0) % 180.0

    mag_file = f"{session_id}_feat_gradmag.png"
    dir_file = f"{session_id}_feat_graddir.png"
    cv2.imwrite(str(PROCESSED_DIR / mag_file), cv2.applyColorMap(np.clip((mag / (mag.max() or 1.0)) * 255, 0, 255).astype(np.uint8), cv2.COLORMAP_OCEAN))
    hsv = np.zeros((*gray.shape, 3), dtype=np.uint8)
    hsv[..., 0] = ang.astype(np.uint8)
    hsv[..., 1] = 255
    hsv[..., 2] = np.clip((mag / (mag.max() or 1.0)) * 255, 0, 255).astype(np.uint8)
    cv2.imwrite(str(PROCESSED_DIR / dir_file), cv2.cvtColor(hsv, cv2.COLOR_HSV2BGR))

    bins, _ = np.histogram(ang.ravel(), bins=9, range=(0, 180), weights=mag.ravel())
    bin_sum = bins.sum() or 1.0
    orientation_bins = [
        {"angle": f"{i*20}-{(i+1)*20}°", "value": round(float(bins[i] / bin_sum * 100.0), 2)}
        for i in range(9)
    ]

    horiz = float(mag[(ang >= 65) & (ang <= 115)].sum())
    vert = float(mag[(ang < 25) | (ang > 155)].sum())
    diag = float(mag.sum() - horiz - vert)
    tot_o = max(1e-5, horiz + vert + diag)

    gray_f = gray.astype(np.float32)
    b, g_ch, r_ch = cv2.split(bgr)
    max_c = np.maximum(np.maximum(r_ch, g_ch), b).astype(np.float32)
    min_c = np.minimum(np.minimum(r_ch, g_ch), b).astype(np.float32)
    sat = np.where(max_c > 0, (max_c - min_c) / max_c, 0.0)
    top_h = int(gray.shape[0] * 0.3)
    sky_mask = (b[:top_h].astype(np.int16) > r_ch[:top_h].astype(np.int16) + 12) & (b[:top_h] > 110)

    return {
        "hog": {
            "visualizationUrl": f"/api/media/processed/{hog_file}",
            "featureVectorLength": int(len(hog_vec)),
            "cellsX": int(gray.shape[1] // 12),
            "cellsY": int(gray.shape[0] // 12),
            "blocksCount": int(max(1, gray.shape[1] // 12 - 1) * max(1, gray.shape[0] // 12 - 1)),
            "binsPerCell": 9,
            "sampleVector": [round(float(x), 4) for x in hog_vec[:24]],
            "orientationBins": orientation_bins,
        },
        "lbp": {
            "visualizationUrl": f"/api/media/processed/{lbp_file}",
            "histogram": lbp_buckets,
            "mean": round(float(lbp_u8.mean()), 2),
            "stdDev": round(float(lbp_u8.std()), 2),
            "entropy": round(lbp_entropy, 3),
            "energy": round(float(np.sum(probs**2)), 4),
            "uniformRatio": 0.0,
        },
        "gradient": {
            "magnitudeUrl": f"/api/media/processed/{mag_file}",
            "directionUrl": f"/api/media/processed/{dir_file}",
            "meanMagnitude": round(float(mag.mean()), 2),
            "stdMagnitude": round(float(mag.std()), 2),
            "maxMagnitude": round(float(mag.max()), 2),
            "dominantAngleDeg": int(np.argmax(bins) * 20 + 10),
            "horizontalEnergyRatio": round((horiz / tot_o) * 100.0, 2),
            "verticalEnergyRatio": round((vert / tot_o) * 100.0, 2),
            "diagonalEnergyRatio": round((diag / tot_o) * 100.0, 2),
            "edgeDensityPct": round(float((mag > 75).mean() * 100.0), 2),
        },
        "texture": {
            "meanIntensity": round(float(gray_f.mean()), 2),
            "stdIntensity": round(float(gray_f.std()), 2),
            "variance": round(float(gray_f.var()), 1),
            "localTextureVariation": round(float(cv2.Laplacian(gray, cv2.CV_64F).std()), 2),
            "entropy": round(lbp_entropy, 3),
            "contrast": round(float(mag.std() / 20.0), 3),
            "homogeneity": round(float(1.0 / (1.0 + gray_f.std() / 64.0)), 3),
            "energy": round(float(np.sum(probs**2)), 4),
            "darkPixelRatio": round(float((gray < 60).mean() * 100.0), 2),
            "brightPixelRatio": round(float((gray > 200).mean() * 100.0), 2),
        },
        "colorCueSummary": {
            "meanR": round(float(r_ch.mean()), 1),
            "meanG": round(float(g_ch.mean()), 1),
            "meanB": round(float(b.mean()), 1),
            "saturationMean": round(float(sat.mean() * 100.0), 1),
            "grayNeutralRatio": round(float((sat < 0.18).mean() * 100.0), 1),
            "skyBlueTopRatio": round(float(sky_mask.mean() * 100.0), 1),
        },
        "observations": [
            f"scikit-image HOG extracted {len(hog_vec):,} normalized features.",
            f"LBP entropy measured {lbp_entropy:.2f} bits across the working frame.",
        ],
        "completedAt": datetime.now(timezone.utc).isoformat(),
    }
