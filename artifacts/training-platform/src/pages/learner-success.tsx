import { useEffect, useState, useCallback } from "react";
import {
  useQuery,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { CurriculumReadingPanel } from "@/components/curriculum-reading-panel";
import { EarlySupportPanel } from "@/components/early-support-panel";
import { FamilySupportUpdate } from "@/components/family-support-update";
// member:false = listed only through a platform administrator's audited view.
type Org = { id: number; name: string; role: string; member?: boolean };
type Outcome = { baseline: number; followup: number; improvementPp: number };
type Ticket = {
  id: number;
  organizationId: number;
  courseId: number;
  concept: string;
  question: string;
  attempted: string;
  status: string;
  assignedTo: string | null;
  version: number;
  reviewAt: string | null;
  feedback: string | null;
  outcome: Outcome | null;
  createdAt: string;
  updatedAt: string;
};
type Detail = {
  origin?: "educator_plan" | "learner_request";
  publishedResults: {
    id: number;
    title: string;
    marks: number;
    maxMarks: number;
    updatedAt: string;
  }[];
  educators: {
    id: string;
    firstName: string | null;
    lastName: string | null;
  }[];
  ticket: Ticket;
  staff: boolean;
  owner: boolean;
  canShareFamilyUpdate?: boolean;
  history: {
    id: number;
    kind: string;
    body: string;
    createdAt: string;
    metadata: Record<string, unknown>;
  }[];
};
type Passport = {
  items: Ticket[];
  learningDNA: {
    ticketId: number;
    concept: string;
    courseId: number;
    state: string;
    reviewedAt: string;
  }[];
  nextCursor: number | null;
  asOf: string;
  interpretation: string;
};
const field = "w-full rounded-lg border bg-background px-3 py-2 text-sm";
const button =
  "rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-50";
const label = (s: string) => s.replaceAll("_", " ");
async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch("/api" + path, {
    credentials: "include",
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw Error(
      j.error ??
        (r.status === 404
          ? "The Learner Success Loop has not been enabled for this deployment."
          : "Request failed. Please retry."),
    );
  }
  return r.json();
}
export default function LearnerSuccessPage() {
  const client = useQueryClient();
  const [org, setOrg] = useState(""),
    [selected, setSelected] = useState<number | null>(null),
    [tab, setTab] = useState("support"),
    [after, setAfter] = useState(0);
  const [concept, setConcept] = useState(""),
    [course, setCourse] = useState(""),
    [question, setQuestion] = useState(""),
    [attempted, setAttempted] = useState(""),
    [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [text, setText] = useState(""),
    [review, setReview] = useState(""),
    [assignee, setAssignee] = useState(""),
    [baseline, setBaseline] = useState(""),
    [followup, setFollowup] = useState(""),
    [dnaState, setDnaState] = useState("needs_practice");
  const [initialReview, setInitialReview] = useState<{ courseId: number; academicYear: number }>();
  function openTicket(id: number | null) {
    setSelected(id);
    setText("");
    setReview("");
    setAssignee("");
    setBaseline("");
    setFollowup("");
    setDnaState("needs_practice");
  }
  const orgs = useQuery({
    queryKey: ["support-orgs"],
    queryFn: () => api<Org[]>("/organizations"),
  });
  // The success loop is per school and needs membership, so only offer
  // schools this account belongs to.
  const memberOrgs = (orgs.data ?? []).filter((o) => o.member !== false);
  const noSchool = orgs.isSuccess && memberOrgs.length === 0;
  useEffect(() => {
    if (!org && memberOrgs.length) setOrg(String(memberOrgs[0].id));
  }, [memberOrgs, org]);
  const prefix = "/organizations/" + org + "/support";
  const options = useQuery({
    queryKey: ["support-options", org],
    queryFn: () =>
      api<{
        role: string;
        dailySupportChecksAvailable?: boolean;
        courses: { id: number; name: string; level: string }[];
      }>(prefix + "/options"),
    enabled: !!org,
  });
  const canReviewSupport = ["owner", "admin", "teacher", "assessor"].includes(options.data?.role ?? "");
  const supportAlert = useQuery({
    queryKey: ["support-recommendation-alert", org],
    queryFn: () => api<{ pending: { courseId: number; academicYear: number } | null }>(prefix + "/recommendations/alert"),
    enabled: Boolean(org && options.data?.dailySupportChecksAvailable && canReviewSupport && options.data.courses.length),
    refetchInterval: 120_000,
  });
  const pendingSupport = canReviewSupport && options.data?.dailySupportChecksAvailable && !supportAlert.isError
    ? supportAlert.data?.pending : null;
  const queue = useQuery({
    queryKey: ["support-queue", org, after],
    queryFn: () =>
      api<{ items: Ticket[]; nextCursor: number | null; asOf: string }>(
        prefix + "?after=" + after,
      ),
    enabled: !!org,
    refetchInterval: 30000,
  });
  const detail = useQuery({
    queryKey: ["support-detail", org, selected],
    queryFn: () => api<Detail>(prefix + "/" + selected),
    enabled: !!org && selected !== null,
    refetchInterval: 30000,
  });
  const accountability = useQuery({
    queryKey: ["support-accountability", org],
    queryFn: () =>
      api<{ summary: Record<string, number>; asOf: string }>(
        prefix + "/accountability",
      ),
    enabled: !!org && tab === "accountability",
    refetchInterval: 30000,
  });
  const passport = useInfiniteQuery({
    queryKey: ["learner-passport"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api<Passport>("/learner-passport/me?after=" + pageParam),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: tab === "dna" || tab === "passport",
    refetchInterval: 30000,
  });
  const passportItems = passport.data?.pages.flatMap((p) => p.items) ?? [];
  const dnaItems = passport.data?.pages.flatMap((p) => p.learningDNA) ?? [];
  const refresh = useCallback(async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["support-queue"] }),
      client.invalidateQueries({ queryKey: ["support-detail"] }),
      client.invalidateQueries({ queryKey: ["support-accountability"] }),
      client.invalidateQueries({ queryKey: ["learner-passport"] }),
    ]);
  }, [client]);
  const create = useMutation({
    mutationFn: () =>
      api<Ticket>(prefix, {
        courseId: Number(course),
        concept,
        question,
        attempted,
        requestKey,
      }),
    onSuccess: async (t) => {
      openTicket(t.id);
      setQuestion("");
      setAttempted("");
      setConcept("");
      setRequestKey(crypto.randomUUID());
      await refresh();
    },
  });
  const act = useMutation({
    mutationFn: (action: Record<string, unknown>) =>
      api<Ticket>(prefix + "/" + selected + "/actions", {
        version: detail.data!.ticket.version,
        action,
      }),
    onSuccess: async () => {
      setText("");
      await refresh();
    },
    onError: async () => {
      await refresh();
    },
  });
  const guidance = useMutation({
    mutationFn: () =>
      api<{
        source: string;
        explanation: string;
        questions: string[];
        practice: string[];
      }>(prefix + "/" + selected + "/guidance-draft", {}),
    onSuccess: (r) =>
      setText(
        (r.source === "ai_draft"
          ? "AI suggestion — check before sharing"
          : "Starter guidance — no AI used") +
          "\n" +
          r.explanation +
          "\n\nQuestions\n" +
          r.questions.join("\n") +
          "\n\nPractice\n" +
          r.practice.join("\n"),
      ),
  });
  const error =
    accountability.error ??
    guidance.error ??
    orgs.error ??
    options.error ??
    queue.error ??
    detail.error ??
    passport.error ??
    create.error ??
    act.error;
  const t = detail.data?.ticket;
  const staff = detail.data?.staff;
  const respond = (action: Record<string, unknown>) => act.mutate(action);
  const download = async () => {
    let p = await api<Passport>("/learner-passport/me?download=true");
    const items = [...p.items],
      learningDNA = [...p.learningDNA];
    let pages = 1;
    while (p.nextCursor !== null) {
      if (pages++ > 100)
        throw Error(
          "Export exceeds this pilot limit. Contact your school for a complete data export.",
        );
      p = await api<Passport>("/learner-passport/me?after=" + p.nextCursor);
      items.push(...p.items);
      learningDNA.push(...p.learningDNA);
    }
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            { ...p, items, learningDNA, exportedAt: new Date().toISOString() },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "cabo-learner-passport.json";
    a.click();
    URL.revokeObjectURL(url);
  };
  const [downloadError, setDownloadError] = useState("");
  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-16">
      <header className="rounded-2xl border bg-card p-6 sm:p-8">
        <p className="eyebrow">CABO · Learning, support, progress</p>
        <h1 className="font-display text-3xl sm:text-4xl">
          Let’s work through it.
        </h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          Ask a question, get help from your teacher and keep track of what you
          learn.
        </p>
      </header>
      <nav
        aria-label="Learner success workspaces"
        className="flex flex-wrap gap-2"
      >
        {[
          ["support", "Success Loop"],
          ...(!noSchool ? [["reading", "Curriculum reading"]] : []),
          ...(canReviewSupport ? [["early-support", "Early support review"]] : []),
          ["dna", "Learning DNA"],
          ["accountability", "Intervention Accountability"],
          ["passport", "Learner Passport"],
          ["framework", "School Framework"],
        ].map(([id, title]) => (
          <button
            key={id}
            aria-pressed={tab === id}
            className={
              tab === id ? button : "rounded-lg border px-4 py-2 text-sm"
            }
            onClick={() => {
              if (id === "early-support" && tab !== id) setInitialReview(undefined);
              setTab(id);
            }}
          >
            {title}
          </button>
        ))}
      </nav>
      {pendingSupport && tab !== "early-support" && (
        <aside className="flex flex-wrap items-center gap-3 rounded-xl border p-4" aria-label="Early support alert">
          <p role="status">New or outstanding recommendations need an educator’s review.</p>
          <button type="button" className={button + " min-h-12"} onClick={() => {
            setInitialReview(pendingSupport);
            setTab("early-support");
          }}>
            Open recommendations that need review
          </button>
        </aside>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-destructive p-4">
          {error.message}{" "}
          <button
            className="underline"
            onClick={() => {
              void refresh();
              void passport.refetch();
            }}
          >
            Retry
          </button>
        </p>
      )}
      {noSchool && ["support", "accountability", "framework"].includes(tab) && (
        <p role="status" className="rounded-lg border p-4 text-sm">
          The Learner Success Loop works inside a school, and this account is not a member of one
          {(orgs.data?.length ?? 0) > 0 ? " (a platform view lists schools but cannot open their learners' help requests)" : ""}.
          Sign in as a learner, teacher or school administrator to see help requests, follow-ups and
          accountability. Learning DNA and the passport tabs show your own records.
        </p>
      )}
      {!noSchool && ["support", "reading", "early-support", "accountability", "framework"].includes(tab) && (
        <label className="block text-sm">
          School
          <select
            className={field}
            value={org}
            onChange={(e) => {
              setOrg(e.target.value);
              openTicket(null);
              setAfter(0);
              setCourse("");
              setConcept("");
              setQuestion("");
              setAttempted("");
              setRequestKey(crypto.randomUUID());
              setInitialReview(undefined);
              if (tab === "early-support") setTab("support");
            }}
          >
            <option value="">Choose school</option>
            {memberOrgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {tab === "reading" && org && <CurriculumReadingPanel key={org} schoolId={org} />}
      {tab === "early-support" && canReviewSupport && options.data && (
        <EarlySupportPanel key={org} org={org} courses={options.data.courses} initialReview={initialReview}
          dailyChecksAvailable={options.data.dailySupportChecksAvailable} onTicket={(ticketId) => {
          openTicket(ticketId);
          setAfter(0);
          setTab("support");
        }} />
      )}
      {tab === "support" && (
        <>
          {options.data?.role === "learner" && (
            <form
              className="grid gap-3 rounded-2xl border p-5 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                create.mutate();
              }}
            >
              <h2 className="font-display text-xl sm:col-span-2">
                Where do you need help?
              </h2>
              <label className="text-sm">
                Subject
                <select
                  required
                  className={field}
                  value={course}
                  onChange={(e) => setCourse(e.target.value)}
                >
                  <option value="">Choose an enrolled subject</option>
                  {options.data.courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.level}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                Concept
                <input
                  required
                  minLength={2}
                  maxLength={160}
                  className={field}
                  value={concept}
                  onChange={(e) => setConcept(e.target.value)}
                  placeholder="e.g. Adding fractions"
                />
              </label>
              <label className="text-sm">
                What is difficult?
                <textarea
                  required
                  minLength={10}
                  maxLength={4000}
                  className={field}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                />
              </label>
              <label className="text-sm">
                What have you tried?
                <textarea
                  required
                  minLength={3}
                  maxLength={2000}
                  className={field}
                  value={attempted}
                  onChange={(e) => setAttempted(e.target.value)}
                />
              </label>
              <button className={button} disabled={create.isPending || !course}>
                {create.isPending ? "Sending…" : "Ask an educator"}
              </button>
              <p className="text-xs text-muted-foreground">
                Only educational questions. Keep personal contact details out of
                messages.
              </p>
            </form>
          )}
          <div className="grid gap-5 lg:grid-cols-[minmax(240px,1fr)_2fr]">
            <section className="space-y-3">
              <h2 className="font-display text-xl">Support queue</h2>
              {queue.isLoading ? (
                <p role="status">Loading support requests…</p>
              ) : !queue.data?.items.length ? (
                <p className="rounded-xl border p-5 text-muted-foreground">
                  No support requests in this view.
                </p>
              ) : (
                queue.data.items.map((x) => (
                  <button
                    aria-pressed={selected === x.id}
                    className={
                      "w-full rounded-xl border p-4 text-left " +
                      (selected === x.id ? "border-primary bg-primary/5" : "")
                    }
                    key={x.id}
                    onClick={() => openTicket(x.id)}
                  >
                    <strong>{x.concept}</strong>
                    <span className="mt-1 block text-xs uppercase text-muted-foreground">
                      #{x.id} · {label(x.status)}
                    </span>
                    {x.reviewAt && (
                      <span className="text-xs">
                        Review {new Date(x.reviewAt).toLocaleDateString()}
                      </span>
                    )}
                  </button>
                ))
              )}
              <div className="flex gap-2">
                {after > 0 && (
                  <button className={button} onClick={() => setAfter(0)}>
                    First page
                  </button>
                )}
                {queue.data?.nextCursor && (
                  <button
                    className={button}
                    onClick={() => setAfter(queue.data!.nextCursor!)}
                  >
                    Next page
                  </button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Refreshes every 30 seconds and after updates.
              </p>
            </section>
            <section className="space-y-4 rounded-2xl border p-5">
              {!t ? (
                <p className="text-muted-foreground">
                  Choose a request to view its history and next steps.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap justify-between gap-3">
                    <h2 className="font-display text-2xl">{t.concept}</h2>
                    <span>{label(t.status)}</span>
                  </div>
                  <p className="whitespace-pre-wrap">{t.question}</p>
                  {detail.data?.origin !== "educator_plan" && (
                    <p className="text-sm text-muted-foreground">
                      Already attempted: {t.attempted}
                    </p>
                  )}
                  <div className="grid grid-cols-3 gap-3 rounded-xl bg-primary/5 p-4">
                    {[
                      ["Initial", t.outcome?.baseline],
                      ["Follow-up", t.outcome?.followup],
                      ["Change", t.outcome?.improvementPp],
                    ].map(([name, value]) => (
                      <div key={String(name)}>
                        <p className="text-xs text-muted-foreground">{name}</p>
                        <strong className="text-2xl">
                          {typeof value === "number"
                            ? Math.round(value * 10) / 10
                            : "—"}
                          <small className="text-xs">
                            {name === "Change" ? " pp" : "%"}
                          </small>
                        </strong>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Your educator checks that the two assessments cover similar
                    work. A change in marks shows progress, but other things may
                    have helped too.
                  </p>
                  <ol className="space-y-3 border-l pl-4">
                    {detail.data?.history.map((e) => (
                      <li key={e.id}>
                        <p className="text-xs uppercase text-muted-foreground">
                          {label(e.kind)} ·{" "}
                          {new Date(e.createdAt).toLocaleString()}
                        </p>
                        <p className="whitespace-pre-wrap text-sm">{e.body}</p>
                        {e.kind === "learning_dna" && (
                          <p className="text-xs">
                            Concept: {String(e.metadata.state)}
                          </p>
                        )}
                      </li>
                    ))}
                  </ol>
                  {detail.data?.canShareFamilyUpdate && <FamilySupportUpdate key={`${org}:${t.id}`} org={org} ticket={t.id} />}
                  <button
                    className={button}
                    disabled={guidance.isPending}
                    onClick={() => guidance.mutate()}
                  >
                    {guidance.isPending
                      ? "Preparing guidance…"
                      : "Get guided learning help"}
                  </button>
                  <p className="text-xs text-muted-foreground">
                    When AI help is available, we send only the topic. Your
                    question and conversation stay here. Check the suggestion
                    before sharing it.
                  </p>
                  <label className="block text-sm">
                    Guidance, practice or review notes
                    <textarea
                      className={field}
                      rows={3}
                      value={text}
                      maxLength={4000}
                      onChange={(e) => setText(e.target.value)}
                    />
                  </label>
                  <button
                    className={button}
                    disabled={act.isPending || text.trim().length < 2}
                    onClick={() => respond({ kind: "reply", body: text })}
                  >
                    Send reply
                  </button>
                  {staff && (
                    <div className="space-y-3 border-t pt-4">
                      <label className="block text-sm">
                        Educator
                        <select
                          className={field}
                          value={assignee}
                          onChange={(e) => setAssignee(e.target.value)}
                        >
                          <option value="">
                            Choose an authorised educator
                          </option>
                          {detail.data?.educators.map((x) => (
                            <option key={x.id} value={x.id}>
                              {[x.firstName, x.lastName]
                                .filter(Boolean)
                                .join(" ") || "School educator"}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        className={button}
                        disabled={act.isPending || !assignee}
                        onClick={() =>
                          respond({ kind: "assign", staffId: assignee })
                        }
                      >
                        Assign authorised educator
                      </button>
                      <label className="block text-sm">
                        Practice review date
                        <input
                          className={field}
                          type="datetime-local"
                          value={review}
                          onChange={(e) => setReview(e.target.value)}
                        />
                      </label>
                      <button
                        className={button}
                        disabled={
                          act.isPending || !review || text.trim().length < 5
                        }
                        onClick={() =>
                          respond({
                            kind: "practice",
                            body: text,
                            reviewAt: new Date(review).toISOString(),
                          })
                        }
                      >
                        Assign practice &amp; checkpoint
                      </button>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="text-sm">
                          Initial published result
                          <select
                            className={field}
                            value={baseline}
                            onChange={(e) => setBaseline(e.target.value)}
                          >
                            <option value="">Choose baseline evidence</option>
                            {detail.data?.publishedResults.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.title} · {g.marks}/{g.maxMarks} ·{" "}
                                {new Date(g.updatedAt).toLocaleDateString()}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-sm">
                          Follow-up published result
                          <select
                            className={field}
                            value={followup}
                            onChange={(e) => setFollowup(e.target.value)}
                          >
                            <option value="">Choose follow-up evidence</option>
                            {detail.data?.publishedResults.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.title} · {g.marks}/{g.maxMarks} ·{" "}
                                {new Date(g.updatedAt).toLocaleDateString()}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <button
                        className={button}
                        disabled={
                          act.isPending ||
                          !baseline ||
                          !followup ||
                          text.trim().length < 20
                        }
                        onClick={() =>
                          respond({
                            kind: "outcome",
                            baselineGradeId: Number(baseline),
                            followupGradeId: Number(followup),
                            comparisonReason: text,
                          })
                        }
                      >
                        Record comparable evidence
                      </button>
                      <label className="block text-sm">
                        Learning DNA review
                        <select
                          className={field}
                          value={dnaState}
                          onChange={(e) => setDnaState(e.target.value)}
                        >
                          {[
                            "needs_practice",
                            "demonstrated",
                            "not_attempted",
                          ].map((s) => (
                            <option key={s} value={s}>
                              {label(s)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        className={button}
                        disabled={act.isPending || text.trim().length < 20}
                        onClick={() =>
                          respond({
                            kind: "learning_dna",
                            state: dnaState,
                            body: text,
                          })
                        }
                      >
                        Save educator concept review
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 border-t pt-4">
                    {(staff
                      ? [
                          "triaged",
                          "assigned",
                          "in_progress",
                          "awaiting_learner",
                          "follow_up_required",
                          "resolved",
                          "closed",
                        ]
                      : ["in_progress", "closed"]
                    ).map((s) => (
                      <button
                        className="rounded-lg border px-3 py-2 text-xs disabled:opacity-40"
                        key={s}
                        disabled={
                          act.isPending ||
                          s === t.status ||
                          text.trim().length < 3
                        }
                        onClick={() =>
                          respond({
                            kind: "transition",
                            status: s,
                            reason: text,
                          })
                        }
                      >
                        Move to {label(s)}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    The server enforces each stage. Resolving requires follow-up
                    evidence; closing requires learner acknowledgement.
                  </p>
                  {detail.data?.owner && (
                    <div className="flex gap-2">
                      <button
                        className={button}
                        disabled={act.isPending}
                        onClick={() =>
                          respond({ kind: "feedback", feedback: "helpful" })
                        }
                      >
                        I understood the help
                      </button>
                      <button
                        className="rounded-lg border px-3 py-2 text-sm"
                        disabled={act.isPending}
                        onClick={() =>
                          respond({
                            kind: "feedback",
                            feedback: "needs_more_help",
                          })
                        }
                      >
                        I still need help
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        </>
      )}
      {tab === "dna" && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl">Learning DNA</h2>
          <p className="text-sm text-muted-foreground">
            See what you have shown you understand and what needs more practice.
            Your teacher updates this as you learn. Topics without a review stay
            unconfirmed.
          </p>
          {passport.isLoading ? (
            <p>Loading your topics…</p>
          ) : !dnaItems.length ? (
            <p className="rounded-xl border p-5">
              Your topics will appear after your teacher adds a review.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {Object.values(
                Object.fromEntries(
                  dnaItems.map((d) => [d.courseId + ":" + d.concept, d]),
                ),
              ).map((d) => (
                <article
                  key={d.courseId + ":" + d.concept}
                  className="rounded-xl border border-l-4 border-l-primary p-5"
                >
                  <h3 className="font-semibold">{d.concept}</h3>
                  <p className="mt-2 capitalize">{label(d.state)}</p>
                  <p className="mt-3 text-xs text-muted-foreground">
                    Educator review ·{" "}
                    {new Date(d.reviewedAt).toLocaleDateString()} · Request #
                    {d.ticketId}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
      {tab === "accountability" && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl">
            Intervention Accountability Engine
          </h2>
          <p className="text-sm text-muted-foreground">
            Open the Success Loop to review your authorised school queue. See
            who is waiting for help, which follow-ups are due and what happened
            next.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              [
                "Authorised support requests",
                accountability.data?.summary.total,
              ],
              [
                "Awaiting learner",
                accountability.data?.summary.awaitingLearner,
              ],
              [
                "Overdue checkpoints",
                accountability.data?.summary.overdueCheckpoints,
              ],
              [
                "Measured outcomes",
                accountability.data?.summary.measuredOutcomes,
              ],
              [
                "Learners requesting more help",
                accountability.data?.summary.needsMoreHelp,
              ],
              ["Awaiting assignment", accountability.data?.summary.unassigned],
            ].map(([name, value]) => (
              <article key={String(name)} className="rounded-xl border p-5">
                <p className="text-sm text-muted-foreground">{name}</p>
                <strong className="text-3xl">{value ?? "—"}</strong>
              </article>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Counts cover all requests you are authorised to see in this school.
            Refreshed every 30 seconds.
          </p>
        </section>
      )}
      {(tab === "dna" || tab === "passport") && passport.hasNextPage && (
        <button
          className={button}
          disabled={passport.isFetchingNextPage}
          onClick={() => void passport.fetchNextPage()}
        >
          {passport.isFetchingNextPage
            ? "Loading history…"
            : "Load more progress records"}
        </button>
      )}
      {tab === "framework" && <FrameworkEditor key={org} org={org} />}
      {tab === "passport" && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl">Your Learner Passport</h2>
          <p className="text-muted-foreground">
            Keep a private copy of your learning support and progress. It
            includes reviewed results, not staff conversations or qualification
            certificates.
          </p>
          <button
            className={button}
            onClick={() =>
              void download().catch((e) => setDownloadError(e.message))
            }
          >
            Download private passport (JSON)
          </button>
          {downloadError && <p role="alert">{downloadError}</p>}
          {passportItems.map((x) => (
            <article key={x.id} className="rounded-xl border p-5">
              <h3 className="font-semibold">{x.concept}</h3>
              <p className="text-sm">
                {label(x.status)} · School #{x.organizationId}
              </p>
              {x.outcome && (
                <p className="mt-2">
                  {x.outcome.baseline}% → {x.outcome.followup}% ·{" "}
                  {x.outcome.improvementPp > 0 ? "+" : ""}
                  {x.outcome.improvementPp} pp
                </p>
              )}
            </article>
          ))}
          {!passport.isLoading && !passportItems.length && (
            <p>
              No progress records yet. Your reviewed support journey will appear
              here.
            </p>
          )}
          <p className="text-sm">
            Showing {passportItems.length} records. Downloads include all
            available pages within the pilot export limit.
          </p>
          <p className="text-xs text-muted-foreground">
            {passport.data?.pages[0]?.interpretation}
          </p>
        </section>
      )}
    </div>
  );
}

type FrameworkConfig = {
  countryCode: string;
  frameworkCode: string;
  name: string;
  timeZone: string;
  languages: string[];
  settings: {
    levels: string[];
    curriculumVersion: string;
    notes: string;
    gradingScale: { label: string; minimumPercent: number }[];
    earlySupport?: { lowMarkPercent: number; declinePoints: number };
  };
};
function FrameworkEditor({ org }: { org: string }) {
  const client = useQueryClient();
  const [country, setCountry] = useState("BW"),
    [code, setCode] = useState("CUSTOM"),
    [name, setName] = useState(""),
    [zone, setZone] = useState("Africa/Gaborone"),
    [languages, setLanguages] = useState("en, tn"),
    [levels, setLevels] = useState(
      "Standard 1, Standard 2, Standard 3, Standard 4, Standard 5, Standard 6, Standard 7",
    ),
    [version, setVersion] = useState(""),
    [notes, setNotes] = useState(""),
    [lowMark, setLowMark] = useState("50"),
    [decline, setDecline] = useState("15"),
    [scale, setScale] = useState(
      '[{"label":"Pass","minimumPercent":50},{"label":"Needs support","minimumPercent":0}]',
    );
  const current = useQuery({
    queryKey: ["school-framework", org],
    queryFn: () =>
      api<{
        current: (FrameworkConfig & { id: number }) | null;
        canConfigure: boolean;
      }>("/organizations/" + org + "/education-framework"),
    enabled: !!org,
  });
  useEffect(() => {
    const value = current.data?.current;
    if (!value) return;
    setCountry(value.countryCode);
    setCode(value.frameworkCode);
    setName(value.name);
    setZone(value.timeZone);
    setLanguages(value.languages.join(", "));
    setLevels(value.settings.levels.join(", "));
    setVersion(value.settings.curriculumVersion);
    setNotes(value.settings.notes);
    setLowMark(String(value.settings.earlySupport?.lowMarkPercent ?? 50));
    setDecline(String(value.settings.earlySupport?.declinePoints ?? 15));
    setScale(JSON.stringify(value.settings.gradingScale, null, 2));
  }, [current.data?.current?.id]);
  const save = useMutation({
    mutationFn: () => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(scale);
      } catch {
        throw Error("Enter a valid JSON grading scale.");
      }
      return api("/organizations/" + org + "/education-framework", {
        countryCode: country.toUpperCase(),
        frameworkCode: code,
        name,
        timeZone: zone,
        languages: languages
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
        settings: {
          levels: levels
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean),
          curriculumVersion: version,
          notes,
          gradingScale: parsed,
          earlySupport: { lowMarkPercent: Number(lowMark), declinePoints: Number(decline) },
        },
      });
    },
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["school-framework", org] }),
  });
  return (
    <section className="space-y-4">
      <h2 className="font-display text-2xl">School framework</h2>
      <p className="text-sm text-muted-foreground">
        Set your school’s country, curriculum, languages and year groups. You
        can use Botswana PSLE, JCE or BGCSE labels, or your own framework. Your
        school must still check its examination and progression rules.
      </p>
      {current.error && <p role="alert">{current.error.message}</p>}
      {current.data?.current && (
        <div className="rounded-xl border p-5">
          <strong>{current.data.current.name}</strong>
          <p className="text-sm">
            {current.data.current.countryCode} ·{" "}
            {current.data.current.frameworkCode} · Version #
            {current.data.current.id} · {current.data.current.timeZone}
          </p>
          <p className="text-xs text-muted-foreground">
            Existing support records retain their original framework version.
          </p>
        </div>
      )}
      {!org ? (
        <p>Select your school in the Success Loop first.</p>
      ) : current.data?.canConfigure ? (
        <form
          className="grid gap-3 rounded-xl border p-5 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          {[
            ["Country ISO code", country, setCountry],
            ["Framework code (PSLE / JCE / BGCSE / CUSTOM)", code, setCode],
            ["School curriculum name", name, setName],
            ["IANA timezone", zone, setZone],
            ["Language tags, comma separated", languages, setLanguages],
            ["Curriculum version", version, setVersion],
            ["Year / grade labels, comma separated", levels, setLevels],
          ].map(([title, value, set]) => (
            <label className="text-sm" key={String(title)}>
              {String(title)}
              <input
                required
                className={field}
                value={value as string}
                onChange={(e) => (set as (s: string) => void)(e.target.value)}
              />
            </label>
          ))}
          <label className="text-sm">
            School notes
            <textarea
              className={field}
              value={notes}
              maxLength={2000}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
          <label className="text-sm sm:col-span-2">
            Grading bands (JSON; percentages, including a zero floor)
            <textarea
              className={field + " font-mono"}
              rows={3}
              value={scale}
              onChange={(e) => setScale(e.target.value)}
            />
          </label>
          <label className="text-sm">
            Early support threshold (%)
            <input required className={field} type="number" min={1} max={100} value={lowMark}
              onChange={(event) => setLowMark(event.target.value)} />
          </label>
          <label className="text-sm">
            Early support decline (percentage points)
            <input required className={field} type="number" min={1} max={100} value={decline}
              onChange={(event) => setDecline(event.target.value)} />
          </label>
          <button disabled={save.isPending} className={button}>
            Save new framework version
          </button>
          {save.error && <p role="alert">{save.error.message}</p>}
          {save.isSuccess && <p role="status">New framework version saved.</p>}
        </form>
      ) : (
        <p className="text-sm">
          Only school owners and administrators can publish new framework
          settings.
        </p>
      )}
    </section>
  );
}
