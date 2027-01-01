import { Router, Response } from 'express';
import { prisma, isDbConfigured } from './db.js';
import { requireAuth, requireTeacherOrAdmin, isTeacherOrAdminUser, AuthenticatedRequest } from './auth.js';
import { computeContentHash } from './contentHash.js';
import { hasExamPassAccess, hasRankPushAccess, isBoosterOnlyTier } from './lib/passAccess.js';
import { formatCheckedFileSummary } from './answerSheets.js';
import { computeRankPrediction } from './lib/rankPredictor.js';
import { recordTestGamification } from './lib/gamification.js';
import {
  deduplicateReportCards,
  computeReportMetrics,
  computeCategoryCounts,
  parseReportScope,
  matchesReportScope,
  buildPrismaExamCategoryWhere,
  normalizeExamCategory,
  setNoStoreHeaders,
} from './lib/reportMetrics.js';

const router = Router();

// Apply requireAuth & strict no-store cache headers to all report card routes
router.use(requireAuth);
router.use((_req, res, next) => {
  setNoStoreHeaders(res);
  next();
});

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return raw !== undefined && raw !== null ? (raw as T) : fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function validateLinkedTestForStudent(
  user: AuthenticatedRequest['user'],
  linkedTest: {
    examCategory: string;
    gatePaper?: string | null;
    academicClass?: string | null;
    category?: string | null;
    isFree: boolean;
    opensAt: Date | null;
  }
): string | null {
  if (!user) return 'Authentication required.';
  if (linkedTest.opensAt && Date.now() < linkedTest.opensAt.getTime()) {
    return 'Cannot submit report card before the scheduled test opening time.';
  }
  if (user.targetExam && linkedTest.examCategory !== 'OTHER' && linkedTest.examCategory !== user.targetExam) {
    return 'Access restricted to your enrolled exam track.';
  }
  if (linkedTest.examCategory === 'OTHER' && user.academicClass && linkedTest.academicClass && linkedTest.academicClass !== 'ALL' && linkedTest.academicClass !== user.academicClass) {
    return 'Access restricted to your enrolled class.';
  }
  if (user.targetExam === 'GATE' && linkedTest.examCategory === 'GATE') {
    if (!user.gateSubject) {
      return 'Please select your enrolled GATE branch before submitting GATE tests.';
    }
    const studentPaper = user.gateSubject.toUpperCase();
    const allowed =
      !linkedTest.gatePaper ||
      linkedTest.gatePaper === studentPaper ||
      linkedTest.gatePaper === 'ALL' ||
      linkedTest.gatePaper === 'ENG_MATH';
    if (!allowed) {
      return 'Access restricted to your enrolled GATE branch.';
    }
  }
  if (linkedTest.examCategory !== 'OTHER' && !linkedTest.isFree) {
    if (linkedTest.category === 'RANK_PUSH') {
      if (!hasRankPushAccess(user)) {
        return 'Active Rank Push Pass required for this test series paper.';
      }
    } else if (!hasExamPassAccess(user, linkedTest.examCategory)) {
      return 'Active subscription required for this test series paper.';
    }
  }
  if (
    linkedTest.examCategory !== 'OTHER' &&
    !linkedTest.isFree &&
    linkedTest.category === 'FULL_MOCK' &&
    isBoosterOnlyTier(user.subscriptionTier)
  ) {
    return 'Full-length Mock papers require the Complete Pro Pass.';
  }
  return null;
}

