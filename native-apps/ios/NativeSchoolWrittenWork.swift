import Foundation

struct NativeWrittenWorkSchool: Decodable, Identifiable {
    let id: Int
    let name: String
    let role: String
    let member: Bool?

    var isLearnerMembership: Bool { id > 0 && !name.isEmpty && role == "learner" && member != false }
}

struct NativeSchoolWorkItem: Decodable, Identifiable {
    let id: Int
    let title: String
    let dueAt: String?
    let submittedAt: String?
    let reviewedAt: String?
}

struct NativeSchoolWorkPage: Decodable {
    let items: [NativeSchoolWorkItem]
    let next: Int?

    func isValid(after: Int?) -> Bool {
        var previous = after ?? 0
        guard items.count <= 20, next == nil || next == items.last?.id else { return false }
        for item in items {
            guard item.id > previous else { return false }
            previous = item.id
        }
        return true
    }
}

struct NativeSchoolWorkDetail: Decodable {
    struct Question: Decodable {
        let prompt: String
        let maxMarks: Int
    }

    let id: Int
    let title: String
    let dueAt: String?
    let questions: [Question]
    let receipt: NativeSchoolWorkReceipt?
    let previouslySubmitted: Bool

    func isValid(for assignment: Int) -> Bool {
        id == assignment && (1...15).contains(questions.count) && questions.allSatisfy {
            !$0.prompt.isEmpty && (1...25).contains($0.maxMarks)
        } && (receipt?.isValid(questionCount: questions.count) ?? true)
    }
}

struct NativeSchoolWorkReceipt: Decodable {
    struct Result: Decodable {
        struct Mark: Decodable {
            let awardedMarks: Double
            let maxMarks: Double
            let feedback: String
        }

        let awardedMarks: Double
        let maxMarks: Double
        let marks: [Mark]
    }

    let submittedAt: String
    let result: Result?

    func isValid(questionCount: Int) -> Bool {
        guard !submittedAt.isEmpty else { return false }
        guard let result = result else { return true }
        return result.maxMarks > 0 && result.awardedMarks >= 0 && result.awardedMarks <= result.maxMarks
            && result.marks.count == questionCount && result.marks.allSatisfy {
                $0.maxMarks > 0 && $0.awardedMarks >= 0 && $0.awardedMarks <= $0.maxMarks
            }
    }
}

enum NativeSchoolWrittenWork {
    static let answerLimit = 6000

    static func dueDate(_ iso: String, zone: TimeZone = .current, locale: Locale = .current) -> String {
        let parser = ISO8601DateFormatter()
        parser.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let value = parser.date(from: iso) else { return iso }
        let local = DateFormatter()
        local.locale = locale
        local.timeZone = zone
        local.dateStyle = .medium
        local.timeStyle = .short
        return local.string(from: value)
    }

    static func submission(_ answers: [String]) throws -> Data {
        let trimmed = answers.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
        guard (1...15).contains(trimmed.count), trimmed.allSatisfy({
            !$0.isEmpty && $0.utf16.count <= answerLimit && !$0.contains("\0")
        }) else { throw NSError(domain: "CABO", code: 400) }
        let payload = try JSONSerialization.data(withJSONObject: ["answers": trimmed], options: [.withoutEscapingSlashes])
        guard payload.count < 80_000 else { throw NSError(domain: "CABO", code: 400) }
        return payload
    }
}
