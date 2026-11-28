import SwiftUI
import DabbirCore

/// Next prayer on top, the day's six times in a row underneath, the next one in saffron.
struct PrayerCard: View {
    let day: PrayerDay
    let now: Date

    var body: some View {
        let next = day.next(after: now)
        VStack(spacing: 10) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("الصلاة الجاية").font(.readex(13)).foregroundStyle(Brand.soft)
                    Text(next?.label ?? "الفجر بكرة").font(.readex(22, .semibold)).foregroundStyle(Brand.ink)
                }
                Spacer()
                if let next {
                    Text(day.time(next), format: .dateTime.hour().minute())
                        .font(.readex(22, .bold)).monospacedDigit()
                        .foregroundStyle(Brand.saffron)
                        .environment(\.locale, Locale(identifier: "en_SA"))
                }
            }
            HStack {
                ForEach(Prayer.allCases, id: \.self) { p in
                    VStack(spacing: 2) {
                        Text(p.label).font(.readex(13, p == next ? .semibold : .regular))
                        Text(day.time(p), format: .dateTime.hour(.defaultDigits(amPM: .omitted)).minute())
                            .font(.readex(13)).monospacedDigit()
                            .environment(\.locale, Locale(identifier: "en_SA"))
                    }
                    .foregroundStyle(p == next ? Brand.saffron : Brand.soft)
                    .frame(maxWidth: .infinity)
                }
            }
        }
        .padding(14)
        .background(Brand.surface, in: RoundedRectangle(cornerRadius: Brand.cardRadius, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}
