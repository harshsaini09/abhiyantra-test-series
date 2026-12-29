import { Router, Response } from 'express';
import { prisma, isDbConfigured } from './db.js';
import { requireAuth, AuthenticatedRequest, invalidateLiveAuthUserCache } from './auth.js';
import { getPassExamScope, getPassTierRank } from './lib/passAccess.js';

const router = Router();

// Master Admin Email
export const ADMIN_EMAIL = 'harshsaini0912@gmail.com';

/** Enroll a user in the skill course matching a `skill-*` planId without touching competitive passes */
export async function activateSkillCoursePurchase(userId: string, planId: string): Promise<void> {
  if (!isDbConfigured || !prisma) return;
  const slug = planId === 'skill-python-basic' ? 'python-basic' : planId.replace(/^skill-/, '');
  const course = await prisma.course.findFirst({
    where: { slug },
    select: { id: true },
  });
  if (course) {
    await prisma.courseEnrollment.upsert({
      where: { userId_courseId: { userId, courseId: course.id } },
      update: {},
      create: { userId, courseId: course.id },
    });
  }
}

// Configurable UPI details (0% fee, direct payment to owner)
export const UPI_PAYEE_ID = process.env.UPI_PAYEE_ID || 'harshsaini0912@okhdfcbank';
export const UPI_PAYEE_NAME = process.env.UPI_PAYEE_NAME || 'Abhiyantra Test Series';
export const UPI_QR_IMAGE = '/payment-qr.jpg';

export interface PlanDefinition {
  id: string;
  name: string;
  price: number;
  originalPrice: number;
  discountBadge: string;
  durationDays: number;
  popular?: boolean;
  features: string[];
}

export const GATE_PLANS: PlanDefinition[] = [
  {
    id: 'gate-complete-pass',
    name: 'GATE CSE & DA Complete Mock Test Series (2026/2027)',
    price: 299,
    originalPrice: 999,
    discountBadge: '70% OFF · Launch Offer',
    durationDays: 365,
    popular: true,
    features: [
      'Full 65-Question Authentic GATE CBT Mock Tests (DA, CSE, AE, CE)',
      'All Subject-Wise, Chapter-Wise & Engineering Maths Papers',
      'Custom Test Builder with Unlimited Question Pool',
      'GATE Authentic Marking Scheme (+1, -1/3 & +2, -2/3)',
      'Step-by-Step Solutions with Mathematical Formulations',
      'Mistake Notebook & 1-Click Retest on Missed Questions',
      'AI-Powered Weak Topic Diagnosis & Ranking Insights',
      'Valid for 1 Full Year (Through GATE 2027)',
    ],
  },
];

export const RANK_PUSH_PLANS: PlanDefinition[] = [
  {
    id: 'gate-rank-push-pass',
    name: 'GATE DA Rank Push Series (81 Topic Tests)',
    price: 129,
    originalPrice: 999,
    discountBadge: '87% OFF - Rank Push Pack',
    durationDays: 365,
    popular: true,
    features: [
      '81 Dedicated Topic-Wise Medium–Hard Tests (1,053 Questions)',
      'Covers AI, ML, Probability, Linear Algebra, Calculus, DSA & DBMS',
      '20-Mark Timed Topic Drills with GATE Marking Scheme',
      'Detailed Step-by-Step Solutions & Concept Breakdowns',
      'Separate Rank Push Access · Valid for 1 Full Year',
    ],
  },
];

export const JEE_PLANS: PlanDefinition[] = [
  {
    id: 'jee-complete-pass',
    name: 'JEE Main + Advanced Complete Mock Series (2026/2027)',
    price: 299,
    originalPrice: 999,
    discountBadge: '70% OFF · NTA + Adv',
    durationDays: 365,
    popular: true,
    features: [
      'Full 75-Question Authentic JEE Main & Advanced CBT Mock Tests',
      'All Physics, Chemistry & Mathematics Subject & Chapter Papers',
      'Custom Test Builder with Unlimited Question Pool',
      'JEE Authentic Marking Scheme (+4, -1)',
      'Step-by-Step Solutions with Mathematical Formulations',
      'Mistake Notebook & 1-Click Retest on Missed Questions',
      'AI-Powered Weak Topic Diagnosis & Ranking Insights',
      'Valid for 1 Full Year (Through JEE 2027)',
    ],
  },
];

