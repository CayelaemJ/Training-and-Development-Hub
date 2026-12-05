import assert from "node:assert/strict";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const base = process.env.CABO_UI_TEST_URL ?? "http://127.0.0.1:5180";
const browser = await chromium.launch({
  headless: true,
  ...(process.env.CABO_CHROMIUM_PATH ? {
    executablePath: process.env.CABO_CHROMIUM_PATH,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  } : {}),
});
const actions = [
  ["Continue learning", "/materials"],
  ["Ask for help", "/learner-success"],
  ["Practise a topic", "/quizzes"],
  ["View my homework", "/homework"],
  ["See my progress", "/education-reports"],
  ["Contact my teacher", "/class-chat"],
];
const assignment = {
  id: 30,
  title: "Compare two fractions",
  category: "assignment",
  subject: "Mathematics",
  term: "Term 4",
  year: 2026,
  dueAt: "2026-12-11T12:00:00Z",
  instructions: "Draw a number line and explain your answer.",
};
const familyMessage = "Ask your child to draw two ways to show one half.";
const supportTicket = {
  id: 44, organizationId: 501, courseId: 4, status: "in_progress", concept: "Fractions practice",
  question: "Your teacher assigned extra practice.", attempted: "", version: 1, assignedTo: "headmaster-fixture",
  reviewAt: null, outcome: null, feedback: null, createdAt: "2026-12-04T12:00:00Z", updatedAt: "2026-12-04T12:00:00Z",
};

