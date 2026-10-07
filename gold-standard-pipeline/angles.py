"""
Joint angle computation.

This is a line-for-line port of computeJointAngles() in
copy_avatar_new1/frontend/src/lib/pose/poseDetector.ts, so that a template
built from an offline dataset video is directly comparable to angles
computed live in the browser during a Coaching Mode session.

Landmark indices follow the standard MediaPipe Pose 33-point layout, which
is also the layout poseDetector.ts maps its 17 MoveNet keypoints into.
"""

from __future__ import annotations

import math
from typing import TypedDict


class Landmark(TypedDict):
    x: float
    y: float
    z: float
    visibility: float


EMPTY_LM: Landmark = {"x": 0.0, "y": 0.0, "z": 0.0, "visibility": 0.0}

# MediaPipe Pose landmark indices (subset actually used for angles)
NOSE = 0
LEFT_SHOULDER, RIGHT_SHOULDER = 11, 12
LEFT_ELBOW, RIGHT_ELBOW = 13, 14
LEFT_WRIST, RIGHT_WRIST = 15, 16
LEFT_HIP, RIGHT_HIP = 23, 24
LEFT_KNEE, RIGHT_KNEE = 25, 26
LEFT_ANKLE, RIGHT_ANKLE = 27, 28

JOINT_NAMES = [
    "leftElbow", "rightElbow", "leftKnee", "rightKnee",
    "leftHip", "rightHip", "leftShoulder", "rightShoulder",
    "leftAnkle", "rightAnkle", "spine", "neck",
]


def _get(landmarks: list[Landmark], idx: int) -> Landmark:
    if idx < 0 or idx >= len(landmarks) or landmarks[idx] is None:
        return EMPTY_LM
    return landmarks[idx]


def angle_between(a: Landmark, b: Landmark, c: Landmark) -> float:
    """Angle at vertex b, between rays b->a and b->c, in degrees (2D, matches poseDetector.ts)."""
    if a is None or b is None or c is None:
        return 0.0
    if (a.get("visibility", 0) or 0) < 0.2 or (b.get("visibility", 0) or 0) < 0.2 or (c.get("visibility", 0) or 0) < 0.2:
        return 0.0

    bax, bay = a["x"] - b["x"], a["y"] - b["y"]
    bcx, bcy = c["x"] - b["x"], c["y"] - b["y"]
    dot = bax * bcx + bay * bcy
    mag_a = math.hypot(bax, bay)
    mag_c = math.hypot(bcx, bcy)
    if not mag_a or not mag_c:
        return 0.0

    cos_angle = max(-1.0, min(1.0, dot / (mag_a * mag_c)))
    return math.degrees(math.acos(cos_angle))


def compute_joint_angles(landmarks: list[Landmark]) -> dict[str, float]:
    """
    Mirrors computeJointAngles() in poseDetector.ts exactly, including its
    two quirks (kept intentionally, so live coaching sessions stay
    comparable to dataset-built templates):

      - leftAnkle/rightAnkle always resolve to 0: the browser's MoveNet
        mapping has no foot-index landmark, so the third point is a
        zero-visibility placeholder that always fails the visibility gate.
      - spine reuses the exact same three points as leftHip.
    """
    g = lambda i: _get(landmarks, i)  # noqa: E731
    return {
        "leftElbow":     angle_between(g(LEFT_SHOULDER), g(LEFT_ELBOW), g(LEFT_WRIST)),
        "rightElbow":    angle_between(g(RIGHT_SHOULDER), g(RIGHT_ELBOW), g(RIGHT_WRIST)),
        "leftKnee":      angle_between(g(LEFT_HIP), g(LEFT_KNEE), g(LEFT_ANKLE)),
        "rightKnee":     angle_between(g(RIGHT_HIP), g(RIGHT_KNEE), g(RIGHT_ANKLE)),
        "leftHip":       angle_between(g(LEFT_SHOULDER), g(LEFT_HIP), g(LEFT_KNEE)),
        "rightHip":      angle_between(g(RIGHT_SHOULDER), g(RIGHT_HIP), g(RIGHT_KNEE)),
        "leftShoulder":  angle_between(g(LEFT_ELBOW), g(LEFT_SHOULDER), g(LEFT_HIP)),
        "rightShoulder": angle_between(g(RIGHT_ELBOW), g(RIGHT_SHOULDER), g(RIGHT_HIP)),
        "leftAnkle":     angle_between(g(LEFT_KNEE), g(LEFT_ANKLE), EMPTY_LM),
        "rightAnkle":    angle_between(g(RIGHT_KNEE), g(RIGHT_ANKLE), EMPTY_LM),
        "spine":         angle_between(g(LEFT_SHOULDER), g(LEFT_HIP), g(LEFT_KNEE)),
        "neck":          angle_between(g(LEFT_SHOULDER), g(NOSE), g(RIGHT_SHOULDER)),
    }
