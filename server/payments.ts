import { Router, Response } from 'express';
import { prisma, isDbConfigured } from './db.js';
import { requireAuth, AuthenticatedRequest, invalidateLiveAuthUserCache } from './auth.js';
import { getPassExamScope } from './lib/passAccess.js';

const router = Router();

// Master Admin Email
export const ADMIN_EMAIL = 'harshsaini0912@gmail.com';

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
    name: 'GATE Complete Mock Test Series (2026/2027)',
    price: 59,
    originalPrice: 499,
    discountBadge: '88% OFF - Limited Special',
    durationDays: 365,
    popular: true,
    features: [
      'Full 65-Question Authentic GATE CBT Mock Tests',
      'GATE Authentic Marking Scheme (+1, -1/3 & +2, -2/3)',
      'Step-by-Step Solutions with Mathematical Formulations',
      'Mistake Notebook & 1-Click Retest on Missed Questions',
      'AI-Powered Weak Topic Diagnosis & Ranking Insights',
      'Unlimited Retakes on all Mock & Subject Papers',
      'Valid for 1 Full Year (Through GATE 2027)',
    ],
  },
  {
    id: 'gate-booster-pass',
    name: 'Subject & Topic-Wise Booster Pass',
    price: 29,
    originalPrice: 199,
    discountBadge: 'Special Offer',
    durationDays: 180,
    popular: false,
    features: [
      'All Chapter-Wise & Subject-Wise Practice Papers',
      'Custom Test Builder with 100+ Question Pool',
      'Detailed Explanations & Virtual Calculator Practice',
      'Personal Question Bookmarks & Error Notes',
      'Valid for 6 Months',
    ],
  },
];

export const JEE_PLANS: PlanDefinition[] = [
  {
    id: 'jee-complete-pass',
    name: 'JEE Mains Complete Mock Test Series (2026/2027)',
    price: 59,
    originalPrice: 499,
    discountBadge: '88% OFF - Limited Special',
    durationDays: 365,
    popular: true,
    features: [
      'Full 75-Question Authentic JEE Mains NTA CBT Mock Tests',
      'JEE Mains Authentic Marking Scheme (+4, -1)',
      'Step-by-Step Solutions with Mathematical Formulations',
      'Mistake Notebook & 1-Click Retest on Missed Questions',
      'AI-Powered Weak Topic Diagnosis & Ranking Insights',
      'Unlimited Retakes on all Mock & Subject Papers',
      'Valid for 1 Full Year (Through JEE 2027)',
    ],
  },
  {
    id: 'jee-booster-pass',
    name: 'Physics, Chemistry & Math Booster Pass',
    price: 29,
    originalPrice: 199,
    discountBadge: 'Special Offer',
    durationDays: 180,
    popular: false,
    features: [
      'All Chapter-Wise & Subject-Wise Practice Papers',
      'Custom Test Builder with 100+ Question Pool',
      'Detailed Explanations & Error Notes',
      'Personal Question Bookmarks & Mistake Notebook',
      'Valid for 6 Months',
    ],
  },
];

export const JAM_PLANS: PlanDefinition[] = [
  {
    id: 'jam-complete-pass',
    name: 'IIT JAM Complete Mock Test Series (2026/2027)',
    price: 99,
    originalPrice: 499,
    discountBadge: '88% OFF - Limited Special',
    durationDays: 365,
    popular: true,
    features: [
      'Full 60-Question Authentic IIT JAM CBT Mock Tests (MCQ + MSQ + NAT)',
      'IIT JAM Official Marking Scheme (+1, -1/3 & +2, -2/3)',
      'Step-by-Step Solutions with Mathematical Formulations',
      'Mistake Notebook & 1-Click Retest on Missed Questions',
      'AI-Powered Weak Topic Diagnosis & Ranking Insights',
      'Unlimited Retakes on all Mock & Subject Papers',
      'Valid for 1 Full Year (Through IIT JAM 2027)',
    ],
  },
  {
    id: 'jam-booster-pass',
    name: 'IIT JAM Subject & Topic-Wise Booster Pass',
    price: 29,
    originalPrice: 199,
    discountBadge: 'Special Offer',
    durationDays: 180,
    popular: false,
    features: [
      'All IIT JAM Chapter-Wise & Subject-Wise Practice Papers',
      'Custom Test Builder with Question Pool',
      'Detailed Explanations & Scientific Calculator Practice',
      'Personal Question Bookmarks & Error Notes',
      'Valid for 6 Months',
    ],
  },
];

