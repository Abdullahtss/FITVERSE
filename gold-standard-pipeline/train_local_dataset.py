#!/usr/bin/env python3
"""
Train Gold Standard templates from the local exercise_dataset/Video clips
onto matching catalog variations (see local_exercise_map.json).

New variation names that are not already in the catalog are inserted as
proper picker rows (muscle_group / movement / equipment) so they show up
with a TRAINED badge next to the untrained ones.

Usage:
    python train_local_dataset.py --dry-run
    python train_local_dataset.py
    python train_local_dataset.py --only "Goblet Squat" "Hammer Curls"
    python train_local_dataset.py --skip-trained
"""

from __future__ import annotations

import argparse
import json
import os
import sqlite3
import sys
import time
import uuid
from pathlib import Path

HERE = Path(__file__).parent
MAP_PATH = HERE / "local_exercise_map.json"
VIDEO_ROOT = (HERE / ".." / "exercise_dataset" / "Video").resolve()
OUT_DIR = HERE / "templates_output"
DB_PATH = Path(
    os.environ.get("DB_PATH")
    or (HERE / ".." / "copy_avatar_new1" / "backend" / "data" / "avatar_buddy.db")
).resolve()


def load_entries() -> list[dict]:
    data = json.loads(MAP_PATH.read_text(encoding="utf-8"))
    return data["entries"]


def catalog_row(name: str) -> sqlite3.Row | None:
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    try:
        return conn.execute(
            "SELECT id, name, category, template_id, muscle_group, movement, equipment "
            "FROM exercises WHERE name = ?",
            (name,),
        ).fetchone()
    finally:
        conn.close()


def ensure_exercise(entry: dict) -> str:
    """Return the exercises.id for this variation, inserting a catalog-style
    row when the name is new so it appears in the muscle → movement picker."""
    existing = catalog_row(entry["name"])
    if existing:
        return existing["id"]

    exercise_id = str(uuid.uuid4())
    conn = sqlite3.connect(str(DB_PATH))
    try:
        conn.execute(
            """INSERT INTO exercises
               (id, name, category, description, difficulty, muscle_groups, approved,
                muscle_group, movement, equipment, source, instructions_json)
               VALUES (?, ?, ?, ?, 'beginner', ?, 1, ?, ?, ?, 'local-video', '[]')""",
            (
                exercise_id,
                entry["name"],
                entry.get("category") or "strength",
                f"{entry['name']} - trained from local reference video",
                json.dumps([entry.get("muscle_group") or "other"]),
                entry.get("muscle_group"),
                entry.get("movement"),
                entry.get("equipment"),
            ),
        )
        conn.commit()
        print(f"    inserted catalog row '{entry['name']}' ({exercise_id})")
        return exercise_id
    finally:
        conn.close()


def resolve_videos(entry: dict) -> list[Path]:
    found = []
    missing = []
    for rel in entry["videos"]:
        # Dataset folders are mixed-case (Quad vs bicep); match case-insensitively.
        candidate = VIDEO_ROOT / rel
        if candidate.is_file():
            found.append(candidate)
            continue
        matches = list(VIDEO_ROOT.rglob(Path(rel).name))
        if matches:
            found.append(matches[0])
        else:
            missing.append(rel)
    if missing:
        raise FileNotFoundError("missing clips: " + ", ".join(missing))
    return found


def train_one(entry: dict, sample_every_n: int) -> dict:
    from build_gold_standard import build_template, serialize_template
    from seed_to_db import seed_template

    ensure_exercise(entry)
    row = catalog_row(entry["name"])
    category = (row["category"] if row and row["category"] else None) or entry.get("category") or "strength"

    videos = resolve_videos(entry)
    result = build_template(entry["name"], videos, category, sample_every_n)
    serialized = serialize_template(result)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    slug = "".join(c.lower() if c.isalnum() else "-" for c in entry["name"]).strip("-")
    (OUT_DIR / f"{slug}.json").write_text(json.dumps(serialized, indent=2), encoding="utf-8")

    template_id = seed_template(entry["name"], category, serialized, str(DB_PATH))
    meta = serialized["metadata"]
    return {
        "template_id": template_id,
        "mode": meta["exerciseMode"],
        "reps": serialized["repCount"],
        "frames": len(serialized["frames"]),
        "clips": len(videos),
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", nargs="*", default=None, help="only these catalog names")
    ap.add_argument("--sample-every-n", type=int, default=3, help="process every Nth frame (default 3)")
    ap.add_argument("--skip-trained", action="store_true", help="skip catalog rows that already have a template")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    if not VIDEO_ROOT.exists():
        print(f"[local] video folder not found: {VIDEO_ROOT}", file=sys.stderr)
        sys.exit(1)
    if not DB_PATH.exists():
        print(f"[local] database not found: {DB_PATH}", file=sys.stderr)
        sys.exit(1)

    entries = load_entries()
    if args.only:
        wanted = {o.lower() for o in args.only}
        entries = [e for e in entries if e["name"].lower() in wanted]
        if not entries:
            print("[local] --only matched nothing", file=sys.stderr)
            sys.exit(1)

    print(f"[local] {len(entries)} variation(s) planned, DB={DB_PATH}")
    print(f"[local] videos={VIDEO_ROOT}")

    if args.dry_run:
        for e in entries:
            row = catalog_row(e["name"])
            status = "NEW"
            if row:
                status = "TRAINED" if row["template_id"] else "untrained"
            clips = ", ".join(Path(v).name for v in e["videos"])
            print(f"   {status:9}  {e['name']:55}  [{e['muscle_group']}/{e['movement']}]  {clips}")
        print("[local] dry run, nothing written")
        return

    results, failures, skipped = {}, {}, []
    started = time.time()

    for i, entry in enumerate(entries, start=1):
        name = entry["name"]
        print(f"\n=== [{i}/{len(entries)}] {name} ===")
        try:
            row = catalog_row(name)
            if args.skip_trained and row and row["template_id"]:
                skipped.append(name)
                print("    skip (already trained)")
                continue
            info = train_one(entry, args.sample_every_n)
            results[name] = info
            print(f"    trained: mode={info['mode']} reps={info['reps']} frames={info['frames']} clips={info['clips']}")
        except Exception as exc:
            failures[name] = str(exc)
            print(f"    FAILED: {exc}", file=sys.stderr)

    mins = (time.time() - started) / 60
    print(f"\n[local] done in {mins:.1f} min — {len(results)} trained, {len(failures)} failed, {len(skipped)} skipped")
    for name, info in results.items():
        print(f"   ok   {name:55} {info['mode']:9} reps={info['reps']:<4} frames={info['frames']}")
    for name, err in failures.items():
        print(f"   fail {name:55} {err}")


if __name__ == "__main__":
    main()
