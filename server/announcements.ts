import { Router, Request, Response } from 'express';
import { prisma, isDbConfigured } from './db.js';
import {
  AuthenticatedRequest,
  isTeacherOrAdminUser,
  requireTeacherOrAdmin,
  resolveLiveAuthUser,
  verifyUserToken,
} from './auth.js';
import { announcementMatchesStudentClass, normalizeAcademicClass } from './academicClasses.js';
import {
  filterTodayAndUpcomingAnnouncements,
  sortAnnouncementsByIstSchedule,
} from './lib/announcementSchedule.js';
import { clearOfficialTestsCache } from './testSeries.js';

const router = Router();

const VALID_CATEGORIES = new Set(['PROCTORED_TEST', 'MOCK_TEST', 'PLAN', 'NOTICE']);

function normalizeCategory(value: unknown): string {
  const upper = String(value || '').trim().toUpperCase();
  return VALID_CATEGORIES.has(upper) ? upper : 'MOCK_TEST';
}

function parseScheduledDate(value: unknown): Date | null {
  if (!value) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

router.get('/', async (req: Request, res: Response) => {
  try {
    if (!isDbConfigured) {
      return res.json({ announcements: [] });
    }

    const token =
      req.cookies?.token ||
      (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
    const liveUser = await resolveLiveAuthUser(token ? verifyUserToken(token) : null);
    const isStaff = isTeacherOrAdminUser(liveUser);

    const category = typeof req.query.category === 'string' ? req.query.category.trim().toUpperCase() : '';
    const targetClassRaw = typeof req.query.targetClass === 'string' ? req.query.targetClass.trim() : '';
    const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : 0;
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 100) : undefined;

    const where: Record<string, unknown> = {};
    if (category && VALID_CATEGORIES.has(category)) {
      where.category = category;
    }
    if (isStaff && targetClassRaw && targetClassRaw.toUpperCase() !== 'ALL') {
      where.targetClass = normalizeAcademicClass(targetClassRaw, true) || targetClassRaw;
    } else if (!liveUser && targetClassRaw && targetClassRaw.toUpperCase() !== 'ALL') {
      where.targetClass = normalizeAcademicClass(targetClassRaw, true) || targetClassRaw;
    }

    const rawAnnouncements = await prisma.academicAnnouncement.findMany({
      where,
      orderBy: [
        { isPinned: 'desc' },
        { scheduledDate: 'asc' },
        { createdAt: 'desc' },
      ],
      include: {
        createdBy: {
          select: { name: true, role: true },
        },
        linkedTest: {
          select: {
            id: true,
            title: true,
            durationMinutes: true,
            totalMarks: true,
            isFree: true,
            examCategory: true,
            academicClass: true,
            opensAt: true,
          },
        },
      },
    });

    // Strict Student Class Isolation: Student with enrolled academicClass ONLY sees matching class (or ALL)
    const studentClass = !isStaff && liveUser?.role === 'STUDENT' ? liveUser.academicClass || null : null;
    let announcements = rawAnnouncements;
    if (studentClass) {
      announcements = rawAnnouncements.filter((a) => {
        if (!announcementMatchesStudentClass(a.targetClass, studentClass)) return false;
        if (a.linkedTest?.academicClass && a.linkedTest.academicClass !== 'ALL' && a.linkedTest.academicClass !== studentClass) {
          return false;
        }
        return true;
      });
    } else if (!isStaff && liveUser?.role === 'STUDENT') {
      // Student without an enrolled school/college class should not see class-restricted announcements
      announcements = [];
    }

    const nowMs = Date.now();
    const upcomingOnly = String(req.query.upcomingOnly || '') === '1' || String(req.query.upcomingOnly || '').toLowerCase() === 'true';
    announcements = upcomingOnly
      ? filterTodayAndUpcomingAnnouncements(announcements, nowMs)
      : sortAnnouncementsByIstSchedule(announcements, nowMs);

    if (limit && announcements.length > limit) {
      announcements = announcements.slice(0, limit);
    }

    if (liveUser) {
      res.setHeader('Cache-Control', 'private, no-store');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=60, stale-while-revalidate=120');
    }
    return res.json({ announcements, serverNow: new Date().toISOString() });
  } catch (err) {
    console.error('GET /api/announcements error:', err);
    return res.status(500).json({ error: 'Failed to load announcements.' });
  }
});

router.post('/', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!isDbConfigured) {
      return res.status(503).json({ error: 'Database is not configured.' });
    }
    const title = String(req.body?.title || '').trim();
    const description = String(req.body?.description || '').trim();
    if (!title || !description) {
      return res.status(400).json({ error: 'Title and description are required.' });
    }

    const sanitizeActionUrl = (raw: unknown): string | null => {
      if (typeof raw !== 'string') return null;
      const trimmed = raw.trim();
      if (!trimmed) return null;
      if (/^\/(?!\/)/.test(trimmed)) return trimmed.slice(0, 500);
      try {
        const u = new URL(trimmed);
        return u.protocol === 'https:' || u.protocol === 'http:' ? trimmed.slice(0, 500) : null;
      } catch {
        return null;
      }
    };

    const isPrivileged = isTeacherOrAdminUser(req.user);
    const category = normalizeCategory(req.body?.category);
    const targetClass = normalizeAcademicClass(req.body?.targetClass, true) || 'ALL';
    const scheduledDate = parseScheduledDate(req.body?.scheduledDate);
    const timeSlot = req.body?.timeSlot ? String(req.body.timeSlot).trim().slice(0, 80) : null;
    const actionUrl = isPrivileged ? sanitizeActionUrl(req.body?.actionUrl) : null;
    const rawLinkedTestId = isPrivileged && req.body?.linkedTestId ? String(req.body.linkedTestId).trim() : null;
    const isPinned = isPrivileged ? Boolean(req.body?.isPinned) : false;

    let linkedTestId: string | null = null;
    if (isPrivileged && rawLinkedTestId) {
      const foundTest = await prisma.publishedTest.findFirst({
        where: { id: rawLinkedTestId, isOfficial: true },
        select: { id: true },
      });
      if (!foundTest) {
        return res.status(400).json({ error: 'Selected linkedTestId does not reference an official test.' });
      }
      linkedTestId = foundTest.id;
    }

    if (isPrivileged && linkedTestId && req.body?.opensAt !== undefined) {
      await prisma.publishedTest.updateMany({
        where: { id: linkedTestId },
        data: { opensAt: parseScheduledDate(req.body.opensAt) },
      });
      clearOfficialTestsCache();
    }

    const created = await prisma.academicAnnouncement.create({
      data: {
        title,
        description,
        category,
        targetClass,
        scheduledDate,
        timeSlot,
        actionUrl,
        linkedTestId,
        isPinned,
        createdById: req.user!.id,
      },
      include: {
        createdBy: { select: { name: true, role: true } },
        linkedTest: {
          select: {
            id: true,
            title: true,
            durationMinutes: true,
            totalMarks: true,
            isFree: true,
            examCategory: true,
            opensAt: true,
          },
        },
      },
    });

    return res.status(201).json({ announcement: created });
  } catch (err) {
    console.error('POST /api/announcements error:', err);
    return res.status(500).json({ error: 'Failed to create announcement.' });
  }
});

