import AuthenticationServices
import CryptoKit
import UIKit

/// The person's account, for the screens. Sign in with Apple is asked by the phone, the server turns Apple's
/// answer into a session, and the session stays in the Keychain. The page never holds it: it can only ask to
/// sign in (`{ op: "signIn" }`) and ask whether the phone is signed in (`{ op: "account" }`). The app adds the
/// session to the calls it sends to the server (`WebBridge.api`).
///
/// What the server is given at sign-in: Apple's signed answer, which carries Apple's id for this person in this
/// app, and nothing else of Apple's. No email is asked for. The name Apple offers goes to the screens only, to
/// fill in the first field of setup.
///
/// When the person deletes their account, Apple is asked once more (`codeForDeleting`). The one-time code it gives
/// goes with that request: the server uses it to tell Apple to forget the sign-in, and keeps nothing of it.
///
/// The phone also keeps Apple's id for the person in the Keychain, for one question: has the person stopped using
/// Apple with this app (Settings, "Sign in with Apple")? Apple expects the app to be signed out then (technote
/// TN3194), so the phone asks as it starts and when Apple says a sign-in was revoked (`checkApple`).
final class PhoneAccount: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    static let shared = PhoneAccount()

    // All of this is touched on the main thread only.
    private(set) var session: String?
    private var answer: ((Asked) -> Void)?
    private var controller: ASAuthorizationController?
    private weak var window: UIWindow?

    private enum Asked {
        case signed(token: String?, code: String?, name: String?, user: String)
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
            Keychain.delete(Self.appleUser)
            defaults.set(true, forKey: Self.ranKey)
        }
        session = Keychain.read()
        _ = NotificationCenter.default.addObserver(forName: ASAuthorizationAppleIDProvider.credentialRevokedNotification,
                                                   object: nil, queue: .main) { [weak self] _ in self?.checkApple() }
        checkApple()
    }

    /// Has the person stopped using Apple with this app? Only a clear "revoked" from Apple signs the phone out and
    /// ends its session on the server. No answer, or any other answer, changes nothing. What the person logged stays
    /// on the phone: it is theirs, and signing in again takes one touch.
    private func checkApple() {
        guard let old = session, let user = Keychain.read(Self.appleUser) else { return }
        ASAuthorizationAppleIDProvider().getCredentialState(forUserID: user) { state, _ in
            guard state == .revoked else { return }
            DispatchQueue.main.async {
                guard old == self.session else { return } // a newer sign-in has replaced it meanwhile
                self.forget(old)
                PhoneAccount.endOnServer(old)
            }
        }
    }

    /// The server is told to drop a session the phone no longer uses. Nothing waits on the answer.
    private static func endOnServer(_ session: String) {
        var request = URLRequest(url: API.base.appending(path: "auth/logout"))
        request.httpMethod = "POST"
        request.timeoutInterval = 20
        request.setValue("application/json", forHTTPHeaderField: "content-type")
        request.setValue("Bearer \(session)", forHTTPHeaderField: "authorization")
        request.httpBody = Data("{}".utf8)
        URLSession.shared.dataTask(with: request).resume()
    }

    /// The server no longer knows this session (it said so), or the account was deleted: the phone is signed out.
    func forget(_ old: String) {
        guard old == session else { return } // a newer sign-in has replaced it meanwhile
        Keychain.delete()
        Keychain.delete(Self.appleUser)
        session = nil
    }

    /// Apple's sheet, then the server. Answers `{ ok: true, name }`, or `{ ok: false, code }` with code "canceled"
    /// (the person closed the sheet), "offline", "server" (it did not accept Apple's answer) or "failed".
    @MainActor func signIn(over window: UIWindow?) async -> [String: Any] {
        guard answer == nil else { return ["ok": false, "code": "busy"] }
        let nonce = Self.nonce()
        // the name fills the first field of setup; an email is never asked for.
        // Apple signs the nonce's hash, the server is given the value and compares.
        switch await ask([.fullName], nonce: nonce.hashed, over: window) {
        case .canceled:
            return ["ok": false, "code": "canceled"]
        case .failed(let why):
            return Self.failed("failed", why)
        case .signed(let token, _, let name, let user):
            guard let token else { return Self.failed("failed", "Apple sent no token") }
            var result = await exchange(token: token, nonce: nonce.raw)
            if (result["ok"] as? Bool) == true {
                result["name"] = name ?? ""
                Keychain.save(user, as: Self.appleUser)
            }
            return result
        }
    }

    /// For the moment an account is deleted: Apple's sheet once more, asking for nothing, and the one-time code it
    /// answers with. The server validates the code and tells Apple to forget this sign-in (lib/applerevoke.js), so
    /// the phone and the server keep nothing of Apple's in between. nil when the person closes the sheet or Apple
    /// gives no code: the account is deleted all the same, and the screens then show the by-hand way.
    @MainActor func codeForDeleting(over window: UIWindow?) async -> String? {
        guard answer == nil else { return nil }
        if case .signed(_, let code, _, _) = await ask([], nonce: nil, over: window) { return code }
        return nil
    }

    /// Apple's sheet, and what the person did with it.
    @MainActor private func ask(_ scopes: [ASAuthorization.Scope], nonce: String?, over window: UIWindow?) async -> Asked {
        self.window = window
        let asked: Asked = await withCheckedContinuation { waiting in
            answer = { waiting.resume(returning: $0) }
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = scopes
            request.nonce = nonce
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            self.controller = controller
            controller.performRequests()
        }
        controller = nil
        return asked
    }

    /// Apple's answer for a session of ours (`auth/apple-app` in lib/auth.js checks Apple's signature and the nonce).
    @MainActor private func exchange(token: String, nonce: String) async -> [String: Any] {
        var request = URLRequest(url: API.base.appending(path: "auth/apple-app"))
        request.httpMethod = "POST"
        request.timeoutInterval = 30
        request.setValue("application/json", forHTTPHeaderField: "content-type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: ["token": token, "nonce": nonce])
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
    private static let appleUser = "apple-user" // the Keychain item that holds Apple's id for the person

    // MARK: what Apple tells the app

    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential else {
            finish(.failed("not an Apple ID")); return
        }
        finish(.signed(token: credential.identityToken.flatMap { String(data: $0, encoding: .utf8) },
                       code: credential.authorizationCode.flatMap { String(data: $0, encoding: .utf8) },
                       name: credential.fullName?.givenName,
                       user: credential.user))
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
