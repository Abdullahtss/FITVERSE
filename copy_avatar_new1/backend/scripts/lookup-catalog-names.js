/** Exact-name lookups for ambiguous local-video mappings. */
const path = require('path');
const Database = require('better-sqlite3');

const db = new Database(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'avatar_buddy.db'), { readonly: true });

const PATTERNS = [
  '%Hammer Curl%',
  '%Standing Biceps Cable%',
  '%Cable Curl%',
  'Dumbbell Bicep Curl',
  '%Reverse Dumbbell%',
  '%Reverse Grip%Bench%',
  '%Flat%Fly%',
  'Dumbbell Flyes',
  '%Cable Crossover%',
  '%Standing Cable%Fly%',
  '%Leg Curl%',
  '%Hamstring Curl%',
  'Barbell Deadlift',
  '%Goblet%',
  '%Bulgarian%',
  '%Split Squat%',
  'Dumbbell Squat',
  'Dumbbell Lunges',
  '%Reverse Lunge%',
  '%Leg Press%',
  'Standing Dumbbell Press',
  '%Side Lateral%',
  '%Lateral Raise%',
  '%Landmine%',
  '%Kneeling%Press%',
  '%Incline%Rear%',
  '%Rear Delt Fly%',
  '%Military Press%',
  'Seated Palms-Down Barbell Wrist Curl',
  'Seated Palm-Up Barbell Wrist Curl',
  'Palms-Up Dumbbell Wrist Curl Over A Bench',
  '%Neutral%',
  '%Superman%',
  '%Hip Crossover%',
  '%V-Sit%',
  '%Jackknife%',
  'Dumbbell Deadlift',
  '%Smith Machine Deadlift%',
  '%Seated%Shrug%',
  'Gittleson%',
  '%High Pull%',
  'Seated Triceps Press',
  '%Close-Grip Barbell Bench%',
  'Triceps Pushdown',
  '%Pushdown%Bar%',
  'One-Arm Dumbbell Row',
  'T-Bar Row%',
  '%Tripod%',
  '%90%',
  'Alternate Hammer Curl',
  '%Alternate%Seated%',
];

for (const p of PATTERNS) {
  const rows = db.prepare(`
    SELECT name, muscle_group, movement, equipment,
           CASE WHEN template_id IS NULL OR template_id = '' THEN 0 ELSE 1 END AS trained
      FROM exercises
     WHERE name LIKE ?
     ORDER BY LENGTH(name) ASC
     LIMIT 8
  `).all(p);
  console.log(`\n${p}`);
  if (!rows.length) { console.log('   (none)'); continue; }
  for (const r of rows) {
    console.log(`   ${r.trained ? 'TRAINED' : '      '}  ${r.name}  [${r.muscle_group}/${r.equipment}]`);
  }
}

db.close();
