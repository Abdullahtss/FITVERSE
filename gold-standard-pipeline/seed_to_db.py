#!/usr/bin/env python3
"""
Insert/update a Gold Standard template (built by build_gold_standard.py) into
the SAME SQLite database the Node avatar backend reads
(copy_avatar_new1/backend/src/db/database.js) — without touching any of its
source files. This script only ever INSERTs/UPDATEs rows; the coaching
engine on the Node side works completely unchanged.

DB path resolution (first match wins):
  1. --db-path argument
  2. DB_PATH environment variable (same variable name the Node app reads)
  3. ../copy_avatar_new1/backend/data/avatar_buddy.db, relative to this file
"""

from __future__ import annotations

import argparse
import json
import os
import sqlite3
import uuid
from pathlib import Path

from exercise_categories import DEFAULT_EXERCISES, category_for

DEFAULT_DB_PATH = (
    Path(__file__).parent / ".." / "copy_avatar_new1" / "backend" / "data" / "avatar_buddy.db"
).resolve()

# Mirrors createTables() in database.js — only used if the DB doesn't exist
# yet (e.g. seeding templates before the Node backend has ever started).
SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  email       TEXT UNIQUE NOT NULL,
  role        TEXT NOT NULL DEFAULT 'user',
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS exercises (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  category     TEXT NOT NULL,
  description  TEXT,
  difficulty   TEXT NOT NULL DEFAULT 'beginner',
  muscle_groups TEXT NOT NULL DEFAULT '[]',
  trainer_id   TEXT REFERENCES users(id),
  approved     INTEGER NOT NULL DEFAULT 1,
  template_id  TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS exercise_templates (
  id           TEXT PRIMARY KEY,
  exercise_id  TEXT NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  frame_count  INTEGER NOT NULL DEFAULT 0,
  rep_count    INTEGER NOT NULL DEFAULT 0,
  duration_ms  INTEGER NOT NULL DEFAULT 0,
  tempo_sec    REAL NOT NULL DEFAULT 0,
  frames_json  TEXT NOT NULL DEFAULT '[]',
  rep_frames_json TEXT NOT NULL DEFAULT '[]',
  key_angles_json TEXT NOT NULL DEFAULT '[]',
  metadata_json   TEXT NOT NULL DEFAULT '{}',
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
"""


def resolve_db_path(cli_path: str | None) -> Path:
    if cli_path:
        return Path(cli_path)
    if os.environ.get("DB_PATH"):
        return Path(os.environ["DB_PATH"])
    return DEFAULT_DB_PATH


def get_or_create_exercise(conn: sqlite3.Connection, name: str, category: str) -> str:
    row = conn.execute("SELECT id FROM exercises WHERE name = ?", (name,)).fetchone()
    if row:
        return row[0]

    meta = DEFAULT_EXERCISES.get(name, {})
    exercise_id = str(uuid.uuid4())
    conn.execute(
        """INSERT INTO exercises (id, name, category, description, difficulty, muscle_groups, approved)
           VALUES (?, ?, ?, ?, ?, ?, 1)""",
        (
            exercise_id,
            name,
            category,
            f"{name} exercise - standard form",
            meta.get("difficulty", "beginner"),
            json.dumps(meta.get("muscles", [])),
        ),
    )
    print(f"[seed_to_db] Created new exercise row '{name}' ({exercise_id})")
    return exercise_id


def seed_template(exercise_name: str, category: str, template: dict, db_path: str | None = None) -> str:
    """Insert `template` (as produced by build_gold_standard.serialize_template)
    as the Gold Standard for `exercise_name`, creating the exercise row if needed.
    Returns the new exercise_templates.id.
    """
    path = resolve_db_path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)

    conn = sqlite3.connect(str(path))
    try:
        conn.executescript(SCHEMA)
        exercise_id = get_or_create_exercise(conn, exercise_name, category)

        template_id = str(uuid.uuid4())
        conn.execute(
            """INSERT INTO exercise_templates
               (id, exercise_id, frame_count, rep_count, duration_ms, tempo_sec,
                frames_json, rep_frames_json, key_angles_json, metadata_json)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                template_id,
                exercise_id,
                len(template["frames"]),
                template["repCount"],
                int(template["durationMs"]),
                template["tempo"],
                json.dumps(template["frames"]),
                json.dumps(template["repFrames"]),
                json.dumps(template["keyAngles"]),
                json.dumps(template["metadata"]),
            ),
        )
        conn.execute(
            "UPDATE exercises SET template_id = ?, updated_at = datetime('now') WHERE id = ?",
            (template_id, exercise_id),
        )
        conn.commit()
        print(f"[seed_to_db] Seeded template {template_id} for exercise '{exercise_name}' "
              f"({exercise_id}) at {path}")
        return template_id
    finally:
        conn.close()


def main():
    ap = argparse.ArgumentParser(description="Seed a previously-built template JSON into the app database")
    ap.add_argument("--exercise", required=True)
    ap.add_argument("--template-json", required=True, help="Path to a JSON file produced by build_gold_standard.py")
    ap.add_argument("--category", default=None)
    ap.add_argument("--db-path", default=None)
    args = ap.parse_args()

    template = json.loads(Path(args.template_json).read_text())
    category = args.category or category_for(args.exercise)
    seed_template(args.exercise, category, template, args.db_path)


if __name__ == "__main__":
    main()