router.patch('/:id', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!isDbConfigured) {
      return res.status(503).json({ error: 'Database is not configured.' });
    }
    const id = String(req.params.id || '').trim();
    if (!id) {
      return res.status(400).json({ error: 'Announcement ID is required.' });
    }

    const existing = await prisma.academicAnnouncement.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: 'Announcement not found.' });
    }
    const isAdmin = req.user?.role === 'ADMIN';
    if (!isAdmin && existing.createdById !== req.user!.id) {
      return res.status(403).json({ error: 'You can only edit announcements you created.' });
    }

    const sanitizeActionUrl = (raw: unknown): string | null => {
      if (typeof raw !== 'string') return null;
      const trimmed = raw.trim();
      if (!trimmed) return null;
      if (/^\/(?!\/)/.test(trimmed)) return trimmed.slice(0, 500);
      try {
        const u = new URL(trimmed);
        return u.protocol === 'https:' || u.protocol === 'http:' ? trimmed.slice(0, 500) : null;
      } catch {
        return null;
      }
    };

    const data: Record<string, unknown> = {};
    if (req.body?.title !== undefined) data.title = String(req.body.title).trim().slice(0, 200);
    if (req.body?.description !== undefined) data.description = String(req.body.description).trim().slice(0, 3000);
    if (req.body?.category !== undefined) data.category = normalizeCategory(req.body.category);
    if (req.body?.targetClass !== undefined) {
      data.targetClass = normalizeAcademicClass(req.body.targetClass, true) || 'ALL';
    }
    if (req.body?.scheduledDate !== undefined) data.scheduledDate = parseScheduledDate(req.body.scheduledDate);
    if (req.body?.timeSlot !== undefined) data.timeSlot = req.body.timeSlot ? String(req.body.timeSlot).trim().slice(0, 80) : null;
    if (req.body?.actionUrl !== undefined) data.actionUrl = sanitizeActionUrl(req.body.actionUrl);
    if (req.body?.linkedTestId !== undefined) {
      const rawLinked = req.body.linkedTestId ? String(req.body.linkedTestId).trim() : null;
      if (rawLinked) {
        const foundTest = await prisma.publishedTest.findFirst({ where: { id: rawLinked, isOfficial: true }, select: { id: true } });
        if (!foundTest) return res.status(400).json({ error: 'Invalid linkedTestId.' });
        data.linkedTestId = foundTest.id;
      } else {
        data.linkedTestId = null;
      }
    }
    if (req.body?.isPinned !== undefined) data.isPinned = Boolean(req.body.isPinned);

    const targetLinkedTestId =
      req.body?.linkedTestId !== undefined
        ? req.body.linkedTestId
          ? String(req.body.linkedTestId).trim()
          : null
        : existing.linkedTestId;

    if (targetLinkedTestId && req.body?.opensAt !== undefined) {
      await prisma.publishedTest.updateMany({
        where: isAdmin ? { id: targetLinkedTestId } : { id: targetLinkedTestId, creatorId: req.user!.id },
        data: { opensAt: parseScheduledDate(req.body.opensAt) },
      });
      clearOfficialTestsCache();
    }

    const updated = await prisma.academicAnnouncement.update({
      where: { id },
      data,
      include: {
        createdBy: { select: { name: true, role: true } },
        linkedTest: {
          select: {
            id: true,
            title: true,
            durationMinutes: true,
            totalMarks: true,
            isFree: true,
            examCategory: true,
            opensAt: true,
          },
        },
      },
    });

    return res.json({ announcement: updated });
  } catch (err) {
    console.error('PATCH /api/announcements/:id error:', err);
    return res.status(500).json({ error: 'Failed to update announcement.' });
  }
});

router.delete('/:id', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!isDbConfigured) {
      return res.status(503).json({ error: 'Database is not configured.' });
    }
    const id = String(req.params.id || '').trim();
    if (!id) {
      return res.status(400).json({ error: 'Announcement ID is required.' });
    }

    const existing = await prisma.academicAnnouncement.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: 'Announcement not found.' });
    }
    if (req.user?.role !== 'ADMIN' && existing.createdById !== req.user!.id) {
      return res.status(403).json({ error: 'You can only delete announcements you created.' });
    }

    await prisma.academicAnnouncement.delete({ where: { id } });
    return res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/announcements/:id error:', err);
    return res.status(500).json({ error: 'Failed to delete announcement.' });
  }
});

export default router;
