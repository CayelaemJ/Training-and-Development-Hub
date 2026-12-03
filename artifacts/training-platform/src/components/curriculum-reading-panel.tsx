import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/schoolApi";

type ReadOption = { level: string; subject: string; language: string };
type Passage = {
  documentId: string;
  title: string;
  excerpt: string;
  topic: string;
  documentVersion: string;
  issuingAuthority: string;
  sourceUrl: string;
};
type SearchResult = { passages: Passage[]; message: string };

const control = "min-h-12 rounded-lg border bg-background px-3 py-2 focus-visible:outline-2";
const button = "min-h-12 rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground focus-visible:outline-2 disabled:opacity-50";

export function CurriculumReadingPanel({ schoolId }: { schoolId: string }) {
  const path = `/organizations/${schoolId}/curriculum-knowledge`;
  const [options, setOptions] = useState<ReadOption[] | null>(null);
  const [selected, setSelected] = useState("");
  const [question, setQuestion] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setError("");
    setOptions(null);
    setNotice("");
    api<{ options: ReadOption[] }>(path).then(data => {
      if (!current) return;
      setOptions(data.options);
      if (data.options.length === 1) setSelected("0");
    }).catch((reason: unknown) => {
      if (!current) return;
      if (reason instanceof ApiError && reason.status === 404) {
        setNotice("Curriculum reading is unavailable for this school. You can ask your teacher for help.");
        return;
      }
      setError("The reading list could not load. Try again.");
    });
    return () => { current = false; };
  }, [path, attempt]);

  const choice = selected ? options?.[Number(selected)] : undefined;
  async function search() {
    if (!choice || question.trim().length < 2) return;
    setBusy(true);
    setResult(null);
    setError("");
    try {
      setResult(await api<SearchResult>(path + "/search", {
        method: "POST",
        body: { ...choice, question: question.trim() },
      }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The search could not finish. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="space-y-4 rounded-xl border p-5">
    <h2 className="font-display text-xl">Read about a topic</h2>
    <p className="text-sm text-muted-foreground">Find passages from sources approved for your school’s curriculum. Enter a topic or schoolwork question.</p>
    {error && <div role="alert" className="space-y-2">
      <p>{error}</p>
      {!options && <button type="button" className={button} onClick={() => setAttempt(value => value + 1)}>Try again</button>}
    </div>}
    {notice && <p role="status">{notice}</p>}
    {!options && !error && !notice && <p role="status">Loading the reading list…</p>}
    {options?.length === 0 && <p role="status">There are no approved readings for this school’s curriculum yet.</p>}
    {!!options?.length && <form className="grid gap-3" onSubmit={event => {
      event.preventDefault();
      void search();
    }}>
      <label className="grid gap-1 text-sm font-medium">
        Grade, subject and language
        <select required value={selected} className={control} disabled={busy} onChange={event => {
          setSelected(event.target.value);
          setResult(null);
        }}>
          <option value="">Choose an option</option>
          {options.map(({level, subject, language}, index) => <option key={`${level}:${subject}:${language}`} value={index}>
            {level} · {subject} · {language}
          </option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-medium">
        Topic or question
        <input required value={question} minLength={2} maxLength={500} disabled={busy} className={control}
          onChange={event => { setQuestion(event.target.value); setResult(null); }} />
      </label>
      <button type="submit" disabled={busy || !choice} className={`justify-self-start ${button}`}>
        {busy ? "Searching…" : "Find readings"}
      </button>
    </form>}
    {busy && <p role="status">Looking in your school’s curriculum…</p>}
    {result && <div className="space-y-3">
      <p role="status">{result.message}</p>
      {result.passages.map(passage => <article className="space-y-2 rounded-lg border p-3" key={passage.documentId}>
        <h3 className="font-semibold">{passage.topic}</h3>
        <blockquote className="border-s-2 ps-3 leading-relaxed">{passage.excerpt}</blockquote>
        <a className="inline-flex min-h-12 items-center underline underline-offset-2" href={passage.sourceUrl} target="_blank" rel="noopener noreferrer">
          {passage.title} ({passage.issuingAuthority}, {passage.documentVersion})
        </a>
      </article>)}
    </div>}
  </section>;
}
