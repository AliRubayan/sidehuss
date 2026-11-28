import SwiftUI

/// First-run consent, in Arabic, before any data is collected (PDPL explicit consent; Apple 5.1.2 for
/// sharing with an outside AI). Shown once per consent version; withdrawing = deleting the account.
struct ConsentView: View {
    @AppStorage(Consent.key) private var agreedAt: Double = 0
    @State private var terms = false
    @State private var ai = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Space.s5) {
                Logo().frame(width: 64, height: 64).padding(.top, Space.s6)
                VStack(alignment: .leading, spacing: Space.s2) {
                    Text("قبل نبدأ").font(.ds(.display)).foregroundStyle(Brand.foreground)
                    Text("دبّر يحفظ أكلك وتمرينك ومهامك وفلوسك. هذي بيانات حساسة، فنبي موافقتك بوضوح.")
                        .font(.ds(.body)).foregroundStyle(Brand.mutedForeground)
                }

                VStack(alignment: .leading, spacing: Space.s4) {
                    ConsentPoint(icon: "mic.slash.fill", text: "صوتك ما يطلع من جوالك. يتحول لنص على الجوال نفسه.")
                    ConsentPoint(icon: "text.bubble.fill", text: "نص الملاحظة بس يروح لمزوّد الذكاء الاصطناعي (Groq) عشان يرتّبها، وما ينحفظ عنده ولا عندنا بعد الرد.")
                    ConsentPoint(icon: "iphone", text: "سجلاتك محفوظة على جوالك.")
                    ConsentPoint(icon: "heart.text.square.fill", text: "السعرات تقديرية، ومو نصيحة طبية.")
                    ConsentPoint(icon: "trash.fill", text: "تقدر تسحب موافقتك وتحذف حسابك أي وقت من «حسابي».")
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .dsCard()

                VStack(alignment: .leading, spacing: Space.s1) {
                    DSCheckbox(isOn: $terms, label: "أوافق على سياسة الخصوصية والشروط، وعمري ١٨ سنة أو أكثر")
                    DSCheckbox(isOn: $ai, label: "أوافق إن نص ملاحظاتي، وفيه ممكن بيانات صحية ومالية، يُرسل لمزوّد الذكاء الاصطناعي لترتيبه")
                }
                Link("اقرأ سياسة الخصوصية", destination: Consent.privacyURL)
                    .font(.ds(.label)).foregroundStyle(Brand.foreground).underline()

                Button("أوافق وأبدأ", action: agree)
                    .buttonStyle(.ds(.primary, size: .lg, fullWidth: true))
                    .disabled(!(terms && ai))
                    .padding(.top, Space.s1)
            }
            .padding(.horizontal, Space.s5).padding(.bottom, Space.s7)
        }
        .background(Brand.background.ignoresSafeArea())
    }

    private func agree() { agreedAt = Date.now.timeIntervalSince1970 }
}

private struct ConsentPoint: View {
    let icon: String
    let text: String

    var body: some View {
        HStack(alignment: .top, spacing: Space.s3) {
            IconTile(systemName: icon, color: Brand.brand)
            Text(text).font(.ds(.body)).foregroundStyle(Brand.foreground)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 5)
        }
    }
}

#Preview {
    ConsentView()
        .environment(\.layoutDirection, .rightToLeft)
        .preferredColorScheme(.dark)
}
