const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

// All tables in correct order (for re-enabling foreign keys)
const allTables = [
  { table: 'users', start: 4279 },
  { table: 'trainers', start: 4257 },
  { table: 'trainer_reviews', start: 4249 },
  { table: 'sessions', start: 4241 },
  { table: 'bookings', start: 4191 },
  { table: 'notifications', start: 4210 }
];

async function importAllData() {
  try {
    console.log('\n=== COMPREHENSIVE DATA IMPORT (All Tables) ===\n');

    // Step 1: Disable foreign key constraints
    console.log('[1/4] Disabling foreign key constraints...');
    await pool.query('ALTER TABLE trainers DISABLE TRIGGER ALL');
    await pool.query('ALTER TABLE trainer_reviews DISABLE TRIGGER ALL');
    await pool.query('ALTER TABLE sessions DISABLE TRIGGER ALL');
    await pool.query('ALTER TABLE bookings DISABLE TRIGGER ALL');
    await pool.query('ALTER TABLE notifications DISABLE TRIGGER ALL');
    console.log('✓ Constraints disabled\n');

    // Step 2: Read backup file
    console.log('[2/4] Reading backup file...');
    const backupPath = path.join(__dirname, '..', '..', 'db_cluster-29-07-2026@03-36-38.backup', 'db_cluster-29-07-2026@03-36-38.backup');
    const content = fs.readFileSync(backupPath, 'utf8');
    const lines = content.split('\n');
    console.log('✓ File loaded\n');

    // Step 3: Import data without constraint checks
    console.log('[3/4] Importing all data...\n');

    let grandTotal = 0;

    for (const tableInfo of allTables) {
      // Find the end of data for this table (next COPY or end of file)
      let endLine = lines.length;
      const nextTableIndex = allTables.indexOf(tableInfo) + 1;
      if (nextTableIndex < allTables.length) {
        endLine = allTables[nextTableIndex].start;
      }

      const copyLine = lines[tableInfo.start].trim();
      if (!copyLine.startsWith('COPY')) {
        console.log(`  ⚠ ${tableInfo.table}: No COPY statement found`);
        continue;
      }

      // Extract columns
      const match = copyLine.match(/COPY public\."?(\w+)"?\s*\((.+?)\)/);
      if (!match) {
        console.log(`  ⚠ ${tableInfo.table}: Could not parse columns`);
        continue;
      }

      const columns = match[2].split(',').map(col => col.trim().replace(/"/g, ''));
      const dataLines = lines.slice(tableInfo.start + 1, endLine).filter(line => {
        const trimmed = line.trim();
        return trimmed && trimmed !== '\\.' && !trimmed.startsWith('--');
      });

      if (dataLines.length === 0) {
        console.log(`  ${tableInfo.table}: No records`);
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
          const columnsList = columns.map(c => `"${c}"`).join(',');
          const query = `INSERT INTO public."${tableInfo.table}" (${columnsList}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;

          await pool.query(query, values);
          importCount++;
          grandTotal++;
        } catch (err) {
          errorCount++;
        }
      }

      console.log(`  ✓ ${tableInfo.table}: ${importCount} records imported${errorCount > 0 ? ` (${errorCount} errors)` : ''}`);
    }

    // Step 4: Re-enable constraints
    console.log('\n[4/4] Re-enabling foreign key constraints...');
    await pool.query('ALTER TABLE trainers ENABLE TRIGGER ALL');
    await pool.query('ALTER TABLE trainer_reviews ENABLE TRIGGER ALL');
    await pool.query('ALTER TABLE sessions ENABLE TRIGGER ALL');
    await pool.query('ALTER TABLE bookings ENABLE TRIGGER ALL');
    await pool.query('ALTER TABLE notifications ENABLE TRIGGER ALL');
    console.log('✓ Constraints re-enabled\n');

    // Step 5: Verify
    console.log('✓ VERIFICATION:\n');
    let verifyTotal = 0;

    for (const tableInfo of allTables) {
      const result = await pool.query(`SELECT COUNT(*) as count FROM public."${tableInfo.table}";`);
      const count = result.rows[0].count;
      verifyTotal += count;
      if (count > 0) {
        console.log(`  • ${tableInfo.table}: ${count} records`);
      } else {
        console.log(`  • ${tableInfo.table}: 0 records`);
      }
    }

    console.log(`\n  TOTAL: ${verifyTotal} records in database`);
    console.log('\n=== IMPORT COMPLETE ===');
    console.log('\nAll Supabase data has been imported to Neon!\n');

  } catch (err) {
    console.error('\n✗ Error:', err.message);
    try {
      await pool.query('ALTER TABLE trainers ENABLE TRIGGER ALL');
      await pool.query('ALTER TABLE trainer_reviews ENABLE TRIGGER ALL');
      await pool.query('ALTER TABLE sessions ENABLE TRIGGER ALL');
      await pool.query('ALTER TABLE bookings ENABLE TRIGGER ALL');
      await pool.query('ALTER TABLE notifications ENABLE TRIGGER ALL');
    } catch (e) {}
    process.exit(1);
  } finally {
    await pool.end();
  }
}

importAllData();
