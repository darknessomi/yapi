const yapi = require('../yapi');
const User = require('../models/user');
const db = require('../utils/db');

module.exports = async function ensureAdmin() {
  const users = yapi.getInst(User);
  const findAdmin = () => users.model.findOne({ role: 'admin' });
  if (await findAdmin()) return;
  if (await db.hasBusinessData()) {
    if (await findAdmin()) return;
    throw new Error('当前业务库已有数据但缺少管理员，请检查配置及原账户');
  }
  const email = yapi.WEBCONFIG.adminAccount;
  const passsalt = yapi.commons.randStr();
  const time = yapi.commons.time();
  try {
    await users.save({ username: email.split('@')[0], email, passsalt,
      password: yapi.commons.generatePassword('yapi.pro', passsalt), role: 'admin', add_time: time, up_time: time });
    yapi.commons.log('已初始化管理员 ' + email);
  } catch (err) {
    if ((err.code !== 11000 && err.code !== '23505') || !(await findAdmin())) throw err;
  }
};
