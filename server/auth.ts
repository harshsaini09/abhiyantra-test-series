import { Router, Request, Response, NextFunction } from 'express';
import { OAuth2Client } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { prisma, isDbConfigured } from './db.js';
import { normalizeAcademicClass } from './academicClasses.js';

const router = Router();

const GOOGLE_CLIENT_ID =
  process.env.GOOGLE_CLIENT_ID ||
  process.env.VITE_GOOGLE_CLIENT_ID ||
  '465825980892-br7qtrba4jqeun05hkcsc2oq9ku1f3ef.apps.googleusercontent.com';
export const JWT_SECRET =
  process.env.JWT_SECRET ||
  crypto
    .createHmac('sha256', process.env.DATABASE_URL || crypto.randomBytes(32).toString('hex'))
    .update('abhiyantra-jwt-key-v2')
    .digest('hex');
const MASTER_ADMIN_EMAIL = (process.env.MASTER_ADMIN_EMAIL || 'harshsaini0912@gmail.com').toLowerCase().trim();
export const isMasterAdminEmail = (email?: string | null): boolean => {
  if (!email) return false;
  const clean = email.toLowerCase().trim();
  return clean === MASTER_ADMIN_EMAIL || clean === 'harshsaini0912@gmail.com';
};
export function isStaffUser(user?: Pick<AuthUser, 'role' | 'email'> | null): boolean {
  if (!user) return false;
  return user.role === 'ADMIN' || user.role === 'TEACHER' || isMasterAdminEmail(user.email);
}
const ALLOWED_GATE_PAPERS = new Set(['DA', 'AE', 'CE', 'CS', 'ME', 'EE', 'EC', 'PI', 'XE']);
const oauthClient = new OAuth2Client(GOOGLE_CLIENT_ID);

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
  role?: 'STUDENT' | 'TEACHER' | 'ADMIN' | string;
  targetExam?: 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER' | 'SKILLS' | null;
  gateSubject?: string | null;
  academicClass?: string | null;
  hasCompletedTrackOnboarding?: boolean;
  isSubscribed?: boolean;
  subscriptionTier?: string | null;
  subscriptionUntil?: string | null;
  rankPushAccess?: boolean;
  rankPushUntil?: string | null;
  githubStudentRepo?: string | null;
  isPreview?: boolean;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

// ─── Token Sign & Verify Helpers ───
export function signUserToken(user: AuthUser): string {
  // Keep JWT small (<4KB cookie limit): never embed base64 data URLs inside JWT claims.
  const tokenAvatarUrl =
    user.avatarUrl && !user.avatarUrl.startsWith('data:') && user.avatarUrl.length <= 500
      ? user.avatarUrl
      : null;
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: tokenAvatarUrl,
      role: user.role || (isMasterAdminEmail(user.email) ? 'ADMIN' : 'STUDENT'),
      targetExam: user.targetExam || null,
      gateSubject: user.gateSubject || null,
      academicClass: user.academicClass || null,
      hasCompletedTrackOnboarding: Boolean(user.hasCompletedTrackOnboarding),
    },
    JWT_SECRET,
    { expiresIn: '30d' }
  );
}

