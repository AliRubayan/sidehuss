import SwiftUI
import WidgetKit

/// How the widgets are drawn: the app's own colours and its font, Arabic and right-to-left on every phone.
/// Two widgets only. «الصلاة الجاية»: small on the home screen; a line beside the date and a rectangle on the lock
/// screen. «يومك»: small and medium on the home screen; a ring on the lock screen.
///
/// Compiled into the app too (see `WidgetData.swift`), so nothing here may need the widget extension itself.
enum WidgetLook {
    static let card = Color(red: 23 / 255, green: 23 / 255, blue: 23 / 255)          // #171717
    static let fg = Color(red: 250 / 255, green: 250 / 255, blue: 250 / 255)         // #FAFAFA
    /// The quiet text. Said as the foreground made fainter and not as a grey of its own: when the phone tints its
    /// widgets it keeps how faint a thing is and throws its colour away.
    static let muted = fg.opacity(0.62)
    static let brand = Color(red: 245 / 255, green: 165 / 255, blue: 36 / 255)       // #F5A524
    static let gym = Color(red: 251 / 255, green: 113 / 255, blue: 133 / 255)        // #FB7185
    static let study = Color(red: 96 / 255, green: 165 / 255, blue: 250 / 255)       // #60A5FA
    static let salah = Color(red: 167 / 255, green: 139 / 255, blue: 250 / 255)      // #A78BFA

    enum Weight: String { case regular = "ReadexPro-Regular", semibold = "ReadexPro-SemiBold", bold = "ReadexPro-Bold" }
    /// Readex Pro at a size that does not grow with the phone's text size: a widget's box does not grow either.
    static func font(_ size: CGFloat, _ weight: Weight = .regular) -> Font { .custom(weight.rawValue, fixedSize: size) }

    /// Arabic words with 1 2 3 and Gregorian months, as the screens write, whatever the phone is set to.
    static let arabic = Locale(identifier: "ar_SA@calendar=gregorian;numbers=latn")
    /// Where a touch on a widget opens the app: the summary, which holds the day's rings and the prayer times.
    static let opens = URL(string: "dabbir://today")
}

extension View {
    /// Arabic, right to left, and the app's own way of writing numbers, on a phone set to any language.
    func dabbirWidget() -> some View {
        environment(\.layoutDirection, .rightToLeft).environment(\.locale, WidgetLook.arabic)
    }
}

/// «بعد 42 دقيقة», kept right by the phone itself as the minutes pass: the widget is not drawn again for it.
struct WidgetCountdown: View {
    let to: Date
    var body: some View {
        // hours and minutes, no seconds: "42 دقيقة", "ساعة واحدة و5 دقائق"
        let left = Text(.currentDate, format: .offset(to: to, allowedFields: [.hour, .minute], maxFieldCount: 2, sign: .never))
        Text("بعد \(left)")
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .multilineTextAlignment(.leading)
    }
}

/// One of the summary's rings.
struct WidgetRing: View {
    let value: Double
    let color: Color
    var size: CGFloat = 38
    var line: CGFloat = 5.5

