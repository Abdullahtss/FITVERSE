/** Fast DB check: trained rows, landmark presence, and a few live /demo calls. */
const path = require('path');
const Database = require('better-sqlite3');

const BASE = process.env.BASE_URL || 'http://localhost:4000';
const db = new Database(path.join(__dirname, '..', 'data', 'avatar_buddy.db'), { readonly: true });

const totals = db.prepare(`
  SELECT COUNT(*) AS total,
         SUM(CASE WHEN template_id IS NOT NULL THEN 1 ELSE 0 END) AS trained
    FROM exercises WHERE approved = 1
`).get();

const rows = db.prepare(`
  SELECT e.name, e.muscle_group, e.movement, e.id, t.rep_count, t.frame_count,
         t.rep_frames_json, t.frames_json
    FROM exercises e
    JOIN exercise_templates t ON t.id = e.template_id
   WHERE e.approved = 1
   ORDER BY e.muscle_group, e.name
`).all();

function hasLm(json) {
  try {
    const data = JSON.parse(json || '[]');
    const first = Array.isArray(data[0]) ? data[0][0] : data[0];
    return Array.isArray(first?.landmarks) && first.landmarks.length > 0;
  } catch {
    return false;
  }
}

console.log(`${totals.trained} trained / ${totals.total} catalog\n`);
let missing = 0;
const byMuscle = {};
for (const r of rows) {
  const ok = hasLm(r.rep_frames_json) || hasLm(r.frames_json);
  if (!ok) missing += 1;
  const g = r.muscle_group || 'other';
  byMuscle[g] = (byMuscle[g] || 0) + 1;
  const flag = ok ? 'lm' : 'NO-LM';
  console.log(`  ${flag.padEnd(5)} ${String(r.rep_count).padStart(2)} reps  ${String(r.frame_count).padStart(4)} frames  ${r.name}  [${g}/${r.movement}]`);
}
console.log(`\nlandmarks missing: ${missing}`);
console.log('trained per muscle:', Object.entries(byMuscle).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(', '));
db.close();

(async () => {
  try {
    const health = await fetch(`${BASE}/health`);
    if (!health.ok) throw new Error(`health ${health.status}`);
  } catch (err) {
    console.log(`\nAPI not reachable (${err.message}) — start the avatar backend to live-check /demo`);
    return;
  }
  const list = await fetch(`${BASE}/api/exercises?trained=true`).then(r => r.json());
  const trained = list.data || [];
  console.log(`\nAPI trained=${trained.length}`);
  const sample = trained.filter(e =>
    ['Goblet Squat', 'Hammer Curls', 'Barbell Curl', 'Seated Cable Rows', "World's Greatest Stretch"].includes(e.name)
  );
  for (const ex of sample.length ? sample : trained.slice(0, 5)) {
    const demo = await fetch(`${BASE}/api/exercises/${ex.id}/demo`).then(r => r.json());
    const d = demo.data || {};
    const drawable = (d.clips || []).filter(c =>
      (c.frames || []).some(f => (f.landmarks || []).some(l => (l.visibility ?? 1) > 0.05))
    ).length;
    console.log(`  demo ${ex.name}: ${d.clips?.length || 0} angles, ${drawable} drawable`);
  }
})();
