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
    console.log('\n=== DATA IMPORT WITH ERROR LOGGING ===\n');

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

    // Import WITHOUT constraint checking
    console.log('[2/2] Importing data (errors shown below)...\n');

    const client = await pool.connect();
    try {
      // Start transaction
      await client.query('BEGIN TRANSACTION');

      let totalImported = 0;
      let totalErrors = 0;

      for (const table of tables) {
        if (!tableBlocks[table] || tableBlocks[table].count === 0) {
          console.log(`${table}: (no data)`);
          continue;
        }

        const { columns, dataLines } = tableBlocks[table];
        let importedCount = 0;
        let errorCount = 0;
        const errors = [];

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
            const query = `INSERT INTO public."${table}" (${colsList}) VALUES (${placeholders})`;

            await client.query(query, values);
            importedCount++;
            totalImported++;
          } catch (err) {
            errorCount++;
            totalErrors++;
            if (errors.length < 2) {
              errors.push(err.message.split('\n')[0]);
            }
          }
        }

        console.log(`${table}: ${importedCount} imported, ${errorCount} errors`);
        if (errors.length > 0) {
          errors.forEach(e => console.log(`  └─ ${e}`));
        }
      }

      console.log('\nCommitting...');
      await client.query('COMMIT');
      console.log('✓ Committed\n');

      // Count
      console.log('FINAL COUNT:\n');
      for (const table of tables) {
        const result = await client.query(`SELECT COUNT(*) as count FROM public."${table}";`);
        const count = result.rows[0].count;
        if (count > 0) {
          console.log(`  • ${table}: ${count}`);
        }
      }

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
