function type(config) {
  if (!config || typeof config !== 'object') throw new Error('配置缺少 db 对象');
  const value = config.type === undefined ? 'mongodb' : config.type;
  if (value !== 'mongodb' && value !== 'postgresql') throw new Error(`不支持的 db.type: ${value}`);
  return value;
}

function mongo(config) {
  const options = { ...config.options };
  for (const key of ['useNewUrlParser', 'useUnifiedTopology', 'useFindAndModify', 'useCreateIndex',
    'poolSize', 'autoReconnect', 'reconnectTries', 'reconnectInterval']) delete options[key];
  const user = options.user ?? config.user;
  if (user && !options.auth) options.auth = { username: user, password: options.pass ?? config.pass };
  delete options.user;
  delete options.pass;
  if (!options.authSource && config.authSource) options.authSource = config.authSource;
  return { uri: config.connectString || `mongodb://${config.servername}:${config.port || 27017}/${config.DATABASE}`, options };
}

function postgres(config) {
  if (config.connectString) return { ...config.options, connectionString: config.connectString };
  return { ...config.options, host: config.servername, port: config.port || 5432,
    database: config.DATABASE, user: config.user, password: config.pass };
}

module.exports = { type, mongo, postgres };
