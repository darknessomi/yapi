const { createHash } = require('node:crypto');
const { MongoClient, BSON } = require('mongoose').mongo;
const { Pool } = require('pg');
const config = require('./config');
const { entities, table } = require('./catalog');
const { decode, encode, idKey, split, insertRows } = require('./record');
const { tables, schemaExists, ensureSchema, transaction } = require('./postgres-schema');

const batchSize = 128;
const counters = 'identitycounters';
const batchBytes = 8 * 1024 * 1024;

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}

function signature(doc) {
  const tags = [];
  const plain = split(doc, [], tags);
  tags.sort((a, b) => Buffer.compare(Buffer.from(JSON.stringify(a.path)), Buffer.from(JSON.stringify(b.path))));
  return createHash('sha256').update(JSON.stringify(canonical([plain, tags]))).digest('hex');
}

async function* batches(collection) {
  const cursor = collection.find({}, { promoteLongs: false, bsonRegExp: true }).sort({ _id: 1 }).batchSize(batchSize);
  try {
    let batch = [];
    let bytes = 0;
    for await (const doc of cursor) {
      const size = BSON.calculateObjectSize(doc);
      if (batch.length && (batch.length >= batchSize || bytes + size > batchBytes)) {
        yield batch;
        batch = [];
        bytes = 0;
      }
      batch.push(doc);
      bytes += size;
    }
    if (batch.length) yield batch;
  } finally {
    await cursor.close();
  }
}

function recordError(name, doc, err) {
  return new Error(`${name} _id=${String(doc._id)}: ${err.message}`);
}

async function checkSource(mongo) {
  const collections = await mongo.listCollections({}, { nameOnly: true }).toArray();
  if (!collections.some(({ name }) => entities.has(name))) throw new Error('源库中没有 YApi 业务集合，请检查库名');
  for (const { name } of collections) {
    if (entities.has(name) || name === counters || name.startsWith('system.')) continue;
    const doc = await mongo.collection(name).findOne({}, { projection: { _id: 1 } });
    if (doc) throw recordError(name, doc, new Error('未知的非空集合'));
  }
  for (const entity of entities.values()) {
    for (const { fields, unique } of entity.indexes) {
      if (!unique) continue;
      const duplicate = await mongo.collection(entity.name).aggregate([
        { $group: { _id: '$' + fields[0], count: { $sum: 1 }, example: { $first: '$_id' } } },
        { $match: { count: { $gt: 1 } } }, { $limit: 1 }
      ], { allowDiskUse: true }).next();
      if (duplicate) throw recordError(entity.name, { _id: duplicate.example }, new Error('唯一键冲突 ' + fields.join(',')));
    }
  }
}

async function insertBatch(client, entity, rows, documents) {
  if (!rows.length) return;
  await client.query('SAVEPOINT yapi_batch');
  try {
    await insertRows(client, entity, rows);
  } catch (err) {
    // Replay only a failed batch to identify the offending source document.
    await client.query('ROLLBACK TO SAVEPOINT yapi_batch');
    for (const [i, row] of rows.entries()) {
      try { await insertRows(client, entity, [row]); }
      catch (cause) { throw recordError(entity.name, documents[i], cause); }
    }
    throw err;
  }
  await client.query('RELEASE SAVEPOINT yapi_batch');
}

async function checkEmpty(client) {
  for (const name of tables) {
    if ((await client.query(`SELECT 1 FROM ${name} LIMIT 1`)).rowCount) throw new Error(`目标业务库非空 (${name})，可用 --verify-only 复核`);
  }
}

