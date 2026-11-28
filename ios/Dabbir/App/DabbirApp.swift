import SwiftData
import SwiftUI

@main
struct DabbirApp: App {
    @State private var store = Store()
    @State private var session = Session()

    var body: some Scene {
        WindowGroup {
            Group {
                if session.signedIn { HomeView() } else { SignInView() }
            }
                // Arabic first: right-to-left and Arabic wording even if the phone is set to English.
                .environment(\.layoutDirection, .rightToLeft)
                .environment(\.locale, Locale(identifier: "ar"))
                .tint(Brand.saffron)
                .environment(store)
                .environment(session)
        }
        // Stored on the phone. iCloud sync is switched on once the Apple Developer account exists.
        .modelContainer(for: Entry.self)
    }
}
