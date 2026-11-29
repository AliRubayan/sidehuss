# دبّر (Dabbir), iPhone app

iOS 17+, Arabic and right-to-left. The app's screens are the approved prototype, the same files the artifact shows.

- `Dabbir/Web/` the screens, built from the repo's sources. Do not edit by hand. Rebuild from the repo root:
  ```
  npx esbuild@0.24.0 app/entry.js --bundle --format=iife --global-name=DabbirAPI --outfile=ios/Dabbir/Web/api.js
  python3 app/build.py public/index.html ios/Dabbir/Web
  ```
  Sources: `public/index.html` (the screens), `app/` (Dabbir's layer: design system, plans, consent, polish). CI fails a PR whose `Dabbir/Web` is out of date.
- `Dabbir/Views/WebAppView.swift` shows them full screen and gives the page what only the phone has: the live server for AI calls, on-device dictation, haptics, the Settings page, a screen that stays on in focus mode. Only Apple frameworks (WebKit, SafariServices, Speech).
- `Dabbir/App/DabbirApp.swift` also keeps the phone's own date and time pickers in step with the screens (Gregorian months, 1 2 3), whatever calendar the phone is set to; the words inside those fields are the app's own (`app/polish.js`, section 5). An iPhone set to Arabic and Saudi Arabia would otherwise show Hijri dates and ٤:٠٠ digits in them. What the pickers go by on a given phone is in the walk's log (`PhoneFormat.report`, test builds).
- The phone's own parts take the app's saffron instead of blue: the cursor (`app/ds/polish.css`), a selection's handles (`WebAppView.swift`), and "تم" above the keyboard and the day picked in a calendar (`AccentColor` in the assets, named in `project.yml`).
- What leaves the phone: the text of a note (`note`, `ai/parse`, `ai/food`), shop names (`merchants`), a question to the helper (`ai/chat`) and the weekly coach (`ai/coach`). Voice becomes text on the phone (`requiresOnDeviceRecognition`). Statements and photos stay on the phone.
- This build is still the prototype's test mode: example data after onboarding, and Apple sign-in, purchases and notifications are stand-ins. Real accounts, StoreKit and notifications come before TestFlight. The screens already have the other mode: with `window.__REAL` set before the page loads, a new person gets their own empty data (kept under `dabbir.v1`) instead of the example data. Nothing sets it in the app yet; `dev/ui/lib.cjs` opens the screens that way with `real: true`.
- `DabbirCore/` pure Swift (note items, prices, Umm al-Qura prayer times, plans, reminders). `swift test` runs on any Mac.
- The SwiftUI screens under `Dabbir/` (HomeView and friends) are no longer shown; they go once the parts worth keeping (sign-in, StoreKit, reminders) are wired to the new screens.

Build: `brew install xcodegen && cd ios && xcodegen && open Dabbir.xcodeproj`.

Checks (from the repo root, with `node dev/server.mjs` running and `NODE_PATH=$(npm root -g)`):
```
node dev/ui/ref.cjs out      # every screen as an iPhone 15 shows it (PHONE=se|mini|14|15|16pro|max, ARTIFACT=1)
node dev/ui/audit.cjs        # measures every screen: tap areas, contrast, clipping, labels
node dev/ui/states.cjs out   # waiting, no network, notes used up, mic, long name, small phone, reduced motion, six phone sizes
node dev/ui/crawl.cjs        # presses every button, reports page errors
node dev/ui/walk.cjs out     # the simulator's own walk, in local Chromium, to compare screen by screen
```
CI: `.github/workflows/ios.yml` builds every PR on a Mac. `.github/workflows/preview.yml` builds the test mode, walks all the screens in a simulator (`dev/ui/sim.cjs`, screenshots kept with the run) and only then uploads to Appetize. The walk's log also says what the live server answered and every message the app showed.

The walk presses buttons from inside the page, and a page cannot open the keyboard: only a touch does. So the same run then touches the fields as a finger would (`DabbirUITests/KeyboardShots.swift`: a note, the helper, an event's title and time wheels, an exam's date, a weight, the exercise search, the name in onboarding) and photographs each screen with the keyboard or the phone's picker open. The weight is typed on the number pad's own keys, which on an Arabic keyboard type ٦٢٫٥: a number field reads those, and a tap on it picks the whole number so typing replaces it (`app/polish.js`, section 4). The page keeps a diary of what the keyboard did to it (`dev/ui/simcheck.py keyboard`): how far the phone slid the page up, whether the strip behind the clock came back down by the same, and whether the tab bar was put away while the keyboard was up (`app/polish.js`, section 6: pinned to the bottom of the page, it would otherwise ride up and sit on top of the keyboard). The same test presses what only a touch may ask the phone for: the backup button (the phone's share sheet, with a file named `dabbir-backup-<date>.json`; "last copy: today" is written only when the sheet says the copy was handed over) and a copy button (the clipboard). These photos are for a person to look at; they do not decide the upload.

Prayer times, meals and the day's plan are shown on the phone's own clock, so a test phone must be on Saudi time: the walk sets it, and the Appetize link carries `timezone=Asia%2FRiyadh` (with `language=ar`, and the same iOS the walk ran on). The walk's simulator is set to Arabic, the Saudi region and an Arabic keyboard, and the app is opened with no language of its own, so it sees what it would see on a Saudi phone.
