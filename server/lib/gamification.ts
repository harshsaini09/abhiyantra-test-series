import { prisma, isDbConfigured } from '../db.js';

function isUserPassActive(user: { isSubscribed?: boolean; subscriptionUntil?: Date | null }): boolean {
  return Boolean(user.isSubscribed && (!user.subscriptionUntil || new Date(user.subscriptionUntil) > new Date()));
}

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

export type BadgeIconName =
  | 'trophy'
  | 'flame'
  | 'target'
  | 'award'
  | 'zap'
  | 'crown'
  | 'sparkles'
  | 'shield'
  | 'sun'
  | 'moon'
  | 'rocket'
  | 'swords'
  | 'medal'
  | 'gem'
  | 'flag'
  | 'star';

export interface BadgeStatus {
  key: string;
  title: string;
  description: string;
  icon: BadgeIconName;
  earned: boolean;
  unlockedAt: string | null;
  celebratedAt?: string | null;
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
  uncelebratedBadges: BadgeStatus[];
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
  { level: 7, title: 'Titan', minXp: 12000 },
  { level: 8, title: 'Conqueror', minXp: 18000 },
  { level: 9, title: 'Legend', minXp: 26000 },
  { level: 10, title: 'Immortal', minXp: 36000 },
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
  {
    key: 'PERFECT_100',
    title: 'Perfectionist 100%',
    description: 'Scored 100% marks with zero mistakes in an Exam-mode test (10+ Qs).',
    icon: 'sparkles' as const,
  },
  {
    key: 'ZERO_NEGATIVE',
    title: 'Zero Negative Ninja',
    description: 'Completed a 15+ Q Exam-mode test with zero wrong answers.',
    icon: 'shield' as const,
  },
  {
    key: 'EARLY_BIRD',
    title: 'Early Bird',
    description: 'Submitted a test between 5:00 AM and 8:00 AM IST.',
    icon: 'sun' as const,
  },
  {
    key: 'NIGHT_OWL',
    title: 'Night Owl',
    description: 'Submitted a late-night study test between 11:00 PM and 3:00 AM IST.',
    icon: 'moon' as const,
  },
  {
    key: 'DAILY_HAT_TRICK',
    title: 'Hat-Trick Day',
    description: 'Completed 3 or more tests in a single day.',
    icon: 'rocket' as const,
  },
  {
    key: 'WEEKEND_WARRIOR',
    title: 'Weekend Warrior',
    description: 'Practiced on both Saturday and Sunday of the same weekend.',
    icon: 'swords' as const,
  },
  {
    key: 'TESTS_10',
    title: 'Test Veteran',
    description: 'Completed 10 tests across your preparation journey.',
    icon: 'medal' as const,
  },
  {
    key: 'TESTS_25',
    title: 'Exam Grinder',
    description: 'Completed 25 tests on Abhiyantra.',
    icon: 'gem' as const,
  },
  {
    key: 'MARATHON_5_MOCKS',
    title: 'Mock Marathoner',
    description: 'Completed 5 full-length (60+ Q) mock examinations.',
    icon: 'flag' as const,
  },
  {
    key: 'XP_5000',
    title: '5K XP Titan',
    description: 'Earned 5,000+ total XP through consistent practice.',
    icon: 'star' as const,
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
  stats: { currentStreak: number; longestStreak: number; natCorrectCount: number; fullMocksCompleted: number; totalTests: number; totalXp: number },
  celebratedMap?: Map<string, Date | null>
): BadgeStatus[] {
  return BADGE_DEFS.map((def) => {
    const unlockedAt = earnedMap.get(def.key) || null;
    const celebratedAt = celebratedMap?.get(def.key) || null;
    let progressText = unlockedAt ? 'Unlocked' : 'Locked';
    if (!unlockedAt) {
      if (def.key === 'FIRST_TEST') progressText = `${Math.min(1, stats.totalTests)} / 1 test`;
      else if (def.key === 'STREAK_7') progressText = `${Math.min(7, stats.longestStreak)} / 7 days`;
      else if (def.key === 'STREAK_30') progressText = `${Math.min(30, stats.longestStreak)} / 30 days`;
      else if (def.key === 'NAT_MASTER') progressText = `${Math.min(50, stats.natCorrectCount)} / 50 NAT`;
      else if (def.key === 'FULL_MOCK_FINISHER') progressText = `${Math.min(1, stats.fullMocksCompleted)} / 1 mock`;
      else if (def.key === 'HIGH_ACCURACY_90') progressText = 'Score ≥90% in Exam (10+ Qs)';
      else if (def.key === 'PERFECT_100') progressText = '100% score in Exam (10+ Qs)';
      else if (def.key === 'ZERO_NEGATIVE') progressText = '0 wrong in Exam (15+ Qs)';
      else if (def.key === 'EARLY_BIRD') progressText = 'Submit 5–8 AM IST';
      else if (def.key === 'NIGHT_OWL') progressText = 'Submit 11 PM–3 AM IST';
      else if (def.key === 'DAILY_HAT_TRICK') progressText = '3+ tests in 1 day';
      else if (def.key === 'WEEKEND_WARRIOR') progressText = 'Sat + Sun same weekend';
      else if (def.key === 'TESTS_10') progressText = `${Math.min(10, stats.totalTests)} / 10 tests`;
      else if (def.key === 'TESTS_25') progressText = `${Math.min(25, stats.totalTests)} / 25 tests`;
      else if (def.key === 'MARATHON_5_MOCKS') progressText = `${Math.min(5, stats.fullMocksCompleted)} / 5 mocks`;
      else if (def.key === 'XP_5000') progressText = `${Math.min(5000, stats.totalXp).toLocaleString()} / 5,000 XP`;
    }
    return {
      ...def,
      earned: Boolean(unlockedAt),
      unlockedAt: unlockedAt ? unlockedAt.toISOString() : null,
      celebratedAt: celebratedAt ? celebratedAt.toISOString() : null,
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
      badges: { select: { badgeKey: true, unlockedAt: true, celebratedAt: true } },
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
  const celebratedMap = new Map(user.badges.map((b) => [b.badgeKey, b.celebratedAt ?? null]));
  const badges = buildBadges(
    earnedMap,
    {
      currentStreak: displayStreak,
      longestStreak: user.longestStreak,
      natCorrectCount: user.natCorrectCount,
      fullMocksCompleted: user.fullMocksCompleted,
      totalTests: user._count.reportCards,
      totalXp: user.totalXp,
    },
    celebratedMap
  );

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
    badges,
    uncelebratedBadges: badges.filter((b) => b.earned && !b.celebratedAt),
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
      badges: { select: { badgeKey: true, unlockedAt: true, celebratedAt: true } },
      _count: { select: { reportCards: true } },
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
  const now = new Date();
  const existingKeys = new Set(user.badges.map((b) => b.badgeKey));
  const candidateKeys: string[] = ['FIRST_TEST'];
  const totalTests = Math.max(1, (user._count?.reportCards || 0));

  if (nextStreak >= 7 || nextLongest >= 7) candidateKeys.push('STREAK_7');
  if (nextStreak >= 30 || nextLongest >= 30) candidateKeys.push('STREAK_30');
  if (nextNatCorrect >= 50) candidateKeys.push('NAT_MASTER');
  if (nextFullMocks >= 1) candidateKeys.push('FULL_MOCK_FINISHER');
  if (input.mode === 'EXAM' && input.totalQuestions >= 10 && input.accuracy >= 90) {
    candidateKeys.push('HIGH_ACCURACY_90');
  }
  if (
    input.mode === 'EXAM' &&
    input.totalQuestions >= 10 &&
    input.incorrectCount === 0 &&
    input.correctCount >= input.totalQuestions &&
    input.accuracy >= 100
  ) {
    candidateKeys.push('PERFECT_100');
  }
  if (input.mode === 'EXAM' && input.totalQuestions >= 15 && attemptedInTest >= 10 && input.incorrectCount === 0) {
    candidateKeys.push('ZERO_NEGATIVE');
  }
  if (totalTests >= 10) candidateKeys.push('TESTS_10');
  if (totalTests >= 25) candidateKeys.push('TESTS_25');
  if (nextFullMocks >= 5) candidateKeys.push('MARATHON_5_MOCKS');
  if (nextTotalXp >= 5000) candidateKeys.push('XP_5000');

  const istHour = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: false }).format(now)
  );
  if (attemptedInTest >= 5 && istHour >= 5 && istHour < 8) candidateKeys.push('EARLY_BIRD');
  if (attemptedInTest >= 5 && (istHour >= 23 || istHour < 3)) candidateKeys.push('NIGHT_OWL');

  const todayMidnightIst = new Date(`${todayIst}T00:00:00+05:30`);
  const todayTestsCount = await prisma.reportCard.count({
    where: { userId, submittedAt: { gte: todayMidnightIst } },
  });
  if (todayTestsCount >= 3) candidateKeys.push('DAILY_HAT_TRICK');

  const istDayOfWeek = new Date(`${todayIst}T12:00:00+05:30`).getUTCDay(); // 0=Sun, 6=Sat
  if (istDayOfWeek === 0 || istDayOfWeek === 6) {
    const pairedDayStart = new Date(
      todayMidnightIst.getTime() + (istDayOfWeek === 0 ? -86_400_000 : 86_400_000)
    );
    const pairedDayEnd = new Date(pairedDayStart.getTime() + 86_400_000);
    const pairedCount = await prisma.reportCard.count({
      where: { userId, submittedAt: { gte: pairedDayStart, lt: pairedDayEnd } },
    });
    if (pairedCount > 0) candidateKeys.push('WEEKEND_WARRIOR');
  }

  const newKeys = candidateKeys.filter((k) => !existingKeys.has(k));
  if (newKeys.length > 0) {
    await prisma.userBadge.createMany({
      data: newKeys.map((badgeKey) => ({ userId, badgeKey, unlockedAt: now })),
      skipDuplicates: true,
    });
  }

  const earnedMap = new Map(user.badges.map((b) => [b.badgeKey, b.unlockedAt]));
  const celebratedMap = new Map(user.badges.map((b) => [b.badgeKey, b.celebratedAt ?? null]));
  for (const k of newKeys) {
    earnedMap.set(k, now);
    celebratedMap.set(k, null);
  }

  const badges = buildBadges(
    earnedMap,
    {
      currentStreak: nextStreak,
      longestStreak: nextLongest,
      natCorrectCount: nextNatCorrect,
      fullMocksCompleted: nextFullMocks,
      totalTests,
      totalXp: nextTotalXp,
    },
    celebratedMap
  );
  const uncelebratedBadges = badges.filter((b) => b.earned && !b.celebratedAt);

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
    uncelebratedBadges,
    xpEarned,
    xpBreakdown: { correctXp, completionBonus, dailyGoalBonus },
    leveledUp: nextLevel.level > prevLevel.level,
    previousLevelTitle: prevLevel.title,
    justCompletedDailyGoal,
    freezeAutoUsed,
    newlyUnlockedBadges: badges.filter((b) => newKeys.includes(b.key)),
  };
}