export const BOARD_PLANS: PlanDefinition[] = [
  {
    id: 'class-12-pcm-pass',
    name: 'Class 12 PCM Board + CUET Test Series',
    price: 199,
    originalPrice: 699,
    discountBadge: '72% OFF · Board Special',
    durationDays: 365,
    popular: false,
    features: [
      'Physics, Chemistry & Mathematics Chapter & Full-Length Tests',
      'CBSE / ISC / UP Board Pattern Objective + Subjective Practice',
      'Detailed Step-by-Step Solutions & Mistake Notebook',
      'Class 12 Leaderboard & Daily Performance Tracking',
      'Valid for 1 Full Year',
    ],
  },
  {
    id: 'class-10-pass',
    name: 'Class 10 Board Foundation Test Series',
    price: 149,
    originalPrice: 499,
    discountBadge: '70% OFF · Foundation Pack',
    durationDays: 365,
    popular: false,
    features: [
      'Mathematics & Science Chapter-Wise + Full Board Mock Tests',
      'NCERT & Board Exam Pattern Practice with Instant Scoring',
      'Detailed Solutions & Mistake Notebook',
      'Class 10 Leaderboard & Daily Goal Tracking',
      'Valid for 1 Full Year',
    ],
  },
];

export const JAM_PLANS: PlanDefinition[] = [
  {
    id: 'jam-complete-pass',
    name: 'IIT JAM Test Series Pass (Tests Only)',
    price: 99,
    originalPrice: 499,
    discountBadge: '80% OFF - Tests Only',
    durationDays: 365,
    popular: false,
    features: [
      'Full 60-Question Authentic IIT JAM CBT Mock Tests (MCQ + MSQ + NAT)',
      'All IIT JAM Subject-Wise & Chapter-Wise Practice Papers',
      'Custom Test Builder with Unlimited Question Pool',
      'IIT JAM Official Marking Scheme (+1, -1/3 & +2, -2/3)',
      'Mistake Notebook, Step-by-Step Solutions & Weak Topic Insights',
      'Test Series Only · Video Lectures NOT included',
      'Valid for 1 Full Year (Through IIT JAM 2027)',
    ],
  },
  {
    id: 'jam-lectures-combo-pass',
    name: 'IIT JAM Complete Combo — Video Lectures + Test Series',
    price: 299,
    originalPrice: 1499,
    discountBadge: '80% OFF - Lectures + Tests',
    durationDays: 365,
    popular: true,
    features: [
      'Full Access to All IIT JAM Video Lectures (Live & Upcoming Modules)',
      'All Authentic IIT JAM CBT Mock Tests & Linked Topic Tests (₹99 Pass Included)',
      'Custom Test Builder, Mistake Notebook & AI Weak Topic Insights',
      'Direct Topic Practice Links Right Below Every Video Lecture',
      'Official IIT JAM Marking Scheme (+1, -1/3 & +2, -2/3)',
      'Valid for 1 Full Year (Through IIT JAM 2027)',
    ],
  },
];

export const COMPREHENSIVE_PLANS: PlanDefinition[] = [
  {
    id: 'complete-pro-pass',
    name: 'All-Access Complete Pro Pass (All Exams)',
    price: 499,
    originalPrice: 1499,
    discountBadge: '80% OFF · Best Value',
    durationDays: 365,
    popular: true,
    features: [
      'Unlock GATE, JEE Main + Adv, IIT JAM, Class 12 PCM & Class 10',
      'Full Authentic CBT Mock Tests & All Subject/Topic Papers',
      'Custom Test Builder with Full Question Pool',
      'Step-by-Step Solutions with Mathematical Formulations',
      'Mistake Notebook & 1-Click Retest on Missed Questions',
      'AI-Powered Weak Topic Diagnosis & Percentile Ranking',
      'Valid for 1 Full Year (Through 2027 Examinations)',
    ],
  },
];

