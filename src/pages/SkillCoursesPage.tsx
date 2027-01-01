import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Code2,
  FolderGit2,
  Loader2,
  PlayCircle,
  Plus,
  Save,
  Settings2,
  Terminal,
  Trash2,
  Video,
  Wrench,
  X,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import { CourseCardsSkeleton } from '../components/MobileSkeletons';
import { DirectYoutubeUploadButton, YoutubeChannelBanner } from '../components/DirectYoutubeUploader';
import { useAuth } from '../context/AuthContext';
import { useLivePlanCatalog } from '../utils/useLivePlans';
import {
  createCourseApi,
  createLessonApi,
  createModuleApi,
  deleteCourseApi,
  deleteLessonApi,
  deleteModuleApi,
  fetchCourseBySlugApi,
  fetchCoursesApi,
  getCachedCourses,
  updateCourseApi,
  updateLessonApi,
  updateModuleApi,
  type CourseSummary,
  type FullCourseDetail,
} from '../utils/coursesApi';

function extractYoutubeVideoId(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const m = trimmed.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

interface LessonDraft {
  title: string;
  youtubeUrl: string;
  durationLabel: string;
  description: string;
}

export default function SkillCoursesPage() {
  const { user } = useAuth();
  const isTeacherOrAdmin =
    user?.role === 'ADMIN' ||
    user?.role === 'TEACHER' ||
    ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user?.email?.toLowerCase() || '');

  const managerRef = useRef<HTMLElement | null>(null);
  const location = useLocation();
  const [ytConnected, setYtConnected] = useState(false);
  const [courses, setCourses] = useState<CourseSummary[]>(() => getCachedCourses('SKILL') || []);
  const { planMap } = useLivePlanCatalog();
  const skillCoursePrice = planMap['skill-python-basic']?.price ?? 299;
  const [loading, setLoading] = useState(() => !(getCachedCourses('SKILL')?.length));
  const [showBuilder, setShowBuilder] = useState(false);
  const [builderMode, setBuilderMode] = useState<'create' | 'edit'>('create');

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (isTeacherOrAdmin && (params.get('yt_connected') || params.get('yt_error'))) {
      setShowBuilder(true);
    }
  }, [isTeacherOrAdmin, location.search]);

  // Create New Course State
  const [newTitle, setNewTitle] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newCategory, setNewCategory] = useState('Python & Programming');
  const [newLevel, setNewLevel] = useState('Beginner');
  const [creatingCourse, setCreatingCourse] = useState(false);

  // Edit Existing Course State (always pre-filled from managedCourse)
  const [managedCourse, setManagedCourse] = useState<FullCourseDetail | null>(null);
  const [loadingCourseDetail, setLoadingCourseDetail] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editSubtitle, setEditSubtitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editLevel, setEditLevel] = useState('Beginner');
  const [editPublished, setEditPublished] = useState(true);
  const [savingCourseDetails, setSavingCourseDetails] = useState(false);

  // Modules & Lessons Organizer State (pre-filled per module/lesson)
  const [moduleTitle, setModuleTitle] = useState('');
  const [addingModule, setAddingModule] = useState(false);
  const [editingModuleTitles, setEditingModuleTitles] = useState<Record<string, string>>({});
  const [savingModuleId, setSavingModuleId] = useState<string | null>(null);
  const [confirmDeleteModuleId, setConfirmDeleteModuleId] = useState<string | null>(null);
  const [deletingModuleId, setDeletingModuleId] = useState<string | null>(null);

  const [lessonForms, setLessonForms] = useState<Record<string, LessonDraft>>({});
  const [addingLessonModuleId, setAddingLessonModuleId] = useState<string | null>(null);
  const [editingLessons, setEditingLessons] = useState<Record<string, LessonDraft>>({});
  const [savingLessonId, setSavingLessonId] = useState<string | null>(null);
  const [confirmDeleteLessonId, setConfirmDeleteLessonId] = useState<string | null>(null);
  const [deletingLessonId, setDeletingLessonId] = useState<string | null>(null);

  const [builderStatus, setBuilderStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteCourseId, setConfirmDeleteCourseId] = useState<string | null>(null);
  const [deletingCourseId, setDeletingCourseId] = useState<string | null>(null);
  const [courseActionError, setCourseActionError] = useState<string | null>(null);

  const loadCourses = async () => {
    try {
      setLoading(true);
      const list = await fetchCoursesApi('SKILL', isTeacherOrAdmin);
      setCourses(isTeacherOrAdmin ? list : list.filter((c) => c.isPublished !== false));
    } catch {
      setCourses([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCourses();
  }, [isTeacherOrAdmin, user?.id]);

  const hydrateCourseEditor = (course: FullCourseDetail) => {
    setManagedCourse(course);
    setEditTitle(course.title || '');
    setEditSubtitle(course.subtitle || '');
    setEditDescription(course.description || '');
    setEditCategory(course.category || 'Python & Programming');
    setEditLevel(course.level || 'Beginner');
    setEditPublished(Boolean(course.isPublished));

    const modMap: Record<string, string> = {};
    const lessonMap: Record<string, LessonDraft> = {};
    for (const m of course.modules || []) {
      modMap[m.id] = m.title || '';
      for (const l of m.lessons || []) {
        lessonMap[l.id] = {
          title: l.title || '',
          youtubeUrl: l.youtubeUrl || '',
          durationLabel: l.durationLabel || '',
          description: l.description || '',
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
      window.setTimeout(() => managerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
      const res = await fetchCourseBySlugApi(slug);
      hydrateCourseEditor(res.course);
    } catch (err: any) {
      setBuilderStatus({ type: 'err', text: err?.message || 'Failed to load course details.' });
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
        track: 'SKILL',
        category: newCategory.trim() || 'Python & Programming',
        level: newLevel,
      });
      setNewTitle('');
      setNewSubtitle('');
      setNewDescription('');
      setBuilderStatus({
        type: 'ok',
        text: `Created "${res.course.title}". Now add modules & paste your Unlisted YouTube lecture links below.`,
      });
      await loadCourses();
      await openManageCourse(res.course.slug, true);
    } catch (err: any) {
      setBuilderStatus({ type: 'err', text: err?.message || 'Failed to create course.' });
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
        category: editCategory.trim() || 'Python & Programming',
        level: editLevel,
        isPublished: editPublished,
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
      setBuilderStatus({ type: 'ok', text: 'Module added. Add lessons and YouTube Unlisted videos inside it.' });
      await Promise.all([openManageCourse(managedCourse.slug, true), loadCourses()]);
    } catch (err: any) {
      setBuilderStatus({ type: 'err', text: err?.message || 'Failed to add module.' });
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
      setBuilderStatus({ type: 'ok', text: `Renamed module to "${nextTitle}".` });
      await openManageCourse(managedCourse.slug, true);
    } catch (err: any) {
      setBuilderStatus({ type: 'err', text: err?.message || 'Failed to update module name.' });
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
      setBuilderStatus({ type: 'ok', text: 'Module deleted.' });
      await Promise.all([openManageCourse(managedCourse.slug, true), loadCourses()]);
    } catch (err: any) {
      setBuilderStatus({ type: 'err', text: err?.message || 'Failed to delete module.' });
    } finally {
      setDeletingModuleId(null);
    }
  };

  const handleAddLesson = async (moduleId: string) => {
    if (!managedCourse) return;
    const form = lessonForms[moduleId] || { title: '', youtubeUrl: '', durationLabel: '', description: '' };
    if (!form.title.trim()) return;
    try {
      setAddingLessonModuleId(moduleId);
      setBuilderStatus(null);
      await createLessonApi(moduleId, {
        title: form.title.trim(),
        youtubeUrl: form.youtubeUrl.trim() || undefined,
        durationLabel: form.durationLabel.trim() || undefined,
        description: form.description.trim() || undefined,
        hasCompiler: true,
      });
      setLessonForms((prev) => ({
        ...prev,
        [moduleId]: { title: '', youtubeUrl: '', durationLabel: '', description: '' },
      }));
      setBuilderStatus({ type: 'ok', text: `Added lecture "${form.title.trim()}".` });
      await Promise.all([openManageCourse(managedCourse.slug, true), loadCourses()]);
    } catch (err: any) {
      setBuilderStatus({ type: 'err', text: err?.message || 'Failed to add lesson.' });
    } finally {
      setAddingLessonModuleId(null);
    }
  };

  const handleSaveLesson = async (lessonId: string) => {
    if (!managedCourse) return;
    const draft = editingLessons[lessonId];
    if (!draft || !draft.title.trim()) {
      setBuilderStatus({ type: 'err', text: 'Lesson title cannot be empty.' });
      return;
    }
    try {
      setSavingLessonId(lessonId);
      setBuilderStatus(null);
      await updateLessonApi(lessonId, {
        title: draft.title.trim(),
        youtubeUrl: draft.youtubeUrl.trim() || null,
        durationLabel: draft.durationLabel.trim() || null,
        description: draft.description.trim(),
      });
      setBuilderStatus({ type: 'ok', text: `Saved lecture "${draft.title.trim()}" & YouTube Unlisted link.` });
      await Promise.all([openManageCourse(managedCourse.slug, true), loadCourses()]);
    } catch (err: any) {
      setBuilderStatus({ type: 'err', text: err?.message || 'Failed to update lesson.' });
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
      setBuilderStatus({ type: 'ok', text: 'Lecture removed from module.' });
      await Promise.all([openManageCourse(managedCourse.slug, true), loadCourses()]);
    } catch (err: any) {
      setBuilderStatus({ type: 'err', text: err?.message || 'Failed to delete lesson.' });
    } finally {
      setDeletingLessonId(null);
    }
  };

  const handleDeleteCourse = async (courseId: string, courseTitle: string) => {
    setCourseActionError(null);
    try {
      setDeletingCourseId(courseId);
      await deleteCourseApi(courseId);
      setCourses((prev) => prev.filter((c) => c.id !== courseId));
      setConfirmDeleteCourseId(null);
      if (managedCourse?.id === courseId) {
        setManagedCourse(null);
        setShowBuilder(false);
      }
      setBuilderStatus({ type: 'ok', text: `Deleted course "${courseTitle}".` });
    } catch (err: any) {
      setCourseActionError(err?.message || 'Could not delete course.');
    } finally {
      setDeletingCourseId(null);
    }
  };

  const skillCourses = courses.filter((c) => c.track === 'SKILL');

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50/40 via-white to-slate-100 flex flex-col">
      <Navbar />

      {/* Header Banner */}
      <section className="bg-gradient-to-br from-emerald-950 via-teal-900 to-slate-900 text-white py-10 sm:py-14 px-4">
        <div className="max-w-6xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-xs font-bold mb-4">
            <Code2 className="w-3.5 h-3.5" />
            <span>Section 02 — Skill Courses &amp; Interactive Python Labs</span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-black tracking-tight max-w-2xl">
            Learn Real Coding with Zero-Setup Browser Python IDE
          </h1>
          <p className="mt-3 text-sm sm:text-base text-emerald-100/90 max-w-2xl leading-relaxed">
            Follow structured courses, practice multi-file Python &amp; Data Science code directly in your browser, save projects to your personal dashboard, and sync to your private GitHub repository.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/skills/dashboard"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-emerald-950 font-extrabold text-xs sm:text-sm hover:bg-emerald-50 transition-colors"
            >
              <FolderGit2 className="w-4 h-4" />
              <span>My Coding Dashboard</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/skills/playground"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-white font-bold text-xs sm:text-sm hover:bg-emerald-500/30 transition-colors"
            >
              <Terminal className="w-4 h-4" />
              <span>Open Free Python Playground</span>
            </Link>
            {isTeacherOrAdmin && (
              <button
                type="button"
                onClick={handleOpenCreatePanel}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs sm:text-sm transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create / Manage Courses</span>
              </button>
            )}
          </div>
        </div>
      </section>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-10">
        {/* Teacher / Admin Course & Unlisted YouTube Organizer */}
        {isTeacherOrAdmin && showBuilder && (
          <section
            ref={managerRef}
            className="bg-white rounded-3xl border-2 border-indigo-200 shadow-lg p-4 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base sm:text-lg font-black text-slate-900">
                    {builderMode === 'edit' && managedCourse
                      ? `Organize Course: ${managedCourse.title}`
                      : 'Create New Skill Course'}
                  </h2>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold">
                    <Video className="w-3 h-3" />
                    Unlisted YouTube Ready
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload videos on YouTube as <strong>Unlisted</strong>, paste the link below, and students watch inside Abhiyantra’s protected player.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {builderMode === 'edit' && (
                  <button
                    type="button"
                    onClick={handleOpenCreatePanel}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold border border-indigo-200 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Course</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowBuilder(false)}
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                  aria-label="Close Manager"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {isTeacherOrAdmin && (
              <YoutubeChannelBanner
                returnPath="/skills"
                onStatusChange={(s) => setYtConnected(Boolean(s?.connected))}
              />
            )}

            {builderStatus && (
              <div
                className={`px-4 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
                  builderStatus.type === 'err'
                    ? 'bg-rose-50 border-rose-200 text-rose-800'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                <span>{builderStatus.text}</span>
                <button type="button" onClick={() => setBuilderStatus(null)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {builderMode === 'create' ? (
              /* Create New Course Form */
              <form onSubmit={handleCreateCourse} className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Course Title *</label>
                    <input
                      type="text"
                      required
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="e.g. Data Science & NumPy Mastery"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Category</label>
                    <input
                      type="text"
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value)}
                      placeholder="e.g. Python & AI"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Level</label>
                    <select
                      value={newLevel}
                      onChange={(e) => setNewLevel(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
                    >
                      <option value="Beginner">Beginner</option>
                      <option value="Intermediate">Intermediate</option>
                      <option value="Advanced">Advanced</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Short Subtitle</label>
                    <input
                      type="text"
                      value={newSubtitle}
                      onChange={(e) => setNewSubtitle(e.target.value)}
                      placeholder="e.g. Build projects with Unlisted lectures & Python IDE"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Overview Description (optional)</label>
                    <input
                      type="text"
                      value={newDescription}
                      onChange={(e) => setNewDescription(e.target.value)}
                      placeholder="What students will learn..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={creatingCourse}
                    className="inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                  >
                    {creatingCourse ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    <span>{creatingCourse ? 'Creating...' : 'Create Course & Add Lectures'}</span>
                  </button>
                </div>
              </form>
            ) : loadingCourseDetail ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                <span>Loading existing course details &amp; YouTube lectures...</span>
              </div>
            ) : managedCourse ? (
              <div className="space-y-6">
                {/* 1. Pre-filled Course Details Form */}
                <form
                  onSubmit={handleSaveCourseDetails}
                  className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-indigo-900 flex items-center gap-1.5">
                      <Settings2 className="w-3.5 h-3.5 text-indigo-600" />
                      Course Details (Pre-filled)
                    </h3>
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editPublished}
                        onChange={(e) => setEditPublished(e.target.checked)}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>Published (Visible to Students)</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="lg:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Course Title *</label>
                      <input
                        type="text"
                        required
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Category</label>
                      <input
                        type="text"
                        value={editCategory}
                        onChange={(e) => setEditCategory(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Level</label>
                      <select
                        value={editLevel}
                        onChange={(e) => setEditLevel(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
                      >
                        <option value="Beginner">Beginner</option>
                        <option value="Intermediate">Intermediate</option>
                        <option value="Advanced">Advanced</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Subtitle</label>
                      <input
                        type="text"
                        value={editSubtitle}
                        onChange={(e) => setEditSubtitle(e.target.value)}
                        placeholder="Short course subtitle..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Course Overview</label>
                      <input
                        type="text"
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                        placeholder="Course description..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingCourseDetails}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                    >
                      {savingCourseDetails ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      <span>{savingCourseDetails ? 'Saving...' : 'Save Course Details'}</span>
                    </button>
                  </div>
                </form>

                {/* 2. Modules & Unlisted YouTube Lectures Organizer */}
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-900">
                      Modules &amp; YouTube Unlisted Lectures ({managedCourse.modules.length})
                    </h3>
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto">
                      <input
                        type="text"
                        value={moduleTitle}
                        onChange={(e) => setModuleTitle(e.target.value)}
                        placeholder="New Module Title (e.g. Week 1: Basics)"
                        className="flex-1 min-w-0 sm:w-64 px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                      />
                      <button
                        type="button"
                        disabled={addingModule || !moduleTitle.trim()}
                        onClick={() => void handleAddModule()}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 whitespace-nowrap inline-flex items-center gap-1"
                      >
                        {addingModule ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                        <span>Add Module</span>
                      </button>
                    </div>
                  </div>

                  {managedCourse.modules.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                      No modules yet. Add your first module above, then paste Unlisted YouTube lecture links inside it.
                    </div>
                  ) : (
                    managedCourse.modules.map((mod, mIdx) => {
                      const lf = lessonForms[mod.id] || {
                        title: '',
                        youtubeUrl: '',
                        durationLabel: '',
                        description: '',
                      };
                      const newVidId = extractYoutubeVideoId(lf.youtubeUrl);

                      return (
                        <div key={mod.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 sm:p-4 space-y-3">
                          {/* Module Header (Pre-filled Rename + Delete) */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
                            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                              <span className="px-2 py-0.5 rounded-md bg-slate-800 text-white text-[10px] font-black shrink-0">
                                M{mIdx + 1}
                              </span>
                              <input
                                type="text"
                                value={editingModuleTitles[mod.id] ?? mod.title}
                                onChange={(e) =>
                                  setEditingModuleTitles((prev) => ({ ...prev, [mod.id]: e.target.value }))
                                }
                                className="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-extrabold text-slate-900"
                              />
                              <button
                                type="button"
                                disabled={savingModuleId === mod.id}
                                onClick={() => void handleRenameModule(mod.id)}
                                className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-50 border border-slate-300 text-slate-700 text-[11px] font-bold cursor-pointer shrink-0 inline-flex items-center gap-1"
                              >
                                {savingModuleId === mod.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                                <span>Rename</span>
                              </button>
                            </div>

                            {confirmDeleteModuleId === mod.id ? (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={deletingModuleId === mod.id}
                                  onClick={() => void handleDeleteModule(mod.id)}
                                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                                >
                                  {deletingModuleId === mod.id && <Loader2 className="w-3 h-3 animate-spin" />}
                                  <span>Delete Module?</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteModuleId(null)}
                                  className="px-2 py-1 rounded-lg bg-white border border-slate-300 text-slate-600 text-[11px] font-bold cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteModuleId(mod.id)}
                                className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer shrink-0"
                                title="Delete entire module"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {/* Existing Lessons (Pre-filled Title, YouTube URL, Duration, Description) */}
                          <div className="space-y-2.5">
                            {mod.lessons.map((lesson, lIdx) => {
                              const draft = editingLessons[lesson.id] || {
                                title: lesson.title || '',
                                youtubeUrl: lesson.youtubeUrl || '',
                                durationLabel: lesson.durationLabel || '',
                                description: lesson.description || '',
                              };
                              const ytId = extractYoutubeVideoId(draft.youtubeUrl);

                              return (
                                <div
                                  key={lesson.id}
                                  className="bg-white rounded-xl border border-slate-200 p-3 space-y-2"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="text-[11px] font-black text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md">
                                        L{mIdx + 1}.{lIdx + 1}
                                      </span>
                                      {ytId ? (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                                          <CheckCircle2 className="w-3 h-3" />
                                          Unlisted Linked ({ytId})
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                                          No Video Linked Yet
                                        </span>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={savingLessonId === lesson.id}
                                        onClick={() => void handleSaveLesson(lesson.id)}
                                        className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 disabled:opacity-60"
                                      >
                                        {savingLessonId === lesson.id ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <Save className="w-3 h-3" />
                                        )}
                                        <span>Save Lecture</span>
                                      </button>

                                      {confirmDeleteLessonId === lesson.id ? (
                                        <>
                                          <button
                                            type="button"
                                            disabled={deletingLessonId === lesson.id}
                                            onClick={() => void handleDeleteLesson(lesson.id)}
                                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                                          >
                                            Confirm
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteLessonId(null)}
                                            className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-bold cursor-pointer"
                                          >
                                            Cancel
                                          </button>
                                        </>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteLessonId(lesson.id)}
                                          className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                          title="Delete Lecture"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                                    <div className="sm:col-span-4">
                                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Lecture Title</label>
                                      <input
                                        type="text"
                                        value={draft.title}
                                        onChange={(e) =>
                                          setEditingLessons((prev) => ({
                                            ...prev,
                                            [lesson.id]: { ...draft, title: e.target.value },
                                          }))
                                        }
                                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
                                      />
                                    </div>
                                    <div className="sm:col-span-6">
                                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                                        YouTube Unlisted Video URL
                                      </label>
                                      <input
                                        type="text"
                                        value={draft.youtubeUrl}
                                        onChange={(e) =>
                                          setEditingLessons((prev) => ({
                                            ...prev,
                                            [lesson.id]: { ...draft, youtubeUrl: e.target.value },
                                          }))
                                        }
                                        placeholder="Paste Unlisted YouTube link (https://youtu.be/...)"
                                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                                      />
                                    </div>
                                    <div className="sm:col-span-2">
                                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Duration</label>
                                      <input
                                        type="text"
                                        value={draft.durationLabel}
                                        onChange={(e) =>
                                          setEditingLessons((prev) => ({
                                            ...prev,
                                            [lesson.id]: { ...draft, durationLabel: e.target.value },
                                          }))
                                        }
                                        placeholder="15 min"
                                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                                      />
                                    </div>
                                    <div className="sm:col-span-12">
                                      <DirectYoutubeUploadButton
                                        lectureTitle={draft.title}
                                        lectureDescription={draft.description}
                                        channelConnected={ytConnected}
                                        onUploaded={(ytUrl, _vidId, detectedDur) =>
                                          setEditingLessons((prev) => {
                                            const latest = prev[lesson.id] || draft;
                                            return {
                                              ...prev,
                                              [lesson.id]: {
                                                ...latest,
                                                youtubeUrl: ytUrl,
                                                durationLabel: latest.durationLabel || detectedDur || '',
                                              },
                                            };
                                          })
                                        }
                                      />
                                    </div>
                                    <div className="sm:col-span-12">
                                      <input
                                        type="text"
                                        value={draft.description}
                                        onChange={(e) =>
                                          setEditingLessons((prev) => ({
                                            ...prev,
                                            [lesson.id]: { ...draft, description: e.target.value },
                                          }))
                                        }
                                        placeholder="Optional lecture summary / key concepts covered..."
                                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] text-slate-700"
                                      />
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {/* Quick Add New Lecture inside Module */}
                          <div className="rounded-xl bg-white/80 border border-dashed border-slate-300 p-3 space-y-2">
                            <p className="text-[11px] font-extrabold text-slate-700 flex items-center justify-between gap-2">
                              <span>+ Add New Unlisted Lecture to {mod.title}</span>
                              {newVidId && (
                                <span className="text-emerald-700 font-bold text-[10px]">
                                  ✓ Valid Video ID: {newVidId}
                                </span>
                              )}
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                              <input
                                type="text"
                                value={lf.title}
                                onChange={(e) =>
                                  setLessonForms((p) => ({ ...p, [mod.id]: { ...lf, title: e.target.value } }))
                                }
                                placeholder="Lecture title *"
                                className="sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                              />
                              <input
                                type="text"
                                value={lf.youtubeUrl}
                                onChange={(e) =>
                                  setLessonForms((p) => ({ ...p, [mod.id]: { ...lf, youtubeUrl: e.target.value } }))
                                }
                                placeholder="Paste Unlisted YouTube URL (https://youtu.be/...)"
                                className="sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                              />
                              <input
                                type="text"
                                value={lf.durationLabel}
                                onChange={(e) =>
                                  setLessonForms((p) => ({ ...p, [mod.id]: { ...lf, durationLabel: e.target.value } }))
                                }
                                placeholder="e.g. 15 min"
                                className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                              />
                              <button
                                type="button"
                                disabled={addingLessonModuleId === mod.id || !lf.title.trim()}
                                onClick={() => void handleAddLesson(mod.id)}
                                className="sm:col-span-2 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1"
                              >
                                {addingLessonModuleId === mod.id && <Loader2 className="w-3 h-3 animate-spin" />}
                                <span>+ Add</span>
                              </button>
                            </div>
                            <DirectYoutubeUploadButton
                              lectureTitle={lf.title}
                              lectureDescription={lf.description}
                              channelConnected={ytConnected}
                              onUploaded={(ytUrl, _vidId, detectedDur) =>
                                setLessonForms((p) => {
                                  const latest = p[mod.id] || lf;
                                  return {
                                    ...p,
                                    [mod.id]: {
                                      ...latest,
                                      youtubeUrl: ytUrl,
                                      durationLabel: latest.durationLabel || detectedDur || '',
                                    },
                                  };
                                })
                              }
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : null}
          </section>
        )}

        {/* Skill Courses List */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-black text-slate-900">Skill &amp; Coding Tracks</h2>
              <p className="text-xs sm:text-sm text-slate-500">
                Browser Python IDE + cloud saved projects + curated YouTube lectures.
              </p>
            </div>
          </div>

          {courseActionError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center justify-between gap-2">
              <span>{courseActionError}</span>
              <button
                type="button"
                onClick={() => setCourseActionError(null)}
                className="text-rose-600 hover:text-rose-900 cursor-pointer"
                aria-label="Dismiss error"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {loading ? (
            <CourseCardsSkeleton count={3} />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {skillCourses.map((course) => {
                const pct =
                  course.lessonCount > 0
                    ? Math.round((course.completedLessons / course.lessonCount) * 100)
                    : 0;
                return (
                  <div
                    key={course.id}
                    className={`bg-white rounded-3xl border hover:shadow-md transition-all p-5 flex flex-col justify-between gap-4 ${
                      managedCourse?.id === course.id && showBuilder
                        ? 'border-indigo-400 ring-2 ring-indigo-100'
                        : 'border-slate-200 hover:border-emerald-300'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold uppercase">
                            {course.category}
                          </span>
                          {!course.isPublished && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black uppercase">
                              Draft
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-semibold text-slate-500">{course.level}</span>
                      </div>

                      <h3 className="text-lg font-extrabold text-slate-900">{course.title}</h3>
                      {course.subtitle && (
                        <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                          {course.subtitle}
                        </p>
                      )}

                      {course.enrolled && (
                        <div className="pt-1 space-y-1">
                          <div className="flex justify-between text-[11px] font-bold text-emerald-700">
                            <span className="flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Progress
                            </span>
                            <span>
                              {course.completedLessons}/{course.lessonCount} ({pct}%)
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                        <span>
                          {course.moduleCount} Modules &bull; {course.lessonCount} Lessons
                        </span>
                        {course.isFree ? (
                          <span className="font-bold text-emerald-700">Free</span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-black text-[11px]">
                            ₹{skillCoursePrice} &bull; Pro
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/skills/course/${course.slug}`}
                          className={`flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-extrabold transition-colors ${
                            !course.isFree && !course.enrolled
                              ? 'bg-indigo-600 hover:bg-indigo-700'
                              : 'bg-emerald-600 hover:bg-emerald-700'
                          }`}
                        >
                          <PlayCircle className="w-4 h-4" />
                          <span>
                            {course.enrolled
                              ? 'Continue Course'
                              : !course.isFree
                              ? `Unlock for ₹${skillCoursePrice}`
                              : 'Start Learning'}
                          </span>
                        </Link>
                        {isTeacherOrAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => void openManageCourse(course.slug)}
                              className="px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
                              title="Edit course details, organize modules, or attach Unlisted YouTube videos"
                            >
                              <Wrench className="w-3.5 h-3.5" />
                              <span>Manage</span>
                            </button>
                            {confirmDeleteCourseId === course.id ? (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={deletingCourseId === course.id}
                                  onClick={() => void handleDeleteCourse(course.id, course.title)}
                                  className="px-2.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60 inline-flex items-center gap-1 whitespace-nowrap"
                                  title="Confirm delete course"
                                >
                                  {deletingCourseId === course.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Trash2 className="w-3.5 h-3.5" />
                                  )}
                                  <span>Delete?</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCourseId(null)}
                                  className="px-2 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-bold cursor-pointer"
                                  title="Cancel"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCourseId(course.id)}
                                className="p-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 hover:text-rose-700 transition cursor-pointer shrink-0"
                                title="Delete Course"
                                aria-label={`Delete ${course.title}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
