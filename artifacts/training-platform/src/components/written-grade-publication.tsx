import { useEffect, useRef, useState } from "react";

type Mark = {
  id: number;
  title: string;
  learnerId: string;
  awardedMarks: number;
  maxMarks: number;
  proposedMarks: number;
  assessmentMax: number;
};
type Page = { items: Mark[]; next: number | null };

export function WrittenGradePublication({ school, onPublished }: { school: string; onPublished: () => void }) {
  const endpoint = `/api/organizations/${school}/academic`;
  const [page, setPage] = useState<Page | null>(null);
  const [after, setAfter] = useState<number | null>(null);
  const [revision, refresh] = useState(0);
  const [selected, setSelected] = useState<Mark | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const publication = useRef<AbortController | null>(null);
  useEffect(() => () => publication.current?.abort(), []);

  useEffect(() => {
    const request = new AbortController();
    setPage(null);
    fetch(endpoint + "/pending-written-marks" + (after ? "?after=" + after : ""), {
      credentials: "include", cache: "no-store", signal: request.signal,
    }).then(async response => {
      if (!response.ok) throw Error("The written marks could not load.");
      return response.json() as Promise<Page>;
    }).then(result => {
      if (!request.signal.aborted) setPage(result);
    }).catch(() => {
      if (!request.signal.aborted) setError("The written marks could not load. Try again.");
    });
    return () => request.abort();
  }, [endpoint, after, revision]);

  async function publish(assessment: Mark) {
    if (publication.current) return;
    const request = new AbortController();
    publication.current = request;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const response = await fetch(`${endpoint}/written-marks/${assessment.id}/publish`, {
        method: "POST", credentials: "include", cache: "no-store", signal: request.signal,
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason, expectedMarks: assessment.proposedMarks, assessmentMax: assessment.assessmentMax }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw Error(result?.error ?? "The written mark could not be published.");
      }
      if (request.signal.aborted) return;
      setSelected(null);
      setReason("");
      setNotice("The written mark was published to the gradebook.");
      refresh(value => value + 1);
      onPublished();
    } catch (failure) {
      if (!request.signal.aborted) setError(failure instanceof Error ? failure.message : "The written mark could not be published.");
    } finally {
      publication.current = null;
      if (!request.signal.aborted) setBusy(false);
    }
  }

  return <section className="space-y-3 rounded-xl border bg-card p-5" aria-labelledby="written-grade-publication">
    <h2 id="written-grade-publication" className="text-lg font-semibold">Publish educator-marked written work</h2>
    <p className="text-sm text-muted-foreground">Confirm the converted mark for a linked assessment. Published grades appear in learner reports.</p>
    {error && <p role="alert" className="text-sm">{error}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {!page && !error && <p role="status" className="text-sm">Loading marks…</p>}
    {!page && error && <button type="button" className="min-h-12 rounded-md border px-3" onClick={() => {
      setError(""); refresh(value => value + 1);
    }}>Retry loading</button>}
    {page?.items.length === 0 && <p className="text-sm text-muted-foreground">No linked marks are ready to publish on this page.</p>}
    {page?.items.map(item => <div className="space-y-2 border-b py-3" key={item.id}>
      <p className="font-medium">{item.title}</p>
      <p className="text-sm">Learner {item.learnerId} · Written mark {item.awardedMarks}/{item.maxMarks} · Gradebook mark {item.proposedMarks}/{item.assessmentMax}</p>
      {selected?.id === item.id ? <form className="space-y-2" onSubmit={event => {
        event.preventDefault(); void publish(item);
      }}>
        <label className="block text-sm">
          Reason for publishing the mark
          <textarea required value={reason} maxLength={2000} onChange={event => setReason(event.target.value)}
            className="mt-1 block w-full rounded-md border bg-background p-2" />
        </label>
        <button className="min-h-12 rounded-md bg-primary px-3 text-primary-foreground disabled:opacity-50"
          disabled={busy || reason.trim().length < 5}>Publish to gradebook</button>
        <button type="button" className="ml-2 min-h-12 rounded-md border px-3" disabled={busy} onClick={() => setSelected(null)}>Cancel</button>
      </form> : <button type="button" className="min-h-12 rounded-md border px-3" disabled={busy} onClick={() => {
        setSelected(item); setReason(""); setError("");
      }}>Review publication</button>}
    </div>)}
    {page?.next != null && <button type="button" disabled={busy} className="min-h-12 rounded-md border px-3" onClick={() => {
      setSelected(null); setError(""); setAfter(page.next);
    }}>Next page</button>}
    {after !== null && <button type="button" disabled={busy} className="min-h-12 rounded-md border px-3" onClick={() => {
      setSelected(null); setError(""); setAfter(null);
    }}>First page</button>}
  </section>;
}
