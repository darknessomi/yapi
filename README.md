## YApi（社区 fork 维护版）

本仓库 fork 自 [YApi](https://github.com/YMFE/yapi) / YApi Pro，原作者已停止维护。
本 fork 在原有功能基础上做兼容性修复，并提供开箱即用的 Docker Compose 部署方案。

> 说明：原 YApi Pro 的在线版（yapi.pro）、官方 Docker 镜像（yapipro/yapi）、
> `yapi-pro-cli` 命令行升级机制、官方交流群等均由原作者运营，**与本 fork 无关，已不再适用**。
> 本 fork 仅以本仓库源码 + Docker Compose 方式部署和升级。

### 最近更新

**v1.20.0** (2026-12-07)

- 新增 PostgreSQL 16 支持。现有 MongoDB 实例可直接升级，继续使用原配置和账号。[数据库配置](#选择数据库)
- 提供 MongoDB 到 PostgreSQL 的全量迁移命令，支持停写预检、事务内校验和迁移后复核。[迁移步骤](#从-mongodb-迁移到-postgresql)

**v1.11.7** (2026-12-06)

1. 健康检查 `GET /health` 现在返回 HTTP 200，正文为当前 Unix 毫秒时间戳（纯文本）。

**v1.11.6** (2026-12-06)

1. 健康检查 `/health` 直接返回 HTTP 204 空响应，避免 Kubernetes 探针触发首页文件流提前关闭的报错。

**v1.11.5** (2026-11-13)
1. 修复 Node.js 22 删除 `crypto.createCipher` 后项目 token 无法签发和解密的问题。密钥派生改用 node-forge 的 `opensslDeriveBytes`，已有 token 仍可解密

**v1.11.4** (2026-11-12)
1. 运行时升级到 Node.js 22.23.5。Docker 镜像、CI 与 `.nvmrc` 固定为 22.23.5
2. 已修复 [2026-11-11 Node.js 安全公告](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases) 中的漏洞。`engines` 只接受已修补版本：22.23.5、24.22.3、26.13.1 及以上。22 线修复的 HIGH 漏洞包括 HTTPS 零长度 TLS 写重入 `llhttp` 导致堆内存泄漏（CVE-2026-123864）、HTTP/2 关闭过程中协议错误导致会话与文件描述符泄漏（CVE-2026-123865）、HTTP/2 流拆除时把已释放的响应内存写给对端（CVE-2026-123866）、TLS 1.2 重协商单方面更换 servername 绕过客户端证书认证（CVE-2026-123872）
3. 在现有 semver 范围内升级依赖，包括 axios 1.21.1、koa 3.3.0、qs 6.17.1、vite 6.4.6、vitest 4.1.12
4. 从接口脚本沙箱移除已停止维护的 jsrsasign，`context.utils` 不再提供该库

**v1.11.3** (2026-10-23)
1. 运行时从 Node.js 20 升级到 22.23.4。Docker 镜像、CI 与 `.nvmrc` 固定为 22.23.4
2. 已修复 [2026-10-21 Node.js 安全公告](https://nodejs.org/en/blog/vulnerability/october-2026-security-releases) 中的漏洞。`engines` 只接受已修补版本：22.23.4、24.22.1、26.12.1 及以上。22 线修复的 HIGH 漏洞包括 Brotli 解码越界写（CVE-2026-111497）、TLS 主机名校验绕过（CVE-2026-106069）、`dns.resolve` 截断含 NUL 的域名（CVE-2026-105482）

**v1.11.2** (2026-07-06)
1. 登录页支持通行密钥 Conditional UI 自动填充
2. 密码登录前优先尝试通行密钥，取消后可继续密码登录
3. 密码登录二次验证改为手动获取邮件验证码，不再首次 406 时自动发信
4. 邮件验证码重发增加 60 秒倒计时

**v1.11.1** (2026-07-06)
1. 修复已绑通行密钥账号密码登录时邮件验证码输入框不显示

**v1.11.0** (2026-07-06)
1. 支持 WebAuthn 通行密钥（Passkey）：个人中心绑定/删除，登录页一键登录
2. 已绑定通行密钥的账号，在启用 `mail` 时密码登录需邮件验证码二次确认
3. 新增 `config.json` 的 `passkey` 配置项（见下方「通行密钥配置」）

**v1.10.2** (2026-06-16)
1. 修复 Ace Editor worker 在 SPA 路由下加载失败，恢复 JSON/JS 语法校验

**v1.10.0** (2026-06-13)
1. 前端构建从 ykit 迁移至 Vite，升级 Vite 至 v7、Vitest 至 v4
2. 单元测试迁移至 Vitest，新增 GitHub Actions CI
3. 升级 Node 20 / Koa 3 / Mongoose 6 / ajv v8 等核心依赖
4. 重写部署升级文档，修复 Docker config.json 加载
5. GitHub Actions 自动构建并推送多架构（amd64/arm64）Docker 镜像到 [GHCR](https://github.com/darknessomi/yapi/pkgs/container/yapi)（`ghcr.io/darknessomi/yapi`），支持 `latest` / 语义化版本 / 分支标签

## YApi 可视化接口管理平台

YApi 是<strong>高效</strong>、<strong>易用</strong>、<strong>功能强大</strong>的 api 管理平台，旨在为开发、产品、测试人员提供更优雅的接口管理服务。可以帮助开发者轻松创建、发布、维护 API，YApi 还为用户提供了优秀的交互体验，开发人员只需利用平台提供的接口数据写入工具以及简单的点击操作就可以实现接口的管理。

当前社区版的安装、数据库配置和升级方式见[内网部署手册](docs/devops/index.md)。在仓库根目录安装项目依赖后，运行 `npm run docs` 可生成 `static/doc/` 文档站。首次构建会下载 YDoc 4.1.3。

文档（原作者，仅供功能参考）：
<p><a target="_blank" href="https://hellosean1025.github.io/yapi">hellosean1025.github.io/yapi</a></p>

### 平台介绍
![avatar](yapi-base-flow.jpg)

### 特性
*  基于 Json5 和 Mockjs 定义接口返回数据的结构和文档，效率提升多倍
*  扁平化权限设计，即保证了大型企业级项目的管理，又保证了易用性
*  类似 postman 的接口调试
*  自动化测试, 支持对 Response 断言
*  MockServer 除支持普通的随机 mock 外，还增加了 Mock 期望功能，根据设置的请求过滤规则，返回期望数据
*  支持 postman, har, swagger 数据导入
*  免费开源，内网部署，信息再也不怕泄露了

## 部署（推荐：Docker Compose）

本仓库已内置预编译前端（`static/prd`），无需单独构建前端即可运行。

### 环境要求
* Docker
* Docker Compose

### 安装与启动

**方式一：拉取预编译镜像（推荐）**

[docker-compose.yml](docker-compose.yml) 使用 GHCR 预编译镜像，无需本地构建：

```bash
docker compose up -d

# 访问 http://127.0.0.1:3000
```

预编译镜像支持 `linux/amd64` 和 `linux/arm64`。固定版本时，将 Compose 中的 `:latest` 改成 GHCR 已发布的完整版本标签。1.20.0 源码可直接按下文构建。[已发布镜像](https://github.com/darknessomi/yapi/pkgs/container/yapi)

**方式二：本地源码构建**

如需从源码自行构建镜像，使用 [docker-compose.build.yml](docker-compose.build.yml)：

```bash
# 首次约 4 分钟；仅改业务代码时 rebuild 约数秒
docker compose -f docker-compose.build.yml up -d --build

# 访问 http://127.0.0.1:3000
```

服务会检查配置所指向的数据库，在空库中创建管理员。已有管理员沿用原账号和密码。

默认管理员账号：

- 邮箱：`admin@admin.com`
- 密码：`yapi.pro`（登录后可在个人中心修改）

### 服务管理

```bash
docker compose logs -f yapi        # 查看日志
docker compose restart yapi        # 重启服务
docker compose stop                # 停止服务
docker compose down                # 停止并移除容器（保留数据）
```

### 升级

升级到 1.20.0 时，继续使用原 Compose 项目名、数据库配置和数据卷即可沿用原数据。仓库示例分别使用 `mongo-data` 和 `postgres-data`。原 MongoDB 配置可省略 `db.type`。如需同时更换数据库，请先完成[停写迁移](#从-mongodb-迁移到-postgresql)。

**预编译镜像方式（推荐）：**

```bash
docker compose pull yapi           # 拉取最新镜像
docker compose up -d yapi          # 重启服务
```

**本地源码构建方式：**

```bash
git pull                                                      # 拉取本仓库最新代码
docker compose -f docker-compose.build.yml up -d --build yapi # 重新构建并启动
```

使用 PostgreSQL 示例部署的实例，将上面的 Compose 文件名替换为 `docker-compose.postgresql.yml`。

### 配置

Compose 部署使用 `docker/config.json`（MongoDB）或 `docker/config.postgresql.json`（PostgreSQL），均挂载到容器内的 `/yapi/config.json`。修改后用原 Compose 文件重新创建 `yapi` 服务，使新配置生效。

源码部署时，在项目根目录创建 `config.json`（可参考 `config_example.json`）。

```json
{
  "port": "3000",
  "adminAccount": "admin@admin.com",
  "timeout": 120000,
  "db": {
    "servername": "mongo",
    "DATABASE": "yapi",
    "port": 27017
  },
  "mail": { "enable": false },
  "passkey": {
    "rpName": "YApi",
    "rpID": "yapi.example.com",
    "origin": "https://yapi.example.com"
  }
}
```

#### 选择数据库

`config.json` 的 `db.type` 接受 `mongodb` 和 `postgresql`。已有配置省略此字段时使用 MongoDB。每个进程只连接选定的数据库，修改配置后重启。两种驱动都支持 `db.connectString` 或 `servername`、`port`、`DATABASE`、`user`、`pass`。MongoDB 支持 `authSource`，PostgreSQL 的 TLS 设置可通过 `db.options.ssl` 传入。连接串中的用户名和密码按 URI 规则编码。

源码连接 PostgreSQL 16 时，将示例复制为 `config.json`，把 `db.servername` 改为服务器可访问的地址。密码可在 `db.pass` 中填写，也可通过 `PGPASSWORD` 提供。先创建目标数据库，并允许连接账号在其中创建 `yapi` schema。[PostgreSQL 配置示例](docker/config.postgresql.json)

全新 Docker 部署先在运行 Compose 的终端设置并导出环境变量 `YAPI_POSTGRES_PASSWORD`，再启动 PostgreSQL 和 YApi。迁入已有 MongoDB 数据时，先按下一节只启动目标数据库。[PostgreSQL Compose 示例](docker-compose.postgresql.yml)

```bash
docker compose -f docker-compose.postgresql.yml up -d --build
```

#### 从 MongoDB 迁移到 PostgreSQL

在仓库已忽略的 `runtime/` 目录准备两个含 `db` 配置段的私有文件 `mongo.json` 和 `pg.json`。源账号需要读取集合和数据，目标配置须指定 `"type": "postgresql"`。目标应是已创建且 YApi 业务表为空的 PostgreSQL 数据库。使用仓库 Compose 示例时，先运行 `docker compose -f docker-compose.postgresql.yml up -d postgres`，让目标业务表保持为空。

1. 备份 MongoDB。停止所有连接源库的 YApi 实例、同步任务及其他写入者，保留 MongoDB 运行。
2. 在能够访问两端数据库的源码目录安装依赖（`npm ci`），依次运行以下命令。仓库的 Compose 示例只在容器网络内开放数据库端口，配置中的主机名须能从执行脚本的位置访问。预检和独立复核都只读。导入使用一个 PostgreSQL 事务，脚本中断或校验失败会回滚，可以修正后重跑。

```bash
npm run migrate:mongo-to-pg -- --source-config runtime/mongo.json --target-config runtime/pg.json --dry-run
npm run migrate:mongo-to-pg -- --source-config runtime/mongo.json --target-config runtime/pg.json
npm run migrate:mongo-to-pg -- --source-config runtime/mongo.json --target-config runtime/pg.json --verify-only
```

3. 核对逐集合的数量与 SHA-256 摘要后，将 YApi 配置切到目标库，重启并用原账号检查项目和接口。保留源库备份。开放 PG 写入后，直接切回旧库只能恢复到停写时点。

脚本迁移核心模型、内置插件集合及 ID 计数器。业务字段写入独立列，嵌套数据用 JSONB，原始请求和响应正文用文本列。历史扩展字段、子文档 ID 和 BSON 类型信息随记录保存。遇到未知非空集合、唯一键冲突或无法映射的字段时，脚本输出集合与记录 ID 并以非零状态退出。

在一次性测试实例的应用容器内运行 `YAPI_TEST_BASE=http://localhost:3000 npm run test:db`，可以重复执行双端相同的 HTTP 和模型回归。迁移回归通过 `YAPI_TEST_MONGO_URI` 和 `YAPI_TEST_PG_URI` 指定测试服务器，执行 `npm run test:migration`。该用例创建并清理随机命名的测试库。

#### 通行密钥配置（`passkey`）

v1.11.0 起支持 WebAuthn 通行密钥。生产环境**必须**显式配置 `passkey`，且站点须通过 **HTTPS** 访问（本地开发可用 `http://localhost` 或 `http://127.0.0.1`）。

| 字段 | 说明 |
|------|------|
| `rpName` | 注册时展示给用户的名称，默认 `YApi` |
| `rpID` | Relying Party ID，须为访问域名的主机名（不含端口），如 `yapi.example.com` |
| `origin` | 浏览器实际访问的完整来源，如 `https://yapi.example.com`；须与 `rpID`、协议一致 |

未配置时，服务端会尝试从请求头自动推断 `rpID` 与 `origin`；反向代理或非标端口场景下容易校验失败，建议始终写死。

**本地开发示例**（`config.json` 或 `docker/config.json`）：

```json
"passkey": {
  "rpName": "YApi",
  "rpID": "localhost",
  "origin": "http://localhost:3000"
}
```

**反向代理示例**（Nginx 将 `https://yapi.example.com` 转发到容器 3000 端口）：

```json
"passkey": {
  "rpName": "YApi",
  "rpID": "yapi.example.com",
  "origin": "https://yapi.example.com"
}
```

**与密码登录的关系**：用户在个人中心绑定通行密钥后，仍可使用密码登录。若已启用 `mail` 并完成 SMTP 配置，密码登录需先通过邮件验证码二次确认；未启用邮件时，密码登录不受通行密钥绑定影响。

## 从旧版升级到本 fork

原版 YApi / YApi Pro 用户升级到本 fork 后可以继续使用原 MongoDB。让新版本连接原来的数据库，项目、接口和用户账号即可继续使用。若要改用 PostgreSQL 16，请先完成[全量迁移与复核](#从-mongodb-迁移到-postgresql)。

> ⚠️ 操作前务必备份数据库：`mongodump --db yapi --out ./yapi-backup`

### 方式一：源码替换（适合 yapi-pro-cli / pm2 部署）

```bash
# 1. 停掉旧服务
pm2 stop yapi          # 或停止你原来的启动方式

# 2. 用本 fork 的代码替换旧的运行目录（旧版代码在部署目录的 vendors/ 下）
#    建议直接 clone 本仓库到新目录运行，避免污染旧目录

# 3. 准备 config.json，db 指向你原来的 MongoDB（地址/端口/库名保持和旧版一致）

# 4. 安装新版本依赖
npm ci

# 5. 启动
node server/app.js     # 或 pm2 start server/app.js --name yapi
```

1.20.0 启动时会检查所选数据库。已有管理员的库沿用原账号，空库按 `adminAccount` 创建管理员。业务库已有数据却缺少管理员时，服务会报错并停止，便于核对连接配置和原账号。

### 方式二：切换到本 fork 的 Docker Compose

本仓库自带的 `docker-compose.yml` 会启动一个**全新的空 MongoDB**（`mongo-data` 数据卷）。要复用旧数据，二选一：

**A. 直接连接旧的外部 MongoDB（旧库不在容器里时最简单）**

修改 `docker/config.json`，把 `db.servername` / `port` / `DATABASE` 指向你现有的 MongoDB（例如宿主机 `host.docker.internal` 或局域网地址），并删除 `docker-compose.yml` 中的 `mongo` 服务及 `depends_on`，然后：

```bash
docker compose up -d yapi
```

**B. 把旧数据导入本 fork 的 MongoDB 容器**

```bash
# 旧库导出
mongodump --uri "mongodb://<旧地址>:27017/yapi" --out ./yapi-backup

# 先启动空的目标 MongoDB
docker compose up -d mongo

# 导入到容器内的 mongo
docker compose cp ./yapi-backup mongo:/tmp/yapi-backup
docker compose exec mongo mongorestore --db yapi /tmp/yapi-backup/yapi
```

导入完成后，运行 `docker compose up -d yapi` 启动应用。

### 升级后的账号密码

数据复用后，登录账号和密码**沿用你旧库里的设置**，不会被重置为默认值。

## 源码部署（进阶）

如需脱离 Docker 直接在主机运行：

### 环境要求
* Node.js 22.23.5、24.22.3 或 26.13.1 及以上（见 `package.json` 的 `engines`）。这些版本已包含 [2026-11-11 Node.js 安全发布](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases) 的修复；更低的 22、24、26 版本不接受
* MongoDB 6+ 或 PostgreSQL 16，并创建对应数据库。
* git

### 步骤

```bash
# 1. 安装依赖
npm ci

# 2. 新装 MongoDB 示例。使用 PostgreSQL 时把源文件换成 docker/config.postgresql.json
cp config_example.json config.json
# 编辑 config.json，填写主机可访问的数据库地址、库名和账号

# 3. 启动服务，自动检查数据库结构和管理员
node server/app.js
# 或使用 npm start
```

前端使用 Vite 构建。开发时双端口运行：Koa 后端 + Vite 前端（`:4000`）。

```bash
# 终端 1：后端（dev 模式使用 static/dev.html）
npm run dev-server

# 终端 2：前端 Vite dev server
npm run dev-client

# 浏览器访问 http://127.0.0.1:3000
```

生产构建：

```bash
npm run build-client   # 产物输出到 static/prd
```

### 使用 pm2 管理进程

```bash
npm install -g pm2
pm2 start server/app.js --name yapi
pm2 info yapi      # 查看服务信息
pm2 restart yapi   # 重启服务
pm2 stop yapi      # 停止服务
```

### 教程（原作者，仅供功能参考）
* [使用 YApi 管理 API 文档，测试， mock](https://juejin.im/post/5acc879f6fb9a028c42e8822)
* [自动更新 Swagger 接口数据到 YApi 平台](https://juejin.im/post/5af500e251882567096140dd)
* [自动化测试](https://juejin.im/post/5a388892f265da430e4f4681)

### YApi 插件
* [yapi sso 登录插件](https://github.com/YMFE/yapi-plugin-qsso)
* [yapi cas 登录插件](https://github.com/wsfe/yapi-plugin-cas) By wsfe
* [yapi gitlab集成插件](https://github.com/cyj0122/yapi-plugin-gitlab)
* [oauth2.0登录](https://github.com/xwxsee2014/yapi-plugin-oauth2)
* [rap平台数据导入](https://github.com/wxxcarl/yapi-plugin-import-rap)
* [dingding](https://github.com/zgs225/yapi-plugin-dding) 钉钉机器人推送插件
* [export-docx-data](https://github.com/inceptiongt/Yapi-plugin-export-docx-data) 数据导出docx文档
* [interface-oauth-token](https://github.com/shouldnotappearcalm/yapi-plugin-interface-oauth2-token) 定时自动获取鉴权token的插件
* [import-swagger-customize](https://github.com/follow-my-heart/yapi-plugin-import-swagger-customize) 导入指定swagger接口

### 代码生成
* [yapi-to-typescript：根据 YApi 的接口定义生成 TypeScript 的请求函数](https://github.com/fjc0k/yapi-to-typescript)
* [yapi-gen-js-code: 根据 YApi 的接口定义生成 javascript 的请求函数](https://github.com/hellosean1025/yapi-gen-js-code)

### YApi 一些工具
* [Api Generator](https://github.com/Forgus/api-generator) 接口文档自动生成插件（零入侵）
* [mysql服务http工具,可配合做自动化测试](https://github.com/hellosean1025/http-mysql-server)
* [idea 一键上传接口到yapi插件](https://github.com/diwand/YapiIdeaUploadPlugin)
* [idea 接口上传调试插件 easy-yapi](https://easyyapi.com/)
* [执行 postgres sql 的服务](https://github.com/shouldnotappearcalm/http-postgres-server)

### Authors（原项目）
* [hellosean1025](https://github.com/hellosean1025)
* [gaoxiaomumu](https://github.com/gaoxiaomumu)
* [zwjamnsss](https://github.com/amnsss)
* [dwb1994](https://github.com/dwb1994)
* [fungezi](https://github.com/fungezi)

### License
Apache License 2.0
