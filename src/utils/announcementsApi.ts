import { clearDashboardHomeCache, getAuthHeaders } from './api';
import {
  dedupedMemoryFetch,
  invalidateMemoryCachePrefix,
  readLocalSwrCache,
  removeLocalSwrPrefix,
  writeLocalSwrCache,
} from './networkCache';

const ANNOUNCEMENTS_CACHE_PREFIX = 'abhiyantra_announcements_v1_';

export function getCachedAnnouncements(): AcademicAnnouncementItem[] | null {
  return readLocalSwrCache<AcademicAnnouncementItem[]>(`${ANNOUNCEMENTS_CACHE_PREFIX}ALL`);
}

export function invalidateAnnouncementsCache() {
  invalidateMemoryCachePrefix('announcements_');
  removeLocalSwrPrefix(ANNOUNCEMENTS_CACHE_PREFIX);
}

export type AnnouncementCategory = 'PROCTORED_TEST' | 'MOCK_TEST' | 'PLAN' | 'NOTICE';
export type AnnouncementTrack = 'ALL' | 'BOARDS' | 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'SKILLS';

export interface LinkedAnnouncementAttempt {
  reportCardId: string;
  score: number;
  maxMarks: number;
  accuracy: number;
  submittedAt: string;
}

export interface LinkedAnnouncementTest {
  id: string;
  title: string;
  durationMinutes: number;
  totalMarks: number;
  isFree: boolean;
  examCategory: string;
  gatePaper?: string | null;
  academicClass?: string | null;
  opensAt?: string | null;
  isAttempted?: boolean;
  latestAttempt?: LinkedAnnouncementAttempt | null;
}

export interface AcademicAnnouncementItem {
  id: string;
  title: string;
  description: string;
  category: AnnouncementCategory | string;
  targetTrack?: AnnouncementTrack | string;
  targetClass: string;
  gatePaper?: string | null;
  scheduledDate?: string | null;
  closesAt?: string | null;
  timeSlot?: string | null;
  actionUrl?: string | null;
  linkedTestId?: string | null;
  linkedTest?: LinkedAnnouncementTest | null;
  isPinned: boolean;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: {
    name: string;
    role: string;
  };
}

export interface CreateAnnouncementPayload {
  title: string;
  description: string;
  category: AnnouncementCategory | string;
  targetTrack?: AnnouncementTrack | string;
  targetClass: string;
  gatePaper?: string | null;
  scheduledDate?: string | null;
  closesAt?: string | null;
  timeSlot?: string | null;
  actionUrl?: string | null;
  linkedTestId?: string | null;
  opensAt?: string | null;
  isPinned?: boolean;
}

export async function fetchAnnouncementsApi(params?: {
  limit?: number;
  category?: string;
  targetTrack?: string;
  targetClass?: string;
  upcomingOnly?: boolean;
}): Promise<AcademicAnnouncementItem[]> {
  const qs = new URLSearchParams();
  if (params?.limit) qs.set('limit', String(params.limit));
  if (params?.category && params.category !== 'ALL') qs.set('category', params.category);
  if (params?.targetTrack && params.targetTrack !== 'ALL') qs.set('targetTrack', params.targetTrack);
  if (params?.targetClass && params.targetClass !== 'All') qs.set('targetClass', params.targetClass);
  if (params?.upcomingOnly) qs.set('upcomingOnly', '1');
  const query = qs.toString();
  const dedupeKey = `announcements_${query || 'ALL'}`;

  return dedupedMemoryFetch(dedupeKey, async () => {
    const res = await fetch(`/api/announcements${query ? `?${query}` : ''}`, {
      credentials: 'include',
      headers: getAuthHeaders(),
    });
    if (!res.ok) throw new Error('Failed to load announcements');
    const data = await res.json();
    const list: AcademicAnnouncementItem[] = Array.isArray(data.announcements) ? data.announcements : [];
    if (!query) {
      writeLocalSwrCache(`${ANNOUNCEMENTS_CACHE_PREFIX}ALL`, list);
    }
    return list;
  });
}

export async function createAnnouncementApi(
  payload: CreateAnnouncementPayload
): Promise<AcademicAnnouncementItem> {
  const res = await fetch('/api/announcements', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to publish announcement');
  invalidateAnnouncementsCache();
  clearDashboardHomeCache();
  return data.announcement;
}

export async function updateAnnouncementApi(
  id: string,
  payload: Partial<CreateAnnouncementPayload>
): Promise<AcademicAnnouncementItem> {
  const res = await fetch(`/api/announcements/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to update announcement');
  invalidateAnnouncementsCache();
  clearDashboardHomeCache();
  return data.announcement;
}

export async function deleteAnnouncementApi(id: string): Promise<void> {
  const res = await fetch(`/api/announcements/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: getAuthHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to delete announcement');
  invalidateAnnouncementsCache();
  clearDashboardHomeCache();
}
