/** Hits the running backend to confirm the catalog endpoints feed the picker correctly. */
const BASE = process.env.BASE_URL || 'http://localhost:4000';

async function get(pathname) {
  const res = await fetch(`${BASE}${pathname}`);
  const body = await res.json();
  if (!res.ok || !body.success) throw new Error(`${pathname} -> ${res.status} ${body.error || ''}`);
  return body.data;
}

(async () => {
  const all = await get('/api/exercises');
  console.log(`GET /api/exercises            -> ${all.length} exercises`);
  console.log(`   trained: ${all.filter(e => e.template_id).length}`);
  console.log(`   carrying catalog fields: ${all.filter(e => e.muscle_group).length}`);
  console.log(`   payload size: ${Math.round(JSON.stringify(all).length / 1024)} KB`);

  const groups = await get('/api/exercises/groups');
  console.log(`\nGET /api/exercises/groups     -> ${groups.length} muscle groups`);
  for (const g of groups.slice(0, 5)) {
    const top = g.movements.slice(0, 3).map(m => `${m.movement}(${m.variations})`).join(', ');
    console.log(`   ${g.muscle.padEnd(14)} ${String(g.variations).padStart(3)} variations, ${g.trained} trained | ${top}`);
  }

  const biceps = await get('/api/exercises?muscle=biceps&movement=Curl');
  console.log(`\nGET ?muscle=biceps&movement=Curl -> ${biceps.length} variations`);
  console.log(`   trained here: ${biceps.filter(e => e.template_id).map(e => e.name).join(', ') || 'none'}`);
  console.log(`   sample: ${biceps.slice(0, 4).map(e => `${e.name} [${e.equipment}]`).join(' | ')}`);

  const trained = await get('/api/exercises?trained=true');
  console.log(`\nGET ?trained=true             -> ${trained.length}`);
  for (const e of trained) {
    console.log(`   ${e.name.padEnd(22)} ${e.muscle_group} / ${e.movement}`);
  }

  const one = await get(`/api/exercises/${trained[0].id}`);
  console.log(`\nGET /api/exercises/:id        -> ${one.name}, instructions: ${one.instructions.length} steps`);

  const demo = await get(`/api/exercises/${trained[0].id}/demo`);
  console.log(`GET /:id/demo                 -> ${demo.clips.length} camera angles, loop ${demo.demoDurationMs / 1000}s`);
})().catch(err => {
  console.error('FAILED:', err.message);
  process.exit(1);
});
