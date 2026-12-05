import InstallPage from '@/pages/install';

import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode, type ChangeEvent, type FormEvent } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/error-boundary';
import CaboAccessLanding from '@/components/cabo-access-landing';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';

import RoleHomePage from '@/pages/role-home';

import { QuickJump } from '@/components/quick-jump';
import { ThemeToggle } from '@/components/theme-toggle';
import { Celebrate } from '@/components/celebrate';
import { Compass } from 'lucide-react';

import { Share2, FileUser } from 'lucide-react';
import { Avatar } from '@/components/avatar';
import { ReadAloud } from '@/components/speech';
import { applyAppearance, clearCachedAppearance, DEFAULT_APPEARANCE, type Appearance } from '@/lib/appearance';
import { Link, Route, Switch, useLocation, useParams, Router as WouterRouter } from 'wouter';
import { useAuth, type AuthUser } from '@workspace/replit-auth-web';
import { usePortal, type PortalRole } from '@/lib/portal';
import { useLearningToolCapabilities } from '@/lib/learning-tools';
import { clearLegacyAttendanceDrafts } from '@/lib/attendanceOutbox';
import {
  useRequestUploadUrl, useListMaterials, useCreateMaterial, useDeleteMaterial,
  useGenerateQuiz, useDeleteQuiz, useListQuizzes, useGetQuiz, useSubmitQuizAttempt, useGetDashboard,
  getListMaterialsQueryKey, getListQuizzesQueryKey, getGetQuizQueryKey, getGetDashboardQueryKey,
} from '@workspace/api-client-react';
import type { QuizDetail, QuizAttemptResult, StudyMaterial, QuizSummary } from '@workspace/api-client-react';
import {
  Accessibility, Activity, ArrowLeft, ArrowRight, ArrowUpRight, Bell, BookOpen, BrainCircuit, Check,
  CheckCircle2, ChevronRight, CircleHelp, Clock3, FileText, FileUp, GraduationCap,
  LayoutDashboard, LoaderCircle, LogOut, Plus, RotateCcw, Search,
  Sparkles, Target, Trash2, X, ShieldAlert, MessageSquare, Scale, Palette,
} from 'lucide-react';
import { formatDistanceToNow, format } from 'date-fns';

const LearnerSuccessPage = lazy(() => import('@/pages/learner-success'));
const LearnerAiProfilePage = lazy(() => import('@/pages/learner-ai-profile'));
const WrittenExamsPage = lazy(() => import('@/pages/written-exams'));
const OrganizationsPage = lazy(() => import('@/pages/organizations'));
const AcademicsPage = lazy(() => import('@/pages/academics'));
const PotentialPage = lazy(() => import('@/pages/potential'));
const LearnerJourneyPage = lazy(() => import('@/pages/learner-journey'));
const InstitutionRecordsPage = lazy(() => import('@/pages/institution-records'));
const GovernancePage = lazy(() => import('@/pages/governance'));
const PlatformAdminPage = lazy(() => import('@/pages/platform-admin'));
const PlatformHealthPage = lazy(() => import('@/pages/platform-health'));
const SchoolOperationsPage = lazy(() => import('@/pages/school-operations'));
const SportsDevelopmentPage = lazy(() => import('@/pages/sports-development'));
const DevelopmentPlanPage = lazy(() => import('@/pages/development-plan'));
const CareerPassportPage = lazy(() => import('@/pages/career-passport'));
const HubModulesPage = lazy(() => import('@/pages/hub-modules'));
const SchoolStagesPage = lazy(() => import('@/pages/school-stages'));
const InstitutionSetupPage = lazy(() => import('@/pages/institution-setup'));
const SchoolProgressionPage = lazy(() => import('@/pages/school-progression'));
const CaboApplyPage = lazy(() => import('@/pages/cabo-apply'));
const AdmissionsHubPage = lazy(() => import('@/pages/admissions-hub'));
const EducationReportsPage = lazy(() => import('@/pages/education-reports'));
const GuardianConnectPage = lazy(() => import('@/pages/guardian-connect'));
const NotificationPreferencesPage = lazy(() => import('@/pages/notification-preferences'));
const ReportIssuancePage = lazy(() => import('@/pages/report-issuance'));
const SchoolIntelligencePage = lazy(() => import('@/pages/school-intelligence'));
const QuestionBankPage = lazy(() => import('@/pages/assessment-question-bank'));
const EducationCommandPage = lazy(() => import('@/pages/education-command'));
const AccountabilityPage = lazy(() => import('@/pages/accountability'));
const ClassChatPage = lazy(() => import('@/pages/class-chat'));
const PrivacyRightsPage = lazy(() => import('@/pages/privacy-rights'));
const MyProfilePage = lazy(() => import('@/pages/my-profile'));
const AiCreditsPage = lazy(() => import('@/pages/ai-credits'));
const AccessibilityPage = lazy(() => import('@/pages/accessibility'));
const TourPage = lazy(() => import('@/pages/tour'));
const PassportSharingPage = lazy(() => import('@/pages/passport-sharing'));
const SharedPassportsPage = lazy(() => import('@/pages/shared-passports'));
const HomeworkPage = lazy(() => import('@/pages/homework'));

const queryClient = new QueryClient();

