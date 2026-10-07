const pool = require('../config/db');
const { buildInsert, buildUpdate } = require('../utils/sql');

class User {
  static async findOne(query) {
    const conditions = [];
    const values = [];
    let i = 1;

    if (query.email) {
      conditions.push(`email = $${i++}`);
      values.push(query.email);
    }
    if (query._id || query.id) {
      conditions.push(`id = $${i++}`);
      values.push(query._id || query.id);
    }
    for (const key in query) {
      if (key !== 'email' && key !== '_id' && key !== 'id') {
        conditions.push(`"${key}" = $${i++}`);
        values.push(query[key]);
      }
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await pool.query(`SELECT * FROM users ${where} LIMIT 1`, values);
    return rows[0] || null;
  }

  static async findById(id) {
    const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [id]);
    return rows[0] || null;
  }

  static async create(userData) {
    const { text, values } = buildInsert('users', userData);
    const { rows } = await pool.query(text, values);
    return rows[0];
  }

  static async update(id, updateData) {
    const { text, values } = buildUpdate('users', id, updateData);
    const { rows } = await pool.query(text, values);
    return rows[0];
  }
}

module.exports = User;
