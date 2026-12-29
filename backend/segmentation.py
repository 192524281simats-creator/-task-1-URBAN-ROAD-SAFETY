from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import cv2
import numpy as np

from database import PROCESSED_DIR


def run_segmentation(session_id: str, file_path: Path, params: Dict[str, Any]) -> Dict[str, Any]:
    method = params.get("method", "otsu")
    binary_thresh = int(params.get("binaryThreshold", 115))
    block_size = int(params.get("adaptiveBlockSize", 11))
    if block_size % 2 == 0:
        block_size += 1
    adaptive_c = int(params.get("adaptiveC", 10))
    invert = bool(params.get("invertMask", True))
    min_area = int(params.get("minContourArea", 90))

    bgr = cv2.imread(str(file_path))
    if bgr is None:
        raise ValueError("Unable to decode image.")
    h, w = bgr.shape[:2]
    scale = min(1.0, 560.0 / max(h, w))
    if scale < 1.0:
        bgr = cv2.resize(bgr, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    blur = cv2.GaussianBlur(gray, (3, 3), 0.9)

    thresh_mode = cv2.THRESH_BINARY_INV if invert else cv2.THRESH_BINARY
    if method == "otsu":
        t_val, mask = cv2.threshold(blur, 0, 255, thresh_mode + cv2.THRESH_OTSU)
        computed_t = int(t_val)
    elif method == "adaptive":
        mask = cv2.adaptiveThreshold(blur, 255, cv2.ADAPTIVE_THRESH_MEAN_C, thresh_mode, block_size, adaptive_c)
        computed_t = int(blur.mean() - adaptive_c)
    else:
        t_val, mask = cv2.threshold(blur, binary_thresh, 255, thresh_mode)
        computed_t = int(t_val)

    kernel = np.ones((3, 3), np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)

    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    contour_img = (bgr * 0.5).astype(np.uint8)
    highlight_img = (bgr * 0.8).astype(np.uint8)
    canny = cv2.Canny(gray, 50, 130)

    n_pix = gray.size
    regions: List[Dict[str, Any]] = []
    for c in contours:
        area = float(cv2.contourArea(c))
        if area < min_area or area > n_pix * 0.65:
            continue
        perimeter = float(cv2.arcLength(c, True))
        x, y, bw, bh = cv2.boundingRect(c)
        m = cv2.moments(c)
        cx = int(m["m10"] / m["m00"]) if m["m00"] != 0 else x + bw // 2
        cy = int(m["m01"] / m["m00"]) if m["m00"] != 0 else y + bh // 2
        ar = max(bw, bh) / max(1, min(bw, bh))
        circ = min(1.0, (4.0 * np.pi * area) / max(1.0, perimeter**2))
        roi_edges = canny[y : y + bh, x : x + bw]
        edge_overlap = float(np.count_nonzero(roi_edges)) / max(1.0, area)
        irreg = min(100, int((min(1.0, (ar - 1) / 4) * 0.35 + max(0.0, 1 - circ) * 0.4 + min(1.0, edge_overlap * 5) * 0.25) * 100))
        is_cand = irreg >= 52 and (area / n_pix * 100) <= 22

        cv2.drawContours(contour_img, [c], -1, (238, 211, 34), 2)
        cv2.rectangle(contour_img, (x, y), (x + bw, y + bh), (248, 189, 56), 1)
        if is_cand:
            cv2.drawContours(highlight_img, [c], -1, (48, 115, 245), -1)
            cv2.rectangle(highlight_img, (x, y), (x + bw, y + bh), (60, 146, 251), 2)

        regions.append(
            {
                "id": len(regions) + 1,
                "area": int(area),
                "areaPct": round(area / n_pix * 100.0, 2),
                "perimeter": int(perimeter),
                "bbox": {"x": int(x), "y": int(y), "w": int(bw), "h": int(bh)},
                "centroid": {"x": cx, "y": cy},
                "aspectRatio": round(ar, 2),
                "circularity": round(circ, 3),
                "irregularityScore": irreg,
                "meanIntensity": round(float(gray[y : y + bh, x : x + bw].mean()), 1),
                "edgeOverlapRatio": round(edge_overlap * 100.0, 1),
                "isCandidateAnomaly": bool(is_cand),
                "reason": "Irregular candidate contour warranting manual review." if is_cand else "Regular segmented region.",
            }
        )

    orig_f = f"{session_id}_seg_orig.png"
    mask_f = f"{session_id}_seg_mask.png"
    cont_f = f"{session_id}_seg_contours.png"
    high_f = f"{session_id}_seg_highlight.png"
    cv2.imwrite(str(PROCESSED_DIR / orig_f), bgr)
    cv2.imwrite(str(PROCESSED_DIR / mask_f), mask)
    cv2.imwrite(str(PROCESSED_DIR / cont_f), contour_img)
    cv2.imwrite(str(PROCESSED_DIR / high_f), highlight_img)

    cand_count = sum(1 for r in regions if r["isCandidateAnomaly"])
    return {
        "params": {
            "method": method,
            "binaryThreshold": binary_thresh,
            "adaptiveBlockSize": block_size,
            "adaptiveC": adaptive_c,
            "invertMask": invert,
            "minContourArea": min_area,
        },
        "originalUrl": f"/api/media/processed/{orig_f}",
        "maskUrl": f"/api/media/processed/{mask_f}",
        "contourUrl": f"/api/media/processed/{cont_f}",
        "highlightUrl": f"/api/media/processed/{high_f}",
        "computedThreshold": computed_t,
        "foregroundCoveragePct": round(float(np.count_nonzero(mask) / n_pix * 100.0), 2),
        "totalContours": len(regions),
        "candidateAnomalyCount": cand_count,
        "largestContourArea": max([r["area"] for r in regions], default=0),
        "regions": sorted(regions, key=lambda r: (not r["isCandidateAnomaly"], -r["area"]))[:24],
        "observations": [
            f"{method.upper()} thresholding computed T={computed_t}.",
            f"Detected {len(regions)} filtered contours with {cand_count} candidate anomalies.",
            "Segmented regions are visual candidates only — not confirmed structural damage.",
        ],
        "completedAt": datetime.now(timezone.utc).isoformat(),
    }
