import Foundation

/// "اليوم 5:00", "بكرة", or "الأحد 30/11" for a task's due day.
enum DueText {
    static func say(_ day: String, time: String?) -> String {
        guard let d = DayString.date(day) else { return day }
        let cal = Calendar.current
        var s: String
        if cal.isDateInToday(d) { s = "اليوم" }
        else if cal.isDateInTomorrow(d) { s = "بكرة" }
        else { s = d.formatted(.dateTime.weekday(.wide).day().month(.defaultDigits).locale(Locale(identifier: "ar"))) }
        if let time { s += " \(time)" }
        return s
    }
}
