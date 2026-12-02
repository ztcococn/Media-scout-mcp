# media-scout-mcp

[中文文档](README.md) · [English](README.en.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE) [![MCP Streamable HTTP](https://img.shields.io/badge/MCP-Streamable%20HTTP-0ea5e9.svg)](https://modelcontextprotocol.io) [![Cloudflare Workers](https://img.shields.io/badge/Deploy-Cloudflare%20Workers-f38020.svg)](wrangler.jsonc)

A multi-source **free & commercial media search MCP server** built in TypeScript for **AI video editing, design, and content creation agents**. Runs as a **single Cloudflare Worker (static Admin UI + D1)** or a **single Docker container (Node 24 + `node:sqlite`)**.

One tool call concurrently fans out across **22 cloud media providers** (photos, illustrations, SVG icons, GIFs, HD/4K B-roll videos, BGM, and sound effects) and returns a normalized JSON schema with `commercial_ok` and `attribution_required` flags.

## Tools

`media-scout-mcp` exposes **3 stateless Streamable HTTP tools** (`POST /mcp`), with active source lists dynamically updated from your admin settings:

1. **`search_images`** — Search photos, illustrations, SVG icons (`image_type: "icon"` via Iconify 150+ icon sets), and animated GIFs (`image_type: "gif"` via KLIPY). Supports English keywords for overseas stock/icons/GIFs and Chinese keywords for local entities (`cn_web`).
2. **`search_videos`** — Search stock video B-roll (`hd` / `fhd` / `4k`, duration & orientation filters) with `preview_images` keyframes and `aspect_ratio` metadata.
3. **`search_audio`** — Search background music (`music`) and sound effects (`sfx`) with duration filters.

## Key Features

- **Single-Worker Static Hosting**: Serves `/mcp`, `/oauth/*`, `/admin/api/*`, and the bilingual (EN/中文) Vite Admin Console from one Cloudflare Worker + D1 (or one Node 24 Docker container).
- **Card Master Switch & Auto-Test**: Each provider card has a top-right **Enable** master switch (`disabled_sources`), per-category toggles (`images`/`videos`/`audio`), parallel **Test All & Sync** (`POST /admin/api/test-all`), and scheduled Cron auto-testing that turns off failing cards automatically.
- **Dual Authentication**: Supports `Authorization: Bearer <token>` and full **OAuth 2.0** (`authorization_code` + PKCE, `client_credentials`, `refresh_token`, RFC 9728 / RFC 8414 discovery).
- **Edge Security**: IP blacklist (IPv4/IPv6/CIDR), per-IP rate limiting, scanner/trap-path blocking, and automatic brute-force IP banning.

## Installation & Deployment

### Option 1: Cloudflare Workers (via GitHub Actions)

1. Fork this repository and add `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` in **Settings → Secrets and variables → Actions**.
2. Run the **Deploy** workflow (`.github/workflows/deploy.yml`). It automatically builds, provisions/migrates D1 (`media-scout-db`), and deploys the single Worker.
3. Open `https://<your-worker>.workers.dev/admin` to create your admin account, configure free API keys (Pexels, Pixabay, Unsplash, Freesound, Jamendo, KLIPY), and copy your MCP client JSON.

### Option 2: Docker (Single Container)

```bash
cp .env.example .env
docker compose up -d --build
```

- **MCP Endpoint**: `http://127.0.0.1:8000/mcp`
- **Admin Console**: `http://127.0.0.1:8000/admin`
- **Health Check**: `http://127.0.0.1:8000/health`

## Usage (MCP Client Config)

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

## Compliance & Licensing Notice

- **Official API Sources (20 providers)**: Pexels, Pixabay, Unsplash, Openverse, Coverr, Freesound, Jamendo, KLIPY, Freepik, Shutterstock, Epidemic Sound, Wikimedia Commons, NASA, Internet Archive, Cleveland Museum of Art, The Met, Art Institute of Chicago, V&A Museum, iNaturalist, and Iconify use official APIs.
- **Web-Parsed Sources (`cn_web` / `mixkit`)**: `cn_web` parses public Chinese web search results (`commercial_ok=false`), and `mixkit` parses public catalog pages. Disable either source with one click via its card master switch in `/admin` if strict API-only or commercial-only compliance is required.
- Always verify `license`, `commercial_ok`, and `attribution_required` on each asset before publishing.
