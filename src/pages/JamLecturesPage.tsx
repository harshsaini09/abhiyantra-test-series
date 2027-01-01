import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  Layers,
  Loader2,
  Lock,
  PlayCircle,
  Plus,
  Save,
  Settings2,
  Sparkles,
  Trash2,
  Video,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import { CourseCardsSkeleton } from '../components/MobileSkeletons';
import { DirectYoutubeUploadButton, YoutubeChannelBanner } from '../components/DirectYoutubeUploader';
import { useAuth } from '../context/AuthContext';
import { hasExamPassAccess, hasJamLecturesAccess } from '../utils/passAccess';
import { useLivePlanCatalog } from '../utils/useLivePlans';

const PaymentModal = lazy(() =>
  import('../components/PaymentModal').then((m) => ({ default: m.PaymentModal }))
);
import {
  createCourseApi,
  createLessonApi,
  createModuleApi,
  deleteCourseApi,
  deleteLessonApi,
  deleteModuleApi,
  fetchCourseBySlugApi,
  fetchCoursesApi,
  fetchJamLinkableTestsApi,
  getCachedCourses,
  updateCourseApi,
  updateLessonApi,
  updateModuleApi,
  type CourseSummary,
  type FullCourseDetail,
  type LinkedTestSummary,
} from '../utils/coursesApi';

