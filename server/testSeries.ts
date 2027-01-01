import { Router, Request, Response } from 'express';
import { prisma, isDbConfigured } from './db.js';
import { requireAuth, requireTeacherOrAdmin, AuthenticatedRequest, verifyUserToken, resolveLiveAuthUser, applyAdminStudentPreview, isStaffUser } from './auth.js';
import { ingestQuestions } from './ingest.js';
import { inferSubjectFromContext } from './syllabusNormalizer.js';
import { computeContentHash } from './contentHash.js';
import { normalizeAcademicClass } from './academicClasses.js';
import { hasExamPassAccess, hasRankPushAccess, isBoosterOnlyTier } from './lib/passAccess.js';
import { syncAnnouncementForScheduledTest } from './lib/announcementSync.js';

const router = Router();

// In-memory TTL cache for official test series listings (invalidated on mutations)
const officialTestsCache = new Map<string, { tests: any[]; ts: number }>();
const OFFICIAL_TESTS_CACHE_TTL_MS = 30 * 1000;
const MAX_OFFICIAL_TESTS_CACHE_ENTRIES = 200;
export function clearOfficialTestsCache() {
  officialTestsCache.clear();
}
function setOfficialTestsCache(key: string, value: { tests: any[]; ts: number }) {
  if (officialTestsCache.size >= MAX_OFFICIAL_TESTS_CACHE_ENTRIES) {
    const oldestKey = officialTestsCache.keys().next().value;
    if (oldestKey !== undefined) {
      officialTestsCache.delete(oldestKey);
    }
  }
  officialTestsCache.set(key, value);
}

