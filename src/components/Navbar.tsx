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
  Video,
  Eye,
  EyeOff,
  ShoppingBag,
  Flame,
  Gamepad2,
  LayoutGrid,
  X,
  Film,
} from 'lucide-react';
import { GoogleLogin } from '@react-oauth/google';
import { useAuth } from '../context/AuthContext';
import { formatGatePaperLabel } from '../utils/gatePapers';
import { formatPassScopeLabel, hasExamPassAccess, hasJamLecturesAccess } from '../utils/passAccess';
import { prefetchRouteChunk } from '../App';
import { resolvePortalFromRoute, type PortalMode } from '../utils/portalContext';
import MobileQuickFinder from './MobileQuickFinder';
import BadgeUnlockCelebrationModal from './BadgeUnlockCelebrationModal';
import { acknowledgeBadgesApi, fetchGamificationSummaryApi } from '../utils/api';
import { useLivePlanCatalog } from '../utils/useLivePlans';
import type { BadgeStatus } from '../types';

type NavLinkItem = {
  to: string;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
  external?: boolean;
};

interface NavbarProps {
  portalOverride?: PortalMode;
}

export default function Navbar({ portalOverride }: NavbarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const routeState = (location.state as any) || {};
  const portal: PortalMode =
    portalOverride ||
    resolvePortalFromRoute(
      location.pathname,
      routeState.portalMode,
      routeState.testData?.examCategory || routeState.results?.examCategory
    );

  const {
    user,
    login,
    logout,
    loading,
    targetExam,
    setTargetExam,
    isRealAdmin,
    isStudentPreview,
    studentPreview,
    toggleStudentPreview,
    updateStudentPreview,
  } = useAuth();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [examDropdownOpen, setExamDropdownOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [quickFinderOpen, setQuickFinderOpen] = useState(false);
  const [celebratingBadges, setCelebratingBadges] = useState<BadgeStatus[]>([]);
  const badgeCheckUserRef = useRef<string | null>(null);
  const [maxNavLinks, setMaxNavLinks] = useState<number>(8);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const examDropdownRef = useRef<HTMLDivElement>(null);
  const moreDropdownRef = useRef<HTMLDivElement>(null);
  const navContainerRef = useRef<HTMLDivElement>(null);

  const isMasterAdmin =
    user?.role === 'ADMIN' ||
    ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user?.email?.toLowerCase() || '');
  const isTeacher = user?.role === 'TEACHER';
  const isTeacherOrAdmin = isMasterAdmin || isTeacher;
  // Competitive track state strictly excludes 'OTHER'
  const competitiveExam: 'GATE' | 'JEE_MAINS' | 'IIT_JAM' =
    targetExam === 'JEE_MAINS' ? 'JEE_MAINS' : targetExam === 'IIT_JAM' ? 'IIT_JAM' : 'GATE';
  const hasCompetitiveExamTrack =
    user?.targetExam === 'GATE' || user?.targetExam === 'JEE_MAINS' || user?.targetExam === 'IIT_JAM';
  const isProPassHolder = hasCompetitiveExamTrack
    ? Boolean(user && hasExamPassAccess(user, competitiveExam))
    : Boolean(user?.isSubscribed);
  const isPassUnlocked = isTeacherOrAdmin || isProPassHolder;
  const hasJamCombo = Boolean(user && hasJamLecturesAccess(user));
  const { planMap } = useLivePlanCatalog();
  const jamTestsLivePrice = planMap['jam-complete-pass']?.price ?? 99;
  const jamComboLivePrice = planMap['jam-lectures-combo-pass']?.price ?? 299;

  useEffect(() => {
    document.body.classList.add('has-mobile-bottom-nav');
    return () => {
      document.body.classList.remove('has-mobile-bottom-nav');
    };
  }, []);

  useEffect(() => {
    if (!user || user.role !== 'STUDENT' || isStudentPreview) return;
    if (location.pathname.startsWith('/report')) return;
    if (badgeCheckUserRef.current === user.id) return;
    badgeCheckUserRef.current = user.id;
    let cancelled = false;
    fetchGamificationSummaryApi()
      .then((summary) => {
        if (!cancelled && summary?.uncelebratedBadges && summary.uncelebratedBadges.length > 0) {
          setCelebratingBadges(summary.uncelebratedBadges);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user, isStudentPreview, location.pathname]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
      if (examDropdownRef.current && !examDropdownRef.current.contains(event.target as Node)) {
        setExamDropdownOpen(false);
      }
      if (moreDropdownRef.current && !moreDropdownRef.current.contains(event.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const el = navContainerRef.current;
    if (!el) return;
    const updateCapacity = () => {
      const w = el.clientWidth;
      if (w <= 0) return;
      // Reserve ~104px for "More" button (always present via Settings/extras); keep iPad (< 1280px) to max 4 front links + More
      const isXl = window.innerWidth >= 1280;
      const slotPx = isXl ? 126 : 118;
      const capacityWithMore = Math.max(2, Math.floor((w - 104) / slotPx));
      setMaxNavLinks(isXl ? capacityWithMore : Math.min(4, capacityWithMore));
    };
    updateCapacity();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateCapacity);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateCapacity);
    return () => window.removeEventListener('resize', updateCapacity);
  }, [user?.id, user?.role, user?.targetExam, user?.academicClass, user?.hasCompletedTrackOnboarding, loading]);

  // Build strictly segregated portal links
  const passLink = {
    to: '/pricing',
    label: competitiveExam === 'JEE_MAINS' ? 'JEE Pass' : competitiveExam === 'IIT_JAM' ? 'JAM Pass' : 'GATE Pass',
    shortLabel: 'Pass',
    icon: <Sparkles className="w-4 h-4 text-amber-500" />,
  };

  const customBuilderLink = {
    to: '/custom-builder',
    label: 'Builder',
    shortLabel: 'Builder',
    icon: <Wrench className="w-4 h-4 text-violet-600" />,
  };

  const guestCompetitiveLinks = [
    { to: '/test-series', label: 'Test Series', shortLabel: 'Series', icon: <Layers className="w-4 h-4 text-indigo-600" /> },
    { to: '/bloomscroll', label: 'Bloomscroll', shortLabel: 'Bloomscroll', icon: <Flame className="w-4 h-4 text-rose-500" /> },
    { to: '/reels', label: 'PYQ Reels', shortLabel: 'Reels', icon: <Film className="w-4 h-4 text-rose-600" /> },
    { to: '/store', label: 'Store', shortLabel: 'Store', icon: <ShoppingBag className="w-4 h-4 text-emerald-600" /> },
    passLink,
    { to: '/announcements', label: 'Schedule', shortLabel: 'Schedule', icon: <Calendar className="w-4 h-4 text-sky-600" /> },
    ...(competitiveExam === 'IIT_JAM'
      ? [{ to: '/jam/lectures', label: 'Lectures', shortLabel: 'Lectures', icon: <Video className="w-4 h-4 text-violet-600" /> }]
      : []),
    { to: '/report-cards', label: 'Reports', shortLabel: 'Reports', icon: <Award className="w-4 h-4 text-amber-500" /> },
  ];

  const competitiveStudentLinks =
    competitiveExam === 'IIT_JAM'
      ? [
          { to: '/jam/lectures', label: 'Lectures', shortLabel: 'Lectures', icon: <Video className="w-4 h-4 text-violet-600" /> },
          { to: '/test-series', label: 'Test Series', shortLabel: 'Series', icon: <Layers className="w-4 h-4 text-indigo-600" /> },
          { to: '/announcements', label: 'Schedule', shortLabel: 'Schedule', icon: <Calendar className="w-4 h-4 text-sky-600" /> },
          { to: '/report-cards', label: 'Reports', shortLabel: 'Reports', icon: <Award className="w-4 h-4 text-amber-500" /> },
          { to: '/bloomscroll', label: 'Bloomscroll', shortLabel: 'Bloomscroll', icon: <Flame className="w-4 h-4 text-rose-500" /> },
          { to: '/reels', label: 'PYQ Reels', shortLabel: 'Reels', icon: <Film className="w-4 h-4 text-rose-600" /> },
          ...(isProPassHolder
            ? [
                customBuilderLink,
                ...(!hasJamCombo
                  ? [{ to: '/store', label: 'Store', shortLabel: 'Store', icon: <ShoppingBag className="w-4 h-4 text-emerald-600" /> }]
                  : []),
              ]
            : [
                { to: '/store', label: 'Store', shortLabel: 'Store', icon: <ShoppingBag className="w-4 h-4 text-emerald-600" /> },
                ...(!isPassUnlocked ? [passLink] : []),
              ]),
        ]
      : [
          { to: '/test-series', label: 'Test Series', shortLabel: 'Series', icon: <Layers className="w-4 h-4 text-indigo-600" /> },
          { to: '/bloomscroll', label: 'Bloomscroll', shortLabel: 'Bloomscroll', icon: <Flame className="w-4 h-4 text-rose-500" /> },
          { to: '/reels', label: 'PYQ Reels', shortLabel: 'Reels', icon: <Film className="w-4 h-4 text-rose-600" /> },
          { to: '/announcements', label: 'Schedule', shortLabel: 'Schedule', icon: <Calendar className="w-4 h-4 text-sky-600" /> },
          { to: '/report-cards', label: 'Reports', shortLabel: 'Reports', icon: <Award className="w-4 h-4 text-amber-500" /> },
          ...(isProPassHolder
            ? [
                customBuilderLink,
                ...(competitiveExam === 'GATE' && !user?.rankPushAccess
                  ? [{ to: '/store', label: 'Store', shortLabel: 'Store', icon: <ShoppingBag className="w-4 h-4 text-emerald-600" /> }]
                  : []),
              ]
            : [
                { to: '/store', label: 'Store', shortLabel: 'Store', icon: <ShoppingBag className="w-4 h-4 text-emerald-600" /> },
                ...(!isPassUnlocked ? [passLink] : []),
              ]),
        ];

  const skillsLinks: NavLinkItem[] = [
    { to: '/skills', label: 'Skill Courses', shortLabel: 'Courses', icon: <Code2 className="w-4 h-4 text-emerald-600" /> },
    { to: '/skills/dashboard', label: 'Coding Hub', shortLabel: 'Coding', icon: <FolderGit2 className="w-4 h-4 text-teal-600" /> },
    { to: '/skills/playground', label: 'Python IDE', shortLabel: 'IDE', icon: <Terminal className="w-4 h-4 text-violet-600" /> },
    { to: '/announcements', label: 'Schedule', shortLabel: 'Schedule', icon: <Calendar className="w-4 h-4 text-sky-600" /> },
  ];

  const academicsLinks: NavLinkItem[] = [
    { to: '/academics/test-series', label: 'Tests', shortLabel: 'Tests', icon: <Layers className="w-4 h-4 text-indigo-600" /> },
    { to: '/announcements', label: 'Schedule', shortLabel: 'Schedule', icon: <Calendar className="w-4 h-4 text-sky-600" /> },
    { to: '/academics/report-cards', label: 'Reports', shortLabel: 'Reports', icon: <Award className="w-4 h-4 text-amber-500" /> },
    { to: '/reels', label: 'PYQ Reels', shortLabel: 'Reels', icon: <Film className="w-4 h-4 text-rose-600" /> },
    { to: '/challenge', label: '60s Game', shortLabel: '60s Game', icon: <Gamepad2 className="w-4 h-4 text-violet-600" />, external: true },
  ];

  const teacherAdminLinks: NavLinkItem[] = [
    { to: '/test-series', label: 'Test Series', shortLabel: 'Series', icon: <Layers className="w-4 h-4 text-indigo-600" /> },
    { to: '/academics/test-series', label: 'Board Tests', shortLabel: 'Boards', icon: <School className="w-4 h-4 text-amber-600" /> },
    { to: '/announcements', label: 'Schedule', shortLabel: 'Schedule', icon: <Calendar className="w-4 h-4 text-sky-600" /> },
    { to: '/report-cards', label: 'Reports', shortLabel: 'Reports', icon: <Award className="w-4 h-4 text-amber-500" /> },
    { to: '/question-bank', label: 'Question Bank', shortLabel: 'Q-Bank', icon: <Database className="w-4 h-4 text-emerald-600" /> },
    { to: '/my-personal-tests', label: 'My Tests', shortLabel: 'My Tests', icon: <BookOpen className="w-4 h-4 text-teal-600" /> },
    { to: '/custom-builder', label: 'Builder', shortLabel: 'Builder', icon: <Wrench className="w-4 h-4 text-violet-600" /> },
    ...(competitiveExam === 'IIT_JAM'
      ? [{ to: '/jam/lectures', label: 'Lectures', shortLabel: 'Lectures', icon: <Video className="w-4 h-4 text-violet-600" /> }]
      : []),
    { to: '/bloomscroll', label: 'Bloomscroll', shortLabel: 'Bloomscroll', icon: <Flame className="w-4 h-4 text-rose-500" /> },
    { to: '/reels', label: 'PYQ Reels', shortLabel: 'Reels', icon: <Film className="w-4 h-4 text-rose-600" /> },
    { to: '/store', label: 'Store', shortLabel: 'Store', icon: <ShoppingBag className="w-4 h-4 text-emerald-600" /> },
    ...(isMasterAdmin
      ? [{ to: '/admin/payments', label: 'Payments & Users', shortLabel: 'Payments', icon: <ShieldCheck className="w-4 h-4 text-sky-600" /> }]
      : []),
  ];

  const studentNeedsOnboarding = Boolean(
    user && !isTeacherOrAdmin && user.role === 'STUDENT' && !user.hasCompletedTrackOnboarding
  );
  const studentTrack = user && !isTeacherOrAdmin ? user.targetExam ?? null : null;
  const studentHasBoards = Boolean(user && !isTeacherOrAdmin && (user.academicClass || studentTrack === 'OTHER'));
  const studentHasComp = Boolean(studentTrack === 'GATE' || studentTrack === 'JEE_MAINS' || studentTrack === 'IIT_JAM');
  const isSchoolOnly = Boolean(user && !isTeacherOrAdmin && !studentHasComp && (studentTrack === 'OTHER' || studentHasBoards));
  const isSkillsOnly = Boolean(user && !isTeacherOrAdmin && studentTrack === 'SKILLS');
  const isDualTrack = Boolean(studentHasBoards && studentHasComp);

  // Constant user-locked navbar: never mutates across routes or portalOverride
  const links: NavLinkItem[] = isTeacherOrAdmin
    ? teacherAdminLinks
    : !user
    ? guestCompetitiveLinks
    : studentNeedsOnboarding
    ? []
    : isSchoolOnly
    ? academicsLinks
    : isSkillsOnly
    ? skillsLinks
    : studentHasComp
    ? competitiveStudentLinks
    : guestCompetitiveLinks;

  const isLinkActive = (to: string) => {
    if (to.includes('?')) return `${location.pathname}${location.search}` === to;
    if (to === '/jam/lectures' && location.pathname.startsWith('/jam/lectures')) return true;
    if (to === '/skills' && location.pathname === '/skills') return true;
    if (to === '/skills/dashboard' && location.pathname.startsWith('/skills/dashboard')) return true;
    if (to === '/skills/playground' && location.pathname.startsWith('/skills/playground')) return true;
    if (to === '/academics' && location.pathname === '/academics') return true;
    if (to === '/academics/test-series' && location.pathname === '/academics/test-series') return true;
    if (to === '/academics/report-cards' && location.pathname === '/academics/report-cards' && !location.search) return true;
    if (to === '/academics/my-tests' && location.pathname === '/academics/my-tests') return true;
    if (to === '/test-series') {
      return (
        location.pathname === '/test-series' ||
        (isDualTrack && location.pathname === '/academics/test-series')
      );
    }
    if (to === '/report-cards') {
      return (
        (location.pathname === '/report-cards' && !location.search) ||
        (isDualTrack && location.pathname === '/academics/report-cards' && !location.search) ||
        location.pathname === '/report'
      );
    }
    if (location.pathname === to) return true;
    if (to === '/announcements' && (location.pathname === '/announcements' || location.pathname === '/academics/announcements')) return true;
    return false;
  };

  const canSwitchCompetitiveTrack =
    portal === 'COMPETITIVE' && (isTeacherOrAdmin || !user);

  const activePillClass = isSkillsOnly
    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80 shadow-2xs'
    : isSchoolOnly
    ? 'bg-amber-50 text-amber-800 border border-amber-200/80 shadow-2xs'
    : 'bg-indigo-50 text-indigo-700 border border-indigo-200/80 shadow-2xs';

  useEffect(() => {
    setMobileMoreOpen(false);
  }, [location.pathname, location.search]);

  const mobileSourceLinks: NavLinkItem[] = links.length > 0 ? links : guestCompetitiveLinks;
  const mobileBottomLinks: NavLinkItem[] = mobileSourceLinks.slice(0, 4);
  const mobileOverflowLinks = mobileSourceLinks.slice(4);

  const showCompMore = isTeacherOrAdmin || !user || studentHasComp;
  const showBoardsMore = isTeacherOrAdmin || isDualTrack;
  const showSkillsMore = isTeacherOrAdmin || isSkillsOnly;
  const showJamMore = isTeacherOrAdmin || (studentHasComp && competitiveExam === 'IIT_JAM');
  const showStoreMore =
    isTeacherOrAdmin ||
    !isPassUnlocked ||
    (studentHasComp && competitiveExam === 'GATE' && !user?.rankPushAccess) ||
    (studentHasComp && competitiveExam === 'IIT_JAM' && !hasJamCombo);

  const allExtraPages: Array<{ to: string; label: string; icon: React.ReactNode; external?: boolean }> = [
    ...(showCompMore
      ? [
          { to: '/test-series', label: 'Test Series', icon: <Layers className="w-4 h-4 text-indigo-600" /> },
          { to: '/custom-builder', label: 'Custom Builder', icon: <Wrench className="w-4 h-4 text-violet-600" /> },
          ...(isTeacherOrAdmin ? [{ to: '/my-personal-tests', label: 'My Tests', icon: <BookOpen className="w-4 h-4 text-teal-600" /> }] : []),
          { to: '/report-cards', label: 'Reports', icon: <Award className="w-4 h-4 text-amber-500" /> },
          ...(user && !isTeacherOrAdmin
            ? [
                { to: '/report-cards?tab=mistakes', label: 'Mistake Notebook', icon: <Sparkles className="w-4 h-4 text-rose-500" /> },
                { to: '/report-cards?tab=bookmarks', label: 'Bookmarks', icon: <BookOpen className="w-4 h-4 text-amber-500" /> },
              ]
            : []),
          { to: '/bloomscroll', label: 'Bloomscroll', icon: <Flame className="w-4 h-4 text-rose-500" /> },
          { to: '/reels', label: 'PYQ Reels', icon: <Film className="w-4 h-4 text-rose-600" /> },
          { to: '/challenge', label: '60s Challenge Game', icon: <Gamepad2 className="w-4 h-4 text-indigo-600" />, external: true },
          ...(isTeacherOrAdmin || competitiveExam === 'GATE'
            ? [{ to: '/games/gate-maths', label: 'GATE Maths Revision', icon: <Gamepad2 className="w-4 h-4 text-violet-600" />, external: true }]
            : []),
        ]
      : []),
    ...(isSchoolOnly
      ? [
          { to: '/academics', label: 'School & Board Hub', icon: <School className="w-4 h-4 text-amber-600" /> },
          { to: '/academics/report-cards?tab=mistakes', label: 'Mistake Notebook', icon: <Sparkles className="w-4 h-4 text-rose-500" /> },
          { to: '/academics/report-cards?tab=bookmarks', label: 'Bookmarks', icon: <BookOpen className="w-4 h-4 text-amber-500" /> },
        ]
      : []),
    ...(showBoardsMore
      ? [
          { to: '/academics', label: 'School & Board Hub', icon: <School className="w-4 h-4 text-amber-600" /> },
          { to: '/academics/test-series', label: 'Board Tests', icon: <School className="w-4 h-4 text-amber-600" /> },
          ...(isTeacherOrAdmin
            ? [{ to: '/academics/my-tests', label: 'Academic Tests & AI Prompt', icon: <BookOpen className="w-4 h-4 text-amber-600" /> }]
            : []),
          { to: '/academics/report-cards', label: 'Board Reports', icon: <Award className="w-4 h-4 text-amber-600" /> },
        ]
      : []),
    ...(showJamMore
      ? [{ to: '/jam/lectures', label: 'JAM Video Lectures', icon: <Video className="w-4 h-4 text-violet-600" /> }]
      : []),
    ...(showSkillsMore
      ? [
          { to: '/skills', label: 'Skill Courses', icon: <Code2 className="w-4 h-4 text-emerald-600" /> },
          { to: '/skills/dashboard', label: 'Coding Hub', icon: <FolderGit2 className="w-4 h-4 text-emerald-600" /> },
          { to: '/skills/playground', label: 'Python IDE', icon: <Terminal className="w-4 h-4 text-emerald-600" /> },
        ]
      : []),
    ...(isTeacherOrAdmin
      ? [{ to: '/question-bank', label: 'Question Bank', icon: <Database className="w-4 h-4 text-emerald-600" /> }]
      : []),
    ...(isMasterAdmin
      ? [{ to: '/admin/payments', label: 'Payments & Users', icon: <ShieldCheck className="w-4 h-4 text-sky-600" /> }]
      : []),
    ...(showStoreMore
      ? [{ to: '/store', label: 'Store', icon: <ShoppingBag className="w-4 h-4 text-emerald-600" /> }]
      : []),
    ...(!isTeacherOrAdmin && !isPassUnlocked && (!user || studentHasComp)
      ? [{ to: '/pricing', label: 'Pricing & Passes', icon: <Sparkles className="w-4 h-4 text-amber-500" /> }]
      : []),
    { to: '/settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const mobileSeen = new Set<string>(mobileBottomLinks.map((l) => l.to));
  const mobileMoreItems: Array<{ to: string; label: string; icon: React.ReactNode; external?: boolean }> = [
    ...mobileOverflowLinks,
    ...allExtraPages,
  ].filter((item) => {
    if (mobileSeen.has(item.to)) return false;
    mobileSeen.add(item.to);
    return true;
  });
  const hasActiveMobileMore = mobileMoreItems.some((l) => !l.external && l.to !== '/' && isLinkActive(l.to));

  return (
    <>
    <nav
      className="bg-white/95 backdrop-blur-sm border-b border-slate-200 sticky top-0 z-50 shadow-xs w-full max-w-full overflow-visible min-w-0"
      style={{ zIndex: 50, overflow: 'visible' }}
    >
      <div className="max-w-[1440px] mx-auto px-2.5 sm:px-5 lg:px-6 w-full max-w-full min-w-0 overflow-visible">
        <div className="flex items-center justify-between h-12 sm:h-14 gap-1.5 sm:gap-3 w-full max-w-full min-w-0">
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
          </div>

          {/* Center Navigation Links (Desktop >= 1024px) — Generalized Order + Overflow to More */}
          {links.length > 0 && (() => {
            const needsMore = links.length > maxNavLinks;
            const maxVisible = Math.max(2, maxNavLinks);
            const visibleLinks = needsMore ? links.slice(0, maxVisible) : links;
            const overflowFromNav = needsMore ? links.slice(maxVisible) : [];
            const seenMore = new Set<string>(visibleLinks.map((l) => l.to));
            const moreItems: Array<{ to: string; label: string; icon: React.ReactNode; external?: boolean }> = [];
            for (const item of [...overflowFromNav, ...allExtraPages]) {
              if (!seenMore.has(item.to)) {
                seenMore.add(item.to);
                moreItems.push(item);
              }
            }
            const hasActiveOverflow = moreItems.some((l) => !l.external && isLinkActive(l.to));

            return (
              <div
                ref={navContainerRef}
                className="hidden lg:flex flex-1 items-center justify-center gap-1 xl:gap-1.5 min-w-0 px-2"
              >
                {visibleLinks.map((link) => {
                  const isActive = !link.external && isLinkActive(link.to);
                  if (link.external) {
                    return (
                      <a
                        key={link.to}
                        href={link.to}
                        className="inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-xl text-[13px] xl:text-sm font-semibold transition-all whitespace-nowrap shrink-0 border border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/80"
                      >
                        {link.icon}
                        <span className="xl:hidden">{link.shortLabel}</span>
                        <span className="hidden xl:inline">{link.label}</span>
                      </a>
                    );
                  }
                  return (
                    <Link
                      key={link.to}
                      to={link.to}
                      onMouseEnter={() => prefetchRouteChunk(link.to)}
                      onFocus={() => prefetchRouteChunk(link.to)}
                      className={`inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-xl text-[13px] xl:text-sm font-semibold transition-all whitespace-nowrap shrink-0 border ${
                        isActive
                          ? activePillClass
                          : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                      }`}
                    >
                      {link.icon}
                      <span className="xl:hidden">{link.shortLabel}</span>
                      <span className="hidden xl:inline">{link.label}</span>
                    </Link>
                  );
                })}

                {moreItems.length > 0 && (
                  <div className="relative shrink-0" ref={moreDropdownRef}>
                    <button
                      type="button"
                      onClick={() => setMoreOpen((prev) => !prev)}
                      className={`inline-flex items-center gap-1 px-2.5 xl:px-3 py-1.5 rounded-xl text-[13px] xl:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer border ${
                        hasActiveOverflow || moreOpen
                          ? activePillClass
                          : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                      }`}
                    >
                      <span>More</span>
                      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
                    </button>

                    {moreOpen && (
                      <div className="absolute right-0 mt-2 w-60 max-h-[75dvh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-xl py-1.5 z-50">
                        {moreItems.map((link) => {
                          const isActive = !link.external && isLinkActive(link.to);
                          if (link.external) {
                            return (
                              <a
                                key={link.to}
                                href={link.to}
                                onClick={() => setMoreOpen(false)}
                                className="flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition"
                              >
                                {link.icon}
                                <span>{link.label}</span>
                              </a>
                            );
                          }
                          return (
                            <Link
                              key={link.to}
                              to={link.to}
                              onClick={() => setMoreOpen(false)}
                              onMouseEnter={() => prefetchRouteChunk(link.to)}
                              className={`flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold transition ${
                                isActive
                                  ? 'bg-indigo-50 text-indigo-700'
                                  : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                              }`}
                            >
                              {link.icon}
                              <span>{link.label}</span>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Right: Quick Finder + Auth State */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isRealAdmin && !isStudentPreview && (
              <button
                type="button"
                onClick={() => toggleStudentPreview(true)}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-full bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 text-xs font-bold transition cursor-pointer shrink-0"
                title="Switch to Student View to preview student experience"
              >
                <Eye className="w-4 h-4 shrink-0" />
                <span className="hidden xl:inline whitespace-nowrap">Student View</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setQuickFinderOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 w-9 h-9 xl:w-auto xl:h-9 xl:px-3 rounded-full bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200/80 text-xs font-bold transition cursor-pointer shrink-0"
              title="Quick Jump to Any Test or Course"
              aria-label="Quick Finder Search"
            >
              <Search className="w-4 h-4 shrink-0" />
              <span className="hidden xl:inline whitespace-nowrap">Quick Jump</span>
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
                      ) : isProPassHolder ? (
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
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900 truncate min-w-0">{user.name}</p>
                        {isMasterAdmin ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-black bg-purple-100 text-purple-800 border border-purple-200">
                            PLATFORM ADMIN
                          </span>
                        ) : isTeacher ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                            FACULTY / TEACHER
                          </span>
                        ) : isProPassHolder ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            {formatPassScopeLabel(user).toUpperCase()}
                          </span>
                        ) : (portal === 'COMPETITIVE' || hasCompetitiveExamTrack) ? (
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
                            : isProPassHolder
                            ? `Active (${formatPassScopeLabel(user)})`
                            : user.isSubscribed
                            ? `${formatPassScopeLabel(user)} saved · Upgrade for ${competitiveExam === 'JEE_MAINS' ? 'JEE' : competitiveExam === 'IIT_JAM' ? 'IIT JAM' : 'GATE'}`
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
                                : competitiveExam === 'IIT_JAM'
                                ? 'bg-violet-100/70 border-violet-200 text-violet-800'
                                : 'bg-indigo-100/70 border-indigo-200 text-indigo-800'
                            }`}
                          >
                            {competitiveExam === 'JEE_MAINS'
                              ? isTeacherOrAdmin
                                ? 'JEE Mains Active'
                                : 'JEE Mains (Locked)'
                              : competitiveExam === 'IIT_JAM'
                              ? isTeacherOrAdmin
                                ? 'IIT JAM Active'
                                : 'IIT JAM (Locked)'
                              : isTeacherOrAdmin
                              ? 'GATE Active'
                              : user?.gateSubject
                              ? `GATE ${user.gateSubject} (Locked)`
                              : 'GATE (Locked)'}
                          </span>
                        </div>
                        {isTeacherOrAdmin ? (
                          <div className="grid grid-cols-3 gap-1 p-1 bg-white border border-slate-200 rounded-xl shadow-2xs">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setTargetExam('GATE');
                              }}
                              className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                                competitiveExam === 'GATE'
                                  ? 'bg-indigo-600 text-white shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                              }`}
                            >
                              <GraduationCap className="w-3 h-3" />
                              <span>GATE</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setTargetExam('JEE_MAINS');
                              }}
                              className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                                competitiveExam === 'JEE_MAINS'
                                  ? 'bg-cyan-600 text-white shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                              }`}
                            >
                              <Atom className="w-3 h-3" />
                              <span>JEE</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setTargetExam('IIT_JAM');
                              }}
                              className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                                competitiveExam === 'IIT_JAM'
                                  ? 'bg-violet-600 text-white shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                              }`}
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>JAM</span>
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 p-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700">
                            {user?.targetExam === 'JEE_MAINS' ? (
                              <>
                                <Atom className="w-4 h-4 text-cyan-600 shrink-0" />
                                <span>JEE Mains Examination</span>
                              </>
                            ) : user?.targetExam === 'IIT_JAM' ? (
                              <>
                                <Sparkles className="w-4 h-4 text-violet-600 shrink-0" />
                                <span>IIT JAM Examination</span>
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
                      {isRealAdmin && !isStudentPreview && (
                        <button
                          type="button"
                          onClick={() => {
                            setDropdownOpen(false);
                            toggleStudentPreview(true);
                          }}
                          className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-bold text-violet-700 bg-violet-50/70 hover:bg-violet-100 transition-colors cursor-pointer text-left"
                        >
                          <Eye className="w-4 h-4 text-violet-600 shrink-0" />
                          Switch to Student View
                        </button>
                      )}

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

                      {(portal === 'COMPETITIVE' || (portal === 'HUB' && (isTeacherOrAdmin || studentHasComp))) && (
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
                          {(!isPassUnlocked || (competitiveExam === 'IIT_JAM' && !hasJamCombo && !isTeacherOrAdmin)) && (
                            <Link
                              to="/pricing"
                              onClick={() => setDropdownOpen(false)}
                              className="flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition-colors"
                            >
                              <Sparkles className="w-4 h-4 text-amber-500" />
                              {competitiveExam === 'JEE_MAINS'
                                ? 'JEE Mains Passes'
                                : competitiveExam === 'IIT_JAM'
                                ? isPassUnlocked
                                  ? `Upgrade JAM Lectures (₹${jamComboLivePrice})`
                                  : `IIT JAM Passes (₹${jamTestsLivePrice} / ₹${jamComboLivePrice})`
                                : 'GATE Test Series Passes'}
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
                          {isTeacherOrAdmin && (
                            <Link
                              to="/my-personal-tests"
                              onClick={() => setDropdownOpen(false)}
                              className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 transition-colors"
                            >
                              <Layers className="w-4 h-4 text-indigo-600" />
                              My Personal Tests
                            </Link>
                          )}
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

                      {(portal === 'SKILLS' || (portal === 'HUB' && (isTeacherOrAdmin || isSkillsOnly))) && (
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

                      {(portal === 'ACADEMICS' || (portal === 'HUB' && (isTeacherOrAdmin || studentHasBoards))) && (
                        <>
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
                          {isTeacherOrAdmin && (
                            <Link
                              to="/academics/my-tests"
                              onClick={() => setDropdownOpen(false)}
                              className="flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-amber-50 hover:text-amber-700 transition-colors"
                            >
                              <BookOpen className="w-4 h-4 text-amber-600" />
                              Academic Tests &amp; AI Prompt
                            </Link>
                          )}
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
                  <div className="relative shrink-0 z-50" ref={examDropdownRef} style={{ zIndex: 50 }}>
                    <button
                      type="button"
                      onClick={() => setExamDropdownOpen(!examDropdownOpen)}
                      className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-full border text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                        competitiveExam === 'JEE_MAINS'
                          ? 'bg-cyan-50 border-cyan-200 text-cyan-800 hover:bg-cyan-100/80'
                          : competitiveExam === 'IIT_JAM'
                          ? 'bg-violet-50 border-violet-200 text-violet-800 hover:bg-violet-100/80'
                          : 'bg-indigo-50 border-indigo-200 text-indigo-800 hover:bg-indigo-100/80'
                      }`}
                      title="Switch Competitive Exam"
                    >
                      {competitiveExam === 'JEE_MAINS' ? (
                        <>
                          <Atom className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                          <span>JEE</span>
                        </>
                      ) : competitiveExam === 'IIT_JAM' ? (
                        <>
                          <Sparkles className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                          <span>IIT JAM</span>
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
                        <button
                          type="button"
                          onClick={() => {
                            setTargetExam('IIT_JAM');
                            setExamDropdownOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold hover:bg-slate-50 transition cursor-pointer ${
                            competitiveExam === 'IIT_JAM' ? 'text-violet-600 bg-violet-50/50 font-bold' : 'text-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <Sparkles className="w-4 h-4 text-violet-600" />
                            <span>IIT JAM</span>
                          </div>
                          {competitiveExam === 'IIT_JAM' && <Check className="w-3.5 h-3.5 text-violet-600" />}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center scale-90 sm:scale-100 origin-right shrink-0 max-w-[205px] sm:max-w-none overflow-hidden">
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

    {/* Mobile "More" Bottom Sheet Drawer (< 1024px) */}
    {mobileMoreOpen && (
      <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end">
        <div
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
          onClick={() => setMobileMoreOpen(false)}
        />
        <div
          className="relative z-10 bg-white rounded-t-3xl border-t border-slate-200 shadow-2xl max-h-[75dvh] flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 duration-150"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 64px)' }}
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <span className="text-sm font-black text-slate-900">More Pages &amp; Tools</span>
            <button
              type="button"
              onClick={() => setMobileMoreOpen(false)}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              aria-label="Close More menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="overflow-y-auto p-3 grid grid-cols-2 gap-2">
            {mobileMoreItems.map((item) => {
              const isActive = !item.external && isLinkActive(item.to);
              if (item.external) {
                return (
                  <a
                    key={item.to}
                    href={item.to}
                    onClick={() => setMobileMoreOpen(false)}
                    className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-slate-100 text-xs font-bold text-slate-700 transition"
                  >
                    <span className="shrink-0">{item.icon}</span>
                    <span className="truncate">{item.label}</span>
                  </a>
                );
              }
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMoreOpen(false)}
                  onTouchStart={() => prefetchRouteChunk(item.to)}
                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs font-bold transition ${
                    isActive
                      ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                      : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    )}

    {/* Fixed Mobile & Tablet Bottom App Bar (Thumb Zone < 1024px) */}
    <div
      className="fixed bottom-0 inset-x-0 z-40 lg:hidden bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_20px_rgba(15,23,42,0.08)]"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <nav aria-label="Mobile Primary Navigation" className="flex items-center justify-between px-1 py-1.5 w-full max-w-full">
        {mobileBottomLinks.map((link) => {
          const isActive = !link.external && isLinkActive(link.to);
          if (link.external) {
            return (
              <a
                key={link.to + link.shortLabel}
                href={link.to}
                onClick={() => setMobileMoreOpen(false)}
                className="flex-1 min-w-0 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold py-1 px-1 rounded-xl transition-colors text-slate-600 hover:text-slate-900"
              >
                {link.icon}
                <span className="truncate max-w-full text-center leading-tight">{link.shortLabel}</span>
              </a>
            );
          }
          return (
            <Link
              key={link.to + link.shortLabel}
              to={link.to}
              onClick={() => setMobileMoreOpen(false)}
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
        {mobileMoreItems.length > 0 && (
          <button
            type="button"
            onClick={() => setMobileMoreOpen((prev) => !prev)}
            className={`flex-1 min-w-0 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold py-1 px-1 rounded-xl transition-colors cursor-pointer ${
              mobileMoreOpen || hasActiveMobileMore ? activePillClass : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutGrid className="w-4 h-4 text-violet-600" />
            <span className="truncate max-w-full text-center leading-tight">More</span>
          </button>
        )}
      </nav>
    </div>

    <MobileQuickFinder
      isOpen={quickFinderOpen}
      onClose={() => setQuickFinderOpen(false)}
      portal={portal}
      isTeacherOrAdmin={isTeacherOrAdmin}
    />

    {isRealAdmin && isStudentPreview && (
      <div className="sticky top-12 sm:top-14 z-40 w-full max-w-full overflow-x-clip bg-gradient-to-r from-violet-900 via-indigo-900 to-slate-900 text-white border-b border-violet-500/30 shadow-md">
        <div className="max-w-[1400px] mx-auto px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 w-full">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-500/30 border border-violet-400/40 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-violet-100 shrink-0">
              <Eye className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              Student View
            </span>
            <select
              aria-label="Preview Exam Track"
              value={
                studentPreview.exam === 'GATE'
                  ? `GATE_${studentPreview.gatePaper}`
                  : studentPreview.exam === 'JEE_MAINS' && studentPreview.includeBoardClass
                  ? `JEE_DUAL_${studentPreview.includeBoardClass}`
                  : studentPreview.exam === 'OTHER'
                  ? `OTHER_${studentPreview.academicClass}`
                  : studentPreview.exam
              }
              onChange={(e) => {
                const v = e.target.value;
                if (v.startsWith('GATE_')) {
                  const paper = v.replace('GATE_', '') as 'DA' | 'AE' | 'CE';
                  updateStudentPreview({ exam: 'GATE', gatePaper: paper, includeBoardClass: null });
                } else if (v.startsWith('JEE_DUAL_')) {
                  const cls = v.replace('JEE_DUAL_', '') as 'CLASS_11' | 'CLASS_12';
                  updateStudentPreview({ exam: 'JEE_MAINS', includeBoardClass: cls });
                } else if (v.startsWith('OTHER_')) {
                  const cls = v.replace('OTHER_', '') as 'CLASS_8' | 'CLASS_9' | 'CLASS_10' | 'CLASS_11' | 'CLASS_12' | 'BTECH';
                  updateStudentPreview({ exam: 'OTHER', academicClass: cls, includeBoardClass: null });
                } else {
                  updateStudentPreview({
                    exam: v as 'IIT_JAM' | 'JEE_MAINS' | 'SKILLS',
                    includeBoardClass: null,
                  });
                }
              }}
              className="bg-white/10 hover:bg-white/15 border border-white/20 rounded-lg px-2 py-1 text-[11px] sm:text-xs font-bold text-white focus:outline-hidden cursor-pointer max-w-full"
            >
              <option value="GATE_DA" className="text-slate-900">GATE DA</option>
              <option value="GATE_AE" className="text-slate-900">GATE AE</option>
              <option value="GATE_CE" className="text-slate-900">GATE CE</option>
              <option value="IIT_JAM" className="text-slate-900">IIT JAM</option>
              <option value="JEE_MAINS" className="text-slate-900">JEE Mains (Only)</option>
              <option value="JEE_DUAL_CLASS_12" className="text-slate-900">Dual-Track (Class 12 + JEE)</option>
              <option value="JEE_DUAL_CLASS_11" className="text-slate-900">Dual-Track (Class 11 + JEE)</option>
              <option value="OTHER_CLASS_8" className="text-slate-900">School-Only: Class 8</option>
              <option value="OTHER_CLASS_9" className="text-slate-900">School-Only: Class 9</option>
              <option value="OTHER_CLASS_10" className="text-slate-900">School-Only: Class 10</option>
              <option value="OTHER_CLASS_11" className="text-slate-900">School-Only: Class 11</option>
              <option value="OTHER_CLASS_12" className="text-slate-900">Class 12 Boards</option>
              <option value="OTHER_BTECH" className="text-slate-900">B.Tech</option>
              <option value="SKILLS" className="text-slate-900">Skills &amp; IDE</option>
            </select>
            <button
              type="button"
              onClick={() => updateStudentPreview({ simulatePro: !studentPreview.simulatePro })}
              className={`px-2 sm:px-2.5 py-1 rounded-lg text-[10px] sm:text-[11px] font-extrabold border transition cursor-pointer shrink-0 ${
                studentPreview.simulatePro
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-white/10 text-slate-200 border-white/20 hover:bg-white/15'
              }`}
              title="Toggle Free vs Pro Student simulation"
            >
              {studentPreview.simulatePro ? 'Pro Student' : 'Free Student'}
            </button>
            {studentPreview.exam === 'GATE' && (
              <button
                type="button"
                onClick={() => updateStudentPreview({ simulateRankPush: !studentPreview.simulateRankPush })}
                className={`px-2 sm:px-2.5 py-1 rounded-lg text-[10px] sm:text-[11px] font-extrabold border transition cursor-pointer shrink-0 ${
                  studentPreview.simulateRankPush
                    ? 'bg-orange-500 text-white border-orange-300'
                    : 'bg-white/10 text-slate-200 border-white/20 hover:bg-white/15'
                }`}
                title="Toggle Rank Push (₹129) pack simulation"
              >
                {studentPreview.simulateRankPush ? '🔥 Rank Push ON' : 'Rank Push OFF'}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => toggleStudentPreview(false)}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-lg bg-white text-slate-900 hover:bg-violet-50 text-[11px] sm:text-xs font-extrabold shadow-xs transition cursor-pointer shrink-0"
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>Switch Back to Admin</span>
          </button>
        </div>
      </div>
    )}
    {celebratingBadges.length > 0 && (
      <BadgeUnlockCelebrationModal
        badges={celebratingBadges}
        onClose={(keys) => {
          setCelebratingBadges([]);
          void acknowledgeBadgesApi(keys);
        }}
        onViewAll={(keys) => {
          setCelebratingBadges([]);
          void acknowledgeBadgesApi(keys);
          navigate('/settings');
        }}
      />
    )}
    </>
  );
}
