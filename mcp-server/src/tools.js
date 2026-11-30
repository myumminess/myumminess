import crypto from 'node:crypto';
import {
  buildBrandedChannelUrls,
  fetchShopeeConversionSummary,
  generateShopeeShortLink,
  slugify,
} from '../../api/_lib/shopee.js';
import { createStore } from '../../api/_lib/store.js';
import { publishToWebsite } from '../../api/_lib/publishers.js';
import { computeSchedulePlan, enqueueQStashJob } from '../../api/_lib/qstash.js';
import { generateVietnameseCampaignVariants } from './vietnamese-content.js';

export function createDistributionTools(options = {}) {
  const env = options.env || process.env;
  const store = options.store || createStore({ env, localStorePath: options.localStorePath, forceLocal: options.forceLocal });

  return {
    async generate_shopee_affiliate_link({
      product_name,
      origin_url = '',
      manual_short_url = '',
      slug = '',
      product_id = null,
      campaign_id = '',
      channels = ['web_shop', 'fb_cmt', 'ig_story', 'ig_bio', 'ig_dm', 'threads'],
    }) {
      const cleanSlug = slugify(slug || product_name);
      if (!cleanSlug) throw new Error('Unable to derive a valid slug from product_name or slug.');

      // Generate base short link (Open API if configured, else manual s.shopee.vn fallback)
      const baseLink = await generateShopeeShortLink(
        {
          originUrl: origin_url,
          manualShortUrl: manual_short_url,
          subIds: ['myum', cleanSlug, campaign_id || 'evergreen'],
        },
        env
      );

      // If Shopee Open API is enabled, generate per-channel SubID short links too
      const channelUrls = {};
      if (baseLink.mode === 'shopee_open_api' && origin_url) {
        for (const ch of channels) {
          const chRes = await generateShopeeShortLink(
            { originUrl: origin_url, subIds: [ch, campaign_id || cleanSlug, 'myum'] },
            env
          );
          channelUrls[ch] = chRes.shortUrl;
        }
      }

      const saved = await store.upsertAffiliateLink({
        slug: cleanSlug,
        product_id,
        product_name,
        source_url: origin_url || manual_short_url,
        shopee_short_url: baseLink.shortUrl,
        channel_urls: channelUrls,
        active: true,
      });

      const brandedUrls = buildBrandedChannelUrls({
        siteBaseUrl: env.SITE_BASE_URL || 'https://www.myumminess.com',
        slug: cleanSlug,
        campaignId: campaign_id,
        channels,
      });

      return {
        store_mode: store.mode,
        shopee_mode: baseLink.mode,
        note: baseLink.note || null,
        slug: cleanSlug,
        shopee_short_url: saved.shopee_short_url,
        branded_redirect_urls: brandedUrls,
      };
    },

    async create_vi_campaign_variants({
      product_name,
      link_slug,
      brief,
      price = 'Xem giá trên Shopee',
      category = 'daily',
      angle = 'review',
      tone_profile = 'warm_vn_foodie',
      dm_keyword = 'LINK',
      include_disclosure = true,
      image_url = '',
      product_id = null,
    }) {
      const cleanSlug = slugify(link_slug || product_name);
      const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const rand = crypto.randomBytes(2).toString('hex');
      const campaignId = `cmp_${dateTag}_${cleanSlug.slice(0, 20)}_${rand}`;

      const brandedUrls = buildBrandedChannelUrls({
        siteBaseUrl: env.SITE_BASE_URL || 'https://www.myumminess.com',
        slug: cleanSlug,
        campaignId,
      });

      const variants = generateVietnameseCampaignVariants({
        campaignId,
        productName: product_name,
        brief,
        price,
        category,
        angle,
        toneProfile: tone_profile,
        dmKeyword: dm_keyword,
        includeDisclosure: include_disclosure,
        brandedUrls,
        imageUrl: image_url,
      });

      const campaign = {
        id: campaignId,
        slug: cleanSlug,
        product_id,
        link_slug: cleanSlug,
        title: `${product_name} (${angle})`,
        brief,
        angle,
        tone_profile,
        status: 'draft',
      };

      await store.saveCampaign(campaign, variants);

      return {
        campaign_id: campaignId,
        status: 'draft',
        next_step: 'Review the Vietnamese variants below and call approve_campaign_variants before scheduling.',
        variants: variants.map((v) => ({
          variant_id: v.id,
          channel: v.channel,
          status: v.status,
          payload: v.payload,
        })),
      };
    },

    async approve_campaign_variants({ campaign_id, variant_ids = [], edits = {} }) {
      const data = await store.getCampaign(campaign_id);
      if (!data) throw new Error(`Campaign not found: ${campaign_id}`);

      const targetIds = variant_ids.length
        ? new Set(variant_ids)
        : new Set(data.variants.map((v) => v.id));

      const approved = [];
      for (const v of data.variants) {
        if (!targetIds.has(v.id)) continue;
        const patch = { status: 'approved' };
        if (edits[v.id]) {
          patch.payload = { ...v.payload, ...edits[v.id] };
        }
        const updated = await store.updateVariant(v.id, patch);
        approved.push({
          variant_id: updated.id,
          channel: updated.channel,
          status: updated.status,
        });
      }

      await store.updateCampaignStatus(campaign_id, 'approved');

      return {
        campaign_id,
        campaign_status: 'approved',
        approved_variants: approved,
        next_step: 'Call schedule_distribution to enqueue simultaneous or staggered UTC+7 posts.',
      };
    },

    async publish_to_website({ link_slug, product, commit_message = '', dry_run = false }) {
      const cleanSlug = slugify(link_slug || product?.title);
      const linkEntry = await store.getAffiliateLink(cleanSlug);
      const siteBase = (env.SITE_BASE_URL || 'https://www.myumminess.com').replace(/\/+$/, '');

      const finalProduct = {
        ...product,
        shopeeHref: product.shopeeHref || `${siteBase}/go/${cleanSlug}?src=web_shop`,
      };

      return publishToWebsite(
        {
          product: finalProduct,
          linkEntry,
          commitMessage: commit_message,
          dryRun: dry_run,
        },
        env
      );
    },

    async schedule_distribution({
      campaign_id,
      pattern = 'staggered_10m',
      start_time_vn = 'now',
      channels = [],
      custom_offsets_minutes = {},
    }) {
      const data = await store.getCampaign(campaign_id);
      if (!data) throw new Error(`Campaign not found: ${campaign_id}`);

      const eligible = data.variants.filter((v) => {
        if (channels.length && !channels.includes(v.channel)) return false;
        return v.status === 'approved';
      });

      if (!eligible.length) {
        throw new Error(
          `No approved variants found for ${campaign_id}. Human-in-the-loop safety requires calling approve_campaign_variants first.`
        );
      }

      const plan = computeSchedulePlan({
        startTimeVn: start_time_vn,
        pattern,
        channels: eligible.map((v) => v.channel),
        customOffsetsMinutes: custom_offsets_minutes,
      });

      const siteBase = (env.SITE_BASE_URL || 'https://www.myumminess.com').replace(/\/+$/, '');
      const dispatchUrl = `${siteBase}/api/jobs/dispatch`;
      const scheduledJobs = [];

      for (const item of plan) {
        const variant = eligible.find((v) => v.channel === item.channel);
        const enqueueRes = await enqueueQStashJob(
          {
            destinationUrl: dispatchUrl,
            payload: { campaign_id, variant_id: variant.id, channel: variant.channel },
            notBeforeUnix: item.not_before_unix,
          },
          env
        );

        await store.updateVariant(variant.id, {
          status: 'scheduled',
          scheduled_for: item.scheduled_for_iso,
          qstash_message_id: enqueueRes.messageId,
        });

        scheduledJobs.push({
          variant_id: variant.id,
          channel: variant.channel,
          offset_minutes: item.offset_minutes,
          scheduled_for_vn: item.scheduled_for_vn,
          qstash_mode: enqueueRes.mode,
          qstash_message_id: enqueueRes.messageId,
        });
      }

      await store.updateCampaignStatus(campaign_id, 'scheduled');

      return {
        campaign_id,
        timezone: 'Asia/Ho_Chi_Minh (UTC+7)',
        pattern,
        dispatch_endpoint: dispatchUrl,
        scheduled_jobs: scheduledJobs,
      };
    },

    async get_campaign_status_and_analytics({ campaign_id = '', days = 7 } = {}) {
      const { campaigns, clicks, logs } = await store.getAnalytics({
        campaignId: campaign_id || undefined,
      });

      const clicksByChannel = {};
      for (const c of clicks) {
        const ch = c.source_channel || 'direct';
        clicksByChannel[ch] = (clicksByChannel[ch] || 0) + 1;
      }

      const shopeeConversions = await fetchShopeeConversionSummary({ days }, env);

      let variants = [];
      if (campaign_id) {
        const full = await store.getCampaign(campaign_id);
        variants = (full?.variants || []).map((v) => ({
          variant_id: v.id,
          channel: v.channel,
          status: v.status,
          scheduled_for: v.scheduled_for,
          published_at: v.published_at,
          external_url: v.external_url,
          error_message: v.error_message,
        }));
      }

      return {
        store_mode: store.mode,
        campaigns_count: campaigns.length,
        campaigns,
        variants,
        first_party_clicks: {
          total: clicks.length,
          by_channel: clicksByChannel,
        },
        shopee_conversions: shopeeConversions,
        recent_publish_logs: logs.slice(0, 20),
      };
    },
  };
}
