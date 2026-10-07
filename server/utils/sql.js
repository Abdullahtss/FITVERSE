// Shared helpers for building parameterized INSERT/UPDATE statements
// against the plain-columns tables used by the models/*.js classes.

// Postgres native array columns (as opposed to jsonb columns that merely
// *contain* an array) need to stay JS arrays so `pg` serializes them as
// `{a,b,c}` instead of a JSON string.
const NATIVE_ARRAY_COLUMNS = new Set(['tags']);

function serializeValue(key, value) {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value;
  if (NATIVE_ARRAY_COLUMNS.has(key)) return value;
  if (typeof value === 'object') return JSON.stringify(value);
  return value;
}

function buildInsert(table, data) {
  const keys = Object.keys(data);
  const columns = keys.map(k => `"${k}"`).join(', ');
  const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ');
  const values = keys.map(k => serializeValue(k, data[k]));
  return {
    text: `INSERT INTO ${table} (${columns}) VALUES (${placeholders}) RETURNING *`,
    values
  };
}

function buildUpdate(table, id, data) {
  const keys = Object.keys(data);
  const setClause = keys.map((k, i) => `"${k}" = $${i + 2}`).join(', ');
  const values = [id, ...keys.map(k => serializeValue(k, data[k]))];
  return {
    text: `UPDATE ${table} SET ${setClause} WHERE id = $1 RETURNING *`,
    values
  };
}

module.exports = { serializeValue, buildInsert, buildUpdate };
