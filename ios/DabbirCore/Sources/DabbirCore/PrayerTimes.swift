import Foundation

public enum Prayer: String, CaseIterable, Sendable {
    case fajr, sunrise, dhuhr, asr, maghrib, isha

    public var label: String {
        switch self {
        case .fajr: return "الفجر"
        case .sunrise: return "الشروق"
        case .dhuhr: return "الظهر"
        case .asr: return "العصر"
        case .maghrib: return "المغرب"
        case .isha: return "العشاء"
        }
    }
}

public struct PrayerDay: Sendable, Equatable {
    public let times: [Prayer: Date]
    public func time(_ p: Prayer) -> Date { times[p]! }

    /// The next prayer after `now` (sunrise is not a prayer, so it is skipped). Nil after Isha.
    public func next(after now: Date) -> Prayer? {
        Prayer.allCases.filter { $0 != .sunrise }.first { time($0) > now }
    }
}

/// Umm al-Qura method: Fajr at 18.5°, Asr at shadow length 1 (Shafi'i/Hanbali), Isha 90 minutes after
/// Maghrib (120 in Ramadan). Calculated on the phone, no network.
public enum PrayerCalculator {
    public static func day(for date: Date, latitude lat: Double, longitude lng: Double, timeZone: TimeZone) -> PrayerDay {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = timeZone
        let d = cal.dateComponents([.year, .month, .day], from: date)
        let start = cal.startOfDay(for: date)
        let tz = Double(timeZone.secondsFromGMT(for: start)) / 3600
        let jDate = julian(d.year!, d.month!, d.day!) - lng / (15 * 24)

        func sun(_ t: Double) -> (decl: Double, eqt: Double) {
            let D = jDate + t - 2451545.0
            let g = fixAngle(357.529 + 0.98560028 * D)
            let q = fixAngle(280.459 + 0.98564736 * D)
            let L = fixAngle(q + 1.915 * dsin(g) + 0.020 * dsin(2 * g))
            let e = 23.439 - 0.00000036 * D
            let ra = fixHour(datan2(dcos(e) * dsin(L), dcos(L)) / 15)
            return (darcsin(dsin(e) * dsin(L)), q / 15 - ra)
        }
        func midDay(_ t: Double) -> Double { fixHour(12 - sun(t).eqt) }
        func angleTime(_ angle: Double, _ t: Double, before: Bool) -> Double {
            let decl = sun(t).decl
            let x = (-dsin(angle) - dsin(decl) * dsin(lat)) / (dcos(decl) * dcos(lat))
            let T = darccos(min(1, max(-1, x))) / 15
            return midDay(t) + (before ? -T : T)
        }
        func asrTime(_ t: Double) -> Double {
            let decl = sun(t).decl
            let angle = -darccot(1 + dtan(abs(lat - decl)))
            return angleTime(angle, t, before: false)
        }

        // two passes: first guess, then recompute the sun at each guessed time
        var h: [Prayer: Double] = [.fajr: 5, .sunrise: 6, .dhuhr: 12, .asr: 13, .maghrib: 18]
        for _ in 0..<2 {
            let f = h.mapValues { $0 / 24 }
            h = [
                .fajr: angleTime(18.5, f[.fajr]!, before: true),
                .sunrise: angleTime(0.833, f[.sunrise]!, before: true),
                .dhuhr: midDay(f[.dhuhr]!),
                .asr: asrTime(f[.asr]!),
                .maghrib: angleTime(0.833, f[.maghrib]!, before: false),
            ]
        }
        var out: [Prayer: Date] = [:]
        for (p, v) in h { out[p] = start.addingTimeInterval((v + tz - lng / 15) * 3600) }
        let ishaMin: Double = isRamadan(date, timeZone: timeZone) ? 120 : 90
        out[.isha] = out[.maghrib]!.addingTimeInterval(ishaMin * 60)
        // round to the minute, like printed timetables
        out = out.mapValues { Date(timeIntervalSince1970: ($0.timeIntervalSince1970 / 60).rounded() * 60) }
        return PrayerDay(times: out)
    }

    public static func isRamadan(_ date: Date, timeZone: TimeZone) -> Bool {
        var c = Calendar(identifier: .islamicUmmAlQura)
        c.timeZone = timeZone
        return c.component(.month, from: date) == 9
    }

    static func julian(_ year: Int, _ month: Int, _ day: Int) -> Double {
        var y = Double(year), m = Double(month)
        if m <= 2 { y -= 1; m += 12 }
        let a = (y / 100).rounded(.down)
        let b = 2 - a + (a / 4).rounded(.down)
        return (365.25 * (y + 4716)).rounded(.down) + (30.6001 * (m + 1)).rounded(.down) + Double(day) + b - 1524.5
    }
}

private func rad(_ d: Double) -> Double { d * .pi / 180 }
private func deg(_ r: Double) -> Double { r * 180 / .pi }
private func dsin(_ d: Double) -> Double { sin(rad(d)) }
private func dcos(_ d: Double) -> Double { cos(rad(d)) }
private func dtan(_ d: Double) -> Double { tan(rad(d)) }
private func darcsin(_ x: Double) -> Double { deg(asin(x)) }
private func darccos(_ x: Double) -> Double { deg(acos(x)) }
private func datan2(_ y: Double, _ x: Double) -> Double { deg(atan2(y, x)) }
private func darccot(_ x: Double) -> Double { deg(atan(1 / x)) }
private func fixAngle(_ a: Double) -> Double { let r = a.truncatingRemainder(dividingBy: 360); return r < 0 ? r + 360 : r }
private func fixHour(_ a: Double) -> Double { let r = a.truncatingRemainder(dividingBy: 24); return r < 0 ? r + 24 : r }
