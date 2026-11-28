import Foundation
import Observation
import StoreKit

/// Pro subscription through Apple (StoreKit 2). Apple handles payment, VAT and refunds.
/// Free: 5 voice notes a day, food, gym and tasks. Pro: unlimited notes and money tracking
/// (the server still has a fair-use cap). Limits are provisional until ali confirms the plan.
@MainActor
@Observable
final class Store {
    static let productIDs = ["dabbir.pro.monthly", "dabbir.pro.yearly"]
    static let freeNotesPerDay = 5

    private(set) var products: [Product] = []
    private(set) var isPro = false
    private(set) var busy = false
    var message: String?
    private var updates: Task<Void, Never>?

    init() {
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

    func refresh() async {
        var pro = false
        for await result in Transaction.currentEntitlements {
            if case .verified(let t) = result, Self.productIDs.contains(t.productID), t.revocationDate == nil { pro = true }
        }
        isPro = pro
    }

    func buy(_ product: Product) async {
        busy = true; defer { busy = false }
        do {
            switch try await product.purchase() {
            case .success(.verified(let t)): await t.finish(); await refresh()
            case .success(.unverified): message = "ما قدرنا نتأكد من الدفع"
            case .pending: message = "الدفع ينتظر موافقة"
            default: break
            }
        } catch { message = "ما تم الاشتراك، جرّب مرة ثانية" }
    }

    /// Test mode only: unlock Pro without paying, to try the money flow.
    func demoUnlock() { if AppMode.demo { isPro = true } }

    func restore() async {
        busy = true; defer { busy = false }
        try? await AppStore.sync()
        await refresh()
        if !isPro { message = "ما لقينا اشتراك على حسابك" }
    }
}

/// Counts today's voice notes on the phone for the free plan.
enum FreeQuota {
    private static var key: String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return "dabbir.notes." + f.string(from: Date())
    }
    static var usedToday: Int { UserDefaults.standard.integer(forKey: key) }
    static var leftToday: Int { max(0, Store.freeNotesPerDay - usedToday) }
    static func use() { UserDefaults.standard.set(usedToday + 1, forKey: key) }
}
