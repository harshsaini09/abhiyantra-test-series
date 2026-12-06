import { Router, Response } from 'express';
import { prisma, isDbConfigured } from './db.js';
import { requireAuth, requireTeacherOrAdmin, isTeacherOrAdminUser, AuthenticatedRequest } from './auth.js';
import { computeContentHash } from './contentHash.js';

const router = Router();

// Apply requireAuth to all report card routes
router.use(requireAuth);

// ─── 1. Save Completed Report Card (POST /api/report-cards) ───
router.post('/', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const user = req.user!;
    if (isTeacherOrAdminUser(user)) {
      res.status(200).json({
        success: true,
        skipped: true,
        message: 'Admin/Teacher preview attempts are not stored as student report cards.',
      });
      return;
    }
    const {
      testTitle,
      examCategory = 'GATE',
      mode,
      totalQuestions,
      maxMarks,
      score,
      accuracy,
      correctCount,
      incorrectCount,
      unattemptedCount,
      positiveMarks,
      negativeMarks,
      timeTakenSeconds,
      allocatedSeconds,
      breakdownJson,
      detailedReviewJson,
      publishedTestId,
      attemptStartedAt,
    } = req.body;

    if (!testTitle || score === undefined || totalQuestions === undefined) {
      res.status(400).json({ error: 'Missing required report card fields.' });
      return;
    }

    // Ensure User exists in DB before linking ReportCard
    let dbUserId = user.id;
    const existingUser = await prisma.user.findUnique({
      where: { email: user.email },
    });
    if (!existingUser) {
      const createdUser = await prisma.user.create({
        data: {
          googleId: user.id,
          email: user.email,
          name: user.name,
          avatarUrl: user.avatarUrl,
        },
      });
      dbUserId = createdUser.id;
    } else {
      dbUserId = existingUser.id;
    }

    const reviewsArray = typeof detailedReviewJson === 'string' ? JSON.parse(detailedReviewJson) : (detailedReviewJson || []);

    // ─── Deduplication Guard: Check for identical submission within 2 minutes ───
    const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);
    const existingDuplicate = await prisma.reportCard.findFirst({
      where: {
        userId: dbUserId,
        testTitle: String(testTitle).trim(),
        mode: String(mode || 'EXAM').toUpperCase(),
        totalQuestions: Number(totalQuestions),
        submittedAt: { gte: twoMinutesAgo },
      },
    });

    if (existingDuplicate && Math.abs(existingDuplicate.score - Number(score)) < 0.01) {
      const existingSub = await prisma.answerSheetSubmission.findUnique({
        where: { reportCardId: existingDuplicate.id },
        select: {
          id: true,
          status: true,
          captureMethod: true,
          uploadDeadlineAt: true,
          finalizedAt: true,
          uploadDelaySeconds: true,
          teacherScore: true,
          teacherRemarks: true,
        },
      });
      res.status(200).json({
        success: true,
        reportCard: existingDuplicate,
        answerSheetSubmission: existingSub,
        serverNow: new Date().toISOString(),
        message: 'Duplicate submission suppressed; existing report card preserved.',
      });
      return;
    }

    // Resolve Official PublishedTest if available so answer sheet requirement & window apply strictly server-side
    const linkedTest = publishedTestId
      ? await prisma.publishedTest.findUnique({
          where: { id: String(publishedTestId) },
          select: { id: true, requiresAnswerSheet: true, uploadWindowMinutes: true },
        })
      : await prisma.publishedTest.findFirst({
          where: { title: String(testTitle).trim(), isOfficial: true },
          select: { id: true, requiresAnswerSheet: true, uploadWindowMinutes: true },
        });

    const reportCard = await prisma.reportCard.create({
      data: {
        userId: dbUserId,
        publishedTestId: linkedTest?.id || null,
        testTitle: String(testTitle).trim(),
        examCategory: examCategory === 'JEE_MAINS' ? 'JEE_MAINS' : examCategory === 'OTHER' ? 'OTHER' : 'GATE',
        mode: String(mode || 'EXAM').toUpperCase(),
        totalQuestions: Number(totalQuestions),
        maxMarks: Number(maxMarks || 0),
        score: Number(score),
        accuracy: Number(accuracy || 0),
        correctCount: Number(correctCount || 0),
        incorrectCount: Number(incorrectCount || 0),
        unattemptedCount: Number(unattemptedCount || 0),
        positiveMarks: Number(positiveMarks || 0),
        negativeMarks: Number(negativeMarks || 0),
        timeTakenSeconds: Number(timeTakenSeconds || 0),
        allocatedSeconds: Number(allocatedSeconds || 0),
        breakdownJson: typeof breakdownJson === 'string' ? JSON.parse(breakdownJson) : (breakdownJson || {}),
        detailedReviewJson: reviewsArray,
      },
    });

    let answerSheetSubmission: any = null;
    if (linkedTest?.requiresAnswerSheet) {
      const windowMins = Math.max(1, Math.min(120, linkedTest.uploadWindowMinutes || 10));
      const uploadDeadlineAt = new Date(reportCard.submittedAt.getTime() + windowMins * 60_000);
      const parsedStart = attemptStartedAt ? new Date(attemptStartedAt) : null;
      const maxReasonableStart = new Date(
        reportCard.submittedAt.getTime() - (Math.max(Number(allocatedSeconds) || reportCard.timeTakenSeconds || 0, 0) + 600) * 1000
      );
      const safeStart =
        parsedStart && !isNaN(parsedStart.getTime()) && parsedStart >= maxReasonableStart && parsedStart <= reportCard.submittedAt
          ? parsedStart
          : new Date(reportCard.submittedAt.getTime() - reportCard.timeTakenSeconds * 1000);

      const createdSub = await prisma.answerSheetSubmission.create({
        data: {
          reportCardId: reportCard.id,
          userId: dbUserId,
          publishedTestId: linkedTest.id,
          testTitle: reportCard.testTitle,
          status: 'PENDING',
          uploadDeadlineAt,
          attemptStartedAt: safeStart,
        },
        select: {
          id: true,
          reportCardId: true,
          status: true,
          captureMethod: true,
          uploadDeadlineAt: true,
          finalizedAt: true,
          uploadDelaySeconds: true,
          teacherScore: true,
          teacherRemarks: true,
        },
      });
      answerSheetSubmission = createdSub;
    }

    // ─── Automatic Mistake Notebook Capture & Mastery Update ───
    try {
      for (const item of reviewsArray) {
        if (!item || !item.question) continue;
        const q = item.question;
        const qText = q.question || q.questionText || '';
        const qHash = q.contentHash || computeContentHash(qText, q.type, q.options);
        const subject = q.subject || 'General / Unassigned';
        const topic = q.topic || 'General';

        if (item.isAttempted && !item.isCorrect) {
          // Upsert mistake -> status: NEEDS_REVIEW, increment wrongCount
          const existing = await prisma.mistakeEntry.findUnique({
            where: { userId_questionHash: { userId: dbUserId, questionHash: qHash } },
          });

          if (existing) {
            await prisma.mistakeEntry.update({
              where: { id: existing.id },
              data: {
                wrongCount: existing.wrongCount + 1,
                status: 'NEEDS_REVIEW',
                lastWrongAt: new Date(),
                questionSnapshotJson: q,
              },
            });
          } else {
            await prisma.mistakeEntry.create({
              data: {
                userId: dbUserId,
                questionHash: qHash,
                questionSnapshotJson: q,
                subject,
                topic,
                wrongCount: 1,
                status: 'NEEDS_REVIEW',
                lastWrongAt: new Date(),
              },
            });
          }
        } else if (item.isCorrect) {
          // If previously missed and now answered correctly -> Auto-mark MASTERED!
          const existing = await prisma.mistakeEntry.findUnique({
            where: { userId_questionHash: { userId: dbUserId, questionHash: qHash } },
          });
          if (existing && existing.status !== 'MASTERED') {
            await prisma.mistakeEntry.update({
              where: { id: existing.id },
              data: {
                status: 'MASTERED',
                masteredAt: new Date(),
              },
            });
          }
        }
      }
    } catch (mistakeErr) {
      console.warn('Could not auto-process mistakes for report card:', mistakeErr);
    }

    res.status(201).json({
      success: true,
      reportCard,
      answerSheetSubmission,
      serverNow: new Date().toISOString(),
      message: 'Report card saved successfully to your account.',
    });
  } catch (error) {
    console.error('Error saving report card:', error);
    res.status(500).json({ error: 'Failed to save report card.' });
  }
});

