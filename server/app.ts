import express, { Request, Response } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { prisma, isDbConfigured } from './db.js';
import { ingestQuestions, IngestTestInput } from './ingest.js';
import { computeContentHash } from './contentHash.js';
import authRouter, { verifyUserToken, resolveLiveAuthUser, requireAuth, requireAdmin, requireTeacherOrAdmin } from './auth.js';
import reportCardsRouter from './reportCards.js';
import mistakesRouter from './mistakes.js';
import bookmarksRouter from './bookmarks.js';
import analyticsRouter from './analytics.js';
import paymentsRouter from './payments.js';
import razorpayRouter from './razorpay.js';
import testSeriesRouter from './testSeries.js';
import diagramsRouter from './diagrams.js';
import answerSheetsRouter from './answerSheets.js';
import coursesRouter from './courses.js';
import workspaceRouter from './workspace.js';
import announcementsRouter from './announcements.js';
import path from 'path';

const app = express();

const allowedOriginPatterns = [
  /^https?:\/\/localhost(:\d+)?$/,
  /^https?:\/\/127\.0\.0\.1(:\d+)?$/,
  /^https:\/\/abhiyantra-test-series(-[a-zA-Z0-9-]+)?\.vercel\.app$/,
  /^https:\/\/([a-zA-Z0-9-]+\.)?abhiyantra\.in$/,
];
for (const envUrl of [process.env.FRONTEND_URL, process.env.APP_URL]) {
  if (envUrl && envUrl.trim()) {
    const escaped = envUrl.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    allowedOriginPatterns.push(new RegExp(`^${escaped}$`));
  }
}

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOriginPatterns.some((re) => re.test(origin))) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true, // Support httpOnly cookie sessions
    exposedHeaders: ['x-auth-token'],
  })
);
app.use(cookieParser());
app.use(
  express.json({
    limit: '10mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf.toString('utf8');
    },
  })
);

// ─── Mount Auth, Report Cards, Mistakes, Bookmarks, Analytics, Payments ───
app.use('/api/auth', authRouter);
app.use('/auth', authRouter);
app.use('/api/report-cards', reportCardsRouter);
app.use('/report-cards', reportCardsRouter);
app.use('/api/mistakes', mistakesRouter);
app.use('/mistakes', mistakesRouter);
app.use('/api/bookmarks', bookmarksRouter);
app.use('/bookmarks', bookmarksRouter);
app.use('/api/analytics', analyticsRouter);
app.use('/analytics', analyticsRouter);
app.use('/api/payment', paymentsRouter);
app.use('/payment', paymentsRouter);

// ─── Razorpay Standard Checkout Routes (POST /api/create-order & /api/verify-payment) ───
app.use('/api', razorpayRouter);
app.use('/', razorpayRouter);

// ─── Test Series Routes (Official Teacher Series & Personal Series) ───
app.use('/api/test-series', testSeriesRouter);
app.use('/test-series', testSeriesRouter);

// ─── Written Answer Sheet Upload & Faculty Evaluation Routes ───
app.use('/api/answer-sheets', answerSheetsRouter);
app.use('/answer-sheets', answerSheetsRouter);

// ─── Skill Courses, Lectures & Per-Student Python Workspace Routes ───
app.use('/api/courses', coursesRouter);
app.use('/courses', coursesRouter);
app.use('/api/workspace', workspaceRouter);
app.use('/workspace', workspaceRouter);

// ─── Academic Announcements & Test Schedule Routes ───
app.use('/api/announcements', announcementsRouter);
app.use('/announcements', announcementsRouter);

// ─── Diagram Upload & Management Routes ───
app.use('/api/diagrams', diagramsRouter);
app.use('/diagrams', diagramsRouter);
app.use('/api/upload/diagram', diagramsRouter);
const diagramStaticOpts = {
  setHeaders: (res: Response) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
  },
};
app.use('/public/diagrams', express.static(path.join(process.cwd(), 'public', 'diagrams'), diagramStaticOpts));
app.use('/diagrams', express.static(path.join(process.cwd(), 'public', 'diagrams'), diagramStaticOpts));

// ─── 1. Health Check ───
const handleHealth = (_req: Request, res: Response) => {
  res.json({ status: 'ok', brand: 'abhiyantra', time: new Date().toISOString() });
};
app.get('/api/health', handleHealth);
app.get('/health', handleHealth);

