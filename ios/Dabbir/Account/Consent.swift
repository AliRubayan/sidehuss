import Foundation

/// What the user agreed to, and when. Withdrawing consent means deleting the account.
enum Consent {
    /// Bump the version when the wording changes; everyone is asked again.
    static let key = "dabbir.consent.v1"
    static var given: Bool { UserDefaults.standard.double(forKey: key) > 0 }
    static func withdraw() { UserDefaults.standard.removeObject(forKey: key) }
    static let privacyURL = URL(string: Bundle.main.object(forInfoDictionaryKey: "DabbirPrivacyURL") as? String ?? "https://routine-87v.pages.dev/privacy.html")!
}
