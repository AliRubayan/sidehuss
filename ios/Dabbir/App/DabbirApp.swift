import SwiftUI

@main
struct DabbirApp: App {
    init() { PhoneFormat.pin() }

    var body: some Scene {
        WindowGroup {
            // The approved screens are the app: consent, sign-in, the tabs and the plans are all drawn by them
            // (WebAppView). Arabic and right-to-left come from the screens themselves.
            WebAppView()
                .ignoresSafeArea()
                .background(Color(uiColor: WebBridge.background).ignoresSafeArea())
                .preferredColorScheme(.dark)
        }
    }
}

/// The screens say dates in Gregorian months and count in 1 2 3, on every phone. An iPhone set to Arabic and Saudi
/// Arabia opens its own date and time pickers in the Hijri calendar with ٤:٠٠ digits; inside Dabbir the phone's
/// pickers follow the screens instead. The person's language and region stay as they set them: only the calendar
/// and the digits are fixed, and only for this app.
enum PhoneFormat {
    private static let key = "AppleLocale"

    /// Called before anything is drawn. The app's own copy of the setting is read ahead of the phone-wide one, and
    /// it is worked out again from the phone-wide one at every launch, so a change in Settings is still followed.
    static func pin() {
        let defaults = UserDefaults.standard
        let phone = defaults.persistentDomain(forName: UserDefaults.globalDomain)?[key] as? String
        guard let phone, !phone.isEmpty else { return } // the phone did not say: leave everything as it is
        var parts = Locale.Components(identifier: phone)
        parts.calendar = .gregorian
        parts.numberingSystem = Locale.NumberingSystem("latn")
        let wanted = Locale(components: parts).identifier
        let mine = Bundle.main.bundleIdentifier.flatMap { defaults.persistentDomain(forName: $0)?[key] as? String }
        if mine != wanted { defaults.set(wanted, forKey: key) }
    }
}
