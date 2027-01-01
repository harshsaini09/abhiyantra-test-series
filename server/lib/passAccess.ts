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
  rankPushUntil?: string | Date | null;
  targetExam?: string | null;
}

export function getPassTierRank(tier?: string | null): number {
  if (!tier) return 0;
  const normalized = tier.toLowerCase().trim();
  if (normalized === 'complete-pro-pass') return 4;
  if (JAM_COMBO_TIERS.has(normalized)) return 3;
  if (['gate-complete-pass', 'jee-complete-pass', 'jam-complete-pass', 'class-12-pcm-pass', 'class-10-pass'].includes(normalized)) {
    return 2;
  }
  if (BOOSTER_TIERS.has(normalized)) return 1;
  return 1;
}

export function getPassExamScope(user?: PassCheckUser | null): 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER' | null {
  if (!user?.subscriptionTier) return null;
  const tier = user.subscriptionTier.toLowerCase().trim();
  if (tier.startsWith('skill-') || tier === 'gate-rank-push-pass') return null;
  if (GATE_PASS_TIERS.has(tier) || tier.startsWith('gate-')) return 'GATE';
  if (JEE_PASS_TIERS.has(tier) || tier.startsWith('jee-')) return 'JEE_MAINS';
  if (JAM_PASS_TIERS.has(tier) || tier.startsWith('jam-')) return 'IIT_JAM';
  if (tier === 'class-12-pcm-pass' || tier === 'class-10-pass') return 'OTHER';
  if (tier === 'complete-pro-pass') return null;
  return 'GATE';
}

export function shouldKeepHigherTier(existingTier?: string | null, newTier?: string | null): boolean {
  if (!existingTier) return false;
  const existingNorm = existingTier.toLowerCase().trim();
  if (existingNorm === 'complete-pro-pass') {
    return getPassTierRank(existingTier) > getPassTierRank(newTier);
  }
  const existingScope = getPassExamScope({ subscriptionTier: existingTier });
  const newScope = getPassExamScope({ subscriptionTier: newTier });
  return existingScope === newScope && getPassTierRank(existingTier) > getPassTierRank(newTier);
}

export function hasExamPassAccess(
  user?: PassCheckUser | null,
  examCategory?: string | null
): boolean {
  if (!user) return false;
  const roleUpper = String(user.role || '').toUpperCase();
  const cleanEmail = String(user.email || '').toLowerCase().trim();
  if (
    roleUpper === 'ADMIN' ||
    roleUpper === 'TEACHER' ||
    cleanEmail === 'harshsaini0912@gmail.com' ||
    cleanEmail === 'harshsaini0912@gmail'
  ) {
    return true;
  }
  const cat = String(examCategory || user.targetExam || '').toUpperCase();
  if (cat === 'OTHER') return true;
  if (!user.isSubscribed) return false;
  if (user.subscriptionUntil) {
    const exp = new Date(user.subscriptionUntil).getTime();
    if (Number.isFinite(exp) && exp <= Date.now()) return false;
  }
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
  const roleUpper = String(user.role || '').toUpperCase();
  const cleanEmail = String(user.email || '').toLowerCase().trim();
  if (roleUpper === 'ADMIN' || roleUpper === 'TEACHER' || cleanEmail === 'harshsaini0912@gmail.com') {
    return true;
  }
  if (!user.isSubscribed) return false;
  if (user.subscriptionUntil) {
    const exp = new Date(user.subscriptionUntil).getTime();
    if (Number.isFinite(exp) && exp <= Date.now()) return false;
  }
  const tier = String(user.subscriptionTier || '').toLowerCase().trim();
  return JAM_COMBO_TIERS.has(tier);
}

export function isBoosterOnlyTier(tier?: string | null): boolean {
  if (!tier) return false;
  return BOOSTER_TIERS.has(tier.toLowerCase().trim());
}

export function hasRankPushAccess(user?: PassCheckUser | null): boolean {
  if (!user) return false;
  const roleUpper = String(user.role || '').toUpperCase();
  const cleanEmail = String(user.email || '').toLowerCase().trim();
  if (roleUpper === 'ADMIN' || roleUpper === 'TEACHER' || cleanEmail === 'harshsaini0912@gmail.com') {
    return true;
  }
  if (!user.rankPushAccess) return false;
  if (user.rankPushUntil) {
    const exp = new Date(user.rankPushUntil).getTime();
    if (Number.isFinite(exp) && exp <= Date.now()) return false;
  }
  return true;
}
