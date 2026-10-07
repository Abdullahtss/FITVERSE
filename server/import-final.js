const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function importAllData() {
  try {
    console.log('\n=== FINAL DATA IMPORT (Duplicate Handling) ===\n');

    console.log('[1/2] Parsing backup...');
    const backupPath = path.join(__dirname, '..', '..', 'db_cluster-29-07-2026@03-36-38.backup', 'db_cluster-29-07-2026@03-36-38.backup');
    const content = fs.readFileSync(backupPath, 'utf8');

    const tables = ['users', 'trainers', 'trainer_reviews', 'sessions', 'bookings', 'notifications'];
    const tableBlocks = {};

    for (const table of tables) {
      const pattern = new RegExp(`COPY public\\.${table}\\s*\\((.+?)\\)\\s*FROM\\s*stdin;([\\s\\S]*?)\\n\\\\\\.\\s*\n`, 'i');
      const match = content.match(pattern);

      if (match) {
        const columns = match[1].split(',').map(col => col.trim().replace(/"/g, ''));
        const dataBlock = match[2].trim();
        const dataLines = dataBlock.split('\n').filter(line => line.trim() && line.trim() !== '\\.');

        tableBlocks[table] = { columns, dataLines, count: dataLines.length };
      }
    }

    console.log('✓ Backup parsed\n');
    console.log('Data found:');
    for (const [table, data] of Object.entries(tableBlocks)) {
      if (data.count > 0) {
        console.log(`  • ${table}: ${data.count} records`);
      }
    }

    console.log('\n[2/2] Importing data...\n');

    const client = await pool.connect();
    try {
      let totalImported = 0;
      let totalSkipped = 0;

      for (const table of tables) {
        if (!tableBlocks[table] || tableBlocks[table].count === 0) {
          console.log(`  ${table}: (no data)`);
          continue;
        }

        const { columns, dataLines } = tableBlocks[table];
        let importedCount = 0;
        let skippedCount = 0;

        for (const line of dataLines) {
          const parts = line.split('\t');
          if (parts.length !== columns.length) {
            skippedCount++;
            continue;
          }

          const values = parts.map(p => {
            if (p === '\\N') return null;
            return p.replace(/\\\\/g, '\\').replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t');
          });

          try {
            const placeholders = columns.map((_, i) => `$${i + 1}`).join(',');
            const colsList = columns.map(c => `"${c}"`).join(',');
            // Use ON CONFLICT DO NOTHING to skip duplicates
            const query = `INSERT INTO public."${table}" (${colsList}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;

            const result = await client.query(query, values);
            if (result.rowCount > 0) {
              importedCount++;
              totalImported++;
            } else {
              skippedCount++;
              totalSkipped++;
            }
          } catch (err) {
            skippedCount++;
            totalSkipped++;
          }
        }

        console.log(`  ✓ ${table}: ${importedCount} new, ${skippedCount} skipped`);
      }

      console.log(`\n✓ Importing complete`);
      console.log(`  Total new records: ${totalImported}`);
      console.log(`  Skipped (duplicates/errors): ${totalSkipped}\n`);

      // Final count
      console.log('FINAL DATABASE COUNT:\n');
      let total = 0;
      for (const table of tables) {
        const result = await client.query(`SELECT COUNT(*) as count FROM public."${table}";`);
        const count = result.rows[0].count;
        total += count;
        console.log(`  • ${table}: ${count}`);
      }

      console.log(`\n  TOTAL: ${total} records\n`);
      console.log('=== SUCCESS ===\n');

    } finally {
      client.release();
    }

  } catch (err) {
    console.error('\n✗ Error:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

importAllData();
