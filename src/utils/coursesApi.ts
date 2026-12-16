import { clearDashboardHomeCache, getAuthHeaders } from './api';
import {
  dedupedMemoryFetch,
  invalidateMemoryCachePrefix,
  readLocalSwrCache,
  removeLocalSwrPrefix,
  writeLocalSwrCache,
} from './networkCache';

const COURSES_CACHE_PREFIX = 'abhiyantra_courses_v1_';

export type CourseTrack = 'SKILL' | 'SCHOOL_COLLEGE' | 'IIT_JAM';

export function getCachedCourses(track?: CourseTrack): CourseSummary[] | null {
  return readLocalSwrCache<CourseSummary[]>(`${COURSES_CACHE_PREFIX}${track || 'ALL'}`);
}

export interface LinkedTestSummary {
  id: string;
  title: string;
  subject?: string | null;
  category?: string | null;
  examCategory?: string | null;
  totalQuestions: number;
  totalMarks: number;
  durationMinutes: number;
  isFree: boolean;
  opensAt?: string | null;
  userAttempt?: {
    score: number;
    maxMarks: number;
    submittedAt: string;
  } | null;
}

export interface StarterCodeFile {
  path: string;
  content: string;
}

export interface LessonQuizQuestion {
  question: string;
  options: string[];
  answerIndex: number;
}

export interface CourseSummary {
  id: string;
  slug: string;
  title: string;
  subtitle?: string | null;
  description?: string | null;
  track: 'SKILL' | 'SCHOOL_COLLEGE' | string;
  category: string;
  level: string;
  language: string;
  isPublished: boolean;
  isFree: boolean;
  moduleCount: number;
  lessonCount: number;
  linkedTestCount?: number;
  enrolled: boolean;
  lastLessonId?: string | null;
  completedLessons: number;
}

export interface CourseLessonItem {
  id: string;
  moduleId: string;
  title: string;
  description?: string | null;
  youtubeUrl?: string | null;
  hasVideo?: boolean;
  streamKey?: string | null;
  durationLabel?: string | null;
  orderIndex: number;
  hasCompiler: boolean;
  starterCodeJson?: StarterCodeFile[] | null;
  quizJson?: LessonQuizQuestion[] | null;
  colabUrl?: string | null;
  linkedTestId?: string | null;
  linkedTest?: LinkedTestSummary | null;
}

export interface CourseModuleItem {
  id: string;
  courseId: string;
  title: string;
  description?: string | null;
  orderIndex: number;
  lessons: CourseLessonItem[];
}

export interface FullCourseDetail {
  id: string;
  slug: string;
  title: string;
  subtitle?: string | null;
  description?: string | null;
  track: 'SKILL' | 'SCHOOL_COLLEGE' | string;
  category: string;
  level: string;
  language: string;
  isPublished: boolean;
  isFree: boolean;
  modules: CourseModuleItem[];
}

export interface LessonProgressRecord {
  completed: boolean;
  notes: string;
  savedCodeJson: StarterCodeFile[] | null;
  updatedAt?: string;
}

export interface SkillProjectFileItem {
  id?: string;
  path: string;
  content: string;
  updatedAt?: string;
}

export interface SkillProjectItem {
  id: string;
  userId: string;
  title: string;
  slug: string;
  description?: string | null;
  language: string;
  githubRepoName?: string | null;
  githubBranch?: string | null;
  lastSyncedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  files: SkillProjectFileItem[];
}

export interface WorkspaceSummaryResponse {
  success: boolean;
  githubOrg: string;
  githubSyncConfigured: boolean;
  githubStudentRepo: string | null;
  expectedRepoSlug: string;
  completedLessonsCount: number;
  enrolledCourses: Array<{
    id: string;
    slug: string;
    title: string;
    track: string;
    category: string;
    lastLessonId?: string | null;
    totalLessons: number;
    completedLessons: number;
    updatedAt: string;
  }>;
  projects: SkillProjectItem[];
}

async function handleApiResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as any)?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchCoursesApi(
  track?: CourseTrack,
  includeDrafts = false
): Promise<CourseSummary[]> {
  const params = new URLSearchParams();
  if (track) params.set('track', track);
  if (includeDrafts) params.set('includeDrafts', 'true');
  const qs = params.toString();
  const dedupeKey = `courses_${qs || 'ALL'}`;

  return dedupedMemoryFetch(dedupeKey, async () => {
    const res = await fetch(`/api/courses${qs ? `?${qs}` : ''}`, {
      headers: getAuthHeaders(),
      credentials: 'include',
    });
    const data = await handleApiResponse<{ courses: CourseSummary[] }>(res);
    const list = data.courses || [];
    if (!includeDrafts) {
      writeLocalSwrCache(`${COURSES_CACHE_PREFIX}${track || 'ALL'}`, list);
    }
    return list;
  });
}

