import { Component, Suspense, lazy, useEffect, useLayoutEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { Link, Navigate, Routes, Route, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import ExamOnboardingModal from './components/ExamOnboardingModal';
import { RequireAuthView } from './components/AuthGate';
import { useAuth } from './context/AuthContext';
import { isLowBandwidthOrSaveData } from './utils/networkCache';
import { syncLocalReportCardsToCloud } from './utils/api';
import { captureUtmFromUrl } from './utils/utm';

function UtmTracker() {
  const { search, pathname } = useLocation();
  useEffect(() => {
    captureUtmFromUrl(search, pathname);
  }, [search, pathname]);
  return null;
}

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useLayoutEffect(() => {
    if (hash) return;
    const resetScroll = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      const rootEl = document.getElementById('root');
      if (rootEl) rootEl.scrollTop = 0;
    };
    resetScroll();
    const rafId = window.requestAnimationFrame(resetScroll);
    const timerId = window.setTimeout(resetScroll, 60);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [pathname, hash]);
  return null;
}

const CHUNK_RELOAD_KEY = 'abhiyantra_chunk_reload_ts';

function isChunkLoadError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('Loading chunk') ||
    msg.includes('ChunkLoadError')
  );
}

function tryOneTimeChunkReload(): boolean {
  try {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
    const now = Date.now();
    if (!Number.isFinite(last) || now - last > 15_000) {
      sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
      window.location.reload();
      return true;
    }
  } catch {
    // Ignore storage errors in private mode
  }
  return false;
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    tryOneTimeChunkReload();
  });
}

class AppErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; errorMessage: string }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorMessage: error?.message || 'Unexpected rendering error.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application boundary caught error:', error, info);
    if (isChunkLoadError(error)) {
      tryOneTimeChunkReload();
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-8 text-center shadow-lg space-y-4">
            <h1 className="text-xl font-black text-slate-900">Something went wrong</h1>
            <p className="text-xs sm:text-sm text-slate-600">
              {this.state.errorMessage || 'A page update or rendering error occurred. Please reload to continue.'}
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 cursor-pointer"
              >
                Reload Page
              </button>
              <a
                href="/"
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50"
              >
                Go Home
              </a>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function RequireStaffView({ redirectTo, children }: { redirectTo: string; children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  const isStaff = Boolean(
    user &&
      (user.role === 'ADMIN' ||
        user.role === 'TEACHER' ||
        ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes((user.email || '').toLowerCase()))
  );
  if (!isStaff) {
    return <Navigate to={redirectTo} replace />;
  }
  return <>{children}</>;
}

function NotFoundView() {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-8 text-center shadow-sm space-y-4">
        <span className="inline-block px-3 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-extrabold">404</span>
        <h1 className="text-2xl font-black text-slate-900">Page Not Found</h1>
        <p className="text-xs sm:text-sm text-slate-500">
          The page you are looking for does not exist or may have moved.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          <Link to="/" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700">
            Home
          </Link>
          <Link to="/academics/test-series" className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50">
            Board Tests
          </Link>
          <Link to="/skills" className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50">
            Skill Courses
          </Link>
        </div>
      </div>
    </div>
  );
}

const HomeHubPage = lazy(() => import('./pages/HomeHubPage'));
const AcademicsHubPage = lazy(() => import('./pages/AcademicsHubPage'));
const AcademicAnnouncementsPage = lazy(() => import('./pages/AcademicAnnouncementsPage'));
const SkillCoursesPage = lazy(() => import('./pages/SkillCoursesPage'));
const JamLecturesPage = lazy(() => import('./pages/JamLecturesPage'));
const SkillDashboardPage = lazy(() => import('./pages/SkillDashboardPage'));
const CourseWorkspacePage = lazy(() => import('./pages/CourseWorkspacePage'));
const TestSeriesPage = lazy(() => import('./pages/TestSeriesPage'));
const TestInstructionsPage = lazy(() => import('./pages/TestInstructionsPage'));
const TestPage = lazy(() => import('./pages/TestPage'));
const ReportPage = lazy(() => import('./pages/ReportPage'));
const ReportCardsPage = lazy(() => import('./pages/ReportCardsPage'));
const QuestionBankPage = lazy(() => import('./pages/QuestionBankPage'));
const CustomTestBuilderPage = lazy(() => import('./pages/CustomTestBuilderPage'));
const PricingPage = lazy(() => import('./pages/PricingPage'));
const StorePage = lazy(() => import('./pages/StorePage'));
const RankJourneyPage = lazy(() => import('./pages/RankJourneyPage'));
const AdminPaymentsPage = lazy(() => import('./pages/AdminPaymentsPage'));
const BloomscrollPage = lazy(() => import('./pages/BloomscrollPage'));
const PyqReelsPage = lazy(() => import('./pages/PyqReelsPage'));
const MyPersonalTestsPage = lazy(() => import('./pages/MyPersonalTestsPage'));
const MobileUploadSheetPage = lazy(() => import('./pages/MobileUploadSheetPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));

export function prefetchRouteChunk(path: string) {
  if (isLowBandwidthOrSaveData()) return;
  if (path === '/' || path === '') void import('./pages/HomeHubPage');
  else if (path === '/academics' || path === '/school-college') void import('./pages/AcademicsHubPage');
  else if (path.startsWith('/academics/announcements') || path.startsWith('/announcements'))
    void import('./pages/AcademicAnnouncementsPage');
  else if (path.startsWith('/academics/test-series')) void import('./pages/TestSeriesPage');
  else if (path.startsWith('/academics/report-cards')) void import('./pages/ReportCardsPage');
  else if (path.startsWith('/academics/my-tests')) void import('./pages/MyPersonalTestsPage');
  else if (path.startsWith('/academics/course/')) void import('./pages/CourseWorkspacePage');
  else if (path === '/skills') void import('./pages/SkillCoursesPage');
  else if (path === '/jam/lectures') void import('./pages/JamLecturesPage');
  else if (path.startsWith('/jam/lectures/')) void import('./pages/CourseWorkspacePage');
  else if (path.startsWith('/skills/dashboard')) void import('./pages/SkillDashboardPage');
  else if (path.startsWith('/skills/')) void import('./pages/CourseWorkspacePage');
  else if (path.startsWith('/bloomscroll')) void import('./pages/BloomscrollPage');
  else if (path.startsWith('/reels') || path.startsWith('/pyq-reels')) void import('./pages/PyqReelsPage');
  else if (path.startsWith('/my-personal-tests')) void import('./pages/MyPersonalTestsPage');
  else if (path.startsWith('/test-series') || path.startsWith('/competitive/test-series') || path === '/series')
    void import('./pages/TestSeriesPage');
  else if (path.startsWith('/question-bank') || path === '/qbank') void import('./pages/QuestionBankPage');
  else if (path.startsWith('/custom-builder') || path === '/builder') void import('./pages/CustomTestBuilderPage');
  else if (path.startsWith('/report-cards')) void import('./pages/ReportCardsPage');
  else if (path.startsWith('/pricing')) void import('./pages/PricingPage');
  else if (path.startsWith('/store') || path.startsWith('/offer')) void import('./pages/StorePage');
  else if (path.startsWith('/ranks')) void import('./pages/RankJourneyPage');
  else if (path.startsWith('/settings')) void import('./pages/SettingsPage');
}

function PageLoaderFallback() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <div className="h-14 sm:h-16 bg-white border-b border-slate-200 px-4 flex items-center justify-between">
        <div className="h-6 w-28 rounded-lg bg-slate-200/80 animate-pulse" />
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-100 text-[11px] font-bold text-indigo-700">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
          <span>Loading page...</span>
        </div>
      </div>
      <div className="max-w-6xl w-full mx-auto px-4 py-10 space-y-6">
        <div className="h-32 rounded-3xl bg-gradient-to-r from-indigo-50 via-slate-100 to-slate-200/60 border border-indigo-100/70 flex items-center justify-center">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-white/95 border border-slate-200 shadow-xs text-xs font-extrabold text-slate-700">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
            <span>Loading Abhiyantra...</span>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="h-44 rounded-3xl bg-white border border-slate-200/80 animate-pulse" />
          <div className="h-44 rounded-3xl bg-white border border-slate-200/80 animate-pulse" />
          <div className="h-44 rounded-3xl bg-white border border-slate-200/80 animate-pulse" />
        </div>
      </div>
    </div>
  );
}

function NetworkResilienceBar() {
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const handleOffline = () => setIsOffline(true);
    const handleOnline = () => {
      setIsOffline(false);
      void syncLocalReportCardsToCloud().catch(() => {});
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  if (!isOffline) return null;
  return (
    <div
      role="status"
      className="bg-amber-600 text-white text-xs font-bold text-center py-1.5 px-3 sticky top-0 z-[120]"
    >
      Offline Mode — Showing cached pages. Submitted attempts will sync once reconnected.
    </div>
  );
}

export default function App() {
  return (
    <div className="min-h-screen bg-slate-50 w-full max-w-full overflow-x-clip">
      <ScrollToTop />
      <UtmTracker />
      <NetworkResilienceBar />
      <AppErrorBoundary>
        <ExamOnboardingModal />
        <Suspense fallback={<PageLoaderFallback />}>
          <Routes>
          <Route path="/" element={<HomeHubPage />} />
          <Route path="/competitive" element={<Navigate to="/" replace />} />
          <Route path="/competitive/test-series" element={<TestSeriesPage portalMode="COMPETITIVE" />} />
          <Route path="/exams" element={<Navigate to="/" replace />} />
          <Route path="/academics" element={<AcademicsHubPage />} />
          <Route path="/academics/announcements" element={<AcademicAnnouncementsPage />} />
          <Route path="/announcements" element={<AcademicAnnouncementsPage />} />
          <Route path="/academics/test-series" element={<TestSeriesPage portalMode="ACADEMICS" />} />
          <Route
            path="/academics/report-cards"
            element={
              <RequireAuthView title="Sign in to View Report Cards" backTo="/academics" backLabel="Back to Academics Hub">
                <ReportCardsPage portalMode="ACADEMICS" />
              </RequireAuthView>
            }
          />
          <Route
            path="/academics/my-tests"
            element={
              <RequireAuthView title="Sign in to Access Academic Tests" backTo="/academics" backLabel="Back to Academics Hub">
                <RequireStaffView redirectTo="/academics/test-series">
                  <MyPersonalTestsPage portalMode="ACADEMICS" />
                </RequireStaffView>
              </RequireAuthView>
            }
          />
          <Route path="/academics/course/:slug" element={<CourseWorkspacePage />} />
          <Route path="/school-college" element={<AcademicsHubPage />} />
          <Route path="/jam/lectures" element={<JamLecturesPage />} />
          <Route path="/jam/lectures/:slug" element={<CourseWorkspacePage />} />
          <Route path="/skills" element={<SkillCoursesPage />} />
          <Route
            path="/skills/dashboard"
            element={
              <RequireAuthView title="Sign in to Open Coding Dashboard" backTo="/skills" backLabel="Back to Skill Courses">
                <SkillDashboardPage />
              </RequireAuthView>
            }
          />
          <Route path="/skills/course/:slug" element={<CourseWorkspacePage />} />
          <Route
            path="/skills/playground"
            element={
              <RequireAuthView title="Sign in to Use the Python IDE" backTo="/skills" backLabel="Back to Skill Courses">
                <CourseWorkspacePage />
              </RequireAuthView>
            }
          />
          <Route
            path="/skills/playground/:projectId"
            element={
              <RequireAuthView title="Sign in to Open Your Python Project" backTo="/skills" backLabel="Back to Skill Courses">
                <CourseWorkspacePage />
              </RequireAuthView>
            }
          />
          <Route path="/test-series" element={<TestSeriesPage portalMode="COMPETITIVE" />} />
          <Route path="/series" element={<TestSeriesPage portalMode="COMPETITIVE" />} />
          <Route
            path="/test-instructions"
            element={
              <RequireAuthView title="Sign in to Start Test" backTo="/test-series" backLabel="Back to Test Series">
                <TestInstructionsPage />
              </RequireAuthView>
            }
          />
          <Route
            path="/instructions"
            element={
              <RequireAuthView title="Sign in to Start Test" backTo="/test-series" backLabel="Back to Test Series">
                <TestInstructionsPage />
              </RequireAuthView>
            }
          />
          <Route
            path="/test"
            element={
              <RequireAuthView title="Sign in to Attempt Test" backTo="/test-series" backLabel="Back to Test Series">
                <TestPage />
              </RequireAuthView>
            }
          />
          <Route
            path="/report"
            element={
              <RequireAuthView title="Sign in to View Test Report" backTo="/test-series" backLabel="Back to Test Series">
                <ReportPage />
              </RequireAuthView>
            }
          />
          <Route
            path="/report-cards"
            element={
              <RequireAuthView title="Sign in to View Saved Report Cards" backTo="/" backLabel="Back to Home">
                <ReportCardsPage portalMode="COMPETITIVE" />
              </RequireAuthView>
            }
          />
          <Route
            path="/question-bank"
            element={
              <RequireAuthView title="Sign in to Access Question Bank" backTo="/" backLabel="Back to Home">
                <QuestionBankPage />
              </RequireAuthView>
            }
          />
          <Route
            path="/qbank"
            element={
              <RequireAuthView title="Sign in to Access Question Bank" backTo="/" backLabel="Back to Home">
                <QuestionBankPage />
              </RequireAuthView>
            }
          />
          <Route
            path="/custom-builder"
            element={
              <RequireAuthView title="Sign in to Use Custom Test Builder" backTo="/" backLabel="Back to Home">
                <CustomTestBuilderPage />
              </RequireAuthView>
            }
          />
          <Route
            path="/test-builder"
            element={
              <RequireAuthView title="Sign in to Use Custom Test Builder" backTo="/" backLabel="Back to Home">
                <CustomTestBuilderPage />
              </RequireAuthView>
            }
          />
          <Route
            path="/builder"
            element={
              <RequireAuthView title="Sign in to Use Custom Test Builder" backTo="/" backLabel="Back to Home">
                <CustomTestBuilderPage />
              </RequireAuthView>
            }
          />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/store" element={<StorePage />} />
          <Route path="/offer" element={<StorePage highlightOffer />} />
          <Route path="/ranks" element={<RankJourneyPage />} />
          <Route
            path="/settings"
            element={
              <RequireAuthView title="Sign in to Open Settings" backTo="/" backLabel="Back to Home">
                <SettingsPage />
              </RequireAuthView>
            }
          />
          <Route path="/reels" element={<PyqReelsPage />} />
          <Route path="/pyq-reels" element={<PyqReelsPage />} />
          <Route path="/admin/payments" element={<AdminPaymentsPage />} />
          <Route
            path="/bloomscroll"
            element={
              <RequireAuthView title="Sign in to Start Bloomscroll" backTo="/" backLabel="Back to Home">
                <BloomscrollPage />
              </RequireAuthView>
            }
          />
          <Route
            path="/my-personal-tests"
            element={
              <RequireAuthView title="Sign in to Access Tests" backTo="/" backLabel="Back to Home">
                <RequireStaffView redirectTo="/test-series">
                  <MyPersonalTestsPage portalMode="COMPETITIVE" />
                </RequireStaffView>
              </RequireAuthView>
            }
          />
          <Route
            path="/upload-sheet"
            element={<MobileUploadSheetPage />}
          />
          <Route path="*" element={<NotFoundView />} />
        </Routes>
      </Suspense>
      </AppErrorBoundary>
    </div>
  );
}
