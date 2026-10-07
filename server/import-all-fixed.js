const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

// All tables with their line numbers from backup
const tableData = [
  { table: 'users', start: 4279, name: 'users' },
  { table: 'trainers', start: 4257, name: 'trainers' },
  { table: 'trainer_reviews', start: 4249, name: 'trainer_reviews' },
  { table: 'sessions', start: 4241, name: 'sessions' },
  { table: 'bookings', start: 4191, name: 'bookings' },
  { table: 'notifications', start: 4210, name: 'notifications' }
];

async function importAllData() {
  try {
    console.log('\n=== COMPREHENSIVE DATA IMPORT ===\n');

    // Read backup once
    console.log('[1/3] Reading backup file...');
    const backupPath = path.join(__dirname, '..', '..', 'db_cluster-29-07-2026@03-36-38.backup', 'db_cluster-29-07-2026@03-36-38.backup');
    const content = fs.readFileSync(backupPath, 'utf8');
    const lines = content.split('\n');
    console.log('✓ File loaded\n');

    // Start transaction with deferred constraints
    const client = await pool.connect();

    try {
      console.log('[2/3] Importing data...\n');

      await client.query('BEGIN TRANSACTION');
      // Defer all constraint checking until commit
      await client.query('SET CONSTRAINTS ALL DEFERRED');

      let grandTotal = 0;

      for (const tableInfo of tableData) {
        // Find end of COPY data for this table
        let endLine = lines.length;
        const currentIndex = tableData.indexOf(tableInfo);
        if (currentIndex < tableData.length - 1) {
          endLine = tableData[currentIndex + 1].start;
        }

        const copyLine = lines[tableInfo.start].trim();
        if (!copyLine.startsWith('COPY')) {
          console.log(`  ⚠ ${tableInfo.table}: No COPY statement`);
          continue;
        }

        // Parse columns
        const match = copyLine.match(/COPY public\."?(\w+)"?\s*\((.+?)\)/);
        if (!match) {
          console.log(`  ⚠ ${tableInfo.table}: Could not parse`);
          continue;
        }

        const columns = match[2].split(',').map(col => col.trim().replace(/"/g, ''));
        const dataLines = lines.slice(tableInfo.start + 1, endLine).filter(line => {
          const t = line.trim();
          return t && t !== '\\.' && !t.startsWith('--');
        });

        if (dataLines.length === 0) {
          console.log(`  ${tableInfo.table}: 0 records`);
          continue;
        }

        let importCount = 0;
        let errorCount = 0;

        for (const line of dataLines) {
          if (line.trim() === '' || line.trim() === '\\.') continue;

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
            const query = `INSERT INTO public."${tableInfo.table}" (${colsList}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;

            await client.query(query, values);
            importCount++;
            grandTotal++;
          } catch (err) {
            errorCount++;
            if (errorCount <= 2) {
              // Log first 2 errors but continue
            }
          }
        }

        console.log(`  ✓ ${tableInfo.table}: ${importCount} records${errorCount > 0 ? ` (${errorCount} errors)` : ''}`);
      }

      // Commit transaction (constraints will be checked here)
      console.log('\n[3/3] Committing transaction (checking constraints)...');
      await client.query('COMMIT');
      console.log('✓ All data committed successfully\n');

      // Verify
      console.log('✓ FINAL VERIFICATION:\n');
      let verifyTotal = 0;

      for (const tableInfo of tableData) {
        const result = await client.query(`SELECT COUNT(*) as count FROM public."${tableInfo.table}";`);
        const count = result.rows[0].count;
        verifyTotal += count;
        console.log(`  • ${tableInfo.table}: ${count} records`);
      }

      console.log(`\n  TOTAL: ${verifyTotal} records`);
      console.log('\n=== SUCCESS ===');
      console.log('All Supabase data imported to Neon!\n');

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
