const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const yapi = require('../../server/yapi');
const db = require('../../server/utils/db');
if (!process.env.YAPI_TEST_BASE) throw new Error('请在一次性 YApi 容器中设置 YAPI_TEST_BASE');

test('认证、插件、用例及存储模型可在所选数据库读写', async t => {
  yapi.commons = require('../../server/utils/commons');
  await db.connect();
  t.after(() => db.disconnect());
  const model = name => yapi.getInst(require('../../server/models/' + name));
  const uid = Math.floor(Math.random() * 1000000000) + 100000;
  const marker = randomUUID();

  const groups = model('group');
  const group = await groups.save({ uid, group_name: marker });
  await Promise.all(Array.from({ length: 4 }, () => groups.addMember(group._id, [{ uid, role: 'dev' }])));
  assert.equal((await groups.get(group._id)).members.length, 1);

  const passkeys = model('passkey');
  const key = await passkeys.save({ uid, credentialID: marker, publicKey: marker, transports: ['internal'] });
  assert.deepEqual(await passkeys.countByUids([uid]), [{ _id: uid, count: 1 }]);
  await passkeys.updateCounter(marker, 7);
  assert.equal((await passkeys.findByCredentialID(marker)).counter, 7);
  assert.equal((await passkeys.listByUid(uid))[0].publicKey, undefined);
  assert.equal((await passkeys.deleteByUidAndId(uid, key._id)).deletedCount, 1);
  const challenges = model('passkeyChallenge');
  await challenges.upsert({ uid, type: 'register', challenge: marker });
  assert.equal((await challenges.getValid({ uid, type: 'register' })).challenge, marker);
  await challenges.upsert({ uid, type: 'register', challenge: 'replacement' });
  assert.equal((await challenges.getValid({ uid, type: 'register' })).challenge, 'replacement');
  await challenges.del({ uid, type: 'register' });

  const avatar = model('avatar');
  await avatar.up(uid, marker, 'image/png');
  assert.equal((await avatar.get(uid)).basecode, marker);
  const token = model('token');
  await token.save({ project_id: uid, token: marker });
  assert.equal((await token.findId(marker)).project_id, uid);
  const follow = model('follow');
  await follow.save({ uid, projectid: uid, projectname: marker });
  assert.equal((await follow.listByProjectId(uid))[0].projectname, marker);
  const cols = model('interfaceCol');
  const col = await cols.save({ name: marker, uid, project_id: uid });
  const cases = model('interfaceCase');
  const item = await cases.save({ uid, project_id: uid, interface_id: uid, col_id: col._id, casename: marker,
    test_res_header: { 'x-test': ['a', 'b'] } });
  assert.deepEqual((await cases.get(item._id)).test_res_header, { 'x-test': ['a', 'b'] });

  const storage = model('storage');
  await storage.save(uid, { marker }, true);
  assert.deepEqual(await storage.get(uid), { marker });
  const sync = yapi.getInst(require('../../exts/yapi-plugin-swagger-auto-sync/syncModel'));
  await sync.save({ project_id: uid, is_sync_open: false, old_swagger_content: '{\n  "a": 1\n}' });
  assert.equal((await sync.getByProjectId(uid)).old_swagger_content, '{\n  "a": 1\n}');
  const advanced = yapi.getInst(require('../../exts/yapi-plugin-advanced-mock/advMockModel'));
  await advanced.up({ interface_id: uid, project_id: uid, uid: String(uid), enable: true, mock_script: 'let x = 1;\n' });
  assert.equal((await advanced.get(uid)).mock_script, 'let x = 1;\n');
  const stats = yapi.getInst(require('../../exts/yapi-plugin-statistics/statisMockModel'));
  const date = '2001-02-01';
  const before = await stats.getDayCount(['2001-01-31', date]);
  await stats.save({ project_id: uid, interface_id: uid, group_id: uid, date });
  assert.deepEqual(await stats.getDayCount(['2001-01-31', date]), [{ _id: date, count: (before[0]?.count || 0) + 1 }]);
});
