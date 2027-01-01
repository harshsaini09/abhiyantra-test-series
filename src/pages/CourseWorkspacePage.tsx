import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { GoogleLogin } from '@react-oauth/google';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  FolderPlus,
  Layers,
  Loader2,
  Lock,
  PlayCircle,
  StickyNote,
  Zap,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import { VideoLessonPlayer } from '../components/VideoLessonPlayer';
import { PythonWorkspaceIDE } from '../components/PythonWorkspaceIDE';
import { LessonQuizCard } from '../components/LessonQuizCard';
import { PaymentModal } from '../components/PaymentModal';
import { useAuth } from '../context/AuthContext';
import { useLivePlanCatalog } from '../utils/useLivePlans';
import {
  createProjectApi,
  enrollInCourseApi,
  fetchCourseBySlugApi,
  fetchProjectByIdApi,
  saveLessonProgressApi,
  saveProjectApi,
  syncProjectToGithubApi,
  type CourseLessonItem,
  type FullCourseDetail,
  type LessonProgressRecord,
  type SkillProjectFileItem,
  type SkillProjectItem,
} from '../utils/coursesApi';

const DEFAULT_PLAYGROUND_FILES: SkillProjectFileItem[] = [
  {
    path: 'main.py',
    content:
      '# Abhiyantra Python Playground\nimport math\n\ndef greet(name):\n    return f"Hello {name}! sqrt(144) = {math.sqrt(144)}"\n\nprint(greet("Coder"))\n',
  },
];

