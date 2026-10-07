# FITVERSE — AI Project Proposal

**Project name:** FITVERSE  
**Category:** Applied artificial intelligence — computer vision for fitness coaching and injury prevention  
**One-line summary:** FITVERSE is an AI fitness platform that finds a trainer, learns correct exercise form from reference video, coaches the user live through a webcam, and alerts gym staff when someone’s form on the floor becomes unsafe.

---

## Project Overview & Problem Statement

Most people who start training do it alone, or with a trainer who cannot watch every rep. Bad form is the usual result: knees collapsing in a squat, a rounded lower back on a deadlift, elbows drifting on a press. Those mistakes cause injuries, stall progress, and make beginners quit. A personal trainer fixes this, but sessions are expensive, booked in advance, and end the moment the hour is over. Phone workout apps mostly count reps or play a video. They do not tell the user which joint is wrong, right now.

Gyms already have CCTV. Those cameras record the floor and almost never help anyone in the moment. A trainer at the desk cannot watch every person at once, so dangerous form goes unnoticed until someone is hurt.

FITVERSE treats this as one problem with two settings:

1. **At home or in a coached session**, the user needs a coach that sees their body and corrects form in real time, without uploading video of them exercising.
2. **On a gym floor**, staff need a passive safety net: existing cameras should flag a specific person, at a specific camera, when form crosses a critical threshold — even if that person never opened the app.

The project is a working web platform plus an AI coaching stack. Students discover trainers on a map and book sessions. The AI layer learns a “gold standard” movement from demonstration or reference video, compares a live skeleton against that standard, and speaks corrections. A separate camera service can watch a gym floor and push the same kind of alert to a trainer dashboard.

---

## Proposed Solution

FITVERSE has three layers that share one idea: **correct form is a measured skeleton, not a hardcoded rule.**

### 1. Fitness platform

A web application for three roles:

- **Students** search trainers, see them on a map, filter by specialty, and book one or more sessions.
- **Trainers** create a profile (specialization, price, availability), accept or decline bookings, and manage sessions.
- **Admins** oversee users, trainers, and platform activity.

Accounts, bookings, notifications, and file uploads are handled by a Node.js API with role-based authentication.

### 2. Live AI coach (webcam)

An exercise coach runs in the browser:

- Pose detection uses **MoveNet Lightning (TensorFlow.js)** on the user’s webcam. Inference stays on the device. Workout video is not uploaded.
- The model outputs body landmarks. The app computes **12 joint angles** (elbows, knees, hips, shoulders, ankles, spine, and neck) plus timing, range of motion, and movement speed.
- **Training** can come from a live demonstration, or from a gold-standard template built offline from reference video (see below). Thresholds are learned from that demonstration. They are not fixed numbers typed in for each exercise.
- **Coaching** compares the live pose to the saved template and returns three kinds of feedback together:
  - on-screen text,
  - a color-coded skeleton (joint colors refresh about every 500 ms),
  - short voice cues (at most one spoken correction every few seconds, so the coach does not talk over itself).

Exercises fall into three modes, chosen from the exercise category:

| Mode | Used for | How it works |
|------|----------|----------------|
| Reps | Strength, cardio, martial arts, dance | Counts reps by watching the main moving joint cross the midpoint of its range |
| Hold | Stretching | Detects when the user is stable in the target position |
| Sequence | Yoga, boxing | Clusters distinct poses or steps and checks them in order |

Deviation is scored against the template’s own range of motion (for reps) or against the variation seen in the training data (for holds and sequences). Small error is “good,” larger error is a warning, and a clear break in form is an error.

### 3. Gold-standard templates from video

A trainer should not have to perform every exercise live before a student can be coached. A Python pipeline builds the same template the live coach already understands:

1. **MediaPipe Pose** reads each frame of a reference clip and returns a 33-point skeleton.
2. The same 12 joint angles are computed with the same formulas the browser uses, so a video template and a live student are comparable.
3. A training engine (reps, hold, or sequence) turns those frames into a saved template: key angles, peaks and valleys, range of motion, symmetry, and target poses.
4. The template is written into the coach’s database. After that, users only need Coaching Mode.

Reference clips cover common movements across muscle groups (biceps, chest, shoulders, back, quads, hamstrings, triceps, forearms, traps), including variations such as squats, curls, presses, rows, and deadlift patterns.

### 4. Gym-floor safety net (CCTV)

A separate service turns existing gym cameras into the passive check described above:

