const pool = require('../config/db');
const { buildInsert, buildUpdate } = require('../utils/sql');

class Notification {
  static async create(notificationData) {
    const { text, values } = buildInsert('notifications', notificationData);
    const { rows } = await pool.query(text, values);
    return rows[0];
  }

  static async find(query = {}) {
    const conditions = [];
    const values = [];
    let i = 1;

    if (query.recipient) { conditions.push(`recipient = $${i++}`); values.push(query.recipient); }
    if (query.isRead !== undefined) { conditions.push(`"isRead" = $${i++}`); values.push(query.isRead); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await pool.query(
      `SELECT * FROM notifications ${where} ORDER BY "createdAt" DESC`,
      values
    );
    return rows;
  }

  static async update(id, updateData) {
    const { text, values } = buildUpdate('notifications', id, updateData);
    const { rows } = await pool.query(text, values);
    return rows[0];
  }

  static async markAllAsRead(recipientId) {
    const { rows } = await pool.query(
      'UPDATE notifications SET "isRead" = true WHERE recipient = $1 RETURNING *',
      [recipientId]
    );
    return rows;
  }
}

module.exports = Notification;
