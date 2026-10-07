# Reference exercise video datasets

Originally scoped by web search on 2026-08-06, then corrected on
2026-08-08 by actually browsing the downloaded dataset — the real folder
list differs from what secondhand sources (Medium article) described.

## Covered now — Kaggle "Workout/Exercises Video"

`kaggle.com/datasets/hasyimabdillah/workoutfitness-video`

Free, real video clips (not just still images), organized in per-exercise
folders. Actual folders in dataset version 5 (confirmed by listing
`~/.cache/kagglehub/datasets/hasyimabdillah/workoutfitness-video/versions/5`):
`barbell biceps curl`, `bench press`, `chest fly machine`, `deadlift`,
`decline bench press`, `hammer curl`, `hip thrust`, `incline bench press`,
`lat pulldown`, `lateral raise`, `leg extension`, `leg raises`, `plank`,
`pull Up`, `push-up`, `romanian deadlift`, `russian twist`,
`shoulder press`, `squat`, `t bar row`, `tricep Pushdown`, `tricep dips`.

Maps to FitVerse's seeded exercises as:

| FitVerse exercise   | Dataset folder                          |
|----------------------|-----------------------------------------|
| Bicep Curl            | `barbell biceps curl` (62 clips)        |
| Squat                 | `squat` (29 clips)                      |
| Push-up               | `push-up` (56 clips)                    |
| Shoulder Press        | `shoulder press` (17 clips)             |
| Hip Hinge Stretch     | `deadlift` + `romanian deadlift` (32 + 14 clips, same hip-hinge pattern) |

**Lunge is not in this dataset** — moved to Deferred below (it was
previously listed as covered based on a secondhand description that
turned out to be wrong).

Download (needs a free Kaggle account):

```bash
pip install kagglehub
python -c "import kagglehub; print(kagglehub.dataset_download('hasyimabdillah/workoutfitness-video'))"
```

That prints a local folder — copy the relevant subfolders into
`datasets/raw/<exercise-name>/` here, matching the table above, then:

```bash
python build_gold_standard.py --exercise "Bicep Curl"      --video datasets/raw/bicep-curl/      --seed
python build_gold_standard.py --exercise "Squat"           --video datasets/raw/squat/           --seed
python build_gold_standard.py --exercise "Push-up"         --video datasets/raw/push-up/         --seed
python build_gold_standard.py --exercise "Shoulder Press"  --video datasets/raw/shoulder-press/  --seed
python build_gold_standard.py --exercise "Hip Hinge Stretch" --video datasets/raw/hip-hinge-stretch/ --seed
```

`--seed` writes straight into the same SQLite DB the existing Node avatar
backend reads (`copy_avatar_new1/backend/data/avatar_buddy.db`) — each
exercise picks up a Gold Standard template with zero live "Training Mode"
session required.

## Deferred — no usable public dataset found

- **Lunge** — no matching folder in this dataset after all (see above).
- **Warrior Pose** (yoga) — academic datasets exist (3DYoga90, 3D-Yoga)
  but are research-paper-gated, not a plain download.
- **Jab-Cross Combo**, **Front Kick** — closest real options are
  Kinetics-700 (YouTube-ID-only, no raw files, many links now dead) or
  lab datasets like MHAD/CMU Panoptic (heavy setup for one exercise).

The exercise rows already exist in the app (seeded by `database.js`),
they just won't have a `template_id` until one of these gets a template
built. Fastest path when you want one covered: film ~10 seconds of one
clean demonstration yourself — the pipeline treats a self-recorded clip
exactly the same as a dataset video:

```bash
python build_gold_standard.py --exercise "Lunge" --video datasets/raw/lunge/my_clip.mp4 --seed
```

## Folder convention

```
datasets/raw/
  bicep-curl/clip1.mp4  clip2.mp4  ...
  squat/clip1.mp4  ...
  push-up/clip1.mp4  ...
  shoulder-press/clip1.mp4  ...
  hip-hinge-stretch/clip1.mp4  ...  (deadlift + romanian deadlift clips combined)
```
