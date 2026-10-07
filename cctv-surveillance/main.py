#!/usr/bin/env python3
"""
Entry point: starts one capture/detection worker per configured camera
(RTSP URL, local webcam index, or a video file for testing) plus the
FastAPI/Socket.IO server dashboards can connect to for live alerts.

Usage:
    python main.py --cameras cameras.yaml
"""

import argparse
import threading
import time

import cv2
import uvicorn
import yaml

from alerts import Alert
from deviation import DeviationTracker, best_matching_exercise, evaluate
from person_detector import PersonDetector
from pose_extractor import PoseExtractorPool
from template_store import TemplateStore
from ws_server import dispatch_alert, socket_app

# Detection cadence: gym-floor form-checking doesn't need every frame at
# 30fps, and skipping frames keeps multiple concurrent camera streams
# affordable on CPU-only hardware.
PROCESS_EVERY_N_FRAMES = 3


class CameraWorker(threading.Thread):
    def __init__(self, camera_id: str, source, exercise: str | None, model_path: str, templates: TemplateStore):
        super().__init__(daemon=True, name=f"camera-{camera_id}")
        self.camera_id = camera_id
        self.source = source
        self.exercise = exercise
        self.templates = templates

        # One detector (and its internal tracker state) per camera —
        # ultralytics keeps ByteTrack state on the model instance itself,
        # so sharing one model across cameras would mix up track IDs
        # between unrelated video streams.
        self.detector = PersonDetector(model_path=model_path)
        self.pose_pool = PoseExtractorPool()
        self.tracker = DeviationTracker()
        self._stop = threading.Event()

    def stop(self):
        self._stop.set()

    def run(self):
        cap = cv2.VideoCapture(self.source)
        if not cap.isOpened():
            print(f"[{self.camera_id}] ERROR: could not open source {self.source!r}")
            return
        print(f"[{self.camera_id}] streaming from {self.source!r}")

        frame_idx = 0
        while not self._stop.is_set():
            ok, frame = cap.read()
            if not ok:
                print(f"[{self.camera_id}] stream ended/dropped — retrying in 2s")
                time.sleep(2)
                cap.release()
                cap = cv2.VideoCapture(self.source)
                continue

            frame_idx += 1
            if frame_idx % PROCESS_EVERY_N_FRAMES != 0:
                continue

            self.templates.maybe_reload()
            self._process_frame(frame)
            self.pose_pool.evict_stale()

        cap.release()
        self.pose_pool.close()

    def _process_frame(self, frame):
        templates = self.templates.all()
        if not templates:
            return

        for person in self.detector.detect(frame):
            crop = frame[max(0, person.y1):person.y2, max(0, person.x1):person.x2]
            _landmarks, angles = self.pose_pool.extract(person.track_id, crop)
            if angles is None:
                continue

            if self.exercise and self.exercise != "auto" and self.exercise in templates:
                exercise_name, template = self.exercise, templates[self.exercise]
            else:
                exercise_name, template = best_matching_exercise(angles, templates)

            if template is None:
                continue

            result = evaluate(angles, template)
            if self.tracker.update(person.track_id, result):
                dispatch_alert(Alert(
                    camera_id=self.camera_id,
                    track_id=person.track_id,
                    exercise_name=exercise_name,
                    score=result.score,
                    flagged_joints=result.flagged_joints,
                ))


def load_cameras(config_path: str) -> list[dict]:
    try:
        with open(config_path) as f:
            config = yaml.safe_load(f) or {}
    except FileNotFoundError:
        print(f"No {config_path} found — copy cameras.example.yaml to {config_path} and edit it.")
        return []
    return config.get("cameras", [])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cameras", default="cameras.yaml", help="Path to camera config YAML")
    ap.add_argument("--port", type=int, default=8100)
    ap.add_argument("--model", default="yolo11n.pt", help="Ultralytics YOLO weights (auto-downloads if missing)")
    args = ap.parse_args()

    templates = TemplateStore()
    cameras = load_cameras(args.cameras)

    workers = []
    for cam in cameras:
        source = cam["source"]
        if isinstance(source, str) and source.isdigit():
            source = int(source)  # local webcam index passed as a string in YAML
        worker = CameraWorker(cam["id"], source, cam.get("exercise", "auto"), args.model, templates)
        worker.start()
        workers.append(worker)

    print(f"\n🎥 FitVerse CCTV Surveillance — {len(workers)} camera(s) running")
    print(f"   Dashboard/API : http://localhost:{args.port}")
    print(f"   Health        : http://localhost:{args.port}/health")
    print(f"   Recent alerts : http://localhost:{args.port}/alerts")
    print(f"   Socket.IO     : ws://localhost:{args.port} (event: 'cctv:alert')\n")

    try:
        uvicorn.run(socket_app, host="0.0.0.0", port=args.port)
    finally:
        for w in workers:
            w.stop()


if __name__ == "__main__":
    main()
