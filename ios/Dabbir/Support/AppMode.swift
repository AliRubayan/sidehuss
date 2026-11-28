import Foundation

/// Test mode (build setting DABBIR_DEMO=YES): no sign-in, no server, notes are sorted on the phone
/// by simple rules. Used for the browser preview; never shipped to the App Store.
enum AppMode {
    static let demo = (Bundle.main.object(forInfoDictionaryKey: "DabbirDemo") as? String) == "YES"
}
