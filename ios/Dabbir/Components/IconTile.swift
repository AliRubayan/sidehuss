import SwiftUI

/// A small grey tile with an SF Symbol stroked in a category colour.
struct IconTile: View {
    let systemName: String
    var color: Color = Brand.foreground

    var body: some View {
        Image(systemName: systemName)
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(color)
            .frame(width: 32, height: 32)
            .background(Brand.secondary, in: .rect(cornerRadius: Radius.md))
            .accessibilityHidden(true)
    }
}

#Preview {
    HStack {
        IconTile(systemName: "fork.knife", color: Brand.food)
        IconTile(systemName: "dumbbell.fill", color: Brand.gym)
        IconTile(systemName: "checklist", color: Brand.task)
        IconTile(systemName: "banknote.fill", color: Brand.money)
    }
    .padding()
    .background(Brand.background)
}
