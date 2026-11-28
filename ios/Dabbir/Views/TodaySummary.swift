import SwiftUI
import DabbirCore

/// Today's totals in one row; only the kinds you used show up.
struct TodaySummary: View {
    let entries: [Entry]

    private struct Cell: Identifiable {
        let value: String
        let unit: String
        let color: Color
        var id: String { unit }
    }

    var body: some View {
        let cells = self.cells
        if !cells.isEmpty {
            HStack(spacing: Space.s2) {
                ForEach(cells) { c in
                    VStack(spacing: 0) {
                        Text(c.value).font(.ds(.title)).monospacedDigit().foregroundStyle(Brand.foreground)
                        HStack(spacing: Space.s1) {
                            Circle().fill(c.color).frame(width: 6, height: 6)
                            Text(c.unit).font(.ds(.caption)).foregroundStyle(Brand.mutedForeground)
                        }
                    }
                    .frame(maxWidth: .infinity)
                    .dsCard(padding: Space.s3)
                    .accessibilityElement(children: .combine)
                }
            }
            .padding(.top, Space.s1)
        }
    }

    private var cells: [Cell] {
        let kcal = entries.filter { $0.kind == .food }.compactMap(\.kcal).reduce(0, +)
        let spent = Totals.money(entries.filter { $0.kind == .expense }.compactMap(\.amount))
        let sets = entries.filter { $0.kind == .gym }.map { $0.sets ?? 1 }.reduce(0, +)
        let open = entries.filter { $0.kind == .task && !$0.done }.count
        let all: [Cell?] = [
            kcal > 0 ? Cell(value: kcal.formatted(), unit: "سعرة", color: Brand.food) : nil,
            spent > 0 ? Cell(value: Money.format(spent), unit: "ريال", color: Brand.money) : nil,
            sets > 0 ? Cell(value: sets.formatted(), unit: "جولة", color: Brand.gym) : nil,
            open > 0 ? Cell(value: open.formatted(), unit: "مهام باقية", color: Brand.task) : nil,
        ]
        return all.compactMap { $0 }
    }
}
