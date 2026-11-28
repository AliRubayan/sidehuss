import SwiftUI

/// First-run consent, in Arabic, before any data is collected (PDPL explicit consent; Apple 5.1.2 for
/// sharing with an outside AI). Shown once per consent version; withdrawing = deleting the account.
struct ConsentView: View {
    @AppStorage(Consent.key) private var agreedAt: Double = 0
    @State private var terms = false
    @State private var ai = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Logo().frame(width: 72, height: 72).padding(.top, 24)
                Text("قبل نبدأ").font(.readex(30, .bold)).foregroundStyle(Brand.ink)
                Text("دبّر يحفظ أكلك وتمرينك ومهامك وفلوسك. هذي بيانات حساسة، فنبي موافقتك بوضوح.")
                    .font(.readex(16)).foregroundStyle(Brand.soft)

                VStack(alignment: .leading, spacing: 12) {
                    point("mic.slash.fill", "صوتك ما يطلع من جوالك. يتحول لنص على الجوال نفسه.")
                    point("text.bubble.fill", "نص الملاحظة بس يروح لمزوّد الذكاء الاصطناعي (Groq) عشان يرتّبها، وما ينحفظ عنده ولا عندنا بعد الرد.")
                    point("iphone", "سجلاتك محفوظة على جوالك.")
                    point("heart.text.square.fill", "السعرات تقديرية، ومو نصيحة طبية.")
                    point("trash.fill", "تقدر تسحب موافقتك وتحذف حسابك أي وقت من «حسابي».")
                }
                .padding(16)
                .background(Brand.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))

                check($terms, "أوافق على سياسة الخصوصية والشروط، وعمري ١٨ سنة أو أكثر")
                check($ai, "أوافق إن نص ملاحظاتي، وفيه ممكن بيانات صحية ومالية، يُرسل لمزوّد الذكاء الاصطناعي لترتيبه")
                Link("اقرأ سياسة الخصوصية", destination: Consent.privacyURL)
                    .font(.readex(14)).foregroundStyle(Brand.saffron)

                Button {
                    agreedAt = Date().timeIntervalSince1970
                } label: {
                    Text("أوافق وأبدأ").font(.readex(18, .bold)).foregroundStyle(Brand.night)
                        .frame(maxWidth: .infinity, minHeight: 54)
                        .background(Brand.saffron.opacity(terms && ai ? 1 : 0.35), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
                .buttonStyle(.plain)
                .disabled(!(terms && ai))
                .padding(.top, 4)
            }
            .padding(.horizontal, 22).padding(.bottom, 30)
        }
        .background(Brand.background.ignoresSafeArea())
    }

    private func point(_ icon: String, _ text: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: icon).foregroundStyle(Brand.saffron).frame(width: 24)
            Text(text).font(.readex(15)).foregroundStyle(Brand.ink).fixedSize(horizontal: false, vertical: true)
        }
    }

    private func check(_ on: Binding<Bool>, _ text: String) -> some View {
        Button { on.wrappedValue.toggle() } label: {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: on.wrappedValue ? "checkmark.square.fill" : "square")
                    .font(.system(size: 24)).foregroundStyle(on.wrappedValue ? Brand.saffron : Brand.soft)
                Text(text).font(.readex(15)).foregroundStyle(Brand.ink).multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
            }
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on.wrappedValue ? .isSelected : [])
    }
}

enum Consent {
    /// Bump the version when the wording changes; everyone is asked again.
    static let key = "dabbir.consent.v1"
    static var given: Bool { UserDefaults.standard.double(forKey: key) > 0 }
    static func withdraw() { UserDefaults.standard.removeObject(forKey: key) }
    static let privacyURL = URL(string: Bundle.main.object(forInfoDictionaryKey: "DabbirPrivacyURL") as? String ?? "https://routine-87v.pages.dev/privacy.html")!
}
