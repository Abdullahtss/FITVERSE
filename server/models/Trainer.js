const pool = require('../config/db');
const { buildInsert, buildUpdate } = require('../utils/sql');

async function attachUser(trainer, fields = '*') {
  if (!trainer) return trainer;
  const { rows } = await pool.query(`SELECT ${fields} FROM users WHERE id = $1`, [trainer.userId]);
  return { ...trainer, userId: rows[0] || null };
}

class Trainer {
  static async create(trainerData) {
    const { text, values } = buildInsert('trainers', trainerData);
    const { rows } = await pool.query(text, values);
    return rows[0];
  }

  static async findByUserId(userId) {
    const { rows } = await pool.query('SELECT * FROM trainers WHERE "userId" = $1', [userId]);
    if (!rows[0]) return null;
    return attachUser(rows[0]);
  }

  static async findById(id) {
    const { rows } = await pool.query('SELECT * FROM trainers WHERE id = $1', [id]);
    if (!rows[0]) return null;
    return attachUser(rows[0]);
  }

  static async find(query = {}) {
    const conditions = [];
    const values = [];
    let i = 1;

    if (query.specialization) {
      conditions.push(`specialization ILIKE $${i++}`);
      values.push(`%${query.specialization}%`);
    }

    if (query['location.city']) {
      conditions.push(`"location" @> $${i++}::jsonb`);
      values.push(JSON.stringify({ city: query['location.city'] }));
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await pool.query(`SELECT * FROM trainers ${where}`, values);

    return Promise.all(
      rows.map(t => attachUser(t, 'id, name, email, "profileImage", "location"'))
    );
  }

  static async update(id, updateData) {
    const { text, values } = buildUpdate('trainers', id, updateData);
    const { rows } = await pool.query(text, values);
    return rows[0];
  }
}

module.exports = Trainer;
