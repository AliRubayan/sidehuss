import SwiftUI
import DabbirCore

/// A card for one filed item. Tap the badge to move it to another kind (the "fix in one tap").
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
        HStack(alignment: .center, spacing: Space.s3) {
            if item.kind == .task, let onToggleDone {
                Button(action: onToggleDone) {
                    Image(systemName: done ? "checkmark.circle.fill" : "circle")
                        .font(.title3)
                        .foregroundStyle(done ? Brand.task : Brand.mutedForeground)
                        .frame(width: 32, height: 32)
                        .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(done ? "رجّعها" : "تمّت")
                .sensoryFeedback(.success, trigger: done)
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(item.headline)
                    .font(.ds(.headline))
                    .foregroundStyle(done ? Brand.mutedForeground : Brand.foreground)
                    .strikethrough(done)
                if let sub = subtitle {
                    Text(sub).font(.ds(.caption)).foregroundStyle(Brand.mutedForeground).lineLimit(1)
                }
            }
            Spacer(minLength: Space.s1)
            if locked {
                Image(systemName: "lock.fill").font(.caption).foregroundStyle(Brand.brand)
                    .accessibilityLabel("الفلوس في برو")
            }
            badge
            if let onRemove {
                Button(action: onRemove) {
                    Image(systemName: "xmark").font(.caption.weight(.bold))
                        .foregroundStyle(Brand.mutedForeground)
                        .frame(width: 32, height: 32)
                        .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("احذفها")
            }
        }
        .dsCard(padding: Space.s3, dashed: draft)
    }

    private var subtitle: String? {
        var parts: [String] = []
        if item.kind == .task, let due = item.due { parts.append(DueText.say(due, time: item.time)) }
        if item.kind == .expense, let c = item.cat { parts.append(c.label) }
        if let said = item.said, !said.isEmpty { parts.append("«\(said)»") }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }

    @ViewBuilder private var badge: some View {
        if let onKind {
            Menu {
                ForEach(EntryKind.allCases.filter { $0 != item.kind }, id: \.self) { k in
                    Button(k.label) { onKind(k) }
                }
            } label: {
                KindBadge(kind: item.kind, showsChevron: true).frame(minHeight: 32)
            }
            .accessibilityLabel("النوع: \(item.kind.label). غيّره")
        } else {
            KindBadge(kind: item.kind)
        }
    }
}
