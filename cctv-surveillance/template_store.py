"""
Loads Gold Standard exercise templates (built by ../gold-standard-pipeline)
out of the same SQLite database the Node avatar backend reads — read-only
here, nothing in copy_avatar_new1 or gold-standard-pipeline is touched.
"""

import json
import os
import sqlite3
import time
from pathlib import Path

DEFAULT_DB_PATH = (
    Path(__file__).parent / ".." / "copy_avatar_new1" / "backend" / "data" / "avatar_buddy.db"
).resolve()


class TemplateStore:
    def __init__(self, db_path: str | None = None):
        self.db_path = Path(db_path) if db_path else Path(os.environ.get("DB_PATH", DEFAULT_DB_PATH))
        self.templates: dict[str, dict] = {}  # exercise_name -> {category, metadata}
        self._last_loaded = 0.0
        self.reload()

    def reload(self):
        if not self.db_path.exists():
            print(f"[TemplateStore] WARNING: DB not found at {self.db_path} — no templates loaded yet")
            self.templates = {}
            return

        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        try:
            rows = conn.execute(
                """SELECT e.name AS exercise_name, e.category, t.metadata_json
                   FROM exercises e
                   JOIN exercise_templates t ON e.template_id = t.id"""
            ).fetchall()
        finally:
            conn.close()

        templates = {}
        for r in rows:
            try:
                meta = json.loads(r["metadata_json"])
            except (TypeError, json.JSONDecodeError):
                continue
            templates[r["exercise_name"]] = {"category": r["category"], "metadata": meta}

        self.templates = templates
        self._last_loaded = time.time()
        print(f"[TemplateStore] Loaded {len(templates)} exercise template(s) from {self.db_path}")

    def get(self, exercise_name: str) -> dict | None:
        return self.templates.get(exercise_name)

    def all(self) -> dict[str, dict]:
        return self.templates

    def maybe_reload(self, min_interval_sec: float = 30.0):
        """Cheap polling refresh so newly-seeded templates show up without a restart."""
        if time.time() - self._last_loaded > min_interval_sec:
            self.reload()
