import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Code2,
  FolderGit2,
  Loader2,
  PlayCircle,
  Plus,
  Terminal,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import { CourseCardsSkeleton } from '../components/MobileSkeletons';
import { useAuth } from '../context/AuthContext';
import {
  createCourseApi,
  createLessonApi,
  createModuleApi,
  deleteCourseApi,
  fetchCourseBySlugApi,
  fetchCoursesApi,
  getCachedCourses,
  updateLessonApi,
  type CourseSummary,
  type FullCourseDetail,
} from '../utils/coursesApi';

export default function SkillCoursesPage() {
  const { user } = useAuth();
  const isTeacherOrAdmin =
    user?.role === 'ADMIN' ||
    user?.role === 'TEACHER' ||
    ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user?.email?.toLowerCase() || '');

  const [courses, setCourses] = useState<CourseSummary[]>(() => getCachedCourses('SKILL') || []);
  const [loading, setLoading] = useState(() => !(getCachedCourses('SKILL')?.length));
  const [showBuilder, setShowBuilder] = useState(false);

  // Admin Course Builder State
  const [newTitle, setNewTitle] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const newTrack = 'SKILL' as const;
  const [newCategory, setNewCategory] = useState('Python & Programming');
  const [newLevel, setNewLevel] = useState('Beginner');
  const [creatingCourse, setCreatingCourse] = useState(false);

  // Selected course detail for managing modules & YouTube lectures
  const [managedCourse, setManagedCourse] = useState<FullCourseDetail | null>(null);
  const [loadingCourseDetail, setLoadingCourseDetail] = useState(false);
  const [moduleTitle, setModuleTitle] = useState('');
  const [lessonForms, setLessonForms] = useState<
    Record<string, { title: string; youtubeUrl: string; durationLabel: string; description: string }>
  >({});
  const [editingYoutubeByLesson, setEditingYoutubeByLesson] = useState<Record<string, string>>({});
  const [builderStatus, setBuilderStatus] = useState<string | null>(null);
  const [confirmDeleteCourseId, setConfirmDeleteCourseId] = useState<string | null>(null);
  const [deletingCourseId, setDeletingCourseId] = useState<string | null>(null);
  const [courseActionError, setCourseActionError] = useState<string | null>(null);

  const loadCourses = async () => {
    try {
      if (courses.length === 0) setLoading(true);
      const list = await fetchCoursesApi('SKILL', isTeacherOrAdmin);
      setCourses(list);
    } catch {
      if (courses.length === 0) setCourses([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCourses();
  }, [isTeacherOrAdmin, user?.id]);

  const openManageCourse = async (slug: string) => {
    try {
      setLoadingCourseDetail(true);
      setShowBuilder(true);
      const res = await fetchCourseBySlugApi(slug);
      setManagedCourse(res.course);
      const map: Record<string, string> = {};
      for (const m of res.course.modules) {
        for (const l of m.lessons) {
          map[l.id] = l.youtubeUrl || '';
        }
      }
      setEditingYoutubeByLesson(map);
      setBuilderStatus(null);
    } catch (err: any) {
      setBuilderStatus(err?.message || 'Failed to load course details.');
    } finally {
      setLoadingCourseDetail(false);
    }
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    try {
      setCreatingCourse(true);
      const res = await createCourseApi({
        title: newTitle.trim(),
        subtitle: newSubtitle.trim() || undefined,
        track: newTrack,
        category: newCategory.trim() || 'Python & Programming',
        level: newLevel,
      });
      setNewTitle('');
      setNewSubtitle('');
      setBuilderStatus(`Created "${res.course.title}". Add modules and YouTube lectures below!`);
      await loadCourses();
      await openManageCourse(res.course.slug);
    } catch (err: any) {
      setBuilderStatus(err?.message || 'Failed to create course.');
    } finally {
      setCreatingCourse(false);
    }
  };

  const handleAddModule = async () => {
    if (!managedCourse || !moduleTitle.trim()) return;
    try {
      await createModuleApi(managedCourse.id, { title: moduleTitle.trim() });
      setModuleTitle('');
      setBuilderStatus('Module added.');
      await openManageCourse(managedCourse.slug);
      await loadCourses();
    } catch (err: any) {
      setBuilderStatus(err?.message || 'Failed to add module.');
    }
  };

  const handleAddLesson = async (moduleId: string) => {
    if (!managedCourse) return;
    const form = lessonForms[moduleId] || { title: '', youtubeUrl: '', durationLabel: '', description: '' };
    if (!form.title.trim()) return;
    try {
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
      setBuilderStatus('Lesson added cleanly!');
      await openManageCourse(managedCourse.slug);
      await loadCourses();
    } catch (err: any) {
      setBuilderStatus(err?.message || 'Failed to add lesson.');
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
      }
      setBuilderStatus(`Deleted course "${courseTitle}".`);
    } catch (err: any) {
      setCourseActionError(err?.message || 'Could not delete course.');
    } finally {
      setDeletingCourseId(null);
    }
  };

  const handleSaveLessonYoutube = async (lessonId: string) => {
    if (!managedCourse) return;
    try {
      await updateLessonApi(lessonId, {
        youtubeUrl: (editingYoutubeByLesson[lessonId] || '').trim() || null,
      });
      setBuilderStatus('Updated YouTube Unlisted lecture link!');
      await openManageCourse(managedCourse.slug);
    } catch (err: any) {
      setBuilderStatus(err?.message || 'Failed to update video URL.');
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
                onClick={() => {
                  setManagedCourse(null);
                  setShowBuilder((v) => !v);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs sm:text-sm transition cursor-pointer"
              >
                <Wrench className="w-4 h-4" />
                <span>Manage Courses &amp; YouTube Videos</span>
              </button>
            )}
          </div>
        </div>
      </section>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-10">
        {/* Admin / Teacher Course & Video Manager Modal/Panel */}
        {isTeacherOrAdmin && showBuilder && (
          <section className="bg-white rounded-3xl border-2 border-indigo-200 shadow-lg p-5 sm:p-6 space-y-6">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-black text-slate-900">
                  Admin Course &amp; YouTube Unlisted Lecture Manager
                </h2>
                <p className="text-xs text-slate-500">
                  Create courses now or attach Unlisted YouTube lecture links to existing lessons anytime.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBuilder(false)}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {builderStatus && (
              <div className="px-4 py-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs font-bold text-indigo-800">
                {builderStatus}
              </div>
            )}

            {/* Create New Course Form */}
            <form onSubmit={handleCreateCourse} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Course Title *</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Complete Python Bootcamp"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Track</label>
                <div className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold bg-slate-100 text-slate-700">
                  Skill Courses
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Category</label>
                <input
                  type="text"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium"
                />
              </div>
              <button
                type="submit"
                disabled={creatingCourse}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                <span>{creatingCourse ? 'Creating...' : 'Create Course'}</span>
              </button>
              <div className="sm:col-span-2 lg:col-span-3">
                <input
                  type="text"
                  value={newSubtitle}
                  onChange={(e) => setNewSubtitle(e.target.value)}
                  placeholder="Short subtitle (optional)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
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
            </form>

            {/* Manage Selected Course Modules & YouTube URLs */}
            {loadingCourseDetail ? (
              <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                <span>Loading syllabus...</span>
              </div>
            ) : managedCourse ? (
              <div className="border-t border-slate-200 pt-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Editing Syllabus: {managedCourse.title}
                  </h3>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={moduleTitle}
                      onChange={(e) => setModuleTitle(e.target.value)}
                      placeholder="New Module Title"
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddModule()}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                    >
                      + Add Module
                    </button>
                  </div>
                </div>

                {managedCourse.modules.map((mod) => {
                  const lf = lessonForms[mod.id] || {
                    title: '',
                    youtubeUrl: '',
                    durationLabel: '',
                    description: '',
                  };
                  return (
                    <div key={mod.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                      <p className="text-xs font-extrabold text-slate-800">{mod.title}</p>
                      <div className="space-y-2">
                        {mod.lessons.map((lesson) => (
                          <div
                            key={lesson.id}
                            className="bg-white rounded-xl border border-slate-200 p-2.5 flex flex-col sm:flex-row sm:items-center gap-2 justify-between"
                          >
                            <span className="text-xs font-bold text-slate-800 shrink-0">
                              {lesson.title}
                            </span>
                            <div className="flex flex-1 items-center gap-2">
                              <input
                                type="text"
                                value={editingYoutubeByLesson[lesson.id] ?? ''}
                                onChange={(e) =>
                                  setEditingYoutubeByLesson((prev) => ({
                                    ...prev,
                                    [lesson.id]: e.target.value,
                                  }))
                                }
                                placeholder="Paste Unlisted YouTube URL (e.g. https://youtu.be/...)"
                                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => void handleSaveLessonYoutube(lesson.id)}
                                className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold shrink-0 cursor-pointer"
                              >
                                Save Video
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Quick Add Lesson inside Module */}
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200">
                        <input
                          type="text"
                          value={lf.title}
                          onChange={(e) =>
                            setLessonForms((p) => ({ ...p, [mod.id]: { ...lf, title: e.target.value } }))
                          }
                          placeholder="New lesson title"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                        />
                        <input
                          type="text"
                          value={lf.youtubeUrl}
                          onChange={(e) =>
                            setLessonForms((p) => ({ ...p, [mod.id]: { ...lf, youtubeUrl: e.target.value } }))
                          }
                          placeholder="YouTube Unlisted URL (optional)"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                        />
                        <input
                          type="text"
                          value={lf.durationLabel}
                          onChange={(e) =>
                            setLessonForms((p) => ({ ...p, [mod.id]: { ...lf, durationLabel: e.target.value } }))
                          }
                          placeholder="Duration e.g. 15 min"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => void handleAddLesson(mod.id)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
                        >
                          + Add Lesson
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Click <strong>&ldquo;Edit Syllabus &amp; Videos&rdquo;</strong> on any course card below to add modules or YouTube Unlisted lecture URLs.
              </p>
            )}
          </section>
        )}

        {/* Skill Courses List */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-black text-slate-900">Skill &amp; Coding Tracks</h2>
              <p className="text-xs sm:text-sm text-slate-500">
                100% Free browser compiler + cloud saved projects per student.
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
                    className="bg-white rounded-3xl border border-slate-200 hover:border-emerald-300 hover:shadow-md transition-all p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold uppercase">
                          {course.category}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500">{course.level}</span>
                      </div>

                      <h3 className="text-lg font-extrabold text-slate-900">{course.title}</h3>
                      {course.subtitle && (
                        <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                          {course.subtitle}
                        </p>
                      )}

                      {course.enrolled && (
                        <div className="space-y-1 pt-1">
                          <div className="flex items-center justify-between text-[11px] font-bold text-emerald-700">
                            <span className="inline-flex items-center gap-1">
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
                            ₹299 &bull; Pro
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <Link
                          to={`/skills/course/${course.slug}`}
                          className={`flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-extrabold transition-colors ${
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
                              ? 'Unlock for ₹299'
                              : 'Start Learning'}
                          </span>
                        </Link>
                        {isTeacherOrAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => void openManageCourse(course.slug)}
                              className="px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold cursor-pointer whitespace-nowrap"
                              title="Add modules or attach YouTube links"
                            >
                              Edit Videos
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
