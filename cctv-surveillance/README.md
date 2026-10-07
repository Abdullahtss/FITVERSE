# CCTV Surveillance (Passive Mode)

Turns existing gym CCTV cameras into the "hands-free" safety net described
in the FYP report (Table 4.6, "AI-Triggered Trainer Intervention via
CCTV"): watch everyone on the floor, and flag a specific person, at a
specific camera, the moment their form crosses a critical threshold — no
one has to be actively running a Coaching Mode session for this to work.

This folder is fully standalone. It doesn't modify `copy_avatar_new1` or
`gold-standard-pipeline` — it only *reads* the Gold Standard templates
that `gold-standard-pipeline` already seeded into the shared SQLite DB,
and runs its own small FastAPI/Socket.IO server for alerts.

## Pipeline per camera

1. **`person_detector.py`** — pretrained Ultralytics YOLOv11 (`yolo11n.pt`,
   auto-downloads on first run) detects every person in the frame and
   assigns each a stable track ID (ByteTrack, bundled in ultralytics).
   This is the "surveillance-grade, multi-person" half of the FYP's
   Dual-Sided Detection methodology — no custom training needed, since
   "person" is already a pretrained COCO class.
2. **`pose_extractor.py`** — crops each detected person's bounding box and
   runs MediaPipe Pose on just that crop, keeping one MediaPipe instance
   per track ID so its temporal smoothing isn't confused by different
   people's crops interleaving.
3. **`angles.py`** — the same 12 joint angles, same formula, as
   `gold-standard-pipeline` and the browser's live `poseDetector.ts`.
4. **`deviation.py`** — compares live angles against whichever Gold
   Standard template applies (pinned per camera, or auto-matched to
   whichever known exercise the pose currently resembles most), using the
   same 15°/30° warning/error tolerances as `coachingEngine.js`. A
   `DeviationTracker` requires ~15 consecutive bad-form samples before
   alerting (avoids paging someone over one occluded frame) and a cooldown
   before re-alerting the same person.
5. **`alerts.py` / `ws_server.py`** — logs the alert (own SQLite file,
   `cctv_alerts.db`) and broadcasts a `cctv:alert` Socket.IO event with
   `{camera_id, track_id, exercise_name, score, flagged_joints}` to any
   connected dashboard, plus a plain `GET /alerts` REST endpoint for polling.

## Setup

Needs a real Python install (3.10/3.11 recommended) — this sandbox has no
working Python interpreter, so run this on your own machine, Replit, or a
small always-on box near the gym's camera NVR.

```bash
cd cctv-surveillance
python -m venv venv
venv\Scripts\activate        # Windows
pip install -r requirements.txt
cp cameras.example.yaml cameras.yaml   # then edit in your camera URLs
```

## Running

```bash
python main.py --cameras cameras.yaml
```

- `GET  http://localhost:8100/health` — liveness check
- `GET  http://localhost:8100/alerts` — recent alerts (polling fallback)
- Socket.IO `ws://localhost:8100`, event `cctv:alert` — real-time push

Test without any real CCTV hardware first: set a camera's `source: "0"`
in `cameras.yaml` to use your laptop's webcam, or point it at a video
file path.

## Wiring into the actual trainer dashboard

This was intentionally kept as its own server rather than emitting into
`copy_avatar_new1`'s existing Socket.IO instance, since that would require
editing `socketHandlers.js`. To surface alerts in the real trainer UI
later, the smallest change is: have the trainer dashboard open a second
socket connection to this server's port and listen for `cctv:alert` —
one new `useEffect`/listener, no changes to the existing avatar app.

## Requires

- **GPU recommended, not required.** `yolo11n.pt` (nano) runs on CPU at
  a few FPS per camera, which is plenty given `PROCESS_EVERY_N_FRAMES`
  only samples every 3rd frame — fine for a handful of cameras. For many
  concurrent cameras or higher accuracy (`yolo11s/m/l.pt`), the FYP's own
  hardware recommendation (NVIDIA T4/A10G-class GPU) applies.
- At least one Gold Standard template already seeded via
  `../gold-standard-pipeline` — this service alerts against whatever's in
  the database, so build templates first.
