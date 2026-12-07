const { ident, table } = require('./catalog');
const { idKey } = require('./record');

class Filter {
  constructor(entity) {
    this.entity = entity;
    this.values = [];
  }

  bind(value) {
    this.values.push(value);
    return '$' + this.values.length;
  }

  where(query = {}) {
    const terms = Object.entries(query).map(([key, value]) => {
      if (key === '$or') return '(' + (value.map(part => this.where(part)).join(' OR ') || 'FALSE') + ')';
      if (value && Object.hasOwn(value, '$in')) {
        return '(' + (value.$in.map(item => this.equal(key, item)).join(' OR ') || 'FALSE') + ')';
      }
      if (value && (Object.hasOwn(value, '$gt') || Object.hasOwn(value, '$lte'))) {
        if (!this.entity.fields.has(key)) throw new Error('未知的范围查询字段');
        return Object.entries(value).map(([op, item]) => {
          const sign = { $gt: '>', $lte: '<=' }[op];
          if (!sign) throw new Error('不支持的范围查询');
          return ident(key) + sign + this.bind(item);
        }).join(' AND ');
      }
      return this.equal(key, value);
    });
    return terms.length ? '(' + terms.join(' AND ') + ')' : 'TRUE';
  }

  equal(key, value) {
    if (key === '_id') {
      if (value == null) return 'FALSE';
      if (typeof value === 'string') {
        if (/^[0-9a-f]{24}$/i.test(value)) return '_key=' + this.bind('o:' + value.toLowerCase());
        value = Number(value);
      }
      return '_key=' + this.bind(idKey(value));
    }
    if (key === 'members.uid') {
      return '"members" @> ' + this.bind(JSON.stringify([{ uid: Number(value) }])) + '::jsonb';
    }
    const [root, ...parts] = key.split('.');
    const type = this.entity.fields.get(root);
    if (value instanceof RegExp && type === 'text' && parts.length === 0) {
      return ident(root) + (value.ignoreCase ? ' ~* ' : ' ~ ') + this.bind(value.source);
    }
    if (type && parts.length === 0) {
      if (value == null) return ident(root) + ' IS NULL';
      if (type === 'jsonb') {
        if (root === 'tag' && !Array.isArray(value)) return ident(root) + ' @> ' + this.bind(JSON.stringify([value])) + '::jsonb';
        return ident(root) + '=' + this.bind(JSON.stringify(value)) + '::jsonb';
      }
      if ((type === 'bigint' || type === 'double precision') && !Number.isFinite(Number(value))) throw new Error('无效的数字查询字段 ' + key);
      return ident(root) + '=' + this.bind(value);
    }
    if (type && type !== 'jsonb') throw new Error('无效的嵌套查询字段');
    const expr = (type ? ident(root) : '_extra') + ' #> ' + this.bind(type ? parts : [root, ...parts]) + '::text[]';
    if (value == null) return `coalesce((${expr}), 'null'::jsonb) = 'null'::jsonb`;
    return '(' + expr + ')=' + this.bind(JSON.stringify(value)) + '::jsonb';
  }
}

function projection(fields) {
  if (typeof fields !== 'string') return { ...fields };
  const pairs = fields.trim().split(/\s+/).filter(Boolean).map(key =>
    key.startsWith('-') ? [key.slice(1), 0] : [key, 1]);
  return Object.fromEntries(pairs);
}

function selectSql(entity, filter, options = {}) {
  const where = filter.where(options.query);
  const fields = projection(options.fields);
  const include = Object.values(fields).some(Boolean);
  const names = [...entity.fields.keys()].filter(key => include ? fields[key] : fields[key] !== 0);
  const columns = ['_key', '_id', '_types', '_nulls', '_extra', ...names].map(ident).join(',');
  let sql = `SELECT ${columns} FROM ${table(entity)} WHERE ${where}`;
  const sort = Object.entries(options.order || {}).map(([field, direction]) => {
    if (field === '_id') return direction === -1 ? '_id DESC NULLS FIRST, _key DESC' : '_id ASC NULLS LAST, _key ASC';
    if (!entity.fields.has(field)) throw new Error('未知的排序字段');
    const collation = entity.fields.get(field) === 'text' ? ' COLLATE "C"' : '';
    return ident(field) + collation + (direction === -1 ? ' DESC NULLS LAST' : ' ASC NULLS FIRST');
  });
  if (sort.length) sql += ' ORDER BY ' + sort.join(',');
  if (options.limit) sql += ' LIMIT ' + filter.bind(Math.abs(Number(options.limit)));
  if (options.skip) sql += ' OFFSET ' + filter.bind(Number(options.skip));
  if (options.lock) sql += ' FOR UPDATE';
  return sql;
}

class Query {
  constructor(run) { this.run = run; this.options = {}; }
  sort(order) { this.options.order = order; return this; }
  select(fields) { this.options.fields = fields; return this; }
  skip(value) { this.options.skip = value; return this; }
  limit(value) { this.options.limit = value; return this; }
  exec() { return this.run(this.options); }
  then(resolve, reject) { return this.exec().then(resolve, reject); }
}

module.exports = { Filter, projection, selectSql, Query };
