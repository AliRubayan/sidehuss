import SwiftData
import SwiftUI

@main
struct DabbirApp: App {
    @State private var store = Store()
    @State private var session = Session()
    @AppStorage(Consent.key) private var consentAt: Double = 0

    var body: some Scene {
        WindowGroup {
            Group {
                // consent first, then sign in, then the app
                if consentAt == 0 { ConsentView() } else if session.signedIn || AppMode.demo { HomeView() } else { SignInView() }
            }
                // Arabic first: right-to-left and Arabic wording even if the phone is set to English.
                .environment(\.layoutDirection, .rightToLeft)
                .environment(\.locale, Locale(identifier: "ar"))
                .tint(Brand.brand)
                .preferredColorScheme(.dark)
                .environment(store)
                .environment(session)
        }
        // Stored on the phone. iCloud sync is switched on once the Apple Developer account exists.
        .modelContainer(for: Entry.self)
    }
}
