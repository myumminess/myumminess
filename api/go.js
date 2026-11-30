import { createStore } from './_lib/store.js';

const ALLOWED_SOURCES = new Set([
  'web_shop',
  'web_blog',
  'web_recipe',
  'fb_cmt',
  'fb_post',
  'ig_story',
  'ig_bio',
  'ig_dm',
  'threads',
  'tt_aff',
  'direct',
]);

/**
 * Branded Affiliate Redirect & Click Attribution Handler
 * Route: GET /go/:slug?src=fb_cmt&cid=cmp_...
 */
export default async function handler(req, res) {
  const slug = String(req.query?.slug || '').trim().toLowerCase();
  if (!slug) {
    res.redirect(302, '/Shop.html');
    return;
  }

  const rawSrc = String(req.query?.src || 'direct').trim().toLowerCase();
  const sourceChannel = ALLOWED_SOURCES.has(rawSrc) ? rawSrc : 'direct';
  const campaignId = req.query?.cid ? String(req.query.cid).slice(0, 80) : null;

  const store = createStore();
  const link = await store.getAffiliateLink(slug);

  if (!link || !link.shopee_short_url) {
    res.redirect(302, `/Shop.html?missing=${encodeURIComponent(slug)}`);
    return;
  }

  // Pick channel-specific Shopee SubID link if available, else default shopee_short_url
  const targetUrl =
    (link.channel_urls && link.channel_urls[sourceChannel]) ||
    link.shopee_short_url;

  // Log first-party click attribution (never block redirect on analytics failure)
  try {
    await store.logClick({
      link_id: link.id || null,
      slug,
      source_channel: sourceChannel,
      campaign_id: campaignId,
      referrer: req.headers?.referer || null,
      user_agent: req.headers?.['user-agent']?.slice(0, 250) || null,
      country: req.headers?.['x-vercel-ip-country'] || null,
    });
  } catch (err) {
    console.error('[api/go] click log failed:', err.message);
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.redirect(302, targetUrl);
}
