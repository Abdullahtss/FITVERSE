const express = require('express');
const { body, param, validationResult } = require('express-validator');
const { v4: uuidv4 } = require('uuid');
const { getDb } = require('../db/database');

const router = express.Router();

function handleValidation(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ success: false, error: errors.array()[0].msg });
    return false;
  }
  return true;
}

function frameHasLandmarks(frame) {
  return Array.isArray(frame?.landmarks)
    && frame.landmarks.some(l => l && ((l.visibility ?? 1) > 0.05));
}

function sequenceHasLandmarks(seq) {
  if (!Array.isArray(seq) || seq.length === 0) return false;
  const sample = seq[Math.floor(seq.length / 2)] || seq[0];
  return frameHasLandmarks(sample);
}

function sliceByTimestamp(allFrames, tStart, tEnd) {
  if (!Array.isArray(allFrames) || allFrames.length === 0) return [];
  return allFrames.filter(f =>
    typeof f.timestamp === 'number'
    && f.timestamp >= tStart
    && f.timestamp <= tEnd
    && frameHasLandmarks(f)
  );
}

// Gold-standard templates store rep clips without landmarks to save space.
// Rebuild a drawable clip from the full frames timeline using the same timestamps.
function hydrateSequence(seq, allFrames) {
  if (sequenceHasLandmarks(seq)) return seq;
  if (!Array.isArray(seq) || seq.length === 0) return [];
  const tStart = seq[0].timestamp;
  const tEnd = seq[seq.length - 1].timestamp;
  const sliced = sliceByTimestamp(allFrames, tStart, tEnd);
  return sliced.length >= 4 ? sliced : [];
}

const DEMO_LOOP_MS = 35000;
const MIN_CLIP_MS = 1800;
const MAX_CLIPS = 8;
const MAX_FRAMES_PER_CLIP = 90;
const JUMP_THRESHOLD = 0.12;
const GAP_MS = 180;

function keyJump(prev, next) {
  const keys = [0, 11, 12, 23, 24];
  const a = prev?.landmarks || [];
  const b = next?.landmarks || [];
  let sum = 0;
  let n = 0;
  for (const k of keys) {
    if (!a[k] || !b[k]) continue;
    sum += Math.hypot((a[k].x || 0) - (b[k].x || 0), (a[k].y || 0) - (b[k].y || 0));
    n += 1;
  }
  return n ? sum / n : 0;
}

function clipDuration(seq) {
  if (!seq.length) return 0;
  return Math.max(1, seq[seq.length - 1].timestamp - seq[0].timestamp);
}

function slimClip(seq) {
  let sampled = seq;
  if (sampled.length > MAX_FRAMES_PER_CLIP) {
    const step = Math.ceil(sampled.length / MAX_FRAMES_PER_CLIP);
    sampled = sampled.filter((_, i) => i % step === 0);
  }
  const t0 = sampled[0].timestamp;
  return sampled.map(f => ({
    timestamp: f.timestamp - t0,
    landmarks: (f.landmarks || []).map(l => ({
      x: Math.round((l.x || 0) * 1000) / 1000,
      y: Math.round((l.y || 0) * 1000) / 1000,
      visibility: Math.round((l.visibility ?? 1) * 100) / 100,
    })),
    angles: f.angles || {},
  }));
}

// Gold-standard templates concatenate many Kaggle clips. A large skeleton
// jump (or timestamp gap) is a new camera angle / form of the same exercise.
function splitAngleClips(allFrames) {
  const usable = (allFrames || []).filter(frameHasLandmarks);
  if (usable.length < 12) return usable.length ? [usable] : [];

  const cuts = [0];
  for (let i = 1; i < usable.length; i++) {
    const jump = keyJump(usable[i - 1], usable[i]);
    const dt = usable[i].timestamp - usable[i - 1].timestamp;
    if (jump > JUMP_THRESHOLD || dt > GAP_MS) cuts.push(i);
  }
  cuts.push(usable.length);

  const raw = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const slice = usable.slice(cuts[i], cuts[i + 1]);
    if (slice.length >= 8) raw.push(slice);
  }

  const merged = [];
  for (const clip of raw) {
    if (merged.length && clipDuration(clip) < MIN_CLIP_MS) {
      merged[merged.length - 1] = merged[merged.length - 1].concat(clip);
    } else {
      merged.push(clip);
    }
  }

  return merged
    .filter(c => clipDuration(c) >= MIN_CLIP_MS)
    .slice(0, MAX_CLIPS);
}

