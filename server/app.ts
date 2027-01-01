import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { prisma, isDbConfigured } from './db.js';
import { ingestQuestions, IngestTestInput } from './ingest.js';
import { computeContentHash } from './contentHash.js';
import authRouter, { AuthenticatedRequest, verifyUserToken, resolveLiveAuthUser, applyAdminStudentPreview, requireAuth, requireAdmin, requireTeacherOrAdmin, isStaffUser } from './auth.js';
import { hasExamPassAccess } from './lib/passAccess.js';
import reportCardsRouter from './reportCards.js';
import mistakesRouter from './mistakes.js';
import bookmarksRouter from './bookmarks.js';
import analyticsRouter from './analytics.js';
import paymentsRouter from './payments.js';
import razorpayRouter from './razorpay.js';
import promoCodesRouter from './promoCodes.js';
import testSeriesRouter, { clearOfficialTestsCache } from './testSeries.js';
import diagramsRouter from './diagrams.js';
import answerSheetsRouter from './answerSheets.js';
import coursesRouter from './courses.js';
import workspaceRouter from './workspace.js';
import announcementsRouter from './announcements.js';
import dashboardRouter from './dashboard.js';
import youtubeRouter from './youtube.js';
import pyqReelsRouter from './pyqReels.js';
import path from 'path';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const allowedOriginPatterns = [
  /^https:\/\/abhiyantra-test-series\.vercel\.app$/,
  /^https:\/\/([a-zA-Z0-9-]+\.)?abhiyantra\.in$/,
];
if (process.env.NODE_ENV !== 'production') {
  allowedOriginPatterns.push(/^https?:\/\/localhost(:\d+)?$/, /^https?:\/\/127\.0\.0\.1(:\d+)?$/);
}
for (const envUrl of [process.env.FRONTEND_URL, process.env.APP_URL]) {
  if (envUrl && envUrl.trim()) {
    const escaped = envUrl.trim().replace(/\/+$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    allowedOriginPatterns.push(new RegExp(`^${escaped}$`));
  }
}

app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  next();
});