export const SKILL_COURSE_PLANS: PlanDefinition[] = [
  {
    id: 'skill-python-basic',
    name: 'Python Basic — Skill Course & Coding Lab',
    price: 299,
    originalPrice: 999,
    discountBadge: '70% OFF - Skill Special',
    durationDays: 365,
    popular: true,
    features: [
      'Full Python Basic Video Lectures & Guided Modules',
      'In-Browser Python IDE & Cloud Project Sync',
      'Interactive Lesson Quizzes & Starter Notebooks',
      '1 Full Year Unlimited Access',
    ],
  },
];

export const PLANS: PlanDefinition[] = COMPREHENSIVE_PLANS;
export const ALL_KNOWN_PLANS: PlanDefinition[] = [...GATE_PLANS, ...RANK_PUSH_PLANS, ...JEE_PLANS, ...BOARD_PLANS, ...JAM_PLANS, ...COMPREHENSIVE_PLANS, ...SKILL_COURSE_PLANS];

// Helper: generate unique Order ID
function generateOrderId(planId: string): string {
  const shortPlan = planId.includes('complete') ? 'CMP' : 'BST';
  const timestamp = Date.now().toString().slice(-6);
  const randomStr = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `ABH_${shortPlan}_${timestamp}_${randomStr}`;
}

// Helper: build standard NPCI UPI Intent URI
export function buildUpiUri(upiId: string, payeeName: string, amount: number, orderId: string, note: string): string {
  const params = new URLSearchParams({
    pa: upiId,
    pn: payeeName,
    am: amount.toFixed(2),
    cu: 'INR',
    tn: note.slice(0, 40),
    tr: orderId,
  });
  return `upi://pay?${params.toString()}`;
}

// ─── 1. Get Available Plans & UPI Config (Public) ───
router.get('/plans', (req, res: Response) => {
  const exam = (req.query.exam as string) || (req.headers['x-target-exam'] as string);
  const resolvedPlans =
    exam === 'JEE_MAINS'
      ? JEE_PLANS
      : exam === 'IIT_JAM'
      ? JAM_PLANS
      : exam === 'RANK_PUSH'
      ? RANK_PUSH_PLANS
      : GATE_PLANS;

  res.json({
    success: true,
    plans: resolvedPlans,
    rankPushPlans: RANK_PUSH_PLANS,
    storeCatalog: {
      allAccess: COMPREHENSIVE_PLANS,
      gate: GATE_PLANS,
      rankPush: RANK_PUSH_PLANS,
      jee: JEE_PLANS,
      boards: BOARD_PLANS,
      jam: JAM_PLANS,
      skills: SKILL_COURSE_PLANS,
    },
    upi: {
      payeeId: UPI_PAYEE_ID,
      payeeName: UPI_PAYEE_NAME,
      qrImageUrl: UPI_QR_IMAGE,
    },
  });
});

// ─── 2. Create Payment Intent & Generate Dynamic UPI URI / QR (Public or Authenticated) ───
router.post('/create-intent', (req: AuthenticatedRequest, res: Response): void => {
  try {
    const { planId, userEmail, userName } = req.body || {};
    const plan = ALL_KNOWN_PLANS.find((p) => p.id === planId);
    if (!plan) {
      res.status(400).json({ error: 'Valid planId is required.' });
      return;
    }

    const orderId = generateOrderId(plan.id);
    const studentName = req.user?.name || userName || 'Aspirant';
    const note = `Abhiyantra ${plan.name.slice(0, 18)} - ${orderId}`;

    const upiUri = buildUpiUri(UPI_PAYEE_ID, UPI_PAYEE_NAME, plan.price, orderId, note);

    res.json({
      success: true,
      orderId,
      plan,
      upiUri,
      payeeId: UPI_PAYEE_ID,
      payeeName: UPI_PAYEE_NAME,
      qrImageUrl: UPI_QR_IMAGE,
      amount: plan.price,
      note,
      user: {
        email: req.user?.email || userEmail,
        name: studentName,
      },
    });
  } catch (error) {
    console.error('Error creating payment intent:', error);
    res.status(500).json({ error: 'Failed to initiate payment intent.' });
  }
});

