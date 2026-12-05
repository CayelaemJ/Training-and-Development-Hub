import { useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Flag, Lock, MessageSquare, ShieldCheck } from "lucide-react";
import { api, when, type SchoolOption } from "@/lib/schoolApi";
import { ReadAloud, VoiceInput } from "@/components/speech";

// Teacher-moderated class chat. One channel per subject; no private messages.
// Messages with contact details or links wait for a teacher; reports go to
// the school's accountability process.

type Channel = { courseId: number; course: string; channelId: number | null; status: string; moderator: boolean };
type Message = {
  id: number; author: string; mine: boolean; body: string; createdAt: string; status: string;
  authorId?: string | null; screenReason?: string | null; moderationReason?: string | null; notice?: string;
};
type Thread = { channelId: number; status: string; moderator: boolean; canPost: boolean; mutedUntil: string | null; messages: Message[] };

const reasons: [string, string][] = [
  ["bullying", "Bullying or unkind"], ["unsafe_contact", "Asking to meet or talk privately"], ["inappropriate", "Inappropriate content"],
  ["self_harm_concern", "Worried someone may hurt themselves"], ["spam", "Spam"], ["other", "Something else"],
];

export default function ClassChatPage() {
  const cache = useQueryClient();
  const [schoolId, setSchoolId] = useState<number | null>(null);
  const [courseId, setCourseId] = useState<number | null>(null);
  const [draft, setDraft] = useState({ channel: "", text: "" });
  const [sending, setSending] = useState(false);
  const sendingLock = useRef(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [reporting, setReporting] = useState<number | null>(null);

  const schools = useQuery({
    queryKey: ["chat-schools"],
    queryFn: async ({ signal }) => {
      const options = await api<(SchoolOption & { member?: boolean })[]>("/organizations", { signal });
      return options.filter(option => option.member !== false);
    },
    retry: false,
  });
  const org = schoolId ?? schools.data?.[0]?.id ?? null;
  const channels = useQuery({
    queryKey: ["chat-channels", org],
    queryFn: ({ signal }) => api<{ channels: Channel[]; retentionDays: number }>(`/organizations/${org}/chat/channels`, { signal }),
    enabled: org !== null,
    retry: false,
  });
  const active = channels.data?.channels.find(channel => channel.courseId === courseId);
  const channelId = active?.channelId;
  const channelKey = `${org}:${channelId}`;
  const text = draft.channel === channelKey ? draft.text : "";
  const threadQuery = useQuery({
    queryKey: ["chat-thread", org, channelId],
    queryFn: ({ signal }) => api<Thread>(`/organizations/${org}/chat/channels/${channelId}/messages`, { signal }),
    enabled: org !== null && channelId != null,
    retry: false,
    refetchInterval: 25_000,
  });
  const thread = threadQuery.data;

  function selectChat(nextCourse: number | null) {
    setCourseId(nextCourse);
    setDraft({ channel: "", text: "" });
    setError("");
    setInfo("");
    setReporting(null);
  }

  function refreshThread() {
    return cache.invalidateQueries({ queryKey: ["chat-thread", org, channelId] });
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!org || !channelId || !text.trim() || sendingLock.current) return;
    sendingLock.current = true;
    setSending(true);
    setError("");
    setInfo("");
    try {
      const response = await api<{ notice: string | null }>(`/organizations/${org}/chat/channels/${channelId}/messages`, {
        method: "POST",
        body: { body: text },
      });
      setDraft(current => current.channel === channelKey && current.text === text ? { channel: "", text: "" } : current);
      if (response.notice) setInfo(response.notice);
      await refreshThread();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      sendingLock.current = false;
      setSending(false);
    }
  }

  async function setChannel(channel: Channel, status: "open" | "closed") {
    if (!org) return;
    try {
      await api(`/organizations/${org}/chat/courses/${channel.courseId}/channel`, { method: "PUT", body: { status } });
      await Promise.all([cache.invalidateQueries({ queryKey: ["chat-channels", org] }), refreshThread()]);
    } catch (err) {
      setError((err as Error).message);
    }
  }
  async function moderate(m: Message, action: "approve" | "hide") {
    const reason = window.prompt(action === "hide" ? "Why is this message being hidden?" : "Why is this message fine to show?");
    if (!reason || reason.trim().length < 3) return;
    try { await api(`/organizations/${org}/chat/channels/${active!.channelId}/messages/${m.id}/moderate`, { method: "POST", body: { action, reason } }); await refreshThread(); }
    catch (e) { setError((e as Error).message); }
  }
  async function pause(m: Message) {
    if (!m.authorId) return;
    const reason = window.prompt("Why pause this learner from posting for one hour?");
    if (!reason || reason.trim().length < 3) return;
    try { await api(`/organizations/${org}/chat/channels/${active!.channelId}/mutes/${encodeURIComponent(m.authorId)}`, { method: "PUT", body: { minutes: 60, reason } }); setInfo("The learner is paused for one hour."); }
    catch (e) { setError((e as Error).message); }
  }
  async function report(m: Message, reason: string) {
    try { await api(`/organizations/${org}/chat/channels/${active!.channelId}/messages/${m.id}/report`, { method: "POST", body: { reason } }); setReporting(null); setInfo("Thank you. Your report has gone to the school and a named person will look at it."); await refreshThread(); }
    catch (e) { setError((e as Error).message); }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
      <header className="space-y-2">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Class chat</p>
        <h1 className="font-display text-3xl">Talk about your subjects, safely.</h1>
        <p className="text-muted-foreground">One chat per subject, watched by your teachers. There are no private messages. Messages with phone numbers, links or invitations to talk elsewhere wait for a teacher first.{channels.data?.retentionDays ? ` Messages are kept for ${channels.data.retentionDays} days.` : ""}</p>
      </header>
      {(schools.data?.length ?? 0) > 1 && (
        <label className="block text-sm">School
          <select className="mt-1 block w-full rounded-md border p-2" value={org ?? ""} onChange={event => { setSchoolId(Number(event.target.value)); selectChat(null); }}>
            {schools.data?.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      )}
      {schools.isPending && <p role="status">Finding your schools…</p>}
      {schools.isError && <div role="alert"><p>Your schools couldn’t load.</p><button type="button" className="button button-outline" onClick={() => void schools.refetch()}>Try again</button></div>}
      {schools.isSuccess && !org && <p>Your class chats appear when you join a school.</p>}
      {org !== null && channels.isPending && <p role="status">Loading class chats…</p>}
      {channels.isError && <div role="alert"><p>{channels.error.message}</p><button type="button" className="button button-outline" onClick={() => void channels.refetch()}>Try again</button></div>}
      {error && <p role="alert" className="rounded-md border border-destructive p-3 text-sm">{error}</p>}
      {info && <p role="status" className="rounded-md border p-3 text-sm">{info}</p>}
      <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
        <nav aria-label="Subject chats" className="space-y-2">
          {channels.isSuccess && !channels.data.channels.length && <p className="text-sm text-muted-foreground">No class chats yet. Your teacher opens one for each subject.</p>}
          {channels.data?.channels.map(c => (
            <button key={c.courseId} aria-pressed={active?.courseId === c.courseId} onClick={() => selectChat(c.courseId)} className={`flex w-full items-center gap-2 rounded-lg border p-3 text-left ${active?.courseId === c.courseId ? "border-primary" : ""}`}>
              {c.status === "open" ? <MessageSquare size={16} aria-hidden /> : <Lock size={16} aria-hidden />}
              <span className="flex-1">{c.course}</span>
              <span className="text-xs text-muted-foreground">{c.status === "not_started" ? "not open" : c.status}</span>
            </button>
          ))}
        </nav>
        <section className="min-w-0 space-y-3 rounded-xl border p-4" aria-label="Selected class chat">
          {!active && <p className="text-sm text-muted-foreground">Choose a subject.</p>}
          {active && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-xl flex-1">{active.course}</h2>
                {active.moderator && (active.status === "open"
                  ? <button className="rounded-md border px-3 py-1 text-sm" onClick={() => setChannel(active, "closed")}>Close chat</button>
                  : <button className="rounded-md bg-primary px-3 py-1 text-sm text-primary-foreground" onClick={() => setChannel(active, "open")}>Open chat for this class</button>)}
                {active.moderator && <span className="flex items-center gap-1 text-xs text-muted-foreground"><ShieldCheck size={14} aria-hidden /> You moderate this chat</span>}
              </div>
              {channelId != null && threadQuery.isPending && <p role="status">Loading messages…</p>}
              {threadQuery.isError && <div role="alert"><p>{threadQuery.error.message}</p><button type="button" className="button button-outline" onClick={() => void threadQuery.refetch()}>Try again</button></div>}
              {channelId != null && <button type="button" className="button button-outline" onClick={() => void threadQuery.refetch()} disabled={threadQuery.isFetching}>Refresh messages</button>}
              <ol className="max-h-[60vh] space-y-2 overflow-y-auto" aria-label="Messages">
                {thread?.messages.map(m => (
                  <li key={m.id} className={`rounded-lg border p-3 ${m.status !== "visible" ? "border-dashed" : ""}`}>
                    <p className="text-xs text-muted-foreground">{m.author} · {when(m.createdAt)}{m.status !== "visible" ? ` · ${m.status}${m.screenReason ? ` (${m.screenReason.replace(/_/g, " ")})` : ""}` : ""}</p>
                    <p className="whitespace-pre-wrap text-sm">{m.body}</p>
                    {m.notice && <p className="text-xs text-muted-foreground">{m.notice}</p>}
                    <div className="mt-1 flex flex-wrap gap-2 text-xs">
                      <ReadAloud text={`${m.author} said: ${m.body}`} label="Listen" />
                      {thread.moderator && m.status !== "visible" && !m.mine && <button className="underline" onClick={() => moderate(m, "approve")}>Show to class</button>}
                      {thread.moderator && m.status !== "hidden" && !m.mine && <button className="underline" onClick={() => moderate(m, "hide")}>Hide</button>}
                      {thread.moderator && !m.mine && m.authorId && <button className="underline" onClick={() => pause(m)}>Pause sender for 1 hour</button>}
                      {!m.mine && <button className="flex items-center gap-1 underline" onClick={() => setReporting(reporting === m.id ? null : m.id)}><Flag size={12} aria-hidden /> Report</button>}
                    </div>
                    {reporting === m.id && (
                      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Why are you reporting this?">
                        {reasons.map(([k, l]) => <button key={k} className="rounded-md border px-2 py-1 text-xs" onClick={() => report(m, k)}>{l}</button>)}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
              {thread && (thread.canPost
                ? <form onSubmit={send} className="flex flex-wrap gap-2">
                    <label className="sr-only" htmlFor="chat-input">Message</label>
                    <input id="chat-input" className="min-h-12 min-w-0 flex-1 rounded-md border p-2" maxLength={1000} value={text} onChange={event => setDraft({ channel: channelKey, text: event.target.value })} placeholder="Ask or answer a question about this subject" />
                    <VoiceInput onText={value => setDraft(current => ({ channel: channelKey, text: ((current.channel === channelKey && current.text ? current.text + " " : "") + value).slice(0, 1000) }))} />
                    <button className="rounded-md bg-primary px-4 py-2 text-primary-foreground" disabled={sending || !text.trim()}>{sending ? "Sending…" : "Send"}</button>
                  </form>
                : <p className="text-sm text-muted-foreground">{thread.mutedUntil ? `You are paused from posting until ${when(thread.mutedUntil)}.` : thread.status !== "open" ? "This chat is closed." : "You cannot post here."}</p>)}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
