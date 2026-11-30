import Foundation
import Security

/// What the phone keeps in the Keychain: the session token, and Apple's signed record of the purchase behind the
/// person's plan (`PhoneStore`). One item each, told apart by its account name.
enum Keychain {
    private static func query(_ item: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "com.dabbir.app",
         kSecAttrAccount as String: item]
    }

    static func read(_ item: String = "session") -> String? {
        var q = query(item)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }

    static func save(_ token: String, as item: String = "session") {
        delete(item)
        var q = query(item)
        q[kSecValueData as String] = Data(token.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(q as CFDictionary, nil)
    }

    static func delete(_ item: String = "session") { SecItemDelete(query(item) as CFDictionary) }
}
