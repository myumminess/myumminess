import crypto from 'node:crypto';

export const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export const SCHEDULE_PRESETS = {
  simultaneous: { website: 0, facebook: 0, threads: 0, instagram: 0 },
  staggered_10m: { website: 0, facebook: 10, threads: 20, instagram: 30 },
  staggered_2h: { website: 0, facebook: 10, threads: 120, instagram: 240 },
  staggered_1d: { website: 0, facebook: 10, threads: 1440, instagram: 1450 },
};

/**
 * Parses an ISO string or "YYYY-MM-DD HH:mm" interpreted in Asia/Ho_Chi_Minh (UTC+7).
 */
export function parseVietnamTime(input) {
  if (!input || input === 'now') {
    return new Date();
  }
  const str = String(input).trim();
  // Already has timezone info (Z or +HH:MM / -HH:MM)
  if (/(Z|[+-]\d{2}:\d{2})$/i.test(str)) {
    const d = new Date(str);
    if (Number.isNaN(d.getTime())) throw new Error(`Invalid timestamp: ${input}`);
    return d;
  }
  // Treat naive "YYYY-MM-DD HH:mm" or "YYYY-MM-DDTHH:mm" as Asia/Ho_Chi_Minh (+07:00)
  const normalized = str.replace(' ', 'T');
  const withSeconds = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(normalized) ? `${normalized}:00` : normalized;
  const d = new Date(`${withSeconds}+07:00`);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid Vietnam time: ${input}`);
  return d;
}

export function formatVietnamTime(date) {
  const vn = new Date(date.getTime() + VN_OFFSET_MS);
  const pad = (n) => String(n).padStart(2, '0');
  return `${vn.getUTCFullYear()}-${pad(vn.getUTCMonth() + 1)}-${pad(vn.getUTCDate())} ${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())}:${pad(vn.getUTCSeconds())} +07:00`;
}

export function computeSchedulePlan({
  startTimeVn = 'now',
  pattern = 'staggered_10m',
  channels = ['website', 'facebook', 'threads', 'instagram'],
  customOffsetsMinutes = {},
}) {
  const start = parseVietnamTime(startTimeVn);
  const preset = SCHEDULE_PRESETS[pattern] || SCHEDULE_PRESETS.staggered_10m;

  return channels.map((channel, index) => {
    const offsetMin =
      pattern === 'custom'
        ? Number(customOffsetsMinutes[channel] ?? 0)
        : Number(customOffsetsMinutes[channel] ?? preset[channel] ?? index * 10);
    const runAt = new Date(start.getTime() + offsetMin * 60 * 1000);
    return {
      channel,
      offset_minutes: offsetMin,
      scheduled_for_iso: runAt.toISOString(),
      scheduled_for_vn: formatVietnamTime(runAt),
      not_before_unix: Math.floor(runAt.getTime() / 1000),
    };
  });
}

export async function enqueueQStashJob({ destinationUrl, payload, notBeforeUnix, retries = 3 }, env = process.env) {
  if (!env.QSTASH_TOKEN) {
    return {
      mode: 'local_scheduled_dry_run',
      messageId: `local_${crypto.randomBytes(6).toString('hex')}`,
      note: 'QSTASH_TOKEN not set; saved schedule in store without calling Upstash QStash.',
    };
  }

  const base = (env.QSTASH_URL || 'https://qstash.upstash.io').replace(/\/+$/, '');
  const headers = {
    Authorization: `Bearer ${env.QSTASH_TOKEN}`,
    'Content-Type': 'application/json',
    'Upstash-Retries': String(retries),
  };

  if (notBeforeUnix && notBeforeUnix > Math.floor(Date.now() / 1000) + 5) {
    headers['Upstash-Not-Before'] = String(notBeforeUnix);
  }
  if (env.DISPATCH_SECRET) {
    headers['Upstash-Forward-x-dispatch-secret'] = env.DISPATCH_SECRET;
  }

  const res = await fetch(`${base}/v2/publish/${destinationUrl}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(`Upstash QStash enqueue failed (${res.status}): ${JSON.stringify(json)}`);
  }

  return {
    mode: 'upstash_qstash',
    messageId: json.messageId,
  };
}
