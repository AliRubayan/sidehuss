import SwiftUI
import DabbirCore

/// shadcn outline Badge with a coloured dot for the kind (food, gym, task, money).
struct KindBadge: View {
    let kind: EntryKind
    var showsChevron = false

    var body: some View {
        HStack(spacing: 6) {
            Circle().fill(Brand.color(kind)).frame(width: 6, height: 6)
            Text(kind.label)
            if showsChevron {
                Image(systemName: "chevron.down").font(.caption2.weight(.semibold)).foregroundStyle(Brand.mutedForeground)
            }
        }
        .font(.ds(.caption).weight(.medium))
        .foregroundStyle(Brand.foreground)
        .padding(.horizontal, Space.s2).padding(.vertical, 3)
        .overlay { RoundedRectangle(cornerRadius: Radius.md).strokeBorder(Brand.border, lineWidth: 1) }
    }
}

#Preview {
    HStack {
        ForEach(EntryKind.allCases, id: \.self) { KindBadge(kind: $0) }
    }
    .padding()
    .background(Brand.background)
}
