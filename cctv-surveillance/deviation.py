"""
Compares a live person's joint angles against a Gold Standard template and
decides whether their form has crossed into "flag a trainer" territory.

This mirrors the spirit of copy_avatar_new1's coachingEngine.js (same
angle-tolerance thresholds — 15deg warning / 30deg error, from
shared/constants/index.ts ANGLE_THRESHOLDS) but is deliberately simpler:
Coaching Mode gives a student rep-by-rep feedback; Passive/CCTV mode
(per the FYP's Table 4.6, "AI-Triggered Trainer Intervention via CCTV")
only needs a coarse "is this specific person's form currently bad enough,
for long enough, to page a human" signal.
"""

import time
from dataclasses import dataclass, field

WARNING_TOLERANCE_DEG = 15
ERROR_TOLERANCE_DEG = 30

# How many consecutive bad-form samples (per person) before we actually
# raise an alert. Prevents one occluded/misread frame from paging a
# trainer over nothing.
SUSTAINED_FRAMES_REQUIRED = 15
# Once alerted, don't re-alert for the same person again until this many
# seconds pass, even if they're still out of form.
ALERT_COOLDOWN_SEC = 45


@dataclass
class DeviationResult:
    score: float                       # 0-100, 100 = perfect form
    flagged_joints: list[str]
    severity: str                      # 'ok' | 'warning' | 'critical'
    coverage: int = 0                  # how many joints actually had comparable data


def _reps_deviation(live_angles: dict, meta: dict) -> DeviationResult:
    peak = meta.get("peakAngles") or {}
    valley = meta.get("valleyAngles") or {}
    flagged, diffs = [], []

    for joint, live_val in live_angles.items():
        if not live_val:
            continue
        p, v = peak.get(joint), valley.get(joint)
        if p is None or v is None:
            continue
        lo, hi = min(p, v), max(p, v)
        if live_val < lo:
            diff = lo - live_val
        elif live_val > hi:
            diff = live_val - hi
        else:
            diff = 0.0
        diffs.append(diff)
        if diff > ERROR_TOLERANCE_DEG:
            flagged.append(joint)

    return _score_from_diffs(diffs, flagged)


def _hold_deviation(live_angles: dict, meta: dict) -> DeviationResult:
    target = meta.get("targetPose") or {}
    std_dev = meta.get("jointStdDev") or {}
    flagged, diffs = [], []

    for joint, live_val in live_angles.items():
        if not live_val:
            continue
        t = target.get(joint)
        if t is None:
            continue
        tolerance = max(WARNING_TOLERANCE_DEG, (std_dev.get(joint) or 10) * 2)
        diff = max(0.0, abs(live_val - t) - tolerance)
        diffs.append(diff)
        if diff > ERROR_TOLERANCE_DEG:
            flagged.append(joint)

    return _score_from_diffs(diffs, flagged)


def _sequence_deviation(live_angles: dict, meta: dict) -> DeviationResult:
    steps = meta.get("steps") or []
    if not steps:
        return DeviationResult(score=100.0, flagged_joints=[], severity="ok")

    # Nearest-step match, same idea as coachingEngine.js's _findNearestStep
    best_step, best_dist = None, float("inf")
    for step in steps:
        target = step.get("targetAngles") or {}
        joints = [j for j in target if (live_angles.get(j) or 0) > 0 and (target.get(j) or 0) > 0]
        if not joints:
            continue
        dist = sum(abs((live_angles.get(j) or 0) - target[j]) for j in joints) / len(joints)
        if dist < best_dist:
            best_dist, best_step = dist, step

    if best_step is None:
        return DeviationResult(score=100.0, flagged_joints=[], severity="ok")

    target = best_step.get("targetAngles") or {}
    std_dev = best_step.get("jointStdDev") or {}
    flagged, diffs = [], []
    for joint, live_val in live_angles.items():
        if not live_val:
            continue
        t = target.get(joint)
        if t is None:
            continue
        tolerance = max(WARNING_TOLERANCE_DEG, (std_dev.get(joint) or 10) * 2)
        diff = max(0.0, abs(live_val - t) - tolerance)
        diffs.append(diff)
        if diff > ERROR_TOLERANCE_DEG:
            flagged.append(joint)

    return _score_from_diffs(diffs, flagged)


def _score_from_diffs(diffs: list[float], flagged: list[str]) -> DeviationResult:
    if not diffs:
        # No comparable joints at all — not "perfect form", just no data.
        # coverage=0 tells best_matching_exercise() to never treat this as
        # a real match, no matter how high the (meaningless) score is.
        return DeviationResult(score=100.0, flagged_joints=[], severity="ok", coverage=0)
    avg_diff = sum(diffs) / len(diffs)
    score = max(0.0, min(100.0, 100.0 - avg_diff))
    if flagged:
        severity = "critical"
    elif avg_diff > 0:
        severity = "warning"
    else:
        severity = "ok"
    return DeviationResult(score=round(score, 1), flagged_joints=flagged, severity=severity, coverage=len(diffs))


def evaluate(live_angles: dict, template: dict) -> DeviationResult:
    """template = {'category': ..., 'metadata': {...}} as returned by TemplateStore.get()."""
    meta = template["metadata"]
    mode = meta.get("exerciseMode", "reps")
    if mode == "hold":
        return _hold_deviation(live_angles, meta)
    if mode == "sequence":
        return _sequence_deviation(live_angles, meta)
    return _reps_deviation(live_angles, meta)


MIN_COVERAGE_FOR_MATCH = 3  # need at least this many comparable joints to trust a match


def best_matching_exercise(live_angles: dict, templates: dict[str, dict]) -> tuple[str | None, dict | None]:
    """When a camera isn't pinned to one exercise, pick whichever template's
    peak/valley/target range the live pose currently sits closest to.

    Ranks by joint coverage first, then score — a template that shares no
    comparable joints with the live pose scores a meaningless 100 (nothing
    to disagree on), so coverage guards against that always "winning".
    """
    best_name, best_template = None, None
    best_key = (-1, -1.0)  # (coverage, score)
    for name, template in templates.items():
        result = evaluate(live_angles, template)
        if result.coverage < MIN_COVERAGE_FOR_MATCH:
            continue
        key = (result.coverage, result.score)
        if key > best_key:
            best_key = key
            best_name, best_template = name, template
    return best_name, best_template


@dataclass
class _TrackState:
    bad_streak: int = 0
    last_alert_ts: float = 0.0


class DeviationTracker:
    """Per-person (per YOLO track_id) sustained-deviation state, so a single
    bad frame doesn't page a trainer, and a person already flagged doesn't
    spam alerts every frame while they keep the bad posture."""

    def __init__(self):
        self._state: dict[int, _TrackState] = {}

    def update(self, track_id: int, result: DeviationResult) -> bool:
        """Returns True exactly when a NEW alert should fire for this person."""
        state = self._state.setdefault(track_id, _TrackState())

        if result.severity == "critical":
            state.bad_streak += 1
        else:
            state.bad_streak = 0
            return False

        now = time.time()
        if state.bad_streak >= SUSTAINED_FRAMES_REQUIRED and (now - state.last_alert_ts) > ALERT_COOLDOWN_SEC:
            state.last_alert_ts = now
            return True
        return False

    def forget(self, track_id: int):
        self._state.pop(track_id, None)
