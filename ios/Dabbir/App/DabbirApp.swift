import SwiftUI
import UIKit

@main
struct DabbirApp: App {
    init() {
        PhoneFormat.pin()
        PageReminders.shared.start() // before the app is up, so a reminder touched to open it is heard
        PhoneAccount.shared.start()
        PhoneStore.shared.start()
    }

    var body: some Scene {
        WindowGroup {
            #if DEBUG
            // a test build asked to show its widgets' drawings for a photograph (-dabbirWidgetGallery YES)
            if WidgetGallery.asked { WidgetGallery() } else { screens }
            #else
            screens
            #endif
        }
    }

    // The approved screens are the app: consent, sign-in, the tabs and the plans are all drawn by them
    // (WebAppView). Arabic and right-to-left come from the screens themselves.
    private var screens: some View {
        WebAppView()
            .ignoresSafeArea()
            .background(Color(uiColor: WebBridge.background).ignoresSafeArea())
            .preferredColorScheme(.dark)
            // a widget was touched (dabbir://today): the app opens on the tab it names, as for a touched reminder
            .onOpenURL { url in
                if url.scheme == "dabbir", let tab = url.host(percentEncoded: false) { PageReminders.shared.open(tab) }
            }
    }
}

/// The screens say dates in Gregorian months and count in 1 2 3, on every phone. An iPhone set to Arabic and Saudi
/// Arabia opens its own date and time pickers in the Hijri calendar with ٤:٠٠ digits; inside Dabbir the phone's
/// pickers follow the screens instead. The person's language and region stay as they set them: only the calendar
/// and the digits are fixed, and only for this app.
enum PhoneFormat {
    private static let key = "AppleLocale"

    /// Called before anything is drawn. The app's own copy of the setting is read ahead of the phone-wide one, so
    /// last launch's copy is taken away first: what is read next is what the phone says today, and a change in
    /// Settings is followed. (The phone-wide setting cannot be asked for by its own name: that gives an app nothing,
    /// `byName` in the report below. It is only seen through the app's own defaults, once the app's copy is gone.)
    static func pin() {
        let defaults = UserDefaults.standard
        defaults.removeObject(forKey: key)
        guard let phone = defaults.string(forKey: key), !phone.isEmpty else { return } // the phone did not say: leave everything as it is
        var parts = Locale.Components(identifier: phone)
        parts.calendar = .gregorian
        parts.numberingSystem = Locale.NumberingSystem("latn")
        defaults.set(Locale(components: parts).identifier, forKey: key)
        #if DEBUG
        defaults.set(phone, forKey: saidKey)
        #endif
    }

    #if DEBUG
    private static let saidKey = "dabbirPhoneLocale"

    /// Test builds only, for the simulator check's log: what the phone said, what the app goes by, and what a date
    /// picker made now would show.
    @MainActor static var report: [String: String] {
        let picker = UIDatePicker()
        return [
            "phoneSaid": UserDefaults.standard.string(forKey: saidKey) ?? "",
            "appSetting": UserDefaults.standard.string(forKey: key) ?? "",
            "byName": (UserDefaults.standard.persistentDomain(forName: UserDefaults.globalDomain)?[key] as? String) ?? "none",
            "locale": Locale.current.identifier,
            "calendar": "\(Calendar.current.identifier)",
            "digits": Locale.current.numberingSystem.identifier,
            "pickerCalendar": "\(picker.calendar.identifier)",
            "pickerLocale": picker.locale?.identifier ?? "none",
            "languages": Locale.preferredLanguages.joined(separator: ","),
        ]
    }
    #endif
}
