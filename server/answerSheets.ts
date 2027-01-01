import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma, isDbConfigured } from './db.js';
import {
  requireAuth,
  requireTeacherOrAdmin,
  isTeacherOrAdminUser,
  verifyUserToken,
  resolveLiveAuthUser,
  signAnswerSheetHandoffToken,
  verifyAnswerSheetHandoffToken,
  AuthenticatedRequest,
} from './auth.js';
import { clearOfficialTestsCache } from './testSeries.js';
import { invalidateLeaderboardCache } from './lib/gamification.js';
import {
  computeReportGradingBreakdown,
  computePostFacultyReviewMetrics,
  roundScore,
} from './lib/testScoringBreakdown.js';

const router = Router();

const MAX_CHUNK_BYTES = 2.6 * 1024 * 1024; // Keeps base64 payload comfortably under Vercel's 4.5MB limit
const MAX_TOTAL_BYTES = 25 * 1024 * 1024; // 25MB max per submission
const MAX_FILES_COUNT = 60;
const FINALIZE_GRACE_SECONDS = 30;

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

interface StoredFileMeta {
  fileKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  pageOrder: number;
  questionNumber?: number;
  capturedAt: string;
  storageType: 'github' | 'db_chunks';
  githubPath?: string;
  githubBranch?: string;
}

export interface CheckedFileSummary {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  uploadedByName?: string | null;
}

export function formatCheckedFileSummary(raw: unknown): CheckedFileSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!obj.fileName) return null;
  return {
    fileName: String(obj.fileName),
    mimeType: String(obj.mimeType || 'application/pdf'),
    sizeBytes: Number(obj.sizeBytes) || 0,
    uploadedAt: String(obj.uploadedAt || ''),
    uploadedByName: obj.uploadedByName ? String(obj.uploadedByName) : null,
  };
}

export interface AnswerSheetQuestionRef {
  questionNumber: number;
  questionId?: string | number;
  type: string;
  marks: number;
  negativeMarks?: number;
  section?: string;
  subject?: string;
  topic?: string;
  questionText: string;
  options?: string[];
  correctAnswer?: string | string[] | number | number[] | null;
  solution?: string;
}

function parseQuestionNumberFromFileKey(fileKey: string): number | undefined {
  const m = String(fileKey || '').match(/^q_(\d+)_/);
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isInteger(n) && n >= 1 ? n : undefined;
}

function extractQuestionsForAnswerSheet(
  questionsJson?: string | null,
  detailedReviewJson?: unknown,
  includeSolutions = false
): AnswerSheetQuestionRef[] {
  let rawList: any[] = [];
  if (questionsJson && typeof questionsJson === 'string') {
    try {
      const parsed = JSON.parse(questionsJson);
      if (Array.isArray(parsed)) rawList = parsed;
    } catch {
      rawList = [];
    }
  }
  if (rawList.length === 0 && Array.isArray(detailedReviewJson)) {
    rawList = detailedReviewJson.map((item: any) => item?.question || item).filter(Boolean);
  }

  return rawList.map((q: any, idx: number) => {
    const qText = String(q.question || q.questionText || q.text || q.statement || '').trim();
    const sol = includeSolutions
      ? String(q.solution || q.explanation || q.detailedSolution || q.solutionText || q.rationale || '').trim()
      : undefined;
    const rawOptions = Array.isArray(q.options)
      ? q.options.map((opt: any) => String(opt?.text ?? opt ?? '').trim()).filter(Boolean)
      : undefined;
    const rawNeg = Number(q.negativeMarks);
    const rawCorrect = includeSolutions ? (q.correctAnswer ?? q.answer ?? null) : undefined;
    return {
      questionNumber: idx + 1,
      questionId: q.id !== undefined ? q.id : idx + 1,
      type: String(q.type || 'DESCRIPTIVE').toUpperCase(),
      marks: Number(q.marks) || 1,
      ...(Number.isFinite(rawNeg) && rawNeg > 0 ? { negativeMarks: rawNeg } : {}),
      section: q.section ? String(q.section) : undefined,
      subject: q.subject ? String(q.subject) : undefined,
      topic: q.topic ? String(q.topic) : undefined,
      questionText: qText,
      ...(rawOptions && rawOptions.length > 0 ? { options: rawOptions } : {}),
      ...(includeSolutions && rawCorrect !== undefined && rawCorrect !== null ? { correctAnswer: rawCorrect } : {}),
      ...(includeSolutions && sol ? { solution: sol } : {}),
    };
  });
}

interface HandoffRequest extends AuthenticatedRequest {
  handoff?: {
    submissionId: string;
    reportCardId: string;
    userId: string;
  };
}

// ─── Storage Helpers (GitHub `answer-sheets` branch + Postgres DB Chunks fallback) ───
async function ensureAnswerSheetsBranch(
  owner: string,
  repo: string,
  targetBranch: string,
  token: string
): Promise<boolean> {
  try {
    const refUrl = `https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(targetBranch)}`;
    const check = await fetch(refUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
        'User-Agent': 'Abhiyantra-CBT-Portal',
        Accept: 'application/vnd.github+json',
      },
    });
    if (check.ok) return true;

    // Otherwise create branch from default/main HEAD
    const baseBranch = process.env.GITHUB_BRANCH || 'main';
    const baseRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(baseBranch)}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'User-Agent': 'Abhiyantra-CBT-Portal',
          Accept: 'application/vnd.github+json',
        },
      }
    );
    if (!baseRes.ok) return false;
    const baseJson = (await baseRes.json()) as any;
    const baseSha = baseJson?.object?.sha;
    if (!baseSha) return false;

    const createRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/refs`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'User-Agent': 'Abhiyantra-CBT-Portal',
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ref: `refs/heads/${targetBranch}`,
        sha: baseSha,
      }),
    });
    return createRes.ok || createRes.status === 422;
  } catch {
    return false;
  }
}

async function uploadToGitHubAnswerSheets(
  submissionId: string,
  safeFileName: string,
  buffer: Buffer,
  fileKey?: string
): Promise<{ ok: boolean; githubPath?: string; githubBranch?: string }> {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!token) return { ok: false };

  const owner = process.env.GITHUB_SHEETS_OWNER || process.env.GITHUB_OWNER || 'harshsaini09';
  const repo = process.env.GITHUB_SHEETS_REPO || process.env.GITHUB_REPO || 'abhiyantra-test-series';
  const branch = process.env.GITHUB_SHEETS_BRANCH || 'answer-sheets';

  const branchReady = await ensureAnswerSheetsBranch(owner, repo, branch, token);
  if (!branchReady) return { ok: false };

  const safeSuffix = String(fileKey || crypto.randomUUID().slice(0, 8)).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24);
  const githubPath = `submissions/${submissionId}/${safeSuffix}_${safeFileName}`;
  const ghApiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${githubPath}`;

  try {
    const resp = await fetch(ghApiUrl, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'User-Agent': 'Abhiyantra-CBT-Portal',
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: `chore(sheets): store answer sheet ${submissionId}/${safeFileName}`,
        content: buffer.toString('base64'),
        branch,
      }),
    });

    if (resp.ok) {
      return { ok: true, githubPath, githubBranch: branch };
    }
    const errText = await resp.text();
    console.warn(`[AnswerSheet GitHub Upload Warning] ${resp.status}: ${errText}`);
    return { ok: false };
  } catch (err) {
    console.warn('[AnswerSheet GitHub Upload Error]:', err);
    return { ok: false };
  }
}