// ─── 2. Ingest Questions ───
const handleIngest = async (req: Request, res: Response) => {
  try {
    let body = req.body;
    let data: IngestTestInput;

    if (Array.isArray(body)) {
      data = { questions: body };
    } else if (body && Array.isArray(body.questions)) {
      data = body as IngestTestInput;
    } else if (body && Array.isArray(body.test?.questions)) {
      data = { ...body.test, questions: body.test.questions };
    } else if (body && Array.isArray(body.data?.questions)) {
      data = { ...body.data, questions: body.data.questions };
    } else {
      res.status(400).json({ error: 'Body must include a "questions" array with at least one question.' });
      return;
    }

    if (!data.questions || data.questions.length === 0) {
      res.status(400).json({ error: 'Body must include a "questions" array with at least one question.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.status(200).json({
        success: true,
        stats: {
          totalProcessed: data.questions.length,
          newInserted: data.questions.length,
          duplicatesSkipped: 0,
          insertedIds: [],
        },
        message: 'Saved to client storage.',
      });
      return;
    }

    const result = await ingestQuestions(data);
    invalidateQuestionBankCache();
    invalidateQuestionBankCache();
    res.json({
      success: true,
      stats: result,
      message: `Processed ${result.totalProcessed} questions: ${result.newInserted} new inserted, ${result.duplicatesSkipped} duplicates skipped.`,
    });
  } catch (error) {
    console.error('Ingest error:', error);
    res.status(500).json({
      success: false,
      stats: { totalProcessed: 0, newInserted: 0, duplicatesSkipped: 0, insertedIds: [] },
      message: error instanceof Error ? `Ingest failed: ${error.message}` : 'Ingest failed.',
    });
  }
};
app.post('/api/ingest', requireTeacherOrAdmin, handleIngest);
app.post('/ingest', requireTeacherOrAdmin, handleIngest);

// ─── High-Performance In-Memory Cache (Sub-Millisecond Question Bank Loading) ───
interface CacheItem<T> {
  data: T;
  timestamp: number;
}
let cachedStats: CacheItem<unknown> | null = null;
let cachedHierarchy: CacheItem<any[]> | null = null;
const CACHE_TTL_MS = 60 * 1000; // 60 seconds TTL

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function invalidateQuestionBankCache() {
  cachedStats = null;
  cachedHierarchy = null;
}

// ─── 3. Overview Statistics ───
const handleStats = async (_req: Request, res: Response) => {
  if (!isDbConfigured || !prisma) {
    res.status(200).json({
      fallback: true,
      totalQuestions: 0,
      totalSubjects: 0,
      totalTopics: 0,
      byType: { MCQ: 0, MSQ: 0, NAT: 0, DESCRIPTIVE: 0 },
      byMarks: { '1-Mark': 0, '2-Mark': 0 },
      archivedCount: 0,
    });
    return;
  }

  // Instant In-Memory Cache Hit (< 2ms response time)
  if (cachedStats && Date.now() - cachedStats.timestamp < CACHE_TTL_MS) {
    res.setHeader('Cache-Control', 'no-cache');
    res.json(cachedStats.data);
    return;
  }

  try {
    const [
      totalQuestions,
      totalSubjects,
      totalTopics,
      typeCounts,
      markCounts,
      archivedCount,
    ] = await Promise.all([
      prisma.question.count({ where: { isArchived: false } }),
      prisma.subject.count(),
      prisma.topic.count(),
      prisma.question.groupBy({
        by: ['type'],
        where: { isArchived: false },
        _count: { _all: true },
      }),
      prisma.question.groupBy({
        by: ['marks'],
        where: { isArchived: false },
        _count: { _all: true },
      }),
      prisma.question.count({ where: { isArchived: true } }),
    ]);

    const byType: Record<string, number> = { MCQ: 0, MSQ: 0, NAT: 0, DESCRIPTIVE: 0 };
    for (const item of typeCounts) {
      if (item.type in byType) {
        byType[item.type] = item._count._all;
      }
    }

    const byMarks: Record<string, number> = { '1-Mark': 0, '2-Mark': 0 };
    for (const item of markCounts) {
      if (item.marks === 1) byMarks['1-Mark'] = item._count._all;
      else if (item.marks === 2) byMarks['2-Mark'] = item._count._all;
    }

    const result = {
      totalQuestions,
      totalSubjects,
      totalTopics,
      byType,
      byMarks,
      archivedCount,
    };

    cachedStats = { data: result, timestamp: Date.now() };
    res.setHeader('Cache-Control', 'no-cache');
    res.json(result);
  } catch (error) {
    console.warn('Stats fallback:', error);
    res.status(200).json({
      fallback: true,
      totalQuestions: 0,
      totalSubjects: 0,
      totalTopics: 0,
      byType: { MCQ: 0, MSQ: 0, NAT: 0, DESCRIPTIVE: 0 },
      byMarks: { '1-Mark': 0, '2-Mark': 0 },
      archivedCount: 0,
    });
  }
};
app.get('/api/stats', handleStats);
app.get('/stats', handleStats);