// Every signed-in person can raise a concern and see which privacy rules apply.
const alwaysNav=['/tour','/passport-sharing','/me','/notification-preferences','/accountability','/privacy','/ai-credits','/accessibility'];
const allowedNav:Record<PortalRole,string[]>={
 superadmin:['/admissions','/class-chat','/','/learner-success','/education-command','/question-bank','/school-intelligence','/report-issuance','/guardian-connect','/education-reports','/cabo-apply','/school-progression','/institution-setup','/school-stages','/hub-modules','/school-operations','/career-passport','/sports-development','/development-plan','/platform-admin','/platform-health','/study-overview','/organizations','/academics','/governance','/institution-records','/materials','/quizzes','/written-exams','/potential','/learner-journey','/shared-passports'],
 national_director:['/','/education-command','/organizations','/governance'],
 provincial_director:['/','/education-command','/organizations','/governance'],
 district_director:['/','/education-command','/organizations','/governance'],
 group_executive:['/','/education-command','/organizations','/governance','/shared-passports'],
 governing_body_chair:['/','/organizations','/governance'],
 headmaster:['/admissions','/class-chat','/','/learner-success','/education-command','/question-bank','/school-intelligence','/report-issuance','/guardian-connect','/education-reports','/school-progression','/institution-setup','/school-stages','/hub-modules','/school-operations','/sports-development','/development-plan','/organizations','/academics','/institution-records','/governance','/written-exams','/shared-passports'],
 deputy_headmaster:['/admissions','/class-chat','/','/learner-success','/school-progression','/institution-setup','/school-stages','/hub-modules','/organizations','/academics','/governance','/institution-records','/shared-passports'],
 department_head:['/class-chat','/','/learner-success','/school-stages','/hub-modules','/organizations','/academics','/governance','/written-exams'],
 grade_head:['/class-chat','/','/learner-success','/school-stages','/hub-modules','/organizations','/academics','/governance'],
 administrator:['/admissions','/class-chat','/','/learner-success','/question-bank','/school-intelligence','/report-issuance','/guardian-connect','/school-progression','/institution-setup','/hub-modules','/organizations','/governance','/shared-passports'],
 teacher:['/class-chat','/','/academics','/learner-success','/question-bank','/school-stages','/hub-modules','/sports-development','/school-operations','/organizations','/materials','/written-exams'],
 assessor:['/class-chat','/','/learner-success','/organizations','/written-exams'],
 parent:['/admissions','/','/guardian-connect','/development-plan','/sports-development','/institution-records'],
 learner:['/admissions','/class-chat','/','/homework','/my-ai','/learner-success','/education-reports','/cabo-apply','/school-stages','/hub-modules','/development-plan','/sports-development','/career-passport','/school-operations','/study-overview','/materials','/quizzes','/written-exams','/potential','/learner-journey','/institution-records']
};
const navItems = [
  { href: '/my-ai', label: 'My CABO AI profile', icon: BrainCircuit },
  { href: '/tour', label: 'Tour CABO', icon: Compass },
  { href: '/learner-success', label: 'Learner Success Loop', icon: Target },
  { href: '/passport-sharing', label: 'Share my passport', icon: Share2 },
  { href: '/shared-passports', label: 'Passports shared with us', icon: FileUser },
  { href: '/', label: 'My role dashboard', icon: LayoutDashboard },
  { href: '/hub-modules', label: 'Institution hub', icon: GraduationCap },
  { href: '/admissions', label: 'Admissions & transfers', icon: GraduationCap },
  { href: '/education-reports', label: 'Reports & statistics', icon: BookOpen },
  { href: '/report-issuance', label: 'Issue report cards', icon: FileText },
  { href: '/school-intelligence', label: 'School progress', icon: BookOpen },
  { href: '/question-bank', label: 'Assessment question bank', icon: FileText },
  { href: '/education-command', label: 'Education Command', icon: LayoutDashboard },
  { href: '/guardian-connect', label: 'Guardian Connect', icon: GraduationCap },
  { href: '/notification-preferences', label: 'Notifications', icon: Bell },
  { href: '/accountability', label: 'Concerns & accountability', icon: ShieldAlert },
  { href: '/class-chat', label: 'Class chat', icon: MessageSquare },
  { href: '/privacy', label: 'Privacy & my rights', icon: Scale },
  { href: '/me', label: 'My profile & look', icon: Palette },
  { href: '/ai-credits', label: 'AI credits', icon: BrainCircuit },
  { href: '/accessibility', label: 'Accessibility', icon: Accessibility },
  { href: '/school-stages', label: 'School stages', icon: BookOpen },
  { href: '/institution-setup', label: 'Institution setup', icon: GraduationCap },
  { href: '/school-progression', label: 'Year-end progression', icon: BookOpen },
  { href: '/platform-admin', label: 'Platform administration', icon: GraduationCap },
  { href: '/platform-health', label: 'Platform health', icon: Activity },
  { href: '/school-operations', label: 'School operations', icon: BookOpen },
  { href: '/sports-development', label: 'Sports & activities', icon: Target },
  { href: '/development-plan', label: 'My development plan', icon: Sparkles },
  { href: '/career-passport', label: 'Careers & passport', icon: Target },
  { href: '/study-overview', label: 'Study overview', icon: LayoutDashboard },
  { href: '/materials', label: 'Study materials', icon: BookOpen },
  { href: '/homework', label: 'My homework', icon: FileText },
  { href: '/quizzes', label: 'Practice tests', icon: BrainCircuit },
  { href: '/written-exams', label: 'Written exams', icon: FileText },
  { href: '/organizations', label: 'Organizations', icon: GraduationCap },
  { href: '/academics', label: 'Academics', icon: BookOpen },
  { href: '/potential', label: 'My potential', icon: Target },
  { href: '/learner-journey', label: 'My journey', icon: GraduationCap },
  { href: '/institution-records', label: 'Institutions', icon: BookOpen },
  { href: '/governance', label: 'Governance', icon: GraduationCap },
];

function BusyScreen() {
  return <div className="min-h-[100dvh] grid place-items-center"><div className="flex items-center gap-3 text-muted-foreground"><span className="skeleton-dot" /><span>Getting your study space ready</span></div></div>;
}

function SignedOutConfirmation() {
  return <main className="signed-out-screen" aria-labelledby="signed-out-title">
    <div className="signed-out-card">
      <img src="/cabo-wordmark.svg" alt="CABO Solutions" width={125} height={42} />
      <p className="eyebrow">SESSION ENDED</p>
      <h1 id="signed-out-title" className="font-display">You've signed out.</h1>
      <p>Your CABO session on this device has ended. You can return whenever you're ready.</p>
      <a className="button button-primary signed-out-return" href="/">Return to sign in <ArrowRight size={17} /></a>
      <span className="signed-out-footer">Training &amp; Development Hub · A CABO Solutions product</span>
    </div>
  </main>;
}

function AuthGate() {
  const auth = useAuth();
  if (window.location.pathname === '/install') return <InstallPage />;
  if (auth.isLoading) return <BusyScreen />;
  if (auth.user) return <AppShell key={auth.user.id} user={auth.user} />;
  if (window.location.pathname === '/signed-out') return <SignedOutConfirmation />;
  return <CaboAccessLanding />;
}

function Router({ portal }: { portal: ReturnType<typeof usePortal> }) {
  return <RoutedErrorBoundary><Suspense fallback={<p role="status">Opening this page…</p>}><Switch>
    <Route path="/"><RoleHomePage portal={portal.data} pending={portal.isPending} retry={() => void portal.refetch()} /></Route>
    <Route path="/homework" component={HomeworkPage} />
    <Route path="/my-ai" component={LearnerAiProfilePage} />
    <Route path="/learner-success" component={LearnerSuccessPage} />
    <Route path="/hub-modules" component={HubModulesPage} />
    <Route path="/admissions" component={AdmissionsHubPage} />
    <Route path="/cabo-apply" component={CaboApplyPage} />
    <Route path="/education-reports" component={EducationReportsPage} />
    <Route path="/report-issuance" component={ReportIssuancePage} />
    <Route path="/school-intelligence" component={SchoolIntelligencePage} />
    <Route path="/question-bank" component={QuestionBankPage} />
    <Route path="/education-command" component={EducationCommandPage} />
    <Route path="/guardian-connect" component={GuardianConnectPage} />
    <Route path="/notification-preferences" component={NotificationPreferencesPage} />
    <Route path="/accountability" component={AccountabilityPage} />
    <Route path="/class-chat" component={ClassChatPage} />
    <Route path="/privacy" component={PrivacyRightsPage} />
    <Route path="/me" component={MyProfilePage} />
    <Route path="/ai-credits" component={AiCreditsPage} />
    <Route path="/accessibility" component={AccessibilityPage} />
    <Route path="/tour" component={TourPage} />
    <Route path="/passport-sharing" component={PassportSharingPage} />
    <Route path="/shared-passports" component={SharedPassportsPage} />
    <Route path="/school-stages" component={SchoolStagesPage} />
    <Route path="/institution-setup" component={InstitutionSetupPage} />
    <Route path="/school-progression" component={SchoolProgressionPage} />
    <Route path="/platform-admin" component={PlatformAdminPage} />
    <Route path="/platform-health" component={PlatformHealthPage} />
    <Route path="/school-operations" component={SchoolOperationsPage} />
    <Route path="/sports-development" component={SportsDevelopmentPage} />
    <Route path="/development-plan" component={DevelopmentPlanPage} />
    <Route path="/career-passport" component={CareerPassportPage} />
    <Route path="/study-overview" component={DashboardPage} />
    <Route path="/materials" component={MaterialsPage} />
    <Route path="/materials/:id" component={MaterialConfigurePage} />
    <Route path="/quizzes" component={QuizzesPage} />
    <Route path="/written-exams" component={WrittenExamsPage} />
    <Route path="/organizations" component={OrganizationsPage} />
    <Route path="/academics" component={AcademicsPage} />
    <Route path="/potential" component={PotentialPage} />
    <Route path="/learner-journey" component={LearnerJourneyPage} />
    <Route path="/institution-records" component={InstitutionRecordsPage} />
    <Route path="/governance" component={GovernancePage} />
    <Route path="/quiz/:id" component={QuizPage} />
    <Route component={NotFound} />
  </Switch></Suspense></RoutedErrorBoundary>;
}

