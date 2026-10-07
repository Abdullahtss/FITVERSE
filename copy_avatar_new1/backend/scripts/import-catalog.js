/**
 * Imports the public-domain free-exercise-db catalog into the avatar app's
 * exercises table so Coach Mode can offer every exercise *and every variation*
 * (53 biceps curls, 84 chest movements, and so on).
 *
 * Catalog rows carry no pose template. They become trainable targets: either the
 * gold-standard pipeline seeds one from video, or the user runs Training Mode.
 *
 * Usage:  node scripts/import-catalog.js [--json <path>] [--dry-run]
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { v4: uuidv4 } = require('uuid');

const DEFAULT_JSON = path.join(
  __dirname, '..', '..', '..', 'gold-standard-pipeline', 'datasets', 'free-exercise-db.json'
);
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'avatar_buddy.db');

// Longest / most specific patterns first so "bench press" wins over "press"
// and "pull-up" wins over "pull".
const MOVEMENT_PATTERNS = [
  [/pull-?\s?up|chin-?\s?up/, 'Pull-Up'],
  [/push-?\s?up/, 'Push-Up'],
  [/pull-?down/, 'Pulldown'],
  [/pull-?over/, 'Pullover'],
  [/push-?down/, 'Pushdown'],
  [/bench press/, 'Bench Press'],
  [/deadlift/, 'Deadlift'],
  [/good morning/, 'Good Morning'],
  [/hyperextension|back extension/, 'Hyperextension'],
  [/calf raise/, 'Calf Raise'],
  [/leg raise/, 'Leg Raise'],
  [/sit-?\s?up/, 'Sit-Up'],
  [/kickback/, 'Kickback'],
  [/upright row/, 'Upright Row'],
  [/curl/, 'Curl'],
  [/press/, 'Press'],
  [/\brow\b|rows\b/, 'Row'],
  [/squat/, 'Squat'],
  [/lunge/, 'Lunge'],
  [/raise/, 'Raise'],
  [/\bfly|flye/, 'Fly'],
  [/extension/, 'Extension'],
  [/\bdip/, 'Dip'],
  [/crunch/, 'Crunch'],
  [/plank/, 'Plank'],
  [/bridge/, 'Bridge'],
  [/thrust/, 'Hip Thrust'],
  [/shrug/, 'Shrug'],
  [/stretch/, 'Stretch'],
  [/-smr|\bsmr\b/, 'Foam Roll (SMR)'],
  [/clean/, 'Clean'],
  [/snatch/, 'Snatch'],
  [/jerk/, 'Jerk'],
  [/swing/, 'Swing'],
  [/twist/, 'Twist'],
  [/jump|hop\b|bound/, 'Jump'],
  [/carry|walk/, 'Carry'],
  [/throw|toss/, 'Throw'],
  [/\bpull\b/, 'Pull'],
  [/\bpush\b/, 'Push'],
  [/hold\b/, 'Hold'],
];

function movementFor(name) {
  const n = name.toLowerCase();
  for (const [re, label] of MOVEMENT_PATTERNS) {
    if (re.test(n)) return label;
  }
  return 'Other';
}

// free-exercise-db categories -> the category our engines understand.
// 'stretching' selects hold mode; everything else is rep-counted.
function engineCategory(category) {
  if (category === 'stretching') return 'stretching';
  if (category === 'cardio' || category === 'plyometrics') return 'cardio';
  return 'strength';
}

function normalizeLevel(level) {
  return ['beginner', 'intermediate', 'advanced'].includes(level)
    ? level
    : (level === 'expert' ? 'advanced' : 'beginner');
}

// Catalog fields our picker needs but the original schema never had.
const NEW_COLUMNS = [
  ['catalog_id', 'TEXT'],
  ['muscle_group', 'TEXT'],
  ['movement', 'TEXT'],
  ['equipment', 'TEXT'],
  ['mechanic', 'TEXT'],
  ['force', 'TEXT'],
  ['instructions_json', "TEXT NOT NULL DEFAULT '[]'"],
  ['source', "TEXT NOT NULL DEFAULT 'local'"],
];

function migrate(db) {
  const existing = new Set(db.prepare('PRAGMA table_info(exercises)').all().map(c => c.name));
  const added = [];
  for (const [col, type] of NEW_COLUMNS) {
    if (!existing.has(col)) {
      db.exec(`ALTER TABLE exercises ADD COLUMN ${col} ${type}`);
      added.push(col);
    }
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_exercises_catalog ON exercises(catalog_id) WHERE catalog_id IS NOT NULL');
  db.exec('CREATE INDEX IF NOT EXISTS idx_exercises_group ON exercises(muscle_group, movement)');
  return added;
}

// The exercises that already carry gold-standard templates predate the catalog,
// so give them catalog coordinates too or they vanish from the grouped picker.
const EXISTING_MAP = {
  'Bicep Curl':           { muscle_group: 'biceps',      movement: 'Curl',    equipment: 'barbell' },
  'Squat':                { muscle_group: 'quadriceps',  movement: 'Squat',   equipment: 'barbell' },
  'Push-up':              { muscle_group: 'chest',       movement: 'Push-Up', equipment: 'body only' },
  'Shoulder Press':       { muscle_group: 'shoulders',   movement: 'Press',   equipment: 'barbell' },
  'Hip Hinge Stretch':    { muscle_group: 'hamstrings',  movement: 'Stretch', equipment: 'barbell' },
  'Boxing Cross':         { muscle_group: 'shoulders',   movement: 'Punch',   equipment: 'body only' },
  'Yoga Shoulder Stretch':{ muscle_group: 'shoulders',   movement: 'Stretch', equipment: 'body only' },
};

function backfillExisting(db) {
  const update = db.prepare(`
    UPDATE exercises
       SET muscle_group = ?, movement = ?, equipment = ?, source = 'trained'
     WHERE name = ? AND (muscle_group IS NULL OR muscle_group = '')
  `);
  let n = 0;
  for (const [name, meta] of Object.entries(EXISTING_MAP)) {
    n += update.run(meta.muscle_group, meta.movement, meta.equipment, name).changes;
  }
  return n;
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const jsonIdx = args.indexOf('--json');
  const jsonPath = jsonIdx !== -1 ? args[jsonIdx + 1] : DEFAULT_JSON;

  if (!fs.existsSync(jsonPath)) {
    console.error(`[import-catalog] Catalog JSON not found: ${jsonPath}`);
    process.exit(1);
  }
  if (!fs.existsSync(DB_PATH)) {
    console.error(`[import-catalog] Database not found: ${DB_PATH}. Start the backend once first.`);
    process.exit(1);
  }

  const catalog = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const db = new Database(DB_PATH);
  db.pragma('foreign_keys = ON');

  const added = migrate(db);
  if (added.length) console.log(`[import-catalog] Added columns: ${added.join(', ')}`);

  const backfilled = backfillExisting(db);
  if (backfilled) console.log(`[import-catalog] Tagged ${backfilled} existing trained exercise(s) with catalog fields`);

  const byCatalogId = db.prepare('SELECT id FROM exercises WHERE catalog_id = ?');
  const byName = db.prepare('SELECT id, catalog_id FROM exercises WHERE name = ?');

  const insert = db.prepare(`
    INSERT INTO exercises
      (id, name, category, description, difficulty, muscle_groups, approved,
       catalog_id, muscle_group, movement, equipment, mechanic, force, instructions_json, source)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, 'catalog')
  `);

  const updateMeta = db.prepare(`
    UPDATE exercises
       SET muscle_group = ?, movement = ?, equipment = ?, mechanic = ?, force = ?,
           instructions_json = ?, catalog_id = COALESCE(catalog_id, ?)
     WHERE id = ?
  `);

  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  const run = db.transaction(() => {
    for (const ex of catalog) {
      const muscle = (ex.primaryMuscles && ex.primaryMuscles[0]) || 'other';
      const movement = movementFor(ex.name);
      const instructions = JSON.stringify(ex.instructions || []);

      if (byCatalogId.get(ex.id)) { skipped += 1; continue; }

      // A locally trained exercise may already own this name — enrich it instead
      // of creating a duplicate row that would split the picker.
      const nameHit = byName.get(ex.name);
      if (nameHit) {
        updateMeta.run(
          muscle, movement, ex.equipment || null, ex.mechanic || null, ex.force || null,
          instructions, ex.id, nameHit.id
        );
        updated += 1;
        continue;
      }

      insert.run(
        uuidv4(),
        ex.name,
        engineCategory(ex.category),
        (ex.instructions && ex.instructions[0]) || `${ex.name} - standard form`,
        normalizeLevel(ex.level),
        JSON.stringify([...(ex.primaryMuscles || []), ...(ex.secondaryMuscles || [])]),
        ex.id,
        muscle,
        movement,
        ex.equipment || null,
        ex.mechanic || null,
        ex.force || null,
        instructions
      );
      inserted += 1;
    }
  });

  if (dryRun) {
    console.log(`[import-catalog] DRY RUN — ${catalog.length} catalog entries parsed, nothing written`);
  } else {
    run();
    console.log(`[import-catalog] inserted=${inserted} enriched=${updated} alreadyPresent=${skipped}`);
  }

  const totals = db.prepare(`
    SELECT COUNT(*) AS total,
           SUM(CASE WHEN template_id IS NOT NULL THEN 1 ELSE 0 END) AS trained,
           COUNT(DISTINCT muscle_group) AS muscles,
           COUNT(DISTINCT muscle_group || '|' || COALESCE(movement,'')) AS movements
      FROM exercises WHERE approved = 1
  `).get();
  console.log(
    `[import-catalog] catalog now: ${totals.total} exercises, ${totals.trained} trained, ` +
    `${totals.muscles} muscle groups, ${totals.movements} movement groups`
  );

  db.close();
}

main();
