import { useEffect, useState, type FormEvent } from "react";
import { api } from "@/lib/schoolApi";

type School = { id: number; name: string; learnerCount: number | null; recordedAttendanceRate: number | null };
type Overview = { year: number; schools: School[]; minimumCohort: number; nextAfter: number | null };

export default function EducationCommandPage() {
  const [request, setRequest] = useState(() => ({ year: new Date().getFullYear(), after: 0 }));
  const [year, setYear] = useState(String(request.year));
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setData(null);
    const search = new URLSearchParams({ year: String(request.year), after: String(request.after) });
    api<Overview>(`/education-command/overview?${search}`, { signal: controller.signal })
      .then(setData)
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [request]);

  function chooseYear(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRequest({ year: Number(year), after: 0 });
  }

  return (
    <section className="mx-auto max-w-6xl space-y-6 pb-16">
      <header className="space-y-2 border-b pb-5">
        <h1 className="font-display text-3xl sm:text-4xl">Education Command Centre</h1>
        <p className="text-sm text-muted-foreground">Institution-level reporting for authorised leaders.</p>
      </header>
      <form className="flex flex-wrap items-end gap-3" onSubmit={chooseYear}>
        <label className="block max-w-xs text-sm">Academic year
          <input className="mt-1 block min-h-12 w-full rounded-md border bg-background p-3" type="number"
            min={2000} max={2200} required value={year} onChange={event => setYear(event.target.value)} />
        </label>
        <button className="min-h-12 rounded-md border px-4">Show report</button>
      </form>
      {error && <p className="rounded-md border p-3" role="alert">{error}</p>}
      {!data && !error && <p role="status">Loading your authorised reports…</p>}
      {data && (
        <section className="space-y-3 rounded-xl border p-5" aria-labelledby="education-command-report">
          <h2 id="education-command-report" className="font-display text-xl">Authorised institutions in {data.year}</h2>
          <p className="text-sm text-muted-foreground">The attendance rate covers entered records only. Each reported group needs at least {data.minimumCohort} distinct learners.</p>
          {data.schools.length === 0 && <p className="text-sm text-muted-foreground">No institutions to show for this page.</p>}
          {data.schools.map(school => (
            <div key={school.id} className="flex flex-wrap justify-between gap-3 border-b py-3">
              <strong>{school.name}</strong>
              <span className="text-sm">
                {school.learnerCount === null ? "Learner count withheld" : `${school.learnerCount} learners`}
                {" · "}
                {school.recordedAttendanceRate === null ? "Attendance rate withheld" : `${school.recordedAttendanceRate}% recorded attendance`}
              </span>
            </div>
          ))}
          <div className="flex flex-wrap gap-3">
            {request.after > 0 && <button className="min-h-12 rounded-md border px-4"
              onClick={() => setRequest({ year: request.year, after: 0 })}>First page</button>}
            {data.nextAfter !== null && <button className="min-h-12 rounded-md border px-4"
              onClick={() => setRequest({ year: request.year, after: data.nextAfter ?? 0 })}>Next page</button>}
          </div>
        </section>
      )}
    </section>
  );
}