function AppShell({ user }: { user: AuthUser }) {
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError('');
    await clearLegacyAttendanceDrafts().catch(() => undefined);
    clearCachedAppearance();
    queryClient.clear();
    if (import.meta.env.VITE_CABO_TEST_LOGIN !== 'true') {
      window.location.assign('/api/logout?returnTo=%2Fsigned-out');
      return;
    }
    try {
      const response = await fetch('/api/test-logout', { method: 'POST', credentials: 'include', cache: 'no-store' });
      if (!response.ok) throw new Error('Unable to sign out. Please retry.');
      window.location.replace('/signed-out');
    } catch {
      setSignOutError('We could not end your session. Please retry.');
      setSigningOut(false);
    }
  }
  const [location] = useLocation();
  const main = useRef<HTMLElement>(null);
  const previousLocation = useRef(location);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const menuClose = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (previousLocation.current === location) return;
    previousLocation.current = location;
    setMobileMenuOpen(false);
    main.current?.focus();
    window.scrollTo(0, 0);
  }, [location]);
  useEffect(() => {
    if (mobileMenuOpen) menuClose.current?.focus();
  }, [mobileMenuOpen]);
  function closeMobileMenu() {
    setMobileMenuOpen(false);
    menuTrigger.current?.focus();
  }
  const portal = usePortal(user.id);
  const role = portal.data?.role;
  const allowedPages = role && Object.hasOwn(allowedNav, role) ? allowedNav[role] : [];
  const visibleNav = navItems.filter(({ href }) => alwaysNav.includes(href) || allowedPages.includes(href));
  const mobilePages = role === 'learner'
    ? ['/', '/materials', '/homework', '/learner-success']
    : role === 'parent'
      ? ['/', '/guardian-connect', '/admissions']
      : role === 'teacher'
        ? ['/', '/school-operations', '/learner-success', '/academics']
        : ['/', '/admissions', '/platform-admin', '/school-operations', '/academics', '/organizations'];
  const mobileLabels: Record<string, string> = {
    '/': 'Home', '/materials': 'Learn', '/homework': 'Homework', '/learner-success': 'Help',
    '/guardian-connect': 'Family', '/admissions': 'Admissions', '/platform-admin': 'Admin',
    '/school-operations': 'School', '/academics': 'Assess', '/organizations': 'Teams',
  };
  const title = location === '/homework' ? 'My homework' : location.startsWith('/materials/') ? 'Build a practice test' : location === '/materials' ? 'Study materials' : location === '/quizzes' ? 'Practice tests' : location === '/written-exams' ? 'Written examinations' : location === '/my-ai' ? 'My CABO AI profile' : location === '/development-plan' ? 'My development plan' : location === '/sports-development' ? 'Sports & activities' : location === '/organizations' ? 'Organizations' : location === '/academics' ? 'Academics' : location === '/potential' ? 'My potential' : location === '/learner-journey' ? 'My journey' : location === '/notification-preferences' ? 'Notification preferences' : location === '/platform-admin' ? 'Platform administration' : location === '/platform-health' ? 'Platform health' : location === '/admissions' ? 'Admissions & transfers' : location === '/institution-records' ? 'Institutions' : location === '/governance' ? 'Governance' : location === '/tour' ? 'Tour CABO' : location === '/passport-sharing' ? 'Share my passport' : location === '/shared-passports' ? 'Passports shared with us' : location.startsWith('/quiz/') ? 'Your practice session' : 'Your study space';
  const initials = `${user?.firstName?.[0] ?? user?.email?.[0] ?? 'S'}${user?.lastName?.[0] ?? ''}`.toUpperCase();
  const [me,setMe] = useState<{profile:{initials:string;name:string;avatarStyle:'initials'|'pattern'|'photo';avatarColor:Appearance['accent']};appearance:Appearance;photo:{status:string;url:string}|null}|null>(null);
  useEffect(()=>{let live=true;fetch('/api/me/profile',{credentials:'include',cache:'no-store'}).then(r=>r.ok?r.json():Promise.reject()).then(d=>{if(!live||!d?.profile||!d?.appearance)return;setMe(d);applyAppearance({...DEFAULT_APPEARANCE,...d.appearance});}).catch(()=>undefined);return()=>{live=false};},[location==='/me']);
  const firstName = (me?.profile.name || user?.firstName || '').split(' ')[0];
  const pinned = me?.appearance?.pinned ?? [];
  const orderedNav = [...visibleNav].sort((a,b)=>{const ia=pinned.indexOf(a.href),ib=pinned.indexOf(b.href);return (ia<0?99:ia)-(ib<0?99:ib);});
  return <div className="app-frame">
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:shadow">Skip to main content</a>
    <aside className="sidebar">
      <Link href="/" className="brand"><Mark /><span>Training &amp; Development Hub</span></Link>
      <div className="side-label">YOUR WORKSPACE</div>
      <nav className="side-nav" aria-label="Workspace">
        <a href="/install" className="nav-link"><ArrowUpRight size={18} /><span>Install CABO app</span></a>
        {orderedNav.map(({ href, label, icon: Icon }) => <Link key={href} href={href} aria-current={location === href ? 'page' : undefined} className={`nav-link ${location === href || (href === '/materials' && location.startsWith('/materials/')) ? 'active' : ''}`} data-testid={`link-nav-${label.toLowerCase().replaceAll(' ', '-')}`}><Icon size={18} strokeWidth={1.8} /><span>{label}</span>{href === '/materials' && <span className="nav-chevron"><ChevronRight size={14} /></span>}</Link>)}
      </nav>
      <div className="side-bottom">
        <div className="side-note"><span className="note-mark"><Target size={17} /></span><p>Small sessions add up.<br /><strong>Keep your rhythm.</strong></p></div>
        <div className="profile-row">
          <Link href="/me" aria-label="My profile and look">{me?<Avatar initials={me.profile.initials} color={me.profile.avatarColor} style={me.profile.avatarStyle} photoUrl={me.photo?.url} size={38} />:<div className="avatar">{initials}</div>}</Link>
          <div className="profile-copy"><strong>{me?.profile.name || [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Learner'}</strong><span>{user?.email || 'Your account'}</span></div>
        </div>
        <button type="button" className="sidebar-signout" disabled={signingOut} onClick={signOut} data-testid="button-logout">
          <LogOut size={16} /><span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
        </button>
      </div>
    </aside>
    <div className="app-main">
      <header className="topbar">
        <Link href="/" className="topbar-cabo-identity" aria-label="CABO Solutions Training and Development Hub home"><Mark /><span>Training &amp; Development Hub</span></Link>
        <div className="crumb"><span>Workspace</span><ChevronRight size={14} /><strong>{title}</strong></div>
        <div className="topbar-right">
          <QuickJump items={visibleNav} />
          <span className="quiet-status greeting"><span className="status-dot" /> {greeting()}{firstName ? `, ${firstName}` : ''}</span>
          <ThemeToggle appearance={me?.appearance ?? null} />
          <div className="avatar avatar-small">{initials}</div>
          <button type="button" className="topbar-signout" disabled={signingOut} onClick={signOut} aria-label="Sign out" data-testid="button-mobile-logout">
            <LogOut size={17} aria-hidden="true" /><span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
          </button>
        </div>
      </header>
      {signOutError && <div className="signout-error" role="alert">{signOutError} <button type="button" onClick={signOut}>Retry sign out</button></div>}
      <nav className="mobile-family-nav" aria-label="Mobile primary navigation">
        {mobilePages.filter(href => href === '/' || allowedPages.includes(href)).slice(0, 4).map(href => {
          const Icon = navItems.find(item => item.href === href)?.icon ?? LayoutDashboard;
          return <Link key={href} href={href} aria-current={location === href ? 'page' : undefined} className={`mobile-family-tab ${location === href ? 'active' : ''}`}>
            <Icon size={21} strokeWidth={1.8} aria-hidden="true" /><span>{mobileLabels[href]}</span>
          </Link>;
        })}
        <button ref={menuTrigger} type="button" className={`mobile-family-tab ${mobileMenuOpen ? 'active' : ''}`} aria-expanded={mobileMenuOpen} aria-controls="mobile-family-more" onClick={() => mobileMenuOpen ? closeMobileMenu() : setMobileMenuOpen(true)}>
          <LayoutDashboard size={21} aria-hidden="true" /><span>All pages</span>
        </button>
      </nav>
      <nav className="mobile-family-more" id="mobile-family-more" hidden={!mobileMenuOpen} aria-label="All workspace pages" onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); closeMobileMenu(); }
      }}>
        <div className="mobile-family-more-heading"><strong>All your workspaces</strong><button ref={menuClose} type="button" aria-label="Close navigation" onClick={closeMobileMenu}><X size={20} aria-hidden="true" /></button></div>
        {visibleNav.map(({ href, label, icon: Icon }) => <Link key={href} href={href} aria-current={location === href ? 'page' : undefined} onClick={() => {
          if (location === href) closeMobileMenu();
        }} className="mobile-family-more-link"><Icon size={18} aria-hidden="true" />{label}<ChevronRight size={16} aria-hidden="true" /></Link>)}
      </nav>
      <main ref={main} className="main-content" id="main-content" tabIndex={-1}><Router portal={portal} /></main>
      <footer className="footer cabo-product-footer"><Mark /><span>Training &amp; Development Hub</span><span className="footer-divider" /> A CABO Solutions product.</footer>
    </div>
  </div>;
}

