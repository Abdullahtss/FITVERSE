const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

// Import order respecting foreign key dependencies
const importOrder = [
  { table: 'users', start: 4279, end: 4295 },
  { table: 'trainers', start: 4257, end: 4279 },
  { table: 'trainer_reviews', start: 4249, end: 4257 },
  { table: 'sessions', start: 4241, end: 4249 },
  { table: 'bookings', start: 4191, end: 4210 },
  { table: 'notifications', start: 4210, end: 4241 }
];

async function importOrdered() {
  try {
    console.log('\n=== ORDERED BACKUP DATA IMPORT ===\n');

    console.log('[1/2] Reading backup file...');
    const backupPath = path.join(__dirname, '..', '..', 'db_cluster-29-07-2026@03-36-38.backup', 'db_cluster-29-07-2026@03-36-38.backup');
    const content = fs.readFileSync(backupPath, 'utf8');
    const lines = content.split('\n');
    console.log('✓ File loaded\n');

    console.log('[2/2] Importing in dependency order...\n');

    let totalImported = 0;

    for (const range of importOrder) {
      const copyLine = lines[range.start].trim();
      if (!copyLine.startsWith('COPY')) {
        console.log(`⚠ ${range.table}: No COPY statement found`);
        continue;
      }

      // Extract column names
      const match = copyLine.match(/COPY public\."?(\w+)"?\s*\((.+?)\)/);
      if (!match) {
        console.log(`⚠ ${range.table}: Could not parse columns`);
        continue;
      }

      const columns = match[2].split(',').map(col => col.trim().replace(/"/g, ''));
      const dataLines = lines.slice(range.start + 1, range.end).filter(line => {
        const trimmed = line.trim();
        return trimmed && trimmed !== '\\.' && !trimmed.startsWith('--');
      });

      if (dataLines.length === 0) {
        console.log(`  ${range.table}: No records`);
        continue;
      }

      let importCount = 0;
      let skipCount = 0;

      for (const line of dataLines) {
        if (line.trim() === '' || line.trim() === '\\.') continue;

        const parts = line.split('\t');
        if (parts.length !== columns.length) {
          skipCount++;
          continue;
        }

        const values = parts.map(p => {
          if (p === '\\N') return null;
          return p.replace(/\\\\/g, '\\').replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t');
        });

        try {
          const placeholders = columns.map((_, i) => `$${i + 1}`).join(',');
          const columnsList = columns.map(c => `"${c}"`).join(',');
          const query = `INSERT INTO public."${range.table}" (${columnsList}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;

          await pool.query(query, values);
          importCount++;
          totalImported++;
        } catch (err) {
          skipCount++;
        }
      }

      console.log(`  ✓ ${range.table}: ${importCount} records${skipCount > 0 ? ` (${skipCount} errors)` : ''}`);
    }

    // Verify
    console.log('\n✓ Verification:\n');
    const tables = ['users', 'trainers', 'trainer_reviews', 'sessions', 'bookings', 'notifications'];
    let verifyTotal = 0;

    for (const table of tables) {
      const result = await pool.query(`SELECT COUNT(*) as count FROM public."${table}";`);
      const count = result.rows[0].count;
      verifyTotal += count;
      console.log(`  • ${table}: ${count} records`);
    }

    console.log(`\n  TOTAL: ${verifyTotal} records imported`);
    console.log('\n=== IMPORT COMPLETE ===\n');

  } catch (err) {
    console.error('ERROR:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

importOrdered();
