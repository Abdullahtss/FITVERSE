#!/usr/bin/env python3
"""
Build a Gold Standard ExerciseTemplate from one or more reference videos.

Usage:
    python build_gold_standard.py --exercise "Squat" --video datasets/raw/squat/pro_1.mp4
    python build_gold_standard.py --exercise "Squat" --video datasets/raw/squat/        # whole folder
    python build_gold_standard.py --exercise "Squat" --video datasets/raw/squat/ --seed  # also write to the app DB

Output: templates_output/<exercise-slug>.json (an ExerciseTemplate-shaped
JSON, matching copy_avatar_new1's shared/types ExerciseTemplate).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from extractor import extract_frames, PoseFrame
from training_engine import GoldStandardBuilder
from exercise_categories import category_for

VIDEO_EXTS = {".mp4", ".mov", ".avi", ".mkv", ".webm"}


def slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def gather_videos(video_arg: str) -> list[Path]:
    p = Path(video_arg)
    if p.is_dir():
        return sorted(f for f in p.iterdir() if f.suffix.lower() in VIDEO_EXTS)
    if p.is_file():
        return [p]
    raise FileNotFoundError(f"No such video file or folder: {video_arg}")


def build_template(exercise_name: str, video_paths: list[Path], category: str | None, sample_every_n: int) -> dict:
    category = category or category_for(exercise_name)
    builder = GoldStandardBuilder(exercise_id="pending", category=category)

    time_offset = 0.0
    total_frames = 0
    for video_path in video_paths:
        print(f"[build_gold_standard] Processing {video_path} ...")
        frames = extract_frames(str(video_path), sample_every_n=sample_every_n)
        if not frames:
            print(f"  ! No pose detected in {video_path}, skipping")
            continue
        for f in frames:
            f.timestamp += time_offset
            builder.add_frame(f)
        time_offset = frames[-1].timestamp + 33.0  # ~1 frame gap between clips
        total_frames += len(frames)
        print(f"  -> {len(frames)} frames processed")

    if total_frames == 0:
        raise RuntimeError(f"No usable pose frames extracted for '{exercise_name}' from {video_paths}")

    result = builder.finalize()
    result["exerciseName"] = exercise_name
    return result


def frames_to_json(frames: list[PoseFrame]) -> list[dict]:
    return [f.to_json() for f in frames]


def rep_frames_to_json(rep_frames: list[list[PoseFrame]]) -> list[list[dict]]:
    return [[f.to_json(include_landmarks=True) for f in rep] for rep in rep_frames]


def serialize_template(result: dict) -> dict:
    return {
        **{k: v for k, v in result.items() if k not in ("frames", "repFrames")},
        "frames": frames_to_json(result["frames"]),
        "repFrames": rep_frames_to_json(result["repFrames"]),
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--exercise", required=True, help='Exercise name, e.g. "Squat" (must match an entry '
                                                        "in exercise_categories.py unless --category is given)")
    ap.add_argument("--video", required=True, help="Path to a reference video file, or a folder of clips")
    ap.add_argument("--category", default=None, help="Override auto-detected category "
                                                       "(strength/cardio/yoga/martial_arts/boxing/stretching/dance/custom)")
    ap.add_argument("--out", default=None, help="Output JSON path (default: templates_output/<slug>.json)")
    ap.add_argument("--sample-every-n", type=int, default=1, help="Process every Nth frame (speeds up long videos)")
    ap.add_argument("--seed", action="store_true", help="Also insert/update this template in the app's SQLite DB")
    args = ap.parse_args()

    video_paths = gather_videos(args.video)
    if not video_paths:
        print(f"No video files found under {args.video}", file=sys.stderr)
        sys.exit(1)

    result = build_template(args.exercise, video_paths, args.category, args.sample_every_n)
    serialized = serialize_template(result)

    out_path = Path(args.out) if args.out else Path(__file__).parent / "templates_output" / f"{slugify(args.exercise)}.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(serialized, indent=2))

    meta = serialized["metadata"]
    print(f"\n✅ Template built for '{args.exercise}'")
    print(f"   mode={meta['exerciseMode']}  reps/steps={serialized['repCount']}  "
          f"frames={len(serialized['frames'])}  tempo={serialized['tempo']:.2f}s")
    print(f"   symmetryScore={meta['symmetryScore']:.1f}  avgVelocity={meta['avgVelocity']:.4f}")
    print(f"   Saved -> {out_path}")

    if args.seed:
        from seed_to_db import seed_template
        seed_template(args.exercise, category_for(args.exercise) if not args.category else args.category, serialized)


if __name__ == "__main__":
    main()