function parseOptionalDate(val: unknown): Date | null {
  if (!val) return null;
  const raw = String(val).trim();
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

// Helper to auto-infer subject from title if missing
function inferSubjectFromTitle(title?: string, examCategory?: string): string {
  return inferSubjectFromContext(title, examCategory);
}

/**
 * Builds the Prisma OR filter for a GATE branch so that branch-specific Core tests
 * always appear alongside Common Engineering Mathematics (ENG_MATH) and shared tests.
 */
function buildGatePaperFilterCondition(paper?: string | null) {
  const normalized = typeof paper === 'string' ? paper.trim().toUpperCase() : '';
  if (!normalized || normalized === 'ENG_MATH' || normalized === 'ALL') {
    return [
      { gatePaper: 'ENG_MATH' },
      { gatePaper: 'ALL' },
      { gatePaper: null },
    ];
  }
  return [
    { gatePaper: normalized },
    { gatePaper: 'ALL' },
    { gatePaper: 'ENG_MATH' },
    { gatePaper: null },
  ];
}

// Helper to auto-infer GATE paper from title
function inferGatePaperFromTitle(title?: string): string | null {
  if (!title) return null;
  const lower = title.toLowerCase();
  if (
    lower.includes('aerospace') ||
    lower.includes('aerodynamics') ||
    lower.includes('flight mechanics') ||
    lower.includes('space dynamics') ||
    lower.includes('propulsion') ||
    lower.includes('aircraft structures') ||
    lower.includes('gate ae') ||
    lower.includes('(ae)') ||
    lower.includes('ae:')
  ) return 'AE';
  if (
    lower.includes('civil engineering') ||
    lower.includes('geotechnical') ||
    lower.includes('structural engineering') ||
    lower.includes('water resources') ||
    lower.includes('transportation engineering') ||
    lower.includes('geomatics') ||
    lower.includes('gate ce') ||
    lower.includes('(ce)') ||
    lower.includes('ce:')
  ) return 'CE';
  if (
    lower.includes('data science') ||
    lower.includes('machine learning') ||
    lower.includes('artificial intelligence') ||
    lower.includes('deep learning') ||
    lower.includes('gate da') ||
    lower.includes('(da)') ||
    lower.includes('da:') ||
    lower.includes('linear regression') ||
    lower.includes('support vector machine') ||
    lower.includes('dbms') ||
    lower.includes('database management')
  ) return 'DA';
  return null;
}

// Helper to sanitize test data payload
function sanitizeTestData(input: any, defaultTitle = 'GATE Test Paper', examCategory?: string) {
  let questions: any[] = [];
  let title = defaultTitle;
  let description = 'Official Mock Test Series Paper';
  let duration = 180;

  if (Array.isArray(input)) {
    questions = input;
  } else if (input && Array.isArray(input.questions)) {
    questions = input.questions;
    title = input.title || title;
    description = input.description || description;
    duration = input.duration || duration;
  } else if (input && Array.isArray(input.test?.questions)) {
    questions = input.test.questions;
    title = input.test.title || title;
    description = input.test.description || description;
    duration = input.test.duration || duration;
  } else if (input && Array.isArray(input.data?.questions)) {
    questions = input.data.questions;
    title = input.data.title || title;
    description = input.data.description || description;
    duration = input.data.duration || duration;
  }

  const defaultPerQMarks = examCategory === 'JEE_MAINS' ? 4 : 1;

  // Normalize questions so solution / explanation / questionText are always populated
  const normalizedQuestions = questions.map((q: any, idx: number) => {
    const sol = (q.solution || q.explanation || q.detailedSolution || q.solutionText || q.rationale || '').toString().trim();
    const qText = (q.question || q.questionText || q.text || q.statement || '').toString().trim();
    return {
      ...q,
      id: q.id !== undefined ? q.id : idx + 1,
      marks: Number(q.marks) || defaultPerQMarks,
      question: qText,
      questionText: qText,
      solution: sol,
      explanation: sol,
    };
  });

  // Calculate total marks
  const totalMarks = normalizedQuestions.reduce((sum: number, q: any) => sum + (Number(q.marks) || defaultPerQMarks), 0);
  const totalQuestions = normalizedQuestions.length;

  return {
    title,
    description,
    duration,
    totalQuestions,
    totalMarks,
    questions: normalizedQuestions,
  };
}

// ─── 1. Get Official Teacher-Made Test Series (Public / Student View) ───
router.get('/official', async (req: Request, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.json({ tests: [] });
      return;
    }

    const token = req.cookies?.token || (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
    const user = applyAdminStudentPreview(
      await resolveLiveAuthUser(token ? verifyUserToken(token) : null),
      req
    );

    const { examCategory, gatePaper, academicClass: rawClassFilter } = req.query;
    const reqCategory = typeof examCategory === 'string' ? examCategory.toUpperCase() : undefined;
    const reqClassFilter = normalizeAcademicClass(rawClassFilter, true);
    const whereClause: any = { isOfficial: true };

    const isTeacherOrAdmin = isStaffUser(user);

    // Strict Track, Branch & Class Segregation for Student Accounts & Unauthenticated Guests:
    if (user && user.role === 'STUDENT' && !isTeacherOrAdmin) {
      if (reqCategory === 'OTHER' || (user.targetExam === 'OTHER' && !reqCategory)) {
        whereClause.examCategory = 'OTHER';
        if (user.academicClass) {
          // Strict class isolation: student ONLY sees papers matching their enrolled class
          whereClause.academicClass = user.academicClass;
        } else if (user.targetExam === 'OTHER') {
          // Legacy un-classed Board student sees common/unspecified until class is set
          whereClause.academicClass = { in: ['CLASS_12', 'ALL'] };
        } else {
          // Enrolled only in Competitive/Skills without selecting a school class: do not show another class's papers
          res.json({ tests: [], serverNow: new Date().toISOString() });
          return;
        }
      } else if (user.targetExam === 'GATE') {
        whereClause.examCategory = 'GATE';
        whereClause.OR = buildGatePaperFilterCondition(user.gateSubject);
      } else if (user.targetExam === 'JEE_MAINS' || user.targetExam === 'IIT_JAM') {
        whereClause.examCategory = user.targetExam;
      } else if (user.targetExam === 'OTHER') {
        whereClause.examCategory = 'OTHER';
        if (user.academicClass) {
          whereClause.academicClass = user.academicClass;
        }
      } else if (user.targetExam === 'SKILLS') {
        if (reqCategory === 'OTHER') {
          whereClause.examCategory = 'OTHER';
          whereClause.academicClass = user.academicClass || '__NONE__';
        } else {
          res.json({ tests: [], serverNow: new Date().toISOString() });
          return;
        }
      } else {
        // Un-onboarded student: show full exam catalog metadata for allowed competitive/academic previews
        if (reqCategory === 'GATE' || reqCategory === 'JEE_MAINS' || reqCategory === 'IIT_JAM') {
          whereClause.examCategory = reqCategory;
        } else if (reqCategory === 'COMPETITIVE') {
          whereClause.examCategory = { in: ['GATE', 'JEE_MAINS', 'IIT_JAM'] };
        } else {
          whereClause.OR = [{ examCategory: 'OTHER' }, { isFree: true }];
        }
      }
    } else if (!user) {
      if (reqCategory === 'OTHER') {
        whereClause.examCategory = 'OTHER';
        if (reqClassFilter && reqClassFilter !== 'ALL') {
          whereClause.academicClass = reqClassFilter;
        }
      } else if (reqCategory === 'GATE' || reqCategory === 'JEE_MAINS' || reqCategory === 'IIT_JAM') {
        whereClause.examCategory = reqCategory;
      } else if (reqCategory === 'COMPETITIVE') {
        whereClause.examCategory = { in: ['GATE', 'JEE_MAINS', 'IIT_JAM'] };
      }
    } else {
      // Faculty or Admin view
      if (reqCategory === 'COMPETITIVE') {
        whereClause.examCategory = { in: ['GATE', 'JEE_MAINS', 'IIT_JAM'] };
      } else if (reqCategory && reqCategory !== 'ALL') {
        whereClause.examCategory = reqCategory;
      }
      if (gatePaper && typeof gatePaper === 'string' && gatePaper !== 'ALL') {
        whereClause.OR = buildGatePaperFilterCondition(gatePaper);
      }
      if (reqClassFilter && reqClassFilter !== 'ALL') {
        whereClause.academicClass = reqClassFilter;
      }
    }

    const canSeeRankPush = isTeacherOrAdmin || hasRankPushAccess(user);
    if (!canSeeRankPush) {
      whereClause.category = { not: 'RANK_PUSH' };
    }

    const cacheKey = JSON.stringify({
      role: isTeacherOrAdmin ? 'STAFF' : user?.role || 'GUEST',
      targetExam: user?.targetExam || null,
      gateSubject: user?.gateSubject || null,
      academicClass: user?.academicClass || reqClassFilter || null,
      examCategory: reqCategory || 'ALL',
      gatePaper: gatePaper || 'ALL',
      rankPush: canSeeRankPush ? 'Y' : 'N',
    });
    const cachedEntry = officialTestsCache.get(cacheKey);
    const nowMs = Date.now();
    if (cachedEntry && nowMs - cachedEntry.ts < OFFICIAL_TESTS_CACHE_TTL_MS) {
      res.setHeader(
        'Cache-Control',
        user ? 'private, no-store' : 'public, max-age=20, s-maxage=45, stale-while-revalidate=120'
      );
      res.json({
        tests: cachedEntry.tests.map((t: any) => ({
          ...t,
          isTimeLocked: !isTeacherOrAdmin && Boolean(t.opensAt && nowMs < new Date(t.opensAt).getTime()),
        })),
        serverNow: new Date(nowMs).toISOString(),
      });
      return;
    }

    const tests = await prisma.publishedTest.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        title: true,
        description: true,
        category: true,
        examCategory: true,
        gatePaper: true,
        academicClass: true,
        subject: true,
        totalQuestions: true,
        totalMarks: true,
        durationMinutes: true,
        creatorRole: true,
        isOfficial: true,
        isFree: true,
        requiresAnswerSheet: true,
        uploadWindowMinutes: true,
        opensAt: true,
        createdAt: true,
        academicAnnouncements: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { closesAt: true },
        },
        revisionNote: {
          select: {
            id: true,
            fileName: true,
            sizeBytes: true,
          },
        },
        pyqReels: {
          where: { isActive: true },
          orderBy: [{ isPinned: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'desc' }],
          take: 1,
          select: { slug: true },
        },
        ...(isTeacherOrAdmin
          ? {
              _count: {
                select: { answerSheetSubmissions: true },
              },
            }
          : {}),
        creator: {
          select: {
            name: true,
            avatarUrl: true,
          },
        },
      },
    });

    const pendingGradingMap = new Map<string, number>();
    if (isTeacherOrAdmin && tests.length > 0) {
      const testIds = tests.map((t: any) => t.id);
      const pendingGroups = await prisma.answerSheetSubmission.groupBy({
        by: ['publishedTestId'],
        where: {
          publishedTestId: { in: testIds },
          status: 'FINALIZED',
          reviewedAt: null,
        },
        _count: { _all: true },
      });
      for (const g of pendingGroups) {
        if (g.publishedTestId) {
          pendingGradingMap.set(g.publishedTestId, g._count._all);
        }
      }
    }

    const currentMs = Date.now();
    const sanitizedTests = tests.map((t: any) => {
      const annClose = t.academicAnnouncements?.[0]?.closesAt || null;
      const { academicAnnouncements: _omit, revisionNote, pyqReels, ...rest } = t;
      return {
        ...rest,
        opensAt: t.opensAt ? t.opensAt.toISOString() : null,
        scheduleClosesAt: annClose ? annClose.toISOString() : null,
        isTimeLocked: !isTeacherOrAdmin && Boolean(t.opensAt && currentMs < t.opensAt.getTime()),
        pendingGradingCount: isTeacherOrAdmin ? pendingGradingMap.get(t.id) || 0 : 0,
        subject: t.subject || inferSubjectFromTitle(t.title, t.examCategory),
        hasRevisionNotes: Boolean(revisionNote),
        revisionNotesFileName: revisionNote?.fileName || null,
        revisionNotesSizeBytes: revisionNote?.sizeBytes ?? null,
        matchingReelSlug: Array.isArray(pyqReels) && pyqReels[0]?.slug ? pyqReels[0].slug : null,
      };
    });

    setOfficialTestsCache(cacheKey, { tests: sanitizedTests, ts: currentMs });
    res.setHeader(
      'Cache-Control',
      user ? 'private, no-store' : 'public, max-age=20, s-maxage=45, stale-while-revalidate=120'
    );
    res.json({ tests: sanitizedTests, serverNow: new Date(currentMs).toISOString() });
  } catch (err: any) {
    console.error('Error fetching official test series:', err);
    res.status(500).json({ error: 'Failed to fetch official test series.' });
  }
});

