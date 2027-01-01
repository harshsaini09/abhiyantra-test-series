// ============================================================
// GATE Mock Test Series Platform — Type Definitions
// ============================================================

/** Supported question types in GATE, JEE Mains, and Other exam patterns */
export type QuestionType = 'MCQ' | 'MSQ' | 'NAT' | 'DESCRIPTIVE';

/** Mark value for a question (dynamic number, e.g. 1, 2, 3, 4, 5, 10) */
export type MarkValue = number;

/** NAT answer can be an exact number or a range */
export interface NATAnswer {
  min: number;
  max: number;
}

/** A single question in the test JSON */
export interface Question {
  id: number;
  type: QuestionType;
  marks: MarkValue;
  difficulty?: 'EASY' | 'MEDIUM' | 'HARD' | string;
  negativeMarks?: number;
  subject?: string;
  topic?: string;
  question: string;
  questionText?: string;
  options?: string[];
  answer: number | number[] | NATAnswer | string;
  solution: string;
  explanation?: string | null;
  detailedSolution?: string | null;
  imageUrl?: string | null;
  solutionImageUrl?: string | null;
  section?: string;
  contentHash?: string;
}

/** The root test JSON schema */
export interface TestData {
  id?: string;
  title: string;
  description?: string;
  promptingTip?: string;
  subject?: string;
  examCategory?: 'GATE' | 'JEE_MAINS' | 'OTHER' | string;
  gatePaper?: string | null;
  academicClass?: AcademicClassCode | 'ALL' | string | null;
  category?: string;
  topic?: string;
  defaultSubject?: string;
  defaultTopic?: string;
  duration?: number;
  requiresAnswerSheet?: boolean;
  uploadWindowMinutes?: number;
  sections?: Array<{
    id: string;
    name: string;
    description?: string;
    marksPerQuestion?: number;
    questionIds?: number[];
    questionCount?: number;
    marks?: number;
  }>;
  questions: Question[];
}

/** Subject with nested Topics in the 2-level hierarchy */
export interface TopicItem {
  id: number;
  name: string;
  subjectId: number;
  _count?: {
    questions: number;
  };
}

export interface SubjectWithTopics {
  id: number;
  name: string;
  examCategory?: 'GATE' | 'JEE_MAINS' | string;
  gatePaper?: string | null;
  topics: TopicItem[];
  _count?: {
    questions: number;
  };
}

/** Question item returned from Question Bank API */
export interface QuestionBankItem {
  id: number;
  contentHash: string;
  subjectId: number;
  gatePaper?: string | null;
  subject: {
    id: number;
    name: string;
    examCategory?: 'GATE' | 'JEE_MAINS' | string;
    gatePaper?: string | null;
  };
  topicId: number;
  topic: {
    id: number;
    name: string;
  };
  type: QuestionType;
  marks: MarkValue;
  difficulty?: 'EASY' | 'MEDIUM' | 'HARD' | string;
  questionText: string;
  question?: string;
  options?: string[];
  answer: number | number[] | NATAnswer | string;
  solution: string;
  explanation?: string | null;
  detailedSolution?: string | null;
  imageUrl?: string | null;
  solutionImageUrl?: string | null;
  section?: 'GA' | 'SUBJECT' | string;
  sourceTestTitle?: string | null;
  isArchived: boolean;
  createdAt: string;
}

/** Question Bank statistics */
export interface QuestionBankStats {
  totalQuestions: number;
  totalSubjects: number;
  totalTopics: number;
  byType: Record<QuestionType, number>;
  byMarks: Record<string, number>;
  archivedCount: number;
}

/** Status of a question during the test */
export type QuestionStatus =
  | 'not-visited'
  | 'not-answered'
  | 'answered'
  | 'marked-for-review'
  | 'answered-and-marked';

