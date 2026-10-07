/**
 * The Kaggle workout dataset has 22 exercise folders. This finds the closest
 * catalog variation name for each so seeded templates land on the right
 * variation instead of creating a duplicate generic exercise.
 */
const path = require('path');
const Database = require('better-sqlite3');

const KAGGLE_FOLDERS = [
  'barbell biceps curl', 'bench press', 'chest fly machine', 'deadlift',
  'decline bench press', 'hammer curl', 'hip thrust', 'incline bench press',
  'lat pulldown', 'lateral raise', 'leg extension', 'leg raises', 'plank',
  'pull Up', 'push-up', 'romanian deadlift', 'russian twist', 'shoulder press',
  'squat', 't bar row', 'tricep Pushdown', 'tricep dips',
];

const db = new Database(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'avatar_buddy.db'), { readonly: true });
const all = db.prepare(`SELECT name, muscle_group, movement, equipment, template_id FROM exercises WHERE approved = 1`).all();
db.close();

const STOP = new Set(['the', 'a', 'with', 'and', 'of', 'on', 'to']);
const tokens = s => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(t => t && !STOP.has(t));

function score(folder, name) {
  const f = tokens(folder);
  const n = tokens(name);
  const hits = f.filter(t => n.includes(t)).length;
  if (!hits) return -1;
  // Reward covering the folder's words, penalise very long catalog names
  return hits / f.length - (n.length - hits) * 0.04;
}

for (const folder of KAGGLE_FOLDERS) {
  const ranked = all
    .map(ex => ({ ex, s: score(folder, ex.name) }))
    .filter(r => r.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 3);

  console.log(`\n${folder}`);
  if (!ranked.length) {
    console.log('   (no catalog match)');
    continue;
  }
  for (const r of ranked) {
    const flag = r.ex.template_id ? ' [already trained]' : '';
    console.log(`   ${r.s.toFixed(2)}  ${r.ex.name}  (${r.ex.muscle_group}/${r.ex.movement}/${r.ex.equipment})${flag}`);
  }
}