// ─── 1.5 Batch Sync Local Report Cards (POST /api/report-cards/sync) ───
router.post('/sync', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma) {
    res.json({ success: true, count: 0, message: 'Database not connected.' });
    return;
  }
  try {
    const user = req.user!;
    if (isTeacherOrAdminUser(user)) {
      res.status(200).json({
        success: true,
        skipped: true,
        message: 'Admin/Teacher preview attempts are not stored as student report cards.',
      });
      return;
    }
    const { reportCards } = req.body;
    if (!Array.isArray(reportCards) || reportCards.length === 0) {
      res.json({ success: true, count: 0 });
      return;
    }

    // Ensure user exists in DB
    let dbUserId = user.id;
    const existingUser = await prisma.user.findUnique({ where: { email: user.email } });
    if (!existingUser) {
      const created = await prisma.user.create({
        data: {
          googleId: user.id,
          email: user.email,
          name: user.name,
          avatarUrl: user.avatarUrl,
        },
      });
      dbUserId = created.id;
    } else {
      dbUserId = existingUser.id;
    }

    // Pre-fetch user's existing report cards to prevent duplicates
    const existing = await prisma.reportCard.findMany({
      where: { userId: dbUserId },
      select: { testTitle: true, mode: true, score: true, submittedAt: true },
    });

    let synced = 0;
    for (const card of reportCards) {
      const cardTitle = String(card.testTitle || 'GATE Mock Test').trim();
      const cardScore = Number(card.score || 0);
      const cardTime = new Date(card.submittedAt || Date.now()).getTime();

      const cardMode = String(card.mode || 'EXAM').toUpperCase();
      const isDupe = existing.some((e) => {
        if (e.testTitle !== cardTitle) return false;
        if (e.mode !== cardMode) return false;
        if (Math.abs(e.score - cardScore) > 0.01) return false;
        const eTime = new Date(e.submittedAt).getTime();
        return Math.abs(eTime - cardTime) < 180000; // within 3 minutes
      });
      if (isDupe) continue;

      const submittedDate = card.submittedAt ? new Date(card.submittedAt) : new Date();
      await prisma.reportCard.create({
        data: {
          userId: dbUserId,
          testTitle: String(card.testTitle || 'GATE Mock Test').trim(),
          examCategory: card.examCategory === 'JEE_MAINS' ? 'JEE_MAINS' : card.examCategory === 'OTHER' ? 'OTHER' : 'GATE',
          mode: cardMode,
          totalQuestions: Number(card.totalQuestions || 0),
          maxMarks: Number(card.maxMarks || 0),
          score: Number(card.score || 0),
          accuracy: Number(card.accuracy || 0),
          correctCount: Number(card.correctCount || 0),
          incorrectCount: Number(card.incorrectCount || 0),
          unattemptedCount: Number(card.unattemptedCount || 0),
          positiveMarks: Number(card.positiveMarks || 0),
          negativeMarks: Number(card.negativeMarks || 0),
          timeTakenSeconds: Number(card.timeTakenSeconds || 0),
          allocatedSeconds: Number(card.allocatedSeconds || 0),
          breakdownJson: card.breakdownJson || {},
          detailedReviewJson: card.detailedReviewJson || [],
          submittedAt: submittedDate,
        },
      });
      existing.push({
        testTitle: cardTitle,
        mode: cardMode,
        score: cardScore,
        submittedAt: submittedDate,
      });
      synced++;
    }

    res.json({
      success: true,
      count: synced,
      message: `Synced ${synced} report cards to your cloud account.`,
    });
  } catch (error) {
    console.error('Error syncing report cards:', error);
    res.status(500).json({ error: 'Failed to sync report cards.' });
  }
});

