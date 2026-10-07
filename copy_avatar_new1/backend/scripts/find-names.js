/** Look up exact catalog names for the ambiguous Kaggle folder mappings. */
const path = require('path');
const Database = require('better-sqlite3');

const db = new Database(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'avatar_buddy.db'), { readonly: true });

const QUERIES = [
  ['flat barbell bench press', `name LIKE '%Bench Press%' AND name NOT LIKE '%Incline%' AND name NOT LIKE '%Decline%' AND equipment='barbell'`],
  ['chest fly',                `movement='Fly' AND muscle_group='chest'`],
  ['abs leg raise',            `movement='Leg Raise' AND muscle_group='abdominals'`],
  ['pull-up bodyweight',       `movement='Pull-Up' AND (equipment='body only' OR equipment IS NULL)`],
  ['push-up catalog',          `movement='Push-Up' AND name LIKE 'Push%' AND catalog_id IS NOT NULL`],
  ['t-bar row',                `name LIKE '%T-Bar Row%'`],
  ['leg extension',            `name LIKE '%Leg Extension%'`],
  ['triceps pushdown',         `name LIKE '%Pushdown%' AND muscle_group='triceps'`],
  ['tricep dips',              `movement='Dip' AND muscle_group='triceps'`],
];

for (const [label, where] of QUERIES) {
  const rows = db.prepare(`SELECT name, muscle_group, equipment FROM exercises WHERE ${where} ORDER BY LENGTH(name) ASC LIMIT 6`).all();
  console.log(`\n${label}`);
  for (const r of rows) console.log(`   ${r.name}  [${r.muscle_group} / ${r.equipment}]`);
  if (!rows.length) console.log('   (none)');
}

db.close();
