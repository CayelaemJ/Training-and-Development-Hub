import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, when, type SchoolOption } from "@/lib/schoolApi";

type WrittenResult = {
  marks: { maxMarks: number; awardedMarks: number; feedback: string }[];
  awardedMarks: number;
  maxMarks: number;
  percentage: number;
};
type Receipt = {
  submittedAt: string;
  reviewedAt: string | null;
  result: WrittenResult | null;
};
type Question = { prompt: string; maxMarks: number };
type Page<T> = { items: T[]; next: number | null };
type WorkItem = {
  id: number;
  title: string;
  dueAt: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
};
type ReviewItem = {
  id: number;
  title: string;
  firstName: string | null;
  lastName: string | null;
  submittedAt: string;
};
type Work = {
  id: number;
  title: string;
  dueAt: string | null;
  questions: Question[];
  receipt: Receipt | null;
  previouslySubmitted: boolean;
};
type Submission = Receipt & {
  title: string;
  questions: (Question & { rubric?: string; referenceAnswer?: string })[];
  answers: string[];
};

const field = "mt-1 block min-h-12 w-full rounded-md border bg-background p-2";
const secondary = "min-h-12 rounded-md border px-4 disabled:opacity-50";
const primary =
  "min-h-12 rounded-md bg-primary px-4 text-primary-foreground disabled:opacity-50";

