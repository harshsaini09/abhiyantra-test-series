import { Router, Request, Response } from 'express';
import Razorpay from 'razorpay';
import crypto from 'crypto';
import { prisma, isDbConfigured } from './db.js';
import { AuthenticatedRequest, invalidateLiveAuthUserCache, requireAdmin, requireAuth, verifyUserToken } from './auth.js';
import { activateSkillCoursePurchase, getLiveKnownPlans, getLivePlanById } from './payments.js';
import { shouldKeepHigherTier } from './lib/passAccess.js';
import { computeDiscountPricing, recordDiscountPromoRedemption, validateDiscountPromoForPlan } from './promoCodes.js';

const router = Router();

const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || process.env.VITE_RAZORPAY_KEY_ID || '';
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';

async function resolveKnownPlan(planId?: string | null) {
  return getLivePlanById(planId);
}

// Initialize Razorpay client
export const getRazorpayClient = (): Razorpay => {
  return new Razorpay({
    key_id: RAZORPAY_KEY_ID,
    key_secret: RAZORPAY_KEY_SECRET,
  });
};

// Helper to ensure a user exists and activate their subscription without downgrading higher/longer active pass
async function ensureUserAndActivateSub(
  email: string,
  name?: string,
  planId = 'complete-pro-pass'
): Promise<string | null> {
  if (!isDbConfigured || !prisma || !email) return null;

  const normalizedEmail = email.toLowerCase().trim();
  const userName = name || normalizedEmail.split('@')[0];
  const livePlans = await getLiveKnownPlans();
  const resolvedPlan = (await resolveKnownPlan(planId)) || livePlans[0];
  const newExpiry = new Date(Date.now() + resolvedPlan.durationDays * 24 * 60 * 60 * 1000);

  let user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  const isSkillPlan = resolvedPlan.id.startsWith('skill-');
  const isRankPushPlan = resolvedPlan.id === 'gate-rank-push-pass';

  if (!user) {
    const emailHash = crypto.createHash('sha256').update(normalizedEmail).digest('hex').slice(0, 24);
    user = await prisma.user.create({
      data: {
        googleId: `google_pending_${emailHash}`,
        email: normalizedEmail,
        name: userName,
        role: 'STUDENT',
        isSubscribed: !isSkillPlan && !isRankPushPlan,
        subscriptionTier: isSkillPlan || isRankPushPlan ? null : resolvedPlan.id,
        subscriptionUntil: isSkillPlan || isRankPushPlan ? null : newExpiry,
        rankPushAccess: isRankPushPlan,
        rankPushUntil: isRankPushPlan ? newExpiry : null,
      },
    });
  } else if (isRankPushPlan) {
    const existingRankUntil =
      user.rankPushAccess && user.rankPushUntil && new Date(user.rankPushUntil) > new Date()
        ? new Date(user.rankPushUntil)
        : null;
    user = await prisma.user.update({
      where: { id: user.id },
      data: {
        rankPushAccess: true,
        rankPushUntil: existingRankUntil && existingRankUntil > newExpiry ? existingRankUntil : newExpiry,
      },
    });
    invalidateLiveAuthUserCache(user.email);
  } else if (!isSkillPlan) {
    const existingActiveUntil =
      user.isSubscribed && user.subscriptionUntil && new Date(user.subscriptionUntil) > new Date()
        ? new Date(user.subscriptionUntil)
        : null;
    const isDowngradeTier = Boolean(
      existingActiveUntil && shouldKeepHigherTier(user.subscriptionTier, resolvedPlan.id)
    );
    const nextExpiry =
      existingActiveUntil && existingActiveUntil > newExpiry ? existingActiveUntil : newExpiry;
    const nextTier = isDowngradeTier ? user.subscriptionTier : resolvedPlan.id;

    user = await prisma.user.update({
      where: { id: user.id },
      data: {
        isSubscribed: true,
        subscriptionTier: nextTier,
        subscriptionUntil: nextExpiry,
      },
    });
    invalidateLiveAuthUserCache(user.email);
  }

  if (isSkillPlan) {
    await activateSkillCoursePurchase(user.id, resolvedPlan.id);
  }

  return user.id;
}

