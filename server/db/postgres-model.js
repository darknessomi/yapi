const mongoose = require('mongoose');
const { isDeepStrictEqual } = require('node:util');
const { entities, ident, table } = require('./catalog');
const { Filter, Query, selectSql, projection } = require('./postgres-query');
const { transaction, reserveId } = require('./postgres-schema');
const { writeRecord, decode } = require('./record');

// A disconnected Mongoose model supplies YApi's existing casts, defaults, subdocument
// IDs, projections and toObject() contract. All I/O below uses the PostgreSQL pool.
const casts = mongoose.createConnection();

function applyUpdate(doc, query, changes) {
  const touched = new Set();
  function set(path, value) {
    if (value === undefined || path === '_id') return;
    if (path.startsWith('members.$.')) {
      const index = doc.members.findIndex(member => member.uid === Number(query['members.uid']));
      if (index < 0) return;
      path = path.replace('members.$.', `members.${index}.`);
    }
    if (!doc.schema.path(path) && !doc.schema.nested[path]) return;
    doc.set(path, value);
    touched.add(path.split('.')[0]);
  }

  for (const [key, value] of Object.entries(changes)) {
    if (key === '$set') {
      for (const [path, item] of Object.entries(value)) set(path, item);
    } else if (key === '$push' && value.members) {
      const existing = new Set(doc.members.map(member => member.uid));
      for (const member of value.members.$each) {
        const uid = Number(member.uid);
        if (!existing.has(uid)) {
          doc.members.push(member);
          existing.add(uid);
        }
      }
      touched.add('members');
    } else if (key === '$pull' && value.members) {
      set('members', doc.members.filter(member => member.uid !== Number(value.members.uid)));
    } else if (key.startsWith('$')) {
      throw new Error('不支持的更新操作 ' + key);
    } else set(key, value);
  }
  return [...touched];
}

function createModel(pool, name, schema) {
  const entity = entities.get(name);
  if (!entity) throw new Error('未注册的 PostgreSQL 模型 ' + name);
  schema.add({ _id: mongoose.Schema.Types.Mixed, __v: Number });
  const Document = casts.models[name] || casts.model(name, schema);
  async function read(client, options) {
    const filter = new Filter(entity);
    const sql = selectSql(entity, filter, options);
    const { rows } = await client.query(sql, filter.values);
    return rows.map(row => decode(entity, row));
  }

  async function insert(client, doc, validate = true) {
    if (validate) await doc.validate();
    if (doc._id == null || typeof doc._id === 'number') doc._id = await reserveId(client, name, doc._id);
    doc.__v = 0;
    await writeRecord(client, entity, doc.toObject());
    return doc;
  }

  function find(query, fields, single) {
    return new Query(async options => {
      const projectionFields = projection(options.fields ?? fields);
      if (Object.values(projectionFields).some(Boolean) && !Object.hasOwn(projectionFields, '_id')) projectionFields._id = 1;
      const raw = await read(pool, { ...options, query, fields: projectionFields, limit: single ? 1 : options.limit });
      const docs = raw.map(item => Document.hydrate(item, projectionFields));
      return single ? docs[0] || null : docs;
    });
  }

  function update(query, changes, options = {}, single) {
    return new Query(() => transaction(pool, async client => {
      // Serialize competing upserts even when the predicate currently matches no rows.
      if (options.upsert) await client.query('SELECT pg_advisory_xact_lock(1918988394,hashtext($1))', [name]);
      const records = await read(client, { query, limit: single ? 1 : 0, lock: true, order: { _id: 1 } });
      const result = { acknowledged: true, matchedCount: records.length, modifiedCount: 0, upsertedCount: 0, upsertedId: null };
      if (!records.length && options.upsert) {
        const doc = new Document(query);
        if (doc._id == null) doc._id = new mongoose.Types.ObjectId();
        applyUpdate(doc, query, changes);
        if (doc.$errors) throw doc.validateSync();
        await insert(client, doc, !!options.runValidators);
        result.upsertedId = doc._id;
        result.upsertedCount = 1;
      }
      for (const record of records) {
        const doc = Document.hydrate(record);
        const paths = applyUpdate(doc, query, changes);
        if (!paths.length) continue;
        // Updates validate only modified fields, including cast errors.
        if (options.runValidators || doc.$errors) await doc.validate(paths);
        const cast = doc.toObject();
        const next = { ...record };
        for (const path of paths) next[path] = cast[path];
        if (!isDeepStrictEqual(record, next)) {
          await writeRecord(client, entity, next, true);
          result.modifiedCount++;
        }
      }
      return result;
    }));
  }

  function remove(query, single) {
    return new Query(async () => {
      const filter = new Filter(entity);
      const where = filter.where(query);
      const predicate = single ? `_key IN (SELECT _key FROM ${table(entity)} WHERE ${where} LIMIT 1)` : where;
      const res = await pool.query(`DELETE FROM ${table(entity)} WHERE ${predicate}`, filter.values);
      return { acknowledged: true, deletedCount: res.rowCount };
    });
  }

  return class {
    constructor(input) { this.doc = new Document(input); }
    save() { return transaction(pool, client => insert(client, this.doc)); }
    static find(query, fields) { return find(query, fields, false); }
    static findOne(query, fields) { return find(query, fields, true); }
    static updateOne(query, data, options) { return update(query, data, options, true); }
    static updateMany(query, data, options) { return update(query, data, options, false); }
    static appendMembers(id, members) { return update({ _id: id }, { $push: { members: { $each: members } } }, {}, true); }
    static deleteOne(query) { return remove(query, true); }
    static deleteMany(query) { return remove(query, false); }
    static countDocuments(query) {
      return new Query(async () => {
        const filter = new Filter(entity);
        const result = await pool.query(`SELECT count(*) FROM ${table(entity)} WHERE ${filter.where(query)}`, filter.values);
        return Number(result.rows[0].count);
      });
    }
    static aggregate(pipeline) {
      return new Query(async () => {
        const [match, group, sort] = pipeline;
        const field = group.$group._id.slice(1);
        if (!entity.fields.has(field) || group.$group.count.$sum !== 1) throw new Error('不支持的分组统计');
        const filter = new Filter(entity);
        const result = await pool.query(`SELECT ${ident(field)} AS _id, count(*) AS count FROM ${table(entity)}
          WHERE ${filter.where(match.$match)} GROUP BY ${ident(field)} ${sort ? 'ORDER BY 1' : ''}`, filter.values);
        return result.rows.map(row => ({ _id: entity.fields.get(field) === 'bigint' ? Number(row._id) : row._id, count: Number(row.count) }));
      });
    }
  };
}

module.exports = createModel;
