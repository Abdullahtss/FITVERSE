/** Confirms every trained exercise still yields drawable multi-angle demo clips. */
const BASE = process.env.BASE_URL || 'http://localhost:4000';

async function get(p) {
  const res = await fetch(`${BASE}${p}`);
  const body = await res.json();
  if (!res.ok || !body.success) throw new Error(`${p} -> ${res.status} ${body.error || ''}`);
  return body.data;
}

(async () => {
  const trained = await get('/api/exercises?trained=true');
  console.log(`${trained.length} trained exercises\n`);

  for (const ex of trained) {
    try {
      const demo = await get(`/api/exercises/${ex.id}/demo`);
      const drawable = demo.clips.filter(c =>
        c.frames.some(f => (f.landmarks || []).some(l => (l.visibility ?? 1) > 0.05))
      ).length;
      const secs = demo.clips.map(c => Math.round(c.sourceDurationMs / 1000)).join('/');
      console.log(
        `  ${ex.name.padEnd(36)} ${String(demo.clips.length).padStart(2)} angles ` +
        `(${drawable} drawable)  source secs: ${secs}`
      );
    } catch (err) {
      console.log(`  ${ex.name.padEnd(36)} DEMO FAILED: ${err.message}`);
    }
  }
})();
