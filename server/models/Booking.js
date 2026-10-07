const pool = require('../config/db');
const { buildInsert, buildUpdate } = require('../utils/sql');

async function attachRefs(row, fields = 'id, name, email') {
  if (!row) return row;
  const [userRes, trainerRes] = await Promise.all([
    pool.query(`SELECT ${fields} FROM users WHERE id = $1`, [row.userId]),
    pool.query(`SELECT ${fields} FROM users WHERE id = $1`, [row.trainerId])
  ]);
  return { ...row, userId: userRes.rows[0] || null, trainerId: trainerRes.rows[0] || null };
}

class Booking {
  static async create(bookingData) {
    const { text, values } = buildInsert('bookings', bookingData);
    const { rows } = await pool.query(text, values);
    return rows[0];
  }

  static async findById(id) {
    const { rows } = await pool.query('SELECT * FROM bookings WHERE id = $1', [id]);
    if (!rows[0]) return null;
    return attachRefs(rows[0], 'id, name, email');
  }

  static async find(query = {}) {
    const conditions = [];
    const values = [];
    let i = 1;

    if (query.userId) { conditions.push(`"userId" = $${i++}`); values.push(query.userId); }
    if (query.trainerId) { conditions.push(`"trainerId" = $${i++}`); values.push(query.trainerId); }
    if (query.status) { conditions.push(`status = $${i++}`); values.push(query.status); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await pool.query(`SELECT * FROM bookings ${where}`, values);

    return Promise.all(rows.map(r => attachRefs(r, 'id, name')));
  }

  static async update(id, updateData) {
    const { text, values } = buildUpdate('bookings', id, updateData);
    const { rows } = await pool.query(text, values);
    return rows[0];
  }
}

module.exports = Booking;
