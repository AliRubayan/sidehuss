import StoreKit
import SwiftUI

/// Shown when the free notes for today are used up. Only lists what the app really does today.
struct PaywallView: View {
    enum Reason { case notes, money }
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
                HStack(spacing: Space.s2) {
                    Text("دبّر").font(.ds(.display)).foregroundStyle(Brand.foreground)
                    Text("برو").font(.ds(.label)).foregroundStyle(Brand.brandForeground)
                        .padding(.horizontal, Space.s2).padding(.vertical, 2)
                        .background(Brand.brand, in: .rect(cornerRadius: Radius.md))
                }
                Text(pitch).font(.ds(.body)).foregroundStyle(Brand.mutedForeground)
            }
            VStack(alignment: .leading, spacing: Space.s3) {
                PaywallRow(icon: "mic.fill", text: "ملاحظات صوتية بلا حد كل يوم")
                PaywallRow(icon: "banknote.fill", text: "مصاريفك وفلوسك: قلها وتنحفظ")
                PaywallRow(icon: "checkmark.seal.fill", text: "أكل، نادي، مهام وفلوس في مكان واحد")
                PaywallRow(icon: "lock.fill", text: "صوتك ما يطلع من جوالك")
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .dsCard()
            Spacer()
            if AppMode.demo {
                Button("جرّب برو (وضع التجربة)", action: demoUnlock)
                    .buttonStyle(.ds(.primary, size: .lg, fullWidth: true))
            } else if store.products.isEmpty {
                Text("الاشتراك مو متاح الحين").font(.ds(.label)).foregroundStyle(Brand.mutedForeground).frame(maxWidth: .infinity)
            }
            ForEach(store.products) { p in
                Button { buy(p) } label: {
                    VStack(spacing: 2) {
                        Text(title(p))
                        if let trial = trial(p) { Text(trial).font(.ds(.caption)) }
                    }
                }
                .buttonStyle(.ds(p.id == store.products.first?.id ? .primary : .outline, size: .lg, fullWidth: true))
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
            Text("يتجدد تلقائياً. تقدر تلغيه أي وقت من إعدادات حسابك في أبل.")
                .font(.ds(.caption)).foregroundStyle(Brand.mutedForeground)
        }
        .padding(Space.s5)
        .background(Brand.background.ignoresSafeArea())
        .environment(\.layoutDirection, .rightToLeft)
    }

    private static let termsURL = URL(string: "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/")!

    private var pitch: String {
        reason == .money
            ? "تتبّع فلوسك ومصاريفك في برو."
            : "خلصت ملاحظاتك المجانية لليوم (\(Store.freeNotesPerDay.formatted())). برو يخليك تتكلم بلا حد."
    }

    private func demoUnlock() {
        store.demoUnlock()
        dismiss()
    }

    private func buy(_ p: Product) {
        Task {
            await store.buy(p)
            if store.isPro { dismiss() }
        }
    }

    private func restore() { Task { await store.restore() } }

    private func title(_ p: Product) -> String {
        let unit = p.subscription?.subscriptionPeriod.unit == .year ? "سنة" : "شهر"
        return "\(p.displayPrice) / \(unit)"
    }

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
