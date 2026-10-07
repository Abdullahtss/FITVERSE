const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function smartImportBackup() {
  try {
    console.log('\n=== SMART BACKUP IMPORT (COPY FORMAT) ===\n');

    // Read backup file
    console.log('[1/3] Reading backup file...');
    const backupPath = path.join(__dirname, '..', '..', 'db_cluster-29-07-2026@03-36-38.backup', 'db_cluster-29-07-2026@03-36-38.backup');
    const backupContent = fs.readFileSync(backupPath, 'utf8');
    console.log(`✓ Loaded (${(backupContent.length / 1024 / 1024).toFixed(2)} MB)`);

    // Tables we want to import
    const targetTables = ['users', 'trainers', 'sessions', 'bookings', 'notifications', 'trainer_reviews'];

    console.log('\n[2/3] Extracting data for each table...');

    for (const table of targetTables) {
      console.log(`\n  Processing "${table}"...`);

      // Find COPY statement for this table
      const copyPattern = new RegExp(`COPY public\\.${table}\\(([^)]+)\\) FROM stdin;([\\s\\S]*?)\\\\\.`, 'i');
      const match = backupContent.match(copyPattern);

      if (!match) {
        console.log(`    ⚠ No data found for ${table}`);
        continue;
      }

      const columns = match[1].split(',').map(col => col.trim());
      const dataLines = match[2].trim().split('\n');

      // Skip empty tables
      if (dataLines.length === 0 || (dataLines.length === 1 && dataLines[0].trim() === '')) {
        console.log(`    → No records`);
        continue;
      }

      let insertCount = 0;
      let errorCount = 0;

      // Process data in batches
      for (let i = 0; i < dataLines.length; i += 100) {
        const batch = dataLines.slice(i, i + 100);
        const values = [];

        for (const line of batch) {
          if (line.trim() === '' || line.trim() === '\\.') continue;

          const parts = line.split('\t');
          if (parts.length !== columns.length) continue;

          // Convert NULL values
          const processedParts = parts.map(p => p === '\\N' ? null : p);
          values.push(processedParts);
        }

        if (values.length === 0) continue;

        // Build INSERT query
        const placeholders = columns.map((_, i) => `$${i + 1}`).join(',');
        const columnsList = columns.map(c => `"${c}"`).join(',');

        for (const row of values) {
          try {
            const query = `INSERT INTO public."${table}" (${columnsList}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;
            await pool.query(query, row);
            insertCount++;
          } catch (err) {
            errorCount++;
            if (errorCount <= 3) {
              console.log(`      ⚠ Error: ${err.message.split('\n')[0]}`);
            }
          }
        }
      }

      console.log(`    ✓ Imported ${insertCount} records (${errorCount} errors/skipped)`);
    }

    // Verify data
    console.log('\n[3/3] Verifying imported data...\n');

    for (const table of targetTables) {
      const result = await pool.query(`SELECT COUNT(*) as count FROM public."${table}";`);
      const count = result.rows[0].count;
      if (count > 0) {
        console.log(`  ✓ ${table}: ${count} records`);
      }
    }

    console.log('\n=== IMPORT COMPLETE ===\n');

  } catch (err) {
    console.error('ERROR:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

smartImportBackup();
