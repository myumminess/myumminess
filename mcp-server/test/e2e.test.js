import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createDistributionTools } from '../src/tools.js';
import { computeSchedulePlan, buildShopeeAuthHeader } from './helpers-reexport.js';
import goHandler from '../../api/go.js';

async function run() {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'myum-mcp-test-'));
  const localStorePath = path.join(tmpDir, 'store.json');

  const tools = createDistributionTools({
    forceLocal: true,
    localStorePath,
    env: {
      SITE_BASE_URL: 'https://www.myumminess.com',
      GITHUB_REPO: 'myumminess/myumminess',
    },
  });

  // 1. Shopee Affiliate Link Generation (manual fallback + branded URLs)
  const linkRes = await tools.generate_shopee_affiliate_link({
    product_name: 'Mật Hoa Dừa VIETNIPA 320ml',
    manual_short_url: 'https://s.shopee.vn/2VnyvYysAb',
    slug: 'vietnipa-coconut-syrup',
    product_id: 9,
  });

  assert.equal(linkRes.slug, 'vietnipa-coconut-syrup');
  assert.equal(linkRes.shopee_mode, 'manual_fallback');
  assert.equal(linkRes.shopee_short_url, 'https://s.shopee.vn/2VnyvYysAb');
  assert.match(linkRes.branded_redirect_urls.fb_cmt, /myumminess\.com\/go\/vietnipa-coconut-syrup\?src=fb_cmt/);
  assert.match(linkRes.branded_redirect_urls.threads, /src=threads/);
  console.log('✓ 1. generate_shopee_affiliate_link passed');

  // 2. Medium-Oriented Vietnamese Campaign Variants
  const campRes = await tools.create_vi_campaign_variants({
    product_name: 'Mật Hoa Dừa VIETNIPA',
    link_slug: 'vietnipa-coconut-syrup',
    brief: 'Ngọt thanh tự nhiên từ mật hoa dừa, không đường tinh luyện, pha sinh tố hay yến mạch qua đêm đều siêu hợp.',
    price: '125.000đ / 320ml',
    category: 'snacks',
    angle: 'recipe',
    dm_keyword: 'DUA',
  });

  assert.equal(campRes.status, 'draft');
  assert.equal(campRes.variants.length, 5);

  const fbVar = campRes.variants.find((v) => v.channel === 'facebook');
  assert.ok(!fbVar.payload.body.includes('https://'), 'Facebook main body should NOT contain external link');
  assert.ok(fbVar.payload.first_comment.includes('myumminess.com/go/vietnipa-coconut-syrup'), 'Facebook 1st comment must contain branded link');

  const igVar = campRes.variants.find((v) => v.channel === 'instagram');
  assert.equal(igVar.payload.dm_keyword, 'DUA');
  assert.ok(igVar.payload.story_sticker_url.includes('src=ig_story'));

  const thVar = campRes.variants.find((v) => v.channel === 'threads');
  assert.equal(thVar.payload.posts.length, 2);
  assert.ok(thVar.payload.posts[1].includes('src=threads'));

  const ttVar = campRes.variants.find((v) => v.channel === 'tiktok_affiliate');
  assert.ok(ttVar.payload.hook_3s.includes('[Hook 3s]'));
  assert.equal(ttVar.payload.script_outline_vi.length, 4);
  console.log('✓ 2. create_vi_campaign_variants (VN medium-oriented + TikTok Affiliate) passed');

  // 3. Human-in-the-loop Gate: must reject scheduling before approval
  await assert.rejects(
    () => tools.schedule_distribution({ campaign_id: campRes.campaign_id, pattern: 'staggered_10m' }),
    /No approved variants found/
  );
  console.log('✓ 3. Human-in-the-loop draft safety gate passed');

  // 4. Approve Variants with inline edit
  const approveRes = await tools.approve_campaign_variants({
    campaign_id: campRes.campaign_id,
    edits: {
      [fbVar.variant_id]: {
        first_comment: `${fbVar.payload.first_comment}\n(Đã kiểm tra còn hàng!)`,
      },
    },
  });
  assert.equal(approveRes.campaign_status, 'approved');
  assert.equal(approveRes.approved_variants.length, 5);
  console.log('✓ 4. approve_campaign_variants passed');

  // 5. Staggered UTC+7 Scheduling (+0m, +10m, +1d)
  const schedRes = await tools.schedule_distribution({
    campaign_id: campRes.campaign_id,
    pattern: 'staggered_1d',
    start_time_vn: '2026-12-01 19:30',
  });
  assert.equal(schedRes.timezone, 'Asia/Ho_Chi_Minh (UTC+7)');
  assert.equal(schedRes.scheduled_jobs.length, 5);

  const webJob = schedRes.scheduled_jobs.find((j) => j.channel === 'website');
  const fbJob = schedRes.scheduled_jobs.find((j) => j.channel === 'facebook');
  const thJob = schedRes.scheduled_jobs.find((j) => j.channel === 'threads');
  assert.equal(webJob.scheduled_for_vn, '2026-12-01 19:30:00 +07:00');
  assert.equal(fbJob.scheduled_for_vn, '2026-12-01 19:40:00 +07:00');
  assert.equal(thJob.scheduled_for_vn, '2026-12-02 19:30:00 +07:00');

  const simPlan = computeSchedulePlan({ startTimeVn: '2026-12-01 20:00', pattern: 'simultaneous' });
  assert.ok(simPlan.every((p) => p.scheduled_for_vn === '2026-12-01 20:00:00 +07:00'));
  console.log('✓ 5. schedule_distribution (UTC+7 simultaneous, +10m, +1d) passed');

  // 6. Publish to Website (dry_run preview)
  const webPub = await tools.publish_to_website({
    link_slug: 'vietnipa-coconut-syrup',
    product: { title: 'VIETNIPA Coconut Syrup', category: 'snacks', price: '125.000đ' },
    dry_run: true,
  });
  assert.equal(webPub.mode, 'dry_run');
  assert.equal(webPub.product_preview.shopeeHref, 'https://www.myumminess.com/go/vietnipa-coconut-syrup?src=web_shop');
  console.log('✓ 6. publish_to_website dry-run passed');

  // 7. Branded Redirect Endpoint (/api/go.js)
  let redirectedCode = null;
  let redirectedUrl = null;
  const mockRes = {
    headers: {},
    setHeader(k, v) {
      this.headers[k] = v;
    },
    redirect(code, url) {
      redirectedCode = code;
      redirectedUrl = url;
    },
  };
  await goHandler(
    {
      query: { slug: 'vietnipa-coconut-syrup', src: 'fb_cmt', cid: campRes.campaign_id },
      headers: { referer: 'https://m.facebook.com/', 'user-agent': 'TestAgent', 'x-vercel-ip-country': 'VN' },
    },
    mockRes
  );
  assert.equal(redirectedCode, 302);
  assert.equal(redirectedUrl, 'https://s.shopee.vn/2VnyvYysAb');
  console.log('✓ 7. /api/go.js branded redirect + attribution passed');

  // 8. Shopee Open API SHA256 Auth Header Format
  const auth = buildShopeeAuthHeader('12345', 'secret', '{"query":"{}"}', 1700000000);
  assert.match(auth, /^SHA256 Credential=12345, Timestamp=1700000000, Signature=[a-f0-9]{64}$/);
  console.log('✓ 8. Shopee Open API SHA256 signature passed');

  // 9. Analytics Summary
  const analytics = await tools.get_campaign_status_and_analytics({ campaign_id: campRes.campaign_id });
  assert.equal(analytics.campaigns_count, 1);
  assert.equal(analytics.variants.length, 5);
  console.log('✓ 9. get_campaign_status_and_analytics passed');

  await fs.rm(tmpDir, { recursive: true, force: true });
  console.log('\nALL 9 END-TO-END TESTS PASSED ✓');
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
