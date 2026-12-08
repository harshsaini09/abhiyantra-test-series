import { Suspense, lazy } from 'react';
import { Routes, Route } from 'react-router-dom';
import ExamOnboardingModal from './components/ExamOnboardingModal';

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
          <Route path="/academics/report-cards" element={<ReportCardsPage portalMode="ACADEMICS" />} />
          <Route path="/academics/my-tests" element={<MyPersonalTestsPage portalMode="ACADEMICS" />} />
          <Route path="/academics/course/:slug" element={<CourseWorkspacePage />} />
          <Route path="/school-college" element={<AcademicsHubPage />} />
          <Route path="/skills" element={<SkillCoursesPage />} />
          <Route path="/skills/dashboard" element={<SkillDashboardPage />} />
          <Route path="/skills/course/:slug" element={<CourseWorkspacePage />} />
          <Route path="/skills/playground" element={<CourseWorkspacePage />} />
          <Route path="/skills/playground/:projectId" element={<CourseWorkspacePage />} />
          <Route path="/test-series" element={<TestSeriesPage portalMode="COMPETITIVE" />} />
          <Route path="/series" element={<TestSeriesPage portalMode="COMPETITIVE" />} />
          <Route path="/test-instructions" element={<TestInstructionsPage />} />
          <Route path="/instructions" element={<TestInstructionsPage />} />
          <Route path="/test" element={<TestPage />} />
          <Route path="/report" element={<ReportPage />} />
          <Route path="/report-cards" element={<ReportCardsPage portalMode="COMPETITIVE" />} />
          <Route path="/question-bank" element={<QuestionBankPage />} />
          <Route path="/qbank" element={<QuestionBankPage />} />
          <Route path="/custom-builder" element={<CustomTestBuilderPage />} />
          <Route path="/test-builder" element={<CustomTestBuilderPage />} />
          <Route path="/builder" element={<CustomTestBuilderPage />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/admin/payments" element={<AdminPaymentsPage />} />
          <Route path="/bloomscroll" element={<BloomscrollPage />} />
          <Route path="/my-personal-tests" element={<MyPersonalTestsPage portalMode="COMPETITIVE" />} />
          <Route path="/upload-sheet" element={<MobileUploadSheetPage />} />
          <Route path="*" element={<HomeHubPage />} />
        </Routes>
      </Suspense>
    </div>
  );
}
