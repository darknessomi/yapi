const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const base = process.env.YAPI_TEST_BASE;
if (!base) throw new Error('请设置 YAPI_TEST_BASE 指向一次性测试实例');

function session() {
  let cookie = '';
  async function request(path, body) {
    const response = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { origin: base, cookie, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    assert.equal(response.status, 200, path);
    const cookies = response.headers.getSetCookie();
    if (cookies.length) cookie = cookies.map(item => item.split(';')[0]).join('; ');
    return response.json();
  }
  async function api(path, data) {
    const result = await request('/api' + path, data);
    assert.equal(result.errcode, 0, path + ' ' + result.errmsg);
    return result.data;
  }
  return { request, api };
}

test('管理员和成员可以操作私有项目，接口可筛选、Mock、导出和删除', async () => {
  const admin = session();
  const token = randomUUID().replace(/-/g, '');
  const account = await admin.api('/user/login', {
    email: process.env.YAPI_TEST_EMAIL || 'admin@admin.com', password: process.env.YAPI_TEST_PASSWORD || 'yapi.pro'
  });
  assert.equal(account.role, 'admin');
  assert.equal(typeof account.uid, 'number');
  assert.equal((await admin.api('/user/status'))._id, account.uid);

  const group = await admin.api('/group/add', { group_name: 'DB ' + token, group_desc: 'integration', owner_uids: [] });
  const project = await admin.api('/project/add', { name: token, group_id: group._id, project_type: 'private' });
  const pid = project._id;
  const users = await Promise.all(['alpha', 'beta'].map(async name => {
    const client = session();
    const user = await client.api('/user/reg', { email: `${name}.${token}@example.test`, username: name, password: token });
    assert.notEqual((await client.request('/api/project/get?id=' + pid)).errcode, 0);
    return { client, uid: user.uid };
  }));
  await Promise.all([...users, ...users].map(({ uid }) => admin.api('/project/add_member', { id: pid, member_uids: [uid], role: 'dev' })));
  const members = await admin.api('/project/get_member_list?id=' + pid);
  for (const user of users) {
    assert.equal(members.filter(member => member.uid === user.uid).length, 1);
    assert.equal((await user.client.api('/project/get?id=' + pid))._id, pid);
  }
  await admin.api('/project/change_member_role', { id: pid, member_uid: users[0].uid, role: 'owner' });
  assert.equal((await admin.api('/project/get_member_list?id=' + pid)).find(m => m.uid === users[0].uid).role, 'owner');
  const [category] = await admin.api('/interface/getCatMenu?project_id=' + pid);
  const responseBody = '{\n  "ok": true\n}';
  const interfaces = await Promise.all([0, 1, 2].map(i => admin.api('/interface/add', {
    project_id: pid, catid: category._id, title: token + i, method: 'GET', path: '/item' + i,
    res_body_type: 'json', res_body: responseBody, tag: ['local']
  })));
  assert.equal(new Set(interfaces.map(doc => doc._id)).size, 3);
  const id = interfaces[0]._id;
  const tags = await admin.api(`/interface/list?project_id=${pid}&limit=2&page=1&tag=local`);
  assert.equal(tags.count, 3);
  assert.equal(tags.list.length, 2);
  assert.equal((await admin.api(`/interface/list?project_id=${pid}&limit=2&page=2&tag=local`)).list.length, 1);
  await admin.api('/interface/up', { id, title: token + 'edited', res_body: responseBody, res_body_type: 'json' });
  assert.equal((await admin.api('/interface/get?id=' + id)).res_body, responseBody);
  assert.ok((await admin.api('/project/search?q=' + token.slice(0, 8))).interface.some(item => item._id === id));
  assert.deepEqual(await admin.request(`/mock/${pid}/item0`), { ok: true });
  const stats = await admin.api('/plugin/statismock/get');
  assert.ok(stats.mockCount >= 1);
  assert.ok(Array.isArray(stats.mockDateList));
  await admin.api('/plugin/wiki_desc/up', { project_id: pid, desc: 'wiki', markdown: '**local**' });
  assert.equal((await admin.api('/plugin/wiki_desc/get?project_id=' + pid)).markdown, '**local**');
  const advanced = await admin.api('/plugin/advmock/case/save', {
    project_id: pid, interface_id: id, name: 'test', params: { city: 'x' }, ip_enable: false, res_body: '{"ok":2}'
  });
  assert.equal((await admin.api('/plugin/advmock/case/get?id=' + advanced._id)).params.city, 'x');
  const exported = await admin.request(`/api/plugin/export?type=json&pid=${pid}&status=all`);
  assert.ok(exported.flatMap(cat => cat.list).some(item => item.path === '/item0' && item.res_body === responseBody));
  const projectToken = await admin.api('/project/token?project_id=' + pid);
  const spec = { swagger: '2.0', info: { title: 'local', version: '1' },
    paths: { '/imported': { get: { summary: 'imported', responses: { 200: { description: 'ok' } } } } } };
  await admin.api('/open/import_data', { type: 'swagger', project_id: String(pid), token: projectToken, json: JSON.stringify(spec) });
  assert.ok((await admin.api('/interface/list?project_id=' + pid)).list.some(entry => entry.path === '/imported'));
  await admin.api('/project/del_member', { id: pid, member_uid: users[1].uid });
  assert.notEqual((await users[1].client.request('/api/project/get?id=' + pid)).errcode, 0);
  await admin.api('/interface/del', { id });
  assert.equal((await admin.api('/interface/list?project_id=' + pid)).count, 3);
});
