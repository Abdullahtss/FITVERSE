const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function addTrainers() {
  try {
    console.log('\n=== ADDING TRAINERS TO EXISTING USERS ===\n');

    const client = await pool.connect();

    try {
      // Get all users
      console.log('[1/2] Fetching users...');
      const usersResult = await client.query('SELECT id, name, email FROM public.users LIMIT 10');
      const users = usersResult.rows;
      console.log(`✓ Found ${users.length} users\n`);

      // Trainer specializations to assign
      const specializations = [
        'Strength Training',
        'Cardio & Endurance',
        'Yoga & Flexibility',
        'HIIT Training',
        'Nutrition Coach',
        'CrossFit',
        'Personal Training',
        'Boxing',
        'Pilates',
        'Swimming Coach'
      ];

      console.log('[2/2] Creating trainers...\n');

      let createdCount = 0;
      let skippedCount = 0;

      for (let i = 0; i < users.length; i++) {
        const user = users[i];
        const specialization = specializations[i % specializations.length];

        try {
          // Create trainer record
          const trainerResult = await client.query(
            `INSERT INTO public.trainers (
              "userId",
              specialization,
              experience,
              certifications,
              services,
              rating,
              clients,
              "isVerified",
              "isActive"
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, true, true)
            ON CONFLICT DO NOTHING
            RETURNING id`,
            [
              user.id,
              specialization,
              JSON.stringify({ years: 5, description: `Expert in ${specialization}` }),
              JSON.stringify([
                { name: 'Certified Professional', issuingOrganization: 'NASM', issueDate: '2020-01-15', expiryDate: '2025-12-31' }
              ]),
              JSON.stringify([
                { name: 'Session', description: `60-minute ${specialization} session`, duration: 60, price: 50 }
              ]),
              JSON.stringify({ average: 4.8, count: 25 }),
              JSON.stringify({ total: 25, active: 12 })
            ]
          );

          if (trainerResult.rows.length > 0) {
            console.log(`  ✓ ${user.name} (${specialization})`);
            createdCount++;
          } else {
            skippedCount++;
          }
        } catch (err) {
          console.log(`  ⚠ ${user.name}: ${err.message.split('\n')[0]}`);
          skippedCount++;
        }
      }

      console.log(`\n✓ Created: ${createdCount} trainers`);
      console.log(`⚠ Skipped: ${skippedCount}\n`);

      // Verify
      console.log('VERIFICATION:\n');
      const countResult = await client.query('SELECT COUNT(*) as count FROM public.trainers');
      const trainerCount = countResult.rows[0].count;
      console.log(`  • Trainers in database: ${trainerCount}`);

      const bookingsResult = await client.query('SELECT COUNT(*) as count FROM public.bookings');
      const bookingCount = bookingsResult.rows[0].count;
      console.log(`  • Bookings: ${bookingCount}`);

      const notificationsResult = await client.query('SELECT COUNT(*) as count FROM public.notifications');
      const notificationCount = notificationsResult.rows[0].count;
      console.log(`  • Notifications: ${notificationCount}`);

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

addTrainers();
