import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, when } from "@/lib/schoolApi";

type UpdateStatus = {
  current: { message: string; publishedAt: string } | null;
};
type Publish = { action: "publish"; message: string; requestKey: string };

const button = "min-h-12 rounded-lg border px-4 disabled:opacity-50";

export function FamilySupportUpdate({
  org,
  ticket,
}: {
  org: string;
  ticket: number;
}) {
  const route = `/organizations/${org}/support/${ticket}/family-update`;
  const key = ["support-family-update", org, ticket];
  const client = useQueryClient();
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState<Publish>();
  const status = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api<UpdateStatus>(route, { signal }),
  });
  const save = useMutation({
    mutationFn: (body: Publish | { action: "withdraw" }) =>
      api<void>(route, { method: "POST", body }),
    onSuccess: async () => {
      setDraft(undefined);
      setMessage("");
      await client.invalidateQueries({ queryKey: key });
    },
  });
  return (
    <section
      className="space-y-3 rounded-xl border p-4"
      aria-labelledby="family-support-update-title"
    >
      <h3 id="family-support-update-title" className="font-medium">
        Family update
      </h3>
      <p className="text-sm text-muted-foreground">
        Write a brief next step families can use at home. Only guardians your
        school has verified can read it. Keep private circumstances, marks and
        case notes in the support workspace.
      </p>
      {status.isLoading && <p role="status">Loading family update…</p>}
      {status.error && (
        <p role="alert">
          {status.error.message}{" "}
          <button
            type="button"
            className={button}
            onClick={() => void status.refetch()}
          >
            Retry
          </button>
        </p>
      )}
      {status.data && !status.isError && (
        <>
          {status.data.current && (
            <div className="space-y-2" role="status">
              <p className="text-sm text-muted-foreground">
                Shared {when(status.data.current.publishedAt)}
              </p>
              <p className="whitespace-pre-wrap break-words text-sm">
                {status.data.current.message}
              </p>
              <button
                type="button"
                className={button}
                disabled={save.isPending}
                onClick={() => save.mutate({ action: "withdraw" })}
              >
                Withdraw family update
              </button>
            </div>
          )}
          <form
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const text = message.trim();
              if (save.isPending || text.length < 10) return;
              const request =
                draft?.message === text
                  ? draft
                  : {
                      action: "publish" as const,
                      message: text,
                      requestKey: crypto.randomUUID(),
                    };
              setDraft(request);
              save.mutate(request);
            }}
          >
            <label className="text-sm" htmlFor="family-support-message">
              Message for verified guardians
            </label>
            <textarea
              className="min-h-24 w-full rounded-lg border bg-background px-3 py-2"
              id="family-support-message"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              required
              minLength={10}
              maxLength={500}
              disabled={save.isPending}
            />
            <button
              className={button + " justify-self-start"}
              disabled={save.isPending || message.trim().length < 10}
            >
              {save.isPending
                ? "Saving…"
                : status.data.current
                  ? "Replace family update"
                  : "Share family update"}
            </button>
          </form>
          {save.isSuccess && !status.data.current && (
            <p role="status">Family update withdrawn.</p>
          )}
          {save.error && <p role="alert">{save.error.message}</p>}
        </>
      )}
    </section>
  );
}
