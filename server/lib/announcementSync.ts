import { prisma, isDbConfigured } from '../db.js';
import { announcementMatchesStudentClass, normalizeAcademicClass } from '../academicClasses.js';
import { getIstDateKey } from './announcementSchedule.js';

export type AnnouncementTrack = 'ALL' | 'BOARDS' | 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'SKILLS';

const VALID_TRACKS = new Set<AnnouncementTrack>(['ALL', 'BOARDS', 'GATE', 'JEE_MAINS', 'IIT_JAM', 'SKILLS']);

export function normalizeAnnouncementTrack(raw: unknown, fallback: AnnouncementTrack = 'BOARDS'): AnnouncementTrack {
  if (typeof raw !== 'string') return fallback;
  const upper = raw.trim().toUpperCase();
  if (upper === 'OTHER' || upper === 'SCHOOL_COLLEGE' || upper === 'ACADEMICS') return 'BOARDS';
  if (upper === 'JEE') return 'JEE_MAINS';
  if (upper === 'JAM' || upper === 'IIT-JAM') return 'IIT_JAM';
  if (VALID_TRACKS.has(upper as AnnouncementTrack)) return upper as AnnouncementTrack;
  return fallback;
}

export function normalizeGatePaperScope(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase();
  return upper ? upper : null;
}

export interface StudentAnnouncementContext {
  targetExam?: string | null;
  gateSubject?: string | null;
  academicClass?: string | null;
  hasSkillEnrollment?: boolean;
}

export interface ScopedAnnouncementCandidate {
  targetTrack?: string | null;
  targetClass?: string | null;
  gatePaper?: string | null;
  linkedTest?: {
    examCategory?: string | null;
    gatePaper?: string | null;
    academicClass?: string | null;
  } | null;
}

function resolveEffectiveTrack(a: ScopedAnnouncementCandidate): AnnouncementTrack {
  const rawTrack = a.targetTrack ? normalizeAnnouncementTrack(a.targetTrack) : null;
  if (rawTrack && rawTrack !== 'BOARDS') return rawTrack;
  if (a.linkedTest?.examCategory === 'GATE') return 'GATE';
  if (a.linkedTest?.examCategory === 'JEE_MAINS') return 'JEE_MAINS';
  if (a.linkedTest?.examCategory === 'IIT_JAM') return 'IIT_JAM';
  return rawTrack || 'BOARDS';
}

export function announcementMatchesStudentContext(
  a: ScopedAnnouncementCandidate,
  ctx: StudentAnnouncementContext
): boolean {
  const track = resolveEffectiveTrack(a);
  const studentExam = ctx.targetExam ? ctx.targetExam.toUpperCase() : null;
  const studentGatePaper = ctx.gateSubject ? ctx.gateSubject.trim().toUpperCase() : null;
  const studentClass = ctx.academicClass || null;

  if (track === 'ALL') {
    if (a.linkedTest?.examCategory && a.linkedTest.examCategory !== 'OTHER') {
      return a.linkedTest.examCategory === studentExam;
    }
    return true;
  }

  if (track === 'BOARDS') {
    if (!studentClass && studentExam !== 'OTHER') return false;
    if (studentClass) {
      if (!announcementMatchesStudentClass(a.targetClass, studentClass)) return false;
      const testClass = a.linkedTest?.academicClass;
      if (testClass && testClass !== 'ALL' && testClass !== studentClass) return false;
    }
    return true;
  }

  if (track === 'GATE') {
    if (studentExam !== 'GATE') return false;
    const rawPaper = (a.gatePaper || a.linkedTest?.gatePaper || 'ALL').trim().toUpperCase();
    if (!rawPaper || rawPaper === 'ALL' || rawPaper === 'ENG_MATH') return true;
    return !studentGatePaper || rawPaper === studentGatePaper;
  }

  if (track === 'JEE_MAINS') {
    return studentExam === 'JEE_MAINS';
  }

  if (track === 'IIT_JAM') {
    return studentExam === 'IIT_JAM';
  }

  if (track === 'SKILLS') {
    return studentExam === 'SKILLS' || Boolean(ctx.hasSkillEnrollment);
  }

  return false;
}