// ─── 1.8 Admin/Teacher: List All Students & Summary Metrics (GET /api/report-cards/admin/students) ───
router.get('/admin/students', requireTeacherOrAdmin, async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma) {
    res.status(200).json({ students: [] });
    return;
  }
  try {
    const students = await prisma.user.findMany({
      where: { role: 'STUDENT' },
      orderBy: [{ name: 'asc' }, { email: 'asc' }],
      select: {
        id: true,
        name: true,
        email: true,
        avatarUrl: true,
        targetExam: true,
        gateSubject: true,
        isSubscribed: true,
        subscriptionTier: true,
        reportCards: {
          orderBy: { submittedAt: 'desc' },
          select: {
            id: true,
            score: true,
            maxMarks: true,
            accuracy: true,
            submittedAt: true,
          },
        },
        _count: {
          select: { mistakes: true },
        },
      },
    });

    const formatted = students.map((s) => {
      const cards = s.reportCards || [];
      const totalTests = cards.length;
      const avgScorePercent =
        totalTests > 0
          ? Number(
              (
                cards.reduce((acc, c) => acc + (c.maxMarks > 0 ? (c.score / c.maxMarks) * 100 : 0), 0) /
                totalTests
              ).toFixed(1)
            )
          : 0;
      const avgAccuracy =
        totalTests > 0
          ? Number((cards.reduce((acc, c) => acc + (c.accuracy || 0), 0) / totalTests).toFixed(1))
          : 0;
      const bestScore = totalTests > 0 ? Math.max(...cards.map((c) => c.score)) : 0;
      const lastAttemptAt = cards[0]?.submittedAt?.toISOString() || null;

      return {
        id: s.id,
        name: s.name,
        email: s.email,
        avatarUrl: s.avatarUrl,
        targetExam: s.targetExam,
        gateSubject: s.gateSubject,
        isSubscribed: s.isSubscribed,
        subscriptionTier: s.subscriptionTier,
        totalTests,
        avgScorePercent,
        avgAccuracy,
        bestScore: Number(bestScore.toFixed(2)),
        mistakeCount: s._count?.mistakes || 0,
        lastAttemptAt,
      };
    });

    formatted.sort((a, b) => {
      if (b.totalTests !== a.totalTests) return b.totalTests - a.totalTests;
      if (a.lastAttemptAt && b.lastAttemptAt) return b.lastAttemptAt.localeCompare(a.lastAttemptAt);
      return (a.name || a.email).localeCompare(b.name || b.email);
    });

    res.json({ students: formatted });
  } catch (error) {
    console.error('Error listing students for report cards:', error);
    res.status(500).json({ error: 'Failed to load students list.' });
  }
});

