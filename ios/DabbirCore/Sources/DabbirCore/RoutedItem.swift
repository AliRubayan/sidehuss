import Foundation

/// The four things a voice note can become.
public enum EntryKind: String, Codable, CaseIterable, Sendable {
    case food, gym, task, expense

    /// Short Najdi label shown on the card chip.
    public var label: String {
        switch self {
        case .food: return "أكل"
        case .gym: return "نادي"
        case .task: return "مهمة"
        case .expense: return "فلوس"
        }
    }
}

public enum ExpenseCategory: String, Codable, CaseIterable, Sendable {
    case food, coffee, transport, shopping, bills, health, fun, other

    public var label: String {
        switch self {
        case .food: return "أكل"
        case .coffee: return "قهوة"
        case .transport: return "مواصلات"
        case .shopping: return "تسوّق"
        case .bills: return "فواتير"
        case .health: return "صحة"
        case .fun: return "ترفيه"
        case .other: return "ثاني"
        }
    }
}

/// One item the server filed from a note (`POST /api/note`). Every field the server may leave out is optional.
public struct RoutedItem: Codable, Equatable, Identifiable, Sendable {
    public var id = UUID()
    public var kind: EntryKind
    public var said: String?
    // expense
    public var amount: Double?
    public var what: String?
    public var cat: ExpenseCategory?
    // food
    public var kcal: Int?
    public var protein: Int?
    public var est: Bool?
    // gym
    public var exercise: String?
    public var sets: Int?
    public var reps: Int?
    public var kg: Double?
    // task
    public var title: String?
    public var due: String?
    public var time: String?

    enum CodingKeys: String, CodingKey {
        case kind, said, amount, what, cat, kcal, protein, est, exercise, sets, reps, kg, title, due, time
    }

    public init(kind: EntryKind, said: String? = nil, amount: Double? = nil, what: String? = nil, cat: ExpenseCategory? = nil,
                kcal: Int? = nil, protein: Int? = nil, est: Bool? = nil, exercise: String? = nil, sets: Int? = nil,
                reps: Int? = nil, kg: Double? = nil, title: String? = nil, due: String? = nil, time: String? = nil) {
        self.kind = kind; self.said = said; self.amount = amount; self.what = what; self.cat = cat
        self.kcal = kcal; self.protein = protein; self.est = est; self.exercise = exercise; self.sets = sets
        self.reps = reps; self.kg = kg; self.title = title; self.due = due; self.time = time
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        kind = try c.decode(EntryKind.self, forKey: .kind)
        said = try c.decodeIfPresent(String.self, forKey: .said)
        amount = try c.decodeIfPresent(Double.self, forKey: .amount)
        what = try c.decodeIfPresent(String.self, forKey: .what)
        cat = (try? c.decodeIfPresent(ExpenseCategory.self, forKey: .cat)) ?? nil
        kcal = (try? c.decodeIfPresent(Double.self, forKey: .kcal)).flatMap { $0 }.map { Int($0.rounded()) }
        protein = (try? c.decodeIfPresent(Double.self, forKey: .protein)).flatMap { $0 }.map { Int($0.rounded()) }
        est = try c.decodeIfPresent(Bool.self, forKey: .est)
        exercise = try c.decodeIfPresent(String.self, forKey: .exercise)
        sets = (try? c.decodeIfPresent(Int.self, forKey: .sets)) ?? nil
        reps = (try? c.decodeIfPresent(Int.self, forKey: .reps)) ?? nil
        kg = try c.decodeIfPresent(Double.self, forKey: .kg)
        title = try c.decodeIfPresent(String.self, forKey: .title)
        due = try c.decodeIfPresent(String.self, forKey: .due)
        time = try c.decodeIfPresent(String.self, forKey: .time)
    }

    /// The one line a card shows, e.g. "قهوة · 18 ريال" or "سكوات 3×8 · 80 كيلو".
    public var headline: String {
        switch kind {
        case .expense:
            return [what, amount.map { "\(Money.format($0)) ريال" }].compactMap { $0 }.joined(separator: " · ")
        case .food:
            let cal = kcal.map { (est ?? true) ? "\($0) سعرة تقريباً" : "\($0) سعرة" }
            return [what, cal].compactMap { $0 }.joined(separator: " · ")
        case .gym:
            var s = exercise ?? "تمرين"
            if let sets, let reps { s += " \(sets)×\(reps)" } else if let sets { s += " \(sets) جولات" }
            if let kg { s += " · \(Money.format(kg)) كيلو" }
            return s
        case .task:
            return title ?? said ?? "مهمة"
        }
    }

    /// Turns this item into another kind when the user taps the chip, keeping what makes sense.
    public func converted(to newKind: EntryKind) -> RoutedItem {
        var c = RoutedItem(kind: newKind, said: said)
        let words = what ?? title ?? exercise ?? said
        switch newKind {
        case .expense: c.what = words; c.amount = amount ?? Money.price(in: said ?? ""); c.cat = cat ?? .other
        case .food: c.what = words; c.est = true
        case .gym: c.exercise = words
        case .task: c.title = words
        }
        return c
    }
}

public struct NoteResponse: Decodable, Sendable {
    public var items: [RoutedItem]
    /// notes left after this one (nil from test servers that don't count)
    public var quota: Quota?
}

public enum Money {
    /// "18" for 18.0, "18.5" for 18.5.
    public static func format(_ v: Double) -> String {
        v.rounded() == v ? String(Int(v)) : String(format: "%.1f", v)
    }

    /// Same rule as the server: a price in the words ("بـ18", "18 ريال", "١٨ ر.س").
    public static func price(in text: String) -> Double? {
        let t = ArabicDigits.normalize(text)
        let patterns = [#"(\d+(?:\.\d+)?)\s*(?:ريال|ر\.?\s?س|sar)"#, #"بـ\s*(\d+(?:\.\d+)?)"#, #"(?:دفعت|حولت|حوّلت)\s*(\d+(?:\.\d+)?)"#]
        for p in patterns {
            if let r = t.range(of: p, options: [.regularExpression, .caseInsensitive]) {
                let digits = t[r].filter { $0.isNumber || $0 == "." }
                if let v = Double(digits), v > 0 { return v }
            }
        }
        return nil
    }
}

public enum ArabicDigits {
    public static func normalize(_ s: String) -> String {
        var out = ""
        for ch in s {
            if let v = ch.unicodeScalars.first?.value, (0x0660...0x0669).contains(v) {
                out.append(Character(String(v - 0x0660)))
            } else if ch == "٫" { out.append(".") } else { out.append(ch) }
        }
        return out
    }
}
