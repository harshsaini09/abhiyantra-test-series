import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BookOpen,
  Code2,
  Cpu,
  FolderGit2,
  GraduationCap,
  Layers,
  PlayCircle,
  RotateCcw,
  ChevronRight,
  Sparkles,
  Terminal,
  Wrench,
  School,
  FileCheck2,
  Flame,
  Megaphone,
  Play,
  Lock,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import StudentCarousel from '../components/StudentCarousel';
import QuickStartSheet from '../components/QuickStartSheet';
import { AuthGateModal } from '../components/AuthGate';
import { ActionButtonLoadingContent } from '../components/ActionWaveLoader';
import { useAuth } from '../context/AuthContext';
import { hasInProgressTest } from '../utils/storage';
import { prefetchRouteChunk } from '../App';
import { fetchAnnouncementsApi, type AcademicAnnouncementItem } from '../utils/announcementsApi';
import {
  fetchOfficialTestByIdApi,
  fetchOfficialTestSeriesApi,
  getCachedOfficialTestSeries,
  type OfficialTestItem,
} from '../utils/api';
import type { TestData } from '../types';

export default function HomeHubPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isTeacherOrAdmin =
    user?.role === 'ADMIN' ||
    user?.role === 'TEACHER' ||
    ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user?.email?.toLowerCase() || '');

  const [showResumeBanner, setShowResumeBanner] = useState(false);
  const [nextAnnouncement, setNextAnnouncement] = useState<AcademicAnnouncementItem | null>(null);
  const [featuredLiveTest, setFeaturedLiveTest] = useState<OfficialTestItem | null>(() => {
    const cached = getCachedOfficialTestSeries('OTHER') || getCachedOfficialTestSeries('ALL') || [];
    const now = Date.now();
    return (
      cached.find((t) => t.examCategory === 'OTHER' && (!t.opensAt || new Date(t.opensAt).getTime() <= now)) ||
      cached[0] ||
      null
    );
  });
  const [loadingFeatured, setLoadingFeatured] = useState(false);
  const [quickStartData, setQuickStartData] = useState<TestData | null>(null);
  const [pendingQuickLaunch, setPendingQuickLaunch] = useState<OfficialTestItem | null>(null);

  useEffect(() => {
    setShowResumeBanner(hasInProgressTest());
    let active = true;
    fetchAnnouncementsApi({ limit: 1 })
      .then((list) => {
        if (active && list.length > 0) {
          setNextAnnouncement(list[0]);
        }
      })
      .catch(() => {
        // optional preview badge
      });

    const scope = !isTeacherOrAdmin && user?.targetExam === 'OTHER' ? 'OTHER' : 'ALL';
    fetchOfficialTestSeriesApi(scope)
      .then((res) => {
        if (!active || !res?.tests?.length) {
          if (active) setFeaturedLiveTest(null);
          return;
        }
        const now = Date.now();
        const allowedTests = res.tests.filter((t) => {
          if (isTeacherOrAdmin) return true;
          if (!user || !user.targetExam) return t.examCategory === 'OTHER' || Boolean(t.isFree);
          if (user.targetExam === 'OTHER') return t.examCategory === 'OTHER';
          if (t.examCategory === 'OTHER') return true;
          if (t.examCategory !== user.targetExam) return false;
          if (user.targetExam === 'GATE' && user.gateSubject) {
            const p = user.gateSubject.toUpperCase();
            return t.gatePaper === p || t.gatePaper === 'ALL' || (t.gatePaper === 'ENG_MATH' && p !== 'DA');
          }
          return true;
        });
        const unlockedBoard = allowedTests.find(
          (t) => t.examCategory === 'OTHER' && (!t.opensAt || new Date(t.opensAt).getTime() <= now)
        );
        const unlockedAny = allowedTests.find((t) => !t.opensAt || new Date(t.opensAt).getTime() <= now);
        setFeaturedLiveTest(unlockedBoard || unlockedAny || allowedTests[0] || null);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [isTeacherOrAdmin, user?.id, user?.targetExam, user?.gateSubject]);

  const handleQuickStartFeatured = async (item: OfficialTestItem) => {
    if (!user) {
      setPendingQuickLaunch(item);
      return;
    }
    const opensAtMs = item.opensAt ? new Date(item.opensAt).getTime() : 0;
    if (!isTeacherOrAdmin && opensAtMs > Date.now()) {
      navigate('/academics/announcements');
      return;
    }
    if (!isTeacherOrAdmin && item.examCategory !== 'OTHER' && !item.isFree && !user.isSubscribed) {
      navigate('/pricing');
      return;
    }
    try {
      setLoadingFeatured(true);
      const res = await fetchOfficialTestByIdApi(item.id);
      if (res?.test) {
        setQuickStartData(res.test);
      } else {
        navigate(item.examCategory === 'OTHER' ? '/academics/test-series' : '/test-series');
      }
    } catch {
      navigate(item.examCategory === 'OTHER' ? '/academics/test-series' : '/test-series');
    } finally {
      setLoadingFeatured(false);
    }
  };

  const competitiveSubsections = [
    {
      title: 'Competitive Portal Overview',
      subtitle: 'GATE (DA, AE, CE), JEE Mains mentors & patterns',
      to: '/competitive',
      icon: <GraduationCap className="w-4 h-4 text-indigo-600" />,
    },
    {
      title: 'Official Mock Test Series',
      subtitle: 'Full-length & subject tests with real CBT UI',
      to: '/test-series',
      icon: <Layers className="w-4 h-4 text-indigo-600" />,
    },
    {
      title: 'Bloomscroll Quick Practice',
      subtitle: 'Swipeable high-yield questions & solutions',
      to: '/bloomscroll',
      icon: <Flame className="w-4 h-4 text-rose-500" />,
    },
    {
      title: 'Custom Test Builder',
      subtitle: 'Build personalized tests by subject & topic',
      to: '/custom-builder',
      icon: <Wrench className="w-4 h-4 text-indigo-600" />,
    },
    {
      title: 'My Personal Tests',
      subtitle: 'Create & attempt your own private mock papers',
      to: '/my-personal-tests',
      icon: <BookOpen className="w-4 h-4 text-indigo-600" />,
    },
    {
      title: 'Report Cards & Analytics',
      subtitle: 'Detailed scorecards, weak-topic radar & solutions',
      to: '/report-cards',
      icon: <Award className="w-4 h-4 text-indigo-600" />,
    },
  ];

  const skillSubsections = [
    {
      title: 'Browse Skill Courses',
      subtitle: 'Python, Data Science & hands-on video modules',
      to: '/skills',
      icon: <PlayCircle className="w-4 h-4 text-emerald-600" />,
    },
    {
      title: 'My Student Coding Dashboard',
      subtitle: 'Enrolled progress, saved files & private GitHub repo sync',
      to: '/skills/dashboard',
      icon: <FolderGit2 className="w-4 h-4 text-emerald-600" />,
    },
    {
      title: 'In-Browser Python IDE',
      subtitle: 'Run Python, NumPy, Pandas & Matplotlib right in browser',
      to: '/skills/playground',
      icon: <Terminal className="w-4 h-4 text-emerald-600" />,
    },
  ];

  const academicSubsections = [
    {
      title: 'School & College Hub',
      subtitle: 'Class 8th–12th Boards (CBSE/ISC) & B.Tech tracks',
      to: '/academics',
      icon: <School className="w-4 h-4 text-amber-600" />,
    },
    {
      title: 'Board & Semester Mock Tests',
      subtitle: 'Chapter & full-syllabus tests with instant or sheet grading',
      to: '/academics/test-series',
      icon: <Layers className="w-4 h-4 text-amber-600" />,
    },
    {
      title: 'Written Answer Evaluation',
      subtitle: 'Live camera / PDF answer sheet upload & teacher review',
      to: '/academics/report-cards',
      icon: <FileCheck2 className="w-4 h-4 text-amber-600" />,
    },
    {
      title: 'Test Schedule & Announcements',
      subtitle: nextAnnouncement
        ? nextAnnouncement.title
        : 'Upcoming proctored tests, dates & academic plans',
      to: '/academics/announcements',
      icon: <Megaphone className="w-4 h-4 text-amber-600" />,
      badge: nextAnnouncement?.scheduledDate
        ? `NEXT: ${new Date(nextAnnouncement.scheduledDate).toLocaleString('en-US', {
            day: 'numeric',
            month: 'short',
            timeZone: 'UTC',
          })}`
        : 'NEW',
    },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 flex flex-col">
      <Navbar />

      {/* Resume Test Banner if an exam is in progress */}
      {showResumeBanner && (
        <div className="bg-amber-50 border-b border-amber-200">
          <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-2 text-amber-900">
              <RotateCcw className="w-5 h-5 shrink-0" />
              <span className="text-sm font-medium">
                You have an in-progress CBT test. Continue where you left off?
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigate('/test')}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-amber-600 text-white text-sm font-semibold rounded-lg hover:bg-amber-700 transition-colors cursor-pointer"
            >
              Resume Test
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile-First Above-the-Fold Quick Action Grid (0-Scroll, 1-2 Tap Phone UX) */}
      <section className="lg:hidden bg-white border-b border-slate-200 px-3.5 pt-3.5 pb-4 space-y-3">
        {featuredLiveTest && (
          <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-3.5 shadow-md space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-[10px] font-extrabold uppercase tracking-wider">
                {!isTeacherOrAdmin && featuredLiveTest.opensAt && new Date(featuredLiveTest.opensAt).getTime() > Date.now() ? (
                  <>
                    <Lock className="w-3 h-3" />
                    <span>Next Scheduled</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3 h-3" />
                    <span>Ready Now</span>
                  </>
                )}
              </span>
              <span className="text-[11px] font-semibold text-slate-300">
                {featuredLiveTest.totalQuestions} Qs &bull; {featuredLiveTest.durationMinutes}m
              </span>
            </div>
            <h2 className="text-sm font-black leading-snug line-clamp-2">{featuredLiveTest.title}</h2>
            <button
              type="button"
              disabled={loadingFeatured}
              onClick={() => void handleQuickStartFeatured(featuredLiveTest)}
              className={`relative overflow-hidden w-full min-h-[42px] py-2.5 px-4 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer ${
                loadingFeatured
                  ? 'bg-indigo-600 text-white cursor-wait'
                  : 'bg-white text-slate-950 hover:bg-indigo-50 active:scale-[0.98]'
              }`}
            >
              {loadingFeatured ? (
                <ActionButtonLoadingContent tone="indigo" label="Loading Test..." size="xs" />
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Start This Test (1 Tap)</span>
                </>
              )}
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <Link
            to="/academics/test-series"
            onTouchStart={() => prefetchRouteChunk('/academics/test-series')}
            className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200 hover:border-amber-400 transition space-y-1 min-h-[68px]"
          >
            <div className="flex items-center justify-between">
              <School className="w-4 h-4 text-amber-700" />
              <ArrowRight className="w-3.5 h-3.5 text-amber-600" />
            </div>
            <p className="text-xs font-extrabold text-slate-900">Board Tests</p>
            <p className="text-[11px] text-slate-600 truncate">School &amp; College</p>
          </Link>

          <Link
            to="/test-series"
            onTouchStart={() => prefetchRouteChunk('/test-series')}
            className="p-3 rounded-2xl bg-indigo-50/70 border border-indigo-200 hover:border-indigo-400 transition space-y-1 min-h-[68px]"
          >
            <div className="flex items-center justify-between">
              <GraduationCap className="w-4 h-4 text-indigo-700" />
              <ArrowRight className="w-3.5 h-3.5 text-indigo-600" />
            </div>
            <p className="text-xs font-extrabold text-slate-900">GATE / JEE</p>
            <p className="text-[11px] text-slate-600 truncate">Competitive Mocks</p>
          </Link>

          <Link
            to="/skills"
            onTouchStart={() => prefetchRouteChunk('/skills')}
            className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200 hover:border-emerald-400 transition space-y-1 min-h-[68px]"
          >
            <div className="flex items-center justify-between">
              <Code2 className="w-4 h-4 text-emerald-700" />
              <ArrowRight className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <p className="text-xs font-extrabold text-slate-900">Python &amp; IDE</p>
            <p className="text-[11px] text-slate-600 truncate">Courses + Compiler</p>
          </Link>

          <Link
            to="/academics/announcements"
            onTouchStart={() => prefetchRouteChunk('/academics/announcements')}
            className="p-3 rounded-2xl bg-rose-50/70 border border-rose-200 hover:border-rose-400 transition space-y-1 min-h-[68px]"
          >
            <div className="flex items-center justify-between">
              <Megaphone className="w-4 h-4 text-rose-700" />
              <ArrowRight className="w-3.5 h-3.5 text-rose-600" />
            </div>
            <p className="text-xs font-extrabold text-slate-900">Test Schedule</p>
            <p className="text-[11px] text-slate-600 truncate">Live Notice Board</p>
          </Link>
        </div>
      </section>

      {/* Hero Header */}
      <section className="relative overflow-hidden bg-white border-b border-slate-200/80 pt-6 pb-8 sm:pt-10 sm:pb-10">
        <div className="absolute -top-28 -left-28 w-72 h-72 bg-indigo-500/5 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-28 -right-28 w-72 h-72 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col items-center text-center relative z-10">
          <div className="mb-3 hidden lg:block">
            <img
              src="/logo.avif"
              alt="Abhiyantra Logo"
              loading="lazy"
              decoding="async"
              className="h-14 sm:h-20 md:h-24 w-auto object-contain mx-auto drop-shadow-xs"
            />
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-bold mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Abhiyantra Unified Learning Ecosystem</span>
          </div>

          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-black text-slate-900 tracking-tight max-w-3xl leading-tight">
            Master <span className="text-indigo-600">Competitive Exams</span>,{' '}
            <span className="text-emerald-600">Real Coding Skills</span> &amp;{' '}
            <span className="text-amber-600">Academics</span>
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-600 max-w-2xl leading-relaxed">
            Choose your learning track below — from national-level CBT mock test series to interactive
            in-browser Python labs with personal cloud &amp; GitHub project storage, and board/college exam prep.
          </p>

          <div className="w-full max-w-full overflow-hidden mt-5">
            <StudentCarousel />
          </div>
        </div>
      </section>

      {/* 3 Core Vertical Sections */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-7 items-stretch">
          {/* PILLAR 1: Competitive Exams / Test Series */}
          <section className="bg-white rounded-3xl border border-indigo-200/80 shadow-sm hover:shadow-lg transition-all flex flex-col overflow-hidden">
            <div className="p-5 sm:p-6 bg-gradient-to-br from-indigo-950 via-indigo-900 to-slate-900 text-white">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/25 border border-indigo-400/30 text-indigo-200 text-[11px] font-bold uppercase tracking-wider">
                  <GraduationCap className="w-3.5 h-3.5" />
                  Section 01
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-[10px] font-bold">
                  LIVE NOW
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight">Competitive Exams</h2>
              <p className="mt-1.5 text-xs sm:text-sm text-indigo-100/90 leading-relaxed">
                GATE (DA, AE, CE) &amp; JEE Mains real CBT mock tests, scientific calculator, Bloomscroll &amp; analytics.
              </p>
              <Link
                to="/competitive"
                onMouseEnter={() => prefetchRouteChunk('/competitive')}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-indigo-950 text-xs sm:text-sm font-extrabold hover:bg-indigo-50 transition-colors"
              >
                <span>Open Competitive Hub</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-2 bg-slate-50/50">
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                  Subsections &amp; Tools
                </p>
                {competitiveSubsections.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    onMouseEnter={() => prefetchRouteChunk(item.to)}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white border border-slate-200/80 hover:border-indigo-300 hover:bg-indigo-50/40 transition-all group"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="p-1.5 rounded-lg bg-indigo-50 shrink-0 mt-0.5">{item.icon}</div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-indigo-700 truncate">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-slate-500 line-clamp-1">{item.subtitle}</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-600 shrink-0" />
                  </Link>
                ))}
              </div>
            </div>
          </section>

          {/* PILLAR 2: Skill Courses */}
          <section className="bg-white rounded-3xl border border-emerald-200/80 shadow-sm hover:shadow-lg transition-all flex flex-col overflow-hidden">
            <div className="p-5 sm:p-6 bg-gradient-to-br from-emerald-950 via-teal-900 to-slate-900 text-white">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/25 border border-emerald-400/30 text-emerald-200 text-[11px] font-bold uppercase tracking-wider">
                  <Code2 className="w-3.5 h-3.5" />
                  Section 02
                </span>
                <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/30 text-cyan-200 text-[10px] font-bold">
                  IDE READY
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight">Skill Courses &amp; Labs</h2>
              <p className="mt-1.5 text-xs sm:text-sm text-emerald-100/90 leading-relaxed">
                Structured video lectures, interactive Python compiler in browser, cloud saved files &amp; GitHub repo sync.
              </p>
              <Link
                to="/skills"
                onMouseEnter={() => prefetchRouteChunk('/skills')}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-emerald-950 text-xs sm:text-sm font-extrabold hover:bg-emerald-50 transition-colors"
              >
                <span>Explore Skill Courses</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-4 bg-slate-50/50">
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                  Subsections &amp; Coding Hub
                </p>
                {skillSubsections.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    onMouseEnter={() => prefetchRouteChunk(item.to)}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white border border-slate-200/80 hover:border-emerald-300 hover:bg-emerald-50/40 transition-all group"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="p-1.5 rounded-lg bg-emerald-50 shrink-0 mt-0.5">{item.icon}</div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-emerald-700 truncate">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-slate-500 line-clamp-2">{item.subtitle}</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 shrink-0" />
                  </Link>
                ))}
              </div>

              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-xs text-emerald-900 space-y-1.5">
                <div className="flex items-center gap-1.5 font-extrabold">
                  <Cpu className="w-4 h-4 text-emerald-700" />
                  <span>Zero-Setup Student Workspace</span>
                </div>
                <p className="text-[11px] text-emerald-800/90 leading-relaxed">
                  Every signed-in student gets private cloud project storage + automatic organized GitHub repository sync &amp; Matplotlib charts in browser.
                </p>
              </div>
            </div>
          </section>

          {/* PILLAR 3: School & College Academics */}
          <section className="bg-white rounded-3xl border border-amber-200/80 shadow-sm hover:shadow-lg transition-all flex flex-col overflow-hidden">
            <div className="p-5 sm:p-6 bg-gradient-to-br from-amber-950 via-orange-950 to-slate-900 text-white">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/25 border border-amber-400/30 text-amber-200 text-[11px] font-bold uppercase tracking-wider">
                  <School className="w-3.5 h-3.5" />
                  Section 03
                </span>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-200 text-[10px] font-bold">
                  8th–12th &amp; B.TECH
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight">School &amp; College</h2>
              <p className="mt-1.5 text-xs sm:text-sm text-amber-100/90 leading-relaxed">
                Class 8th–12th Boards (CBSE / ISC / ICSE), B.Tech semester exams, handwritten sheet evaluation &amp; lectures.
              </p>
              <Link
                to="/academics"
                onMouseEnter={() => prefetchRouteChunk('/academics')}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-amber-950 text-xs sm:text-sm font-extrabold hover:bg-amber-50 transition-colors"
              >
                <span>Open Academics Hub</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-4 bg-slate-50/50">
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                  Subsections &amp; Assessments
                </p>
                {academicSubsections.map((item) => (
                  <Link
                    key={item.to + item.title}
                    to={item.to}
                    onMouseEnter={() => prefetchRouteChunk(item.to)}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white border border-slate-200/80 hover:border-amber-300 hover:bg-amber-50/40 transition-all group"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="p-1.5 rounded-lg bg-amber-50 shrink-0 mt-0.5">{item.icon}</div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-amber-700 truncate">
                            {item.title}
                          </p>
                          {'badge' in item && item.badge && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-600 text-white text-[10px] font-extrabold shrink-0">
                              {item.badge}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 line-clamp-2">{item.subtitle}</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-amber-600 shrink-0" />
                  </Link>
                ))}
              </div>

              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200/80 text-xs text-amber-900 space-y-1.5">
                <div className="flex items-center gap-1.5 font-extrabold">
                  <FileCheck2 className="w-4 h-4 text-amber-700" />
                  <span>Subjective Answer Sheet Upload</span>
                </div>
                <p className="text-[11px] text-amber-800/90 leading-relaxed">
                  Students can capture live phone photos or upload answer-sheet PDFs within the 10-minute anti-cheat window for faculty grading.
                </p>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 py-8 bg-white text-center text-xs text-slate-500">
        <div className="max-w-6xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img src="/logo.avif" alt="Abhiyantra Logo" className="w-8 h-8 object-contain rounded-lg" />
            <span className="font-bold text-slate-800 text-sm">abhiyantra</span>
            <span className="text-slate-400">|</span>
            <span className="text-slate-500">Competitive Exams, Skill Courses &amp; Academics</span>
          </div>
          <p className="text-slate-400">
            &copy; {new Date().getFullYear()} abhiyantra. All rights reserved.
          </p>
        </div>
      </footer>

      <QuickStartSheet
        isOpen={Boolean(quickStartData)}
        testData={quickStartData}
        portalMode={quickStartData?.examCategory === 'OTHER' ? 'ACADEMICS' : 'COMPETITIVE'}
        onClose={() => setQuickStartData(null)}
      />

      <AuthGateModal
        open={Boolean(pendingQuickLaunch)}
        title="Sign in to Start Test"
        description="Sign in with your Google email ID to attempt tests and save your report cards."
        onClose={() => setPendingQuickLaunch(null)}
        onAuthenticated={() => {
          const item = pendingQuickLaunch;
          setPendingQuickLaunch(null);
          if (item) {
            void handleQuickStartFeatured(item);
          }
        }}
      />
    </div>
  );
}