function attachSessionTokenCookie(res: Response, user: AuthUser): string {
  const updatedToken = signUserToken(user);
  res.cookie('token', updatedToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
  res.setHeader('x-auth-token', updatedToken);
  return updatedToken;
}

const LIVE_AUTH_CACHE_TTL_MS = 45 * 1000;
const MAX_LIVE_AUTH_CACHE_ENTRIES = 500;
const liveAuthCache = new Map<string, { user: AuthUser | null; ts: number }>();
const userIdToEmailCache = new Map<string, string>();

export function invalidateLiveAuthUserCache(emailOrId?: string | null): void {
  if (!emailOrId) {
    liveAuthCache.clear();
    userIdToEmailCache.clear();
    return;
  }
  const clean = emailOrId.trim();
  const lower = clean.toLowerCase();
  liveAuthCache.delete(lower);
  const mappedEmail = userIdToEmailCache.get(clean);
  if (mappedEmail) {
    liveAuthCache.delete(mappedEmail);
    userIdToEmailCache.delete(clean);
  }
}

function setLiveAuthCache(email: string, user: AuthUser | null): void {
  const key = email.toLowerCase().trim();
  if (liveAuthCache.size >= MAX_LIVE_AUTH_CACHE_ENTRIES && !liveAuthCache.has(key)) {
    const oldest = liveAuthCache.keys().next().value;
    if (oldest !== undefined) liveAuthCache.delete(oldest);
  }
  liveAuthCache.set(key, { user, ts: Date.now() });
  if (user?.id) {
    if (userIdToEmailCache.size >= MAX_LIVE_AUTH_CACHE_ENTRIES && !userIdToEmailCache.has(user.id)) {
      const oldestId = userIdToEmailCache.keys().next().value;
      if (oldestId !== undefined) userIdToEmailCache.delete(oldestId);
    }
    userIdToEmailCache.set(user.id, key);
  }
}

function refreshDynamicSubscription(user: AuthUser): AuthUser {
  const isSubActive = Boolean(
    user.isSubscribed &&
      (!user.subscriptionUntil || new Date(user.subscriptionUntil).getTime() > Date.now())
  );
  const isRankPushActive = Boolean(
    user.rankPushAccess &&
      (!user.rankPushUntil || new Date(user.rankPushUntil).getTime() > Date.now())
  );
  if (isSubActive === Boolean(user.isSubscribed) && isRankPushActive === Boolean(user.rankPushAccess)) {
    return user;
  }
  return { ...user, isSubscribed: isSubActive, rankPushAccess: isRankPushActive };
}

export async function resolveLiveAuthUser(
  tokenUser: AuthUser | null,
  options?: { forceFresh?: boolean }
): Promise<AuthUser | null> {
  if (!tokenUser) return null;
  if (isDbConfigured && prisma) {
    const emailKey = tokenUser.email.toLowerCase().trim();
    if (!options?.forceFresh) {
      const cached = liveAuthCache.get(emailKey);
      if (cached && Date.now() - cached.ts < LIVE_AUTH_CACHE_TTL_MS) {
        return cached.user ? refreshDynamicSubscription({ ...cached.user }) : null;
      }
    }

    try {
      const dbUser = await prisma.user.findUnique({
        where: { email: emailKey },
        select: {
          id: true,
          email: true,
          name: true,
          avatarUrl: true,
          role: true,
          targetExam: true,
          gateSubject: true,
          academicClass: true,
          hasCompletedTrackOnboarding: true,
          isSubscribed: true,
          subscriptionTier: true,
          subscriptionUntil: true,
          rankPushAccess: true,
          rankPushUntil: true,
          githubStudentRepo: true,
        },
      });
      if (dbUser) {
        const isSubActive = Boolean(
          dbUser.isSubscribed &&
            (!dbUser.subscriptionUntil || new Date(dbUser.subscriptionUntil) > new Date())
        );
        const isRankPushActive = Boolean(
          dbUser.rankPushAccess &&
            (!dbUser.rankPushUntil || new Date(dbUser.rankPushUntil) > new Date())
        );
        const resolved: AuthUser = {
          ...tokenUser,
          id: dbUser.id,
          email: dbUser.email,
          name: dbUser.name || tokenUser.name,
          avatarUrl: dbUser.avatarUrl !== undefined ? dbUser.avatarUrl : (tokenUser.avatarUrl ?? null),
          role: isMasterAdminEmail(dbUser.email) ? 'ADMIN' : ((dbUser.role as any) || tokenUser.role),
          targetExam: (dbUser.targetExam as any) || null,
          gateSubject: dbUser.gateSubject || null,
          academicClass: dbUser.academicClass || null,
          hasCompletedTrackOnboarding: Boolean(dbUser.hasCompletedTrackOnboarding),
          isSubscribed: isSubActive,
          subscriptionTier: dbUser.subscriptionTier,
          subscriptionUntil: dbUser.subscriptionUntil?.toISOString() || null,
          rankPushAccess: isRankPushActive,
          rankPushUntil: dbUser.rankPushUntil?.toISOString() || null,
          githubStudentRepo: dbUser.githubStudentRepo ?? null,
        };
        setLiveAuthCache(emailKey, resolved);
        return resolved;
      }
      // User no longer exists in DB — reject stale JWT
      setLiveAuthCache(emailKey, null);
      return null;
    } catch {
      return null;
    }
  }
  return tokenUser;
}

export function verifyUserToken(token: string): AuthUser | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as AuthUser;
    return decoded;
  } catch {
    return null;
  }
}

export interface AnswerSheetHandoffPayload {
  purpose: 'ANSWER_SHEET_HANDOFF';
  submissionId: string;
  reportCardId: string;
  userId: string;
}

export function signAnswerSheetHandoffToken(
  payload: Omit<AnswerSheetHandoffPayload, 'purpose'>,
  expiresInSeconds: number
): string {
  const ttl = Math.max(60, Math.min(7200, Math.floor(expiresInSeconds)));
  return jwt.sign(
    {
      purpose: 'ANSWER_SHEET_HANDOFF',
      submissionId: payload.submissionId,
      reportCardId: payload.reportCardId,
      userId: payload.userId,
    },
    JWT_SECRET,
    { expiresIn: ttl }
  );
}

