import CryptoKit
import Foundation
import Observation
import Security

/// Your Dabbir account. Sign in with Apple happens on the phone; the server turns Apple's token into a
/// session that is kept in the Keychain.
@MainActor
@Observable
final class Session {
    private(set) var token: String? = Keychain.read()
    private(set) var busy = false
    var message: String?

    var signedIn: Bool { token != nil }

    /// A fresh random nonce. Apple gets its SHA-256, the server gets the raw value and checks they match.
    static func newNonce() -> (raw: String, hashed: String) {
        let raw = (0..<32).map { _ in String(format: "%02x", UInt8.random(in: 0...255)) }.joined()
        let hashed = SHA256.hash(data: Data(raw.utf8)).map { String(format: "%02x", $0) }.joined()
        return (raw, hashed)
    }

    func signIn(identityToken: String, rawNonce: String, name: String?) async {
        busy = true; defer { busy = false }
        message = nil
        var req = URLRequest(url: API.base.appending(path: "auth/apple-app"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        req.httpBody = try? JSONEncoder().encode(["token": identityToken, "nonce": rawNonce, "name": name ?? ""])
        do {
            let (data, resp) = try await URLSession.shared.data(for: req)
            guard (resp as? HTTPURLResponse)?.statusCode == 200,
                  let t = (try? JSONDecoder().decode(Reply.self, from: data))?.token else {
                message = "ما قدرنا ندخلك، جرّب مرة ثانية"; return
            }
            Keychain.save(t)
            token = t
        } catch {
            message = "ما فيه نت. جرّب بعد شوي"
        }
    }

    func signOut() {
        if let token {
            var req = URLRequest(url: API.base.appending(path: "auth/logout"))
            req.httpMethod = "POST"
            req.setValue("Bearer \(token)", forHTTPHeaderField: "authorization")
            Task.detached { _ = try? await URLSession.shared.data(for: req) }
        }
        Keychain.delete()
        token = nil
    }

    /// Deletes the account on the server (Apple requires this in apps with sign-up), then signs out.
    func deleteAccount() async -> Bool {
        guard let token else { return false }
        var req = URLRequest(url: API.base.appending(path: "account"))
        req.httpMethod = "DELETE"
        req.setValue("Bearer \(token)", forHTTPHeaderField: "authorization")
        guard let (_, resp) = try? await URLSession.shared.data(for: req), (resp as? HTTPURLResponse)?.statusCode == 200 else {
            message = "ما قدرنا نحذف الحساب، جرّب مرة ثانية"; return false
        }
        Keychain.delete()
        self.token = nil
        Consent.withdraw()
        return true
    }

    private struct Reply: Decodable { let token: String }
}

/// Test mode (build setting DABBIR_DEMO=YES): no sign-in, no server, notes are sorted on the phone
/// by simple rules. Used for the browser preview; never shipped to the App Store.
enum AppMode {
    static let demo = (Bundle.main.object(forInfoDictionaryKey: "DabbirDemo") as? String) == "YES"
}

enum API {
    static let base: URL = {
        let s = Bundle.main.object(forInfoDictionaryKey: "DabbirAPIBase") as? String ?? ""
        return URL(string: s) ?? URL(string: "https://routine-87v.pages.dev/api")!
    }()
}

enum Keychain {
    private static let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                               kSecAttrService as String: "com.dabbir.app",
                                               kSecAttrAccount as String: "session"]

    static func read() -> String? {
        var q = query
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }

    static func save(_ token: String) {
        delete()
        var q = query
        q[kSecValueData as String] = Data(token.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(q as CFDictionary, nil)
    }

    static func delete() { SecItemDelete(query as CFDictionary) }
}
