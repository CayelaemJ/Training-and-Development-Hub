import Foundation
import XCTest
@testable import CABOLearningHub

final class NativeSchoolWrittenWorkTests: XCTestCase {
    func testMembershipsRequireAnActualLearnerRole() throws {
        let data = Data("""
        [{"id":2,"name":"Fixture School","role":"learner"},
         {"id":3,"name":"Test College","role":"owner"},
         {"id":4,"name":"Other School","role":"learner","member":false}]
        """.utf8)
        let schools = try JSONDecoder().decode([NativeWrittenWorkSchool].self, from: data)
        XCTAssertEqual(schools.filter(\.isLearnerMembership).map(\.id), [2])
    }

    func testPendingReceiptDoesNotProvideMarks() throws {
        let data = Data("""
        {"id":9,"title":"Fractions check","questions":[{"prompt":"Explain a half.","maxMarks":2}],
         "receipt":{"submittedAt":"2026-12-04T12:00:00Z","result":null},"previouslySubmitted":false}
        """.utf8)
        let work = try JSONDecoder().decode(NativeSchoolWorkDetail.self, from: data)
        XCTAssertTrue(work.isValid(for: 9))
        XCTAssertFalse(work.isValid(for: 90))
        XCTAssertNotNil(work.receipt)
        XCTAssertNil(work.receipt?.result)
    }

    func testPaginationRejectsRepeatedOrInvalidCursors() throws {
        let data = Data(#"{"items":[{"id":9,"title":"Fractions check"}],"next":9}"#.utf8)
        let page = try JSONDecoder().decode(NativeSchoolWorkPage.self, from: data)
        XCTAssertTrue(page.isValid(after: nil))
        XCTAssertFalse(page.isValid(after: 9))
    }

    func testSubmissionChecksJSEncodedSizeAndUTF16Length() throws {
        let encoded = try NativeSchoolWrittenWork.submission(["  One half\n"])
        let payload = try XCTUnwrap(JSONSerialization.jsonObject(with: encoded) as? [String: [String]])
        XCTAssertEqual(payload["answers"], ["One half"])
        XCTAssertThrowsError(try NativeSchoolWrittenWork.submission(["  "]))
        XCTAssertThrowsError(try NativeSchoolWrittenWork.submission(["1\0"]))
        XCTAssertThrowsError(try NativeSchoolWrittenWork.submission([String(repeating: "😀", count: 3001)]))
        XCTAssertThrowsError(try NativeSchoolWrittenWork.submission(Array(repeating: String(repeating: "é", count: 6000), count: 15)))
    }

    func testDeadlineNearMidnightDisplaysTheLocalDayAndTime() throws {
        let zone = try XCTUnwrap(TimeZone(identifier: "Africa/Johannesburg"))
        let local = NativeSchoolWrittenWork.dueDate("2026-12-04T22:30:00.000Z", zone: zone, locale: Locale(identifier: "en_GB"))
        XCTAssertTrue(local.contains("5 Dec"), local)
        XCTAssertTrue(local.contains("00:30"), local)
    }
}