async function transfer(mongo, client, options) {
  const highWater = new Map([...entities.keys()].map(name => [name, 10]));
  for (const name of [...entities.keys(), counters]) {
    const isCounter = name === counters;
    const entity = entities.get(name);
    const destination = isCounter ? 'yapi.source_counters' : table(entity);
    const hash = createHash('sha256');
    let count = 0;
    for await (const batch of batches(mongo.collection(name))) {
      const keys = [];
      const encoded = [];
      for (const doc of batch) {
        try {
          const key = idKey(doc._id);
          keys.push(key);
          if (isCounter) {
            if (typeof doc.model !== 'string' || typeof doc.field !== 'string' || !Number.isSafeInteger(Number(doc.count))) {
              throw new Error('无法映射的模型计数器');
            }
            if (doc.field === '_id' && entities.has(doc.model)) {
              highWater.set(doc.model, Math.max(highWater.get(doc.model), Number(doc.count)));
            }
            if (!options.verifyOnly && !options.dryRun) {
              await client.query('INSERT INTO yapi.source_counters VALUES ($1,$2)', [key, BSON.serialize(doc)]);
            }
          } else {
            if (key.startsWith('n:')) highWater.set(name, Math.max(highWater.get(name), Number(doc._id)));
            if (!options.verifyOnly) encoded.push(encode(entity, doc));
          }
        } catch (err) {
          throw recordError(name, doc, err);
        }
      }
      if (!options.dryRun && !options.verifyOnly && !isCounter) await insertBatch(client, entity, encoded, batch);
      if (!options.dryRun) {
        const result = await client.query(`SELECT * FROM ${destination} WHERE _key=ANY($1::text[])`, [keys]);
        const rows = new Map(result.rows.map(row => [row._key, row]));
        for (const [index, doc] of batch.entries()) {
          try {
            const row = rows.get(keys[index]);
            if (!row) throw new Error('目标缺少主键');
            const actual = isCounter ? BSON.deserialize(row.document, { promoteLongs: false, bsonRegExp: true }) : decode(entity, row);
            const digest = signature(actual);
            if (digest !== signature(doc)) throw new Error('源与目标内容摘要不一致');
            hash.update(digest);
          } catch (err) {
            throw recordError(name, doc, err);
          }
        }
      }
      count += batch.length;
    }
    if (!options.dryRun) {
      const res = await client.query(`SELECT count(*) AS n FROM ${destination}`);
      if (Number(res.rows[0].n) !== count) throw new Error(`${name}: 源与目标数量不一致`);
    }
    console.log(`${name} ${count}${options.dryRun ? '' : ' sha256=' + hash.digest('hex')}`);
  }
  if (options.verifyOnly) {
    const result = await client.query('SELECT count(*) AS n FROM yapi.counters');
    if (Number(result.rows[0].n) !== highWater.size) throw new Error('ID 计数器数量不一致');
  }
  for (const [name, high] of highWater) {
    if (options.verifyOnly) {
      const res = await client.query('SELECT high_water FROM yapi.counters WHERE model=$1', [name]);
      if (Number(res.rows[0]?.high_water) !== high) throw new Error(`${name}: ID 计数器校验失败`);
    } else if (!options.dryRun) {
      await client.query('INSERT INTO yapi.counters (model,high_water) VALUES ($1,$2)', [name, high]);
    }
  }
}

module.exports = async function migrate(source, target, options = {}) {
  if (!source || !target || config.type(source) !== 'mongodb' || config.type(target) !== 'postgresql') {
    throw new Error('源配置须为 mongodb，目标配置须为 postgresql');
  }
  const { uri, options: driverOptions } = config.mongo(source);
  const sourceClient = new MongoClient(uri, driverOptions);
  const pool = new Pool(config.postgres(target));
  try {
    await sourceClient.connect();
    const mongo = sourceClient.db();
    await checkSource(mongo);
    await transaction(pool, async client => {
      if (options.verifyOnly || options.dryRun) {
        await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
        const exists = await schemaExists(client);
        if (options.verifyOnly && !exists) throw new Error('目标库尚未迁移');
        if (options.dryRun && exists) await checkEmpty(client);
      } else {
        await ensureSchema(client);
        await client.query('LOCK TABLE ' + tables.join(',') + ' IN ACCESS EXCLUSIVE MODE');
        await checkEmpty(client);
      }
      await transfer(mongo, client, options);
    });
    console.log(options.dryRun ? '预检通过' : options.verifyOnly ? '复核通过' : '全库校验通过，事务已提交');
  } finally {
    await Promise.all([sourceClient.close(), pool.end()]);
  }
};