export function verifyAnswerSheetHandoffToken(token: string): AnswerSheetHandoffPayload | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    if (decoded && decoded.purpose === 'ANSWER_SHEET_HANDOFF' && decoded.submissionId && decoded.userId) {
      return decoded as AnswerSheetHandoffPayload;
    }
    return null;
  } catch {
    return null;
  }
}

// Admin-only Student Preview Mode helper (never honored for TEACHER or STUDENT, and never on /api/auth/me)
export function applyAdminStudentPreview(liveUser: AuthUser | null, req: Request): AuthUser | null {
  if (!liveUser) return null;
  const baseUser: AuthUser = {
    ...liveUser,
    role: isMasterAdminEmail(liveUser.email) ? 'ADMIN' : liveUser.role,
  };
  const viewAs = String(req.headers['x-admin-view-as'] || '').toUpperCase();
  const fullPath = `${req.baseUrl || ''}${req.path || ''}` || req.originalUrl || '';
  const isAuthMe = fullPath.startsWith('/api/auth/me') || fullPath.startsWith('/auth/me');
  if (baseUser.role === 'ADMIN' && viewAs === 'STUDENT' && !isAuthMe) {
    const previewExamRaw = String(req.headers['x-preview-exam'] || 'GATE').toUpperCase();
    const previewExam = ['GATE', 'JEE_MAINS', 'IIT_JAM', 'OTHER', 'SKILLS'].includes(previewExamRaw)
      ? previewExamRaw
      : 'GATE';
    const previewGatePaperRaw = String(req.headers['x-preview-gate-paper'] || 'DA').toUpperCase();
    const previewGatePaper = ['DA', 'AE', 'CE'].includes(previewGatePaperRaw) ? previewGatePaperRaw : 'DA';
    const previewClassRaw = String(req.headers['x-preview-class'] || 'CLASS_12').toUpperCase();
    const previewPro = String(req.headers['x-preview-pro'] || 'false').toLowerCase() === 'true';
    const previewRankPush = String(req.headers['x-preview-rank-push'] || 'false').toLowerCase() === 'true';

    const dualBoardClass =
      previewExam === 'JEE_MAINS' && ['CLASS_11', 'CLASS_12'].includes(previewClassRaw) ? previewClassRaw : null;

    return {
      ...baseUser,
      role: 'STUDENT',
      email: 'student-preview@abhiyantra.in',
      targetExam: previewExam as AuthUser['targetExam'],
      gateSubject: previewExam === 'GATE' ? previewGatePaper : null,
      academicClass: previewExam === 'OTHER' ? previewClassRaw : dualBoardClass,
      hasCompletedTrackOnboarding: true,
      isSubscribed: previewPro,
      subscriptionTier: !previewPro
        ? null
        : previewExam === 'IIT_JAM'
        ? 'jam-lectures-combo-pass'
        : previewExam === 'JEE_MAINS'
        ? 'jee-complete-pass'
        : previewExam === 'OTHER'
        ? previewClassRaw === 'CLASS_10'
          ? 'class-10-pass'
          : 'class-12-pcm-pass'
        : previewExam === 'SKILLS'
        ? 'skill-pro'
        : 'gate-complete-pass',
      rankPushAccess: previewExam === 'GATE' && previewRankPush,
      rankPushUntil: null,
      isPreview: true,
    };
  }
  return baseUser;
}

// ─── Authentication Middleware ───
export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const token = req.cookies?.token || (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);

  if (token) {
    const tokenUser = verifyUserToken(token);
    if (tokenUser) {
      const liveUser = await resolveLiveAuthUser(tokenUser);
      if (liveUser) {
        req.user = applyAdminStudentPreview(liveUser, req)!;
        next();
        return;
      }
    }
  }

  res.status(401).json({ error: 'Authentication required. Please sign in.' });
}

export async function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  await requireAuth(req, res, () => {
    const user = req.user;
    if (user && (user.role === 'ADMIN' || isMasterAdminEmail(user.email))) {
      next();
    } else {
      res.status(403).json({ error: 'Access denied. Master Admin privileges required.' });
    }
  });
}

export function isTeacherOrAdminUser(user?: AuthUser | null): boolean {
  if (!user) return false;
  return (
    user.role === 'ADMIN' ||
    user.role === 'TEACHER' ||
    isMasterAdminEmail(user.email)
  );
}

