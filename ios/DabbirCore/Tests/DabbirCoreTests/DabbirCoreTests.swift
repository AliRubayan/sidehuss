import XCTest
@testable import DabbirCore

final class RoutedItemTests: XCTestCase {
    func testDecodesServerResponse() throws {
        let json = #"""
        {"items":[
          {"kind":"expense","amount":18,"what":"قهوة","cat":"coffee","said":"شريت قهوة بـ18","fixed":"money_not_food"},
          {"kind":"gym","exercise":"سكوات","sets":3,"reps":8,"kg":80,"said":"سكوات"},
          {"kind":"task","title":"تسليم التقرير","due":"2026-11-29","time":null,"said":"ذكرني"},
          {"kind":"food","what":"شاورما","kcal":650.4,"protein":30,"est":true,"said":"تغديت شاورما"},
          {"kind":"expense","amount":5,"cat":"not-a-cat"}
        ],"ver":"0.12.0"}
        """#
        let r = try JSONDecoder().decode(NoteResponse.self, from: Data(json.utf8))
        XCTAssertEqual(r.items.map(\.kind), [.expense, .gym, .task, .food, .expense])
        XCTAssertEqual(r.items[0].headline, "قهوة · 18 ريال")
        XCTAssertEqual(r.items[1].headline, "سكوات 3×8 · 80 كيلو")
        XCTAssertEqual(r.items[3].kcal, 650)
        XCTAssertEqual(r.items[3].headline, "شاورما · 650 سعرة تقريباً")
        XCTAssertNil(r.items[4].cat)
    }

    func testConvertFoodToMoneyKeepsThePrice() {
        let food = RoutedItem(kind: .food, said: "شريت قهوة بـ١٨", what: "قهوة")
        let money = food.converted(to: .expense)
        XCTAssertEqual(money.amount, 18)
        XCTAssertEqual(money.what, "قهوة")
    }

    func testPrice() {
        XCTAssertEqual(Money.price(in: "دفعت ٢٥ ريال بنزين"), 25)
        XCTAssertEqual(Money.price(in: "قهوة بـ18.5"), 18.5)
        XCTAssertNil(Money.price(in: "تغديت كبسة"))
    }
}

final class PrayerTests: XCTestCase {
    let riyadh = TimeZone(identifier: "Asia/Riyadh")!

    func date(_ s: String) -> Date {
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd HH:mm"; f.timeZone = riyadh
        return f.date(from: s)!
    }
    func hm(_ d: Date) -> Int {
        var c = Calendar(identifier: .gregorian); c.timeZone = riyadh
        let x = c.dateComponents([.hour, .minute], from: d); return x.hour! * 60 + x.minute!
    }

    func testRiyadhLateNovember() {
        let day = PrayerCalculator.day(for: date("2026-11-28 08:00"), latitude: 24.7136, longitude: 46.6753, timeZone: riyadh)
        let m = Prayer.allCases.map { hm(day.time($0)) }
        XCTAssertEqual(m, m.sorted(), "prayers in order")
        // Solar noon in Riyadh in late November is about 11:41
        XCTAssertTrue((11 * 60 + 37)...(11 * 60 + 46) ~= hm(day.time(.dhuhr)), "dhuhr \(hm(day.time(.dhuhr)))")
        XCTAssertTrue((4 * 60 + 50)...(5 * 60 + 10) ~= hm(day.time(.fajr)), "fajr \(hm(day.time(.fajr)))")
        XCTAssertTrue((16 * 60 + 55)...(17 * 60 + 15) ~= hm(day.time(.maghrib)), "maghrib \(hm(day.time(.maghrib)))")
        XCTAssertEqual(hm(day.time(.isha)) - hm(day.time(.maghrib)), 90)
        XCTAssertEqual(day.next(after: date("2026-11-28 12:30")), .asr)
        XCTAssertNil(day.next(after: date("2026-11-28 23:00")))
    }

    func testIshaIs120InRamadan() {
        // 1 Ramadan 1448 is expected around 8 Feb 2027; the 20th of Feb is safely inside it
        let d = date("2027-02-20 08:00")
        XCTAssertTrue(PrayerCalculator.isRamadan(d, timeZone: riyadh))
        let day = PrayerCalculator.day(for: d, latitude: 24.7136, longitude: 46.6753, timeZone: riyadh)
        XCTAssertEqual(hm(day.time(.isha)) - hm(day.time(.maghrib)), 120)
    }
}

final class LocalRouterTests: XCTestCase {
    func testBrandExampleSentence() {
        var cal = Calendar(identifier: .gregorian); cal.timeZone = TimeZone(identifier: "Asia/Riyadh")!
        let sat = cal.date(from: DateComponents(year: 2026, month: 11, day: 28, hour: 9))!
        let r = LocalRouter.route("شريت قهوة بـ18 ولعبت سكوات ثلاث جولات ثمانين كيلو وذكرني أسلم التقرير الأحد وتغديت شاورما", today: sat, calendar: cal)
        XCTAssertEqual(r.map(\.kind), [.expense, .gym, .task, .food])
        XCTAssertEqual(r[0].amount, 18); XCTAssertEqual(r[0].cat, .coffee); XCTAssertEqual(r[0].what, "قهوة")
        XCTAssertEqual(r[1].sets, 3); XCTAssertEqual(r[1].kg, 80); XCTAssertEqual(r[1].exercise, "سكوات")
        XCTAssertEqual(r[2].due, "2026-11-29")
        XCTAssertEqual(r[3].what, "شاورما")
    }

    func testAteWithPriceGivesFoodAndMoney() {
        let r = LocalRouter.route("تغديت مندي بـ٤٥")
        XCTAssertEqual(r.map(\.kind), [.food, .expense])
        XCTAssertEqual(r[1].amount, 45)
    }
}