// ─── 3. Submit 12-digit UTR & Activate Instant Access (Authenticated) ───
router.post('/submit-utr', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    const { planId, utrNumber, orderId } = req.body;

    if (!utrNumber || typeof utrNumber !== 'string') {
      res.status(400).json({ error: '12-digit UTR / Reference Number is required.' });
      return;
    }

    // Clean input: remove spaces, hyphens
    const cleanUtr = utrNumber.replace(/[\s-]/g, '').trim();

    // Standard Indian banking UTR: exactly 12 digits (numeric)
    if (!/^\d{12}$/.test(cleanUtr)) {
      res.status(400).json({
        error: 'Invalid UTR format. A valid UPI transaction reference number (UTR) must be exactly 12 digits (e.g. 432819284712).',
      });
      return;
    }

    const plan = ALL_KNOWN_PLANS.find((p) => p.id === planId);
    if (!plan) {
      res.status(400).json({ error: 'Valid subscription planId is required.' });
      return;
    }
    const durationDays = plan.durationDays;
    const expiryDate = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);

    if (isDbConfigured && prisma) {
      // Check if UTR was already submitted by another user
      const existingPayment = await prisma.paymentRecord.findUnique({
        where: { utrNumber: cleanUtr },
      });

      if (existingPayment) {
        if (existingPayment.userId !== user.id) {
          res.status(400).json({
            error: 'This UTR number has already been claimed by another account. If you believe this is a mistake, contact admin support.',
          });
          return;
        }
        if (existingPayment.status === 'REJECTED') {
          res.status(400).json({
            error: 'This UTR submission was rejected by admin. Please submit a valid transaction reference number.',
          });
          return;
        }

        // Same user re-submitting same UTR: do NOT grant provisional access or upgrade tier before admin verification
        const isAlreadyVerified = existingPayment.status === 'VERIFIED';
        res.json({
          success: true,
          pendingVerification: !isAlreadyVerified,
          message: isAlreadyVerified
            ? 'This payment is already verified and your pass is active!'
            : 'UTR already submitted and is pending Master Admin verification.',
          payment: existingPayment,
          isSubscribed: isAlreadyVerified,
          tier: existingPayment.planId,
        });
        return;
      }

      // Record new payment in PENDING state — Admin verification activates subscription
      const newPayment = await prisma.paymentRecord.create({
        data: {
          userId: user.id,
          planId: plan.id,
          planName: plan.name,
          amount: plan.price,
          utrNumber: cleanUtr,
          upiIdUsed: UPI_PAYEE_ID,
          status: 'PENDING',
          adminNote: orderId ? `Order: ${orderId}` : undefined,
        },
      });

      res.json({
        success: true,
        pendingVerification: true,
        message: 'UTR received! Your pass will be activated as soon as Admin verifies the transaction.',
        payment: newPayment,
        isSubscribed: false,
        tier: plan.id,
      });
      return;
    }

    // Fallback if DB is not active
    res.status(503).json({
      error: 'Database unavailable to register payment. Please pay via Razorpay instant checkout or retry.',
    });
  } catch (error) {
    console.error('Error submitting UTR:', error);
    res.status(500).json({ error: 'Failed to process payment verification. Please try again.' });
  }
});

