#!/usr/bin/env python3
"""
One command to go from "no templates" to "22 trained exercise variations".

Downloads the Kaggle Workout/Exercises Video dataset, copies the relevant clips
into datasets/raw/, builds a Gold Standard template per exercise, and seeds each
template onto the matching *catalog variation* named in kaggle_exercise_map.json
(so "barbell biceps curl" trains "Barbell Curl", not a new generic exercise).

Requires a Kaggle account. Set credentials once:
    setx KAGGLE_USERNAME "your-username"
    setx KAGGLE_KEY "your-api-key"
  or drop kaggle.json at %USERPROFILE%\\.kaggle\\kaggle.json

Usage:
    python fetch_and_train_kaggle.py                      # all 22, 8 clips each
    python fetch_and_train_kaggle.py --limit 4            # faster pass
    python fetch_and_train_kaggle.py --only "squat" "plank"
    python fetch_and_train_kaggle.py --skip-download      # reuse datasets/raw/
    python fetch_and_train_kaggle.py --dry-run            # plan only
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import sqlite3
import sys
import time
from pathlib import Path

HERE = Path(__file__).parent
MAP_PATH = HERE / "kaggle_exercise_map.json"
RAW_DIR = HERE / "datasets" / "raw"
OUT_DIR = HERE / "templates_output"
DB_PATH = Path(
    os.environ.get("DB_PATH")
    or (HERE / ".." / "copy_avatar_new1" / "backend" / "data" / "avatar_buddy.db")
).resolve()

VIDEO_EXTS = {".mp4", ".mov", ".avi", ".mkv", ".webm"}
DATASET = "hasyimabdillah/workoutfitness-video"


def slugify(name: str) -> str:
    import re
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def load_map() -> dict[str, str]:
    data = json.loads(MAP_PATH.read_text(encoding="utf-8"))
    return data["map"]


def catalog_category(exercise_name: str) -> str | None:
    """Read the engine category straight off the catalog row so we never hit
    exercise_categories.py's 9-name whitelist."""
    if not DB_PATH.exists():
        return None
    conn = sqlite3.connect(str(DB_PATH))
    try:
        row = conn.execute(
            "SELECT category FROM exercises WHERE name = ?", (exercise_name,)
        ).fetchone()
        return row[0] if row else None
    finally:
        conn.close()


def download_dataset() -> Path:
    if not (os.environ.get("KAGGLE_USERNAME") and os.environ.get("KAGGLE_KEY")) \
            and not (Path.home() / ".kaggle" / "kaggle.json").exists():
        print(
            "\n[fetch] No Kaggle credentials found.\n"
            "        Create an API token at https://www.kaggle.com/settings -> Account -> Create New Token\n"
            "        then either save kaggle.json to %USERPROFILE%\\.kaggle\\ or run:\n"
            '          setx KAGGLE_USERNAME "your-username"\n'
            '          setx KAGGLE_KEY "your-api-key"\n'
            "        and open a new terminal.\n",
            file=sys.stderr,
        )
        sys.exit(2)

    import kagglehub
    print(f"[fetch] Downloading {DATASET} (this is several GB on first run)…")
    path = Path(kagglehub.dataset_download(DATASET))
    print(f"[fetch] Dataset at {path}")
    return path


def find_source_folder(root: Path, folder: str) -> Path | None:
    """Dataset versions nest differently; match the folder name case-insensitively."""
    target = folder.lower()
    for candidate in root.rglob("*"):
        if candidate.is_dir() and candidate.name.lower() == target:
            return candidate
    return None


def stage_clips(src: Path, folder: str, limit: int) -> tuple[Path, int]:
    dest = RAW_DIR / slugify(folder)
    dest.mkdir(parents=True, exist_ok=True)

    clips = sorted(f for f in src.iterdir() if f.suffix.lower() in VIDEO_EXTS)[:limit]
    copied = 0
    for clip in clips:
        target = dest / clip.name
        if not target.exists():
            shutil.copy2(clip, target)
        copied += 1
    return dest, copied


