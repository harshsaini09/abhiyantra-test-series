import { Router, Response } from 'express';
import { prisma, isDbConfigured } from './db.js';
import { requireAuth, isTeacherOrAdminUser, AuthenticatedRequest } from './auth.js';
import {
  parseReportScope,
  buildPrismaExamCategoryWhere,
  setNoStoreHeaders,
} from './lib/reportMetrics.js';

const router = Router();
router.use(requireAuth);
router.use((_req, res, next) => {
  setNoStoreHeaders(res);
  next();
});

// ─── 1. Get Mistake Notebook Items (GET /api/mistakes) ───
router.get('/', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    if (!isDbConfigured || !prisma) {
      res.json([]);
      return;
    }

    // Find target user (Teacher/Admin can inspect a student via ?studentId=)
    const studentId = typeof req.query.studentId === 'string' ? req.query.studentId.trim() : '';
    const isStaffInspector = Boolean(studentId && isTeacherOrAdminUser(user));
    const scope = parseReportScope(
      req.query.scope,
      req.query.examCategory,
      isStaffInspector ? 'ALL' : 'ALL'
    );

    const dbUser = await prisma.user.findUnique({
      where: isStaffInspector ? { id: studentId } : { email: user.email },
      select: { id: true },
    });

    if (!dbUser) {
      res.json([]);
      return;
    }

    const whereClause: any = { userId: dbUser.id };
    if (isStaffInspector || isTeacherOrAdminUser(user)) {
      Object.assign(whereClause, buildPrismaExamCategoryWhere(scope));
    } else if (user.role === 'STUDENT') {
      if (scope === 'ACADEMICS' || scope === 'OTHER') {
        whereClause.examCategory = 'OTHER';
      } else if (scope === 'COMPETITIVE') {
        whereClause.examCategory =
          user.targetExam === 'GATE' || user.targetExam === 'JEE_MAINS' || user.targetExam === 'IIT_JAM'
            ? user.targetExam
            : { in: ['GATE', 'JEE_MAINS', 'IIT_JAM'] };
      } else if (scope !== 'ALL') {
        Object.assign(whereClause, buildPrismaExamCategoryWhere(scope));
      }
    }

    const mistakes = await prisma.mistakeEntry.findMany({
      where: whereClause,
      orderBy: [{ status: 'asc' }, { wrongCount: 'desc' }, { lastWrongAt: 'desc' }],
    });

    res.json(mistakes);
  } catch (error) {
    console.error('Error fetching mistakes:', error);
    res.status(500).json({ error: 'Failed to fetch mistake notebook entries.' });
  }
});

// ─── 2. Update Status / Mark Mastered (PATCH /api/mistakes/:id) ───
router.patch('/:id', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    const id = String(req.params.id || '');
    const { status } = req.body;

    if (!isDbConfigured || !prisma) {
      res.json({ success: true, message: 'Updated in local session' });
      return;
    }

    const mistake = await prisma.mistakeEntry.findUnique({
      where: { id },
      include: { user: { select: { email: true } } },
    });

    if (!mistake || mistake.user.email !== user.email) {
      res.status(404).json({ error: 'Mistake entry not found or unauthorized.' });
      return;
    }

    if (status !== 'MASTERED' && status !== 'NEEDS_REVIEW') {
      res.status(400).json({ error: 'Invalid mistake status. Expected MASTERED or NEEDS_REVIEW.' });
      return;
    }

    const updated = await prisma.mistakeEntry.update({
      where: { id },
      data: {
        status,
        masteredAt: status === 'MASTERED' ? new Date() : null,
      },
    });

    res.json(updated);
  } catch (error) {
    console.error('Error updating mistake:', error);
    res.status(500).json({ error: 'Failed to update mistake status.' });
  }
});

export default router;
