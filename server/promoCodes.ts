import { Router, Response } from 'express';
import { prisma, isDbConfigured } from './db.js';
import {
  AuthenticatedRequest,
  invalidateLiveAuthUserCache,
  requireAdmin,
  requireAuth,
} from './auth.js';
import { getLiveKnownPlans, PlanDefinition } from './payments.js';
import { getPassExamScope, getPassTierRank, shouldKeepHigherTier } from './lib/passAccess.js';

const router = Router();

export async function getPromoEligiblePlans(): Promise<PlanDefinition[]> {
  const plans = await getLiveKnownPlans();
  return plans.filter((p) => !p.id.startsWith('skill-'));
}

export async function findEligiblePlan(planId?: string | null): Promise<PlanDefinition | undefined> {
  if (!planId || typeof planId !== 'string') return undefined;
  const plans = await getPromoEligiblePlans();
  return plans.find((p) => p.id === planId.trim());
}

export function normalizePromoCode(raw?: unknown): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

export function computeDiscountPricing(basePriceInr: number, discountPercent: number) {
  const pct = Math.max(1, Math.min(99, Math.round(discountPercent)));
  const finalPrice = Math.max(1, Math.round((basePriceInr * (100 - pct)) / 100));
  const savings = Math.max(0, basePriceInr - finalPrice);
  return {
    discountPercent: pct,
    originalPrice: basePriceInr,
    finalPrice,
    savings,
    finalAmountPaise: finalPrice * 100,
  };
}

export async function validateDiscountPromoForPlan(params: {
  code: string;
  plan: PlanDefinition;
  userId?: string | null;
}): Promise<
  | {
      ok: true;
      promoId: string;
      code: string;
      discountPercent: number;
      originalPrice: number;
      finalPrice: number;
      savings: number;
      finalAmountPaise: number;
    }
  | { ok: false; status: number; error: string }
> {
  if (!isDbConfigured || !prisma) {
    return { ok: false, status: 500, error: 'Database not connected.' };
  }

  const normalized = normalizePromoCode(params.code);
  if (!normalized) {
    return { ok: false, status: 400, error: 'Please enter a promo code.' };
  }

  const promo = await prisma.promoCode.findUnique({ where: { code: normalized } });
  if (!promo) {
    return { ok: false, status: 404, error: 'Invalid promo code. Please check the spelling and try again.' };
  }
  if (promo.promoType !== 'DISCOUNT_PERCENT' || !promo.discountPercent) {
    return {
      ok: false,
      status: 400,
      error: `"${promo.code}" is a Free Pass code, not a discount coupon. Use Apply Code directly to unlock it for free.`,
    };
  }
  if (!promo.isActive) {
    return { ok: false, status: 400, error: 'This promo code is no longer active.' };
  }
  if (promo.expiresAt && new Date(promo.expiresAt).getTime() <= Date.now()) {
    return { ok: false, status: 400, error: 'This promo code has expired.' };
  }
  if (promo.usedCount >= promo.maxUses) {
    return { ok: false, status: 409, error: 'This promo code has already reached its maximum usage limit.' };
  }
  if (promo.targetPlanId !== 'ALL' && promo.targetPlanId !== params.plan.id) {
    const target = await findEligiblePlan(promo.targetPlanId);
    return {
      ok: false,
      status: 400,
      error: `This discount code is only valid for ${target?.name || promo.targetPlanId}.`,
    };
  }

  if (params.userId) {
    const prior = await prisma.promoRedemption.findUnique({ where: { userId: params.userId } });
    if (prior) {
      return {
        ok: false,
        status: 409,
        error: 'You have already redeemed a promo code on this account (one promo per student).',
      };
    }
  }

  const pricing = computeDiscountPricing(params.plan.price, promo.discountPercent);
  return {
    ok: true,
    promoId: promo.id,
    code: promo.code,
    ...pricing,
  };
}

