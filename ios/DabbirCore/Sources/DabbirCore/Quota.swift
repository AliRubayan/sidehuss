import Foundation

/// AI notes left on the user's plan, as the server counts them (the server is the judge, the phone only shows it).
/// Free: 10 in total. Plus: 100 a month. Pro: 300 a month. Code features (calories, workouts, prayer,
/// reminders, money totals) have no limit on any plan.
public struct Quota: Codable, Equatable, Sendable {
    public enum Tier: String, Codable, Sendable { case free, plus, pro }
    public var tier: Tier
    public var limit: Int
    public var left: Int
    /// When a paid month's notes come back (the renewal date). nil on Free: its notes don't come back.
    public var resets: Date?

    public init(tier: Tier, limit: Int, left: Int, resets: Date? = nil) {
        self.tier = tier; self.limit = limit; self.left = left; self.resets = resets
    }

    enum CodingKeys: String, CodingKey { case tier, limit, left, resets }

    public init(from d: Decoder) throws {
        let c = try d.container(keyedBy: CodingKeys.self)
        tier = (try? c.decode(Tier.self, forKey: .tier)) ?? .free
        limit = try c.decodeIfPresent(Int.self, forKey: .limit) ?? 0
        left = max(0, try c.decodeIfPresent(Int.self, forKey: .left) ?? 0)
        // the server sends milliseconds since 1970
        resets = try c.decodeIfPresent(Double.self, forKey: .resets).map { Date(timeIntervalSince1970: $0 / 1000) }
    }

    public func encode(to e: Encoder) throws {
        var c = e.container(keyedBy: CodingKeys.self)
        try c.encode(tier, forKey: .tier); try c.encode(limit, forKey: .limit); try c.encode(left, forKey: .left)
        try c.encodeIfPresent(resets.map { $0.timeIntervalSince1970 * 1000 }, forKey: .resets)
    }

    public var usedUp: Bool { left <= 0 }

    /// What the used-up screen offers: Free -> both plans, Plus -> Pro, Pro -> nothing to buy, just wait.
    public enum Offer: Equatable, Sendable { case plans, upgradeToPro, waitUntil(Date?) }
    public var offer: Offer {
        switch tier {
        case .free: return .plans
        case .plus: return .upgradeToPro
        case .pro: return .waitUntil(resets)
        }
    }
}

/// The server's answer when a note can't be counted: 429 with code "quota".
public struct QuotaRefusal: Decodable, Sendable {
    public var error: String?
    public var code: String
    public var quota: Quota
}