async function fetchFromGitHubAnswerSheets(githubPath: string, githubBranch: string): Promise<Buffer | null> {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!token) return null;

  const owner = process.env.GITHUB_SHEETS_OWNER || process.env.GITHUB_OWNER || 'harshsaini09';
  const repo = process.env.GITHUB_SHEETS_REPO || process.env.GITHUB_REPO || 'abhiyantra-test-series';

  try {
    const url = `https://api.github.com/repos/${owner}/${repo}/contents/${githubPath}?ref=${encodeURIComponent(githubBranch)}`;
    const resp = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        'User-Agent': 'Abhiyantra-CBT-Portal',
        Accept: 'application/vnd.github.raw',
      },
    });
    if (!resp.ok) return null;
    const arrayBuf = await resp.arrayBuffer();
    return Buffer.from(arrayBuf);
  } catch {
    return null;
  }
}

// ─── Security & File Inspection Helpers ───
function validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function parsePdfDateString(raw: string): Date | null {
  // Format: D:YYYYMMDDHHmmSSOHH'mm' or D:YYYYMMDDHHmmSSZ
  const m = raw.match(/D:(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?(Z|[+-]\d{2}'?\d{2}'?)?/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const hour = Number(m[4] || '0');
  const min = Number(m[5] || '0');
  const sec = Number(m[6] || '0');
  const tz = m[7];

  const utcMs = Date.UTC(year, month, day, hour, min, sec);
  if (isNaN(utcMs)) return null;

  if (tz && (tz.startsWith('+') || tz.startsWith('-'))) {
    const tzNums = tz.match(/([+-])(\d{2})'?(\d{2})?/);
    if (tzNums) {
      const sign = tzNums[1] === '+' ? 1 : -1;
      const offsetMins = Number(tzNums[2]) * 60 + Number(tzNums[3] || '0');
      return new Date(utcMs - sign * offsetMins * 60_000);
    }
  }
  return new Date(utcMs);
}

function inspectPdfCreationTimestamp(
  buffer: Buffer,
  attemptReferenceTime: Date
): { isSuspect: boolean; reason?: string } {
  try {
    // Check first 64KB + last 64KB where PDF Info dictionary lives
    const head = buffer.subarray(0, Math.min(buffer.length, 65536)).toString('latin1');
    const tailStart = Math.max(0, buffer.length - 65536);
    const tail = tailStart > 0 ? buffer.subarray(tailStart).toString('latin1') : '';
    const sample = `${head}\n${tail}`;

    // Mobile PDF scanners often preserve an older CreationDate template while updating ModDate,
    // or embed local wall-clock / shifted UTC timezone offsets. Check both ModDate and CreationDate
    // and only flag when the latest valid PDF date predates exam start by > 24 hours.
    const rawCandidates: Date[] = [];
    for (const tag of ['/ModDate', '/CreationDate']) {
      const m = sample.match(new RegExp(`${tag}\\s*\\(([^)]+)\\)`));
      if (m) {
        const parsed = parsePdfDateString(m[1]);
        if (parsed) rawCandidates.push(parsed);
      }
    }
    if (rawCandidates.length === 0) return { isSuspect: false };

    const latestMs = Math.max(...rawCandidates.map((d) => d.getTime()));
    const latestDate = new Date(latestMs);
    const thresholdMs = attemptReferenceTime.getTime() - 24 * 60 * 60_000;
    if (latestMs < thresholdMs) {
      return {
        isSuspect: true,
        reason: `PDF timestamp (${latestDate.toISOString()}) predates exam session by more than 24 hours.`,
      };
    }
    return { isSuspect: false };
  } catch {
    return { isSuspect: false };
  }
}

function sanitizeFileName(name: string, mimeType: string, fallbackKey: string): string {
  const ext =
    mimeType === 'application/pdf'
      ? 'pdf'
      : mimeType === 'image/png'
      ? 'png'
      : mimeType === 'image/webp'
      ? 'webp'
      : 'jpg';
  const base = (name || fallbackKey).replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.[^.]+$/, '');
  return `${base.slice(0, 60)}_${Date.now().toString(36)}.${ext}`;
}

// ─── Middleware: Student Cookie/Bearer OR Scoped QR Handoff Token ───
async function requireStudentOrHandoff(req: HandoffRequest, res: Response, next: NextFunction): Promise<void> {
  const handoffHeader = (req.headers['x-sheet-token'] as string | undefined) || (req.query.token as string | undefined);
  if (handoffHeader) {
    const payload = verifyAnswerSheetHandoffToken(handoffHeader);
    if (payload && (!req.params.id || payload.submissionId === req.params.id)) {
      req.handoff = payload;
      next();
      return;
    }
    res.status(401).json({ error: 'Invalid or expired mobile QR upload link. Please generate a fresh link from your test report.' });
    return;
  }

  const token =
    req.cookies?.token ||
    (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);

  if (token) {
    const tokenUser = verifyUserToken(token);
    if (tokenUser) {
      const liveUser = await resolveLiveAuthUser(tokenUser);
      if (liveUser) {
        if (['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(liveUser.email.toLowerCase())) {
          liveUser.role = 'ADMIN';
        }
        req.user = liveUser;
        next();
        return;
      }
    }
  }

  res.status(401).json({ error: 'Authentication required.' });
}

function getRequestOwnerUserId(req: HandoffRequest): string | null {
  return req.handoff?.userId || req.user?.id || null;
}

// ─── 1. Initialize or Fetch Active Submission Window for a Report Card ───
router.post('/init', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const user = req.user!;
    if (isTeacherOrAdminUser(user)) {
      res.status(403).json({ error: 'Admin/Teacher preview attempts do not support student answer sheet uploads.' });
      return;
    }

    const { reportCardId, attemptStartedAt } = req.body;
    if (!reportCardId) {
      res.status(400).json({ error: 'reportCardId is required.' });
      return;
    }

    const reportCard = await prisma.reportCard.findUnique({
      where: { id: String(reportCardId) },
      include: {
        publishedTest: {
          select: {
            id: true,
            title: true,
            requiresAnswerSheet: true,
            uploadWindowMinutes: true,
          },
        },
        answerSheetSubmission: true,
      },
    });

    if (!reportCard) {
      res.status(404).json({ error: 'Report card not found.' });
      return;
    }
    if (reportCard.userId !== user.id) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    if (reportCard.answerSheetSubmission) {
      const existing = reportCard.answerSheetSubmission;
      if (existing.status === 'PENDING' && Date.now() > existing.uploadDeadlineAt.getTime() + FINALIZE_GRACE_SECONDS * 1000) {
        await prisma.answerSheetSubmission.update({
          where: { id: existing.id },
          data: { status: 'EXPIRED' },
        });
        existing.status = 'EXPIRED';
      }
      res.json({
        success: true,
        submission: {
          id: existing.id,
          reportCardId: existing.reportCardId,
          status: existing.status,
          captureMethod: existing.captureMethod,
          testTitle: existing.testTitle,
          uploadDeadlineAt: existing.uploadDeadlineAt.toISOString(),
          finalizedAt: existing.finalizedAt?.toISOString() || null,
          uploadDelaySeconds: existing.uploadDelaySeconds,
          fileCount: Array.isArray(existing.filesJson) ? (existing.filesJson as any[]).length : 0,
        },
        serverNow: new Date().toISOString(),
      });
      return;
    }

    // Look up Official PublishedTest settings (10 min default)
    let linkedTest = reportCard.publishedTest;
    if (!linkedTest) {
      linkedTest = await prisma.publishedTest.findFirst({
        where: { title: reportCard.testTitle, isOfficial: true },
        select: { id: true, title: true, requiresAnswerSheet: true, uploadWindowMinutes: true },
      });
    }

    if (!linkedTest || !linkedTest.requiresAnswerSheet) {
      res.status(400).json({ error: 'This test does not require written answer sheet upload.' });
      return;
    }

    const windowMinutes = Math.max(1, Math.min(120, linkedTest.uploadWindowMinutes || 10));
    const uploadDeadlineAt = new Date(reportCard.submittedAt.getTime() + windowMinutes * 60_000);
    const initialStatus = Date.now() > uploadDeadlineAt.getTime() + FINALIZE_GRACE_SECONDS * 1000 ? 'EXPIRED' : 'PENDING';

    const parsedAttemptStart = attemptStartedAt ? new Date(attemptStartedAt) : null;
    const maxReasonableStart = new Date(
      reportCard.submittedAt.getTime() - (Math.max(reportCard.allocatedSeconds || reportCard.timeTakenSeconds || 0, 0) + 600) * 1000
    );
    const safeAttemptStart =
      parsedAttemptStart &&
      !Number.isNaN(parsedAttemptStart.getTime()) &&
      parsedAttemptStart >= maxReasonableStart &&
      parsedAttemptStart <= reportCard.submittedAt
        ? parsedAttemptStart
        : new Date(reportCard.submittedAt.getTime() - reportCard.timeTakenSeconds * 1000);

    const submission = await prisma.answerSheetSubmission.create({
      data: {
        reportCardId: reportCard.id,
        userId: user.id,
        publishedTestId: linkedTest.id,
        testTitle: reportCard.testTitle,
        status: initialStatus,
        uploadDeadlineAt,
        attemptStartedAt: safeAttemptStart,
      },
    });

    res.status(201).json({
      success: true,
      submission: {
        id: submission.id,
        reportCardId: submission.reportCardId,
        status: submission.status,
        captureMethod: submission.captureMethod,
        testTitle: submission.testTitle,
        uploadDeadlineAt: submission.uploadDeadlineAt.toISOString(),
        finalizedAt: null,
        uploadDelaySeconds: null,
        fileCount: 0,
      },
      serverNow: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error('Error initializing answer sheet submission:', err);
    res.status(500).json({ error: 'Failed to initialize answer sheet upload window.' });
  }
});

// ─── 2. Generate Scoped Single-Use Mobile QR Handoff Token ───
router.post('/:id/qr-token', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const user = req.user!;
    const submission = await prisma.answerSheetSubmission.findUnique({ where: { id: String(req.params.id || '') } });
    if (!submission) {
      res.status(404).json({ error: 'Submission session not found.' });
      return;
    }
    if (submission.userId !== user.id) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (submission.status !== 'PENDING') {
      res.status(409).json({ error: `Submission is already ${submission.status.toLowerCase()}.` });
      return;
    }
    const remainingSec = Math.floor((submission.uploadDeadlineAt.getTime() - Date.now()) / 1000);
    if (remainingSec <= 0) {
      await prisma.answerSheetSubmission.update({ where: { id: submission.id }, data: { status: 'EXPIRED' } });
      res.status(410).json({ error: 'The 10-minute upload window has expired.' });
      return;
    }

    const token = signAnswerSheetHandoffToken(
      {
        submissionId: submission.id,
        reportCardId: submission.reportCardId,
        userId: submission.userId,
      },
      remainingSec + FINALIZE_GRACE_SECONDS
    );

    res.json({
      success: true,
      token,
      uploadDeadlineAt: submission.uploadDeadlineAt.toISOString(),
      serverNow: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Error creating QR handoff token:', err);
    res.status(500).json({ error: 'Failed to generate QR upload link.' });
  }
});

// ─── 3. Poll Submission Status (Student / Mobile Handoff — NO file contents returned) ───
router.get('/:id/status', requireStudentOrHandoff, async (req: HandoffRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const ownerId = getRequestOwnerUserId(req);
    const submission = await prisma.answerSheetSubmission.findUnique({
      where: { id: String(req.params.id || '') },
      include: {
        chunks: {
          select: { fileKey: true, fileName: true, mimeType: true, pageOrder: true, chunkIndex: true, totalChunks: true },
        },
        publishedTest: {
          select: { questionsJson: true },
        },
        reportCard: {
          select: { detailedReviewJson: true },
        },
      },
    });
    if (!submission) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    if (!isTeacherOrAdminUser(req.user) && submission.userId !== ownerId) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    if (submission.status === 'PENDING' && Date.now() > submission.uploadDeadlineAt.getTime() + FINALIZE_GRACE_SECONDS * 1000) {
      await prisma.answerSheetSubmission.update({ where: { id: submission.id }, data: { status: 'EXPIRED' } });
      submission.status = 'EXPIRED';
    }

    const stagedKeys = Array.from(new Set(submission.chunks.map((c) => c.fileKey)));
    const committedFiles = Array.isArray(submission.filesJson) ? (submission.filesJson as any[]) : [];
    let statusQuestionsJson = submission.publishedTest?.questionsJson;
    if (!statusQuestionsJson && submission.testTitle) {
      const matchedTest = await prisma.publishedTest.findFirst({
        where: { title: submission.testTitle, isOfficial: true },
        select: { questionsJson: true },
      });
      statusQuestionsJson = matchedTest?.questionsJson;
    }
    const questions = extractQuestionsForAnswerSheet(
      statusQuestionsJson,
      submission.reportCard?.detailedReviewJson,
      false
    );

    res.json({
      submission: {
        id: submission.id,
        reportCardId: submission.reportCardId,
        testTitle: submission.testTitle,
        status: submission.status,
        captureMethod: submission.captureMethod,
        uploadDeadlineAt: submission.uploadDeadlineAt.toISOString(),
        finalizedAt: submission.finalizedAt?.toISOString() || null,
        uploadDelaySeconds: submission.uploadDelaySeconds,
        fileCount: submission.status === 'FINALIZED' ? committedFiles.length : stagedKeys.length,
        stagedKeys,
        teacherScore: submission.teacherScore,
        teacherRemarks: submission.teacherRemarks,
      },
      questions,
      serverNow: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Error reading answer sheet status:', err);
    res.status(500).json({ error: 'Failed to load submission status.' });
  }
});

// ─── 4. Upload Photo Page or PDF Chunk (Enforces Server Deadline & Magic Bytes) ───
router.post('/:id/upload-part', requireStudentOrHandoff, async (req: HandoffRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const ownerId = getRequestOwnerUserId(req);
    const submission = await prisma.answerSheetSubmission.findUnique({ where: { id: String(req.params.id || '') } });
    if (!submission) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    if (submission.userId !== ownerId) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (submission.status !== 'PENDING') {
      res.status(403).json({ error: `Submission is ${submission.status.toLowerCase()} and locked.` });
      return;
    }
    if (Date.now() > submission.uploadDeadlineAt.getTime()) {
      res.status(410).json({ error: 'Time limit expired! New uploads are blocked after the deadline.' });
      return;
    }

    const {
      fileKey,
      fileName,
      mimeType,
      pageOrder = 0,
      chunkIndex = 0,
      totalChunks = 1,
      chunkBase64,
      captureMethod,
    } = req.body;

    if (!fileKey || !mimeType || !chunkBase64 || typeof chunkBase64 !== 'string') {
      res.status(400).json({ error: 'fileKey, mimeType, and chunkBase64 are required.' });
      return;
    }
    const cleanFileKey = String(fileKey).trim();
    if (cleanFileKey === CHECKED_FILE_KEY || !/^[a-zA-Z0-9_-]{1,64}$/.test(cleanFileKey)) {
      res.status(400).json({ error: 'Invalid fileKey.' });
      return;
    }
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      res.status(400).json({ error: 'Only JPEG/PNG/WebP photos or PDF files are allowed.' });
      return;
    }
    const parsedTotalChunks = Number(totalChunks);
    const parsedChunkIndex = Number(chunkIndex);
    const parsedPageOrder = Number.isInteger(Number(pageOrder)) ? Number(pageOrder) : 0;
    if (
      !Number.isInteger(parsedTotalChunks) ||
      parsedTotalChunks < 1 ||
      parsedTotalChunks > 15 ||
      !Number.isInteger(parsedChunkIndex) ||
      parsedChunkIndex < 0 ||
      parsedChunkIndex >= parsedTotalChunks
    ) {
      res.status(400).json({ error: 'Invalid file chunk parameters.' });
      return;
    }

    const cleanBase64 = chunkBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_CHUNK_BYTES) {
      res.status(400).json({ error: 'Chunk is empty or exceeds single-request limit.' });
      return;
    }
    if (parsedChunkIndex === 0 && !validateMagicBytes(buffer, mimeType)) {
      res.status(400).json({ error: 'Invalid or corrupted file header. Please upload an authentic photo or PDF.' });
      return;
    }

    // Enforce max distinct files & cumulative byte size across staged chunks using SQL octet_length (avoids loading Bytes blobs into Node)
    const existingChunksMeta = await prisma.$queryRaw<Array<{ fileKey: string; bytes: number }>>`
      SELECT "fileKey", COALESCE(SUM(octet_length("data")), 0)::int AS bytes
      FROM "AnswerSheetChunk"
      WHERE "submissionId" = ${submission.id}
      GROUP BY "fileKey"
    `;
    const distinctKeys = new Set(existingChunksMeta.map((k) => k.fileKey));
    if (!distinctKeys.has(cleanFileKey) && distinctKeys.size >= MAX_FILES_COUNT) {
      res.status(400).json({ error: `Maximum ${MAX_FILES_COUNT} files allowed per submission.` });
      return;
    }
    const existingTotalBytes = existingChunksMeta.reduce((acc, c) => acc + Number(c.bytes || 0), 0);
    if (existingTotalBytes + buffer.length > MAX_TOTAL_BYTES) {
      res.status(400).json({ error: 'Total staged upload size exceeds the 25 MB limit.' });
      return;
    }

    const safeName = sanitizeFileName(String(fileName || 'sheet'), mimeType, cleanFileKey);

    await prisma.answerSheetChunk.upsert({
      where: {
        submissionId_fileKey_chunkIndex: {
          submissionId: submission.id,
          fileKey: cleanFileKey,
          chunkIndex: parsedChunkIndex,
        },
      },
      update: {
        fileName: safeName,
        mimeType,
        pageOrder: parsedPageOrder,
        totalChunks: parsedTotalChunks,
        data: buffer,
      },
      create: {
        submissionId: submission.id,
        fileKey: cleanFileKey,
        fileName: safeName,
        mimeType,
        pageOrder: parsedPageOrder,
        chunkIndex: parsedChunkIndex,
        totalChunks: parsedTotalChunks,
        data: buffer,
      },
    });

    if (captureMethod && !submission.captureMethod) {
      await prisma.answerSheetSubmission.update({
        where: { id: submission.id },
        data: { captureMethod: captureMethod === 'PDF_UPLOAD' ? 'PDF_UPLOAD' : 'LIVE_CAMERA' },
      });
    }

    res.json({
      success: true,
      fileKey: String(fileKey),
      chunkIndex: Number(chunkIndex),
      serverNow: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Error uploading answer sheet chunk:', err);
    res.status(500).json({ error: 'Failed to store uploaded page/chunk.' });
  }
});

// ─── 5. Finalize & Permanently Lock Submission ───
router.post('/:id/finalize', requireStudentOrHandoff, async (req: HandoffRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const ownerId = getRequestOwnerUserId(req);
    const submission = await prisma.answerSheetSubmission.findUnique({
      where: { id: String(req.params.id || '') },
      include: {
        reportCard: { select: { submittedAt: true } },
        chunks: { orderBy: [{ pageOrder: 'asc' }, { chunkIndex: 'asc' }] },
      },
    });
    if (!submission) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    if (submission.userId !== ownerId) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (submission.status === 'FINALIZED') {
      res.json({
        success: true,
        alreadyFinalized: true,
        status: submission.status,
        finalizedAt: submission.finalizedAt?.toISOString() || null,
      });
      return;
    }
    if (submission.status === 'EXPIRED' || Date.now() > submission.uploadDeadlineAt.getTime() + FINALIZE_GRACE_SECONDS * 1000) {
      await prisma.answerSheetSubmission.update({ where: { id: submission.id }, data: { status: 'EXPIRED' } });
      res.status(410).json({ error: 'Upload window expired before submission could be finalized.' });
      return;
    }
    if (submission.chunks.length === 0) {
      res.status(400).json({ error: 'Please capture or attach at least one photo or PDF before finalizing.' });
      return;
    }

    // Group chunks by fileKey
    const grouped = new Map<string, typeof submission.chunks>();
    for (const chunk of submission.chunks) {
      const list = grouped.get(chunk.fileKey) || [];
      list.push(chunk);
      grouped.set(chunk.fileKey, list);
    }

    let totalBytes = 0;
    let isSuspectTimestamp = false;
    const suspectReasons: string[] = [];
    const storedFiles: StoredFileMeta[] = [];

    for (const [fileKey, fileChunks] of grouped.entries()) {
      const sorted = [...fileChunks].sort((a, b) => a.chunkIndex - b.chunkIndex);
      const expectedTotal = sorted[0].totalChunks;
      const mimeType = sorted[0].mimeType;
      const contiguous =
        sorted.length === expectedTotal &&
        sorted.every((c, idx) => c.chunkIndex === idx && c.totalChunks === expectedTotal && c.mimeType === mimeType);
      if (!contiguous) {
        res.status(400).json({ error: `Incomplete or inconsistent chunks for ${sorted[0].fileName} (${sorted.length}/${expectedTotal}).` });
        return;
      }

      const fullBuffer = Buffer.concat(sorted.map((c) => Buffer.from(c.data)));
      if (!validateMagicBytes(fullBuffer, mimeType)) {
        res.status(400).json({ error: `File "${sorted[0].fileName}" failed integrity verification.` });
        return;
      }
      if (mimeType === 'application/pdf') {
        const tailStr = fullBuffer.subarray(Math.max(0, fullBuffer.length - 16384)).toString('ascii');
        if (!tailStr.includes('%%EOF')) {
          res.status(400).json({
            error: `PDF "${sorted[0].fileName}" is incomplete or corrupted (missing %%EOF). Please re-upload a valid PDF or scan pages using the camera.`,
          });
          return;
        }
      }

      totalBytes += fullBuffer.length;
      if (totalBytes > MAX_TOTAL_BYTES) {
        res.status(400).json({ error: 'Total submission size exceeds 25 MB limit.' });
        return;
      }

      const sha256 = crypto.createHash('sha256').update(fullBuffer).digest('hex');

      if (mimeType === 'application/pdf') {
        const refStart = submission.attemptStartedAt || submission.createdAt;
        const pdfCheck = inspectPdfCreationTimestamp(fullBuffer, refStart);
        if (pdfCheck.isSuspect) {
          isSuspectTimestamp = true;
          if (pdfCheck.reason) suspectReasons.push(pdfCheck.reason);
        }
      }

      const ghUpload = await uploadToGitHubAnswerSheets(submission.id, sorted[0].fileName, fullBuffer, fileKey);
      const inferredQuestionNum = parseQuestionNumberFromFileKey(fileKey);

      if (ghUpload.ok && ghUpload.githubPath && ghUpload.githubBranch) {
        storedFiles.push({
          fileKey,
          fileName: sorted[0].fileName,
          mimeType,
          sizeBytes: fullBuffer.length,
          sha256,
          pageOrder: sorted[0].pageOrder,
          ...(inferredQuestionNum !== undefined ? { questionNumber: inferredQuestionNum } : {}),
          capturedAt: new Date().toISOString(),
          storageType: 'github',
          githubPath: ghUpload.githubPath,
          githubBranch: ghUpload.githubBranch,
        });
      } else {
        // Keep in AnswerSheetChunk Postgres fallback
        storedFiles.push({
          fileKey,
          fileName: sorted[0].fileName,
          mimeType,
          sizeBytes: fullBuffer.length,
          sha256,
          pageOrder: sorted[0].pageOrder,
          ...(inferredQuestionNum !== undefined ? { questionNumber: inferredQuestionNum } : {}),
          capturedAt: new Date().toISOString(),
          storageType: 'db_chunks',
        });
      }
    }

    storedFiles.sort((a, b) => {
      const qa = a.questionNumber ?? Number.MAX_SAFE_INTEGER;
      const qb = b.questionNumber ?? Number.MAX_SAFE_INTEGER;
      if (qa !== qb) return qa - qb;
      return a.pageOrder - b.pageOrder;
    });
    const finalizedAt = new Date();
    const submittedRef = submission.reportCard?.submittedAt || submission.createdAt;
    const uploadDelaySeconds = Math.max(0, Math.round((finalizedAt.getTime() - submittedRef.getTime()) / 1000));
    const methodUsed =
      req.body?.captureMethod === 'PDF_UPLOAD' || storedFiles.some((f) => f.mimeType === 'application/pdf')
        ? 'PDF_UPLOAD'
        : 'LIVE_CAMERA';

    const atomicResult = await prisma.answerSheetSubmission.updateMany({
      where: { id: submission.id, status: 'PENDING' },
      data: {
        status: 'FINALIZED',
        captureMethod: methodUsed,
        finalizedAt,
        uploadDelaySeconds,
        isSuspectTimestamp,
        suspectReason: suspectReasons.length > 0 ? suspectReasons.join(' | ') : null,
        filesJson: storedFiles as any,
      },
    });
    if (atomicResult.count === 0) {
      res.json({
        success: true,
        alreadyFinalized: true,
        status: 'FINALIZED',
      });
      return;
    }
    clearOfficialTestsCache();
    const updated = {
      id: submission.id,
      status: 'FINALIZED',
      captureMethod: methodUsed,
      uploadDeadlineAt: submission.uploadDeadlineAt,
      finalizedAt,
      uploadDelaySeconds,
      isSuspectTimestamp,
      suspectReason: suspectReasons.length > 0 ? suspectReasons.join(' | ') : null,
      files: storedFiles,
    };

    // Only delete Postgres chunks AFTER FINALIZED status & filesJson safely commit, keeping any db_chunks fallback
    const githubKeys = storedFiles.filter((f) => f.storageType === 'github').map((f) => f.fileKey);
    if (githubKeys.length > 0) {
      await prisma.answerSheetChunk.deleteMany({
        where: { submissionId: submission.id, fileKey: { in: githubKeys } },
      }).catch(() => {});
    }

    res.json({
      success: true,
      submission: {
        id: updated.id,
        status: updated.status,
        captureMethod: updated.captureMethod,
        uploadDeadlineAt: updated.uploadDeadlineAt.toISOString(),
        finalizedAt: updated.finalizedAt?.toISOString() || null,
        uploadDelaySeconds: updated.uploadDelaySeconds,
        fileCount: storedFiles.length,
      },
    });
  } catch (err) {
    console.error('Error finalizing answer sheet:', err);
    res.status(500).json({ error: 'Failed to finalize answer sheet submission.' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// FACULTY / ADMIN ONLY ROUTES (Strictly hidden from all Student accounts)
// ═══════════════════════════════════════════════════════════════════════════

// ─── 6. Test-Wise Answer Sheets Queue (GET /api/answer-sheets/test/:publishedTestId) ───
router.get('/test/:publishedTestId', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const publishedTestId = String(req.params.publishedTestId || '');
    const test = await prisma.publishedTest.findUnique({
      where: { id: publishedTestId },
      select: {
        id: true,
        title: true,
        examCategory: true,
        totalMarks: true,
        totalQuestions: true,
        requiresAnswerSheet: true,
        uploadWindowMinutes: true,
        questionsJson: true,
      },
    });
    if (!test) {
      res.status(404).json({ error: 'Test paper not found.' });
      return;
    }

    const referenceQuestions = extractQuestionsForAnswerSheet(test.questionsJson, null, true);

    // Fetch all STUDENT report cards matching this test (using detailedReviewJson/breakdownJson only server-side for split calculation)
    const reportCards = await prisma.reportCard.findMany({
      where: {
        user: { role: 'STUDENT' },
        OR: [
          { publishedTestId: test.id },
          { publishedTestId: null, testTitle: test.title, examCategory: test.examCategory },
        ],
      },
      orderBy: { submittedAt: 'desc' },
      select: {
        id: true,
        testTitle: true,
        examCategory: true,
        mode: true,
        score: true,
        maxMarks: true,
        accuracy: true,
        submittedAt: true,
        breakdownJson: true,
        detailedReviewJson: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
            targetExam: true,
            gateSubject: true,
          },
        },
        answerSheetSubmission: true,
      },
    });

    const items = reportCards.map((rc) => {
      const sub = rc.answerSheetSubmission;
      let status = sub?.status || 'NOT_UPLOADED';
      if (sub && sub.status === 'PENDING' && Date.now() > sub.uploadDeadlineAt.getTime()) {
        status = 'EXPIRED';
      }
      const files = sub && Array.isArray(sub.filesJson) ? (sub.filesJson as any[]) : [];
      const gradingBreakdown = computeReportGradingBreakdown({
        detailedReviewJson: rc.detailedReviewJson,
        breakdownJson: rc.breakdownJson,
        maxMarks: rc.maxMarks,
        score: rc.score,
        examCategory: rc.examCategory || test.examCategory,
        teacherScore: sub?.teacherScore ?? null,
      });
      return {
        reportCardId: rc.id,
        testTitle: rc.testTitle,
        mode: rc.mode,
        score: rc.score,
        maxMarks: rc.maxMarks,
        accuracy: rc.accuracy,
        submittedAt: rc.submittedAt.toISOString(),
        gradingBreakdown,
        student: rc.user,
        submission: sub
          ? {
              id: sub.id,
              status,
              captureMethod: sub.captureMethod,
              uploadDeadlineAt: sub.uploadDeadlineAt.toISOString(),
              finalizedAt: sub.finalizedAt?.toISOString() || null,
              uploadDelaySeconds: sub.uploadDelaySeconds,
              isSuspectTimestamp: sub.isSuspectTimestamp,
              suspectReason: sub.suspectReason,
              fileCount: files.length,
              files: files.map((f: any) => ({
                fileKey: f.fileKey,
                fileName: f.fileName,
                mimeType: f.mimeType,
                sizeBytes: f.sizeBytes,
                pageOrder: f.pageOrder,
                questionNumber: f.questionNumber ?? parseQuestionNumberFromFileKey(f.fileKey),
              })),
              teacherScore: sub.teacherScore,
              teacherRemarks: sub.teacherRemarks,
              reviewedAt: sub.reviewedAt?.toISOString() || null,
              checkedFile: formatCheckedFileSummary((sub as any).checkedFileJson),
            }
          : null,
      };
    });

    res.json({
      test: {
        id: test.id,
        title: test.title,
        examCategory: test.examCategory,
        totalMarks: test.totalMarks,
        totalQuestions: test.totalQuestions,
        requiresAnswerSheet: test.requiresAnswerSheet,
        uploadWindowMinutes: test.uploadWindowMinutes,
        questions: referenceQuestions,
      },
      items,
    });
  } catch (err) {
    console.error('Error fetching test-wise answer sheets:', err);
    res.status(500).json({ error: 'Failed to load answer sheet queue for this test.' });
  }
});

// ─── 7. Inspect Single Submission Metadata (GET /api/answer-sheets/:id/inspect) ───
router.get('/:id/inspect', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const sub = await prisma.answerSheetSubmission.findUnique({
      where: { id: String(req.params.id || '') },
      include: {
        user: { select: { id: true, name: true, email: true, targetExam: true, gateSubject: true } },
        publishedTest: { select: { questionsJson: true } },
        reportCard: { select: { id: true, testTitle: true, examCategory: true, score: true, maxMarks: true, accuracy: true, submittedAt: true, breakdownJson: true, detailedReviewJson: true } },
      },
    });
    if (!sub) {
      res.status(404).json({ error: 'Answer sheet submission not found.' });
      return;
    }

    let fallbackQuestionsJson = sub.publishedTest?.questionsJson;
    if (!fallbackQuestionsJson && sub.testTitle) {
      const matchedTest = await prisma.publishedTest.findFirst({
        where: { title: sub.testTitle, isOfficial: true },
        select: { questionsJson: true },
      });
      fallbackQuestionsJson = matchedTest?.questionsJson;
    }
    const questions = extractQuestionsForAnswerSheet(
      fallbackQuestionsJson,
      sub.reportCard?.detailedReviewJson,
      true
    );

    const files = Array.isArray(sub.filesJson) ? (sub.filesJson as any[]) : [];
    res.json({
      submission: {
        id: sub.id,
        status: sub.status === 'PENDING' && Date.now() > sub.uploadDeadlineAt.getTime() ? 'EXPIRED' : sub.status,
        captureMethod: sub.captureMethod,
        testTitle: sub.testTitle,
        uploadDeadlineAt: sub.uploadDeadlineAt.toISOString(),
        finalizedAt: sub.finalizedAt?.toISOString() || null,
        uploadDelaySeconds: sub.uploadDelaySeconds,
        isSuspectTimestamp: sub.isSuspectTimestamp,
        suspectReason: sub.suspectReason,
        teacherScore: sub.teacherScore,
        teacherRemarks: sub.teacherRemarks,
        reviewedAt: sub.reviewedAt?.toISOString() || null,
        checkedFile: formatCheckedFileSummary((sub as any).checkedFileJson),
        student: sub.user,
        reportCard: sub.reportCard
          ? {
              id: sub.reportCard.id,
              testTitle: sub.reportCard.testTitle,
              score: sub.reportCard.score,
              maxMarks: sub.reportCard.maxMarks,
              accuracy: sub.reportCard.accuracy,
              submittedAt: sub.reportCard.submittedAt,
              gradingBreakdown: computeReportGradingBreakdown({
                detailedReviewJson: sub.reportCard.detailedReviewJson,
                breakdownJson: sub.reportCard.breakdownJson,
                maxMarks: sub.reportCard.maxMarks,
                score: sub.reportCard.score,
                examCategory: sub.reportCard.examCategory,
                teacherScore: sub.teacherScore,
              }),
            }
          : null,
        questions,
        files: files.map((f: any) => ({
          fileKey: f.fileKey,
          fileName: f.fileName,
          mimeType: f.mimeType,
          sizeBytes: f.sizeBytes,
          pageOrder: f.pageOrder,
          questionNumber: f.questionNumber ?? parseQuestionNumberFromFileKey(f.fileKey),
          capturedAt: f.capturedAt,
        })),
      },
    });
  } catch (err) {
    console.error('Error inspecting answer sheet:', err);
    res.status(500).json({ error: 'Failed to load answer sheet inspection.' });
  }
});

// ─── 8. Stream Answer Sheet File Binary (ADMIN & TEACHER ONLY) ───
router.get('/:id/file/:fileKey', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const id = String(req.params.id || '');
    const fileKey = String(req.params.fileKey || '');
    const sub = await prisma.answerSheetSubmission.findUnique({ where: { id } });
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }

    const files = Array.isArray(sub.filesJson) ? (sub.filesJson as unknown as StoredFileMeta[]) : [];
    const targetMeta = files.find((f) => f.fileKey === fileKey);
    if (!targetMeta) {
      res.status(404).json({ error: 'File not found in submission.' });
      return;
    }

    let fileBuffer: Buffer | null = null;
    if (targetMeta.storageType === 'github' && targetMeta.githubPath && targetMeta.githubBranch) {
      fileBuffer = await fetchFromGitHubAnswerSheets(targetMeta.githubPath, targetMeta.githubBranch);
    }

    if (!fileBuffer) {
      // Fallback to Postgres chunk storage
      const chunks = await prisma.answerSheetChunk.findMany({
        where: { submissionId: id, fileKey },
        orderBy: { chunkIndex: 'asc' },
      });
      if (chunks.length > 0) {
        fileBuffer = Buffer.concat(chunks.map((c) => Buffer.from(c.data)));
      }
    }

    if (!fileBuffer) {
      res.status(404).json({ error: 'Stored file bytes could not be retrieved.' });
      return;
    }

    res.setHeader('Content-Type', targetMeta.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${targetMeta.fileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.send(fileBuffer);
  } catch (err) {
    console.error('Error streaming answer sheet file:', err);
    res.status(500).json({ error: 'Failed to stream answer sheet file.' });
  }
});