function extractYoutubeVideoId(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const m = trimmed.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

interface JamLessonDraft {
  title: string;
  youtubeUrl: string;
  durationLabel: string;
  description: string;
  linkedTestId: string;
}

const DEFAULT_JAM_LESSON: JamLessonDraft = {
  title: '',
  youtubeUrl: '',
  durationLabel: '',
  description: '',
  linkedTestId: '',
};

export default function JamLecturesPage() {
  const { user, targetExam } = useAuth();
  const isTeacherOrAdmin =
    user?.role === 'ADMIN' ||
    user?.role === 'TEACHER' ||
    ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user?.email?.toLowerCase() || '');

  const isJamEligible =
    isTeacherOrAdmin ||
    user?.targetExam === 'IIT_JAM' ||
    !user;
  const hasJamCombo = isTeacherOrAdmin || hasJamLecturesAccess(user);
  const hasJamTestsOnly = Boolean(user && !hasJamCombo && hasExamPassAccess(user, 'IIT_JAM'));
  const [showComboModal, setShowComboModal] = useState(false);

  const managerRef = useRef<HTMLElement | null>(null);
  const location = useLocation();
  const [ytConnected, setYtConnected] = useState(false);
  const [courses, setCourses] = useState<CourseSummary[]>(() => getCachedCourses('IIT_JAM') || []);
  const [loading, setLoading] = useState(() => !(getCachedCourses('IIT_JAM')?.length));
  const [linkableTests, setLinkableTests] = useState<LinkedTestSummary[]>([]);
  const [loadingTests, setLoadingTests] = useState(false);

  const [showBuilder, setShowBuilder] = useState(false);
  const [builderMode, setBuilderMode] = useState<'create' | 'edit'>('create');

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (isTeacherOrAdmin && (params.get('yt_connected') || params.get('yt_error'))) {
      setShowBuilder(true);
    }
  }, [isTeacherOrAdmin, location.search]);

  // Create New IIT JAM Subject / Lecture Series
  const [newTitle, setNewTitle] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newCategory, setNewCategory] = useState('Mathematics (IIT JAM)');
  const [newIsFree, setNewIsFree] = useState(true);
  const [creatingCourse, setCreatingCourse] = useState(false);
  const { planMap, getPlan } = useLivePlanCatalog();
  const jamTestsLivePrice = planMap['jam-complete-pass']?.price ?? 99;
  const jamComboLivePrice = planMap['jam-lectures-combo-pass']?.price ?? 299;

  // Edit Existing Course State (pre-filled)
  const [managedCourse, setManagedCourse] = useState<FullCourseDetail | null>(null);
  const [loadingCourseDetail, setLoadingCourseDetail] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editSubtitle, setEditSubtitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCategory, setEditCategory] = useState('Mathematics (IIT JAM)');
  const [editPublished, setEditPublished] = useState(true);
  const [editIsFree, setEditIsFree] = useState(true);
  const [savingCourseDetails, setSavingCourseDetails] = useState(false);

  // Units & Lectures Organizer
  const [moduleTitle, setModuleTitle] = useState('');
  const [addingModule, setAddingModule] = useState(false);
  const [editingModuleTitles, setEditingModuleTitles] = useState<Record<string, string>>({});
  const [savingModuleId, setSavingModuleId] = useState<string | null>(null);
  const [confirmDeleteModuleId, setConfirmDeleteModuleId] = useState<string | null>(null);
  const [deletingModuleId, setDeletingModuleId] = useState<string | null>(null);

  const [lessonForms, setLessonForms] = useState<Record<string, JamLessonDraft>>({});
  const [addingLessonModuleId, setAddingLessonModuleId] = useState<string | null>(null);
  const [editingLessons, setEditingLessons] = useState<Record<string, JamLessonDraft>>({});
  const [savingLessonId, setSavingLessonId] = useState<string | null>(null);
  const [confirmDeleteLessonId, setConfirmDeleteLessonId] = useState<string | null>(null);
  const [deletingLessonId, setDeletingLessonId] = useState<string | null>(null);

  const [builderStatus, setBuilderStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteCourseId, setConfirmDeleteCourseId] = useState<string | null>(null);
  const [deletingCourseId, setDeletingCourseId] = useState<string | null>(null);
  const [courseActionError, setCourseActionError] = useState<string | null>(null);

  const loadCourses = async () => {
    if (!isJamEligible) {
      setCourses([]);
      setLoading(false);
      return;
    }
    try {
      if (courses.length === 0) setLoading(true);
      const list = await fetchCoursesApi('IIT_JAM', isTeacherOrAdmin);
      setCourses(list);
    } catch {
      if (courses.length === 0) setCourses([]);
    } finally {
      setLoading(false);
    }
  };

  const loadLinkableTests = async () => {
    if (!isTeacherOrAdmin) return;
    try {
      setLoadingTests(true);
      const list = await fetchJamLinkableTestsApi();
      setLinkableTests(list);
    } catch {
      setLinkableTests([]);
    } finally {
      setLoadingTests(false);
    }
  };

  useEffect(() => {
    void loadCourses();
  }, [isTeacherOrAdmin, user?.id, user?.targetExam, targetExam]);

  useEffect(() => {
    if (isTeacherOrAdmin && showBuilder && linkableTests.length === 0 && !loadingTests) {
      void loadLinkableTests();
    }
  }, [isTeacherOrAdmin, showBuilder]);

  const hydrateCourseEditor = (course: FullCourseDetail) => {
    setManagedCourse(course);
    setEditTitle(course.title || '');
    setEditSubtitle(course.subtitle || '');
    setEditDescription(course.description || '');
    setEditCategory(course.category || 'Mathematics (IIT JAM)');
    setEditPublished(Boolean(course.isPublished));
    setEditIsFree(Boolean(course.isFree));

    const modMap: Record<string, string> = {};
    const lessonMap: Record<string, JamLessonDraft> = {};
    for (const m of course.modules || []) {
      modMap[m.id] = m.title || '';
      for (const l of m.lessons || []) {
        lessonMap[l.id] = {
          title: l.title || '',
          youtubeUrl: l.youtubeUrl || '',
          durationLabel: l.durationLabel || '',
          description: l.description || '',
          linkedTestId: l.linkedTestId || l.linkedTest?.id || '',
        };
      }
    }
    setEditingModuleTitles(modMap);
    setEditingLessons(lessonMap);
    setConfirmDeleteModuleId(null);
    setConfirmDeleteLessonId(null);
  };

  const openManageCourse = async (slug: string, preserveNotice = false) => {
    try {
      setLoadingCourseDetail(true);
      setBuilderMode('edit');
      setShowBuilder(true);
      if (!preserveNotice) setBuilderStatus(null);
      if (linkableTests.length === 0) void loadLinkableTests();
      window.setTimeout(() => managerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
      const res = await fetchCourseBySlugApi(slug);
      hydrateCourseEditor(res.course);
    } catch (err: any) {
      setBuilderStatus({ type: 'err', text: err?.message || 'Failed to load IIT JAM lecture series.' });
    } finally {
      setLoadingCourseDetail(false);
    }
  };

  const handleOpenCreatePanel = () => {
    setManagedCourse(null);
    setBuilderMode('create');
    setShowBuilder(true);
    setBuilderStatus(null);
    window.setTimeout(() => managerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    try {
      setCreatingCourse(true);
      setBuilderStatus(null);
      const res = await createCourseApi({
        title: newTitle.trim(),
        subtitle: newSubtitle.trim() || undefined,
        description: newDescription.trim() || undefined,
        track: 'IIT_JAM',
        category: newCategory.trim() || 'IIT JAM Video Lectures',
        level: 'IIT JAM',
        isFree: newIsFree,
      });
      setNewTitle('');
      setNewSubtitle('');
      setNewDescription('');
      setBuilderStatus({
        type: 'ok',
        text: `Created "${res.course.title}". Add units & Unlisted YouTube lectures, and link matching IIT JAM tests below.`,
      });
      await loadCourses();
      await openManageCourse(res.course.slug, true);
    } catch (err: any) {
      setBuilderStatus({ type: 'err', text: err?.message || 'Failed to create IIT JAM lecture course.' });
    } finally {
      setCreatingCourse(false);
    }
  };

  const handleSaveCourseDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managedCourse || !editTitle.trim()) return;
    try {
      setSavingCourseDetails(true);
      setBuilderStatus(null);
      await updateCourseApi(managedCourse.id, {
        title: editTitle.trim(),
        subtitle: editSubtitle.trim(),
        description: editDescription.trim(),
        category: editCategory.trim() || 'IIT JAM Video Lectures',
        isPublished: editPublished,
        isFree: editIsFree,
      });
      setBuilderStatus({ type: 'ok', text: `Saved course details for "${editTitle.trim()}".` });
      await Promise.all([loadCourses(), openManageCourse(managedCourse.slug, true)]);
    } catch (err: any) {
      setBuilderStatus({ type: 'err', text: err?.message || 'Failed to save course details.' });
    } finally {
      setSavingCourseDetails(false);
    }
  };

  const handleAddModule = async () => {
    if (!managedCourse || !moduleTitle.trim()) return;
    try {
      setAddingModule(true);
      setBuilderStatus(null);
      await createModuleApi(managedCourse.id, { title: moduleTitle.trim() });
      setModuleTitle('');
      setBuilderStatus({ type: 'ok', text: 'Unit / Chapter added. Now add video lectures & link tests inside it.' });
      await Promise.all([openManageCourse(managedCourse.slug, true), loadCourses()]);
    } catch (err: any) {
      setBuilderStatus({ type: 'err', text: err?.message || 'Failed to add unit.' });
    } finally {
      setAddingModule(false);
    }
  };

  const handleRenameModule = async (moduleId: string) => {
    if (!managedCourse) return;
    const nextTitle = (editingModuleTitles[moduleId] || '').trim();
    if (!nextTitle) return;
    try {
      setSavingModuleId(moduleId);
      setBuilderStatus(null);
      await updateModuleApi(moduleId, { title: nextTitle });
      setBuilderStatus({ type: 'ok', text: 'Updated unit title.' });
      await Promise.all([openManageCourse(managedCourse.slug, true), loadCourses()]);
    } catch (err: any) {
      setBuilderStatus({ type: 'err', text: err?.message || 'Failed to update unit.' });
    } finally {
      setSavingModuleId(null);
    }
  };

  const handleDeleteModule = async (moduleId: string) => {
    if (!managedCourse) return;
    try {
      setDeletingModuleId(moduleId);
      setBuilderStatus(null);
      await deleteModuleApi(moduleId);
      setConfirmDeleteModuleId(null);
      setBuilderStatus({ type: 'ok', text: 'Unit and its lectures deleted.' });
      await Promise.all([openManageCourse(managedCourse.slug, true), loadCourses()]);
    } catch (err: any) {
      setBuilderStatus({ type: 'err', text: err?.message || 'Failed to delete unit.' });
    } finally {
      setDeletingModuleId(null);
    }
  };

  const handleAddLesson = async (moduleId: string) => {
    if (!managedCourse) return;
    const form = lessonForms[moduleId] || DEFAULT_JAM_LESSON;
    if (!form.title.trim()) return;
    try {
      setAddingLessonModuleId(moduleId);
      setBuilderStatus(null);
      await createLessonApi(moduleId, {
        title: form.title.trim(),
        youtubeUrl: form.youtubeUrl.trim() || undefined,
        durationLabel: form.durationLabel.trim() || undefined,
        description: form.description.trim() || undefined,
        hasCompiler: false,
        linkedTestId: form.linkedTestId || null,
      });
      setLessonForms((prev) => ({ ...prev, [moduleId]: { ...DEFAULT_JAM_LESSON } }));
      setBuilderStatus({
        type: 'ok',
        text: form.linkedTestId
          ? 'Video lecture added & linked to Test Series practice paper!'
          : 'Video lecture added.',
      });
      await Promise.all([openManageCourse(managedCourse.slug, true), loadCourses()]);
    } catch (err: any) {
      setBuilderStatus({ type: 'err', text: err?.message || 'Failed to add lecture.' });
    } finally {
      setAddingLessonModuleId(null);
    }
  };

  const handleSaveLesson = async (lessonId: string) => {
    if (!managedCourse) return;
    const draft = editingLessons[lessonId];
    if (!draft || !draft.title.trim()) return;
    try {
      setSavingLessonId(lessonId);
      setBuilderStatus(null);
      await updateLessonApi(lessonId, {
        title: draft.title.trim(),
        youtubeUrl: draft.youtubeUrl.trim() || null,
        durationLabel: draft.durationLabel.trim() || null,
        description: draft.description.trim() || '',
        hasCompiler: false,
        linkedTestId: draft.linkedTestId || null,
      });
      setBuilderStatus({ type: 'ok', text: `Saved lecture "${draft.title.trim()}".` });
      await Promise.all([openManageCourse(managedCourse.slug, true), loadCourses()]);
    } catch (err: any) {
      setBuilderStatus({ type: 'err', text: err?.message || 'Failed to update lecture.' });
    } finally {
      setSavingLessonId(null);
    }
  };

  const handleDeleteLesson = async (lessonId: string) => {
    if (!managedCourse) return;
    try {
      setDeletingLessonId(lessonId);
      setBuilderStatus(null);
      await deleteLessonApi(lessonId);
      setConfirmDeleteLessonId(null);
      setBuilderStatus({ type: 'ok', text: 'Lecture removed.' });
      await Promise.all([openManageCourse(managedCourse.slug, true), loadCourses()]);
    } catch (err: any) {
      setBuilderStatus({ type: 'err', text: err?.message || 'Failed to delete lecture.' });
    } finally {
      setDeletingLessonId(null);
    }
  };

  const handleDeleteCourse = async (course: CourseSummary) => {
    try {
      setDeletingCourseId(course.id);
      setCourseActionError(null);
      await deleteCourseApi(course.id);
      setConfirmDeleteCourseId(null);
      if (managedCourse?.id === course.id) {
        setManagedCourse(null);
        setShowBuilder(false);
      }
      await loadCourses();
    } catch (err: any) {
      setCourseActionError(err?.message || 'Failed to delete IIT JAM lecture course.');
    } finally {
      setDeletingCourseId(null);
    }
  };

  const totalLessonsCount = useMemo(
    () => courses.reduce((acc, c) => acc + (c.lessonCount || 0), 0),
    [courses]
  );
  const totalLinkedTestsCount = useMemo(
    () => courses.reduce((acc, c) => acc + (c.linkedTestCount || 0), 0),
    [courses]
  );

  if (!isJamEligible) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <Navbar portalOverride="COMPETITIVE" />
        <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-14">
          <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-4 shadow-sm">
            <div className="w-14 h-14 rounded-2xl bg-violet-100 text-violet-700 flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" />
            </div>
            <h1 className="text-xl font-black text-slate-900">IIT JAM Video Lectures Only</h1>
            <p className="text-sm text-slate-600">
              Yeh Video Lecture &amp; Linked Practice Test section sirf <strong>IIT JAM</strong> students ke liye hai.
              Aap apna active exam track Settings mein switch kar sakte hain ya apne dashboard par wapas ja sakte hain.
            </p>
            <Link
              to="/"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 transition"
            >
              <span>Back to Home Dashboard</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar portalOverride="COMPETITIVE" />

      {/* Header */}
      <section className="bg-gradient-to-br from-violet-950 via-indigo-950 to-slate-900 text-white border-b border-violet-800/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-11">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="max-w-2xl space-y-2.5">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-500/20 border border-violet-400/30 text-violet-200 text-xs font-bold uppercase tracking-wider">
                <GraduationCap className="w-3.5 h-3.5" />
                <span>IIT JAM Exclusive • Lectures + Linked Practice</span>
              </span>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
                IIT JAM Video Lectures &amp; Topic Tests
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Recorded concept lectures dekhein aur har lecture ke theek niche usse linked official{' '}
                <strong>Test Series</strong> paper 1-tap mein attempt karein.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-bold">
                <span className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/15">
                  {courses.length} Subject {courses.length === 1 ? 'Series' : 'Series'}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/15">
                  {totalLessonsCount} Video Lectures
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-violet-500/25 border border-violet-400/30 text-violet-100">
                  ⚡ {totalLinkedTestsCount} Linked Practice Tests
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                to="/test-series"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-violet-50 text-violet-950 text-xs sm:text-sm font-black shadow-md transition"
              >
                <Layers className="w-4 h-4" />
                <span>Open IIT JAM Test Series</span>
              </Link>
              {isTeacherOrAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    if (showBuilder && builderMode === 'create') {
                      setShowBuilder(false);
                    } else {
                      handleOpenCreatePanel();
                    }
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs sm:text-sm font-black shadow-md transition cursor-pointer"
                >
                  <Wrench className="w-4 h-4" />
                  <span>{showBuilder && builderMode === 'create' ? 'Close Panel' : '+ New Lecture Series'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-7 space-y-7">
        {/* IIT JAM Subscription Plans Banner (₹299 Lectures + Tests Combo vs ₹99 Tests Only) */}
        {!hasJamCombo && (
          <section className="bg-gradient-to-r from-violet-50 via-white to-indigo-50 border border-violet-200 rounded-3xl p-4 sm:p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-800 text-[10px] font-extrabold uppercase tracking-wider">
                <Sparkles className="w-3 h-3" />
                {hasJamTestsOnly ? `₹${jamTestsLivePrice} Test Series Active • Upgrade Option` : 'IIT JAM Dual Pass Options'}
              </span>
              <h2 className="text-sm sm:text-base font-black text-slate-900">
                IIT JAM Video Lectures + Test Series Combo (<span className="text-violet-700">₹{jamComboLivePrice}</span>) · or Test Series Only (<span className="text-indigo-700">₹{jamTestsLivePrice}</span>)
              </h2>
              <p className="text-xs text-slate-600 max-w-2xl">
                {hasJamTestsOnly
                  ? `Aapke paas abhi ₹${jamTestsLivePrice} Test Series Pass hai. Live aur upcoming IIT JAM video lectures unlock karne ke liye ₹${jamComboLivePrice} Complete Combo par upgrade karein.`
                  : `Sirf mock tests ke liye ₹${jamTestsLivePrice} Test Series Pass lein, ya Video Lectures (live + upcoming) + saare mock tests ek saath lene ke liye ₹${jamComboLivePrice} Combo Pass choose karein.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {user ? (
                <button
                  type="button"
                  onClick={() => setShowComboModal(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black shadow-md shadow-violet-600/20 cursor-pointer transition"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{hasJamTestsOnly ? `Upgrade to Combo (₹${jamComboLivePrice})` : `Unlock Lectures + Tests (₹${jamComboLivePrice})`}</span>
                </button>
              ) : (
                <Link
                  to="/pricing?exam=IIT_JAM"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black shadow-md shadow-violet-600/20 transition"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>View ₹{jamTestsLivePrice} / ₹{jamComboLivePrice} Plans</span>
                </Link>
              )}
              {!hasJamTestsOnly && (
                <Link
                  to="/test-series?exam=IIT_JAM"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-bold transition"
                >
                  <span>Tests Only (₹{jamTestsLivePrice})</span>
                </Link>
              )}
            </div>
          </section>
        )}

        {/* Teacher / Admin Organizer Panel */}
        {isTeacherOrAdmin && showBuilder && (
          <section
            ref={managerRef}
            className="bg-white rounded-3xl border border-violet-200 p-5 sm:p-6 shadow-md space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
                  <Video className="w-5 h-5 text-violet-600" />
                  <span>
                    {builderMode === 'edit' && managedCourse
                      ? `Manage IIT JAM Lectures: ${managedCourse.title}`
                      : 'Create IIT JAM Subject / Lecture Series'}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Paste Unlisted YouTube links aur har lecture ke saath Test Series mein bana hua official IIT JAM test link karein.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {builderMode === 'edit' && (
                  <button
                    type="button"
                    onClick={handleOpenCreatePanel}
                    className="px-3 py-1.5 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-800 text-xs font-bold cursor-pointer"
                  >
                    + New Series
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowBuilder(false)}
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                  title="Close organizer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {isTeacherOrAdmin && (
              <YoutubeChannelBanner
                returnPath="/jam/lectures"
                onStatusChange={(s) => setYtConnected(Boolean(s?.connected))}
              />
            )}

            {builderStatus && (
              <div
                className={`px-4 py-2.5 rounded-xl text-xs font-semibold border ${
                  builderStatus.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                {builderStatus.text}
              </div>
            )}

            {builderMode === 'create' ? (
              <form onSubmit={handleCreateCourse} className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Subject / Series Title
                  </label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g., Linear Algebra — Complete IIT JAM Foundation"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold focus:ring-2 focus:ring-violet-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Subject Tag / Paper
                  </label>
                  <input
                    type="text"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    placeholder="e.g., Mathematics (IIT JAM) / Physics / Chemistry"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold focus:ring-2 focus:ring-violet-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Short Subtitle
                  </label>
                  <input
                    type="text"
                    value={newSubtitle}
                    onChange={(e) => setNewSubtitle(e.target.value)}
                    placeholder="e.g., Recorded concept classes + linked practice DPPs"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold focus:ring-2 focus:ring-violet-500 outline-none"
                  />
                </div>
                <div className="flex items-end">
                  <label className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer text-xs font-bold text-slate-700">
                    <input
                      type="checkbox"
                      checked={!newIsFree}
                      onChange={(e) => setNewIsFree(!e.target.checked)}
                      className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                    />
                    <span>Requires ₹{jamComboLivePrice} IIT JAM Lectures + Tests Combo (Uncheck = Free for all IIT JAM students)</span>
                  </label>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Description (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder="Syllabus covered, target exam tips, aur practice test guide..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-violet-500 outline-none"
                  />
                </div>
                <div className="md:col-span-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={creatingCourse}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black cursor-pointer disabled:opacity-60"
                  >
                    {creatingCourse ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    <span>Create &amp; Add Video Lectures</span>
                  </button>
                </div>
              </form>
            ) : loadingCourseDetail ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs font-bold text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-violet-600" />
                <span>Loading IIT JAM lectures &amp; linkable tests...</span>
              </div>
            ) : managedCourse ? (
              <div className="space-y-6">
                {/* Pre-filled Course Metadata */}
                <form
                  onSubmit={handleSaveCourseDetails}
                  className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="text-xs font-black uppercase tracking-wider text-slate-500">
                      1. Series Details (Pre-filled)
                    </p>
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={!editIsFree}
                          onChange={(e) => setEditIsFree(!e.target.checked)}
                          className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                        />
                        <span>Lock behind ₹{jamComboLivePrice} Combo Pass</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editPublished}
                          onChange={(e) => setEditPublished(e.target.checked)}
                          className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                        />
                        <span>Published (Visible to IIT JAM Students)</span>
                      </label>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Title</label>
                      <input
                        type="text"
                        required
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Subject Tag</label>
                      <input
                        type="text"
                        value={editCategory}
                        onChange={(e) => setEditCategory(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Subtitle</label>
                      <input
                        type="text"
                        value={editSubtitle}
                        onChange={(e) => setEditSubtitle(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Description</label>
                      <textarea
                        rows={2}
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <Link
                      to={`/jam/lectures/${managedCourse.slug}`}
                      className="text-xs font-bold text-violet-700 hover:underline"
                    >
                      Open Student Lecture View →
                    </Link>
                    <button
                      type="submit"
                      disabled={savingCourseDetails}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      {savingCourseDetails ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      <span>Save Series Details</span>
                    </button>
                  </div>
                </form>

                {/* Add Unit / Chapter */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-black uppercase tracking-wider text-slate-500">
                      2. Units, Unlisted Videos &amp; Linked Practice Tests ({managedCourse.modules.length} Units)
                    </p>
                    <button
                      type="button"
                      onClick={() => void loadLinkableTests()}
                      className="text-[11px] font-bold text-violet-700 hover:text-violet-900 cursor-pointer"
                    >
                      {loadingTests ? 'Refreshing tests...' : `↻ Refresh JAM Tests (${linkableTests.length})`}
                    </button>
                  </div>

                  <div className="flex flex-wrap sm:flex-nowrap gap-2">
                    <input
                      type="text"
                      value={moduleTitle}
                      onChange={(e) => setModuleTitle(e.target.value)}
                      placeholder="New Unit Title (e.g., Unit 1: Vector Spaces & Linear Maps)"
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddModule()}
                      disabled={addingModule}
                      className="shrink-0 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      {addingModule ? 'Adding...' : '+ Add Unit'}
                    </button>
                  </div>

                  {managedCourse.modules.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3">
                      Add your first unit above, then upload Unlisted YouTube lecture links and attach matching IIT JAM tests inside it.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {managedCourse.modules.map((mod) => {
                        const newDraft = lessonForms[mod.id] || DEFAULT_JAM_LESSON;
                        const newYoutubeId = extractYoutubeVideoId(newDraft.youtubeUrl);

                        return (
                          <div key={mod.id} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5">
                            {/* Unit Header */}
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={editingModuleTitles[mod.id] ?? mod.title}
                                onChange={(e) =>
                                  setEditingModuleTitles((prev) => ({ ...prev, [mod.id]: e.target.value }))
                                }
                                className="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-extrabold text-slate-800"
                              />
                              <button
                                type="button"
                                onClick={() => void handleRenameModule(mod.id)}
                                disabled={savingModuleId === mod.id}
                                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                              >
                                {savingModuleId === mod.id ? 'Saving...' : 'Save Unit'}
                              </button>
                              {confirmDeleteModuleId === mod.id ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteModule(mod.id)}
                                    disabled={deletingModuleId === mod.id}
                                    className="px-2.5 py-1.5 rounded-xl bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                                  >
                                    {deletingModuleId === mod.id ? '...' : 'Confirm Delete'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteModuleId(null)}
                                    className="px-2 py-1.5 rounded-xl bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteModuleId(mod.id)}
                                  className="p-1.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  title="Delete unit"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            {/* Pre-filled Existing Lectures */}
                            {mod.lessons.length > 0 && (
                              <div className="space-y-2.5">
                                {mod.lessons.map((lesson, idx) => {
                                  const draft = editingLessons[lesson.id] || {
                                    title: lesson.title || '',
                                    youtubeUrl: lesson.youtubeUrl || '',
                                    durationLabel: lesson.durationLabel || '',
                                    description: lesson.description || '',
                                    linkedTestId: lesson.linkedTestId || lesson.linkedTest?.id || '',
                                  };
                                  const validYtId = extractYoutubeVideoId(draft.youtubeUrl);

                                  return (
                                    <div
                                      key={lesson.id}
                                      className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-[11px] font-black text-violet-700">
                                          Lecture {idx + 1}
                                        </span>
                                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold">
                                          {validYtId ? (
                                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                                              ✓ Unlisted ID: {validYtId}
                                            </span>
                                          ) : (
                                            <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">
                                              No YouTube Video Yet
                                            </span>
                                          )}
                                          {draft.linkedTestId && (
                                            <span className="px-2 py-0.5 rounded-full bg-violet-50 text-violet-700">
                                              ⚡ Practice Test Linked
                                            </span>
                                          )}
                                        </div>
                                      </div>

                                      <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                                        <input
                                          type="text"
                                          value={draft.title}
                                          onChange={(e) =>
                                            setEditingLessons((prev) => ({
                                              ...prev,
                                              [lesson.id]: { ...draft, title: e.target.value },
                                            }))
                                          }
                                          placeholder="Lecture Title"
                                          className="md:col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
                                        />
                                        <input
                                          type="text"
                                          value={draft.youtubeUrl}
                                          onChange={(e) =>
                                            setEditingLessons((prev) => ({
                                              ...prev,
                                              [lesson.id]: { ...draft, youtubeUrl: e.target.value },
                                            }))
                                          }
                                          placeholder="Unlisted YouTube Link / ID"
                                          className="md:col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
                                        />
                                        <input
                                          type="text"
                                          value={draft.durationLabel}
                                          onChange={(e) =>
                                            setEditingLessons((prev) => ({
                                              ...prev,
                                              [lesson.id]: { ...draft, durationLabel: e.target.value },
                                            }))
                                          }
                                          placeholder="Duration (e.g. 42 min)"
                                          className="md:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                                        />
                                      </div>

                                      <DirectYoutubeUploadButton
                                        lectureTitle={draft.title}
                                        lectureDescription={draft.description}
                                        channelConnected={ytConnected}
                                        onUploaded={(ytUrl, _vidId, detectedDur) =>
                                          setEditingLessons((prev) => ({
                                            ...prev,
                                            [lesson.id]: {
                                              ...draft,
                                              youtubeUrl: ytUrl,
                                              durationLabel: draft.durationLabel || detectedDur || '',
                                            },
                                          }))
                                        }
                                      />

                                      {/* Linked IIT JAM Practice Test Selector */}
                                      <div className="rounded-xl bg-violet-50/70 border border-violet-200 p-2.5 space-y-1">
                                        <label className="block text-[10px] font-black uppercase tracking-wider text-violet-800">
                                          ⚡ Linked IIT JAM Test Series Paper (Shown Right Below Video)
                                        </label>
                                        <select
                                          value={draft.linkedTestId}
                                          onChange={(e) =>
                                            setEditingLessons((prev) => ({
                                              ...prev,
                                              [lesson.id]: { ...draft, linkedTestId: e.target.value },
                                            }))
                                          }
                                          className="w-full px-2.5 py-1.5 rounded-lg border border-violet-200 bg-white text-xs font-semibold text-slate-800"
                                        >
                                          <option value="">-- No Linked Test --</option>
                                          {linkableTests.map((t) => (
                                            <option key={t.id} value={t.id}>
                                              {t.title} ({t.totalQuestions} Qs • {t.totalMarks} Marks • {t.durationMinutes}m •{' '}
                                              {t.isFree ? 'Free' : 'JAM Pass'})
                                            </option>
                                          ))}
                                        </select>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-2">
                                        <input
                                          type="text"
                                          value={draft.description}
                                          onChange={(e) =>
                                            setEditingLessons((prev) => ({
                                              ...prev,
                                              [lesson.id]: { ...draft, description: e.target.value },
                                            }))
                                          }
                                          placeholder="Lecture notes / topics covered..."
                                          className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => void handleSaveLesson(lesson.id)}
                                          disabled={savingLessonId === lesson.id}
                                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                                        >
                                          {savingLessonId === lesson.id ? (
                                            <Loader2 className="w-3 h-3 animate-spin" />
                                          ) : (
                                            <Save className="w-3 h-3" />
                                          )}
                                          <span>Save Lecture</span>
                                        </button>
                                        {confirmDeleteLessonId === lesson.id ? (
                                          <div className="flex items-center gap-1">
                                            <button
                                              type="button"
                                              onClick={() => void handleDeleteLesson(lesson.id)}
                                              disabled={deletingLessonId === lesson.id}
                                              className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                                            >
                                              {deletingLessonId === lesson.id ? '...' : 'Confirm'}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setConfirmDeleteLessonId(null)}
                                              className="px-2 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold cursor-pointer"
                                            >
                                              Cancel
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteLessonId(lesson.id)}
                                            className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                            title="Delete lecture"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {/* Add New Lecture Form */}
                            <div className="rounded-xl border border-dashed border-violet-300 bg-violet-50/40 p-3 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-[11px] font-extrabold text-violet-900">
                                  + Add New Unlisted YouTube Lecture to "{mod.title}"
                                </p>
                                {newYoutubeId && (
                                  <span className="text-[10px] font-bold text-emerald-700">
                                    ✓ Video ID: {newYoutubeId}
                                  </span>
                                )}
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                                <input
                                  type="text"
                                  value={newDraft.title}
                                  onChange={(e) =>
                                    setLessonForms((prev) => ({
                                      ...prev,
                                      [mod.id]: { ...newDraft, title: e.target.value },
                                    }))
                                  }
                                  placeholder="Lecture Title (e.g., 01. Rank & Nullity Theorem)"
                                  className="md:col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                                />
                                <input
                                  type="text"
                                  value={newDraft.youtubeUrl}
                                  onChange={(e) =>
                                    setLessonForms((prev) => ({
                                      ...prev,
                                      [mod.id]: { ...newDraft, youtubeUrl: e.target.value },
                                    }))
                                  }
                                  placeholder="Unlisted YouTube Link (https://youtu.be/...)"
                                  className="md:col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                                />
                                <input
                                  type="text"
                                  value={newDraft.durationLabel}
                                  onChange={(e) =>
                                    setLessonForms((prev) => ({
                                      ...prev,
                                      [mod.id]: { ...newDraft, durationLabel: e.target.value },
                                    }))
                                  }
                                  placeholder="Duration (e.g. 40 min)"
                                  className="md:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                                />
                              </div>

                              <DirectYoutubeUploadButton
                                lectureTitle={newDraft.title}
                                lectureDescription={newDraft.description}
                                channelConnected={ytConnected}
                                onUploaded={(ytUrl, _vidId, detectedDur) =>
                                  setLessonForms((prev) => ({
                                    ...prev,
                                    [mod.id]: {
                                      ...newDraft,
                                      youtubeUrl: ytUrl,
                                      durationLabel: newDraft.durationLabel || detectedDur || '',
                                    },
                                  }))
                                }
                              />

                              <select
                                value={newDraft.linkedTestId}
                                onChange={(e) =>
                                  setLessonForms((prev) => ({
                                    ...prev,
                                    [mod.id]: { ...newDraft, linkedTestId: e.target.value },
                                  }))
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-violet-200 bg-white text-xs font-semibold text-slate-800"
                              >
                                <option value="">⚡ Link Related IIT JAM Test from Test Series (Optional)</option>
                                {linkableTests.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.title} ({t.totalQuestions} Qs • {t.totalMarks} Marks • {t.durationMinutes}m •{' '}
                                    {t.isFree ? 'Free' : 'JAM Pass'})
                                  </option>
                                ))}
                              </select>

                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="text"
                                  value={newDraft.description}
                                  onChange={(e) =>
                                    setLessonForms((prev) => ({
                                      ...prev,
                                      [mod.id]: { ...newDraft, description: e.target.value },
                                    }))
                                  }
                                  placeholder="Topics covered in this lecture (optional)"
                                  className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => void handleAddLesson(mod.id)}
                                  disabled={addingLessonModuleId === mod.id}
                                  className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                                >
                                  {addingLessonModuleId === mod.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Plus className="w-3.5 h-3.5" />
                                  )}
                                  <span>Add Lecture</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </section>
        )}

        {/* Course Catalog Grid */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg sm:text-xl font-black text-slate-900 flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-violet-600" />
                <span>IIT JAM Lecture Subjects &amp; Series</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Har subject series ke andar structured Unlisted YouTube lectures aur Test Series ke direct practice links milenge.
              </p>
            </div>
          </div>

          {courseActionError && (
            <div className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
              {courseActionError}
            </div>
          )}

          {loading ? (
            <CourseCardsSkeleton count={3} />
          ) : courses.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-8 sm:p-10 text-center space-y-3 shadow-xs">
              <div className="w-12 h-12 rounded-2xl bg-violet-100 text-violet-700 flex items-center justify-center mx-auto">
                <Video className="w-6 h-6" />
              </div>
              <h3 className="text-base sm:text-lg font-black text-slate-900">
                IIT JAM Video Lectures Coming Soon
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                {isTeacherOrAdmin
                  ? 'Abhi koi IIT JAM lecture series add nahi ki gayi hai. "+ New Lecture Series" click karke pehli subject series banayein aur uske lectures se Test Series ke tests link karein.'
                  : 'Faculty jald hi IIT JAM ke video lectures aur topic-wise practice links yahan upload karegi. Tab tak aap official IIT JAM Test Series practice kar sakte hain.'}
              </p>
              <div className="pt-1 flex flex-wrap justify-center gap-2">
                {isTeacherOrAdmin && (
                  <button
                    type="button"
                    onClick={handleOpenCreatePanel}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Create First IIT JAM Lecture Series</span>
                  </button>
                )}
                <Link
                  to="/test-series"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black"
                >
                  <span>Go to IIT JAM Test Series</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {courses.map((course) => {
                const progressPct =
                  course.lessonCount > 0
                    ? Math.round((course.completedLessons / course.lessonCount) * 100)
                    : 0;

                return (
                  <div
                    key={course.id}
                    className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:shadow-md hover:border-violet-300 transition flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2.5 py-0.5 rounded-md bg-violet-50 border border-violet-200 text-violet-700 text-[10px] font-black uppercase tracking-wider truncate">
                          {course.category}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {!course.isPublished && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold">
                              Draft
                            </span>
                          )}
                          {course.isFree ? (
                            <span className="text-[11px] font-black text-emerald-700">Free</span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-black">
                              ₹{jamComboLivePrice} Combo Pass
                            </span>
                          )}
                        </div>
                      </div>

                      <div>
                        <h3 className="text-base sm:text-lg font-black text-slate-900">{course.title}</h3>
                        {course.subtitle && (
                          <p className="text-xs text-slate-600 mt-1 line-clamp-2">{course.subtitle}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-semibold">
                        <span>{course.moduleCount} Units</span>
                        <span>•</span>
                        <span>{course.lessonCount} Lectures</span>
                        {(course.linkedTestCount || 0) > 0 && (
                          <>
                            <span>•</span>
                            <span className="inline-flex items-center gap-0.5 text-violet-700 font-extrabold">
                              <Zap className="w-3 h-3" />
                              {course.linkedTestCount} Linked Tests
                            </span>
                          </>
                        )}
                      </div>

                      {course.completedLessons > 0 && (
                        <div className="space-y-1 pt-0.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-emerald-700 inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Progress
                            </span>
                            <span className="font-black text-slate-800">
                              {course.completedLessons}/{course.lessonCount} ({progressPct}%)
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full bg-violet-600 rounded-full"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/jam/lectures/${course.slug}`}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black transition"
                        >
                          <PlayCircle className="w-4 h-4" />
                          <span>{course.completedLessons > 0 ? 'Continue Lectures' : 'Watch Lectures'}</span>
                        </Link>
                        {isTeacherOrAdmin && (
                          <button
                            type="button"
                            onClick={() => void openManageCourse(course.slug)}
                            className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold cursor-pointer"
                            title="Add / edit unlisted YouTube lectures & linked IIT JAM tests"
                          >
                            <Settings2 className="w-3.5 h-3.5" />
                            <span>Edit Lectures</span>
                          </button>
                        )}
                      </div>

                      {isTeacherOrAdmin && (
                        confirmDeleteCourseId === course.id ? (
                          <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-rose-50 border border-rose-200">
                            <span className="text-[11px] font-bold text-rose-800 truncate">
                              Delete series &amp; lectures?
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={deletingCourseId === course.id}
                                onClick={() => void handleDeleteCourse(course)}
                                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                              >
                                {deletingCourseId === course.id ? 'Deleting...' : 'Delete'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCourseId(null)}
                                className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCourseId(course.id)}
                            className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl border border-rose-200 hover:bg-rose-50 text-rose-600 text-[11px] font-bold cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete Series</span>
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {showComboModal && (
        <Suspense fallback={null}>
          <PaymentModal
            isOpen={showComboModal}
            onClose={() => setShowComboModal(false)}
            selectedPlan={getPlan('jam-lectures-combo-pass', {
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
                'Custom Test Builder & Mistake Notebook Included',
                '1 Full Year Unlimited Access',
              ],
            })}
            onSuccess={() => {
              void loadCourses();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
