import { Router, Response } from 'express';
import { prisma, isDbConfigured } from './db.js';
import { hasRankPushAccess } from './lib/passAccess.js';
import { AuthenticatedRequest, isTeacherOrAdminUser, requireAuth } from './auth.js';
import { announcementMatchesStudentClass } from './academicClasses.js';
import { announcementMatchesStudentContext } from './lib/announcementSync.js';
import {
  classifyAnnouncementDay,
  filterTodayAndUpcomingAnnouncements,
  getIstDateKey,
} from './lib/announcementSchedule.js';
import {
  deduplicateReportCards,
  computeReportMetrics,
  setNoStoreHeaders,
} from './lib/reportMetrics.js';
import {
  getExamCountdownAndSyllabus,
  getLeaderboardForUser,
  getUserGamificationSummary,
  updateDailyGoalForUser,
  useStreakFreezeForUser,
  acknowledgeCelebratedBadges,
} from './lib/gamification.js';

const router = Router();
router.use(requireAuth);
router.use((_req, res, next) => {
  setNoStoreHeaders(res);
  next();
});

export type DashboardTrack = 'BOARDS' | 'SKILLS' | 'COMPETITIVE';

router.get('/home', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const authUser = req.user!;
    const now = new Date();
    const isStaff = isTeacherOrAdminUser(authUser);

    if (!isDbConfigured || !prisma) {
      res.json({
        serverNow: now.toISOString(),
        isStaff,
        targetExam: authUser.targetExam ?? null,
        gateSubject: authUser.gateSubject ?? null,
        academicClass: authUser.academicClass ?? null,
        activeTracks: isStaff ? (['BOARDS', 'SKILLS', 'COMPETITIVE'] as DashboardTrack[]) : [],
        needsTrackPicker: !isStaff && !authUser.targetExam && !authUser.academicClass,
      });
      return;
    }

    const dbUser = {
      id: authUser.id,
      role: authUser.role || (isStaff ? 'ADMIN' : 'STUDENT'),
      targetExam: authUser.targetExam ?? null,
      gateSubject: authUser.gateSubject ?? null,
      academicClass: authUser.academicClass ?? null,
      hasCompletedTrackOnboarding: Boolean(authUser.hasCompletedTrackOnboarding),
      githubStudentRepo: authUser.githubStudentRepo ?? null,
    };

    const targetExam = dbUser.targetExam;
    const gateSubject = dbUser.gateSubject;
    const academicClass = dbUser.academicClass;
    const needsTrackPicker = !isStaff && !dbUser.hasCompletedTrackOnboarding;

    if (needsTrackPicker) {
      res.json({
        serverNow: now.toISOString(),
        isStaff: false,
        role: dbUser.role,
        targetExam: null,
        gateSubject: null,
        academicClass: null,
        hasCompletedTrackOnboarding: false,
        activeTracks: [] as DashboardTrack[],
        needsTrackPicker: true,
      });
      return;
    }

    // Fetch lightweight enrollment index + optional fallback board check in parallel (no heavy module/lesson joins unless SKILLS active)
    const shouldCheckEnrollment = !isStaff && targetExam !== 'SKILLS';
    const shouldCheckBoardActivity = !isStaff && !targetExam && !academicClass;
    const [enrollmentsMeta, hasBoardActivity] = await Promise.all([
      shouldCheckEnrollment || isStaff || targetExam === 'SKILLS'
        ? prisma.courseEnrollment.findMany({
            where: { userId: dbUser.id },
            orderBy: { updatedAt: 'desc' },
            select: { courseId: true, lastLessonId: true },
          })
        : Promise.resolve([] as Array<{ courseId: string; lastLessonId: string | null }>),
      shouldCheckBoardActivity
        ? prisma.reportCard.findFirst({
            where: { userId: dbUser.id, examCategory: 'OTHER' },
            select: { id: true },
          })
        : Promise.resolve(null),
    ]);

    const tracksSet = new Set<DashboardTrack>();
    if (isStaff) {
      tracksSet.add('BOARDS');
      tracksSet.add('SKILLS');
      tracksSet.add('COMPETITIVE');
    } else {
      if (targetExam === 'OTHER' || Boolean(academicClass) || Boolean(hasBoardActivity)) {
        tracksSet.add('BOARDS');
      }
      if (targetExam === 'GATE' || targetExam === 'JEE_MAINS' || targetExam === 'IIT_JAM') {
        tracksSet.add('COMPETITIVE');
      } else if (targetExam === 'SKILLS') {
        tracksSet.add('SKILLS');
      }

      if (enrollmentsMeta.length > 0) {
        tracksSet.add('SKILLS');
      }
    }

    const activeTracks = Array.from(tracksSet);

    // Fetch track slices + gamification + countdown in a single parallel round-trip
    const [boardsSlice, skillsSlice, competitiveSlice, staffSlice, gamificationSummary, countdownAndSyllabus] = await Promise.all([
      activeTracks.includes('BOARDS')
        ? (async () => {
            const [pendingUpload, announcements, rawBoardReports] = await Promise.all([
              prisma.answerSheetSubmission.findFirst({
                where: {
                  userId: dbUser.id,
                  status: 'PENDING',
                  uploadDeadlineAt: { gt: now },
                },
                orderBy: { uploadDeadlineAt: 'asc' },
                select: {
                  id: true,
                  reportCardId: true,
                  testTitle: true,
                  uploadDeadlineAt: true,
                },
              }),
              prisma.academicAnnouncement.findMany({
                where: { targetTrack: { in: ['BOARDS', 'ALL'] } },
                orderBy: [{ isPinned: 'desc' }, { scheduledDate: 'asc' }, { createdAt: 'desc' }],
                take: 100,
                select: {
                  id: true,
                  title: true,
                  description: true,
                  category: true,
                  targetTrack: true,
                  targetClass: true,
                  gatePaper: true,
                  scheduledDate: true,
                  closesAt: true,
                  timeSlot: true,
                  isPinned: true,
                  createdAt: true,
                  linkedTest: {
                    select: {
                      id: true,
                      title: true,
                      examCategory: true,
                      gatePaper: true,
                      academicClass: true,
                      totalQuestions: true,
                      totalMarks: true,
                      durationMinutes: true,
                      opensAt: true,
                      requiresAnswerSheet: true,
                    },
                  },
                },
              }),
              prisma.reportCard.findMany({
                where: { userId: dbUser.id, examCategory: 'OTHER' },
                orderBy: { submittedAt: 'desc' },
                select: {
                  id: true,
                  publishedTestId: true,
                  testTitle: true,
                  examCategory: true,
                  mode: true,
                  score: true,
                  maxMarks: true,
                  accuracy: true,
                  timeTakenSeconds: true,
                  submittedAt: true,
                  answerSheetSubmission: {
                    select: {
                      id: true,
                      status: true,
                      teacherScore: true,
                      teacherRemarks: true,
                      reviewedAt: true,
                    },
                  },
                },
              }),
            ]);

            const dedupedBoardReports = deduplicateReportCards(rawBoardReports);
            const boardMetrics = computeReportMetrics(dedupedBoardReports);
            const attemptedBoardTestIds = new Set(
              rawBoardReports.map((r) => r.publishedTestId).filter((id): id is string => Boolean(id))
            );
            const attemptedBoardTitles = new Set(
              rawBoardReports.map((r) => r.testTitle.trim().toLowerCase()).filter(Boolean)
            );
            const boardReports = dedupedBoardReports.slice(0, 3);
            const totalBoardsCount = boardMetrics.totalTests;
            const avgScorePercent = boardMetrics.avgScorePercent;

            const nowMs = now.getTime();
            const classMatchedAnnouncements = isStaff || !academicClass
              ? announcements
              : announcements.filter((a) =>
                  announcementMatchesStudentContext(a, {
                    targetExam,
                    gateSubject,
                    academicClass,
                    hasSkillEnrollment: enrollmentsMeta.length > 0,
                  })
                );

            const filteredAnnouncements = filterTodayAndUpcomingAnnouncements(
              classMatchedAnnouncements,
              nowMs
            ).slice(0, 6);
            const hasPastAnnouncements = classMatchedAnnouncements.some(
              (a) => classifyAnnouncementDay(a, nowMs) === 'PAST'
            );

            return {
              academicClass,
              hasPastAnnouncements,
              pendingUpload: pendingUpload
                ? {
                    ...pendingUpload,
                    uploadDeadlineAt: pendingUpload.uploadDeadlineAt.toISOString(),
                  }
                : null,
              announcements: filteredAnnouncements.map((a) => ({
                id: a.id,
                title: a.title,
                description: a.description,
                category: a.category,
                targetClass: a.targetClass,
                scheduledDate: a.scheduledDate ? a.scheduledDate.toISOString() : null,
                closesAt: a.closesAt ? a.closesAt.toISOString() : null,
                timeSlot: a.timeSlot,
                isPinned: a.isPinned,
                linkedTest: a.linkedTest
                  ? {
                      ...a.linkedTest,
                      opensAt: a.linkedTest.opensAt ? a.linkedTest.opensAt.toISOString() : null,
                      isAttempted:
                        attemptedBoardTestIds.has(a.linkedTest.id) ||
                        attemptedBoardTitles.has(a.linkedTest.title.trim().toLowerCase()),
                    }
                  : null,
              })),
              recentReports: boardReports.map((r) => ({
                id: r.id,
                testTitle: r.testTitle,
                totalScore: r.score,
                maxScore: r.maxMarks,
                accuracy: r.accuracy,
                submittedAt: r.submittedAt.toISOString(),
                answerSheet: r.answerSheetSubmission
                  ? {
                      id: r.answerSheetSubmission.id,
                      status: r.answerSheetSubmission.status,
                      teacherScore: r.answerSheetSubmission.teacherScore,
                      teacherRemarks: r.answerSheetSubmission.teacherRemarks,
                      reviewedAt: r.answerSheetSubmission.reviewedAt
                        ? r.answerSheetSubmission.reviewedAt.toISOString()
                        : null,
                    }
                  : null,
              })),
              stats: {
                testsAttempted: totalBoardsCount,
                avgScorePercent,
              },
            };
          })()
        : Promise.resolve(undefined),

      activeTracks.includes('SKILLS')
        ? (async () => {
            const topCourseIds = enrollmentsMeta.slice(0, 4).map((e) => e.courseId);
            const [progressRows, recentProjects, enrolledCourseDocs, defaultCourse] = await Promise.all([
              prisma.lessonProgress.findMany({
                where: { userId: dbUser.id },
                select: { lessonId: true, completed: true },
              }),
              prisma.skillProject.findMany({
                where: { userId: dbUser.id },
                orderBy: { updatedAt: 'desc' },
                take: 3,
                select: {
                  id: true,
                  title: true,
                  slug: true,
                  language: true,
                  githubRepoName: true,
                  lastSyncedAt: true,
                  updatedAt: true,
                },
              }),
              topCourseIds.length > 0
                ? prisma.course.findMany({
                    where: { id: { in: topCourseIds } },
                    select: {
                      id: true,
                      slug: true,
                      title: true,
                      track: true,
                      category: true,
                      level: true,
                      modules: {
                        orderBy: { orderIndex: 'asc' },
                        select: {
                          id: true,
                          title: true,
                          orderIndex: true,
                          lessons: {
                            orderBy: { orderIndex: 'asc' },
                            select: {
                              id: true,
                              title: true,
                              durationLabel: true,
                              orderIndex: true,
                            },
                          },
                        },
                      },
                    },
                  })
                : Promise.resolve([]),
              enrollmentsMeta.length === 0
                ? prisma.course.findFirst({
                    where: { isPublished: true },
                    orderBy: { createdAt: 'asc' },
                    select: {
                      id: true,
                      slug: true,
                      title: true,
                      subtitle: true,
                      track: true,
                      category: true,
                      level: true,
                    },
                  })
                : Promise.resolve(null),
            ]);

            const completedSet = new Set(progressRows.filter((p) => p.completed).map((p) => p.lessonId));
            const courseById = new Map(enrolledCourseDocs.map((c) => [c.id, c]));

            const enrolledCourses = enrollmentsMeta
              .slice(0, 4)
              .map((enr) => {
                const course = courseById.get(enr.courseId);
                if (!course) return null;
                const flatLessons = course.modules.flatMap((m) =>
                  m.lessons.map((l) => ({
                    id: l.id,
                    title: l.title,
                    durationLabel: l.durationLabel,
                    moduleTitle: m.title,
                  }))
                );
                const totalLessons = flatLessons.length;
                const completedLessons = flatLessons.filter((l) => completedSet.has(l.id)).length;
                const percent = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;
                const nextLesson =
                  (enr.lastLessonId ? flatLessons.find((l) => l.id === enr.lastLessonId) : undefined) ||
                  flatLessons.find((l) => !completedSet.has(l.id)) ||
                  flatLessons[0] ||
                  null;

                return {
                  courseId: course.id,
                  slug: course.slug,
                  title: course.title,
                  track: course.track,
                  category: course.category,
                  totalLessons,
                  completedLessons,
                  percent,
                  nextLesson,
                };
              })
              .filter(Boolean);

            return {
              enrolledCourses,
              suggestedCourse: defaultCourse,
              recentProjects: recentProjects.map((proj) => ({
                id: proj.id,
                title: proj.title,
                slug: proj.slug,
                language: proj.language,
                githubRepoName: proj.githubRepoName,
                lastSyncedAt: proj.lastSyncedAt ? proj.lastSyncedAt.toISOString() : null,
                updatedAt: proj.updatedAt.toISOString(),
              })),
              totalCompletedLessons: completedSet.size,
              githubStudentRepo: dbUser.githubStudentRepo ?? null,
            };
          })()
        : Promise.resolve(undefined),

      activeTracks.includes('COMPETITIVE')
        ? (async () => {
            const scopedExam =
              targetExam === 'JEE_MAINS'
                ? 'JEE_MAINS'
                : targetExam === 'IIT_JAM'
                ? 'IIT_JAM'
                : 'GATE';
            const reportWhere: any = {
              userId: dbUser.id,
              examCategory: isStaff ? { in: ['GATE', 'JEE_MAINS', 'IIT_JAM'] } : scopedExam,
            };
            const testWhere: any = {
              isOfficial: true,
              examCategory: isStaff ? { in: ['GATE', 'JEE_MAINS', 'IIT_JAM'] } : scopedExam,
              ...(!isStaff && !hasRankPushAccess(req.user) ? { category: { not: 'RANK_PUSH' } } : {}),
            };
            if (!isStaff && scopedExam === 'GATE' && gateSubject) {
              testWhere.OR = [
                { gatePaper: gateSubject },
                { gatePaper: 'ENG_MATH' },
                { gatePaper: 'ALL' },
                { gatePaper: null },
              ];
            }

            const [rawCompReports, recommendedTests, scheduledCompRaw, compAnnouncementsRaw, mistakesCount, bookmarksCount, jamCoursesRaw] = await Promise.all([
              prisma.reportCard.findMany({
                where: reportWhere,
                orderBy: { submittedAt: 'desc' },
                select: {
                  id: true,
                  testTitle: true,
                  examCategory: true,
                  mode: true,
                  score: true,
                  maxMarks: true,
                  accuracy: true,
                  timeTakenSeconds: true,
                  submittedAt: true,
                  publishedTestId: true,
                },
              }),
              prisma.publishedTest.findMany({
                where: {
                  ...testWhere,
                  AND: [{ OR: [{ opensAt: null }, { opensAt: { lte: now } }] }],
                },
                orderBy: [{ isFree: 'desc' }, { createdAt: 'desc' }],
                take: 4,
                select: {
                  id: true,
                  title: true,
                  category: true,
                  examCategory: true,
                  gatePaper: true,
                  subject: true,
                  totalQuestions: true,
                  totalMarks: true,
                  durationMinutes: true,
                  isFree: true,
                },
              }),
              prisma.publishedTest.findMany({
                where: {
                  ...testWhere,
                  opensAt: { not: null },
                },
                orderBy: { opensAt: 'asc' },
                take: 16,
                select: {
                  id: true,
                  title: true,
                  category: true,
                  examCategory: true,
                  gatePaper: true,
                  subject: true,
                  totalQuestions: true,
                  totalMarks: true,
                  durationMinutes: true,
                  isFree: true,
                  opensAt: true,
                },
              }),
              prisma.academicAnnouncement.findMany({
                where: {
                  targetTrack: isStaff ? { in: ['GATE', 'JEE_MAINS', 'IIT_JAM', 'ALL'] } : { in: [scopedExam, 'ALL'] },
                },
                orderBy: [{ isPinned: 'desc' }, { scheduledDate: 'asc' }, { createdAt: 'desc' }],
                take: 25,
                select: {
                  id: true,
                  title: true,
                  description: true,
                  category: true,
                  targetTrack: true,
                  targetClass: true,
                  gatePaper: true,
                  scheduledDate: true,
                  closesAt: true,
                  timeSlot: true,
                  isPinned: true,
                  createdAt: true,
                  linkedTest: {
                    select: {
                      id: true,
                      title: true,
                      examCategory: true,
                      gatePaper: true,
                      academicClass: true,
                      totalMarks: true,
                      durationMinutes: true,
                      isFree: true,
                      opensAt: true,
                    },
                  },
                },
              }),
              prisma.mistakeEntry.count({
                where: {
                  userId: dbUser.id,
                  status: 'NEEDS_REVIEW',
                  examCategory: isStaff ? { in: ['GATE', 'JEE_MAINS', 'IIT_JAM'] } : scopedExam,
                },
              }),
              prisma.bookmark.count({
                where: {
                  userId: dbUser.id,
                  examCategory: isStaff ? { in: ['GATE', 'JEE_MAINS', 'IIT_JAM'] } : scopedExam,
                },
              }),
              scopedExam === 'IIT_JAM'
                ? prisma.course.findMany({
                    where: { track: 'IIT_JAM', isPublished: true },
                    orderBy: { createdAt: 'desc' },
                    select: {
                      id: true,
                      slug: true,
                      title: true,
                      category: true,
                      isFree: true,
                      modules: {
                        orderBy: { orderIndex: 'asc' },
                        select: {
                          lessons: {
                            orderBy: { orderIndex: 'asc' },
                            select: {
                              id: true,
                              title: true,
                              linkedTestId: true,
                            },
                          },
                        },
                      },
                    },
                  })
                : Promise.resolve([]),
            ]);

            const attemptedCompTestIds = new Set(
              rawCompReports.map((r) => r.publishedTestId).filter((id): id is string => Boolean(id))
            );
            const attemptedCompTitles = new Set(
              rawCompReports.map((r) => r.testTitle.trim().toLowerCase()).filter(Boolean)
            );
            const isCompTestAttempted = (id: string, title: string) =>
              attemptedCompTestIds.has(id) || attemptedCompTitles.has(title.trim().toLowerCase());

            const todayIstKey = getIstDateKey(now);
            const scheduledTests = scheduledCompRaw
              .filter((t) => {
                if (!t.opensAt) return false;
                const key = getIstDateKey(t.opensAt);
                return Boolean(key && todayIstKey && key >= todayIstKey);
              })
              .slice(0, 4)
              .map((t) => ({
                ...t,
                opensAt: t.opensAt!.toISOString(),
                isAttempted: isCompTestAttempted(t.id, t.title),
              }));

            const nowMs = now.getTime();
            const matchedCompAnnouncements = (isStaff
              ? compAnnouncementsRaw
              : compAnnouncementsRaw.filter((a) =>
                  announcementMatchesStudentContext(a, {
                    targetExam: scopedExam,
                    gateSubject,
                    academicClass,
                    hasSkillEnrollment: enrollmentsMeta.length > 0,
                  })
                )
            );
            const announcements = filterTodayAndUpcomingAnnouncements(matchedCompAnnouncements, nowMs)
              .slice(0, 6)
              .map((a) => ({
                id: a.id,
                title: a.title,
                description: a.description,
                category: a.category,
                targetTrack: a.targetTrack,
                targetClass: a.targetClass,
                gatePaper: a.gatePaper,
                scheduledDate: a.scheduledDate ? a.scheduledDate.toISOString() : null,
                closesAt: a.closesAt ? a.closesAt.toISOString() : null,
                timeSlot: a.timeSlot,
                isPinned: a.isPinned,
                createdAt: a.createdAt.toISOString(),
                linkedTest: a.linkedTest
                  ? {
                      ...a.linkedTest,
                      opensAt: a.linkedTest.opensAt ? a.linkedTest.opensAt.toISOString() : null,
                      isAttempted: isCompTestAttempted(a.linkedTest.id, a.linkedTest.title),
                    }
                  : null,
              }));

            const allReports = deduplicateReportCards(rawCompReports);
            const compMetrics = computeReportMetrics(allReports);
            const testsAttempted = compMetrics.totalTests;
            const avgAccuracy = compMetrics.avgAccuracy;
            const avgScorePercent = compMetrics.avgScorePercent;

            const jamLectures =
              scopedExam === 'IIT_JAM'
                ? {
                    coursesCount: jamCoursesRaw.length,
                    lessonsCount: jamCoursesRaw.reduce(
                      (acc: number, c: any) =>
                        acc + c.modules.reduce((ma: number, m: any) => ma + m.lessons.length, 0),
                      0
                    ),
                    linkedTestsCount: jamCoursesRaw.reduce(
                      (acc: number, c: any) =>
                        acc +
                        c.modules.reduce(
                          (ma: number, m: any) =>
                            ma + m.lessons.filter((l: any) => Boolean(l.linkedTestId)).length,
                          0
                        ),
                      0
                    ),
                    featuredCourse: jamCoursesRaw[0]
                      ? {
                          slug: jamCoursesRaw[0].slug,
                          title: jamCoursesRaw[0].title,
                          category: jamCoursesRaw[0].category,
                          firstLessonTitle: jamCoursesRaw[0].modules?.[0]?.lessons?.[0]?.title || null,
                        }
                      : null,
                  }
                : undefined;

            return {
              examCategory: scopedExam,
              gatePaper: gateSubject,
              stats: {
                testsAttempted,
                avgAccuracy,
                avgScorePercent,
                mistakesCount,
                bookmarksCount,
              },
              recommendedTests,
              scheduledTests,
              announcements,
              jamLectures,
              recentReports: allReports.slice(0, 2).map((r) => ({
                id: r.id,
                testTitle: r.testTitle,
                examCategory: r.examCategory,
                totalScore: r.score,
                maxScore: r.maxMarks,
                accuracy: r.accuracy,
                submittedAt: r.submittedAt.toISOString(),
              })),
            };
          })()
        : Promise.resolve(undefined),

      isStaff
        ? (async () => {
            const [pendingSubmissions, totalPublishedTests] = await Promise.all([
              prisma.answerSheetSubmission.findMany({
                where: { status: 'FINALIZED', reviewedAt: null },
                select: {
                  publishedTest: { select: { examCategory: true } },
                  reportCard: { select: { examCategory: true } },
                },
              }),
              prisma.publishedTest.count(),
            ]);
            const pendingEvaluationsCount = pendingSubmissions.length;
            const hasAcademicPending = pendingSubmissions.some(
              (s) => (s.publishedTest?.examCategory || s.reportCard?.examCategory || 'OTHER') === 'OTHER'
            );
            const pendingGradingPortal: 'ACADEMICS' | 'COMPETITIVE' =
              pendingEvaluationsCount > 0 && !hasAcademicPending ? 'COMPETITIVE' : 'ACADEMICS';
            return { pendingEvaluationsCount, pendingGradingPortal, totalPublishedTests };
          })()
        : Promise.resolve(undefined),
      !isStaff ? getUserGamificationSummary(dbUser.id) : Promise.resolve(null),
      !isStaff ? getExamCountdownAndSyllabus(dbUser.id, targetExam, gateSubject, academicClass) : Promise.resolve(null),
    ]);

    res.json({
      serverNow: now.toISOString(),
      isStaff,
      role: dbUser.role,
      targetExam,
      gateSubject,
      academicClass,
      hasCompletedTrackOnboarding: true,
      activeTracks,
      needsTrackPicker: false,
      gamification: gamificationSummary,
      countdownSyllabus: countdownAndSyllabus,
      boards: boardsSlice,
      skills: skillsSlice,
      competitive: competitiveSlice,
      staffSummary: staffSlice,
    });
  } catch (err: any) {
    console.error('GET /api/dashboard/home error:', err);
    res.status(500).json({ error: err?.message || 'Failed to load personalized dashboard.' });
  }
});

