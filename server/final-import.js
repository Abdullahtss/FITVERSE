const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function finalImport() {
  try {
    console.log('\n=== FINAL BACKUP DATA IMPORT ===\n');

    console.log('[1/2] Reading backup file...');
    const backupPath = path.join(__dirname, '..', '..', 'db_cluster-29-07-2026@03-36-38.backup', 'db_cluster-29-07-2026@03-36-38.backup');
    const content = fs.readFileSync(backupPath, 'utf8');
    console.log('✓ File loaded');

    console.log('\n[2/2] Importing data...\n');

    // Extract public schema data using line numbers
    const lines = content.split('\n');
    const dataRanges = [
      { table: 'bookings', start: 4191, end: 4210 },
      { table: 'notifications', start: 4210, end: 4241 },
      { table: 'sessions', start: 4241, end: 4249 },
      { table: 'trainer_reviews', start: 4249, end: 4257 },
      { table: 'trainers', start: 4257, end: 4279 },
      { table: 'users', start: 4279, end: 4295 }
    ];

    let totalImported = 0;

    for (const range of dataRanges) {
      const copyLine = lines[range.start].trim();
      if (!copyLine.startsWith('COPY')) {
        console.log(`⚠ Skipping ${range.table} - no COPY statement found`);
        continue;
      }

      // Extract column names from COPY statement
      const match = copyLine.match(/COPY public\."?(\w+)"?\s*\((.+?)\)/);
      if (!match) {
        console.log(`⚠ Could not parse columns for ${range.table}`);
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

        // Parse tab-separated values
        const parts = line.split('\t');
        if (parts.length !== columns.length) {
          skipCount++;
          continue;
        }

        // Process NULL values and handle special characters
        const values = parts.map(p => {
          if (p === '\\N') return null;
          // Unescape common escape sequences
          return p
            .replace(/\\\\/g, '\\')
            .replace(/\\n/g, '\n')
            .replace(/\\r/g, '\r')
            .replace(/\\t/g, '\t');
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
          if (skipCount <= 2) {
            console.log(`    Note: ${err.message.split('\n')[0]}`);
          }
        }
      }

      console.log(`  ✓ ${range.table}: ${importCount} records (${skipCount} skipped)`);
    }

    // Verify
    console.log('\n✓ Import Summary:');
    const tables = ['users', 'trainers', 'sessions', 'bookings', 'notifications', 'trainer_reviews'];
    let verifyTotal = 0;

    for (const table of tables) {
      const result = await pool.query(`SELECT COUNT(*) as count FROM public."${table}";`);
      const count = result.rows[0].count;
      verifyTotal += count;
      if (count > 0) {
        console.log(`  • ${table}: ${count} records`);
      }
    }

    console.log(`\nTotal records in database: ${verifyTotal}`);
    console.log('\n=== IMPORT COMPLETE ===');
    console.log('\nYour Neon database is ready with imported data!\n');

  } catch (err) {
    console.error('ERROR:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

finalImport();
