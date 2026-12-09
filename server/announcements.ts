import { Router, Request, Response } from 'express';
import { prisma, isDbConfigured } from './db.js';
import { AuthenticatedRequest, isTeacherOrAdminUser, requireAuth } from './auth.js';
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

    const category = typeof req.query.category === 'string' ? req.query.category.trim().toUpperCase() : '';
    const targetClass = typeof req.query.targetClass === 'string' ? req.query.targetClass.trim() : '';
    const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : 0;
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 100) : undefined;

    const where: Record<string, unknown> = {};
    if (category && VALID_CATEGORIES.has(category)) {
      where.category = category;
    }
    if (targetClass && targetClass !== 'All') {
      where.targetClass = targetClass;
    }

    const announcements = await prisma.academicAnnouncement.findMany({
      where,
      orderBy: [
        { isPinned: 'desc' },
        { scheduledDate: 'asc' },
        { createdAt: 'desc' },
      ],
      ...(limit ? { take: limit } : {}),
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
            opensAt: true,
          },
        },
      },
    });

    return res.json({ announcements, serverNow: new Date().toISOString() });
  } catch (err) {
    console.error('GET /api/announcements error:', err);
    return res.status(500).json({ error: 'Failed to load announcements.' });
  }
});

router.post('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!isDbConfigured) {
      return res.status(503).json({ error: 'Database is not configured.' });
    }
    const title = String(req.body?.title || '').trim();
    const description = String(req.body?.description || '').trim();
    if (!title || !description) {
      return res.status(400).json({ error: 'Title and description are required.' });
    }

    const category = normalizeCategory(req.body?.category);
    const targetClass = String(req.body?.targetClass || 'All').trim() || 'All';
    const scheduledDate = parseScheduledDate(req.body?.scheduledDate);
    const timeSlot = req.body?.timeSlot ? String(req.body.timeSlot).trim() : null;
    const actionUrl = req.body?.actionUrl ? String(req.body.actionUrl).trim() : null;
    const linkedTestId = req.body?.linkedTestId ? String(req.body.linkedTestId).trim() : null;
    const isPrivileged = isTeacherOrAdminUser(req.user);
    const isPinned = isPrivileged ? Boolean(req.body?.isPinned) : false;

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

router.patch('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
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
    const isPrivileged = isTeacherOrAdminUser(req.user);
    if (!isPrivileged && existing.createdById !== req.user!.id) {
      return res.status(403).json({ error: 'You can only edit your own announcements.' });
    }

    const data: Record<string, unknown> = {};
    if (req.body?.title !== undefined) data.title = String(req.body.title).trim();
    if (req.body?.description !== undefined) data.description = String(req.body.description).trim();
    if (req.body?.category !== undefined) data.category = normalizeCategory(req.body.category);
    if (req.body?.targetClass !== undefined) data.targetClass = String(req.body.targetClass).trim() || 'All';
    if (req.body?.scheduledDate !== undefined) data.scheduledDate = parseScheduledDate(req.body.scheduledDate);
    if (req.body?.timeSlot !== undefined) data.timeSlot = req.body.timeSlot ? String(req.body.timeSlot).trim() : null;
    if (req.body?.actionUrl !== undefined) data.actionUrl = req.body.actionUrl ? String(req.body.actionUrl).trim() : null;
    if (req.body?.linkedTestId !== undefined) data.linkedTestId = req.body.linkedTestId ? String(req.body.linkedTestId).trim() : null;
    if (isPrivileged && req.body?.isPinned !== undefined) data.isPinned = Boolean(req.body.isPinned);

    const targetLinkedTestId =
      req.body?.linkedTestId !== undefined
        ? req.body.linkedTestId
          ? String(req.body.linkedTestId).trim()
          : null
        : existing.linkedTestId;

    if (isPrivileged && targetLinkedTestId && req.body?.opensAt !== undefined) {
      await prisma.publishedTest.updateMany({
        where: { id: targetLinkedTestId },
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

router.delete('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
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
    if (!isTeacherOrAdminUser(req.user) && existing.createdById !== req.user!.id) {
      return res.status(403).json({ error: 'You can only delete your own announcements.' });
    }

    await prisma.academicAnnouncement.delete({ where: { id } });
    return res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/announcements/:id error:', err);
    return res.status(500).json({ error: 'Failed to delete announcement.' });
  }
});

export default router;