router.get('/gamification/leaderboard', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const authUser = req.user!;
    const period = req.query.period === 'daily' ? 'daily' : 'weekly';
    const dbUser = await prisma.user.findUnique({
      where: { email: authUser.email },
      select: { id: true, role: true, targetExam: true, academicClass: true },
    });
    if (!dbUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const examCat =
      typeof req.query.examCategory === 'string' && req.query.examCategory.trim()
        ? req.query.examCategory.trim()
        : dbUser.targetExam && dbUser.targetExam !== 'SKILLS'
        ? dbUser.targetExam
        : 'GATE';
    const isAdmin = dbUser.role === 'ADMIN';
    const requestedClass =
      isAdmin && typeof req.query.academicClass === 'string' && req.query.academicClass.trim()
        ? req.query.academicClass.trim().toUpperCase()
        : dbUser.academicClass;
    const leaderboard = await getLeaderboardForUser(dbUser.id, period, examCat, requestedClass, isAdmin);
    res.json({ leaderboard });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load leaderboard.' });
  }
});

router.get('/gamification/summary', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const authUser = req.user!;
    const dbUser = await prisma.user.findUnique({ where: { email: authUser.email }, select: { id: true } });
    if (!dbUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const summary = await getUserGamificationSummary(dbUser.id);
    res.json({ summary });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load gamification summary.' });
  }
});