const rateLimitStore = new Map<string, { count: number; resetAt: number }>();
function createRateLimiter(windowMs: number, maxRequests: number, keyPrefix: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const ip = String(req.ip || req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
    const key = `${keyPrefix}:${ip}`;
    const entry = rateLimitStore.get(key);
    if (!entry || entry.resetAt <= now) {
      if (rateLimitStore.size > 5000) rateLimitStore.clear();
      rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    next();
  };
}
const authRateLimiter = createRateLimiter(60_000, 30, 'auth');
const paymentRateLimiter = createRateLimiter(60_000, 20, 'pay');
const feedRateLimiter = createRateLimiter(60_000, 60, 'feed');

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
app.use('/api/auth/google', authRateLimiter);
app.use('/auth/google', authRateLimiter);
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
app.use('/api/payment', paymentRateLimiter, paymentsRouter);
app.use('/payment', paymentRateLimiter, paymentsRouter);
app.use('/api/promo-codes', paymentRateLimiter, promoCodesRouter);
app.use('/promo-codes', paymentRateLimiter, promoCodesRouter);

// ─── Razorpay Standard Checkout Routes (POST /api/create-order & /api/verify-payment) ───
app.use('/api/create-order', paymentRateLimiter);
app.use('/api/verify-payment', paymentRateLimiter);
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

// ─── Personalized Post-Login Dashboard Route ───
app.use('/api/dashboard', dashboardRouter);
app.use('/dashboard', dashboardRouter);

// ─── Direct YouTube Channel OAuth & Resumable Upload Routes ───
app.use('/api/youtube', youtubeRouter);
app.use('/youtube', youtubeRouter);

// ─── Phase 2: PYQ Reels Vertical Feed & Analytics Routes ───
app.use('/api/pyq-reels', pyqReelsRouter);
app.use('/pyq-reels', pyqReelsRouter);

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

// ─── 1b. Public 60-Second Challenge Question Feed & Daily Leaderboard (Strictly Exam-Tag Isolated & Cached) ───
type ChallengeTuple = [string, string, string[], number, string];
const challengeCache = new Map<string, { data: ChallengeTuple[]; ts: number }>();
const CHALLENGE_CACHE_TTL_MS = 10 * 60 * 1000;

function getIstDayKey(): string {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function deterministicDailySample<T>(items: T[], seedStr: string, maxCount: number): T[] {
  if (items.length <= maxCount) return items;
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rng = () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy.slice(0, maxCount);
}

function formatShortChallengeExplanation(sol?: string | null): string {
  const cleaned = String(sol || '')
    .replace(/\*\*(?:Concept\s*&\s*Formula|Step-by-Step Solution|Step\s*\d+[^:]*):\*\*/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Review the concept in Abhiyantra Question Bank.';
  return cleaned.length > 220 ? `${cleaned.slice(0, 217).trim()}...` : cleaned;
}

function toChallengeTuples(
  rows: Array<{
    questionText: string;
    optionsJson: string | null;
    answerJson: string;
    solution: string | null;
    subject: { name: string };
  }>,
  limit: number = 800
): ChallengeTuple[] {
  const result: ChallengeTuple[] = [];
  for (const row of rows) {
    const qText = (row.questionText || '').trim();
    if (!qText || qText.length > 260 || qText.includes('$$') || qText.includes('\\begin{')) continue;
    let opts: unknown = [];
    try {
      opts = JSON.parse(row.optionsJson || '[]');
    } catch {
      continue;
    }
    if (!Array.isArray(opts) || opts.length !== 4) continue;
    const cleanOpts = opts.map((o) => String(o ?? '').trim());
    if (cleanOpts.some((o) => !o || o.length > 110)) continue;

    let ans: unknown = null;
    try {
      ans = JSON.parse(row.answerJson || 'null');
    } catch {
      continue;
    }
    if (typeof ans !== 'number' || !Number.isInteger(ans) || ans < 0 || ans > 3) continue;

    result.push([
      row.subject.name,
      qText,
      cleanOpts,
      ans,
      formatShortChallengeExplanation(row.solution),
    ]);
    if (result.length >= limit) break;
  }
  return result;
}

app.get('/api/challenge/questions', async (req: Request, res: Response) => {
  const track = String(req.query.track || 'jee').toLowerCase().trim();
  if (!['jee', 'boards', 'gate', 'jam'].includes(track)) {
    res.status(400).json({ error: 'Invalid track. Must be jee, boards, gate, or jam.' });
    return;
  }

  const dayKey = getIstDayKey();
  const cacheKey = `${dayKey}::${track}`;
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600, stale-while-revalidate=600');

  const cached = challengeCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CHALLENGE_CACHE_TTL_MS) {
    res.json({ track, dayKey, source: 'question-bank', questions: cached.data });
    return;
  }

  if (!isDbConfigured || !prisma) {
    res.json({ track, dayKey, source: 'fallback', questions: [] });
    return;
  }

  try {
    const selectFields = {
      questionText: true,
      optionsJson: true,
      answerJson: true,
      solution: true,
      subject: { select: { name: true } },
    } as const;

    let pool: ChallengeTuple[] = [];

    if (track === 'gate') {
      const rows = await prisma.question.findMany({
        where: { isArchived: false, type: 'MCQ', imageUrl: null, subject: { examCategory: 'GATE' } },
        select: selectFields,
        orderBy: { id: 'asc' },
        take: 800,
      });
      pool = toChallengeTuples(rows, 800);
    } else if (track === 'jam') {
      const rows = await prisma.question.findMany({
        where: { isArchived: false, type: 'MCQ', imageUrl: null, subject: { examCategory: 'IIT_JAM' } },
        select: selectFields,
        orderBy: { id: 'asc' },
        take: 500,
      });
      pool = toChallengeTuples(rows, 500);
    } else if (track === 'boards') {
      const rows = await prisma.question.findMany({
        where: {
          isArchived: false,
          type: 'MCQ',
          imageUrl: null,
          subject: { examCategory: 'OTHER', name: { in: ['Physics', 'Chemistry', 'Mathematics', 'Biology'] } },
        },
        select: selectFields,
        orderBy: { id: 'asc' },
        take: 700,
      });
      pool = toChallengeTuples(rows, 700);
    } else {
      // JEE Main: strictly JEE_MAINS tagged questions first, supplemented by Class 12 PCM (Physics/Chemistry/Mathematics) if < 80
      const jeeRows = await prisma.question.findMany({
        where: { isArchived: false, type: 'MCQ', imageUrl: null, subject: { examCategory: 'JEE_MAINS' } },
        select: selectFields,
        orderBy: { id: 'asc' },
        take: 300,
      });
      pool = toChallengeTuples(jeeRows, 300);
      if (pool.length < 80) {
        const pcmRows = await prisma.question.findMany({
          where: {
            isArchived: false,
            type: 'MCQ',
            imageUrl: null,
            subject: { examCategory: 'OTHER', name: { in: ['Physics', 'Chemistry', 'Mathematics'] } },
          },
          select: selectFields,
          orderBy: { id: 'asc' },
          take: 600,
        });
        const existingSet = new Set(pool.map((t) => t[1]));
        const extra = toChallengeTuples(pcmRows, 600).filter((t) => !existingSet.has(t[1]));
        pool = [...pool, ...extra];
      }
    }

    const dailySlice = deterministicDailySample(pool, cacheKey, 80);
    challengeCache.set(cacheKey, { data: dailySlice, ts: Date.now() });
    res.json({ track, dayKey, poolSize: pool.length, source: 'question-bank', questions: dailySlice });
  } catch (err) {
    console.error('Error fetching challenge questions:', err);
    res.json({ track, dayKey, source: 'fallback', questions: [] });
  }
});

app.get('/api/challenge/leaderboard', async (req: Request, res: Response) => {
  const track = String(req.query.track || 'jee').toLowerCase().trim();
  if (!['jee', 'boards', 'gate', 'jam'].includes(track)) {
    res.status(400).json({ error: 'Invalid track.' });
    return;
  }
  const dayKey = getIstDayKey();
  if (!isDbConfigured || !prisma) {
    res.json({ track, dayKey, totalPlayers: 0, leaderboard: [] });
    return;
  }
  try {
    const [top, totalPlayers] = await Promise.all([
      prisma.challengeScore.findMany({
        where: { dayKey, track },
        orderBy: [{ score: 'desc' }, { correct: 'desc' }, { createdAt: 'asc' }],
        take: 5,
        select: { playerName: true, score: true, correct: true, bestStreak: true },
      }),
      prisma.challengeScore.count({ where: { dayKey, track } }),
    ]);
    res.json({ track, dayKey, totalPlayers, leaderboard: top });
  } catch (err) {
    console.error('Error fetching challenge leaderboard:', err);
    res.json({ track, dayKey, totalPlayers: 0, leaderboard: [] });
  }
});

app.post('/api/challenge/score', async (req: Request, res: Response) => {
  const { track: rawTrack, playerName: rawName, score: rawScore, correct: rawCorrect, bestStreak: rawStreak } =
    req.body || {};
  const track = String(rawTrack || '').toLowerCase().trim();
  if (!['jee', 'boards', 'gate', 'jam'].includes(track)) {
    res.status(400).json({ error: 'Invalid track.' });
    return;
  }
  const playerName = String(rawName || '')
    .replace(/[^a-zA-Z0-9_@.\s-]/g, '')
    .trim()
    .slice(0, 20);
  if (playerName.length < 2) {
    res.status(400).json({ error: 'Naam kam se kam 2 letters ka hona chahiye.' });
    return;
  }
  const score = Math.max(0, Math.min(2500, Math.round(Number(rawScore) || 0)));
  const correct = Math.max(0, Math.min(80, Math.round(Number(rawCorrect) || 0)));
  const bestStreak = Math.max(0, Math.min(80, Math.round(Number(rawStreak) || 0)));

  const dayKey = getIstDayKey();
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database unavailable.' });
    return;
  }

  try {
    await prisma.challengeScore.create({
      data: { dayKey, track, playerName, score, correct, bestStreak },
    });
    const [higherCount, totalPlayers, top] = await Promise.all([
      prisma.challengeScore.count({ where: { dayKey, track, score: { gt: score } } }),
      prisma.challengeScore.count({ where: { dayKey, track } }),
      prisma.challengeScore.findMany({
        where: { dayKey, track },
        orderBy: [{ score: 'desc' }, { correct: 'desc' }, { createdAt: 'asc' }],
        take: 5,
        select: { playerName: true, score: true, correct: true, bestStreak: true },
      }),
    ]);
    const rank = higherCount + 1;
    const topPercentile = totalPlayers > 0 ? Math.max(1, Math.round((rank / totalPlayers) * 100)) : 1;
    res.status(201).json({ rank, totalPlayers, topPercentile, leaderboard: top });
  } catch (err) {
    console.error('Error saving challenge score:', err);
    res.status(500).json({ error: 'Failed to save score.' });
  }
});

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
      message: 'Question ingestion failed.',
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
const cachedStatsMap = new Map<string, CacheItem<unknown>>();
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
  cachedStatsMap.clear();
  cachedHierarchy = null;
}