// ─── 9. Save Teacher/Admin Score & Remarks (PATCH /api/answer-sheets/:id/review) ───
router.patch('/:id/review', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const reviewer = req.user!;
    const subId = String(req.params.id || '').trim();
    const { teacherScore, writtenScore, teacherRemarks } = req.body || {};
    const sub = await prisma.answerSheetSubmission.findUnique({
      where: { id: subId },
      include: {
        reportCard: {
          select: {
            id: true,
            userId: true,
            maxMarks: true,
            score: true,
            accuracy: true,
            examCategory: true,
            breakdownJson: true,
            detailedReviewJson: true,
          },
        },
      },
    });
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }

    const rc = sub.reportCard;
    const hasWrittenInput = writtenScore !== undefined;
    const rawInput = hasWrittenInput ? writtenScore : teacherScore;
    const isClearing = rawInput === undefined || rawInput === null || rawInput === '';
    const parsedInput = isClearing ? null : Number(rawInput);

    const breakdown = rc
      ? computeReportGradingBreakdown({
          detailedReviewJson: rc.detailedReviewJson,
          breakdownJson: rc.breakdownJson,
          maxMarks: rc.maxMarks,
          score: rc.score,
          examCategory: rc.examCategory,
          teacherScore: sub.teacherScore,
        })
      : null;

    if (parsedInput !== null) {
      if (!Number.isFinite(parsedInput) || parsedInput < 0) {
        res.status(400).json({ error: 'Invalid numeric score (must be non-negative).' });
        return;
      }
      if (hasWrittenInput && breakdown) {
        if (parsedInput > breakdown.descriptiveMaxMarks + 0.001) {
          res.status(400).json({
            error: `Written marks (${parsedInput}) cannot exceed descriptive max marks (${breakdown.descriptiveMaxMarks}).`,
          });
          return;
        }
      } else if (rc && rc.maxMarks > 0 && parsedInput > rc.maxMarks + 0.001) {
        res.status(400).json({
          error: `Total marks (${parsedInput}) cannot exceed test max marks (${rc.maxMarks}).`,
        });
        return;
      } else if (parsedInput > 1000) {
        res.status(400).json({ error: 'Invalid numeric score (must be between 0 and 1000).' });
        return;
      }
    }

    const cleanRemarks =
      teacherRemarks !== undefined ? String(teacherRemarks).trim().slice(0, 1000) || null : sub.teacherRemarks;

    const result = await prisma.$transaction(async (tx) => {
      let nextTeacherScore: number | null = parsedInput !== null ? roundScore(parsedInput) : null;
      let updatedReportCard: { id: string; score: number; accuracy: number; facultyGrading: any } | null = null;

      if (rc && breakdown) {
        const existingBj =
          rc.breakdownJson && typeof rc.breakdownJson === 'object'
            ? { ...(rc.breakdownJson as Record<string, any>) }
            : {};
        const prevAwardedWrittenXp = Number(existingBj.facultyGrading?.awardedWrittenXp) || 0;

        if (parsedInput === null) {
          delete existingBj.facultyGrading;
          const restoredScore = breakdown.hasObjective ? breakdown.objectiveScore : 0;
          const restoredAccuracy = breakdown.hasObjective ? breakdown.objectiveAccuracy : 0;

          await tx.reportCard.update({
            where: { id: rc.id },
            data: {
              score: restoredScore,
              accuracy: restoredAccuracy,
              breakdownJson: existingBj as any,
            },
          });

          if (prevAwardedWrittenXp > 0) {
            const owner = await tx.user.findUnique({ where: { id: rc.userId }, select: { totalXp: true } });
            if (owner) {
              await tx.user.update({
                where: { id: rc.userId },
                data: { totalXp: Math.max(0, owner.totalXp - prevAwardedWrittenXp) },
              });
            }
          }

          updatedReportCard = {
            id: rc.id,
            score: restoredScore,
            accuracy: restoredAccuracy,
            facultyGrading: null,
          };
        } else {
          const reviewed = computePostFacultyReviewMetrics({
            breakdown,
            writtenScore: hasWrittenInput ? parsedInput : undefined,
            teacherScore: hasWrittenInput ? undefined : parsedInput,
            hasWrittenInput,
          });
          nextTeacherScore = reviewed.totalScore;
          existingBj.facultyGrading = reviewed.facultyGrading;

          await tx.reportCard.update({
            where: { id: rc.id },
            data: {
              score: reviewed.totalScore,
              accuracy: reviewed.updatedAccuracy,
              breakdownJson: existingBj as any,
            },
          });

          const xpDelta = reviewed.awardedWrittenXp - prevAwardedWrittenXp;
          if (xpDelta !== 0) {
            const owner = await tx.user.findUnique({ where: { id: rc.userId }, select: { totalXp: true } });
            if (owner) {
              await tx.user.update({
                where: { id: rc.userId },
                data: { totalXp: Math.max(0, owner.totalXp + xpDelta) },
              });
            }
          }

          updatedReportCard = {
            id: rc.id,
            score: reviewed.totalScore,
            accuracy: reviewed.updatedAccuracy,
            facultyGrading: reviewed.facultyGrading,
          };
        }
      }

      const updatedSub = await tx.answerSheetSubmission.update({
        where: { id: sub.id },
        data: {
          teacherScore: nextTeacherScore,
          teacherRemarks: cleanRemarks,
          reviewedById: reviewer.id,
          reviewedAt: new Date(),
        },
      });

      return { updatedSub, updatedReportCard };
    });

    clearOfficialTestsCache();
    invalidateLeaderboardCache();

    res.json({
      success: true,
      submission: {
        id: result.updatedSub.id,
        teacherScore: result.updatedSub.teacherScore,
        teacherRemarks: result.updatedSub.teacherRemarks,
        reviewedAt: result.updatedSub.reviewedAt?.toISOString() || null,
      },
      reportCard: result.updatedReportCard,
    });
  } catch (err) {
    console.error('Error saving faculty review:', err);
    res.status(500).json({ error: 'Failed to save marks and remarks.' });
  }
});

