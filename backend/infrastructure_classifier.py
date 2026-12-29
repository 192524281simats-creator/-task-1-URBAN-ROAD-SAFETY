from datetime import datetime, timezone
from typing import Any, Dict, Optional

import numpy as np


def _softmax(scores: list[float]) -> np.ndarray:
    arr = np.array(scores, dtype=np.float64)
    arr -= arr.max()
    e = np.exp(arr)
    return e / e.sum()


def classify_infrastructure(
    expected_category: str,
    features: Dict[str, Any],
    low_level: Optional[Dict[str, Any]],
) -> Dict[str, Any]:
    grad = features["gradient"]
    tex = features["texture"]
    col = features["colorCueSummary"]
    h = grad["horizontalEnergyRatio"]
    v = grad["verticalEnergyRatio"]
    d = grad["diagonalEnergyRatio"]
    neutral = col["grayNeutralRatio"]
    sky = col["skyBlueTopRatio"]
    sat = col["saturationMean"]
    dark = tex["darkPixelRatio"]
    edge_d = low_level["metrics"]["cannyEdgeDensityPct"] if low_level else grad["edgeDensityPct"]

    raw_road = (neutral / 100) * 1.45 + (d / 100) * 1.85 + (dark / 100) * 1.15 - (sky / 100) * 0.9 - (v / 100) * 0.45
    raw_bridge = (h / 100) * 1.5 + (d / 100) * 0.95 + (sky / 100) * 1.4 + (0.4 if 5 < edge_d < 20 else 0.0)
    raw_building = (v / 100) * 1.7 + (h / 100) * 1.1 + (sky / 100) * 0.65 + tex["homogeneity"] * 0.8 - (d / 100) * 0.7
    raw_public = (sat / 100) * 1.55 + (edge_d / 25) * 0.6 + (features["lbp"]["entropy"] / 8) * 0.45

    probs = _softmax([raw_road * 2.1, raw_bridge * 2.1, raw_building * 2.1, raw_public * 2.1])
    items = [
        {"category": "Road", "score": round(float(probs[0] * 100), 1), "rationale": f"Diagonal {d:.1f}%, neutral {neutral:.1f}%."},
        {"category": "Bridge", "score": round(float(probs[1] * 100), 1), "rationale": f"Horizontal {h:.1f}%, sky cue {sky:.1f}%."},
        {"category": "Building", "score": round(float(probs[2] * 100), 1), "rationale": f"Vertical {v:.1f}%, homogeneity {tex['homogeneity']:.2f}."},
        {"category": "Public Infrastructure", "score": round(float(probs[3] * 100), 1), "rationale": f"Saturation {sat:.1f}%, entropy {features['lbp']['entropy']:.2f}."},
    ]
    items.sort(key=lambda x: -x["score"])
    margin = items[0]["score"] - items[1]["score"]

    return {
        "predictedCategory": items[0]["category"],
        "expectedCategory": expected_category,
        "matchesExpected": items[0]["category"] == expected_category,
        "modelType": "Experimental Feature-Based Linear Baseline (No Trained CNN Loaded)",
        "modelDisclaimer": "No labelled infrastructure dataset was supplied. Replace with a trained scikit-learn or CNN model in models/ for calibrated predictions.",
        "scoreType": "Normalized Softmax Similarity Score (Experimental)",
        "isUncertain": bool(margin < 12 or items[0]["score"] < 38),
        "categoryScores": items,
        "featureHighlights": [
            {"feature": "Horizontal Edge Energy", "value": f"{h:.1f}%", "influence": "Bridges & facades"},
            {"feature": "Vertical Edge Energy", "value": f"{v:.1f}%", "influence": "Buildings & poles"},
            {"feature": "Diagonal Edge Energy", "value": f"{d:.1f}%", "influence": "Road perspective & trusses"},
            {"feature": "Neutral Gray Ratio", "value": f"{neutral:.1f}%", "influence": "Asphalt & concrete"},
        ],
        "completedAt": datetime.now(timezone.utc).isoformat(),
    }
