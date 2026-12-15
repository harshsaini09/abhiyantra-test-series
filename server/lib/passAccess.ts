export const GATE_PASS_TIERS = new Set(['gate-complete-pass', 'gate-booster-pass']);
export const JEE_PASS_TIERS = new Set(['jee-complete-pass', 'jee-booster-pass']);
export const JAM_PASS_TIERS = new Set(['jam-complete-pass', 'jam-booster-pass']);
export const BOOSTER_TIERS = new Set(['gate-booster-pass', 'jee-booster-pass', 'jam-booster-pass', 'subject-booster-pass']);

export interface PassCheckUser {
  role?: string | null;
  email?: string | null;
  isSubscribed?: boolean;
  subscriptionTier?: string | null;
  subscriptionUntil?: string | null;
  targetExam?: string | null;
}

export function getPassExamScope(user?: PassCheckUser | null): 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | null {
  if (!user?.subscriptionTier) return null;
  const tier = user.subscriptionTier.toLowerCase().trim();
  if (GATE_PASS_TIERS.has(tier) || tier.startsWith('gate-')) return 'GATE';
  if (JEE_PASS_TIERS.has(tier) || tier.startsWith('jee-')) return 'JEE_MAINS';
  if (JAM_PASS_TIERS.has(tier) || tier.startsWith('jam-')) return 'IIT_JAM';
  return 'GATE';
}

export function hasExamPassAccess(
  user?: PassCheckUser | null,
  examCategory?: string | null
): boolean {
  if (!user) return false;
  const roleUpper = String(user.role || '').toUpperCase();
  const cleanEmail = String(user.email || '').toLowerCase().trim();
  if (roleUpper === 'ADMIN' || roleUpper === 'TEACHER' || cleanEmail === 'harshsaini0912@gmail.com') {
    return true;
  }
  const cat = String(examCategory || user.targetExam || '').toUpperCase();
  if (cat === 'OTHER') return true;
  if (!user.isSubscribed) return false;
  if (user.subscriptionUntil) {
    const exp = new Date(user.subscriptionUntil).getTime();
    if (Number.isFinite(exp) && exp <= Date.now()) return false;
  }
  const passScope = getPassExamScope(user);
  if (!passScope) return true;
  if (cat === 'GATE' || cat === 'JEE_MAINS' || cat === 'IIT_JAM') {
    return passScope === cat;
  }
  return true;
}

export function isBoosterOnlyTier(tier?: string | null): boolean {
  if (!tier) return false;
  return BOOSTER_TIERS.has(tier.toLowerCase().trim());
}
