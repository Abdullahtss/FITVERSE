"""
Video -> pose-frame extractor.

Runs Google MediaPipe Pose (33-point BlazePose, pretrained — no training
required) over every frame of a reference exercise video and yields the
same PoseFrame shape (timestamp, landmarks, angles, velocity, smoothness)
that the browser's live PoseDetector produces frame-by-frame during a real
session (see copy_avatar_new1/frontend/src/lib/pose/poseDetector.ts).

This is the piece that lets a downloaded/recorded video stand in for a
live human "Training Mode" demonstration.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from pathlib import Path

import cv2
import mediapipe as mp

from angles import compute_joint_angles, Landmark

# mediapipe >=0.10.21 / 1.x dropped the legacy mp.solutions.pose API in
# favor of the Tasks API. This uses PoseLandmarker with a downloaded
# .task model bundle (see models/pose_landmarker_full.task).
BaseOptions = mp.tasks.BaseOptions
PoseLandmarker = mp.tasks.vision.PoseLandmarker
PoseLandmarkerOptions = mp.tasks.vision.PoseLandmarkerOptions
VisionRunningMode = mp.tasks.vision.RunningMode

MODEL_PATH = Path(__file__).parent / "models" / "pose_landmarker_full.task"


@dataclass
class PoseFrame:
    timestamp: float                 # ms, video-relative
    landmarks: list[Landmark]
    angles: dict[str, float]
    velocity: float = 0.0
    smoothness: float = 1.0

    def to_json(self, include_landmarks: bool = True) -> dict:
        out = {
            "timestamp": self.timestamp,
            "angles": self.angles,
            "velocity": self.velocity,
            "smoothness": self.smoothness,
        }
        if include_landmarks:
            out["landmarks"] = self.landmarks
        return out


def _landmarks_from_result(result) -> list[Landmark]:
    """result is a PoseLandmarkerResult; result.pose_landmarks is a list
    of per-person landmark lists (we only ever want the first/primary
    person for a reference-video demonstration)."""
    if not result.pose_landmarks:
        return [dict(x=0.0, y=0.0, z=0.0, visibility=0.0) for _ in range(33)]
    lm = []
    for p in result.pose_landmarks[0]:
        lm.append({"x": p.x, "y": p.y, "z": p.z, "visibility": p.visibility if p.visibility is not None else 1.0})
    return lm


def _velocity(prev: list[Landmark] | None, cur: list[Landmark], dt_sec: float) -> float:
    if not prev or dt_sec <= 0:
        return 0.0
    total, count = 0.0, 0
    for i in range(min(len(prev), len(cur))):
        if (cur[i].get("visibility", 0) or 0) < 0.3:
            continue
        dx = cur[i]["x"] - prev[i]["x"]
        dy = cur[i]["y"] - prev[i]["y"]
        total += math.hypot(dx, dy)
        count += 1
    return (total / count / dt_sec) if count else 0.0


def _smoothness(buffer: list[list[Landmark]]) -> float:
    if len(buffer) < 3:
        return 1.0
    prev2, prev1, cur = buffer[-3], buffer[-2], buffer[-1]
    total_jerk, count = 0.0, 0
    for i in range(min(len(prev2), len(prev1), len(cur))):
        if (cur[i].get("visibility", 0) or 0) < 0.3:
            continue
        v1x, v1y = prev1[i]["x"] - prev2[i]["x"], prev1[i]["y"] - prev2[i]["y"]
        v2x, v2y = cur[i]["x"] - prev1[i]["x"], cur[i]["y"] - prev1[i]["y"]
        total_jerk += abs(v2x - v1x) + abs(v2y - v1y)
        count += 1
    avg_jerk = (total_jerk / count) if count else 0.0
    return max(0.0, min(1.0, 1.0 - avg_jerk * 50))


def extract_frames(
    video_path: str,
    min_detection_confidence: float = 0.5,
    min_tracking_confidence: float = 0.5,
    sample_every_n: int = 1,
) -> list[PoseFrame]:
    """
    Run MediaPipe PoseLandmarker over `video_path` and return one PoseFrame
    per processed video frame, in order.

    sample_every_n > 1 skips frames (useful for very long reference videos
    to keep templates lightweight); 1 processes every frame.
    """
    if not MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Pose model not found at {MODEL_PATH}. Download it with:\n"
            f'  curl -L -o "{MODEL_PATH}" '
            f"https://storage.googleapis.com/mediapipe-models/pose_landmarker/"
            f"pose_landmarker_full/float16/latest/pose_landmarker_full.task"
        )

    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise FileNotFoundError(f"Could not open video: {video_path}")

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    frames: list[PoseFrame] = []
    prev_landmarks: list[Landmark] | None = None
    prev_ts = 0.0
    lm_buffer: list[list[Landmark]] = []

    options = PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(MODEL_PATH)),
        running_mode=VisionRunningMode.VIDEO,
        min_pose_detection_confidence=min_detection_confidence,
        min_tracking_confidence=min_tracking_confidence,
        num_poses=1,
    )

    with PoseLandmarker.create_from_options(options) as landmarker:
        frame_idx = 0
        last_timestamp_ms = -1
        while True:
            ok, bgr = cap.read()
            if not ok:
                break
            frame_idx += 1
            if sample_every_n > 1 and (frame_idx % sample_every_n) != 0:
                continue

            # detect_for_video requires strictly increasing integer ms
            timestamp_ms = int(frame_idx / fps * 1000.0)
            if timestamp_ms <= last_timestamp_ms:
                timestamp_ms = last_timestamp_ms + 1
            last_timestamp_ms = timestamp_ms

            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
            result = landmarker.detect_for_video(mp_image, timestamp_ms)

            landmarks = _landmarks_from_result(result)
            angles = compute_joint_angles(landmarks)

            dt_sec = (timestamp_ms - prev_ts) / 1000.0 if prev_ts else 0.0
            velocity = _velocity(prev_landmarks, landmarks, dt_sec)

            lm_buffer.append(landmarks)
            if len(lm_buffer) > 10:
                lm_buffer.pop(0)
            smoothness = _smoothness(lm_buffer)

            frames.append(PoseFrame(
                timestamp=float(timestamp_ms),
                landmarks=landmarks,
                angles=angles,
                velocity=velocity,
                smoothness=smoothness,
            ))

            prev_landmarks = landmarks
            prev_ts = timestamp_ms

    cap.release()
    return frames
