import Foundation
import StoreKit

/// Plus and Pro, sold by the App Store (StoreKit 2). Apple takes the payment and the tax, and handles refunds
/// and upgrades. One subscription group: Pro (300 AI notes a month) above Plus (100 a month).
///
/// The approved screens show the plans (`app/proto.js`, section 3). Here the phone asks Apple, keeps what Apple
/// answers, and tells the page which plan the person is on. The signed purchase behind the plan goes to the
/// server with every note and never to the page; the server checks it and counts the notes (`lib/plan.js`).
final class PhoneStore: @unchecked Sendable {
    static let shared = PhoneStore()
    private static let products = ["pro": "dabbir.pro.monthly", "plus": "dabbir.plus.monthly"]

    // All of these are touched on the main thread only (which is what makes the class safe to hand around).
    /// "free", "plus" or "pro", as Apple last said.
    private var tier = "free"
    /// When Apple last took the payment for it, in milliseconds. A paid month of notes starts then, here and on the server.
    private var since: Double = 0
    private var ends: Date?
    private var signed: String?
    private var offered: [String: Product] = [:]
    private var updates: Task<Void, Never>?
    private var hear: (([String: Any]) -> Void)?
    /// Apple has answered at least once since the app opened.
    private var answered = false
    /// The Keychain item for the signed purchase and the end of its month: "seconds, a space, the signed record".
    /// Apple can be slow to say what the person holds as the app opens (ten seconds and more, on a simulator), and
    /// a note does not wait for it. Until Apple has answered, a note carries the purchase Apple last signed, if its
    /// month has not ended; the server checks the signature and the dates as it does for any other. Apple's answer
    /// replaces it, and "nothing paid" removes it.
    static let keptAs = "purchase"

    /// What the page is told: the plan, and when its paid month started.
    @MainActor private var plan: [String: Any] { ["tier": tier, "since": since] }

    /// Called as the app starts. While the app runs Apple tells of renewals, refunds, and purchases made elsewhere.
    func start() {
        guard AppMode.store else { return }
        Task { @MainActor in
            guard self.updates == nil else { return }
            self.updates = Task { [weak self] in
                for await result in Transaction.updates {
                    if case .verified(let transaction) = result { await transaction.finish() }
                    await self?.refresh()
                }
            }
            await self.refresh()
        }
    }

    /// The page is drawn and can be told when the plan changes.
    @MainActor func listen(_ hear: @escaping ([String: Any]) -> Void) { self.hear = hear }

    /// The plan as Apple has it now.
    @MainActor func now() async -> [String: Any] { await refresh() }

    /// The signed purchase behind the plan, for the server. Asked for again once its month has ended.
    @MainActor func proof() async -> String? {
        if let ends, ends < Date() { await refresh() }
        if signed == nil, !answered, let kept = Keychain.read(Self.keptAs) {
            let parts = kept.split(separator: " ", maxSplits: 1)
            if parts.count == 2, let until = Double(parts[0]), Date(timeIntervalSince1970: until) > Date() { return String(parts[1]) }
        }
        return signed
    }

    /// Apple's own sheet. `{ ok: true, tier, since }`, or `{ ok: false, code }` with "canceled", "pending" (the
    /// payment waits for someone's approval), "unavailable" (the App Store did not offer the plan) or "failed".
    @MainActor func buy(_ wanted: String) async -> [String: Any] {
        guard let id = Self.products[wanted] else { return Self.no("failed") }
        guard let product = await offer(id) else { return Self.no("unavailable") }
        do {
            switch try await product.purchase() {
            case .success(let result):
                guard case .verified(let transaction) = result else { return Self.no("failed") }
                await transaction.finish()
                await refresh()
                // Apple's list of what the person holds can be a moment behind the purchase itself
                if tier == "free" { take(wanted, transaction, result.jwsRepresentation) }
                return ["ok": true, "tier": tier, "since": since]
            case .pending: return Self.no("pending")
            case .userCancelled: return Self.no("canceled")
            @unknown default: return Self.no("failed")
            }
        } catch {
            return Self.no("failed")
        }
    }

    /// "استرجع اشتراكي": the phone asks the App Store again (it may ask for the Apple ID's password). A person who
    /// backs out of that keeps what the phone already knew.
    @MainActor func restore() async -> [String: Any] {
        try? await AppStore.sync()
        return await refresh()
    }

    @MainActor @discardableResult
    private func refresh() async -> [String: Any] {
        var best: (tier: String, transaction: Transaction, signed: String)?
        for await result in Transaction.currentEntitlements {
            guard case .verified(let transaction) = result, transaction.revocationDate == nil,
                  let tier = Self.products.first(where: { $0.value == transaction.productID })?.key else { continue }
            // Pro beats Plus when both show up, as they do for a moment during an upgrade
            if best == nil || tier == "pro" { best = (tier, transaction, result.jwsRepresentation) }
        }
        if let best { take(best.tier, best.transaction, best.signed) } else { set("free", 0, nil, nil) }
        return plan
    }

    @MainActor private func take(_ tier: String, _ transaction: Transaction, _ signed: String) {
        set(tier, (transaction.purchaseDate.timeIntervalSince1970 * 1000).rounded(), transaction.expirationDate, signed)
    }

    @MainActor private func set(_ tier: String, _ since: Double, _ ends: Date?, _ signed: String?) {
        let changed = tier != self.tier || since != self.since
        self.tier = tier
        self.since = since
        self.ends = ends
        self.signed = signed
        answered = true
        // kept for the next time the app opens (see `keptAs`); written only when it says something new
        if let signed, let ends {
            let text = "\(Int(ends.timeIntervalSince1970)) \(signed)"
            if Keychain.read(Self.keptAs) != text { Keychain.save(text, as: Self.keptAs) }
        } else if Keychain.read(Self.keptAs) != nil {
            Keychain.delete(Self.keptAs)
        }
        if changed { hear?(plan) }
    }

    @MainActor private func offer(_ id: String) async -> Product? {
        if offered[id] == nil, let found = try? await Product.products(for: Array(Self.products.values)) {
            for product in found { offered[product.id] = product }
        }
        return offered[id]
    }

    private static func no(_ code: String) -> [String: Any] { ["ok": false, "code": code] }
}
