"""
GoldStandardBuilder — a faithful Python port of
copy_avatar_new1/backend/src/services/trainingEngine.js.

The live JS TrainingEngine builds an ExerciseTemplate ("Gold Standard") by
watching a real trainer perform an exercise once, in real time, through
Training Mode in the browser. This port does the exact same math, but
consumes frames pulled from a pre-recorded reference video (extractor.py)
instead of a live webcam stream — so a template can be produced from a
dataset/video library without anyone opening the app and doing Training
Mode by hand.

Feed it frames in order via add_frame(), then call finalize() once, just
like the JS version. The returned dict has the same shape as the
ExerciseTemplate the Node backend already stores, so it drops straight
into the existing `exercise_templates` table (see seed_to_db.py).

Three modes (auto-selected from exercise category), identical thresholds
to the JS original:

  'reps'      — strength, cardio, martial_arts, dance, custom
  'hold'      — stretching
  'sequence'  — yoga, boxing
"""

from __future__ import annotations

import time
from statistics import mean, pvariance

HOLD_CATEGORIES = {"stretching"}
SEQUENCE_CATEGORIES = {"yoga", "boxing"}

STABLE_DEG_HOLD = 6
STABLE_DEG_SEQUENCE = 12
HOLD_WINDOW = 20
HOLD_MIN_FRAMES_HOLD = 25
HOLD_MIN_FRAMES_SEQUENCE = 12

VELOCITY_HIGH = 0.05
VELOCITY_LOW = 0.012
PEAK_MIN_GAP_MS = 350

CLUSTER_THRESHOLD_DEG = 28