function greeting(now = new Date()) { const h = now.getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }

function Mark() { return <img className="cabo-logo" src="/cabo-wordmark.svg" alt="CABO Solutions" width={140} height={47} />; }

function PageHeading({ kicker, title, description, action }: { kicker: string; title: string; description: string; action?: ReactNode }) {
  return <div className="page-heading page-enter"><div><p className="eyebrow">{kicker}</p><h1 className="font-display">{title}</h1><p className="page-description">{description}</p></div>{action && <div className="heading-action">{action}</div>}</div>;
}

function Metric({ label, value, icon: Icon, note, accent }: { label: string; value: string | number; icon: any; note: string; accent?: string }) {
  return <div className="metric-card"><div className="metric-top"><span>{label}</span><span className={`metric-icon ${accent || ''}`}><Icon size={18} /></span></div><div className="metric-value">{value}</div><div className="metric-note">{note}</div></div>;
}

function QueryNotice({ retry, message = 'Something interrupted this request.' }: { retry: () => void; message?: string }) {
  return <div className="notice-error"><span className="error-icon"><X size={16} /></span><div><b>We couldn’t load this yet</b><p>{message}</p></div><button className="button button-outline button-small" onClick={retry} data-testid="button-retry">Try again</button></div>;
}

function SkeletonRows({ count = 3 }: { count?: number }) {
  return <div className="skeleton-list">{Array.from({ length: count }, (_, i) => <div className="skeleton-row" key={i}><span className="skeleton-block" /><span className="skeleton-line" /><span className="skeleton-line short" /></div>)}</div>;
}

function EmptyState({ icon: Icon, title, description, action }: { icon: any; title: string; description: string; action?: ReactNode }) {
  return <div className="empty-state"><div className="empty-art"><span className="empty-orbit orbit-a" /><span className="empty-orbit orbit-b" /><span className="empty-icon"><Icon size={25} /></span></div><h3 className="font-display">{title}</h3><p>{description}</p>{action}</div>;
}

