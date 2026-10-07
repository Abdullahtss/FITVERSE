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
    console.log('\n=== SMART DATA IMPORT (Finding COPY Blocks) ===\n');

    console.log('[1/2] Reading and parsing backup file...');
    const backupPath = path.join(__dirname, '..', '..', 'db_cluster-29-07-2026@03-36-38.backup', 'db_cluster-29-07-2026@03-36-38.backup');
    const content = fs.readFileSync(backupPath, 'utf8');

    // Find all COPY blocks for public schema tables
    const tables = ['users', 'trainers', 'trainer_reviews', 'sessions', 'bookings', 'notifications'];
    const tableBlocks = {};

    for (const table of tables) {
      const pattern = new RegExp(`COPY public\\.${table}\\s*\\((.+?)\\)\\s*FROM\\s*stdin;([\\s\\S]*?)\\n\\\\\\.\\s*\n`, 'i');
      const match = content.match(pattern);

      if (match) {
        const columns = match[1].split(',').map(col => col.trim().replace(/"/g, ''));
        const dataBlock = match[2].trim();
        const dataLines = dataBlock.split('\n').filter(line => line.trim() && line.trim() !== '\\.');

        tableBlocks[table] = {
          columns,
          dataLines,
          count: dataLines.length
        };
      }
    }

    console.log('✓ Backup parsed\n');
    console.log('Found data in:');
    for (const [table, data] of Object.entries(tableBlocks)) {
      if (data.count > 0) {
        console.log(`  • ${table}: ${data.count} records`);
      }
    }

    // Import data
    console.log('\n[2/2] Importing to Neon...\n');

    const client = await pool.connect();
    try {
      await client.query('BEGIN TRANSACTION');
      await client.query('SET CONSTRAINTS ALL DEFERRED');

      let totalImported = 0;

      for (const table of tables) {
        if (!tableBlocks[table] || tableBlocks[table].count === 0) {
          console.log(`  ${table}: 0 records`);
          continue;
        }

        const { columns, dataLines } = tableBlocks[table];
        let importedCount = 0;
        let errorCount = 0;

        for (const line of dataLines) {
          const parts = line.split('\t');
          if (parts.length !== columns.length) {
            errorCount++;
            continue;
          }

          const values = parts.map(p => {
            if (p === '\\N') return null;
            return p.replace(/\\\\/g, '\\').replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t');
          });

          try {
            const placeholders = columns.map((_, i) => `$${i + 1}`).join(',');
            const colsList = columns.map(c => `"${c}"`).join(',');
            const query = `INSERT INTO public."${table}" (${colsList}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;

            await client.query(query, values);
            importedCount++;
            totalImported++;
          } catch (err) {
            errorCount++;
          }
        }

        console.log(`  ✓ ${table}: ${importedCount} records${errorCount > 0 ? ` (${errorCount} errors)` : ''}`);
      }

      console.log('\nCommitting transaction...');
      await client.query('COMMIT');
      console.log('✓ Committed\n');

      // Verify
      console.log('VERIFICATION:\n');
      let verifyTotal = 0;

      for (const table of tables) {
        const result = await client.query(`SELECT COUNT(*) as count FROM public."${table}";`);
        const count = result.rows[0].count;
        verifyTotal += count;
        console.log(`  • ${table}: ${count} records`);
      }

      console.log(`\n  TOTAL: ${verifyTotal} records in Neon`);
      console.log('\n=== SUCCESS ===\n');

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
