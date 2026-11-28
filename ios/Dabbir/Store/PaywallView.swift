import StoreKit
import SwiftUI

/// Shown when the free notes for today are used up. Only lists what the app really does today.
struct PaywallView: View {
    enum Reason { case notes, money }
    var reason: Reason = .notes
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack {
                Spacer()
                Button { dismiss() } label: {
                    Image(systemName: "xmark").font(.system(size: 15, weight: .bold)).foregroundStyle(Brand.soft).frame(width: 44, height: 44)
                }
                .accessibilityLabel("سكّر")
            }
            Text("دبّر برو").font(.readex(34, .bold)).foregroundStyle(Brand.ink)
            Text(reason == .money ? "تتبّع فلوسك ومصاريفك في برو." : "خلصت ملاحظاتك المجانية لليوم (\(Store.freeNotesPerDay)). برو يخليك تتكلم بلا حد.")
                .font(.readex(16)).foregroundStyle(Brand.soft)
            VStack(alignment: .leading, spacing: 10) {
                row("mic.fill", "ملاحظات صوتية بلا حد كل يوم")
                row("banknote.fill", "مصاريفك وفلوسك: قلها وتنحفظ")
                row("checkmark.seal.fill", "أكل، نادي، مهام وفلوس في مكان واحد")
                row("lock.fill", "صوتك ما يطلع من جوالك")
            }
            Spacer()
            if AppMode.demo {
                Button { store.demoUnlock(); dismiss() } label: {
                    Text("جرّب برو (وضع التجربة)").font(.readex(18, .bold)).foregroundStyle(Brand.night)
                        .frame(maxWidth: .infinity, minHeight: 58)
                        .background(Brand.saffron, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
                .buttonStyle(.plain)
            } else if store.products.isEmpty {
                Text("الاشتراك مو متاح الحين").font(.readex(14)).foregroundStyle(Brand.soft).frame(maxWidth: .infinity)
            }
            ForEach(store.products, id: \.id) { p in
                Button { Task { await store.buy(p); if store.isPro { dismiss() } } } label: {
                    VStack(spacing: 2) {
                        Text(title(p)).font(.readex(18, .bold))
                        if let trial = trial(p) { Text(trial).font(.readex(13)) }
                    }
                    .foregroundStyle(Brand.night)
                    .frame(maxWidth: .infinity, minHeight: 58)
                    .background(Brand.saffron, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
                .buttonStyle(.plain)
                .disabled(store.busy)
            }
            if let m = store.message { Text(m).font(.readex(14)).foregroundStyle(Brand.saffron) }
            HStack {
                Button("استرجع اشتراكي") { Task { await store.restore() } }
                Spacer()
                Link("الشروط", destination: URL(string: "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/")!)
                Text("·").foregroundStyle(Brand.soft)
                Link("الخصوصية", destination: Consent.privacyURL)
            }
            .font(.readex(13)).foregroundStyle(Brand.soft)
            Text("يتجدد تلقائياً. تقدر تلغيه أي وقت من إعدادات حسابك في أبل.")
                .font(.readex(12)).foregroundStyle(Brand.soft)
        }
        .padding(20)
        .background(Brand.background.ignoresSafeArea())
        .environment(\.layoutDirection, .rightToLeft)
    }

    private func row(_ icon: String, _ text: String) -> some View {
        HStack(spacing: 10) {
            Image(systemName: icon).foregroundStyle(Brand.saffron).frame(width: 24)
            Text(text).font(.readex(16)).foregroundStyle(Brand.ink)
        }
    }

    private func title(_ p: Product) -> String {
        let unit = p.subscription?.subscriptionPeriod.unit == .year ? "سنة" : "شهر"
        return "\(p.displayPrice) / \(unit)"
    }

    private func trial(_ p: Product) -> String? {
        guard let offer = p.subscription?.introductoryOffer, offer.paymentMode == .freeTrial else { return nil }
        let n = offer.period.value
        switch offer.period.unit {
        case .day: return "أول \(n) أيام مجاناً"
        case .week: return n == 1 ? "أول أسبوع مجاناً" : "أول \(n) أسابيع مجاناً"
        default: return "فترة تجربة مجانية"
        }
    }
}