type GrowthSummary={profile:{headline:string;aspirations:string};evidence:Record<string,number>;learningStages:number;milestones:number;pendingAccessRequests:number};
function GrowthSnapshot() {
  const [data,setData]=useState<GrowthSummary|null>(null);
  const [error,setError]=useState(false);
  const [loading,setLoading]=useState(true);
  useEffect(()=>{let active=true;fetch('/api/development/overview',{credentials:'include',cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Could not fetch growth profile');return r.json()}).then((x:GrowthSummary)=>{if(active)setData(x)}).catch(()=>{if(active)setError(true)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[]);
  const evidenceTotal=Object.values(data?.evidence??{}).reduce((sum,n)=>sum+n,0);
  return <section className="growth-section" aria-label="Personal development overview">
    <div className="growth-header"><div><p className="eyebrow">YOUR LONG-TERM JOURNEY</p><h2 className="font-display">More than a test score.</h2><p>Build a record of what you learn, make and achieve over time. Your information is private and remains under your control.</p></div><Link href="/learner-journey" className="button button-outline">View my journey <ArrowRight size={15}/></Link></div>
    {loading?<p className="growth-empty">Loading your development snapshot…</p>:error?<p role="status" className="growth-empty">Development totals aren't available right now. You can still open your profile and learning history.</p>:<div className="growth-metrics">
      <div><strong>{data?.learningStages??0}</strong><span>Learning stages</span></div>
      <div><strong>{data?.milestones??0}</strong><span>Milestones</span></div>
      <div><strong>{evidenceTotal}</strong><span>Portfolio entries</span></div>
      <div><strong>{data?.pendingAccessRequests??0}</strong><span>Permission requests</span></div>
    </div>}
    <div className="growth-actions"><Link href="/potential">Develop my potential <ArrowUpRight size={15}/></Link><Link href="/institution-records">School &amp; guardian records <ArrowUpRight size={15}/></Link></div>
  </section>;
}
function DashboardPage() {
  const dashboard = useGetDashboard();
  const materials = useListMaterials();
  const recent = dashboard.data?.recentQuizzes ?? [];
  return <div className="page-enter">
    <PageHeading kicker="A little progress, every day" title="Your study space" description="Everything you need to turn what you’re learning into lasting knowledge." action={<Link href="/materials" className="button button-primary" data-testid="link-add-material"><Plus size={17} /> Add material</Link>} />
    {dashboard.isLoading ? <div className="metrics-grid"><div className="metric-skeleton" /><div className="metric-skeleton" /><div className="metric-skeleton" /><div className="metric-skeleton" /></div> : dashboard.isError ? <QueryNotice retry={() => dashboard.refetch()} /> : <div className="metrics-grid">
      <Metric label="Materials" value={dashboard.data?.totalMaterials ?? 0} icon={BookOpen} note="Ready when you are" />
      <Metric label="Practice tests" value={dashboard.data?.totalQuizzes ?? 0} icon={BrainCircuit} note="Built from your notes" accent="mint" />
      <Metric label="Sessions completed" value={dashboard.data?.completedAttempts ?? 0} icon={CheckCircle2} note="Every attempt counts" accent="gold" />
      <Metric label="Average score" value={dashboard.data?.averageScore == null ? '—' : `${Math.round(dashboard.data.averageScore)}%`} icon={Target} note="Across completed sessions" accent="blue" />
    </div>}
    <GrowthSnapshot />
    <section className="dashboard-lower">
      <div className="section-panel recent-panel">
        <div className="section-head"><div><p className="eyebrow">Keep the momentum</p><h2 className="font-display">Recent practice</h2></div><Link href="/quizzes" className="text-link">All tests <ArrowRight size={15} /></Link></div>
        {dashboard.isLoading ? <SkeletonRows /> : dashboard.isError ? null : recent.length ? <div className="activity-list">{recent.slice(0, 5).map((quiz, i) => <QuizRow quiz={quiz} key={quiz.id} index={i} />)}</div> : <EmptyState icon={BrainCircuit} title="Your first practice test is waiting" description="Add a study material, then create a test that fits the way you learn." action={<Link href="/materials" className="button button-outline">Explore materials <ArrowRight size={16} /></Link>} />}
      </div>
      <aside className="study-aside">
        <div className="aside-header"><span className="aside-kicker">NEXT STEP</span><span className="aside-spark"><Sparkles size={16} /></span></div>
        <h2 className="font-display">Turn one good<br />note into a test.</h2>
        <p>Choose a source, set your pace, and see what sticks.</p>
        <Link href="/materials" className="aside-link">Browse your materials <ArrowUpRight size={16} /></Link>
        <div className="aside-lines"><i /><i /><i /><i /><i /><i /><i /></div>
      </aside>
    </section>
    {!materials.isLoading && materials.data && materials.data.length === 0 && !dashboard.isLoading && <div className="first-visit"><div className="first-visit-icon"><FileUp size={20} /></div><div><strong>Start with what you have</strong><p>Upload a class handout, lecture notes, or a reading to begin.</p></div><Link href="/materials" className="button button-primary button-small">Upload material <ArrowRight size={15} /></Link></div>}
  </div>;
}

function QuizRow({ quiz, index = 0 }: { quiz: QuizSummary; index?: number }) {
  const score = quiz.latestScore;
  const queryClient = useQueryClient();
  const deletion = useDeleteQuiz();
  const remove = () => {
    if (!window.confirm(`Delete “${quiz.title}” and its practice attempts? Your source material will stay saved.`)) return;
    deletion.mutate({id: quiz.id}, {onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({queryKey: getListQuizzesQueryKey()}),
        queryClient.invalidateQueries({queryKey: getGetDashboardQueryKey()}),
      ]);
      queryClient.removeQueries({queryKey: getGetQuizQueryKey(quiz.id)});
    }});
  };
  return <div><div className="flex items-center gap-2"><Link href={`/quiz/${quiz.id}`} className="activity-row flex-1 min-w-0" data-testid={`row-quiz-${quiz.id}`}>
    <span className={`row-icon row-icon-${index % 3}`}><BrainCircuit size={18} /></span>
    <span className="row-main"><strong>{quiz.title}</strong><small>{quiz.materialTitle} <span className="mini-separator">·</span> {quiz.questionCount} questions <span className="mini-separator">·</span> {quiz.difficulty}</small></span>
    <span className={`score-chip ${score == null ? 'score-empty' : score >= 70 ? 'score-good' : 'score-low'}`}>{score == null ? 'Not attempted' : `${Math.round(score)}%`}</span>
    <span className="row-date">{formatDistanceToNow(new Date(quiz.createdAt), { addSuffix: true })}</span><ChevronRight size={16} className="row-arrow" />
  </Link><button className="button button-outline button-small" aria-label={`Delete test: ${quiz.title}`} onClick={remove} disabled={deletion.isPending} data-testid={`button-delete-quiz-${quiz.id}`}><Trash2 size={16} />{deletion.isPending ? 'Deleting…' : 'Delete'}</button></div>{deletion.isError && <p role="alert">{deletion.error.message}</p>}</div>;
}

function MaterialsPage() {
  const queryClient = useQueryClient();
  const materials = useListMaterials();
  const requestUrl = useRequestUploadUrl();
  const createMaterial = useCreateMaterial();
  const deleteMaterial = useDeleteMaterial();
  const fileRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const busy = uploading || requestUrl.isPending || createMaterial.isPending;
  const onSelect = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setSelectedFile(null);
    if (file.size > 30 * 1024 * 1024) { setError('Files must be 30 MB or smaller.'); event.target.value = ''; return; }
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!['txt','md','csv','pdf','docx','pptx','xlsx'].includes(ext || '')) { setError('Choose a text-based PDF, Office document, text file, Markdown file or CSV.'); return; }
    setSelectedFile(file); setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ')); setError('');
  };
  const upload = async () => {
    if (!selectedFile || !title.trim()) { setError('Add a title and choose a file to continue.'); return; }
    try {
      setUploading(true); setError('');
      const mime: Record<string,string> = {txt:'text/plain',md:'text/markdown',csv:'text/csv',pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
      const contentType = mime[selectedFile.name.split('.').pop()?.toLowerCase()??''] || selectedFile.type;
      const signed = await requestUrl.mutateAsync({ data: { name: selectedFile.name, size: selectedFile.size, contentType } });
      const put = await fetch(signed.uploadURL, { method: 'PUT', headers: { 'Content-Type': contentType }, body: selectedFile });
      if (!put.ok) throw new Error('The file could not be uploaded. Please try again.');
      await createMaterial.mutateAsync({ data: { title: title.trim(), objectPath: signed.objectPath } });
      await queryClient.invalidateQueries({ queryKey: getListMaterialsQueryKey() });
      await queryClient.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
      setSelectedFile(null); setTitle(''); setShowUpload(false); if (fileRef.current) fileRef.current.value = '';
    } catch (err) { setError(err instanceof Error ? err.message : 'Upload did not finish. Please try again.'); }
    finally { setUploading(false); }
  };
  const remove = (material: StudyMaterial) => {
    if (!window.confirm(`Delete “${material.title}” from your materials?`)) return;
    deleteMaterial.mutate({ id: material.id }, { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListMaterialsQueryKey() }); queryClient.invalidateQueries({ queryKey: getGetDashboardQueryKey() }); } });
  };
  const startUpload = () => { setShowUpload(true); setError(''); };
  return <div className="page-enter">
    <PageHeading kicker="Your source library" title="Study materials" description="A home for the notes and readings you want to know by heart." action={<button className="button button-primary" onClick={startUpload} data-testid="button-add-material"><Plus size={17} /> Add material</button>} />
    {showUpload && <section className="upload-panel">
      <div className="upload-panel-heading"><div><p className="eyebrow">NEW SOURCE</p><h2 className="font-display">Bring your notes in</h2></div><button className="icon-button" onClick={() => { setShowUpload(false); setError(''); }} aria-label="Close upload panel" data-testid="button-close-upload"><X size={18} /></button></div>
      <div className="upload-form-grid">
        <label className="field-label">Give it a name<input className="text-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Week 4 · Cell biology" data-testid="input-material-title" /></label>
        <div className="field-label">Choose a file<label className={`file-drop ${selectedFile ? 'has-file' : ''}`} htmlFor="material-file">
          <input id="material-file" ref={fileRef} type="file" accept=".txt,.md,.csv,.pdf,.docx,.pptx,.xlsx" onChange={onSelect} data-testid="input-material-file" />
          <span className="file-drop-icon">{selectedFile ? <FileText size={21} /> : <FileUp size={21} />}</span><span><strong>{selectedFile?.name || 'Choose a document'}</strong><small>{selectedFile ? formatBytes(selectedFile.size) : 'Documents, slides or spreadsheets · up to 30 MB'}</small></span><span className="choose-file">{selectedFile ? 'Change' : 'Browse'}</span>
        </label></div>
      </div>
      <p className="text-sm text-muted-foreground">Use documents with selectable text. Text recognition for scanned pages and photos is unavailable.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="upload-actions"><span className="privacy-hint"><Check size={14} /> Only you can access your materials</span><button className="button button-primary" disabled={busy || !selectedFile || !title.trim()} onClick={upload} data-testid="button-upload-save">{busy ? <><LoaderCircle className="spin" size={17} /> Uploading…</> : <>Upload material <ArrowRight size={16} /></>}</button></div>
    </section>}
    <section className="materials-section">
      <div className="section-head materials-head"><div><p className="eyebrow">YOUR LIBRARY</p><h2 className="font-display">{materials.data?.length ?? '—'} materials</h2></div><span className="library-subtitle">Open your own notes</span></div>
      {materials.isLoading ? <SkeletonRows count={4} /> : materials.isError ? <QueryNotice retry={() => materials.refetch()} /> : materials.data?.length ? <div className="materials-grid">{materials.data.map((material, i) => <MaterialCard key={material.id} material={material} index={i} onDelete={() => remove(material)} deleting={deleteMaterial.isPending} />)}</div> : <EmptyState icon={FileText} title="A good place to begin" description="Add a document to search your own notes." action={<button className="button button-primary" onClick={startUpload} data-testid="button-empty-upload"><Plus size={16} /> Add your first material</button>} />}
    </section>
  </div>;
}

