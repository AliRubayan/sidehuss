import Foundation

/// Counts today's voice notes on the phone for the free plan.
enum FreeQuota {
    private static var key: String { "dabbir.notes." + DayString.of(.now) }
    static var usedToday: Int { UserDefaults.standard.integer(forKey: key) }
    static var leftToday: Int { max(0, Store.freeNotesPerDay - usedToday) }
    static func use() { UserDefaults.standard.set(usedToday + 1, forKey: key) }
}