export async function requireTeacherOrAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  await requireAuth(req, res, () => {
    const user = req.user;
    if (isTeacherOrAdminUser(user)) {
      next();
    } else {
      res.status(403).json({ error: 'Access denied. Teacher or Admin privileges required.' });
    }
  });
}

// ─── 1. Google OAuth Sign-In / Token Verification ───
router.post('/google', async (req: Request, res: Response): Promise<void> => {
  try {
    const { credential, utmSource, utmMedium, utmCampaign } = req.body || {};
    const cleanUtm = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 100) : null);
    const reqUtmSource = cleanUtm(utmSource);
    const reqUtmMedium = cleanUtm(utmMedium);
    const reqUtmCampaign = cleanUtm(utmCampaign);
    if (!credential) {
      res.status(400).json({ error: 'Missing Google credential.' });
      return;
    }

    let payload: {
      sub: string;
      email?: string;
      name?: string;
      picture?: string;
    } | undefined;

    // Verify token strictly using OAuth2Client
    if (!GOOGLE_CLIENT_ID) {
      res.status(500).json({ error: 'Server configuration error: GOOGLE_CLIENT_ID is missing.' });
      return;
    }
    try {
      const ticket = await oauthClient.verifyIdToken({
        idToken: credential,
        audience: GOOGLE_CLIENT_ID,
      });
      payload = ticket.getPayload();
    } catch (verifyErr) {
      console.warn('verifyIdToken failed:', verifyErr);
      res.status(401).json({ error: 'Invalid or expired Google token.' });
      return;
    }

    if (!payload || !payload.email || !payload.sub) {
      res.status(401).json({ error: 'Invalid Google credential payload.' });
      return;
    }

    const email = payload.email.toLowerCase().trim();
    const name = payload.name || email.split('@')[0];
    const avatarUrl = payload.picture || null;
    const googleId = payload.sub;

    let user: AuthUser;

    // Upsert user in PostgreSQL if database is connected
    const isAdminUser = isMasterAdminEmail(email);

    if (isDbConfigured && prisma) {
      try {
        const existingUtm = await prisma.user.findUnique({
          where: { email },
          select: { utmSource: true, utmMedium: true, utmCampaign: true },
        });
        const shouldBackfillUtm = Boolean(
          existingUtm && !existingUtm.utmSource && (reqUtmSource || reqUtmMedium || reqUtmCampaign)
        );
        const dbUser = await prisma.user.upsert({
          where: { email },
          update: {
            name,
            avatarUrl,
            googleId,
            ...(isAdminUser ? { role: 'ADMIN' } : {}),
            ...(shouldBackfillUtm
              ? {
                  utmSource: reqUtmSource,
                  utmMedium: reqUtmMedium,
                  utmCampaign: reqUtmCampaign,
                }
              : {}),
          },
          create: {
            googleId,
            email,
            name,
            avatarUrl,
            role: isAdminUser ? 'ADMIN' : 'STUDENT',
            utmSource: reqUtmSource,
            utmMedium: reqUtmMedium,
            utmCampaign: reqUtmCampaign,
          },
        });
        const isSubActive = Boolean(
          dbUser.isSubscribed &&
          (!dbUser.subscriptionUntil || new Date(dbUser.subscriptionUntil) > new Date())
        );
        const isRankPushActive = Boolean(
          (dbUser as any).rankPushAccess &&
          (!(dbUser as any).rankPushUntil || new Date((dbUser as any).rankPushUntil) > new Date())
        );
        user = {
          id: dbUser.id,
          email: dbUser.email,
          name: dbUser.name,
          avatarUrl: dbUser.avatarUrl,
          role: dbUser.role || (isAdminUser ? 'ADMIN' : 'STUDENT'),
          targetExam: (dbUser as any).targetExam || null,
          gateSubject: (dbUser as any).gateSubject || null,
          academicClass: (dbUser as any).academicClass || null,
          hasCompletedTrackOnboarding: Boolean((dbUser as any).hasCompletedTrackOnboarding),
          isSubscribed: isSubActive,
          subscriptionTier: dbUser.subscriptionTier,
          subscriptionUntil: dbUser.subscriptionUntil?.toISOString() || null,
          rankPushAccess: isRankPushActive,
          rankPushUntil: (dbUser as any).rankPushUntil?.toISOString() || null,
          githubStudentRepo: dbUser.githubStudentRepo ?? null,
        };
        setLiveAuthCache(email, user);
      } catch (dbErr) {
        console.error('Database user upsert error:', dbErr);
        res.status(503).json({ error: 'Database error during sign in. Please try again.' });
        return;
      }
    } else {
      user = {
        id: `usr_${googleId.slice(0, 16)}`,
        email,
        name,
        avatarUrl,
        role: isAdminUser ? 'ADMIN' : 'STUDENT',
      };
    }

    // Generate signed JWT
    const token = signUserToken(user);

    // Set signed httpOnly cookie (secure in production, lax sameSite)
    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
    });

    res.json({
      success: true,
      user,
      token, // Also return token for clients that store in auth header
    });
  } catch (error) {
    console.error('Google Auth error:', error);
    res.status(500).json({ error: 'Failed to process Google sign in.' });
  }
});