// ─── 2. Get Single Official Test Details (With full questions for CBT — requires login) ───
router.get('/official/:id', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id || '').trim();
    if (!isDbConfigured || !prisma) {
      res.status(404).json({ error: 'Database not connected.' });
      return;
    }

    const test = await prisma.publishedTest.findFirst({
      where: { id, isOfficial: true },
      include: {
        creator: {
          select: { name: true },
        },
      },
    });

    if (!test) {
      res.status(404).json({ error: 'Test paper not found.' });
      return;
    }

    // Enforce track isolation for student accounts
    const user = req.user;
    const isTeacherOrAdmin = isStaffUser(user);

    // Strict time-gate enforcement: block students until opensAt
    if (!isTeacherOrAdmin && test.opensAt && Date.now() < test.opensAt.getTime()) {
      const formattedOpen = test.opensAt.toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });
      res.status(403).json({
        error: `This test is locked and will open on ${formattedOpen} IST.`,
        opensAt: test.opensAt.toISOString(),
        isTimeLocked: true,
      });
      return;
    }
    if (user && user.role === 'STUDENT' && !isTeacherOrAdmin) {
      if (test.examCategory === 'OTHER') {
        if (!user.academicClass) {
          res.status(403).json({
            error: 'Please select your School / College class before opening Board or College tests.',
          });
          return;
        }
        if (test.academicClass && test.academicClass !== 'ALL' && test.academicClass !== user.academicClass) {
          res.status(403).json({
            error: `Access restricted. This paper belongs to another class and your account is enrolled in ${user.academicClass.replace('_', ' ')}.`,
          });
          return;
        }
      }
      if (!user.targetExam && test.examCategory !== 'OTHER') {
        res.status(403).json({
          error: 'Please complete your exam track selection before opening competitive test papers.',
        });
        return;
      }
      if ((user.targetExam === 'OTHER' || user.targetExam === 'SKILLS') && test.examCategory !== 'OTHER') {
        res.status(403).json({
          error: 'Access restricted. Your account is not enrolled in a competitive GATE or JEE track.',
        });
        return;
      }
      // 'OTHER' category exams can be accessed by all students; GATE & JEE_MAINS require matching track
      const examLabel = (code?: string | null) =>
        code === 'JEE_MAINS' ? 'JEE Mains' : code === 'IIT_JAM' ? 'IIT JAM' : 'GATE';
      if (user.targetExam && test.examCategory !== 'OTHER' && test.examCategory !== user.targetExam) {
        res.status(403).json({
          error: `Access restricted. Your account is enrolled in the ${examLabel(user.targetExam)} track. You cannot access ${examLabel(test.examCategory)} test papers.`,
        });
        return;
      }
      // Strict Branch-level isolation for GATE students
      if (user.targetExam === 'GATE' && test.examCategory === 'GATE') {
        if (!user.gateSubject) {
          res.status(403).json({
            error: 'Please select your enrolled GATE branch before opening GATE test papers.',
          });
          return;
        }
        const studentPaper = user.gateSubject.toUpperCase();
        const allowedForBranch =
          !test.gatePaper ||
          test.gatePaper === studentPaper ||
          test.gatePaper === 'ALL' ||
          test.gatePaper === 'ENG_MATH';
        if (!allowedForBranch) {
          res.status(403).json({
            error: `Access restricted. This paper is specifically curated for GATE ${test.gatePaper || 'another branch'}. Your enrolled track is GATE ${studentPaper}.`,
          });
          return;
        }
      }
    }

    // Access check: RANK_PUSH requires dedicated Rank Push Series pass; normal GATE Pro Pass does NOT unlock it
    const isOtherExam = test.examCategory === 'OTHER';
    if (test.category === 'RANK_PUSH') {
      if (!isTeacherOrAdmin && !hasRankPushAccess(user)) {
        res.status(403).json({
          error: 'This test belongs to the GATE DA Rank Push Series (₹129). Unlock it from the Abhiyantra Store.',
          requiresSubscription: true,
          requiresRankPush: true,
        });
        return;
      }
    } else if (!test.isFree && !isOtherExam && !isTeacherOrAdmin && !hasExamPassAccess(user, test.examCategory)) {
      const targetLabel = test.examCategory === 'JEE_MAINS' ? 'JEE Mains' : test.examCategory === 'IIT_JAM' ? 'IIT JAM' : 'GATE';
      res.status(403).json({
        error: `This test series paper requires an active ${targetLabel} Pro Pass. Please unlock a ${targetLabel} pass to start.`,
        requiresSubscription: true,
      });
      return;
    }

    // Tier enforcement: Full Mock papers require the Complete Pro Pass (not a Booster Pass)
    if (
      !test.isFree &&
      !isOtherExam &&
      !isTeacherOrAdmin &&
      test.category === 'FULL_MOCK' &&
      isBoosterOnlyTier(user?.subscriptionTier)
    ) {
      res.status(403).json({
        error: 'Full-length Mock papers require the Complete Pro Pass. Upgrade from your Booster Pass to unlock Full Mocks.',
        requiresSubscription: true,
      });
      return;
    }

    let rawQuestions: any[] = [];
    try {
      rawQuestions = JSON.parse(test.questionsJson);
    } catch {
      res.status(500).json({ error: 'Test paper data is corrupted. Please contact an administrator.' });
      return;
    }
    const parsedQuestions = Array.isArray(rawQuestions)
      ? rawQuestions.map((q: any, idx: number) => {
          const sol = (q.solution || q.explanation || q.detailedSolution || q.solutionText || q.rationale || '').toString().trim();
          const qText = (q.question || q.questionText || q.text || q.statement || '').toString().trim();
          const qType = q.type || 'MCQ';
          return {
            ...q,
            id: q.id !== undefined ? q.id : idx + 1,
            contentHash: q.contentHash || computeContentHash(qText || q.question || '', qType, q.options),
            question: qText || q.question,
            solution: sol || q.solution || '',
            explanation: sol || q.explanation || '',
          };
        })
      : rawQuestions;
    res.json({
      test: {
        id: test.id,
        title: test.title,
        description: test.description,
        duration: test.durationMinutes,
        totalQuestions: test.totalQuestions,
        totalMarks: test.totalMarks,
        category: test.category,
        examCategory: test.examCategory,
        gatePaper: test.gatePaper,
        subject: test.subject || inferSubjectFromTitle(test.title, test.examCategory),
        isFree: test.isFree,
        requiresAnswerSheet: test.requiresAnswerSheet,
        uploadWindowMinutes: test.uploadWindowMinutes,
        questions: parsedQuestions,
        creator: test.creator,
      },
    });
  } catch (err: any) {
    console.error('Error fetching official test item:', err);
    res.status(500).json({ error: 'Failed to load test paper.' });
  }
});

