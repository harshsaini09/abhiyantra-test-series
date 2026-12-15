import { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Database,
  Wrench,
  Home,
  Award,
  LogOut,
  ChevronDown,
  Sparkles,
  ShieldCheck,
  Layers,
  Atom,
  GraduationCap,
  Check,
  BookOpen,
  Code2,
  School,
  FolderGit2,
  Terminal,
  Megaphone,
  Search,
  Calendar,
  Settings,
} from 'lucide-react';
import { GoogleLogin } from '@react-oauth/google';
import { useAuth } from '../context/AuthContext';
import { formatGatePaperLabel } from '../utils/gatePapers';
import { formatAcademicClassLabel } from '../utils/academicClasses';
import { formatPassScopeLabel } from '../utils/passAccess';
import { prefetchRouteChunk } from '../App';
import { resolvePortalFromRoute, type PortalMode } from '../utils/portalContext';
import MobileQuickFinder from './MobileQuickFinder';

interface NavbarProps {
  portalOverride?: PortalMode;
}

export default function Navbar({ portalOverride }: NavbarProps) {
  const location = useLocation();
  const routeState = (location.state as any) || {};
  const portal: PortalMode =
    portalOverride ||
    resolvePortalFromRoute(
      location.pathname,
      routeState.portalMode,
      routeState.testData?.examCategory || routeState.results?.examCategory
    );

  const navigate = useNavigate();
  const { user, login, logout, loading, targetExam, setTargetExam } = useAuth();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [examDropdownOpen, setExamDropdownOpen] = useState(false);
  const [trackDropdownOpen, setTrackDropdownOpen] = useState(false);
  const [quickFinderOpen, setQuickFinderOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const examDropdownRef = useRef<HTMLDivElement>(null);
  const trackDropdownRef = useRef<HTMLDivElement>(null);

  const isMasterAdmin =
    user?.role === 'ADMIN' ||
    ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user?.email?.toLowerCase() || '');
  const isTeacher = user?.role === 'TEACHER';
  const isTeacherOrAdmin = isMasterAdmin || isTeacher;
  const isProPassHolder = Boolean(user?.isSubscribed);
  const isPassUnlocked = isTeacherOrAdmin || isProPassHolder;

  // Competitive track state strictly excludes 'OTHER'
  const competitiveExam: 'GATE' | 'JEE_MAINS' | 'IIT_JAM' =
    targetExam === 'JEE_MAINS' ? 'JEE_MAINS' : targetExam === 'IIT_JAM' ? 'IIT_JAM' : 'GATE';

  useEffect(() => {
    document.body.classList.add('has-mobile-bottom-nav');
    return () => {
      document.body.classList.remove('has-mobile-bottom-nav');
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
      if (examDropdownRef.current && !examDropdownRef.current.contains(event.target as Node)) {
        setExamDropdownOpen(false);
      }
      if (trackDropdownRef.current && !trackDropdownRef.current.contains(event.target as Node)) {
        setTrackDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Build strictly segregated portal links
  const competitiveBaseLinks = [
    { to: '/', label: 'Home', shortLabel: 'Home', icon: <Home className="w-4 h-4" /> },
    { to: '/competitive', label: 'Overview', shortLabel: 'Hub', icon: <GraduationCap className="w-4 h-4" /> },
    { to: '/test-series', label: 'Test Series', shortLabel: 'Series', icon: <Layers className="w-4 h-4" /> },
    { to: '/announcements', label: 'Schedule', shortLabel: 'Schedule', icon: <Calendar className="w-4 h-4" /> },
    { to: '/my-personal-tests', label: 'My Tests', shortLabel: 'My Tests', icon: <BookOpen className="w-4 h-4" /> },
    ...(!isPassUnlocked
      ? [
          {
            to: '/pricing',
            label: competitiveExam === 'JEE_MAINS' ? 'JEE Pass' : competitiveExam === 'IIT_JAM' ? 'JAM Pass' : 'GATE Pass',
            shortLabel: 'Pass',
            icon: <Sparkles className="w-4 h-4 text-amber-500" />,
          },
        ]
      : []),
    { to: '/report-cards', label: 'Reports', shortLabel: 'Reports', icon: <Award className="w-4 h-4" /> },
  ];

  const facultyCompetitiveLinks = [
    { to: '/question-bank', label: 'Q-Bank', shortLabel: 'Q-Bank', icon: <Database className="w-4 h-4" /> },
    { to: '/custom-builder', label: 'Builder', shortLabel: 'Builder', icon: <Wrench className="w-4 h-4" /> },
  ];

  const customBuilderLink = {
    to: '/custom-builder',
    label: 'Builder',
    shortLabel: 'Builder',
    icon: <Wrench className="w-4 h-4" />,
  };

  const skillsLinks = [
    { to: '/', label: 'Home', shortLabel: 'Home', icon: <Home className="w-4 h-4" /> },
    { to: '/skills', label: 'Skill Courses', shortLabel: 'Courses', icon: <Code2 className="w-4 h-4" /> },
    { to: '/announcements', label: 'Schedule', shortLabel: 'Schedule', icon: <Calendar className="w-4 h-4" /> },
    { to: '/skills/dashboard', label: 'Coding Hub', shortLabel: 'Dashboard', icon: <FolderGit2 className="w-4 h-4" /> },
    { to: '/skills/playground', label: 'Python IDE', shortLabel: 'Python IDE', icon: <Terminal className="w-4 h-4" /> },
  ];

  const academicsLinks = [
    { to: '/', label: 'Home', shortLabel: 'Home', icon: <Home className="w-4 h-4" /> },
    { to: '/academics', label: 'Academics', shortLabel: 'Academics', icon: <School className="w-4 h-4" /> },
    { to: '/academics/test-series', label: 'Tests', shortLabel: 'Tests', icon: <Layers className="w-4 h-4" /> },
    { to: '/announcements', label: 'Schedule', shortLabel: 'Schedule', icon: <Calendar className="w-4 h-4" /> },
    { to: '/academics/my-tests', label: 'My Tests', shortLabel: 'My Tests', icon: <BookOpen className="w-4 h-4" /> },
    { to: '/academics/report-cards', label: 'Report Cards', shortLabel: 'Reports', icon: <Award className="w-4 h-4" /> },
  ];

  const competitiveNavLinks = isTeacherOrAdmin
    ? [
        competitiveBaseLinks[0],
        competitiveBaseLinks[1],
        competitiveBaseLinks[2],
        ...facultyCompetitiveLinks,
        ...competitiveBaseLinks.slice(3),
      ]
    : isProPassHolder
    ? [
        competitiveBaseLinks[0],
        competitiveBaseLinks[1],
        competitiveBaseLinks[2],
        customBuilderLink,
        ...competitiveBaseLinks.slice(3),
      ]
    : competitiveBaseLinks;

  const studentNeedsOnboarding = Boolean(
    user && !isTeacherOrAdmin && user.role === 'STUDENT' && !user.hasCompletedTrackOnboarding
  );
  const studentTrack = user && !isTeacherOrAdmin ? user.targetExam ?? null : null;
  const studentHasBoards = Boolean(user && !isTeacherOrAdmin && (user.academicClass || studentTrack === 'OTHER'));
  const studentHasComp = Boolean(studentTrack === 'GATE' || studentTrack === 'JEE_MAINS' || studentTrack === 'IIT_JAM');

  const links =
    portal === 'HUB'
      ? studentNeedsOnboarding
        ? []
        : studentHasBoards && studentHasComp
        ? [
            { to: '/', label: 'Home', shortLabel: 'Home', icon: <Home className="w-4 h-4" /> },
            { to: '/academics/test-series', label: 'Board Tests', shortLabel: 'Boards', icon: <School className="w-4 h-4" /> },
            { to: '/announcements', label: 'Schedule', shortLabel: 'Schedule', icon: <Calendar className="w-4 h-4" /> },
            { to: '/test-series', label: competitiveExam === 'JEE_MAINS' ? 'JEE Mocks' : competitiveExam === 'IIT_JAM' ? 'JAM Mocks' : 'GATE Mocks', shortLabel: competitiveExam === 'JEE_MAINS' ? 'JEE' : competitiveExam === 'IIT_JAM' ? 'JAM' : 'GATE', icon: <GraduationCap className="w-4 h-4" /> },
            { to: '/report-cards', label: 'Reports', shortLabel: 'Reports', icon: <Award className="w-4 h-4" /> },
          ]
        : studentTrack === 'OTHER' || studentHasBoards
        ? academicsLinks
        : studentTrack === 'SKILLS'
        ? skillsLinks
        : studentHasComp
        ? competitiveNavLinks
        : []
      : portal === 'SKILLS'
      ? skillsLinks
      : portal === 'ACADEMICS'
      ? academicsLinks
      : competitiveNavLinks;

  const isLinkActive = (to: string) => {
    if (to === '/skills' && location.pathname === '/skills') return true;
    if (to === '/skills/dashboard' && location.pathname.startsWith('/skills/dashboard')) return true;
    if (to === '/skills/playground' && location.pathname.startsWith('/skills/playground')) return true;
    if (to === '/academics' && location.pathname === '/academics') return true;
    if (to === '/academics/test-series' && location.pathname === '/academics/test-series') return true;
    if (to === '/academics/report-cards' && location.pathname === '/academics/report-cards') return true;
    if (to === '/academics/my-tests' && location.pathname === '/academics/my-tests') return true;
    if (location.pathname === to) return true;
    if (to === '/announcements' && (location.pathname === '/announcements' || location.pathname === '/academics/announcements')) return true;
    if (to === '/report-cards' && location.pathname === '/report' && portal === 'COMPETITIVE') return true;
    return false;
  };

  const subtitleLabel =
    portal === 'HUB'
      ? studentHasBoards && studentHasComp && user?.academicClass
        ? `${formatAcademicClassLabel(user.academicClass)} + ${competitiveExam === 'JEE_MAINS' ? 'JEE' : competitiveExam === 'IIT_JAM' ? 'JAM' : user.gateSubject ? `GATE ${user.gateSubject}` : 'GATE'}`
        : user?.academicClass && studentTrack === 'OTHER'
        ? formatAcademicClassLabel(user.academicClass)
        : 'Learning Hub'
      : portal === 'SKILLS'
      ? 'Skills Lab'
      : portal === 'ACADEMICS'
      ? user?.academicClass && !isTeacherOrAdmin
        ? formatAcademicClassLabel(user.academicClass)
        : 'School & College'
      : competitiveExam === 'JEE_MAINS'
      ? 'JEE Mains'
      : competitiveExam === 'IIT_JAM'
      ? 'IIT JAM'
      : user?.gateSubject
      ? `GATE ${user.gateSubject}`
      : 'GATE & JEE';

  const shortSubtitleLabel =
    portal === 'HUB'
      ? 'Hub'
      : portal === 'SKILLS'
      ? 'Skills'
      : portal === 'ACADEMICS'
      ? 'Boards'
      : competitiveExam === 'JEE_MAINS'
      ? 'JEE'
      : competitiveExam === 'IIT_JAM'
      ? 'JAM'
      : user?.gateSubject
      ? `GATE`
      : 'Exams';

  const canSwitchCompetitiveTrack =
    portal === 'COMPETITIVE' && (isTeacherOrAdmin || !user);

  const activePillClass =
    portal === 'SKILLS'
      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80 shadow-2xs'
      : portal === 'ACADEMICS'
      ? 'bg-amber-50 text-amber-800 border border-amber-200/80 shadow-2xs'
      : 'bg-indigo-50 text-indigo-700 border border-indigo-200/80 shadow-2xs';

  const subtitleBadgeClass =
    portal === 'SKILLS'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
      : portal === 'ACADEMICS'
      ? 'bg-amber-50 border-amber-200 text-amber-800'
      : portal === 'COMPETITIVE'
      ? 'bg-indigo-50 border-indigo-200 text-indigo-800'
      : 'bg-teal-50 border-teal-200 text-teal-800';

  const mobileBottomLinks =
    portal === 'HUB'
      ? studentNeedsOnboarding
        ? [{ to: '/', shortLabel: 'Home', icon: <Home className="w-4 h-4" /> }]
        : studentHasBoards && studentHasComp
        ? [
            { to: '/', shortLabel: 'Home', icon: <Home className="w-4 h-4" /> },
            { to: '/academics/test-series', shortLabel: 'Boards', icon: <School className="w-4 h-4" /> },
            { to: '/test-series', shortLabel: competitiveExam === 'JEE_MAINS' ? 'JEE' : competitiveExam === 'IIT_JAM' ? 'JAM' : 'GATE', icon: <GraduationCap className="w-4 h-4" /> },
            { to: '/announcements', shortLabel: 'Schedule', icon: <Calendar className="w-4 h-4" /> },
            { to: '/report-cards', shortLabel: 'Reports', icon: <Award className="w-4 h-4" /> },
          ]
        : studentTrack === 'OTHER' || studentHasBoards
        ? [
            { to: '/', shortLabel: 'Home', icon: <Home className="w-4 h-4" /> },
            { to: '/academics/test-series', shortLabel: 'Tests', icon: <Layers className="w-4 h-4" /> },
            { to: '/announcements', shortLabel: 'Schedule', icon: <Calendar className="w-4 h-4" /> },
            { to: '/academics/my-tests', shortLabel: 'My Tests', icon: <BookOpen className="w-4 h-4" /> },
            { to: '/academics/report-cards', shortLabel: 'Reports', icon: <Award className="w-4 h-4" /> },
          ]
        : studentTrack === 'SKILLS'
        ? [
            { to: '/', shortLabel: 'Home', icon: <Home className="w-4 h-4" /> },
            { to: '/skills', shortLabel: 'Courses', icon: <Code2 className="w-4 h-4" /> },
            { to: '/announcements', shortLabel: 'Schedule', icon: <Calendar className="w-4 h-4" /> },
            { to: '/skills/dashboard', shortLabel: 'Coding', icon: <FolderGit2 className="w-4 h-4" /> },
            { to: '/skills/playground', shortLabel: 'IDE', icon: <Terminal className="w-4 h-4" /> },
          ]
        : studentHasComp
        ? [
            { to: '/', shortLabel: 'Home', icon: <Home className="w-4 h-4" /> },
            { to: '/test-series', shortLabel: 'Series', icon: <Layers className="w-4 h-4" /> },
            { to: '/announcements', shortLabel: 'Schedule', icon: <Calendar className="w-4 h-4" /> },
            { to: '/my-personal-tests', shortLabel: 'My Tests', icon: <BookOpen className="w-4 h-4" /> },
            { to: '/report-cards', shortLabel: 'Reports', icon: <Award className="w-4 h-4" /> },
          ]
        : [
            { to: '/', shortLabel: 'Home', icon: <Home className="w-4 h-4" /> },
            { to: '/academics/test-series', shortLabel: 'Boards', icon: <Layers className="w-4 h-4" /> },
            { to: '/test-series', shortLabel: 'GATE/JEE', icon: <GraduationCap className="w-4 h-4" /> },
            { to: '/announcements', shortLabel: 'Schedule', icon: <Calendar className="w-4 h-4" /> },
            { to: '/skills', shortLabel: 'Skills', icon: <Code2 className="w-4 h-4" /> },
          ]
      : portal === 'ACADEMICS'
      ? [
          { to: '/', shortLabel: 'Home', icon: <Home className="w-4 h-4" /> },
          { to: '/academics/test-series', shortLabel: 'Tests', icon: <Layers className="w-4 h-4" /> },
          { to: '/announcements', shortLabel: 'Schedule', icon: <Calendar className="w-4 h-4" /> },
          { to: '/academics/my-tests', shortLabel: 'My Tests', icon: <BookOpen className="w-4 h-4" /> },
          { to: '/academics/report-cards', shortLabel: 'Reports', icon: <Award className="w-4 h-4" /> },
        ]
      : portal === 'SKILLS'
      ? [
          { to: '/', shortLabel: 'Home', icon: <Home className="w-4 h-4" /> },
          { to: '/skills', shortLabel: 'Courses', icon: <Code2 className="w-4 h-4" /> },
          { to: '/announcements', shortLabel: 'Schedule', icon: <Calendar className="w-4 h-4" /> },
          { to: '/skills/dashboard', shortLabel: 'Coding', icon: <FolderGit2 className="w-4 h-4" /> },
          { to: '/skills/playground', shortLabel: 'IDE', icon: <Terminal className="w-4 h-4" /> },
        ]
      : [
          { to: '/', shortLabel: 'Home', icon: <Home className="w-4 h-4" /> },
          { to: '/test-series', shortLabel: 'Series', icon: <Layers className="w-4 h-4" /> },
          { to: '/announcements', shortLabel: 'Schedule', icon: <Calendar className="w-4 h-4" /> },
          { to: '/my-personal-tests', shortLabel: 'My Tests', icon: <BookOpen className="w-4 h-4" /> },
          { to: '/report-cards', shortLabel: 'Reports', icon: <Award className="w-4 h-4" /> },
        ];

  return (
    <>
    <nav
      className="bg-white/95 backdrop-blur-sm border-b border-slate-200 sticky top-0 z-50 shadow-xs w-full max-w-full overflow-visible min-w-0"
      style={{ zIndex: 50, overflow: 'visible' }}
    >
      <div className="max-w-[1440px] mx-auto px-2.5 sm:px-5 lg:px-8 w-full max-w-full min-w-0 overflow-visible">
        <div className="flex items-center justify-between h-14 sm:h-[64px] gap-1.5 sm:gap-4 w-full max-w-full min-w-0">
          {/* Logo & 1-Tap Track Switcher Pill */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink-0">
            <Link
              to="/"
              className="flex items-center gap-2 text-slate-900 hover:text-teal-700 transition-colors group shrink-0"
            >
              <img
                src="/logo.avif"
                alt="Abhiyantra Logo"
                decoding="async"
                className="h-6 sm:h-9 w-auto object-contain group-hover:scale-105 transition-transform shrink-0"
              />
            </Link>

            <div className="relative z-50" ref={trackDropdownRef}>
              <button
                type="button"
                onClick={() => setTrackDropdownOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-full border text-[11px] font-bold tracking-tight whitespace-nowrap cursor-pointer transition ${subtitleBadgeClass}`}
                title="Switch portal track in 1 tap"
              >
                <span className="sm:hidden">{shortSubtitleLabel}</span>
                <span className="hidden sm:inline truncate max-w-[140px]">{subtitleLabel}</span>
                <ChevronDown className="w-3 h-3 opacity-70 shrink-0" />
              </button>

              {trackDropdownOpen && (
                <div className="absolute left-0 mt-2 w-56 bg-white rounded-2xl shadow-2xl border border-slate-200 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-100">
                  <div className="px-3 py-1 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                    1-Tap Portal Switcher
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTrackDropdownOpen(false);
                      navigate('/academics/test-series');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-amber-50 hover:text-amber-800 cursor-pointer"
                  >
                    <School className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>School &amp; College Tests</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTrackDropdownOpen(false);
                      navigate('/test-series');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
                  >
                    <GraduationCap className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>GATE / JEE Mock Series</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTrackDropdownOpen(false);
                      navigate('/skills');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-emerald-50 hover:text-emerald-700 cursor-pointer"
                  >
                    <Code2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Skill Courses &amp; Python IDE</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTrackDropdownOpen(false);
                      navigate('/announcements');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-amber-50 hover:text-amber-800 border-t border-slate-100 mt-1 pt-2 cursor-pointer"
                  >
                    <Megaphone className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Upcoming Test Schedule</span>
                  </button>
                  {canSwitchCompetitiveTrack && (
                    <div className="sm:hidden border-t border-slate-100 mt-1 pt-1.5 px-3 pb-1">
                      <div className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider mb-1">
                        Exam Preview Track
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setTargetExam('GATE');
                            setTrackDropdownOpen(false);
                          }}
                          className={`py-1.5 px-2 rounded-lg text-[11px] font-bold cursor-pointer ${
                            competitiveExam === 'GATE'
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          GATE
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTargetExam('JEE_MAINS');
                            setTrackDropdownOpen(false);
                          }}
                          className={`py-1.5 px-2 rounded-lg text-[11px] font-bold cursor-pointer ${
                            competitiveExam === 'JEE_MAINS'
                              ? 'bg-cyan-600 text-white'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          JEE Mains
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Center Navigation Links (Desktop >= 1024px) */}
          {links.length > 0 && (
            <div className="hidden lg:flex flex-1 items-center justify-center gap-1 xl:gap-1.5 min-w-0 px-2">
              {links.map((link) => {
                const isActive = isLinkActive(link.to);
                return (
                  <Link
                    key={link.to}
                    to={link.to}
                    onMouseEnter={() => prefetchRouteChunk(link.to)}
                    onFocus={() => prefetchRouteChunk(link.to)}
                    className={`inline-flex items-center gap-1.5 px-2.5 xl:px-3.5 py-2 rounded-xl text-[13px] xl:text-sm font-semibold transition-all whitespace-nowrap shrink-0 border ${
                      isActive
                        ? activePillClass
                        : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                    }`}
                  >
                    {link.icon}
                    <span className={links.length > 6 ? 'xl:hidden' : 'hidden'}>
                      {link.shortLabel}
                    </span>
                    <span className={links.length > 6 ? 'hidden xl:inline' : 'inline'}>
                      {link.label}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}

          {/* Right: Quick Finder + Auth State */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setQuickFinderOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 w-9 h-9 sm:w-auto sm:h-9 sm:px-3 rounded-full bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200/80 text-xs font-bold transition cursor-pointer shrink-0"
              title="Quick Jump to Any Test or Course"
              aria-label="Quick Finder Search"
            >
              <Search className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline whitespace-nowrap">Quick Jump</span>
            </button>

            {loading ? (
              <div className="w-8 h-8 rounded-full bg-slate-100 animate-pulse" />
            ) : user ? (
              <div className="relative z-50" ref={dropdownRef} style={{ zIndex: 50 }}>
                <button
                  type="button"
                  onClick={() => setDropdownOpen(!dropdownOpen)}
                  className="flex items-center gap-1.5 sm:gap-2 p-1 sm:p-1.5 sm:pl-2 sm:pr-3 rounded-full border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition-all focus:outline-hidden focus:ring-2 focus:ring-indigo-500 cursor-pointer shadow-2xs"
                >
                  {user.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.name}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full object-cover border border-slate-200"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs font-bold">
                      {user.name.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="text-left hidden sm:block max-w-[110px] lg:max-w-[140px]">
                    <div className="flex items-center gap-1">
                      <p className="text-xs font-bold text-slate-800 truncate">{user.name}</p>
                      {isMasterAdmin ? (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-purple-600 text-white shrink-0">
                          ADMIN
                        </span>
                      ) : isTeacher ? (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-blue-600 text-white shrink-0">
                          TEACHER
                        </span>
                      ) : user.isSubscribed ? (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-gradient-to-r from-amber-500 to-orange-500 text-white shrink-0">
                          PRO
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-slate-100 text-slate-600 shrink-0">
                          STUDENT
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-500 truncate">{user.email}</p>
                  </div>

                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>

                {dropdownOpen && (
                  <div
                    className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-4.5rem)] overflow-y-auto bg-white rounded-2xl shadow-2xl border border-slate-200 py-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150"
                    style={{ zIndex: 60 }}
                  >
                    <div className="px-4 py-2 border-b border-slate-100">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-slate-900">{user.name}</p>
                        {isMasterAdmin ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-black bg-purple-100 text-purple-800 border border-purple-200">
                            PLATFORM ADMIN
                          </span>
                        ) : isTeacher ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                            FACULTY / TEACHER
                          </span>
                        ) : user.isSubscribed ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            {formatPassScopeLabel(user).toUpperCase()}
                          </span>
                        ) : portal === 'COMPETITIVE' ? (
                          <Link
                            to="/pricing"
                            onClick={() => setDropdownOpen(false)}
                            className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800"
                          >
                            Upgrade &rarr;
                          </Link>
                        ) : null}
                      </div>
                      <p className="text-xs text-slate-500 truncate">{user.email}</p>
                      <div className="mt-1 flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                        <span className="text-[10px] font-semibold text-emerald-700">
                          {isMasterAdmin
                            ? 'Master Administrator'
                            : isTeacher
                            ? 'Faculty / Teacher Access'
                            : user.isSubscribed
                            ? `Active (${formatPassScopeLabel(user)})`
                            : 'Registered Student'}
                        </span>
                      </div>
                    </div>

                    {/* Competitive Target Exam Switcher ONLY inside Competitive Portal */}
                    {portal === 'COMPETITIVE' && (
                      <div className="px-3 py-2.5 border-b border-slate-100 bg-slate-50/70">
                        <div className="flex items-center justify-between mb-1.5 px-0.5">
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                            {isTeacherOrAdmin ? 'Target Examination' : 'Enrolled Track'}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full border ${
                              competitiveExam === 'JEE_MAINS'
                                ? 'bg-cyan-100/70 border-cyan-200 text-cyan-800'
                                : 'bg-indigo-100/70 border-indigo-200 text-indigo-800'
                            }`}
                          >
                            {competitiveExam === 'JEE_MAINS'
                              ? isTeacherOrAdmin
                                ? 'JEE Mains Active'
                                : 'JEE Mains (Locked)'
                              : isTeacherOrAdmin
                              ? 'GATE Active'
                              : user?.gateSubject
                              ? `GATE ${user.gateSubject} (Locked)`
                              : 'GATE (Locked)'}
                          </span>
                        </div>
                        {isTeacherOrAdmin ? (
                          <div className="grid grid-cols-2 gap-1.5 p-1 bg-white border border-slate-200 rounded-xl shadow-2xs">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setTargetExam('GATE');
                              }}
                              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                                competitiveExam === 'GATE'
                                  ? 'bg-indigo-600 text-white shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                              }`}
                            >
                              <GraduationCap className="w-3.5 h-3.5" />
                              <span>GATE</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setTargetExam('JEE_MAINS');
                              }}
                              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                                competitiveExam === 'JEE_MAINS'
                                  ? 'bg-cyan-600 text-white shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                              }`}
                            >
                              <Atom className="w-3.5 h-3.5" />
                              <span>JEE Mains</span>
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 p-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700">
                            {user?.targetExam === 'JEE_MAINS' ? (
                              <>
                                <Atom className="w-4 h-4 text-cyan-600 shrink-0" />
                                <span>JEE Mains Examination</span>
                              </>
                            ) : user?.targetExam === 'OTHER' ? (
                              <>
                                <School className="w-4 h-4 text-amber-600 shrink-0" />
                                <span>School &amp; College Track</span>
                              </>
                            ) : (
                              <>
                                <GraduationCap className="w-4 h-4 text-indigo-600 shrink-0" />
                                <span>
                                  {user?.gateSubject
                                    ? formatGatePaperLabel(user.gateSubject)
                                    : 'GATE Examination'}
                                </span>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="py-1">
                      {isMasterAdmin && (
                        <Link
                          to="/admin/payments"
                          onClick={() => setDropdownOpen(false)}
                          className="flex items-center gap-2.5 px-4 py-2 text-xs font-bold text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100 transition-colors"
                        >
                          <ShieldCheck className="w-4 h-4 text-indigo-600" />
                          Admin Console (Payments &amp; Users)
                        </Link>
                      )}

                      {isTeacherOrAdmin && (
                        <Link
                          to="/announcements"
                          onClick={() => setDropdownOpen(false)}
                          className="flex items-center gap-2.5 px-4 py-2 text-xs font-bold text-amber-800 bg-amber-50/70 hover:bg-amber-100 transition-colors"
                        >
                          <Megaphone className="w-4 h-4 text-amber-600" />
                          Manage Announcement Schedule
                        </Link>
                      )}
                      {!isTeacherOrAdmin && (
                        <Link
                          to="/announcements"
                          onClick={() => setDropdownOpen(false)}
                          className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-amber-50 hover:text-amber-800 transition-colors"
                        >
                          <Megaphone className="w-4 h-4 text-amber-600" />
                          Test Schedule &amp; Announcements
                        </Link>
                      )}

                      {portal === 'COMPETITIVE' && (
                        <>
                          <Link
                            to="/test-series"
                            onClick={() => setDropdownOpen(false)}
                            className="flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition-colors"
                          >
                            <Layers className="w-4 h-4 text-indigo-600" />
                            {competitiveExam === 'JEE_MAINS'
                              ? 'JEE Mains Test Series'
                              : competitiveExam === 'IIT_JAM'
                              ? 'IIT JAM Test Series'
                              : 'GATE Test Series'}
                          </Link>
                          {!isPassUnlocked && (
                            <Link
                              to="/pricing"
                              onClick={() => setDropdownOpen(false)}
                              className="flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition-colors"
                            >
                              <Sparkles className="w-4 h-4 text-amber-500" />
                              {competitiveExam === 'JEE_MAINS' ? 'JEE Mains Passes' : competitiveExam === 'IIT_JAM' ? 'IIT JAM Passes' : 'GATE Test Series Passes'}
                            </Link>
                          )}
                          <Link
                            to="/report-cards"
                            onClick={() => setDropdownOpen(false)}
                            className="flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition-colors"
                          >
                            <Award className="w-4 h-4 text-indigo-600" />
                            My Saved Report Cards
                          </Link>
                          <Link
                            to="/my-personal-tests"
                            onClick={() => setDropdownOpen(false)}
                            className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 transition-colors"
                          >
                            <Layers className="w-4 h-4 text-indigo-600" />
                            My Personal Tests
                          </Link>
                          {(isTeacherOrAdmin || isProPassHolder) && (
                            <Link
                              to="/custom-builder"
                              onClick={() => setDropdownOpen(false)}
                              className="flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition-colors"
                            >
                              <Wrench className="w-4 h-4 text-slate-500" />
                              Custom Test Builder
                            </Link>
                          )}
                        </>
                      )}

                      {portal === 'SKILLS' && (
                        <>
                          <Link
                            to="/skills/dashboard"
                            onClick={() => setDropdownOpen(false)}
                            className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 transition-colors"
                          >
                            <FolderGit2 className="w-4 h-4 text-emerald-600" />
                            My Coding Dashboard
                          </Link>
                          <Link
                            to="/skills"
                            onClick={() => setDropdownOpen(false)}
                            className="flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 transition-colors"
                          >
                            <Code2 className="w-4 h-4 text-emerald-600" />
                            Browse Skill Courses
                          </Link>
                          <Link
                            to="/skills/playground"
                            onClick={() => setDropdownOpen(false)}
                            className="flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 transition-colors"
                          >
                            <Terminal className="w-4 h-4 text-emerald-600" />
                            Python Playground
                          </Link>
                        </>
                      )}

                      {portal === 'ACADEMICS' && (
                        <>
                          <Link
                            to="/academics"
                            onClick={() => setDropdownOpen(false)}
                            className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-50 transition-colors"
                          >
                            <School className="w-4 h-4 text-amber-600" />
                            School &amp; College Hub
                          </Link>
                          <Link
                            to="/academics/test-series"
                            onClick={() => setDropdownOpen(false)}
                            className="flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-amber-50 hover:text-amber-700 transition-colors"
                          >
                            <Layers className="w-4 h-4 text-amber-600" />
                            Board &amp; B.Tech Test Series
                          </Link>
                          <Link
                            to="/academics/report-cards"
                            onClick={() => setDropdownOpen(false)}
                            className="flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-amber-50 hover:text-amber-700 transition-colors"
                          >
                            <Award className="w-4 h-4 text-amber-600" />
                            Academic Report Cards
                          </Link>
                          <Link
                            to="/academics/my-tests"
                            onClick={() => setDropdownOpen(false)}
                            className="flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-amber-50 hover:text-amber-700 transition-colors"
                          >
                            <BookOpen className="w-4 h-4 text-amber-600" />
                            My Academic Tests
                          </Link>
                        </>
                      )}

                      {portal !== 'HUB' && (
                        <Link
                          to="/"
                          onClick={() => setDropdownOpen(false)}
                          className="flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors border-t border-slate-100 mt-1 pt-2"
                        >
                          <Home className="w-4 h-4 text-slate-500" />
                          Main Learning Hub
                        </Link>
                      )}
                    </div>

                    <div className="border-t border-slate-100 pt-1 mt-1 space-y-0.5">
                      <Link
                        to="/settings"
                        onMouseEnter={() => prefetchRouteChunk('/settings')}
                        onFocus={() => prefetchRouteChunk('/settings')}
                        onClick={() => setDropdownOpen(false)}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                      >
                        <Settings className="w-4 h-4 text-indigo-600" />
                        Profile &amp; Study Settings
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setDropdownOpen(false);
                          logout();
                        }}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <LogOut className="w-4 h-4" />
                        Sign Out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Signed Out: Show Exam Target Switcher ONLY in Competitive Portal (sm+ inline, mobile inside portal pill) */
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {canSwitchCompetitiveTrack && (
                  <div className="hidden sm:block relative shrink-0 z-50" ref={examDropdownRef} style={{ zIndex: 50 }}>
                    <button
                      type="button"
                      onClick={() => setExamDropdownOpen(!examDropdownOpen)}
                      className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-full border text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                        competitiveExam === 'JEE_MAINS'
                          ? 'bg-cyan-50 border-cyan-200 text-cyan-800 hover:bg-cyan-100/80'
                          : 'bg-indigo-50 border-indigo-200 text-indigo-800 hover:bg-indigo-100/80'
                      }`}
                      title="Switch Competitive Exam"
                    >
                      {competitiveExam === 'JEE_MAINS' ? (
                        <>
                          <Atom className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                          <span>JEE</span>
                        </>
                      ) : (
                        <>
                          <GraduationCap className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <span>GATE</span>
                        </>
                      )}
                      <ChevronDown className="w-3 h-3 text-slate-400" />
                    </button>

                    {examDropdownOpen && (
                      <div
                        className="absolute right-0 mt-2 w-48 bg-white rounded-2xl shadow-xl border border-slate-200 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-100"
                        style={{ zIndex: 60 }}
                      >
                        <div className="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          Competitive Exam
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setTargetExam('GATE');
                            setExamDropdownOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold hover:bg-slate-50 transition cursor-pointer ${
                            competitiveExam === 'GATE' ? 'text-indigo-600 bg-indigo-50/50 font-bold' : 'text-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <GraduationCap className="w-4 h-4 text-indigo-600" />
                            <span>GATE Exam</span>
                          </div>
                          {competitiveExam === 'GATE' && <Check className="w-3.5 h-3.5 text-indigo-600" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTargetExam('JEE_MAINS');
                            setExamDropdownOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold hover:bg-slate-50 transition cursor-pointer ${
                            competitiveExam === 'JEE_MAINS' ? 'text-cyan-600 bg-cyan-50/50 font-bold' : 'text-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <Atom className="w-4 h-4 text-cyan-600" />
                            <span>JEE Mains</span>
                          </div>
                          {competitiveExam === 'JEE_MAINS' && <Check className="w-3.5 h-3.5 text-cyan-600" />}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center scale-90 sm:scale-100 origin-right shrink-0 max-w-[170px] sm:max-w-none overflow-hidden">
                  <GoogleLogin
                    onSuccess={(credentialResponse) => {
                      if (credentialResponse.credential) {
                        login(credentialResponse.credential);
                      }
                    }}
                    onError={() => {
                      console.error('Google Sign In failed');
                    }}
                    shape="pill"
                    size="medium"
                    text="signin"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </nav>

    {/* Fixed Mobile & Tablet Bottom App Bar (Thumb Zone < 1024px) */}
    <div
      className="fixed bottom-0 inset-x-0 z-40 lg:hidden bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_20px_rgba(15,23,42,0.08)]"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <nav aria-label="Mobile Primary Navigation" className="flex items-center justify-between px-1 py-1.5 w-full max-w-full">
        {mobileBottomLinks.map((link) => {
          const isActive = isLinkActive(link.to);
          return (
            <Link
              key={link.to + link.shortLabel}
              to={link.to}
              onTouchStart={() => prefetchRouteChunk(link.to)}
              className={`flex-1 min-w-0 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold py-1 px-1 rounded-xl transition-colors ${
                isActive ? activePillClass : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {link.icon}
              <span className="truncate max-w-full text-center leading-tight">{link.shortLabel}</span>
            </Link>
          );
        })}
      </nav>
    </div>

    <MobileQuickFinder
      isOpen={quickFinderOpen}
      onClose={() => setQuickFinderOpen(false)}
      portal={portal}
      isTeacherOrAdmin={isTeacherOrAdmin}
    />
    </>
  );
}