// ─── 1. Create Razorpay Order (POST /api/create-order) ───
export async function handleCreateOrder(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { currency = 'INR', receipt, notes } = req.body || {};
    if (typeof currency !== 'string' || currency.trim().toUpperCase() !== 'INR') {
      res.status(400).json({ error: 'Only INR currency is supported.' });
      return;
    }

    const requestedPlanId = notes?.planId || req.body?.planId;
    const knownPlan = await resolveKnownPlan(requestedPlanId);

    if (!knownPlan) {
      res.status(400).json({
        error: 'Valid planId is required to create an order.',
      });
      return;
    }

    let parsedAmount = Math.round(knownPlan.price * 100);
    let promoMeta: {
      promoCodeId: string;
      promoCode: string;
      discountPercent: number;
      discountAmountInr: number;
      expectedAmountPaise: number;
    } | null = null;

    const requestedPromoCode = notes?.promoCode || req.body?.promoCode;
    if (requestedPromoCode && typeof requestedPromoCode === 'string' && requestedPromoCode.trim()) {
      const check = await validateDiscountPromoForPlan({
        code: requestedPromoCode,
        plan: knownPlan,
        userId: req.user?.id || null,
      });
      if (!check.ok) {
        res.status(check.status).json({ error: check.error });
        return;
      }
      parsedAmount = check.finalAmountPaise;
      promoMeta = {
        promoCodeId: check.promoId,
        promoCode: check.code,
        discountPercent: check.discountPercent,
        discountAmountInr: check.savings,
        expectedAmountPaise: check.finalAmountPaise,
      };
    }

    if (isNaN(parsedAmount) || parsedAmount < 100) {
      res.status(400).json({
        error: 'Invalid plan amount. Minimum amount must be at least 100 paise (₹1).',
      });
      return;
    }

    if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
      res.status(500).json({
        error: 'Razorpay credentials not configured on server.',
      });
      return;
    }

    const razorpay = getRazorpayClient();
    const rawNotes = notes && typeof notes === 'object' && !Array.isArray(notes) ? { ...notes } : {};
    for (const reserved of [
      'planId',
      'planName',
      'userId',
      'userEmail',
      'promoCodeId',
      'promoCode',
      'discountPercent',
      'discountAmountInr',
      'expectedAmountPaise',
    ]) {
      delete (rawNotes as Record<string, unknown>)[reserved];
    }
    const orderOptions = {
      amount: parsedAmount,
      currency: 'INR',
      receipt: typeof receipt === 'string' && receipt.trim() ? receipt.trim().slice(0, 40) : `rcpt_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      notes: {
        ...rawNotes,
        planId: knownPlan.id,
        planName: knownPlan.name,
        userId: req.user?.id || '',
        userEmail: req.user?.email || '',
        ...(promoMeta
          ? {
              promoCodeId: promoMeta.promoCodeId,
              promoCode: promoMeta.promoCode,
              discountPercent: String(promoMeta.discountPercent),
              discountAmountInr: String(promoMeta.discountAmountInr),
              expectedAmountPaise: String(promoMeta.expectedAmountPaise),
            }
          : {}),
      },
    };

    const order = await razorpay.orders.create(orderOptions);

    res.status(200).json({
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      key_id: RAZORPAY_KEY_ID,
    });
  } catch (error: any) {
    console.error('Razorpay create-order error:', error);
    res.status(500).json({
      error: 'Failed to create Razorpay order.',
    });
  }
}

// ─── 2. Verify Razorpay Signature (POST /api/verify-payment) ───
export async function handleVerifyPayment(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const authUser = req.user;
    if (!authUser || !authUser.id) {
      res.status(401).json({ error: 'Authentication required to verify payment.' });
      return;
    }

    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      planId,
      utmSource,
      utmMedium,
      utmCampaign,
    } = req.body || {};
    const cleanUtm = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 100) : null);

    // Check missing required fields
    if (
      typeof razorpay_order_id !== 'string' || !razorpay_order_id.trim() ||
      typeof razorpay_payment_id !== 'string' || !razorpay_payment_id.trim() ||
      typeof razorpay_signature !== 'string' || !razorpay_signature.trim()
    ) {
      res.status(400).json({
        error: 'Missing required Razorpay fields: razorpay_order_id, razorpay_payment_id, and razorpay_signature are required.',
      });
      return;
    }

    if (!RAZORPAY_KEY_SECRET || !RAZORPAY_KEY_ID) {
      res.status(500).json({ error: 'Server configuration error: Razorpay credentials missing.' });
      return;
    }

    // Constant-time HMAC SHA-256 signature verification
    const text = `${razorpay_order_id}|${razorpay_payment_id}`;
    const generated_signature = crypto
      .createHmac('sha256', RAZORPAY_KEY_SECRET)
      .update(text)
      .digest('hex');

    const sigBuf = Buffer.from(razorpay_signature, 'utf8');
    const expBuf = Buffer.from(generated_signature, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(400).json({
        success: false,
        error: 'Payment verification failed: signature mismatch.',
      });
      return;
    }

    const userId = authUser.id;
    let resolvedPlan = await resolveKnownPlan(planId);
    let verifiedAmountInr = resolvedPlan ? resolvedPlan.price : 0;

    // Fetch Razorpay payment details from Razorpay API — fail closed on error or uncaptured/mismatch
    let pDetails: any;
    try {
      const razorpay = getRazorpayClient();
      pDetails = await razorpay.payments.fetch(razorpay_payment_id);
    } catch (fetchErr) {
      console.error('Could not verify payment details from Razorpay API:', fetchErr);
      res.status(502).json({
        success: false,
        error: 'Unable to verify payment status with Razorpay. Please retry or use Refresh Status.',
      });
      return;
    }

    if (!pDetails || String(pDetails.status || '').toLowerCase() !== 'captured') {
      res.status(400).json({
        success: false,
        error: `Payment is not captured (status: ${pDetails?.status || 'unknown'}).`,
      });
      return;
    }

    if (String(pDetails.currency || '').toUpperCase() !== 'INR') {
      res.status(400).json({
        success: false,
        error: 'Invalid payment currency. Only INR transactions are accepted.',
      });
      return;
    }

    if (pDetails.order_id && pDetails.order_id !== razorpay_order_id) {
      res.status(400).json({
        success: false,
        error: 'Payment order ID mismatch.',
      });
      return;
    }

    if (pDetails.notes?.userId && String(pDetails.notes.userId) !== userId) {
      res.status(403).json({
        success: false,
        error: 'This payment order belongs to a different account.',
      });
      return;
    }

    const notePlan = await resolveKnownPlan(pDetails.notes?.planId);
    if (notePlan) {
      resolvedPlan = notePlan;
    }
    if (!resolvedPlan) {
      res.status(400).json({
        success: false,
        error: 'Invalid or unrecognized subscription plan.',
      });
      return;
    }

    const notePromoCodeId = pDetails.notes?.promoCodeId ? String(pDetails.notes.promoCodeId) : null;
    const notePromoCode = pDetails.notes?.promoCode ? String(pDetails.notes.promoCode) : null;
    const noteDiscountPercent = pDetails.notes?.discountPercent ? Number(pDetails.notes.discountPercent) : 0;
    const noteDiscountInr = pDetails.notes?.discountAmountInr ? Number(pDetails.notes.discountAmountInr) : 0;
    const noteExpectedPaise = pDetails.notes?.expectedAmountPaise ? Number(pDetails.notes.expectedAmountPaise) : 0;

    const minRequiredPaise =
      notePromoCodeId && Number.isFinite(noteExpectedPaise) && noteExpectedPaise >= 100
        ? Math.round(noteExpectedPaise)
        : Math.round(resolvedPlan.price * 100);

    if (typeof pDetails.amount !== 'number' || pDetails.amount < minRequiredPaise) {
      res.status(400).json({
        success: false,
        error: 'Paid amount is less than the selected plan price.',
      });
      return;
    }
    verifiedAmountInr = pDetails.amount / 100;

    // Update database records idempotently (prevent replay extensions)
    let subscriptionUntilIso: string | undefined = undefined;
    if (isDbConfigured && prisma) {
      const existingPayment = await prisma.paymentRecord.findUnique({
        where: { utrNumber: razorpay_payment_id },
      });
      if (existingPayment && existingPayment.userId !== userId) {
        res.status(409).json({
          success: false,
          error: 'This payment ID has already been claimed by another account.',
        });
        return;
      }

      if (existingPayment && existingPayment.status === 'VERIFIED') {
        const dbUser = await prisma.user.findUnique({
          where: { id: userId },
          select: { subscriptionTier: true, subscriptionUntil: true },
        });
        res.status(200).json({
          success: true,
          alreadyVerified: true,
          message: 'Payment already verified.',
          order_id: razorpay_order_id,
          payment_id: razorpay_payment_id,
          subscriptionTier: dbUser?.subscriptionTier || existingPayment.planId,
          subscriptionUntil: dbUser?.subscriptionUntil?.toISOString(),
        });
        return;
      }

      if (resolvedPlan.id.startsWith('skill-')) {
        // Skill course purchase unlocks the specific course without overwriting competitive exam passes
        await activateSkillCoursePurchase(userId, resolvedPlan.id);
        const existingUser = await prisma.user.findUnique({
          where: { id: userId },
          select: { subscriptionUntil: true },
        });
        subscriptionUntilIso = existingUser?.subscriptionUntil?.toISOString();
      } else {
        await ensureUserAndActivateSub(authUser.email, authUser.name, resolvedPlan.id);
        const refreshedUser = await prisma.user.findUnique({
          where: { id: userId },
          select: { subscriptionUntil: true },
        });
        subscriptionUntilIso = refreshedUser?.subscriptionUntil?.toISOString();
      }

      const dbUserUtm = await prisma.user.findUnique({
        where: { id: userId },
        select: { utmSource: true, utmMedium: true, utmCampaign: true },
      });
      const resolvedUtmSource = cleanUtm(utmSource) || cleanUtm(pDetails.notes?.utmSource) || dbUserUtm?.utmSource || null;
      const resolvedUtmMedium = cleanUtm(utmMedium) || cleanUtm(pDetails.notes?.utmMedium) || dbUserUtm?.utmMedium || null;
      const resolvedUtmCampaign = cleanUtm(utmCampaign) || cleanUtm(pDetails.notes?.utmCampaign) || dbUserUtm?.utmCampaign || null;

      await prisma.paymentRecord.upsert({
        where: { utrNumber: razorpay_payment_id },
        update: {
          status: 'VERIFIED',
          verifiedAt: new Date(),
          ...(resolvedUtmSource ? { utmSource: resolvedUtmSource } : {}),
          ...(resolvedUtmMedium ? { utmMedium: resolvedUtmMedium } : {}),
          ...(resolvedUtmCampaign ? { utmCampaign: resolvedUtmCampaign } : {}),
        },
        create: {
          userId,
          planId: resolvedPlan.id,
          planName: resolvedPlan.name,
          amount: verifiedAmountInr,
          utrNumber: razorpay_payment_id,
          upiIdUsed: 'Razorpay Live Checkout',
          status: 'VERIFIED',
          verifiedAt: new Date(),
          adminNote: notePromoCode
            ? `Order: ${razorpay_order_id} | Promo: ${notePromoCode} (${noteDiscountPercent}% OFF)`
            : `Order: ${razorpay_order_id}`,
          utmSource: resolvedUtmSource,
          utmMedium: resolvedUtmMedium,
          utmCampaign: resolvedUtmCampaign,
        },
      });

      if (notePromoCodeId && noteDiscountPercent > 0) {
        const defaultExpiry = new Date(Date.now() + resolvedPlan.durationDays * 24 * 60 * 60 * 1000);
        await recordDiscountPromoRedemption({
          promoCodeId: notePromoCodeId,
          userId,
          planId: resolvedPlan.id,
          durationDays: resolvedPlan.durationDays,
          grantedUntil: subscriptionUntilIso ? new Date(subscriptionUntilIso) : defaultExpiry,
          discountPercent: noteDiscountPercent,
          discountAmountInr: noteDiscountInr,
          paidAmountInr: verifiedAmountInr,
        });
      }
    }

    res.status(200).json({
      success: true,
      message: 'Payment verified successfully. Subscription activated.',
      order_id: razorpay_order_id,
      payment_id: razorpay_payment_id,
      subscriptionTier: resolvedPlan.id,
      subscriptionUntil: subscriptionUntilIso,
    });
  } catch (error: any) {
    console.error('Razorpay verify-payment error:', error);
    res.status(500).json({
      error: 'Internal server error verifying payment.',
    });
  }
}

// ─── 3. Sync Captured Payments Directly from Razorpay API (POST /api/razorpay/sync) ───
export async function handleSyncRazorpay(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    // Authenticate Master Admin
    const token = req.cookies?.token || (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
    const authUser = token ? verifyUserToken(token) : null;
    const isMasterAdmin = Boolean(
      authUser &&
        (authUser.role === 'ADMIN' ||
          authUser.email.toLowerCase().trim() === (process.env.MASTER_ADMIN_EMAIL || 'harshsaini0912@gmail.com').toLowerCase().trim())
    );

    if (!authUser || !isMasterAdmin) {
      res.status(403).json({ error: 'Access denied: Master Admin permission required.' });
      return;
    }

    if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
      res.status(500).json({ error: 'Razorpay API credentials missing.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const razorpay = getRazorpayClient();
    const paymentsList: any = await razorpay.payments.all({ count: 50 });
    const items = paymentsList?.items || [];

    let syncedCount = 0;
    const syncedPayments: string[] = [];

    for (const p of items) {
      // Only process captured INR payments
      if (p.status !== 'captured' || String(p.currency || 'INR').toUpperCase() !== 'INR') continue;

      const paymentId = p.id;
      const email = (p.notes?.userEmail || p.email || '').toLowerCase().trim();
      const name = p.notes?.userName || (email ? email.split('@')[0] : 'Student');
      const amountPaise = typeof p.amount === 'number' ? p.amount : 0;
      const amount = amountPaise / 100;
      const inferredPlan =
        (await resolveKnownPlan(p.notes?.planId)) ||
        (amountPaise >= 29900
          ? await resolveKnownPlan('jam-lectures-combo-pass')
          : amountPaise >= 9900
          ? await resolveKnownPlan('jam-complete-pass')
          : amountPaise >= 5900
          ? await resolveKnownPlan('gate-complete-pass')
          : undefined);
      if (!inferredPlan) continue;
      let requiredAmountPaise = Math.round(inferredPlan.price * 100);
      let validatedDiscountPromo: {
        id: string;
        discountPercent: number;
        discountAmountInr: number;
        finalPrice: number;
      } | null = null;
      const notePromoId = typeof p.notes?.promoCodeId === 'string' ? p.notes.promoCodeId.trim() : '';
      if (notePromoId) {
        const promoRow = await prisma.promoCode.findUnique({ where: { id: notePromoId } });
        if (promoRow && promoRow.promoType === 'DISCOUNT_PERCENT' && promoRow.discountPercent) {
          const pricing = computeDiscountPricing(inferredPlan.price, promoRow.discountPercent);
          requiredAmountPaise = pricing.finalAmountPaise;
          validatedDiscountPromo = {
            id: promoRow.id,
            discountPercent: pricing.discountPercent,
            discountAmountInr: pricing.savings,
            finalPrice: pricing.finalPrice,
          };
        }
      }
      if (amountPaise < requiredAmountPaise) continue;
      const planId = inferredPlan.id;
      const planName = p.notes?.planName || inferredPlan.name;

      // Check if already in PaymentRecord
      const existing = await prisma.paymentRecord.findUnique({
        where: { utrNumber: paymentId },
      });

      if ((!existing || existing.status !== 'VERIFIED') && email) {
        // Ensure user exists and is subscribed
        const userId = await ensureUserAndActivateSub(email, name, planId);

        if (userId) {
          const syncUtmSource = typeof p.notes?.utmSource === 'string' && p.notes.utmSource.trim() ? p.notes.utmSource.trim().slice(0, 100) : null;
          const syncUtmMedium = typeof p.notes?.utmMedium === 'string' && p.notes.utmMedium.trim() ? p.notes.utmMedium.trim().slice(0, 100) : null;
          const syncUtmCampaign = typeof p.notes?.utmCampaign === 'string' && p.notes.utmCampaign.trim() ? p.notes.utmCampaign.trim().slice(0, 100) : null;
          await prisma.paymentRecord.upsert({
            where: { utrNumber: paymentId },
            update: {
              status: 'VERIFIED',
              verifiedAt: new Date((p.created_at || Date.now() / 1000) * 1000),
            },
            create: {
              userId,
              planId,
              planName,
              amount,
              utrNumber: paymentId,
              upiIdUsed: 'Razorpay Live Checkout',
              status: 'VERIFIED',
              verifiedAt: new Date((p.created_at || Date.now() / 1000) * 1000),
              adminNote: `Order: ${p.order_id || 'N/A'} (Auto-Synced)`,
              utmSource: syncUtmSource,
              utmMedium: syncUtmMedium,
              utmCampaign: syncUtmCampaign,
            },
          });

          if (validatedDiscountPromo) {
            await recordDiscountPromoRedemption({
              promoCodeId: validatedDiscountPromo.id,
              userId,
              planId,
              durationDays: inferredPlan.durationDays,
              grantedUntil: new Date(Date.now() + inferredPlan.durationDays * 24 * 60 * 60 * 1000),
              discountPercent: validatedDiscountPromo.discountPercent,
              discountAmountInr: validatedDiscountPromo.discountAmountInr,
              paidAmountInr: amount,
            });
          }

          syncedCount++;
          syncedPayments.push(paymentId);
        }
      }
    }

    res.status(200).json({
      success: true,
      message: `Successfully synchronized Razorpay payments.`,
      syncedCount,
      totalChecked: items.length,
      syncedPayments,
    });
  } catch (error: any) {
    console.error('Razorpay sync error:', error);
    res.status(500).json({ error: 'Failed to sync Razorpay payments.' });
  }
}

// ─── 4. Razorpay Webhook Handler (POST /api/razorpay/webhook) ───
export async function handleRazorpayWebhook(req: Request, res: Response): Promise<void> {
  try {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const signature = req.headers['x-razorpay-signature'] as string;

    if (!secret || !signature) {
      res.status(401).json({ error: 'Missing webhook secret or signature.' });
      return;
    }

    const rawBody =
      typeof (req as any).rawBody === 'string'
        ? (req as any).rawBody
        : typeof req.body === 'string'
        ? req.body
        : JSON.stringify(req.body);
    const expectedSignature = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expectedSignature, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(400).json({ error: 'Invalid webhook signature.' });
      return;
    }

    const event = req.body?.event;
    const payment = req.body?.payload?.payment?.entity;

    if (payment && (event === 'payment.captured' || event === 'order.paid')) {
      const paymentId = payment.id;
      const email = (payment.notes?.userEmail || payment.email || '').toLowerCase().trim();
      const name = payment.notes?.userName || (email ? email.split('@')[0] : 'Student');
      const currencyOk = String(payment.currency || 'INR').toUpperCase() === 'INR';
      const amountPaise = typeof payment.amount === 'number' ? payment.amount : 0;
      const inferredPlan =
        (await resolveKnownPlan(payment.notes?.planId)) ||
        (amountPaise >= 29900
          ? await resolveKnownPlan('jam-lectures-combo-pass')
          : amountPaise >= 9900
          ? await resolveKnownPlan('jam-complete-pass')
          : amountPaise >= 5900
          ? await resolveKnownPlan('gate-complete-pass')
          : undefined);

      let requiredWebhookPaise = inferredPlan ? Math.round(inferredPlan.price * 100) : 0;
      let webhookDiscountPromo: {
        id: string;
        discountPercent: number;
        discountAmountInr: number;
      } | null = null;
      const whPromoId = typeof payment.notes?.promoCodeId === 'string' ? payment.notes.promoCodeId.trim() : '';
      if (inferredPlan && whPromoId) {
        const promoRow = await prisma.promoCode.findUnique({ where: { id: whPromoId } });
        if (promoRow && promoRow.promoType === 'DISCOUNT_PERCENT' && promoRow.discountPercent) {
          const pricing = computeDiscountPricing(inferredPlan.price, promoRow.discountPercent);
          requiredWebhookPaise = pricing.finalAmountPaise;
          webhookDiscountPromo = {
            id: promoRow.id,
            discountPercent: pricing.discountPercent,
            discountAmountInr: pricing.savings,
          };
        }
      }

      if (currencyOk && inferredPlan && amountPaise >= requiredWebhookPaise && email && isDbConfigured && prisma) {
        const existing = await prisma.paymentRecord.findUnique({ where: { utrNumber: paymentId } });
        if (!existing || existing.status !== 'VERIFIED') {
          const userId = await ensureUserAndActivateSub(email, name, inferredPlan.id);
          if (userId) {
            await prisma.paymentRecord.upsert({
              where: { utrNumber: paymentId },
              update: {
                status: 'VERIFIED',
                verifiedAt: new Date(),
              },
              create: {
                userId,
                planId: inferredPlan.id,
                planName: payment.notes?.planName || inferredPlan.name,
                amount: amountPaise / 100,
                utrNumber: paymentId,
                upiIdUsed: 'Razorpay Live Checkout',
                status: 'VERIFIED',
                verifiedAt: new Date(),
                adminNote: `Order: ${payment.order_id || 'N/A'} (Webhook)`,
              },
            });
            if (webhookDiscountPromo) {
              await recordDiscountPromoRedemption({
                promoCodeId: webhookDiscountPromo.id,
                userId,
                planId: inferredPlan.id,
                durationDays: inferredPlan.durationDays,
                grantedUntil: new Date(Date.now() + inferredPlan.durationDays * 24 * 60 * 60 * 1000),
                discountPercent: webhookDiscountPromo.discountPercent,
                discountAmountInr: webhookDiscountPromo.discountAmountInr,
                paidAmountInr: amountPaise / 100,
              });
            }
          }
        }
      }
    }

    res.status(200).json({ status: 'ok' });
  } catch (error: any) {
    console.error('Razorpay webhook error:', error);
    res.status(200).json({ status: 'ok' }); // Always return 200 to Razorpay
  }
}

// Routes
router.post('/create-order', requireAuth, handleCreateOrder);
router.post('/verify-payment', requireAuth, handleVerifyPayment);
router.post('/razorpay/sync', requireAdmin, handleSyncRazorpay);
router.post('/razorpay/webhook', handleRazorpayWebhook);

export default router;
