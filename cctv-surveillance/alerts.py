"""
Alert model + persistence.

Deliberately uses its own SQLite file (cctv_alerts.db) rather than writing
into copy_avatar_new1's avatar_buddy.db — this service should be able to
run entirely on its own (e.g. on a box physically at the gym, near the
CCTV encoder) without depending on, or risking corrupting, the main app's
database.
"""

import json
import sqlite3
import time
import uuid
from dataclasses import asdict, dataclass, field
from pathlib import Path

DB_PATH = Path(__file__).parent / "cctv_alerts.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS alerts (
  id            TEXT PRIMARY KEY,
  camera_id     TEXT NOT NULL,
  track_id      INTEGER NOT NULL,
  exercise_name TEXT,
  score         REAL NOT NULL,
  flagged_joints TEXT NOT NULL DEFAULT '[]',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_alerts_camera ON alerts(camera_id, created_at);
"""


@dataclass
class Alert:
    camera_id: str
    track_id: int
    exercise_name: str | None
    score: float
    flagged_joints: list[str]
    id: str = field(default_factory=lambda: str(uuid.uuid4()))
    timestamp: float = field(default_factory=time.time)

    def to_dict(self) -> dict:
        return asdict(self)


class AlertLog:
    def __init__(self, db_path: Path = DB_PATH, recent_limit: int = 200):
        self.db_path = db_path
        self.recent_limit = recent_limit
        self._recent: list[Alert] = []
        conn = sqlite3.connect(str(self.db_path))
        conn.executescript(SCHEMA)
        conn.close()

    def record(self, alert: Alert):
        self._recent.append(alert)
        if len(self._recent) > self.recent_limit:
            self._recent.pop(0)

        conn = sqlite3.connect(str(self.db_path))
        try:
            conn.execute(
                """INSERT INTO alerts (id, camera_id, track_id, exercise_name, score, flagged_joints)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (alert.id, alert.camera_id, alert.track_id, alert.exercise_name,
                 alert.score, json.dumps(alert.flagged_joints)),
            )
            conn.commit()
        finally:
            conn.close()

    def recent(self, limit: int = 50) -> list[dict]:
        return [a.to_dict() for a in self._recent[-limit:]][::-1]