// ─── 3. Upload & Publish Official Test Series (Teachers & Admins Only) ───
router.post('/upload', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user;
    if (!user || !user.id) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    const {
      title,
      description,
      category,
      examCategory = 'GATE',
      gatePaper,
      academicClass: rawAcademicClass,
      subject,
      isFree,
      requiresAnswerSheet,
      uploadWindowMinutes,
      opensAt,
      scheduleClosesAt,
      closesAt,
      testData,
    } = req.body;
    const rawData = testData || req.body;
    const sanitized = sanitizeTestData(rawData, title || 'Official GATE Test Series', examCategory);

    if (!sanitized.questions || sanitized.questions.length === 0) {
      res.status(400).json({ error: 'Test file must contain at least 1 valid question in a "questions" array.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const effectiveExamCategory = (examCategory === 'JEE_MAINS' || examCategory === 'IIT_JAM' || examCategory === 'OTHER') ? examCategory : 'GATE';
    const rawPaper = gatePaper ? String(gatePaper).trim().toUpperCase() : null;
    const effectiveGatePaper = effectiveExamCategory === 'GATE'
      ? (rawPaper === 'ENG_MATH'
          ? 'ENG_MATH'
          : rawPaper && rawPaper !== 'ALL'
          ? rawPaper
          : inferGatePaperFromTitle(title || sanitized.title) || null)
      : null;
    const effectiveAcademicClass =
      effectiveExamCategory === 'OTHER'
        ? normalizeAcademicClass(rawAcademicClass, false) || 'CLASS_12'
        : null;

    const effectiveRequiresAnswerSheet =
      requiresAnswerSheet !== undefined ? Boolean(requiresAnswerSheet) : effectiveExamCategory === 'OTHER';
    const parsedWindow = Number(uploadWindowMinutes);
    const effectiveWindowMinutes = !isNaN(parsedWindow) && parsedWindow >= 1 ? Math.min(120, Math.round(parsedWindow)) : 10;
    const parsedOpensAt = parseOptionalDate(opensAt);
    const parsedScheduleClosesAt = parseOptionalDate(scheduleClosesAt ?? closesAt);

    const created = await prisma.publishedTest.create({
      data: {
        title: title || sanitized.title,
        description: description || sanitized.description,
        category: category || (sanitized.totalQuestions >= 50 ? 'FULL_MOCK' : 'SUBJECT_PACK'),
        examCategory: effectiveExamCategory,
        gatePaper: effectiveGatePaper,
        academicClass: effectiveAcademicClass,
        subject: subject || sanitized.questions[0]?.subject || inferSubjectFromTitle(title || sanitized.title, examCategory),
        totalQuestions: sanitized.totalQuestions,
        totalMarks: sanitized.totalMarks,
        durationMinutes: sanitized.duration || (sanitized.totalQuestions >= 50 ? 180 : Math.ceil(sanitized.totalQuestions * 2.5)),
        questionsJson: JSON.stringify(sanitized.questions),
        creatorId: user.id,
        creatorRole: user.role || 'TEACHER',
        isOfficial: true,
        isFree: examCategory === 'OTHER' ? true : Boolean(isFree),
        requiresAnswerSheet: effectiveRequiresAnswerSheet,
        uploadWindowMinutes: effectiveWindowMinutes,
        opensAt: parsedOpensAt,
      },
    });
    clearOfficialTestsCache();

    if (created.opensAt) {
      await syncAnnouncementForScheduledTest({
        ...created,
        ...(parsedScheduleClosesAt ? { closesAt: parsedScheduleClosesAt } : {}),
      }).catch((syncErr) => {
        console.warn('Non-critical: failed to auto-sync scheduled test announcement:', syncErr);
      });
    }

    // Always synchronize Official Test questions into Question Bank so Question Bank stays 100% in sync with all tests
    let qbResult = null;
    try {
      qbResult = await ingestQuestions({
        title: title || sanitized.title,
        examCategory: effectiveExamCategory,
        gatePaper: effectiveGatePaper === 'ENG_MATH' ? null : effectiveGatePaper,
        subject:
          effectiveGatePaper === 'ENG_MATH'
            ? 'Engineering Mathematics'
            : subject || (sanitized.questions[0]?.subject || undefined),
        defaultSubject: subject || (sanitized.questions[0]?.subject || undefined),
        questions: sanitized.questions,
      });
      const { invalidateQuestionBankCache } = await import('./app.js');
      invalidateQuestionBankCache();
    } catch (ingestErr) {
      console.warn('Non-critical: failed to sync questions to Question Bank during test series upload:', ingestErr);
    }

    const qbSummary = qbResult && qbResult.newInserted > 0
      ? ` and ${qbResult.newInserted} new questions synced to Question Bank.`
      : ' and synced with Question Bank.';

    res.status(201).json({
      success: true,
      message: `Official Test Series published${qbSummary}`,
      test: {
        id: created.id,
        title: created.title,
        totalQuestions: created.totalQuestions,
        totalMarks: created.totalMarks,
        category: created.category,
      },
      qbResult,
    });
  } catch (err: any) {
    console.error('Error uploading official test series:', err);
    res.status(500).json({ error: err?.message || 'Failed to publish official test series.' });
  }
});

// ─── 4. Get Student's "My Personal Test Series" (Authenticated Student / Creator) ───
router.get('/my-personal', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user;
    if (!user || !user.id) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.json({ tests: [] });
      return;
    }

    const { examCategory } = req.query;
    const whereClause: any = {
      creatorId: user.id,
      isOfficial: false,
    };
    if (examCategory && examCategory !== 'ALL') {
      whereClause.examCategory = examCategory;
    }

    const tests = await prisma.publishedTest.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        title: true,
        description: true,
        category: true,
        examCategory: true,
        subject: true,
        totalQuestions: true,
        totalMarks: true,
        durationMinutes: true,
        createdAt: true,
      },
    });

    const sanitizedTests = tests.map((t) => ({
      ...t,
      subject: t.subject || inferSubjectFromTitle(t.title, t.examCategory),
    }));

    res.json({ tests: sanitizedTests });
  } catch (err: any) {
    console.error('Error fetching personal test series:', err);
    res.status(500).json({ error: 'Failed to fetch personal test series.' });
  }
});

