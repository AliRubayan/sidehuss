# دبّر (Dabbir), iPhone app

iOS 17+, Arabic and right-to-left. The app's screens are the approved prototype, the same files the artifact shows.

- `Dabbir/Web/` the screens, built from the repo's sources. Do not edit by hand. Rebuild from the repo root:
  ```
  npx esbuild@0.24.0 app/entry.js --bundle --format=iife --global-name=DabbirAPI --outfile=ios/Dabbir/Web/api.js
  python3 app/build.py public/index.html ios/Dabbir/Web
  ```
  Sources: `public/index.html` (the screens), `app/` (Dabbir's layer: design system, plans, consent, polish). CI fails a PR whose `Dabbir/Web` is out of date.
- `Dabbir/Views/WebAppView.swift` shows them full screen and gives the page what only the phone has: the live server for AI calls, on-device dictation, haptics, the Settings page, a screen that stays on in focus mode. Only Apple frameworks (WebKit, SafariServices, Speech).
- What leaves the phone: the text of a note (`note`, `ai/parse`, `ai/food`), shop names (`merchants`), a question to the helper (`ai/chat`) and the weekly coach (`ai/coach`). Voice becomes text on the phone (`requiresOnDeviceRecognition`). Statements and photos stay on the phone.
- This build is still the prototype's test mode: example data after onboarding, and Apple sign-in, purchases and notifications are stand-ins. Real accounts, StoreKit and notifications come before TestFlight.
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

Prayer times, meals and the day's plan are shown on the phone's own clock, so a test phone must be on Saudi time: the walk sets it, and the Appetize link carries `timezone=Asia%2FRiyadh` (with `language=ar&locale=ar_SA`, and the same iOS the walk ran on). The walk's simulator is set to Arabic and the Saudi region too, so the phone's own pickers and date and time fields look as they do on a Saudi phone.
