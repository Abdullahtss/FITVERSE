"""
Per-person pose extraction for cropped CCTV bounding boxes.

Keeps one MediaPipe Pose instance per YOLO track_id (rather than one
shared instance, or a fresh stateless instance every call) so MediaPipe's
own temporal smoothing works correctly per person and isn't confused by
crops from different people interleaving frame to frame. Instances for
track_ids not seen in a while are evicted so long-running cameras don't
leak memory as people come and go.
"""

import time

import cv2
import mediapipe as mp

from angles import compute_joint_angles, Landmark

mp_pose = mp.solutions.pose

STALE_TRACK_TIMEOUT_SEC = 30


class PoseExtractorPool:
    def __init__(self, min_detection_confidence: float = 0.5, min_tracking_confidence: float = 0.5):
        self._min_det = min_detection_confidence
        self._min_track = min_tracking_confidence
        self._instances: dict[int, mp_pose.Pose] = {}
        self._last_seen: dict[int, float] = {}

    def _get_instance(self, track_id: int):
        if track_id not in self._instances:
            self._instances[track_id] = mp_pose.Pose(
                static_image_mode=False,
                model_complexity=1,
                enable_segmentation=False,
                min_detection_confidence=self._min_det,
                min_tracking_confidence=self._min_track,
            )
        self._last_seen[track_id] = time.time()
        return self._instances[track_id]

    def extract(self, track_id: int, crop_bgr) -> tuple[list[Landmark] | None, dict[str, float] | None]:
        if crop_bgr is None or crop_bgr.size == 0:
            return None, None

        pose = self._get_instance(track_id)
        rgb = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2RGB)
        rgb.flags.writeable = False
        result = pose.process(rgb)

        if not result.pose_landmarks:
            return None, None

        landmarks = [
            {"x": p.x, "y": p.y, "z": p.z, "visibility": p.visibility}
            for p in result.pose_landmarks.landmark
        ]
        angles = compute_joint_angles(landmarks)
        return landmarks, angles

    def evict_stale(self):
        now = time.time()
        stale = [tid for tid, ts in self._last_seen.items() if now - ts > STALE_TRACK_TIMEOUT_SEC]
        for tid in stale:
            self._instances[tid].close()
            del self._instances[tid]
            del self._last_seen[tid]

    def close(self):
        for pose in self._instances.values():
            pose.close()
        self._instances.clear()
        self._last_seen.clear()
