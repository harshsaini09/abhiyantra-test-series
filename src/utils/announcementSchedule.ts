export type AnnouncementDayStatus = 'TODAY' | 'UPCOMING' | 'PAST' | 'UNDATED';

export interface SchedulableAnnouncement {
  scheduledDate?: string | null;
  isPinned?: boolean;
  createdAt?: string | null;
  linkedTest?: {
    opensAt?: string | null;
  } | null;
}

const IST_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getIstDateKey(value: Date | string | number): string | null {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return IST_DATE_FORMATTER.format(d);
}

export function getAnnouncementScheduleDateKey(item: SchedulableAnnouncement): string | null {
  if (item.scheduledDate) {
    const d = new Date(item.scheduledDate);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  if (item.linkedTest?.opensAt) {
    return getIstDateKey(item.linkedTest.opensAt);
  }
  return null;
}

export function classifyAnnouncementDay(
  item: SchedulableAnnouncement,
  nowMs: number = Date.now()
): AnnouncementDayStatus {
  const dateKey = getAnnouncementScheduleDateKey(item);
  if (!dateKey) return 'UNDATED';
  const todayKey = getIstDateKey(nowMs);
  if (!todayKey) return 'UNDATED';
  if (dateKey === todayKey) return 'TODAY';
  if (dateKey > todayKey) return 'UPCOMING';
  return 'PAST';
}

function getBucketRank(status: AnnouncementDayStatus, isPinned?: boolean): number {
  if (status === 'TODAY') return 0;
  if (status === 'UPCOMING') return 1;
  if (status === 'UNDATED') return isPinned ? 2 : 3;
  return 4;
}

function toTimestampMs(val?: string | null): number {
  if (!val) return 0;
  const ms = new Date(val).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

export function sortAnnouncementsByIstSchedule<T extends SchedulableAnnouncement>(
  items: T[],
  nowMs: number = Date.now()
): T[] {
  return [...items].sort((a, b) => {
    const statusA = classifyAnnouncementDay(a, nowMs);
    const statusB = classifyAnnouncementDay(b, nowMs);
    const rankDiff = getBucketRank(statusA, a.isPinned) - getBucketRank(statusB, b.isPinned);
    if (rankDiff !== 0) return rankDiff;

    const keyA = getAnnouncementScheduleDateKey(a) || '';
    const keyB = getAnnouncementScheduleDateKey(b) || '';

    if (statusA === 'UPCOMING') {
      if (keyA !== keyB) return keyA.localeCompare(keyB);
    } else if (statusA === 'PAST') {
      if (keyA !== keyB) return keyB.localeCompare(keyA);
    }

    if (statusA === 'TODAY' || statusA === 'UPCOMING') {
      const opensA = toTimestampMs(a.linkedTest?.opensAt);
      const opensB = toTimestampMs(b.linkedTest?.opensAt);
      if (opensA && opensB && opensA !== opensB) return opensA - opensB;
    }

    if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
      return a.isPinned ? -1 : 1;
    }

    return toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
  });
}

export function filterTodayAndUpcomingAnnouncements<T extends SchedulableAnnouncement>(
  items: T[],
  nowMs: number = Date.now()
): T[] {
  return sortAnnouncementsByIstSchedule(items, nowMs).filter((item) => {
    const s = classifyAnnouncementDay(item, nowMs);
    return s === 'TODAY' || s === 'UPCOMING';
  });
}