const MATH_SUBJECT_NAMES = [
  'Engineering Mathematics',
  'Linear Algebra',
  'Calculus and Optimization',
  'Probability and Statistics',
];

function buildGateBranchOrCondition(targetPaper: string) {
  const upper = targetPaper.toUpperCase();
  const clauses: any[] = [
    { gatePaper: upper },
    { gatePaper: 'ALL' },
    { gatePaper: 'ENG_MATH' },
    { gatePaper: null, subject: { examCategory: 'GATE', gatePaper: upper } },
    { gatePaper: null, subject: { examCategory: 'GATE', name: 'General Aptitude' } },
    { gatePaper: null, subject: { examCategory: 'GATE', name: 'Engineering Mathematics' } },
  ];
  return clauses;
}

function isQuestionAllowedForGateBranch(
  qGatePaper: string | null | undefined,
  subj: { name?: string | null; gatePaper?: string | null; examCategory?: string | null },
  studentBranch: string
): boolean {
  const upper = studentBranch.toUpperCase();
  const effectivePaper = (qGatePaper || subj.gatePaper || '').toUpperCase();
  if (effectivePaper === upper || effectivePaper === 'ALL' || effectivePaper === 'ENG_MATH') return true;
  if (!qGatePaper && subj.name === 'General Aptitude') return true;
  if (!qGatePaper && subj.name === 'Engineering Mathematics') return true;
  return false;
}