// ─── 4. Two-Level Hierarchy (Subject -> Topic with counts) ───
const handleHierarchy = async (req: Request, res: Response) => {
  if (!isDbConfigured || !prisma) {
    res.status(200).json([]);
    return;
  }

  const { examCategory, gatePaper } = req.query;

  let allSubjects = cachedHierarchy && Date.now() - cachedHierarchy.timestamp < CACHE_TTL_MS
    ? cachedHierarchy.data
    : null;

  if (!allSubjects) {
    try {
      allSubjects = await prisma.subject.findMany({
        orderBy: { name: 'asc' },
        include: {
          topics: {
            orderBy: { name: 'asc' },
            include: {
              _count: {
                select: { questions: { where: { isArchived: false } } },
              },
            },
          },
          _count: {
            select: { questions: { where: { isArchived: false } } },
          },
        },
      });

      cachedHierarchy = { data: allSubjects, timestamp: Date.now() };
    } catch (error) {
      console.warn('Hierarchy fallback:', error);
      res.status(200).json([]);
      return;
    }
  }

  let result = allSubjects;
  if (examCategory && typeof examCategory === 'string' && ['GATE', 'JEE_MAINS', 'OTHER'].includes(examCategory.toUpperCase())) {
    const target = examCategory.toUpperCase();
    result = result.filter((s: any) => s.examCategory === target);
  }

  if (gatePaper && typeof gatePaper === 'string' && gatePaper !== 'ALL') {
    const targetPaper = gatePaper.toUpperCase();
    const mathNames = ['engineering mathematics', 'linear algebra', 'calculus and optimization', 'probability and statistics'];
    result = result.filter(
      (s: any) =>
        s.gatePaper === targetPaper ||
        !s.gatePaper ||
        mathNames.some((m) => (s.name || '').toLowerCase().includes(m))
    );
  }

  res.setHeader('Cache-Control', 'no-cache');
  res.json(result);
};
app.get('/api/hierarchy', handleHierarchy);
app.get('/hierarchy', handleHierarchy);

