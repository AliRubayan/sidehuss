import AuthenticationServices
import SwiftUI

/// First screen: one button. Apple fills in the name and email, nothing to type.
struct SignInView: View {
    @Environment(Session.self) private var session
    @State private var nonce = Session.newNonce()

    var body: some View {
        VStack(spacing: Space.s5) {
            Spacer()
            Logo().frame(width: 104, height: 104)
            VStack(spacing: Space.s2) {
                Text("دبّر").font(.ds(.display)).foregroundStyle(Brand.foreground)
                Text("قلها، والباقي علينا").font(.ds(.headline)).foregroundStyle(Brand.foreground)
                Text("أكلك، تمرينك، مهامك وفلوسك. كلها بصوتك وفي مكان واحد.")
                    .font(.ds(.body)).foregroundStyle(Brand.mutedForeground).multilineTextAlignment(.center)
            }
            Spacer()
            SignInWithAppleButton(.continue, onRequest: prepare, onCompletion: finish)
                .signInWithAppleButtonStyle(.white)
                .frame(height: ControlHeight.lg)
                .clipShape(.rect(cornerRadius: Radius.md))
                .disabled(session.busy)
            if session.busy { ProgressView().tint(Brand.foreground) }
            if let m = session.message { Text(m).font(.ds(.label)).foregroundStyle(Brand.destructive) }
            Text("صوتك ما يطلع من جوالك. نرسل الكلام المكتوب بس عشان نرتّبه.")
                .font(.ds(.caption)).foregroundStyle(Brand.mutedForeground).multilineTextAlignment(.center)
        }
        .padding(Space.s6)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Brand.background.ignoresSafeArea())
    }

    private func prepare(_ req: ASAuthorizationAppleIDRequest) {
        nonce = Session.newNonce()
        req.requestedScopes = [.fullName, .email]
        req.nonce = nonce.hashed
    }

    private func finish(_ result: Result<ASAuthorization, Error>) {
        guard case .success(let auth) = result,
              let cred = auth.credential as? ASAuthorizationAppleIDCredential,
              let data = cred.identityToken, let token = String(data: data, encoding: .utf8) else {
            if case .failure(let e) = result, (e as? ASAuthorizationError)?.code == .canceled { return }
            session.message = "ما قدرنا ندخلك، جرّب مرة ثانية"
            return
        }
        let name = [cred.fullName?.givenName, cred.fullName?.familyName].compactMap { $0 }.joined(separator: " ")
        let raw = nonce.raw
        Task { await session.signIn(identityToken: token, rawNonce: raw, name: name.isEmpty ? nil : name) }
    }
}

#Preview {
    SignInView()
        .environment(Session())
        .environment(\.layoutDirection, .rightToLeft)
        .preferredColorScheme(.dark)
}
