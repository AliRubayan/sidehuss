import Foundation
import HealthKit

/// The link to the Health app («صحة أبل» on the screens, «صحتي» on an Arabic phone): steps, sleep and weight, read for the page to show in place of numbers a
/// person would otherwise type. Read only: nothing is ever written to Health.
///
/// What is read is handed to the page and kept by no one. The page holds it in memory behind the person's own
/// document and never writes it down (`app/health.js`), so it is not in the page's storage, not in the phone's copy
/// of the document (`Kept`), not in a backup file, not sent to the server and not shown to the AI.
///
/// Whether the person has switched the link on is the phone's to remember, not the document's: the document can be
/// brought back on another phone, and the permission cannot.
@MainActor
final class HealthLink {
    static let shared = HealthLink()

    private let store: HKHealthStore? = HKHealthStore.isHealthDataAvailable() ? HKHealthStore() : nil
    private static let onKey = "dabbir.health.on"
    /// The most the page may ask for: a little over a year of days.
    private static let mostDays = 400

    private var on: Bool {
        get { UserDefaults.standard.bool(forKey: Self.onKey) }
        set { UserDefaults.standard.set(newValue, forKey: Self.onKey) }
    }

    /// `{ available, on }`: is there a Health app on this device, and has the person switched the link on here.
    func state() async -> [String: Any] {
        guard let store else { return ["available": false, "on": false] }
        // Switched on, and yet the phone would ask its question again (the app's data was brought back on a new
        // phone): the question is never put at a moment the person did not choose, so the link is off until they ask.
        if on, await HealthReads.wouldAsk(store) { on = false }
        return ["available": true, "on": on]
    }

    /// The person asked for the link. The first time, the phone's own sheet of switches comes up. The phone never
    /// tells an app which switches were left off, so "on" means asked, not allowed: a number that is not allowed
    /// simply never arrives, and the page goes on asking for that one by hand.
    func ask() async -> [String: Any] {
        guard let store else { return ["available": false, "on": false] }
        do { try await store.requestAuthorization(toShare: [], read: HealthReads.types) }
        catch {
            // "why" is for a test's report only, in the phone's own words: the page says one sentence whatever the
            // reason was
            let e = error as NSError
            return ["available": true, "on": false, "why": "\(e.domain) \(e.code): \(e.localizedDescription)"]
        }
        on = true
        return ["available": true, "on": true]
    }

    /// The person switched the link off: the app stops reading. (The phone's own switches stay as they are, in
    /// Settings, where only the person can change them.)
    func off() async -> [String: Any] {
        on = false
        return ["available": store != nil, "on": false]
    }

    /// The last `days` days, today included, as `{ "2026-11-29": { steps, sleep, weight } }`: each number only where
    /// Health has one. Steps are the day's total, sleep is the night that ended on that day in hours, weight is the
    /// day's last reading in kilograms.
    func read(days: Int) async -> [String: Any] {
        guard let store, on else { return ["on": false, "days": [String: Any]()] }
        // the page's days are Gregorian whatever calendar the phone is set to show
        let cal: Calendar = { var c = Calendar(identifier: .gregorian); c.timeZone = .current; return c }()
        let now = Date(), today = cal.startOfDay(for: now)
        let from = cal.date(byAdding: .day, value: 1 - max(1, min(days, Self.mostDays)), to: today) ?? today
        async let steps = HealthReads.steps(store, from: from, to: now, cal: cal)
        async let sleep = HealthReads.sleep(store, from: from, to: now, cal: cal)
        async let weight = HealthReads.weight(store, from: from, to: now, cal: cal)
        var out: [String: [String: Any]] = [:]
        for (day, n) in await steps { out[day, default: [:]]["steps"] = n }
        for (day, h) in await sleep { out[day, default: [:]]["sleep"] = h }
        for (day, kg) in await weight { out[day, default: [:]]["weight"] = kg }
        return ["on": true, "days": out]
    }
}

/// The reads themselves. Health answers on queues of its own, so nothing here belongs to the main actor.
enum HealthReads {
    static let stepType = HKQuantityType(.stepCount)
    static let weightType = HKQuantityType(.bodyMass)
    static let sleepType = HKCategoryType(.sleepAnalysis)
    static var types: Set<HKObjectType> { [stepType, weightType, sleepType] }

    /// A night under this many hours is taken for a nap, or for the part of a night a watch happened to see: it is
    /// not shown as the night's sleep, and the page goes on asking.
    static let shortestNight = 2.0

    static func wouldAsk(_ store: HKHealthStore) async -> Bool {
        await withCheckedContinuation { done in
            store.getRequestStatusForAuthorization(toShare: [], read: types) { status, _ in
                done.resume(returning: status == .shouldRequest)
            }
        }
    }

