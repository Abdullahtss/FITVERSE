"""
Multi-person detection + tracking for CCTV frames.

Uses pretrained Ultralytics YOLOv11 (COCO weights — "person" is class 0).
No custom training needed: the FYP's "Future Work" section calls out
fine-tuning YOLOv11 on gym-specific equipment as a later refinement, but
person detection itself works out of the box on the pretrained model.

.track() (rather than plain .predict()) gives each detected person a
stable track_id across frames via ByteTrack, bundled in ultralytics —
this is what lets deviation.py accumulate "how long has THIS specific
person been out of form" instead of re-starting the count every frame.
"""

from dataclasses import dataclass

from ultralytics import YOLO


@dataclass
class PersonBox:
    track_id: int
    x1: int
    y1: int
    x2: int
    y2: int
    confidence: float


class PersonDetector:
    def __init__(self, model_path: str = "yolo11n.pt", confidence: float = 0.5):
        # yolo11n.pt (nano) auto-downloads on first use if not present locally.
        # Swap for yolo11s/m/l.pt for higher accuracy if you have GPU headroom.
        self.model = YOLO(model_path)
        self.confidence = confidence

    def detect(self, frame_bgr) -> list[PersonBox]:
        results = self.model.track(
            frame_bgr,
            persist=True,
            classes=[0],  # COCO class 0 = person
            conf=self.confidence,
            verbose=False,
        )
        boxes_out: list[PersonBox] = []
        if not results:
            return boxes_out

        result = results[0]
        if result.boxes is None or result.boxes.id is None:
            return boxes_out

        for box, track_id in zip(result.boxes.xyxy.cpu().numpy(), result.boxes.id.cpu().numpy()):
            x1, y1, x2, y2 = box.tolist()
            boxes_out.append(PersonBox(
                track_id=int(track_id),
                x1=int(x1), y1=int(y1), x2=int(x2), y2=int(y2),
                confidence=self.confidence,
            ))
        return boxes_out
