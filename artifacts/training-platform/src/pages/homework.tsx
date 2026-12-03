import { useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { api, when, type SchoolOption } from "@/lib/schoolApi";

type Homework = {
  id: number;
  title: string;
  category: "assignment" | "project";
  subject: string;
  term: string;
  year: number;
  dueAt: string | null;
  instructions: string | null;
};

type HomeworkPageResult = { items: Homework[]; nextBefore: number | null };

export default function HomeworkPage() {
  const [schoolId, setSchoolId] = useState<number | null>(null);
  const schools = useQuery({
    queryKey: ["homework-schools"],
    queryFn: async ({ signal }) => {
      const options = await api<SchoolOption[]>("/organizations", { signal });
      return options.filter((option) => option.role === "learner");
    },
    retry: false,
  });
  const selected = schoolId ?? schools.data?.[0]?.id ?? null;
  const homework = useInfiniteQuery({
    queryKey: ["homework", selected],
    enabled: selected !== null,
    initialPageParam: null as number | null,
    queryFn: ({ pageParam, signal }) => api<HomeworkPageResult>(
      `/organizations/${selected}/academic/my-homework${pageParam == null ? "" : `?before=${pageParam}`}`, { signal },
    ),
    getNextPageParam: (page) => page.nextBefore ?? undefined,
    retry: false,
  });
  const items = homework.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <header className="space-y-2 border-b pb-5">
        <h1 className="font-display text-3xl sm:text-4xl">My homework</h1>
        <p className="text-muted-foreground">Read assignments and projects for your school subjects.</p>
      </header>
      {schools.isPending && <p role="status">Finding your schools…</p>}
      {schools.isError && <div role="alert" className="space-y-2"><p>Your schools couldn’t load.</p><button type="button" className="button button-outline" onClick={() => void schools.refetch()}>Try again</button></div>}
      {schools.isSuccess && !selected && <p>You’ll see homework here after your school enrols you in a subject.</p>}
      {selected !== null && (
        <>
          <div className="max-w-md">
            <label htmlFor="homework-school" className="font-medium">School</label>
            <select id="homework-school" className="mt-1 block min-h-12 w-full rounded-md border bg-background p-2" value={selected} onChange={(event) => setSchoolId(Number(event.target.value))}>
              {schools.data?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </div>
          {homework.isPending && <p role="status">Loading your homework…</p>}
          {homework.isError && !items.length && <div role="alert" className="space-y-2"><p>{homework.error.message}</p><button type="button" className="button button-outline" onClick={() => void homework.refetch()}>Try again</button></div>}
          {homework.isSuccess && !items.length && <p>There is no homework for your subjects yet.</p>}
          {items.length > 0 && <ul className="space-y-3" aria-label="Homework list">
            {items.map((item) => <li key={item.id}>
              <article className="space-y-2 rounded-xl border bg-card p-4">
                <h2 className="break-words text-lg font-semibold">{item.title}</h2>
                <p className="text-sm text-muted-foreground">{item.subject} · {item.term}, {item.year} · {item.category}</p>
                <p>{item.dueAt ? <>Due <time dateTime={item.dueAt}>{when(item.dueAt)}</time></> : "No due date listed."}</p>
                <p className="whitespace-pre-wrap break-words">{item.instructions || "Ask your teacher for instructions."}</p>
              </article>
            </li>)}
          </ul>}
          {homework.isFetchNextPageError && <p role="alert">The next page couldn’t load. You can try again.</p>}
          {homework.hasNextPage && <button type="button" className="button button-outline min-h-12" disabled={homework.isFetchingNextPage} onClick={() => void homework.fetchNextPage()}>
            {homework.isFetchingNextPage ? "Loading…" : "Load more homework"}
          </button>}
        </>
      )}
      <div className="flex flex-wrap gap-3">
        <Link href="/learner-success" className="button button-outline min-h-12">Ask my teacher for help</Link>
        <Link href="/written-exams" className="button button-outline min-h-12">Open online written work</Link>
      </div>
    </section>
  );
}
