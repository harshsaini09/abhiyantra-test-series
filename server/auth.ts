import { Router, Request, Response, NextFunction } from 'express';
import { OAuth2Client } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { prisma, isDbConfigured } from './db.js';

const router = Router();

const GOOGLE_CLIENT_ID =
  process.env.GOOGLE_CLIENT_ID ||
  process.env.VITE_GOOGLE_CLIENT_ID ||
  '465825980892-br7qtrba4jqeun05hkcsc2oq9ku1f3ef.apps.googleusercontent.com';
const JWT_SECRET =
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
  targetExam?: 'GATE' | 'JEE_MAINS' | 'OTHER' | 'SKILLS' | null;
  gateSubject?: string | null;
  isSubscribed?: boolean;
  subscriptionTier?: string | null;
  subscriptionUntil?: string | null;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

// ─── Token Sign & Verify Helpers ───
export function signUserToken(user: AuthUser): string {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      role: user.role || (isMasterAdminEmail(user.email) ? 'ADMIN' : 'STUDENT'),
      targetExam: user.targetExam || null,
      gateSubject: user.gateSubject || null,
    },
    JWT_SECRET,
    { expiresIn: '30d' }
  );
}

export async function resolveLiveAuthUser(tokenUser: AuthUser | null): Promise<AuthUser | null> {
  if (!tokenUser) return null;
  if (isDbConfigured && prisma) {
    try {
      const dbUser = await prisma.user.findUnique({
        where: { email: tokenUser.email },
        select: {
          id: true,
          role: true,
          targetExam: true,
          gateSubject: true,
          isSubscribed: true,
          subscriptionTier: true,
          subscriptionUntil: true,
        },
      });
      if (dbUser) {
        const isSubActive = Boolean(
          dbUser.isSubscribed &&
            (!dbUser.subscriptionUntil || new Date(dbUser.subscriptionUntil) > new Date())
        );
        return {
          ...tokenUser,
          id: dbUser.id,
          role: (dbUser.role as any) || tokenUser.role,
          targetExam: (dbUser.targetExam as any) || null,
          gateSubject: dbUser.gateSubject || null,
          isSubscribed: isSubActive,
          subscriptionTier: dbUser.subscriptionTier,
          subscriptionUntil: dbUser.subscriptionUntil?.toISOString() || null,
        };
      }
      // User no longer exists in DB — reject stale JWT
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

// ─── Authentication Middleware ───
export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const token = req.cookies?.token || (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);

  if (token) {
    const tokenUser = verifyUserToken(token);
    if (tokenUser) {
      const liveUser = await resolveLiveAuthUser(tokenUser);
      if (liveUser) {
        if (isMasterAdminEmail(liveUser.email)) {
          liveUser.role = 'ADMIN';
        }
        req.user = liveUser;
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
    const { credential } = req.body;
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
        const dbUser = await prisma.user.upsert({
          where: { email },
          update: {
            name,
            avatarUrl,
            googleId,
            ...(isAdminUser ? { role: 'ADMIN' } : {}),
          },
          create: {
            googleId,
            email,
            name,
            avatarUrl,
            role: isAdminUser ? 'ADMIN' : 'STUDENT',
          },
        });
        const isSubActive = Boolean(
          dbUser.isSubscribed &&
          (!dbUser.subscriptionUntil || new Date(dbUser.subscriptionUntil) > new Date())
        );
        user = {
          id: dbUser.id,
          email: dbUser.email,
          name: dbUser.name,
          avatarUrl: dbUser.avatarUrl,
          role: dbUser.role || (isAdminUser ? 'ADMIN' : 'STUDENT'),
          targetExam: (dbUser as any).targetExam || null,
          gateSubject: (dbUser as any).gateSubject || null,
          isSubscribed: isSubActive,
          subscriptionTier: dbUser.subscriptionTier,
          subscriptionUntil: dbUser.subscriptionUntil?.toISOString() || null,
        };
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

    // Try fetching latest data from database if available
    if (isDbConfigured && prisma) {
      try {
        const dbUser = await prisma.user.findUnique({
          where: { email: decoded.email },
        });
        if (!dbUser) {
          res.status(200).json({ user: null });
          return;
        }
        const isSubActive = Boolean(
          dbUser.isSubscribed &&
          (!dbUser.subscriptionUntil || new Date(dbUser.subscriptionUntil) > new Date())
        );
        const isAdminUser = isMasterAdminEmail(dbUser.email);
        res.status(200).json({
          user: {
            id: dbUser.id,
            email: dbUser.email,
            name: dbUser.name,
            avatarUrl: dbUser.avatarUrl,
            role: isAdminUser ? 'ADMIN' : (dbUser.role || 'STUDENT'),
            targetExam: (dbUser as any).targetExam || null,
            gateSubject: (dbUser as any).gateSubject || null,
            isSubscribed: isSubActive,
            subscriptionTier: dbUser.subscriptionTier,
            subscriptionUntil: dbUser.subscriptionUntil?.toISOString() || null,
          },
        });
        return;
      } catch {
        res.status(200).json({ user: null });
        return;
      }
    }

    res.status(200).json({ user: decoded });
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

// ─── 4. Update Target Examination (POST & PATCH /api/auth/target-exam) ───
const handleUpdateTargetExam = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user;
    if (!user || !user.email) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    const { targetExam, gateSubject } = req.body;
    if (targetExam !== 'GATE' && targetExam !== 'JEE_MAINS' && targetExam !== 'OTHER' && targetExam !== 'SKILLS') {
      res.status(400).json({ error: 'Invalid targetExam. Must be "GATE", "JEE_MAINS", "OTHER", or "SKILLS".' });
      return;
    }

    let resolvedGateSubject = targetExam === 'GATE' && gateSubject ? String(gateSubject).trim().toUpperCase() : null;
    if (resolvedGateSubject && !ALLOWED_GATE_PAPERS.has(resolvedGateSubject)) {
      res.status(400).json({ error: 'Invalid GATE paper code.' });
      return;
    }

    if (isDbConfigured && prisma) {
      const existingUser = await prisma.user.findUnique({ where: { email: user.email } });
      if (existingUser) {
        // Enforce 1-time selection: Students cannot switch track or branch once set
        const isStaff = existingUser.role === 'ADMIN' || existingUser.role === 'TEACHER' || isMasterAdminEmail(user.email);
        if (!isStaff && existingUser.targetExam && existingUser.targetExam !== targetExam) {
          res.status(403).json({
            error: `Your target examination is locked to ${existingUser.targetExam}. Students cannot switch between tracks.`,
            targetExam: existingUser.targetExam,
            gateSubject: (existingUser as any).gateSubject || null,
          });
          return;
        }
        const existingBranch = (existingUser as any).gateSubject || null;
        if (!isStaff && targetExam === 'GATE' && existingBranch && resolvedGateSubject && existingBranch !== resolvedGateSubject) {
          res.status(403).json({
            error: `Your GATE paper is locked to ${existingBranch}. Students cannot switch GATE branches.`,
            targetExam: existingUser.targetExam,
            gateSubject: existingBranch,
          });
          return;
        }
        if (targetExam === 'GATE' && !resolvedGateSubject && existingBranch) {
          resolvedGateSubject = existingBranch;
        }
        if (targetExam === 'GATE' && !resolvedGateSubject && !isStaff) {
          res.status(400).json({ error: 'Please select your enrolled GATE paper branch (e.g. DA, AE, CE).' });
          return;
        }

        const updateData: any = { targetExam };
        if (targetExam === 'GATE' && resolvedGateSubject) {
          updateData.gateSubject = resolvedGateSubject;
        } else if (targetExam !== 'GATE') {
          updateData.gateSubject = null;
        }

        await prisma.user.update({
          where: { email: user.email },
          data: updateData,
        });
      }
    } else if (targetExam === 'GATE' && !resolvedGateSubject && !isTeacherOrAdminUser(user)) {
      res.status(400).json({ error: 'Please select your enrolled GATE paper branch.' });
      return;
    }

    const updatedToken = signUserToken({
      ...user,
      targetExam,
      gateSubject: resolvedGateSubject,
    });
    res.cookie('token', updatedToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
    res.setHeader('x-auth-token', updatedToken);

    res.json({
      success: true,
      message: `Target exam set to ${targetExam}`,
      targetExam,
      gateSubject: resolvedGateSubject,
      token: updatedToken,
    });
  } catch (err: any) {
    console.error('Update targetExam error:', err);
    res.status(500).json({ error: err.message || 'Failed to update target exam.' });
  }
};
router.post('/target-exam', requireAuth, handleUpdateTargetExam);
router.patch('/target-exam', requireAuth, handleUpdateTargetExam);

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
