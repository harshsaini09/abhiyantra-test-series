import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Code2,
  Download,
  ExternalLink,
  FileCode2,
  FolderGit2,
  Loader2,
  Play,
  Plus,
  Terminal,
  Trash2,
} from 'lucide-react';
import { GoogleLogin } from '@react-oauth/google';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import {
  createProjectApi,
  deleteProjectApi,
  downloadAsNotebook,
  fetchWorkspaceSummaryApi,
  syncProjectToGithubApi,
  type WorkspaceSummaryResponse,
} from '../utils/coursesApi';

export default function SkillDashboardPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();

  const [summary, setSummary] = useState<WorkspaceSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newProjectTitle, setNewProjectTitle] = useState('');
  const [newProjectDesc, setNewProjectDesc] = useState('');
  const [creating, setCreating] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const loadSummary = async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const data = await fetchWorkspaceSummaryApi();
      setSummary(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to load student dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSummary();
  }, [user?.id]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectTitle.trim()) return;
    try {
      setCreating(true);
      setStatusBanner(null);
      const res = await createProjectApi({
        title: newProjectTitle.trim(),
        description: newProjectDesc.trim() || undefined,
      });
      setNewProjectTitle('');
      setNewProjectDesc('');
      navigate(`/skills/playground/${res.project.id}`);
    } catch (err: any) {
      setError(err?.message || 'Failed to create project.');
    } finally {
      setCreating(false);
    }
  };

  const handleSyncProject = async (projectId: string) => {
    try {
      setSyncingId(projectId);
      setStatusBanner(null);
      setError(null);
      const res = await syncProjectToGithubApi(projectId);
      if (res.syncedToGithub && res.repoFullName) {
        setStatusBanner(
          `Synced cleanly to your private repository ${res.repoFullName}!`
        );
      } else if (res.message) {
        setStatusBanner(res.message);
      }
      await loadSummary();
    } catch (err: any) {
      setError(err?.message || 'GitHub sync failed.');
    } finally {
      setSyncingId(null);
    }
  };

  const handleDeleteProject = async (projectId: string, title: string) => {
    if (!window.confirm(`Delete project "${title}" from your cloud workspace?`)) return;
    try {
      await deleteProjectApi(projectId);
      await loadSummary();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete project.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        {!user ? (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-8 sm:p-12 text-center max-w-2xl mx-auto space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
              <FolderGit2 className="w-7 h-7" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900">
              Sign In for Your Personal Coding Dashboard
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              When you sign in with Google, Abhiyantra saves all your Python course progress, multi-file projects, notes, and provisions your dedicated private GitHub workspace repository (<code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">abhiyantra-students/&lt;your-name&gt;</code>).
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
              <GoogleLogin
                onSuccess={(cred) => {
                  if (cred.credential) login(cred.credential);
                }}
                onError={() => setError('Google Sign-In failed.')}
                shape="pill"
                size="large"
              />
              <Link
                to="/skills"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
              >
                <Code2 className="w-4 h-4 text-emerald-400" />
                <span>Browse Free Skill Courses</span>
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Student Welcome & Private Repository Header */}
            <section className="bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-lg">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-xs font-bold">
                    <Code2 className="w-3.5 h-3.5" />
                    <span>Student Skill Dashboard</span>
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-black">
                    Welcome back, {user.name}
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-300 max-w-xl">
                    Your files auto-save in your private Abhiyantra cloud workspace and sync cleanly to your isolated student repository with zero setup.
                  </p>
                </div>

                {summary && (
                  <div className="bg-white/10 backdrop-blur-xs border border-white/15 rounded-2xl p-4 space-y-1.5 min-w-[260px]">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                      <span className="inline-flex items-center gap-1.5">
                        <FolderGit2 className="w-3.5 h-3.5" />
                        Your Student Repo
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] ${
                          summary.githubStudentRepo
                            ? 'bg-emerald-500/30 text-emerald-100'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {summary.githubStudentRepo ? 'Provisioned' : 'Auto on Sync'}
                      </span>
                    </div>
                    <p className="font-mono text-xs sm:text-sm font-bold text-white break-all">
                      {summary.githubOrg}/{summary.expectedRepoSlug}
                    </p>
                    <p className="text-[11px] text-slate-300">
                      Private student namespace — isolated from main platform repo.
                    </p>
                  </div>
                )}
              </div>

              {/* Metrics Strip */}
              {summary && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-white/10">
                  <div className="bg-white/5 rounded-2xl p-3">
                    <span className="block text-[11px] text-slate-400 font-semibold">Saved Projects</span>
                    <span className="text-xl font-black text-white">{summary.projects?.length ?? 0}</span>
                  </div>
                  <div className="bg-white/5 rounded-2xl p-3">
                    <span className="block text-[11px] text-slate-400 font-semibold">Enrolled Courses</span>
                    <span className="text-xl font-black text-white">{summary.enrolledCourses?.length ?? 0}</span>
                  </div>
                  <div className="bg-white/5 rounded-2xl p-3">
                    <span className="block text-[11px] text-slate-400 font-semibold">Lessons Completed</span>
                    <span className="text-xl font-black text-emerald-400">{summary.completedLessonsCount}</span>
                  </div>
                  <div className="bg-white/5 rounded-2xl p-3 flex items-center justify-between">
                    <div>
                      <span className="block text-[11px] text-slate-400 font-semibold">Cloud Cost</span>
                      <span className="text-xl font-black text-cyan-300">Free</span>
                    </div>
                    <Link
                      to="/skills/playground"
                      className="p-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition"
                      title="Open Quick Python Playground"
                    >
                      <Terminal className="w-4 h-4" />
                    </Link>
                  </div>
                </div>
              )}
            </section>

            {error && (
              <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                {error}
              </div>
            )}
            {statusBanner && (
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
                {statusBanner}
              </div>
            )}

            {loading ? (
              <div className="bg-white rounded-3xl border border-slate-200 p-12 flex items-center justify-center gap-2 text-sm text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
                <span>Loading your coding workspace...</span>
              </div>
            ) : (
              <>
                {/* Create New Python Project Form */}
                <section className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-black text-slate-900">My Coding Projects</h2>
                      <p className="text-xs text-slate-500">
                        Build Python scripts, multi-file modules, CSV analyzers &amp; Matplotlib visualizers.
                      </p>
                    </div>
                    <Link
                      to="/skills"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-800"
                    >
                      <BookOpen className="w-4 h-4" />
                      <span>Browse Skill Courses</span>
                    </Link>
                  </div>

                  <form
                    onSubmit={handleCreateProject}
                    className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200"
                  >
                    <input
                      type="text"
                      required
                      value={newProjectTitle}
                      onChange={(e) => setNewProjectTitle(e.target.value)}
                      placeholder="New project name (e.g. Stock Data Analyzer)"
                      className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <input
                      type="text"
                      value={newProjectDesc}
                      onChange={(e) => setNewProjectDesc(e.target.value)}
                      placeholder="Short description (optional)"
                      className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      type="submit"
                      disabled={creating}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition cursor-pointer disabled:opacity-60"
                    >
                      {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                      <span>{creating ? 'Creating...' : 'Create & Open Python IDE'}</span>
                    </button>
                  </form>

                  {/* Saved Projects Grid */}
                  {summary && (summary.projects?.length ?? 0) === 0 ? (
                    <div className="p-8 rounded-2xl border border-dashed border-slate-300 text-center space-y-2">
                      <FileCode2 className="w-8 h-8 text-slate-400 mx-auto" />
                      <p className="text-sm font-bold text-slate-700">No saved projects yet</p>
                      <p className="text-xs text-slate-500">
                        Create a new project above or save any lesson from Skill Courses into your workspace!
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {(summary?.projects || []).map((proj) => (
                        <div
                          key={proj.id}
                          className="rounded-2xl border border-slate-200 bg-white hover:border-emerald-300 hover:shadow-sm transition p-4 flex flex-col justify-between gap-4"
                        >
                          <div className="space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-sm font-extrabold text-slate-900 line-clamp-1">
                                {proj.title}
                              </h3>
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold shrink-0">
                                {proj.files.length} files
                              </span>
                            </div>
                            {proj.description && (
                              <p className="text-xs text-slate-600 line-clamp-2">{proj.description}</p>
                            )}
                            <div className="text-[11px] text-slate-500 space-y-0.5 pt-1">
                              <p>
                                Updated: {new Date(proj.updatedAt).toLocaleDateString()}
                              </p>
                              {proj.githubRepoName && (
                                <p className="text-emerald-700 font-semibold flex items-center gap-1 truncate">
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  <span className="truncate">
                                    Synced ({proj.githubRepoName})
                                  </span>
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                            <Link
                              to={`/skills/playground/${proj.id}`}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                            >
                              <Play className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Open IDE</span>
                            </Link>
                            <button
                              type="button"
                              onClick={() => void handleSyncProject(proj.id)}
                              disabled={syncingId === proj.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold cursor-pointer disabled:opacity-60"
                              title="Push project to your private GitHub repository"
                            >
                              {syncingId === proj.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <FolderGit2 className="w-3.5 h-3.5" />
                              )}
                              <span>Sync</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadAsNotebook(proj.title, proj.files)}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                              title="Download as Jupyter .ipynb"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteProject(proj.id, proj.title)}
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                              title="Delete project"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Enrolled Courses Progress */}
                <section className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
                  <h2 className="text-lg font-black text-slate-900">Enrolled Courses Progress</h2>
                  {summary && (summary.enrolledCourses?.length ?? 0) === 0 ? (
                    <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs sm:text-sm text-slate-600">
                        You haven&apos;t enrolled in any video/coding course yet.
                      </p>
                      <Link
                        to="/skills"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                      >
                        <span>Explore Courses</span>
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(summary?.enrolledCourses || []).map((c) => {
                        const pct =
                          c.totalLessons > 0
                            ? Math.round((c.completedLessons / c.totalLessons) * 100)
                            : 0;
                        return (
                          <Link
                            key={c.id}
                            to={`/skills/course/${c.slug}`}
                            className="p-4 rounded-2xl border border-slate-200 hover:border-indigo-300 bg-slate-50/70 hover:bg-white transition flex items-center justify-between gap-4"
                          >
                            <div className="space-y-1.5 flex-1 min-w-0">
                              <span className="text-[10px] font-bold uppercase text-indigo-600">
                                {c.category}
                              </span>
                              <p className="text-sm font-extrabold text-slate-900 truncate">
                                {c.title}
                              </p>
                              <div className="flex items-center gap-2 text-xs text-slate-500">
                                <div className="flex-1 h-1.5 rounded-full bg-slate-200 overflow-hidden max-w-[160px]">
                                  <div
                                    className="h-full bg-emerald-500 rounded-full"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="font-bold text-slate-700">
                                  {c.completedLessons}/{c.totalLessons}
                                </span>
                              </div>
                            </div>
                            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold shrink-0">
                              Resume <ExternalLink className="w-3.5 h-3.5" />
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
