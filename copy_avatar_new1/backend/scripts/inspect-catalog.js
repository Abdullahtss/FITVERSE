/** Quick sanity check on how the imported catalog groups into the Coach Mode picker. */
const path = require('path');
const Database = require('better-sqlite3');

const db = new Database(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'avatar_buddy.db'), { readonly: true });
const q = (sql, ...p) => db.prepare(sql).all(...p);

console.log('=== biceps movement groups ===');
for (const r of q(`SELECT movement, COUNT(*) c, SUM(CASE WHEN template_id IS NOT NULL THEN 1 ELSE 0 END) t
                     FROM exercises WHERE muscle_group='biceps' GROUP BY movement ORDER BY c DESC`)) {
  console.log(`   ${r.movement.padEnd(18)} ${r.c} variations, trained: ${r.t}`);
}

const other = q(`SELECT COUNT(*) c FROM exercises WHERE movement='Other'`)[0].c;
console.log(`\n=== ungrouped ("Other") = ${other} ===`);
for (const r of q(`SELECT name, muscle_group FROM exercises WHERE movement='Other' LIMIT 12`)) {
  console.log(`   ${r.name}  [${r.muscle_group}]`);
}

console.log('\n=== trained exercises ===');
for (const r of q(`SELECT name, muscle_group, movement, equipment, source FROM exercises WHERE template_id IS NOT NULL`)) {
  console.log(`   ${r.name.padEnd(24)} ${r.muscle_group} / ${r.movement} / ${r.equipment} [${r.source}]`);
}

console.log('\n=== biggest movement groups overall ===');
for (const r of q(`SELECT muscle_group, movement, COUNT(*) c FROM exercises
                    GROUP BY muscle_group, movement ORDER BY c DESC LIMIT 12`)) {
  console.log(`   ${r.muscle_group.padEnd(14)} ${r.movement.padEnd(16)} ${r.c}`);
}

db.close();