export async function fetchCourseBySlugApi(slug: string): Promise<{
  course: FullCourseDetail;
  enrollment: any;
  progressByLesson: Record<string, LessonProgressRecord>;
  requiresEnrollment?: boolean;
  requiresSubscription?: boolean;
}> {
  const res = await fetch(`/api/courses/${encodeURIComponent(slug)}`, {
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  return handleApiResponse(res);
}

export async function enrollInCourseApi(courseId: string): Promise<void> {
  const res = await fetch(`/api/courses/${encodeURIComponent(courseId)}/enroll`, {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  await handleApiResponse(res);
  clearDashboardHomeCache();
}

export async function unenrollCourseApi(courseId: string): Promise<void> {
  const res = await fetch(`/api/courses/${encodeURIComponent(courseId)}/enroll`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  await handleApiResponse(res);
  removeLocalSwrPrefix(COURSES_CACHE_PREFIX);
  clearDashboardHomeCache();
}

export async function saveLessonProgressApi(
  lessonId: string,
  payload: { completed?: boolean; notes?: string; savedCodeJson?: StarterCodeFile[] }
): Promise<{ progress: LessonProgressRecord }> {
  const res = await fetch(`/api/courses/lessons/${encodeURIComponent(lessonId)}/progress`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  return handleApiResponse(res);
}

export async function fetchJamLinkableTestsApi(): Promise<LinkedTestSummary[]> {
  const res = await fetch('/api/courses/jam-linkable-tests', {
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  const data = await handleApiResponse<{ tests: LinkedTestSummary[] }>(res);
  return data.tests || [];
}

// ─── Admin / Teacher Course Builder APIs ───
export async function createCourseApi(payload: {
  title: string;
  subtitle?: string;
  description?: string;
  track: CourseTrack;
  category: string;
  level: string;
  isFree?: boolean;
}): Promise<{ course: FullCourseDetail }> {
  const res = await fetch('/api/courses', {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await handleApiResponse<{ course: FullCourseDetail }>(res);
  invalidateMemoryCachePrefix('courses_');
  removeLocalSwrPrefix(COURSES_CACHE_PREFIX);
  clearDashboardHomeCache();
  return data;
}

export async function deleteCourseApi(courseId: string): Promise<{ success: boolean }> {
  const res = await fetch(`/api/courses/${encodeURIComponent(courseId)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  const data = await handleApiResponse<{ success: boolean }>(res);
  invalidateMemoryCachePrefix('courses_');
  removeLocalSwrPrefix(COURSES_CACHE_PREFIX);
  clearDashboardHomeCache();
  return data;
}

export async function updateCourseApi(
  courseId: string,
  payload: {
    title?: string;
    subtitle?: string;
    description?: string;
    category?: string;
    level?: string;
    isPublished?: boolean;
    isFree?: boolean;
  }
): Promise<{ course: FullCourseDetail }> {
  const res = await fetch(`/api/courses/${encodeURIComponent(courseId)}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await handleApiResponse<{ course: FullCourseDetail }>(res);
  invalidateMemoryCachePrefix('courses_');
  removeLocalSwrPrefix(COURSES_CACHE_PREFIX);
  clearDashboardHomeCache();
  return data;
}

export async function createModuleApi(
  courseId: string,
  payload: { title: string; description?: string }
): Promise<{ module: CourseModuleItem }> {
  const res = await fetch(`/api/courses/${encodeURIComponent(courseId)}/modules`, {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await handleApiResponse<{ module: CourseModuleItem }>(res);
  invalidateMemoryCachePrefix('courses_');
  removeLocalSwrPrefix(COURSES_CACHE_PREFIX);
  return data;
}

export async function updateModuleApi(
  moduleId: string,
  payload: { title?: string; description?: string; orderIndex?: number }
): Promise<{ module: CourseModuleItem }> {
  const res = await fetch(`/api/courses/modules/${encodeURIComponent(moduleId)}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  return handleApiResponse(res);
}

export async function deleteModuleApi(moduleId: string): Promise<{ success: boolean }> {
  const res = await fetch(`/api/courses/modules/${encodeURIComponent(moduleId)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  const data = await handleApiResponse<{ success: boolean }>(res);
  invalidateMemoryCachePrefix('courses_');
  removeLocalSwrPrefix(COURSES_CACHE_PREFIX);
  return data;
}

export async function createLessonApi(
  moduleId: string,
  payload: {
    title: string;
    description?: string;
    youtubeUrl?: string;
    durationLabel?: string;
    hasCompiler?: boolean;
    starterCodeJson?: StarterCodeFile[];
    colabUrl?: string;
    linkedTestId?: string | null;
  }
): Promise<{ lesson: CourseLessonItem }> {
  const res = await fetch(`/api/courses/modules/${encodeURIComponent(moduleId)}/lessons`, {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await handleApiResponse<{ lesson: CourseLessonItem }>(res);
  invalidateMemoryCachePrefix('courses_');
  removeLocalSwrPrefix(COURSES_CACHE_PREFIX);
  return data;
}

export async function updateLessonApi(
  lessonId: string,
  payload: {
    title?: string;
    description?: string;
    youtubeUrl?: string | null;
    durationLabel?: string | null;
    hasCompiler?: boolean;
    starterCodeJson?: StarterCodeFile[];
    colabUrl?: string | null;
    linkedTestId?: string | null;
  }
): Promise<{ lesson: CourseLessonItem }> {
  const res = await fetch(`/api/courses/lessons/${encodeURIComponent(lessonId)}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await handleApiResponse<{ lesson: CourseLessonItem }>(res);
  invalidateMemoryCachePrefix('courses_');
  removeLocalSwrPrefix(COURSES_CACHE_PREFIX);
  return data;
}

export async function deleteLessonApi(lessonId: string): Promise<{ success: boolean }> {
  const res = await fetch(`/api/courses/lessons/${encodeURIComponent(lessonId)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  const data = await handleApiResponse<{ success: boolean }>(res);
  invalidateMemoryCachePrefix('courses_');
  removeLocalSwrPrefix(COURSES_CACHE_PREFIX);
  return data;
}

// ─── Student Workspace & GitHub Sync APIs ───
export async function fetchWorkspaceSummaryApi(): Promise<WorkspaceSummaryResponse> {
  const res = await fetch('/api/workspace/summary', {
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  return handleApiResponse(res);
}

export async function fetchProjectByIdApi(id: string): Promise<{ project: SkillProjectItem }> {
  const res = await fetch(`/api/workspace/projects/${encodeURIComponent(id)}`, {
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  return handleApiResponse(res);
}

export async function createProjectApi(payload: {
  title: string;
  description?: string;
  files?: SkillProjectFileItem[];
}): Promise<{ project: SkillProjectItem }> {
  const res = await fetch('/api/workspace/projects', {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  return handleApiResponse(res);
}

export async function saveProjectApi(
  id: string,
  payload: { title?: string; description?: string; files: SkillProjectFileItem[] }
): Promise<{ project: SkillProjectItem }> {
  const res = await fetch(`/api/workspace/projects/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  return handleApiResponse(res);
}

export async function deleteProjectApi(id: string): Promise<void> {
  const res = await fetch(`/api/workspace/projects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  await handleApiResponse(res);
}

export async function syncProjectToGithubApi(
  id: string,
  files?: SkillProjectFileItem[]
): Promise<{
  success: boolean;
  syncedToGithub: boolean;
  needsSetup?: boolean;
  message?: string;
  repoFullName?: string;
  folderUrl?: string;
  project?: SkillProjectItem;
}> {
  const res = await fetch(`/api/workspace/projects/${encodeURIComponent(id)}/sync-github`, {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify({ files }),
  });
  return handleApiResponse(res);
}

// Download multi-file project as a standard Jupyter .ipynb notebook
export function downloadAsNotebook(title: string, files: Array<{ path: string; content: string }>) {
  const cells = files.map((f) => ({
    cell_type: f.path.toLowerCase().endsWith('.md') ? 'markdown' : 'code',
    execution_count: null,
    metadata: { filename: f.path },
    outputs: [],
    source:
      f.path.toLowerCase().endsWith('.md')
        ? f.content.split('\n').map((l, idx, arr) => (idx < arr.length - 1 ? `${l}\n` : l))
        : [`# --- File: ${f.path} ---\n`, ...f.content.split('\n').map((l, idx, arr) => (idx < arr.length - 1 ? `${l}\n` : l))],
  }));

  const notebook = {
    cells,
    metadata: {
      kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' },
      language_info: { name: 'python', version: '3.11' },
    },
    nbformat: 4,
    nbformat_minor: 5,
  };

  const blob = new Blob([JSON.stringify(notebook, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'notebook'}.ipynb`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
