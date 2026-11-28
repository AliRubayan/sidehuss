import SwiftUI
import DabbirCore

/// A card for one filed item. Tap the chip to move it to another kind (the "fix in one tap").
struct ItemCard: View {
    let item: RoutedItem
    var draft = false
    /// A money card on the free plan: shown with a lock, saved only with Pro.
    var locked = false
    var onKind: ((EntryKind) -> Void)? = nil
    var onRemove: (() -> Void)? = nil
    var onToggleDone: (() -> Void)? = nil
    var done = false

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            if item.kind == .task, let onToggleDone {
                Button(action: onToggleDone) {
                    Image(systemName: done ? "checkmark.circle.fill" : "circle")
                        .font(.system(size: 22))
                        .foregroundStyle(done ? Brand.saffron : Brand.soft)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(done ? "رجّعها" : "تمّت")
            }
            VStack(alignment: .leading, spacing: 3) {
                Text(item.headline)
                    .font(.readex(17, .semibold))
                    .foregroundStyle(Brand.ink)
                    .strikethrough(done)
                if let sub = subtitle {
                    Text(sub).font(.readex(13)).foregroundStyle(Brand.soft).lineLimit(1)
                }
            }
            Spacer(minLength: 6)
            if locked {
                Image(systemName: "lock.fill").font(.system(size: 13)).foregroundStyle(Brand.saffron)
                    .accessibilityLabel("الفلوس في برو")
            }
            chip
            if let onRemove {
                Button(action: onRemove) {
                    Image(systemName: "xmark").font(.system(size: 13, weight: .bold)).foregroundStyle(Brand.soft)
                        .frame(width: 32, height: 32)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("احذفها")
            }
        }
        .padding(.horizontal, 14).padding(.vertical, 12)
        .background(Brand.card, in: RoundedRectangle(cornerRadius: Brand.cardRadius, style: .continuous))
        .overlay {
            if draft { RoundedRectangle(cornerRadius: Brand.cardRadius, style: .continuous).strokeBorder(Brand.line, style: StrokeStyle(lineWidth: 1, dash: [5, 4])) }
        }
    }

    private var subtitle: String? {
        var parts: [String] = []
        if item.kind == .task, let due = item.due { parts.append(DueText.say(due, time: item.time)) }
        if item.kind == .expense, let c = item.cat { parts.append(c.label) }
        if let said = item.said, !said.isEmpty { parts.append("«\(said)»") }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }

    @ViewBuilder private var chip: some View {
        let label = Text(item.kind.label)
            .font(.readex(13, .semibold))
            .foregroundStyle(Brand.night)
            .padding(.horizontal, 10).padding(.vertical, 4)
            .background(Brand.chip(item.kind), in: Capsule())
        if let onKind {
            Menu {
                ForEach(EntryKind.allCases.filter { $0 != item.kind }, id: \.self) { k in
                    Button(k.label) { onKind(k) }
                }
            } label: { label }
            .accessibilityLabel("النوع: \(item.kind.label). غيّره")
        } else {
            label
        }
    }
}

enum DueText {
    static func say(_ day: String, time: String?) -> String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        guard let d = f.date(from: day) else { return day }
        let cal = Calendar.current
        var s: String
        if cal.isDateInToday(d) { s = "اليوم" }
        else if cal.isDateInTomorrow(d) { s = "بكرة" }
        else {
            let w = DateFormatter()
            w.calendar = Calendar(identifier: .gregorian)
            w.locale = Locale(identifier: "ar")
            w.dateFormat = "EEEE d/M"
            s = w.string(from: d)
        }
        if let time { s += " \(time)" }
        return s
    }
}
