# دبّر (Dabbir), iPhone app

SwiftUI, iOS 17+, Arabic and right-to-left first. Replaces the web app in `public/` (kept as reference).

- `DabbirCore/` pure Swift: note items from the server, prices, Umm al-Qura prayer times. `swift test` runs on any Mac.
- `Dabbir/` the app: one screen with prayer times, the talk button and today's cards.
- Voice: speech-to-text runs on the iPhone (`requiresOnDeviceRecognition`). Only the text goes to `POST /api/note`.
- Data: SwiftData on the phone. iCloud sync is turned on once the Apple Developer account exists.

Build: `brew install xcodegen && cd ios && xcodegen && open Dabbir.xcodeproj`. CI (`.github/workflows/ios.yml`) builds every PR on a Mac runner.