1. **YOLOv11** detects every person in the frame and **ByteTrack** keeps a stable ID on each person.
2. Each person is cropped and passed to **MediaPipe Pose**, with one pose tracker per person so people are not mixed together.
3. Live angles are compared with the gold-standard template for that camera (or the closest known exercise).
4. An alert is raised only after form stays bad across several consecutive samples, then a cooldown stops the same person from being flagged again immediately.
5. The alert (camera, person track, exercise, score, which joints failed) is stored and pushed live to a trainer dashboard. The point is to call a human over, not to replace the trainer.

Webcam coaching and floor monitoring use the same angle math and the same templates, so “good form” means the same thing in both places.

---

## Objectives & Expected Outcomes

**Objectives**

1. Give a beginner immediate, specific form feedback without a trainer standing next to them.
2. Learn exercise standards from video once, then reuse them for every user, instead of hardcoding a rule per movement.
3. Keep webcam video on the user’s device.
4. Let students find and book a human trainer when they want in-person help.
5. Let gym staff see who on the floor needs help, at which camera, without watching every screen.

**Expected outcomes**

- A student can open the coach, pick a trained exercise, and receive live text, skeleton color, and voice feedback while they move.
- A catalog of exercises has gold-standard templates built from reference video, covering rep-based, hold, and sequence movements.
- A trainer can be discovered on a map, booked, and can manage that booking from their dashboard.
- A camera feed (webcam or recorded clip for demo, RTSP camera in a real gym) can raise a form alert when a tracked person stays outside the safe range.
- Judges can see the full loop in a demo: reference video becomes a template, a live user is scored against it, and a second camera view produces a trainer alert.

**How success is judged**

- Feedback names the joint that is off, not only a rep count.
- The same template format is produced by a live demo and by the video pipeline.
- Alerts do not fire on a single bad or occluded frame.
- A new exercise can be added by supplying a category and a reference clip, without rewriting the coach.

---

## Target Users

| User | Need | What they get |
|------|------|----------------|
| Beginners and home trainees | Safe form without paying for every session | Webcam coach, voice and skeleton feedback, a library of trained exercises |
| Gym members | A trainer nearby when they want one, and a safety check when they do not | Map search, booking, and (in a partner gym) passive floor monitoring |
| Personal trainers | Students between sessions, and a way to see who on the floor is struggling | Booking tools, and live alerts with camera, person, exercise, and joints |
| Gym owners / managers | Fewer form-related injuries, better use of cameras they already own | A monitoring service on existing cameras, with alerts instead of raw video review |
| Competition judges / demo audience | A clear AI system, not a slide deck | A live coaching demo plus a camera alert demo |

The first users are individual trainees and trainers. Gym-floor monitoring is aimed at a gym that already owns cameras and agrees to use them for form safety.

---

## Key Features / Deliverables

**Platform**

- Registration and login for students, trainers, and admins
- Trainer profiles: specialization, pricing, availability
- Map-based trainer search (OpenStreetMap) using the student’s location
- Session booking, status updates (accept / decline), and notifications
- Admin dashboard for platform oversight

**AI coach**

- In-browser pose detection (MoveNet) with on-device inference
- Twelve-joint angle model shared by the browser, the video pipeline, and the camera service
- Training Mode: learn a movement from a live demonstration
- Gold-standard pipeline: learn the same movement from reference video (MediaPipe)
- Coaching Mode: real-time score, color-coded skeleton, text, and voice
- Rep, hold, and sequence logic selected from the exercise category
- Exercise catalog with trained variations (curls, presses, rows, squats, lunges, deadlift patterns, and others)

**Gym camera alerts**

- Multi-person detection and tracking (YOLOv11 + ByteTrack)
- Per-person pose and angle comparison against the gold standard
- Alert only after repeated bad-form samples, with a cooldown
- Live alert feed (WebSocket) and a simple alerts API for a trainer dashboard

**What will be shown at the competition**

1. Short demo of booking or finding a trainer (context for why the AI sits inside a real product).
2. Main demo: pick a trained exercise, perform it on webcam, show the skeleton change color and the voice correction when form breaks.
3. Optional second demo: point the camera service at a video or webcam and show an alert appear when form stays bad.
4. This proposal and a short architecture explanation of how video, webcam, and CCTV share one template.

---

## Implementation Plan & Timeline

The system is already designed as four parts that can be demoed independently. The competition plan is to stabilize the demo path and show the AI loop end to end.

