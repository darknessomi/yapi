// The same model schemas describe Mongo documents and the native PostgreSQL columns.
const models = [
  ...['avatar', 'follow', 'group', 'interface', 'interfaceCase', 'interfaceCat', 'interfaceCol',
    'log', 'passkey', 'passkeyChallenge', 'project', 'storage', 'token', 'user'].map(name => require('../models/' + name)),
  require('../../exts/yapi-plugin-advanced-mock/advMockModel'),
  require('../../exts/yapi-plugin-advanced-mock/caseModel'),
  require('../../exts/yapi-plugin-statistics/statisMockModel'),
  require('../../exts/yapi-plugin-swagger-auto-sync/syncModel'),
  require('../../exts/yapi-plugin-wiki/wikiModel')
];

const indexes = {
  user: ['username', '!email'], project: ['uid', 'name', 'group_id'],
  log: ['uid', 'typeid type'], interface_col: ['uid', 'project_id'], interface_cat: ['uid', 'project_id'],
  interface_case: ['uid', 'col_id', 'project_id', 'interface_id'],
  interface: ['uid', 'path method', 'project_id', 'catid index', 'project_id method path'],
  group: ['uid', 'group_name'], avatar: ['uid'], token: ['project_id'], follow: ['uid', 'projectid'],
  storage: ['!key'], passkey: ['uid', '!credentialID'], passkey_challenge: ['uid', 'email'],
  adv_mock: ['interface_id', 'project_id'], adv_mock_case: ['interface_id', 'project_id'],
  statis_mock: ['interface_id', 'project_id', 'group_id', 'time', 'date'],
  wiki: ['project_id'], interface_auto_sync: ['project_id']
};

function columnType(name, definition) {
  const kind = definition.type || definition;
  if (kind === String) return 'text';
  if (kind === Boolean) return 'boolean';
  if (kind === Number) return /id$|^key$/.test(name) ? 'bigint' : 'double precision';
  return 'jsonb';
}

const entities = new Map(models.map(Model => {
  const name = Model.prototype.getName();
  const fields = new Map(Object.entries(Model.prototype.getSchema()).map(([key, def]) => [key, columnType(key, def)]));
  const keys = indexes[name].map(index => ({ unique: index.startsWith('!'), fields: index.replace(/^!/, '').split(' ') }));
  return [name, { name, fields, indexes: keys }];
}));

function ident(key) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) throw new Error('Invalid database identifier');
  return '"' + key + '"';
}

function table(entity) {
  return 'yapi.' + ident(entity.name);
}

module.exports = { entities, ident, table };
