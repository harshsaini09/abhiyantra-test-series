import type {
  QuestionBankStats,
  SubjectWithTopics,
  QuestionBankItem,
  TestData,
  Question,
  QuestionType,
  MarkValue,
  UserProfile,
  SavedReportCard,
  TestResults,
  QuestionResult,
  MistakeEntry,
  BookmarkItem,
  AnalyticsSummary,
  SubjectMastery,
  TopicMastery,
  AnswerSheetSubmissionSummary,
  AnswerSheetFileMeta,
  AnswerSheetQuestionRef,
} from '../types';
import {
  clearAllMemoryCache,
  dedupedMemoryFetch,
  invalidateMemoryCachePrefix,
  removeLocalSwrPrefix,
} from './networkCache';
import { getStoredUtm } from './utm';

const API_BASE = '/api';
const LOCAL_STORAGE_KEY = 'abhiyantra-local-question-bank';
const HIERARCHY_CACHE_KEY = 'abhiyantra_cached_hierarchy';
const STATS_CACHE_KEY = 'abhiyantra_cached_stats';
const SAVED_REPORTS_KEY = 'abhiyantra_saved_report_cards';
const SAVED_MISTAKES_KEY = 'abhiyantra_saved_mistakes';
const SAVED_BOOKMARKS_KEY = 'abhiyantra_saved_bookmarks';
const AUTH_TOKEN_KEY = 'abhiyantra_auth_token';

const USER_SCOPED_STORAGE_KEYS = [
  SAVED_REPORTS_KEY,
  SAVED_MISTAKES_KEY,
  SAVED_BOOKMARKS_KEY,
  HIERARCHY_CACHE_KEY,
  STATS_CACHE_KEY,
  LOCAL_STORAGE_KEY,
  'gate-mock-test-state',
  'abhiyantra_active_exam',
  'abhiyantra_active_gate_subject',
  'abhiyantra_pending_test_results',
];

export function clearUserScopedCaches(): void {
  clearAllMemoryCache();
  removeLocalSwrPrefix('abhiyantra_courses_v1_');
  removeLocalSwrPrefix('abhiyantra_official_tests_v3_');
  removeLocalSwrPrefix(OFFICIAL_TESTS_CACHE_PREFIX);
  removeLocalSwrPrefix('abhiyantra_announcements_');
  removeLocalSwrPrefix(DASHBOARD_HOME_CACHE_PREFIX);
  removeLocalSwrPrefix('cbt_');
  try {
    USER_SCOPED_STORAGE_KEYS.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
  try {
    USER_SCOPED_STORAGE_KEYS.forEach((k) => sessionStorage.removeItem(k));
    const sessionToRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith('cbt_')) sessionToRemove.push(k);
    }
    sessionToRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // ignore
  }
}

export function getStoredAuthToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // ignore
  }
}

export const STUDENT_PREVIEW_STORAGE_KEY = 'abhiyantra_admin_student_preview';

export interface StudentPreviewConfig {
  enabled: boolean;
  exam: 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER' | 'SKILLS';
  gatePaper: 'DA' | 'AE' | 'CE';
  academicClass: 'CLASS_8' | 'CLASS_9' | 'CLASS_10' | 'CLASS_11' | 'CLASS_12' | 'BTECH';
  includeBoardClass?: 'CLASS_11' | 'CLASS_12' | null;
  simulatePro: boolean;
  simulateRankPush: boolean;
}

export const DEFAULT_STUDENT_PREVIEW: StudentPreviewConfig = {
  enabled: false,
  exam: 'GATE',
  gatePaper: 'DA',
  academicClass: 'CLASS_12',
  includeBoardClass: null,
  simulatePro: false,
  simulateRankPush: false,
};

export function getStoredStudentPreview(): StudentPreviewConfig {
  try {
    const raw = sessionStorage.getItem(STUDENT_PREVIEW_STORAGE_KEY);
    if (!raw) return DEFAULT_STUDENT_PREVIEW;
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed.enabled),
      exam: ['GATE', 'JEE_MAINS', 'IIT_JAM', 'OTHER', 'SKILLS'].includes(parsed.exam) ? parsed.exam : 'GATE',
      gatePaper: ['DA', 'AE', 'CE'].includes(parsed.gatePaper) ? parsed.gatePaper : 'DA',
      academicClass: ['CLASS_8', 'CLASS_9', 'CLASS_10', 'CLASS_11', 'CLASS_12', 'BTECH'].includes(parsed.academicClass)
        ? parsed.academicClass
        : 'CLASS_12',
      includeBoardClass: ['CLASS_11', 'CLASS_12'].includes(parsed.includeBoardClass)
        ? parsed.includeBoardClass
        : null,
      simulatePro: Boolean(parsed.simulatePro),
      simulateRankPush: Boolean(parsed.simulateRankPush),
    };
  } catch {
    return DEFAULT_STUDENT_PREVIEW;
  }
}

export function setStoredStudentPreview(config: StudentPreviewConfig | null): void {
  try {
    if (!config || !config.enabled) {
      sessionStorage.removeItem(STUDENT_PREVIEW_STORAGE_KEY);
    } else {
      sessionStorage.setItem(STUDENT_PREVIEW_STORAGE_KEY, JSON.stringify(config));
    }
  } catch {
    // ignore
  }
}

export function getAuthHeaders(extraHeaders: Record<string, string> = {}): Record<string, string> {
  const token = getStoredAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  try {
    const raw = localStorage.getItem('abhiyantra_user_profile');
    if (raw) {
      const u = JSON.parse(raw);
      if (u && u.email) {
        headers['x-user-email'] = u.email;
        if (u.name) headers['x-user-name'] = u.name;
        const emailLower = String(u.email).toLowerCase().trim();
        const isRealAdmin =
          u.role === 'ADMIN' ||
          emailLower === 'harshsaini0912@gmail.com' ||
          emailLower === 'harshsaini0912@gmail';
        if (isRealAdmin) {
          const preview = getStoredStudentPreview();
          if (preview.enabled) {
            headers['X-Admin-View-As'] = 'STUDENT';
            headers['X-Preview-Exam'] = preview.exam;
            headers['X-Preview-Gate-Paper'] = preview.gatePaper;
            headers['X-Preview-Class'] =
              preview.exam === 'OTHER'
                ? preview.academicClass
                : preview.exam === 'JEE_MAINS' && preview.includeBoardClass
                ? preview.includeBoardClass
                : '';
            headers['X-Preview-Pro'] = String(preview.simulatePro);
            headers['X-Preview-Rank-Push'] = String(preview.simulateRankPush);
          }
        }
      }
    }
  } catch {
    // ignore
  }
  return headers;
}

export interface IngestResponse {
  success: boolean;
  stats: {
    totalProcessed: number;
    newInserted: number;
    duplicatesSkipped: number;
    insertedIds: number[];
  };
  message: string;
}

// ─── Local Fallback & Fast Cache Helpers (Sub-Millisecond UI Boot) ───
export function getLocalQuestions(): QuestionBankItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw !== null) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return [];
}

export function saveLocalQuestions(items: QuestionBankItem[]): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export function getLocalHierarchy(): SubjectWithTopics[] {
  try {
    const raw = localStorage.getItem(HIERARCHY_CACHE_KEY);
    if (raw !== null) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return [];
}

export function getLocalStats(): QuestionBankStats | null {
  try {
    const raw = localStorage.getItem(STATS_CACHE_KEY);
    if (raw !== null) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return null;
}

// ─── API Functions with Graceful Offline Fallback & Fast Cache ───

export async function fetchStats(): Promise<QuestionBankStats> {
  try {
    const res = await fetch(`${API_BASE}/stats`);
    if (res.ok) {
      const data = await res.json();
      if (!data.fallback && typeof data.totalQuestions === 'number') {
        try {
          localStorage.setItem(STATS_CACHE_KEY, JSON.stringify(data));
        } catch {}
        return data;
      }
    }
  } catch {
    // fallback
  }

  const cached = getLocalStats();
  if (cached) return cached;

  const qs = getLocalQuestions().filter((q) => !q.isArchived);
  const subjects = new Set(qs.map((q) => q.subject.name));
  const topics = new Set(qs.map((q) => `${q.subject.name}::${q.topic.name}`));
  return {
    totalQuestions: qs.length,
    totalSubjects: subjects.size,
    totalTopics: topics.size,
    byType: {
      MCQ: qs.filter((q) => q.type === 'MCQ').length,
      MSQ: qs.filter((q) => q.type === 'MSQ').length,
      NAT: qs.filter((q) => q.type === 'NAT').length,
      DESCRIPTIVE: qs.filter((q) => q.type === 'DESCRIPTIVE').length,
    },
    byMarks: {
      '1-Mark': qs.filter((q) => q.marks === 1).length,
      '2-Mark': qs.filter((q) => q.marks === 2).length,
    },
    archivedCount: getLocalQuestions().filter((q) => q.isArchived).length,
  };
}

export async function fetchHierarchy(examCategory?: string, gatePaper?: string): Promise<SubjectWithTopics[]> {
  try {
    const params = new URLSearchParams();
    if (examCategory) params.append('examCategory', examCategory);
    if (gatePaper) params.append('gatePaper', gatePaper);
    const url = `${API_BASE}/hierarchy${params.toString() ? `?${params.toString()}` : ''}`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        if (!examCategory && !gatePaper) {
          try {
            localStorage.setItem(HIERARCHY_CACHE_KEY, JSON.stringify(data));
          } catch {}
        }
        return data;
      }
    }
  } catch {
    // fallback
  }

  const cached = getLocalHierarchy();
  if (cached && cached.length > 0) {
    if (examCategory) {
      return cached.filter((s) => s.examCategory === examCategory);
    }
    return cached;
  }

  const qs = getLocalQuestions().filter((q) => !q.isArchived);
  const subjectMap = new Map<string, { id: number; topics: Map<string, { id: number; count: number }> }>();

  let subCounter = 1;
  let topCounter = 1;

  qs.forEach((q) => {
    const sName = q.subject.name;
    const tName = q.topic.name;

    if (!subjectMap.has(sName)) {
      subjectMap.set(sName, { id: subCounter++, topics: new Map() });
    }
    const s = subjectMap.get(sName)!;
    if (!s.topics.has(tName)) {
      s.topics.set(tName, { id: topCounter++, count: 0 });
    }
    s.topics.get(tName)!.count++;
  });

  const hierarchy: SubjectWithTopics[] = [];
  subjectMap.forEach((val, sName) => {
    const topics: Array<{ id: number; name: string; subjectId: number; _count?: { questions: number } }> = [];
    let sQuestionCount = 0;
    val.topics.forEach((tVal, tName) => {
      topics.push({
        id: tVal.id,
        name: tName,
        subjectId: val.id,
        _count: { questions: tVal.count },
      });
      sQuestionCount += tVal.count;
    });

    hierarchy.push({
      id: val.id,
      name: sName,
      topics,
      _count: { questions: sQuestionCount },
    });
  });

  return hierarchy;
}

export interface QuestionFilters {
  subjectId?: number;
  topicId?: number;
  type?: QuestionType;
  marks?: MarkValue;
  difficulty?: 'EASY' | 'MEDIUM' | 'HARD' | '';
  search?: string;
  includeArchived?: boolean;
  examCategory?: 'GATE' | 'JEE_MAINS' | string;
  gatePaper?: string;
}