    /// "2026-11-29", in Latin digits whatever the phone's language
    static func key(_ day: Date, _ cal: Calendar) -> String {
        let c = cal.dateComponents([.year, .month, .day], from: day)
        func two(_ n: Int) -> String { n < 10 ? "0\(n)" : "\(n)" }
        return "\(c.year ?? 0)-\(two(c.month ?? 0))-\(two(c.day ?? 0))"
    }

    /// Each day's steps, added up by Health itself (which counts a step once when the phone and a watch both saw it).
    static func steps(_ store: HKHealthStore, from: Date, to: Date, cal: Calendar) async -> [String: Int] {
        await withCheckedContinuation { done in
            let query = HKStatisticsCollectionQuery(quantityType: stepType,
                                                    quantitySamplePredicate: HKQuery.predicateForSamples(withStart: from, end: to, options: .strictStartDate),
                                                    options: .cumulativeSum, anchorDate: from, intervalComponents: DateComponents(day: 1))
            query.initialResultsHandler = { _, results, _ in
                var out: [String: Int] = [:]
                for day in results?.statistics() ?? [] {
                    if let sum = day.sumQuantity()?.doubleValue(for: .count()), sum >= 1 { out[key(day.startDate, cal)] = Int(sum.rounded()) }
                }
                done.resume(returning: out)
            }
            store.execute(query)
        }
    }

    /// Each night's sleep in hours, on the day the night ended: from six in the evening before to six in the evening
    /// of that day. Time asleep where Health has it (a watch); otherwise time in bed (the phone's own sleep schedule).
    /// Two sources that saw the same hour count it once.
    static func sleep(_ store: HKHealthStore, from: Date, to: Date, cal: Calendar) async -> [String: Double] {
        let reach = from.addingTimeInterval(-6 * 3600)
        let found: [HKCategorySample] = await withCheckedContinuation { done in
            let query = HKSampleQuery(sampleType: sleepType, predicate: HKQuery.predicateForSamples(withStart: reach, end: to, options: []),
                                      limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, samples, _ in
                done.resume(returning: (samples as? [HKCategorySample]) ?? [])
            }
            store.execute(query)
        }
        let asleepValues: Set<Int> = [HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue, HKCategoryValueSleepAnalysis.asleepCore.rawValue,
                                      HKCategoryValueSleepAnalysis.asleepDeep.rawValue, HKCategoryValueSleepAnalysis.asleepREM.rawValue]
        var asleep: [String: [(Date, Date)]] = [:], inBed: [String: [(Date, Date)]] = [:]
        for sample in found where sample.endDate > sample.startDate {
            let night = key(sample.endDate.addingTimeInterval(6 * 3600), cal)
            if asleepValues.contains(sample.value) { asleep[night, default: []].append((sample.startDate, sample.endDate)) }
            else if sample.value == HKCategoryValueSleepAnalysis.inBed.rawValue { inBed[night, default: []].append((sample.startDate, sample.endDate)) }
        }
        let first = key(from, cal)
        var out: [String: Double] = [:]
        for night in Set(asleep.keys).union(inBed.keys) where night >= first {
            let hours = covered(asleep[night] ?? []) / 3600, lying = covered(inBed[night] ?? []) / 3600
            let best = hours >= shortestNight ? hours : lying
            if best >= shortestNight, best <= 24 { out[night] = (best * 10).rounded() / 10 }
        }
        return out
    }

    /// Each day's last weight reading, in kilograms to one decimal.
    static func weight(_ store: HKHealthStore, from: Date, to: Date, cal: Calendar) async -> [String: Double] {
        let found: [HKQuantitySample] = await withCheckedContinuation { done in
            let oldestFirst = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: true)
            let query = HKSampleQuery(sampleType: weightType, predicate: HKQuery.predicateForSamples(withStart: from, end: to, options: []),
                                      limit: HKObjectQueryNoLimit, sortDescriptors: [oldestFirst]) { _, samples, _ in
                done.resume(returning: (samples as? [HKQuantitySample]) ?? [])
            }
            store.execute(query)
        }
        var out: [String: Double] = [:]
        for sample in found {
            let kg = sample.quantity.doubleValue(for: .gramUnit(with: .kilo))
            if kg >= 20, kg <= 400 { out[key(sample.endDate, cal)] = (kg * 10).rounded() / 10 }
        }
        return out
    }

    /// The seconds covered by a set of stretches of time, a second that two of them share counted once.
    static func covered(_ stretches: [(Date, Date)]) -> TimeInterval {
        var total: TimeInterval = 0
        var run: (start: Date, end: Date)?
        for (start, end) in stretches.sorted(by: { $0.0 < $1.0 }) {
            guard let so = run else { run = (start: start, end: end); continue }
            if start <= so.end { run = (start: so.start, end: max(so.end, end)) }
            else { total += so.end.timeIntervalSince(so.start); run = (start: start, end: end) }
        }
        if let so = run { total += so.end.timeIntervalSince(so.start) }
        return total
    }
}