function MaterialCard({ material, index, onDelete, deleting }: { material: StudyMaterial; index: number; onDelete: () => void; deleting: boolean }) {
  const suffix = material.fileName.split('.').pop()?.toUpperCase() || 'FILE';
  return <article className="material-card" data-testid={`card-material-${material.id}`}>
    <div className="material-card-top"><div className={`file-icon file-icon-${index % 3}`}><FileText size={21} /></div><div className="material-menu"><button onClick={onDelete} disabled={deleting} className="icon-button delete-icon" aria-label={`Delete ${material.title}`} title="Delete material" data-testid={`button-delete-material-${material.id}`}><Trash2 size={16} /></button></div></div>
    <div className="file-kind">{suffix} DOCUMENT <span>·</span> {formatBytes(material.sizeBytes)}</div>
    <h3 className="font-display material-title">{material.title}</h3>
    <p className="material-meta">{material.characterCount.toLocaleString()} characters <span>·</span> added {formatDistanceToNow(new Date(material.createdAt), { addSuffix: true })}</p>
    <div className="material-card-bottom"><span className="source-ready"><span /> Ready to use</span><Link href={`/materials/${material.id}`} className="button button-outline button-small" data-testid={`link-configure-material-${material.id}`}>Open material <ArrowRight size={14} /></Link></div>
  </article>;
}

