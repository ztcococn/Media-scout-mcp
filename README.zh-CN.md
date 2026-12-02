# media-scout-mcp

[English](README.md) · [简体中文](README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE) [![MCP Streamable HTTP](https://img.shields.io/badge/MCP-Streamable%20HTTP-0ea5e9.svg)](https://modelcontextprotocol.io) [![Cloudflare Workers](https://img.shields.io/badge/Deploy-Cloudflare%20Workers-f38020.svg)](wrangler.jsonc)

为 **AI 自动剪辑、视觉设计与内容创作 Agent** 打造的多源免费素材检索 MCP 服务器，原生 TypeScript 实现，支持 **Cloudflare Workers（单 Worker 托管静态控制台 + D1）** 边缘部署与 **Docker** 本地/私有部署。

一次工具调用并发聚合 **22 个云端素材源**：Pexels / Pixabay / Unsplash / Openverse / Coverr / Freesound / Jamendo / KLIPY（免费 API Key 或 Client ID）+ Freepik / Shutterstock / Epidemic Sound（可选付费商业 API）+ Wikimedia Commons（图+视频+音频）/ NASA / Internet Archive / Mixkit / Cleveland / The Met / Art Institute of Chicago / 英国 V&A 博物馆（艺术与设计）/ iNaturalist（全球 CC0/CC-BY 生态摄影）/ Iconify / 中文搜索引擎四引擎（免 Key），返回统一归一化 JSON Schema；本地剪辑 Agent 拿到直链后自行下载或接入 FFmpeg 流水线。

## 架构概览

- **单 Worker 统一服务（`src/` + `pages/dist` + `wrangler.jsonc`）**：
  - `POST /mcp`：基于 `@modelcontextprotocol/sdk` (`WebStandardStreamableHTTPServerTransport` + `@cfworker/json-schema`) 的无状态 Streamable HTTP MCP 端点，暴露 **3 个聚合搜索工具**（`search_images` / `search_videos` / `search_audio`），统一返回含 `commercial_ok` 与 `attribution_required` 标识的归一化 JSON。
  - **智能分流**：支持 `image_type="icon"`（Iconify 150+ 开源图标集）、`image_type="gif"`（KLIPY 动图）；中文搜图自动路由国内搜索引擎并过滤纯英文档案库。
  - **双模式鉴权并存**：支持 `Authorization: Bearer <token>` 请求头直连（IDE/CLI），以及标准 **OAuth 2.0**（`authorization_code` + PKCE、`client_credentials`、`refresh_token` 及 RFC 9728 / RFC 8414 `/.well-known/*` 自动发现，适配 Gemini 等 Web 自定义连接器）。
  - `GET /health`：开放探活接口。
  - `/admin/api/*` & `ASSETS`：同域托管双语管理控制台（`pages/`），支持卡片右上角**「启用」总开关**、**一键全量并行测速**（`/admin/api/test-all`，失败自动关闭总开关）、定时 Cron 自动巡检、Key 掩码管理与安全防护。
- **D1 / SQLite（统一建表脚本 `migrations/0001_init.sql`）**：存储通过管理后台写入的 API Keys、卡片总开关、MCP/OAuth 凭据、OAuth 授权码/令牌哈希及自动测试状态。

## 插件目录结构与扩展方式

所有素材源按媒体分类拆分为独立插件目录，互不耦合：

```text
src/plugins/
├── types.ts        # ImagePlugin / VideoPlugin / AudioPlugin 接口定义
├── index.ts        # PluginRegistry（自动收集各分类插件、解析别名与过滤规则）
├── images/         # 图片插件目录（pexels / pixabay / unsplash / openverse / klipy / freepik / shutterstock / wikimedia / nasa / cleveland / met / artic / vam / inaturalist / iconify / cn_web）
├── videos/         # 视频插件目录（pexels / pixabay / coverr / shutterstock / wikimedia / nasa / archive / mixkit）
├── audio/          # 音频插件目录（openverse / coverr / freesound / jamendo / epidemicsound / shutterstock / mixkit / wikimedia）
└── shared/         # 跨分类复用的上游接口工具（不重复造轮子）
```

**扩展新数据源**：只需在对应分类目录（`images/`、`videos/` 或 `audio/`）新建一个插件文件并导出加入该目录的 `index.ts` 数组即可，无需改动 MCP 协议层或聚合器。

## 数据源（22 个云端源）

| source | 需要 Key | 能力 | 内容与 License 说明 |
|---|---|---|---|
| `pexels` | `PEXELS_API_KEY` | 图+视频 | Pexels License（可商用，免署名） |
| `pixabay` | `PIXABAY_API_KEY` | 图+视频 | Pixabay Content License（可商用，免署名） |
| `unsplash` | `UNSPLASH_ACCESS_KEY` | 图 | Unsplash License（可商用，免署名） |
| `openverse` | 音频免 Key；图片推荐 `OPENVERSE_API_KEY` | 图+音频 | 具体 CC 协议（含是否需署名） |
| `coverr` | `COVERR_API_KEY` | 视频+音乐 | Coverr License（免费档需署名） |
| `freesound` | `FREESOUND_API_KEY` | 音频（SFX） | Creative Commons（CC0 / CC-BY，免费 API Key） |
| `jamendo` | `JAMENDO_CLIENT_ID` | 音频（BGM） | Creative Commons（非商用免费，商用需 Jamendo 授权） |
| `freepik` | `FREEPIK_API_KEY`（付费 API） | 图 | Freepik API 商业授权（按量付费，控制台标注「付费 API」） |
| `klipy` | `KLIPY_API_KEY` | 图（GIF 动图） | KLIPY API（免费 API Key，适合表情包/转场贴纸） |
| `epidemicsound` | `EPIDEMIC_SOUND_API_KEY`（付费 API） | 音频（BGM+SFX） | Epidemic Sound 商业授权（含免费测试层，控制台标注「付费 API」） |
| `shutterstock` | `SHUTTERSTOCK_API_TOKEN`（付费 API） | 图+视频+音频 | Shutterstock 商业授权（付费 API，控制台标注「付费 API」） |
| `wikimedia` | 免 Key（默认开） | 图+视频+音频 | CC 协议 / Public Domain（含 OGG/MP3 音频） |
| `nasa` | 免 Key（默认开） | 图+视频 | Public Domain (NASA) |
| `cleveland` | 免 Key（默认关，按需开启） | 图 | Cleveland Museum of Art（CC0 公版艺术高清图） |
| `met` | 免 Key（默认关，按需开启） | 图 | The Metropolitan Museum of Art（大都会艺术博物馆 CC0） |
| `artic` | 免 Key（默认关，按需开启） | 图 | Art Institute of Chicago（芝加哥艺术博物馆 CC0 / IIIF） |
| `vam` | 免 Key（默认关，按需开启） | 图 | Victoria and Albert Museum（英国 V&A 设计/海报/时尚馆藏 IIIF） |
| `inaturalist` | 免 Key（默认开） | 图 | iNaturalist 全球野生动植物实拍（仅返回 CC0 / CC-BY） |
| `archive` | 免 Key（默认开） | 视频 | Internet Archive Prelinger Public Domain |
| `mixkit` | 免 Key（默认开） | 视频+音频 | Mixkit License（可商用，免署名） |
| `iconify` | 免 Key（默认开） | 图（`image_type=icon` 专用） | 150+ 图标集 SVG 直链（支持 URL 参数改色/改尺寸） |
| `cn_web` | 免 Key（默认开） | 图 | Bing 中国 / 百度 / 搜狗 / 360（`web_search_non_commercial` ⚠️） |

---

## 部署方式

### 方式一：GitHub Actions 自动编译部署到 Cloudflare（推荐）

仓库已内置 [.github/workflows/deploy.yml](.github/workflows/deploy.yml)，推送到 `main` / `master` 或手动触发 `workflow_dispatch` 时自动完成质检、前端编译、D1 迁移、单 Worker 部署与 Secret 同步。

在 GitHub 仓库 **Settings → Environments** 新建一个名为 **`cf`** 的环境分组，并在该分组下的 **Environment secrets** 中添加以下 2 个必填凭据（其余所有配置均在部署后登录后台网页写入 D1，无需配一堆环境变量）：

| Secret 名称 | 必填 | 说明 |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | 必填 | Cloudflare API Token（需包含 Workers Scripts / D1 / Cloudflare Pages Edit 权限） |
| `CLOUDFLARE_ACCOUNT_ID` | 必填 | Cloudflare Account ID |
| `ADMIN_USER` / `ADMIN_PASS` | 可选 | 若想部署前锁定初始管理员账号可填；留空则首次打开后台网页时引导创建管理员账号并存入 D1 |

> D1 数据库会自动按名称 `media-scout-db` 查找或创建，`APP_SECRET` 会自动生成并持久化到 D1；素材源 API Keys、MCP 访问令牌、OAuth 2.0 凭据、插件开关与安全策略全部在后台网页直接管理，未登录前无法查看任何后台数据。

### 方式二：本地手动部署到 Cloudflare

```bash
# 1. 安装依赖与本地验证
npm install
npm run lint && npm run typecheck && npm run build

# 2. 创建并迁移 D1 数据库（把 database_id 填入 wrangler.jsonc）
npx wrangler d1 create media-scout-db
npm run db:migrate:remote

# 3. 写入密钥并部署单 Worker（含静态管理控制台）
npx wrangler secret put MCP_AUTH_TOKEN
npm run deploy:worker
```

### 方式三：Docker 本地编译与部署（单容器含管理控制台 + SQLite）

Docker 版本使用 Node 24 原生 HTTP 与内置 `node:sqlite` 持久化（复用全部 Worker 与 Pages 代码，自动执行 `migrations/*.sql`，单端口同时提供 `/mcp`、`/admin` 控制台与 `/oauth/*`）：

```bash
# 1. 准备环境变量（可选，也可以启动后去 /admin 页面填写）
cp .env.example .env

# 2. 使用 Docker Compose 编译并启动
docker compose up -d --build
# 或直接构建镜像：docker build -t media-scout-mcp:latest .
```

启动后访问：
- MCP 端点：`http://127.0.0.1:8000/mcp`
- 管理控制台（含一键复制 Agent JSON 与 OAuth 配置）：`http://127.0.0.1:8000/admin`
- 健康检查：`http://127.0.0.1:8000/health`
- 数据持久化：`./data/media-scout.sqlite`（已通过 `docker-compose.yml` 卷挂载）

### 方式四：GitHub Actions 自动构建 Docker 镜像与可选 SSH 部署

仓库已内置 [.github/workflows/docker.yml](.github/workflows/docker.yml)，推送到 `main` / `master` 或打 `v*` 标签时：
1. 自动运行 `lint` / `typecheck` / `build:docker`，并用容器实际启动冒烟验证 `/health`、`/admin` 与 `/mcp`；
2. 默认使用内置 `GITHUB_TOKEN` 将多架构镜像（`linux/amd64`、`linux/arm64`）推送到 **GitHub Container Registry**（`ghcr.io/<owner>/<repo>:latest`）；
3. 若额外配置可选 Secrets，可同步推送 Docker Hub 或自动 SSH 到目标服务器执行 `docker compose pull && docker compose up -d`：

| Secret 名称 | 必填 | 说明 |
|---|---|---|
| `DOCKERHUB_USERNAME` / `DOCKERHUB_TOKEN` | 可选 | 配置后额外同步镜像到 Docker Hub（可配 `DOCKERHUB_REPO` 自定义仓库名） |
| `DEPLOY_HOST` / `DEPLOY_USER` / `DEPLOY_SSH_KEY` | 可选 | 目标服务器 SSH 信息；配置后自动更新 `docker-compose.yml` 并拉取最新镜像重启（`DEPLOY_PORT` 默认 `22`，`DEPLOY_PATH` 默认 `/opt/media-scout-mcp`） |

> 💡 线上服务器直接拉取 GHCR 镜像时，只需复制 `docker-compose.yml` 与 `.env`，执行 `DOCKER_IMAGE=ghcr.io/<owner>/<repo>:latest docker compose up -d` 即可，无需在服务器本地编译。

---

## 环境变量说明与使用方式

### 1. 优先级与生效方式

所有配置遵循统一优先级：**环境变量 / Worker Secret > 后台写入的数据库（CF D1 / Docker SQLite）> 默认值**。
- 当某个 Key（如 `MCP_AUTH_TOKEN` 或 `PEXELS_API_KEY`）通过环境变量注入且非空时，**会直接覆盖数据库中的同名配置**，且在管理后台中对应字段会显示为托管只读状态；
- 留空的 Key 可以在部署后随时通过 `/admin` 管理页面保存进 D1 / SQLite，**无需重新编译或重启**。

在不同部署模式下设置环境变量的方法：
- **Cloudflare Workers**：非敏感开关写在 `wrangler.jsonc` 的 `vars`；敏感密钥用 `npx wrangler secret put <变量名>`，或放到 GitHub Secrets 由 CI 自动同步。
- **Docker 本地部署**：写入同目录 `.env` 文件（`docker-compose.yml` 会自动注入），或在执行 `docker run -e KEY=VALUE` / 修改 `docker-compose.yml` 的 `environment` 传入。
- **本地开发（`wrangler dev`）**：敏感密钥放在 `.dev.vars` 文件中（已被 `.gitignore` 忽略）。

### 2. 全量环境变量清单

| 变量名 | 默认值 | 适用场景 | 说明 |
|---|---|---|---|
| `ADMIN_USER` | 空 | 通用 | 后台管理员登录用户名（与 `ADMIN_PASS` 同时非空时启用账号密码登录） |
| `ADMIN_PASS` | 空 | 通用 | 后台管理员登录密码（由 Env/Secret 托管时优先于数据库；留空可在后台面板设置） |
| `APP_SECRET` | 空 | 通用 | 后台登录 Session Cookie HMAC 签名密钥（留空时自动生成写入 D1/SQLite） |
| `MCP_AUTH_TOKEN` | 空 | 通用 | Bearer 访问令牌；设置后 `/mcp` 与 `/admin/api/*` 支持 `Authorization: Bearer <token>` |
| `OAUTH_CLIENT_ID` | 空 | 通用 | OAuth 2.0 客户端 ID（与 Secret 同时非空时启用 OAuth 2.0，可用于 Gemini 等连接器） |
| `OAUTH_CLIENT_SECRET` | 空 | 通用 | OAuth 2.0 客户端密钥 |
| `OAUTH_REDIRECT_ALLOWLIST` | 空 | 通用 | OAuth 2.0 回调地址白名单（逗号分隔 Origin 或 URL，留空允许所有有效 http/https） |
| `PUBLIC_MCP_URL` | 空 | 通用 | 后台「MCP 服务地址」默认显示的端点 URL（不填时按当前访问域名 `/mcp` 显示） |
| `ADMIN_ORIGIN` | 空 | CF Worker | 独立跨域访问 `/admin/api/*` 时允许的前端 Origin（走同域代理或 Docker 时留空） |
| `TRUST_PROXY` | `0` | 仅 Docker | 设为 `1` 时信任反代透传的 `cf-connecting-ip`/`x-forwarded-for`，否则取真实 socket IP |
| `PEXELS_API_KEY` | 空 | 通用 | Pexels API Key，配置即启用（图+视频） |
| `PIXABAY_API_KEY` | 空 | 通用 | Pixabay API Key，配置即启用（图+视频） |
| `UNSPLASH_ACCESS_KEY` | 空 | 通用 | Unsplash Access Key，配置即启用（图） |
| `OPENVERSE_API_KEY` | 空 | 通用 | Openverse API Key（音频免 Key；图片推荐配 Key 提额） |
| `ENABLE_OPENVERSE` | `0` | 通用 | 设为 `1` 允许无 Key 匿名搜 Openverse 图片（仅 5 次/小时） |
| `COVERR_API_KEY` | 空 | 通用 | Coverr API Key，配置即启用（视频+音乐） |
| `FREESOUND_API_KEY` | 空 | 通用 | Freesound API Key（免费，推荐在后台控制台配置，音频 SFX） |
| `JAMENDO_CLIENT_ID` | 空 | 通用 | Jamendo Client ID（免费非商用，推荐在后台控制台配置，音频 BGM） |
| `FREEPIK_API_KEY` | 空 | 通用 | Freepik 付费 API Key（推荐在后台控制台配置，图片） |
| `SHUTTERSTOCK_API_TOKEN` | 空 | 通用 | Shutterstock 付费 API Token（推荐在后台控制台配置，图+视频+音频） |
| `KLIPY_API_KEY` | 空 | 通用 | KLIPY GIF 检索 API Key（免费，推荐在后台控制台配置，图片/GIF） |
| `EPIDEMIC_SOUND_API_KEY` | 空 | 通用 | Epidemic Sound 付费 API Key（含免费测试层，音频 BGM+SFX） |
| `ENABLE_WIKIMEDIA` / `ENABLE_CN_SEARCH` / `ENABLE_MIXKIT` / `ENABLE_NASA` / `ENABLE_ARCHIVE` / `ENABLE_ICONIFY` / `ENABLE_INATURALIST`（默认开）；`ENABLE_CLEVELAND` / `ENABLE_MET` / `ENABLE_ARTIC` / `ENABLE_VAM`（默认关） | 见左侧 | 通用 | 全局开关（设 `0`/`1` 强制锁定对应数据源；留空可直接在后台通过卡片总开关或分类子开关切换） |
| `ENABLE_IMAGES_<ID>` / `ENABLE_VIDEOS_<ID>` / `ENABLE_AUDIO_<ID>` | 留空 | 通用 | 分分类插件级强制开关（例如 `ENABLE_IMAGES_PEXELS=0`，非空时锁定对应分类开关） |
| `HTTP_TIMEOUT_MS` | `15000` | 通用 | 单次上游 HTTP 请求超时（毫秒） |
| `USER_AGENT` | 内置标识 | 通用 | 自定义请求头 UA（Wikimedia 建议生产环境附联系方式） |
| `LOG_LEVEL` | `INFO` | 通用 | 日志级别 |
| `MCP_HOST` / `MCP_PORT` | `0.0.0.0` / `8000` | 仅 Docker | Docker 容器监听地址与端口 |
| `DB_PATH` | `/app/data/media-scout.sqlite` | 仅 Docker | Docker 内置 SQLite 数据库路径 |

---

## MCP 客户端连接

1. **请求头 Bearer Token（Antigravity / Cursor / Claude Desktop 等）**：

```json
{
  "mcpServers": {
    "media-scout": {
      "type": "streamable-http",
      "url": "https://<your-endpoint>/mcp",
      "headers": {
        "Authorization": "Bearer <your-MCP_AUTH_TOKEN>"
      }
    }
  }
}
```

2. **OAuth 2.0（Gemini 等 Web 自定义连接器）**：直接填写 MCP 服务地址 `https://<your-endpoint>/mcp` 与后台生成/配置的 `OAuth 2.0 客户端 ID` 和 `Client Secret` 即可。

## 合规与版权说明

- **官方 API 源（20 个）**：Pexels、Pixabay、Unsplash、Openverse、Coverr、Freesound、Jamendo、KLIPY、Freepik、Shutterstock、Epidemic Sound、Wikimedia Commons、NASA、Internet Archive、Cleveland、The Met、Art Institute of Chicago、V&A、iNaturalist、Iconify 均通过官方公开 API 或授权 Key 访问。
- **网页解析源（`cn_web` / `mixkit`）**：`cn_web` 通过解析中文搜索引擎公开结果返回图片（`commercial_ok=false`），`mixkit` 通过解析公开页面获取直链。若用于商业项目或追求严格 API 合规，可在后台使用卡片右上角**「启用」总开关**一键关闭对应数据源。
- 所有返回结果均附带 `license`、`commercial_ok` 与 `attribution_required` 字段，正式发布前请按单条素材协议核实署名与商用授权。
