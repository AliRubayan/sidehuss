import Foundation

/// "2026-11-28" in the phone's own time zone: the day format the server and the store keys use.
enum DayString {
    private static var style: Date.ISO8601FormatStyle {
        Date.ISO8601FormatStyle(timeZone: .current).year().month().day()
    }

    static func of(_ date: Date) -> String { style.format(date) }
    static func date(_ string: String) -> Date? { try? style.parse(string) }
}