router.post('/gamification/freeze', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const authUser = req.user!;
    const dbUser = await prisma.user.findUnique({ where: { email: authUser.email }, select: { id: true } });
    if (!dbUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const result = await useStreakFreezeForUser(dbUser.id);
    if (!result.ok) {
      res.status(400).json({ error: result.error || 'Could not apply streak freeze.' });
      return;
    }
    res.json({ success: true, summary: result.summary });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to apply streak freeze.' });
  }
});

router.patch('/gamification/daily-goal', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const authUser = req.user!;
    const target = Number(req.body?.target);
    if (!Number.isFinite(target) || target < 5 || target > 100) {
      res.status(400).json({ error: 'Daily goal target must be between 5 and 100 questions.' });
      return;
    }
    const dbUser = await prisma.user.findUnique({ where: { email: authUser.email }, select: { id: true } });
    if (!dbUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const summary = await updateDailyGoalForUser(dbUser.id, target);
    res.json({ success: true, summary });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to update daily goal.' });
  }
});

router.post('/gamification/badges/ack', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const authUser = req.user!;
    const dbUser = await prisma.user.findUnique({ where: { email: authUser.email }, select: { id: true } });
    if (!dbUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const badgeKeys = Array.isArray(req.body?.badgeKeys) ? req.body.badgeKeys : undefined;
    const acknowledged = await acknowledgeCelebratedBadges(dbUser.id, badgeKeys);
    res.json({ success: true, acknowledged });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to acknowledge badges.' });
  }
});

export default router;
