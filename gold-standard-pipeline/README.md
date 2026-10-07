# Gold Standard Pipeline

Builds "Gold Standard" AI Avatar exercise templates from reference videos
instead of a live human performing Training Mode in the browser.

## Why this exists

`copy_avatar_new1` already has a working Training Mode (a trainer
demonstrates an exercise once, live, through the browser) and Coaching
Mode (a student is compared against that saved template in real time —
see `backend/src/services/trainingEngine.js` and `coachingEngine.js`).
The one missing piece was the ML/CV half: something that can produce
that same template from a **video dataset** instead of a live
demonstration, so an exercise only needs training once, ever, and
Coaching Mode is the only thing users interact with day to day.

This folder is that missing piece. It does not modify anything in
`copy_avatar_new1` — it only reads reference videos and writes new rows
into the same SQLite database the existing backend already reads.

## How it works

1. **`extractor.py`** — runs Google MediaPipe Pose (pretrained, 33-point
   BlazePose skeleton — no training needed for this part) over every
   frame of a reference video via OpenCV, producing the same
   `{timestamp, landmarks, angles, velocity, smoothness}` shape the
   browser's live `PoseDetector` produces.
2. **`angles.py`** — computes the same 12 joint angles
   (leftElbow, rightElbow, leftKnee, rightKnee, leftHip, rightHip,
   leftShoulder, rightShoulder, leftAnkle, rightAnkle, spine, neck) with
   the exact formula `poseDetector.ts` uses client-side, including its
   quirks (ankle angles always 0, spine reuses the hip formula) — kept
   intentionally so templates stay apples-to-apples comparable with a
   live student session.
3. **`training_engine.py`** — a line-for-line Python port of
   `trainingEngine.js`'s three modes (`reps` / `hold` / `sequence`),
   fed the extracted frames instead of a live socket stream. Produces
   the identical `ExerciseTemplate` shape: `frames`, `repFrames`,
   `keyAngles`, `peakAngles`, `valleyAngles`, `rangeOfMotion`,
   `symmetryScore`, `targetPose`/`steps`, etc.
4. **`seed_to_db.py`** — inserts the result into the existing
   `exercises` / `exercise_templates` SQLite tables
   (`copy_avatar_new1/backend/data/avatar_buddy.db`), creating the
   `exercises` row if it doesn't exist yet and pointing its
   `template_id` at the new template. The Node backend picks it up on
   its next query — no restart, no code change on that side.

## Setup

Needs a real Python install (3.10 or 3.11 recommended — MediaPipe's
wheel support lags behind the newest Python releases). This sandbox has
no working Python interpreter, so this hasn't been executed here; run it
on your own machine, Replit, or Colab.

```bash
cd gold-standard-pipeline
python -m venv venv
venv\Scripts\activate        # Windows
pip install -r requirements.txt
```

## Usage

```bash
# One video
python build_gold_standard.py --exercise "Squat" --video datasets/raw/squat/clip1.mp4

# A whole folder of clips for the same exercise (frames get concatenated)
python build_gold_standard.py --exercise "Squat" --video datasets/raw/squat/

# Build AND write straight into the app's database in one step
python build_gold_standard.py --exercise "Squat" --video datasets/raw/squat/ --seed

# Seed a previously-built JSON file later, without re-processing video
python seed_to_db.py --exercise "Squat" --template-json templates_output/squat.json
```

See `datasets/README.md` for where to get reference videos for each of
the 9 seeded exercises (Bicep Curl, Squat, Push-up, Lunge, Shoulder
Press, Warrior Pose, Jab-Cross Combo, Front Kick, Hip Hinge Stretch) —
and how to add a new exercise category (edit `exercise_categories.py`).

## Adding a new exercise

1. Add an entry to `DEFAULT_EXERCISES` in `exercise_categories.py` with
   its category (drives which of the 3 modes is used).
2. Drop a reference video in `datasets/raw/<name>/`.
3. Run `build_gold_standard.py --seed`.

No app code changes, no live Training Mode session required.