/** User response for a single question */
export interface UserResponse {
  questionId: number;
  /** For MCQ: selected option index; for MSQ: array of selected indices; for NAT: entered number string */
  selectedOptions?: number[];
  natInput?: string;
  textResponse?: string;
  status: QuestionStatus;
  /** Practice mode: has this been checked? */
  practiceChecked?: boolean;
  /** Practice mode: was it correct when checked? */
  practiceResult?: 'correct' | 'incorrect' | null;
}

/** Test mode */
export type TestMode = 'exam' | 'practice';

/** Complete test state persisted to localStorage & sessionStorage */
export interface TestState {
  testData: TestData;
  mode: TestMode;
  responses: UserResponse[];
  currentQuestionIndex: number;
  startTime: number; // timestamp ms
  totalDurationSeconds: number;
  remainingSeconds: number;
  isSubmitted: boolean;
  strikeCount?: number;
  sessionId?: string;
}

/** Result for a single question after grading */
export interface QuestionResult {
  questionId: number;
  question: Question;
  userResponse: UserResponse;
  isCorrect: boolean;
  isAttempted: boolean;
  marksAwarded: number;
  correctAnswer: string;
  userAnswer: string;
  timeSpentSeconds?: number;
}

/** Aggregated test results */
export interface TestResults {
  testData: TestData;
  mode: TestMode;
  examCategory?: 'GATE' | 'JEE_MAINS' | 'OTHER' | string;
  questionResults: QuestionResult[];
  totalScore: number;
  maxMarks: number;
  percentage: number;
  accuracy: number;
  totalCorrect: number;
  totalIncorrect: number;
  totalUnattempted: number;
  positiveMarks: number;
  negativeMarks: number;
  timeTaken: number; // seconds
  // Breakdown by type
  byType: Record<QuestionType, TypeBreakdown>;
  // Breakdown by marks
  byMarks: Record<string, TypeBreakdown>;
  // Breakdown by subject
  bySubject?: Record<string, TypeBreakdown>;
}

export interface TypeBreakdown {
  total: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  marksObtained: number;
  maxMarks: number;
}

/** Validation error from JSON parser */
export interface ValidationError {
  field: string;
  message: string;
  questionIndex?: number;
}


// ─── Authentication & Report Card Types ───
export type TargetExamTrack = 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER' | 'SKILLS';
export type ReportScope = 'ALL' | 'COMPETITIVE' | 'ACADEMICS' | 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER';
export type AcademicClassCode = 'CLASS_8' | 'CLASS_9' | 'CLASS_10' | 'CLASS_11' | 'CLASS_12' | 'BTECH';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
  role?: 'STUDENT' | 'TEACHER' | 'ADMIN';
  targetExam?: TargetExamTrack | null;
  gateSubject?: string | null; // e.g. "DA" | "AE" | "CE"
  academicClass?: AcademicClassCode | null;
  hasCompletedTrackOnboarding?: boolean;
  isSubscribed?: boolean;
  subscriptionTier?: string | null;
  subscriptionUntil?: string | null;
  rankPushAccess?: boolean;
  rankPushUntil?: string | null;
}

export interface PlatformUser {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
  role: 'STUDENT' | 'TEACHER' | 'ADMIN';
  targetExam?: TargetExamTrack | null;
  gateSubject?: string | null;
  academicClass?: AcademicClassCode | null;
  hasCompletedTrackOnboarding?: boolean;
  isSubscribed?: boolean;
  subscriptionTier?: string | null;
  subscriptionUntil?: string | null;
  rankPushAccess?: boolean;
  rankPushUntil?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  createdAt: string;
  _count?: {
    reportCards: number;
    mistakes: number;
    bookmarks: number;
    payments: number;
  };
}

