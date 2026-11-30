import XCTest
@testable import DabbirCore

final class QuotaTests: XCTestCase {
    private func decode<T: Decodable>(_ s: String, as: T.Type = T.self) throws -> T { try JSONDecoder().decode(T.self, from: Data(s.utf8)) }

    func testNoteResponseCarriesQuota() throws {
        let r: NoteResponse = try decode(#"{"items":[],"quota":{"tier":"plus","limit":100,"used":1,"left":99,"resets":1798000000000}}"#)
        XCTAssertEqual(r.quota, Quota(tier: .plus, limit: 100, left: 99, resets: Date(timeIntervalSince1970: 1_798_000_000)))
    }

    func testOldServerWithoutQuota() throws {
        let r: NoteResponse = try decode(#"{"items":[]}"#)
        XCTAssertNil(r.quota)
    }

    func testFreeHasNoResetDate() throws {
        let q: Quota = try decode(#"{"tier":"free","limit":10,"left":0,"resets":null}"#)
        XCTAssertTrue(q.usedUp); XCTAssertNil(q.resets); XCTAssertEqual(q.offer, .plans)
    }

    func testOffers() {
        XCTAssertEqual(Quota(tier: .plus, limit: 100, left: 0).offer, .upgradeToPro)
        let d = Date(timeIntervalSince1970: 1_800_000_000)
        XCTAssertEqual(Quota(tier: .pro, limit: 300, left: 0, resets: d).offer, .waitUntil(d))
    }

    func testRefusal() throws {
        let r: QuotaRefusal = try decode(#"{"error":"خلصت ملاحظاتك المجانية","code":"quota","quota":{"tier":"free","limit":10,"used":10,"left":0,"resets":null}}"#)
        XCTAssertEqual(r.code, "quota"); XCTAssertEqual(r.quota.tier, .free)
    }

    func testRoundTrip() throws {
        let q = Quota(tier: .pro, limit: 300, left: 12, resets: Date(timeIntervalSince1970: 1_800_000_000))
        XCTAssertEqual(try JSONDecoder().decode(Quota.self, from: JSONEncoder().encode(q)), q)
    }

    func testUnknownTierIsFreeAndLeftNeverNegative() throws {
        let q: Quota = try decode(#"{"tier":"gold","limit":5,"left":-3}"#)
        XCTAssertEqual(q.tier, .free); XCTAssertEqual(q.left, 0)
    }
}