export async function recordDiscountPromoRedemption(params: {
  promoCodeId: string;
  userId: string;
  planId: string;
  durationDays: number;
  grantedUntil: Date;
  discountPercent: number;
  discountAmountInr: number;
  paidAmountInr: number;
}): Promise<void> {
  if (!isDbConfigured || !prisma) return;
  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.promoRedemption.findUnique({ where: { userId: params.userId } });
      if (existing) return;

      const promo = await tx.promoCode.findUnique({ where: { id: params.promoCodeId } });
      if (!promo || !promo.isActive || (promo.expiresAt && promo.expiresAt.getTime() <= Date.now())) {
        return;
      }

      const incResult = await tx.promoCode.updateMany({
        where: { id: params.promoCodeId, isActive: true, usedCount: { lt: promo.maxUses } },
        data: { usedCount: { increment: 1 } },
      });
      if (incResult.count === 0) return;

      await tx.promoRedemption.create({
        data: {
          promoCodeId: params.promoCodeId,
          userId: params.userId,
          promoType: 'DISCOUNT_PERCENT',
          discountPercent: params.discountPercent,
          discountAmountInr: params.discountAmountInr,
          paidAmountInr: params.paidAmountInr,
          targetPlanId: params.planId,
          durationDays: params.durationDays,
          grantedUntil: params.grantedUntil,
        },
      });
    });
  } catch (err) {
    console.error('Failed to record discount promo redemption:', err);
  }
}

// ─── 1. Admin: List Promo Codes, Redemptions Tracking & Eligible Plans ───
router.get('/admin', requireAdmin, async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const [promoCodes, redemptions] = await Promise.all([
      prisma.promoCode.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { redemptions: true } },
        },
      }),
      prisma.promoRedemption.findMany({
        orderBy: { redeemedAt: 'desc' },
        take: 250,
        include: {
          promoCode: {
            select: { code: true, promoType: true, discountPercent: true, targetPlanId: true, durationDays: true },
          },
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              createdAt: true,
              targetExam: true,
              isSubscribed: true,
              subscriptionTier: true,
              subscriptionUntil: true,
              rankPushAccess: true,
              rankPushUntil: true,
            },
          },
        },
      }),
    ]);

    const eligiblePlans = await getPromoEligiblePlans();
    res.json({
      promoCodes,
      redemptions,
      availablePlans: eligiblePlans.map((p) => ({
        id: p.id,
        name: p.name,
        price: p.price,
      })),
    });
  } catch (err: any) {
    console.error('Error fetching admin promo codes:', err);
    res.status(500).json({ error: err.message || 'Failed to load promo codes.' });
  }
});

// ─── 2. Admin: Create a New Promo Code (Free Pass or % Discount) ───
router.post('/admin', requireAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const code = normalizePromoCode(req.body?.code);
    if (!/^[A-Z0-9_-]{3,32}$/.test(code)) {
      res.status(400).json({
        error: 'Promo code must be 3–32 characters using only letters, numbers, - or _.',
      });
      return;
    }

    const promoType = req.body?.promoType === 'DISCOUNT_PERCENT' ? 'DISCOUNT_PERCENT' : 'FREE_ACCESS';

    let discountPercent: number | null = null;
    let durationDays = 30;
    const rawTarget = String(req.body?.targetPlanId || '').trim();

    if (promoType === 'DISCOUNT_PERCENT') {
      const pct = Number(req.body?.discountPercent);
      if (!Number.isInteger(pct) || pct < 1 || pct > 99) {
        res.status(400).json({ error: 'Discount percentage must be an integer between 1% and 99%.' });
        return;
      }
      discountPercent = pct;
      if (rawTarget !== 'ALL' && !(await findEligiblePlan(rawTarget))) {
        res.status(400).json({ error: 'Please select "All Passes" or a valid target pass.' });
        return;
      }
      durationDays = 365;
    } else {
      const plan = await findEligiblePlan(rawTarget);
      if (!plan) {
        res.status(400).json({ error: 'Please select a valid target pass for free access.' });
        return;
      }
      const d = Number(req.body?.durationDays);
      if (!Number.isInteger(d) || d < 1 || d > 3650) {
        res.status(400).json({ error: 'Duration must be between 1 and 3650 days.' });
        return;
      }
      durationDays = d;
    }

    const maxUses = Number(req.body?.maxUses);
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 100000) {
      res.status(400).json({ error: 'Max uses must be between 1 and 100,000.' });
      return;
    }

    let expiresAt: Date | null = null;
    if (req.body?.expiresAt) {
      const parsed = new Date(String(req.body.expiresAt));
      if (Number.isNaN(parsed.getTime())) {
        res.status(400).json({ error: 'Invalid code expiry date.' });
        return;
      }
      if (parsed.getTime() <= Date.now()) {
        res.status(400).json({ error: 'Code expiry date must be in the future.' });
        return;
      }
      expiresAt = parsed;
    }

    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 160) || null : null;

    const existing = await prisma.promoCode.findUnique({ where: { code } });
    if (existing) {
      res.status(409).json({ error: `Promo code "${code}" already exists.` });
      return;
    }

    const created = await prisma.promoCode.create({
      data: {
        code,
        promoType,
        discountPercent,
        targetPlanId: rawTarget,
        durationDays,
        maxUses,
        expiresAt,
        note,
        createdById: req.user?.id || null,
      },
      include: { _count: { select: { redemptions: true } } },
    });

    res.status(201).json({ success: true, promoCode: created });
  } catch (err: any) {
    console.error('Error creating promo code:', err);
    res.status(500).json({ error: err.message || 'Failed to create promo code.' });
  }
});

