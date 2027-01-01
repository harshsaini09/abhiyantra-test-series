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
  Video,
  Wrench,
  School,
  FileCheck2,
  Flame,
  Megaphone,
  Gamepad2,
  Timer,
  Headphones,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import PersonalizedDashboard from '../components/PersonalizedDashboard';
import StudentCarousel from '../components/StudentCarousel';
import { GamesForExamSection } from '../components/GamesForExamSection';
import AajKePyqReelsStrip from '../components/AajKePyqReelsStrip';
import { useAuth } from '../context/AuthContext';
import { hasInProgressTest } from '../utils/storage';
import { prefetchRouteChunk } from '../App';
import { fetchAnnouncementsApi, type AcademicAnnouncementItem } from '../utils/announcementsApi';
import { useLivePlanCatalog } from '../utils/useLivePlans';

export default function HomeHubPage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [showResumeBanner, setShowResumeBanner] = useState(false);
  const [nextAnnouncement, setNextAnnouncement] = useState<AcademicAnnouncementItem | null>(null);
  const { planMap } = useLivePlanCatalog();

  useEffect(() => {
    setShowResumeBanner(hasInProgressTest());
    if (user) return;
    let active = true;
    fetchAnnouncementsApi({ upcomingOnly: true, limit: 1 })
      .then((list) => {
        if (active && list.length > 0) {
          setNextAnnouncement(list[0]);
        }
      })
      .catch(() => {
        // optional preview badge
      });

    return () => {
      active = false;
    };
  }, [user]);

  if (user) {
    return <PersonalizedDashboard />;
  }

  const allAccessLive = planMap['complete-pro-pass'];
  const allAccessPct =
    allAccessLive && allAccessLive.originalPrice > 0
      ? Math.max(0, Math.round(((allAccessLive.originalPrice - allAccessLive.price) / allAccessLive.originalPrice) * 100))
      : 80;
  const jamTestsLivePrice = planMap['jam-complete-pass']?.price ?? 99;
  const jamComboLivePrice = planMap['jam-lectures-combo-pass']?.price ?? 299;

  const competitiveSubsections = [
    {
      title: 'Official Mock Test Series',
      subtitle: `GATE, IIT JAM (₹${jamTestsLivePrice}) & JEE Mains CBT mock papers`,
      to: '/test-series',
      icon: <Layers className="w-4 h-4 text-indigo-600" />,
    },
    {
      title: 'IIT JAM Video Lectures & Combo',
      subtitle: `Topic video lectures + linked mock tests (Combo ₹${jamComboLivePrice})`,
      to: '/jam/lectures',
      icon: <Video className="w-4 h-4 text-violet-600" />,
      badge: 'JAM',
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
      to: '/report-cards?tab=personal-series',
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
      to: '/announcements',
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

      {/* Top Live Arcade Strip (Guest / Non-Signed-In 0-Scroll Visibility) */}
      <div className="bg-gradient-to-r from-indigo-50/90 via-violet-50/80 to-amber-50/70 border-b border-indigo-200/70">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-6 py-2 sm:py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
          <div className="flex items-center justify-between sm:justify-start gap-2 min-w-0">
            <div className="inline-flex items-center gap-2 min-w-0">
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-500 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-600" />
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-900 tracking-tight truncate">
                <Gamepad2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>Games for Exam</span>
              </span>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-white/90 border border-indigo-200/80 text-[10px] font-extrabold text-indigo-700 uppercase tracking-wider shrink-0">
              Free · No Login
            </span>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 min-w-0">
            <a
              href="/challenge"
              className="group inline-flex items-center justify-between sm:justify-start gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl bg-white hover:bg-indigo-600 border border-indigo-200 hover:border-indigo-600 shadow-xs transition-all min-w-0"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Timer className="w-3.5 h-3.5 text-indigo-600 group-hover:text-white shrink-0 transition-colors" />
                <span className="text-[11px] sm:text-xs font-extrabold text-slate-900 group-hover:text-white truncate transition-colors">
                  60s Challenge
                </span>
              </span>
              <ArrowRight className="w-3 h-3 text-indigo-500 group-hover:text-white group-hover:translate-x-0.5 shrink-0 transition-all" />
            </a>

            <a
              href="/games/gate-maths"
              className="group inline-flex items-center justify-between sm:justify-start gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl bg-white hover:bg-violet-600 border border-violet-200 hover:border-violet-600 shadow-xs transition-all min-w-0"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Headphones className="w-3.5 h-3.5 text-violet-600 group-hover:text-white shrink-0 transition-colors" />
                <span className="text-[11px] sm:text-xs font-extrabold text-slate-900 group-hover:text-white truncate transition-colors">
                  GATE Maths
                </span>
              </span>
              <ArrowRight className="w-3 h-3 text-violet-500 group-hover:text-white group-hover:translate-x-0.5 shrink-0 transition-all" />
            </a>
          </div>
        </div>
      </div>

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
      <section className="lg:hidden bg-white border-b border-slate-200 px-3 pt-2.5 pb-3">
        <div className="grid grid-cols-2 gap-2">
          <Link
            to="/academics/test-series"
            onTouchStart={() => prefetchRouteChunk('/academics/test-series')}
            className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 hover:border-amber-400 transition space-y-0.5 min-h-[56px]"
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
            className="p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200 hover:border-indigo-400 transition space-y-0.5 min-h-[56px]"
          >
            <div className="flex items-center justify-between">
              <GraduationCap className="w-4 h-4 text-indigo-700" />
              <ArrowRight className="w-3.5 h-3.5 text-indigo-600" />
            </div>
            <p className="text-xs font-extrabold text-slate-900">Test Series</p>
            <p className="text-[11px] text-slate-600 truncate">GATE · JEE · IIT JAM</p>
          </Link>

          <Link
            to="/skills"
            onTouchStart={() => prefetchRouteChunk('/skills')}
            className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 hover:border-emerald-400 transition space-y-0.5 min-h-[56px]"
          >
            <div className="flex items-center justify-between">
              <Code2 className="w-4 h-4 text-emerald-700" />
              <ArrowRight className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <p className="text-xs font-extrabold text-slate-900">Python &amp; IDE</p>
            <p className="text-[11px] text-slate-600 truncate">Courses + Compiler</p>
          </Link>

          <Link
            to="/announcements"
            onTouchStart={() => prefetchRouteChunk('/announcements')}
            className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200 hover:border-rose-400 transition space-y-0.5 min-h-[56px]"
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
      <section className="relative overflow-hidden bg-white border-b border-slate-200/80 pt-4 pb-5 sm:pt-7 sm:pb-7">
        <div className="absolute -top-28 -left-28 w-72 h-72 bg-indigo-500/5 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-28 -right-28 w-72 h-72 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col items-center text-center relative z-10">
          <div className="mb-2 hidden lg:block">
            <img
              src="/logo.avif"
              alt="Abhiyantra Logo"
              loading="lazy"
              decoding="async"
              className="h-12 sm:h-16 md:h-18 w-auto object-contain mx-auto drop-shadow-xs"
            />
          </div>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-[11px] font-bold mb-2">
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

          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
            <Link
              to="/test-series"
              onMouseEnter={() => prefetchRouteChunk('/test-series')}
              onTouchStart={() => prefetchRouteChunk('/test-series')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-extrabold shadow-sm transition-colors"
            >
              <span>Browse Test Series</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/test-series?exam=GATE"
              onMouseEnter={() => prefetchRouteChunk('/test-series')}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 text-xs font-bold text-slate-800 transition-colors"
            >
              GATE
            </Link>
            <Link
              to="/test-series?exam=IIT_JAM"
              onMouseEnter={() => prefetchRouteChunk('/test-series')}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-violet-50 border border-slate-200 hover:border-violet-300 text-xs font-bold text-slate-800 transition-colors"
            >
              IIT JAM
            </Link>
            <Link
              to="/test-series?exam=JEE_MAINS"
              onMouseEnter={() => prefetchRouteChunk('/test-series')}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-cyan-50 border border-slate-200 hover:border-cyan-300 text-xs font-bold text-slate-800 transition-colors"
            >
              JEE Mains
            </Link>
            <Link
              to="/academics/test-series"
              onMouseEnter={() => prefetchRouteChunk('/academics/test-series')}
              className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs font-bold text-amber-900 transition-colors"
            >
              Board Tests
            </Link>
          </div>

          <div className="w-full max-w-full overflow-hidden mt-4">
            <StudentCarousel />
          </div>
        </div>
      </section>

      {/* 3 Core Vertical Sections */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-7">
        {/* All-Access Offer Banner (Synced with Ad Copy: ₹499, ₹1,499 Anchor, 80% OFF) */}
        <section className="rounded-2xl sm:rounded-3xl bg-gradient-to-r from-indigo-700 via-purple-700 to-rose-600 text-white p-4 sm:p-6 shadow-md border border-indigo-400/30">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-5">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] sm:text-[11px] font-black uppercase tracking-wider">
                  <Sparkles className="w-3 h-3" />
                  {allAccessPct}% OFF · All-Access Offer
                </span>
                <span className="text-[11px] font-bold text-indigo-100">
                  + FREE Daily Practice &amp; Games
                </span>
              </div>
              <h2 className="text-lg sm:text-2xl font-black tracking-tight">
                {allAccessLive.name.split('(')[0].trim()} at{' '}
                <span className="text-amber-300">₹{allAccessLive.price.toLocaleString('en-IN')}</span>{' '}
                {allAccessLive.originalPrice > allAccessLive.price && (
                  <span className="text-sm sm:text-base font-bold text-white/70 line-through">
                    ₹{allAccessLive.originalPrice.toLocaleString('en-IN')}
                  </span>
                )}
              </h2>
              <p className="text-xs text-indigo-100/95">
                Unlock GATE, JEE Main + Adv, IIT JAM &amp; Class 10/12 Boards for 1 Full Year.
              </p>
            </div>
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
              <Link
                to="/offer"
                onMouseEnter={() => prefetchRouteChunk('/offer')}
                onTouchStart={() => prefetchRouteChunk('/offer')}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 sm:px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-black shadow-sm transition whitespace-nowrap"
              >
                <span>Grab ₹{allAccessLive.price.toLocaleString('en-IN')} Offer</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/test-series"
                onMouseEnter={() => prefetchRouteChunk('/test-series')}
                className="inline-flex items-center justify-center gap-1 px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-bold transition whitespace-nowrap"
              >
                <span>Free Practice</span>
              </Link>
            </div>
          </div>
        </section>

        <AajKePyqReelsStrip />

        <GamesForExamSection />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5 items-stretch">
          {/* PILLAR 1: Competitive Exams / Test Series */}
          <section className="bg-white rounded-2xl border border-indigo-200/80 shadow-sm hover:shadow-lg transition-all flex flex-col overflow-hidden">
            <div className="p-4 sm:p-5 bg-gradient-to-br from-indigo-950 via-indigo-900 to-slate-900 text-white">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/25 border border-indigo-400/30 text-indigo-200 text-[11px] font-bold uppercase tracking-wider">
                  <GraduationCap className="w-3.5 h-3.5" />
                  Section 01
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-[10px] font-bold">
                  LIVE NOW
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight">Competitive Test Series</h2>
              <p className="mt-1.5 text-xs sm:text-sm text-indigo-100/90 leading-relaxed">
                GATE (DA, AE, CE), IIT JAM &amp; JEE Mains CBT mock tests, scientific calculator, and detailed analytics.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <Link
                  to="/test-series?exam=GATE"
                  onMouseEnter={() => prefetchRouteChunk('/test-series')}
                  className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold text-indigo-100 transition"
                >
                  GATE
                </Link>
                <Link
                  to="/test-series?exam=IIT_JAM"
                  onMouseEnter={() => prefetchRouteChunk('/test-series')}
                  className="px-2.5 py-1 rounded-lg bg-violet-500/30 hover:bg-violet-500/45 border border-violet-300/30 text-[11px] font-extrabold text-violet-100 transition"
                >
                  IIT JAM (₹{jamTestsLivePrice} / ₹{jamComboLivePrice})
                </Link>
                <Link
                  to="/test-series?exam=JEE_MAINS"
                  onMouseEnter={() => prefetchRouteChunk('/test-series')}
                  className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold text-cyan-100 transition"
                >
                  JEE Mains
                </Link>
              </div>
              <Link
                to="/test-series"
                onMouseEnter={() => prefetchRouteChunk('/test-series')}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-indigo-950 text-xs sm:text-sm font-extrabold hover:bg-indigo-50 transition-colors"
              >
                <span>Browse Test Series</span>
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
                        <div className="flex items-center gap-2">
                          <p className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-indigo-700 truncate">
                            {item.title}
                          </p>
                          {'badge' in item && item.badge && (
                            <span className="px-1.5 py-0.5 rounded-full bg-violet-600 text-white text-[9px] font-extrabold shrink-0">
                              {item.badge}
                            </span>
                          )}
                        </div>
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
          <section className="bg-white rounded-2xl border border-emerald-200/80 shadow-sm hover:shadow-lg transition-all flex flex-col overflow-hidden">
            <div className="p-4 sm:p-5 bg-gradient-to-br from-emerald-950 via-teal-900 to-slate-900 text-white">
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

            <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between space-y-2.5 bg-slate-50/50">
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                  Subsections &amp; Coding Hub
                </p>
                {skillSubsections.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    onMouseEnter={() => prefetchRouteChunk(item.to)}
                    className="flex items-center justify-between gap-2.5 p-2 sm:p-2.5 rounded-xl bg-white border border-slate-200/80 hover:border-emerald-300 hover:bg-emerald-50/40 transition-all group"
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

              <div className="p-2.5 sm:p-3 rounded-xl bg-emerald-50 border border-emerald-200/80 text-xs text-emerald-900 space-y-1">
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
          <section className="bg-white rounded-2xl border border-amber-200/80 shadow-sm hover:shadow-lg transition-all flex flex-col overflow-hidden">
            <div className="p-4 sm:p-5 bg-gradient-to-br from-amber-950 via-orange-950 to-slate-900 text-white">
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

            <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between space-y-2.5 bg-slate-50/50">
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                  Subsections &amp; Assessments
                </p>
                {academicSubsections.map((item) => (
                  <Link
                    key={item.to + item.title}
                    to={item.to}
                    onMouseEnter={() => prefetchRouteChunk(item.to)}
                    className="flex items-center justify-between gap-2.5 p-2 sm:p-2.5 rounded-xl bg-white border border-slate-200/80 hover:border-amber-300 hover:bg-amber-50/40 transition-all group"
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
    </div>
  );
}
