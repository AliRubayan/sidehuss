# Dabbir marketing

## The machine
1. **Script**: Claude writes `scripts/<id>.json` (hook, Najdi voiceover, caption, b-roll prompts).
2. **Gate 1, script**: every day Claude sends ali 2 ideas + scripts (hook, voiceover, Higgsfield prompts, caption). ali edits, approves or refuses. Only approved scripts (hash in `script-approvals.json`, `make.mjs approve-script <id>`) can use paid voice or Higgsfield.
3. **Render**: `studio/make.mjs` (or the `studio` workflow): ElevenLabs voice → Higgsfield b-roll (pay per use, cached) + real app screen recordings → ffmpeg vertical video with Arabic captions and the saffron end card → draft in `queue/`.
4. **Gate 2, video**: ali watches the draft in the project thread and says approved / not approved.
5. **Lock**: the approval line (hash of the exact video + caption) goes into `approvals.json`.
6. **Post**: the hourly `autopost` workflow posts only locked, due items. Dry-run until `AUTOPOST_LIVE=true`.

Without keys, `make.mjs` renders a silent preview so layout can be checked for free.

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
Studio: `ELEVENLABS_API_KEY`, `HF_API_KEY_ID`, `HF_API_KEY_SECRET`; variables `ELEVENLABS_VOICE_ID`, `HIGGSFIELD_MODEL`, `HIGGSFIELD_EXTRA`.
Posting: `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`, `TIKTOK_REFRESH_TOKEN`, `IG_ACCESS_TOKEN`, `IG_USER_ID`, `MEDIA_BASE_URL`, `YT_CLIENT_ID`, `YT_CLIENT_SECRET`, `YT_REFRESH_TOKEN`.
