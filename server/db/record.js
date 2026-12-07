const { BSON } = require('mongoose').mongo;
const { isDeepStrictEqual } = require('node:util');
const { ident, table } = require('./catalog');

function idKey(id) {
  if (id && id._bsontype === 'ObjectID') return 'o:' + id.toHexString();
  if (id && id._bsontype === 'Long') id = id.toNumber();
  if (Number.isSafeInteger(id)) return 'n:' + id;
  throw new Error('无法映射的 _id 类型或范围');
}

function put(obj, key, value) {
  Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true });
}

function plainScalar(value) {
  if (value instanceof Date) return value.toISOString();
  if (value._bsontype === 'ObjectID') return value.toHexString();
  if (value._bsontype === 'Long') return Number.isSafeInteger(value.toNumber()) ? value.toNumber() : value.toString();
  if (value._bsontype === 'Decimal128') return value.toString();
  if (typeof value === 'number') return String(value);
  return BSON.EJSON.serialize(value, { relaxed: false });
}

// Keep JSONB queryable. Type tags are stored out of band, so a literal {"$oid": ...}
// inside a user's schema is never mistaken for a BSON value.
function split(value, path, types) {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (value.includes('\0')) throw new Error(`字段 ${path.join('.')} 包含 PostgreSQL 不支持的 NUL`);
    return value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value === undefined) throw new Error(`无法映射 undefined 字段 ${path.join('.')}`);
  if (Buffer.isBuffer(value)) value = new BSON.Binary(value);
  if (value instanceof Date || value instanceof RegExp || value._bsontype || typeof value === 'number') {
    types.push({ path, value: BSON.EJSON.serialize(value, { relaxed: false }) });
    return plainScalar(value);
  }
  if (Array.isArray(value)) return value.map((item, index) => split(item, [...path, index], types));
  if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
    throw new Error(`无法映射字段 ${path.join('.')}`);
  }
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, split(item, [...path, key], types)]));
}

function encode(entity, document) {
  const types = [];
  const plain = split(document, [], types);
  const row = { _key: idKey(document._id), _id: null, _nulls: [], _extra: {}, _types: types };
  if (row._key.startsWith('n:')) row._id = plain._id;
  for (const [name, value] of Object.entries(plain)) {
    if (name === '_id') continue;
    const type = entity.fields.get(name);
    if (!type) {
      put(row._extra, name, value);
    } else if (value === null) {
      row._nulls.push(name);
    } else {
      if ((type === 'text' && typeof value !== 'string') || (type === 'boolean' && typeof value !== 'boolean')
        || (type === 'bigint' && !Number.isSafeInteger(value))
        || (type === 'double precision' && !Number.isFinite(value))) {
        throw new Error(`字段 ${name} 无法映射到 ${type}`);
      }
      row[name] = value;
    }
  }
  return row;
}

function decode(entity, row) {
  const doc = { ...row._extra, _id: row._id === null ? row._key.slice(2) : Number(row._id) };
  for (const [name, type] of entity.fields) {
    if (!Object.hasOwn(row, name)) continue;
    if (row[name] !== null) doc[name] = type === 'bigint' ? Number(row[name]) : row[name];
    else if (row._nulls.includes(name)) doc[name] = null;
  }
  for (const { path, value } of row._types) {
    if (!Object.hasOwn(doc, path[0])) continue; // Excluded by projection
    let parent = doc;
    for (const part of path.slice(0, -1)) parent = parent[part];
    const key = path[path.length - 1];
    const typed = BSON.EJSON.deserialize(value, { relaxed: false });
    // Non-finite JS numbers are decoded by canonical EJSON as Double.
    const restored = typed && typed._bsontype === 'Double' && !Number.isFinite(typed.valueOf()) ? typed.valueOf() : typed;
    if (!isDeepStrictEqual(parent[key], plainScalar(restored))) throw new Error(`BSON 类型标记与字段 ${path.join('.')} 不一致`);
    put(parent, key, restored);
  }
  return doc;
}

function sqlValue(entity, row, name) {
  if (row[name] == null) return null;
  if (name === '_types' || name === '_extra' || entity.fields.get(name) === 'jsonb') return JSON.stringify(row[name] ?? null);
  return row[name] ?? null;
}

async function insertRows(client, entity, rows) {
  const names = [...new Set(rows.flatMap(Object.keys))];
  const values = [];
  const groups = rows.map(row => {
    const params = names.map(name => '$' + values.push(sqlValue(entity, row, name)));
    return '(' + params.join(',') + ')';
  });
  return client.query(`INSERT INTO ${table(entity)} (${names.map(ident).join(',')}) VALUES ${groups.join(',')}`, values);
}

async function writeRecord(client, entity, doc, update = false) {
  const row = encode(entity, doc);
  if (!update) return insertRows(client, entity, [row]);
  const names = ['_id', '_nulls', '_extra', '_types', ...entity.fields.keys()];
  const assignments = names.map((name, i) => ident(name) + '=$' + (i + 2));
  const values = [row._key, ...names.map(name => sqlValue(entity, row, name))];
  return client.query(`UPDATE ${table(entity)} SET ${assignments.join(',')} WHERE _key=$1`, values);
}

module.exports = { idKey, encode, decode, insertRows, writeRecord, split };
