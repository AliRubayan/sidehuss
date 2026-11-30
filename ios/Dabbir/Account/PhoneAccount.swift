import AuthenticationServices
import CryptoKit
import UIKit

/// The person's account, for the screens. Sign in with Apple is asked by the phone, the server turns Apple's
/// answer into a session, and the session stays in the Keychain. The page never holds it: it can only ask to
/// sign in (`{ op: "signIn" }`) and ask whether the phone is signed in (`{ op: "account" }`). The app adds the
/// session to the calls it sends to the server (`WebBridge.api`).
///
/// What the server is given: Apple's signed answer, which carries Apple's id for this person in this app, and the
/// one-time code that comes with it (the server needs it to tell Apple when the account is deleted). No email is
/// asked for. The name Apple offers goes to the screens only, to fill in the first field of setup.
final class PhoneAccount: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    static let shared = PhoneAccount()

    // All of this is touched on the main thread only.
    private(set) var session: String?
    private var answer: ((Asked) -> Void)?
    private var controller: ASAuthorizationController?
    private weak var window: UIWindow?

    private enum Asked {
        case signed(token: String?, code: String?, name: String?)
        case canceled
        case failed(String)
    }

    var signedIn: Bool { session != nil }

    /// Called as the app starts. The Keychain outlives the app: one that is installed again would find the session
    /// of an install whose data is gone. So the first launch of an install starts signed out.
    func start() {
        let defaults = UserDefaults.standard
        if !defaults.bool(forKey: Self.ranKey) {
            Keychain.delete()
            Keychain.delete(PhoneStore.keptAs) // and the purchase the store kept for the note sent before Apple answers
            defaults.set(true, forKey: Self.ranKey)
        }
        session = Keychain.read()
    }

    /// The server no longer knows this session (it said so), or the account was deleted: the phone is signed out.
    func forget(_ old: String) {
        guard old == session else { return } // a newer sign-in has replaced it meanwhile
        Keychain.delete()
        session = nil
    }

    /// Apple's sheet, then the server. Answers `{ ok: true, name }`, or `{ ok: false, code }` with code "canceled"
    /// (the person closed the sheet), "offline", "server" (it did not accept Apple's answer) or "failed".
    @MainActor func signIn(over window: UIWindow?) async -> [String: Any] {
        guard answer == nil else { return ["ok": false, "code": "busy"] }
        let nonce = Self.nonce()
        self.window = window
        let asked: Asked = await withCheckedContinuation { waiting in
            answer = { waiting.resume(returning: $0) }
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.fullName] // the name fills the first field of setup; an email is never asked for
            request.nonce = nonce.hashed          // Apple signs the hash, the server is given the value and compares
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            self.controller = controller
            controller.performRequests()
        }
        controller = nil
        switch asked {
        case .canceled:
            return ["ok": false, "code": "canceled"]
        case .failed(let why):
            return Self.failed("failed", why)
        case .signed(let token, let code, let name):
            guard let token else { return Self.failed("failed", "Apple sent no token") }
            var result = await exchange(token: token, nonce: nonce.raw, code: code)
            if (result["ok"] as? Bool) == true { result["name"] = name ?? "" }
            return result
        }
    }

    /// Apple's answer for a session of ours (`auth/apple-app` in lib/auth.js checks Apple's signature and the nonce).
    @MainActor private func exchange(token: String, nonce: String, code: String?) async -> [String: Any] {
        var request = URLRequest(url: API.base.appending(path: "auth/apple-app"))
        request.httpMethod = "POST"
        request.timeoutInterval = 30
        request.setValue("application/json", forHTTPHeaderField: "content-type")
        var body = ["token": token, "nonce": nonce]
        if let code { body["code"] = code }
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            guard status == 200, let reply = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
                  let session = reply["token"] as? String, !session.isEmpty else {
                return Self.failed("server", "the server said \(status)")
            }
            Keychain.save(session)
            self.session = session
            return ["ok": true]
        } catch {
            let e = error as NSError
            return Self.failed("offline", "\(e.domain) \(e.code)")
        }
    }

    private static func failed(_ code: String, _ why: String) -> [String: Any] {
        #if DEBUG
        return ["ok": false, "code": code, "why": why] // test builds only, for the simulator check's log
        #else
        return ["ok": false, "code": code]
        #endif
    }

    /// A value used once: Apple is given its SHA-256, the server the value itself.
    private static func nonce() -> (raw: String, hashed: String) {
        let raw = (0..<32).map { _ in String(format: "%02x", UInt8.random(in: 0...255)) }.joined()
        let hashed = SHA256.hash(data: Data(raw.utf8)).map { String(format: "%02x", $0) }.joined()
        return (raw, hashed)
    }

    private static let ranKey = "dabbirRanBefore"

    // MARK: what Apple tells the app

    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential else {
            finish(.failed("not an Apple ID")); return
        }
        finish(.signed(token: credential.identityToken.flatMap { String(data: $0, encoding: .utf8) },
                       code: credential.authorizationCode.flatMap { String(data: $0, encoding: .utf8) },
                       name: credential.fullName?.givenName))
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        if (error as? ASAuthorizationError)?.code == .canceled { finish(.canceled); return }
        let e = error as NSError
        finish(.failed("\(e.domain) \(e.code)"))
    }

    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        window ?? ASPresentationAnchor()
    }

    private func finish(_ asked: Asked) {
        let tell = answer
        answer = nil
        tell?(asked)
    }
}
