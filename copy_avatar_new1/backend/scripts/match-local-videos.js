/**
 * Rank catalog names for each clip in exercise_dataset/Video so we can map
 * videos onto existing (preferably untrained) variations instead of creating
 * duplicate exercises.
 *
 * Usage:  node scripts/match-local-videos.js
 */
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const VIDEO_ROOT = path.join(__dirname, '..', '..', '..', 'exercise_dataset', 'Video');
const db = new Database(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'avatar_buddy.db'), { readonly: true });
const all = db.prepare(`
  SELECT name, muscle_group, movement, equipment, template_id
    FROM exercises WHERE approved = 1
`).all();
db.close();

const STOP = new Set([
  'the', 'a', 'an', 'with', 'and', 'of', 'on', 'to', 'video', 'exercise',
  'guide', 'tips', 'for', 'into', 'over', 'into', 'alt', 'bilateral',
]);

function tokens(s) {
  return s.toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter(t => t && !STOP.has(t) && !/^\d+$/.test(t));
}

function cleanStem(filename) {
  return filename
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]\d+$/, '')
    .replace(/\s*-\s*Video Exercise Guide & Tips/i, '')
    .replace(/^\d+\s*-\s*/, '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function score(query, name) {
  const q = tokens(query);
  const n = tokens(name);
  if (!q.length) return -1;
  const hits = q.filter(t => n.includes(t)).length;
  if (!hits) return -1;
  return hits / q.length - (n.length - hits) * 0.03;
}

function collectVideos(dir, acc = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) collectVideos(p, acc);
    else if (/\.(mp4|mov|avi|mkv|webm)$/i.test(ent.name)) acc.push(p);
  }
  return acc;
}

const videos = collectVideos(VIDEO_ROOT);
console.log(`${videos.length} clips, ${all.length} catalog exercises\n`);

for (const file of videos) {
  const rel = path.relative(VIDEO_ROOT, file).replace(/\\/g, '/');
  const stem = cleanStem(path.basename(file));
  const ranked = all
    .map(ex => ({ ex, s: score(stem, ex.name) }))
    .filter(r => r.s > 0.25)
    .sort((a, b) => b.s - a.s)
    .slice(0, 4);

  console.log(`${rel}`);
  console.log(`   query: ${stem}`);
  if (!ranked.length) {
    console.log('   (no catalog match)');
    continue;
  }
  for (const r of ranked) {
    const flag = r.ex.template_id ? ' [TRAINED]' : '';
    console.log(
      `   ${r.s.toFixed(2)}  ${r.ex.name}  (${r.ex.muscle_group}/${r.ex.movement}/${r.ex.equipment})${flag}`
    );
  }
}