// ─── 5. Get Single Personal Test Details for CBT Exam ───
router.get('/my-personal/:id', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user;
    const id = String(req.params.id || '').trim();

    if (!user || !user.id) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.status(404).json({ error: 'Database not connected.' });
      return;
    }

    const test = await prisma.publishedTest.findFirst({
      where: {
        id,
        creatorId: user.id,
      },
    });

    if (!test) {
      res.status(404).json({ error: 'Personal test paper not found.' });
      return;
    }

    let rawQuestions: any[] = [];
    try {
      rawQuestions = JSON.parse(test.questionsJson);
    } catch {
      res.status(500).json({ error: 'Test paper data is corrupted. Please contact an administrator.' });
      return;
    }
    const parsedQuestions = Array.isArray(rawQuestions)
      ? rawQuestions.map((q: any, idx: number) => {
          const sol = (q.solution || q.explanation || q.detailedSolution || q.solutionText || q.rationale || '').toString().trim();
          const qText = (q.question || q.questionText || q.text || q.statement || '').toString().trim();
          const qType = q.type || 'MCQ';
          return {
            ...q,
            id: q.id !== undefined ? q.id : idx + 1,
            contentHash: q.contentHash || computeContentHash(qText || q.question || '', qType, q.options),
            question: qText || q.question,
            solution: sol || q.solution || '',
            explanation: sol || q.explanation || '',
          };
        })
      : rawQuestions;
    res.json({
      test: {
        id: test.id,
        title: test.title,
        description: test.description,
        duration: test.durationMinutes,
        totalQuestions: test.totalQuestions,
        totalMarks: test.totalMarks,
        category: test.category,
        examCategory: test.examCategory,
        gatePaper: test.gatePaper,
        subject: test.subject || inferSubjectFromTitle(test.title, test.examCategory),
        questions: parsedQuestions,
      },
    });
  } catch (err: any) {
    console.error('Error loading personal test:', err);
    res.status(500).json({ error: 'Failed to load personal test paper.' });
  }
});

