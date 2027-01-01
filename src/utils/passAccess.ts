export const GATE_PASS_TIERS = new Set(['gate-complete-pass', 'gate-booster-pass']);
export const JEE_PASS_TIERS = new Set(['jee-complete-pass', 'jee-booster-pass']);
export const JAM_COMBO_TIERS = new Set(['jam-lectures-combo-pass']);
export const JAM_PASS_TIERS = new Set(['jam-complete-pass', 'jam-lectures-combo-pass', 'jam-booster-pass']);
export const BOOSTER_TIERS = new Set(['gate-booster-pass', 'jee-booster-pass', 'jam-booster-pass', 'subject-booster-pass']);

export interface PassCheckUser {
  role?: string | null;
  email?: string | null;
  isSubscribed?: boolean;
  subscriptionTier?: string | null;
  subscriptionUntil?: string | null;
  rankPushAccess?: boolean | null;
  rankPushUntil?: string | null;
  targetExam?: string | null;
}

function isStaffOrMasterEmail(user?: PassCheckUser | null): boolean {
  if (!user) return false;
  const roleUpper = String(user.role || '').toUpperCase();
  const cleanEmail = String(user.email || '').toLowerCase().trim();
  return (
    roleUpper === 'ADMIN' ||
    roleUpper === 'TEACHER' ||
    cleanEmail === 'harshsaini0912@gmail.com' ||
    cleanEmail === 'harshsaini0912@gmail'
  );
}

function hasValidPaidSubscription(user?: PassCheckUser | null): boolean {
  if (!user?.isSubscribed) return false;
  if (user.subscriptionUntil) {
    const exp = new Date(user.subscriptionUntil).getTime();
    if (Number.isFinite(exp) && exp <= Date.now()) return false;
  }
  return true;
}

export function getTierExamScope(subscriptionTier?: string | null): 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER' | null {
  if (!subscriptionTier) return null;
  const tier = subscriptionTier.toLowerCase().trim();
  if (tier.startsWith('skill-') || tier === 'gate-rank-push-pass') return null;
  if (GATE_PASS_TIERS.has(tier) || tier.startsWith('gate-')) return 'GATE';
  if (JEE_PASS_TIERS.has(tier) || tier.startsWith('jee-')) return 'JEE_MAINS';
  if (JAM_PASS_TIERS.has(tier) || tier.startsWith('jam-')) return 'IIT_JAM';
  if (tier === 'class-12-pcm-pass' || tier === 'class-10-pass') return 'OTHER';
  if (tier === 'complete-pro-pass') return null;
  return 'GATE';
}

export function getPassExamScope(user?: PassCheckUser | null): 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER' | null {
  return getTierExamScope(user?.subscriptionTier);
}

export function hasExamPassAccess(
  user?: PassCheckUser | null,
  examCategory?: string | null
): boolean {
  if (!user) return false;
  if (isStaffOrMasterEmail(user)) return true;
  const cat = String(examCategory || user.targetExam || '').toUpperCase();
  if (cat === 'OTHER') return true;
  if (!hasValidPaidSubscription(user)) return false;
  const tier = String(user.subscriptionTier || '').toLowerCase().trim();
  if (tier.startsWith('skill-') || tier === 'gate-rank-push-pass') return false;
  const passScope = getPassExamScope(user);
  if (!passScope) return true;
  if (cat === 'GATE' || cat === 'JEE_MAINS' || cat === 'IIT_JAM') {
    return passScope === cat;
  }
  return true;
}

export function hasJamLecturesAccess(user?: PassCheckUser | null): boolean {
  if (!user) return false;
  if (isStaffOrMasterEmail(user)) return true;
  if (!hasValidPaidSubscription(user)) return false;
  const tier = String(user.subscriptionTier || '').toLowerCase().trim();
  return JAM_COMBO_TIERS.has(tier) || tier === 'complete-pro-pass';
}

export function hasSpecificPlanOwnership(user: PassCheckUser | null | undefined, planId: string): boolean {
  if (!user) return false;
  if (isStaffOrMasterEmail(user)) return true;
  const cleanPlan = planId.toLowerCase().trim();
  if (cleanPlan.startsWith('skill-')) return false;
  if (cleanPlan === 'gate-rank-push-pass') return hasRankPushAccess(user);
  if (!hasValidPaidSubscription(user)) return false;
  const activeTier = String(user.subscriptionTier || '').toLowerCase().trim();
  if (activeTier === 'complete-pro-pass') return true;
  if (cleanPlan === 'complete-pro-pass') return false;
  if (cleanPlan === 'class-12-pcm-pass' || cleanPlan === 'class-10-pass') {
    return activeTier === cleanPlan;
  }
  if (cleanPlan === 'jam-lectures-combo-pass') {
    return JAM_COMBO_TIERS.has(activeTier);
  }
  const planScope = getTierExamScope(cleanPlan);
  const userScope = getPassExamScope(user);
  if (planScope && userScope === planScope) {
    // Allow Booster holders to upgrade to Complete Pass for the same exam
    if (BOOSTER_TIERS.has(activeTier) && !BOOSTER_TIERS.has(cleanPlan)) return false;
    return true;
  }
  return activeTier === cleanPlan;
}

export function formatPassScopeLabel(user?: PassCheckUser | null): string {
  if (!user?.isSubscribed) return 'Free Tier';
  const scope = getPassExamScope(user);
  const tierLower = (user.subscriptionTier || '').toLowerCase().trim();
  if (tierLower === 'complete-pro-pass') return 'All-Access Pro Pass';
  if (tierLower === 'class-12-pcm-pass') return 'Class 12 PCM Pass';
  if (tierLower === 'class-10-pass') return 'Class 10 Board Pass';
  if (scope === 'IIT_JAM') {
    if (JAM_COMBO_TIERS.has(tierLower)) return 'IIT JAM Lectures + Tests';
    if (BOOSTER_TIERS.has(tierLower)) return 'IIT JAM Booster Pass';
    return 'IIT JAM Test Series';
  }
  const isBooster = BOOSTER_TIERS.has(tierLower);
  const tierLabel = isBooster ? 'Booster Pass' : 'Pro Pass';
  if (scope === 'JEE_MAINS') return `JEE Mains ${tierLabel}`;
  if (scope === 'GATE') return `GATE ${tierLabel}`;
  return tierLabel;
}

export function hasRankPushAccess(user?: PassCheckUser | null): boolean {
  if (!user) return false;
  if (isStaffOrMasterEmail(user)) return true;
  if (!user.rankPushAccess) return false;
  if (user.rankPushUntil) {
    const exp = new Date(user.rankPushUntil).getTime();
    if (Number.isFinite(exp) && exp <= Date.now()) return false;
  }
  return true;
}
