import AuthenticationServices
import SwiftUI

/// First screen: one button. Apple fills in the name and email, nothing to type.
struct SignInView: View {
    @Environment(Session.self) private var session
    @Environment(\.colorScheme) private var scheme
    @State private var nonce = Session.newNonce()

    var body: some View {
        VStack(spacing: 22) {
            Spacer()
            Logo().frame(width: 112, height: 112)
            Text("دبّر").font(.readex(44, .bold)).foregroundStyle(Brand.ink)
            Text("قلها، والباقي علينا").font(.readex(20)).foregroundStyle(Brand.soft)
            Text("أكلك، تمرينك، مهامك وفلوسك. كلها بصوتك وفي مكان واحد.")
                .font(.readex(15)).foregroundStyle(Brand.soft).multilineTextAlignment(.center)
            Spacer()
            SignInWithAppleButton(.continue) { req in
                nonce = Session.newNonce()
                req.requestedScopes = [.fullName, .email]
                req.nonce = nonce.hashed
            } onCompletion: { result in
                guard case .success(let auth) = result,
                      let cred = auth.credential as? ASAuthorizationAppleIDCredential,
                      let data = cred.identityToken, let token = String(data: data, encoding: .utf8) else {
                    if case .failure(let e) = result, (e as? ASAuthorizationError)?.code == .canceled { return }
                    session.message = "ما قدرنا ندخلك، جرّب مرة ثانية"
                    return
                }
                let name = [cred.fullName?.givenName, cred.fullName?.familyName].compactMap { $0 }.joined(separator: " ")
                Task { await session.signIn(identityToken: token, rawNonce: nonce.raw, name: name.isEmpty ? nil : name) }
            }
            .signInWithAppleButtonStyle(scheme == .dark ? .white : .black)
            .frame(height: 54)
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .disabled(session.busy)
            if session.busy { ProgressView().tint(Brand.saffron) }
            if let m = session.message { Text(m).font(.readex(14)).foregroundStyle(Brand.saffron) }
            Text("صوتك ما يطلع من جوالك. نرسل الكلام المكتوب بس عشان نرتّبه.")
                .font(.readex(12)).foregroundStyle(Brand.soft).multilineTextAlignment(.center)
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Brand.background.ignoresSafeArea())
    }
}

/// The Dabbir mark from the brand sheet: a ring with a saffron arc and three lines.
struct Logo: View {
    var body: some View {
        GeometryReader { g in
            let s = g.size.width / 112
            ZStack {
                RoundedRectangle(cornerRadius: 26 * s, style: .continuous).fill(Brand.night)
                Circle().stroke(Brand.sand.opacity(0.35), lineWidth: 6 * s).frame(width: 68 * s, height: 68 * s)
                Circle().trim(from: 0.75, to: 1).stroke(Brand.saffron, style: StrokeStyle(lineWidth: 6 * s, lineCap: .round))
                    .frame(width: 68 * s, height: 68 * s)
                VStack(alignment: .leading, spacing: 5 * s) {
                    Capsule().fill(Brand.sand).frame(width: 36 * s, height: 6 * s)
                    Capsule().fill(Brand.sand).frame(width: 28 * s, height: 6 * s)
                    Capsule().fill(Brand.saffron).frame(width: 20 * s, height: 6 * s)
                }
                .frame(width: 36 * s, alignment: .leading)
                .environment(\.layoutDirection, .leftToRight)
            }
        }
        .aspectRatio(1, contentMode: .fit)
        .accessibilityHidden(true)
    }
}

/// Account settings: sign out and delete account.
struct AccountSheet: View {
    @Environment(Session.self) private var session
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var confirmDelete = false

    var body: some View {
        NavigationStack {
            List {
                Section {
                    LabeledContent("الاشتراك", value: store.isPro ? "برو" : "مجاني (\(FreeQuota.leftToday) باقية اليوم)")
                    Button("استرجع اشتراكي") { Task { await store.restore() } }
                }
                Section {
                    Button("سجّل خروج") { session.signOut(); dismiss() }
                    Button("اسحب موافقتي واحذف حسابي", role: .destructive) { confirmDelete = true }
                }
                if let m = session.message { Text(m).foregroundStyle(Brand.saffron) }
            }
            .font(.readex(16))
            .navigationTitle("حسابي")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("تمّ") { dismiss() } } }
            .confirmationDialog("نحذف حسابك؟ سجلاتك على جوالك تبقى، وحسابك يروح من السيرفر.", isPresented: $confirmDelete, titleVisibility: .visible) {
                Button("احذف", role: .destructive) { Task { if await session.deleteAccount() { dismiss() } } }
            }
        }
        .environment(\.layoutDirection, .rightToLeft)
    }
}
