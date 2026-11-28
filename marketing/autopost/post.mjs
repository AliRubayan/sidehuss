#!/usr/bin/env node
// Dabbir autopost: posts ONLY queue items that ali approved, and only when the approved
// content is byte-for-byte what is in the queue now. Dry-run unless BOTH `--live` is passed
// AND AUTOPOST_LIVE=1 is set. Official APIs only: TikTok Content Posting API,
// Instagram API (Reels), YouTube Data API v3. No dependencies; Node 22+.
//
//   node marketing/autopost/post.mjs                  # dry-run: shows what would post
//   node marketing/autopost/post.mjs approve <id>     # print the approval line for an item (does not approve)
//   AUTOPOST_LIVE=1 node marketing/autopost/post.mjs --live
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const P = {
  queue: join(ROOT, 'queue'),
  approvals: join(ROOT, 'approvals.json'),
  posted: join(ROOT, 'posted.json'),
};
const PLATFORMS = ['tiktok', 'instagram', 'youtube'];
const readJson = (f, d) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : d);

export function loadQueue(dir = P.queue) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(f => f.endsWith('.json')).sort()
    .map(f => ({ ...JSON.parse(readFileSync(join(dir, f), 'utf8')), _file: f }));
}

// The fingerprint covers everything that goes public: the video bytes, caption, title,
// platforms and schedule. Any change after approval means the approval no longer matches.
export function fingerprint(item, root = ROOT) {
  const h = createHash('sha256');
  const media = item.video ? join(root, item.video) : null;
  h.update(media && existsSync(media) ? readFileSync(media) : Buffer.from('NO_MEDIA'));
  h.update('\0' + JSON.stringify({
    id: item.id, caption: item.caption || '', title: item.title || '',
    platforms: [...(item.platforms || [])].sort(), scheduled_at: item.scheduled_at || null,
  }));
  return h.digest('hex');
}

// Returns {ok, reason} for one item on one run.
export function checkItem(item, { approvals, posted, now = new Date(), root = ROOT }) {
  if (!item.id) return { ok: false, reason: 'missing id' };
  const bad = (item.platforms || []).filter(p => !PLATFORMS.includes(p));
  if (!item.platforms?.length || bad.length) return { ok: false, reason: `bad platforms ${bad}` };
  if (!item.video || !existsSync(join(root, item.video))) return { ok: false, reason: 'video file missing' };
  const a = approvals.find(x => x.id === item.id);
  if (!a) return { ok: false, reason: 'not approved' };
  if (a.approved_by !== 'ali') return { ok: false, reason: 'approval not from ali' };
  if (a.sha256 !== fingerprint(item, root)) return { ok: false, reason: 'changed after approval: approve again' };
  if (item.scheduled_at && new Date(item.scheduled_at) > now) return { ok: false, reason: `scheduled ${item.scheduled_at}` };
  const todo = item.platforms.filter(p => !posted.some(x => x.id === item.id && x.platform === p && x.ok));
  if (!todo.length) return { ok: false, reason: 'already posted' };
  return { ok: true, todo };
}

// ---------- platform adapters (official APIs) ----------
const env = k => { const v = process.env[k]; if (!v) throw new Error(`missing secret ${k}`); return v; };
async function j(res) { const t = await res.text(); let b; try { b = JSON.parse(t); } catch { b = t; } if (!res.ok) throw new Error(`${res.status} ${t.slice(0, 300)}`); return b; }
const sleep = ms => new Promise(r => setTimeout(r, ms));

// TikTok. Default mode "inbox": the video lands in TikTok's drafts/inbox and ali taps Post in
// the app (works without TikTok's audit). "direct" needs an audited app; until then TikTok forces
// private (SELF_ONLY) posts.
async function tiktok(item, f = fetch) {
  const tok = await j(await f('https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_key: env('TIKTOK_CLIENT_KEY'), client_secret: env('TIKTOK_CLIENT_SECRET'), grant_type: 'refresh_token', refresh_token: env('TIKTOK_REFRESH_TOKEN') }),
  }));
  const auth = { Authorization: `Bearer ${tok.access_token}`, 'Content-Type': 'application/json; charset=UTF-8' };
  const buf = readFileSync(join(ROOT, item.video));
  const source_info = { source: 'FILE_UPLOAD', video_size: buf.length, chunk_size: buf.length, total_chunk_count: 1 };
  const direct = (process.env.TIKTOK_MODE || 'inbox') === 'direct';
  if (buf.length > 64 * 1024 * 1024) throw new Error('video over 64 MB: compress it');
  const url = direct ? 'https://open.tiktokapis.com/v2/post/publish/video/init/' : 'https://open.tiktokapis.com/v2/post/publish/inbox/video/init/';
  const body = direct
    ? { post_info: { title: item.caption, privacy_level: process.env.TIKTOK_PRIVACY || 'SELF_ONLY', disable_comment: false, disable_duet: false, disable_stitch: false }, source_info }
    : { source_info };
  const init = await j(await f(url, { method: 'POST', headers: auth, body: JSON.stringify(body) }));
  const { publish_id, upload_url } = init.data;
  await j(await f(upload_url, { method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'Content-Range': `bytes 0-${buf.length - 1}/${buf.length}` }, body: buf }));
  return { ref: publish_id, note: direct ? 'direct post' : 'sent to TikTok drafts: tap Post in the app' };
}

