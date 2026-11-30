import crypto from 'node:crypto';

const SHOPEE_GRAPHQL_ENDPOINT = 'https://open-api.affiliate.shopee.vn/graphql';

export const CHANNEL_SUB_IDS = {
  website: 'web_shop',
  web_shop: 'web_shop',
  facebook: 'fb_cmt',
  fb_cmt: 'fb_cmt',
  instagram: 'ig_story',
  ig_story: 'ig_story',
  ig_bio: 'ig_bio',
  ig_dm: 'ig_dm',
  threads: 'threads',
  tiktok_affiliate: 'tt_aff',
  tt_aff: 'tt_aff',
};

export function slugify(input) {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function hasShopeeOpenApiCredentials(env = process.env) {
  return Boolean(env.SHOPEE_APP_ID && env.SHOPEE_APP_SECRET);
}

export function buildShopeeAuthHeader(appId, secret, payloadStr, timestamp = Math.floor(Date.now() / 1000)) {
  const factor = `${appId}${timestamp}${payloadStr}${secret}`;
  const signature = crypto.createHash('sha256').update(factor, 'utf8').digest('hex');
  return `SHA256 Credential=${appId}, Timestamp=${timestamp}, Signature=${signature}`;
}

export async function shopeeGraphQL(query, variables = {}, env = process.env) {
  if (!hasShopeeOpenApiCredentials(env)) {
    throw new Error('Shopee Affiliate Open API credentials (SHOPEE_APP_ID, SHOPEE_APP_SECRET) are not configured.');
  }
  const payloadStr = JSON.stringify({ query, variables });
  const authHeader = buildShopeeAuthHeader(env.SHOPEE_APP_ID, env.SHOPEE_APP_SECRET, payloadStr);

  const res = await fetch(SHOPEE_GRAPHQL_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader,
    },
    body: payloadStr,
  });

  const json = await res.json();
  if (!res.ok || json.errors) {
    const msg = json.errors?.[0]?.message || `HTTP ${res.status}`;
    throw new Error(`Shopee Affiliate API error: ${msg}`);
  }
  return json.data;
}

/**
 * Generates a Shopee affiliate short link via Open API if credentials exist,
 * or falls back cleanly to a user-provided s.shopee.vn short URL.
 */
export async function generateShopeeShortLink({ originUrl, subIds = [], manualShortUrl = '' }, env = process.env) {
  const cleanSubIds = subIds.filter(Boolean).slice(0, 5);

  if (hasShopeeOpenApiCredentials(env) && originUrl) {
    const mutation = `
      mutation GenerateShortLink($originUrl: String!, $subIds: [String!]) {
        generateShortLink(input: { originUrl: $originUrl, subIds: $subIds }) {
          shortLink
        }
      }
    `;
    const data = await shopeeGraphQL(mutation, { originUrl, subIds: cleanSubIds }, env);
    return {
      mode: 'shopee_open_api',
      shortUrl: data?.generateShortLink?.shortLink || manualShortUrl || originUrl,
      subIds: cleanSubIds,
    };
  }

  const fallbackUrl = manualShortUrl || originUrl;
  if (!fallbackUrl) {
    throw new Error('Provide either originUrl (with Shopee Open API keys) or manualShortUrl (e.g. https://s.shopee.vn/...).');
  }

  return {
    mode: 'manual_fallback',
    shortUrl: fallbackUrl,
    subIds: cleanSubIds,
    note: 'Shopee Open API credentials not set; using manual short URL wrapped by myumminess.com/go/<slug> for click attribution.',
  };
}

export async function fetchShopeeConversionSummary({ days = 7 } = {}, env = process.env) {
  if (!hasShopeeOpenApiCredentials(env)) {
    return {
      connected: false,
      note: 'Shopee Affiliate Open API not configured yet. Showing first-party /go/<slug> click attribution only.',
    };
  }

  const end = Math.floor(Date.now() / 1000);
  const start = end - days * 86400;
  const query = `
    query ConversionReport($purchaseTimeStart: Int64, $purchaseTimeEnd: Int64) {
      conversionReport(purchaseTimeStart: $purchaseTimeStart, purchaseTimeEnd: $purchaseTimeEnd, limit: 100) {
        nodes {
          conversionId
          conversionStatus
          totalCommission
          subId1
          subId2
          purchaseTime
        }
      }
    }
  `;

  try {
    const data = await shopeeGraphQL(query, { purchaseTimeStart: start, purchaseTimeEnd: end }, env);
    const nodes = data?.conversionReport?.nodes || [];
    const bySubId = {};
    let totalCommission = 0;

    for (const node of nodes) {
      const key = node.subId1 || 'unknown';
      const comm = Number(node.totalCommission || 0);
      totalCommission += comm;
      if (!bySubId[key]) bySubId[key] = { orders: 0, commission: 0 };
      bySubId[key].orders += 1;
      bySubId[key].commission += comm;
    }

    return {
      connected: true,
      windowDays: days,
      totalOrders: nodes.length,
      totalCommission,
      bySubId,
    };
  } catch (err) {
    return {
      connected: true,
      error: err.message,
    };
  }
}

export function buildBrandedChannelUrls({
  siteBaseUrl = process.env.SITE_BASE_URL || 'https://www.myumminess.com',
  slug,
  campaignId = '',
  channels = ['web_shop', 'fb_cmt', 'ig_story', 'ig_bio', 'ig_dm', 'threads'],
}) {
  const base = siteBaseUrl.replace(/\/+$/, '');
  const result = {};
  for (const ch of channels) {
    const src = CHANNEL_SUB_IDS[ch] || ch;
    const params = new URLSearchParams({ src });
    if (campaignId) params.set('cid', campaignId);
    result[ch] = `${base}/go/${encodeURIComponent(slug)}?${params.toString()}`;
  }
  return result;
}