export const COMPREHENSIVE_PLANS: PlanDefinition[] = [
  {
    id: 'complete-pro-pass',
    name: 'GATE & JEE Mains Complete Mock Series Pass (2026/2027)',
    price: 59,
    originalPrice: 499,
    discountBadge: '88% OFF - Limited Special',
    durationDays: 365,
    popular: true,
    features: [
      'Full Authentic CBT Mock Tests (GATE 65 Qs / JEE Mains 75 Qs)',
      'Official Marking Schemes (GATE IIT & JEE Mains NTA Pattern)',
      'Step-by-Step Solutions with Mathematical Formulations',
      'Mistake Notebook & 1-Click Retest on Missed Questions',
      'AI-Powered Weak Topic Diagnosis & Percentile Ranking',
      'Unlimited Retakes on all Mock & Sectional Papers',
      'Valid for 1 Full Year (Through 2027 Examinations)',
    ],
  },
  {
    id: 'subject-booster-pass',
    name: 'Subject & Topic-Wise Booster Pass',
    price: 29,
    originalPrice: 199,
    discountBadge: 'Special Offer',
    durationDays: 180,
    popular: false,
    features: [
      'All Chapter-Wise & Sectional Practice Papers',
      'Custom Test Builder with Full Question Pool',
      'Detailed Explanations & Topic-by-Topic Drill',
      'Personal Question Bookmarks & Error Notes',
      'Valid for 6 Months',
    ],
  },
];

export const PLANS: PlanDefinition[] = COMPREHENSIVE_PLANS;
export const ALL_KNOWN_PLANS: PlanDefinition[] = [...GATE_PLANS, ...JEE_PLANS, ...COMPREHENSIVE_PLANS];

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
      : GATE_PLANS;

  res.json({
    success: true,
    plans: resolvedPlans,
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
    const allKnownPlans = [...GATE_PLANS, ...JEE_PLANS, ...COMPREHENSIVE_PLANS];
    const plan = allKnownPlans.find((p) => p.id === planId);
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
    });

    if (!payment) {
      res.status(404).json({ error: 'Payment record not found.' });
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

    // If rejected or reverted to pending, revoke user subscription unless they have another non-expired VERIFIED payment
    if (status === 'REJECTED' || status === 'PENDING') {
      const otherVerified = await prisma.paymentRecord.findMany({
        where: {
          userId: payment.userId,
          id: { not: paymentId },
          status: 'VERIFIED',
        },
        orderBy: { verifiedAt: 'desc' },
      });

      const now = Date.now();
      const validRemaining = otherVerified.find((p) => {
        const plan = ALL_KNOWN_PLANS.find((pl) => pl.id === p.planId) || PLANS[0];
        const baseMs = (p.verifiedAt || p.createdAt).getTime();
        return baseMs + plan.durationDays * 24 * 60 * 60 * 1000 > now;
      });

      if (!validRemaining) {
        await prisma.user.update({
          where: { id: payment.userId },
          data: {
            isSubscribed: false,
            subscriptionTier: null,
            subscriptionUntil: null,
          },
        });
        invalidateLiveAuthUserCache(payment.userId);
      }
    } else if (status === 'VERIFIED') {
      const plan = ALL_KNOWN_PLANS.find((p) => p.id === payment.planId);
      if (!plan) {
        res.status(400).json({ error: `Unknown subscription planId "${payment.planId}" on payment record.` });
        return;
      }
      const newExpiry = new Date(Date.now() + plan.durationDays * 24 * 60 * 60 * 1000);
      const targetUser = await prisma.user.findUnique({
        where: { id: payment.userId },
        select: { isSubscribed: true, subscriptionTier: true, subscriptionUntil: true },
      });
      const existingUntil =
        targetUser?.isSubscribed && targetUser.subscriptionUntil && new Date(targetUser.subscriptionUntil) > new Date()
          ? new Date(targetUser.subscriptionUntil)
          : null;
      const PRO_TIER_IDS = new Set(['complete-pro-pass', 'gate-complete-pass', 'jee-complete-pass']);
      const existingScope = getPassExamScope({ subscriptionTier: targetUser?.subscriptionTier });
      const newScope = getPassExamScope({ subscriptionTier: plan.id });
      const keepPro =
        existingUntil &&
        existingScope === newScope &&
        targetUser?.subscriptionTier &&
        PRO_TIER_IDS.has(targetUser.subscriptionTier) &&
        !PRO_TIER_IDS.has(plan.id);

      await prisma.user.update({
        where: { id: payment.userId },
        data: {
          isSubscribed: true,
          subscriptionTier: keepPro ? targetUser!.subscriptionTier : plan.id,
          subscriptionUntil: existingUntil && existingUntil > newExpiry ? existingUntil : newExpiry,
        },
      });
      invalidateLiveAuthUserCache(payment.userId);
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