// ─── 6. Save Test to "My Personal Test Series" (Pro Pass or Teacher/Admin) ───
router.post('/save-personal', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user;
    if (!user || !user.id) {
      res.status(401).json({ error: 'Please sign in to save tests to your personal series.' });
      return;
    }

    const { title, description, category = 'PERSONAL', examCategory = 'GATE', gatePaper, subject, testData } = req.body;
    const isTeacherOrAdmin = isStaffUser(user);
    const requestedExamCategory = examCategory === 'JEE_MAINS' || examCategory === 'IIT_JAM' || examCategory === 'OTHER' ? examCategory : 'GATE';
    const enforcedExamCategory =
      !isTeacherOrAdmin && user.role === 'STUDENT' && user.targetExam
        ? user.targetExam === 'OTHER'
          ? 'OTHER'
          : requestedExamCategory === 'OTHER'
          ? 'OTHER'
          : user.targetExam
        : requestedExamCategory;

    // Must have Complete Pro Pass or be Teacher/Admin
    const isProPassHolder = hasExamPassAccess(user, enforcedExamCategory) && !isBoosterOnlyTier(user.subscriptionTier);

    if (!isTeacherOrAdmin && !isProPassHolder) {
      res.status(403).json({
        error: 'Creating personal test series requires the Complete Pro Pass. Please upgrade your pass to unlock this feature.',
      });
      return;
    }
    const enforcedGatePaper =
      enforcedExamCategory === 'GATE'
        ? !isTeacherOrAdmin && user.role === 'STUDENT' && user.gateSubject
          ? user.gateSubject.toUpperCase()
          : typeof gatePaper === 'string' && gatePaper.trim()
          ? gatePaper.trim().toUpperCase()
          : null
        : null;

    const rawData = testData || req.body;
    const sanitized = sanitizeTestData(rawData, title || 'My Custom Test Paper', enforcedExamCategory);

    if (!sanitized.questions || sanitized.questions.length === 0) {
      res.status(400).json({ error: 'Cannot save empty test. Please select at least 1 question.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const created = await prisma.publishedTest.create({
      data: {
        title: title || sanitized.title,
        description: description || sanitized.description,
        category,
        examCategory: enforcedExamCategory,
        gatePaper: enforcedGatePaper,
        subject: subject || (sanitized.questions[0]?.subject || 'Custom Mix'),
        totalQuestions: sanitized.totalQuestions,
        totalMarks: sanitized.totalMarks,
        durationMinutes: sanitized.duration || Math.ceil(sanitized.totalQuestions * 2.5),
        questionsJson: JSON.stringify(sanitized.questions),
        creatorId: user.id,
        creatorRole: user.role || 'STUDENT',
        isOfficial: false,
      },
    });

    res.status(201).json({
      success: true,
      message: 'Test saved to "My Personal Test Series".',
      test: {
        id: created.id,
        title: created.title,
        totalQuestions: created.totalQuestions,
        totalMarks: created.totalMarks,
      },
    });
  } catch (err: any) {
    console.error('Error saving personal test:', err);
    res.status(500).json({ error: err?.message || 'Failed to save personal test.' });
  }
});

// ─── 7. Delete Test Paper (Creator or Admin) ───
router.delete('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user;
    const id = String(req.params.id || '').trim();

    if (!user || !user.id) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const isMasterAdmin = user.role === 'ADMIN' || ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user.email.toLowerCase());

    const test = await prisma.publishedTest.findUnique({
      where: { id },
    });

    if (!test) {
      res.status(404).json({ error: 'Test not found.' });
      return;
    }

    // Only creator or master admin can delete
    if (test.creatorId !== user.id && !isMasterAdmin) {
      res.status(403).json({ error: 'Access denied. You can only delete your own tests.' });
      return;
    }

    await prisma.publishedTest.delete({
      where: { id },
    });
    clearOfficialTestsCache();

    res.json({ success: true, message: 'Test deleted successfully.' });
  } catch (err: any) {
    console.error('Error deleting test:', err);
    res.status(500).json({ error: 'Failed to delete test.' });
  }
});

