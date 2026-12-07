import {useEffect,useRef,useState} from "react";
import {attendanceDraftKey,type AttendanceDraft} from "../lib/attendanceOutbox";
type Org={id:number;name:string;role:string};
type Notice={id:number;subject:string;message:string;audience:string;createdAt:string};
type Attendance={id:number;organizationId:number;day:string;status:string};
type TimetableSlot={id:number;day:number;startsAt:string;endsAt:string;grade:string;group:string;subject:string;room:string;teacherId:string;status:string};
async function req<T>(path:string,method="GET",body?:object):Promise<T>{const r=await fetch("/api"+path,{method,credentials:"include",cache:"no-store",signal:AbortSignal.timeout(15000),headers:{"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});if(!r.ok){const d=await r.json().catch(()=>({}));throw Error(d.error??"Request failed")}return r.json()}
const input="rounded-md border bg-background p-3 text-sm w-full";
const btn="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm disabled:opacity-50";
export default function SchoolOperationsPage(){
 const [orgs,setOrgs]=useState<Org[]>([]),[org,setOrg]=useState(""),[notices,setNotices]=useState<Notice[]>([]),[attendance,setAttendance]=useState<Attendance[]>([]);
 const [slots,setSlots]=useState<TimetableSlot[]>([]),[replacement,setReplacement]=useState(""),[substitutionReason,setSubstitutionReason]=useState(""),[year,setYear]=useState(new Date().getFullYear());
 const [subject,setSubject]=useState(""),[message,setMessage]=useState(""),[audience,setAudience]=useState("all");
 const [learnerId,setLearnerId]=useState(""),[day,setDay]=useState(new Intl.DateTimeFormat("en-CA", {timeZone:"Africa/Gaborone",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())),[status,setStatus]=useState("present");
 const [error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const [offlineEnabled,setOfflineEnabled]=useState(false),[drafts,setDrafts]=useState<AttendanceDraft[]>([]),[syncDetails,setSyncDetails]=useState<string[]>([]);
 const syncing = useRef(false);
 const selected=orgs.find(x=>String(x.id)===org),manager=!!selected&&["owner","admin"].includes(selected.role);
 const teacher = selected?.role === "teacher";
 const today = new Date().getDay() || 7;
 useEffect(()=>{req<Org[]>("/organizations").then(rows=>{setOrgs(rows);if(rows.length)setOrg(String(rows[0].id))}).catch(e=>setError(e.message));req<Attendance[]>("/school/attendance/me").then(setAttendance).catch(e=>setError(e.message))},[]);
 const reload=async()=>{if(org)setNotices(await req<Notice[]>("/organizations/"+org+"/notices"))};
 async function loadTimetable(){if(org&&(manager||teacher))setSlots(await req<TimetableSlot[]>("/organizations/"+org+"/timetable?year="+year))}
 function queueOffline(){
  setError("");
  if(!offlineEnabled || !manager || !org || !learnerId.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(day)){
   setError("Choose a school, learner and date to queue attendance.");
   return;
  }
  const draft:AttendanceDraft={organizationId:Number(org),learnerId:learnerId.trim(),day,status:status as AttendanceDraft["status"]};
  setDrafts(current=>[...current.filter(item=>attendanceDraftKey(item)!==attendanceDraftKey(draft)),draft]);
  setNotice("Attendance is waiting in this tab. Keep it open until the school confirms receipt.");
 }
 async function syncOffline(){
  if(syncing.current || !offlineEnabled || !manager || !org || !navigator.onLine)return;
  const scoped=drafts.filter(item=>item.organizationId===Number(org)).slice(0,100);
  if(!scoped.length)return;
  syncing.current=true;
  setBusy(true);setError("");setSyncDetails([]);
  try{
   const reply=await req<{results:{learnerId:string;day:string;result:string}[];counts:{synced:number;alreadySynced:number;conflicts:number;rejected:number}}>("/organizations/"+org+"/attendance/sync","POST",{
    entries:scoped.map(({learnerId,day,status})=>({learnerId,day,status})),
   });
   const confirmed=new Set(reply.results.filter(row=>row.result==="synced"||row.result==="already_synced").map(row=>attendanceDraftKey({...row,organizationId:Number(org)})));
   setDrafts(current=>current.filter(draft=>!confirmed.has(attendanceDraftKey(draft))));
   setSyncDetails(reply.results.filter(row=>row.result!=="synced"&&row.result!=="already_synced").map(row=>row.learnerId+" / "+row.day+": "+row.result.replaceAll("_"," ")));
   setNotice(`${reply.counts.synced + reply.counts.alreadySynced} attendance entries received. ${reply.counts.conflicts + reply.counts.rejected} need review.`);
  }catch(error){setError(error instanceof Error?error.message:"Could not sync attendance. Your drafts are still in this tab.")}
  finally{syncing.current=false;setBusy(false)}
 }
 useEffect(()=>{
  const onReconnect=()=>{void syncOffline()};
  window.addEventListener("online",onReconnect);
  return ()=>window.removeEventListener("online",onReconnect);
 },[drafts,offlineEnabled,org,manager]);
 useEffect(()=>{
  if(!drafts.length)return;
  const preventLeaving=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=""};
  window.addEventListener("beforeunload",preventLeaving);
  return ()=>window.removeEventListener("beforeunload",preventLeaving);
 },[drafts.length]);
 useEffect(()=>{setNotices([]);setSlots([]);reload().catch(e=>setError(e.message));loadTimetable().catch(()=>setSlots([]))},[org,year]);
 const action=async(fn:()=>Promise<unknown>,msg:string)=>{setBusy(true);setError("");setNotice("");try{await fn();await reload();setNotice(msg)}catch(e){setError(e instanceof Error?e.message:"Request failed")}finally{setBusy(false)}};
 return <section className="mx-auto max-w-5xl space-y-6 pb-16">
  <header className="border-b pb-5 space-y-2"><p className="text-xs uppercase tracking-widest text-muted-foreground">CABO Education Operations</p><h1 className="font-display text-3xl sm:text-4xl">School communications &amp; attendance</h1><p className="max-w-2xl text-muted-foreground">A scoped workspace for daily attendance, notices and school communication. Student histories remain restricted to the relevant institution or learner.</p></header>
  {error&&<p role="alert" className="rounded-lg border border-destructive p-3">{error}</p>}{notice&&<p role="status" className="rounded-lg border p-3">{notice}</p>}
  <label className="block text-sm font-medium">Institution<select className={input+" mt-2"} value={org} onChange={e=>setOrg(e.target.value)}><option value="">Choose institution</option>{orgs.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
  <div className="grid gap-4 lg:grid-cols-2">
   <section className="rounded-xl border p-5 space-y-3"><h2 className="font-display text-xl">Institution notices</h2>{notices.length===0?<p className="text-sm text-muted-foreground">No notices yet.</p>:notices.map(n=><article key={n.id} className="border-b py-3"><p className="font-semibold">{n.subject}</p><p className="text-sm whitespace-pre-wrap">{n.message}</p><p className="text-xs text-muted-foreground mt-1">{n.audience} · {new Date(n.createdAt).toLocaleDateString()}</p></article>)}</section>
   <section className="rounded-xl border p-5 space-y-3"><h2 className="font-display text-xl">My attendance history</h2>{attendance.length===0?<p className="text-sm text-muted-foreground">No personal attendance entries yet.</p>:attendance.map(a=><div className="flex gap-2 justify-between border-b py-2 text-sm" key={a.id}><span>{a.day}</span><span className="font-semibold capitalize">{a.status}</span></div>)}</section>
  </div>
  {teacher&&<section className="rounded-xl border p-5 space-y-3"><h2 className="font-display text-xl">Today’s classes</h2>
   {slots.some(slot=>slot.day===today)?<ul className="space-y-2">{slots.filter(slot=>slot.day===today).sort((a,b)=>a.startsAt.localeCompare(b.startsAt)).map(slot=><li key={slot.id} className="rounded-md border p-3"><strong>{slot.subject}</strong><p>{slot.startsAt}–{slot.endsAt} · Grade {slot.grade} {slot.group} · {slot.room}</p></li>)}</ul>:<p>No published lessons are scheduled for today.</p>}
  </section>}
  {manager&&<section className="rounded-xl border p-5 space-y-3"><h2 className="font-display text-xl">Timetable &amp; teacher substitutions</h2><p className="text-xs text-muted-foreground">Published and draft school slots. A replacement is saved only if it does not clash with an existing lesson for that teacher.</p><label className="block text-sm">Academic year<input className={input+" mt-1"} type="number" min={2000} max={2200} value={year} onChange={e=>setYear(Number(e.target.value))}/></label><div className="grid gap-3 sm:grid-cols-2"><input className={input} aria-label="Replacement teacher account ID" placeholder="Replacement teacher account ID" value={replacement} onChange={e=>setReplacement(e.target.value)}/><input className={input} aria-label="Substitution reason" placeholder="Reason (e.g. teacher absence)" value={substitutionReason} onChange={e=>setSubstitutionReason(e.target.value)}/></div><div className="space-y-2">{slots.map(s=><div className="rounded-md border p-3 text-sm flex flex-wrap items-center justify-between gap-3" key={s.id}><div><strong>{s.subject}</strong><p className="text-xs text-muted-foreground">Day {s.day}, {s.startsAt}–{s.endsAt} · Grade {s.grade} {s.group} · {s.room} · Teacher {s.teacherId}</p></div><button className="rounded-md border px-3 py-2 text-xs disabled:opacity-50" disabled={busy||!replacement||substitutionReason.trim().length<5||s.status==="cancelled"} onClick={()=>action(async()=>{await req("/organizations/"+org+"/timetable/"+s.id+"/substitution","PATCH",{replacementTeacherId:replacement,reason:substitutionReason});await loadTimetable();setReplacement("");setSubstitutionReason("")},"Substitution recorded and audited")}>Assign substitute</button></div>)}{!slots.length&&<p className="text-sm text-muted-foreground">No timetable slots in this academic year.</p>}</div></section>}
  {manager&&<div className="grid gap-4 lg:grid-cols-2">
   <section className="rounded-xl border p-5 space-y-3"><h2 className="font-display text-xl">Publish notice</h2><input aria-label="Notice title" className={input} value={subject} onChange={e=>setSubject(e.target.value)} placeholder="Notice title"/><textarea aria-label="Notice message" className={input} value={message} onChange={e=>setMessage(e.target.value)} rows={4} placeholder="Write an announcement"/><select aria-label="Audience" className={input} value={audience} onChange={e=>setAudience(e.target.value)}>{["all","learners","staff"].map(x=><option key={x}>{x}</option>)}</select><button className={btn} disabled={busy||subject.length<3||message.length<10} onClick={()=>action(async()=>{await req("/organizations/"+org+"/notices","POST",{subject,message,audience});setSubject("");setMessage("")},"Notice published")}>Publish</button></section>
   <section className="rounded-xl border p-5 space-y-3"><h2 className="font-display text-xl">Record attendance</h2><p className="text-xs text-muted-foreground">School owner/admin only; learner must be a member of this institution.</p><input className={input} aria-label="Learner account ID" placeholder="Learner account ID" value={learnerId} onChange={e=>setLearnerId(e.target.value)}/><input className={input} aria-label="Attendance date" type="date" value={day} onChange={e=>setDay(e.target.value)}/><select className={input} aria-label="Attendance status" value={status} onChange={e=>setStatus(e.target.value)}>{["present","absent","late","excused"].map(x=><option key={x}>{x}</option>)}</select><button className={btn} disabled={busy||!learnerId} onClick={()=>action(()=>req("/organizations/"+org+"/attendance","POST",{learnerId,day,status}),"Attendance recorded")}>Save attendance online</button><div className="rounded-md border p-3 space-y-3"><h3 className="font-semibold text-sm">Low-connectivity attendance</h3><label className="flex gap-2 items-start text-sm"><input type="checkbox" checked={offlineEnabled} onChange={event=>setOfflineEnabled(event.target.checked)}/> Keep attendance drafts in this tab during a connection drop.</label>
    <div className="flex flex-wrap gap-2">
     <button className="button button-outline min-h-12" disabled={!offlineEnabled||busy||!learnerId.trim()} onClick={queueOffline}>Queue attendance</button>
     <button className="button button-outline min-h-12" disabled={!offlineEnabled||busy||!org||!drafts.some(item=>item.organizationId===Number(org))} onClick={syncOffline}>Sync attendance ({drafts.filter(item=>item.organizationId===Number(org)).length})</button>
     <button className="button button-outline min-h-12" disabled={busy||!drafts.some(item=>item.organizationId===Number(org))} onClick={()=>setDrafts(current=>current.filter(item=>item.organizationId!==Number(org)))}>Discard this school’s drafts</button>
    </div>
    {syncDetails.length>0&&<div className="max-h-32 overflow-auto text-xs" role="status">{syncDetails.map(detail=><p key={detail}>{detail}</p>)}</div>}
    <p className="text-sm text-muted-foreground">Keep this page open. CABO sends these drafts when the connection returns. Closing or reloading this page clears unsent drafts. Conflicts stay in the queue for review.</p></div></section>
  </div>}
 </section>
}
