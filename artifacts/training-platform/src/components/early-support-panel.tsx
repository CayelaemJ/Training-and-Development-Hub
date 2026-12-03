import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/schoolApi";

type Status = "pending" | "accepted" | "dismissed";
type Recommendation = {
  id: number;
  learnerFirstName: string | null;
  learnerLastName: string | null;
  category: string;
  createdAt: string;
  evidence: {
    reasons: ("repeated_low_results" | "declining_results")[];
    certainty: "limited" | "moderate";
    declinePoints: number | null;
    rules: { lowMarkPercent: number; declinePoints: number };
    results: {
      gradeId: number;
      title: string;
      assessedAt: string;
      percentage: number;
    }[];
  };
  reviewReason: string | null;
  ticketId: number | null;
};
type Review =
  | { decision: "dismissed"; reason: string }
  | {
      decision: "accepted";
      reason: string;
      topic: string;
      practice: string;
      reviewAt: string;
    };

const field =
  "mt-1 block min-h-12 w-full rounded-lg border bg-background px-3 py-2";
const button =
  "min-h-12 rounded-lg bg-primary px-4 text-primary-foreground disabled:opacity-50";
const secondary = "min-h-12 rounded-lg border px-4 disabled:opacity-50";

export function EarlySupportPanel({
  org,
  courses,
  onTicket,
}: {
  org: string;
  courses: { id: number; name: string; level: string }[];
  onTicket: (ticketId: number) => void;
}) {
  const client = useQueryClient();
  const [course, setCourse] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [status, setStatus] = useState<Status>("pending");
  const [after, setAfter] = useState(0);
  const [reviewNotice, setReviewNotice] = useState("");
  const prefix = "/organizations/" + org + "/support/recommendations";
  const key = ["support-recommendations", org, course, year];
  const validYear =
    /^\d{4}$/.test(year) && Number(year) >= 2000 && Number(year) <= 2200;

  const queue = useQuery({
    queryKey: [...key, status, after],
    queryFn: () =>
      api<{ items: Recommendation[]; nextCursor: number | null }>(
        prefix +
          "?" +
          new URLSearchParams({
            courseId: course,
            academicYear: year,
            status,
            after: String(after),
          }),
      ),
    enabled: Boolean(course && validYear),
  });
  const nextPage = queue.data?.nextCursor;

  const scan = useMutation({
    mutationFn: (cursor: string) =>
      api<{
        learnersChecked: number;
        added: number;
        nextCursor: string | null;
      }>(prefix + "/scan", {
        method: "POST",
        body: {
          courseId: Number(course),
          academicYear: Number(year),
          after: cursor,
        },
      }),
    onSuccess: async () => {
      setAfter(0);
      setStatus("pending");
      await client.invalidateQueries({ queryKey: key });
    },
  });

  return (
    <section className="space-y-4" aria-labelledby="early-support-title">
      <h2 id="early-support-title" className="font-display text-2xl">
        Early support review
      </h2>
      <p className="max-w-2xl text-muted-foreground">
        Check recent published results for signs that a learner could benefit
        from extra practice. Review the evidence and choose a topic before
        assigning support.
      </p>
      {courses.length === 0 && (
        <p role="status">
          Your school has no classes available to this account.
        </p>
      )}
      <div className="grid gap-4 rounded-xl border p-4 sm:grid-cols-3">
        <label>
          Class
          <select
            className={field}
            value={course}
            disabled={scan.isPending}
            onChange={(event) => {
              setCourse(event.target.value);
              setAfter(0);
              setReviewNotice("");
              scan.reset();
            }}
          >
            <option value="">Choose a class</option>
            {courses.map(({ id, name, level }) => (
              <option key={id} value={id}>
                {name} · {level}
              </option>
            ))}
          </select>
        </label>
        <label>
          Academic year
          <input
            className={field}
            type="number"
            min={2000}
            max={2200}
            value={year}
            disabled={scan.isPending}
            onChange={(event) => {
              setYear(event.target.value);
              setAfter(0);
              setReviewNotice("");
              scan.reset();
            }}
          />
        </label>
        <label>
          Review status
          <select
            className={field}
            value={status}
            disabled={scan.isPending}
            onChange={(event) => {
              setStatus(event.target.value as Status);
              setAfter(0);
            }}
          >
            <option value="pending">Needs review</option>
            <option value="accepted">Support assigned</option>
            <option value="dismissed">Dismissed</option>
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
          <button
            type="button"
            className={button}
            disabled={!course || !validYear || scan.isPending}
            onClick={() => scan.mutate(scan.data?.nextCursor ?? "")}
          >
            {scan.isPending
              ? "Checking results…"
              : scan.data?.nextCursor
                ? "Check the next learners"
                : "Check published results"}
          </button>
          {scan.data && (
            <p role="status">
              Checked {scan.data.learnersChecked} learners in this batch. Added{" "}
              {scan.data.added} recommendations.
            </p>
          )}
        </div>
        {scan.error && (
          <p className="sm:col-span-3" role="alert">
            {scan.error.message}
          </p>
        )}
      </div>
      {queue.isLoading && <p role="status">Loading recommendations…</p>}
      {reviewNotice && <p role="status">{reviewNotice}</p>}
      {queue.error && (
        <p role="alert">
          {queue.error.message}{" "}
          <button className="underline" onClick={() => void queue.refetch()}>
            Retry
          </button>
        </p>
      )}
      {queue.isSuccess && !queue.data.items.length && (
        <p role="status">There are no recommendations with this status.</p>
      )}
      {queue.data?.items.map((item) => (
        <RecommendationCard
          key={item.id}
          item={item}
          pending={status === "pending"}
          prefix={prefix}
          onReviewed={async (ticketId) => {
            if (ticketId === null) setReviewNotice("Recommendation dismissed.");
            await client.invalidateQueries({ queryKey: key });
            await client.invalidateQueries({
              queryKey: ["support-queue", org],
            });
          }}
          onTicket={onTicket}
        />
      ))}
      <div className="flex flex-wrap gap-3">
        {after > 0 && (
          <button className={secondary} onClick={() => setAfter(0)}>
            First page
          </button>
        )}
        {nextPage != null && (
          <button className={secondary} onClick={() => setAfter(nextPage)}>
            Next page
          </button>
        )}
      </div>
    </section>
  );
}

