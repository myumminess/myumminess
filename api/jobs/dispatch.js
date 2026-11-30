import { createStore } from '../_lib/store.js';
import {
  publishToFacebook,
  publishToInstagram,
  publishToThreads,
  publishToWebsite,
} from '../_lib/publishers.js';

/**
 * Scheduled Distribution Dispatcher (called by Upstash QStash at UTC+7 scheduled time)
 * Route: POST /api/jobs/dispatch
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const expectedSecret = process.env.DISPATCH_SECRET;
  const providedSecret = req.headers?.['x-dispatch-secret'];
  if (expectedSecret && providedSecret !== expectedSecret) {
    res.status(401).json({ error: 'Unauthorized dispatch request' });
    return;
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
  const { campaign_id, variant_id } = body;

  if (!campaign_id || !variant_id) {
    res.status(400).json({ error: 'Missing campaign_id or variant_id' });
    return;
  }

  const store = createStore();
  const variant = await store.getVariant(variant_id);

  if (!variant) {
    res.status(404).json({ error: `Variant not found: ${variant_id}` });
    return;
  }

  // Enforce Human-in-the-Loop Gate: never publish draft or already-published variants
  if (variant.status !== 'scheduled') {
    res.status(200).json({
      skipped: true,
      reason: `Variant status is '${variant.status}' (expected 'scheduled').`,
      variant_id,
    });
    return;
  }

  await store.logPublishEvent({
    campaign_id,
    variant_id,
    channel: variant.channel,
    action: 'dispatch_start',
    details: { scheduled_for: variant.scheduled_for },
  });

  try {
    let result;
    if (variant.channel === 'facebook') {
      result = await publishToFacebook(variant.payload);
    } else if (variant.channel === 'threads') {
      result = await publishToThreads(variant.payload);
    } else if (variant.channel === 'instagram') {
      result = await publishToInstagram(variant.payload);
    } else if (variant.channel === 'website') {
      result = await publishToWebsite(variant.payload);
    } else {
      throw new Error(`Unsupported channel: ${variant.channel}`);
    }

    await store.updateVariant(variant_id, {
      status: 'published',
      published_at: new Date().toISOString(),
      external_post_id: result.external_post_id || null,
      external_url: result.external_url || null,
      error_message: null,
    });

    await store.logPublishEvent({
      campaign_id,
      variant_id,
      channel: variant.channel,
      action: 'published',
      details: result,
    });

    // Update parent campaign aggregate status
    const full = await store.getCampaign(campaign_id);
    if (full?.variants?.length) {
      const allPublished = full.variants.every((v) => v.status === 'published');
      const anyFailed = full.variants.some((v) => v.status === 'failed');
      await store.updateCampaignStatus(
        campaign_id,
        allPublished ? 'published' : anyFailed ? 'partial' : 'scheduled'
      );
    }

    res.status(200).json({ ok: true, variant_id, channel: variant.channel, result });
  } catch (err) {
    await store.updateVariant(variant_id, {
      status: 'failed',
      error_message: err.message,
    });
    await store.logPublishEvent({
      campaign_id,
      variant_id,
      channel: variant.channel,
      action: 'failed',
      details: { error: err.message },
    });
    res.status(500).json({ ok: false, variant_id, channel: variant.channel, error: err.message });
  }
}
