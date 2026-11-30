-- Myumminess Shopee Affiliate VN & Multi-Channel Distribution Schema
-- Target: Supabase (PostgreSQL 15+)

create extension if not exists pgcrypto;

-- 1. Branded Affiliate Link Hub (myumminess.com/go/<slug>)
create table if not exists public.affiliate_links (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  product_id integer,
  product_name text not null,
  source_url text,
  shopee_short_url text not null,
  channel_urls jsonb not null default '{}'::jsonb,
  sub_id_prefix text not null default 'myum',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_affiliate_links_slug on public.affiliate_links (slug);

-- 2. First-Party Click Attribution Events
create table if not exists public.click_events (
  id bigint generated always as identity primary key,
  link_id uuid references public.affiliate_links(id) on delete set null,
  slug text not null,
  source_channel text not null default 'direct', -- web_shop | fb_cmt | ig_story | ig_bio | ig_dm | threads | direct
  campaign_id text,
  referrer text,
  user_agent text,
  country text,
  clicked_at timestamptz not null default now()
);

create index if not exists idx_click_events_slug_time on public.click_events (slug, clicked_at desc);
create index if not exists idx_click_events_channel on public.click_events (source_channel, clicked_at desc);
create index if not exists idx_click_events_campaign on public.click_events (campaign_id);

-- 3. Campaigns
create table if not exists public.campaigns (
  id text primary key, -- e.g. cmp_20261130_vietnipa
  slug text not null,
  product_id integer,
  link_slug text references public.affiliate_links(slug) on delete set null,
  title text not null,
  brief text not null,
  angle text not null default 'review', -- review | recipe | deal | routine
  tone_profile text not null default 'warm_vn_foodie',
  status text not null default 'draft' check (status in ('draft', 'approved', 'scheduled', 'published', 'partial', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Medium-Oriented Channel Variants (Human-in-the-Loop Gate)
create table if not exists public.campaign_variants (
  id text primary key, -- e.g. var_cmp_..._facebook
  campaign_id text not null references public.campaigns(id) on delete cascade,
  channel text not null check (channel in ('website', 'facebook', 'instagram', 'threads', 'tiktok_affiliate')),
  status text not null default 'draft' check (status in ('draft', 'approved', 'scheduled', 'published', 'failed')),
  payload jsonb not null default '{}'::jsonb,
  scheduled_for timestamptz,
  published_at timestamptz,
  external_post_id text,
  external_url text,
  qstash_message_id text,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, channel)
);

create index if not exists idx_campaign_variants_status on public.campaign_variants (status, scheduled_for);

-- 5. Publish & Retry Audit Log
create table if not exists public.publish_logs (
  id bigint generated always as identity primary key,
  campaign_id text not null references public.campaigns(id) on delete cascade,
  variant_id text not null references public.campaign_variants(id) on delete cascade,
  channel text not null,
  action text not null, -- dispatch_start | published | comment_posted | failed | retry
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_publish_logs_campaign on public.publish_logs (campaign_id, created_at desc);

-- Auto-update updated_at trigger
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_affiliate_links_updated on public.affiliate_links;
create trigger trg_affiliate_links_updated before update on public.affiliate_links
for each row execute function public.set_updated_at();

drop trigger if exists trg_campaigns_updated on public.campaigns;
create trigger trg_campaigns_updated before update on public.campaigns
for each row execute function public.set_updated_at();

drop trigger if exists trg_campaign_variants_updated on public.campaign_variants;
create trigger trg_campaign_variants_updated before update on public.campaign_variants
for each row execute function public.set_updated_at();

-- Row Level Security (service role bypasses RLS; public anon has no write access)
alter table public.affiliate_links enable row level security;
alter table public.click_events enable row level security;
alter table public.campaigns enable row level security;
alter table public.campaign_variants enable row level security;
alter table public.publish_logs enable row level security;