// ─── 5. Questions List with Filters ───
const handleQuestions = async (req: Request, res: Response) => {
  if (!isDbConfigured || !prisma) {
    res.status(200).json([]);
    return;
  }
  try {
    const token =
      req.cookies?.token ||
      (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
    const liveUser = await resolveLiveAuthUser(token ? verifyUserToken(token) : null);
    const isStaff = Boolean(
      liveUser &&
        (liveUser.role === 'ADMIN' ||
          liveUser.role === 'TEACHER' ||
          ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(liveUser.email.toLowerCase()))
    );

    const { subjectId, topicId, type, marks, search, includeArchived, examCategory, gatePaper, limit, offset } = req.query;

    const where: Record<string, unknown> = {};

    if (!(isStaff && includeArchived === 'true')) {
      where.isArchived = false;
    }

    const parsedSubjectId = Number(subjectId);
    if (subjectId && Number.isInteger(parsedSubjectId) && parsedSubjectId > 0) {
      where.subjectId = parsedSubjectId;
    }

    const parsedTopicId = Number(topicId);
    if (topicId && Number.isInteger(parsedTopicId) && parsedTopicId > 0) {
      where.topicId = parsedTopicId;
    }

    if (type && typeof type === 'string') {
      where.type = type.toUpperCase();
    }

    const parsedMarks = Number(marks);
    if (marks && Number.isFinite(parsedMarks) && parsedMarks > 0) {
      where.marks = parsedMarks;
    }

    const enforcedTrack =
      liveUser && liveUser.role === 'STUDENT' && !isStaff && liveUser.targetExam
        ? liveUser.targetExam
        : examCategory && typeof examCategory === 'string' && ['GATE', 'JEE_MAINS', 'OTHER'].includes(examCategory.toUpperCase())
        ? examCategory.toUpperCase()
        : null;

    if (enforcedTrack) {
      where.subject = { examCategory: enforcedTrack };
    }

    const enforcedGatePaper =
      liveUser && liveUser.role === 'STUDENT' && !isStaff && enforcedTrack === 'GATE' && liveUser.gateSubject
        ? liveUser.gateSubject.toUpperCase()
        : gatePaper && typeof gatePaper === 'string' && gatePaper !== 'ALL'
        ? gatePaper.toUpperCase()
        : null;

    if (enforcedGatePaper) {
      const targetPaper = enforcedGatePaper;
      where.OR = [
        { gatePaper: targetPaper },
        { gatePaper: null, subject: { gatePaper: targetPaper } },
        { subject: { name: { in: ['Engineering Mathematics', 'Linear Algebra', 'Calculus and Optimization', 'Probability and Statistics'] } } },
        { gatePaper: null, subject: { name: 'General Aptitude' } },
      ];
    }

    if (search && typeof search === 'string' && search.trim()) {
      const searchCondition = [
        { questionText: { contains: search.trim(), mode: 'insensitive' } },
        { solution: { contains: search.trim(), mode: 'insensitive' } },
      ];
      if (where.OR && Array.isArray(where.OR)) {
        where.AND = [
          { OR: where.OR },
          { OR: searchCondition },
        ];
        delete where.OR;
      } else {
        where.OR = searchCondition;
      }
    }

    const take = limit && !isNaN(Number(limit)) ? Math.min(500, Math.max(1, Number(limit))) : undefined;
    const skip = offset && !isNaN(Number(offset)) ? Math.max(0, Number(offset)) : undefined;

    const questions = await prisma.question.findMany({
      where,
      ...(take !== undefined ? { take } : {}),
      ...(skip !== undefined ? { skip } : {}),
      orderBy: [{ subject: { name: 'asc' } }, { topic: { name: 'asc' } }, { id: 'asc' }],
      include: {
        subject: { select: { id: true, name: true, examCategory: true, gatePaper: true } },
        topic: { select: { id: true, name: true } },
      },
    });

    const parsed = questions.map((q) => ({
      ...q,
      options: safeJsonParse<string[] | undefined>(q.optionsJson, undefined),
      answer: safeJsonParse<unknown>(q.answerJson, 0),
    }));

    res.json(parsed);
  } catch (error) {
    console.warn('Questions fetch fallback:', error);
    res.status(200).json([]);
  }
};
app.get('/api/questions', requireAuth, handleQuestions);
app.get('/questions', requireAuth, handleQuestions);

// ─── 5b. Bloomscroll Infinite Question Feed (Strictly Track & Branch Isolated) ───
const handleQuestionFeed = async (req: Request, res: Response) => {
  if (!isDbConfigured || !prisma) {
    res.status(200).json({ questions: [], totalAvailable: 0 });
    return;
  }
  try {
    const token =
      req.cookies?.token ||
      (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
    const user = await resolveLiveAuthUser(token ? verifyUserToken(token) : null);
    const isTeacherOrAdmin =
      user &&
      (user.role === 'ADMIN' ||
        user.role === 'TEACHER' ||
        ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user.email.toLowerCase()));

    const { examCategory, gatePaper, subjectId, topicId, sectionMode, excludeIds, limit } = req.query;
    const take = limit && !isNaN(Number(limit)) ? Math.min(30, Math.max(1, Number(limit))) : 15;

    const where: Record<string, unknown> = { isArchived: false };

    // STRICT TRACK & BRANCH ISOLATION FOR STUDENTS
    let resolvedExam = typeof examCategory === 'string' ? examCategory.toUpperCase() : 'GATE';
    let resolvedGatePaper: string | null =
      typeof gatePaper === 'string' && gatePaper !== 'ALL' ? gatePaper.toUpperCase() : null;

    if (user && user.role === 'STUDENT' && !isTeacherOrAdmin && user.targetExam) {
      if (user.targetExam === 'JEE_MAINS') {
        resolvedExam = 'JEE_MAINS';
        resolvedGatePaper = null;
      } else if (user.targetExam === 'GATE') {
        resolvedExam = 'GATE';
        if (user.gateSubject) {
          resolvedGatePaper = user.gateSubject.toUpperCase();
        }
      } else {
        resolvedExam = user.targetExam;
      }
    }

    if (resolvedExam === 'JEE_MAINS') {
      where.subject = { examCategory: 'JEE_MAINS' };
    } else if (resolvedExam === 'OTHER') {
      where.subject = { examCategory: 'OTHER' };
    } else if (resolvedExam === 'GATE') {
      const MATH_SUBJECT_NAMES = [
        'Engineering Mathematics',
        'Linear Algebra',
        'Calculus and Optimization',
        'Probability and Statistics',
      ];
      const mode = typeof sectionMode === 'string' ? sectionMode.toUpperCase() : 'ALL';
      if (mode === 'MATH') {
        where.subject = { examCategory: 'GATE', name: { in: MATH_SUBJECT_NAMES } };
      } else {
        where.subject =
          mode === 'CORE'
            ? { examCategory: 'GATE', name: { notIn: MATH_SUBJECT_NAMES } }
            : { examCategory: 'GATE' };
        if (resolvedGatePaper) {
          where.OR =
            mode === 'CORE'
              ? [
                  { gatePaper: resolvedGatePaper },
                  { gatePaper: null, subject: { examCategory: 'GATE', gatePaper: resolvedGatePaper } },
                  { gatePaper: null, subject: { examCategory: 'GATE', name: 'General Aptitude' } },
                ]
              : [
                  { gatePaper: resolvedGatePaper },
                  { gatePaper: null, subject: { examCategory: 'GATE', gatePaper: resolvedGatePaper } },
                  { subject: { examCategory: 'GATE', name: { in: MATH_SUBJECT_NAMES } } },
                  { gatePaper: null, subject: { examCategory: 'GATE', name: 'General Aptitude' } },
                ];
        }
      }
    }

    if (subjectId && !isNaN(Number(subjectId))) {
      where.subjectId = Number(subjectId);
    }

    if (topicId && !isNaN(Number(topicId))) {
      where.topicId = Number(topicId);
    }

    const excluded =
      typeof excludeIds === 'string' && excludeIds.trim()
        ? excludeIds
            .split(',')
            .map((x) => Number(x.trim()))
            .filter((n) => !isNaN(n) && n > 0)
        : [];

    if (excluded.length > 0) {
      where.id = { notIn: excluded };
    }

    const matchingIds = await prisma.question.findMany({
      where,
      select: { id: true },
    });

    const totalAvailable = matchingIds.length;
    if (totalAvailable === 0) {
      res.json({
        questions: [],
        totalAvailable: 0,
        examCategory: resolvedExam,
        gatePaper: resolvedGatePaper,
      });
      return;
    }

    // Fisher-Yates shuffle for fresh Reels-style discovery
    const ids = matchingIds.map((m) => m.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    const pickedIds = ids.slice(0, take);

    const rows = await prisma.question.findMany({
      where: { id: { in: pickedIds } },
      include: {
        subject: { select: { id: true, name: true, examCategory: true, gatePaper: true } },
        topic: { select: { id: true, name: true } },
      },
    });

    // Preserve shuffled order
    const byId = new Map(rows.map((r) => [r.id, r]));
    const ordered = pickedIds
      .map((id) => byId.get(id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map((q) => ({
        ...q,
        options: q.optionsJson ? JSON.parse(q.optionsJson) : undefined,
        answer: JSON.parse(q.answerJson),
      }));

    res.json({
      questions: ordered,
      totalAvailable,
      examCategory: resolvedExam,
      gatePaper: resolvedGatePaper,
    });
  } catch (error) {
    console.warn('Bloomscroll feed error:', error);
    res.status(200).json({ questions: [], totalAvailable: 0 });
  }
};
app.get('/api/questions/feed', requireAuth, handleQuestionFeed);
app.get('/questions/feed', requireAuth, handleQuestionFeed);

// ─── 6. Single Question by ID ───
const handleQuestionById = async (req: Request, res: Response) => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const token =
      req.cookies?.token ||
      (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
    const liveUser = await resolveLiveAuthUser(token ? verifyUserToken(token) : null);
    const isStaff = Boolean(
      liveUser &&
        (liveUser.role === 'ADMIN' ||
          liveUser.role === 'TEACHER' ||
          liveUser.email.toLowerCase().trim() === (process.env.MASTER_ADMIN_EMAIL || 'harshsaini0912@gmail.com').toLowerCase().trim())
    );

    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid question ID.' });
      return;
    }
    const question = await prisma.question.findUnique({
      where: { id },
      include: {
        subject: { select: { id: true, name: true, examCategory: true, gatePaper: true } },
        topic: { select: { id: true, name: true } },
      },
    });

    if (!question || (!isStaff && question.isArchived)) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }

    if (!isStaff && liveUser) {
      if (liveUser.targetExam && question.subject.examCategory !== liveUser.targetExam && question.subject.examCategory !== 'OTHER') {
        res.status(403).json({ error: 'Access restricted to your enrolled exam track.' });
        return;
      }
      if (question.subject.examCategory !== 'OTHER' && !liveUser.isSubscribed) {
        res.status(403).json({ error: 'Subscription required to access individual Question Bank items.' });
        return;
      }
    }

    res.json({
      ...question,
      options: safeJsonParse<string[] | undefined>(question.optionsJson, undefined),
      answer: safeJsonParse<unknown>(question.answerJson, 0),
    });
  } catch (error) {
    console.error('Question get error:', error);
    res.status(500).json({ error: 'Failed to retrieve question.' });
  }
};
app.get('/api/questions/:id', requireAuth, handleQuestionById);
app.get('/questions/:id', requireAuth, handleQuestionById);

// ─── 7. Manual Question Creation ───
const handleCreateQuestion = async (req: Request, res: Response) => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const { subject, topic, type, marks, question, options, answer, solution, imageUrl, solutionImageUrl, examCategory, gatePaper } = req.body || {};

    if (
      typeof subject !== 'string' || !subject.trim() ||
      typeof topic !== 'string' || !topic.trim() ||
      typeof type !== 'string' || !type.trim() ||
      typeof question !== 'string' || !question.trim() ||
      typeof solution !== 'string' || !solution.trim() ||
      answer === undefined
    ) {
      res.status(400).json({ error: 'Missing or invalid required question fields.' });
      return;
    }
    const parsedMarks = Number(marks);
    if (!Number.isInteger(parsedMarks) || parsedMarks < 1 || parsedMarks > 20) {
      res.status(400).json({ error: 'Marks must be an integer between 1 and 20.' });
      return;
    }
    const safeUrlOrNull = (val: unknown): string | null => {
      if (typeof val !== 'string' || !val.trim()) return null;
      const trimmed = val.trim();
      if (trimmed.startsWith('/diagrams/') || trimmed.startsWith('data:image/')) return trimmed;
      try {
        const u = new URL(trimmed);
        return u.protocol === 'https:' || u.protocol === 'http:' ? trimmed : null;
      } catch {
        return null;
      }
    };

    const cleanExamCat = ['GATE', 'JEE_MAINS', 'OTHER'].includes(String(examCategory || '').toUpperCase())
      ? String(examCategory).toUpperCase()
      : 'GATE';
    const cleanGatePaper = cleanExamCat === 'GATE' && gatePaper && gatePaper !== 'ALL' ? String(gatePaper).toUpperCase() : null;

    const subjectRecord = await prisma.subject.upsert({
      where: { name: subject.trim() },
      create: { name: subject.trim(), examCategory: cleanExamCat, gatePaper: cleanGatePaper },
      update: {},
    });

    const topicRecord = await prisma.topic.upsert({
      where: {
        subjectId_name: {
          subjectId: subjectRecord.id,
          name: topic.trim(),
        },
      },
      create: {
        subjectId: subjectRecord.id,
        name: topic.trim(),
      },
      update: {},
    });

    const contentHash = computeContentHash(question, type, options);

    const created = await prisma.question.create({
      data: {
        contentHash,
        subjectId: subjectRecord.id,
        topicId: topicRecord.id,
        type,
        marks: parsedMarks,
        questionText: question.trim(),
        optionsJson: options ? JSON.stringify(options) : null,
        answerJson: JSON.stringify(answer),
        solution: solution.trim(),
        imageUrl: safeUrlOrNull(imageUrl),
        solutionImageUrl: safeUrlOrNull(solutionImageUrl),
        gatePaper: cleanGatePaper,
        sourceTestTitle: 'Manual Entry',
      },
      include: {
        subject: { select: { id: true, name: true } },
        topic: { select: { id: true, name: true } },
      },
    });

    invalidateQuestionBankCache();
    res.status(201).json({
      ...created,
      options: created.optionsJson ? JSON.parse(created.optionsJson) : undefined,
      answer: JSON.parse(created.answerJson),
    });
  } catch (error: unknown) {
    console.error('Question create error:', error);
    if ((error as { code?: string }).code === 'P2002') {
      res.status(409).json({ error: 'A question with this exact content and type already exists.' });
      return;
    }
    res.status(500).json({ error: 'Failed to create question.' });
  }
};
app.post('/api/questions', requireTeacherOrAdmin, handleCreateQuestion);
app.post('/questions', requireTeacherOrAdmin, handleCreateQuestion);

