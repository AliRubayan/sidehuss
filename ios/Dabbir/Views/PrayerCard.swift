import SwiftUI
import DabbirCore

/// Next prayer on top, the day's six times in a row underneath, the next one highlighted.
struct PrayerCard: View {
    let day: PrayerDay
    let now: Date

    var body: some View {
        let next = day.next(after: now)
        VStack(spacing: Space.s3) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("الصلاة الجاية").font(.ds(.caption)).foregroundStyle(Brand.mutedForeground)
                    Text(next?.label ?? "الفجر بكرة").font(.ds(.title)).foregroundStyle(Brand.foreground)
                }
                Spacer()
                if let next {
                    Text(day.time(next), format: .dateTime.hour().minute())
                        .font(.ds(.title)).monospacedDigit()
                        .foregroundStyle(Brand.prayer)
                        .environment(\.locale, Locale(identifier: "en_SA"))
                }
            }
            Divider().overlay(Brand.border)
            HStack {
                ForEach(Prayer.allCases, id: \.self) { p in
                    PrayerSlot(label: p.label, time: day.time(p), isNext: p == next)
                }
            }
        }
        .dsCard()
        .accessibilityElement(children: .combine)
    }
}

private struct PrayerSlot: View {
    let label: String
    let time: Date
    let isNext: Bool

    var body: some View {
        VStack(spacing: 2) {
            Text(label).font(.ds(.caption).weight(isNext ? .semibold : .regular))
            Text(time, format: .dateTime.hour(.defaultDigits(amPM: .omitted)).minute())
                .font(.ds(.caption)).monospacedDigit()
                .environment(\.locale, Locale(identifier: "en_SA"))
        }
        .foregroundStyle(isNext ? Brand.prayer : Brand.mutedForeground)
        .frame(maxWidth: .infinity)
    }
}