// ─── 4. Current User Subscription Status (Authenticated) ───
router.get('/status', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;

    if (isDbConfigured && prisma) {
      const dbUser = await prisma.user.findUnique({
        where: { email: user.email },
        include: {
          payments: {
            orderBy: { createdAt: 'desc' },
          },
        },
      });

      if (dbUser) {
        const isSubscribed = Boolean(
          dbUser.isSubscribed &&
          (!dbUser.subscriptionUntil || new Date(dbUser.subscriptionUntil) > new Date())
        );

        res.json({
          success: true,
          isSubscribed,
          subscriptionTier: dbUser.subscriptionTier,
          subscriptionUntil: dbUser.subscriptionUntil?.toISOString() || null,
          payments: dbUser.payments,
        });
        return;
      }
    }

    res.json({
      success: true,
      isSubscribed: Boolean(user.isSubscribed),
      subscriptionTier: user.subscriptionTier || null,
      subscriptionUntil: user.subscriptionUntil || null,
      payments: [],
    });
  } catch (error) {
    console.error('Error fetching subscription status:', error);
    res.status(500).json({ error: 'Failed to check subscription status.' });
  }
});

// ─── 5. Admin: List All Payments & Stats (Master Admin Only) ───
router.get('/admin/all', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    if (user.role !== 'ADMIN' && user.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({ error: 'Access denied. Master Admin privileges required.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.json({ success: true, payments: [], stats: { total: 0, verified: 0, pending: 0, revenue: 0 } });
      return;
    }

    const payments = await prisma.paymentRecord.findMany({
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
            isSubscribed: true,
            subscriptionUntil: true,
            utmSource: true,
            utmMedium: true,
            utmCampaign: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const totalRevenue = payments
      .filter((p) => p.status === 'VERIFIED')
      .reduce((sum, p) => sum + p.amount, 0);

    const stats = {
      total: payments.length,
      verified: payments.filter((p) => p.status === 'VERIFIED').length,
      pending: payments.filter((p) => p.status === 'PENDING').length,
      rejected: payments.filter((p) => p.status === 'REJECTED').length,
      revenue: totalRevenue,
    };

    res.json({
      success: true,
      payments,
      stats,
    });
  } catch (error) {
    console.error('Admin payments fetch error:', error);
    res.status(500).json({ error: 'Failed to fetch payment records.' });
  }
});

// ─── 6. Admin: Verify or Reject Payment Record (Master Admin Only) ───
router.post('/admin/verify', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    if (user.role !== 'ADMIN' && user.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({ error: 'Access denied. Master Admin privileges required.' });
      return;
    }

    const { paymentId, status, adminNote } = req.body;
    if (!paymentId || !['VERIFIED', 'REJECTED', 'PENDING'].includes(status)) {
      res.status(400).json({ error: 'Valid paymentId and status (VERIFIED | REJECTED | PENDING) are required.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not available.' });
      return;
    }

    const payment = await prisma.paymentRecord.findUnique({
      where: { id: paymentId },
      include: { user: { select: { email: true } } },
    });

    if (!payment) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }

    const plan = status === 'VERIFIED' ? ALL_KNOWN_PLANS.find((p) => p.id === payment.planId) : undefined;
    if (status === 'VERIFIED' && !plan) {
      res.status(400).json({ error: `Unknown subscription planId "${payment.planId}" on payment record.` });
      return;
    }

    // Update payment record
    const updatedPayment = await prisma.paymentRecord.update({
      where: { id: paymentId },
      data: {
        status,
        adminNote: adminNote !== undefined ? adminNote : payment.adminNote,
        verifiedAt: status === 'VERIFIED' ? new Date() : null,
      },
    });

    // If rejected or reverted to pending, revoke user subscription unless they have another non-expired VERIFIED competitive payment
    if (status === 'REJECTED' || status === 'PENDING') {
      const otherVerified = await prisma.paymentRecord.findMany({
        where: {
          userId: payment.userId,
          id: { not: paymentId },
          status: 'VERIFIED',
          NOT: { planId: { startsWith: 'skill-' } },
        },
        orderBy: { verifiedAt: 'desc' },
      });

      const now = Date.now();
      const validRemaining = otherVerified.find((p) => {
        const remPlan = ALL_KNOWN_PLANS.find((pl) => pl.id === p.planId) || PLANS[0];
        const baseMs = (p.verifiedAt || p.createdAt).getTime();
        return baseMs + remPlan.durationDays * 24 * 60 * 60 * 1000 > now;
      });

      if (payment.planId === 'gate-rank-push-pass') {
        const remainingRankPush = await prisma.paymentRecord.findFirst({
          where: {
            userId: payment.userId,
            id: { not: paymentId },
            status: 'VERIFIED',
            planId: 'gate-rank-push-pass',
          },
          orderBy: { verifiedAt: 'desc' },
        });
        if (!remainingRankPush) {
          await prisma.user.update({
            where: { id: payment.userId },
            data: { rankPushAccess: false, rankPushUntil: null },
          });
          if (payment.user?.email) invalidateLiveAuthUserCache(payment.user.email);
        }
      } else if (!validRemaining && !payment.planId.startsWith('skill-')) {
        await prisma.user.update({
          where: { id: payment.userId },
          data: {
            isSubscribed: false,
            subscriptionTier: null,
            subscriptionUntil: null,
          },
        });
        if (payment.user?.email) invalidateLiveAuthUserCache(payment.user.email);
      }
    } else if (status === 'VERIFIED' && plan) {
      if (plan.id.startsWith('skill-')) {
        await activateSkillCoursePurchase(payment.userId, plan.id);
      } else if (plan.id === 'gate-rank-push-pass') {
        const newExpiry = new Date(Date.now() + plan.durationDays * 24 * 60 * 60 * 1000);
        const targetUser = await prisma.user.findUnique({
          where: { id: payment.userId },
          select: { rankPushAccess: true, rankPushUntil: true },
        });
        const existingUntil =
          targetUser?.rankPushAccess && targetUser.rankPushUntil && new Date(targetUser.rankPushUntil) > new Date()
            ? new Date(targetUser.rankPushUntil)
            : null;
        await prisma.user.update({
          where: { id: payment.userId },
          data: {
            rankPushAccess: true,
            rankPushUntil: existingUntil && existingUntil > newExpiry ? existingUntil : newExpiry,
          },
        });
        if (payment.user?.email) invalidateLiveAuthUserCache(payment.user.email);
      } else {
        const newExpiry = new Date(Date.now() + plan.durationDays * 24 * 60 * 60 * 1000);
        const targetUser = await prisma.user.findUnique({
          where: { id: payment.userId },
          select: { isSubscribed: true, subscriptionTier: true, subscriptionUntil: true },
        });
        const existingUntil =
          targetUser?.isSubscribed && targetUser.subscriptionUntil && new Date(targetUser.subscriptionUntil) > new Date()
            ? new Date(targetUser.subscriptionUntil)
            : null;
        const existingScope = getPassExamScope({ subscriptionTier: targetUser?.subscriptionTier });
        const newScope = getPassExamScope({ subscriptionTier: plan.id });
        const keepHigherTier =
          existingUntil &&
          existingScope === newScope &&
          getPassTierRank(targetUser?.subscriptionTier) > getPassTierRank(plan.id);

        await prisma.user.update({
          where: { id: payment.userId },
          data: {
            isSubscribed: true,
            subscriptionTier: keepHigherTier ? targetUser!.subscriptionTier : plan.id,
            subscriptionUntil: existingUntil && existingUntil > newExpiry ? existingUntil : newExpiry,
          },
        });
        if (payment.user?.email) invalidateLiveAuthUserCache(payment.user.email);
      }
    }

    res.json({
      success: true,
      message: `Payment record status updated to ${status}.`,
      payment: updatedPayment,
    });
  } catch (error) {
    console.error('Admin payment verification error:', error);
    res.status(500).json({ error: 'Failed to update payment status.' });
  }
});

export default router;