// ─── 8. Soft-Delete (Archive / Unarchive) ───
const handleArchive = async (req: Request, res: Response) => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid question ID.' });
      return;
    }
    const { isArchived } = req.body;

    const updated = await prisma.question.update({
      where: { id },
      data: { isArchived: isArchived !== undefined ? Boolean(isArchived) : true },
    });

    invalidateQuestionBankCache();
    res.json({
      success: true,
      id: updated.id,
      isArchived: updated.isArchived,
      message: updated.isArchived ? 'Question archived (soft-deleted).' : 'Question restored.',
    });
  } catch (error: any) {
    if (error?.code === 'P2025') {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }
    console.error('Archive error:', error);
    res.status(500).json({ error: 'Failed to update archive status.' });
  }
};
app.patch('/api/questions/:id/archive', requireTeacherOrAdmin, handleArchive);
app.patch('/questions/:id/archive', requireTeacherOrAdmin, handleArchive);

// ─── 9. Backup / Export Full Question Bank (.json) — Staff Only ───
const handleExport = async (req: Request, res: Response) => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const { subjectId, topicId } = req.query;
    const where: Record<string, unknown> = { isArchived: false };
    const sId = Number(subjectId);
    if (subjectId && Number.isInteger(sId) && sId > 0) where.subjectId = sId;
    const tId = Number(topicId);
    if (topicId && Number.isInteger(tId) && tId > 0) where.topicId = tId;

    const questions = await prisma.question.findMany({
      where,
      orderBy: [{ subject: { name: 'asc' } }, { topic: { name: 'asc' } }, { id: 'asc' }],
      include: {
        subject: { select: { name: true } },
        topic: { select: { name: true } },
      },
    });

    const exportData = {
      title: 'GATE Question Bank Export',
      description: `Complete export containing ${questions.length} questions, generated on ${new Date().toLocaleDateString()}.`,
      exportedAt: new Date().toISOString(),
      questions: questions.map((q, idx) => ({
        id: idx + 1,
        subject: q.subject.name,
        topic: q.topic.name,
        type: q.type,
        marks: q.marks,
        question: q.questionText,
        options: safeJsonParse<string[] | undefined>(q.optionsJson, undefined),
        answer: safeJsonParse<unknown>(q.answerJson, 0),
        solution: q.solution,
        imageUrl: q.imageUrl,
        solutionImageUrl: q.solutionImageUrl,
      })),
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="gate-question-bank-export-${Date.now()}.json"`);
    res.json(exportData);
  } catch (error) {
    console.error('Export error:', error);
    res.status(500).json({ error: 'Failed to export questions.' });
  }
};
app.get('/api/export', requireTeacherOrAdmin, handleExport);
app.get('/export', requireTeacherOrAdmin, handleExport);

// ─── 10. Custom Test Paper Generation ───
const handleCustomTest = async (req: Request, res: Response) => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const { title, description, questionIds, rules, examCategory } = req.body;
    const token =
      req.cookies?.token ||
      (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
    const liveUser = await resolveLiveAuthUser(token ? verifyUserToken(token) : null);
    const isStaff = Boolean(
      liveUser &&
        (liveUser.role === 'ADMIN' ||
          liveUser.role === 'TEACHER' ||
          ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(liveUser.email.toLowerCase()))
    );
    const effectiveTrack =
      liveUser && liveUser.role === 'STUDENT' && !isStaff && liveUser.targetExam
        ? liveUser.targetExam
        : examCategory && ['GATE', 'JEE_MAINS', 'OTHER'].includes(String(examCategory).toUpperCase())
        ? String(examCategory).toUpperCase()
        : null;
    const studentGatePaper =
      liveUser && liveUser.role === 'STUDENT' && !isStaff && effectiveTrack === 'GATE' && liveUser.gateSubject
        ? liveUser.gateSubject.toUpperCase()
        : null;

    let selectedQuestions: unknown[] = [];

    if (Array.isArray(questionIds) && questionIds.length > 0) {
      const cleanIds = questionIds.map(Number).filter((n) => Number.isInteger(n) && n > 0);
      const qWhere: Record<string, unknown> = { id: { in: cleanIds }, isArchived: false };
      if (effectiveTrack) qWhere.subject = { examCategory: effectiveTrack };
      if (studentGatePaper) {
        qWhere.OR = [
          { gatePaper: studentGatePaper },
          { gatePaper: null, subject: { gatePaper: studentGatePaper } },
          { subject: { name: { in: ['Engineering Mathematics', 'Linear Algebra', 'Calculus and Optimization', 'Probability and Statistics'] } } },
          { gatePaper: null, subject: { name: 'General Aptitude' } },
        ];
      }
      const questions = await prisma.question.findMany({
        where: qWhere,
        include: {
          subject: { select: { name: true, examCategory: true } },
          topic: { select: { name: true } },
        },
      });

      const map = new Map(questions.map((q) => [q.id, q]));
      selectedQuestions = cleanIds
        .map((id) => map.get(id))
        .filter(Boolean) as unknown[];
    } else if (Array.isArray(rules) && rules.length > 0) {
      const cappedRules = rules.slice(0, 20);
      const pickedIds = new Set<number>();
      for (const rule of cappedRules) {
        if (!rule || typeof rule !== 'object') continue;
        const where: Record<string, unknown> = { isArchived: false };
        if (pickedIds.size > 0) where.id = { notIn: Array.from(pickedIds) };
        if (rule.subjectId && Number.isInteger(Number(rule.subjectId))) {
          where.subjectId = Number(rule.subjectId);
        }
        if (effectiveTrack) {
          where.subject = { examCategory: effectiveTrack };
        }
        if (studentGatePaper) {
          where.OR = [
            { gatePaper: studentGatePaper },
            { gatePaper: null, subject: { gatePaper: studentGatePaper } },
            { subject: { name: { in: ['Engineering Mathematics', 'Linear Algebra', 'Calculus and Optimization', 'Probability and Statistics'] } } },
            { gatePaper: null, subject: { name: 'General Aptitude' } },
          ];
        }
        if (rule.topicId && Number.isInteger(Number(rule.topicId))) where.topicId = Number(rule.topicId);
        if (rule.type && typeof rule.type === 'string') where.type = rule.type.toUpperCase();
        if (rule.marks && Number.isInteger(Number(rule.marks))) where.marks = Number(rule.marks);

        const pool = await prisma.question.findMany({
          where,
          include: {
            subject: { select: { name: true, examCategory: true } },
            topic: { select: { name: true } },
          },
        });

        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        const safeCount = Math.max(1, Math.min(100, Number.isFinite(Number(rule.count)) ? Math.floor(Number(rule.count)) : 5));
        const chosen = pool.slice(0, safeCount);
        chosen.forEach((c) => pickedIds.add(c.id));
        selectedQuestions.push(...chosen);
      }
    }

    if (selectedQuestions.length === 0) {
      res.status(400).json({ error: 'No questions matched the selection criteria.' });
      return;
    }

    const testCategory = effectiveTrack || examCategory || (title?.toLowerCase().includes('jee') ? 'JEE_MAINS' : 'GATE');
    const testData = {
      title: title?.trim() || (testCategory === 'JEE_MAINS' ? 'Custom Built JEE Mains Mock Test' : 'Custom Built GATE Mock Test'),
      description: description?.trim() || `Custom paper with ${selectedQuestions.length} questions selected from Question Bank.`,
      examCategory: testCategory,
      questions: (selectedQuestions as Array<{
        id: number;
        contentHash: string;
        subject: { name: string; examCategory?: string };
        topic: { name: string };
        type: string;
        marks: number;
        questionText: string;
        optionsJson: string | null;
        answerJson: string;
        solution: string;
        imageUrl?: string | null;
        solutionImageUrl?: string | null;
      }>).map((q, idx) => ({
        id: idx + 1,
        contentHash: q.contentHash,
        subject: q.subject.name,
        topic: q.topic.name,
        type: q.type as 'MCQ' | 'MSQ' | 'NAT',
        marks: q.marks as 1 | 2,
        question: q.questionText,
        options: safeJsonParse<string[] | undefined>(q.optionsJson, undefined),
        answer: safeJsonParse<unknown>(q.answerJson, 0),
        solution: q.solution,
        imageUrl: q.imageUrl || undefined,
        solutionImageUrl: q.solutionImageUrl || undefined,
      })),
    };

    res.json(testData);
  } catch (error) {
    console.error('Custom test generation error:', error);
    res.status(500).json({ error: 'Failed to generate custom test.' });
  }
};
app.post('/api/custom-test/generate', requireAuth, handleCustomTest);
app.post('/custom-test/generate', requireAuth, handleCustomTest);

// ─── 11. Clear Data (Admin/Reset endpoint: Clears questions and report cards, keeps Users) ───
const handleClearData = async (req: Request, res: Response) => {
  try {
    const { target } = req.body || {}; // 'all' | 'questions' | 'report-cards'

    if (!isDbConfigured || !prisma) {
      res.json({
        success: true,
        message: 'Database not connected. Client local storage can be reset.',
      });
      return;
    }

    if (!target || target === 'all' || target === 'report-cards') {
      await prisma.reportCard.deleteMany({});
      await prisma.mistakeEntry.deleteMany({});
      await prisma.bookmark.deleteMany({});
    }

    if (!target || target === 'all' || target === 'questions') {
      await prisma.question.deleteMany({});
      await prisma.topic.deleteMany({});
      await prisma.subject.deleteMany({});
    }

    invalidateQuestionBankCache();
    res.json({
      success: true,
      message: 'Question bank and report cards cleared successfully. Users preserved.',
    });
  } catch (error) {
    console.error('Clear data error:', error);
    res.status(500).json({ error: 'Failed to clear database data.' });
  }
};
app.post('/api/admin/clear-data', requireAdmin, handleClearData);
app.post('/admin/clear-data', requireAdmin, handleClearData);

// ─── Global Error Handler ───
app.use((err: any, _req: Request, res: Response, _next: any) => {
  console.error('[Global Express Handler Error]:', err);
  if (!res.headersSent) {
    res.status(500).json({ error: err?.message || 'Internal Server Error' });
  }
});

export default app;
