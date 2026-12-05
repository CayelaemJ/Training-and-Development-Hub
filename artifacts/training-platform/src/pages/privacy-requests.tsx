import { useEffect, useState } from "react";
import { api, when } from "@/lib/schoolApi";

const types = {
  access: "See my information",
  correction: "Correct my information",
  export: "Get a copy of my information",
  deletion: "Ask to delete my information",
  restriction: "Ask to limit use of my information",
  objection: "Object to use of my information",
} as const;
const statuses = {
  submitted: "Sent to school",
  reviewing: "Under review",
  completed: "Completed by the school",
  declined: "Declined by the school",
};

type Kind = keyof typeof types;
type Status = keyof typeof statuses;
type PrivacyRequest = {
  id: number;
  kind: Kind;
  status: Status;
  submittedAt: string;
  requesterId?: string;
  firstName?: string;
  lastName?: string;
};
type Page = { requests: PrivacyRequest[]; next: number | null };

const buttonClass = "min-h-12 rounded-md border px-3 py-2 text-sm font-medium focus-visible:outline-2 disabled:opacity-50";

export function PrivacyRequests({ schoolId, managesRequests }: { schoolId: number; managesRequests: boolean }) {
  const path = `/privacy/requests/${schoolId}`;
  const [page, setPage] = useState<Page | null>(null);
  const [review, setReview] = useState(false);
  const [kind, setKind] = useState<Kind>("access");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);

  const endpoint = review ? path + "/review" : path;
  useEffect(() => {
    let current = true;
    setError("");
    setPage(null);
    api<Page>(endpoint).then(result => {
      if (current) setPage(result);
    }).catch((reason: Error) => {
      if (current) setError(reason.message);
    });
    return () => { current = false; };
  }, [endpoint, revision]);

  async function change(target: string, body: unknown, message: string) {
    setPending(true);
    setError("");
    setNotice("");
    try {
      await api(target, {method: "POST", body});
      setNotice(message);
      setRevision(value => value + 1);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setPending(false);
    }
  }

  async function loadMore() {
    if (!page?.next) return;
    setError("");
    setPending(true);
    try {
      const result = await api<Page>(endpoint + "?before=" + page.next);
      setPage({ requests: [...page.requests, ...result.requests], next: result.next });
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setPending(false);
    }
  }

  return <section className="space-y-3 border-t pt-4">
    <h3 className="text-lg font-semibold">Privacy requests</h3>
    <p className="text-sm text-muted-foreground">Use this form for your own information. Contact the school directly if you are acting for someone else or need to share documents.</p>
    {managesRequests && <button type="button" className={buttonClass} disabled={pending} onClick={() => {
      setReview(value => !value);
      setNotice("");
    }}>{review ? "Show my requests" : "Review school requests"}</button>}
    {!review && <form className="flex flex-wrap items-end gap-3" onSubmit={event => {
      event.preventDefault();
      void change(path, {kind}, "Your request is with the school.");
    }}>
      <label className="grid gap-1 text-sm font-medium">
        What do you need?
        <select value={kind} onChange={event => setKind(event.target.value as Kind)} className="min-h-12 rounded-md border bg-background px-3">
          {Object.entries(types).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <button type="submit" className={buttonClass} disabled={pending}>Send request</button>
    </form>}
    {review && <p className="text-sm">Verify the requester and fulfil the request through the school’s approved process. Record the decision here after contacting them through that process.</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {error && <div role="alert" className="space-y-2 text-sm">
      <p>{error}</p>
      {!page && <button type="button" className={buttonClass} onClick={() => setRevision(value => value + 1)}>Try again</button>}
    </div>}
    {!page && !error && <p role="status" className="text-sm">Loading requests…</p>}
    {page?.requests.length === 0 && <p className="text-sm">No requests yet.</p>}
    {!!page?.requests.length && <ul className="divide-y">
      {page.requests.map(row => <li key={row.id} className="space-y-2 py-3">
        <p className="font-medium">{types[row.kind]} · #{row.id}</p>
        <p className="text-sm">{statuses[row.status]} · {when(row.submittedAt)}</p>
        {review && <p className="text-sm">{[row.firstName, row.lastName].filter(Boolean).join(" ") || "School account"} · {row.requesterId}</p>}
        {review && row.status === "submitted" && <button className={buttonClass} disabled={pending} onClick={() =>
          void change(endpoint + "/" + row.id, {action: "reviewing"}, "Review started.")}>Start review</button>}
        {review && row.status === "reviewing" && <div className="flex flex-wrap gap-2">
          <button className={buttonClass} disabled={pending} onClick={() =>
            void change(endpoint + "/" + row.id, {action: "completed"}, "Request marked completed.")}>Record completion</button>
          <button className={buttonClass} disabled={pending} onClick={() =>
            void change(endpoint + "/" + row.id, {action: "declined"}, "Request marked declined.")}>Record decline</button>
        </div>}
      </li>)}
    </ul>}
    {page?.next && <button type="button" className={buttonClass} disabled={pending} onClick={() => void loadMore()}>Load more requests</button>}
  </section>;
}
