# روتين (Routine) — read this first

## What it is
The simplest single app for a Saudi university student or employee to organize **prayer, gym, study/tasks, food and money** in one place. Arabic only, right-to-left.

## The rule that beats every other rule
**Simple.** Onboarding, screens and every action take **2–3 taps at most**. When two options compete, the simpler one wins. Don't add settings, screens or steps without a strong reason.

## Owner's working style
- Ali wants short answers. Ask only what is truly needed, then build.
- Keep the app's existing colors (see `:root` in `public/index.html`: tint `#5856D6`, etc.).
- Test before every deploy (see Testing).
- Never paste or commit keys. Keys live only in GitHub secrets.

## Where things live
- **Code:** this repo (`AliRubayan/sidehuss`) is the main copy. The app was started in `AliRubayan/testingMynewproject`; history is identical.
- **Live app:** https://routine-87v.pages.dev — **open** (reopened 29 Nov 2026 with ali's OK). To close: set `CLOSED = "1"` in `wrangler.toml` and `crons = []` in `cron-worker/wrangler.toml`, push. (version in `APP_VER`, `public/index.html`, and `VER` in `functions/api/[[path]].js`; currently 0.12.3).
- **Deploy:** a push to `main` runs `.github/workflows/deploy.yml`. It deploys only from `testingMynewproject`, until this repo has the same secrets in a GitHub environment named `CLOUDFLARE_API_TOKEN` **and** the repo variable `DEPLOY_FROM_HERE=true`. Until then, push every commit to both repos.
- **Secrets (names only):** `CLOUDFLARE_API_TOKEN` (needs Pages, Workers, KV and D1 Edit), `CLOUDFLARE_ACCOUNT_ID`, `DEEPSEEK_API_KEY`, `ADMIN_KEY`, optional `MAIL_DOMAIN`, optional `AI_KEY` (a GroqCloud key: once set, the server uses Groq's `openai/gpt-oss-120b` instead of DeepSeek). The daily counters are kept under a hash keyed with `ADMIN_KEY` (or an optional `RATE_KEY`), never under a caller's address. Public IDs are fine in `wrangler.toml` (`GOOGLE_CLIENT_ID` is set; `APPLE_SERVICES_ID` is still empty).
- **Dabbir (the iPhone app) and this server:** the app names the AI provider its person agreed to (`ai: "groq"`) with every text for the AI, and the server passes the text to that provider or to no one (503 `ai_vendor`). Groq and DeepSeek are known by their address; for any other address set the variable `AI_VENDOR`. A deleted account leaves one thing: the count of free notes under a hash, for 12 months (`lib/plan.js`; the scheduled worker clears it daily). Dabbir's pages for the web, the three addresses the App Store form asks for, are `public/dabbir/privacy.html`, `terms.html` and `support.html`, each built from `data/dabbir-<name>.md` by `scripts/build-dabbir-page.py`; it stops if a blank is left unfilled, except the ones it lists as waiting (the commercial registration number and the contact address). Deleting an account made in the iPhone app also tells Apple to forget the sign-in (`lib/applerevoke.js`), once the three optional secrets `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_SIWA_KEY` (the Sign in with Apple key of the Apple developer account) are set; the server keeps nothing of Apple's.

## Tech stack
| Part | What it uses |
|---|---|
| App | One file, `public/index.html`: plain HTML/CSS/JS, no framework, no build. Installable web app (`manifest.webmanifest`, `sw.js`), works offline. Data kept on the phone (localStorage key `routine.v1`) and synced. |
| Hosting | Cloudflare Pages |
| API | Cloudflare Pages Functions: `functions/api/[[path]].js`, auth in `lib/auth.js` |
| Database | Cloudflare D1 `routine-me` (Eastern Europe, the closest region; Cloudflare has no Saudi region). Tables in `migrations/`. |
| Small shared data | Cloudflare KV (challenges, group focus, presence, push keys) |
| Notifications | Web Push (VAPID). `cron-worker/` runs every minute, sends due jobs from the `push_jobs` table. |
| Login | Google and Apple (OpenID Connect, `form_post`), own sessions (hashed tokens, 180 days) |
| Sync | Whole document, gzipped, with revision numbers. Conflicts merge on the phone (`mergeDoc`). Daily snapshots kept 7 days. |
| AI | DeepSeek (OpenAI-compatible API): food from Arabic text/photos, Arabic task/exam parsing, timetable and bank-statement reading, weekly training coach. Food answers cached 30 days in D1 `ai_cache`. |
| Prayer times | Umm al-Qura method, calculated on the phone |
| Food data | `data/foods-sa.json` → `lib/foods.js` via `scripts/build-foods.py` |
| Email (optional) | `email-worker/` reads forwarded Blackboard emails into tasks |
| CI/CD | GitHub Actions + Wrangler |

## Food data (505 foods, 38 Arabic portion words)
- 130 Saudi dishes from the **SFDA Saudi Food Composition Tables 2026** (lab-analysed). Import: `scripts/build-sfct.py` (instructions inside), names in `scripts/sfct-map.py`.
- 311 from USDA (215 from SR28 with official household portions: `scripts/build-usda.py`, `scripts/usda-list.py`).
- 14 Almarai labels, 4 from the Basaqr 2025 study, 39 still estimated (marked `est`; shown to users as «تقدير»).
- Restaurant/café items are still estimates. Restaurant menus are planned for the next version.
- The AI must pick from server-sent candidates and only estimate when nothing fits (grounded, temperature 0).
- After changing food data, bump `VER` so cached AI answers are invalidated.

## Free-plan limits already handled
- Push: max 40 per cron run (free plan allows 50 subrequests), D1 work batched, study reminders spread over 5 minutes.
- KV free tier = 1,000 writes/day: challenge reports write only on real changes.
- D1 free = 500 MB per database: snapshots kept 7 days.
- Recommendation: Cloudflare Workers Paid ($5/month) before ~300 daily active users.

## Legal notes (not legal advice; confirm with a lawyer)
- Money section: CMA licensing is for investment advice, which the app does not give. SAMA licenses account-information (open banking) services since March 2026; users uploading their own statements is a gray area.
- PDPL: bank, card and other personal data sent abroad (DeepSeek, and the database in Europe) falls under cross-border transfer rules.
- Decision: keep the money section **if** the AI moves to Saudi-hosted infrastructure (e.g. OpenAI gpt-oss models on Groq in HUMAIN data centers; ALLaM's developer API was "coming soon" as of late 2026). Otherwise reconsider it.

## Agreed plan (in order)
1. **Saudi data residency:** move the AI to a Saudi-hosted model, and the database to a Saudi-hosted cloud. Moving only the AI is not enough.
2. **App Store + Google Play:** wrap the same code with Capacitor. Today iPhone users must "Add to Home Screen" in Safari before notifications work, which breaks the 2–3 taps rule.
3. **Split `public/index.html`** (~3,000 lines) into separate ES-module files. No framework, no build step.
4. Smaller: move KV features into D1; consider cutting the Blackboard email feature.

## Pending on Ali
Apple Services ID (Apple login), restaurant menus (next version), real-iPhone testing, custom domain, Cloudflare paid plan, DeepSeek balance, support email and owner name for `public/privacy.html`.

## Testing
```
node dev/server.mjs          # local app + API on :8788 with in-memory D1/KV, fake Google login and fake DeepSeek
node dev/tests/t12.cjs        # end-to-end (screenshots in dev/out/)
node dev/tests/t13.cjs        # login, two-phone sync, logout, delete account
node dev/tests/crawl3.cjs     # clicks every button, reports JS errors (crawl3d.cjs = demo mode)
node dev/tests/t10.cjs        # training/parsing; tob.cjs onboarding screenshots
node dev/tests/tcron.mjs     # push signature; tcron2.mjs batched sending against D1
node dev/tests/tnote.mjs     # Dabbir notes and plans (needs dev/server.mjs); tvendor, tkept, trevoke, trate, troute, tappstore, tportion, tpages, tsw need no server
```
Needs Node 22+ and Playwright (`npm i -g playwright`, then run with `NODE_PATH=$(npm root -g)`). `?demo=1` opens the app with demo data.

## Marketing
`dev/ad/`: 33-second vertical English ad (`Routine-ad.mp4`). Re-make it: run `dev/server.mjs`, then `node dev/ad/shoot.cjs` (screenshots), `node dev/ad/render.cjs` (scenes), `python3 dev/ad/music.py`, then join `dev/ad/scenes/s0..s7.mp4` with ffmpeg concat and add `music.wav`.
