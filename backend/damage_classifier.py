from datetime import datetime, timezone
from typing import Any, Dict, Optional


def analyze_damage(
    low_level: Optional[Dict[str, Any]],
    features: Dict[str, Any],
    segmentation: Optional[Dict[str, Any]],
) -> Dict[str, Any]:
    edge_density = low_level["metrics"]["cannyEdgeDensityPct"] if low_level else features["gradient"]["edgeDensityPct"]
    tex_var = features["texture"]["localTextureVariation"]
    lbp_entropy = features["lbp"]["entropy"]
    cand_count = segmentation["candidateAnomalyCount"] if segmentation else 0
    elongated = sum(1 for r in (segmentation["regions"] if segmentation else []) if r["isCandidateAnomaly"] and r["aspectRatio"] >= 2.4)
    irreg_area = round(sum(r["areaPct"] for r in (segmentation["regions"] if segmentation else []) if r["isCandidateAnomaly"]), 2)

    evidence = [
        {
            "signal": "Crack-like Edge Density (Canny)",
            "measuredValue": f"{edge_density:.2f}%",
            "thresholdNote": "Heuristic cue > 8.5%",
            "indicatesAnomaly": edge_density > 8.5,
            "interpretation": "Elevated edge density may indicate cracks or complex texture.",
        },
        {
            "signal": "Irregular Candidate Contours",
            "measuredValue": f"{cand_count} regions ({irreg_area}%)",
            "thresholdNote": "Heuristic cue >= 2 contours",
            "indicatesAnomaly": cand_count >= 2,
            "interpretation": "Multiple irregular contours isolated for human inspection.",
        },
        {
            "signal": "Elongated Linear Contours",
            "measuredValue": f"{elongated} contours",
            "thresholdNote": "Aspect ratio >= 2.4",
            "indicatesAnomaly": elongated >= 1,
            "interpretation": "Narrow contours may resemble cracks, joints, or shadows.",
        },
        {
            "signal": "LBP Micro-Texture Entropy",
            "measuredValue": f"{lbp_entropy:.2f} bits",
            "thresholdNote": "Heuristic cue > 6.7 bits",
            "indicatesAnomaly": lbp_entropy > 6.7,
            "interpretation": "Heterogeneous local micro-texture distribution.",
        },
    ]

    positives = sum(1 for e in evidence if e["indicatesAnomaly"])
    if positives >= 3 and (cand_count >= 2 or elongated >= 1):
        status = "Potentially Damaged"
    elif positives >= 2 or not segmentation or not low_level:
        status = "Uncertain / Requires Manual Inspection"
    else:
        status = "Not Identified as Damaged"

    return {
        "status": status,
        "severityLabel": "Unassessed (Requires Validated Rubric)",
        "classificationMethod": "Experimental Visual-Evidence Baseline (OpenCV + Contour Heuristics)",
        "modelDisclaimer": "No labelled damage dataset or trained model is bundled. Findings are experimental screening indications only.",
        "evidenceScoreExperimental": min(100, positives * 22 + cand_count * 5),
        "evidenceItems": evidence,
        "candidateRegionCount": cand_count,
        "irregularAreaCoveragePct": irreg_area,
        "reasons": [f"{e['signal']}: {e['measuredValue']}" for e in evidence if e["indicatesAnomaly"]] or ["No major visual anomaly cues exceeded baseline thresholds."],
        "manualInspectionRecommendation": "Review highlighted candidate regions manually to rule out shadows, paint markings, stains, or moisture artifacts.",
        "manualReview": {
            "status": "Pending Review",
            "reviewerNotes": "",
            "reviewedAt": None,
            "overrideDamageStatus": None,
        },
        "completedAt": datetime.now(timezone.utc).isoformat(),
    }
