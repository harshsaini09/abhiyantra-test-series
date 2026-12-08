import { Suspense, lazy } from 'react';
import { Routes, Route } from 'react-router-dom';
import ExamOnboardingModal from './components/ExamOnboardingModal';
import { RequireAuthView } from './components/AuthGate';

const HomeHubPage = lazy(() => import('./pages/HomeHubPage'));
const LandingPage = lazy(() => import('./pages/LandingPage'));
const AcademicsHubPage = lazy(() => import('./pages/AcademicsHubPage'));
const AcademicAnnouncementsPage = lazy(() => import('./pages/AcademicAnnouncementsPage'));
const SkillCoursesPage = lazy(() => import('./pages/SkillCoursesPage'));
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
const AdminPaymentsPage = lazy(() => import('./pages/AdminPaymentsPage'));
const BloomscrollPage = lazy(() => import('./pages/BloomscrollPage'));
const MyPersonalTestsPage = lazy(() => import('./pages/MyPersonalTestsPage'));
const MobileUploadSheetPage = lazy(() => import('./pages/MobileUploadSheetPage'));

export function prefetchRouteChunk(path: string) {
  if (path === '/' || path === '') void import('./pages/HomeHubPage');
  else if (path === '/competitive' || path === '/exams') void import('./pages/LandingPage');
  else if (path === '/academics' || path === '/school-college') void import('./pages/AcademicsHubPage');
  else if (path.startsWith('/academics/announcements')) void import('./pages/AcademicAnnouncementsPage');
  else if (path.startsWith('/academics/test-series')) void import('./pages/TestSeriesPage');
  else if (path.startsWith('/academics/report-cards')) void import('./pages/ReportCardsPage');
  else if (path.startsWith('/academics/my-tests')) void import('./pages/MyPersonalTestsPage');
  else if (path.startsWith('/academics/course/')) void import('./pages/CourseWorkspacePage');
  else if (path === '/skills') void import('./pages/SkillCoursesPage');
  else if (path.startsWith('/skills/dashboard')) void import('./pages/SkillDashboardPage');
  else if (path.startsWith('/skills/')) void import('./pages/CourseWorkspacePage');
  else if (path.startsWith('/bloomscroll')) void import('./pages/BloomscrollPage');
  else if (path.startsWith('/my-personal-tests')) void import('./pages/MyPersonalTestsPage');
  else if (path.startsWith('/test-series') || path.startsWith('/competitive/test-series') || path === '/series')
    void import('./pages/TestSeriesPage');
  else if (path.startsWith('/question-bank') || path === '/qbank') void import('./pages/QuestionBankPage');
  else if (path.startsWith('/custom-builder') || path === '/builder') void import('./pages/CustomTestBuilderPage');
  else if (path.startsWith('/report-cards')) void import('./pages/ReportCardsPage');
  else if (path.startsWith('/pricing')) void import('./pages/PricingPage');
}

function PageLoaderFallback() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <div className="h-14 sm:h-16 bg-white border-b border-slate-200 animate-pulse" />
      <div className="max-w-6xl w-full mx-auto px-4 py-10 space-y-6">
        <div className="h-36 rounded-3xl bg-slate-200/70 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="h-56 rounded-3xl bg-white border border-slate-200 animate-pulse" />
          <div className="h-56 rounded-3xl bg-white border border-slate-200 animate-pulse" />
          <div className="h-56 rounded-3xl bg-white border border-slate-200 animate-pulse" />
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <div className="min-h-screen bg-slate-50 w-full max-w-full overflow-x-clip">
      <ExamOnboardingModal />
      <Suspense fallback={<PageLoaderFallback />}>
        <Routes>
          <Route path="/" element={<HomeHubPage />} />
          <Route path="/competitive" element={<LandingPage />} />
          <Route path="/competitive/test-series" element={<TestSeriesPage portalMode="COMPETITIVE" />} />
          <Route path="/exams" element={<LandingPage />} />
          <Route path="/academics" element={<AcademicsHubPage />} />
          <Route path="/academics/announcements" element={<AcademicAnnouncementsPage />} />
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
              <RequireAuthView title="Sign in to Access My Academic Tests" backTo="/academics" backLabel="Back to Academics Hub">
                <MyPersonalTestsPage portalMode="ACADEMICS" />
              </RequireAuthView>
            }
          />
          <Route path="/academics/course/:slug" element={<CourseWorkspacePage />} />
          <Route path="/school-college" element={<AcademicsHubPage />} />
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
              <RequireAuthView title="Sign in to View Saved Report Cards" backTo="/competitive" backLabel="Back to Competitive Hub">
                <ReportCardsPage portalMode="COMPETITIVE" />
              </RequireAuthView>
            }
          />
          <Route
            path="/question-bank"
            element={
              <RequireAuthView title="Sign in to Access Question Bank" backTo="/competitive" backLabel="Back to Competitive Hub">
                <QuestionBankPage />
              </RequireAuthView>
            }
          />
          <Route
            path="/qbank"
            element={
              <RequireAuthView title="Sign in to Access Question Bank" backTo="/competitive" backLabel="Back to Competitive Hub">
                <QuestionBankPage />
              </RequireAuthView>
            }
          />
          <Route
            path="/custom-builder"
            element={
              <RequireAuthView title="Sign in to Use Custom Test Builder" backTo="/competitive" backLabel="Back to Competitive Hub">
                <CustomTestBuilderPage />
              </RequireAuthView>
            }
          />
          <Route
            path="/test-builder"
            element={
              <RequireAuthView title="Sign in to Use Custom Test Builder" backTo="/competitive" backLabel="Back to Competitive Hub">
                <CustomTestBuilderPage />
              </RequireAuthView>
            }
          />
          <Route
            path="/builder"
            element={
              <RequireAuthView title="Sign in to Use Custom Test Builder" backTo="/competitive" backLabel="Back to Competitive Hub">
                <CustomTestBuilderPage />
              </RequireAuthView>
            }
          />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/admin/payments" element={<AdminPaymentsPage />} />
          <Route
            path="/bloomscroll"
            element={
              <RequireAuthView title="Sign in to Start Bloomscroll" backTo="/competitive" backLabel="Back to Competitive Hub">
                <BloomscrollPage />
              </RequireAuthView>
            }
          />
          <Route
            path="/my-personal-tests"
            element={
              <RequireAuthView title="Sign in to Access My Personal Tests" backTo="/competitive" backLabel="Back to Competitive Hub">
                <MyPersonalTestsPage portalMode="COMPETITIVE" />
              </RequireAuthView>
            }
          />
          <Route
            path="/upload-sheet"
            element={
              <RequireAuthView title="Sign in to Upload Answer Sheet" backTo="/academics" backLabel="Back to Academics Hub">
                <MobileUploadSheetPage />
              </RequireAuthView>
            }
          />
          <Route path="*" element={<HomeHubPage />} />
        </Routes>
      </Suspense>
    </div>
  );
}