// ─── 3. Admin: Toggle Active Status or Update Expiry/Limit ───
router.patch('/admin/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const id = String(req.params.id);
    const data: Record<string, any> = {};
    if (typeof req.body?.isActive === 'boolean') {
      data.isActive = req.body.isActive;
    }
    if (req.body?.maxUses !== undefined) {
      const m = Number(req.body.maxUses);
      if (!Number.isInteger(m) || m < 1 || m > 100000) {
        res.status(400).json({ error: 'Invalid max uses value.' });
        return;
      }
      data.maxUses = m;
    }
    if (req.body?.expiresAt !== undefined) {
      if (!req.body.expiresAt) {
        data.expiresAt = null;
      } else {
        const d = new Date(String(req.body.expiresAt));
        if (Number.isNaN(d.getTime())) {
          res.status(400).json({ error: 'Invalid expiry date.' });
          return;
        }
        data.expiresAt = d;
      }
    }

    if (Object.keys(data).length === 0) {
      res.status(400).json({ error: 'No valid update fields provided.' });
      return;
    }

    const updated = await prisma.promoCode.update({
      where: { id },
      data,
      include: { _count: { select: { redemptions: true } } },
    });

    res.json({ success: true, promoCode: updated });
  } catch (err: any) {
    if (err?.code === 'P2025') {
      res.status(404).json({ error: 'Promo code not found.' });
      return;
    }
    console.error('Error updating promo code:', err);
    res.status(500).json({ error: err.message || 'Failed to update promo code.' });
  }
});

// ─── 4. Admin: Delete Unused Promo Code ───
router.delete('/admin/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const id = String(req.params.id);
    const existing = await prisma.promoCode.findUnique({
      where: { id },
      select: { id: true, usedCount: true },
    });
    if (!existing) {
      res.status(404).json({ error: 'Promo code not found.' });
      return;
    }
    if (existing.usedCount > 0) {
      res.status(400).json({
        error: 'Cannot delete a code that has already been redeemed. Disable it instead to keep student tracking.',
      });
      return;
    }

    await prisma.promoCode.delete({ where: { id } });
    res.json({ success: true });
  } catch (err: any) {
    console.error('Error deleting promo code:', err);
    res.status(500).json({ error: err.message || 'Failed to delete promo code.' });
  }
});

// ─── 5. Student: Preview / Validate Promo Code (Free Pass OR % Discount) ───
router.post('/preview', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const code = normalizePromoCode(req.body?.code);
    if (!code) {
      res.status(400).json({ error: 'Please enter a promo code.' });
      return;
    }

    const promo = await prisma.promoCode.findUnique({ where: { code } });
    if (!promo) {
      res.status(404).json({ error: 'Invalid promo code. Please check the spelling and try again.' });
      return;
    }
    if (!promo.isActive) {
      res.status(400).json({ error: 'This promo code is no longer active.' });
      return;
    }
    if (promo.expiresAt && new Date(promo.expiresAt).getTime() <= Date.now()) {
      res.status(400).json({ error: 'This promo code has expired.' });
      return;
    }
    if (promo.usedCount >= promo.maxUses) {
      res.status(409).json({ error: 'This promo code has already reached its maximum usage limit.' });
      return;
    }

    const prior = await prisma.promoRedemption.findUnique({ where: { userId: req.user!.id } });
    if (prior) {
      res.status(409).json({
        error: 'You have already used a promo code on this account (one promo per student).',
      });
      return;
    }

    if (promo.promoType === 'DISCOUNT_PERCENT' && promo.discountPercent) {
      const requestedPlanId = req.body?.planId ? String(req.body.planId).trim() : null;
      if (requestedPlanId) {
        const plan = await findEligiblePlan(requestedPlanId);
        if (!plan) {
          res.status(400).json({ error: 'Selected pass does not support discount promo codes.' });
          return;
        }
        if (promo.targetPlanId !== 'ALL' && promo.targetPlanId !== plan.id) {
          const allowedPlan = await findEligiblePlan(promo.targetPlanId);
          res.status(400).json({
            error: `This discount code is valid only on ${allowedPlan?.name || promo.targetPlanId}.`,
          });
          return;
        }
        const pricing = computeDiscountPricing(plan.price, promo.discountPercent);
        res.json({
          valid: true,
          promoType: 'DISCOUNT_PERCENT',
          code: promo.code,
          targetPlanId: promo.targetPlanId,
          targetPlanName: promo.targetPlanId === 'ALL' ? 'All Passes' : plan.name,
          ...pricing,
        });
        return;
      }

      const targetPlan = promo.targetPlanId === 'ALL' ? null : await findEligiblePlan(promo.targetPlanId);
      res.json({
        valid: true,
        promoType: 'DISCOUNT_PERCENT',
        code: promo.code,
        discountPercent: promo.discountPercent,
        targetPlanId: promo.targetPlanId,
        targetPlanName: promo.targetPlanId === 'ALL' ? 'All Exam Passes' : targetPlan?.name || promo.targetPlanId,
      });
      return;
    }

    const freePlan = await findEligiblePlan(promo.targetPlanId);
    res.json({
      valid: true,
      promoType: 'FREE_ACCESS',
      code: promo.code,
      targetPlanId: promo.targetPlanId,
      targetPlanName: freePlan?.name || promo.targetPlanId,
      durationDays: promo.durationDays,
    });
  } catch (err: any) {
    console.error('Error previewing promo code:', err);
    res.status(500).json({ error: err.message || 'Failed to validate promo code.' });
  }
});