// ─── 2. Get Current Authenticated User (GET /api/auth/me) ───
router.get('/me', async (req: Request, res: Response): Promise<void> => {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const token = req.cookies?.token || (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);

    if (!token) {
      res.json({ user: null });
      return;
    }

    const decoded = verifyUserToken(token);
    if (!decoded) {
      res.json({ user: null });
      return;
    }

    const liveUser = await resolveLiveAuthUser(decoded, {
      forceFresh: req.query.fresh === '1',
    });
    res.status(200).json({ user: liveUser });
  } catch (error) {
    console.error('Auth /me error:', error);
    res.status(200).json({ user: null });
  }
});

// ─── 3. Logout (POST /api/auth/logout) ───
router.post('/logout', (_req: Request, res: Response): void => {
  res.clearCookie('token', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  });
  res.json({ success: true, message: 'Logged out successfully.' });
});

// ─── 4. Update Target Examination & Academic Class Onboarding ───
const ALLOWED_TARGET_EXAMS = new Set(['GATE', 'JEE_MAINS', 'IIT_JAM', 'OTHER', 'SKILLS']);

const handleUpdateTargetExam = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user;
    if (!user || !user.email) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    const { targetExam, gateSubject, academicClass: rawAcademicClass, includeSkills } = req.body || {};

    let requestedExam: 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER' | 'SKILLS' | undefined;
    if (targetExam !== undefined && targetExam !== null && targetExam !== '') {
      if (!ALLOWED_TARGET_EXAMS.has(String(targetExam))) {
        res.status(400).json({ error: 'Invalid targetExam. Must be "GATE", "JEE_MAINS", "IIT_JAM", "OTHER", or "SKILLS".' });
        return;
      }
      requestedExam = targetExam as 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER' | 'SKILLS';
    }

    let requestedClass: string | null = null;
    if (rawAcademicClass !== undefined && rawAcademicClass !== null && rawAcademicClass !== '') {
      requestedClass = normalizeAcademicClass(rawAcademicClass, false);
      if (!requestedClass) {
        res.status(400).json({ error: 'Invalid academicClass. Select Class 8–12 or B.Tech.' });
        return;
      }
    }

    let resolvedGateSubject =
      requestedExam === 'GATE' && gateSubject ? String(gateSubject).trim().toUpperCase() : null;
    if (resolvedGateSubject && !ALLOWED_GATE_PAPERS.has(resolvedGateSubject)) {
      res.status(400).json({ error: 'Invalid GATE paper code.' });
      return;
    }

    let finalTargetExam: any = requestedExam ?? user.targetExam ?? null;
    let finalGateSubject: string | null = resolvedGateSubject ?? user.gateSubject ?? null;
    let finalAcademicClass: string | null = requestedClass ?? user.academicClass ?? null;

    if (isDbConfigured && prisma) {
      const existingUser = await prisma.user.findUnique({ where: { email: user.email } });
      if (existingUser) {
        const isStaff = existingUser.role === 'ADMIN' || existingUser.role === 'TEACHER' || isMasterAdminEmail(user.email);

        // Lock 1: Competitive exam & GATE branch isolation for students
        // Allow 1-time upgrade from OTHER/SKILLS -> GATE/JEE_MAINS (so Board-only users can add JEE later),
        // but strictly forbid switching GATE <-> JEE_MAINS or changing GATE branches.
        if (requestedExam) {
          const prevExam = existingUser.targetExam;
          const isCompetitiveSwitch =
            (prevExam === 'GATE' || prevExam === 'JEE_MAINS' || prevExam === 'IIT_JAM') && prevExam !== requestedExam;
          const isLockedNonCompetitiveChange =
            prevExam &&
            prevExam !== requestedExam &&
            prevExam !== 'OTHER' &&
            prevExam !== 'SKILLS';
          if (!isStaff && (isCompetitiveSwitch || isLockedNonCompetitiveChange)) {
            res.status(403).json({
              error: `Your target examination is locked to ${prevExam}. Students cannot switch competitive exam tracks.`,
              targetExam: prevExam,
              gateSubject: existingUser.gateSubject || null,
            });
            return;
          }
          // Prevent downgrading competitive lock back to OTHER/SKILLS if competitive already set
          if (!isStaff && (prevExam === 'GATE' || prevExam === 'JEE_MAINS') && (requestedExam === 'OTHER' || requestedExam === 'SKILLS')) {
            res.status(403).json({
              error: `Your competitive track is locked to ${prevExam}. Use academicClass to add your School/College class.`,
            });
            return;
          }
          finalTargetExam = requestedExam;
        } else {
          finalTargetExam = existingUser.targetExam || (requestedClass ? 'OTHER' : includeSkills ? 'SKILLS' : null);
        }

        const existingBranch = existingUser.gateSubject || null;
        if (!isStaff && finalTargetExam === 'GATE' && existingBranch && resolvedGateSubject && existingBranch !== resolvedGateSubject) {
          res.status(403).json({
            error: `Your GATE paper is locked to ${existingBranch}. Students cannot switch GATE branches.`,
            targetExam: finalTargetExam,
            gateSubject: existingBranch,
          });
          return;
        }
        if (finalTargetExam === 'GATE') {
          finalGateSubject = resolvedGateSubject || existingBranch;
          if (!finalGateSubject && !isStaff) {
            res.status(400).json({ error: 'Please select your enrolled GATE paper branch (e.g. DA, AE, CE).' });
            return;
          }
        } else {
          finalGateSubject = null;
        }

        // Lock 2: Academic Class segregation lock for students (1-time selection)
        const existingClass = existingUser.academicClass || null;
        if (!isStaff && existingClass && requestedClass && existingClass !== requestedClass) {
          res.status(403).json({
            error: `Your School/College class is locked to ${existingClass}. Students cannot switch classes.`,
            academicClass: existingClass,
          });
          return;
        }
        finalAcademicClass = requestedClass || existingClass;

        if (!finalTargetExam && !finalAcademicClass && !includeSkills) {
          res.status(400).json({ error: 'Please select at least one study track or class.' });
          return;
        }

        await prisma.user.update({
          where: { email: user.email },
          data: {
            targetExam: finalTargetExam,
            gateSubject: finalGateSubject,
            academicClass: finalAcademicClass,
            hasCompletedTrackOnboarding: true,
          },
        });
        invalidateLiveAuthUserCache(user.email);

        // If student opted into Skill Courses alongside School/Competitive, auto-enroll only if starter course is free
        if (includeSkills) {
          const starterCourse =
            (await prisma.course.findFirst({ where: { slug: 'python-basic', isPublished: true, isFree: true }, select: { id: true } })) ||
            (await prisma.course.findFirst({ where: { track: 'SKILL', isPublished: true, isFree: true }, select: { id: true } }));
          if (starterCourse) {
            await prisma.courseEnrollment.upsert({
              where: { userId_courseId: { userId: existingUser.id, courseId: starterCourse.id } },
              update: {},
              create: { userId: existingUser.id, courseId: starterCourse.id },
            });
          }
        }
      }
    } else if (finalTargetExam === 'GATE' && !finalGateSubject && !isTeacherOrAdminUser(user)) {
      res.status(400).json({ error: 'Please select your enrolled GATE paper branch.' });
      return;
    }

    const updatedToken = attachSessionTokenCookie(res, {
      ...user,
      targetExam: finalTargetExam,
      gateSubject: finalGateSubject,
      academicClass: finalAcademicClass,
      hasCompletedTrackOnboarding: true,
    });

    res.json({
      success: true,
      message: 'Student focus preferences saved.',
      targetExam: finalTargetExam,
      gateSubject: finalGateSubject,
      academicClass: finalAcademicClass,
      hasCompletedTrackOnboarding: true,
      token: updatedToken,
    });
  } catch (err: any) {
    console.error('Update targetExam/onboarding error:', err);
    res.status(500).json({ error: err.message || 'Failed to save onboarding preferences.' });
  }
};
router.post('/target-exam', requireAuth, handleUpdateTargetExam);
router.patch('/target-exam', requireAuth, handleUpdateTargetExam);
router.post('/onboarding', requireAuth, handleUpdateTargetExam);

