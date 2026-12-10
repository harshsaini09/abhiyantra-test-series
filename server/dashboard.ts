import { Router, Response } from 'express';
import { prisma, isDbConfigured } from './db.js';
import { AuthenticatedRequest, isTeacherOrAdminUser, requireAuth } from './auth.js';
import { announcementMatchesStudentClass } from './academicClasses.js';
import {
  deduplicateReportCards,
  computeReportMetrics,
  setNoStoreHeaders,
} from './lib/reportMetrics.js';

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

    const dbUser = await prisma.user.findUnique({
      where: { email: authUser.email },
      select: {
        id: true,
        role: true,
        targetExam: true,
        gateSubject: true,
        academicClass: true,
        hasCompletedTrackOnboarding: true,
        isSubscribed: true,
        githubStudentRepo: true,
      },
    });

    if (!dbUser) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    const targetExam = dbUser.targetExam ?? null;
    const gateSubject = dbUser.gateSubject ?? null;
    const academicClass = dbUser.academicClass ?? null;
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

    // Fetch enrollments upfront (lightweight) so SKILLS track activates automatically when user joins any course
    const enrollments = await prisma.courseEnrollment.findMany({
      where: { userId: dbUser.id },
      orderBy: { updatedAt: 'desc' },
      include: {
        course: {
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
        },
      },
    });

    const tracksSet = new Set<DashboardTrack>();
    if (isStaff) {
      tracksSet.add('BOARDS');
      tracksSet.add('SKILLS');
      tracksSet.add('COMPETITIVE');
    } else {
      if (targetExam === 'OTHER' || Boolean(academicClass)) {
        tracksSet.add('BOARDS');
      }
      if (targetExam === 'GATE' || targetExam === 'JEE_MAINS') {
        tracksSet.add('COMPETITIVE');
      } else if (targetExam === 'SKILLS') {
        tracksSet.add('SKILLS');
      }

      if (enrollments.length > 0) {
        tracksSet.add('SKILLS');
      }

      // If no targetExam was set yet, inspect existing OTHER submissions/reports so existing Boards users don't get asked again
      if (!targetExam && tracksSet.size === 0) {
        const hasBoardActivity = await prisma.reportCard.findFirst({
          where: { userId: dbUser.id, examCategory: 'OTHER' },
          select: { id: true },
        });
        if (hasBoardActivity) {
          tracksSet.add('BOARDS');
        }
      }
    }

    const activeTracks = Array.from(tracksSet);

    // Fetch track slices strictly for activeTracks only
    const [boardsSlice, skillsSlice, competitiveSlice, staffSlice] = await Promise.all([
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
                orderBy: [{ isPinned: 'desc' }, { scheduledDate: 'asc' }, { createdAt: 'desc' }],
                take: 25,
                select: {
                  id: true,
                  title: true,
                  description: true,
                  category: true,
                  targetClass: true,
                  scheduledDate: true,
                  timeSlot: true,
                  isPinned: true,
                  linkedTest: {
                    select: {
                      id: true,
                      title: true,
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
            const boardReports = dedupedBoardReports.slice(0, 3);
            const totalBoardsCount = boardMetrics.totalTests;
            const avgScorePercent = boardMetrics.avgScorePercent;

            const filteredAnnouncements = (isStaff || !academicClass
              ? announcements
              : announcements.filter((a) => {
                  if (!announcementMatchesStudentClass(a.targetClass, academicClass)) return false;
                  if (a.linkedTest?.academicClass && a.linkedTest.academicClass !== 'ALL' && a.linkedTest.academicClass !== academicClass) {
                    return false;
                  }
                  return true;
                })
            ).slice(0, 4);

            return {
              academicClass,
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
                timeSlot: a.timeSlot,
                isPinned: a.isPinned,
                linkedTest: a.linkedTest
                  ? {
                      ...a.linkedTest,
                      opensAt: a.linkedTest.opensAt ? a.linkedTest.opensAt.toISOString() : null,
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
            const [progressRows, recentProjects, defaultCourse] = await Promise.all([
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
              enrollments.length === 0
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

            const enrolledCourses = enrollments.slice(0, 4).map((enr) => {
              const flatLessons = enr.course.modules.flatMap((m) =>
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
                courseId: enr.course.id,
                slug: enr.course.slug,
                title: enr.course.title,
                track: enr.course.track,
                category: enr.course.category,
                totalLessons,
                completedLessons,
                percent,
                nextLesson,
              };
            });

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
                : targetExam === 'GATE'
                ? 'GATE'
                : 'GATE';
            const reportWhere: any = {
              userId: dbUser.id,
              examCategory: isStaff ? { in: ['GATE', 'JEE_MAINS'] } : scopedExam,
            };
            const testWhere: any = {
              isOfficial: true,
              examCategory: isStaff ? { in: ['GATE', 'JEE_MAINS'] } : scopedExam,
            };
            if (!isStaff && scopedExam === 'GATE' && gateSubject) {
              testWhere.OR = [
                { gatePaper: gateSubject },
                { gatePaper: 'ENG_MATH' },
                { gatePaper: 'ALL' },
                { gatePaper: null },
              ];
            }

            const [rawCompReports, recommendedTests, mistakesCount, bookmarksCount] = await Promise.all([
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
                where: testWhere,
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
              prisma.mistakeEntry.count({
                where: {
                  userId: dbUser.id,
                  status: 'NEEDS_REVIEW',
                  examCategory: isStaff ? { in: ['GATE', 'JEE_MAINS'] } : scopedExam,
                },
              }),
              prisma.bookmark.count({
                where: {
                  userId: dbUser.id,
                  examCategory: isStaff ? { in: ['GATE', 'JEE_MAINS'] } : scopedExam,
                },
              }),
            ]);

            const allReports = deduplicateReportCards(rawCompReports);
            const compMetrics = computeReportMetrics(allReports);
            const testsAttempted = compMetrics.totalTests;
            const avgAccuracy = compMetrics.avgAccuracy;
            const avgScorePercent = compMetrics.avgScorePercent;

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
            const [pendingEvaluationsCount, totalPublishedTests] = await Promise.all([
              prisma.answerSheetSubmission.count({
                where: { status: 'FINALIZED', reviewedAt: null },
              }),
              prisma.publishedTest.count(),
            ]);
            return { pendingEvaluationsCount, totalPublishedTests };
          })()
        : Promise.resolve(undefined),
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

export default router;