export function formatIstOpensSlot(
  opensAt: Date,
  durationMinutes?: number,
  totalMarks?: number,
  closesAt?: Date | null
): string {
  const istOpen = opensAt.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).toUpperCase();
  let windowPart = `Opens ${istOpen} IST`;
  if (closesAt) {
    const istClose = closesAt.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).toUpperCase();
    windowPart = `${istOpen} – ${istClose} IST`;
  }
  const parts = [windowPart];
  if (durationMinutes && durationMinutes > 0) parts.push(`${durationMinutes} mins`);
  if (totalMarks && totalMarks > 0) parts.push(`${totalMarks} Marks`);
  return parts.join(' • ');
}

export function toScheduledDateUtcMidnightFromIst(opensAt: Date): Date | null {
  const istKey = getIstDateKey(opensAt);
  if (!istKey) return null;
  const d = new Date(`${istKey}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export interface TestScheduleSyncInput {
  id: string;
  title: string;
  description?: string | null;
  subject?: string | null;
  examCategory: string;
  gatePaper?: string | null;
  academicClass?: string | null;
  durationMinutes: number;
  totalMarks: number;
  requiresAnswerSheet?: boolean;
  creatorId: string;
  opensAt?: Date | null;
  closesAt?: Date | null;
}

export async function syncAnnouncementForScheduledTest(
  test: TestScheduleSyncInput
): Promise<void> {
  if (!isDbConfigured || !prisma || !test.opensAt) return;

  const targetTrack: AnnouncementTrack =
    test.examCategory === 'GATE'
      ? 'GATE'
      : test.examCategory === 'JEE_MAINS'
      ? 'JEE_MAINS'
      : test.examCategory === 'IIT_JAM'
      ? 'IIT_JAM'
      : 'BOARDS';

  const targetClass =
    targetTrack === 'BOARDS'
      ? normalizeAcademicClass(test.academicClass, true) || 'ALL'
      : 'ALL';

  const gatePaper =
    targetTrack === 'GATE'
      ? normalizeGatePaperScope(test.gatePaper) || 'ALL'
      : null;

  const existing = await prisma.academicAnnouncement.findFirst({
    where: { linkedTestId: test.id },
    select: { id: true, closesAt: true },
  });

  const effectiveClosesAt = test.closesAt !== undefined ? test.closesAt : existing?.closesAt ?? null;
  const scheduledDate = toScheduledDateUtcMidnightFromIst(test.opensAt);
  const timeSlot = formatIstOpensSlot(test.opensAt, test.durationMinutes, test.totalMarks, effectiveClosesAt);
  const category = test.requiresAnswerSheet ? 'PROCTORED_TEST' : 'MOCK_TEST';

  if (existing) {
    await prisma.academicAnnouncement.update({
      where: { id: existing.id },
      data: {
        targetTrack,
        targetClass,
        gatePaper,
        scheduledDate,
        ...(test.closesAt !== undefined ? { closesAt: test.closesAt } : {}),
        timeSlot,
      },
    });
    return;
  }

  const desc =
    (test.description && test.description.trim()) ||
    `${test.subject || (targetTrack === 'GATE' ? 'GATE Mock Paper' : targetTrack === 'JEE_MAINS' ? 'JEE Mains Mock Paper' : targetTrack === 'IIT_JAM' ? 'IIT JAM Mock Paper' : 'Scheduled Exam')} · ${test.durationMinutes} mins · ${test.totalMarks} Marks`;

  await prisma.academicAnnouncement.create({
    data: {
      title: test.title,
      description: desc.slice(0, 2000),
      category,
      targetTrack,
      targetClass,
      gatePaper,
      scheduledDate,
      ...(test.closesAt !== undefined ? { closesAt: test.closesAt } : {}),
      timeSlot,
      linkedTestId: test.id,
      isPinned: false,
      createdById: test.creatorId,
    },
  });
}
