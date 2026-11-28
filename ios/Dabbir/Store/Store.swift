import Foundation
import Observation
import StoreKit
import DabbirCore

/// Plans through Apple (StoreKit 2). Apple handles payment, VAT, refunds and upgrades.
/// One subscription group, two levels: Pro 14.99 SAR (level 1, 300 AI notes a month) and
/// Plus 9.99 SAR (level 2, 100 a month). Free: 10 AI notes in total. Plus -> Pro starts at once and
/// Apple refunds the unused part of Plus, so the user only pays the difference; Pro -> Plus waits
/// for the renewal. The server checks the purchase and counts the notes (lib/plan.js).
@MainActor
@Observable
final class Store {
    static let proID = "dabbir.pro.monthly"
    static let plusID = "dabbir.plus.monthly"
    static let productIDs = [proID, plusID]
    static let freeNotesTotal = 10

    private(set) var products: [Product] = []
    private(set) var tier: Quota.Tier = .free
    /// The signed App Store transaction behind the current plan. Sent with each note, so the server can check it.
    private(set) var receipt: String?
    /// Notes left, as the server last counted them.
    private(set) var quota: Quota?
    private(set) var busy = false
    var message: String?
    private var updates: Task<Void, Never>?

    /// Money tracking and the money reminder come with either paid plan.
    var isPaid: Bool { tier != .free }
    var plus: Product? { products.first { $0.id == Self.plusID } }
    var pro: Product? { products.first { $0.id == Self.proID } }

    init() {
        quota = (UserDefaults.standard.data(forKey: Self.quotaKey)).flatMap { try? JSONDecoder().decode(Quota.self, from: $0) }
        updates = Task { [weak self] in
            for await result in Transaction.updates {
                if case .verified(let t) = result { await t.finish() }
                await self?.refresh()
            }
        }
        Task { await load() }
    }

    func load() async {
        do { products = try await Product.products(for: Self.productIDs).sorted { $0.price < $1.price } } catch { products = [] }
        await refresh()
    }

    /// Pro beats Plus when both show up (for a moment during an upgrade).
    func refresh() async {
        var best: (tier: Quota.Tier, jws: String)?
        for await result in Transaction.currentEntitlements {
            guard case .verified(let t) = result, t.revocationDate == nil else { continue }
            let tier: Quota.Tier? = t.productID == Self.proID ? .pro : t.productID == Self.plusID ? .plus : nil
            guard let tier else { continue }
            if best == nil || tier == .pro { best = (tier, result.jwsRepresentation) }
        }
        if !AppMode.demo || best != nil {
            tier = best?.tier ?? .free
            receipt = best?.jws
        }
    }

    /// Keep what the server said about notes left. Its plan wins over ours (it checked the purchase).
    func update(_ q: Quota) {
        quota = q
        if let data = try? JSONEncoder().encode(q) { UserDefaults.standard.set(data, forKey: Self.quotaKey) }
    }

    func buy(_ product: Product) async {
        busy = true; defer { busy = false }
        message = nil
        do {
            switch try await product.purchase() {
            case .success(.verified(let t)): await t.finish(); await refresh(); quota = nil
            case .success(.unverified): message = "ما قدرنا نتأكد من الدفع"
            case .pending: message = "الدفع ينتظر موافقة"
            default: break
            }
        } catch { message = "ما تم الاشتراك، جرّب مرة ثانية" }
    }

    /// Test mode only: switch plans without paying, to try the flows.
    func demoSet(_ t: Quota.Tier) { if AppMode.demo { tier = t } }

    func restore() async {
        busy = true; defer { busy = false }
        try? await AppStore.sync()
        await refresh()
        if !isPaid { message = "ما لقينا اشتراك على حسابك" }
    }

    private static let quotaKey = "dabbir.quota"
}
