# 常见问题解答

本页面罗列了大家使用 YApi 时遇到的常见问题.

如果没有找到您要的答案，请联系管理员.

## Q1 怎样联系组长？

组长分为 `分组组长` 和 `项目组长`:
- 分组组长：选择首页左侧的分组，点击右侧面板的 `成员列表`，成员右侧显示着 `组长/开发者` 的权限信息。
<img src="./images/usage/manage_find_manager.png" />
- 项目组长: 点击项目页的 `设置` - `成员列表`，成员右侧显示着 `组长/开发者` 的权限信息。
<img src="./images/usage/manage_find_project_owner.png" />

## Q2 怎么快速迁移旧项目？

迁移整套 YApi 并保留账号、成员和项目 ID 时，可复用原 MongoDB，或执行 MongoDB 到 PostgreSQL 的全量迁移。[数据库迁移步骤](https://github.com/darknessomi/yapi#从-mongodb-迁移到-postgresql)

从已有网站导入接口定义时，可以用 HAR 文件。

第一步. 使用 Chrome 浏览器开发者工具录制功能

第二步 录制当前项目所有请求，导出到 har 文件

第三步 将Har数据导入到 YApi 平台

具体使用方法请参考 YApi <a  href="./data.md#har-数据导入">文档</a>

## Q3 忘记密码怎么办？

请联系 `超级管理员` ，只有超级管理员能重置密码。

## Q4 发现了 Bug 怎么办？

请反馈到 <a href="https://github.com/darknessomi/yapi/issues" _blank="target">Github</a>。

## Q5 部署不成功怎么办？

1. 确保 node 为 22.23.5、24.22.3 或 26.13.1 及以上，请运行 `node -v` 查看版本号
2. 核对 `config.json` 的 `db.type`、地址、库名和账号。从应用所在的主机或容器测试连接。MongoDB 6+ 可以用 `mongosh` 执行 `db.version()`，PostgreSQL 16 可以用 `psql` 执行 `SHOW server_version`。
3. 查看后端日志。PostgreSQL 首次启动时，应用账号需要在目标数据库中创建 `yapi` schema 的权限。如果日志提示已有业务数据却缺少管理员，先核对连接的数据库和原管理员账号。[数据库配置与迁移](https://github.com/darknessomi/yapi#选择数据库)

## Q6 怎样配置 MongoDB 认证？

在 `db.DATABASE` 中填业务库名，在 `db.user` 和 `db.pass` 中填数据库账号。如果账号创建在 `admin` 库，另设 `"authSource": "admin"`。使用 `db.connectString` 时也可以通过 URI 指定认证库，例如 `mongodb://mongo:27017/yapi?authSource=admin`。