function MaterialConfigurePage() {
  const params = useParams<{ id: string }>();
  const materialId = Number(params.id);
  const materials = useListMaterials();
  const queryClient = useQueryClient();
  const generateQuiz = useGenerateQuiz();
  const capabilities = useLearningToolCapabilities();
  const quizAvailable = capabilities.data?.quizGeneration === true;
  const material = materials.data?.find((item) => item.id === materialId);
  const [count, setCount] = useState(10);
  const [difficulty, setDifficulty] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');
  const [options, setOptions] = useState<4 | 6>(4);
  const [error, setError] = useState('');
  const [askQuestion, setAskQuestion] = useState('');
  const [askError, setAskError] = useState('');
  const [asking, setAsking] = useState(false);
  const [groundedAnswer, setGroundedAnswer] = useState<{answer:string;citations:{excerpt:string}[];reviewRequired:boolean}|null>(null);
  const [, setLocation] = useLocation();
  const create = () => {
    if (!quizAvailable) return;
    setError('');
    generateQuiz.mutate({ id: materialId, data: { questionCount: count, difficulty, optionCount: options } }, {
      onSuccess: async (quiz) => { await queryClient.invalidateQueries({ queryKey: getListQuizzesQueryKey() }); await queryClient.invalidateQueries({ queryKey: getGetDashboardQueryKey() }); setLocation(`/quiz/${quiz.id}`); },
       onError: (error) => setError(error instanceof Error ? error.message.replace(/^HTTP \d{3} [^:]+:\s*/, '') : 'We couldn’t create that test. Check your material and try again.'),
    });
  };
  const ask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAskError(''); setGroundedAnswer(null); setAsking(true);
    try {
      const response = await fetch(`/api/materials/${materialId}/ask`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: askQuestion }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'I couldn’t answer from this material. Please try again.');
      setGroundedAnswer(body);
    } catch (err) { setAskError(err instanceof Error ? err.message : 'I couldn’t answer from this material. Please try again.'); }
    finally { setAsking(false); }
  };
  if (materials.isLoading) return <div className="page-enter"><SkeletonRows count={2} /></div>;
  if (materials.isError) return <QueryNotice retry={() => materials.refetch()} />;
  if (!material) return <div className="page-enter"><Link href="/materials" className="back-link"><ArrowLeft size={16} /> Back to materials</Link><EmptyState icon={FileText} title="This material is not here" description="It may have been removed. Choose another source from your library." action={<Link href="/materials" className="button button-outline">Browse materials</Link>} /></div>;
  return <div className="page-enter">
    <Link href="/materials" className="back-link"><ArrowLeft size={16} /> All materials</Link>
    {quizAvailable ? <div className="configure-layout">
      <div className="configure-copy"><p className="eyebrow">MAKE IT YOURS</p><h1 className="font-display">A practice test<br />that fits your focus.</h1><p>Set the pace, choose the depth, and let your material do the rest.</p>
        <div className="source-preview"><div className="file-icon file-icon-1"><FileText size={21} /></div><div><small>YOUR SOURCE</small><strong>{material.title}</strong><span>{material.fileName} · {formatBytes(material.sizeBytes)}</span></div><CheckCircle2 size={18} className="source-check" /></div>
      </div>
      <section className="configure-panel">
        <div className="configure-step"><span className="step-number">01</span><div><h2 className="font-display">Question count</h2><p>How much time do you have?</p></div></div>
        <div className="count-control"><button className="count-button" aria-label="Decrease question count" disabled={count <= 1} onClick={() => setCount((n) => Math.max(1, n - 1))} data-testid="button-count-decrease">−</button><div className="count-display"><strong>{count}</strong><span>questions</span></div><button className="count-button" aria-label="Increase question count" onClick={() => setCount((n) => n + 1)} data-testid="button-count-increase">+</button></div>
        <input className="text-input" type="number" min="1" step="1" value={count} onChange={(e) => setCount(Math.max(1, Math.floor(Number(e.target.value) || 1)))} aria-label="Question count" data-testid="input-question-count" />
        <p className="generate-foot">Choose your question count. Larger tests take longer; we prepare them in batches and wait when the provider is busy.</p>
        <div className="configure-step step-spaced"><span className="step-number">02</span><div><h2 className="font-display">Difficulty</h2><p>Choose the kind of challenge</p></div></div>
        <div className="choice-row difficulty-choices">{(['beginner', 'intermediate', 'advanced'] as const).map((item) => <button key={item} className={`choice-button ${difficulty === item ? 'selected' : ''}`} onClick={() => setDifficulty(item)} data-testid={`button-difficulty-${item}`}><span className={`choice-level ${item}`} /><strong>{item[0].toUpperCase() + item.slice(1)}</strong>{difficulty === item && <Check size={15} />}</button>)}</div>
        <div className="configure-step step-spaced"><span className="step-number">03</span><div><h2 className="font-display">Answer options</h2><p>How many choices per question?</p></div></div>
        <div className="choice-row option-choices">{([4, 6] as const).map((n) => <button key={n} className={`option-button ${options === n ? 'selected' : ''}`} onClick={() => setOptions(n)} data-testid={`button-options-${n}`}><span className="option-dots">{Array.from({ length: n }, (_, i) => <i key={i} />)}</span><strong>{n} options</strong>{options === n && <Check size={15} />}</button>)}</div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button button-primary generate-button" onClick={create} disabled={generateQuiz.isPending} data-testid="button-generate-quiz">{generateQuiz.isPending ? <><LoaderCircle className="spin" size={17} /> Building your test…</> : <>Create practice test <ArrowRight size={17} /></>}</button>
         <p className="generate-foot"><Sparkles size={13} /> Creating a test sends selected source text to our AI provider. Long documents are covered in sections. Your original file stays in your private library.</p>
      </section>
    </div> : <header className="space-y-2 pb-5">
      <h1 className="text-3xl font-semibold">{material.title}</h1>
      <p className="text-sm text-muted-foreground" role="status">
        {capabilities.isPending ? "Checking practice test availability…" : "New practice tests from uploads are unavailable. You can still search this material and open existing practice tests."}
      </p>
    </header>}
    <section className="rounded-xl border bg-card p-5 sm:p-6 space-y-4" aria-labelledby="ask-material-title">
      <div className="flex items-start gap-3"><CircleHelp size={20} aria-hidden="true" /><div><h2 id="ask-material-title" className="text-xl font-semibold">Ask this material</h2><p className="text-sm text-muted-foreground">Find passages in “{material.title}” that match your question.</p></div></div>
      <form className="space-y-3" onSubmit={ask}>
        <label className="field-label" htmlFor="material-question">Your question</label>
        <textarea id="material-question" className="text-input min-h-24 w-full resize-y" value={askQuestion} onChange={(event)=>setAskQuestion(event.target.value)} minLength={5} maxLength={2000} required placeholder="What is the difference between mitosis and meiosis?" />
        <p className="text-xs text-muted-foreground">CABO searches this material for matching passages within your account.</p>
        {askError && <p role="alert" className="form-error">{askError}</p>}
        <button type="submit" className="button button-primary" disabled={asking || askQuestion.trim().length<5}>{asking?<><LoaderCircle className="spin" size={17}/>Finding passages…</>:<>Ask from this material <ArrowRight size={16}/></>}</button>
      </form>
      {groundedAnswer && <div className="rounded-lg border bg-background p-4 space-y-3" aria-live="polite"><div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Matching passages</h3><ReadAloud text={groundedAnswer.citations.map(citation => citation.excerpt).join(" ")} label="Read the passages aloud" /></div><p className="whitespace-pre-wrap text-sm leading-6">{groundedAnswer.answer}</p><div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Source quotations</p><ul className="mt-2 space-y-2">{groundedAnswer.citations.map((citation,index)=><li key={`${index}-${citation.excerpt}`} className="border-l-2 pl-3 text-sm italic">“{citation.excerpt}”</li>)}</ul></div><p className="text-xs text-muted-foreground">Confirm important details with your educator.</p></div>}
    </section>
  </div>;
}

function QuizzesPage() {
  const quizzes = useListQuizzes();
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => (quizzes.data ?? []).filter((q) => `${q.title} ${q.materialTitle}`.toLowerCase().includes(search.toLowerCase())), [quizzes.data, search]);
  return <div className="page-enter">
    <PageHeading kicker="Made from what you know" title="Practice tests" description="Your past tests, ready for another round of learning." action={<Link href="/materials" className="button button-primary"><Plus size={17} /> New test</Link>} />
    <div className="list-toolbar"><div className="list-count"><span>{quizzes.data?.length ?? 0}</span> {quizzes.data?.length === 1 ? 'practice test' : 'practice tests'}</div><label className="search-field"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find a test…" aria-label="Search practice tests" data-testid="input-search-quizzes" />{search && <button onClick={() => setSearch('')} aria-label="Clear search" data-testid="button-clear-search"><X size={14} /></button>}</label></div>
    <section className="quiz-list-panel">
      {quizzes.isLoading ? <SkeletonRows count={5} /> : quizzes.isError ? <QueryNotice retry={() => quizzes.refetch()} /> : filtered.length ? <div className="activity-list">{filtered.map((quiz, i) => <QuizRow key={quiz.id} quiz={quiz} index={i} />)}</div> : search ? <EmptyState icon={Search} title="No tests match that search" description="Try a different title or material name." action={<button className="button button-outline" onClick={() => setSearch('')}>Clear search</button>} /> : <EmptyState icon={BrainCircuit} title="No practice tests yet" description="Start with one of your study materials and build a test in moments." action={<Link href="/materials" className="button button-primary"><Plus size={16} /> Build your first test</Link>} />}
    </section>
  </div>;
}