// ─── 2. List Past Report Cards (GET /api/report-cards) ───
router.get('/', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma) {
    res.status(200).json([]);
    return;
  }
  try {
    const user = req.user!;
    const { examCategory, studentId } = req.query;

    const whereClause: any =
      studentId && typeof studentId === 'string' && isTeacherOrAdminUser(user)
        ? { userId: studentId }
        : { user: { email: user.email } };
    if (examCategory && (examCategory === 'GATE' || examCategory === 'JEE_MAINS' || examCategory === 'OTHER')) {
      whereClause.examCategory = examCategory;
    }

    // Find all report cards for user by email matching or user ID
    const reportCards = await prisma.reportCard.findMany({
      where: whereClause,
      orderBy: {
        submittedAt: 'desc',
      },
      select: {
        id: true,
        publishedTestId: true,
        testTitle: true,
        examCategory: true,
        mode: true,
        totalQuestions: true,
        maxMarks: true,
        score: true,
        accuracy: true,
        correctCount: true,
        incorrectCount: true,
        unattemptedCount: true,
        positiveMarks: true,
        negativeMarks: true,
        timeTakenSeconds: true,
        allocatedSeconds: true,
        submittedAt: true,
        answerSheetSubmission: {
          select: {
            id: true,
            status: true,
            captureMethod: true,
            uploadDeadlineAt: true,
            finalizedAt: true,
            uploadDelaySeconds: true,
            isSuspectTimestamp: true,
            suspectReason: true,
            teacherScore: true,
            teacherRemarks: true,
            reviewedAt: true,
            filesJson: isTeacherOrAdminUser(user),
          },
        },
      },
    });

    // Deduplicate any accidental duplicate rows
    const deduplicated: typeof reportCards = [];
    for (const rc of reportCards) {
      const isDupe = deduplicated.some((d) => {
        if (d.testTitle !== rc.testTitle) return false;
        if (d.mode !== rc.mode) return false;
        if (Math.abs(d.score - rc.score) > 0.01) return false;
        const diff = Math.abs(new Date(d.submittedAt).getTime() - new Date(rc.submittedAt).getTime());
        return diff < 120000; // within 2 minutes
      });
      if (!isDupe) {
        deduplicated.push(rc);
      }
    }

    res.json(deduplicated);
  } catch (error) {
    console.warn('Error fetching report cards (returning empty list):', error);
    res.status(200).json([]);
  }
});

// ─── 3. Get Single Report Card with Full Detail (GET /api/report-cards/:id) ───
router.get('/:id', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const user = req.user!;
    const id = req.params.id;

    const reportCard = await prisma.reportCard.findUnique({
      where: { id },
      include: {
        user: {
          select: { email: true, name: true },
        },
        answerSheetSubmission: {
          select: {
            id: true,
            status: true,
            captureMethod: true,
            uploadDeadlineAt: true,
            finalizedAt: true,
            uploadDelaySeconds: true,
            isSuspectTimestamp: true,
            suspectReason: true,
            teacherScore: true,
            teacherRemarks: true,
            reviewedAt: true,
            filesJson: isTeacherOrAdminUser(user),
          },
        },
      },
    });

    if (!reportCard) {
      res.status(404).json({ error: 'Report card not found.' });
      return;
    }

    // Verify ownership (Students can only view their own; Teachers/Admins can inspect any student's attempt)
    if (reportCard.user.email !== user.email && !isTeacherOrAdminUser(user)) {
      res.status(403).json({ error: 'Unauthorized to view this report card.' });
      return;
    }

    res.json(reportCard);
  } catch (error) {
    console.error('Error retrieving report card detail:', error);
    res.status(500).json({ error: 'Failed to load report card details.' });
  }
});

export default router;
