import Foundation

/// Offline stand-in for the AI router, used only in test mode (no server, no keys).
/// Simple Najdi keyword rules. The real app files notes with the AI on the server.
public enum LocalRouter {
    static let verbs = ["شريت", "اشتريت", "دفعت", "حولت", "حوّلت", "صرفت", "طلبت", "عبيت", "لعبت", "سويت", "تمرنت", "ركضت", "مشيت",
                        "ذكرني", "لازم", "عندي", "أبي", "ابي", "أكلت", "اكلت", "تغديت", "تعشيت", "فطرت", "شربت", "تسحرت"]
    static let ate = ["أكلت", "اكلت", "تغديت", "تعشيت", "فطرت", "شربت", "تسحرت"]
    static let gymWords = ["سكوات", "بنش", "ديدلفت", "جولات", "جولة", "عدات", "عدة", "ركضت", "مشيت", "بلانك", "بوش اب", "كيرل", "سحب", "برس", "تمرنت", "لعبت"]
    static let taskWords = ["ذكرني", "لازم", "عندي", "موعد", "اجتماع", "أبي", "ابي", "أخلص", "اخلص"]
    static let numberWords: [String: Int] = [
        "واحد": 1, "وحدة": 1, "اثنين": 2, "ثنتين": 2, "ثلاث": 3, "ثلاثة": 3, "اربع": 4, "أربع": 4, "اربعة": 4, "أربعة": 4,
        "خمس": 5, "خمسة": 5, "ست": 6, "ستة": 6, "سبع": 7, "سبعة": 7, "ثمان": 8, "ثمانية": 8, "تسع": 9, "تسعة": 9,
        "عشر": 10, "عشرة": 10, "اثنعش": 12, "خمستعش": 15, "عشرين": 20, "ثلاثين": 30, "اربعين": 40, "أربعين": 40,
        "خمسين": 50, "ستين": 60, "سبعين": 70, "ثمانين": 80, "تسعين": 90, "مية": 100, "مئة": 100,
    ]
    static let weekdays: [String: Int] = ["الأحد": 1, "الاحد": 1, "الاثنين": 2, "الإثنين": 2, "الثلاثاء": 3, "الأربعاء": 4, "الاربعاء": 4, "الخميس": 5, "الجمعة": 6, "السبت": 7]

    public static func route(_ text: String, today: Date = Date(), calendar: Calendar = Calendar(identifier: .gregorian)) -> [RoutedItem] {
        var items: [RoutedItem] = []
        for seg in segments(ArabicDigits.normalize(text)) {
            let price = Money.price(in: seg)
            let didEat = ate.contains { seg.contains($0) }
            if didEat {
                items.append(RoutedItem(kind: .food, said: seg, what: clean(seg, drop: ate), est: true))
                if let price { items.append(RoutedItem(kind: .expense, said: seg, amount: price, what: clean(seg, drop: ate), cat: .food)) }
            } else if let price {
                items.append(RoutedItem(kind: .expense, said: seg, amount: price, what: clean(seg, drop: verbs), cat: category(seg)))
            } else if taskWords.contains(where: { seg.contains($0) }) {
                items.append(RoutedItem(kind: .task, said: seg, title: clean(seg, drop: ["ذكرني", "لازم"]), due: due(seg, today, calendar)))
            } else if gymWords.contains(where: { seg.contains($0) }) {
                items.append(gym(seg))
            } else {
                items.append(RoutedItem(kind: .task, said: seg, title: seg))
            }
        }
        return items
    }

    static func segments(_ t: String) -> [String] {
        var parts: [String] = []
        var current = ""
        for word in t.split(separator: " ").map(String.init) {
            let bare = word.hasPrefix("و") ? String(word.dropFirst()) : word
            if word.hasPrefix("و"), verbs.contains(bare), !current.isEmpty {
                parts.append(current); current = bare
            } else {
                current += current.isEmpty ? word : " " + word
            }
        }
        if !current.isEmpty { parts.append(current) }
        return parts.map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    }

    static func clean(_ seg: String, drop: [String]) -> String {
        var s = seg
        for v in drop { s = s.replacingOccurrences(of: v, with: "") }
        for p in [#"بـ\s*\d+(\.\d+)?"#, #"\d+(\.\d+)?\s*(ريال|ر\.?\s?س)"#, #"\d+(\.\d+)?"#] {
            s = s.replacingOccurrences(of: p, with: "", options: .regularExpression)
        }
        s = s.replacingOccurrences(of: "  ", with: " ").trimmingCharacters(in: .whitespaces)
        return s.isEmpty ? seg : s
    }

    static func number(before unit: [String], in words: [String]) -> Int? {
        for (i, w) in words.enumerated() where unit.contains(where: { w.hasPrefix($0) }) && i > 0 {
            let p = words[i - 1]
            if let n = Int(p) ?? numberWords[p] { return n }
        }
        return nil
    }

    static func gym(_ seg: String) -> RoutedItem {
        let words = seg.split(separator: " ").map(String.init)
        let sets = number(before: ["جولات", "جولة"], in: words)
        let reps = number(before: ["عدات", "عدة"], in: words)
        let kg = number(before: ["كيلو"], in: words).map(Double.init)
        let skip = Set(["لعبت", "سويت", "تمرنت", "جولات", "جولة", "عدات", "عدة", "كيلو"])
        let name = words.filter { !skip.contains($0) && Int($0) == nil && numberWords[$0] == nil }.joined(separator: " ")
        return RoutedItem(kind: .gym, said: seg, exercise: name.isEmpty ? "تمرين" : name, sets: sets, reps: reps, kg: kg)
    }

    static func category(_ seg: String) -> ExpenseCategory {
        if seg.contains("قهوة") || seg.contains("ستاربكس") || seg.contains("لاتيه") { return .coffee }
        if seg.contains("بنزين") || seg.contains("أوبر") || seg.contains("اوبر") || seg.contains("كريم") { return .transport }
        if seg.contains("فاتورة") || seg.contains("اشتراك") || seg.contains("إيجار") { return .bills }
        if seg.contains("صيدلية") { return .health }
        if seg.contains("هنقرستيشن") || seg.contains("بقالة") || seg.contains("مطعم") { return .food }
        return .other
    }

    static func due(_ seg: String, _ today: Date, _ cal: Calendar) -> String? {
        let f = DateFormatter()
        f.calendar = cal; f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = cal.timeZone; f.dateFormat = "yyyy-MM-dd"
        if seg.contains("بعد بكرة") { return cal.date(byAdding: .day, value: 2, to: today).map(f.string) }
        if seg.contains("بكرة") { return cal.date(byAdding: .day, value: 1, to: today).map(f.string) }
        if seg.contains("اليوم") { return f.string(from: today) }
        for (name, wd) in weekdays where seg.contains(name) {
            let now = cal.component(.weekday, from: today)
            return cal.date(byAdding: .day, value: (wd - now + 7) % 7, to: today).map(f.string)
        }
        return nil
    }
}