// ─── 4b. Self-Service Profile Settings (Name & Avatar ONLY; Email & Role read-only) ───
const MAX_AVATAR_DATA_URL_LENGTH = 220_000;
const ALLOWED_AVATAR_DATA_URL_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;

function sanitizeAvatarInput(raw: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === null || raw === '') return { ok: true, value: null };
  if (typeof raw !== 'string') return { ok: false, error: 'Invalid avatar format.' };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  if (trimmed.startsWith('data:')) {
    if (trimmed.length > MAX_AVATAR_DATA_URL_LENGTH) {
      return { ok: false, error: 'Profile photo is too large. Please upload a smaller image.' };
    }
    if (!ALLOWED_AVATAR_DATA_URL_REGEX.test(trimmed)) {
      return { ok: false, error: 'Only JPEG, PNG, or WebP images are supported.' };
    }
    return { ok: true, value: trimmed };
  }
  if (trimmed.startsWith('https://') && trimmed.length <= 1024) {
    return { ok: true, value: trimmed };
  }
  return { ok: false, error: 'Invalid avatar URL.' };
}

router.patch('/profile', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const authUser = req.user;
    if (!authUser || !authUser.email) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    if (!isDbConfigured || !prisma) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }

    const { name: rawName, avatarUrl: rawAvatar } = req.body || {};
    const updateData: { name?: string; avatarUrl?: string | null } = {};

    if (rawName !== undefined) {
      const cleanName = typeof rawName === 'string' ? rawName.trim().replace(/\s+/g, ' ') : '';
      if (cleanName.length < 2 || cleanName.length > 60) {
        res.status(400).json({ error: 'Display name must be between 2 and 60 characters.' });
        return;
      }
      updateData.name = cleanName;
    }

    if (rawAvatar !== undefined) {
      const sanitized = sanitizeAvatarInput(rawAvatar);
      if (!sanitized.ok) {
        res.status(400).json({ error: sanitized.error });
        return;
      }
      updateData.avatarUrl = sanitized.value;
    }

    if (Object.keys(updateData).length === 0) {
      res.status(400).json({ error: 'No editable profile fields provided.' });
      return;
    }
    if (authUser.isPreview) {
      res.status(403).json({ error: 'Exit Student Preview before modifying profile settings.' });
      return;
    }

    const updatedDbUser = await prisma.user.update({
      where: { id: authUser.id },
      data: updateData,
      select: {
        id: true,
        email: true,
        name: true,
        avatarUrl: true,
        role: true,
        targetExam: true,
        gateSubject: true,
        academicClass: true,
        hasCompletedTrackOnboarding: true,
        isSubscribed: true,
        subscriptionTier: true,
        subscriptionUntil: true,
        githubStudentRepo: true,
      },
    });

    invalidateLiveAuthUserCache(authUser.email);
    const liveUser = await resolveLiveAuthUser(
      {
        ...authUser,
        name: updatedDbUser.name,
        avatarUrl: updatedDbUser.avatarUrl,
      },
      { forceFresh: true }
    );
    const finalUser: AuthUser = liveUser || {
      ...authUser,
      name: updatedDbUser.name,
      avatarUrl: updatedDbUser.avatarUrl,
    };
    const updatedToken = attachSessionTokenCookie(res, finalUser);

    res.json({
      success: true,
      user: finalUser,
      token: updatedToken,
    });
  } catch (err: any) {
    console.error('PATCH /api/auth/profile error:', err);
    res.status(500).json({ error: err?.message || 'Failed to update profile.' });
  }
});