export async function fetchQuestions(filters: QuestionFilters = {}): Promise<QuestionBankItem[]> {
  try {
    const params = new URLSearchParams();
    if (filters.subjectId) params.append('subjectId', String(filters.subjectId));
    if (filters.topicId) params.append('topicId', String(filters.topicId));
    if (filters.type) params.append('type', filters.type);
    if (filters.marks) params.append('marks', String(filters.marks));
    if (filters.difficulty) params.append('difficulty', filters.difficulty);
    if (filters.search) params.append('search', filters.search);
    if (filters.includeArchived) params.append('includeArchived', 'true');
    if (filters.examCategory) params.append('examCategory', filters.examCategory);
    if (filters.gatePaper) params.append('gatePaper', filters.gatePaper);

    const res = await fetch(`${API_BASE}/questions?${params.toString()}`, {
      headers: getAuthHeaders(),
      credentials: 'include',
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        if (!filters.subjectId && !filters.topicId && !filters.type && !filters.marks && !filters.difficulty && !filters.search && !filters.examCategory && !filters.gatePaper) {
          saveLocalQuestions(data);
        }
        return data;
      }
    }
  } catch {
    // fallback
  }

  let qs = getLocalQuestions();
  if (!filters.includeArchived) {
    qs = qs.filter((q) => !q.isArchived);
  }
  if (filters.type) {
    qs = qs.filter((q) => q.type === filters.type);
  }
  if (filters.marks) {
    qs = qs.filter((q) => q.marks === filters.marks);
  }
  if (filters.difficulty) {
    qs = qs.filter((q) => String(q.difficulty || 'MEDIUM').toUpperCase() === filters.difficulty);
  }
  if (filters.search && filters.search.trim()) {
    const s = filters.search.toLowerCase();
    qs = qs.filter((q) => q.questionText.toLowerCase().includes(s) || q.solution.toLowerCase().includes(s));
  }
  return qs;
}

export async function fetchBloomscrollFeedApi(options: {
  examCategory?: string;
  gatePaper?: string | null;
  subjectId?: number;
  topicId?: number;
  sectionMode?: 'ALL' | 'CORE' | 'MATH';
  excludeIds?: number[];
  limit?: number;
} = {}): Promise<{
  questions: QuestionBankItem[];
  totalAvailable: number;
  examCategory?: string;
  gatePaper?: string | null;
}> {
  const params = new URLSearchParams();
  if (options.examCategory) params.append('examCategory', options.examCategory);
  if (options.gatePaper) params.append('gatePaper', options.gatePaper);
  if (options.subjectId) params.append('subjectId', String(options.subjectId));
  if (options.topicId) params.append('topicId', String(options.topicId));
  if (options.sectionMode && options.sectionMode !== 'ALL') params.append('sectionMode', options.sectionMode);
  if (options.excludeIds && options.excludeIds.length > 0) {
    params.append('excludeIds', options.excludeIds.slice(-300).join(','));
  }
  if (options.limit) params.append('limit', String(options.limit));

  const res = await fetch(`${API_BASE}/questions/feed?${params.toString()}`, {
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error('Failed to load Bloomscroll feed.');
  }
  return await res.json();
}

export async function ingestTestData(testData: TestData): Promise<IngestResponse> {
  try {
    const res = await fetch(`${API_BASE}/ingest`, {
      method: 'POST',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify(testData),
    });
    if (res.ok) return await res.json();
    if (res.status === 401 || res.status === 403) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Teacher/Admin authentication required to ingest questions.');
    }
  } catch (err: any) {
    if (err?.message?.includes('Teacher/Admin') || err?.message?.includes('Access denied') || err?.message?.includes('Authentication')) {
      throw err;
    }
  }

  // Local ingest
  const existing = getLocalQuestions();
  let newInserted = 0;
  let duplicatesSkipped = 0;
  const insertedIds: number[] = [];

  const defaultSub = testData.defaultSubject || testData.subject || 'General / Unassigned';
  const defaultTop = testData.defaultTopic || testData.topic || 'General';

  testData.questions.forEach((q, idx) => {
    const qText = q.question.trim().toLowerCase();
    const isDup = existing.some((e) => e.questionText.trim().toLowerCase() === qText);

    if (isDup) {
      duplicatesSkipped++;
    } else {
      const newItem: QuestionBankItem = {
        id: existing.length + 1,
        contentHash: `local-${Date.now()}-${idx}`,
        subjectId: existing.length + 1,
        subject: { id: existing.length + 1, name: q.subject || defaultSub },
        topicId: existing.length + 1,
        topic: { id: existing.length + 1, name: q.topic || defaultTop },
        type: q.type,
        marks: q.marks,
        questionText: q.question,
        options: q.options,
        answer: q.answer,
        solution: q.solution || (q as any).explanation || '',
        sourceTestTitle: testData.title,
        isArchived: false,
        createdAt: new Date().toISOString(),
      };
      existing.push(newItem);
      newInserted++;
      insertedIds.push(newItem.id);
    }
  });

  saveLocalQuestions(existing);

  return {
    success: true,
    stats: {
      totalProcessed: testData.questions.length,
      newInserted,
      duplicatesSkipped,
      insertedIds,
    },
    message: `Processed ${testData.questions.length} questions: ${newInserted} new saved, ${duplicatesSkipped} duplicates skipped.`,
  };
}

export async function archiveQuestion(id: number, isArchived: boolean): Promise<{ success: boolean; message: string }> {
  try {
    const res = await fetch(`${API_BASE}/questions/${id}/archive`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify({ isArchived }),
    });
    if (res.ok) return await res.json();
    if (res.status === 401 || res.status === 403) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Teacher/Admin permission required.');
    }
  } catch (err: any) {
    if (err?.message?.includes('permission') || err?.message?.includes('Access denied') || err?.message?.includes('Authentication')) {
      throw err;
    }
  }

  const existing = getLocalQuestions();
  const found = existing.find((q) => q.id === id);
  if (found) {
    found.isArchived = isArchived;
    saveLocalQuestions(existing);
  }
  return { success: true, message: isArchived ? 'Archived locally' : 'Restored locally' };
}

export interface CreateQuestionPayload {
  subject: string;
  topic: string;
  type: QuestionType;
  marks: MarkValue;
  question: string;
  options?: string[];
  answer: unknown;
  solution: string;
  imageUrl?: string | null;
  solutionImageUrl?: string | null;
  examCategory?: 'GATE' | 'JEE_MAINS' | 'OTHER' | string;
  gatePaper?: string | null;
}

export async function createQuestion(payload: CreateQuestionPayload): Promise<QuestionBankItem> {
  const res = await fetch(`${API_BASE}/questions`, {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  if (res.ok) return await res.json();
  if (res.status >= 400 && res.status < 500) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || 'Failed to create question.');
  }

  const existing = getLocalQuestions();
  const newItem: QuestionBankItem = {
    id: existing.length + 1,
    contentHash: `local-${Date.now()}`,
    subjectId: existing.length + 1,
    subject: { id: existing.length + 1, name: payload.subject },
    topicId: existing.length + 1,
    topic: { id: existing.length + 1, name: payload.topic },
    type: payload.type,
    marks: payload.marks,
    questionText: payload.question,
    options: payload.options,
    answer: payload.answer as any,
    solution: payload.solution,
    sourceTestTitle: 'Manual Entry',
    isArchived: false,
    createdAt: new Date().toISOString(),
  };
  existing.push(newItem);
  saveLocalQuestions(existing);
  return newItem;
}

export interface CustomTestPayload {
  title?: string;
  description?: string;
  questionIds?: number[];
  rules?: Array<{
    subjectId?: number;
    topicId?: number;
    type?: QuestionType;
    marks?: MarkValue;
    count: number;
  }>;
  examCategory?: 'GATE' | 'JEE_MAINS' | string;
  gatePaper?: string;
}

