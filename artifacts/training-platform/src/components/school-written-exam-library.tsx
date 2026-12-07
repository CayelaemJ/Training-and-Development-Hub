import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "wouter";

type Exam = { id: number; title: string; schoolId: number | null };
type Group = { id: number; name: string };
type Page = { items: Exam[]; next: number | null };
type Question = { key: string; type: string; prompt: string; maxMarks: string; rubric: string; referenceAnswer: string };
const field = "mt-1 min-h-12 w-full rounded-md border bg-background px-3 py-2 focus-visible:outline-2";
const button = "min-h-12 rounded-md border px-4 py-2 focus-visible:outline-2 disabled:opacity-50";
const primary = button + " bg-primary text-primary-foreground";
const newQuestion = (): Question => ({ key: crypto.randomUUID(), type: "short_answer", prompt: "", maxMarks: "5", rubric: "", referenceAnswer: "" });

async function write<T>(path: string, body: object): Promise<T> {
  const response = await fetch(path, {
    method: "POST", cache: "no-store", credentials: "include",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw Error(data?.error || "The request could not be completed. Try again.");
  return data as T;
}

export function SchoolWrittenExamLibrary({ school, groups, onAssigned }: { school: number; groups: Group[]; onAssigned: () => void }) {
  const endpoint = `/api/organizations/${school}`;
  const [items, setItems] = useState<Exam[]>([]);
  const savedExam = useRef<Exam | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [cursor, setCursor] = useState<number | null>(null);
  const [revision, reload] = useState(0);
  const [questions, setQuestions] = useState<Question[]>(() => [newQuestion()]);
  const [draftKey, setDraftKey] = useState<string>(() => crypto.randomUUID());
  const [title, setTitle] = useState("");
  const [difficulty, setDifficulty] = useState("intermediate");
  const [groupId, setGroup] = useState("");
  const [examId, setExam] = useState("");
  const [dueAt, setDue] = useState("");
  const [busy, setBusy] = useState<"draft" | "assignment" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const request = new AbortController();
    setLoading(true); setLoadFailed(false);
    fetch(endpoint + "/written-exam-library" + (cursor ? "?before=" + cursor : ""), {
      credentials: "include", cache: "no-store", signal: request.signal,
    }).then(async response => {
      if (!response.ok) throw Error("The exam library could not load.");
      return response.json() as Promise<Page>;
    }).then(page => {
      if (request.signal.aborted) return;
      const latest = savedExam.current;
      setItems(previous => {
        if (cursor) return [...previous, ...page.items.filter(exam => !previous.some(item => item.id === exam.id))];
        return latest && !page.items.some(exam => exam.id === latest.id) ? [latest, ...page.items] : page.items;
      });
      setNext(page.next);
    }).catch(() => {
      if (!request.signal.aborted) setLoadFailed(true);
    }).finally(() => {
      if (!request.signal.aborted) setLoading(false);
    });
    return () => request.abort();
  }, [endpoint, cursor, revision]);

  function editQuestions(revised: Question[]) {
    setQuestions(revised);
    setDraftKey(crypto.randomUUID());
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy("draft"); setError(""); setNotice("");
    try {
      const created = await write<Exam>(endpoint + "/written-exam-library", {
        title, difficulty, requestKey: draftKey,
        questions: questions.map(({ type, prompt, maxMarks, rubric, referenceAnswer }) => ({
          prompt, maxMarks: Number(maxMarks), rubric, referenceAnswer, type,
        })),
      });
      savedExam.current = created;
      setExam(String(created.id)); setItems(previous => [created, ...previous.filter(item => item.id !== created.id)]);
      setTitle(""); editQuestions([newQuestion()]);
      setNotice("Exam saved. Choose a learner group below when you are ready to assign it.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The exam could not be saved.");
    } finally { setBusy(null); }
  }

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!examId || !groupId || busy) return;
    setBusy("assignment"); setError(""); setNotice("");
    try {
      await write(endpoint + "/assignments", {
        groupId: Number(groupId), examId: Number(examId),
        ...(dueAt ? { dueAt: new Date(dueAt).toISOString() } : {}),
      });
      setNotice("Exam assigned. Learners can open it under Written examinations.");
      setGroup(""); setDue("");
      onAssigned();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The exam could not be assigned.");
    } finally { setBusy(null); }
  }

  return <section aria-labelledby="school-written-exam-heading" className="space-y-5 rounded-xl border bg-card p-5">
    <h2 id="school-written-exam-heading" className="text-lg font-semibold">School written exams</h2>
    {error && <p role="alert" className="text-sm">{error}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    <details className="space-y-3">
      <summary className="min-h-12 cursor-pointer py-2 font-medium focus-visible:outline-2">Write a new exam</summary>
      <form onSubmit={save} className="space-y-4">
        <p className="text-sm text-muted-foreground">Write each question and its private marking guide. Learners see the questions after you assign the exam.</p>
        <fieldset className="space-y-3" disabled={!!busy}>
          <label className="block text-sm">Exam title<input required minLength={3} maxLength={200} className={field} value={title}
            onChange={event => { setTitle(event.target.value); setDraftKey(crypto.randomUUID()); }} /></label>
          <label className="block text-sm">Difficulty<select className={field} value={difficulty}
            onChange={event => { setDifficulty(event.target.value); setDraftKey(crypto.randomUUID()); }}>
            <option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option>
          </select></label>
          {questions.map((question, index) => {
            const change = (name: keyof Omit<Question, "key">, value: string) =>
              editQuestions(questions.map(item => item.key === question.key ? { ...item, [name]: value } : item));
            return <fieldset key={question.key} className="space-y-2 rounded-md border p-3">
              <legend className="px-1 text-sm font-medium">Question {index + 1}</legend>
              <label className="block text-sm">Question type<select className={field} value={question.type} onChange={event => change("type", event.target.value)}>
                <option value="short_answer">Short answer</option><option value="long_answer">Long answer</option><option value="scenario">Scenario</option>
              </select></label>
              <label className="block text-sm">Question text<textarea rows={2} required minLength={5} maxLength={1000} className={field} value={question.prompt}
                onChange={event => change("prompt", event.target.value)} /></label>
              <label className="block text-sm">Maximum marks<input required type="number" min="1" max="25" className={field + " max-w-28"} value={question.maxMarks}
                onChange={event => change("maxMarks", event.target.value)} /></label>
              <label className="block text-sm">Marking guide<textarea rows={2} required minLength={3} maxLength={1000} className={field} value={question.rubric}
                onChange={event => change("rubric", event.target.value)} /></label>
              <label className="block text-sm">Example answer<textarea rows={2} required minLength={3} maxLength={1000} className={field} value={question.referenceAnswer}
                onChange={event => change("referenceAnswer", event.target.value)} /></label>
              {questions.length > 1 && <button type="button" className={button}
                onClick={() => editQuestions(questions.filter(item => item.key !== question.key))}>Remove question {index + 1}</button>}
            </fieldset>;
          })}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} disabled={questions.length >= 15}
              onClick={() => editQuestions([...questions, newQuestion()])}>Add question</button>
            <button type="submit" className={primary}>{busy === "draft" ? "Saving…" : "Save exam"}</button>
          </div>
        </fieldset>
      </form>
    </details>

    <form onSubmit={assign} className="space-y-3 border-t pt-4">
      <h3 className="font-medium">Assign written exam</h3>
      {loading && <p role="status" className="text-sm">Loading exams…</p>}
      {loadFailed && <p role="alert" className="text-sm">The exam library could not load.{" "}
        <button type="button" className={button} onClick={() => reload(value => value + 1)}>Retry</button></p>}
      {groups.length === 0 && <p className="text-sm text-muted-foreground">Create a learner group before assigning an exam.</p>}
      <fieldset disabled={!!busy} className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Assignment group<select required className={field} value={groupId} onChange={e => setGroup(e.target.value)}>
          <option value="">Choose a learner group</option>
          {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
        </select></label>
        <label className="text-sm">Written exam<select required className={field} value={examId} onChange={e => setExam(e.target.value)}>
          <option value="">Choose an exam</option>
          {items.map(exam => <option key={exam.id} value={exam.id}>{exam.title}</option>)}
        </select></label>
        <label className="text-sm">Due date and time (optional)<input type="datetime-local" className={field} value={dueAt} onChange={e => setDue(e.target.value)} /></label>
        <div className="flex items-end"><button type="submit" className={primary} disabled={!groupId || !examId}>
          {busy === "assignment" ? "Assigning…" : "Assign exam"}
        </button></div>
      </fieldset>
      {next !== null && <button type="button" className={button} disabled={loading || !!busy}
        onClick={() => setCursor(next)}>Load more exams</button>}
      <p className="text-sm text-muted-foreground">To publish reviewed marks in reports, link the assignment to a gradebook assessment in <Link href="/academics" className="underline">Academics</Link>.</p>
    </form>
  </section>;
}
