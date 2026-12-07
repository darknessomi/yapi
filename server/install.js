const yapi = require('./yapi');
const db = require('./utils/db');
const ensureAdmin = require('./db/admin');

yapi.commons = require('./utils/commons');
db.connect().then(ensureAdmin).catch(err => {
  console.error(err.message);
  process.exitCode = 1;
}).finally(db.disconnect);
