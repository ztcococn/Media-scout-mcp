# media-scout-mcp

[English](README.md) · [简体中文](README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE) [![MCP Streamable HTTP](https://img.shields.io/badge/MCP-Streamable%20HTTP-0ea5e9.svg)](https://modelcontextprotocol.io) [![Cloudflare Workers](https://img.shields.io/badge/Deploy-Cloudflare%20Workers-f38020.svg)](wrangler.jsonc)

A multi-source **free & commercial media search MCP server** built in native TypeScript for **AI video editing, design, and content creation agents**. Supports **Cloudflare Workers (single Worker hosting static Admin UI + D1)** and **Docker** self-hosting.

One tool call concurrently aggregates **22 cloud media providers**: Pexels / Pixabay / Unsplash / Openverse / Coverr / Freesound / Jamendo / KLIPY (free API Key or Client ID) + Freepik / Shutterstock / Epidemic Sound (optional paid commercial APIs) + Wikimedia Commons (images + video + audio) / NASA / Internet Archive / Mixkit / Cleveland Museum of Art / The Met / Art Institute of Chicago / Victoria & Albert Museum / iNaturalist (CC0/CC-BY wildlife) / Iconify (150+ SVG icon sets) / Chinese 4-engine web image search (keyless), returning one normalized JSON schema with `commercial_ok` and `attribution_required` flags.

## Architecture Overview

- **Single Worker Service (`src/` + `pages/dist` + `wrangler.jsonc`)**:
  - `POST /mcp`: Stateless Streamable HTTP MCP endpoint built with `@modelcontextprotocol/sdk` (`WebStandardStreamableHTTPServerTransport` + `@cfworker/json-schema`), exposing **3 aggregated search tools** (`search_images`, `search_videos`, `search_audio`).
  - **Smart Routing**: Supports `image_type="icon"` (Iconify 150+ open-source icon sets) and `image_type="gif"` (KLIPY animated GIFs); Chinese image queries route to `cn_web` while skipping English-only museum/archive catalogs.
  - **Dual Authentication**: Supports `Authorization: Bearer <token>` headers (IDE/CLI) alongside full **OAuth 2.0** (`authorization_code` + PKCE, `client_credentials`, `refresh_token`, and RFC 9728 / RFC 8414 `/.well-known/*` discovery for web connectors).
  - `GET /health`: Public health check endpoint.
  - `/admin/api/*` & `ASSETS`: Same-origin bilingual (EN/中文) Admin Console (`pages/`), featuring a per-card **Enable** master switch, parallel **Test All & Sync** (`/admin/api/test-all`, auto-disabling failing cards), scheduled Cron auto-testing, masked key management, and IP security controls.
- **D1 / SQLite (`migrations/0001_init.sql`)**: Persists API keys, card master switches, category plugin toggles, MCP/OAuth credentials, hashed OAuth codes/tokens, and auto-test state.

## Plugin Structure & Extending

Providers are organized by media category in decoupled modules:

```text
src/plugins/
├── types.ts        # ImagePlugin / VideoPlugin / AudioPlugin interfaces
├── index.ts        # PluginRegistry (collects plugins, resolves aliases & filters)
├── images/         # pexels / pixabay / unsplash / openverse / klipy / freepik / shutterstock / wikimedia / nasa / cleveland / met / artic / vam / inaturalist / iconify / cn_web
├── videos/         # pexels / pixabay / coverr / shutterstock / wikimedia / nasa / archive / mixkit
├── audio/          # openverse / coverr / freesound / jamendo / epidemicsound / shutterstock / mixkit / wikimedia
└── shared/         # Shared upstream API helpers reused across categories
```

**Adding a new provider**: Create a plugin file in `images/`, `videos/`, or `audio/` and export it in that folder's `index.ts` array — no changes needed to the MCP protocol layer or aggregator.

## Data Sources (22 Providers)

| source | API Key / Env | Capabilities | Content & License |
|---|---|---|---|
| `pexels` | `PEXELS_API_KEY` | Images + Video | Pexels License (commercial free, no attribution required) |
| `pixabay` | `PIXABAY_API_KEY` | Images + Video | Pixabay Content License (commercial free, no attribution required) |
| `unsplash` | `UNSPLASH_ACCESS_KEY` | Images | Unsplash License (commercial free, no attribution required) |
| `openverse` | Keyless audio; `OPENVERSE_API_KEY` recommended for images | Images + Audio | Per-item Creative Commons license (`commercial_ok` & `attribution_required`) |
| `coverr` | `COVERR_API_KEY` | Video + Music | Coverr License (free tier requires attribution) |
| `freesound` | `FREESOUND_API_KEY` | Audio (SFX) | Creative Commons (CC0 / CC-BY, free API key) |
| `jamendo` | `JAMENDO_CLIENT_ID` | Audio (BGM) | Creative Commons (free non-commercial; commercial license available) |
| `freepik` | `FREEPIK_API_KEY` (Paid API) | Images | Freepik API commercial license (tagged `Paid API` in console) |
| `klipy` | `KLIPY_API_KEY` | Images (`image_type=gif`) | KLIPY API (free key, animated GIFs & stickers) |
| `epidemicsound` | `EPIDEMIC_SOUND_API_KEY` (Paid API) | Audio (BGM + SFX) | Epidemic Sound commercial license (free dev tier available) |
| `shutterstock` | `SHUTTERSTOCK_API_TOKEN` (Paid API) | Images + Video + Audio | Shutterstock commercial license (tagged `Paid API` in console) |
| `wikimedia` | Keyless (enabled by default) | Images + Video + Audio | CC / Public Domain (includes OGG/MP3 audio) |
| `nasa` | Keyless (enabled by default) | Images + Video | Public Domain (NASA) |
| `cleveland` | Keyless (disabled by default, opt-in) | Images | Cleveland Museum of Art (CC0 public domain art) |
| `met` | Keyless (disabled by default, opt-in) | Images | The Metropolitan Museum of Art (CC0 public domain) |
| `artic` | Keyless (disabled by default, opt-in) | Images | Art Institute of Chicago (CC0 / IIIF) |
| `vam` | Keyless (disabled by default, opt-in) | Images | Victoria and Albert Museum (editorial / non-commercial) |
| `inaturalist` | Keyless (enabled by default) | Images | iNaturalist wildlife & nature photos (filtered to CC0 / CC-BY) |
| `archive` | Keyless (enabled by default) | Video | Internet Archive Prelinger Public Domain |
| `mixkit` | Keyless (enabled by default) | Video + Audio | Mixkit License (commercial free, no attribution required) |
| `iconify` | Keyless (enabled by default) | Images (`image_type=icon`) | 150+ open-source SVG icon sets (recolor/resize via URL params) |
| `cn_web` | Keyless (enabled by default) | Images | Bing CN / Baidu / Sogou / 360 (`web_search_non_commercial` ⚠️) |

---

## Deployment

### Option 1: GitHub Actions to Cloudflare Workers (Recommended)

The repository includes [.github/workflows/deploy.yml](.github/workflows/deploy.yml). Pushing to `main` / `master` or running `workflow_dispatch` automatically lints, builds, migrates D1, deploys the single Worker, and syncs Secrets.

Create an environment named **`cf`** under **Settings → Environments → New environment**, then add the 2 required secrets under **Environment secrets** (all other keys and toggles can be managed in `/admin` and persisted in D1):

| Secret Name | Required | Description |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Required | Cloudflare API Token (Workers Scripts, D1, and Account permissions) |
| `CLOUDFLARE_ACCOUNT_ID` | Required | Cloudflare Account ID |
| `ADMIN_USER` / `ADMIN_PASS` | Optional | Lock initial admin credentials via env; leave unset to create the admin account on first visit to `/admin` |

> The workflow automatically finds or creates D1 database `media-scout-db` and generates `APP_SECRET` in D1.

### Option 2: Manual Cloudflare Deployment

```bash
# 1. Install dependencies & verify locally
npm install
npm run lint && npm run typecheck && npm run build

# 2. Create and migrate D1 (put database_id into wrangler.jsonc)
npx wrangler d1 create media-scout-db
npm run db:migrate:remote

# 3. Set secrets and deploy the single Worker (includes static Admin UI)
npx wrangler secret put MCP_AUTH_TOKEN
npm run deploy:worker
```

### Option 3: Docker (Single Container with Admin UI + SQLite)

The Docker build uses Node 24's built-in HTTP server and `node:sqlite`, automatically runs `migrations/*.sql`, and serves `/mcp`, `/admin`, and `/oauth/*` on a single port:

```bash
# 1. Optional: prepare .env (or configure everything in /admin after startup)
cp .env.example .env

# 2. Build and start with Docker Compose
docker compose up -d --build
# Or build directly: docker build -t media-scout-mcp:latest .
```

Endpoints after startup:
- MCP Endpoint: `http://127.0.0.1:8000/mcp`
- Admin Console: `http://127.0.0.1:8000/admin`
- Health Check: `http://127.0.0.1:8000/health`
- Data Persistence: `./data/media-scout.sqlite`

### Option 4: GitHub Actions Docker Image Build & Optional SSH Deploy

[.github/workflows/docker.yml](.github/workflows/docker.yml) automatically:
1. Runs `lint`, `typecheck`, `build:docker`, and live container smoke tests (`/health`, `/admin`, `/mcp`);
2. Publishes multi-arch images (`linux/amd64`, `linux/arm64`) to **GitHub Container Registry** (`ghcr.io/<owner>/<repo>:latest`);
3. Optionally mirrors to Docker Hub or deploys over SSH (`docker compose pull && docker compose up -d`):

| Secret Name | Required | Description |
|---|---|---|
| `DOCKERHUB_USERNAME` / `DOCKERHUB_TOKEN` | Optional | Also push images to Docker Hub (`DOCKERHUB_REPO` customizable) |
| `DEPLOY_HOST` / `DEPLOY_USER` / `DEPLOY_SSH_KEY` | Optional | Target SSH server for auto-deploy (`DEPLOY_PORT` default `22`, `DEPLOY_PATH` default `/opt/media-scout-mcp`) |

---

## Environment Variables & Priority

### 1. Precedence

All settings follow: **Environment Variables / Worker Secrets > Database (CF D1 / Docker SQLite) > Defaults**.
- Non-empty env vars/secrets override database values and appear read-only in `/admin`.
- Unset keys can be updated anytime via `/admin` without restarting or redeploying.

### 2. Full Variable Reference

| Variable | Default | Scope | Description |
|---|---|---|---|
| `ADMIN_USER` | Empty | All | Admin console username |
| `ADMIN_PASS` | Empty | All | Admin console password (leave empty to set via `/admin` setup) |
| `APP_SECRET` | Empty | All | Session cookie HMAC secret (auto-generated into D1/SQLite if empty) |
| `MCP_AUTH_TOKEN` | Empty | All | Bearer token for `/mcp` and `/admin/api/*` |
| `OAUTH_CLIENT_ID` | Empty | All | OAuth 2.0 Client ID |
| `OAUTH_CLIENT_SECRET` | Empty | All | OAuth 2.0 Client Secret |
| `OAUTH_REDIRECT_ALLOWLIST` | Empty | All | Comma-separated allowed OAuth redirect origins/URLs (empty = any valid http/https) |
| `PUBLIC_MCP_URL` | Empty | All | Default endpoint URL shown in `/admin` |
| `ADMIN_ORIGIN` | Empty | Worker | Allowed CORS origin for cross-origin admin API access |
| `TRUST_PROXY` | `0` | Docker | Set `1` behind a reverse proxy to trust `cf-connecting-ip` / `x-forwarded-for` |
| `PEXELS_API_KEY` | Empty | All | Pexels API Key (images + video) |
| `PIXABAY_API_KEY` | Empty | All | Pixabay API Key (images + video) |
| `UNSPLASH_ACCESS_KEY` | Empty | All | Unsplash Access Key (images) |
| `OPENVERSE_API_KEY` | Empty | All | Openverse API Key (audio is keyless; key recommended for images) |
| `ENABLE_OPENVERSE` | `0` | All | Set `1` to allow anonymous Openverse image search (5 req/hr) |
| `COVERR_API_KEY` | Empty | All | Coverr API Key (video + music) |
| `FREESOUND_API_KEY` | Empty | All | Freesound API Key (free, audio SFX) |
| `JAMENDO_CLIENT_ID` | Empty | All | Jamendo Client ID (free non-commercial, audio BGM) |
| `FREEPIK_API_KEY` | Empty | All | Freepik Paid API Key (images) |
| `SHUTTERSTOCK_API_TOKEN` | Empty | All | Shutterstock Paid API Token (images + video + audio) |
| `KLIPY_API_KEY` | Empty | All | KLIPY API Key (free, animated GIFs) |
| `EPIDEMIC_SOUND_API_KEY` | Empty | All | Epidemic Sound API Key (paid / free dev tier, audio) |
| `ENABLE_WIKIMEDIA` / `ENABLE_CN_SEARCH` / `ENABLE_MIXKIT` / `ENABLE_NASA` / `ENABLE_ARCHIVE` / `ENABLE_ICONIFY` / `ENABLE_INATURALIST` (on) · `ENABLE_CLEVELAND` / `ENABLE_MET` / `ENABLE_ARTIC` / `ENABLE_VAM` (off) | See left | All | Force-lock global source flags (`0` / `1`); leave unset to manage via `/admin` |
| `ENABLE_IMAGES_<ID>` / `ENABLE_VIDEOS_<ID>` / `ENABLE_AUDIO_<ID>` | Empty | All | Per-category toggle lock (e.g. `ENABLE_IMAGES_PEXELS=0`) |
| `HTTP_TIMEOUT_MS` | `15000` | All | Upstream HTTP request timeout (ms) |
| `USER_AGENT` | Built-in | All | Custom outbound User-Agent |
| `LOG_LEVEL` | `INFO` | All | Logging verbosity |
| `MCP_HOST` / `MCP_PORT` | `0.0.0.0` / `8000` | Docker | Container bind host and port |
| `DB_PATH` | `/app/data/media-scout.sqlite` | Docker | SQLite database file path |

---

## MCP Client Configuration

1. **Bearer Token (Cursor / Claude Desktop / CLI)**:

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

2. **OAuth 2.0 (Web Connectors)**: Point your connector to `https://<your-endpoint>/mcp` with the `OAuth 2.0 Client ID` and `Client Secret` generated in `/admin`.

## Compliance & Licensing Notice

- **Official API Sources (20 providers)**: Pexels, Pixabay, Unsplash, Openverse, Coverr, Freesound, Jamendo, KLIPY, Freepik, Shutterstock, Epidemic Sound, Wikimedia Commons, NASA, Internet Archive, Cleveland Museum of Art, The Met, Art Institute of Chicago, V&A Museum, iNaturalist, and Iconify use official APIs.
- **Web-Parsed Sources (`cn_web` / `mixkit`)**: `cn_web` parses public Chinese web search results (`commercial_ok=false`), and `mixkit` parses public catalog pages. Disable either source with one click via its card master switch in `/admin` if strict API-only or commercial-only compliance is required.
- Always verify `license`, `commercial_ok`, and `attribution_required` on each asset before publishing.
