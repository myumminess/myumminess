#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { createDistributionTools } from './tools.js';

const server = new McpServer({
  name: 'myumminess-distribution-mcp',
  version: '1.0.0',
});

const tools = createDistributionTools();

function ok(data) {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
  };
}

server.tool(
  'generate_shopee_affiliate_link',
  'Generate or register a Shopee Affiliate VN link with per-channel SubIDs and branded myumminess.com/go/<slug> redirect URLs.',
  {
    product_name: z.string().describe('Product name (e.g. "VIETNIPA Coconut Syrup")'),
    origin_url: z.string().optional().describe('Full shopee.vn product URL (used with Shopee Open API if configured)'),
    manual_short_url: z.string().optional().describe('Fallback https://s.shopee.vn/... short URL if Shopee Open API is not yet configured'),
    slug: z.string().optional().describe('Custom URL slug for myumminess.com/go/<slug>'),
    product_id: z.number().int().optional().describe('Optional numeric ID matching content/products-list.json'),
    campaign_id: z.string().optional().describe('Optional campaign ID for attribution'),
    channels: z.array(z.string()).optional().describe('Channels to generate branded URLs for (default: web_shop, fb_cmt, ig_story, ig_bio, ig_dm, threads)'),
  },
  async (args) => ok(await tools.generate_shopee_affiliate_link(args))
);

server.tool(
  'create_vi_campaign_variants',
  'Generate platform-native Vietnamese KOL content variants (Website, Facebook + 1st comment, Instagram Caption/Story/DM, Threads) in Draft status.',
  {
    product_name: z.string().describe('Product name'),
    link_slug: z.string().describe('Branded /go/<slug> link slug'),
    brief: z.string().describe('Core product benefits, personal experience, or recipe context in Vietnamese or English'),
    price: z.string().optional().describe('Display price or size (e.g. "125.000đ / 320ml")'),
    category: z.enum(['kitchen', 'supplements', 'snacks', 'daily']).optional(),
    angle: z.enum(['review', 'recipe', 'deal', 'routine']).optional(),
    tone_profile: z.string().optional().describe('Vietnamese brand voice profile (default: warm_vn_foodie)'),
    dm_keyword: z.string().optional().describe('Instagram Comment-to-DM keyword (default: LINK)'),
    include_disclosure: z.boolean().optional().describe('Include #affiliate disclosure tag (default: true)'),
    image_url: z.string().optional().describe('Public image URL for social/website cards'),
    product_id: z.number().int().optional(),
  },
  async (args) => ok(await tools.create_vi_campaign_variants(args))
);

server.tool(
  'approve_campaign_variants',
  'Approve Draft Vietnamese variants (with optional inline edits) so they can be scheduled for live publishing.',
  {
    campaign_id: z.string().describe('Campaign ID returned by create_vi_campaign_variants'),
    variant_ids: z.array(z.string()).optional().describe('Specific variant IDs to approve (omit to approve all variants in the campaign)'),
    edits: z.record(z.any()).optional().describe('Optional map of { [variant_id]: { ...payloadOverrides } }'),
  },
  async (args) => ok(await tools.approve_campaign_variants(args))
);

server.tool(
  'publish_to_website',
  'Add or update a Shopee affiliate product card in content/products-list.json and sync content/affiliate-links.json via GitHub API.',
  {
    link_slug: z.string().describe('Branded /go/<slug> slug'),
    product: z.object({
      id: z.number().int().optional(),
      title: z.string(),
      subtitle: z.string().optional(),
      description: z.string().optional(),
      category: z.enum(['kitchen', 'supplements', 'snacks', 'daily']).optional(),
      price: z.string().optional(),
      badge: z.string().optional(),
      image: z.string().optional(),
      shopeeHref: z.string().optional(),
      featured: z.boolean().optional(),
    }),
    commit_message: z.string().optional(),
    dry_run: z.boolean().optional().describe('If true, returns preview payload without committing to GitHub'),
  },
  async (args) => ok(await tools.publish_to_website(args))
);

server.tool(
  'schedule_distribution',
  'Schedule approved campaign variants in Asia/Ho_Chi_Minh (UTC+7) using simultaneous, staggered_10m, staggered_2h, staggered_1d, or custom offsets.',
  {
    campaign_id: z.string(),
    pattern: z.enum(['simultaneous', 'staggered_10m', 'staggered_2h', 'staggered_1d', 'custom']).optional(),
    start_time_vn: z.string().optional().describe('Start time in Vietnam UTC+7 (e.g. "2026-12-01 19:30" or "now")'),
    channels: z.array(z.enum(['website', 'facebook', 'instagram', 'threads'])).optional(),
    custom_offsets_minutes: z.record(z.number()).optional().describe('Custom delay per channel in minutes (e.g. { "facebook": 0, "threads": 10, "instagram": 1440 })'),
  },
  async (args) => ok(await tools.schedule_distribution(args))
);

server.tool(
  'get_campaign_status_and_analytics',
  'Inspect campaign publish status, retry logs, first-party /go/<slug> click attribution by channel, and Shopee conversion summary.',
  {
    campaign_id: z.string().optional(),
    days: z.number().int().min(1).max(90).optional(),
  },
  async (args) => ok(await tools.get_campaign_status_and_analytics(args))
);

const transport = new StdioServerTransport();
await server.connect(transport);
