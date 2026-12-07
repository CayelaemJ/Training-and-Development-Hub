import { lazy, Suspense, useState } from "react";
import { ArrowRight, BookOpen, CalendarDays, ClipboardList, GraduationCap, MessageSquare, Target, TrendingUp, type LucideIcon } from "lucide-react";
import { Link } from "wouter";
import { InvitationInbox } from "@/components/organization-invitations";
import type { Portal, PortalRole } from "@/lib/portal";

const ChildProgress = lazy(() => import("@/components/child-progress").then(({ ChildProgress }) => ({ default: ChildProgress })));

type HomeLink = { href: string; label: string; detail?: string; icon: LucideIcon };

const learnerActions: HomeLink[] = [
  { label: "Continue learning", href: "/materials", detail: "Open your study materials.", icon: BookOpen },
  { label: "Ask for help", href: "/learner-success", detail: "Show your teacher where you got stuck.", icon: MessageSquare },
  { label: "Practise a topic", href: "/quizzes", detail: "Try a short practice test.", icon: Target },
  { label: "View my homework", href: "/homework", detail: "Read the work your school has set.", icon: ClipboardList },
  { label: "See my progress", href: "/education-reports", detail: "See published marks and attendance.", icon: TrendingUp },
  { label: "Contact my teacher", href: "/class-chat", detail: "Use your school's moderated class chat.", icon: GraduationCap },
];

const educatorActions: HomeLink[] = [
  { label: "Classes, attendance and notices", href: "/school-operations", icon: CalendarDays },
  { label: "Learners who asked for help", href: "/learner-success", icon: Target },
  { label: "Assessments and marking", href: "/academics", icon: ClipboardList },
  { label: "Study materials", href: "/materials", icon: BookOpen },
];

const roleTitles: Record<PortalRole, string> = {
  superadmin: "Platform command centre",
  national_director: "National education oversight",
  provincial_director: "Provincial education oversight",
  district_director: "District operations",
  group_executive: "School group leadership",
  governing_body_chair: "School governance",
  deputy_headmaster: "Deputy principal desk",
  department_head: "Department leadership",
  grade_head: "Grade coordination",
  administrator: "Institution administration",
  headmaster: "School leadership",
  teacher: "Teaching desk",
  assessor: "Assessment desk",
  parent: "Parent and guardian space",
  learner: "My learning space",
};

function ActionLinks({ actions }: { actions: HomeLink[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Main actions">
      {actions.map(({ href, label, detail, icon: Icon }) => (
        <li key={href}>
          <Link href={href} className="flex h-full min-h-16 items-center gap-3 rounded-xl border bg-card p-4 hover:border-primary">
            <Icon aria-hidden="true" className="shrink-0 text-primary" size={22} />
            <span className="min-w-0 flex-1">
              <strong className="block">{label}</strong>
              {detail && <span className="block text-sm text-muted-foreground">{detail}</span>}
            </span>
            <ArrowRight aria-hidden="true" className="shrink-0" size={18} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function RoleHomePage({ portal, pending, retry }: {
  portal: Portal | undefined;
  pending: boolean;
  retry: () => void;
}) {
  const [simplified, setSimplified] = useState<boolean | null>(null);
  if (!portal) {
    return pending ? <p role="status">Opening your workspace…</p> : (
      <section className="space-y-3 rounded-xl border p-6">
        <h1 className="font-display text-2xl">Your workspace couldn’t open</h1>
        <p role="alert">Check your connection and try again.</p>
        <button type="button" className="button button-outline" onClick={retry}>Try again</button>
      </section>
    );
  }

  const learner = portal.role === "learner";
  const teacher = portal.role === "teacher";
  const simpleView = simplified ?? learner;
  const primaryActions = learner ? learnerActions : teacher ? educatorActions : [];
  const otherActions = portal.cards.filter((card) => !primaryActions.some((action) => action.href === card.href));

  return (
    <section className="space-y-6 pb-12">
      <header className="space-y-3 border-b pb-6">
        <h1 className="font-display text-3xl sm:text-5xl">{roleTitles[portal.role] ?? "My workspace"}</h1>
        {learner && <p className="text-muted-foreground">What would you like to do today?</p>}
      </header>
      {primaryActions.length > 0 && <ActionLinks actions={primaryActions} />}
      {portal.role === "parent" && (
        <Suspense fallback={<p role="status">Opening your child’s progress…</p>}>
          <ChildProgress />
        </Suspense>
      )}
      <InvitationInbox onAccepted={() => window.location.reload()} />
      {otherActions.length > 0 && (
        <section aria-labelledby="other-workspaces">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 id="other-workspaces" className="font-display text-2xl">{primaryActions.length ? "More pages" : "Your workspaces"}</h2>
            {(primaryActions.length > 0 || Object.keys(portal.summary).length > 0) && (
              <button
                type="button"
                className="button button-outline min-h-12"
                aria-pressed={simpleView}
                onClick={() => setSimplified(!simpleView)}
              >
                Simple view
              </button>
            )}
          </div>
          {(!simpleView || primaryActions.length === 0) && (
            <ActionLinks actions={otherActions.map(({ href, label }) => ({ href, label, icon: ArrowRight }))} />
          )}
        </section>
      )}
      {!simpleView && Object.keys(portal.summary).length > 0 && (
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Workspace totals">
          {Object.entries(portal.summary).map(([key, count]) => (
            <div className="rounded-xl border p-5" key={key}>
              <dt className="text-sm capitalize text-muted-foreground">{key.replace(/([A-Z])/g, " $1").toLowerCase()}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{count.toLocaleString()}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