export default function CourseWorkspacePage() {
  const { slug, projectId } = useParams<{ slug?: string; projectId?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, login } = useAuth();
  const isAcademicsCourse = location.pathname.startsWith('/academics');
  const isJamRoute = location.pathname.startsWith('/jam/lectures');
  const { planMap, getPlan } = useLivePlanCatalog();
  const jamTestsLivePrice = planMap['jam-complete-pass']?.price ?? 99;
  const jamComboLivePrice = planMap['jam-lectures-combo-pass']?.price ?? 299;
  const skillCourseLivePrice = planMap['skill-python-basic']?.price ?? 299;

  const isCourseMode = Boolean(slug);
  const isProjectMode = Boolean(projectId);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Course Mode State
  const [course, setCourse] = useState<FullCourseDetail | null>(null);
  const [enrollment, setEnrollment] = useState<any>(null);
  const [requiresEnrollment, setRequiresEnrollment] = useState(false);
  const [requiresSubscription, setRequiresSubscription] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [showCoursePaymentModal, setShowCoursePaymentModal] = useState(false);
  const [progressByLesson, setProgressByLesson] = useState<Record<string, LessonProgressRecord>>({});
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [lessonNotes, setLessonNotes] = useState('');
  const [savingLesson, setSavingLesson] = useState(false);

  // Project Mode State
  const [project, setProject] = useState<SkillProjectItem | null>(null);

  // Shared IDE State
  const [files, setFiles] = useState<SkillProjectFileItem[]>(DEFAULT_PLAYGROUND_FILES);
  const [dirty, setDirty] = useState(false);
  const [savingCloud, setSavingCloud] = useState(false);
  const [syncingGithub, setSyncingGithub] = useState(false);
  const [githubStatusText, setGithubStatusText] = useState<string | null>(null);

  const flatLessons = useMemo<CourseLessonItem[]>(() => {
    if (!course) return [];
    return course.modules.flatMap((m) => m.lessons);
  }, [course]);

  const activeLesson = useMemo<CourseLessonItem | null>(() => {
    if (!flatLessons.length) return null;
    return flatLessons.find((l) => l.id === activeLessonId) || flatLessons[0];
  }, [flatLessons, activeLessonId]);

  const activeLessonIndex = activeLesson
    ? flatLessons.findIndex((l) => l.id === activeLesson.id)
    : -1;

  // Load course OR project on route change
  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      setStatusMessage(null);
      setGithubStatusText(null);
      setDirty(false);

      try {
        if (slug) {
          const data = await fetchCourseBySlugApi(slug);
          if (!mounted) return;
          if (data.course.track === 'SCHOOL_COLLEGE' && !isAcademicsCourse) {
            navigate(`/academics/course/${slug}`, { replace: true });
            return;
          }
          if (data.course.track === 'IIT_JAM' && !isJamRoute) {
            navigate(`/jam/lectures/${slug}`, { replace: true });
            return;
          }
          if (data.course.track === 'SKILL' && (isAcademicsCourse || isJamRoute)) {
            navigate(`/skills/course/${slug}`, { replace: true });
            return;
          }
          setCourse(data.course);
          setEnrollment(data.enrollment || null);
          setRequiresEnrollment(Boolean(data.requiresEnrollment));
          setRequiresSubscription(Boolean(data.requiresSubscription));
          setProgressByLesson(data.progressByLesson || {});
          const allLessons = data.course.modules.flatMap((m) => m.lessons);
          const initialLesson =
            (data.enrollment?.lastLessonId &&
              allLessons.find((l) => l.id === data.enrollment.lastLessonId)) ||
            allLessons[0] ||
            null;
          if (initialLesson) {
            setActiveLessonId(initialLesson.id);
            const saved = data.progressByLesson?.[initialLesson.id];
            setLessonNotes(saved?.notes || '');
            const initFiles =
              (saved?.savedCodeJson && saved.savedCodeJson.length > 0
                ? saved.savedCodeJson
                : initialLesson.starterCodeJson) || DEFAULT_PLAYGROUND_FILES;
            setFiles(initFiles);
          }
        } else if (projectId) {
          const res = await fetchProjectByIdApi(projectId);
          if (!mounted) return;
          setProject(res.project);
          setFiles(
            res.project.files.length > 0 ? res.project.files : DEFAULT_PLAYGROUND_FILES
          );
          if (res.project.githubRepoName) {
            setGithubStatusText(
              `Connected repo: ${res.project.githubRepoName} (projects/${res.project.slug}/)`
            );
          }
        } else {
          setCourse(null);
          setProject(null);
          setFiles(DEFAULT_PLAYGROUND_FILES);
        }
      } catch (err: any) {
        if (mounted) setError(err?.message || 'Failed to load workspace.');
      } finally {
        if (mounted) setLoading(false);
      }
    };

    void load();
    return () => {
      mounted = false;
    };
  }, [slug, projectId, user?.id, isAcademicsCourse, isJamRoute]);

  const isStaff =
    user?.role === 'ADMIN' ||
    user?.role === 'TEACHER' ||
    ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user?.email?.toLowerCase() || '');

  const isJamCourse = Boolean(isJamRoute || course?.track === 'IIT_JAM');

  const isCourseLockedForStudent = Boolean(
    isCourseMode &&
      course &&
      user &&
      !isStaff &&
      (isJamCourse
        ? requiresEnrollment || requiresSubscription
        : requiresEnrollment || !enrollment || requiresSubscription)
  );

  const handleExplicitEnroll = async () => {
    if (!course || !slug) return;
    if (requiresSubscription) {
      setShowCoursePaymentModal(true);
      return;
    }
    try {
      setEnrolling(true);
      setError(null);
      await enrollInCourseApi(course.id);
      const refreshed = await fetchCourseBySlugApi(slug);
      setCourse(refreshed.course);
      setEnrollment(refreshed.enrollment || null);
      setRequiresEnrollment(Boolean(refreshed.requiresEnrollment));
      setRequiresSubscription(Boolean(refreshed.requiresSubscription));
      setProgressByLesson(refreshed.progressByLesson || {});
      const allLessons = refreshed.course.modules.flatMap((m) => m.lessons);
      const currentTarget = allLessons.find((l) => l.id === activeLessonId) || allLessons[0] || null;
      if (currentTarget) {
        const saved = refreshed.progressByLesson?.[currentTarget.id];
        setLessonNotes(saved?.notes || '');
        setFiles(
          (saved?.savedCodeJson && saved.savedCodeJson.length > 0
            ? saved.savedCodeJson
            : currentTarget.starterCodeJson) || DEFAULT_PLAYGROUND_FILES
        );
      }
      setStatusMessage('Enrolled successfully! All lectures, quizzes, and workspace files are now unlocked.');
    } catch (err: any) {
      setError(err?.message || 'Could not complete course enrollment.');
    } finally {
      setEnrolling(false);
    }
  };

  // Switch active lesson cleanly
  const selectLesson = (lesson: CourseLessonItem) => {
    setActiveLessonId(lesson.id);
    const saved = progressByLesson[lesson.id];
    setLessonNotes(saved?.notes || '');
    const initFiles =
      (saved?.savedCodeJson && saved.savedCodeJson.length > 0
        ? saved.savedCodeJson
        : lesson.starterCodeJson) || DEFAULT_PLAYGROUND_FILES;
    setFiles(initFiles);
    setDirty(false);
    setStatusMessage(null);
  };

  const handleSaveCloud = async (latestFiles: SkillProjectFileItem[]) => {
    if (!user) {
      setError('Please sign in with Google (top right) to save code to your cloud workspace.');
      return;
    }
    try {
      setSavingCloud(true);
      setError(null);
      setStatusMessage(null);

      if (isCourseMode && activeLesson) {
        const res = await saveLessonProgressApi(activeLesson.id, {
          savedCodeJson: latestFiles,
          notes: lessonNotes,
        });
        setProgressByLesson((prev) => ({
          ...prev,
          [activeLesson.id]: res.progress,
        }));
        setDirty(false);
        setStatusMessage('Lesson code & notes saved to your cloud profile!');
      } else if (isProjectMode && project) {
        const res = await saveProjectApi(project.id, { files: latestFiles });
        setProject(res.project);
        setDirty(false);
        setStatusMessage('Project files saved to PostgreSQL cloud!');
      } else {
        // Guest / Quick Playground -> Create a new project in DB
        const title = window.prompt('Enter a title for this new Python project:', 'My Python Script');
        if (!title || !title.trim()) return;
        const created = await createProjectApi({ title: title.trim(), files: latestFiles });
        setDirty(false);
        navigate(`/skills/playground/${created.project.id}`);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to save to cloud.');
    } finally {
      setSavingCloud(false);
    }
  };

  const handleSaveLessonAsProject = async () => {
    if (!user) {
      setError('Please sign in first to save a project to your Coding Dashboard.');
      return;
    }
    const defaultName = activeLesson ? `${activeLesson.title.slice(0, 45)} Code` : 'Course Practice Project';
    const title = window.prompt('Save as standalone project in your GitHub Dashboard:', defaultName);
    if (!title || !title.trim()) return;
    try {
      setSavingCloud(true);
      const created = await createProjectApi({
        title: title.trim(),
        description: course ? `Created during ${course.title}` : undefined,
        files,
      });
      setStatusMessage(`Saved to "My Projects"! Opening ${created.project.title}...`);
      navigate(`/skills/playground/${created.project.id}`);
    } catch (err: any) {
      setError(err?.message || 'Could not create project.');
    } finally {
      setSavingCloud(false);
    }
  };

  const handleToggleComplete = async () => {
    if (!user || !activeLesson) return;
    const current = Boolean(progressByLesson[activeLesson.id]?.completed);
    try {
      setSavingLesson(true);
      const res = await saveLessonProgressApi(activeLesson.id, {
        completed: !current,
        notes: lessonNotes,
        savedCodeJson: files,
      });
      setProgressByLesson((prev) => ({
        ...prev,
        [activeLesson.id]: res.progress,
      }));
    } catch (err: any) {
      setError(err?.message || 'Failed to update progress.');
    } finally {
      setSavingLesson(false);
    }
  };

  const handleSyncGithub = async (latestFiles: SkillProjectFileItem[]) => {
    if (!user) {
      setError('Please sign in with Google to sync projects to your private GitHub repository.');
      return;
    }
    if (!project) {
      setError('Save this code as a standalone project first, then click Sync GitHub.');
      return;
    }
    try {
      setSyncingGithub(true);
      setError(null);
      const res = await syncProjectToGithubApi(project.id, latestFiles);
      setDirty(false);
      if (res.syncedToGithub && res.repoFullName) {
        setGithubStatusText(`Synced to ${res.repoFullName} (projects/${project.slug}/)`);
        setStatusMessage(`Pushed cleanly to private repo ${res.repoFullName}!`);
      } else if (res.message) {
        setStatusMessage(res.message);
      }
      if (res.project) setProject(res.project);
    } catch (err: any) {
      setError(err?.message || 'GitHub sync failed.');
    } finally {
      setSyncingGithub(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      <Navbar portalOverride={isJamCourse ? 'COMPETITIVE' : isAcademicsCourse ? 'ACADEMICS' : 'SKILLS'} />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
        {/* Top Breadcrumb Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to={
                isJamCourse
                  ? '/jam/lectures'
                  : isAcademicsCourse
                  ? '/academics'
                  : isProjectMode
                  ? '/skills/dashboard'
                  : '/skills'
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>
                {isJamCourse
                  ? 'All JAM Lectures'
                  : isAcademicsCourse
                  ? 'Academics Hub'
                  : isProjectMode
                  ? 'Dashboard'
                  : 'All Courses'}
              </span>
            </Link>
            <h1 className="text-sm sm:text-lg font-black text-slate-900 truncate">
              {isCourseMode && course
                ? course.title
                : isProjectMode && project
                ? project.title
                : 'Abhiyantra Free Python Playground'}
            </h1>
          </div>

          {isJamCourse ? (
            <Link
              to="/test-series?exam=IIT_JAM"
              className="text-xs font-bold text-violet-700 hover:text-violet-800 bg-violet-50 border border-violet-200 px-3 py-1.5 rounded-xl shrink-0"
            >
              IIT JAM Test Series
            </Link>
          ) : (
            !isAcademicsCourse && (
              <Link
                to="/skills/dashboard"
                className="text-xs font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl shrink-0"
              >
                My Coding Dashboard
              </Link>
            )
          )}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
            {error}
          </div>
        )}
        {statusMessage && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
            {statusMessage}
          </div>
        )}

        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
            <span>Loading coding environment...</span>
          </div>
        ) : isCourseMode && course && !activeLesson ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-10 text-center space-y-3 shadow-xs">
            <h2 className="text-lg font-black text-slate-900">{course.title}</h2>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
              Lectures &amp; lessons for this course are being added soon. Please check back shortly.
            </p>
          </div>
        ) : isCourseMode && course && activeLesson ? (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Left/Top: Video Player + Linked Test Shortcut + Notes (+ Syllabus when IDE present) */}
            <div className={isJamCourse ? 'xl:col-span-8 space-y-4' : 'xl:col-span-6 space-y-4'}>
              {!user ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 text-center space-y-4 shadow-xs">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
                    <Lock className="w-6 h-6" />
                  </div>
                  <div className="space-y-1.5">
                    <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-extrabold uppercase tracking-wider">
                      {isJamCourse ? 'IIT JAM Lectures • Login Required' : 'Free Course • Login Required'}
                    </span>
                    <h2 className="text-lg font-black text-slate-900">
                      {isJamCourse
                        ? 'Sign in with Google to Watch IIT JAM Lectures'
                        : 'Sign in with Google to Watch & Practice'}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
                      {isJamCourse
                        ? 'Sign in with your email ID to stream watermarked lectures, save formula notes, and launch linked Test Series practice papers.'
                        : 'You can browse the full syllabus below, and signing in with your email ID (free) unlocks all video lectures, lesson quizzes, and the Python IDE.'}
                    </p>
                  </div>
                  <div className="flex justify-center pt-1">
                    <GoogleLogin
                      onSuccess={async (credentialResponse) => {
                        if (credentialResponse.credential) {
                          await login(credentialResponse.credential);
                        }
                      }}
                      onError={() => {
                        console.error('Google Sign In failed');
                      }}
                      shape="pill"
                      size="large"
                      text="continue_with"
                    />
                  </div>
                </div>
              ) : isCourseLockedForStudent ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 text-center space-y-4 shadow-xs">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center mx-auto">
                    <Lock className="w-6 h-6" />
                  </div>
                  <div className="space-y-1.5">
                    <span className="inline-block px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-extrabold uppercase tracking-wider">
                      {requiresSubscription
                        ? isJamCourse
                          ? `₹${jamComboLivePrice} IIT JAM Lectures + Tests Combo Required`
                          : `₹${skillCourseLivePrice} Skill Course • Paywall`
                        : course.isFree
                        ? 'Free Course • Enrollment Required'
                        : 'Enrollment Required'}
                    </span>
                    <h2 className="text-lg font-black text-slate-900">
                      {requiresSubscription
                        ? isJamCourse
                          ? `Unlock IIT JAM Lectures + Tests Combo (₹${jamComboLivePrice})`
                          : `Unlock Python Course & Coding Lab (₹${skillCourseLivePrice})`
                        : 'Enroll to Unlock Video Lectures & Coding Lab'}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
                      {requiresSubscription
                        ? isJamCourse
                          ? `Get all IIT JAM Video Lectures (live & upcoming) plus every official IIT JAM mock test series for 1 full year with the ₹${jamComboLivePrice} Combo Pass. (Note: ₹${jamTestsLivePrice} pass covers Test Series only.)`
                          : `You can preview the full syllabus below. Purchase the ₹${skillCourseLivePrice} Python Skill Course pass to unlock all video lectures, quizzes, and cloud workspaces.`
                        : 'Enroll in this course to unlock video streams, lesson quizzes, starter code, and cloud progress tracking.'}
                    </p>
                  </div>
                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      disabled={enrolling}
                      onClick={() => void handleExplicitEnroll()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold shadow-md shadow-indigo-600/20 transition cursor-pointer disabled:opacity-60"
                    >
                      {enrolling && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>
                        {enrolling
                          ? 'Enrolling...'
                          : requiresSubscription
                          ? isJamCourse
                            ? `Unlock Combo (₹${jamComboLivePrice})`
                            : `Unlock Course for ₹${skillCourseLivePrice}`
                          : 'Enroll Now to Unlock'}
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <VideoLessonPlayer
                    title={activeLesson.title}
                    description={activeLesson.description}
                    youtubeUrl={activeLesson.youtubeUrl}
                    streamKey={activeLesson.streamKey}
                    watermarkText={user?.email || 'Abhiyantra Student'}
                    durationLabel={activeLesson.durationLabel}
                    isCompleted={Boolean(progressByLesson[activeLesson.id]?.completed)}
                    onToggleComplete={handleToggleComplete}
                    savingProgress={savingLesson}
                    canMarkComplete={Boolean(user)}
                    hasPrev={activeLessonIndex > 0}
                    hasNext={activeLessonIndex >= 0 && activeLessonIndex < flatLessons.length - 1}
                    onPrev={() => {
                      if (activeLessonIndex > 0) selectLesson(flatLessons[activeLessonIndex - 1]);
                    }}
                    onNext={() => {
                      if (activeLessonIndex < flatLessons.length - 1) {
                        selectLesson(flatLessons[activeLessonIndex + 1]);
                      }
                    }}
                  />

                  {Array.isArray(activeLesson.quizJson) && activeLesson.quizJson.length > 0 && (
                    <LessonQuizCard lessonId={activeLesson.id} questions={activeLesson.quizJson} />
                  )}
                </>
              )}

              {/* Linked Test Series Practice Shortcut (Shown Right Under Lecture Video) */}
              {activeLesson.linkedTest && (
                <div className="rounded-2xl bg-gradient-to-r from-violet-50 via-white to-indigo-50 border-2 border-violet-300 p-4 shadow-xs space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-violet-600 text-white text-[10px] font-black uppercase tracking-wider">
                      <Zap className="w-3 h-3" />
                      <span>Linked Practice Test</span>
                    </span>
                    <span className="text-[11px] font-bold text-slate-500 inline-flex items-center gap-1">
                      <Layers className="w-3.5 h-3.5 text-violet-600" />
                      <span>From Official Test Series</span>
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <h3 className="text-sm sm:text-base font-black text-slate-900">
                        {activeLesson.linkedTest.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 font-semibold">
                        <span>{activeLesson.linkedTest.totalQuestions} Qs</span>
                        <span>•</span>
                        <span>{activeLesson.linkedTest.totalMarks} Marks</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-slate-400" />
                          {activeLesson.linkedTest.durationMinutes} mins
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            activeLesson.linkedTest.isFree
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {activeLesson.linkedTest.isFree ? 'Free' : 'JAM Pass'}
                        </span>
                        {activeLesson.linkedTest.userAttempt && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-extrabold">
                            <CheckCircle2 className="w-3 h-3" />
                            Scored {activeLesson.linkedTest.userAttempt.score}/{activeLesson.linkedTest.userAttempt.maxMarks}
                          </span>
                        )}
                      </div>
                    </div>

                    <Link
                      to={`/test-series?exam=IIT_JAM&testId=${encodeURIComponent(activeLesson.linkedTest.id)}`}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black shadow-sm transition shrink-0"
                    >
                      <span>
                        {activeLesson.linkedTest.userAttempt ? 'Open / Retest in Test Series' : 'Attempt Linked Test'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              )}

              {/* Personal Lecture Notes */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                    <StickyNote className="w-4 h-4 text-amber-500" />
                    <span>My Lesson Notes</span>
                  </span>
                  {user && (
                    <button
                      type="button"
                      onClick={() => void handleSaveCloud(files)}
                      disabled={savingCloud}
                      className="text-xs font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                    >
                      {isJamCourse ? 'Save Notes' : 'Save Notes & Code'}
                    </button>
                  )}
                </div>
                <textarea
                  value={lessonNotes}
                  onChange={(e) => {
                    setLessonNotes(e.target.value);
                    setDirty(true);
                  }}
                  rows={3}
                  placeholder={
                    user
                      ? 'Jot down key formulas, theorems, or questions from this lecture...'
                      : 'Sign in with Google to save lesson notes to your account.'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {/* Course Modules & Lessons List (Left column when Python IDE is on right) */}
              {!isJamCourse && (
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
                  <h2 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-indigo-600" />
                    <span>Course Syllabus</span>
                  </h2>
                  <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                    {course.modules.map((mod) => (
                      <div key={mod.id} className="space-y-1.5">
                        <p className="text-xs font-extrabold text-slate-800 px-1">{mod.title}</p>
                        <div className="space-y-1">
                          {mod.lessons.map((lesson) => {
                            const isCurrent = lesson.id === activeLesson.id;
                            const done = Boolean(progressByLesson[lesson.id]?.completed);
                            return (
                              <button
                                key={lesson.id}
                                type="button"
                                onClick={() => selectLesson(lesson)}
                                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs transition cursor-pointer ${
                                  isCurrent
                                    ? 'bg-indigo-50 border border-indigo-200 text-indigo-900 font-bold'
                                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  {done ? (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                  ) : (
                                    <PlayCircle className="w-4 h-4 text-slate-400 shrink-0" />
                                  )}
                                  <span className="truncate">{lesson.title}</span>
                                </div>
                                {lesson.durationLabel && (
                                  <span className="text-[10px] text-slate-400 shrink-0">
                                    {lesson.durationLabel}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Lecture Playlist (IIT JAM) OR In-Browser Python Compiler IDE */}
            <div className={isJamCourse ? 'xl:col-span-4 space-y-4' : 'xl:col-span-6'}>
              {isJamCourse ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <BookOpen className="w-4 h-4 text-violet-600" />
                      <span>Lecture Playlist</span>
                    </h2>
                    <span className="text-[11px] font-bold text-slate-400">
                      {flatLessons.length} {flatLessons.length === 1 ? 'Lecture' : 'Lectures'}
                    </span>
                  </div>
                  <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
                    {course.modules.map((mod) => (
                      <div key={mod.id} className="space-y-1.5">
                        <p className="text-xs font-extrabold text-slate-800 px-1">{mod.title}</p>
                        <div className="space-y-1.5">
                          {mod.lessons.map((lesson) => {
                            const isCurrent = lesson.id === activeLesson.id;
                            const done = Boolean(progressByLesson[lesson.id]?.completed);
                            return (
                              <button
                                key={lesson.id}
                                type="button"
                                onClick={() => selectLesson(lesson)}
                                className={`w-full flex items-start justify-between gap-2 px-3 py-2.5 rounded-xl text-left text-xs transition cursor-pointer ${
                                  isCurrent
                                    ? 'bg-violet-50 border border-violet-300 text-violet-950 font-bold'
                                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium'
                                }`}
                              >
                                <div className="flex items-start gap-2 min-w-0">
                                  {done ? (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                  ) : (
                                    <PlayCircle
                                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                                        isCurrent ? 'text-violet-600' : 'text-slate-400'
                                      }`}
                                    />
                                  )}
                                  <div className="min-w-0 space-y-0.5">
                                    <p className="truncate">{lesson.title}</p>
                                    {lesson.linkedTest && (
                                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-violet-700">
                                        <Zap className="w-3 h-3" />
                                        <span className="truncate">Test: {lesson.linkedTest.title}</span>
                                      </span>
                                    )}
                                  </div>
                                </div>
                                {lesson.durationLabel && (
                                  <span className="text-[10px] text-slate-400 shrink-0 mt-0.5">
                                    {lesson.durationLabel}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : !user ? (
                <div className="bg-slate-900 rounded-2xl border border-slate-800 p-8 text-center space-y-4 text-white">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center mx-auto">
                    <Lock className="w-6 h-6" />
                  </div>
                  <h3 className="text-base sm:text-lg font-black">
                    In-Browser Python IDE Locked
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300 max-w-sm mx-auto">
                    Sign in with your Google email ID to unlock starter code files, run Python in your browser, and save your work to the cloud.
                  </p>
                </div>
              ) : isCourseLockedForStudent ? (
                <div className="bg-slate-900 rounded-2xl border border-slate-800 p-8 text-center space-y-4 text-white">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 flex items-center justify-center mx-auto">
                    <Lock className="w-6 h-6" />
                  </div>
                  <h3 className="text-base sm:text-lg font-black">
                    Enroll to Unlock Starter Code &amp; Cloud IDE
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300 max-w-sm mx-auto">
                    Click &ldquo;Enroll Now to Unlock&rdquo; to access this course&rsquo;s Python starter notebooks, save progress, and sync projects.
                  </p>
                </div>
              ) : (
                <PythonWorkspaceIDE
                  title={activeLesson.title}
                  files={files}
                  onFilesChange={(next) => {
                    setFiles(next);
                    setDirty(true);
                  }}
                  onSaveCloud={handleSaveCloud}
                  savingCloud={savingCloud}
                  hasUnsavedChanges={dirty}
                  canSaveCloud={Boolean(user)}
                  colabUrl={activeLesson.colabUrl}
                  onResetStarter={() => {
                    setFiles(activeLesson.starterCodeJson || DEFAULT_PLAYGROUND_FILES);
                    setDirty(true);
                  }}
                  extraActionButton={
                    <button
                      type="button"
                      onClick={() => void handleSaveLessonAsProject()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-900/60 hover:bg-emerald-800 border border-emerald-700/60 text-emerald-200 text-xs font-bold cursor-pointer"
                      title="Save this code as a standalone GitHub-syncable project in My Projects"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Save as Project</span>
                    </button>
                  }
                />
              )}
            </div>
          </div>
        ) : (
          /* Standalone Project IDE OR Free Playground */
          <PythonWorkspaceIDE
            title={project ? project.title : 'Python Quick Sandbox'}
            files={files}
            onFilesChange={(next) => {
              setFiles(next);
              setDirty(true);
            }}
            onSaveCloud={handleSaveCloud}
            savingCloud={savingCloud}
            hasUnsavedChanges={dirty}
            canSaveCloud={true}
            onSyncGithub={project ? handleSyncGithub : undefined}
            syncingGithub={syncingGithub}
            githubStatusText={githubStatusText}
          />
        )}
      </main>

      <PaymentModal
        isOpen={showCoursePaymentModal}
        onClose={() => setShowCoursePaymentModal(false)}
        selectedPlan={(() => {
          if (isJamCourse) {
            return getPlan('jam-lectures-combo-pass', {
              id: 'jam-lectures-combo-pass',
              name: 'IIT JAM Complete Combo — Video Lectures + Test Series',
              price: 299,
              originalPrice: 1499,
              discountBadge: '80% OFF - Lectures + Tests',
              durationDays: 365,
              popular: true,
              features: [
                'All IIT JAM Video Lectures (Live & Upcoming Modules)',
                'All Authentic IIT JAM CBT Mock Tests (MCQ + MSQ + NAT)',
                'Linked Topic Practice Tests & Mistake Notebook',
                '1 Full Year Unlimited Access',
              ],
            });
          }
          const dynamicSkillPlanId = course?.slug ? `skill-${course.slug}` : 'skill-python-basic';
          const resolvedSkillPlanId =
            course?.track === 'SCHOOL_COLLEGE'
              ? 'class-12-pcm-pass'
              : course?.slug === 'python-basic'
              ? 'skill-python-basic'
              : dynamicSkillPlanId;
          return getPlan(resolvedSkillPlanId, {
            id: resolvedSkillPlanId,
            name: `${course?.title || 'Python Basic'} — Course & Coding Lab`,
            price: skillCourseLivePrice || 299,
            originalPrice: 999,
            discountBadge: '70% OFF - Course Special',
            durationDays: 365,
            popular: true,
            features: [
              `Full ${course?.title || 'Course'} Video Lectures & Guided Modules`,
              'In-Browser Python IDE & Cloud Project Sync',
              'Interactive Lesson Quizzes & Starter Notebooks',
              '1 Full Year Unlimited Access',
            ],
          });
        })()}
        onSuccess={() => {
          setShowCoursePaymentModal(false);
          if (slug) {
            void fetchCourseBySlugApi(slug).then((refreshed) => {
              setCourse(refreshed.course);
              setEnrollment(refreshed.enrollment || null);
              setRequiresEnrollment(Boolean(refreshed.requiresEnrollment));
              setRequiresSubscription(Boolean(refreshed.requiresSubscription));
              setProgressByLesson(refreshed.progressByLesson || {});
              setStatusMessage('Course unlocked! All lectures, quizzes, and coding labs are now available.');
            });
          }
        }}
      />
    </div>
  );
}