function QuizPage() {
  const params = useParams<{ id: string }>();
  const quizId = Number(params.id);
  const quizQuery = useGetQuiz(quizId, { query: { enabled: Number.isFinite(quizId), queryKey: getGetQuizQueryKey(quizId) } });
  const submitAttempt = useSubmitQuizAttempt();
  const queryClient = useQueryClient();
  const [answers, setAnswers] = useState<number[]>([]);
  const [result, setResult] = useState<QuizAttemptResult | null>(null);
  const quiz = quizQuery.data as QuizDetail | undefined;
  useEffect(() => { setAnswers([]); setResult(null); }, [quizId]);
  const setAnswer = (index: number, value: number) => setAnswers((prev) => { const next = [...prev]; next[index] = value; return next; });
  const submit = () => {
    if (!quiz || answers.length !== quiz.questions.length || answers.some((answer) => answer === undefined || answer < 0)) return;
    submitAttempt.mutate({ id: quizId, data: { answers } }, { onSuccess: async (attempt) => { setResult(attempt); await queryClient.invalidateQueries({ queryKey: getListQuizzesQueryKey() }); await queryClient.invalidateQueries({ queryKey: getGetDashboardQueryKey() }); }, onError: () => window.alert('Your answers could not be submitted. Please try again.') });
  };
  const restart = () => { setResult(null); setAnswers([]); };
  if (quizQuery.isLoading) return <div className="page-enter"><SkeletonRows count={3} /></div>;
  if (quizQuery.isError || !quiz) return <div className="page-enter"><QueryNotice retry={() => quizQuery.refetch()} message="We couldn’t find this practice test." /><Link href="/quizzes" className="back-link"><ArrowLeft size={16} /> All practice tests</Link></div>;
  if (result) return <QuizReview quiz={quiz} result={result} onRetry={restart} />;
  const answeredCount = answers.filter((answer) => answer !== undefined && answer >= 0).length;
  return <div className="quiz-taking page-enter">
    <Link href="/quizzes" className="back-link"><ArrowLeft size={16} /> Leave test</Link>
    <div className="quiz-heading"><div><p className="eyebrow">FOCUSED PRACTICE</p><h1 className="font-display">{quiz.title}</h1><p className="quiz-subtitle">{quiz.questions.length} questions <span>·</span> {quiz.difficulty} <span>·</span> {quiz.optionCount} choices</p></div><div className="quiz-progress"><span>{answeredCount} <small>of {quiz.questions.length} answered</small></span><div className="progress-track"><i style={{ width: `${(answeredCount / quiz.questions.length) * 100}%` }} /></div></div></div>
    <div className="question-stack">{quiz.questions.map((question, i) => <section className="question-card" key={`${i}-${question.prompt}`} data-testid={`card-question-${i + 1}`}>
      <div className="question-meta"><span>QUESTION {String(i + 1).padStart(2, '0')}</span><span>{answers[i] === undefined ? 'Not answered' : 'Answered'}</span></div>
      <h2>{question.prompt}</h2><div className="answer-options">{question.options.map((option, optionIndex) => <button key={optionIndex} className={`answer-option ${answers[i] === optionIndex ? 'selected' : ''}`} onClick={() => setAnswer(i, optionIndex)} data-testid={`button-answer-${i}-${optionIndex}`}><span className="option-letter">{String.fromCharCode(65 + optionIndex)}</span><span>{option}</span>{answers[i] === optionIndex && <Check size={16} />}</button>)}</div>
    </section>)}</div>
    <div className="submit-strip"><div><span className="submit-progress-dot" />{answeredCount === quiz.questions.length ? 'You’re all set to submit.' : `${quiz.questions.length - answeredCount} ${quiz.questions.length - answeredCount === 1 ? 'question' : 'questions'} left to answer.`}</div><button className="button button-primary" onClick={submit} disabled={answeredCount !== quiz.questions.length || submitAttempt.isPending} data-testid="button-submit-quiz">{submitAttempt.isPending ? <><LoaderCircle className="spin" size={17} /> Checking answers…</> : <>Finish test <ArrowRight size={16} /></>}</button></div>
  </div>;
}

function QuizReview({ quiz, result, onRetry }: { quiz: QuizDetail; result: QuizAttemptResult; onRetry: () => void }) {
  const correct = result.correctCount;
  const scoreLabel = result.percentage >= 85 ? 'Strong recall' : result.percentage >= 60 ? 'Good progress' : 'A useful first pass';
  return <div className="review-page page-enter">
    <Celebrate when={result.percentage >= 80} />
    <Link href="/quizzes" className="back-link"><ArrowLeft size={16} /> All practice tests</Link>
    <section className="result-hero"><div className="result-orbit"><div className="result-score"><strong>{Math.round(result.percentage)}<small>%</small></strong><span>YOUR SCORE</span></div></div><div className="result-copy"><p className="eyebrow">SESSION COMPLETE</p><h1 className="font-display">{scoreLabel}.</h1><p>You got <strong>{correct} of {result.totalQuestions}</strong> questions right on <strong>{quiz.title}</strong>.</p><span className="result-date"><Clock3 size={14} /> Completed {format(new Date(result.completedAt), 'MMM d, yyyy · h:mm a')}</span><div className="result-actions"><button onClick={onRetry} className="button button-primary" data-testid="button-retry-quiz"><RotateCcw size={16} /> Try again</button><Link href="/quizzes" className="button button-outline">Back to tests <ArrowRight size={15} /></Link></div></div></section>
    <section className="review-list"><div className="section-head review-list-heading"><div><p className="eyebrow">LEARN FROM THE ANSWERS</p><h2 className="font-display">Question review</h2></div><span className="review-count">{result.totalQuestions} questions</span></div>
      {result.feedback.map((feedback, idx) => {
        const q = quiz.questions[feedback.questionIndex] ?? quiz.questions[idx];
        return <article className={`review-question ${feedback.isCorrect ? 'review-correct' : 'review-incorrect'}`} key={`${feedback.questionIndex}-${idx}`}>
          <div className="review-question-top"><span className="review-number">QUESTION {String(feedback.questionIndex + 1).padStart(2, '0')}</span><span className={`review-verdict ${feedback.isCorrect ? 'verdict-correct' : 'verdict-incorrect'}`}>{feedback.isCorrect ? <><CheckCircle2 size={15} /> Correct</> : <><X size={15} /> Review this one</>}</span></div>
          <h3>{q?.prompt}</h3><div className="review-answers"><div className={feedback.isCorrect ? 'answer-correct' : 'answer-yours'}><small>{feedback.isCorrect ? 'YOUR ANSWER' : 'YOUR ANSWER'}</small><span>{q?.options[feedback.selectedOption] ?? 'No answer'}</span></div>{!feedback.isCorrect && <div className="answer-correct"><small>CORRECT ANSWER</small><span>{q?.options[feedback.correctOption] ?? '—'}</span></div>}</div>
          {feedback.explanation && <p className="explanation"><span><CircleHelp size={15} /></span>{feedback.explanation}</p>}
        </article>;
      })}
    </section>
  </div>;
}

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <AuthGate />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
