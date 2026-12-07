const mongoose = require('mongoose');
const yapi = require('../yapi');
const config = require('../db/config');
const { entities, table } = require('../db/catalog');
const autoIncrement = require('./mongoose-auto-increment');

mongoose.set('strictQuery', false);
let pool;

function appendMembers(id, members) {
  const cast = this.schema.path('members').cast(members).map(member => member.toObject());
  const distinct = [...new Map(cast.map(member => [member.uid, member])).values()];
  // Test the current array inside the write, after concurrent writers have completed.
  const additions = { $filter: { input: { $literal: distinct }, as: 'member',
    cond: { $not: [{ $in: ['$$member.uid', { $ifNull: ['$members.uid', []] }] }] } } };
  return this.updateOne({ _id: id }, [{ $set: { members: { $concatArrays: [{ $ifNull: ['$members', []] }, additions] } } }]);
}

function model(name, schema, incrementField) {
  if (!(schema instanceof mongoose.Schema)) schema = new mongoose.Schema(schema);
  schema.set('autoIndex', false);
  if (pool) return require('../db/postgres-model')(pool, name, schema);
  if (schema.path('members')) schema.static('appendMembers', appendMembers);
  if (incrementField) {
    schema.plugin(autoIncrement.plugin, { model: name, field: incrementField, startAt: 11, incrementBy: yapi.commons.rand(1, 10) });
  }
  return mongoose.models[name] || mongoose.model(name, schema, name);
}
yapi.db = model;

async function connect(callback) {
  const settings = yapi.WEBCONFIG.db;
  const type = config.type(settings);
  if (type === 'postgresql') {
    const { Pool } = require('pg');
    const { transaction, ensureSchema } = require('../db/postgres-schema');
    pool = new Pool(config.postgres(settings));
    pool.on('error', err => yapi.commons.log(err.message, 'error'));
    await transaction(pool, ensureSchema);
  } else {
    const { uri, options } = config.mongo(settings);
    await mongoose.connect(uri, options);
    autoIncrement.initialize();
    for (const entity of entities.values()) {
      const collection = mongoose.connection.db.collection(entity.name);
      for (const index of entity.indexes) {
        const keys = Object.fromEntries(index.fields.map(key => [key, 1]));
        await collection.createIndex(keys, index.unique ? { unique: true } : {});
      }
    }
  }
  yapi.commons.log(type + ' load success');
  if (callback) callback();
}

async function hasBusinessData() {
  for (const entity of entities.values()) {
    if (pool) {
      if ((await pool.query(`SELECT 1 FROM ${table(entity)} LIMIT 1`)).rowCount) return true;
    } else if (await mongoose.connection.db.collection(entity.name).findOne({}, { projection: { _id: 1 } })) return true;
  }
  return false;
}

async function disconnect() {
  if (pool) {
    await pool.end();
    pool = undefined;
  } else await mongoose.disconnect();
}

module.exports = { model, connect, disconnect, hasBusinessData };
