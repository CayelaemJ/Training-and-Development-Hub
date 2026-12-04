import SwiftUI

struct NativeSchoolWrittenWorkView: View {
    @ObservedObject var session: NativeSession
    @State private var schools: [NativeWrittenWorkSchool]?
    @State private var busy = false
    @State private var failed = false

    var body: some View {
        List {
            if busy { ProgressView("Loading your schools…") }
            if failed {
                Text("Your schools could not be loaded. Check your connection and try again.")
                Button("Try again") { Task { await load() } }.frame(minHeight: 48)
            }
            if schools?.isEmpty == true {
                Text("No school has enrolled this account as a learner yet.")
            }
            ForEach(schools ?? []) { school in
                NavigationLink(destination: NativeSchoolWrittenAssignmentsView(session: session, school: school)) {
                    Text(school.name).frame(minHeight: 48)
                }
            }
        }
        .navigationTitle("School written exams")
        .task { if schools == nil { await load() } }
    }

    @MainActor private func load() async {
        guard !busy else { return }
        busy = true
        failed = false
        defer { busy = false }
        do { schools = try await session.fetchWrittenWorkSchools() }
        catch is CancellationError { }
        catch { failed = true }
    }
}

private struct NativeSchoolWrittenAssignmentsView: View {
    @ObservedObject var session: NativeSession
    let school: NativeWrittenWorkSchool
    @State private var assignments: [NativeSchoolWorkItem] = []
    @State private var next: Int?
    @State private var loaded = false
    @State private var busy = false
    @State private var failed = false

    var body: some View {
        List {
            if busy { ProgressView("Loading exams…") }
            if failed {
                Text("Exams could not be loaded. Check your connection and try again.")
                Button("Try again") { Task { await load(after: next) } }.frame(minHeight: 48)
            }
            if loaded && assignments.isEmpty { Text("Your school has assigned no written exams yet.") }
            ForEach(assignments) { assignment in
                NavigationLink(destination: NativeSchoolWrittenAssignmentView(session: session,
                    school: school.id, assignment: assignment.id)) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(assignment.title)
                        if let due = assignment.dueAt { Text("Due \(NativeSchoolWrittenWork.dueDate(due))").font(.footnote) }
                        if assignment.reviewedAt != nil { Text("Marked by your school").font(.footnote) }
                        else if assignment.submittedAt != nil { Text("Submitted · Waiting for marking").font(.footnote) }
                    }
                    .frame(minHeight: 48)
                }
            }
            if let next = next, !failed {
                Button("Load more exams") { Task { await load(after: next) } }.frame(minHeight: 48).disabled(busy)
            }
        }
        .navigationTitle(school.name)
        .task { if !loaded { await load(after: nil) } }
        .refreshable { await load(after: nil) }
    }

    @MainActor private func load(after: Int?) async {
        guard !busy else { return }
        busy = true
        failed = false
        defer { busy = false }
        do {
            let page = try await session.fetchSchoolWrittenWork(school: school.id, after: after)
            if after == nil { assignments = page.items }
            else { assignments.append(contentsOf: page.items) }
            next = page.next
            loaded = true
        } catch is CancellationError { }
        catch { failed = true }
    }
}

private struct NativeSchoolWrittenAssignmentView: View {
    @ObservedObject var session: NativeSession
    let school: Int
    let assignment: Int
    @Environment(\.dismiss) private var dismiss
    @State private var work: NativeSchoolWorkDetail?
    @State private var receipt: NativeSchoolWorkReceipt?
    @State private var answers: [String] = []
    @State private var busy = false
    @State private var message: String?
    @State private var checkSubmission = false
    @State private var confirmDiscard = false

    private var hasDraft: Bool { answers.contains { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty } }

    var body: some View {
        Form {
            if busy { ProgressView("Working with your school…") }
            if let message = message { Text(message) }
            if let work = work {
                Section {
                    Text(work.title).font(.headline).accessibilityAddTraits(.isHeader)
                    if let due = work.dueAt { Text("Due \(NativeSchoolWrittenWork.dueDate(due))").foregroundColor(.secondary) }
                }
                if let receipt = receipt {
                    Section {
                        if let result = receipt.result {
                            Text("Marked by your school · \(result.awardedMarks.formatted()) of \(result.maxMarks.formatted()) marks")
                                .accessibilityAddTraits(.isHeader)
                            ForEach(result.marks.indices, id: \.self) { index in
                                let mark = result.marks[index]
                                Text("Question \(index + 1) · \(mark.awardedMarks.formatted()) of \(mark.maxMarks.formatted()) marks")
                                Text(mark.feedback).foregroundColor(.secondary)
                            }
                        } else {
                            Text("Submitted. Your school will mark your answers.")
                            Button("Refresh marking status") { Task { await load() } }.frame(minHeight: 48).disabled(busy)
                        }
                    }
                } else if work.previouslySubmitted {
                    Text("You already submitted this exam. Ask your school if you need a copy of your result.")
                } else {
                    ForEach(work.questions.indices, id: \.self) { index in
                        let question = work.questions[index]
                        Section("Question \(index + 1) · \(question.maxMarks) marks") {
                            Text(question.prompt)
                            TextEditor(text: Binding(get: { answers.indices.contains(index) ? answers[index] : "" }, set: { value in
                                if answers.indices.contains(index), value.utf16.count <= NativeSchoolWrittenWork.answerLimit {
                                    answers[index] = value
                                }
                            }))
                            .frame(minHeight: 100)
                            .accessibilityLabel("Answer \(index + 1): \(question.prompt)")
                            .accessibilityHint("Up to 6000 characters")
                            .disabled(busy)
                        }
                    }
                    Button("Send answers to my school") { Task { await send() } }
                        .frame(minHeight: 48)
                        .disabled(busy || answers.count != work.questions.count || answers.contains {
                            $0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                        })
                    if checkSubmission {
                        Button("Check submission status") { Task { await load() } }.frame(minHeight: 48).disabled(busy)
                    }
                }
            } else if message != nil {
                Button("Try again") { Task { await load() } }.frame(minHeight: 48).disabled(busy)
            }
        }
        .navigationTitle("Written exam")
        .navigationBarBackButtonHidden(hasDraft || busy)
        .toolbar {
            ToolbarItem(placement: .navigationBarLeading) {
                if hasDraft {
                    Button("Back") { confirmDiscard = true }.disabled(busy)
                }
            }
        }
        .confirmationDialog("Leave this exam?", isPresented: $confirmDiscard, titleVisibility: .visible) {
            Button("Leave exam", role: .destructive) { answers = []; dismiss() }
            Button("Keep writing", role: .cancel) { }
        } message: {
            Text("Your unsent answers will be cleared from this device.")
        }
        .task { if work == nil { await load() } }
    }

    @MainActor private func load() async {
        guard !busy else { return }
        busy = true
        message = nil
        defer { busy = false }
        do {
            let refreshed = try await session.fetchSchoolWrittenAssignment(school: school, assignment: assignment)
            if receipt != nil && refreshed.receipt == nil { throw NSError(domain: "CABO", code: 502) }
            if refreshed.receipt != nil || refreshed.previouslySubmitted { answers = []; checkSubmission = false }
            else if work == nil { answers = Array(repeating: "", count: refreshed.questions.count) }
            else if checkSubmission { message = "Your school has no submission yet. Your answers are still here." }
            work = refreshed
            receipt = refreshed.receipt
        } catch is CancellationError { }
        catch { message = "Exam status could not be loaded. Check your connection and try again." }
    }

    @MainActor private func send() async {
        guard !busy, receipt == nil else { return }
        guard (try? NativeSchoolWrittenWork.submission(answers)) != nil else {
            message = "Shorten your answers and remove unsupported characters before submitting."
            return
        }
        busy = true
        message = nil
        checkSubmission = true
        defer { busy = false }
        do {
            receipt = try await session.submitSchoolWrittenWork(school: school, assignment: assignment, answers: answers)
            answers = []
            checkSubmission = false
        } catch is CancellationError { }
        catch { message = "We could not confirm your submission. Check your connection or deadline, then retry with the same answers." }
    }
}