export function SchoolWrittenWork() {
  const [selected, setSelected] = useState<number | null>(null);
  const schools = useQuery({
    queryKey: ["written-work-schools"],
    queryFn: async ({ signal }) =>
      (await api<SchoolOption[]>("/organizations", { signal })).filter(
        ({ role }) => role === "learner",
      ),
    retry: false,
  });
  const org = selected ?? schools.data?.[0]?.id;
  if (!org && schools.isSuccess) return null;
  return (
    <section className="space-y-4" aria-labelledby="written-work-title">
      <h2 id="written-work-title" className="text-xl font-semibold">
        Written work for your school
      </h2>
      {schools.isPending && <p role="status">Finding your schools…</p>}
      {schools.isError && (
        <p role="alert">
          {schools.error.message}{" "}
          <button className={secondary} onClick={() => void schools.refetch()}>
            Retry
          </button>
        </p>
      )}
      {org && (
        <>
          <label className="block">
            School
            <select
              className={field}
              value={org}
              onChange={(event) => setSelected(Number(event.target.value))}
            >
              {schools.data?.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <SchoolWorkList key={org} org={org} />
        </>
      )}
    </section>
  );
}

function SchoolWorkList({ org }: { org: number }) {
  const [after, setAfter] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const prefix = `/organizations/${org}/written-work`;
  const list = useQuery({
    queryKey: ["written-work", org, after],
    queryFn: ({ signal }) =>
      api<Page<WorkItem>>(prefix + (after ? "?after=" + after : ""), {
        signal,
      }),
    retry: false,
  });
  const next = list.data?.next;
  return (
    <div className="space-y-3">
      {list.isPending && <p role="status">Loading your assessments…</p>}
      {list.isError && (
        <p role="alert">
          {list.error.message}{" "}
          <button className={secondary} onClick={() => void list.refetch()}>
            Retry
          </button>
        </p>
      )}
      {list.isSuccess && !list.data.items.length && (
        <p>Your school has no written work for this group yet.</p>
      )}
      <ul className="space-y-2">
        {list.data?.items.map((item) => (
          <li key={item.id}>
            <button
              className={secondary + " w-full py-2 text-left"}
              aria-pressed={selected === item.id}
              onClick={() => setSelected(item.id)}
            >
              <strong>{item.title}</strong>
              <span className="block text-sm">
                {item.reviewedAt
                  ? "Result ready"
                  : item.submittedAt
                    ? "Awaiting marking"
                    : item.dueAt
                      ? "Due " + when(item.dueAt)
                      : "No due date"}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        {after && (
          <button className={secondary} onClick={() => setAfter(null)}>
            First page
          </button>
        )}
        {next && (
          <button className={secondary} onClick={() => setAfter(next)}>
            Next page
          </button>
        )}
      </div>
      {selected && (
        <LearnerWork
          key={selected}
          path={prefix + "/" + selected}
          onSubmitted={() => void list.refetch()}
        />
      )}
    </div>
  );
}

function LearnerWork({
  path,
  onSubmitted,
}: {
  path: string;
  onSubmitted: () => void;
}) {
  const [answers, setAnswers] = useState<string[]>([]);
  const detail = useQuery({
    queryKey: ["written-work-detail", path],
    queryFn: ({ signal }) => api<Work>(path, { signal }),
    retry: false,
  });
  const submit = useMutation({
    mutationFn: () => api<Receipt>(path, { method: "POST", body: { answers } }),
    onSuccess: () => {
      setAnswers([]);
      void detail.refetch();
      onSubmitted();
    },
  });
  const work = detail.data;
  if (detail.isPending) return <p role="status">Loading questions…</p>;
  if (detail.isError)
    return (
      <p role="alert">
        {detail.error.message}{" "}
        <button className={secondary} onClick={() => void detail.refetch()}>
          Retry
        </button>
      </p>
    );
  const receipt = work?.receipt ?? submit.data;
  if (!work) return null;
  return (
    <section className="space-y-3 rounded-xl border p-4">
      <h3 className="font-semibold">{work.title}</h3>
      {receipt?.result ? (
        <div className="space-y-2">
          <p role="status">
            Educator’s result · {receipt.result.awardedMarks} of{" "}
            {receipt.result.maxMarks} marks ({receipt.result.percentage}%)
          </p>
          <ol className="list-decimal space-y-2 pl-5">
            {receipt.result.marks.map((mark, index) => (
              <li key={index} className="break-words">
                <p>{work.questions[index].prompt}</p>
                <p>
                  {mark.awardedMarks}/{mark.maxMarks} · {mark.feedback}
                </p>
              </li>
            ))}
          </ol>
        </div>
      ) : receipt ? (
        <p role="status">
          Submitted {when(receipt.submittedAt)}. Your school will mark your
          answers.
        </p>
      ) : work.previouslySubmitted ? (
        <p role="status">
          You already submitted this assessment. Check your earlier results
          below.
        </p>
      ) : work.dueAt && new Date(work.dueAt).getTime() <= Date.now() ? (
        <p role="status">
          The deadline has passed. Ask your teacher if you need help.
        </p>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit.mutate();
          }}
        >
          <p>
            Send your answers to your school for marking. You can submit once.
          </p>
          {work.questions.map((question, index) => (
            <label className="block" key={index}>
              Question {index + 1} · {question.prompt} ({question.maxMarks}{" "}
              marks)
              <textarea
                className={field}
                required
                maxLength={6000}
                rows={4}
                value={answers[index] ?? ""}
                disabled={submit.isPending}
                onChange={(event) => {
                  const value = event.target.value;
                  setAnswers((previous) =>
                    work.questions.map((_, position) =>
                      position === index ? value : (previous[position] ?? ""),
                    ),
                  );
                }}
              />
            </label>
          ))}
          {submit.error && <p role="alert">{submit.error.message}</p>}
          <button className={primary} disabled={submit.isPending}>
            {submit.isPending ? "Submitting…" : "Send answers for marking"}
          </button>
        </form>
      )}
    </section>
  );
}

export function WrittenMarkingQueue({ org }: { org: number }) {
  const [after, setAfter] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const prefix = `/organizations/${org}/written-submissions`;
  const list = useQuery({
    queryKey: ["written-marking-queue", org, after],
    queryFn: ({ signal }) =>
      api<Page<ReviewItem>>(prefix + (after ? "?after=" + after : ""), {
        signal,
      }),
    retry: false,
  });
  const next = list.data?.next;
  return (
    <section
      className="space-y-3 rounded-xl border p-4"
      aria-label="Written work to mark"
    >
      <h2 className="text-xl font-semibold">Written work to mark</h2>
      {notice && <p role="status">{notice}</p>}
      {list.isPending && <p role="status">Finding submissions…</p>}
      {list.isError && (
        <p role="alert">
          {list.error.message}{" "}
          <button className={secondary} onClick={() => void list.refetch()}>
            Retry
          </button>
        </p>
      )}
      {list.isSuccess && !list.data.items.length && (
        <p>No written work is waiting for marks on this page.</p>
      )}
      <ul className="space-y-2">
        {list.data?.items.map((item) => (
          <li key={item.id}>
            <button
              className={secondary + " w-full py-2 text-left"}
              aria-pressed={selected === item.id}
              onClick={() => {
                setSelected(item.id);
                setNotice("");
              }}
            >
              {item.title} ·{" "}
              {[item.firstName, item.lastName].filter(Boolean).join(" ") ||
                "Learner"}{" "}
              · Submitted {when(item.submittedAt)}
            </button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        {after && (
          <button className={secondary} onClick={() => setAfter(null)}>
            First page
          </button>
        )}
        {next && (
          <button className={secondary} onClick={() => setAfter(next)}>
            Next page
          </button>
        )}
      </div>
      {selected && (
        <MarkWrittenWork
          key={selected}
          path={prefix + "/" + selected}
          onReviewed={() => {
            setSelected(null);
            setNotice("Marks and feedback published to the learner.");
            void list.refetch();
          }}
        />
      )}
    </section>
  );
}

function MarkWrittenWork({
  path,
  onReviewed,
}: {
  path: string;
  onReviewed: () => void;
}) {
  const detail = useQuery({
    queryKey: ["written-marking-detail", path],
    queryFn: ({ signal }) => api<Submission>(path, { signal }),
    retry: false,
  });
  const [marks, setMarks] = useState<
    Record<number, { awardedMarks: string; feedback: string }>
  >({});
  const review = useMutation({
    mutationFn: (submission: Submission) =>
      api<Receipt>(path + "/review", {
        method: "POST",
        body: {
          marks: submission.questions.map((_, index) => ({
            awardedMarks: Number(marks[index].awardedMarks),
            feedback: marks[index].feedback,
          })),
        },
      }),
    onSuccess: onReviewed,
  });
  if (detail.isPending) return <p role="status">Loading answers…</p>;
  if (detail.isError)
    return (
      <p role="alert">
        {detail.error.message}{" "}
        <button className={secondary} onClick={() => void detail.refetch()}>
          Retry
        </button>
      </p>
    );
  const submission = detail.data;
  if (submission.result)
    return <p role="status">This written work has already been marked.</p>;
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        review.mutate(submission);
      }}
    >
      <h3 className="font-semibold">{submission.title}</h3>
      {submission.questions.map((question, index) => {
        const mark = marks[index] ?? { awardedMarks: "", feedback: "" };
        return (
          <fieldset
            className="space-y-2 rounded-md border p-3"
            key={index}
            disabled={review.isPending}
          >
            <legend className="max-w-full break-words px-1">
              Question {index + 1} · {question.prompt}
            </legend>
            {question.rubric && (
              <p className="whitespace-pre-wrap break-words">
                Marking guide · {question.rubric}
              </p>
            )}
            {question.referenceAnswer && (
              <p className="whitespace-pre-wrap break-words">
                Reference answer · {question.referenceAnswer}
              </p>
            )}
            <p className="whitespace-pre-wrap break-words rounded-md bg-muted p-3">
              {submission.answers[index]}
            </p>
            <label className="block">
              Mark out of {question.maxMarks}
              <input
                className={field}
                required
                type="number"
                min={0}
                max={question.maxMarks}
                step={0.01}
                value={mark.awardedMarks}
                onChange={(event) =>
                  setMarks({
                    ...marks,
                    [index]: { ...mark, awardedMarks: event.target.value },
                  })
                }
              />
            </label>
            <label className="block">
              Feedback for the learner
              <textarea
                className={field}
                required
                minLength={2}
                maxLength={2000}
                value={mark.feedback}
                onChange={(event) =>
                  setMarks({
                    ...marks,
                    [index]: { ...mark, feedback: event.target.value },
                  })
                }
              />
            </label>
          </fieldset>
        );
      })}
      {review.error && <p role="alert">{review.error.message}</p>}
      <button className={primary} disabled={review.isPending}>
        {review.isPending ? "Publishing…" : "Publish marks and feedback"}
      </button>
    </form>
  );
}
