#!/usr/bin/env node
/**
 * Helper CLI: Exchanges a short-lived Meta Graph API Explorer User Token into:
 *   - Non-expiring Facebook Page Access Token (META_PAGE_ACCESS_TOKEN)
 *   - Facebook Page ID (META_PAGE_ID)
 *   - Linked Instagram Professional Account ID (META_IG_USER_ID)
 * And optionally exchanges a short-lived Threads Token into a 60-day token + THREADS_USER_ID.
 *
 * Usage:
 *   META_APP_ID=... META_APP_SECRET=... META_SHORT_USER_TOKEN=... node scripts/setup-meta-tokens.js
 *   (Optional) THREADS_APP_SECRET=... THREADS_SHORT_TOKEN=... node scripts/setup-meta-tokens.js
 */

const GRAPH_VERSION = process.env.META_GRAPH_VERSION || 'v21.0';

async function setupFacebookAndInstagram() {
  const { META_APP_ID, META_APP_SECRET, META_SHORT_USER_TOKEN } = process.env;
  if (!META_APP_ID || !META_APP_SECRET || !META_SHORT_USER_TOKEN) {
    console.log('ℹ Skipping FB/IG exchange (set META_APP_ID, META_APP_SECRET, META_SHORT_USER_TOKEN to run).');
    return;
  }

  // 1. Exchange short-lived User Token -> 60-day Long-Lived User Token
  const exchangeUrl = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token`);
  exchangeUrl.searchParams.set('grant_type', 'fb_exchange_token');
  exchangeUrl.searchParams.set('client_id', META_APP_ID);
  exchangeUrl.searchParams.set('client_secret', META_APP_SECRET);
  exchangeUrl.searchParams.set('fb_exchange_token', META_SHORT_USER_TOKEN);

  const exRes = await fetch(exchangeUrl);
  const exJson = await exRes.json();
  if (!exRes.ok || exJson.error) {
    throw new Error(`User token exchange failed: ${exJson.error?.message || exRes.status}`);
  }
  const longUserToken = exJson.access_token;

  // 2. Fetch Pages + linked Instagram Business Account (Page tokens derived from a long-lived user token do NOT expire)
  const pagesUrl = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/me/accounts`);
  pagesUrl.searchParams.set('fields', 'id,name,access_token,instagram_business_account{id,username}');
  pagesUrl.searchParams.set('access_token', longUserToken);

  const pRes = await fetch(pagesUrl);
  const pJson = await pRes.json();
  if (!pRes.ok || pJson.error) {
    throw new Error(`Fetching Pages failed: ${pJson.error?.message || pRes.status}`);
  }

  const pages = pJson.data || [];
  if (!pages.length) {
    console.log('⚠ No Facebook Pages returned. Make sure pages_show_list was checked in Graph API Explorer.');
    return;
  }

  console.log('\n=== Ready-to-Paste Vercel Env Vars (Facebook + Instagram) ===');
  for (const page of pages) {
    console.log(`\n# Page: ${page.name}`);
    console.log(`META_PAGE_ID=${page.id}`);
    if (page.instagram_business_account?.id) {
      console.log(`META_IG_USER_ID=${page.instagram_business_account.id}  # @${page.instagram_business_account.username || ''}`);
    } else {
      console.log('# No linked Instagram Professional account found on this Page.');
    }
    console.log(`META_PAGE_ACCESS_TOKEN=${page.access_token}`);
  }
}

async function setupThreads() {
  const { THREADS_APP_SECRET, THREADS_SHORT_TOKEN } = process.env;
  if (!THREADS_APP_SECRET || !THREADS_SHORT_TOKEN) {
    console.log('\nℹ Skipping Threads exchange (set THREADS_APP_SECRET, THREADS_SHORT_TOKEN to run).');
    return;
  }

  const exUrl = new URL('https://graph.threads.net/access_token');
  exUrl.searchParams.set('grant_type', 'th_exchange_token');
  exUrl.searchParams.set('client_secret', THREADS_APP_SECRET);
  exUrl.searchParams.set('access_token', THREADS_SHORT_TOKEN);

  const exRes = await fetch(exUrl);
  const exJson = await exRes.json();
  if (!exRes.ok || exJson.error) {
    throw new Error(`Threads token exchange failed: ${exJson.error?.message || exRes.status}`);
  }

  const longThreadsToken = exJson.access_token;
  const meRes = await fetch(`https://graph.threads.net/v1.0/me?fields=id,username&access_token=${encodeURIComponent(longThreadsToken)}`);
  const meJson = await meRes.json();
  if (!meRes.ok || meJson.error) {
    throw new Error(`Threads /me failed: ${meJson.error?.message || meRes.status}`);
  }

  console.log('\n=== Ready-to-Paste Vercel Env Vars (Threads — 60-day token) ===');
  console.log(`THREADS_USER_ID=${meJson.id}  # @${meJson.username || ''}`);
  console.log(`THREADS_ACCESS_TOKEN=${longThreadsToken}`);
}

async function main() {
  await setupFacebookAndInstagram();
  await setupThreads();
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