// ─── 1. Save Completed Report Card (POST /api/report-cards) ───
router.post('/', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const user = req.user!;
    if (isTeacherOrAdminUser(user) || user.isPreview) {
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

    // Ensure User exists in DB before linking ReportCard (lookup by ID, never ghost preview email)
    let dbUserId = user.id;
    const existingUser = await prisma.user.findUnique({
      where: { id: user.id },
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

    const parsedReviewsRaw = safeParseJson<unknown>(detailedReviewJson, []);
    const reviewsArray = Array.isArray(parsedReviewsRaw) ? parsedReviewsRaw.slice(0, 250) : [];
    const parsedBreakdown = safeParseJson<Record<string, unknown>>(breakdownJson, {});
    const safeNum = (v: unknown, fb = 0) => (Number.isFinite(Number(v)) ? Number(v) : fb);
    const safeInt = (v: unknown, fb = 0) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : fb);

    const parsedTotalQ = safeInt(totalQuestions, reviewsArray.length);
    const parsedScore = safeNum(score, 0);

    // ─── Deduplication Guard: Check for identical double-click submission within 15 seconds ───
    const fifteenSecondsAgo = new Date(Date.now() - 15 * 1000);
    const existingDuplicate = await prisma.reportCard.findFirst({
      where: {
        userId: dbUserId,
        ...(publishedTestId ? { publishedTestId: String(publishedTestId) } : { testTitle: String(testTitle).trim() }),
        mode: String(mode || 'EXAM').toUpperCase(),
        totalQuestions: parsedTotalQ,
        submittedAt: { gte: fifteenSecondsAgo },
      },
    });

    if (existingDuplicate && Math.abs(existingDuplicate.score - parsedScore) < 0.01) {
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
      const rankPrediction = await computeRankPrediction({
        publishedTestId: existingDuplicate.publishedTestId,
        examCategory: existingDuplicate.examCategory,
        gatePaper: existingDuplicate.gatePaper ?? user.gateSubject,
        totalQuestions: existingDuplicate.totalQuestions,
        maxMarks: existingDuplicate.maxMarks,
        score: existingDuplicate.score,
        accuracy: existingDuplicate.accuracy,
        correctCount: existingDuplicate.correctCount,
        incorrectCount: existingDuplicate.incorrectCount,
        unattemptedCount: existingDuplicate.unattemptedCount,
        positiveMarks: existingDuplicate.positiveMarks,
        negativeMarks: existingDuplicate.negativeMarks,
      });
      res.status(200).json({
        success: true,
        reportCard: existingDuplicate,
        answerSheetSubmission: existingSub,
        rankPrediction,
        serverNow: new Date().toISOString(),
        message: 'Duplicate submission suppressed; existing report card preserved.',
      });
      return;
    }

    // Resolve Official PublishedTest if available and enforce time-lock + track/branch/tier access server-side
    const linkedTest = publishedTestId
      ? await prisma.publishedTest.findUnique({
          where: { id: String(publishedTestId) },
          select: {
            id: true,
            examCategory: true,
            gatePaper: true,
            academicClass: true,
            category: true,
            isFree: true,
            opensAt: true,
            totalMarks: true,
            totalQuestions: true,
            requiresAnswerSheet: true,
            uploadWindowMinutes: true,
          },
        })
      : await prisma.publishedTest.findFirst({
          where: { title: String(testTitle).trim(), isOfficial: true },
          select: {
            id: true,
            examCategory: true,
            gatePaper: true,
            academicClass: true,
            category: true,
            isFree: true,
            opensAt: true,
            totalMarks: true,
            totalQuestions: true,
            requiresAnswerSheet: true,
            uploadWindowMinutes: true,
          },
        });

    if (linkedTest) {
      const accessError = validateLinkedTestForStudent(user, linkedTest);
      if (accessError) {
        res.status(403).json({ error: accessError });
        return;
      }
    }

    const sanitizedExamCat =
      user.targetExam && user.targetExam !== 'SKILLS' && examCategory !== 'OTHER'
        ? normalizeExamCategory(user.targetExam)
        : normalizeExamCategory(examCategory);

    const finalExamCategory = linkedTest
      ? normalizeExamCategory(linkedTest.examCategory)
      : sanitizedExamCat;

    const boundedTotalQ = linkedTest?.totalQuestions && linkedTest.totalQuestions > 0 ? Math.min(parsedTotalQ, linkedTest.totalQuestions) : Math.min(parsedTotalQ, 250);
    const boundedMaxMarks = linkedTest?.totalMarks && linkedTest.totalMarks > 0 ? linkedTest.totalMarks : Math.min(Math.max(0, safeNum(maxMarks, 0)), boundedTotalQ * 10);
    const boundedCorrect = Math.min(safeInt(correctCount, 0), boundedTotalQ);
    const boundedIncorrect = Math.min(safeInt(incorrectCount, 0), Math.max(0, boundedTotalQ - boundedCorrect));
    const boundedUnattempted = Math.max(0, boundedTotalQ - boundedCorrect - boundedIncorrect);
    const boundedScore = Math.max(-boundedTotalQ * 4, Math.min(boundedMaxMarks || boundedTotalQ * 10, parsedScore));

    const reportCard = await prisma.reportCard.create({
      data: {
        userId: dbUserId,
        publishedTestId: linkedTest?.id || null,
        testTitle: String(testTitle).trim().slice(0, 200),
        examCategory: finalExamCategory,
        gatePaper: linkedTest?.gatePaper ?? null,
        mode: String(mode || 'EXAM').toUpperCase(),
        totalQuestions: boundedTotalQ,
        maxMarks: boundedMaxMarks,
        score: boundedScore,
        accuracy: Math.max(0, Math.min(100, safeNum(accuracy, 0))),
        correctCount: boundedCorrect,
        incorrectCount: boundedIncorrect,
        unattemptedCount: boundedUnattempted,
        positiveMarks: Math.max(0, Math.min(boundedMaxMarks || boundedTotalQ * 10, safeNum(positiveMarks, 0))),
        negativeMarks: Math.max(0, Math.min(boundedTotalQ * 4, safeNum(negativeMarks, 0))),
        timeTakenSeconds: safeInt(timeTakenSeconds, 0),
        allocatedSeconds: safeInt(allocatedSeconds, 0),
        breakdownJson: (parsedBreakdown && typeof parsedBreakdown === 'object' ? parsedBreakdown : {}) as any,
        detailedReviewJson: reviewsArray as any,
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
                examCategory: finalExamCategory,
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
                examCategory: finalExamCategory,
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

    const rankPrediction = await computeRankPrediction({
      publishedTestId: reportCard.publishedTestId,
      category: linkedTest?.category,
      examCategory: reportCard.examCategory,
      gatePaper: reportCard.gatePaper ?? user.gateSubject,
      totalQuestions: reportCard.totalQuestions,
      maxMarks: reportCard.maxMarks,
      score: reportCard.score,
      accuracy: reportCard.accuracy,
      correctCount: reportCard.correctCount,
      incorrectCount: reportCard.incorrectCount,
      unattemptedCount: reportCard.unattemptedCount,
      positiveMarks: reportCard.positiveMarks,
      negativeMarks: reportCard.negativeMarks,
    });

    const natCorrectInTest = reviewsArray.filter(
      (item: any) => item?.isCorrect && String(item?.question?.type || '').toUpperCase() === 'NAT'
    ).length;

    let gamificationDelta: any = null;
    try {
      gamificationDelta = await recordTestGamification(dbUserId, {
        mode: reportCard.mode,
        totalQuestions: reportCard.totalQuestions,
        maxMarks: reportCard.maxMarks,
        accuracy: reportCard.accuracy,
        correctCount: reportCard.correctCount,
        incorrectCount: reportCard.incorrectCount,
        natCorrectInTest,
      });
    } catch (gamErr) {
      console.warn('Could not update gamification stats:', gamErr);
    }

    res.status(201).json({
      success: true,
      reportCard,
      answerSheetSubmission,
      rankPrediction,
      gamificationDelta,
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
    if (isTeacherOrAdminUser(user) || user.isPreview) {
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

    if (isTeacherOrAdminUser(user) || user.isPreview) {
      res.json({ success: true, count: 0, skipped: true });
      return;
    }

    // Ensure user exists in DB
    let dbUserId = user.id;
    const existingUser = await prisma.user.findUnique({ where: { id: user.id } });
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

    // Pre-fetch user's existing report cards and official tests to link/categorize accurately & prevent duplicates
    const [existing, allTests] = await Promise.all([
      prisma.reportCard.findMany({
        where: { userId: dbUserId },
        select: { testTitle: true, mode: true, score: true, submittedAt: true },
      }),
      prisma.publishedTest.findMany({
        select: {
          id: true,
          title: true,
          examCategory: true,
          gatePaper: true,
          academicClass: true,
          category: true,
          isFree: true,
          opensAt: true,
          isOfficial: true,
        },
      }),
    ]);
    const testById = new Map(allTests.map((t) => [t.id, t]));
    const testByNormTitle = new Map<string, (typeof allTests)[number]>();
    for (const t of allTests) {
      const k = t.title.trim().toLowerCase();
      if (!testByNormTitle.has(k) || t.isOfficial) {
        testByNormTitle.set(k, t);
      }
    }

    let synced = 0;
    for (const card of reportCards.slice(0, 100)) {
      if (!card || typeof card !== 'object') continue;
      const cardTitle = String(card.testTitle || 'Mock Test').trim().slice(0, 200);
      const cardScore = Number.isFinite(Number(card.score)) ? Number(card.score) : 0;
      const rawSubmitted = card.submittedAt ? new Date(card.submittedAt) : new Date();
      const submittedDate = !Number.isNaN(rawSubmitted.getTime()) && rawSubmitted.getTime() <= Date.now() + 60_000
        ? rawSubmitted
        : new Date();
      const cardTime = submittedDate.getTime();

      const cardMode = String(card.mode || 'EXAM').toUpperCase();
      const isDupe = existing.some((e) => {
        if (e.testTitle !== cardTitle) return false;
        if (e.mode !== cardMode) return false;
        if (Math.abs(e.score - cardScore) > 0.01) return false;
        const eTime = new Date(e.submittedAt).getTime();
        return Math.abs(eTime - cardTime) < 180000; // within 3 minutes
      });
      if (isDupe) continue;

      const matchedTest = card.publishedTestId
        ? testById.get(String(card.publishedTestId))
        : testByNormTitle.get(cardTitle.toLowerCase());

      if (matchedTest && validateLinkedTestForStudent(user, matchedTest)) {
        continue;
      }

      const sInt = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : 0);
      const sNum = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
      const cardExamCat = matchedTest
        ? normalizeExamCategory(matchedTest.examCategory)
        : card.examCategory === 'OTHER'
        ? 'OTHER'
        : card.examCategory === 'JEE_MAINS'
        ? 'JEE_MAINS'
        : card.examCategory === 'IIT_JAM'
        ? 'IIT_JAM'
        : user.targetExam && user.targetExam !== 'SKILLS'
        ? normalizeExamCategory(user.targetExam)
        : 'GATE';
      await prisma.reportCard.create({
        data: {
          userId: dbUserId,
          publishedTestId: matchedTest?.id ?? null,
          testTitle: cardTitle,
          examCategory: cardExamCat,
          gatePaper: matchedTest?.gatePaper ?? null,
          mode: cardMode,
          totalQuestions: sInt(card.totalQuestions),
          maxMarks: sNum(card.maxMarks),
          score: cardScore,
          accuracy: Math.max(0, Math.min(100, sNum(card.accuracy))),
          correctCount: sInt(card.correctCount),
          incorrectCount: sInt(card.incorrectCount),
          unattemptedCount: sInt(card.unattemptedCount),
          positiveMarks: sNum(card.positiveMarks),
          negativeMarks: sNum(card.negativeMarks),
          timeTakenSeconds: sInt(card.timeTakenSeconds),
          allocatedSeconds: sInt(card.allocatedSeconds),
          breakdownJson: (card.breakdownJson && typeof card.breakdownJson === 'object' ? card.breakdownJson : {}) as any,
          detailedReviewJson: (Array.isArray(card.detailedReviewJson) ? card.detailedReviewJson.slice(0, 250) : []) as any,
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
router.get('/admin/students', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma) {
    res.status(200).json({ students: [] });
    return;
  }
  try {
    const scope = parseReportScope(req.query.scope, req.query.examCategory, 'ALL');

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
        academicClass: true,
        isSubscribed: true,
        subscriptionTier: true,
        reportCards: {
          orderBy: { submittedAt: 'desc' },
          select: {
            id: true,
            publishedTestId: true,
            testTitle: true,
            examCategory: true,
            mode: true,
            score: true,
            maxMarks: true,
            accuracy: true,
            timeTakenSeconds: true,
            submittedAt: true,
            answerSheetSubmission: { select: { id: true } },
          },
        },
        mistakes: {
          where: { status: 'NEEDS_REVIEW' },
          select: {
            id: true,
            examCategory: true,
          },
        },
      },
    });

    const formatted = students.map((s) => {
      const dedupedAll = deduplicateReportCards(s.reportCards || []);
      const categoryCounts = computeCategoryCounts(dedupedAll);
      const scopedCards = dedupedAll.filter((c) => matchesReportScope(c.examCategory, scope));
      const metrics = computeReportMetrics(scopedCards);
      const scopedActiveMistakes = (s.mistakes || []).filter((m) =>
        matchesReportScope(m.examCategory, scope)
      ).length;
      const lastAttemptAt = scopedCards[0]?.submittedAt
        ? new Date(scopedCards[0].submittedAt).toISOString()
        : dedupedAll[0]?.submittedAt
        ? new Date(dedupedAll[0].submittedAt).toISOString()
        : null;

      return {
        id: s.id,
        name: s.name,
        email: s.email,
        avatarUrl: s.avatarUrl,
        targetExam: s.targetExam,
        gateSubject: s.gateSubject,
        academicClass: s.academicClass,
        isSubscribed: s.isSubscribed,
        subscriptionTier: s.subscriptionTier,
        totalTests: metrics.totalTests,
        avgScorePercent: metrics.avgScorePercent,
        avgAccuracy: metrics.avgAccuracy,
        bestScore: metrics.highestScore,
        mistakeCount: scopedActiveMistakes,
        categoryCounts,
        lastAttemptAt,
      };
    });

    formatted.sort((a, b) => {
      if (b.totalTests !== a.totalTests) return b.totalTests - a.totalTests;
      if (b.categoryCounts.all !== a.categoryCounts.all) return b.categoryCounts.all - a.categoryCounts.all;
      if (a.lastAttemptAt && b.lastAttemptAt) return b.lastAttemptAt.localeCompare(a.lastAttemptAt);
      return (a.name || a.email).localeCompare(b.name || b.email);
    });

    res.json({ students: formatted, scope });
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
    const { examCategory, studentId, scope: rawScope } = req.query;
    const isStaffInspector = Boolean(studentId && typeof studentId === 'string' && isTeacherOrAdminUser(user));
    const scope = parseReportScope(rawScope, examCategory, isStaffInspector ? 'ALL' : 'COMPETITIVE');

    const whereClause: any = isStaffInspector
      ? { userId: studentId }
      : { userId: user.id };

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
      } else if (scope === 'ALL') {
        whereClause.examCategory =
          user.targetExam === 'GATE' || user.targetExam === 'JEE_MAINS' || user.targetExam === 'IIT_JAM'
            ? { in: [user.targetExam, 'OTHER'] }
            : { in: ['GATE', 'JEE_MAINS', 'IIT_JAM', 'OTHER'] };
      } else {
        Object.assign(whereClause, buildPrismaExamCategoryWhere(scope));
      }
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
        gatePaper: true,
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
        breakdownJson: true,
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
            checkedFileJson: true,
            filesJson: isTeacherOrAdminUser(user),
          },
        },
      },
    });

    const nowMs = Date.now();
    const deduplicated = deduplicateReportCards(reportCards).map((rc: any) => {
      const { breakdownJson, ...restRc } = rc;
      const facultyGrading =
        breakdownJson && typeof breakdownJson === 'object' ? (breakdownJson as any).facultyGrading ?? null : null;
      if (!restRc.answerSheetSubmission) {
        return { ...restRc, facultyGrading };
      }
      const { checkedFileJson, ...restSub } = restRc.answerSheetSubmission;
      const effectiveStatus =
        restSub.status === 'PENDING' &&
        restSub.uploadDeadlineAt &&
        nowMs > new Date(restSub.uploadDeadlineAt).getTime()
          ? 'EXPIRED'
          : restSub.status;
      return {
        ...restRc,
        facultyGrading,
        answerSheetSubmission: {
          ...restSub,
          status: effectiveStatus,
          checkedFile: formatCheckedFileSummary(checkedFileJson),
        },
      };
    });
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
    const id = String(req.params.id || '');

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
            checkedFileJson: true,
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
    if (reportCard.userId !== user.id && !isTeacherOrAdminUser(user)) {
      res.status(403).json({ error: 'Unauthorized to view this report card.' });
      return;
    }

    const formatted = reportCard.answerSheetSubmission
      ? (() => {
          const { checkedFileJson, ...restSub } = reportCard.answerSheetSubmission as any;
          const effectiveStatus =
            restSub.status === 'PENDING' &&
            restSub.uploadDeadlineAt &&
            Date.now() > new Date(restSub.uploadDeadlineAt).getTime()
              ? 'EXPIRED'
              : restSub.status;
          return {
            ...reportCard,
            answerSheetSubmission: {
              ...restSub,
              status: effectiveStatus,
              checkedFile: formatCheckedFileSummary(checkedFileJson),
            },
          };
        })()
      : reportCard;

    const linkedTestCat = reportCard.publishedTestId
      ? (
          await prisma.publishedTest.findUnique({
            where: { id: reportCard.publishedTestId },
            select: { category: true, gatePaper: true },
          })
        )
      : null;

    const rankPrediction = await computeRankPrediction({
      publishedTestId: reportCard.publishedTestId,
      category: linkedTestCat?.category,
      examCategory: reportCard.examCategory,
      gatePaper: reportCard.gatePaper ?? linkedTestCat?.gatePaper ?? user.gateSubject,
      totalQuestions: reportCard.totalQuestions,
      maxMarks: reportCard.maxMarks,
      score: reportCard.score,
      accuracy: reportCard.accuracy,
      correctCount: reportCard.correctCount,
      incorrectCount: reportCard.incorrectCount,
      unattemptedCount: reportCard.unattemptedCount,
      positiveMarks: reportCard.positiveMarks,
      negativeMarks: reportCard.negativeMarks,
    });

    res.json({
      ...formatted,
      rankPrediction,
    });
  } catch (error) {
    console.error('Error retrieving report card detail:', error);
    res.status(500).json({ error: 'Failed to load report card details.' });
  }
});

export default router;