class GoldStandardBuilder:
    def __init__(self, exercise_id: str, category: str = "strength"):
        self.exercise_id = exercise_id
        self.category = category

        if category in SEQUENCE_CATEGORIES:
            self._mode = "sequence"
        elif category in HOLD_CATEGORIES:
            self._mode = "hold"
        else:
            self._mode = "reps"

        self.frames: list = []
        self.rep_frames: list[list] = []
        self.start_time = time.time() * 1000

        # reps mode
        self._rep_buffer: list = []
        self._phase = "idle"
        self._primary_joint = None
        self._angle_history: list[dict] = []
        self._last_rep_end = 0
        self._min_rep_gap = 500
        self._rep_start = None

        # hold & sequence mode
        self._hold_buffer: list = []
        self._in_hold = False
        self._hold_history: list = []

        # sequence (boxing) mode
        self._was_moving = False
        self._peak_buffer: list = []
        self._last_peak_ts = 0

        self._stable_deg = STABLE_DEG_SEQUENCE if category in SEQUENCE_CATEGORIES else STABLE_DEG_HOLD
        self._min_hold_fr = HOLD_MIN_FRAMES_SEQUENCE if category in SEQUENCE_CATEGORIES else HOLD_MIN_FRAMES_HOLD

        print(f"[GoldStandardBuilder] mode={self._mode} category={category} stableDeg={self._stable_deg}")

    # ── Frame routing ────────────────────────────────────────────────────

    def add_frame(self, frame):
        self.frames.append(frame)
        self._angle_history.append(frame.angles)
        if len(self._angle_history) > 60:
            self._angle_history.pop(0)

        if self._mode == "sequence":
            return self._add_frame_sequence(frame)
        if self._mode == "hold":
            return self._add_frame_hold(frame)
        return self._add_frame_reps(frame)

    # ── Sequence mode (yoga / boxing) ───────────────────────────────────

    def _add_frame_sequence(self, frame):
        self._hold_history.append(frame)
        if len(self._hold_history) > HOLD_WINDOW:
            self._hold_history.pop(0)

        vel = frame.velocity or 0
        stable = self._is_stable(self._hold_history, self._stable_deg)

        if vel > VELOCITY_HIGH:
            self._was_moving = True
            self._peak_buffer.append(frame)
        elif self._was_moving:
            self._peak_buffer.append(frame)
            if vel < VELOCITY_LOW:
                now = frame.timestamp
                if len(self._peak_buffer) >= 4 and (now - self._last_peak_ts) > PEAK_MIN_GAP_MS:
                    apex_start = int(len(self._peak_buffer) * 0.60)
                    apex = self._peak_buffer[apex_start:]
                    self.rep_frames.append(apex)
                    self._last_peak_ts = now
                    print(f"[GoldStandardBuilder] Strike apex #{len(self.rep_frames)} captured "
                          f"({len(apex)} frames, buf={len(self._peak_buffer)})")
                self._was_moving = False
                self._peak_buffer = []
        else:
            if self._peak_buffer:
                self._peak_buffer = []

        if stable:
            self._hold_buffer.append(frame)
            if not self._in_hold and len(self._hold_buffer) >= self._min_hold_fr:
                self._in_hold = True
                print(f"[GoldStandardBuilder] Hold started ({len(self._hold_buffer)} frames)")
        else:
            if self._in_hold and len(self._hold_buffer) >= self._min_hold_fr:
                self.rep_frames.append(list(self._hold_buffer))
                print(f"[GoldStandardBuilder] Stable position #{len(self.rep_frames)} captured "
                      f"({len(self._hold_buffer)} frames)")
            self._hold_buffer = []
            self._in_hold = False

        return {"frameCount": len(self.frames), "repCount": len(self.rep_frames)}

    # ── Hold mode (stretching) ──────────────────────────────────────────

    def _add_frame_hold(self, frame):
        self._hold_history.append(frame)
        if len(self._hold_history) > HOLD_WINDOW:
            self._hold_history.pop(0)

        stable = self._is_stable(self._hold_history, self._stable_deg)

        if stable:
            self._hold_buffer.append(frame)
            if not self._in_hold and len(self._hold_buffer) >= self._min_hold_fr:
                self._in_hold = True
        else:
            if self._in_hold and len(self._hold_buffer) >= self._min_hold_fr:
                self.rep_frames.append(list(self._hold_buffer))
            self._hold_buffer = []
            self._in_hold = False

        return {"frameCount": len(self.frames), "repCount": len(self.rep_frames)}

    # ── Reps mode (strength / cardio / martial_arts / dance / custom) ──

    def _add_frame_reps(self, frame):
        self._rep_buffer.append(frame)

        if not self._primary_joint and len(self.frames) == 30:
            self._primary_joint = self._detect_primary_joint()

        if self._primary_joint and len(self.frames) > 30:
            self._detect_rep(frame)

        return {"frameCount": len(self.frames), "repCount": len(self.rep_frames)}

    def _detect_primary_joint(self):
        joint_names = list((self._angle_history[0] or {}).keys()) if self._angle_history else []
        max_variance, primary = 0.0, "leftElbow"

        for joint in joint_names:
            vals = [a.get(joint, 0) or 0 for a in self._angle_history]
            vals = [v for v in vals if v > 0]
            if len(vals) < 5:
                continue
            variance = pvariance(vals)
            if variance > max_variance:
                max_variance, primary = variance, joint

        print(f"[GoldStandardBuilder] Primary joint: {primary} (variance={max_variance:.1f})")
        return primary

    def _detect_rep(self, frame):
        now = frame.timestamp
        window = [(a.get(self._primary_joint, 0) or 0) for a in self._angle_history[-15:]]
        if len(window) < 10:
            return

        recent = window[-5:]
        earlier = window[:5]
        recent_avg = mean(recent)
        earlier_avg = mean(earlier)
        delta = recent_avg - earlier_avg

        if self._phase in ("idle", "returning"):
            if abs(delta) > 8:
                self._phase = "going"
                self._rep_start = now
                self._rep_buffer = []
        elif self._phase == "going":
            if abs(delta) < 3 and len(self._rep_buffer) > 10:
                self._phase = "returning"

        if self._phase == "returning" and len(self._rep_buffer) > 20:
            time_in_phase = now - (self._rep_start or now)
            if time_in_phase > self._min_rep_gap:
                self.rep_frames.append(list(self._rep_buffer))
                self._rep_buffer = []
                self._phase = "idle"
                self._last_rep_end = now
                print(f"[GoldStandardBuilder] Rep {len(self.rep_frames)} ({time_in_phase:.0f}ms)")

    # ── Stability check ──────────────────────────────────────────────────

    def _is_stable(self, window, max_deg):
        if len(window) < 5:
            return False
        joints = list(window[0].angles.keys())
        for joint in joints:
            vals = [(f.angles.get(joint, 0) or 0) for f in window]
            vals = [v for v in vals if v > 0]
            if len(vals) < 3:
                continue
            if max(vals) - min(vals) > max_deg:
                return False
        return True

    # ── Finalize ─────────────────────────────────────────────────────────

    def finalize(self) -> dict:
        if self._mode in ("hold", "sequence") and self._in_hold and len(self._hold_buffer) >= self._min_hold_fr:
            self.rep_frames.append(list(self._hold_buffer))
        if self._mode == "sequence" and self._was_moving and len(self._peak_buffer) >= 4:
            apex_start = int(len(self._peak_buffer) * 0.60)
            self.rep_frames.append(self._peak_buffer[apex_start:])

        # NOTE: unlike the live JS version (where frames arrive in real time
        # over a websocket, so wall-clock Date.now() is a valid duration),
        # here add_frame() is called in a tight batch loop over a decoded
        # video — wall-clock time would just measure how fast this script
        # ran, not the clip's length. Use the frames' own timestamps instead.
        if self.frames:
            duration = self.frames[-1].timestamp - self.frames[0].timestamp
        else:
            duration = (time.time() * 1000) - self.start_time
        rep_count = len(self.rep_frames)

        rep_durations = [
            (rep[-1].timestamp - rep[0].timestamp)
            for rep in self.rep_frames if len(rep) >= 2
        ]
        rep_durations = [d for d in rep_durations if d > 0]
        avg_tempo = (mean(rep_durations) / 1000) if rep_durations else 0.0

        range_of_motion = self._compute_range_of_motion(self.frames)
        peak_angles = self._compute_peak_angles(self.frames, "max")
        valley_angles = self._compute_peak_angles(self.frames, "min")

        key_angles = []
        for rep in self.rep_frames:
            start, end = int(len(rep) * 0.1), int(len(rep) * 0.9)
            sl = rep[start:end]
            key_angles.append(self._average_angles(sl if sl else rep))

        symmetry_score = self._compute_symmetry(self.frames)
        velocities = [f.velocity or 0 for f in self.frames]
        velocities = [v for v in velocities if v > 0]
        avg_velocity = mean(velocities) if velocities else 0.0
        smoothness_vals = [f.smoothness or 0 for f in self.frames]
        avg_smoothness = mean(smoothness_vals) if smoothness_vals else 0.0

        target_pose = None
        joint_std_dev = None
        if self._mode == "hold":
            best_hold = max(self.rep_frames, key=len) if self.rep_frames else []
            source_frames = best_hold if best_hold else self.frames
            start, end = int(len(source_frames) * 0.1), int(len(source_frames) * 0.9)
            sl = source_frames[start:end]
            hold_frames = sl if sl else source_frames
            target_pose = self._average_angles(hold_frames)
            joint_std_dev = self._compute_joint_std_dev(hold_frames)

        steps = None
        if self._mode == "sequence":
            steps = self._cluster_into_steps(self.rep_frames)
            print(f"[GoldStandardBuilder] {len(steps)} distinct steps identified "
                  f"from {len(self.rep_frames)} captured positions")

        return {
            "exerciseId": self.exercise_id,
            "frames": self.frames,
            "repFrames": self.rep_frames,
            "keyAngles": key_angles,
            "repCount": rep_count,
            "durationMs": duration,
            "tempo": avg_tempo,
            "primaryJoint": self._primary_joint,
            "metadata": {
                "exerciseMode": self._mode,
                "exerciseCategory": self.category,
                "avgVelocity": avg_velocity,
                "avgSmoothness": avg_smoothness,
                "rangeOfMotion": range_of_motion,
                "peakAngles": peak_angles,
                "valleyAngles": valley_angles,
                "symmetryScore": symmetry_score,
                "repDurations": rep_durations,
                "avgTempo": avg_tempo,
                "targetPose": target_pose,
                "jointStdDev": joint_std_dev,
                "steps": steps,
            },
        }

    # ── Clustering (boxing/yoga sequences into named Steps) ─────────────

    def _cluster_into_steps(self, captured_groups):
        if not captured_groups:
            return []

        clusters = []
        for group in captured_groups:
            if not group:
                continue
            avg_angles = self._average_angles(group)
            first_ts = group[0].timestamp

            best_cluster, best_distance = None, float("inf")
            for cluster in clusters:
                dist = self._angle_distance(cluster["centroid"], avg_angles)
                if dist < best_distance:
                    best_distance, best_cluster = dist, cluster

            if best_cluster and best_distance < CLUSTER_THRESHOLD_DEG:
                best_cluster["groups"].append(group)
                all_frames = [f for g in best_cluster["groups"] for f in g]
                best_cluster["centroid"] = self._average_angles(all_frames)
            else:
                clusters.append({"centroid": avg_angles, "groups": [group], "firstTimestamp": first_ts})

        clusters.sort(key=lambda c: c["firstTimestamp"])

        result = []
        for i, cluster in enumerate(clusters):
            all_frames = [f for g in cluster["groups"] for f in g]
            target_angles = self._average_angles(all_frames)
            joint_std_dev = self._compute_joint_std_dev(all_frames)
            active_joints = [j for j, v in target_angles.items() if v > 0]
            result.append({
                "name": f"Step {i + 1}",
                "targetAngles": target_angles,
                "activeJoints": active_joints,
                "jointStdDev": joint_std_dev,
                "frameCount": len(all_frames),
            })
        return result

    def _angle_distance(self, a, b):
        joints = [j for j in a if (a.get(j, 0) or 0) > 0 and (b.get(j, 0) or 0) > 0]
        if not joints:
            return float("inf")
        return sum(abs(a[j] - b[j]) for j in joints) / len(joints)

    # ── Math helpers ─────────────────────────────────────────────────────

    def _compute_joint_std_dev(self, frames):
        result = {}
        if not frames:
            return result
        joints = list(frames[0].angles.keys())
        for joint in joints:
            vals = [(f.angles.get(joint, 0) or 0) for f in frames]
            vals = [v for v in vals if v > 0]
            if len(vals) < 2:
                result[joint] = 10
                continue
            variance = pvariance(vals)
            result[joint] = min(20.0, max(3.0, variance ** 0.5))
        return result

    def _compute_range_of_motion(self, frames):
        rom = {}
        if not frames:
            return rom
        for joint in frames[0].angles.keys():
            vals = [(f.angles.get(joint, 0) or 0) for f in frames]
            vals = [v for v in vals if v > 0]
            if vals:
                rom[joint] = max(vals) - min(vals)
        return rom

    def _compute_peak_angles(self, frames, mode):
        result = {}
        if not frames:
            return result
        for joint in frames[0].angles.keys():
            vals = [(f.angles.get(joint, 0) or 0) for f in frames]
            vals = [v for v in vals if v > 0]
            if vals:
                result[joint] = max(vals) if mode == "max" else min(vals)
        return result

    def _average_angles(self, frames):
        if not frames:
            return {}
        result = {}
        joints = list(frames[0].angles.keys())
        for joint in joints:
            vals = [(f.angles.get(joint, 0) or 0) for f in frames]
            vals = [v for v in vals if v > 0]
            result[joint] = mean(vals) if vals else 0.0
        return result

    def _compute_symmetry(self, frames):
        pairs = [("leftElbow", "rightElbow"), ("leftKnee", "rightKnee"),
                 ("leftHip", "rightHip"), ("leftShoulder", "rightShoulder")]
        total_diff, count = 0.0, 0
        for l, r in pairs:
            for frame in frames:
                lv = frame.angles.get(l, 0) or 0
                rv = frame.angles.get(r, 0) or 0
                if lv > 0 and rv > 0:
                    total_diff += abs(lv - rv)
                    count += 1
        return max(0.0, min(100.0, 100 - total_diff / count)) if count else 100.0
