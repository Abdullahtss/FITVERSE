"""
Maps exercise names to categories, matching the defaults seeded by
copy_avatar_new1/backend/src/db/database.js (seedDefaultExercises).

Category decides which GoldStandardBuilder mode is used:
  strength/cardio/martial_arts/dance/custom -> 'reps'
  stretching                                -> 'hold'
  yoga/boxing                                -> 'sequence'

Add new exercises here as you add reference videos for them — the name
is matched case-insensitively against `exercises.name` in the database
(or a new exercise row is created if it doesn't exist yet).

Dataset coverage status (confirmed 2026-08-08 by browsing the actual
downloaded dataset at ~/.cache/kagglehub/datasets/hasyimabdillah/
workoutfitness-video/versions/5 — the folder list differs from what
secondhand sources described, see datasets/README.md):
  READY    -> a matching folder exists in the downloaded dataset
  DEFERRED -> no usable public dataset found; needs one recorded clip
              before build_gold_standard.py has anything to process
"""

DEFAULT_EXERCISES = {
    "Bicep Curl":        {"category": "strength",     "difficulty": "beginner",     "muscles": ["biceps", "forearms"],        "dataset_status": "ready"},    # "barbell biceps curl"
    "Squat":             {"category": "strength",     "difficulty": "beginner",     "muscles": ["quads", "glutes", "hamstrings"], "dataset_status": "ready"}, # "squat"
    "Push-up":           {"category": "strength",     "difficulty": "intermediate", "muscles": ["chest", "triceps", "shoulders"], "dataset_status": "ready"}, # "push-up"
    "Lunge":             {"category": "strength",     "difficulty": "beginner",     "muscles": ["quads", "glutes", "calves"],  "dataset_status": "deferred"}, # no lunge folder in this dataset
    "Shoulder Press":    {"category": "strength",     "difficulty": "intermediate", "muscles": ["shoulders", "triceps"],       "dataset_status": "ready"},    # "shoulder press"
    "Warrior Pose":      {"category": "yoga",         "difficulty": "beginner",     "muscles": ["hips", "quads", "core"],      "dataset_status": "deferred"},
    "Jab-Cross Combo":   {"category": "boxing",       "difficulty": "intermediate", "muscles": ["shoulders", "core", "legs"],  "dataset_status": "deferred"},
    "Front Kick":        {"category": "martial_arts", "difficulty": "intermediate", "muscles": ["quads", "hip_flexors"],       "dataset_status": "deferred"},
    "Hip Hinge Stretch": {"category": "stretching",   "difficulty": "beginner",     "muscles": ["hamstrings", "lower_back"],   "dataset_status": "ready"},    # "deadlift" + "romanian deadlift"
}


def category_for(exercise_name: str) -> str:
    entry = DEFAULT_EXERCISES.get(exercise_name)
    if entry:
        return entry["category"]
    raise KeyError(
        f"Unknown exercise '{exercise_name}'. Add it to DEFAULT_EXERCISES in "
        f"exercise_categories.py (or pass --category explicitly)."
    )