export async function generateCustomTest(payload: CustomTestPayload): Promise<TestData> {
  try {
    const res = await fetch(`${API_BASE}/custom-test/generate`, {
      method: 'POST',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    if (res.ok) return await res.json();
  } catch {
    // fallback
  }

  const existing = getLocalQuestions().filter((q) => !q.isArchived);
  let selected: QuestionBankItem[] = [];

  if (payload.questionIds && payload.questionIds.length > 0) {
    const set = new Set(payload.questionIds);
    selected = existing.filter((q) => set.has(q.id));
  } else if (payload.rules && payload.rules.length > 0) {
    payload.rules.forEach((rule) => {
      let pool = existing;
      if (rule.type) pool = pool.filter((q) => q.type === rule.type);
      if (rule.marks) pool = pool.filter((q) => q.marks === rule.marks);
      const shuffled = [...pool].sort(() => 0.5 - Math.random());
      selected.push(...shuffled.slice(0, rule.count || 5));
    });
  }

  if (selected.length === 0) selected = existing.slice(0, 5);

  return {
    title: payload.title || 'Abhiyantra Custom GATE Mock Test',
    description: payload.description || 'Custom mock test synthesized by Abhiyantra Question Bank.',
    questions: selected.map((q, idx) => ({
      id: idx + 1,
      subject: q.subject.name,
      topic: q.topic.name,
      type: q.type,
      marks: q.marks,
      question: q.questionText,
      options: q.options,
      answer: q.answer,
      solution: q.solution || (q as any).explanation || '',
    })),
  };
}

export function getExportUrl(subjectId?: number, topicId?: number): string {
  const params = new URLSearchParams();
  if (subjectId) params.append('subjectId', String(subjectId));
  if (topicId) params.append('topicId', String(topicId));
  return `${API_BASE}/export?${params.toString()}`;
}


// ─── Authentication API Functions ───

export async function fetchCurrentUser(): Promise<UserProfile | null> {
  // 1. First check local storage so authenticated session persists instantly on refresh
  let localUser: UserProfile | null = null;
  try {
    const raw = localStorage.getItem('abhiyantra_user_profile');
    if (raw) localUser = JSON.parse(raw);
  } catch {
    // ignore
  }

  // 2. Query server session to sync with Bearer token & cookies
  try {
    const res = await fetch(`${API_BASE}/auth/me`, {
      headers: getAuthHeaders(),
      credentials: 'include',
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.user) {
        if (data.user.email === 'student-preview@abhiyantra.in') {
          return localUser || data.user;
        }
        const trackWasReset =
          Boolean(localUser?.hasCompletedTrackOnboarding && !data.user.hasCompletedTrackOnboarding) ||
          Boolean(localUser?.targetExam && !data.user.targetExam);
        if ((localUser?.id && localUser.id !== data.user.id) || trackWasReset) {
          clearUserScopedCaches();
          clearDashboardHomeCache();
          invalidateOfficialTestSeriesCache();
        }
        localStorage.setItem('abhiyantra_user_profile', JSON.stringify(data.user));
        return data.user;
      }
      // Server explicitly confirmed signed out — clear stale cached session & caches
      localStorage.removeItem('abhiyantra_user_profile');
      setStoredAuthToken(null);
      clearUserScopedCaches();
      return null;
    }
    if (res.status === 401 || res.status === 403) {
      localStorage.removeItem('abhiyantra_user_profile');
      setStoredAuthToken(null);
      clearUserScopedCaches();
      return null;
    }
  } catch {
    // transient network fallback
  }

  return localUser;
}

export async function loginWithGoogleApi(credential: string): Promise<UserProfile | null> {
  try {
    const utm = getStoredUtm();
    const res = await fetch(`${API_BASE}/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        credential,
        ...(utm || {}),
      }),
    });

    if (res.ok) {
      const data = await res.json();
      let prevUserId: string | null = null;
      try {
        const prevRaw = localStorage.getItem('abhiyantra_user_profile');
        prevUserId = prevRaw ? JSON.parse(prevRaw)?.id || null : null;
      } catch {}
      if (data.user && prevUserId && prevUserId !== data.user.id) {
        clearUserScopedCaches();
      } else if (data.user) {
        clearAllMemoryCache();
      }
      if (data.token) {
        setStoredAuthToken(data.token);
      }
      if (data.user) {
        localStorage.setItem('abhiyantra_user_profile', JSON.stringify(data.user));
        return data.user;
      }
    }
  } catch {
    // fail closed — never authenticate locally without server verification
  }

  return null;
}

export async function logoutUserApi(): Promise<void> {
  try {
    await fetch(`${API_BASE}/auth/logout`, {
      method: 'POST',
      headers: getAuthHeaders(),
      credentials: 'include',
    });
  } catch {
    // ignore
  }
  setStoredAuthToken(null);
  localStorage.removeItem('abhiyantra_user_profile');
  clearUserScopedCaches();
}

// ─── Report Cards API Functions ───

// ─── Question Hashing Helper ───
export function computeQuestionHash(q: Question): string {
  if (q.contentHash) return q.contentHash;
  const normText = (q.question || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const normType = (q.type || '').trim().toUpperCase();
  const normOpts = (q.options || [])
    .map((o) => o.trim().toLowerCase().replace(/\s+/g, ' '))
    .sort()
    .join('|||');
  let hash = 0;
  const str = `${normText}:::${normType}:::${normOpts}`;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return `qhash_${Math.abs(hash).toString(16)}`;
}

export function doesBookmarkMatchQuestion(b: BookmarkItem, q: Question): boolean {
  const clientHash = computeQuestionHash(q);
  if (b.questionHash === clientHash) return true;
  if (q.contentHash && b.questionHash === q.contentHash) return true;
  const snap = b.questionSnapshotJson as any;
  if (!snap) return false;
  if (snap.contentHash && q.contentHash && snap.contentHash === q.contentHash) return true;
  const normSnapQ = String(snap.question || snap.questionText || '').trim().replace(/\s+/g, ' ');
  const normQ = String(q.question || (q as any).questionText || '').trim().replace(/\s+/g, ' ');
  if (normSnapQ && normQ && normSnapQ === normQ) {
    const snapType = String(snap.type || 'MCQ').toUpperCase();
    const qType = String(q.type || 'MCQ').toUpperCase();
    return snapType === qType;
  }
  return false;
}

// ─── Report Cards API Functions ───

function matchesLocalScope(examCategory: string | undefined | null, scope?: string): boolean {
  if (!scope || scope === 'ALL') return true;
  const cat = String(examCategory || 'GATE').toUpperCase();
  if (scope === 'COMPETITIVE') return cat !== 'OTHER';
  if (scope === 'ACADEMICS' || scope === 'OTHER') return cat === 'OTHER';
  return cat === scope.toUpperCase();
}

export function getLocalReportCards(scope?: string): SavedReportCard[] {
  try {
    const raw = localStorage.getItem(SAVED_REPORTS_KEY);
    if (!raw) return [];
    const list: SavedReportCard[] = JSON.parse(raw);
    if (!Array.isArray(list)) return [];

    // Deduplicate identical double-click submissions (matching backend 15s window)
    const deduped: SavedReportCard[] = [];
    for (const card of list) {
      const cardTime = new Date(card.submittedAt).getTime();
      const idx = deduped.findIndex((existing) => {
        if (existing.publishedTestId && card.publishedTestId && existing.publishedTestId !== card.publishedTestId) {
          return false;
        }
        if (existing.testTitle !== card.testTitle) return false;
        if (String(existing.mode || 'EXAM').toUpperCase() !== String(card.mode || 'EXAM').toUpperCase()) return false;
        if (Math.abs(existing.score - card.score) > 0.01) return false;
        return Math.abs(new Date(existing.submittedAt).getTime() - cardTime) < 15000;
      });
      if (idx === -1) {
        deduped.push(card);
      } else if (String(deduped[idx].id).startsWith('local_') && !String(card.id).startsWith('local_')) {
        deduped[idx] = card;
      }
    }
    return deduped
      .filter((c) => matchesLocalScope(c.examCategory, scope))
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
  } catch {
    return [];
  }
}

function saveLocalReportCard(rc: SavedReportCard, replaceLocalId?: string): void {
  try {
    let list = getLocalReportCards();
    if (replaceLocalId) {
      list = list.filter((item) => item.id !== replaceLocalId);
    }
    // Remove if identical 15s double-click attempt already exists
    list = list.filter((item) => {
      if (item.id === rc.id) return false;
      const sameTitle = item.testTitle === rc.testTitle;
      const sameTotal = item.totalQuestions === rc.totalQuestions;
      const sameScore = Math.abs(item.score - rc.score) < 0.01;
      const timeDiff = Math.abs(new Date(item.submittedAt).getTime() - new Date(rc.submittedAt).getTime());
      if (sameTitle && sameTotal && sameScore && timeDiff < 15000) {
        return false;
      }
      return true;
    });

    const updated = [rc, ...list];
    localStorage.setItem(SAVED_REPORTS_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
}

export async function saveReportCardApi(results: TestResults): Promise<SavedReportCard | null> {
  const payload = {
    publishedTestId: results.testData.id || undefined,
    testTitle: results.testData.title || 'Mock Test',
    examCategory: results.testData.examCategory || results.examCategory || 'GATE',
    mode: (results.mode || 'EXAM').toUpperCase(),
    totalQuestions: results.questionResults.length,
    maxMarks: results.maxMarks,
    score: results.totalScore,
    accuracy: results.accuracy,
    correctCount: results.totalCorrect,
    incorrectCount: results.totalIncorrect,
    unattemptedCount: results.totalUnattempted,
    positiveMarks: results.positiveMarks,
    negativeMarks: results.negativeMarks,
    timeTakenSeconds: results.timeTaken,
    attemptStartedAt: new Date(Date.now() - Math.max(0, results.timeTaken) * 1000).toISOString(),
    allocatedSeconds: (results as any).allocatedSeconds || (
      Number(results.testData.duration || (results.testData as any).durationMinutes) > 0
        ? Math.round(Number(results.testData.duration || (results.testData as any).durationMinutes) * 60)
        : (results.testData.questions.length <= 15 ? 1800 : results.testData.questions.length <= 35 ? 5400 : 10800)
    ),
    breakdownJson: {
      byType: results.byType,
      byMarks: results.byMarks,
      bySubject: results.bySubject || {},
    },
    detailedReviewJson: results.questionResults,
  };

  // 1. Immediately guarantee local persistence (tagged by active userId to prevent cross-account leaks)
  let currentUserId: string | undefined;
  let userEmail: string | undefined;
  let userName: string | undefined;
  try {
    const userProfileRaw = localStorage.getItem('abhiyantra_user_profile');
    if (userProfileRaw) {
      const u = JSON.parse(userProfileRaw);
      currentUserId = u?.id;
      userEmail = u?.email;
      userName = u?.name;
    }
  } catch {}

  const localId = `local_rc_${Date.now()}`;
  const localRc: SavedReportCard = {
    id: localId,
    ...payload,
    ...(currentUserId ? { userId: currentUserId } : {}),
    mode: payload.mode as 'EXAM' | 'PRACTICE',
    submittedAt: new Date().toISOString(),
  } as SavedReportCard;
  saveLocalReportCard(localRc);

  // Auto-sync into local mistake notebook
  syncLocalMistakesFromResults(results);

  // 2. Synchronize with remote server/PostgreSQL if available
  try {

    const res = await fetch(`${API_BASE}/report-cards`, {
      method: 'POST',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify({ ...payload, userEmail, userName }),
    });

    if (res.ok) {
      const authHeader = res.headers.get('x-auth-token');
      if (authHeader) setStoredAuthToken(authHeader);

      const data = await res.json();
      if (data && data.reportCard) {
        const hydrated: SavedReportCard = {
          ...data.reportCard,
          answerSheetSubmission: data.answerSheetSubmission || data.reportCard.answerSheetSubmission || null,
          rankPrediction: data.rankPrediction ?? null,
          gamificationDelta: data.gamificationDelta ?? null,
          serverNow: data.serverNow,
        };
        // Replace temporary local ID with remote reportCard ID and clear dashboard summary cache
        saveLocalReportCard(hydrated, localId);
        clearDashboardHomeCache();
        return hydrated;
      }
    }
  } catch {
    // fallback cleanly to local
  }

  return localRc;
}

export async function syncLocalReportCardsToCloud(): Promise<void> {
  const token = getStoredAuthToken();
  let currentUserId: string | undefined = undefined;
  let userEmail: string | undefined = undefined;
  let userName: string | undefined = undefined;
  try {
    const raw = localStorage.getItem('abhiyantra_user_profile');
    if (raw) {
      const u = JSON.parse(raw);
      currentUserId = u?.id;
      userEmail = u?.email;
      userName = u?.name;
    }
  } catch {}

  // If neither token nor userEmail exists, user is truly not logged in
  if (!token && !userEmail) return;

  const localCards = getLocalReportCards();
  const unsynced = localCards.filter((c) => {
    if (!String(c.id).startsWith('local_')) return false;
    const stampedId = (c as any).userId;
    return !stampedId || (currentUserId && stampedId === currentUserId);
  });
  if (unsynced.length === 0) return;

  try {
    const res = await fetch(`${API_BASE}/report-cards/sync`, {
      method: 'POST',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify({ reportCards: unsynced, userEmail, userName }),
    });

    if (res.ok) {
      const authHeader = res.headers.get('x-auth-token');
      if (authHeader) setStoredAuthToken(authHeader);

      // Re-fetch cloud report cards to sync local storage completely
      const remoteRes = await fetch(`${API_BASE}/report-cards`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (remoteRes.ok) {
        const cloudCards = await remoteRes.json();
        if (Array.isArray(cloudCards) && cloudCards.length > 0) {
          localStorage.setItem(SAVED_REPORTS_KEY, JSON.stringify(cloudCards));
        }
      }
    }
  } catch {
    // ignore
  }
}

export interface StudentCategoryCounts {
  all: number;
  competitive: number;
  academics: number;
  gate: number;
  jeeMains: number;
  other: number;
}

export interface StudentReportSummary {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  targetExam?: string | null;
  gateSubject?: string | null;
  academicClass?: string | null;
  isSubscribed: boolean;
  subscriptionTier?: string | null;
  totalTests: number;
  avgScorePercent: number;
  avgAccuracy: number;
  bestScore: number;
  mistakeCount: number;
  categoryCounts?: StudentCategoryCounts;
  lastAttemptAt?: string | null;
}

export async function fetchLeaderboardApi(
  period: 'daily' | 'weekly' = 'daily',
  examCategory?: string | null,
  academicClass?: string | null
): Promise<import('../types').LeaderboardPayload | null> {
  try {
    const params = new URLSearchParams({ period });
    if (examCategory) params.set('examCategory', examCategory);
    if (academicClass) params.set('academicClass', academicClass);
    const res = await fetch(`${API_BASE}/dashboard/gamification/leaderboard?${params.toString()}`, {
      headers: getAuthHeaders(),
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.leaderboard || null;
  } catch {
    return null;
  }
}

export async function fetchGamificationSummaryApi(): Promise<import('../types').GamificationSummary | null> {
  try {
    const res = await fetch(`${API_BASE}/dashboard/gamification/summary`, {
      headers: getAuthHeaders(),
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.summary || null;
  } catch {
    return null;
  }
}

export async function applyStreakFreezeApi(): Promise<{ ok: boolean; error?: string; summary?: import('../types').GamificationSummary | null }> {
  const res = await fetch(`${API_BASE}/dashboard/gamification/freeze`, {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, error: data.error || 'Could not use streak freeze.' };
  clearDashboardHomeCache();
  return { ok: true, summary: data.summary || null };
}

export async function updateDailyGoalApi(target: number): Promise<import('../types').GamificationSummary | null> {
  const res = await fetch(`${API_BASE}/dashboard/gamification/daily-goal`, {
    method: 'PATCH',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify({ target }),
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => ({}));
  clearDashboardHomeCache();
  return data.summary || null;
}

export async function acknowledgeBadgesApi(badgeKeys?: string[]): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/dashboard/gamification/badges/ack`, {
      method: 'POST',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify({ badgeKeys }),
    });
    if (!res.ok) return false;
    clearDashboardHomeCache();
    return true;
  } catch {
    return false;
  }
}

export async function fetchStudentsReportSummaryApi(scope: string = 'ALL'): Promise<StudentReportSummary[]> {
  const res = await fetch(`${API_BASE}/report-cards/admin/students?scope=${encodeURIComponent(scope)}`, {
    headers: getAuthHeaders(),
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Failed to load students summary.');
  }
  const data = await res.json();
  return Array.isArray(data.students) ? data.students : [];
}

export async function fetchReportCardsApi(
  studentId?: string,
  examCategory?: string,
  scope?: string
): Promise<SavedReportCard[]> {
  const effectiveScope = scope || (examCategory === 'OTHER' ? 'ACADEMICS' : examCategory);
  try {
    const params = new URLSearchParams();
    if (studentId) params.set('studentId', studentId);
    if (examCategory) params.set('examCategory', examCategory);
    if (scope) params.set('scope', scope);
    const qs = params.toString();
    const url = `${API_BASE}/report-cards${qs ? `?${qs}` : ''}`;
    const res = await fetch(url, {
      headers: getAuthHeaders(),
      credentials: 'include',
      cache: 'no-store',
    });
    if (res.ok) {
      const authHeader = res.headers.get('x-auth-token');
      if (authHeader) setStoredAuthToken(authHeader);

      const data = await res.json();
      if (Array.isArray(data)) {
        // Deduplicate rapid 15s double-clicks matching backend rule
        const deduped: SavedReportCard[] = [];
        for (const item of data) {
          const isDupe = deduped.some((d) => {
            if (d.publishedTestId && item.publishedTestId && d.publishedTestId !== item.publishedTestId) return false;
            if (d.testTitle !== item.testTitle) return false;
            if (d.mode !== item.mode) return false;
            if (Math.abs(d.score - item.score) > 0.01) return false;
            const diff = Math.abs(new Date(d.submittedAt).getTime() - new Date(item.submittedAt).getTime());
            return diff < 15000;
          });
          if (!isDupe) deduped.push(item);
        }

        // Only update localStorage for signed-in student's own reports (preserving other-scope cached cards)
        if (!studentId) {
          if (!effectiveScope || effectiveScope === 'ALL') {
            localStorage.setItem(SAVED_REPORTS_KEY, JSON.stringify(deduped));
          } else {
            const otherScopeCards = getLocalReportCards().filter(
              (c) => !matchesLocalScope(c.examCategory, effectiveScope)
            );
            localStorage.setItem(SAVED_REPORTS_KEY, JSON.stringify([...deduped, ...otherScopeCards]));
          }
        }
        return deduped;
      }
    }
  } catch {
    // fallback
  }

  return studentId ? [] : getLocalReportCards(effectiveScope);
}

export async function fetchReportCardDetailApi(id: string): Promise<SavedReportCard | null> {
  try {
    const res = await fetch(`${API_BASE}/report-cards/${id}`, {
      headers: getAuthHeaders(),
      credentials: 'include',
      cache: 'no-store',
    });
    if (res.ok) {
      return await res.json();
    }
  } catch {
    // fallback
  }

  const list = getLocalReportCards();
  return list.find((rc) => rc.id === id) || null;
}

// ─── Mistake Notebook Functions ───

export function getLocalMistakes(scope?: string): MistakeEntry[] {
  try {
    const raw = localStorage.getItem(SAVED_MISTAKES_KEY);
    const list: MistakeEntry[] = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((m) => matchesLocalScope(m.examCategory, scope)) : [];
  } catch {
    return [];
  }
}

export function saveLocalMistakes(mistakes: MistakeEntry[]): void {
  try {
    localStorage.setItem(SAVED_MISTAKES_KEY, JSON.stringify(mistakes));
  } catch {
    // ignore
  }
}

export function syncLocalMistakesFromResults(results: TestResults): void {
  const currentMistakes = getLocalMistakes();
  const mistakeMap = new Map<string, MistakeEntry>();
  currentMistakes.forEach((m) => mistakeMap.set(m.questionHash, m));
  const resolvedExamCategory = results.testData.examCategory || results.examCategory || 'GATE';

  for (const qr of results.questionResults) {
    if (!qr || !qr.question) continue;
    const q = qr.question;
    const qHash = computeQuestionHash(q);
    const subject = q.subject || results.testData.subject || 'General / Unassigned';
    const topic = q.topic || results.testData.topic || 'General';

    if (qr.isAttempted && !qr.isCorrect) {
      const existing = mistakeMap.get(qHash);
      if (existing) {
        existing.wrongCount += 1;
        existing.status = 'NEEDS_REVIEW';
        existing.examCategory = resolvedExamCategory;
        existing.lastWrongAt = new Date().toISOString();
        existing.questionSnapshotJson = q;
        existing.subject = subject;
        existing.topic = topic;
      } else {
        mistakeMap.set(qHash, {
          id: `mistake_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          userId: 'student',
          questionHash: qHash,
          questionSnapshotJson: q,
          examCategory: resolvedExamCategory,
          subject,
          topic,
          wrongCount: 1,
          status: 'NEEDS_REVIEW',
          lastWrongAt: new Date().toISOString(),
          masteredAt: null,
        });
      }
    } else if (qr.isCorrect) {
      const existing = mistakeMap.get(qHash);
      if (existing) {
        existing.status = 'MASTERED';
        existing.masteredAt = new Date().toISOString();
      }
    }
  }

  saveLocalMistakes(Array.from(mistakeMap.values()));
}

export async function fetchMistakesApi(studentId?: string, scope?: string): Promise<MistakeEntry[]> {
  try {
    const params = new URLSearchParams();
    if (studentId) params.set('studentId', studentId);
    if (scope) params.set('scope', scope);
    const qs = params.toString();
    const url = `${API_BASE}/mistakes${qs ? `?${qs}` : ''}`;
    const res = await fetch(url, {
      headers: getAuthHeaders(),
      credentials: 'include',
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        if (!studentId && (!scope || scope === 'ALL')) {
          saveLocalMistakes(data);
        }
        return data;
      }
    }
  } catch {
    // fallback
  }
  return studentId ? [] : getLocalMistakes(scope);
}

export async function updateMistakeStatusApi(
  id: string,
  status: 'NEEDS_REVIEW' | 'MASTERED'
): Promise<boolean> {
  const list = getLocalMistakes();
  const item = list.find((m) => m.id === id);
  if (item) {
    item.status = status;
    item.masteredAt = status === 'MASTERED' ? new Date().toISOString() : null;
    saveLocalMistakes(list);
  }

  try {
    const res = await fetch(`${API_BASE}/mistakes/${id}`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify({ status }),
    });
    return res.ok;
  } catch {
    return true;
  }
}

// ─── Bookmark Functions ───

export function getLocalBookmarks(): BookmarkItem[] {
  try {
    const raw = localStorage.getItem(SAVED_BOOKMARKS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalBookmarks(bookmarks: BookmarkItem[]): void {
  try {
    localStorage.setItem(SAVED_BOOKMARKS_KEY, JSON.stringify(bookmarks));
  } catch {
    // ignore
  }
}

export async function fetchBookmarksApi(scope?: string): Promise<BookmarkItem[]> {
  try {
    const url = scope
      ? `${API_BASE}/bookmarks?scope=${encodeURIComponent(scope)}`
      : `${API_BASE}/bookmarks`;
    const res = await fetch(url, {
      headers: getAuthHeaders(),
      credentials: 'include',
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        if (!scope || scope === 'ALL') saveLocalBookmarks(data);
        return data;
      }
    }
  } catch {
    // fallback
  }
  return getLocalBookmarks().filter((b) => matchesLocalScope(b.examCategory, scope));
}

export async function toggleBookmarkApi(
  question: Question,
  note?: string
): Promise<{ bookmarked: boolean; item?: BookmarkItem; deletedQuestionHash?: string }> {
  const qHash = computeQuestionHash(question);
  const list = getLocalBookmarks();
  const existingIdx = list.findIndex((b) => doesBookmarkMatchQuestion(b, question));

  let isBookmarked = false;
  let bookmarkedItem: BookmarkItem | undefined = undefined;

  if (existingIdx >= 0) {
    list.splice(existingIdx, 1);
    isBookmarked = false;
  } else {
    bookmarkedItem = {
      id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      userId: 'student',
      questionHash: qHash,
      questionSnapshotJson: question,
      subject: question.subject || 'General / Unassigned',
      topic: question.topic || 'General',
      note: note || '',
      createdAt: new Date().toISOString(),
    };
    list.unshift(bookmarkedItem);
    isBookmarked = true;
  }
  saveLocalBookmarks(list);

  try {
    const res = await fetch(`${API_BASE}/bookmarks/toggle`, {
      method: 'POST',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify({ question, note }),
    });
    if (res.ok) {
      const data = await res.json();
      const resolvedBookmarked = Boolean(data.bookmarked);
      const resolvedItem: BookmarkItem | undefined = data.item || data.bookmark || (resolvedBookmarked ? bookmarkedItem : undefined);
      const latestLocal = getLocalBookmarks().filter((b) => !doesBookmarkMatchQuestion(b, question));
      if (resolvedBookmarked && resolvedItem) {
        saveLocalBookmarks([resolvedItem, ...latestLocal]);
      } else {
        saveLocalBookmarks(latestLocal);
      }
      return {
        bookmarked: resolvedBookmarked,
        item: resolvedItem,
        deletedQuestionHash: data.deletedQuestionHash,
      };
    }
  } catch {
    // fallback
  }

  return { bookmarked: isBookmarked, item: bookmarkedItem };
}

export async function updateBookmarkNoteApi(id: string, note: string): Promise<boolean> {
  const list = getLocalBookmarks();
  const item = list.find((b) => b.id === id);
  if (item) {
    item.note = note;
    saveLocalBookmarks(list);
  }

  try {
    const res = await fetch(`${API_BASE}/bookmarks/${id}`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify({ note }),
    });
    return res.ok;
  } catch {
    return true;
  }
}

// ─── Analytics Summary Functions ───

export function computeLocalAnalyticsSummary(reportCards: SavedReportCard[]): AnalyticsSummary {
  if (reportCards.length === 0) {
    return {
      totalTests: 0,
      avgAccuracy: 0,
      avgScorePercent: 0,
      totalTimeSpentSeconds: 0,
      trends: [],
      subjectMastery: [],
      weakTopics: [],
    };
  }

  let totalScoreSum = 0;
  let totalMaxMarksSum = 0;
  let totalAccuracySum = 0;
  let totalTime = 0;

  const sorted = [...reportCards].sort(
    (a, b) => new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime()
  );

  const trends = sorted.map((rc) => {
    const maxM = rc.maxMarks || (rc.totalQuestions ? rc.totalQuestions * 2 : 100);
    const scorePct = maxM > 0 ? (rc.score / maxM) * 100 : 0;
    totalScoreSum += rc.score;
    totalMaxMarksSum += maxM;
    totalAccuracySum += rc.accuracy || 0;
    totalTime += rc.timeTakenSeconds || 0;

    return {
      date: new Date(rc.submittedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      testTitle: rc.testTitle,
      scorePercent: Math.round(scorePct * 10) / 10,
      accuracy: Math.round((rc.accuracy || 0) * 10) / 10,
      score: rc.score,
      maxMarks: maxM,
    };
  });

  type Agg = {
    totalQuestions: number;
    attempted: number;
    correct: number;
    incorrect: number;
    unattempted: number;
    timeSpent: number;
  };

  const subjectMap = new Map<string, { agg: Agg; topics: Map<string, Agg> }>();

  reportCards.forEach((rc) => {
    const reviews: QuestionResult[] = rc.detailedReviewJson || [];
    reviews.forEach((qr) => {
      const q = qr.question;
      const sub = (q && q.subject) || 'General / Unassigned';
      const top = (q && q.topic) || 'General';

      if (!subjectMap.has(sub)) {
        subjectMap.set(sub, {
          agg: { totalQuestions: 0, attempted: 0, correct: 0, incorrect: 0, unattempted: 0, timeSpent: 0 },
          topics: new Map(),
        });
      }
      const sEntry = subjectMap.get(sub)!;
      if (!sEntry.topics.has(top)) {
        sEntry.topics.set(top, { totalQuestions: 0, attempted: 0, correct: 0, incorrect: 0, unattempted: 0, timeSpent: 0 });
      }
      const tEntry = sEntry.topics.get(top)!;

      [sEntry.agg, tEntry].forEach((target) => {
        target.totalQuestions += 1;
        target.timeSpent += qr.timeSpentSeconds || 0;
        if (qr.isAttempted) {
          target.attempted += 1;
          if (qr.isCorrect) target.correct += 1;
          else target.incorrect += 1;
        } else {
          target.unattempted += 1;
        }
      });
    });
  });

  const getStatus = (accuracy: number): 'STRONG' | 'MODERATE' | 'WEAK' => {
    if (accuracy >= 75) return 'STRONG';
    if (accuracy >= 50) return 'MODERATE';
    return 'WEAK';
  };

  const subjectMastery: SubjectMastery[] = [];
  const weakTopics: TopicMastery[] = [];

  subjectMap.forEach((val, subName) => {
    const sAcc = val.agg.attempted > 0 ? (val.agg.correct / val.agg.attempted) * 100 : 0;
    const sAvgTime = val.agg.attempted > 0 ? Math.round(val.agg.timeSpent / val.agg.attempted) : 0;

    const topicList: TopicMastery[] = [];
    val.topics.forEach((tAgg, topName) => {
      const tAcc = tAgg.attempted > 0 ? (tAgg.correct / tAgg.attempted) * 100 : 0;
      const tAvgTime = tAgg.attempted > 0 ? Math.round(tAgg.timeSpent / tAgg.attempted) : 0;
      const status = getStatus(tAcc);

      const topicItem: TopicMastery = {
        topic: topName,
        subject: subName,
        totalQuestions: tAgg.totalQuestions,
        attempted: tAgg.attempted,
        correct: tAgg.correct,
        incorrect: tAgg.incorrect,
        unattempted: tAgg.unattempted,
        accuracy: Math.round(tAcc * 10) / 10,
        avgTimeSeconds: tAvgTime,
        status,
      };
      topicList.push(topicItem);
      if (status === 'WEAK' && tAgg.attempted > 0) {
        weakTopics.push(topicItem);
      }
    });

    subjectMastery.push({
      subject: subName,
      totalQuestions: val.agg.totalQuestions,
      attempted: val.agg.attempted,
      correct: val.agg.correct,
      incorrect: val.agg.incorrect,
      unattempted: val.agg.unattempted,
      accuracy: Math.round(sAcc * 10) / 10,
      scorePercent: Math.round(sAcc * 10) / 10,
      avgTimeSeconds: sAvgTime,
      status: getStatus(sAcc),
      topics: topicList,
    });
  });

  return {
    totalTests: reportCards.length,
    avgAccuracy: Math.round((totalAccuracySum / reportCards.length) * 10) / 10,
    avgScorePercent: totalMaxMarksSum > 0 ? Math.round((totalScoreSum / totalMaxMarksSum) * 1000) / 10 : 0,
    totalTimeSpentSeconds: totalTime,
    trends,
    subjectMastery,
    weakTopics,
  };
}

export async function fetchAnalyticsSummaryApi(studentId?: string, scope?: string): Promise<AnalyticsSummary> {
  try {
    const params = new URLSearchParams();
    if (studentId) params.set('studentId', studentId);
    if (scope) params.set('scope', scope);
    const qs = params.toString();
    const url = `${API_BASE}/analytics/summary${qs ? `?${qs}` : ''}`;
    const res = await fetch(url, {
      headers: getAuthHeaders(),
      credentials: 'include',
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      if (data && typeof data.totalTests === 'number') {
        return data;
      }
    }
  } catch {
    // fallback
  }
  if (studentId) {
    return {
      totalTests: 0,
      avgAccuracy: 0,
      avgScorePercent: 0,
      totalTimeSpentSeconds: 0,
      trends: [],
      subjectMastery: [],
      weakTopics: [],
    };
  }
  const cards = getLocalReportCards(scope);
  return computeLocalAnalyticsSummary(cards);
}

// ─── Reset / Clear Database Function ───
export async function clearPlatformDataApi(target: 'all' | 'questions' | 'report-cards' = 'all'): Promise<boolean> {
  if (target === 'all' || target === 'questions') {
    localStorage.removeItem(LOCAL_STORAGE_KEY);
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify([]));
  }
  if (target === 'all' || target === 'report-cards') {
    localStorage.removeItem(SAVED_REPORTS_KEY);
    localStorage.setItem(SAVED_REPORTS_KEY, JSON.stringify([]));
    localStorage.removeItem(SAVED_MISTAKES_KEY);
    localStorage.setItem(SAVED_MISTAKES_KEY, JSON.stringify([]));
    localStorage.removeItem(SAVED_BOOKMARKS_KEY);
    localStorage.setItem(SAVED_BOOKMARKS_KEY, JSON.stringify([]));
  }

  try {
    const res = await fetch(`${API_BASE}/admin/clear-data`, {
      method: 'POST',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify({ target }),
    });
    return res.ok;
  } catch {
    return true;
  }
}

// ─── Payment & Subscription APIs ───

const pricingPlansCache = new Map<string, { data: any; ts: number }>();
const PRICING_CACHE_TTL_MS = 5 * 60 * 1000;

export function clearPricingPlansCache(): void {
  pricingPlansCache.clear();
}

export async function fetchPricingPlansApi(examCategory?: 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'ALL' | string): Promise<{
  plans: any[];
  rankPushPlans?: any[];
  storeCatalog?: {
    allAccess?: any[];
    gate?: any[];
    rankPush?: any[];
    jee?: any[];
    boards?: any[];
    jam?: any[];
    skills?: any[];
  };
  upi: { payeeId: string; payeeName: string; qrImageUrl?: string };
}> {
  const cacheKey = examCategory || 'DEFAULT';
  const memCached = pricingPlansCache.get(cacheKey);
  if (memCached && Date.now() - memCached.ts < PRICING_CACHE_TTL_MS) {
    return memCached.data;
  }

  try {
    const query = examCategory ? `?exam=${encodeURIComponent(examCategory)}` : '';
    const res = await fetch(`${API_BASE}/payment/plans${query}`, {
      headers: getAuthHeaders(),
      credentials: 'include',
    });
    if (res.ok) {
      const data = await res.json();
      pricingPlansCache.set(cacheKey, { data, ts: Date.now() });
      return data;
    }
  } catch {
    // fallback
  }

  const isJee = examCategory === 'JEE_MAINS';
  const isJam = examCategory === 'IIT_JAM';
  const isGate = examCategory === 'GATE';

  const defaultPlans = isJee
    ? [
        {
          id: 'jee-complete-pass',
          name: 'JEE Main + Advanced Complete Mock Series (2026/2027)',
          price: 299,
          originalPrice: 999,
          discountBadge: '70% OFF · NTA + Adv',
          durationDays: 365,
          popular: true,
          features: [
            'Full 75-Question Authentic JEE Mains NTA CBT Mock Tests',
            'All Physics, Chemistry & Mathematics Subject & Chapter Papers',
            'Custom Test Builder with Unlimited Question Pool',
            'JEE Mains Authentic Marking Scheme (+4, -1)',
            'Step-by-Step Solutions with Mathematical Formulations',
            'Mistake Notebook & 1-Click Retest on Missed Questions',
            'AI-Powered Weak Topic Diagnosis & Ranking Insights',
            'Valid for 1 Full Year (Through JEE 2027)',
          ],
        },
      ]
    : isJam
    ? [
        {
          id: 'jam-complete-pass',
          name: 'IIT JAM Complete Mock Test Series (2026/2027)',
          price: 99,
          originalPrice: 499,
          discountBadge: '80% OFF - Limited Special',
          durationDays: 365,
          popular: true,
          features: [
            'Full 60-Question Authentic IIT JAM CBT Mock Tests (MCQ + MSQ + NAT)',
            'All IIT JAM Subject-Wise & Chapter-Wise Practice Papers',
            'Custom Test Builder with Unlimited Question Pool',
            'IIT JAM Official Marking Scheme (+1, -1/3 & +2, -2/3)',
            'Step-by-Step Solutions with Mathematical Formulations',
            'Mistake Notebook & 1-Click Retest on Missed Questions',
            'AI-Powered Weak Topic Diagnosis & Ranking Insights',
            'Valid for 1 Full Year (Through IIT JAM 2027)',
          ],
        },
      ]
    : isGate
    ? [
        {
          id: 'gate-complete-pass',
          name: 'GATE CSE & DA Complete Mock Test Series (2026/2027)',
          price: 299,
          originalPrice: 999,
          discountBadge: '70% OFF · Launch Offer',
          durationDays: 365,
          popular: true,
          features: [
            'Full 65-Question Authentic GATE CBT Mock Tests',
            'All Subject-Wise, Chapter-Wise & Engineering Maths Papers',
            'Custom Test Builder with Unlimited Question Pool',
            'GATE Authentic Marking Scheme (+1, -1/3 & +2, -2/3)',
            'Step-by-Step Solutions with Mathematical Formulations',
            'Mistake Notebook & 1-Click Retest on Missed Questions',
            'AI-Powered Weak Topic Diagnosis & Ranking Insights',
            'Valid for 1 Full Year (Through GATE 2027)',
          ],
        },
      ]
    : [
        {
          id: 'complete-pro-pass',
          name: 'All-Access Complete Pro Pass (All Exams)',
          price: 499,
          originalPrice: 1499,
          discountBadge: '80% OFF · Best Value',
          durationDays: 365,
          popular: true,
          features: [
            'Full Authentic CBT Mock Tests & All Subject/Topic Papers',
            'Custom Test Builder with Full Question Pool',
            'Step-by-Step Solutions with Mathematical Formulations',
            'Mistake Notebook & 1-Click Retest on Missed Questions',
            'AI-Powered Weak Topic Diagnosis & Percentile Ranking',
            'Unlimited Retakes on all Mock & Sectional Papers',
            'Valid for 1 Full Year (Through 2027 Examinations)',
          ],
        },
      ];

  return {
    plans: defaultPlans,
    upi: {
      payeeId: 'harshsaini0912@okhdfcbank',
      payeeName: 'Abhiyantra Test Series',
      qrImageUrl: '/payment-qr.jpg',
    },
  };
}

export async function createPaymentIntentApi(planId: string): Promise<any> {
  const res = await fetch(`${API_BASE}/payment/create-intent`, {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify({ planId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to create payment intent');
  }
  return await res.json();
}

export async function submitUtrPaymentApi(planId: string, utrNumber: string, orderId?: string): Promise<any> {
  const res = await fetch(`${API_BASE}/payment/submit-utr`, {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify({ planId, utrNumber, orderId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to submit UTR verification.');
  }

  // Update local profile state ONLY if server explicitly reports verified subscription
  if (data.isSubscribed) {
    try {
      const raw = localStorage.getItem('abhiyantra_user_profile');
      if (raw) {
        const u = JSON.parse(raw);
        u.isSubscribed = true;
        u.subscriptionTier = data.tier || planId;
        if (data.subscriptionUntil) u.subscriptionUntil = data.subscriptionUntil;
        localStorage.setItem('abhiyantra_user_profile', JSON.stringify(u));
      }
    } catch {
      // ignore
    }
  }

  return data;
}

export async function fetchSubscriptionStatusApi(): Promise<any> {
  try {
    const res = await fetch(`${API_BASE}/payment/status`, {
      headers: getAuthHeaders(),
      credentials: 'include',
    });
    if (res.ok) {
      return await res.json();
    }
  } catch {
    // ignore
  }
  return { isSubscribed: false, payments: [] };
}

export async function fetchAdminPaymentsApi(): Promise<any> {
  const res = await fetch(`${API_BASE}/payment/admin/all`, {
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to fetch admin payments.');
  }
  return await res.json();
}

export async function verifyAdminPaymentApi(
  paymentId: string,
  status: 'VERIFIED' | 'REJECTED' | 'PENDING',
  adminNote?: string
): Promise<any> {
  const res = await fetch(`${API_BASE}/payment/admin/verify`, {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify({ paymentId, status, adminNote }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to update payment status.');
  }
  return await res.json();
}

// ─── Admin User & Role Management APIs ───

export async function fetchAdminUsersApi(): Promise<any> {
  const res = await fetch(`${API_BASE}/auth/admin/users`, {
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to fetch platform users.');
  }
  return await res.json();
}

export async function updateUserRoleApi(userId: string, role: 'STUDENT' | 'TEACHER' | 'ADMIN'): Promise<any> {
  const res = await fetch(`${API_BASE}/auth/admin/users/${userId}/role`, {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify({ role }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to update user role.');
  }
  return await res.json();
}

// ─── Razorpay Standard Checkout APIs ───

export async function createRazorpayOrderApi(amountInPaise: number, receipt?: string, notes?: Record<string, any>): Promise<{
  order_id: string;
  amount: number;
  currency: string;
  key_id?: string;
}> {
  const res = await fetch(`${API_BASE}/create-order`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({
      amount: amountInPaise,
      currency: 'INR',
      receipt,
      notes,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to create Razorpay order.');
  }
  return data;
}

export async function verifyRazorpayPaymentApi(payload: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  planId?: string;
  planName?: string;
  amount?: number;
  userEmail?: string;
  userName?: string;
}): Promise<{ success: boolean; message: string; payment_id?: string; order_id?: string }> {
  const res = await fetch(`${API_BASE}/verify-payment`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Razorpay payment verification failed.');
  }

  // Update local profile state so UI updates immediately
  try {
    const raw = localStorage.getItem('abhiyantra_user_profile');
    if (raw) {
      const u = JSON.parse(raw);
      u.isSubscribed = true;
      u.subscriptionTier = data.subscriptionTier || payload.planId || 'complete-pro-pass';
      if (data.subscriptionUntil) u.subscriptionUntil = data.subscriptionUntil;
      localStorage.setItem('abhiyantra_user_profile', JSON.stringify(u));
    }
  } catch {
    // ignore
  }

  return data;
}

export async function syncRazorpayPaymentsApi(): Promise<{
  success: boolean;
  message: string;
  syncedCount: number;
  totalChecked: number;
  syncedPayments: string[];
}> {
  const res = await fetch(`${API_BASE}/razorpay/sync`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to sync Razorpay payments.');
  }
  return data;
}

// ─── Test Series APIs (Official Teacher Series & Personal Series) ───

export async function saveStudentOnboardingApi(payload: {
  targetExam?: import('../types').TargetExamTrack | null;
  gateSubject?: string | null;
  academicClass?: import('../types').AcademicClassCode | null;
  includeSkills?: boolean;
}): Promise<{
  success: boolean;
  targetExam: string | null;
  gateSubject?: string | null;
  academicClass?: import('../types').AcademicClassCode | null;
  hasCompletedTrackOnboarding?: boolean;
}> {
  const res = await fetch(`${API_BASE}/auth/onboarding`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to save student focus preferences.');
  }
  if (data.token) {
    try {
      localStorage.setItem('abhiyantra_auth_token', data.token);
    } catch {}
  }
  try {
    const raw = localStorage.getItem('abhiyantra_user_profile');
    if (raw) {
      const u = JSON.parse(raw);
      u.targetExam = data.targetExam ?? u.targetExam ?? null;
      u.gateSubject = data.gateSubject ?? null;
      u.academicClass = data.academicClass ?? u.academicClass ?? null;
      u.hasCompletedTrackOnboarding = Boolean(data.hasCompletedTrackOnboarding ?? true);
      localStorage.setItem('abhiyantra_user_profile', JSON.stringify(u));
    }
  } catch {}
  invalidateOfficialTestSeriesCache();
  clearDashboardHomeCache();
  return data;
}

export async function updateTargetExamApi(
  targetExam: import('../types').TargetExamTrack,
  gateSubject?: string | null
): Promise<{ success: boolean; targetExam: string | null; gateSubject?: string | null }> {
  return await saveStudentOnboardingApi({ targetExam, gateSubject });
}

function persistUpdatedUserSnapshot(updatedUser: UserProfile | null | undefined, token?: string): void {
  if (token) {
    try {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } catch {}
  }
  if (updatedUser) {
    try {
      localStorage.setItem('abhiyantra_user_profile', JSON.stringify(updatedUser));
      if (updatedUser.targetExam) {
        localStorage.setItem('abhiyantra_active_exam', updatedUser.targetExam);
      } else {
        localStorage.removeItem('abhiyantra_active_exam');
      }
      if (updatedUser.gateSubject) {
        localStorage.setItem('abhiyantra_active_gate_subject', updatedUser.gateSubject);
      } else {
        localStorage.removeItem('abhiyantra_active_gate_subject');
      }
    } catch {}
  }
  invalidateOfficialTestSeriesCache();
  clearDashboardHomeCache();
}

export async function updateUserProfileApi(payload: {
  name?: string;
  avatarUrl?: string | null;
}): Promise<{ success: boolean; user: UserProfile; token?: string }> {
  const res = await fetch(`${API_BASE}/auth/profile`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to update profile.');
  }
  persistUpdatedUserSnapshot(data.user, data.token);
  return data;
}

export async function updateStudySettingsApi(payload: {
  competitiveTrack?: 'NONE' | 'GATE' | 'JEE_MAINS' | 'IIT_JAM';
  gateSubject?: string | null;
  academicClass?: import('../types').AcademicClassCode | 'NONE' | null;
}): Promise<{ success: boolean; user: UserProfile; token?: string }> {
  const res = await fetch(`${API_BASE}/auth/study-settings`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to update study settings.');
  }
  persistUpdatedUserSnapshot(data.user, data.token);
  return data;
}

export interface OfficialTestItem {
  id: string;
  title: string;
  description: string | null;
  category: string;
  examCategory?: string;
  gatePaper?: string | null;
  academicClass?: import('../types').AcademicClassCode | string | null;
  subject: string | null;
  totalQuestions: number;
  totalMarks: number;
  durationMinutes: number;
  creatorRole: string;
  isOfficial?: boolean;
  isFree?: boolean;
  requiresAnswerSheet?: boolean;
  uploadWindowMinutes?: number;
  opensAt?: string | null;
  isTimeLocked?: boolean;
  pendingGradingCount?: number;
  hasRevisionNotes?: boolean;
  revisionNotesFileName?: string | null;
  revisionNotesSizeBytes?: number | null;
  matchingReelSlug?: string | null;
  _count?: { answerSheetSubmissions: number };
  createdAt: string;
  creator?: { name: string; email: string };
}

const OFFICIAL_TESTS_CACHE_PREFIX = 'abhiyantra_official_tests_v4_';

function getUserScopeForTestsCache(): string {
  try {
    const raw = localStorage.getItem('abhiyantra_user_profile');
    if (!raw) return 'guest';
    const u = JSON.parse(raw);
    return `${u.id || 'u'}_${u.targetExam || 'none'}_${u.academicClass || 'noclass'}`;
  } catch {
    return 'guest';
  }
}

export function getCachedOfficialTestSeries(examCategory?: string, gatePaper?: string, academicClass?: string): OfficialTestItem[] | null {
  try {
    const key = `${OFFICIAL_TESTS_CACHE_PREFIX}${getUserScopeForTestsCache()}_${examCategory || 'ALL'}_${gatePaper || 'ALL'}_${academicClass || 'ALL'}`;
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.tests)) return parsed.tests as OfficialTestItem[];
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function invalidateOfficialTestSeriesCache() {
  invalidateMemoryCachePrefix('official_tests_');
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(OFFICIAL_TESTS_CACHE_PREFIX)) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}

export async function fetchOfficialTestSeriesApi(
  examCategory?: string,
  gatePaper?: string,
  academicClass?: string
): Promise<{
  tests: OfficialTestItem[];
}> {
  const params = new URLSearchParams();
  if (examCategory) params.append('examCategory', examCategory);
  if (gatePaper) params.append('gatePaper', gatePaper);
  if (academicClass) params.append('academicClass', academicClass);
  const url = `${API_BASE}/test-series/official${params.toString() ? `?${params.toString()}` : ''}`;
  const scope = getUserScopeForTestsCache();
  const dedupeKey = `official_tests_${scope}_${examCategory || 'ALL'}_${gatePaper || 'ALL'}_${academicClass || 'ALL'}`;

  return dedupedMemoryFetch(dedupeKey, async () => {
    const res = await fetch(url, {
      headers: { ...getAuthHeaders() },
      credentials: 'include',
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Failed to fetch official test series.');
    }
    const data = await res.json();
    try {
      const key = `${OFFICIAL_TESTS_CACHE_PREFIX}${scope}_${examCategory || 'ALL'}_${gatePaper || 'ALL'}_${academicClass || 'ALL'}`;
      localStorage.setItem(key, JSON.stringify({ tests: data.tests || [], ts: Date.now() }));
    } catch {
      // ignore quota errors
    }
    return data;
  });
}

export async function fetchOfficialTestByIdApi(id: string): Promise<{ test: any }> {
  const res = await fetch(`${API_BASE}/test-series/official/${id}`, {
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Failed to load official test paper.');
  }
  return await res.json();
}

export async function uploadOfficialTestSeriesApi(payload: {
  title?: string;
  description?: string;
  category?: string;
  examCategory?: 'GATE' | 'JEE_MAINS' | 'OTHER' | string;
  gatePaper?: string | null;
  academicClass?: import('../types').AcademicClassCode | null;
  subject?: string;
  isFree?: boolean;
  requiresAnswerSheet?: boolean;
  uploadWindowMinutes?: number;
  opensAt?: string | null;
  scheduleClosesAt?: string | null;
  testData: any;
}): Promise<{ success: boolean; message: string; test: any; qbResult?: any }> {
  const res = await fetch(`${API_BASE}/test-series/upload`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to upload official test series.');
  }
  return data;
}

export async function toggleOfficialTestAccessApi(
  testId: string,
  isFree: boolean
): Promise<{ success: boolean; message: string; test: { id: string; title: string; isFree: boolean } }> {
  const res = await fetch(`${API_BASE}/test-series/${testId}/access`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({ isFree }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to update test access level.');
  }
  return data;
}

export async function fetchPersonalTestSeriesApi(examCategory?: string): Promise<{
  tests: Array<{
    id: string;
    title: string;
    description: string | null;
    category: string;
    examCategory?: string;
    subject: string | null;
    totalQuestions: number;
    totalMarks: number;
    durationMinutes: number;
    createdAt: string;
  }>;
}> {
  const url = examCategory
    ? `${API_BASE}/test-series/my-personal?examCategory=${encodeURIComponent(examCategory)}`
    : `${API_BASE}/test-series/my-personal`;
  const res = await fetch(url, {
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Failed to fetch personal test series.');
  }
  return await res.json();
}

export async function fetchPersonalTestByIdApi(id: string): Promise<{ test: any }> {
  const res = await fetch(`${API_BASE}/test-series/my-personal/${id}`, {
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Failed to load personal test.');
  }
  return await res.json();
}

export async function savePersonalTestSeriesApi(payload: {
  title: string;
  description?: string;
  category?: string;
  examCategory?: 'GATE' | 'JEE_MAINS' | 'OTHER' | string;
  gatePaper?: string | null;
  academicClass?: import('../types').AcademicClassCode | null;
  subject?: string;
  testData: any;
}): Promise<{ success: boolean; message: string; test: any; qbResult?: any }> {
  const res = await fetch(`${API_BASE}/test-series/save-personal`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to save personal test series.');
  }
  return data;
}

export async function deleteTestSeriesApi(id: string): Promise<{ success: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/test-series/${id}`, {
    method: 'DELETE',
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to delete test series.');
  }
  return data;
}

export async function uploadTestRevisionNotesApi(
  testId: string,
  payload: { fileName: string; pdfBase64: string }
): Promise<{
  success: boolean;
  hasRevisionNotes: boolean;
  revisionNotesFileName: string | null;
  revisionNotesSizeBytes: number | null;
}> {
  const res = await fetch(`${API_BASE}/test-series/${testId}/revision-notes`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to upload revision notes PDF.');
  }
  return data;
}

export async function deleteTestRevisionNotesApi(
  testId: string
): Promise<{
  success: boolean;
  hasRevisionNotes: boolean;
  revisionNotesFileName: string | null;
  revisionNotesSizeBytes: number | null;
}> {
  const res = await fetch(`${API_BASE}/test-series/${testId}/revision-notes`, {
    method: 'DELETE',
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to delete revision notes PDF.');
  }
  return data;
}

export function getTestRevisionNotesUrl(testId: string): string {
  return `${API_BASE}/test-series/${encodeURIComponent(testId)}/revision-notes`;
}

export async function fetchTestRevisionNotesBlobUrlApi(
  testId: string
): Promise<{ blobUrl: string }> {
  const res = await fetch(`${API_BASE}/test-series/${testId}/revision-notes`, {
    method: 'GET',
    headers: { ...getAuthHeaders() },
    credentials: 'include',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to open revision notes PDF.');
  }
  const blob = await res.blob();
  return {
    blobUrl: URL.createObjectURL(blob),
  };
}

export interface UploadDiagramPayload {
  imageBase64: string;
  filename?: string;
  questionId?: number | string;
  isSolution?: boolean;
}

export interface UploadDiagramResponse {
  success: boolean;
  url: string;
  cdnUrl?: string | null;
  localUrl: string;
  githubUrl?: string | null;
  filename: string;
  storage: 'github_cdn' | 'local_public' | 'data_url';
  sizeBytes: number;
  dbSynced?: boolean;
}

export async function uploadDiagramApi(payload: UploadDiagramPayload): Promise<UploadDiagramResponse> {
  const res = await fetch(`${API_BASE}/diagrams/upload`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to upload diagram.');
  }
  return data;
}

export async function removeDiagramApi(payload: { questionId?: number | string; isSolution?: boolean }): Promise<{ success: boolean }> {
  const res = await fetch(`${API_BASE}/diagrams/remove`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to remove diagram.');
  }
  return data;
}

export async function updateTestSeriesApi(
  id: string,
  payload: {
    title?: string;
    description?: string;
    category?: string;
    examCategory?: 'GATE' | 'JEE_MAINS' | 'OTHER' | string;
    gatePaper?: string | null;
    academicClass?: import('../types').AcademicClassCode | null;
    subject?: string;
    duration?: number;
    durationMinutes?: number;
    totalMarks?: number;
    isFree?: boolean;
    requiresAnswerSheet?: boolean;
    uploadWindowMinutes?: number;
    opensAt?: string | null;
    scheduleClosesAt?: string | null;
    questions?: any[];
  }
): Promise<{ success: boolean; message: string; test?: any }> {
  const res = await fetch(`${API_BASE}/test-series/${id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to update test series.');
  }
  return data;
}

// ─── Written Answer Sheet Upload & Faculty Inspection APIs ───

export interface TestAnswerSheetQueueItem {
  reportCardId: string;
  testTitle: string;
  mode: string;
  score: number;
  maxMarks: number;
  accuracy: number;
  submittedAt: string;
  gradingBreakdown?: import('../types').ReportGradingBreakdown | null;
  student: {
    id: string;
    name: string;
    email: string;
    avatarUrl?: string | null;
    targetExam?: string | null;
    gateSubject?: string | null;
  };
  submission: (AnswerSheetSubmissionSummary & { files: AnswerSheetFileMeta[] }) | null;
}

export async function initAnswerSheetApi(
  reportCardId: string,
  attemptStartedAt?: string
): Promise<{ submission: AnswerSheetSubmissionSummary; serverNow: string }> {
  const res = await fetch(`${API_BASE}/answer-sheets/init`, {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify({ reportCardId, attemptStartedAt }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to initialize answer sheet upload window.');
  return data;
}

export async function createAnswerSheetQrTokenApi(
  submissionId: string
): Promise<{ token: string; uploadDeadlineAt: string; serverNow: string }> {
  const res = await fetch(`${API_BASE}/answer-sheets/${submissionId}/qr-token`, {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to generate QR upload link.');
  return data;
}

export async function fetchAnswerSheetStatusApi(
  submissionId: string,
  handoffToken?: string
): Promise<{
  submission: AnswerSheetSubmissionSummary & { stagedKeys?: string[] };
  questions?: AnswerSheetQuestionRef[];
  serverNow: string;
}> {
  const headers = handoffToken
    ? { 'Content-Type': 'application/json', 'x-sheet-token': handoffToken }
    : getAuthHeaders();
  const res = await fetch(`${API_BASE}/answer-sheets/${submissionId}/status`, {
    method: 'GET',
    headers,
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load submission status.');
  return data;
}

export async function uploadAnswerSheetPartApi(
  submissionId: string,
  payload: {
    fileKey: string;
    fileName: string;
    mimeType: string;
    pageOrder: number;
    chunkIndex: number;
    totalChunks: number;
    chunkBase64: string;
    captureMethod: 'LIVE_CAMERA' | 'PDF_UPLOAD';
  },
  handoffToken?: string
): Promise<{ success: boolean; serverNow: string }> {
  const headers = handoffToken
    ? { 'Content-Type': 'application/json', 'x-sheet-token': handoffToken }
    : getAuthHeaders();
  const res = await fetch(`${API_BASE}/answer-sheets/${submissionId}/upload-part`, {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Upload failed.');
  return data;
}

export async function finalizeAnswerSheetApi(
  submissionId: string,
  captureMethod: 'LIVE_CAMERA' | 'PDF_UPLOAD',
  handoffToken?: string
): Promise<{ success: boolean; submission: AnswerSheetSubmissionSummary }> {
  const headers = handoffToken
    ? { 'Content-Type': 'application/json', 'x-sheet-token': handoffToken }
    : getAuthHeaders();
  const res = await fetch(`${API_BASE}/answer-sheets/${submissionId}/finalize`, {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify({ captureMethod }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to finalize answer sheet.');
  return data;
}

export async function fetchTestAnswerSheetsQueueApi(
  publishedTestId: string
): Promise<{
  test: {
    id: string;
    title: string;
    examCategory: string;
    totalMarks: number;
    totalQuestions: number;
    requiresAnswerSheet: boolean;
    uploadWindowMinutes: number;
    questions?: AnswerSheetQuestionRef[];
  };
  items: TestAnswerSheetQueueItem[];
}> {
  const res = await fetch(`${API_BASE}/answer-sheets/test/${publishedTestId}`, {
    method: 'GET',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load answer sheet submissions.');
  return data;
}

export async function inspectAnswerSheetApi(
  submissionId: string
): Promise<{
  submission: AnswerSheetSubmissionSummary & {
    files: AnswerSheetFileMeta[];
    questions?: AnswerSheetQuestionRef[];
    reportCard?: {
      id: string;
      testTitle: string;
      score: number;
      maxMarks: number;
      accuracy: number;
      submittedAt: string;
      gradingBreakdown?: import('../types').ReportGradingBreakdown | null;
    } | null;
  };
}> {
  const res = await fetch(`${API_BASE}/answer-sheets/${encodeURIComponent(submissionId)}/inspect`, {
    method: 'GET',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to inspect answer sheet.');
  return data;
}

export async function fetchAnswerSheetBlobUrlApi(
  submissionId: string,
  fileKey: string
): Promise<{ blobUrl: string; mimeType: string }> {
  const res = await fetch(`${API_BASE}/answer-sheets/${submissionId}/file/${encodeURIComponent(fileKey)}`, {
    method: 'GET',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to fetch answer sheet file.');
  }
  const blob = await res.blob();
  return {
    blobUrl: URL.createObjectURL(blob),
    mimeType: blob.type || res.headers.get('Content-Type') || 'application/octet-stream',
  };
}

export async function saveAnswerSheetReviewApi(
  submissionId: string,
  payload: { writtenScore?: number | null; teacherScore?: number | null; teacherRemarks: string }
): Promise<{
  success: boolean;
  submission: Partial<AnswerSheetSubmissionSummary>;
  reportCard?: { id: string; score: number; accuracy: number; facultyGrading: import('../types').FacultyGradingMeta | null } | null;
}> {
  const res = await fetch(`${API_BASE}/answer-sheets/${submissionId}/review`, {
    method: 'PATCH',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to save faculty review.');
  invalidateOfficialTestSeriesCache();
  clearDashboardHomeCache();
  return data;
}

export async function uploadCheckedAnswerSheetApi(
  submissionId: string,
  file: File,
  onProgress?: (label: string) => void
): Promise<{ checkedFile: import('../types').CheckedAnswerSheetMeta }> {
  const CHUNK_BYTES = 1.4 * 1024 * 1024;
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const totalChunks = Math.max(1, Math.ceil(bytes.length / CHUNK_BYTES));

  const toB64 = (slice: Uint8Array) => {
    let bin = '';
    const step = 0x8000;
    for (let i = 0; i < slice.length; i += step) {
      bin += String.fromCharCode(...slice.subarray(i, i + step));
    }
    return btoa(bin);
  };

  let lastData: any = null;
  for (let c = 0; c < totalChunks; c++) {
    onProgress?.(
      totalChunks > 1
        ? `Uploading checked sheet (${c + 1}/${totalChunks})...`
        : 'Uploading checked answer sheet...'
    );
    const start = c * CHUNK_BYTES;
    const end = Math.min(bytes.length, start + CHUNK_BYTES);
    const res = await fetch(`${API_BASE}/answer-sheets/${submissionId}/checked-part`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      credentials: 'include',
      body: JSON.stringify({
        fileName: file.name || 'checked_sheet.pdf',
        mimeType: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
        chunkIndex: c,
        totalChunks,
        chunkBase64: toB64(bytes.subarray(start, end)),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Failed to upload checked answer sheet.');
    lastData = data;
  }

  if (!lastData?.checkedFile) {
    throw new Error('Checked answer sheet upload did not complete.');
  }
  return { checkedFile: lastData.checkedFile };
}

export async function deleteCheckedAnswerSheetApi(submissionId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/answer-sheets/${submissionId}/checked`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to remove checked answer sheet.');
}

export async function fetchCheckedAnswerSheetBlobUrlApi(
  submissionId: string
): Promise<{ blobUrl: string; mimeType: string }> {
  const res = await fetch(`${API_BASE}/answer-sheets/${submissionId}/checked-file`, {
    method: 'GET',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to load checked answer sheet.');
  }
  const blob = await res.blob();
  return {
    blobUrl: URL.createObjectURL(blob),
    mimeType: blob.type || res.headers.get('Content-Type') || 'application/pdf',
  };
}

const DASHBOARD_HOME_CACHE_PREFIX = 'abhiyantra_dashboard_home_';

export function getCachedDashboardHome(
  cacheKeySuffix?: string
): import('../types').DashboardHomePayload | null {
  const cacheKey = `${DASHBOARD_HOME_CACHE_PREFIX}${cacheKeySuffix || 'me'}`;
  try {
    const raw = localStorage.getItem(cacheKey) || sessionStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      ts: number;
      data: import('../types').DashboardHomePayload;
    };
    return parsed?.data ?? null;
  } catch {
    return null;
  }
}

export async function fetchDashboardHomeApi(options?: {
  forceRefresh?: boolean;
  cacheKeySuffix?: string;
}): Promise<import('../types').DashboardHomePayload> {
  const cacheKey = `${DASHBOARD_HOME_CACHE_PREFIX}${options?.cacheKeySuffix || 'me'}`;
  const fetcher = async () => {
    const res = await fetch(`${API_BASE}/dashboard/home`, {
      method: 'GET',
      headers: getAuthHeaders(),
      credentials: 'include',
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Failed to load dashboard.');

    try {
      localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data }));
    } catch {
      // ignore storage quota
    }
    return data as import('../types').DashboardHomePayload;
  };

  if (options?.forceRefresh) {
    invalidateMemoryCachePrefix(cacheKey);
  }
  return dedupedMemoryFetch(cacheKey, fetcher, options?.forceRefresh ? 0 : 20_000);
}

export function clearDashboardHomeCache(): void {
  invalidateMemoryCachePrefix(DASHBOARD_HOME_CACHE_PREFIX);
  removeLocalSwrPrefix(DASHBOARD_HOME_CACHE_PREFIX);
  try {
    const toDelete: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(DASHBOARD_HOME_CACHE_PREFIX)) toDelete.push(k);
    }
    toDelete.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // ignore
  }
}

export async function fetchAdminPromoCodesApi(): Promise<{
  promoCodes: import('../types').PromoCodeRecord[];
  redemptions: import('../types').PromoRedemptionRecord[];
  availablePlans: import('../types').PromoEligiblePlanOption[];
}> {
  const res = await fetch(`${API_BASE}/promo-codes/admin`, {
    headers: getAuthHeaders(),
    credentials: 'include',
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load promo codes.');
  return data;
}

export async function createAdminPromoCodeApi(payload: {
  code: string;
  promoType: 'FREE_ACCESS' | 'DISCOUNT_PERCENT';
  discountPercent?: number | null;
  targetPlanId: string;
  durationDays: number;
  maxUses: number;
  expiresAt?: string | null;
  note?: string | null;
}): Promise<{ success: boolean; promoCode: import('../types').PromoCodeRecord }> {
  const res = await fetch(`${API_BASE}/promo-codes/admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to create promo code.');
  return data;
}

export async function previewPromoCodeApi(
  code: string,
  planId?: string
): Promise<import('../types').PromoPreviewResponse> {
  const res = await fetch(`${API_BASE}/promo-codes/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    credentials: 'include',
    body: JSON.stringify({ code, planId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Invalid promo code.');
  return data;
}

export async function updateAdminPromoCodeApi(
  id: string,
  payload: { isActive?: boolean; maxUses?: number; expiresAt?: string | null }
): Promise<{ success: boolean; promoCode: import('../types').PromoCodeRecord }> {
  const res = await fetch(`${API_BASE}/promo-codes/admin/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to update promo code.');
  return data;
}

export async function deleteAdminPromoCodeApi(id: string): Promise<{ success: boolean }> {
  const res = await fetch(`${API_BASE}/promo-codes/admin/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to delete promo code.');
  return data;
}

export async function fetchMyPromoStatusApi(): Promise<import('../types').MyPromoStatusResponse> {
  const res = await fetch(`${API_BASE}/promo-codes/my-status`, {
    headers: getAuthHeaders(),
    credentials: 'include',
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to check promo status.');
  return data;
}

export async function redeemPromoCodeApi(code: string): Promise<import('../types').RedeemPromoResponse> {
  const res = await fetch(`${API_BASE}/promo-codes/redeem`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    credentials: 'include',
    body: JSON.stringify({ code }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to redeem promo code.');
  invalidateMemoryCachePrefix('official_tests_');
  clearDashboardHomeCache();
  return data;
}

// ─── Admin Course & Plan Pricing APIs ───

export async function fetchAdminPlanPricingApi(): Promise<{ success: boolean; plans: import('../types').AdminPlanConfig[] }> {
  const res = await fetch(`${API_BASE}/payment/admin/plans`, {
    headers: getAuthHeaders(),
    credentials: 'include',
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load course pricing.');
  return data;
}

export async function updateAdminPlanPricingApi(
  planId: string,
  payload: {
    name: string;
    originalPrice: number;
    price: number;
    discountBadge: string;
    durationDays: number;
    popular?: boolean;
  }
): Promise<{ success: boolean; plan: import('../types').AdminPlanConfig }> {
  const res = await fetch(`${API_BASE}/payment/admin/plans/${encodeURIComponent(planId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to update course pricing.');
  clearPricingPlansCache();
  return data;
}

export async function resetAdminPlanPricingApi(planId: string): Promise<{ success: boolean; plan: import('../types').AdminPlanConfig }> {
  const res = await fetch(`${API_BASE}/payment/admin/plans/${encodeURIComponent(planId)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to reset course pricing.');
  clearPricingPlansCache();
  return data;
}

// ─── Phase 2: PYQ Reels Feed & Admin Manager APIs ───

export async function fetchPyqReelsApi(params?: {
  exam?: string;
  video?: string;
  offset?: number;
  limit?: number;
}): Promise<{
  items: import('../types').PyqReelItem[];
  total: number;
  hasMore: boolean;
  activeIndex: number;
}> {
  const qs = new URLSearchParams();
  if (params?.exam) qs.set('exam', params.exam);
  if (params?.video) qs.set('video', params.video);
  if (params?.offset !== undefined) qs.set('offset', String(params.offset));
  if (params?.limit !== undefined) qs.set('limit', String(params.limit));
  const queryStr = qs.toString() ? `?${qs.toString()}` : '';
  const memKey = `pyq_reels_${params?.exam || 'ALL'}_${params?.video || ''}_${params?.offset || 0}_${params?.limit || 10}`;

  return dedupedMemoryFetch(
    memKey,
    async () => {
      const res = await fetch(`${API_BASE}/pyq-reels${queryStr}`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({ items: [], total: 0, hasMore: false, activeIndex: 0 }));
      if (!res.ok) throw new Error(data.error || 'Failed to load PYQ reels.');
      return data;
    },
    30_000
  );
}

export function trackReelEventApi(payload: {
  eventType: import('../types').PyqReelEventType;
  reelId?: string | null;
  slug?: string | null;
  exam?: string | null;
  filterChip?: string | null;
}): void {
  try {
    void fetch(`${API_BASE}/pyq-reels/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      credentials: 'include',
      keepalive: true,
      body: JSON.stringify(payload),
    }).catch(() => {});
  } catch {
    // non-fatal telemetry
  }
}

export async function fetchYoutubeReelMetaApi(url: string): Promise<{
  success: boolean;
  youtubeVideoId: string;
  normalizedUrl: string;
  thumbnailUrl: string;
  title: string | null;
  authorName: string | null;
  duplicateWarning: { id: string; title: string; slug: string } | null;
}> {
  const res = await fetch(`${API_BASE}/pyq-reels/admin/youtube-meta?url=${encodeURIComponent(url)}`, {
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Invalid YouTube URL.');
  return data;
}

export async function fetchAdminManageReelsApi(): Promise<{
  reels: import('../types').PyqReelAdminItem[];
  linkableTests: import('../types').PyqReelLinkableTest[];
}> {
  const res = await fetch(`${API_BASE}/pyq-reels/admin/manage`, {
    headers: getAuthHeaders(),
    credentials: 'include',
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load Reels manager.');
  return data;
}

export async function createPyqReelApi(payload: {
  youtubeUrl: string;
  title: string;
  exam: string;
  yearLabel?: string | null;
  subject?: string | null;
  chapter?: string | null;
  linkedTestId?: string | null;
  notesUrl?: string | null;
  isPinned?: boolean;
  isActive?: boolean;
  slug?: string | null;
  allowDuplicate?: boolean;
}): Promise<{ success: boolean; reel: import('../types').PyqReelItem }> {
  const res = await fetch(`${API_BASE}/pyq-reels/admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data.error || 'Failed to add reel.');
    err.code = data.code;
    err.duplicate = data.duplicate;
    throw err;
  }
  invalidateMemoryCachePrefix('pyq_reels_');
  invalidateOfficialTestSeriesCache();
  return data;
}

export async function updatePyqReelApi(
  id: string,
  payload: Partial<{
    youtubeUrl: string;
    title: string;
    exam: string;
    yearLabel: string | null;
    subject: string | null;
    chapter: string | null;
    linkedTestId: string | null;
    notesUrl: string | null;
    isPinned: boolean;
    isActive: boolean;
    sortOrder: number;
    slug: string;
    allowDuplicate: boolean;
  }>
): Promise<{ success: boolean; reel: import('../types').PyqReelItem }> {
  const res = await fetch(`${API_BASE}/pyq-reels/admin/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data.error || 'Failed to update reel.');
    err.code = data.code;
    err.duplicate = data.duplicate;
    throw err;
  }
  invalidateMemoryCachePrefix('pyq_reels_');
  invalidateOfficialTestSeriesCache();
  return data;
}

export async function reorderPyqReelsApi(orderedIds: string[]): Promise<{ success: boolean }> {
  const res = await fetch(`${API_BASE}/pyq-reels/admin/reorder`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    credentials: 'include',
    body: JSON.stringify({ orderedIds }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to save reel order.');
  invalidateMemoryCachePrefix('pyq_reels_');
  return data;
}

export async function deletePyqReelApi(id: string): Promise<{ success: boolean }> {
  const res = await fetch(`${API_BASE}/pyq-reels/admin/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to delete reel.');
  invalidateMemoryCachePrefix('pyq_reels_');
  invalidateOfficialTestSeriesCache();
  return data;
}



