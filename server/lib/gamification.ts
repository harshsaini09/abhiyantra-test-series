import { prisma, isDbConfigured } from '../db.js';
import { isUserPassActive } from './passAccess.js';

export interface LevelInfo {
  level: number;
  title: string;
  minXp: number;
  nextLevelXp: number | null;
  nextLevelTitle: string | null;
  xpIntoLevel: number;
  xpNeededForNext: number;
  progressPercent: number;
}

export interface BadgeStatus {
  key: string;
  title: string;
  description: string;
  icon: 'trophy' | 'flame' | 'target' | 'award' | 'zap' | 'crown';
  earned: boolean;
  unlockedAt: string | null;
  progressText: string;
}

export interface GamificationSummary {
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: string | null;
  streakActiveToday: boolean;
  canFreezeMissedDay: boolean;
  streakFreezesLeft: number;
  isPro: boolean;
  totalXp: number;
  levelInfo: LevelInfo;
  dailyGoal: {
    target: number;
    done: number;
    completed: boolean;
    progressPercent: number;
  };
  badges: BadgeStatus[];
}

export interface GamificationDelta extends GamificationSummary {
  xpEarned: number;
  xpBreakdown: {
    correctXp: number;
    completionBonus: number;
    dailyGoalBonus: number;
  };
  leveledUp: boolean;
  previousLevelTitle: string;
  justCompletedDailyGoal: boolean;
  freezeAutoUsed: boolean;
  newlyUnlockedBadges: BadgeStatus[];
}

const LEVELS: Array<{ level: number; title: string; minXp: number }> = [
  { level: 1, title: 'Beginner', minXp: 0 },
  { level: 2, title: 'Learner', minXp: 200 },
  { level: 3, title: 'Challenger', minXp: 600 },
  { level: 4, title: 'Ranker', minXp: 1500 },
  { level: 5, title: 'Topper', minXp: 3500 },
  { level: 6, title: 'Grandmaster', minXp: 7500 },
];

export const BADGE_DEFS = [
  {
    key: 'FIRST_TEST',
    title: 'First Step',
    description: 'Completed your first test on Abhiyantra.',
    icon: 'zap' as const,
  },
  {
    key: 'STREAK_7',
    title: '7-Day Streak',
    description: 'Practiced 7 consecutive days without missing.',
    icon: 'flame' as const,
  },
  {
    key: 'STREAK_30',
    title: '30-Day Unstoppable',
    description: 'Maintained a 30-day daily practice streak.',
    icon: 'crown' as const,
  },
  {
    key: 'NAT_MASTER',
    title: 'NAT Master',
    description: 'Solved 50+ Numerical Answer Type questions correctly.',
    icon: 'target' as const,
  },
  {
    key: 'FULL_MOCK_FINISHER',
    title: 'Full Mock Finisher',
    description: 'Completed a 60+ question full-length mock exam.',
    icon: 'trophy' as const,
  },
  {
    key: 'HIGH_ACCURACY_90',
    title: 'Sharpshooter 90%',
    description: 'Scored 90%+ accuracy in an Exam-mode test (10+ Qs).',
    icon: 'award' as const,
  },
];