// The catalog is ~900 rows, so the list endpoint never ships instructions.
// Fetch a single exercise to get those.
const LIST_COLUMNS = `
  id, name, category, description, difficulty, muscle_groups, template_id,
  catalog_id, muscle_group, movement, equipment, mechanic, force, source
`;

// GET /api/exercises — list all
router.get('/', (req, res) => {
  try {
    const db = getDb();
    const { category, difficulty, muscle, movement, trained } = req.query;
    let sql = `SELECT ${LIST_COLUMNS} FROM exercises WHERE approved = 1`;
    const params = [];
    if (category)   { sql += ' AND category = ?';      params.push(category); }
    if (difficulty) { sql += ' AND difficulty = ?';    params.push(difficulty); }
    if (muscle)     { sql += ' AND muscle_group = ?';  params.push(muscle); }
    if (movement)   { sql += ' AND movement = ?';      params.push(movement); }
    if (trained === 'true')  sql += ' AND template_id IS NOT NULL';
    if (trained === 'false') sql += ' AND template_id IS NULL';
    sql += ' ORDER BY name ASC';
    const rows = db.prepare(sql).all(...params);
    const exercises = rows.map(r => ({ ...r, muscle_groups: JSON.parse(r.muscle_groups) }));
    res.json({ success: true, data: exercises });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exercises/groups — muscle group -> movement counts for the picker
router.get('/groups', (req, res) => {
  try {
    const db = getDb();
    const rows = db.prepare(`
      SELECT COALESCE(muscle_group, 'other') AS muscle,
             COALESCE(movement, 'Other')     AS movement,
             COUNT(*)                        AS variations,
             SUM(CASE WHEN template_id IS NOT NULL THEN 1 ELSE 0 END) AS trained
        FROM exercises
       WHERE approved = 1
       GROUP BY muscle, movement
       ORDER BY muscle ASC, variations DESC
    `).all();

    const groups = new Map();
    for (const r of rows) {
      if (!groups.has(r.muscle)) groups.set(r.muscle, { muscle: r.muscle, variations: 0, trained: 0, movements: [] });
      const g = groups.get(r.muscle);
      g.variations += r.variations;
      g.trained += r.trained;
      g.movements.push({ movement: r.movement, variations: r.variations, trained: r.trained });
    }

    res.json({ success: true, data: [...groups.values()] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exercises/:id
router.get('/:id', param('id').isUUID(), (req, res) => {
  if (!handleValidation(req, res)) return;
  try {
    const db  = getDb();
    const row = db.prepare('SELECT * FROM exercises WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ success: false, error: 'Exercise not found' });
    res.json({
      success: true,
      data: {
        ...row,
        muscle_groups: JSON.parse(row.muscle_groups),
        instructions: JSON.parse(row.instructions_json || '[]'),
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exercises/:id/demo
// Returns one clip per camera angle / Kaggle video so Coach Mode can
// demonstrate ~35s per angle, then let the student practice, then the next angle.
router.get('/:id/demo', param('id').isUUID(), (req, res) => {
  if (!handleValidation(req, res)) return;
  try {
    const db = getDb();
    const ex = db.prepare('SELECT * FROM exercises WHERE id = ?').get(req.params.id);
    if (!ex || !ex.template_id) return res.status(404).json({ success: false, error: 'No template' });
    const tpl = db.prepare('SELECT rep_frames_json, frames_json, metadata_json FROM exercise_templates WHERE id = ?').get(ex.template_id);
    if (!tpl) return res.status(404).json({ success: false, error: 'Template not found' });

    const metadata  = JSON.parse(tpl.metadata_json);
    const allFrames = JSON.parse(tpl.frames_json);

    let rawClips = splitAngleClips(allFrames);
    if (!rawClips.length) {
      const fallback = (allFrames || []).filter(frameHasLandmarks);
      if (fallback.length >= 8) rawClips = [fallback];
    }

    const clips = rawClips
      .map((seq, i) => ({
        index: i + 1,
        label: `Angle ${i + 1}`,
        sourceDurationMs: Math.round(clipDuration(seq)),
        frames: slimClip(seq),
      }))
      .filter(c => c.frames.length >= 4);

    if (!clips.length) {
      return res.status(404).json({ success: false, error: 'No drawable demo frames' });
    }

    res.json({
      success: true,
      data: {
        demoDurationMs: DEMO_LOOP_MS,
        clips,
        frames: clips[0].frames,
        repBoundaries: [0],
        repCount: clips.length,
        tempo: metadata.avgTempo || 2,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/exercises/:id/template
router.get('/:id/template', param('id').isUUID(), (req, res) => {
  if (!handleValidation(req, res)) return;
  try {
    const db = getDb();
    const ex = db.prepare('SELECT * FROM exercises WHERE id = ?').get(req.params.id);
    if (!ex) return res.status(404).json({ success: false, error: 'Exercise not found' });
    if (!ex.template_id) return res.status(404).json({ success: false, error: 'No template recorded yet' });
    const tpl = db.prepare('SELECT * FROM exercise_templates WHERE id = ?').get(ex.template_id);
    if (!tpl) return res.status(404).json({ success: false, error: 'Template not found' });
    res.json({
      success: true,
      data: {
        ...tpl,
        frames:      JSON.parse(tpl.frames_json),
        repFrames:   JSON.parse(tpl.rep_frames_json),
        keyAngles:   JSON.parse(tpl.key_angles_json),
        metadata:    JSON.parse(tpl.metadata_json),
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/exercises — create custom exercise
router.post('/',
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('category').isIn(['strength','cardio','yoga','martial_arts','boxing','stretching','dance','custom']),
  body('difficulty').optional().isIn(['beginner','intermediate','advanced']),
  (req, res) => {
    if (!handleValidation(req, res)) return;
    try {
      const db = getDb();
      const id = uuidv4();
      const { name, category, description = '', difficulty = 'beginner', muscleGroups = [] } = req.body;
      db.prepare(`
        INSERT INTO exercises (id, name, category, description, difficulty, muscle_groups, approved)
        VALUES (?, ?, ?, ?, ?, ?, 1)
      `).run(id, name, category, description, difficulty, JSON.stringify(muscleGroups));
      const row = db.prepare('SELECT * FROM exercises WHERE id = ?').get(id);
      res.status(201).json({ success: true, data: { ...row, muscle_groups: JSON.parse(row.muscle_groups) } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }
);

// POST /api/exercises/:id/template — save a recorded template
router.post('/:id/template',
  param('id').isUUID(),
  body('frames').isArray().withMessage('frames must be an array'),
  body('repFrames').isArray(),
  body('repCount').isInt({ min: 1 }),
  (req, res) => {
    if (!handleValidation(req, res)) return;
    try {
      const db = getDb();
      const ex = db.prepare('SELECT * FROM exercises WHERE id = ?').get(req.params.id);
      if (!ex) return res.status(404).json({ success: false, error: 'Exercise not found' });

      const { frames, repFrames, keyAngles = [], tempo = 0, durationMs = 0, metadata = {} } = req.body;
      const tplId = uuidv4();

      db.prepare(`
        INSERT INTO exercise_templates
          (id, exercise_id, frame_count, rep_count, duration_ms, tempo_sec, frames_json, rep_frames_json, key_angles_json, metadata_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        tplId,
        req.params.id,
        frames.length,
        req.body.repCount,
        durationMs,
        tempo,
        JSON.stringify(frames),
        JSON.stringify(repFrames),
        JSON.stringify(keyAngles),
        JSON.stringify(metadata)
      );

      // Link template to exercise
      db.prepare('UPDATE exercises SET template_id = ?, updated_at = datetime("now") WHERE id = ?')
        .run(tplId, req.params.id);

      res.status(201).json({ success: true, data: { templateId: tplId } });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }
);

// DELETE /api/exercises/:id
router.delete('/:id', param('id').isUUID(), (req, res) => {
  if (!handleValidation(req, res)) return;
  try {
    const db = getDb();
    const info = db.prepare('DELETE FROM exercises WHERE id = ?').run(req.params.id);
    if (info.changes === 0) return res.status(404).json({ success: false, error: 'Exercise not found' });
    res.json({ success: true, message: 'Exercise deleted' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
