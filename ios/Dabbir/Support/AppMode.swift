import Foundation

/// Test mode (build setting DABBIR_DEMO=YES): no sign-in, and the server answers without one. Used for the
/// browser preview; never shipped to the App Store.
enum AppMode {
    static let demo = (Bundle.main.object(forInfoDictionaryKey: "DabbirDemo") as? String) == "YES"

    /// Whose data the screens show. Test mode shows the approved prototype's example data, so every screen has
    /// something on it to look at. Every other build is the person's own app: it starts empty and keeps what they
    /// log (the screens read this as `window.__REAL`, see `WebAppView`). A test build can be opened either way
    /// with `-dabbirReal YES` or `NO`, so the simulator check can walk a new person's screens too.
    static let real: Bool = {
        #if DEBUG
        if let said = UserDefaults.standard.string(forKey: "dabbirReal") { return said == "YES" }
        #endif
        return !AppMode.demo
    }()

    /// Sign in with Apple is asked for real (`PhoneAccount`). The test link keeps the screens' stand-in: a simulator
    /// has no Apple account to sign in with, and the server answers a test build without one. A touch test can ask
    /// for the real one with `-dabbirSignIn real`, to see what the phone does with it.
    static let signIn: Bool = {
        #if DEBUG
        if let said = UserDefaults.standard.string(forKey: "dabbirSignIn") { return said == "real" }
        #endif
        return !AppMode.demo
    }()

    /// Plus and Pro are sold by the App Store (`PhoneStore`). The test link keeps the screens' stand-in sheet, where
    /// "buying" costs nothing and the server goes on counting the free notes. A touch test can ask for the real
    /// store with `-dabbirStore real`, to see what the phone does with it.
    static let store: Bool = {
        #if DEBUG
        if let said = UserDefaults.standard.string(forKey: "dabbirStore") { return said == "real" }
        #endif
        return !AppMode.demo
    }()

    /// The version the App Store shows for this build. The screens show the same one in the profile.
    static let version = (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? ""
}

/// Test builds only: a random id per install, sent to the server so its limits for the test link count per phone.
enum DemoInstall {
    static var id: String {
        let key = "dabbir.demo.install"
        if let v = UserDefaults.standard.string(forKey: key) { return v }
        let v = UUID().uuidString
        UserDefaults.standard.set(v, forKey: key)
        return v
    }
}