def train_one(exercise_name: str, video_dir: Path, category: str, sample_every_n: int) -> dict:
    from build_gold_standard import build_template, serialize_template, gather_videos
    from seed_to_db import seed_template

    videos = gather_videos(str(video_dir))
    if not videos:
        raise RuntimeError(f"no video files in {video_dir}")

    result = build_template(exercise_name, videos, category, sample_every_n)
    serialized = serialize_template(result)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / f"{slugify(exercise_name)}.json").write_text(json.dumps(serialized, indent=2))

    template_id = seed_template(exercise_name, category, serialized, str(DB_PATH))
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
    ap.add_argument("--limit", type=int, default=8, help="clips per exercise (default 8)")
    ap.add_argument("--only", nargs="*", default=None, help="only these Kaggle folder names")
    ap.add_argument("--skip-download", action="store_true", help="reuse whatever is already in datasets/raw/")
    ap.add_argument("--sample-every-n", type=int, default=2, help="process every Nth video frame (default 2)")
    ap.add_argument("--dry-run", action="store_true", help="show the plan, train nothing")
    args = ap.parse_args()

    mapping = load_map()
    if args.only:
        wanted = {o.lower() for o in args.only}
        mapping = {k: v for k, v in mapping.items() if k.lower() in wanted}
        if not mapping:
            print(f"[fetch] --only matched nothing. Known folders: {', '.join(load_map())}", file=sys.stderr)
            sys.exit(1)

    print(f"[fetch] {len(mapping)} exercise(s) planned, {args.limit} clip(s) each, DB={DB_PATH}")

    missing_category = [name for name in mapping.values() if catalog_category(name) is None]
    if missing_category:
        print(
            "[fetch] These catalog exercises are missing. Run "
            "`node copy_avatar_new1/backend/scripts/import-catalog.js` first:\n   "
            + "\n   ".join(missing_category),
            file=sys.stderr,
        )
        sys.exit(1)

    root = None
    if not args.skip_download:
        root = download_dataset()

    if args.dry_run:
        for folder, name in mapping.items():
            print(f"   {folder:22} -> {name}  [{catalog_category(name)}]")
        print("[fetch] dry run, nothing written")
        return

    results, failures = {}, {}
    started = time.time()

    for i, (folder, exercise_name) in enumerate(mapping.items(), start=1):
        print(f"\n=== [{i}/{len(mapping)}] {folder} -> {exercise_name} ===")
        try:
            video_dir = RAW_DIR / slugify(folder)
            if root is not None:
                src = find_source_folder(root, folder)
                if src is None:
                    raise RuntimeError(f"folder '{folder}' not found in downloaded dataset")
                video_dir, copied = stage_clips(src, folder, args.limit)
                print(f"    staged {copied} clip(s) -> {video_dir}")
            elif not video_dir.exists():
                raise RuntimeError(f"{video_dir} missing (drop clips there or omit --skip-download)")

            info = train_one(exercise_name, video_dir, catalog_category(exercise_name), args.sample_every_n)
            results[exercise_name] = info
            print(f"    trained: mode={info['mode']} reps={info['reps']} frames={info['frames']}")
        except Exception as exc:  # keep going; one bad folder shouldn't stop the batch
            failures[exercise_name] = str(exc)
            print(f"    FAILED: {exc}", file=sys.stderr)

    mins = (time.time() - started) / 60
    print(f"\n[fetch] done in {mins:.1f} min — {len(results)} trained, {len(failures)} failed")
    for name, info in results.items():
        print(f"   ok   {name:44} {info['mode']:9} reps={info['reps']:<4} frames={info['frames']}")
    for name, err in failures.items():
        print(f"   fail {name:44} {err}")


if __name__ == "__main__":
    main()
