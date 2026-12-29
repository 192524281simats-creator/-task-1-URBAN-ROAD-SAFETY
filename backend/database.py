import json
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "urbaninspect.sqlite"
UPLOADS_DIR = BASE_DIR / "uploads"
PROCESSED_DIR = BASE_DIR / "processed"
REPORTS_DIR = BASE_DIR / "reports"


def ensure_dirs() -> None:
    for folder in (UPLOADS_DIR, PROCESSED_DIR, REPORTS_DIR):
        folder.mkdir(parents=True, exist_ok=True)


def get_conn() -> sqlite3.Connection:
    ensure_dirs()
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY,
                original_filename TEXT NOT NULL,
                stored_filename TEXT NOT NULL,
                mime_type TEXT NOT NULL,
                file_size_bytes INTEGER NOT NULL,
                width INTEGER NOT NULL,
                height INTEGER NOT NULL,
                expected_category TEXT NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                processing_status TEXT NOT NULL DEFAULT 'uploaded',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS stage_outputs (
                session_id TEXT NOT NULL,
                stage_key TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                completed_at TEXT NOT NULL,
                PRIMARY KEY (session_id, stage_key),
                FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS reports (
                id TEXT PRIMARY KEY,
                session_id TEXT NOT NULL,
                filename TEXT NOT NULL,
                file_size_bytes INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
            );
            """
        )


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def safe_resolve_inside(base_dir: Path, filename: str) -> Optional[Path]:
    if not filename or "\x00" in filename:
        return None
    if os.path.basename(filename) != filename or filename in (".", ".."):
        return None
    resolved = (base_dir / filename).resolve()
    base_resolved = base_dir.resolve()
    if resolved.parent != base_resolved:
        return None
    return resolved


def create_session(data: Dict[str, Any]) -> Dict[str, Any]:
    now = utc_now()
    with get_conn() as conn:
        conn.execute(
            """INSERT INTO sessions (
                id, original_filename, stored_filename, mime_type, file_size_bytes,
                width, height, expected_category, notes, processing_status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'uploaded', ?, ?)""",
            (
                data["id"],
                data["original_filename"],
                data["stored_filename"],
                data["mime_type"],
                data["file_size_bytes"],
                data["width"],
                data["height"],
                data["expected_category"],
                data.get("notes", ""),
                now,
                now,
            ),
        )
    return get_session(data["id"]) or {}


def save_stage(session_id: str, stage_key: str, payload: Dict[str, Any]) -> None:
    now = utc_now()
    with get_conn() as conn:
        conn.execute(
            """INSERT INTO stage_outputs (session_id, stage_key, payload_json, completed_at)
               VALUES (?, ?, ?, ?)
               ON CONFLICT(session_id, stage_key) DO UPDATE SET
               payload_json = excluded.payload_json,
               completed_at = excluded.completed_at""",
            (session_id, stage_key, json.dumps(payload), now),
        )
        cnt = conn.execute(
            "SELECT COUNT(*) AS c FROM stage_outputs WHERE session_id = ?", (session_id,)
        ).fetchone()["c"]
        status = "completed" if cnt >= 5 else "partial" if cnt > 0 else "uploaded"
        conn.execute(
            "UPDATE sessions SET processing_status = ?, updated_at = ? WHERE id = ?",
            (status, now, session_id),
        )


def _hydrate(row: sqlite3.Row, conn: sqlite3.Connection) -> Dict[str, Any]:
    stages_rows = conn.execute(
        "SELECT stage_key, payload_json FROM stage_outputs WHERE session_id = ?", (row["id"],)
    ).fetchall()
    stage_map = {r["stage_key"]: json.loads(r["payload_json"]) for r in stages_rows}
    reports = conn.execute(
        "SELECT id, session_id, filename, file_size_bytes, created_at FROM reports WHERE session_id = ? ORDER BY created_at DESC",
        (row["id"],),
    ).fetchall()
    keys = ["low_level", "features", "segmentation", "infrastructure_classification", "damage_analysis"]
    return {
        "id": row["id"],
        "originalFilename": row["original_filename"],
        "storedFilename": row["stored_filename"],
        "originalUrl": f"/api/media/uploads/{row['stored_filename']}",
        "mimeType": row["mime_type"],
        "fileSizeBytes": row["file_size_bytes"],
        "width": row["width"],
        "height": row["height"],
        "expectedCategory": row["expected_category"],
        "notes": row["notes"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
        "processingStatus": row["processing_status"],
        "stages": {k: ("completed" if k in stage_map else "not_performed") for k in keys},
        "lowLevel": stage_map.get("low_level"),
        "features": stage_map.get("features"),
        "segmentation": stage_map.get("segmentation"),
        "infrastructureClassification": stage_map.get("infrastructure_classification"),
        "damageAnalysis": stage_map.get("damage_analysis"),
        "reports": [
            {
                "id": r["id"],
                "sessionId": r["session_id"],
                "filename": r["filename"],
                "fileSizeBytes": r["file_size_bytes"],
                "downloadUrl": f"/api/report/download/{r['id']}",
                "createdAt": r["created_at"],
            }
            for r in reports
        ],
    }


def get_session(session_id: str) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
        if not row:
            return None
        return _hydrate(row, conn)


def list_sessions() -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM sessions ORDER BY created_at DESC").fetchall()
        return [_hydrate(r, conn) for r in rows]


def delete_session(session_id: str) -> bool:
    session = get_session(session_id)
    if not session:
        return False
    with get_conn() as conn:
        conn.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
    up = safe_resolve_inside(UPLOADS_DIR, session["storedFilename"])
    if up and up.exists():
        up.unlink(missing_ok=True)
    for f in PROCESSED_DIR.glob(f"{session_id}_*"):
        if f.is_file():
            f.unlink(missing_ok=True)
    for r in session["reports"]:
        rp = safe_resolve_inside(REPORTS_DIR, r["filename"])
        if rp and rp.exists():
            rp.unlink(missing_ok=True)
    return True
