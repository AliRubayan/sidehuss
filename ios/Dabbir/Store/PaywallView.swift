import DabbirCore
import StoreKit
import SwiftUI

/// Shown when the AI notes are used up, or when money is used on Free. Only lists what the app really does.
/// Free sees both plans. Plus sees Pro only: Apple starts it at once and charges just the difference.
struct PaywallView: View {
    enum Reason { case notes, upgrade, money }
    var reason: Reason = .notes
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: Space.s5) {
            HStack {
                Spacer()
                Button { dismiss() } label: {
                    Image(systemName: "xmark").font(.body.weight(.semibold)).frame(width: ControlHeight.regular, height: ControlHeight.regular)
                }
                .buttonStyle(.ds(.ghost))
                .accessibilityLabel("سكّر")
            }
            VStack(alignment: .leading, spacing: Space.s2) {
                Text("دبّر").font(.ds(.display)).foregroundStyle(Brand.foreground)
                Text(pitch).font(.ds(.body)).foregroundStyle(Brand.mutedForeground)
            }
            VStack(alignment: .leading, spacing: Space.s3) {
                PaywallRow(icon: "mic.fill", text: "ملاحظات صوتية يرتّبها الذكاء الاصطناعي")
                PaywallRow(icon: "banknote.fill", text: "مصاريفك وفلوسك: قلها وتنحفظ")
                PaywallRow(icon: "infinity", text: "السعرات والتمارين والصلاة والتذكيرات بلا حد")
                PaywallRow(icon: "lock.fill", text: "صوتك وفلوسك ما يطلعون من جوالك")
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .dsCard()
            Spacer()
            if AppMode.demo {
                Button("جرّب بلس (وضع التجربة)") { demo(.plus) }.buttonStyle(.ds(.outline, size: .lg, fullWidth: true))
                Button("جرّب برو (وضع التجربة)") { demo(.pro) }.buttonStyle(.ds(.primary, size: .lg, fullWidth: true))
            } else if shown.isEmpty {
                Text("الاشتراك مو متاح الحين").font(.ds(.label)).foregroundStyle(Brand.mutedForeground).frame(maxWidth: .infinity)
            }
            ForEach(shown) { p in
                Button { buy(p) } label: {
                    VStack(spacing: 2) {
                        Text(title(p))
                        Text(detail(p)).font(.ds(.caption))
                    }
                }
                .buttonStyle(.ds(p.id == Store.proID ? .primary : .outline, size: .lg, fullWidth: true))
                .disabled(store.busy)
            }
            if let m = store.message { Text(m).font(.ds(.label)).foregroundStyle(Brand.destructive) }
            HStack(spacing: Space.s2) {
                Button("استرجع اشتراكي", action: restore)
                Spacer()
                Link("الشروط", destination: Self.termsURL)
                Text("·")
                Link("الخصوصية", destination: Consent.privacyURL)
            }
            .font(.ds(.label)).foregroundStyle(Brand.mutedForeground).tint(Brand.mutedForeground)
            Text("يتجدد كل شهر تلقائياً. تقدر تلغيه أي وقت من إعدادات حسابك في أبل.")
                .font(.ds(.caption)).foregroundStyle(Brand.mutedForeground)
        }
        .padding(Space.s5)
        .background(Brand.background.ignoresSafeArea())
        .environment(\.layoutDirection, .rightToLeft)
    }

    private static let termsURL = URL(string: "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/")!

    /// Plus users only see Pro. Pro first (the recommended one), then Plus.
    private var shown: [Product] {
        let upgrade = reason == .upgrade || store.tier == .plus
        return [store.pro, upgrade ? nil : store.plus].compactMap { $0 }
    }

    private var pitch: String {
        switch reason {
        case .money: return "تتبّع فلوسك ومصاريفك مع بلس أو برو."
        case .upgrade: return "خلصت ملاحظاتك لهالشهر. رقّ لبرو وكمّل الحين، وتدفع الفرق بس."
        case .notes: return "خلصت ملاحظاتك المجانية (\(Store.freeNotesTotal.formatted())). اختر خطة وكمّل."
        }
    }

    private func notes(_ p: Product) -> Int { p.id == Store.proID ? 300 : 100 }

    private func title(_ p: Product) -> String {
        "\(p.id == Store.proID ? "برو" : "بلس") · \(p.displayPrice) / شهر"
    }

    private func detail(_ p: Product) -> String {
        if p.id == Store.proID && store.tier == .plus { return "\(notes(p).formatted()) ملاحظة بالشهر · تدفع الفرق بس" }
        if let trial = trial(p) { return "\(notes(p).formatted()) ملاحظة بالشهر · \(trial)" }
        return "\(notes(p).formatted()) ملاحظة بالشهر"
    }

    private func demo(_ t: Quota.Tier) {
        store.demoSet(t)
        dismiss()
    }

    private func buy(_ p: Product) {
        Task {
            await store.buy(p)
            if store.isPaid && store.message == nil { dismiss() }
        }
    }

    private func restore() { Task { await store.restore() } }

    private func trial(_ p: Product) -> String? {
        guard let offer = p.subscription?.introductoryOffer, offer.paymentMode == .freeTrial else { return nil }
        let n = offer.period.value
        switch offer.period.unit {
        case .day: return "أول \(n.formatted()) أيام مجاناً"
        case .week: return n == 1 ? "أول أسبوع مجاناً" : "أول \(n.formatted()) أسابيع مجاناً"
        default: return "فترة تجربة مجانية"
        }
    }
}

private struct PaywallRow: View {
    let icon: String
    let text: String

    var body: some View {
        HStack(spacing: Space.s3) {
            IconTile(systemName: icon, color: Brand.brand)
            Text(text).font(.ds(.body)).foregroundStyle(Brand.foreground)
        }
    }
}

#Preview {
    PaywallView()
        .environment(Store())
        .preferredColorScheme(.dark)
}