// ─── 3. Overview Statistics ───
const handleStats = async (req: Request, res: Response) => {
  if (!isDbConfigured || !prisma) {
    res.status(200).json({
      fallback: true,
      totalQuestions: 0,
      totalSubjects: 0,
      totalTopics: 0,
      byType: { MCQ: 0, MSQ: 0, NAT: 0, DESCRIPTIVE: 0 },
      byMarks: { '1-Mark': 0, '2-Mark': 0, '4-Mark': 0 },
      archivedCount: 0,
    });
    return;
  }

  const token =
    req.cookies?.token ||
    (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
  const liveUser = applyAdminStudentPreview(
    await resolveLiveAuthUser(token ? verifyUserToken(token) : null),
    req
  );
  const isStaff = isStaffUser(liveUser);
  const isUnscopedRequest = !liveUser || isStaff || !liveUser.targetExam;
  const statsCacheKey = isUnscopedRequest
    ? (isStaff ? 'STAFF' : 'PUBLIC')
    : `${liveUser.targetExam}::${liveUser.targetExam === 'GATE' ? (liveUser.gateSubject || 'ALL').toUpperCase() : 'ALL'}`;

  // Instant In-Memory Cache Hit for both global & student-scoped views
  const cachedEntry = cachedStatsMap.get(statsCacheKey);
  if (cachedEntry && Date.now() - cachedEntry.timestamp < CACHE_TTL_MS) {
    res.setHeader('Cache-Control', 'private, max-age=15, stale-while-revalidate=30');
    res.json(cachedEntry.data);
    return;
  }

  try {
    const qWhere: any = { isArchived: false };
    const subjWhere: any = {};
    const topicWhere: any = {};
    if (liveUser && !isStaff && liveUser.role === 'STUDENT' && liveUser.targetExam) {
      qWhere.subject = { examCategory: liveUser.targetExam };
      subjWhere.examCategory = liveUser.targetExam;
      topicWhere.subject = { examCategory: liveUser.targetExam };
      if (liveUser.targetExam === 'GATE' && liveUser.gateSubject) {
        const branchOr = buildGateBranchOrCondition(liveUser.gateSubject);
        qWhere.OR = branchOr;
        const paper = liveUser.gateSubject.toUpperCase();
        subjWhere.OR = [
          { gatePaper: paper },
          { gatePaper: 'ENG_MATH' },
          { gatePaper: 'ALL' },
          { gatePaper: null, name: 'General Aptitude' },
          ...(paper !== 'DA' ? [{ gatePaper: null, name: 'Engineering Mathematics' }] : []),
          ...(paper === 'DA' ? [{ name: 'Probability and Statistics' }] : []),
        ];
        topicWhere.subject = { examCategory: 'GATE', OR: subjWhere.OR };
      }
    }

    const [
      totalQuestions,
      totalSubjects,
      totalTopics,
      typeCounts,
      markCounts,
      archivedCount,
    ] = await Promise.all([
      prisma.question.count({ where: qWhere }),
      prisma.subject.count({ where: subjWhere }),
      prisma.topic.count({ where: topicWhere }),
      prisma.question.groupBy({
        by: ['type'],
        where: qWhere,
        _count: { _all: true },
      }),
      prisma.question.groupBy({
        by: ['marks'],
        where: qWhere,
        _count: { _all: true },
      }),
      isStaff ? prisma.question.count({ where: { isArchived: true } }) : Promise.resolve(0),
    ]);

    const byType: Record<string, number> = { MCQ: 0, MSQ: 0, NAT: 0, DESCRIPTIVE: 0 };
    for (const item of typeCounts) {
      if (item.type in byType) {
        byType[item.type] = item._count._all;
      }
    }

    const byMarks: Record<string, number> = { '1-Mark': 0, '2-Mark': 0, '4-Mark': 0 };
    for (const item of markCounts) {
      byMarks[`${item.marks}-Mark`] = item._count._all;
    }

    const result = {
      totalQuestions,
      totalSubjects,
      totalTopics,
      byType,
      byMarks,
      archivedCount,
    };

    if (cachedStatsMap.size > 100) cachedStatsMap.clear();
    cachedStatsMap.set(statsCacheKey, { data: result, timestamp: Date.now() });
    res.setHeader('Cache-Control', 'private, max-age=15, stale-while-revalidate=30');
    res.json(result);
  } catch (error) {
    console.warn('Stats fallback:', error);
    res.status(200).json({
      fallback: true,
      totalQuestions: 0,
      totalSubjects: 0,
      totalTopics: 0,
      byType: { MCQ: 0, MSQ: 0, NAT: 0, DESCRIPTIVE: 0 },
      byMarks: { '1-Mark': 0, '2-Mark': 0, '4-Mark': 0 },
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

  const token =
    req.cookies?.token ||
    (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
  const liveUser = applyAdminStudentPreview(
    await resolveLiveAuthUser(token ? verifyUserToken(token) : null),
    req
  );
  const isStaff = isStaffUser(liveUser);

  if (liveUser && liveUser.role === 'STUDENT' && !isStaff && !liveUser.targetExam) {
    res.setHeader('Cache-Control', 'no-cache');
    res.json([]);
    return;
  }

  let result = allSubjects;
  const effectiveCategory =
    liveUser && liveUser.role === 'STUDENT' && !isStaff && liveUser.targetExam
      ? liveUser.targetExam
      : examCategory && typeof examCategory === 'string' && ['GATE', 'JEE_MAINS', 'IIT_JAM', 'OTHER'].includes(examCategory.toUpperCase())
      ? examCategory.toUpperCase()
      : null;

  if (effectiveCategory) {
    result = result.filter((s: any) => s.examCategory === effectiveCategory);
  }

  const effectivePaper =
    liveUser && liveUser.role === 'STUDENT' && !isStaff && liveUser.targetExam === 'GATE'
      ? (liveUser.gateSubject || '').toUpperCase()
      : gatePaper && typeof gatePaper === 'string' && gatePaper !== 'ALL'
      ? gatePaper.toUpperCase()
      : null;

  if (liveUser && liveUser.role === 'STUDENT' && !isStaff && liveUser.targetExam === 'GATE' && !effectivePaper) {
    res.setHeader('Cache-Control', 'no-cache');
    res.json([]);
    return;
  }

  if (effectivePaper) {
    result = result.filter((s: any) => {
      const subjPaper = (s.gatePaper || '').toUpperCase();
      const subjName = (s.name || '').trim();
      if (subjPaper === effectivePaper || subjPaper === 'ENG_MATH' || subjPaper === 'ALL') return true;
      if (!s.gatePaper && subjName === 'General Aptitude') return true;
      if (effectivePaper !== 'DA' && !s.gatePaper && subjName === 'Engineering Mathematics') return true;
      if (effectivePaper === 'DA' && subjName === 'Probability and Statistics') return true;
      return false;
    });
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
    const liveUser = applyAdminStudentPreview(
    await resolveLiveAuthUser(token ? verifyUserToken(token) : null),
    req
  );
    const isStaff = isStaffUser(liveUser);

    if (!isStaff) {
      if (!liveUser?.targetExam) {
        res.status(403).json({ error: 'Please complete your exam track onboarding before browsing the Question Bank.' });
        return;
      }
      if (liveUser.targetExam !== 'OTHER' && !hasExamPassAccess(liveUser, liveUser.targetExam)) {
        res.status(403).json({ error: 'Subscription required to browse the Question Bank.', requiresSubscription: true });
        return;
      }
      if (liveUser.targetExam === 'GATE' && !liveUser.gateSubject) {
        res.status(403).json({ error: 'Please select your enrolled GATE branch before browsing the Question Bank.' });
        return;
      }
    }

    const { subjectId, topicId, type, marks, difficulty, search, includeArchived, examCategory, gatePaper, limit, offset } = req.query;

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

    if (difficulty && typeof difficulty === 'string') {
      const upperDiff = difficulty.toUpperCase();
      if (upperDiff === 'EASY' || upperDiff === 'MEDIUM' || upperDiff === 'HARD') {
        where.difficulty = upperDiff;
      }
    }

    const enforcedTrack =
      liveUser && liveUser.role === 'STUDENT' && !isStaff && liveUser.targetExam
        ? liveUser.targetExam
        : examCategory && typeof examCategory === 'string' && ['GATE', 'JEE_MAINS', 'IIT_JAM', 'OTHER'].includes(examCategory.toUpperCase())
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
      where.OR = buildGateBranchOrCondition(enforcedGatePaper);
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

    const parsedTake = Number(limit);
    const parsedSkip = Number(offset);
    const take = limit && Number.isFinite(parsedTake) ? Math.min(500, Math.max(1, Math.trunc(parsedTake))) : 300;
    const skip = offset && Number.isFinite(parsedSkip) ? Math.max(0, Math.trunc(parsedSkip)) : undefined;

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

    res.setHeader('Cache-Control', 'private, max-age=15, stale-while-revalidate=30');
    res.json(parsed);
  } catch (error) {
    console.warn('Questions fetch fallback:', error);
    res.status(200).json([]);
  }
};
app.get('/api/questions', requireAuth, handleQuestions);
app.get('/questions', requireAuth, handleQuestions);

// ─── 5b. Bloomscroll Infinite Question Feed (Strictly Track & Branch Isolated) ───
const handleQuestionFeed = async (req: AuthenticatedRequest, res: Response) => {
  if (!isDbConfigured || !prisma) {
    res.status(200).json({ questions: [], totalAvailable: 0 });
    return;
  }
  try {
    const user = req.user;
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const isTeacherOrAdmin = isStaffUser(user);

    if (!isTeacherOrAdmin) {
      if (!user.targetExam) {
        res.status(403).json({ error: 'Please complete your exam track onboarding first.' });
        return;
      }
      if (user.targetExam === 'GATE' && !user.gateSubject) {
        res.status(403).json({ error: 'Please select your enrolled GATE branch before opening Bloomscroll.' });
        return;
      }
    }

    const { examCategory, gatePaper, subjectId, topicId, sectionMode, excludeIds, limit } = req.query;
    const parsedLimit = Number(limit);
    const take = limit && Number.isFinite(parsedLimit) ? Math.min(15, Math.max(1, Math.trunc(parsedLimit))) : 15;

    const where: Record<string, unknown> = { isArchived: false };

    // STRICT TRACK & BRANCH ISOLATION FOR STUDENTS
    let resolvedExam = typeof examCategory === 'string' ? examCategory.toUpperCase() : 'GATE';
    let resolvedGatePaper: string | null =
      typeof gatePaper === 'string' && gatePaper !== 'ALL' ? gatePaper.toUpperCase() : null;

    if (!isTeacherOrAdmin && user?.targetExam) {
      if (user.targetExam === 'JEE_MAINS') {
        resolvedExam = 'JEE_MAINS';
        resolvedGatePaper = null;
      } else if (user.targetExam === 'GATE') {
        resolvedExam = 'GATE';
        resolvedGatePaper = (user.gateSubject || '').toUpperCase() || null;
      } else {
        resolvedExam = user.targetExam;
        resolvedGatePaper = null;
      }
    }

    if (resolvedExam === 'SKILLS') {
      res.json({
        questions: [],
        totalAvailable: 0,
        examCategory: resolvedExam,
        gatePaper: null,
      });
      return;
    }

    if (resolvedExam === 'JEE_MAINS') {
      where.subject = { examCategory: 'JEE_MAINS' };
    } else if (resolvedExam === 'IIT_JAM') {
      where.subject = { examCategory: 'IIT_JAM' };
    } else if (resolvedExam === 'OTHER') {
      where.subject = { examCategory: 'OTHER' };
    } else if (resolvedExam === 'GATE') {
      const mode = typeof sectionMode === 'string' ? sectionMode.toUpperCase() : 'ALL';
      if (mode === 'MATH') {
        where.subject = { examCategory: 'GATE', name: { in: MATH_SUBJECT_NAMES } };
      } else {
        where.subject =
          mode === 'CORE'
            ? { examCategory: 'GATE', name: { notIn: MATH_SUBJECT_NAMES } }
            : { examCategory: 'GATE' };
      }
      if (resolvedGatePaper) {
        where.OR =
          mode === 'CORE'
            ? [
                { gatePaper: resolvedGatePaper },
                { gatePaper: null, subject: { examCategory: 'GATE', gatePaper: resolvedGatePaper } },
                { gatePaper: null, subject: { examCategory: 'GATE', name: 'General Aptitude' } },
              ]
            : buildGateBranchOrCondition(resolvedGatePaper);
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
        options: safeJsonParse<string[] | undefined>(q.optionsJson, undefined),
        answer: safeJsonParse<unknown>(q.answerJson, 0),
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
app.get('/api/questions/feed', feedRateLimiter, requireAuth, handleQuestionFeed);
app.get('/questions/feed', feedRateLimiter, requireAuth, handleQuestionFeed);

// ─── 6. Single Question by ID ───
const handleQuestionById = async (req: AuthenticatedRequest, res: Response) => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const liveUser = req.user;
    if (!liveUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const isStaff = isStaffUser(liveUser);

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

    if (!isStaff) {
      if (!liveUser.targetExam) {
        res.status(403).json({ error: 'Please complete your exam track onboarding first.' });
        return;
      }
      if (question.subject.examCategory !== liveUser.targetExam) {
        res.status(403).json({ error: 'Access restricted to your enrolled exam track.' });
        return;
      }
      if (liveUser.targetExam === 'GATE' && question.subject.examCategory === 'GATE') {
        if (!liveUser.gateSubject || !isQuestionAllowedForGateBranch(question.gatePaper, question.subject, liveUser.gateSubject)) {
          res.status(403).json({ error: 'Access restricted to your enrolled GATE branch.' });
          return;
        }
      }
      if (question.subject.examCategory !== 'OTHER' && !hasExamPassAccess(liveUser, question.subject.examCategory)) {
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
      if (trimmed.startsWith('/diagrams/') || /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) return trimmed;
      try {
        const u = new URL(trimmed);
        return u.protocol === 'https:' || u.protocol === 'http:' ? trimmed : null;
      } catch {
        return null;
      }
    };

    const normalizedType = String(type).trim().toUpperCase();
    if (!['MCQ', 'MSQ', 'NAT', 'DESCRIPTIVE'].includes(normalizedType)) {
      res.status(400).json({ error: 'Invalid question type. Allowed: MCQ, MSQ, NAT, DESCRIPTIVE.' });
      return;
    }

    const cleanExamCat = ['GATE', 'JEE_MAINS', 'IIT_JAM', 'OTHER'].includes(String(examCategory || '').toUpperCase())
      ? String(examCategory).toUpperCase()
      : 'GATE';
    const cleanGatePaper = cleanExamCat === 'GATE' && gatePaper && gatePaper !== 'ALL' ? String(gatePaper).toUpperCase() : null;

    const subjectRecord = await prisma.subject.upsert({
      where: {
        name_examCategory: {
          name: subject.trim(),
          examCategory: cleanExamCat,
        },
      },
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

    const contentHash = computeContentHash(question, normalizedType, options);

    const created = await prisma.question.create({
      data: {
        contentHash,
        subjectId: subjectRecord.id,
        topicId: topicRecord.id,
        type: normalizedType,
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
    const liveUser = applyAdminStudentPreview(
    await resolveLiveAuthUser(token ? verifyUserToken(token) : null),
    req
  );
    const isStaff = isStaffUser(liveUser);

    if (!isStaff) {
      if (!liveUser?.targetExam) {
        res.status(403).json({ error: 'Please complete your exam track onboarding first.' });
        return;
      }
      if (liveUser.targetExam !== 'OTHER' && !hasExamPassAccess(liveUser, liveUser.targetExam)) {
        res.status(403).json({ error: 'Subscription required to generate custom tests.', requiresSubscription: true });
        return;
      }
      if (liveUser.targetExam === 'GATE' && !liveUser.gateSubject) {
        res.status(403).json({ error: 'Please select your enrolled GATE branch before generating custom tests.' });
        return;
      }
    }

    const effectiveTrack =
      !isStaff && liveUser?.targetExam
        ? liveUser.targetExam
        : examCategory && ['GATE', 'JEE_MAINS', 'IIT_JAM', 'OTHER'].includes(String(examCategory).toUpperCase())
        ? String(examCategory).toUpperCase()
        : null;
    const studentGatePaper =
      !isStaff && effectiveTrack === 'GATE' && liveUser?.gateSubject
        ? liveUser.gateSubject.toUpperCase()
        : null;

    let selectedQuestions: unknown[] = [];

    if (Array.isArray(questionIds) && questionIds.length > 0) {
      const cleanIds = questionIds.map(Number).filter((n) => Number.isInteger(n) && n > 0);
      const qWhere: Record<string, unknown> = { id: { in: cleanIds }, isArchived: false };
      if (effectiveTrack) qWhere.subject = { examCategory: effectiveTrack };
      if (studentGatePaper) {
        qWhere.OR = buildGateBranchOrCondition(studentGatePaper);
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
          where.OR = buildGateBranchOrCondition(studentGatePaper);
        }
        if (rule.topicId && Number.isInteger(Number(rule.topicId))) where.topicId = Number(rule.topicId);
        if (rule.type && typeof rule.type === 'string') where.type = rule.type.toUpperCase();
        if (rule.marks && Number.isInteger(Number(rule.marks))) where.marks = Number(rule.marks);

        const safeCount = Math.max(1, Math.min(100, Number.isFinite(Number(rule.count)) ? Math.floor(Number(rule.count)) : 5));
        const poolIds = await prisma.question.findMany({
          where,
          select: { id: true },
        });
        for (let i = poolIds.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [poolIds[i], poolIds[j]] = [poolIds[j], poolIds[i]];
        }
        const pickedRuleIds = poolIds.slice(0, safeCount).map((p) => p.id);
        const chosen =
          pickedRuleIds.length > 0
            ? await prisma.question.findMany({
                where: { id: { in: pickedRuleIds } },
                include: {
                  subject: { select: { name: true, examCategory: true } },
                  topic: { select: { name: true } },
                },
              })
            : [];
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
    clearOfficialTestsCache();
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
    const safeError =
      process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err?.message || 'Internal Server Error';
    res.status(500).json({ error: safeError });
  }
});

export default app;