async function fixture(role, viewport, { withFamily = false } = {}) {
  const context = await browser.newContext({ viewport, serviceWorkers: "block", reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  const failures = new Set();
  let writtenReceipt = null;
  let markPublished = false;
  let authoredExam = null;
  let dailySupportEnabled = false;
  let familyUpdate = null;
  page.on("pageerror", (error) => errors.push(error.message));
  await context.route("https://fonts.googleapis.com/**", route => route.abort());
  await context.route("**/api/**", route => {
    const url = new URL(route.request().url());
    requests.push(url.pathname);
    if (url.pathname === "/api/organizations/501/written-work/30" && route.request().method() === "POST") {
      if (failures.has("submit-written-work")) {
        return route.fulfill({ status: 503, json: { error: "Your answers could not be sent yet. Try again." } });
      }
      assert.deepEqual(route.request().postDataJSON(), { answers: ["These fractions have a common denominator."] });
      writtenReceipt = { submittedAt: "2026-12-03T12:00:00Z", reviewedAt: null, result: null };
      return route.fulfill({ status: 201, json: writtenReceipt });
    }
    if (url.pathname === "/api/organizations/503/academic/written-marks/30/publish") {
      assert.deepEqual(route.request().postDataJSON(), {
        reason: "Checked the converted written mark.", expectedMarks: 40, assessmentMax: 50,
      });
      markPublished = true;
      return route.fulfill({ status: 201, json: { gradeId: 17, marks: 40 } });
    }
    if (url.pathname === "/api/organizations/501/written-exam-library" && route.request().method() === "POST") {
      const { requestKey, ...draft } = route.request().postDataJSON();
      assert.match(requestKey, /^[a-f0-9-]{36}$/);
      assert.deepEqual(draft, {
        title: "Fractions, written by the educator", difficulty: "intermediate",
        questions: [{ type: "short_answer", prompt: "Explain how to make an equivalent fraction.", maxMarks: 5,
          rubric: "Award marks for multiplying both numbers equally.", referenceAnswer: "Multiply both by two." }],
      });
      authoredExam = { id: 125, title: draft.title, schoolId: 501 };
      return route.fulfill({ status: 201, json: authoredExam });
    }
    if (url.pathname === "/api/organizations/501/assignments" && route.request().method() === "POST") {
      assert.deepEqual(route.request().postDataJSON(), { groupId: 4, examId: 125 });
      return route.fulfill({ status: 201, json: { id: 91 } });
    }
    if (url.pathname === "/api/organizations/501/support/recommendations/schedule" && route.request().method() === "POST") {
      if (failures.has("daily-support")) return route.fulfill({ status: 409, json: { error: "School data clearance is pending." } });
      const input = route.request().postDataJSON();
      assert.deepEqual(input, { courseId: 4, academicYear: 2026, enabled: !dailySupportEnabled });
      dailySupportEnabled = input.enabled;
      return route.fulfill({ status: 204 });
    }
    if (url.pathname === "/api/organizations/501/support/44/family-update" && route.request().method() === "POST") {
      const input = route.request().postDataJSON();
      if (input.action === "publish") {
        assert.match(input.requestKey, /^[a-f0-9-]{36}$/);
        assert.equal(input.message, familyMessage);
        familyUpdate = { message: familyMessage, publishedAt: "2026-12-04T12:00:00Z" };
      } else {
        assert.deepEqual(input, { action: "withdraw" });
        familyUpdate = null;
      }
      return route.fulfill({ status: 204 });
    }
    if (failures.has(url.pathname)) return route.fulfill({ status: 503, json: { error: "Try again shortly." } });
    const data = {
      "/api/auth/user": { user: { id: role + "-fixture", firstName: "Synthetic", lastName: "Tester" } },
      "/api/me/profile": {},
      "/api/organization-invitations": [],
      "/api/guardian/children": [],
      "/api/guardian/verified-children": withFamily
        ? [{ learnerId: "synthetic-child", learnerName: "Synthetic Child", organizationId: 501,
          organization: "Synthetic School", grade: "7", academicYear: 2026 }] : [],
      "/api/guardian/progress/synthetic-child": {
        learnerName: "Synthetic Child", organization: "Synthetic School", grade: "7", year: 2026,
        familyUpdates: withFamily ? [{ id: 1, message: familyMessage, publishedAt: "2026-12-04T12:00:00Z" }] : [],
        overall: { current: null, previous: null, change: null, trend: "not_enough_data", terms: [] },
        attendance: { recordedDays: 0, rate: null, recentRate: null }, subjects: [], recentResults: [],
        outlook: { status: "not_enough_data", reasons: [] }, highlights: { strongest: [], mostImproved: [], focusAreas: [] },
        method: { minCohortForComparison: 5, thresholds: { trendStep: 5, subjectSupportBelow: 50, attendanceSupportBelow: 75 },
          notAPrediction: "Class trends describe published results." },
      },
      "/api/materials": [],
      "/api/written-exams": [],
      "/api/my-assignments": [],
      "/api/my-assignment-results": [],
      "/api/learning-tools/capabilities": { quizGeneration: false, writtenExamGeneration: false, writtenMarking: false },
      "/api/portal/me": { role, summary: { milestones: 3 }, cards: [{ href: "/admissions", label: "Admissions" }] },
      "/api/organizations": [
        { id: 501, name: "Synthetic School", role: role === "headmaster" ? "owner" : "learner" },
        { id: 502, name: "Second Synthetic School", role: "learner" },
        { id: 503, name: "Unrelated Staff School", role: "teacher" },
      ],
      "/api/organizations/501/written-exam-library": { items: authoredExam ? [authoredExam] : [], next: null },
      "/api/organizations/501/members": [],
      "/api/organizations/501/groups": [{ id: 4, name: "Synthetic learner group" }],
      "/api/organizations/501/dashboard": {},
      "/api/organizations/501/submissions": [],
      "/api/organizations/501/invitations": [],
      "/api/organizations/501/support/options": { role: role === "headmaster" ? "owner" : "learner",
        dailySupportChecksAvailable: role === "headmaster", courses: [{ id: 4, name: "Mathematics", level: "7" }] },
      "/api/organizations/501/support": { items: role === "headmaster" ? [supportTicket] : [], nextCursor: null },
      "/api/organizations/501/support/44": { ticket: supportTicket, staff: true, owner: false, canShareFamilyUpdate: true,
        origin: "educator_plan", publishedResults: [], educators: [], history: [] },
      "/api/organizations/501/support/44/family-update": { current: familyUpdate },
      "/api/organizations/501/support/recommendations/alert": { pending: { courseId: 4, academicYear: 2026 } },
      "/api/organizations/501/support/recommendations/schedule": { available: true, canManage: role === "headmaster",
        enabled: dailySupportEnabled, calendarActive: dailySupportEnabled, clearanceReady: dailySupportEnabled, lastCompletedAt: null, retrying: false },
      "/api/organizations/501/support/recommendations": { items: [], nextCursor: null },
      "/api/organizations/501/written-submissions": { items: [], next: null },
      "/api/organizations/501/academic": { courses: [], periods: [], settings: null },
      "/api/organizations/501/academic/assessments": [],
      "/api/organizations/501/academic/my-report": { results: [], assessments: [] },
      "/api/organizations/503/academic": { courses: [], periods: [], settings: null },
      "/api/organizations/503/academic/assessments": [],
      "/api/organizations/503/academic/my-report": { results: [], assessments: [] },
      "/api/organizations/503/academic/reports": { resultCount: 0, averageScore: null, results: [] },
      "/api/organizations/503/academic/pending-exams": [],
      "/api/organizations/503/academic/pending-written-marks": {
        items: markPublished ? [] : [{ id: 30, title: "Written exercise", learnerId: "fictional-learner",
          awardedMarks: 8, maxMarks: 10, proposedMarks: 40, assessmentMax: 50 }], next: null,
      },
      "/api/organizations/501/academic/my-homework": url.searchParams.has("before")
        ? { items: [{ ...assignment, id: 11, title: "Make a shape chart", dueAt: null, instructions: null }], nextBefore: null }
        : { items: [assignment], nextBefore: assignment.id },
      "/api/organizations/502/academic/my-homework": { items: [], nextBefore: null },
      "/api/organizations/501/written-work": {
        items: [{ id: 30, title: assignment.title, dueAt: null, submittedAt: writtenReceipt?.submittedAt, reviewedAt: null }],
        next: null,
      },
      "/api/organizations/501/written-work/30": {
        id: 30, title: assignment.title, dueAt: null, receipt: writtenReceipt, previouslySubmitted: false,
        questions: [{ prompt: "How do you compare these fractions?", maxMarks: 10 }],
      },
    }[url.pathname];
    return route.fulfill(data === undefined ? { status: 404, json: {} } : { status: 200, json: data });
  });
  return { context, page, errors, requests, failures };
}

try {
  const { context, page, errors, requests, failures } = await fixture("learner", { width: 390, height: 844 });
  await page.goto(base);
  await page.getByRole("heading", { name: "My learning space" }).waitFor();
  const main = page.getByRole("main");
  for (const [label, href] of actions) {
    assert.equal(await main.getByRole("link", { name: new RegExp(label) }).getAttribute("href"), href);
  }
  assert.equal(requests.filter(path => path === "/api/portal/me").length, 1);
  assert.equal(await main.getByRole("link", { name: "Admissions" }).count(), 0);
  await main.getByRole("button", { name: "Simple view" }).click();
  await main.getByRole("link", { name: "Admissions" }).waitFor();
  assert.equal(await main.getByRole("button", { name: "Simple view" }).getAttribute("aria-pressed"), "false");

  const nav = page.getByRole("navigation", { name: "Mobile primary navigation" });
  const menu = nav.getByRole("button", { name: "All pages" });
  await menu.click();
  await page.getByRole("button", { name: "Close navigation" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Close navigation" }).evaluate(el => el === document.activeElement), true);
  await page.keyboard.press("Escape");
  assert.equal(await menu.getAttribute("aria-expanded"), "false");
  assert.equal(await menu.evaluate(el => el === document.activeElement), true);

  await context.setOffline(true);
  await page.getByRole("status").filter({ hasText: "You’re offline." }).waitFor();
  await context.setOffline(false);
  await page.getByText("You’re offline.", { exact: false }).waitFor({ state: "hidden" });

  failures.add("/api/organizations/501/academic/my-homework");
  await main.getByRole("link", { name: /View my homework/ }).click();
  await page.getByRole("heading", { name: "My homework" }).waitFor();
  assert.equal(await main.evaluate(el => el === document.activeElement), true);
  await page.getByRole("alert").getByText("Try again shortly.").waitFor();
  failures.clear();
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByRole("heading", { name: assignment.title }).waitFor();
  await page.getByText(assignment.instructions, { exact: true }).waitFor();
  assert.equal(await page.getByLabel("School", { exact: true }).locator("option").count(), 2);
  await page.getByRole("button", { name: "Load more homework" }).click();
  await page.getByRole("heading", { name: "Make a shape chart" }).waitFor();
  await page.getByLabel("School", { exact: true }).selectOption("502");
  await page.getByText("There is no homework for your subjects yet.").waitFor();
  assert.equal(await page.getByRole("heading", { name: assignment.title }).count(), 0);

  const quickJump = page.getByRole("button", { name: "Quick jump to a page" });
  await quickJump.focus();
  await page.keyboard.press("Control+k");
  const search = page.getByRole("combobox", { name: "Search pages" });
  assert.equal(await search.evaluate(el => el === document.activeElement), true);
  await search.fill("privacy");
  await page.getByRole("option", { name: "Privacy & my rights" }).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: "Quick jump" }).waitFor({ state: "hidden" });
  assert.equal(await quickJump.evaluate(el => el === document.activeElement), true);
  await quickJump.click();
  await search.fill("homework");
  await search.press("Enter");
  assert.equal(new URL(page.url()).pathname, "/homework");

  await page.setViewportSize({ width: 320, height: 800 });
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("body *")].filter(el => {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.right > window.innerWidth + 1;
  }).slice(0, 5).map(el => el.className)), []);
  const axe = await new AxeBuilder({ page }).include("#main-content").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  assert.deepEqual(axe.violations.map(({ id, nodes }) => [id, nodes.map(({ target }) => target)]), []);

  await page.getByRole("link", { name: "Open online written work" }).click();
  await page.getByRole("heading", { name: "Written work for your school" }).waitFor();
  await page.getByRole("button", { name: /Compare two fractions/ }).click();
  const answer = page.getByRole("textbox", { name: /How do you compare these fractions/ });
  const submit = page.getByRole("button", { name: "Send answers for marking" });
  await answer.fill("These fractions have a common denominator.");
  failures.add("submit-written-work");
  await submit.click();
  await page.getByRole("alert").getByText("Your answers could not be sent yet. Try again.").waitFor();
  assert.equal(await answer.inputValue(), "These fractions have a common denominator.");
  failures.delete("submit-written-work");
  await submit.click();
  await page.getByText(/Your school will mark your answers/).waitFor();
  assert.equal(await page.getByText(/Educator’s result/).count(), 0);
  assert.equal(await submit.count(), 0);
  assert.deepEqual(errors, []);
  await context.close();

  const teacher = await fixture("teacher", { width: 1280, height: 800 });
  await teacher.page.goto(base);
  await teacher.page.getByRole("heading", { name: "Teaching desk" }).waitFor();
  await teacher.page.getByRole("main").getByRole("link", { name: "Assessments and marking" }).waitFor();
  await teacher.page.goto(base + "/academics");
  await teacher.page.getByRole("heading", { name: "School & university centre" }).waitFor();
  await teacher.page.getByRole("combobox", { name: "Institution", exact: true }).selectOption("503");
  await teacher.page.getByText(/Gradebook mark 40\/50/).waitFor();
  await teacher.page.getByRole("button", { name: "Review publication" }).click();
  assert.equal(await teacher.page.getByRole("button", { name: "Publish to gradebook" }).isDisabled(), true);
  await teacher.page.getByLabel("Reason for publishing the mark").fill("Checked the converted written mark.");
  await teacher.page.getByRole("button", { name: "Publish to gradebook" }).click();
  await teacher.page.getByText("The written mark was published to the gradebook.").waitFor();
  await teacher.page.getByText("No linked marks are ready to publish on this page.").waitFor();
  assert.deepEqual(teacher.errors, []);
  await teacher.context.close();

  const manager = await fixture("headmaster", { width: 1280, height: 800 });
  await manager.page.goto(base + "/organizations");
  const library = manager.page.getByRole("region", { name: "School written exams" });
  await library.getByText("Write a new exam", { exact: true }).click();
  await library.getByLabel("Exam title").fill("Fractions, written by the educator");
  await library.getByLabel("Question text").fill("Explain how to make an equivalent fraction.");
  await library.getByLabel("Marking guide").fill("Award marks for multiplying both numbers equally.");
  await library.getByLabel("Example answer").fill("Multiply both by two.");
  await library.getByRole("button", { name: "Save exam" }).click();
  await library.getByText(/Exam saved/).waitFor();
  assert.equal(await library.getByRole("combobox", { name: "Written exam", exact: true }).inputValue(), "125");
  await library.getByRole("combobox", { name: "Assignment group" }).selectOption("4");
  await library.getByRole("button", { name: "Assign exam", exact: true }).click();
  await library.getByText(/Exam assigned/).waitFor();
  await manager.page.goto(base + "/learner-success");
  await manager.page.getByRole("button", { name: "Open recommendations that need review" }).click();
  await manager.page.waitForFunction(() => document.activeElement?.id === "early-support-title");
  assert.equal(await manager.page.getByRole("combobox", { name: "Class", exact: true }).inputValue(), "4");
  assert.equal(await manager.page.getByLabel("Academic year").inputValue(), "2026");
  const dailyChecks = manager.page.getByRole("region", { name: "Daily checks" });
  manager.failures.add("daily-support");
  await dailyChecks.getByRole("button", { name: "Turn on daily checks" }).click();
  await dailyChecks.getByRole("alert").getByText("School data clearance is pending.").waitFor();
  manager.failures.delete("daily-support");
  await dailyChecks.getByRole("button", { name: "Turn on daily checks" }).click();
  await dailyChecks.getByText("Daily checks are on.").waitFor();
  await dailyChecks.getByRole("button", { name: "Turn off daily checks" }).click();
  await dailyChecks.getByText("Daily checks are off.").waitFor();
  await manager.page.getByRole("button", { name: "Success Loop", exact: true }).click();
  await manager.page.getByRole("button", { name: /Fractions practice/ }).click();
  const familyEditor = manager.page.getByRole("region", { name: "Family update", exact: true });
  await familyEditor.getByLabel("Message for verified guardians").fill(familyMessage);
  await familyEditor.getByRole("button", { name: "Share family update" }).click();
  await familyEditor.getByText(familyMessage, { exact: true }).waitFor();
  await familyEditor.getByRole("button", { name: "Withdraw family update" }).click();
  await familyEditor.getByText("Family update withdrawn.").waitFor();
  assert.deepEqual(manager.errors, []);
  await manager.context.close();

  const parent = await fixture("parent", { width: 390, height: 844 });
  parent.failures.add("/api/guardian/verified-children");
  await parent.page.goto(base);
  await parent.page.getByRole("heading", { name: "Parent and guardian space" }).waitFor();
  await parent.page.getByRole("alert").getByText("Progress is unavailable right now.").waitFor();
  parent.failures.clear();
  await parent.page.getByRole("button", { name: "Try again" }).click();
  await parent.page.getByText(/Progress appears here after/).waitFor();
  await parent.context.close();

  const verifiedGuardian = await fixture("parent", { width: 390, height: 844 }, { withFamily: true });
  await verifiedGuardian.page.goto(base);
  const schoolUpdates = verifiedGuardian.page.getByRole("region", { name: "Support updates from school" });
  await schoolUpdates.getByText(familyMessage, { exact: true }).waitFor();
  assert.deepEqual(verifiedGuardian.errors, []);
  await verifiedGuardian.context.close();

  console.log("PASS: learner actions, role fetch deduplication, simple view, mobile Escape and focus, offline status, homework failure recovery and pagination, school scoping in the selector, quick-jump keyboard behaviour, 320 px layout, scoped axe, manual written submission failure recovery and pending receipt, educator grade publication, school exam authoring and assignment, early support alert and daily check controls, approved family update publication and withdrawal, and guardian display and recovery.");
} finally {
  await browser.close();
}
