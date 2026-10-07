const path = require('path');
const Database = require('better-sqlite3');
const db = new Database(path.join(__dirname, '..', 'data', 'avatar_buddy.db'), { readonly: true });
const t = db.prepare(`
  SELECT COUNT(*) AS total,
         SUM(CASE WHEN template_id IS NOT NULL THEN 1 ELSE 0 END) AS trained
    FROM exercises WHERE approved = 1
`).get();
console.log(`trained=${t.trained} of ${t.total}`);
const recent = db.prepare(`
  SELECT name, muscle_group, movement FROM exercises
   WHERE template_id IS NOT NULL
   ORDER BY updated_at DESC LIMIT 12
`).all();
for (const r of recent) console.log(`  ${r.name}  [${r.muscle_group}/${r.movement}]`);
db.close();