export interface PaymentRecord {
  id: string;
  userId: string;
  planId: string;
  planName: string;
  amount: number;
  utrNumber: string;
  upiIdUsed?: string | null;
  status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  adminNote?: string | null;
  createdAt: string;
  verifiedAt?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  user?: {
    id: string;
    name: string;
    email: string;
    avatarUrl?: string | null;
    isSubscribed?: boolean;
    subscriptionUntil?: string | null;
    utmSource?: string | null;
    utmMedium?: string | null;
    utmCampaign?: string | null;
  };
}

export interface PricingPlan {
  id: string;
  name: string;
  price: number;
  originalPrice: number;
  discountBadge: string;
  durationDays: number;
  popular?: boolean;
  features: string[];
}

export interface AnswerSheetQuestionRef {
  questionNumber: number;
  questionId?: string | number;
  type: string;
  marks: number;
  negativeMarks?: number;
  section?: string;
  subject?: string;
  topic?: string;
  questionText: string;
  options?: string[];
  correctAnswer?: string | string[] | number | number[] | null;
  solution?: string;
}

export interface AnswerSheetFileMeta {
  fileKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  pageOrder: number;
  questionNumber?: number;
  capturedAt?: string;
}

export interface CheckedAnswerSheetMeta {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  uploadedByName?: string | null;
}

export interface ReportGradingBreakdown {
  objectiveScore: number;
  objectiveMaxMarks: number;
  objectiveCorrect: number;
  objectiveIncorrect: number;
  objectiveAttempted: number;
  objectiveAccuracy: number;
  descriptiveCount: number;
  descriptiveMaxMarks: number;
  writtenScore: number | null;
  totalScore: number;
  maxMarks: number;
  hasObjective: boolean;
  hasDescriptive: boolean;
}

export interface FacultyGradingMeta {
  mode: 'SPLIT_MCQ_PLUS_WRITTEN' | 'TOTAL_OVERRIDE';
  objectiveScore: number;
  objectiveMaxMarks: number;
  writtenScore: number;
  descriptiveMaxMarks: number;
  totalScore: number;
  maxMarks: number;
  awardedWrittenXp?: number;
  reviewedAt?: string | null;
}

export interface AnswerSheetSubmissionSummary {
  id: string;
  reportCardId?: string;
  status: 'PENDING' | 'FINALIZED' | 'EXPIRED' | string;
  captureMethod?: 'LIVE_CAMERA' | 'PDF_UPLOAD' | null;
  testTitle?: string;
  uploadDeadlineAt: string;
  finalizedAt?: string | null;
  uploadDelaySeconds?: number | null;
  isSuspectTimestamp?: boolean;
  suspectReason?: string | null;
  fileCount?: number;
  filesJson?: AnswerSheetFileMeta[];
  files?: AnswerSheetFileMeta[];
  checkedFile?: CheckedAnswerSheetMeta | null;
  teacherScore?: number | null;
  teacherRemarks?: string | null;
  reviewedAt?: string | null;
}

