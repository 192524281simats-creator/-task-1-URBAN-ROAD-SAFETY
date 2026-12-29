import uuid
from datetime import datetime, timezone
from typing import Any, Dict

from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

from database import REPORTS_DIR, get_conn


def generate_pdf_report(session: Dict[str, Any]) -> Dict[str, Any]:
    report_id = f"RPT-{uuid.uuid4().hex[:8].upper()}"
    filename = f"{session['id']}_{report_id}.pdf"
    out_path = REPORTS_DIR / filename

    c = canvas.Canvas(str(out_path), pagesize=A4)
    width, height = A4
    y = height - 50

    c.setFont("Helvetica-Bold", 16)
    c.drawString(44, y, "UrbanInspect AI — Infrastructure Inspection Report")
    y -= 20
    c.setFont("Helvetica", 9.5)
    c.drawString(44, y, f"Report ID: {report_id}   |   Session: {session['id']}   |   {datetime.now(timezone.utc).isoformat()[:19]} UTC")
    y -= 28

    rows = [
        ("Uploaded Filename", session["originalFilename"]),
        ("Dimensions", f"{session['width']} x {session['height']} px"),
        ("Expected Category", session["expectedCategory"]),
        ("Processing Status", session["processingStatus"].upper()),
        ("Low-Level Vision", "Completed" if session.get("lowLevel") else "Not Performed"),
        ("Feature Extraction", "Completed" if session.get("features") else "Not Performed"),
        ("Segmentation & Contours", "Completed" if session.get("segmentation") else "Not Performed"),
        (
            "Infrastructure Classification",
            session["infrastructureClassification"]["predictedCategory"] if session.get("infrastructureClassification") else "Not Performed",
        ),
        (
            "Damage Screening",
            session["damageAnalysis"]["status"] if session.get("damageAnalysis") else "Not Performed",
        ),
    ]
    c.setFont("Helvetica-Bold", 11)
    c.drawString(44, y, "Inspection Summary")
    y -= 18
    c.setFont("Helvetica", 9.5)
    for label, val in rows:
        c.drawString(52, y, f"{label}: {val}")
        y -= 15

    y -= 14
    c.setFont("Helvetica-Oblique", 8.5)
    c.drawString(44, y, "Disclaimer: Category and damage outputs are experimental baselines requiring qualified human review.")
    c.save()

    size = out_path.stat().st_size
    now = datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO reports (id, session_id, filename, file_size_bytes, created_at) VALUES (?, ?, ?, ?, ?)",
            (report_id, session["id"], filename, size, now),
        )

    return {
        "id": report_id,
        "sessionId": session["id"],
        "filename": filename,
        "fileSizeBytes": size,
        "downloadUrl": f"/api/report/download/{report_id}",
        "createdAt": now,
    }
