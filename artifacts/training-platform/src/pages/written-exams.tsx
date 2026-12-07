import { useEffect, useState } from "react";
import { useLearningToolCapabilities } from "@/lib/learning-tools";
import { SchoolWrittenWork } from "@/components/educator-written-work";

type Material = { id: number; title: string; fileName: string };
type Question = { prompt: string; type: string; maxMarks: number };
type Exam = { id: number; title: string; difficulty: string; questions: Question[] };
type Mark = { questionIndex: number; awardedMarks: number; maxMarks: number; feedback: string; needsReview: boolean };
type Assignment = { id:number; examId:number; title:string; organization:string; dueAt:string|null };
type ReviewedResult = { submissionId:number; title:string; organization:string; aiPercentage:number; effectivePercentage:number; reviewStatus:"ai_provisional"|"assessor_adjusted"; questions:{questionIndex:number; maxMarks:number; aiMarks:number; effectiveMarks:number; overridden:boolean; reviewReason:string|null}[] };
type Result = { percentage: number; awardedMarks: number; maxMarks: number; feedback: Mark[]; reviewRequired: number };

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch("/api" + url, { credentials: "include", ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || "Request failed");
  }
  return response.json() as Promise<T>;
}
export default function WrittenExamsPage() {
  const capabilities = useLearningToolCapabilities();
  const generationAvailable = capabilities.data?.writtenExamGeneration === true;
  const markingAvailable = capabilities.data?.writtenMarking === true;
  const [materials, setMaterials] = useState<Material[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [results, setResults] = useState<ReviewedResult[]>([]);
  const [activeAssignment, setActiveAssignment] = useState<number|null>(null);
  const [exams, setExams] = useState<Exam[]>([]);
  const [materialId, setMaterialId] = useState("");
  const [difficulty, setDifficulty] = useState("intermediate");
  const [questionCount, setQuestionCount] = useState(5);
  const [exam, setExam] = useState<Exam | null>(null);
  const [answers, setAnswers] = useState<string[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    Promise.all([request<Material[]>("/materials"), request<Exam[]>("/written-exams"),request<Assignment[]>("/my-assignments")])
      .then(([m, e, a]) => { setMaterials(m); setExams(e); setAssignments(a); })
      .then(() => request<ReviewedResult[]>("/my-assignment-results").then(setResults).catch(() => setResults([])))
      .catch(e => setError(e.message));
  }, []);
  async function generate() {
    if (!materialId || !generationAvailable) return;
    setWorking(true); setError(""); setResult(null);
    try {
      const e = await request<Exam>("/materials/" + materialId + "/written-exams", {
        method: "POST", body: JSON.stringify({ questionCount, difficulty }),
      });
      setExams(prev => [e, ...prev]); setActiveAssignment(null); selectExam(e);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to generate exam"); }
    finally { setWorking(false); }
  }
  function selectExam(e: Exam) { setExam(e); setResult(null); setAnswers(e.questions.map(() => "")); }
  async function openAssignment(a:Assignment){setError("");try{const e=await request<Exam>("/assignments/"+a.id+"/exam");setActiveAssignment(a.id);selectExam(e)}catch(e){setError(e instanceof Error?e.message:"Cannot open assignment")}}
  async function submit() {
    if (!markingAvailable) return;
    if (!exam || answers.some(a => !a.trim())) { setError("Please answer every question before submitting."); return; }
    setWorking(true); setError("");
    try {
      const r = await request<Result>("/written-exams/" + exam.id + "/attempts", {
        method: "POST", body: JSON.stringify({ answers, ...(activeAssignment?{assignmentId:activeAssignment}:{}) }),
      });
      setResult(r);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to mark exam"); }
    finally { setWorking(false); }
  }
  return <section className="mx-auto max-w-4xl space-y-7 pb-12">
    <header className="space-y-2"><p className="text-sm uppercase tracking-widest text-muted-foreground">Learning assessment</p>
      <h1 className="text-3xl font-semibold">Written examinations</h1>
      <p className="text-muted-foreground">Open your written assessments and review feedback from earlier submissions.</p>
    </header>
    <SchoolWrittenWork />
    {error && <div role="alert" className="rounded-lg border border-destructive p-4 text-sm">{error}</div>}
    {generationAvailable ? <div className="rounded-xl border bg-card p-5 space-y-4">
      <h2 className="text-xl font-semibold">Create an examination</h2>
      <label className="block text-sm">Source material
        <select className="mt-2 w-full rounded-md border bg-background p-3" value={materialId} onChange={e => setMaterialId(e.target.value)}>
          <option value="">Choose an uploaded document</option>
          {materials.map(m => <option key={m.id} value={m.id}>{m.title} ({m.fileName})</option>)}
        </select>
      </label>
      {materials.length === 0 && <p className="text-sm text-muted-foreground">Upload a document under Study materials first, then return here.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">Difficulty
          <select className="mt-2 w-full rounded-md border bg-background p-3" value={difficulty} onChange={e => setDifficulty(e.target.value)}>
            <option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option>
          </select>
        </label>
        <label className="block text-sm">Number of questions
          <input className="mt-2 w-full rounded-md border bg-background p-3" type="number" min="1" max="15" value={questionCount} onChange={e => setQuestionCount(Math.max(1, Math.min(15, Number(e.target.value) || 1)))} />
        </label>
      </div>
      <button disabled={!materialId || working} onClick={generate} className="rounded-md bg-primary px-5 py-3 text-primary-foreground disabled:opacity-50">{working ? "Working…" : "Generate written examination"}</button>
    </div> : <p className="text-sm text-muted-foreground" role="status">{capabilities.isPending ? "Checking examination tools…" : "New written exams from uploads are unavailable. You can still open existing examinations."}</p>}
    {results.length>0 && <section className="space-y-3" aria-labelledby="assignment-results-heading"><h2 id="assignment-results-heading" className="text-xl font-semibold">Your assignment results</h2><ul className="space-y-2">{results.map(r=><li key={r.submissionId} className="rounded-md border p-3 text-sm"><p><strong>{r.title}</strong> · {r.organization} · {r.reviewStatus==="assessor_adjusted"?<>Reviewed score {r.effectivePercentage}% <span className="text-muted-foreground">(AI {r.aiPercentage}%)</span></>:<>AI score {r.aiPercentage}% <span className="text-muted-foreground">· not yet reviewed by an assessor</span></>}</p>{r.questions.filter(q=>q.overridden).map(q=><p key={q.questionIndex} className="text-muted-foreground">Q{q.questionIndex+1}: {q.effectiveMarks}/{q.maxMarks} after review (AI {q.aiMarks}){q.reviewReason?<> — {q.reviewReason}</>:null}</p>)}</li>)}</ul></section>}
    {assignments.length>0 && <section className="space-y-3"><h2 className="text-xl font-semibold">Assigned to you</h2><div className="flex flex-wrap gap-2">{assignments.map(a=><button key={a.id} className="rounded-md border px-4 py-3 text-sm" onClick={()=>openAssignment(a)}>{a.title} · {a.organization}{a.dueAt ? " · Due "+new Date(a.dueAt).toLocaleDateString() : ""}</button>)}</div></section>}
    {exams.length > 0 && <section className="space-y-3"><h2 className="text-xl font-semibold">Your examinations</h2>
      <div className="flex flex-wrap gap-2">{exams.map(e => <button key={e.id} onClick={() => {setActiveAssignment(null);selectExam(e)}} className="rounded-md border px-4 py-2 text-sm hover:bg-muted">{e.title} · {e.questions.length} questions</button>)}</div>
    </section>}
    {exam && <section className="space-y-5"><div className="border-b pb-4"><h2 className="text-2xl font-semibold">{exam.title}</h2>
      <p className="text-sm text-muted-foreground">{exam.questions.reduce((s,q) => s+q.maxMarks,0)} marks · {exam.difficulty}</p></div>
      {!markingAvailable && <p role="status" className="rounded-lg border p-4 text-sm">Online submissions are unavailable. If this assessment was assigned to you, contact your teacher for submission instructions.</p>}
      {exam.questions.map((q,i) => <article key={i} className="rounded-xl border bg-card p-5 space-y-3">
        <div className="flex justify-between gap-3 text-sm text-muted-foreground"><span>Question {i+1} · {q.type.replaceAll("_"," ")}</span><span>{q.maxMarks} marks</span></div>
        <h3 className="font-medium">{q.prompt}</h3>
        {markingAvailable && <textarea aria-label={`Answer to question ${i+1}`} rows={q.type === "short_answer" ? 4 : 8} maxLength={15000} disabled={!!result}
          className="w-full rounded-md border bg-background p-3 text-sm" placeholder="Write your answer in your own words…"
          value={answers[i] ?? ""} onChange={e => setAnswers(prev => prev.map((a,j) => j===i ? e.target.value : a))} />}
        {result?.feedback.find(m => m.questionIndex===i) && (() => { const mark = result.feedback.find(m => m.questionIndex===i)!; return <div className="rounded-md bg-muted p-4 text-sm space-y-1">
          <p className="font-semibold">Awarded {mark.awardedMarks} / {mark.maxMarks} marks {mark.needsReview ? "· Human review advised" : ""}</p><p>{mark.feedback}</p></div>; })()}
      </article>)}
      {markingAvailable && (!result ? <button disabled={working} onClick={submit} className="rounded-md bg-primary px-6 py-3 text-primary-foreground disabled:opacity-50">{working ? "Marking…" : "Submit my answers"}</button>
        : <div aria-live="polite" className="rounded-xl border p-6"><h3 className="text-xl font-semibold">Your result: {result.percentage}%</h3>
          <p>{result.awardedMarks} / {result.maxMarks} marks</p>
          <p className="mt-2 text-sm text-muted-foreground">{result.reviewRequired ? "Your teacher needs to check some answers. This score may change." : "AI feedback: ask your teacher or assessor to check the score."}</p>
        </div>)}
    </section>}
  </section>;
}
