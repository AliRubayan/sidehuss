import XCTest
@testable import DabbirCore

final class ReminderTests: XCTestCase {
    var cal: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "Asia/Riyadh")!
        return c
    }()

    /// 2026-11-28 (Saturday) at hh:mm, Riyadh, plus `days`.
    func t(_ hh: Int, _ mm: Int, days: Int = 0) -> Date {
        let base = cal.date(from: DateComponents(year: 2026, month: 11, day: 28, hour: hh, minute: mm))!
        return cal.date(byAdding: .day, value: days, to: base)!
    }

    func lunches(at hh: Int, _ mm: Int, days: [Int]) -> [LogEvent] { days.map { LogEvent(kind: .food, at: t(hh, mm, days: $0)) } }

    func testLearnsLunchTimeAndAsksAfterIt() {
        let p = ReminderPlanner(calendar: cal)
        let history = lunches(at: 13, 0, days: [-1, -2, -3, -4]) + lunches(at: 14, 0, days: [-5])
        let r = p.plan(now: t(9, 0), history: history, tasks: [], prayers: [], isPro: false)
        let lunch = r.first { $0.rule == .lunch }
        XCTAssertEqual(lunch?.at, t(13, 45), "median 13:00 + 45 min")
        XCTAssertEqual(lunch?.title, "تغدّيت؟")
    }

    func testNoHabitWithFewerThanThreeDays() {
        let p = ReminderPlanner(calendar: cal)
        let r = p.plan(now: t(9, 0), history: lunches(at: 13, 0, days: [-1, -2]), tasks: [], prayers: [], isPro: false)
        XCTAssertNil(r.first { $0.rule == .lunch })
    }

    func testAlreadyLoggedTodaySkipsIt() {
        let p = ReminderPlanner(calendar: cal)
        let history = lunches(at: 13, 0, days: [-1, -2, -3]) + [LogEvent(kind: .food, at: t(12, 30))]
        let r = p.plan(now: t(12, 40), history: history, tasks: [], prayers: [], isPro: false)
        XCTAssertNil(r.first { $0.rule == .lunch && cal.isDate($0.at, inSameDayAs: t(12, 0)) })
    }

    func testMovedOutOfPrayer() {
        let p = ReminderPlanner(calendar: cal)
        let dhuhr = t(13, 40)
        let r = p.plan(now: t(9, 0), history: lunches(at: 13, 0, days: [-1, -2, -3]), tasks: [], prayers: [dhuhr], isPro: false)
        XCTAssertEqual(r.first { $0.rule == .lunch }?.at, t(14, 0), "13:45 is in the prayer, moved to 20 min after the adhan")
    }

    func testQuietHoursDropHabits() {
        let p = ReminderPlanner(calendar: cal)
        let late = [-1, -2, -3].map { LogEvent(kind: .food, at: t(22, 50, days: $0)) }
        let r = p.plan(now: t(9, 0), history: late, tasks: [], prayers: [], isPro: false)
        XCTAssertNil(r.first { $0.rule == .dinner }, "22:50 + 45 min is after 23:00")
    }

    func testAtMostFourADayTasksFirst() {
        let p = ReminderPlanner(calendar: cal)
        let tasks = (0..<5).map { DueTask(title: "مهمة \($0)", due: t(15 + $0, 0), hasTime: true) }
        let history = lunches(at: 13, 0, days: [-1, -2, -3])
        let today = p.plan(now: t(8, 0), history: history, tasks: tasks, prayers: [], isPro: false)
            .filter { cal.isDate($0.at, inSameDayAs: t(8, 0)) }
        XCTAssertEqual(today.count, 4)
        XCTAssertTrue(today.allSatisfy { $0.rule == .task })
        XCTAssertEqual(today.first?.at, t(14, 0), "one hour before 15:00")
    }

    func testTaskWithoutTimeAtNine() {
        let p = ReminderPlanner(calendar: cal)
        let r = p.plan(now: t(8, 0), history: [], tasks: [DueTask(title: "التقرير", due: t(0, 0, days: 1), hasTime: false)], prayers: [], isPro: false)
        XCTAssertEqual(r.first?.at, t(9, 0, days: 1))
        XCTAssertEqual(r.first?.body, "اليوم")
    }

    func testEarlyTaskMovesToSix() {
        let p = ReminderPlanner(calendar: cal)
        let r = p.plan(now: t(20, 0), history: [], tasks: [DueTask(title: "رحلة", due: t(6, 30, days: 1), hasTime: true)], prayers: [], isPro: false)
        XCTAssertEqual(r.first?.at, t(6, 0, days: 1), "5:30 is quiet, said at 6:00 instead")
    }

    func testMidnightDeadlineTheEveningBefore() {
        let p = ReminderPlanner(calendar: cal)
        let r = p.plan(now: t(12, 0), history: [], tasks: [DueTask(title: "سلّم", due: t(0, 0, days: 1), hasTime: true)], prayers: [], isPro: false)
        XCTAssertEqual(r.first?.at, t(22, 30), "23:00 is quiet, so 22:30 the evening before")
        let r2 = p.plan(now: t(12, 0), history: [], tasks: [DueTask(title: "سلّم", due: t(2, 0, days: 1), hasTime: true)], prayers: [], isPro: false)
        XCTAssertEqual(r2.first?.at, t(22, 30), "1:00 is quiet and 6:00 is too late")
    }

    func testGymOnUsualWeekday() {
        let p = ReminderPlanner(calendar: cal)
        let gym = [-7, -14, -21].map { LogEvent(kind: .gym, at: t(18, 0, days: $0)) }
        let r = p.plan(now: t(9, 0), history: gym, tasks: [], prayers: [], isPro: false)
        XCTAssertEqual(r.first { $0.rule == .gym }?.at, t(19, 0))
    }

    func testMoneyOnlyForPro() {
        let p = ReminderPlanner(calendar: cal)
        let spent = [-1, -2, -3].map { LogEvent(kind: .expense, at: t(12, 0, days: $0)) }
        XCTAssertNil(p.plan(now: t(9, 0), history: spent, tasks: [], prayers: [], isPro: false).first { $0.rule == .money })
        XCTAssertEqual(p.plan(now: t(9, 0), history: spent, tasks: [], prayers: [], isPro: true).first { $0.rule == .money }?.at, t(21, 30))
    }

    func testThreeIgnoresMute() {
        let sent = [-1, -2, -3].map { SentReminder(rule: .lunch, at: t(13, 45, days: $0)) }
        XCTAssertEqual(ReminderPlanner.muted(sent: sent, history: [], now: t(9, 0)), [.lunch])
        let answered = [LogEvent(kind: .food, at: t(14, 0, days: -2))]
        XCTAssertEqual(ReminderPlanner.muted(sent: sent, history: answered, now: t(9, 0)), [])
        let p = ReminderPlanner(calendar: cal)
        let r = p.plan(now: t(9, 0), history: lunches(at: 13, 0, days: [-4, -5, -6]), tasks: [], prayers: [], muted: [.lunch], isPro: false)
        XCTAssertNil(r.first { $0.rule == .lunch })
    }

    func testMoneyTotalsAreExact() {
        XCTAssertEqual(Totals.money([0.1, 0.2]), 0.3)
        XCTAssertEqual(Totals.money([18.5, 12.25, 0.05]), 30.8)
        XCTAssertEqual(Totals.money([]), 0)
    }
}