export interface RankPrediction {
  examCategory: 'GATE' | 'IIT_JAM' | 'JEE_MAINS';
  examLabel: string;
  referencePool: number;
  cohortSampleSize: number;
  minCohortForLive: number;
  isEstimated: boolean;
  basisMode: 'LIVE_COHORT' | 'BENCHMARK_ESTIMATE';
  estimatedPercentile: number;
  rankMin: number;
  rankMax: number;
  breakdown: {
    score: number;
    maxMarks: number;
    positiveMarks: number;
    negativeMarks: number;
    accuracy: number;
    attemptedCount: number;
    totalQuestions: number;
    correctCount: number;
    incorrectCount: number;
    unattemptedCount: number;
  };
  disclaimer: string;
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
  uncelebratedBadges?: BadgeStatus[];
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

export interface SavedReportCard {
  id: string;
  userId?: string;
  publishedTestId?: string | null;
  testTitle: string;
  examCategory?: 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER' | string;
  gatePaper?: string | null;
  mode: 'EXAM' | 'PRACTICE';
  rankPrediction?: RankPrediction | null;
  gamificationDelta?: GamificationDelta | null;
  totalQuestions: number;
  maxMarks: number;
  score: number;
  accuracy: number;
  correctCount: number;
  incorrectCount: number;
  unattemptedCount: number;
  positiveMarks: number;
  negativeMarks: number;
  timeTakenSeconds: number;
  allocatedSeconds: number;
  breakdownJson?: Record<string, unknown>;
  facultyGrading?: FacultyGradingMeta | null;
  detailedReviewJson?: QuestionResult[];
  submittedAt: string;
  answerSheetSubmission?: AnswerSheetSubmissionSummary | null;
  serverNow?: string;
}

// ─── Mistake Notebook Types ───
export interface MistakeEntry {
  id: string;
  userId: string;
  questionHash: string;
  questionSnapshotJson: Question;
  examCategory?: 'GATE' | 'JEE_MAINS' | 'OTHER' | string;
  subject: string;
  topic: string;
  wrongCount: number;
  status: 'NEEDS_REVIEW' | 'MASTERED';
  lastWrongAt: string;
  masteredAt?: string | null;
}

// ─── Bookmark Types ───
export interface BookmarkItem {
  id: string;
  userId: string;
  questionHash: string;
  questionSnapshotJson: Question;
  examCategory?: 'GATE' | 'JEE_MAINS' | 'OTHER' | string;
  subject: string;
  topic: string;
  note?: string | null;
  createdAt: string;
}

// ─── Performance & Weakness Analytics Summary Types ───
export interface SubjectMastery {
  subject: string;
  totalQuestions: number;
  attempted: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  accuracy: number;
  scorePercent: number;
  avgTimeSeconds: number;
  status: 'STRONG' | 'MODERATE' | 'WEAK';
  topics: TopicMastery[];
}

export interface TopicMastery {
  topic: string;
  subject: string;
  totalQuestions: number;
  attempted: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  accuracy: number;
  avgTimeSeconds: number;
  status: 'STRONG' | 'MODERATE' | 'WEAK';
}

export interface AttemptTrendPoint {
  date: string;
  testTitle: string;
  scorePercent: number;
  accuracy: number;
  score: number;
  maxMarks: number;
}

export interface AnalyticsSummary {
  totalTests: number;
  avgAccuracy: number;
  avgScorePercent: number;
  totalTimeSpentSeconds: number;
  trends: AttemptTrendPoint[];
  subjectMastery: SubjectMastery[];
  weakTopics: TopicMastery[];
}

// ─── Personalized Post-Login Dashboard Types ───
export type DashboardTrack = 'BOARDS' | 'SKILLS' | 'COMPETITIVE';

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
  totalScore?: number;
  totalMaxMarks?: number;
  perfScore?: number;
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

export interface DashboardHomePayload {
  serverNow: string;
  isStaff: boolean;
  role?: string;
  targetExam: TargetExamTrack | null;
  gateSubject: string | null;
  academicClass: AcademicClassCode | null;
  hasCompletedTrackOnboarding?: boolean;
  activeTracks: DashboardTrack[];
  needsTrackPicker: boolean;
  gamification?: GamificationSummary | null;
  countdownSyllabus?: ExamCountdownAndSyllabus | null;
  boards?: {
    academicClass?: AcademicClassCode | null;
    hasPastAnnouncements?: boolean;
    pendingUpload: {
      id: string;
      reportCardId: string;
      testTitle: string;
      uploadDeadlineAt: string;
    } | null;
    announcements: Array<{
      id: string;
      title: string;
      description: string;
      category: string;
      targetClass: string;
      scheduledDate: string | null;
      closesAt?: string | null;
      timeSlot: string | null;
      isPinned: boolean;
      linkedTest: {
        id: string;
        title: string;
        totalQuestions: number;
        totalMarks: number;
        durationMinutes: number;
        opensAt: string | null;
        requiresAnswerSheet: boolean;
        isAttempted?: boolean;
      } | null;
    }>;
    recentReports: Array<{
      id: string;
      testTitle: string;
      totalScore: number;
      maxScore: number;
      accuracy: number;
      submittedAt: string;
      answerSheet: {
        id: string;
        status: string;
        teacherScore: number | null;
        teacherRemarks: string | null;
        reviewedAt: string | null;
      } | null;
    }>;
    stats: {
      testsAttempted: number;
      avgScorePercent: number;
    };
  };
  skills?: {
    enrolledCourses: Array<{
      courseId: string;
      slug: string;
      title: string;
      track: string;
      category: string;
      totalLessons: number;
      completedLessons: number;
      percent: number;
      nextLesson: {
        id: string;
        title: string;
        durationLabel: string | null;
        moduleTitle: string;
      } | null;
    }>;
    suggestedCourse: {
      id: string;
      slug: string;
      title: string;
      subtitle: string | null;
      track: string;
      category: string;
      level: string;
    } | null;
    recentProjects: Array<{
      id: string;
      title: string;
      slug: string;
      language: string;
      githubRepoName: string | null;
      lastSyncedAt: string | null;
      updatedAt: string;
    }>;
    totalCompletedLessons: number;
    githubStudentRepo: string | null;
  };
  competitive?: {
    examCategory: 'GATE' | 'JEE_MAINS' | 'IIT_JAM';
    gatePaper: string | null;
    stats: {
      testsAttempted: number;
      avgAccuracy: number;
      avgScorePercent: number;
      mistakesCount: number;
      bookmarksCount: number;
    };
    recommendedTests: Array<{
      id: string;
      title: string;
      category: string;
      examCategory: string;
      gatePaper: string | null;
      subject: string | null;
      totalQuestions: number;
      totalMarks: number;
      durationMinutes: number;
      isFree: boolean;
    }>;
    scheduledTests?: Array<{
      id: string;
      title: string;
      category: string;
      examCategory: string;
      gatePaper: string | null;
      subject: string | null;
      totalQuestions: number;
      totalMarks: number;
      durationMinutes: number;
      isFree: boolean;
      opensAt: string;
    }>;
    announcements?: Array<{
      id: string;
      title: string;
      description: string;
      category: string;
      targetTrack?: string;
      targetClass: string;
      gatePaper?: string | null;
      scheduledDate: string | null;
      closesAt?: string | null;
      timeSlot: string | null;
      isPinned: boolean;
      createdAt: string;
      linkedTest: {
        id: string;
        title: string;
        examCategory: string;
        gatePaper?: string | null;
        academicClass?: string | null;
        totalMarks: number;
        durationMinutes: number;
        isFree?: boolean;
        opensAt: string | null;
        isAttempted?: boolean;
      } | null;
    }>;
    jamLectures?: {
      coursesCount: number;
      lessonsCount: number;
      linkedTestsCount: number;
      featuredCourse: {
        slug: string;
        title: string;
        category: string;
        firstLessonTitle: string | null;
      } | null;
    };
    recentReports: Array<{
      id: string;
      testTitle: string;
      examCategory: string;
      totalScore: number;
      maxScore: number;
      accuracy: number;
      submittedAt: string;
    }>;
  };
  staffSummary?: {
    pendingEvaluationsCount: number;
    pendingGradingPortal?: 'ACADEMICS' | 'COMPETITIVE';
    totalPublishedTests: number;
  };
}

export interface PromoCodeRecord {
  id: string;
  code: string;
  promoType: 'FREE_ACCESS' | 'DISCOUNT_PERCENT' | string;
  discountPercent?: number | null;
  targetPlanId: string;
  durationDays: number;
  maxUses: number;
  usedCount: number;
  expiresAt: string | null;
  isActive: boolean;
  note: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: { redemptions: number };
}

export interface PromoRedemptionRecord {
  id: string;
  promoCodeId: string;
  userId: string;
  promoType: 'FREE_ACCESS' | 'DISCOUNT_PERCENT' | string;
  discountPercent?: number | null;
  discountAmountInr?: number | null;
  paidAmountInr?: number | null;
  targetPlanId: string;
  durationDays: number;
  grantedUntil: string;
  redeemedAt: string;
  promoCode: {
    code: string;
    promoType?: string;
    discountPercent?: number | null;
    targetPlanId: string;
    durationDays: number;
  };
  user: {
    id: string;
    name: string;
    email: string;
    createdAt: string;
    targetExam?: string | null;
    isSubscribed: boolean;
    subscriptionTier?: string | null;
    subscriptionUntil?: string | null;
    rankPushAccess?: boolean;
    rankPushUntil?: string | null;
  };
}

export interface PromoEligiblePlanOption {
  id: string;
  name: string;
  price: number;
}

export interface MyPromoStatusResponse {
  hasRedeemed: boolean;
  redemption: {
    code: string;
    promoType?: string;
    discountPercent?: number | null;
    paidAmountInr?: number | null;
    targetPlanId: string;
    targetPlanName: string;
    durationDays: number;
    grantedUntil: string;
    redeemedAt: string;
    isActive: boolean;
  } | null;
}

export interface PromoPreviewResponse {
  valid: boolean;
  promoType: 'FREE_ACCESS' | 'DISCOUNT_PERCENT';
  code: string;
  targetPlanId: string;
  targetPlanName: string;
  durationDays?: number;
  discountPercent?: number;
  originalPrice?: number;
  finalPrice?: number;
  savings?: number;
}

export interface RedeemPromoResponse {
  success: boolean;
  message: string;
  code: string;
  promoType?: string;
  targetPlanId: string;
  targetPlanName: string;
  durationDays: number;
  grantedUntil: string;
}

export interface AdminPlanConfig {
  id: string;
  name: string;
  price: number;
  originalPrice: number;
  discountBadge: string;
  durationDays: number;
  popular?: boolean;
  features: string[];
  category: string;
  sortOrder: number;
  discountPercent: number;
  isCustomized: boolean;
  updatedAt: string | null;
  defaults: {
    name: string;
    price: number;
    originalPrice: number;
    discountBadge: string;
    durationDays: number;
    popular: boolean;
  };
}

export type PyqReelExam = 'JEE_MAIN' | 'JEE_ADVANCED' | 'GATE' | 'IIT_JAM' | 'CLASS_12' | 'CLASS_10';

export type PyqReelEventType = 'reel_view' | 'reel_test_click' | 'reel_notes_click' | 'reel_share' | 'reel_filter';

export interface PyqReelLinkedTest {
  id: string;
  title: string;
  examCategory: string;
  academicClass?: string | null;
  subject?: string | null;
  totalQuestions: number;
  totalMarks: number;
  durationMinutes: number;
  isFree: boolean;
  hasRevisionNotes: boolean;
}

export interface PyqReelItem {
  id: string;
  slug: string;
  youtubeVideoId: string;
  youtubeUrl: string;
  title: string;
  exam: PyqReelExam | string;
  yearLabel: string | null;
  subject: string | null;
  chapter: string | null;
  linkedTestId: string | null;
  linkedTest: PyqReelLinkedTest | null;
  notesUrl: string | null;
  hasNotes: boolean;
  isPinned: boolean;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PyqReelAdminItem extends PyqReelItem {
  stats: {
    views: number;
    testClicks: number;
    notesClicks: number;
    shares: number;
  };
}

export interface PyqReelLinkableTest {
  id: string;
  title: string;
  examCategory: string;
  academicClass?: string | null;
  subject?: string | null;
  totalQuestions: number;
  totalMarks: number;
  durationMinutes: number;
  isFree: boolean;
  hasRevisionNotes: boolean;
  revisionNotesFileName?: string | null;
}