    var body: some View {
        ZStack {
            Circle().stroke(color.opacity(0.18), lineWidth: line)
            if value > 0 {
                Circle().trim(from: 0, to: min(1, value))
                    .stroke(color, style: StrokeStyle(lineWidth: line, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .widgetAccentable()
            }
        }
        .padding(line / 2)
        .frame(width: size, height: size)
    }
}

/// The three rings in a row, each with its name under it, in the summary's order.
struct WidgetRings: View {
    let look: DayLook
    var size: CGFloat = 38
    var gap: CGFloat = 6

    var body: some View {
        HStack(alignment: .top, spacing: gap) {
            one("النادي", look.gym, WidgetLook.gym)
            one("المذاكرة", look.study, WidgetLook.study)
            one("الأكل", look.food, WidgetLook.brand)
        }
    }

    private func one(_ name: String, _ value: Double, _ color: Color) -> some View {
        VStack(spacing: 5) {
            WidgetRing(value: value, color: color, size: size, line: size > 40 ? 6 : 5.5)
            Text(name).font(WidgetLook.font(9.5, .semibold)).foregroundStyle(WidgetLook.muted).lineLimit(1).fixedSize()
        }
        .frame(maxWidth: .infinity)
    }
}

/// What a widget says when it has nothing of the person's to show yet.
struct WidgetHint: View {
    let title: String
    let text: String
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(WidgetLook.font(11, .semibold)).foregroundStyle(WidgetLook.muted)
            Spacer(minLength: 0)
            Text(text).font(WidgetLook.font(14, .semibold)).foregroundStyle(WidgetLook.fg).lineLimit(3).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

// MARK: «الصلاة الجاية»

struct PrayerSmallView: View {
    let look: PrayerLook?
    let hint: String

    var body: some View {
        if let look {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 6) {
                    Circle().fill(WidgetLook.salah).frame(width: 7, height: 7).widgetAccentable()
                    Text("الصلاة الجاية").font(WidgetLook.font(11, .semibold)).foregroundStyle(WidgetLook.muted)
                }
                Spacer(minLength: 0)
                Text(look.name).font(WidgetLook.font(29, .semibold)).foregroundStyle(WidgetLook.fg).lineLimit(1).minimumScaleFactor(0.7)
                Text(WidgetDay.clock(look.at)).font(WidgetLook.font(15, .semibold)).foregroundStyle(WidgetLook.fg)
                WidgetCountdown(to: look.at).font(WidgetLook.font(11)).foregroundStyle(WidgetLook.muted).padding(.top, 1)
                if let from = look.from, from < look.at {
                    // from the prayer before to this one, filled by the phone itself as the time passes
                    ProgressView(timerInterval: from...look.at, countsDown: false, label: { EmptyView() }, currentValueLabel: { EmptyView() })
                        .progressViewStyle(.linear)
                        .tint(WidgetLook.salah)
                        .widgetAccentable()
                        .padding(.top, 9)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        } else {
            WidgetHint(title: "الصلاة الجاية", text: hint)
        }
    }
}

/// The lock screen's rectangle.
struct PrayerRectView: View {
    let look: PrayerLook?
    let hint: String

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text("الصلاة الجاية").font(WidgetLook.font(11, .semibold)).opacity(0.75)
            if let look {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(look.name).font(WidgetLook.font(17, .semibold)).lineLimit(1).widgetAccentable()
                    Spacer(minLength: 0)
                    Text(WidgetDay.clock(look.at)).font(WidgetLook.font(14)).lineLimit(1)
                }
                WidgetCountdown(to: look.at).font(WidgetLook.font(11)).opacity(0.75)
            } else {
                Text(hint).font(WidgetLook.font(12)).lineLimit(2).minimumScaleFactor(0.8)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

/// The line beside the date on the lock screen. The phone writes it in its own font.
struct PrayerInlineView: View {
    let look: PrayerLook?
    var body: some View {
        // Said as it stands (`verbatim`), name first: «الفجر 4:57 ص». Put together as a phrase to be translated, the
        // phone fences off each of the two pieces, finds no Arabic letter outside the fences, lays the line out left
        // to right, and the time comes before the name.
        if let look { Text(verbatim: "\(look.name) \(WidgetDay.clock(look.at))") } else { Text(verbatim: "دبّر") }
    }
}

// MARK: «يومك»

struct DaySmallView: View {
    let look: DayLook?
    let hint: String

    var body: some View {
        if let look {
            VStack(alignment: .leading, spacing: 0) {
                Text("يومك").font(WidgetLook.font(11, .semibold)).foregroundStyle(WidgetLook.muted)
                WidgetRings(look: look).padding(.top, 9)
                Spacer(minLength: 0)
                Text("الحين").font(WidgetLook.font(10)).foregroundStyle(WidgetLook.muted)
                Text(look.title).font(WidgetLook.font(13, .semibold)).foregroundStyle(WidgetLook.fg).lineLimit(1).minimumScaleFactor(0.85)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        } else {
            WidgetHint(title: "يومك", text: hint)
        }
    }
}

struct DayMediumView: View {
    let look: DayLook?
    let hint: String

    var body: some View {
        if let look {
            HStack(alignment: .center, spacing: 14) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("الحين").font(WidgetLook.font(11, .semibold)).foregroundStyle(WidgetLook.muted)
                    Text(look.title).font(WidgetLook.font(23, .semibold)).foregroundStyle(WidgetLook.fg).lineLimit(2).minimumScaleFactor(0.65)
                    if !look.sub.isEmpty {
                        // two lines: «شيك على مهامك، وفرّغ راسك لبكرة» does not fit on one beside the rings
                        Text(look.sub).font(WidgetLook.font(12)).foregroundStyle(WidgetLook.muted).lineLimit(2).minimumScaleFactor(0.85)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                WidgetRings(look: look, size: 44, gap: 10).frame(width: 164)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            WidgetHint(title: "يومك", text: hint)
        }
    }
}

/// The lock screen's ring: the three rings as one number. No money, no weight, nothing of Health's.
struct DayCircleView: View {
    let look: DayLook?
    /// Behind the ring. In a widget this is the phone's own backing for lock-screen widgets.
    var backed = true

    var body: some View {
        let percent = look?.percent ?? 0
        ZStack {
            if backed { AccessoryWidgetBackground() }
            Circle().stroke(Color.primary.opacity(0.25), lineWidth: 5).padding(5.5)
            if percent > 0 {
                Circle().trim(from: 0, to: min(1, Double(percent) / 100))
                    .stroke(Color.primary, style: StrokeStyle(lineWidth: 5, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .padding(5.5)
                    .widgetAccentable()
            }
            VStack(spacing: 0) {
                Text(look == nil ? "–" : "\(percent)%").font(WidgetLook.font(15, .semibold)).environment(\.layoutDirection, .leftToRight)
                Text("يومك").font(WidgetLook.font(8.5)).opacity(0.8)
            }
        }
    }
}
