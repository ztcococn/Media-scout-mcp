# media-scout-mcp

[English](README.md) · [简体中文](README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE) [![MCP Streamable HTTP](https://img.shields.io/badge/MCP-Streamable%20HTTP-0ea5e9.svg)](https://modelcontextprotocol.io) [![Cloudflare Workers](https://img.shields.io/badge/Deploy-Cloudflare%20Workers-f38020.svg)](wrangler.jsonc)

基于原生 TypeScript 开发的**免费与商业版权媒体聚合检索 MCP Server**，专为 **AI 视频剪辑、设计与内容创作 Agent** 打造。支持 **Cloudflare Workers（单 Worker 托管静态管理后台 + D1）** 与 **Docker（Node 24 + SQLite）** 部署。

- **3 个聚合 MCP 工具**（`POST /mcp`）：`search_images`、`search_videos`、`search_audio` 并发聚合 **22 个云端媒体源**，统一返回带 `commercial_ok` 与 `attribution_required` 标识的结构化结果。
- **智能路由**：支持 `image_type="icon"`（Iconify 150+ SVG 图标库）与 `image_type="gif"`（KLIPY）；中文图片检索自动路由至国内四引擎 `cn_web`，跳过纯英文博物馆源。
- **双模式鉴权**：支持 `Authorization: Bearer <token>`（IDE / CLI）及完整 **OAuth 2.0**（`authorization_code` + PKCE、`client_credentials`、`refresh_token` 与 `/.well-known/*` 自动发现）。
- **双语管理控制台（`/admin`）**：每张卡片提供 **启用** 总开关、并发 **全量测试并同步**（自动关闭不可用卡片）、Cron 定时巡检、密钥脱敏管理与 IP 安全防护。

## 数据源（22 个云端源）

- **免 Key 开箱即用**：Wikimedia Commons（图/视/音）、NASA（图/视）、Mixkit（视/音）、Internet Archive（视频）、iNaturalist（CC0/CC-BY 野生动植物）、Iconify（`icon`）、国内四引擎搜图（`cn_web`，仅限非商用）。
- **免费 API Key / Client ID**：Pexels、Pixabay、Unsplash、Openverse（音频免 Key；图片建议配 Key）、Coverr、Freesound、Jamendo、KLIPY（`gif`）。
- **商业付费 API（可选）**：Freepik、Shutterstock、Epidemic Sound（提供免费开发者额度）。
- **默认关闭的博物馆源（按需开启）**：Cleveland Museum of Art、The Met、Art Institute of Chicago、V&A Museum。

<details>
<summary>展开查看 22 个数据源完整能力与授权清单</summary>

| source | 环境变量 / Key | 支持能力 | 素材内容与授权 |
|---|---|---|---|
| `pexels` | `PEXELS_API_KEY` | 图片 + 视频 | Pexels License（可免费商用，无需署名） |
| `pixabay` | `PIXABAY_API_KEY` | 图片 + 视频 | Pixabay Content License（可免费商用，无需署名） |
| `unsplash` | `UNSPLASH_ACCESS_KEY` | 图片 | Unsplash License（可免费商用，无需署名） |
| `openverse` | 音频免 Key；图片建议 `OPENVERSE_API_KEY` | 图片 + 音频 | 按条目标注 CC 协议（`commercial_ok` 与 `attribution_required`） |
| `coverr` | `COVERR_API_KEY` | 视频 + 配乐 | Coverr License（免费版需署名） |
| `freesound` | `FREESOUND_API_KEY` | 音频（音效 SFX） | Creative Commons（CC0 / CC-BY，免费 API Key） |
| `jamendo` | `JAMENDO_CLIENT_ID` | 音频（BGM 配乐） | Creative Commons（非商用免费，支持商业授权） |
| `freepik` | `FREEPIK_API_KEY`（Paid API） | 图片 | Freepik API 商业授权 |
| `klipy` | `KLIPY_API_KEY` | 图片（`image_type=gif`） | KLIPY API（免费 Key，动图 GIF 与贴纸） |
| `epidemicsound` | `EPIDEMIC_SOUND_API_KEY`（Paid API） | 音频（BGM + SFX） | Epidemic Sound 商业授权（提供免费开发者额度） |
| `shutterstock` | `SHUTTERSTOCK_API_TOKEN`（Paid API） | 图片 + 视频 + 音频 | Shutterstock 商业授权 |
| `wikimedia` | 免 Key（默认开启） | 图片 + 视频 + 音频 | CC / Public Domain（含 OGG/MP3 音频） |
| `nasa` | 免 Key（默认开启） | 图片 + 视频 | Public Domain（NASA 公共领域） |
| `cleveland` | 免 Key（默认关闭） | 图片 | 克利夫兰艺术博物馆（CC0 公共领域） |
| `met` | 免 Key（默认关闭） | 图片 | 大都会艺术博物馆（CC0 公共领域） |
| `artic` | 免 Key（默认关闭） | 图片 | 芝加哥艺术学院（CC0 / IIIF） |
| `vam` | 免 Key（默认关闭） | 图片 | 维多利亚与阿尔伯特博物馆（仅限编辑/非商用） |
| `inaturalist` | 免 Key（默认开启） | 图片 | iNaturalist 野生动植物摄影（已过滤为 CC0 / CC-BY） |
| `archive` | 免 Key（默认开启） | 视频 | Internet Archive Prelinger 公共领域馆藏 |
| `mixkit` | 免 Key（默认开启） | 视频 + 音频 | Mixkit License（可免费商用，无需署名） |
| `iconify` | 免 Key（默认开启） | 图片（`image_type=icon`） | 150+ 开源 SVG 图标库 |
| `cn_web` | 免 Key（默认开启） | 图片 | 必应中国 / 百度 / 搜狗 / 360（`web_search_non_commercial` ⚠️） |

</details>

## 快速部署

### 1. GitHub Actions 自动部署到 Cloudflare Workers（推荐）

仓库自带 [.github/workflows/deploy.yml](.github/workflows/deploy.yml)，推送代码或手动触发即可自动校验、编译、迁移 D1 并部署单 Worker（含 `/admin` 控制台）。

1. 在 GitHub 仓库进入 **Settings → Environments → New environment**，新建名为 **`cf`** 的环境。
2. 在该环境的 **Environment secrets** 中添加以下密钥（其余媒体源 Key 和开关均可在上线后去 `/admin` 填写）：
   - `CLOUDFLARE_API_TOKEN`（必填 — 需 Workers Scripts、D1、Account 权限）
   - `CLOUDFLARE_ACCOUNT_ID`（必填）
   - `ADMIN_USER` / `ADMIN_PASS`（可选 — 不填则在首次访问 `/admin` 时网页端初始化管理员账号）

### 2. Docker 单容器部署（含管理控制台 + SQLite）

```bash
cp .env.example .env   # 可选，也可以启动后直接去 /admin 页面填写
docker compose up -d --build
```

启动后访问：`http://127.0.0.1:8000/mcp` · `http://127.0.0.1:8000/admin` · `http://127.0.0.1:8000/health`（SQLite 数据持久化在 `./data/media-scout.sqlite`）。

<details>
<summary>进阶部署：本地手动部署 Cloudflare / GitHub Actions 构建 Docker 与 SSH 部署</summary>

#### 本地手动部署到 Cloudflare Workers
```bash
npm install && npm run lint && npm run typecheck && npm run build
npx wrangler d1 create media-scout-db   # 把返回的 database_id 填入 wrangler.jsonc
npm run db:migrate:remote
npx wrangler secret put MCP_AUTH_TOKEN
npm run deploy:worker
```

#### GitHub Actions 构建 Docker 镜像与可选 SSH 部署
[.github/workflows/docker.yml](.github/workflows/docker.yml) 会自动执行构建、容器冒烟测试并推送多架构镜像（`linux/amd64`、`linux/arm64`）到 `ghcr.io/<owner>/<repo>:latest`。可选 Secrets：
- `DOCKERHUB_USERNAME` / `DOCKERHUB_TOKEN`（同步推送 Docker Hub，可通过 `DOCKERHUB_REPO` 自定义仓库名）
- `DEPLOY_HOST` / `DEPLOY_USER` / `DEPLOY_SSH_KEY`（SSH 自动部署，可选 `DEPLOY_PORT` 默认 `22`、`DEPLOY_PATH` 默认 `/opt/media-scout-mcp`）

</details>

## 环境变量说明

优先级：**环境变量 / Worker Secrets > 数据库（CF D1 / Docker SQLite） > 默认值**。非空环境变量/Secrets 会覆盖数据库配置并在 `/admin` 中显示为只读锁定；未设置的项可随时在 `/admin` 修改并实时生效，无需重启或重新部署。

<details>
<summary>展开查看全量环境变量清单</summary>

| 变量名 | 默认值 | 适用环境 | 说明 |
|---|---|---|---|
| `ADMIN_USER` / `ADMIN_PASS` | 空 | 通用 | 管理后台账号密码（留空则首次访问 `/admin` 初始化） |
| `APP_SECRET` | 空 | 通用 | Session Cookie 签名密钥（留空会自动生成并写入数据库） |
| `MCP_AUTH_TOKEN` | 空 | 通用 | `/mcp` 与 `/admin/api/*` 的 Bearer 访问令牌 |
| `OAUTH_CLIENT_ID` / `OAUTH_CLIENT_SECRET` | 空 | 通用 | OAuth 2.0 客户端凭据 |
| `OAUTH_REDIRECT_ALLOWLIST` | 空 | 通用 | 允许的 OAuth 回调域名/URL，逗号分隔（留空允许任意合法 http/https） |
| `PUBLIC_MCP_URL` | 空 | 通用 | `/admin` 中默认展示的对外 MCP 端点地址 |
| `ADMIN_ORIGIN` | 空 | Worker | 跨源访问管理端 API 时允许的 CORS Origin |
| `TRUST_PROXY` | `0` | Docker | 置于反代后设为 `1` 以信任 `cf-connecting-ip` / `x-forwarded-for` |
| `PEXELS_API_KEY` / `PIXABAY_API_KEY` / `UNSPLASH_ACCESS_KEY` | 空 | 通用 | 免费图库/视频源密钥 |
| `OPENVERSE_API_KEY` / `ENABLE_OPENVERSE` | 空 / `0` | 通用 | Openverse 密钥（音频免 Key；`ENABLE_OPENVERSE=1` 允许匿名每小时 5 次搜图） |
| `COVERR_API_KEY` / `FREESOUND_API_KEY` / `JAMENDO_CLIENT_ID` / `KLIPY_API_KEY` | 空 | 通用 | 免费视频、音频与 GIF 源密钥 |
| `FREEPIK_API_KEY` / `SHUTTERSTOCK_API_TOKEN` / `EPIDEMIC_SOUND_API_KEY` | 空 | 通用 | 商业付费 API 源密钥 |
| `ENABLE_<SOURCE>` | 视源而定 | 通用 | 全局强制锁定某数据源开关（`0` / `1`），如 `ENABLE_CN_SEARCH=0` |
| `ENABLE_<CAT>_<SOURCE>` | 空 | 通用 | 按分类锁定子开关，如 `ENABLE_IMAGES_PEXELS=0` |
| `HTTP_TIMEOUT_MS` / `USER_AGENT` / `LOG_LEVEL` | `15000` / 内置 / `INFO` | 通用 | 上游请求超时、User-Agent 与日志级别 |
| `MCP_HOST` / `MCP_PORT` / `DB_PATH` | `0.0.0.0` / `8000` / `/app/data/media-scout.sqlite` | Docker | 容器监听地址、端口与 SQLite 文件路径 |

</details>

<details>
<summary>架构与插件目录结构</summary>

```text
src/plugins/
├── types.ts        # ImagePlugin / VideoPlugin / AudioPlugin 接口定义
├── index.ts        # PluginRegistry（插件收集、别名解析与过滤）
├── images/         # 16 个图片源插件
├── videos/         # 8 个视频源插件
├── audio/          # 8 个音频源插件
└── shared/         # 跨分类复用的上游请求工具
```

新增数据源只需在 `images/`、`videos/` 或 `audio/` 下新建插件并在对应目录的 `index.ts` 导出即可，无需修改 MCP 协议层或聚合器。

</details>

## MCP 客户端连接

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

若使用支持 **OAuth 2.0** 的网页端连接器，直接填写 `https://<your-endpoint>/mcp` 与 `/admin` 中生成的 `Client ID` / `Client Secret` 即可。

## 合规与版权说明

20 个数据源使用官方 API；`cn_web`（`commercial_ok=false`）与 `mixkit` 解析公开网页结果，可在 `/admin` 一键关闭。实际发布前请以每条结果返回的 `license`、`commercial_ok` 与 `attribution_required` 字段为准。
