/**
 * Checks every catalog name in gold-standard-pipeline/kaggle_exercise_map.json
 * actually exists, so the seeding run can't silently create duplicate exercises.
 */
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const MAP_PATH = path.join(__dirname, '..', '..', '..', 'gold-standard-pipeline', 'kaggle_exercise_map.json');
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'avatar_buddy.db');

const { map } = JSON.parse(fs.readFileSync(MAP_PATH, 'utf8'));
const db = new Database(DB_PATH, { readonly: true });
const lookup = db.prepare('SELECT name, muscle_group, movement, equipment, category, template_id FROM exercises WHERE name = ?');

let missing = 0;
let trained = 0;
for (const [folder, name] of Object.entries(map)) {
  const row = lookup.get(name);
  if (!row) {
    console.log(`MISS  ${folder.padEnd(22)} -> "${name}" not in catalog`);
    missing += 1;
    continue;
  }
  if (row.template_id) trained += 1;
  const flag = row.template_id ? ' [already trained]' : '';
  console.log(`ok    ${folder.padEnd(22)} -> ${row.name.padEnd(42)} ${row.muscle_group}/${row.movement}/${row.equipment}${flag}`);
}

const total = Object.keys(map).length;
console.log(`\n${total - missing}/${total} mappings resolve, ${trained} already have templates, ${missing} missing`);
db.close();
process.exit(missing ? 1 : 0);
