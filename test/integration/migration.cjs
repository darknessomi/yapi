const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { MongoClient, BSON } = require('mongoose').mongo;
const { Client } = require('pg');

test('停写迁移支持预检、进程中断、重跑、非空保护和独立复核', async t => {
  const sourceUri = process.env.YAPI_TEST_MONGO_URI;
  const targetUri = process.env.YAPI_TEST_PG_URI;
  assert.ok(sourceUri && targetUri, '需要一次性 MongoDB 和 PG 测试实例的 URI');
  const name = 'yapi_test_' + randomUUID().replace(/-/g, '');
  const source = new MongoClient(sourceUri);
  const admin = new Client({ connectionString: targetUri });
  await source.connect();
  await admin.connect();
  const mongo = source.db(name);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'yapi-migrate-'));
  const setDatabase = uri => { const url = new URL(uri); url.pathname = '/' + name; return url.href; };
  const pg = new Client({ connectionString: setDatabase(targetUri) });
  t.after(async () => {
    await pg.end();
    await admin.query('DROP DATABASE IF EXISTS ' + name);
    await admin.end();
    await mongo.dropDatabase();
    await source.close();
    await fs.rm(dir, { recursive: true });
  });
  await admin.query('CREATE DATABASE ' + name);
  await pg.connect();
  for (const [type, uri] of [['mongodb', sourceUri], ['postgresql', targetUri]]) {
    await fs.writeFile(path.join(dir, type), JSON.stringify({ db: { type, connectString: setDatabase(uri) } }), { mode: 0o600 });
  }
  async function run(args, interrupt = false) {
    const child = spawn(process.execPath, ['scripts/migrate-mongo-to-pg.js', '--source-config', path.join(dir, 'mongodb'),
      '--target-config', path.join(dir, 'postgresql'), ...args]);
    let output = '';
    child.stdout.on('data', data => {
      output += data;
      if (interrupt && output.includes('avatar 1 sha256=')) child.kill('SIGTERM');
    });
    child.stderr.on('data', data => { output += data; });
    return new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', (code, signal) => resolve({ code, signal, output }));
    });
  }

  const oid = new BSON.ObjectId();
  const user = { _id: 11, email: 'local@example.test', password: 'hash', passsalt: 'salt' };
  await mongo.collection('avatar').insertOne({ _id: oid, uid: 11, basecode: 'a' });
  await mongo.collection('user').insertOne(user);
  await mongo.collection('project').insertOne({ _id: 662, name: '662', desc: null, members: [{ _id: oid, uid: 11 }] });
  const text = '{\n "city": "上海"\n}\n';
  await mongo.collection('interface').insertMany(Array.from({ length: 260 }, (_, index) => ({
    _id: 100 + index, project_id: 662, catid: 23, res_body: text, req_query: [{ _id: oid, name: '城市' }]
  })));
  await mongo.collection('identitycounters').insertOne({ model: 'interface', field: '_id', count: 9000 });
  await mongo.collection('log').insertOne({ _id: 17, data: { literal: { $oid: 'literal field' },
    date: new Date(1700000000000), bytes: new BSON.Binary(Buffer.from([0, 255])), large: BSON.Long.fromString('9007199254740999') } });
  await mongo.collection('wiki').insertOne({ _id: 16, legacy: { nested: [null, oid] } });
  for (const coll of ['adv_mock', 'adv_mock_case', 'statis_mock', 'interface_auto_sync', 'storage', 'follow',
    'interface_case', 'interface_cat', 'interface_col', 'group', 'token', 'passkey', 'passkey_challenge']) {
    await mongo.collection(coll).insertOne({ _id: 19, legacy: { source: coll } });
  }
  await mongo.collection('third_party').insertOne({ _id: 71 });
  assert.match((await run(['--dry-run'])).output, /third_party _id=71/);
  await mongo.collection('third_party').deleteOne({ _id: 71 });
  await mongo.collection('user').insertOne({ ...user, _id: 12 });
  assert.match((await run(['--dry-run'])).output, /user _id=\d+.*唯一键/);
  await mongo.collection('user').deleteOne({ _id: 12 });
  await mongo.collection('wiki').updateOne({ _id: 16 }, { $set: { desc: 'a\0b' } });
  assert.match((await run([])).output, /wiki _id=16.*NUL/);
  await mongo.collection('wiki').updateOne({ _id: 16 }, { $unset: { desc: '' } });
  assert.equal((await run(['--dry-run'])).code, 0);
  assert.equal((await pg.query("SELECT to_regnamespace('yapi') AS name")).rows[0].name, null);
  assert.equal((await run([], true)).signal, 'SIGTERM');
  const result = await run([]);
  assert.equal(result.code, 0, result.output);
  assert.equal((await run(['--verify-only'])).code, 0);
  assert.match((await run([])).output, /目标业务库非空/);
  const row = (await pg.query('SELECT _id,catid,res_body FROM yapi.interface WHERE _id=100')).rows[0];
  assert.deepEqual(row, { _id: '100', catid: '23', res_body: text });
  assert.equal((await pg.query("SELECT high_water FROM yapi.counters WHERE model='interface'")).rows[0].high_water, '9000');
  await pg.query('UPDATE yapi.interface SET res_body=$1 WHERE _id=100', ['changed']);
  const mismatch = await run(['--verify-only']);
  assert.notEqual(mismatch.code, 0);
  assert.match(mismatch.output, /interface _id=100.*摘要/);
});
