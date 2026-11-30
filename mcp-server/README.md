# Myumminess Distribution MCP Server

Model Context Protocol (MCP) server for orchestrating **Shopee Affiliate Vietnam**, **myumminess.com**, **Facebook Page** (post + auto 1st-comment link), **Instagram** (caption + Story sticker + Comment-to-DM pack), and **Threads** (micro-threads) with **UTC+7 (`Asia/Ho_Chi_Minh`) staggered scheduling**.

## Quick Start

```bash
cd mcp-server
npm install
npm test
```

## Connect to Antigravity / Claude Desktop / Cursor

Add this server to your MCP client configuration (copy `.env.example` values into `env`):

```json
{
  "mcpServers": {
    "myumminess-distribution": {
      "command": "node",
      "args": ["/absolute/path/to/myumminess/mcp-server/src/index.js"],
      "env": {
        "SITE_BASE_URL": "https://www.myumminess.com",
        "GITHUB_REPO": "myumminess/myumminess",
        "GITHUB_TOKEN": "...",
        "SUPABASE_URL": "...",
        "SUPABASE_SERVICE_ROLE_KEY": "...",
        "QSTASH_TOKEN": "...",
        "DISPATCH_SECRET": "...",
        "SHOPEE_APP_ID": "",
        "SHOPEE_APP_SECRET": "",
        "META_PAGE_ID": "",
        "META_PAGE_ACCESS_TOKEN": "",
        "META_IG_USER_ID": "",
        "THREADS_USER_ID": "",
        "THREADS_ACCESS_TOKEN": ""
      }
    }
  }
}
```

## Available MCP Tools

1. `generate_shopee_affiliate_link` — Creates Shopee Open API short links (or wraps manual `s.shopee.vn` links) in branded `myumminess.com/go/<slug>?src=<channel>` URLs.
2. `create_vi_campaign_variants` — Generates 4 medium-oriented Vietnamese `Draft` variants (Website, Facebook + 1st comment, Instagram Caption/Story/DM, Threads).
3. `approve_campaign_variants` — Human-in-the-loop gate moving variants from `draft` → `approved` (with optional inline edits).
4. `publish_to_website` — Commits updated product & link entries to `content/products-list.json` and `content/affiliate-links.json` via GitHub API (auto-deploys on Vercel).
5. `schedule_distribution` — Queues approved variants via Upstash QStash in `Asia/Ho_Chi_Minh` (`simultaneous`, `staggered_10m`, `staggered_2h`, `staggered_1d`, or `custom`).
6. `get_campaign_status_and_analytics` — Returns publish status, retry logs, `/go/` click attribution by channel, and Shopee Open API conversion summary.
