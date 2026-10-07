/** Confirms an imported catalog variation carries instructions through the API. */
const path = require('path');
const Database = require('better-sqlite3');

const db = new Database(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'avatar_buddy.db'), { readonly: true });
const row = db.prepare(`
  SELECT id, name, muscle_group, movement, equipment, category, difficulty, instructions_json
    FROM exercises
   WHERE catalog_id IS NOT NULL AND name LIKE '%Hammer Curl%'
   LIMIT 1
`).get();
db.close();

if (!row) {
  console.error('No catalog row found');
  process.exit(1);
}

(async () => {
  const res = await fetch(`http://localhost:4000/api/exercises/${row.id}`);
  const body = await res.json();
  const d = body.data;
  console.log(`${d.name}`);
  console.log(`  ${d.muscle_group} / ${d.movement} / ${d.equipment} / ${d.category} / ${d.difficulty}`);
  console.log(`  template_id: ${d.template_id ?? 'null (needs training)'}`);
  console.log(`  instructions: ${d.instructions.length} steps`);
  if (d.instructions[0]) console.log(`    1. ${d.instructions[0]}`);
})();
