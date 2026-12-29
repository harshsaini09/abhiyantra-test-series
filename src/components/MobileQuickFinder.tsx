import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BookOpen,
  Code2,
  Flame,
  GraduationCap,
  Layers,
  Lock,
  Megaphone,
  Play,
  Search,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AuthGateModal } from './AuthGate';
import QuickStartSheet from './QuickStartSheet';
import { ActionWaveBars } from './ActionWaveLoader';
import {
  fetchOfficialTestByIdApi,
  fetchOfficialTestSeriesApi,
  getCachedOfficialTestSeries,
  type OfficialTestItem,
} from '../utils/api';
import { fetchCoursesApi, type CourseSummary } from '../utils/coursesApi';
import { hasExamPassAccess } from '../utils/passAccess';
import type { PortalMode } from '../utils/portalContext';
import type { TestData } from '../types';

interface MobileQuickFinderProps {
  isOpen: boolean;
  onClose: () => void;
  portal: PortalMode;
  isTeacherOrAdmin: boolean;
}

interface QuickDestination {
  title: string;
  subtitle: string;
  to: string;
  badge: string;
  kind: 'PAGE' | 'COURSE';
}

export default function MobileQuickFinder({
  isOpen,
  onClose,
  portal,
  isTeacherOrAdmin,
}: MobileQuickFinderProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [tests, setTests] = useState<OfficialTestItem[]>(() => getCachedOfficialTestSeries('ALL') || []);
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [openingTestId, setOpeningTestId] = useState<string | null>(null);
  const [quickStartData, setQuickStartData] = useState<TestData | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [pendingTestLaunch, setPendingTestLaunch] = useState<OfficialTestItem | null>(null);
  const [queuedPostAuthLaunch, setQueuedPostAuthLaunch] = useState<OfficialTestItem | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (user && queuedPostAuthLaunch) {
      const item = queuedPostAuthLaunch;
      setQueuedPostAuthLaunch(null);
      void launchTestDirectly(item);
    }
  }, [user, queuedPostAuthLaunch]);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      return;
    }
    setNowMs(Date.now());
    let active = true;
    const isOtherStudent = !isTeacherOrAdmin && user?.role === 'STUDENT' && user?.targetExam === 'OTHER';
    const targetSeriesScope = isOtherStudent ? 'OTHER' : 'ALL';
    const cached = getCachedOfficialTestSeries(targetSeriesScope);
    if (cached && cached.length > 0) {
      setTests(cached);
    } else {
      setLoadingList(true);
    }

    Promise.all([
      fetchOfficialTestSeriesApi(targetSeriesScope).catch(() => null),
      fetchCoursesApi(undefined, isTeacherOrAdmin).catch(() => []),
    ]).then(([testsRes, courseList]) => {
      if (!active) return;
      if (testsRes?.tests) {
        setTests(testsRes.tests);
      } else {
        setTests([]);
      }
      if (Array.isArray(courseList)) {
        setCourses(courseList);
      }
      setLoadingList(false);
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !quickStartData) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, isTeacherOrAdmin, user?.id, user?.targetExam, user?.gateSubject, onClose, quickStartData]);

  const isSchoolOnly = !isTeacherOrAdmin && user?.role === 'STUDENT' && user?.targetExam === 'OTHER';
  const isSkillsOnly = !isTeacherOrAdmin && user?.role === 'STUDENT' && user?.targetExam === 'SKILLS';
  const hasDualTrack =
    !isTeacherOrAdmin &&
    user?.role === 'STUDENT' &&
    Boolean(user.academicClass) &&
    Boolean(user.targetExam && user.targetExam !== 'OTHER' && user.targetExam !== 'SKILLS');

  const pageShortcuts: QuickDestination[] = useMemo(() => {
    const base: QuickDestination[] = [
      ...(!hasDualTrack
        ? [
            {
              title: 'Board & College Tests',
              subtitle: 'Class 8th–12th & B.Tech unit & full papers',
              to: '/academics/test-series',
              badge: 'Academics',
              kind: 'PAGE' as const,
            },
          ]
        : [
            {
              title: 'Board & Class Tests',
              subtitle: 'Switch to Board Tests tab in Test Series',
              to: '/test-series?exam=OTHER',
              badge: 'Competitive',
              kind: 'PAGE' as const,
            },
          ]),
      {
        title: 'Upcoming Test Schedule & Notices',
        subtitle: 'Daily test timetable & direct launch',
        to: '/announcements',
        badge: 'Schedule',
        kind: 'PAGE',
      },
      {
        title: hasDualTrack ? 'All Test Series (Mocks + Boards)' : 'GATE & JEE Mock Test Series',
        subtitle: hasDualTrack ? 'Unified Competitive & Board papers' : 'Full-length national exam papers',
        to: '/test-series',
        badge: 'Competitive',
        kind: 'PAGE',
      },
      {
        title: 'Bloomscroll Quick Practice',
        subtitle: 'Swipeable high-yield questions & streaks',
        to: '/bloomscroll',
        badge: 'Quick Play',
        kind: 'PAGE',
      },
      {
        title: 'In-Browser Python IDE & Compiler',
        subtitle: 'Code & run Python, NumPy, Matplotlib anywhere',
        to: '/skills/playground',
        badge: 'Python IDE',
        kind: 'PAGE',
      },
      {
        title: isSchoolOnly ? 'My Academic Report Cards & Sheet Upload' : 'My Report Cards & Sheet Upload',
        subtitle: 'Scores, solutions & 10m answer sheet upload',
        to: isSchoolOnly ? '/academics/report-cards' : '/report-cards',
        badge: 'Reports',
        kind: 'PAGE',
      },
      ...(isSchoolOnly
        ? [
            {
              title: 'Mistake Retest Notebook',
              subtitle: '1-tap revision of your wrong questions',
              to: '/academics/report-cards?tab=mistakes',
              badge: 'Academics',
              kind: 'PAGE' as const,
            },
          ]
        : [
            {
              title: 'Mistake Retest Notebook',
              subtitle: '1-tap revision of your wrong questions',
              to: '/report-cards?tab=mistakes',
              badge: 'Revision',
              kind: 'PAGE' as const,
            },
          ]),
    ];
    if (isTeacherOrAdmin) {
      base.unshift({
        title: 'Question Bank & Upload Center',
        subtitle: 'Browse & manage stored questions',
        to: '/question-bank',
        badge: 'Faculty',
        kind: 'PAGE',
      });
    }
    return base;
  }, [isTeacherOrAdmin, isSchoolOnly, hasDualTrack]);

  const visibleTests = useMemo(() => {
    return tests.filter((t) => {
      if (isTeacherOrAdmin) return true;
      if (!user) return t.examCategory === 'OTHER' || Boolean(t.isFree);
      if (user.targetExam === 'OTHER') return t.examCategory === 'OTHER';
      if (!user.targetExam) return t.examCategory === 'OTHER' || Boolean(t.isFree);
      if (t.examCategory === 'OTHER') return true;
      if (t.examCategory !== user.targetExam) return false;
      if (user.targetExam === 'GATE' && t.examCategory === 'GATE') {
        if (!user.gateSubject) return !t.gatePaper || t.gatePaper === 'ENG_MATH' || t.gatePaper === 'ALL';
        const paper = user.gateSubject.toUpperCase();
        return !t.gatePaper || t.gatePaper === paper || t.gatePaper === 'ALL' || t.gatePaper === 'ENG_MATH';
      }
      return true;
    });
  }, [tests, isTeacherOrAdmin, user]);

  const todaysLiveTest = useMemo(() => {
    const unlockedOther = visibleTests.find((t) => {
      const opensMs = t.opensAt ? new Date(t.opensAt).getTime() : 0;
      const unlocked = !opensMs || nowMs >= opensMs;
      return t.examCategory === 'OTHER' && unlocked;
    });
    if (unlockedOther) return unlockedOther;
    return visibleTests.find((t) => !t.opensAt || nowMs >= new Date(t.opensAt).getTime()) || null;
  }, [visibleTests, nowMs]);

  const launchTestDirectly = async (item: OfficialTestItem) => {
    if (!user) {
      setPendingTestLaunch(item);
      setShowAuthModal(true);
      return;
    }

    if (!isTeacherOrAdmin && !user.targetExam && item.examCategory !== 'OTHER') {
      onClose();
      navigate('/test-series');
      return;
    }

    const opensAtMs = item.opensAt ? new Date(item.opensAt).getTime() : 0;
    if (!isTeacherOrAdmin && opensAtMs > Date.now()) {
      alert('This scheduled test is still locked until its opening time.');
      return;
    }

    const needsPass = item.examCategory !== 'OTHER' && !item.isFree && !hasExamPassAccess(user, item.examCategory) && !isTeacherOrAdmin;
    if (needsPass) {
      onClose();
      navigate('/pricing');
      return;
    }

    try {
      setOpeningTestId(item.id);
      const res = await fetchOfficialTestByIdApi(item.id);
      if (res?.test) {
        setQuickStartData(res.test);
      } else {
        alert('Could not load test paper.');
      }
    } catch (err: any) {
      alert(err?.message || 'Failed to open test.');
    } finally {
      setOpeningTestId(null);
    }
  };

  const normalizedQ = query.trim().toLowerCase();

  const filteredPages = useMemo(() => {
    const scopedCourses = courses.filter((c) => {
      if (isTeacherOrAdmin) return true;
      if (isSchoolOnly) return c.track === 'SCHOOL_COLLEGE';
      if (isSkillsOnly) return c.track === 'SKILL';
      return true;
    });
    const courseEntries: QuickDestination[] = scopedCourses.map((c) => ({
      title: c.title,
      subtitle: `${c.moduleCount} Modules • ${c.lessonCount} Lessons (${c.category})`,
      to: c.track === 'SCHOOL_COLLEGE' ? `/academics/course/${c.slug}` : `/skills/course/${c.slug}`,
      badge: 'Course',
      kind: 'COURSE',
    }));
    const scopedPages = isSchoolOnly
      ? pageShortcuts.filter((p) => p.badge === 'Academics' || p.badge === 'Schedule' || p.badge === 'Reports')
      : isSkillsOnly
      ? pageShortcuts.filter((p) => p.badge === 'Python IDE' || p.badge === 'Schedule')
      : !isTeacherOrAdmin && !hasDualTrack
      ? pageShortcuts.filter((p) => p.badge !== 'Academics')
      : pageShortcuts;
    const merged = [...courseEntries, ...scopedPages];
    if (!normalizedQ) return merged.slice(0, 6);
    return merged.filter(
      (p) =>
        p.title.toLowerCase().includes(normalizedQ) ||
        p.subtitle.toLowerCase().includes(normalizedQ) ||
        p.badge.toLowerCase().includes(normalizedQ)
    );
  }, [courses, pageShortcuts, normalizedQ, isTeacherOrAdmin, isSchoolOnly, isSkillsOnly, hasDualTrack]);

  const filteredTests = useMemo(() => {
    const list = visibleTests.filter((t) => {
      if (!normalizedQ) return true;
      return (
        t.title.toLowerCase().includes(normalizedQ) ||
        (t.subject || '').toLowerCase().includes(normalizedQ) ||
        (t.description || '').toLowerCase().includes(normalizedQ)
      );
    });
    // Sort unlocked live tests first so 1-tap picks appear at the top
    return [...list].sort((a, b) => {
      const aLocked = !isTeacherOrAdmin && a.opensAt && new Date(a.opensAt).getTime() > nowMs ? 1 : 0;
      const bLocked = !isTeacherOrAdmin && b.opensAt && new Date(b.opensAt).getTime() > nowMs ? 1 : 0;
      return aLocked - bLocked;
    }).slice(0, normalizedQ ? 12 : 6);
  }, [visibleTests, normalizedQ, isTeacherOrAdmin, nowMs]);

  if (!isOpen && !quickStartData && !showAuthModal) return null;

  return (
    <>
      {isOpen && !showAuthModal && !quickStartData && (
        <div
          className="fixed inset-0 z-[90] flex flex-col bg-white sm:bg-slate-950/55 sm:backdrop-blur-xs sm:items-center sm:justify-start sm:pt-16 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Quick Finder"
        >
          <div
            className="hidden sm:block fixed inset-0"
            onClick={onClose}
          />

          <div className="relative z-10 w-full h-full sm:h-auto sm:max-h-[80vh] sm:max-w-2xl bg-white sm:rounded-3xl sm:border sm:border-slate-200 sm:shadow-2xl flex flex-col overflow-hidden">
            {/* Search Input Header */}
            <div className="p-3 sm:p-4 border-b border-slate-200 flex items-center gap-2 shrink-0 bg-white">
              <div className="flex-1 flex items-center gap-2 bg-slate-100 border border-slate-200 focus-within:border-indigo-500 focus-within:bg-white rounded-2xl px-3.5 py-2.5 transition">
                <Search className="w-4 h-4 text-slate-500 shrink-0" />
                <input
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Jump to any test, Python course, report..."
                  className="w-full bg-transparent text-xs sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-hidden"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                Close
              </button>
            </div>

            {/* Body: Zero-Typing Chips + Direct Launch Tests & Pages */}
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-5">
              {/* Zero-Typing 1-Tap Chips */}
              {!normalizedQ && (
                <div className="space-y-2">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                    1-Tap Shortcuts (No Typing Needed)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {todaysLiveTest && (
                      <button
                        type="button"
                        onClick={() => void launchTestDirectly(todaysLiveTest)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-emerald-100 text-emerald-900 text-xs font-extrabold hover:bg-emerald-200 transition cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Live Test: {todaysLiveTest.title.slice(0, 26)}{todaysLiveTest.title.length > 26 ? '...' : ''}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate(portal === 'ACADEMICS' ? '/academics/report-cards?tab=mistakes' : '/report-cards?tab=mistakes');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-rose-100 text-rose-800 text-xs font-extrabold hover:bg-rose-200 transition cursor-pointer"
                    >
                      <Flame className="w-3.5 h-3.5" />
                      <span>Mistake Retest</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate('/skills/playground');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-teal-100 text-teal-900 text-xs font-extrabold hover:bg-teal-200 transition cursor-pointer"
                    >
                      <Terminal className="w-3.5 h-3.5" />
                      <span>Python IDE</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate('/academics/announcements');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-amber-100 text-amber-900 text-xs font-extrabold hover:bg-amber-200 transition cursor-pointer"
                    >
                      <Megaphone className="w-3.5 h-3.5" />
                      <span>Test Schedule</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate(portal === 'ACADEMICS' ? '/academics/report-cards' : '/report-cards');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-indigo-100 text-indigo-800 text-xs font-extrabold hover:bg-indigo-200 transition cursor-pointer"
                    >
                      <Award className="w-3.5 h-3.5" />
                      <span>My Report Cards</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Direct Test Papers (Click to launch QuickStartSheet immediately) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Instant Test Launch</span>
                  </p>
                  {loadingList && <ActionWaveBars tone="indigo" size="xs" />}
                </div>

                {filteredTests.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">No matching tests found.</p>
                ) : (
                  <div className="space-y-2">
                    {filteredTests.map((t) => {
                      const opensMs = t.opensAt ? new Date(t.opensAt).getTime() : 0;
                      const isLocked = !isTeacherOrAdmin && opensMs > nowMs;
                      const isLoadingThis = openingTestId === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          disabled={isLocked || isLoadingThis}
                          onClick={() => void launchTestDirectly(t)}
                          className={`w-full text-left p-3 rounded-2xl border transition flex items-center justify-between gap-3 ${
                            isLocked
                              ? 'bg-slate-50 border-slate-200 text-slate-500 cursor-not-allowed'
                              : isLoadingThis
                              ? 'bg-slate-900 border-slate-900 text-white cursor-wait'
                              : 'bg-white border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 cursor-pointer'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                                  t.examCategory === 'OTHER'
                                    ? 'bg-amber-100 text-amber-800'
                                    : t.examCategory === 'JEE_MAINS'
                                    ? 'bg-cyan-100 text-cyan-800'
                                    : 'bg-indigo-100 text-indigo-800'
                                }`}
                              >
                                {t.examCategory === 'OTHER' ? 'Board / College' : t.examCategory === 'JEE_MAINS' ? 'JEE' : t.examCategory === 'IIT_JAM' ? 'IIT JAM' : 'GATE'}
                              </span>
                              <span className="text-[11px] font-semibold opacity-75">
                                {t.totalQuestions} Qs &bull; {t.durationMinutes}m
                              </span>
                            </div>
                            <p className="text-xs sm:text-sm font-bold truncate">{t.title}</p>
                          </div>

                          {isLoadingThis ? (
                            <ActionWaveBars tone="indigo" size="xs" />
                          ) : isLocked ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-200 text-slate-600 text-[11px] font-bold shrink-0">
                              <Lock className="w-3 h-3" />
                              Locked
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-extrabold shrink-0">
                              <Play className="w-3 h-3 fill-current" />
                              Start
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Pages & Courses */}
              <div className="space-y-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Courses, Tools &amp; Sections</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {filteredPages.map((dest) => (
                    <button
                      key={dest.to + dest.title}
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate(dest.to);
                      }}
                      className="text-left p-3 rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-white hover:border-indigo-300 transition flex items-center justify-between gap-2.5 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0">
                          {dest.kind === 'COURSE' ? (
                            <Code2 className="w-4 h-4 text-emerald-600" />
                          ) : dest.badge === 'Competitive' ? (
                            <GraduationCap className="w-4 h-4 text-indigo-600" />
                          ) : (
                            <BookOpen className="w-4 h-4 text-amber-600" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 truncate">{dest.title}</p>
                          <p className="text-[11px] text-slate-500 truncate">{dest.subtitle}</p>
                        </div>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Slide-Up Quick-Start Sheet for instant exam start from anywhere */}
      <QuickStartSheet
        isOpen={Boolean(quickStartData)}
        testData={quickStartData}
        portalMode={quickStartData?.examCategory === 'OTHER' ? 'ACADEMICS' : 'COMPETITIVE'}
        onClose={() => {
          setQuickStartData(null);
          onClose();
        }}
      />

      <AuthGateModal
        open={showAuthModal}
        title="Sign in to Start Test"
        description="Sign in with your Google email ID to launch any mock test and save your report card."
        onClose={() => {
          setShowAuthModal(false);
          setPendingTestLaunch(null);
        }}
        onAuthenticated={() => {
          const item = pendingTestLaunch;
          setShowAuthModal(false);
          setPendingTestLaunch(null);
          if (item) {
            setQueuedPostAuthLaunch(item);
          }
        }}
      />
    </>
  );
}