// ─── 10. Upload Checked Answer Sheet (Chunked, ADMIN & TEACHER ONLY) ───
const CHECKED_FILE_KEY = 'checked_sheet';

router.post('/:id/checked-part', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const reviewer = req.user!;
    const subId = String(req.params.id || '').trim();
    const sub = await prisma.answerSheetSubmission.findUnique({ where: { id: subId } });
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }

    const { fileName, mimeType, chunkIndex, totalChunks, chunkBase64 } = req.body || {};
    const cleanMime = String(mimeType || '').toLowerCase().trim();
    if (!ALLOWED_MIME_TYPES.has(cleanMime)) {
      res.status(400).json({ error: 'Only PDF, JPEG, PNG, or WebP files are allowed for checked sheets.' });
      return;
    }

    const parsedIdx = Number(chunkIndex);
    const parsedTotal = Number(totalChunks);
    if (!Number.isInteger(parsedIdx) || !Number.isInteger(parsedTotal) || parsedIdx < 0 || parsedTotal < 1 || parsedIdx >= parsedTotal || parsedTotal > 30) {
      res.status(400).json({ error: 'Invalid chunk index or total chunks.' });
      return;
    }

    const rawB64 = String(chunkBase64 || '').replace(/^data:[^;]+;base64,/, '');
    if (!rawB64) {
      res.status(400).json({ error: 'Empty chunk payload.' });
      return;
    }
    const buffer = Buffer.from(rawB64, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_CHUNK_BYTES) {
      res.status(400).json({ error: 'Chunk size exceeds allowed limit.' });
      return;
    }
    if (parsedIdx === 0 && !validateMagicBytes(buffer, cleanMime)) {
      res.status(400).json({ error: 'File content does not match the declared PDF/image format.' });
      return;
    }

    const safeName = String(fileName || 'checked_sheet.pdf')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 90) || 'checked_sheet.pdf';

    if (parsedIdx === 0) {
      await prisma.answerSheetChunk.deleteMany({
        where: { submissionId: sub.id, fileKey: CHECKED_FILE_KEY },
      });
    }

    await prisma.answerSheetChunk.upsert({
      where: {
        submissionId_fileKey_chunkIndex: {
          submissionId: sub.id,
          fileKey: CHECKED_FILE_KEY,
          chunkIndex: parsedIdx,
        },
      },
      update: {
        fileName: safeName,
        mimeType: cleanMime,
        totalChunks: parsedTotal,
        data: buffer,
      },
      create: {
        submissionId: sub.id,
        fileKey: CHECKED_FILE_KEY,
        fileName: safeName,
        mimeType: cleanMime,
        pageOrder: 0,
        chunkIndex: parsedIdx,
        totalChunks: parsedTotal,
        data: buffer,
      },
    });

    const receivedChunks = await prisma.answerSheetChunk.findMany({
      where: { submissionId: sub.id, fileKey: CHECKED_FILE_KEY },
      orderBy: { chunkIndex: 'asc' },
    });

    if (receivedChunks.length < parsedTotal) {
      res.json({ success: true, completed: false, received: receivedChunks.length, totalChunks: parsedTotal });
      return;
    }

    const contiguous =
      receivedChunks.length === parsedTotal &&
      receivedChunks.every((c, idx) => c.chunkIndex === idx && c.totalChunks === parsedTotal);
    if (!contiguous) {
      res.status(400).json({ error: 'Incomplete or mismatched checked-sheet chunks. Please re-upload.' });
      return;
    }

    const fullBuffer = Buffer.concat(receivedChunks.map((c) => Buffer.from(c.data)));
    if (fullBuffer.length > MAX_TOTAL_BYTES) {
      res.status(400).json({ error: 'Checked sheet exceeds 25 MB maximum size.' });
      return;
    }
    if (!validateMagicBytes(fullBuffer, cleanMime)) {
      res.status(400).json({ error: 'Assembled checked sheet failed format verification.' });
      return;
    }

    const ghUpload = await uploadToGitHubAnswerSheets(sub.id, safeName, fullBuffer, `checked_${Date.now()}`);
    const checkedMeta = {
      fileKey: CHECKED_FILE_KEY,
      fileName: safeName,
      mimeType: cleanMime,
      sizeBytes: fullBuffer.length,
      uploadedAt: new Date().toISOString(),
      uploadedByName: reviewer.name || 'Faculty',
      storageType: ghUpload.ok ? 'github' : 'db_chunks',
      ...(ghUpload.ok ? { githubPath: ghUpload.githubPath, githubBranch: ghUpload.githubBranch } : {}),
    };

    await prisma.answerSheetSubmission.update({
      where: { id: sub.id },
      data: {
        checkedFileJson: checkedMeta as any,
        reviewedById: sub.reviewedById || reviewer.id,
        reviewedAt: sub.reviewedAt || new Date(),
      },
    });

    if (ghUpload.ok) {
      await prisma.answerSheetChunk.deleteMany({
        where: { submissionId: sub.id, fileKey: CHECKED_FILE_KEY },
      });
    }

    res.json({
      success: true,
      completed: true,
      checkedFile: formatCheckedFileSummary(checkedMeta),
    });
  } catch (err) {
    console.error('Error uploading checked answer sheet part:', err);
    res.status(500).json({ error: 'Failed to upload checked answer sheet.' });
  }
});

