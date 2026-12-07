## 安装 YApi

1. 克隆仓库

```bash
git clone https://github.com/darknessomi/yapi.git
cd yapi
```

2. 修改配置

```bash
cp config_example.json config.json   # 复制完成后请修改相关配置
vi config.json
```

在项目根目录的 `config.json` 配置数据库和初始管理员。下面是本机 MongoDB 的最小示例。

```json
{
  "port": "3000",
  "adminAccount": "admin@admin.com",
  "db": {
    "type": "mongodb",
    "servername": "127.0.0.1",
    "DATABASE": "yapi",
    "port": 27017
  },
  "mail": { "enable": false }
}
```
MongoDB 开启认证时，补上 `db.user`、`db.pass` 和相应的 `authSource`。开发环境也可使用 PostgreSQL 16。先创建数据库，将 `docker/config.postgresql.json` 复制为 `config.json`，再填写本机可访问的地址、数据库名和账号。PostgreSQL 密码可以通过 `PGPASSWORD` 提供。[数据库配置](https://github.com/darknessomi/yapi#选择数据库)

3. 安装依赖

```bash
npm ci
```

4. 启动开发环境

```bash
npm run dev
# 后端 + Vite 前端 dev server，浏览器访问 http://127.0.0.1:3000
```

后端启动时检查所选数据库的结构和管理员。空库会创建 `adminAccount` 对应的账号，初始密码是 `yapi.pro`。已有库使用原账号。

## 技术栈说明

后端使用 Koa，MongoDB 通过 Mongoose 访问，PostgreSQL 通过 `pg` 访问。

前端使用 React、Redux 和 Vite。

## 启动开发环境服务器

```bash
# 终端 1：后端
npm run dev-server

# 终端 2：前端 Vite dev server
npm run dev-client
```

## 启动生产环境服务器

```bash
npm run build-client   # 产物输出到 static/prd
node server/app.js
```