// ─── 8. Update Test Details and Specifications (Teachers & Admins) ───
router.put('/:id', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user;
    const id = String(req.params.id || '').trim();
    const {
      title,
      description,
      category,
      examCategory,
      gatePaper,
      academicClass,
      subject,
      duration,
      durationMinutes,
      totalMarks,
      isFree,
      requiresAnswerSheet,
      uploadWindowMinutes,
      opensAt,
      questions,
    } = req.body;

    if (!user || !user.id) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const test = await prisma.publishedTest.findUnique({ where: { id } });
    if (!test) {
      res.status(404).json({ error: 'Test not found.' });
      return;
    }

    const isMasterAdmin =
      user.role === 'ADMIN' ||
      user.email.toLowerCase().trim() === (process.env.MASTER_ADMIN_EMAIL || 'harshsaini0912@gmail.com').toLowerCase().trim();
    if (!test.isOfficial || (test.creatorId !== user.id && !isMasterAdmin)) {
      res.status(403).json({ error: 'Access denied. Only the test creator or Master Admin can edit this official test.' });
      return;
    }

    const updateData: any = {};
    if (title !== undefined) {
      const cleanTitle = String(title).trim();
      if (!cleanTitle) {
        res.status(400).json({ error: 'Test title cannot be empty.' });
        return;
      }
      updateData.title = cleanTitle;
    }
    if (description !== undefined) updateData.description = String(description).trim();
    if (category !== undefined) updateData.category = category;
    if (examCategory !== undefined) {
      updateData.examCategory = (examCategory === 'JEE_MAINS' || examCategory === 'IIT_JAM' || examCategory === 'OTHER') ? examCategory : 'GATE';
    }
    if (gatePaper !== undefined) {
      const upper = gatePaper ? String(gatePaper).trim().toUpperCase() : '';
      updateData.gatePaper = upper && upper !== 'ALL' ? upper : null;
    }
    if (academicClass !== undefined) {
      updateData.academicClass = academicClass ? normalizeAcademicClass(academicClass, false) : null;
    }
    if (subject !== undefined) updateData.subject = String(subject).trim() || null;

    const targetDuration = Number(duration ?? durationMinutes);
    if (!isNaN(targetDuration) && targetDuration > 0) {
      updateData.durationMinutes = Math.round(targetDuration);
    }

    if (totalMarks !== undefined && !isNaN(Number(totalMarks)) && Number(totalMarks) > 0) {
      updateData.totalMarks = Number(totalMarks);
    }

    if (updateData.examCategory === 'OTHER' || test.examCategory === 'OTHER') {
      updateData.isFree = true;
    } else if (isFree !== undefined) {
      updateData.isFree = Boolean(isFree);
    }

    if (requiresAnswerSheet !== undefined) {
      updateData.requiresAnswerSheet = Boolean(requiresAnswerSheet);
    }
    if (uploadWindowMinutes !== undefined) {
      const w = Number(uploadWindowMinutes);
      if (!isNaN(w) && w >= 1) {
        updateData.uploadWindowMinutes = Math.min(120, Math.round(w));
      }
    }
    if (opensAt !== undefined) {
      if (opensAt === null || String(opensAt).trim() === '') {
        updateData.opensAt = null;
      } else {
        const parsedOpensAt = parseOptionalDate(opensAt);
        if (!parsedOpensAt) {
          res.status(400).json({ error: 'Invalid opensAt timestamp format.' });
          return;
        }
        updateData.opensAt = parsedOpensAt;
      }
    }

    if (Array.isArray(questions)) {
      if (questions.length === 0) {
        res.status(400).json({ error: 'Test must include at least one valid question.' });
        return;
      }
      const targetCategory = updateData.examCategory || test.examCategory;
      const defaultPerQMarks = targetCategory === 'JEE_MAINS' ? 4 : 1;
      const sanitizedUpdate = sanitizeTestData(
        { questions, title: updateData.title || test.title, description: updateData.description || test.description },
        updateData.title || test.title,
        targetCategory
      );
      updateData.questionsJson = JSON.stringify(sanitizedUpdate.questions);
      updateData.totalQuestions = sanitizedUpdate.questions.length;
      if (totalMarks === undefined) {
        updateData.totalMarks = sanitizedUpdate.questions.reduce((sum: number, q: any) => sum + (Number(q.marks) || defaultPerQMarks), 0);
      }
    }

    const updated = await prisma.publishedTest.update({
      where: { id },
      data: updateData,
    });
    clearOfficialTestsCache();

    if (updated.isOfficial && (Array.isArray(questions) || examCategory !== undefined || subject !== undefined || gatePaper !== undefined)) {
      try {
        const parsedQs = JSON.parse(updated.questionsJson || '[]');
        if (Array.isArray(parsedQs) && parsedQs.length > 0) {
          await ingestQuestions({
            title: updated.title,
            examCategory: updated.examCategory,
            gatePaper: updated.gatePaper === 'ENG_MATH' ? null : updated.gatePaper,
            subject:
              updated.gatePaper === 'ENG_MATH'
                ? 'Engineering Mathematics'
                : updated.subject || parsedQs[0]?.subject || undefined,
            defaultSubject: updated.subject || parsedQs[0]?.subject || undefined,
            questions: parsedQs,
          });
          const { invalidateQuestionBankCache } = await import('./app.js');
          invalidateQuestionBankCache();
        }
      } catch (ingestErr) {
        console.warn('Non-critical: failed to sync updated test questions to Question Bank:', ingestErr);
      }
    }

    if (updated.isOfficial && updated.opensAt) {
      const rawCloseInput = req.body?.scheduleClosesAt ?? req.body?.closesAt;
      const syncCloseArg =
        rawCloseInput !== undefined
          ? rawCloseInput === null || String(rawCloseInput).trim() === ''
            ? null
            : parseOptionalDate(rawCloseInput)
          : undefined;
      await syncAnnouncementForScheduledTest({
        ...updated,
        ...(syncCloseArg !== undefined ? { closesAt: syncCloseArg } : {}),
      }).catch((syncErr) => {
        console.warn('Non-critical: failed to auto-sync updated test schedule announcement:', syncErr);
      });
    }

    res.json({ success: true, message: 'Test series updated successfully.', test: updated });
  } catch (err: any) {
    console.error('Error updating test:', err);
    res.status(500).json({ error: err.message || 'Failed to update test series.' });
  }
});

// ─── 9. Toggle Free / Pro Pass Access for a Test Series (Admin & Teachers) ───
router.patch('/:id/access', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user;
    const id = String(req.params.id || '').trim();
    const { isFree } = req.body;

    if (!user || !user.id) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const test = await prisma.publishedTest.findUnique({ where: { id } });
    if (!test) {
      res.status(404).json({ error: 'Test not found.' });
      return;
    }
    const isMasterAdmin = user.role === 'ADMIN' || ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user.email.toLowerCase());
    if (!test.isOfficial || (test.creatorId !== user.id && !isMasterAdmin)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const newIsFree = test.examCategory === 'OTHER' ? true : Boolean(isFree);
    const updated = await prisma.publishedTest.update({
      where: { id },
      data: { isFree: newIsFree },
    });
    clearOfficialTestsCache();

    res.json({
      success: true,
      message: updated.isFree
        ? 'Test series is now FREE for all students.'
        : 'Test series is now LOCKED for Pro / Paid subscribers.',
      test: {
        id: updated.id,
        title: updated.title,
        isFree: updated.isFree,
      },
    });
  } catch (err: any) {
    console.error('Error updating test access level:', err);
    res.status(500).json({ error: err.message || 'Failed to update test access level.' });
  }
});

const MAX_REVISION_NOTE_BYTES = Math.floor(3.2 * 1024 * 1024); // 3.2 MB (fits safely inside Vercel 4.5 MB JSON limit)

function sanitizePdfFileName(raw?: string | null): string {
  const cleaned = String(raw || 'revision-notes.pdf')
    .replace(/[^a-zA-Z0-9._\-\s()]/g, '_')
    .trim();
  const base = cleaned || 'revision-notes.pdf';
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
}