// Instagram Reels via the Instagram API with Instagram Login. Meta fetches the video from a
// public URL, so MEDIA_BASE_URL must serve marketing/media/ (e.g. the Pages site).
async function instagram(item, f = fetch) {
  const v = process.env.IG_API_VERSION || 'v23.0', base = `https://graph.instagram.com/${v}`;
  const token = env('IG_ACCESS_TOKEN'), user = env('IG_USER_ID');
  const video_url = `${env('MEDIA_BASE_URL').replace(/\/$/, '')}/${item.video.replace(/^media\//, '')}`;
  const c = await j(await f(`${base}/${user}/media`, { method: 'POST', body: new URLSearchParams({ media_type: 'REELS', video_url, caption: item.caption, share_to_feed: 'true', access_token: token }) }));
  for (let i = 0; i < 40; i++) {
    const s = await j(await f(`${base}/${c.id}?fields=status_code&access_token=${encodeURIComponent(token)}`));
    if (s.status_code === 'FINISHED') break;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error(`instagram container ${s.status_code}`);
    if (i === 39) throw new Error('instagram container not ready after 10 minutes');
    await sleep(15000);
  }
  const p = await j(await f(`${base}/${user}/media_publish`, { method: 'POST', body: new URLSearchParams({ creation_id: c.id, access_token: token }) }));
  return { ref: p.id };
}

// YouTube Shorts: vertical video under 3 minutes. Until the Google project passes YouTube's
// audit, uploads from it stay private, so ali flips them to public in YouTube Studio.
async function youtube(item, f = fetch) {
  const tok = await j(await f('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ client_id: env('YT_CLIENT_ID'), client_secret: env('YT_CLIENT_SECRET'), refresh_token: env('YT_REFRESH_TOKEN'), grant_type: 'refresh_token' }) }));
  const buf = readFileSync(join(ROOT, item.video));
  const meta = { snippet: { title: (item.title || item.caption).slice(0, 100), description: item.caption, categoryId: '26', defaultLanguage: 'ar' }, status: { privacyStatus: process.env.YT_PRIVACY || 'public', selfDeclaredMadeForKids: false } };
  const start = await f('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST', headers: { Authorization: `Bearer ${tok.access_token}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'video/mp4', 'X-Upload-Content-Length': String(buf.length) }, body: JSON.stringify(meta),
  });
  if (!start.ok) await j(start);
  const up = await j(await f(start.headers.get('location'), { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: buf }));
  return { ref: up.id };
}
export const ADAPTERS = { tiktok, instagram, youtube };

// ---------- main ----------
export async function run({ live = false, now = new Date(), log = console.log, adapters = ADAPTERS } = {}) {
  const approvals = readJson(P.approvals, []), posted = readJson(P.posted, []);
  const items = loadQueue();
  log(`${live ? 'LIVE' : 'DRY-RUN'} · ${items.length} in queue · ${approvals.length} approved`);
  for (const item of items) {
    const c = checkItem(item, { approvals, posted, now });
    if (!c.ok) { log(`  skip ${item.id || item._file}: ${c.reason}`); continue; }
    for (const p of c.todo) {
      if (!live) { log(`  would post ${item.id} → ${p}`); continue; }
      try {
        const r = await adapters[p](item);
        posted.push({ id: item.id, platform: p, ok: true, at: new Date().toISOString(), ...r });
        log(`  posted ${item.id} → ${p} (${r.ref})${r.note ? ' · ' + r.note : ''}`);
      } catch (e) {
        posted.push({ id: item.id, platform: p, ok: false, at: new Date().toISOString(), error: String(e.message).slice(0, 300) });
        log(`  FAILED ${item.id} → ${p}: ${e.message}`);
      }
      writeFileSync(P.posted, JSON.stringify(posted, null, 2) + '\n');
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, id] = process.argv.slice(2);
  if (cmd === 'approve') {
    const item = loadQueue().find(x => x.id === id);
    if (!item) { console.error(`no queue item ${id}`); process.exit(1); }
    console.log(JSON.stringify({ id, approved_by: 'ali', approved_at: new Date().toISOString(), sha256: fingerprint(item) }));
    console.log('Add this line to marketing/approvals.json only after ali says "approved" for this exact video and caption.');
  } else {
    const live = process.argv.includes('--live') && process.env.AUTOPOST_LIVE === '1';
    if (process.argv.includes('--live') && !live) console.log('--live ignored: AUTOPOST_LIVE=1 is not set');
    run({ live }).catch(e => { console.error(e); process.exit(1); });
  }
}