export async function acknowledgeCelebratedBadges(userId: string, badgeKeys?: string[]): Promise<number> {
  if (!isDbConfigured || !prisma) return 0;
  const cleanKeys = Array.isArray(badgeKeys)
    ? badgeKeys.map((k) => String(k || '').trim()).filter(Boolean)
    : [];
  const result = await prisma.userBadge.updateMany({
    where: {
      userId,
      celebratedAt: null,
      ...(cleanKeys.length > 0 ? { badgeKey: { in: cleanKeys } } : {}),
    },
    data: { celebratedAt: new Date() },
  });
  return result.count;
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

export interface ExamCountdownAndSyllabus {
  examLabel: string;
  examDateLabel: string;
  daysRemaining: number;
  completedTests: number;
  totalTests: number;
  syllabusPercent: number;
}

export interface LeaderboardEntry {
  rank: number;
  firstName: string;
  xp: number;
  totalScore: number;
  totalMaxMarks: number;
  perfScore: number;
  testsCount: number;
  avgAccuracy: number;
  isMe: boolean;
}

export interface LeaderboardPayload {
  period: 'daily' | 'weekly';
  examCategory: string;
  academicClass?: string | null;
  totalParticipants: number;
  myRank: number | null;
  myXp: number;
  myScore?: number;
  myMaxMarks?: number;
  myPerfScore?: number;
  xpToNextRank: number | null;
  pointsToNextRank?: number | null;
  nextRankTargetName: string | null;
  top3: LeaderboardEntry[];
  aroundMe: LeaderboardEntry[];
}

function getNextTargetDate(month: number, day: number): { date: Date; label: string; daysRemaining: number } {
  const now = new Date();
  let year = now.getUTCFullYear();
  let target = new Date(Date.UTC(year, month - 1, day, 3, 30, 0)); // ~9:00 AM IST
  if (target.getTime() < now.getTime() - 86_400_000) {
    year += 1;
    target = new Date(Date.UTC(year, month - 1, day, 3, 30, 0));
  }
  const daysRemaining = Math.max(0, Math.ceil((target.getTime() - now.getTime()) / 86_400_000));
  const label = target.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  return { date: target, label, daysRemaining };
}

export async function getExamCountdownAndSyllabus(
  userId: string,
  targetExam: string | null,
  gateSubject: string | null,
  academicClass: string | null
): Promise<ExamCountdownAndSyllabus | null> {
  if (!isDbConfigured || !prisma) return null;

  const exam = (targetExam || '').toUpperCase();
  let examCategory = 'GATE';
  let examLabel = 'GATE 2027';
  let targetDateInfo = getNextTargetDate(2, 6);

  if (exam === 'IIT_JAM') {
    examCategory = 'IIT_JAM';
    examLabel = 'IIT JAM 2027';
    targetDateInfo = getNextTargetDate(2, 14);
  } else if (exam === 'JEE_MAINS') {
    examCategory = 'JEE_MAINS';
    examLabel = 'JEE Mains 2027';
    targetDateInfo = getNextTargetDate(1, 22);
  } else if (exam === 'GATE') {
    examCategory = 'GATE';
    examLabel = gateSubject ? `GATE ${gateSubject.toUpperCase()} 2027` : 'GATE 2027';
    targetDateInfo = getNextTargetDate(2, 6);
  } else if (exam === 'OTHER' || academicClass) {
    examCategory = 'OTHER';
    examLabel = academicClass ? `${academicClass.replace('_', ' ')} Finals` : 'Board Exams';
    targetDateInfo = getNextTargetDate(2, 15);
  } else if (exam === 'SKILLS') {
    return null;
  }

  const testWhere: any = { isOfficial: true, examCategory };
  if (examCategory === 'GATE' && gateSubject) {
    const paper = gateSubject.toUpperCase();
    testWhere.OR = [
      { gatePaper: paper },
      { gatePaper: 'ENG_MATH' },
      { gatePaper: 'ALL' },
      { gatePaper: null },
    ];
  } else if (examCategory === 'OTHER' && academicClass) {
    testWhere.OR = [{ academicClass }, { academicClass: 'ALL' }, { academicClass: null }];
  }

  const [officialTests, myAttempted] = await Promise.all([
    prisma.publishedTest.findMany({ where: testWhere, select: { id: true } }),
    prisma.reportCard.findMany({
      where: { userId, publishedTestId: { not: null } },
      select: { publishedTestId: true },
      distinct: ['publishedTestId'],
    }),
  ]);

  const officialIds = new Set(officialTests.map((t) => t.id));
  const completedTests = myAttempted.filter((r) => r.publishedTestId && officialIds.has(r.publishedTestId)).length;
  const totalTests = officialTests.length;
  const syllabusPercent = totalTests > 0 ? Math.min(100, Math.round((completedTests / totalTests) * 100)) : 0;

  return {
    examLabel,
    examDateLabel: targetDateInfo.label,
    daysRemaining: targetDateInfo.daysRemaining,
    completedTests,
    totalTests,
    syllabusPercent,
  };
}

const leaderboardCache = new Map<string, { ranked: Array<{ uid: string; rank: number; firstName: string; xp: number; totalScore: number; totalMaxMarks: number; perfScore: number; testsCount: number; avgAccuracy: number }>; ts: number }>();
const LEADERBOARD_TTL_MS = 60_000;

export function invalidateLeaderboardCache(): void {
  leaderboardCache.clear();
}

export async function getLeaderboardForUser(
  userId: string,
  period: 'daily' | 'weekly',
  examCategory: string,
  academicClass?: string | null,
  isAdminView = false
): Promise<LeaderboardPayload> {
  const safeCat = (examCategory || 'GATE').toUpperCase();
  const safeClass = safeCat === 'OTHER' && academicClass ? academicClass.toUpperCase() : null;
  if (!isDbConfigured || !prisma) {
    return {
      period,
      examCategory: safeCat,
      academicClass: safeClass,
      totalParticipants: 0,
      myRank: null,
      myXp: 0,
      xpToNextRank: null,
      nextRankTargetName: null,
      top3: [],
      aroundMe: [],
    };
  }

  const cacheKey = safeClass ? `${period}::${safeCat}::${safeClass}` : `${period}::${safeCat}`;
  const cached = leaderboardCache.get(cacheKey);
  let rankedBase = cached && Date.now() - cached.ts < LEADERBOARD_TTL_MS ? cached.ranked : null;

  if (!rankedBase) {
    const todayIst = getIstDateKey();
    const todayUtcMidnight = new Date(`${todayIst}T00:00:00+05:30`);
    const windowStart =
      period === 'daily'
        ? todayUtcMidnight
        : new Date(todayUtcMidnight.getTime() - 6 * 86_400_000);

    const cards = await prisma.reportCard.findMany({
      where: {
        submittedAt: { gte: windowStart },
        examCategory: safeCat,
        mode: 'EXAM',
        user: {
          role: 'STUDENT',
          ...(safeClass ? { academicClass: safeClass } : {}),
        },
        ...(safeClass
          ? {
              OR: [
                { publishedTestId: null },
                {
                  publishedTest: {
                    OR: [{ academicClass: safeClass }, { academicClass: 'ALL' }, { academicClass: null }],
                  },
                },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        userId: true,
        publishedTestId: true,
        testTitle: true,
        score: true,
        correctCount: true,
        accuracy: true,
        totalQuestions: true,
        maxMarks: true,
        breakdownJson: true,
        answerSheetSubmission: { select: { teacherScore: true } },
        user: { select: { name: true } },
      },
    });

    // Deduplicate repeat attempts of the same test per user within the leaderboard window (keep best score attempt)
    const bestCardPerUserTest = new Map<string, (typeof cards)[number]>();
    for (const c of cards) {
      const testKey = `${c.userId}::${c.publishedTestId || String(c.testTitle || '').trim().toLowerCase()}`;
      const prevBest = bestCardPerUserTest.get(testKey);
      if (!prevBest || (Number(c.score) || 0) > (Number(prevBest.score) || 0)) {
        bestCardPerUserTest.set(testKey, c);
      }
    }

    const byUser = new Map<
      string,
      { firstName: string; xp: number; totalScore: number; totalMaxMarks: number; testsCount: number; accSum: number }
    >();

    for (const c of bestCardPerUserTest.values()) {
      const firstName = (c.user?.name || 'Student').trim().split(/\s+/)[0] || 'Student';
      const isFull = c.totalQuestions >= 60 && c.maxMarks >= 100;
      const bj = c.breakdownJson && typeof c.breakdownJson === 'object' ? (c.breakdownJson as Record<string, any>) : null;
      const fg = bj?.facultyGrading && typeof bj.facultyGrading === 'object' ? bj.facultyGrading : null;
      const writtenXp = Number(fg?.awardedWrittenXp) || 0;
      const earned = Math.max(0, c.correctCount) * 10 + (isFull ? 50 : 25) + Math.max(0, writtenXp);
      const rawScore = Number(c.score) || 0;
      const rawTeacherScore =
        c.answerSheetSubmission?.teacherScore !== null && c.answerSheetSubmission?.teacherScore !== undefined
          ? Number(c.answerSheetSubmission.teacherScore)
          : null;
      const effectiveScore =
        fg !== null
          ? rawScore
          : rawTeacherScore !== null && Number.isFinite(rawTeacherScore) && rawTeacherScore > 0
          ? rawTeacherScore
          : rawScore;
      const prev = byUser.get(c.userId) || {
        firstName,
        xp: 0,
        totalScore: 0,
        totalMaxMarks: 0,
        testsCount: 0,
        accSum: 0,
      };
      prev.xp += earned;
      prev.totalScore += Math.max(0, effectiveScore);
      prev.totalMaxMarks += Math.max(0, Number(c.maxMarks) || 0);
      prev.testsCount += 1;
      prev.accSum += Number(c.accuracy) || 0;
      byUser.set(c.userId, prev);
    }

    rankedBase = Array.from(byUser.entries())
      .map(([uid, v]) => {
        const avgAccuracy = Number((v.accSum / Math.max(1, v.testsCount)).toFixed(1));
        const totalScore = Number(v.totalScore.toFixed(1));
        const totalMaxMarks = Number(v.totalMaxMarks.toFixed(1));
        // Option B: Accuracy-weighted performance score (prevents low-accuracy spam from outranking high-accuracy scorers)
        const perfScore = Math.round(Math.max(0, totalScore) * (0.5 + 0.5 * (avgAccuracy / 100)));
        return {
          uid,
          firstName: v.firstName,
          xp: v.xp,
          totalScore,
          totalMaxMarks,
          perfScore,
          testsCount: v.testsCount,
          avgAccuracy,
        };
      })
      .sort(
        (a, b) =>
          b.perfScore - a.perfScore ||
          b.avgAccuracy - a.avgAccuracy ||
          b.totalScore - a.totalScore ||
          b.testsCount - a.testsCount
      )
      .map((row, idx) => ({ ...row, rank: idx + 1 }));

    if (leaderboardCache.size > 40) leaderboardCache.clear();
    leaderboardCache.set(cacheKey, { ranked: rankedBase, ts: Date.now() });
  }

  const ranked: LeaderboardEntry[] = rankedBase.map((row) => ({
    rank: row.rank,
    firstName: row.firstName,
    xp: row.xp,
    totalScore: row.totalScore,
    totalMaxMarks: row.totalMaxMarks,
    perfScore: row.perfScore,
    testsCount: row.testsCount,
    avgAccuracy: row.avgAccuracy,
    isMe: row.uid === userId,
  }));

  const myIdx = ranked.findIndex((r) => r.isMe);
  const myEntry = myIdx >= 0 ? ranked[myIdx] : null;
  const aboveEntry = myIdx > 0 ? ranked[myIdx - 1] : null;

  const top3 = ranked.slice(0, 3);
  let aroundMe: LeaderboardEntry[] = [];
  if (myIdx >= 0) {
    const start = Math.max(0, myIdx - 2);
    const end = Math.min(ranked.length, myIdx + 3);
    aroundMe = ranked.slice(start, end);
  } else {
    aroundMe = ranked.slice(0, isAdminView ? 10 : 5);
  }

  const pointsToNextRank =
    myEntry && aboveEntry ? Math.max(1, aboveEntry.perfScore - myEntry.perfScore + 1) : null;

  return {
    period,
    examCategory: safeCat,
    academicClass: safeClass,
    totalParticipants: ranked.length,
    myRank: myEntry ? myEntry.rank : null,
    myXp: myEntry ? myEntry.xp : 0,
    myScore: myEntry ? myEntry.totalScore : 0,
    myMaxMarks: myEntry ? myEntry.totalMaxMarks : 0,
    myPerfScore: myEntry ? myEntry.perfScore : 0,
    xpToNextRank: myEntry && aboveEntry ? Math.max(1, aboveEntry.xp - myEntry.xp + 1) : null,
    pointsToNextRank,
    nextRankTargetName: aboveEntry ? aboveEntry.firstName : null,
    top3,
    aroundMe,
  };
}
