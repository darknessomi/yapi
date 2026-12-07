const { entities, ident, table } = require('./catalog');

async function transaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

const tables = [...entities.values()].map(table).concat('yapi.counters', 'yapi.source_counters');

async function schemaExists(client) {
  const state = await client.query("SELECT to_regclass('yapi.schema_version') IS NOT NULL AS present");
  if (!state.rows[0].present) return false;
  const versions = await client.query('SELECT version FROM yapi.schema_version');
  if (versions.rowCount !== 1 || versions.rows[0].version !== 1) throw new Error('不支持的 YApi PostgreSQL 数据库版本');
  const missing = await client.query('SELECT name FROM unnest($1::text[]) AS names(name) WHERE to_regclass(name) IS NULL', [tables]);
  if (missing.rowCount) throw new Error('YApi 数据库缺表: ' + missing.rows.map(row => row.name).join(', '));
  return true;
}

// The migration and application bootstrap use the same lock, including on an empty database.
async function ensureSchema(client) {
  await client.query('SELECT pg_advisory_xact_lock(1918988393, 1)');
  if (await schemaExists(client)) return;
  await client.query('CREATE SCHEMA IF NOT EXISTS yapi');
  await client.query('CREATE TABLE yapi.schema_version (version integer PRIMARY KEY)');
  await client.query(`CREATE TABLE yapi.counters (model text PRIMARY KEY, high_water bigint NOT NULL)`);
  // Keep the original counter documents for verification, separate from live ID allocation.
  await client.query(`CREATE TABLE yapi.source_counters (_key text PRIMARY KEY, document bytea NOT NULL)`);
  for (const entity of entities.values()) {
    const columns = [...entity.fields].map(([name, type]) => ident(name) + ' ' + type);
    await client.query(`CREATE TABLE ${table(entity)} (
      _key text PRIMARY KEY, _id bigint UNIQUE,
      CHECK (CASE WHEN _id IS NULL THEN _key ~ '^o:[0-9a-f]{24}$' ELSE _key = 'n:' || _id::text END),
      _nulls text[] NOT NULL DEFAULT '{}', _extra jsonb NOT NULL DEFAULT '{}', _types jsonb NOT NULL DEFAULT '[]',
      ${columns.join(', ')}
    )`);
    for (const index of entity.indexes) {
      const columns = index.fields.map(ident).join(', ');
      await client.query(`CREATE ${index.unique ? 'UNIQUE' : ''} INDEX ON ${table(entity)} (${columns}) ${index.unique ? 'NULLS NOT DISTINCT' : ''}`);
    }
  }
  for (const [name, column] of [['project', 'members'], ['group', 'members'], ['interface', 'tag']]) {
    await client.query(`CREATE INDEX ON ${table(entities.get(name))} USING gin (${ident(column)} jsonb_path_ops)`);
  }
  await client.query('INSERT INTO yapi.schema_version VALUES (1)');
}

async function reserveId(client, name, explicit) {
  const { rows } = await client.query(`INSERT INTO yapi.counters AS c (model,high_water) VALUES ($1,CASE WHEN $2::bigint IS NULL THEN 11 ELSE greatest($2,10) END)
    ON CONFLICT (model) DO UPDATE SET high_water =
    CASE WHEN $2::bigint IS NULL THEN c.high_water + 1 ELSE greatest(c.high_water,$2) END RETURNING high_water`, [name, explicit]);
  const id = Number(explicit == null ? rows[0].high_water : explicit);
  if (!Number.isSafeInteger(id)) throw new Error(`${name}: ID 超出 JavaScript 安全整数范围`);
  return id;
}

module.exports = { tables, schemaExists, ensureSchema, transaction, reserveId };
