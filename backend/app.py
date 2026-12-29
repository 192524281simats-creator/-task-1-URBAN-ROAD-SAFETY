import os
import uuid
from datetime import datetime, timezone
from pathlib import Path

from flask import Flask, jsonify, request, send_file
from flask_cors import CORS
from PIL import Image

from damage_classifier import analyze_damage
from database import (
    PROCESSED_DIR,
    REPORTS_DIR,
    UPLOADS_DIR,
    create_session,
    delete_session,
    ensure_dirs,
    get_conn,
    get_session,
    init_db,
    list_sessions,
    safe_resolve_inside,
    save_stage,
)
from feature_extraction import extract_features
from image_processing import run_low_level_vision
from infrastructure_classifier import classify_infrastructure
from report_generator import generate_pdf_report
from segmentation import run_segmentation

ALLOWED_EXTS = {".jpg", ".jpeg", ".png"}
MAX_BYTES = int(os.getenv("MAX_UPLOAD_MB", "12")) * 1024 * 1024

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_BYTES
CORS(app)

ensure_dirs()
init_db()


@app.get("/api/health")
def health():
    return jsonify(
        {
            "status": "ok",
            "engine": "Python Flask + OpenCV + scikit-image + SQLite + ReportLab",
            "database": "SQLite connected",
            "storageReady": True,
            "models": {
                "infrastructureClassifier": "Experimental Feature-Based Linear Baseline",
                "damageClassifier": "Experimental Visual-Evidence Baseline",
                "trainedModelLoaded": False,
            },
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )


@app.get("/api/media/<bucket>/<filename>")
def serve_media(bucket: str, filename: str):
    base = UPLOADS_DIR if bucket == "uploads" else PROCESSED_DIR if bucket == "processed" else None
    if base is None:
        return jsonify({"error": "Invalid bucket"}), 400
    target = safe_resolve_inside(base, filename)
    if not target or not target.exists():
        return jsonify({"error": "Not found"}), 404
    return send_file(target)


@app.post("/api/upload")
def upload():
    files = request.files.getlist("images")
    if not files:
        return jsonify({"error": "Please upload at least one JPG, JPEG, or PNG image."}), 400
    category = request.form.get("category", "Road")
    if category not in {"Road", "Bridge", "Building", "Public Infrastructure"}:
        category = "Road"
    notes = (request.form.get("notes", "") or "")[:500]
    created = []
    errors = []

    for f in files:
        ext = Path(f.filename or "").suffix.lower()
        if ext not in ALLOWED_EXTS:
            errors.append({"filename": f.filename, "error": "Unsupported file type."})
            continue
        stored = f"{uuid.uuid4()}{ext}"
        dest = UPLOADS_DIR / stored
        f.save(dest)
        try:
            with Image.open(dest) as img:
                w, h = img.size
                fmt = (img.format or "").lower()
            if fmt not in {"jpeg", "png"}:
                dest.unlink(missing_ok=True)
                errors.append({"filename": f.filename, "error": "Invalid image content."})
                continue
            session_id = f"UI-{uuid.uuid4().hex[:8].upper()}"
            sess = create_session(
                {
                    "id": session_id,
                    "original_filename": os.path.basename(f.filename or "image.jpg")[:180],
                    "stored_filename": stored,
                    "mime_type": f"image/{fmt}",
                    "file_size_bytes": dest.stat().st_size,
                    "width": w,
                    "height": h,
                    "expected_category": category,
                    "notes": notes,
                }
            )
            created.append(sess)
        except Exception:
            dest.unlink(missing_ok=True)
            errors.append({"filename": f.filename, "error": "Failed to decode image."})

    if not created:
        return jsonify({"error": "No valid images uploaded.", "errors": errors}), 400
    return jsonify({"sessions": created, "uploadedCount": len(created), "errors": errors}), 201


@app.post("/api/low-level")
def low_level():
    body = request.get_json(silent=True) or {}
    session = get_session(str(body.get("sessionId", "")))
    if not session:
        return jsonify({"error": "Session not found"}), 404
    src = safe_resolve_inside(UPLOADS_DIR, session["storedFilename"])
    if not src or not src.exists():
        return jsonify({"error": "Source image missing"}), 404
    result = run_low_level_vision(session["id"], src, body.get("params") or {})
    save_stage(session["id"], "low_level", result)
    return jsonify({"sessionId": session["id"], "result": result, "session": get_session(session["id"])})


@app.post("/api/features")
def features():
    body = request.get_json(silent=True) or {}
    session = get_session(str(body.get("sessionId", "")))
    if not session:
        return jsonify({"error": "Session not found"}), 404
    src = safe_resolve_inside(UPLOADS_DIR, session["storedFilename"])
    if not src or not src.exists():
        return jsonify({"error": "Source image missing"}), 404
    result = extract_features(session["id"], src)
    save_stage(session["id"], "features", result)
    return jsonify({"sessionId": session["id"], "result": result, "session": get_session(session["id"])})


@app.post("/api/segmentation")
def segmentation():
    body = request.get_json(silent=True) or {}
    session = get_session(str(body.get("sessionId", "")))
    if not session:
        return jsonify({"error": "Session not found"}), 404
    src = safe_resolve_inside(UPLOADS_DIR, session["storedFilename"])
    if not src or not src.exists():
        return jsonify({"error": "Source image missing"}), 404
    result = run_segmentation(session["id"], src, body.get("params") or {})
    save_stage(session["id"], "segmentation", result)
    return jsonify({"sessionId": session["id"], "result": result, "session": get_session(session["id"])})


@app.post("/api/infrastructure-classification")
def infra_classification():
    body = request.get_json(silent=True) or {}
    session = get_session(str(body.get("sessionId", "")))
    if not session:
        return jsonify({"error": "Session not found"}), 404
    src = safe_resolve_inside(UPLOADS_DIR, session["storedFilename"])
    if not src or not src.exists():
        return jsonify({"error": "Source image missing"}), 404
    feat = session["features"] or extract_features(session["id"], src)
    save_stage(session["id"], "features", feat)
    result = classify_infrastructure(body.get("expectedCategory", session["expectedCategory"]), feat, session["lowLevel"])
    save_stage(session["id"], "infrastructure_classification", result)
    return jsonify({"sessionId": session["id"], "result": result, "session": get_session(session["id"])})


@app.post("/api/damage-analysis")
def damage_analysis():
    body = request.get_json(silent=True) or {}
    session = get_session(str(body.get("sessionId", "")))
    if not session:
        return jsonify({"error": "Session not found"}), 404
    src = safe_resolve_inside(UPLOADS_DIR, session["storedFilename"])
    if not src or not src.exists():
        return jsonify({"error": "Source image missing"}), 404
    ll = session["lowLevel"] or run_low_level_vision(session["id"], src, {})
    save_stage(session["id"], "low_level", ll)
    feat = session["features"] or extract_features(session["id"], src)
    save_stage(session["id"], "features", feat)
    seg = session["segmentation"] or run_segmentation(session["id"], src, {})
    save_stage(session["id"], "segmentation", seg)
    result = analyze_damage(ll, feat, seg)
    save_stage(session["id"], "damage_analysis", result)
    return jsonify({"sessionId": session["id"], "result": result, "session": get_session(session["id"])})


@app.post("/api/process-all")
def process_all():
    body = request.get_json(silent=True) or {}
    session = get_session(str(body.get("sessionId", "")))
    if not session:
        return jsonify({"error": "Session not found"}), 404
    src = safe_resolve_inside(UPLOADS_DIR, session["storedFilename"])
    if not src or not src.exists():
        return jsonify({"error": "Source image missing"}), 404
    ll = run_low_level_vision(session["id"], src, body.get("lowLevelParams") or {})
    save_stage(session["id"], "low_level", ll)
    feat = extract_features(session["id"], src)
    save_stage(session["id"], "features", feat)
    seg = run_segmentation(session["id"], src, body.get("segmentationParams") or {})
    save_stage(session["id"], "segmentation", seg)
    ic = classify_infrastructure(session["expectedCategory"], feat, ll)
    save_stage(session["id"], "infrastructure_classification", ic)
    da = analyze_damage(ll, feat, seg)
    save_stage(session["id"], "damage_analysis", da)
    return jsonify({"session": get_session(session["id"])})


@app.get("/api/results/<session_id>")
def get_results(session_id: str):
    session = get_session(session_id)
    if not session:
        return jsonify({"error": "Not found"}), 404
    return jsonify(session)


@app.get("/api/history")
def history():
    return jsonify({"sessions": list_sessions()})


@app.delete("/api/history/<session_id>")
def remove_session(session_id: str):
    if not delete_session(session_id):
        return jsonify({"error": "Not found"}), 404
    return jsonify({"deleted": True, "sessionId": session_id})


@app.post("/api/report/<session_id>")
def create_report(session_id: str):
    session = get_session(session_id)
    if not session:
        return jsonify({"error": "Not found"}), 404
    report = generate_pdf_report(session)
    return jsonify({"report": report, "session": get_session(session_id)}), 201


@app.get("/api/report/download/<report_id>")
def download_report(report_id: str):
    with get_conn() as conn:
        row = conn.execute("SELECT filename FROM reports WHERE id = ?", (report_id,)).fetchone()
    if not row:
        return jsonify({"error": "Report not found"}), 404
    target = safe_resolve_inside(REPORTS_DIR, row["filename"])
    if not target or not target.exists():
        return jsonify({"error": "PDF file missing"}), 404
    return send_file(target, as_attachment=True, download_name=row["filename"])


if __name__ == "__main__":
    port = int(os.getenv("FLASK_PORT", "8000"))
    app.run(host="0.0.0.0", port=port, debug=False)