// ─── 4c. Self-Service Study Settings (Switch/Remove Competitive Exam & Edit/Remove School Class) ───
// Preserves subscription fields (isSubscribed, subscriptionTier, subscriptionUntil) untouched.
router.patch('/study-settings', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const authUser = req.user;
    if (!authUser || !authUser.email) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    if (!isDbConfigured || !prisma) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    if (authUser.isPreview) {
      res.status(403).json({ error: 'Exit Student Preview before modifying study settings.' });
      return;
    }

    const existingUser = await prisma.user.findUnique({ where: { id: authUser.id } });
    if (!existingUser) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    const { competitiveTrack, gateSubject, academicClass } = req.body || {};

    let nextAcademicClass: string | null = existingUser.academicClass || null;
    if (academicClass !== undefined) {
      if (academicClass === null || academicClass === '' || academicClass === 'NONE') {
        nextAcademicClass = null;
      } else {
        const normalized = normalizeAcademicClass(academicClass, false);
        if (!normalized) {
          res.status(400).json({ error: 'Invalid academicClass. Select Class 8–12 or B.Tech.' });
          return;
        }
        nextAcademicClass = normalized;
      }
    }

    let nextTargetExam: 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER' | 'SKILLS' | null =
      (existingUser.targetExam as any) || null;
    let nextGateSubject: string | null = existingUser.gateSubject || null;

    if (competitiveTrack !== undefined) {
      if (competitiveTrack === 'NONE' || competitiveTrack === null || competitiveTrack === '') {
        nextTargetExam = nextAcademicClass ? 'OTHER' : 'SKILLS';
        nextGateSubject = null;
      } else if (competitiveTrack === 'JEE_MAINS') {
        nextTargetExam = 'JEE_MAINS';
        nextGateSubject = null;
      } else if (competitiveTrack === 'IIT_JAM') {
        nextTargetExam = 'IIT_JAM';
        nextGateSubject = null;
      } else if (competitiveTrack === 'GATE') {
        const branch = String(gateSubject || existingUser.gateSubject || '').trim().toUpperCase();
        if (!branch || !ALLOWED_GATE_PAPERS.has(branch)) {
          res.status(400).json({ error: 'Please select a valid GATE branch (e.g. DA, AE, CE).' });
          return;
        }
        nextTargetExam = 'GATE';
        nextGateSubject = branch;
      } else {
        res.status(400).json({ error: 'Invalid competitiveTrack. Must be "NONE", "GATE", "JEE_MAINS", or "IIT_JAM".' });
        return;
      }
    } else if (academicClass !== undefined && (!nextTargetExam || nextTargetExam === 'OTHER' || nextTargetExam === 'SKILLS')) {
      nextTargetExam = nextAcademicClass ? 'OTHER' : 'SKILLS';
    }

    await prisma.user.update({
      where: { email: authUser.email },
      data: {
        targetExam: nextTargetExam as any,
        gateSubject: nextGateSubject,
        academicClass: nextAcademicClass,
        hasCompletedTrackOnboarding: true,
      },
    });

    invalidateLiveAuthUserCache(authUser.email);
    const liveUser = await resolveLiveAuthUser(
      {
        ...authUser,
        targetExam: nextTargetExam,
        gateSubject: nextGateSubject,
        academicClass: nextAcademicClass,
        hasCompletedTrackOnboarding: true,
      },
      { forceFresh: true }
    );
    const finalUser: AuthUser = liveUser || {
      ...authUser,
      targetExam: nextTargetExam,
      gateSubject: nextGateSubject,
      academicClass: nextAcademicClass,
      hasCompletedTrackOnboarding: true,
    };
    const updatedToken = attachSessionTokenCookie(res, finalUser);

    res.json({
      success: true,
      user: finalUser,
      token: updatedToken,
    });
  } catch (err: any) {
    console.error('PATCH /api/auth/study-settings error:', err);
    res.status(500).json({ error: err?.message || 'Failed to update study settings.' });
  }
});

