# Dabbir marketing

- `playbook.html`: visual launch playbook (road to 10,000, competitor lessons, format, weekly rhythm, profiles, voice, 10 Najdi scripts, decisions).
- `brand/`: avatars (night = main, sand, Ramadan) as SVG + 1024px PNG.
- `autopost/`: approval-gated poster for TikTok, Instagram Reels, YouTube Shorts (official APIs).

## Autopost rules
1. A post is a file in `queue/<id>.json`: `{ "id", "video": "media/<file>.mp4", "caption", "title", "platforms": ["tiktok","instagram","youtube"], "scheduled_at" }`.
2. ali sees the exact video and caption and says "approved". Only then: `node marketing/autopost/post.mjs approve <id>` prints a line with a SHA-256 of the video + caption + platforms + time; add it to `approvals.json`.
3. Any change after approval (video, caption, platforms, time) breaks the hash and the item is skipped.
4. Dry-run by default. Real posting needs **both** `--live` **and** `AUTOPOST_LIVE=1` (in CI: repo variable `AUTOPOST_LIVE=true`).
5. `posted.json` logs each post so nothing posts twice; failures are retried next run.

Tests: `node marketing/autopost/test.mjs`.

## Platform notes
- TikTok: default sends the video to TikTok drafts (ali taps Post). Direct posting needs TikTok's app audit; until then TikTok forces private posts.
- Instagram: Business/Creator account; Meta pulls the video from `MEDIA_BASE_URL`.
- YouTube: uploads stay private until the Google project passes YouTube's audit.

## Secrets (GitHub environment `autopost`, names only)
`TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`, `TIKTOK_REFRESH_TOKEN`, `IG_ACCESS_TOKEN`, `IG_USER_ID`, `MEDIA_BASE_URL`, `YT_CLIENT_ID`, `YT_CLIENT_SECRET`, `YT_REFRESH_TOKEN`.