// ─── 11. Remove Checked Answer Sheet (ADMIN & TEACHER ONLY) ───
router.delete('/:id/checked', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const subId = String(req.params.id || '').trim();
    const sub = await prisma.answerSheetSubmission.findUnique({ where: { id: subId }, select: { id: true } });
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }

    await Promise.all([
      prisma.answerSheetChunk.deleteMany({
        where: { submissionId: sub.id, fileKey: CHECKED_FILE_KEY },
      }),
      prisma.answerSheetSubmission.update({
        where: { id: sub.id },
        data: { checkedFileJson: Prisma.DbNull },
      }),
    ]);

    res.json({ success: true });
  } catch (err) {
    console.error('Error deleting checked answer sheet:', err);
    res.status(500).json({ error: 'Failed to remove checked answer sheet.' });
  }
});

// ─── 12. Stream Checked Answer Sheet (Owner Student OR Teacher/Admin ONLY) ───
router.get('/:id/checked-file', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!isDbConfigured || !prisma || !req.user) {
    res.status(503).json({ error: 'Database not connected.' });
    return;
  }
  try {
    const subId = String(req.params.id || '').trim();
    const sub = await prisma.answerSheetSubmission.findUnique({
      where: { id: subId },
      select: { id: true, userId: true, checkedFileJson: true },
    });
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }

    const isOwner = sub.userId === req.user.id;
    const isStaff = isTeacherOrAdminUser(req.user);
    if (!isOwner && !isStaff) {
      res.status(403).json({ error: 'Forbidden. You can only view your own checked answer sheet.' });
      return;
    }

    const meta = (sub.checkedFileJson || null) as any;
    if (!meta || !meta.fileName) {
      res.status(404).json({ error: 'Checked answer sheet has not been uploaded yet.' });
      return;
    }

    let fileBuffer: Buffer | null = null;
    if (meta.storageType === 'github' && meta.githubPath && meta.githubBranch) {
      fileBuffer = await fetchFromGitHubAnswerSheets(meta.githubPath, meta.githubBranch);
    }
    if (!fileBuffer) {
      const chunks = await prisma.answerSheetChunk.findMany({
        where: { submissionId: sub.id, fileKey: CHECKED_FILE_KEY },
        orderBy: { chunkIndex: 'asc' },
      });
      if (chunks.length > 0) {
        fileBuffer = Buffer.concat(chunks.map((c) => Buffer.from(c.data)));
      }
    }

    if (!fileBuffer) {
      res.status(404).json({ error: 'Checked sheet file bytes could not be retrieved.' });
      return;
    }

    res.setHeader('Content-Type', meta.mimeType || 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${meta.fileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.send(fileBuffer);
  } catch (err) {
    console.error('Error streaming checked answer sheet:', err);
    res.status(500).json({ error: 'Failed to load checked answer sheet.' });
  }
});

export default router;
