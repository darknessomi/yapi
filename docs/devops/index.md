# 内网部署

本 fork 推荐使用 [Docker Compose](https://github.com/darknessomi/yapi#部署推荐docker-compose) 部署，详见仓库 [README](https://github.com/darknessomi/yapi)。

> 说明：原 YApi Pro 的 `yapi-pro-cli` 可视化部署、官方 Docker 镜像（yapipro/yapi）等**与本 fork 无关，已不再适用**。本 fork 通过 GHCR 预编译镜像、Docker Compose 本地构建或源码方式部署和升级。

建议部署成 http 站点，因 Chrome 浏览器安全限制，部署成 https 会导致测试功能在请求 http 站点时文件上传功能异常。

如果您是将服务器代理到 nginx 服务器，请配置 nginx 支持 websocket。

```
在location /添加
proxy_http_version 1.1;
proxy_set_header Upgrade $http_upgrade;
proxy_set_header Connection "upgrade";
```

## 环境要求

* Docker + Docker Compose（推荐）
* 源码部署需要 Node.js（22.23.5、24.22.3 或 26.13.1 起，具体范围见 `package.json`）、git，以及 MongoDB 6+ 或 PostgreSQL 16。

## 安装

<a id="docker-compose"></a>

### 方式一. Docker Compose 部署（推荐）

**拉取预编译镜像（推荐）**

[docker-compose.yml](https://github.com/darknessomi/yapi/blob/master/docker-compose.yml) 使用 [GHCR 预编译镜像](https://github.com/darknessomi/yapi/pkgs/container/yapi)（`ghcr.io/darknessomi/yapi`），无需本地构建：

```bash
git clone https://github.com/darknessomi/yapi.git
cd yapi
docker compose up -d
# 访问 http://127.0.0.1:3000
```

此 Compose 文件默认使用 MongoDB。部署固定版本时，将 `:latest` 替换为 GHCR 已发布的完整版本标签。预编译镜像支持 `linux/amd64` 和 `linux/arm64`。[镜像版本列表](https://github.com/darknessomi/yapi/pkgs/container/yapi)

**本地源码构建**

如需从源码自行构建镜像，使用 [docker-compose.build.yml](https://github.com/darknessomi/yapi/blob/master/docker-compose.build.yml)：

```bash
git clone https://github.com/darknessomi/yapi.git
cd yapi
docker compose -f docker-compose.build.yml up -d --build
# 访问 http://127.0.0.1:3000
```

若要新建 PostgreSQL 16 实例，先在终端设置并导出 `YAPI_POSTGRES_PASSWORD`，再运行下面的命令。已有 MongoDB 项目需要先按[数据库迁移](#数据库迁移)导入数据。

```bash
docker compose -f docker-compose.postgresql.yml up -d --build
```

1.20.0 启动时检查所选数据库，空库按 `adminAccount` 创建管理员。默认配置的邮箱为 `admin@admin.com`，初始密码为 `yapi.pro`。已有管理员的库沿用原账号和密码。

详细说明见仓库 [README — 部署](https://github.com/darknessomi/yapi#部署推荐docker-compose)。

<a id="source-install"></a>

### 方式二. 源码部署

```bash
git clone https://github.com/darknessomi/yapi.git
cd yapi
npm ci
# 新装 MongoDB 示例。使用 PostgreSQL 时把源文件换成 docker/config.postgresql.json
cp config_example.json config.json
# 编辑 config.json，设置连接地址和账号
npm run build-client
node server/app.js
```

## 数据库配置

在 `config.json` 中设置 `db.type`，重启后生效。MongoDB 使用 `mongodb`，旧配置省略此字段时继续连接 MongoDB。PostgreSQL 16 使用 `postgresql`。两种数据库都可以使用 `db.connectString`，也可以分别填写 `servername`、`port`、`DATABASE`、`user`、`pass`。源码部署须把示例中的容器服务名改为应用可访问的主机名。[数据库配置示例](https://github.com/darknessomi/yapi#选择数据库)

PostgreSQL 的目标数据库须先创建，应用账号需要在其中创建 `yapi` schema 的权限。每个实例只连接选定的数据库，改动连接配置前应确认目标库中已有所需数据。

源码部署修改项目根目录的 `config.json`，然后重启 YApi 进程。Compose 部署修改实际挂载的文件，再用原 Compose 项目名和文件重新创建应用。

| Compose 文件 | 配置文件 | 应用新配置 |
| --- | --- | --- |
| `docker-compose.yml` | `docker/config.json` | `docker compose up -d --force-recreate yapi` |
| `docker-compose.build.yml` | `docker/config.json` | `docker compose -f docker-compose.build.yml up -d --force-recreate yapi` |
| `docker-compose.postgresql.yml` | `docker/config.postgresql.json` | `docker compose -f docker-compose.postgresql.yml up -d --force-recreate yapi` |

## 数据库迁移

从 MongoDB 切换到 PostgreSQL 时，备份源库并停止所有写入，保持 MongoDB 可读。目标数据库的 YApi 业务表必须为空。使用 PostgreSQL Compose 示例时，先仅启动 `postgres` 服务。

```bash
docker compose -f docker-compose.postgresql.yml up -d postgres
```

在已安装依赖、能访问两端数据库的源码目录运行脚本。将两个私有配置文件放到 `runtime/` 目录，均包含 `db` 配置段，目标须设置 `"type": "postgresql"`。依次执行预检、导入和独立复核。

```bash
npm run migrate:mongo-to-pg -- --source-config runtime/mongo.json --target-config runtime/pg.json --dry-run
npm run migrate:mongo-to-pg -- --source-config runtime/mongo.json --target-config runtime/pg.json
npm run migrate:mongo-to-pg -- --source-config runtime/mongo.json --target-config runtime/pg.json --verify-only
```

导入在同一事务内回读并核对每个集合的记录数量、主键和内容摘要。失败时回滚，修正原因后可重新运行。复核通过后，将应用指向 PostgreSQL 并重启，以原账号检查项目及接口。保留 MongoDB 停写时点的备份，回退到该副本会丢失切换后写入 PostgreSQL 的变更。[完整迁移说明](https://github.com/darknessomi/yapi#从-mongodb-迁移到-postgresql)

## 服务器管理

推荐使用 pm2 管理 node 服务器启动、停止，具体使用方法可参考下面的教程：

* <a href="http://pm2.keymetrics.io/docs/usage/quick-start/" target="_blank">官网文档</a>
* <a href="http://imweb.io/topic/57c8cbb27f226f687b365636" target="_blank">PM2实用入门指南</a>

## 升级

使用 MongoDB 的实例升级到 1.20.0 时可沿用原配置和数据卷。已使用 PostgreSQL 示例的实例，继续使用同一 Compose 项目名、文件和数据卷。

**Docker Compose（预编译镜像，推荐）：**

```bash
docker compose pull yapi
docker compose up -d yapi
```

**Docker Compose（本地源码构建）：**

```bash
git pull
docker compose -f docker-compose.build.yml up -d --build yapi
```

PostgreSQL 示例对应的升级命令为 `docker compose -f docker-compose.postgresql.yml up -d --build yapi`。

**源码 / pm2：**

```bash
git pull
npm install
npm run build-client   # 若前端有变更
pm2 restart yapi
```

从旧版 YApi / YApi Pro 迁移说明见仓库 [README — 从旧版升级到本 fork](https://github.com/darknessomi/yapi#从旧版升级到本-fork)。

## 配置邮箱
在应用的 `config.json` 中设置 `mail`。
```json
{
  "port": "*****",
  "adminAccount": "********",
  "db": {...},
  "mail": {
    "enable": true,
    "host": "smtp.163.com",    //邮箱服务器
    "port": 465,               //端口
    "from": "***@163.com",     //发送人邮箱
    "auth": {
        "user": "***@163.com", //邮箱服务器账号
        "pass": "*****"        //邮箱服务器密码
    }
  }
}
```
如何申请STMP服务器账号和密码可以参考下面的教程：<a href="https://jingyan.baidu.com/article/fdbd42771da9b0b89e3f48a8.html" target="_blank">如何开通电子邮箱的SMTP功能</a>

修改后按部署方式重新加载配置。[配置文件与重启命令](#数据库配置)


## 配置LDAP登录
     
在应用的 `config.json` 中添加以下字段。

```json
{
  "port": "*****",
  "adminAccount": "********",
  "db": {...},
  "mail": {...},
  "ldapLogin": {
      "enable": true,
      "server": "ldap://l-ldapt1.com",
      "baseDn": "CN=Admin,CN=Users,DC=test,DC=com",
      "bindPassword": "password123",
      "searchDn": "OU=UserContainer,DC=test,DC=com",
      "searchStandard": "mail",    // 自定义格式： "searchStandard": "&(objectClass=user)(cn=%s)"
      "emailPostfix": "@163.com",
      "emailKey": "mail",
      "usernameKey": "name"
   }
}

```   
这里面的配置项含义如下：  

- `enable` 表示是否配置 LDAP 登录，true(支持 LDAP登录 )/false(不支持LDAP登录);
- `server ` LDAP 服务器地址，前面需要加上 ldap:// 前缀，也可以是 ldaps:// 表示是通过 SSL 连接;
- `baseDn` LDAP 服务器的登录用户名，必须是从根结点到用户节点的全路径(非必须);
- `bindPassword` 登录该 LDAP 服务器的密码(非必须);
- `searchDn` 查询用户数据的路径，类似数据库中的一张表的地址，注意这里也必须是全路径;
- `searchStandard` 查询条件，这里是 mail 表示查询用户信息是通过邮箱信息来查询的。注意，该字段信息与LDAP数据库存储数据的字段相对应，如果如果存储用户邮箱信息的字段是 email,  这里就需要修改成 email.（1.3.18+支持）自定义filter表达式，基本形式为：&(objectClass=user)(cn=%s), 其中%s会被username替换
- `emailPostfix` 登陆邮箱后缀（非必须）
- `emailKey`: ldap数据库存放邮箱信息的字段（v1.3.21 新增 非必须）
- `usernameKey`: ldap数据库存放用户名信息的字段（v1.3.21 新增 非必须）


重新加载配置后，登录页会显示 LDAP 登录入口。[配置文件与重启命令](#数据库配置)

<img src="./ldap.png" />


## 配置通行密钥（Passkey）

自 v1.11.0 起，可以在应用的 `config.json` 中设置 `passkey`，用于 WebAuthn 通行密钥注册与登录。

生产环境须通过 **HTTPS** 访问，且 `origin` 须为浏览器实际访问的完整地址（含协议，非默认端口须带端口）；`rpID` 仅填主机名（不含协议和端口）。

```json
{
  "port": "*****",
  "adminAccount": "********",
  "db": {...},
  "mail": {...},
  "passkey": {
    "rpName": "YApi",
    "rpID": "yapi.example.com",
    "origin": "https://yapi.example.com"
  }
}
```

本地 Docker Compose 默认示例（访问 `http://localhost:3000`）：

```json
"passkey": {
  "rpName": "YApi",
  "rpID": "localhost",
  "origin": "http://localhost:3000"
}
```

若通过 `http://127.0.0.1:3000` 访问，须将 `origin` 改为 `http://127.0.0.1:3000`，`rpID` 改为 `127.0.0.1`。

已绑定通行密钥的账号，在启用 `mail` 时密码登录需邮件验证码二次确认；未启用邮件时密码登录不受影响。

修改后按部署方式重新加载配置。[配置文件与重启命令](#数据库配置)


## 禁止注册
在 `config.json` 中设置 `"closeRegister": true`，重新加载配置后会关闭用户注册。[配置文件与重启命令](#数据库配置)

```json
{
  "port": "*****",
  "closeRegister":true
}

```

## 版本通知
自 v1.3.19 起，可以在 `config.json` 设置 `"versionNotify": true` 开启版本通知，默认值为 `false`。修改后重新加载配置。[配置文件与重启命令](#数据库配置)

```json
{
  "port": "******",
  "adminAccount": "*****",
  "versionNotify": true
}

```


## MongoDB 副本集

在 `config.json` 的 `db.connectString` 中填写副本集成员、业务库名和副本集名称。启用认证时，按实际设置填写账号和认证库。

```json

{
  "db": {
    "type": "mongodb",
    "connectString": "mongodb://mongo1:27017,mongo2:27017,mongo3:27017/yapi?replicaSet=rs0"
  }
}

```

详细配置参考： [wiki](https://mongoosejs.com/docs/connections.html#multiple_connections)
