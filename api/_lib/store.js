import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEFAULT_LOCAL_STORE = path.join(REPO_ROOT, 'mcp-server/.local-store.json');
const STATIC_LINKS_FILE = path.join(REPO_ROOT, 'content/affiliate-links.json');

export function hasSupabase(env = process.env) {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

async function supabaseFetch(endpoint, { method = 'GET', body, headers = {} } = {}, env = process.env) {
  const base = env.SUPABASE_URL.replace(/\/+$/, '');
  const res = await fetch(`${base}/rest/v1/${endpoint}`, {
    method,
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase ${method} ${endpoint} failed (${res.status}): ${text}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function readLocalStore(storePath = DEFAULT_LOCAL_STORE) {
  try {
    const raw = await fs.readFile(storePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    let seededLinks = {};
    try {
      const rawStatic = await fs.readFile(STATIC_LINKS_FILE, 'utf8');
      seededLinks = JSON.parse(rawStatic);
    } catch {
      seededLinks = {};
    }
    return {
      affiliate_links: seededLinks,
      click_events: [],
      campaigns: {},
      campaign_variants: {},
      publish_logs: [],
    };
  }
}

async function writeLocalStore(data, storePath = DEFAULT_LOCAL_STORE) {
  await fs.mkdir(path.dirname(storePath), { recursive: true });
  await fs.writeFile(storePath, JSON.stringify(data, null, 2), 'utf8');
}

export function createStore(options = {}) {
  const env = options.env || process.env;
  const localStorePath = options.localStorePath || DEFAULT_LOCAL_STORE;
  const useSupabase = options.forceLocal ? false : hasSupabase(env);

  return {
    mode: useSupabase ? 'supabase' : 'local_json',

    async upsertAffiliateLink(link) {
      if (useSupabase) {
        const rows = await supabaseFetch(
          'affiliate_links?on_conflict=slug',
          {
            method: 'POST',
            headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
            body: link,
          },
          env
        );
        return rows?.[0] || link;
      }
      const db = await readLocalStore(localStorePath);
      const now = new Date().toISOString();
      const existing = db.affiliate_links[link.slug] || {};
      const record = {
        ...existing,
        ...link,
        active: link.active ?? true,
        created_at: existing.created_at || now,
        updated_at: now,
      };
      db.affiliate_links[link.slug] = record;
      await writeLocalStore(db, localStorePath);
      return record;
    },

    async getAffiliateLink(slug) {
      if (useSupabase) {
        const rows = await supabaseFetch(
          `affiliate_links?slug=eq.${encodeURIComponent(slug)}&active=eq.true&limit=1`,
          {},
          env
        );
        if (rows?.[0]) return rows[0];
      }
      try {
        const db = await readLocalStore(localStorePath);
        if (db.affiliate_links[slug]?.active !== false && db.affiliate_links[slug]) {
          return db.affiliate_links[slug];
        }
      } catch {
        // ignore
      }
      try {
        const rawStatic = await fs.readFile(STATIC_LINKS_FILE, 'utf8');
        const staticMap = JSON.parse(rawStatic);
        return staticMap[slug] || null;
      } catch {
        return null;
      }
    },

    async logClick(event) {
      if (useSupabase) {
        await supabaseFetch('click_events', { method: 'POST', body: event }, env);
        return;
      }
      const db = await readLocalStore(localStorePath);
      db.click_events.push({ ...event, clicked_at: new Date().toISOString() });
      await writeLocalStore(db, localStorePath);
    },

    async saveCampaign(campaign, variants) {
      if (useSupabase) {
        await supabaseFetch(
          'campaigns?on_conflict=id',
          {
            method: 'POST',
            headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
            body: campaign,
          },
          env
        );
        if (variants?.length) {
          await supabaseFetch(
            'campaign_variants?on_conflict=id',
            {
              method: 'POST',
              headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
              body: variants,
            },
            env
          );
        }
        return { campaign, variants };
      }
      const db = await readLocalStore(localStorePath);
      const now = new Date().toISOString();
      db.campaigns[campaign.id] = {
        ...db.campaigns[campaign.id],
        ...campaign,
        created_at: db.campaigns[campaign.id]?.created_at || now,
        updated_at: now,
      };
      for (const v of variants || []) {
        db.campaign_variants[v.id] = {
          ...db.campaign_variants[v.id],
          ...v,
          created_at: db.campaign_variants[v.id]?.created_at || now,
          updated_at: now,
        };
      }
      await writeLocalStore(db, localStorePath);
      return { campaign: db.campaigns[campaign.id], variants };
    },

    async getCampaign(campaignId) {
      if (useSupabase) {
        const rows = await supabaseFetch(`campaigns?id=eq.${encodeURIComponent(campaignId)}&limit=1`, {}, env);
        if (!rows?.[0]) return null;
        const variants = await supabaseFetch(
          `campaign_variants?campaign_id=eq.${encodeURIComponent(campaignId)}&order=channel.asc`,
          {},
          env
        );
        return { campaign: rows[0], variants: variants || [] };
      }
      const db = await readLocalStore(localStorePath);
      const campaign = db.campaigns[campaignId];
      if (!campaign) return null;
      const variants = Object.values(db.campaign_variants).filter((v) => v.campaign_id === campaignId);
      return { campaign, variants };
    },

    async getVariant(variantId) {
      if (useSupabase) {
        const rows = await supabaseFetch(`campaign_variants?id=eq.${encodeURIComponent(variantId)}&limit=1`, {}, env);
        return rows?.[0] || null;
      }
      const db = await readLocalStore(localStorePath);
      return db.campaign_variants[variantId] || null;
    },

    async updateVariant(variantId, patch) {
      if (useSupabase) {
        const rows = await supabaseFetch(
          `campaign_variants?id=eq.${encodeURIComponent(variantId)}`,
          { method: 'PATCH', body: patch },
          env
        );
        return rows?.[0] || null;
      }
      const db = await readLocalStore(localStorePath);
      if (!db.campaign_variants[variantId]) return null;
      db.campaign_variants[variantId] = {
        ...db.campaign_variants[variantId],
        ...patch,
        updated_at: new Date().toISOString(),
      };
      await writeLocalStore(db, localStorePath);
      return db.campaign_variants[variantId];
    },

    async updateCampaignStatus(campaignId, status) {
      if (useSupabase) {
        await supabaseFetch(
          `campaigns?id=eq.${encodeURIComponent(campaignId)}`,
          { method: 'PATCH', body: { status } },
          env
        );
        return;
      }
      const db = await readLocalStore(localStorePath);
      if (db.campaigns[campaignId]) {
        db.campaigns[campaignId].status = status;
        db.campaigns[campaignId].updated_at = new Date().toISOString();
        await writeLocalStore(db, localStorePath);
      }
    },

    async logPublishEvent(entry) {
      if (useSupabase) {
        await supabaseFetch('publish_logs', { method: 'POST', body: entry }, env);
        return;
      }
      const db = await readLocalStore(localStorePath);
      db.publish_logs.push({ ...entry, created_at: new Date().toISOString() });
      await writeLocalStore(db, localStorePath);
    },

    async getAnalytics({ campaignId, limit = 50 } = {}) {
      if (useSupabase) {
        const campQuery = campaignId
          ? `campaigns?id=eq.${encodeURIComponent(campaignId)}`
          : `campaigns?order=created_at.desc&limit=${limit}`;
        const campaigns = await supabaseFetch(campQuery, {}, env);
        const clickQuery = campaignId
          ? `click_events?campaign_id=eq.${encodeURIComponent(campaignId)}`
          : `click_events?order=clicked_at.desc&limit=500`;
        const clicks = await supabaseFetch(clickQuery, {}, env);
        const logQuery = campaignId
          ? `publish_logs?campaign_id=eq.${encodeURIComponent(campaignId)}&order=created_at.desc&limit=50`
          : `publish_logs?order=created_at.desc&limit=50`;
        const logs = await supabaseFetch(logQuery, {}, env);
        return { campaigns: campaigns || [], clicks: clicks || [], logs: logs || [] };
      }
      const db = await readLocalStore(localStorePath);
      const campaigns = campaignId
        ? [db.campaigns[campaignId]].filter(Boolean)
        : Object.values(db.campaigns).slice(-limit);
      const clicks = campaignId
        ? db.click_events.filter((c) => c.campaign_id === campaignId)
        : db.click_events;
      const logs = campaignId
        ? db.publish_logs.filter((l) => l.campaign_id === campaignId)
        : db.publish_logs.slice(-50);
      return { campaigns, clicks, logs };
    },
  };
}