// ─── 6. Student: Check My Existing Promo Redemption Status ───
router.get('/my-status', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const redemption = await prisma.promoRedemption.findUnique({
      where: { userId: req.user!.id },
      include: {
        promoCode: { select: { code: true, promoType: true, discountPercent: true } },
      },
    });

    if (!redemption) {
      res.json({ hasRedeemed: false, redemption: null });
      return;
    }

    const plan = await findEligiblePlan(redemption.targetPlanId);
    res.json({
      hasRedeemed: true,
      redemption: {
        code: redemption.promoCode.code,
        promoType: redemption.promoType,
        discountPercent: redemption.discountPercent,
        paidAmountInr: redemption.paidAmountInr,
        targetPlanId: redemption.targetPlanId,
        targetPlanName: plan?.name || redemption.targetPlanId,
        durationDays: redemption.durationDays,
        grantedUntil: redemption.grantedUntil,
        redeemedAt: redemption.redeemedAt,
        isActive: new Date(redemption.grantedUntil).getTime() > Date.now(),
      },
    });
  } catch (err: any) {
    console.error('Error checking promo status:', err);
    res.status(500).json({ error: err.message || 'Failed to check promo status.' });
  }
});

// ─── 7. Student: Redeem Free-Access Promo Code (Trial / 1-Year Free) ───
router.post('/redeem', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const userId = req.user!.id;
    const code = normalizePromoCode(req.body?.code);
    if (!code) {
      res.status(400).json({ error: 'Please enter a promo code.' });
      return;
    }

    const result = await prisma.$transaction(async (tx) => {
      const promo = await tx.promoCode.findUnique({ where: { code } });
      if (!promo) {
        return { status: 404, error: 'Invalid promo code. Please check the spelling and try again.' };
      }
      if (!promo.isActive) {
        return { status: 400, error: 'This promo code is no longer active.' };
      }
      if (promo.expiresAt && new Date(promo.expiresAt).getTime() <= Date.now()) {
        return { status: 400, error: 'This promo code has expired.' };
      }
      if (promo.usedCount >= promo.maxUses) {
        return { status: 409, error: 'This promo code has already reached its maximum usage limit.' };
      }
      if (promo.promoType === 'DISCOUNT_PERCENT') {
        const target = promo.targetPlanId === 'ALL' ? null : await findEligiblePlan(promo.targetPlanId);
        return {
          status: 400,
          isDiscountCode: true,
          discountPercent: promo.discountPercent,
          targetPlanId: promo.targetPlanId,
          targetPlanName: target?.name || 'Any Exam Pass',
          error: `"${promo.code}" gives ${promo.discountPercent}% OFF at checkout. Select your pass below or click Buy to apply this discount!`,
        };
      }

      const priorRedemption = await tx.promoRedemption.findUnique({ where: { userId } });
      if (priorRedemption) {
        return {
          status: 409,
          error: 'You have already used a promo code on this account. Only one promo trial is allowed per student.',
        };
      }

      const plan = await findEligiblePlan(promo.targetPlanId);
      if (!plan) {
        return { status: 400, error: 'This promo code points to an unavailable pass.' };
      }

      const dbUser = await tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          isSubscribed: true,
          subscriptionTier: true,
          subscriptionUntil: true,
          rankPushAccess: true,
          rankPushUntil: true,
        },
      });
      if (!dbUser) {
        return { status: 404, error: 'Student account not found.' };
      }

      const now = Date.now();
      const promoExpiry = new Date(now + promo.durationDays * 24 * 60 * 60 * 1000);
      const isRankPush = plan.id === 'gate-rank-push-pass';

      if (isRankPush) {
        const activeRankUntil =
          dbUser.rankPushAccess && dbUser.rankPushUntil && new Date(dbUser.rankPushUntil).getTime() > now
            ? new Date(dbUser.rankPushUntil)
            : null;
        if (activeRankUntil && activeRankUntil.getTime() >= promoExpiry.getTime()) {
          return {
            status: 400,
            error: `Your GATE DA Rank Push Pass is already active until ${activeRankUntil.toLocaleDateString('en-IN')}.`,
          };
        }
      } else {
        const activeUntil =
          dbUser.isSubscribed && dbUser.subscriptionUntil && new Date(dbUser.subscriptionUntil).getTime() > now
            ? new Date(dbUser.subscriptionUntil)
            : null;
        const currentScope = getPassExamScope({ subscriptionTier: dbUser.subscriptionTier });
        const promoScope = getPassExamScope({ subscriptionTier: plan.id });
        const coversSameOrBroader =
          dbUser.subscriptionTier === 'complete-pro-pass' ||
          dbUser.subscriptionTier === plan.id ||
          (currentScope && promoScope && currentScope === promoScope && getPassTierRank(dbUser.subscriptionTier) >= getPassTierRank(plan.id));

        if (activeUntil && coversSameOrBroader && activeUntil.getTime() >= promoExpiry.getTime()) {
          return {
            status: 400,
            error: `You already have an active pass covering ${plan.name} until ${activeUntil.toLocaleDateString('en-IN')}.`,
          };
        }
      }

      const claimed = await tx.promoCode.updateMany({
        where: {
          id: promo.id,
          isActive: true,
          usedCount: { lt: promo.maxUses },
        },
        data: { usedCount: { increment: 1 } },
      });

      if (claimed.count === 0) {
        return { status: 409, error: 'This promo code has already reached its maximum usage limit.' };
      }

      let grantedUntil = promoExpiry;

      if (isRankPush) {
        await tx.user.update({
          where: { id: userId },
          data: {
            rankPushAccess: true,
            rankPushUntil: grantedUntil,
          },
        });
      } else {
        const activeUntil =
          dbUser.isSubscribed && dbUser.subscriptionUntil && new Date(dbUser.subscriptionUntil).getTime() > now
            ? new Date(dbUser.subscriptionUntil)
            : null;
        const isDowngradeTier = Boolean(activeUntil && shouldKeepHigherTier(dbUser.subscriptionTier, plan.id));

        grantedUntil =
          activeUntil && activeUntil.getTime() > promoExpiry.getTime() && isDowngradeTier ? activeUntil : promoExpiry;

        await tx.user.update({
          where: { id: userId },
          data: {
            isSubscribed: true,
            subscriptionTier: isDowngradeTier ? dbUser.subscriptionTier : plan.id,
            subscriptionUntil: grantedUntil,
          },
        });
      }

      await tx.promoRedemption.create({
        data: {
          promoCodeId: promo.id,
          userId,
          promoType: 'FREE_ACCESS',
          targetPlanId: plan.id,
          durationDays: promo.durationDays,
          grantedUntil,
        },
      });

      return {
        status: 200,
        email: dbUser.email,
        data: {
          success: true,
          message: `${plan.name} unlocked for ${promo.durationDays} days!`,
          code: promo.code,
          promoType: 'FREE_ACCESS',
          targetPlanId: plan.id,
          targetPlanName: plan.name,
          durationDays: promo.durationDays,
          grantedUntil: grantedUntil.toISOString(),
        },
      };
    });

    if (result.status !== 200) {
      res.status(result.status).json(result);
      return;
    }

    if (result.email) {
      invalidateLiveAuthUserCache(result.email);
    }

    res.json(result.data);
  } catch (err: any) {
    if (err?.code === 'P2002') {
      res.status(409).json({
        error: 'You have already used a promo code on this account. Only one promo trial is allowed per student.',
      });
      return;
    }
    console.error('Error redeeming promo code:', err);
    res.status(500).json({ error: err.message || 'Failed to redeem promo code.' });
  }
});

export default router;