// ─── 4. Admin: Get All Users & Roles (GET /api/auth/admin/users) ───
router.get('/admin/users', requireAdmin, async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.json({ success: true, users: [] });
      return;
    }

    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        avatarUrl: true,
        role: true,
        targetExam: true,
        gateSubject: true,
        isSubscribed: true,
        subscriptionTier: true,
        subscriptionUntil: true,
        utmSource: true,
        utmMedium: true,
        utmCampaign: true,
        createdAt: true,
        _count: {
          select: {
            reportCards: true,
            mistakes: true,
            bookmarks: true,
            payments: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ success: true, users });
  } catch (error) {
    console.error('Admin users fetch error:', error);
    res.status(500).json({ error: 'Failed to fetch platform users.' });
  }
});

// ─── 5. Admin: Update User Role (POST /api/auth/admin/users/:id/role) ───
router.post('/admin/users/:id/role', requireAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id || '').trim();
    const { role } = req.body;

    if (!id || !['STUDENT', 'TEACHER', 'ADMIN'].includes(role)) {
      res.status(400).json({ error: 'Valid user ID and role (STUDENT | TEACHER | ADMIN) are required.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not available.' });
      return;
    }

    const targetUser = await prisma.user.findUnique({ where: { id } });
    if (!targetUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    // Safety guard: prevent removing ADMIN role from the primary master email
    if (isMasterAdminEmail(targetUser.email) && role !== 'ADMIN') {
      res.status(400).json({ error: 'Cannot demote a primary master admin account.' });
      return;
    }

    const updatedUser = await prisma.user.update({
      where: { id },
      data: { role },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
      },
    });
    invalidateLiveAuthUserCache(updatedUser.email);

    res.json({
      success: true,
      message: `User role successfully updated to ${role}.`,
      user: updatedUser,
    });
  } catch (error) {
    console.error('Update role error:', error);
    res.status(500).json({ error: 'Failed to update user role.' });
  }
});

export default router;