function RecommendationCard({
  item,
  pending,
  prefix,
  onReviewed,
  onTicket,
}: {
  item: Recommendation;
  pending: boolean;
  prefix: string;
  onReviewed: (ticketId: number | null) => Promise<void>;
  onTicket: (ticketId: number) => void;
}) {
  const [decision, setDecision] = useState<Review["decision"]>("accepted");
  const [reason, setReason] = useState("");
  const [topic, setTopic] = useState("");
  const [practice, setPractice] = useState("");
  const [reviewDate, setReviewDate] = useState("");
  const review = useMutation({
    mutationFn: (body: Review) =>
      api<{ ticketId: number | null }>(prefix + "/" + item.id + "/review", {
        method: "POST",
        body,
      }),
    onSuccess: async ({ ticketId }) => {
      await onReviewed(ticketId);
      if (ticketId !== null) onTicket(ticketId);
    },
  });
  const { evidence, ticketId } = item;
  const learnerName = [item.learnerFirstName, item.learnerLastName]
    .filter(Boolean)
    .join(" ");
  return (
    <details className="rounded-xl border p-4">
      <summary className="min-h-12 cursor-pointer font-medium">
        {learnerName || "Learner"} · {item.category} · Recommendation {item.id}
      </summary>
      <div className="space-y-3">
        <ul className="list-disc space-y-1 pl-5">
          {evidence.reasons.includes("repeated_low_results") && (
            <li>
              Three recent results below {evidence.rules.lowMarkPercent}%.
            </li>
          )}
          {evidence.reasons.includes("declining_results") && (
            <li>
              The two recent results averaged {evidence.declinePoints}{" "}
              percentage points below the previous two.
            </li>
          )}
        </ul>
        <p className="text-sm text-muted-foreground">
          {evidence.certainty === "moderate"
            ? "Two indicators"
            : "One indicator"}{" "}
          from {evidence.results.length} published results. Missing results do
          not count. Check that the assessments cover comparable work.
        </p>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {evidence.results.map(
            ({ gradeId, title, assessedAt, percentage }) => (
              <li key={gradeId}>
                {title} · {new Date(assessedAt).toLocaleDateString()} ·{" "}
                {percentage}%
              </li>
            ),
          )}
        </ul>
        {item.reviewReason && <p>Review note · {item.reviewReason}</p>}
        {ticketId !== null && (
          <button className={secondary} onClick={() => onTicket(ticketId)}>
            Open support plan
          </button>
        )}
        {pending && (
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (decision === "dismissed") review.mutate({ decision, reason });
              else
                review.mutate({
                  decision,
                  reason,
                  topic,
                  practice,
                  reviewAt: new Date(reviewDate + "T12:00:00").toISOString(),
                });
            }}
          >
            <label>
              Educator decision
              <select
                className={field}
                value={decision}
                onChange={(event) =>
                  setDecision(event.target.value as Review["decision"])
                }
              >
                <option value="accepted">Assign practice</option>
                <option value="dismissed">Dismiss recommendation</option>
              </select>
            </label>
            <label>
              Private reason for your decision
              <textarea
                className={field}
                required
                minLength={10}
                maxLength={1000}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            {decision === "accepted" && (
              <>
                <p className="text-sm text-muted-foreground">
                  You will be responsible for the follow-up. The learner can
                  see the topic, practice instructions and review date.
                </p>
                <label>
                  Topic to practise
                  <input
                    className={field}
                    required
                    minLength={2}
                    maxLength={160}
                    value={topic}
                    onChange={(event) => setTopic(event.target.value)}
                  />
                </label>
                <label>
                  Practice instructions for the learner
                  <textarea
                    className={field}
                    required
                    minLength={5}
                    maxLength={4000}
                    value={practice}
                    onChange={(event) => setPractice(event.target.value)}
                  />
                </label>
                <label>
                  Follow-up date
                  <input
                    className={field}
                    type="date"
                    required
                    value={reviewDate}
                    onChange={(event) => setReviewDate(event.target.value)}
                  />
                </label>
              </>
            )}
            <button
              className={button + " justify-self-start"}
              disabled={review.isPending}
            >
              {review.isPending
                ? "Saving review…"
                : decision === "accepted"
                  ? "Assign practice"
                  : "Dismiss recommendation"}
            </button>
            {review.error && <p role="alert">{review.error.message}</p>}
          </form>
        )}
      </div>
    </details>
  );
}