export function getIstDateKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function diffDaysIst(prevDateKey: string | null | undefined, currDateKey: string): number | null {
  if (!prevDateKey || !/^\d{4}-\d{2}-\d{2}$/.test(prevDateKey)) return null;
  const a = new Date(`${prevDateKey}T00:00:00Z`).getTime();
  const b = new Date(`${currDateKey}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function computeLevelInfo(totalXp: number): LevelInfo {
  const safeXp = Math.max(0, Math.floor(totalXp || 0));
  let current = LEVELS[0];
  let next: { level: number; title: string; minXp: number } | null = null;
  for (let i = 0; i < LEVELS.length; i++) {
    if (safeXp >= LEVELS[i].minXp) {
      current = LEVELS[i];
      next = LEVELS[i + 1] || null;
    }
  }
  if (!next) {
    return {
      level: current.level,
      title: current.title,
      minXp: current.minXp,
      nextLevelXp: null,
      nextLevelTitle: null,
      xpIntoLevel: safeXp - current.minXp,
      xpNeededForNext: 0,
      progressPercent: 100,
    };
  }
  const span = Math.max(1, next.minXp - current.minXp);
  const into = safeXp - current.minXp;
  return {
    level: current.level,
    title: current.title,
    minXp: current.minXp,
    nextLevelXp: next.minXp,
    nextLevelTitle: next.title,
    xpIntoLevel: into,
    xpNeededForNext: Math.max(0, next.minXp - safeXp),
    progressPercent: Math.min(100, Math.max(0, Math.round((into / span) * 100))),
  };
}

function buildBadges(
  earnedMap: Map<string, Date>,
  stats: { currentStreak: number; longestStreak: number; natCorrectCount: number; fullMocksCompleted: number; totalTests: number }
): BadgeStatus[] {
  return BADGE_DEFS.map((def) => {
    const unlockedAt = earnedMap.get(def.key) || null;
    let progressText = unlockedAt ? 'Unlocked' : 'Locked';
    if (!unlockedAt) {
      if (def.key === 'FIRST_TEST') progressText = `${Math.min(1, stats.totalTests)} / 1 test`;
      else if (def.key === 'STREAK_7') progressText = `${Math.min(7, stats.longestStreak)} / 7 days`;
      else if (def.key === 'STREAK_30') progressText = `${Math.min(30, stats.longestStreak)} / 30 days`;
      else if (def.key === 'NAT_MASTER') progressText = `${Math.min(50, stats.natCorrectCount)} / 50 NAT`;
      else if (def.key === 'FULL_MOCK_FINISHER') progressText = `${Math.min(1, stats.fullMocksCompleted)} / 1 mock`;
      else if (def.key === 'HIGH_ACCURACY_90') progressText = 'Score ≥90% in Exam (10+ Qs)';
    }
    return {
      ...def,
      earned: Boolean(unlockedAt),
      unlockedAt: unlockedAt ? unlockedAt.toISOString() : null,
      progressText,
    };
  });
}

export async function getUserGamificationSummary(userId: string): Promise<GamificationSummary | null> {
  if (!isDbConfigured || !prisma) return null;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      currentStreak: true,
      longestStreak: true,
      lastActiveDate: true,
      streakFreezesLeft: true,
      isSubscribed: true,
      subscriptionUntil: true,
      totalXp: true,
      dailyQuestionTarget: true,
      dailyQuestionsDone: true,
      dailyGoalDate: true,
      natCorrectCount: true,
      fullMocksCompleted: true,
      badges: { select: { badgeKey: true, unlockedAt: true } },
      _count: { select: { reportCards: true } },
    },
  });
  if (!user) return null;

  const todayIst = getIstDateKey();
  const diff = diffDaysIst(user.lastActiveDate, todayIst);
  const isPro = isUserPassActive(user);

  const streakActiveToday = diff === 0;
  // If user practiced yesterday (diff === 1) or today (diff === 0), streak is intact.
  // If diff === 2, 1 day was missed and can be saved with a Streak Freeze (Pro feature).
  const canFreezeMissedDay = diff === 2 && user.currentStreak > 0;
  const displayStreak = diff !== null && diff > 2 ? 0 : user.currentStreak;

  const doneToday = user.dailyGoalDate === todayIst ? user.dailyQuestionsDone : 0;
  const target = Math.max(5, user.dailyQuestionTarget || 20);
  const completed = doneToday >= target;

  const earnedMap = new Map(user.badges.map((b) => [b.badgeKey, b.unlockedAt]));

  return {
    currentStreak: displayStreak,
    longestStreak: user.longestStreak,
    lastActiveDate: user.lastActiveDate,
    streakActiveToday,
    canFreezeMissedDay,
    streakFreezesLeft: user.streakFreezesLeft,
    isPro,
    totalXp: user.totalXp,
    levelInfo: computeLevelInfo(user.totalXp),
    dailyGoal: {
      target,
      done: doneToday,
      completed,
      progressPercent: Math.min(100, Math.round((doneToday / target) * 100)),
    },
    badges: buildBadges(earnedMap, {
      currentStreak: displayStreak,
      longestStreak: user.longestStreak,
      natCorrectCount: user.natCorrectCount,
      fullMocksCompleted: user.fullMocksCompleted,
      totalTests: user._count.reportCards,
    }),
  };
}

export async function recordTestGamification(
  userId: string,
  input: {
    mode: string;
    totalQuestions: number;
    maxMarks: number;
    accuracy: number;
    correctCount: number;
    incorrectCount: number;
    natCorrectInTest: number;
  }
): Promise<GamificationDelta | null> {
  if (!isDbConfigured || !prisma) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      currentStreak: true,
      longestStreak: true,
      lastActiveDate: true,
      streakFreezesLeft: true,
      isSubscribed: true,
      subscriptionUntil: true,
      totalXp: true,
      dailyQuestionTarget: true,
      dailyQuestionsDone: true,
      dailyGoalDate: true,
      natCorrectCount: true,
      fullMocksCompleted: true,
      badges: { select: { badgeKey: true, unlockedAt: true } },
    },
  });
  if (!user) return null;

  const todayIst = getIstDateKey();
  const isPro = isUserPassActive(user);
  const diff = diffDaysIst(user.lastActiveDate, todayIst);

  let nextStreak = user.currentStreak;
  let freezesLeft = user.streakFreezesLeft;
  let freezeAutoUsed = false;

  if (diff === null) {
    nextStreak = 1;
  } else if (diff === 0) {
    nextStreak = Math.max(1, user.currentStreak);
  } else if (diff === 1) {
    nextStreak = user.currentStreak + 1;
  } else if (diff === 2 && isPro && freezesLeft > 0 && user.currentStreak > 0) {
    nextStreak = user.currentStreak + 1;
    freezesLeft -= 1;
    freezeAutoUsed = true;
  } else {
    nextStreak = 1;
  }

  const nextLongest = Math.max(user.longestStreak, nextStreak);
  const prevDoneToday = user.dailyGoalDate === todayIst ? user.dailyQuestionsDone : 0;
  const target = Math.max(5, user.dailyQuestionTarget || 20);
  const attemptedInTest = Math.max(0, input.correctCount + input.incorrectCount);
  const nextDoneToday = prevDoneToday + attemptedInTest;
  const justCompletedDailyGoal = prevDoneToday < target && nextDoneToday >= target;

  const isFullMock = input.totalQuestions >= 60 && input.maxMarks >= 100;
  const correctXp = Math.max(0, input.correctCount) * 10;
  const completionBonus = isFullMock ? 50 : 25;
  const dailyGoalBonus = justCompletedDailyGoal ? 20 : 0;
  const xpEarned = correctXp + completionBonus + dailyGoalBonus;

  const prevLevel = computeLevelInfo(user.totalXp);
  const nextTotalXp = user.totalXp + xpEarned;
  const nextLevel = computeLevelInfo(nextTotalXp);

  const nextNatCorrect = user.natCorrectCount + Math.max(0, input.natCorrectInTest);
  const nextFullMocks = user.fullMocksCompleted + (isFullMock ? 1 : 0);

  await prisma.user.update({
    where: { id: userId },
    data: {
      currentStreak: nextStreak,
      longestStreak: nextLongest,
      lastActiveDate: todayIst,
      streakFreezesLeft: freezesLeft,
      ...(freezeAutoUsed ? { lastFreezeUsedDate: todayIst } : {}),
      totalXp: nextTotalXp,
      dailyQuestionsDone: nextDoneToday,
      dailyGoalDate: todayIst,
      natCorrectCount: nextNatCorrect,
      fullMocksCompleted: nextFullMocks,
    },
  });

  // Check badge unlocks
  const existingKeys = new Set(user.badges.map((b) => b.badgeKey));
  const candidateKeys: string[] = ['FIRST_TEST'];
  if (nextStreak >= 7 || nextLongest >= 7) candidateKeys.push('STREAK_7');
  if (nextStreak >= 30 || nextLongest >= 30) candidateKeys.push('STREAK_30');
  if (nextNatCorrect >= 50) candidateKeys.push('NAT_MASTER');
  if (nextFullMocks >= 1) candidateKeys.push('FULL_MOCK_FINISHER');
  if (input.mode === 'EXAM' && input.totalQuestions >= 10 && input.accuracy >= 90) {
    candidateKeys.push('HIGH_ACCURACY_90');
  }

  const newKeys = candidateKeys.filter((k) => !existingKeys.has(k));
  const now = new Date();
  if (newKeys.length > 0) {
    await prisma.userBadge.createMany({
      data: newKeys.map((badgeKey) => ({ userId, badgeKey, unlockedAt: now })),
      skipDuplicates: true,
    });
  }

  const earnedMap = new Map(user.badges.map((b) => [b.badgeKey, b.unlockedAt]));
  for (const k of newKeys) earnedMap.set(k, now);

  const badges = buildBadges(earnedMap, {
    currentStreak: nextStreak,
    longestStreak: nextLongest,
    natCorrectCount: nextNatCorrect,
    fullMocksCompleted: nextFullMocks,
    totalTests: 1,
  });

  return {
    currentStreak: nextStreak,
    longestStreak: nextLongest,
    lastActiveDate: todayIst,
    streakActiveToday: true,
    canFreezeMissedDay: false,
    streakFreezesLeft: freezesLeft,
    isPro,
    totalXp: nextTotalXp,
    levelInfo: nextLevel,
    dailyGoal: {
      target,
      done: nextDoneToday,
      completed: nextDoneToday >= target,
      progressPercent: Math.min(100, Math.round((nextDoneToday / target) * 100)),
    },
    badges,
    xpEarned,
    xpBreakdown: { correctXp, completionBonus, dailyGoalBonus },
    leveledUp: nextLevel.level > prevLevel.level,
    previousLevelTitle: prevLevel.title,
    justCompletedDailyGoal,
    freezeAutoUsed,
    newlyUnlockedBadges: badges.filter((b) => newKeys.includes(b.key)),
  };
}

export async function useStreakFreezeForUser(userId: string): Promise<{ ok: boolean; error?: string; summary?: GamificationSummary | null }> {
  if (!isDbConfigured || !prisma) return { ok: false, error: 'Database unavailable.' };
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      currentStreak: true,
      lastActiveDate: true,
      streakFreezesLeft: true,
      isSubscribed: true,
      subscriptionUntil: true,
    },
  });
  if (!user) return { ok: false, error: 'User not found.' };
  if (!isUserPassActive(user)) {
    return { ok: false, error: 'Streak Freeze is a Pro Pass feature.' };
  }
  if (user.streakFreezesLeft <= 0) {
    return { ok: false, error: 'No streak freezes remaining.' };
  }
  const todayIst = getIstDateKey();
  const diff = diffDaysIst(user.lastActiveDate, todayIst);
  if (diff !== 2 || user.currentStreak <= 0) {
    return { ok: false, error: 'Streak freeze is only needed when exactly 1 day was missed.' };
  }

  // Shift lastActiveDate to yesterday IST so today remains ready to extend the streak
  const yesterday = new Date(Date.now() - 86_400_000);
  const yesterdayIst = getIstDateKey(yesterday);
  await prisma.user.update({
    where: { id: userId },
    data: {
      lastActiveDate: yesterdayIst,
      streakFreezesLeft: user.streakFreezesLeft - 1,
      lastFreezeUsedDate: todayIst,
    },
  });
  const summary = await getUserGamificationSummary(userId);
  return { ok: true, summary };
}

export async function updateDailyGoalForUser(userId: string, target: number): Promise<GamificationSummary | null> {
  if (!isDbConfigured || !prisma) return null;
  const clamped = Math.max(5, Math.min(100, Math.round(target)));
  await prisma.user.update({
    where: { id: userId },
    data: { dailyQuestionTarget: clamped },
  });
  return getUserGamificationSummary(userId);
}