// GET /api/test-series/:id/revision-notes — Stream PDF inline for viewing & download
router.get('/:id/revision-notes', async (req: Request, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const id = String(req.params.id);
    const token =
      req.cookies?.token ||
      (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
    const user = applyAdminStudentPreview(
      await resolveLiveAuthUser(token ? verifyUserToken(token) : null),
      req
    );
    const isTeacherOrAdmin = isStaffUser(user);

    const test = await prisma.publishedTest.findUnique({
      where: { id },
      select: {
        id: true,
        isOfficial: true,
        isFree: true,
        examCategory: true,
        gatePaper: true,
        academicClass: true,
        category: true,
        opensAt: true,
        revisionNote: true,
      },
    });

    if (!test || !test.revisionNote) {
      res.status(404).json({ error: 'Revision notes PDF not found for this test.' });
      return;
    }

    if (!isTeacherOrAdmin && test.opensAt && Date.now() < test.opensAt.getTime()) {
      res.status(403).json({ error: 'Revision notes are locked until this scheduled test opens.' });
      return;
    }

    if (!isTeacherOrAdmin && user && user.role === 'STUDENT') {
      if (test.examCategory === 'OTHER') {
        if (!user.academicClass || (test.academicClass && test.academicClass !== 'ALL' && test.academicClass !== user.academicClass)) {
          res.status(403).json({ error: 'Access restricted for this class test.' });
          return;
        }
      } else {
        if (!user.targetExam || user.targetExam === 'OTHER' || user.targetExam === 'SKILLS' || test.examCategory !== user.targetExam) {
          res.status(403).json({ error: 'Access restricted. Enrolled exam track does not match this test.' });
          return;
        }
        if (user.targetExam === 'GATE' && test.examCategory === 'GATE') {
          const studentPaper = user.gateSubject?.toUpperCase() || '';
          const allowedForBranch =
            Boolean(studentPaper) &&
            (!test.gatePaper || test.gatePaper === studentPaper || test.gatePaper === 'ALL' || test.gatePaper === 'ENG_MATH');
          if (!allowedForBranch) {
            res.status(403).json({ error: 'Access restricted. Paper belongs to another GATE branch.' });
            return;
          }
        }
      }
    }

    if (!isTeacherOrAdmin) {
      const isRankPush = test.category === 'RANK_PUSH';
      const isOther = test.examCategory === 'OTHER';
      const allowed = isRankPush
        ? hasRankPushAccess(user)
        : isOther || Boolean(test.isFree) || hasExamPassAccess(user, test.examCategory);
      if (!allowed) {
        res.status(403).json({ error: 'Pro Pass required to view these revision notes.' });
        return;
      }
      if (!test.isFree && !isOther && test.category === 'FULL_MOCK' && isBoosterOnlyTier(user?.subscriptionTier)) {
        res.status(403).json({ error: 'Full Mock revision notes require Complete Pro Pass.' });
        return;
      }
    }

    const safeName = sanitizePdfFileName(test.revisionNote.fileName);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(Buffer.from(test.revisionNote.pdfData));
  } catch (err: any) {
    console.error('Error fetching revision notes PDF:', err);
    res.status(500).json({ error: err.message || 'Failed to fetch revision notes PDF.' });
  }
});

// POST /api/test-series/:id/revision-notes — Upload or replace revision notes PDF (Teacher/Admin)
router.post('/:id/revision-notes', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const id = String(req.params.id);
    const user = req.user!;
    const { fileName, pdfBase64 } = (req.body || {}) as { fileName?: string; pdfBase64?: string };

    if (!pdfBase64 || typeof pdfBase64 !== 'string') {
      res.status(400).json({ error: 'PDF file payload is required.' });
      return;
    }

    const test = await prisma.publishedTest.findUnique({
      where: { id },
      select: { id: true, isOfficial: true },
    });
    if (!test || !test.isOfficial) {
      res.status(404).json({ error: 'Official test series not found.' });
      return;
    }

    const base64Clean = pdfBase64.replace(/^data:application\/pdf;base64,/i, '').trim();
    const buf = Buffer.from(base64Clean, 'base64');

    if (buf.length === 0) {
      res.status(400).json({ error: 'Uploaded PDF file is empty.' });
      return;
    }
    if (buf.length > MAX_REVISION_NOTE_BYTES) {
      res.status(413).json({ error: 'PDF file is too large. Maximum allowed size is 3.2 MB.' });
      return;
    }
    if (buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
      res.status(400).json({ error: 'Invalid file format. Please upload a valid PDF (.pdf) file.' });
      return;
    }

    const safeName = sanitizePdfFileName(fileName);

    const saved = await prisma.testRevisionNote.upsert({
      where: { publishedTestId: id },
      create: {
        publishedTestId: id,
        fileName: safeName,
        mimeType: 'application/pdf',
        sizeBytes: buf.length,
        pdfData: buf,
        uploadedById: user.id,
      },
      update: {
        fileName: safeName,
        mimeType: 'application/pdf',
        sizeBytes: buf.length,
        pdfData: buf,
        uploadedById: user.id,
      },
      select: {
        id: true,
        fileName: true,
        sizeBytes: true,
      },
    });

    clearOfficialTestsCache();

    res.json({
      success: true,
      hasRevisionNotes: true,
      revisionNotesFileName: saved.fileName,
      revisionNotesSizeBytes: saved.sizeBytes,
    });
  } catch (err: any) {
    console.error('Error uploading revision notes PDF:', err);
    res.status(500).json({ error: err.message || 'Failed to upload revision notes PDF.' });
  }
});

// DELETE /api/test-series/:id/revision-notes — Remove revision notes PDF (Teacher/Admin)
router.delete('/:id/revision-notes', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const id = String(req.params.id);
    await prisma.testRevisionNote.deleteMany({
      where: { publishedTestId: id },
    });

    clearOfficialTestsCache();

    res.json({
      success: true,
      hasRevisionNotes: false,
      revisionNotesFileName: null,
      revisionNotesSizeBytes: null,
    });
  } catch (err: any) {
    console.error('Error deleting revision notes PDF:', err);
    res.status(500).json({ error: err.message || 'Failed to delete revision notes PDF.' });
  }
});

export default router;