| Phase | Focus | Work |
|-------|--------|------|
| 1. Platform | Accounts, trainers, map, bookings | Web app (React), API (Node.js/Express), database, role-based access. Students book; trainers manage requests. |
| 2. Live coach | Webcam form feedback | Next.js coach UI, MoveNet in the browser, Socket.IO session, training engine and coaching engine. Feedback is text, skeleton color, and voice. |
| 3. Gold standard | Templates from video | Python pipeline: MediaPipe pose, shared angle math, training engine port, write templates into the coach database. Train the exercise catalog from local reference clips. |
| 4. Floor alerts | Passive gym safety | YOLO person detection, per-person pose, deviation check, alert log and live push to a dashboard. |
| 5. Competition demo | One reliable story | Freeze a small set of well-trained exercises (for example squat, curl, press, row). Script a 5–7 minute demo. Test bad-form cases (shallow squat, flared elbow) so corrections are obvious on stage. Prepare a fallback recorded clip if venue lighting or webcam permission fails. |

**Demo-day order (about 7 minutes)**

1. Problem in one minute: bad form, no trainer present.
2. Show a gold-standard exercise already trained from video.
3. Live coaching: good reps, then one intentional mistake, then the correction.
4. If time allows: camera alert for a second person or a second view.
5. Close on what a trainer dashboard would receive.

---

## Resources or Requirements

**Software and models (already chosen)**

- Frontend platform: React, Vite, Leaflet / OpenStreetMap
- Coach UI: Next.js, Canvas skeleton, TensorFlow.js MoveNet Lightning
- APIs: Node.js, Express, Socket.IO
- Data: application database for users and bookings; SQLite for exercise templates and CCTV alerts
- Video pipeline: Python, OpenCV, MediaPipe Pose
- Floor monitoring: Ultralytics YOLOv11 (nano is enough for a demo), ByteTrack
- Reference exercise videos for template building

**Hardware**

- A laptop with a webcam for the live coach (pose runs in the browser; a discrete GPU is not required for the demo).
- For the camera service, a normal CPU can run the small YOLO model at a few frames per second, which is enough for one demo camera. A GPU is only needed for many cameras at once.
- A second webcam, a phone camera, or a short video file can stand in for gym CCTV during judging.

**People and access**

- One presenter who can perform two or three simple exercises on camera.
- Gym deployment later needs the gym’s permission and camera URLs. It is not required for the competition demo.

**Privacy constraint built into the design**

- Webcam coaching runs pose detection locally. The video stream is not the thing sent to the server; joint data for coaching is.
- Floor alerts are meant for a gym that owns the cameras and has told members they are used. The alert payload is camera, track id, exercise, score, and joints — a prompt for a trainer to walk over.

---

## Potential Challenges or Risks

| Risk | Why it matters | How it is handled |
|------|----------------|-------------------|
| Webcam angle and lighting | Side view vs front view changes joint angles and can fake “bad form” | Demo uses a fixed camera position. Templates are built from clear reference clips. Users are guided to match that view. |
| Occlusion | A barbell, baggy clothes, or a second person can hide joints | Alerts wait for many bad frames in a row. One occluded frame does not page a trainer. |
| Exercise lookalikes | A lunge and a squat can share poses for a moment | Each camera can be pinned to one exercise. Auto-match is a fallback, not the demo path. |
| Noisy feedback | A coach that talks every frame is ignored | Skeleton color updates quickly; voice is rate-limited. |
| Template quality | A sloppy reference video teaches sloppy form | Only clear, coached reference clips are used. More than one angle of the same exercise can be trained together. |
| Privacy and consent | Cameras in a gym are sensitive | Webcam video stays on device. Floor monitoring is opt-in for a venue, alerts a human, and is not a public surveillance product. |
| Demo-day failure | Permissions, bad light, or Wi-Fi can break a live demo | Rehearse the exact exercises. Keep a recorded clip that runs through the same pipeline if the live camera fails. |
| Scope | A marketplace plus three AI pipelines is a lot to explain | The judged story is the AI loop. Booking is context, not the main demo. |

---

## Additional Details (Optional)

**Why this is an AI project, not a booking website**

The booking and map features make FITVERSE a product a gym member would actually open. The competition contribution is the vision system: pretrained pose and person detectors, a learned movement template, and a comparison engine that turns degrees of joint error into a correction a human can use. New exercises do not need a new model. They need a reference clip and a category. The coach then learns the range, the timing, and the steps.

**What is deliberately not claimed**

- This does not diagnose injury or replace a physiotherapist or a qualified trainer.
- Floor monitoring does not identify people by face. It tracks a body in a frame and asks a trainer to look.
- Accuracy depends on camera angle, clothing, and how close the live view is to the reference view. The demo will use conditions where that match is fair.

**Technical thread that ties the system together**

```
Reference video  →  MediaPipe pose  →  12 joint angles  →  gold-standard template
Live webcam      →  MoveNet pose    →  same 12 angles   →  coach (text, color, voice)
Gym camera       →  YOLO + pose     →  same 12 angles   →  trainer alert
```

One template. Three ways to see a person. A human trainer remains the person who steps in when the alert fires.
