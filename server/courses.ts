import { Router, Request, Response } from 'express';
import { prisma, isDbConfigured } from './db.js';
import {
  AuthenticatedRequest,
  AuthUser,
  isTeacherOrAdminUser,
  requireAuth,
  requireTeacherOrAdmin,
  resolveLiveAuthUser,
  applyAdminStudentPreview,
  verifyUserToken,
} from './auth.js';
import { hasJamLecturesAccess } from './lib/passAccess.js';

const router = Router();

export interface StarterCodeFile {
  path: string;
  content: string;
}

const DEFAULT_COURSES_SEED = [
  {
    slug: 'python-basic',
    title: 'Python Basic',
    subtitle: 'Learn Python programming from scratch with video lectures and live browser coding.',
    description:
      'Step-by-step Python Basic course with structured video lectures, interactive in-browser Python compiler, cloud saved files, and GitHub workspace sync.',
    track: 'SKILL',
    category: 'Python Programming',
    level: 'Beginner',
    language: 'python',
    modules: [
      {
        title: 'Module 1: Getting Started with Python',
        description: 'Introduction, variables, data types, and your first Python program.',
        orderIndex: 0,
        lessons: [
          {
            title: '1. Introduction to Python',
            description: 'Lecture video will be added soon. Practice writing and running your first Python code in the compiler.',
            youtubeUrl: '',
            durationLabel: 'Video Coming Soon',
            orderIndex: 0,
            hasCompiler: true,
            starterCodeJson: [
              {
                path: 'main.py',
                content:
                  '# Python Basic - Lesson 1\nname = "Abhiyantra Student"\nprint(f"Welcome to Python Basic, {name}!")\n',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'class-12-python-computer-science',
    title: 'Class 12th Boards: Python & Data Structures',
    subtitle: 'CBSE / ISC Board syllabus coding practice, stacks, recursion & file handling.',
    description:
      'Complete academic companion for Class 11th–12th and B.Tech First-Year students with interactive Python labs.',
    track: 'SCHOOL_COLLEGE',
    category: 'Class 11th–12th & B.Tech',
    level: 'Beginner',
    language: 'python',
    modules: [
      {
        title: 'Module 1: Functions, File Handling & Stacks',
        description: 'Board-pattern coding problems with instant browser execution.',
        orderIndex: 0,
        lessons: [
          {
            title: '1. Stack Implementation Using Python Lists',
            description: 'Push, Pop, Peek, and Display operations for board & semester exams.',
            youtubeUrl: '',
            durationLabel: 'Video Coming Soon',
            orderIndex: 0,
            hasCompiler: true,
            starterCodeJson: [
              {
                path: 'main.py',
                content:
                  'stack = []\n\ndef push(item):\n    stack.append(item)\n    print("Pushed:", item)\n\ndef pop_item():\n    if not stack:\n        return "Underflow"\n    return stack.pop()\n\npush("Physics")\npush("Chemistry")\npush("Maths")\nprint("Current Stack:", stack)\nprint("Popped:", pop_item())\nprint("Remaining:", stack)\n',
              },
            ],
          },
        ],
      },
    ],
  },
];

let seedCheckDone = false;
let seedPromise: Promise<void> | null = null;
async function ensureDefaultCoursesSeeded() {
  if (seedCheckDone || !isDbConfigured || !prisma) return;
  if (seedPromise) {
    await seedPromise;
    return;
  }
  seedPromise = (async () => {
    try {
      const count = await prisma.course.count();
      if (count > 0) {
        seedCheckDone = true;
        return;
      }
      for (const c of DEFAULT_COURSES_SEED) {
        await prisma.course.upsert({
          where: { slug: c.slug },
          update: {},
          create: {
            slug: c.slug,
            title: c.title,
            subtitle: c.subtitle,
            description: c.description,
            track: c.track,
            category: c.category,
            level: c.level,
            language: c.language,
            isPublished: true,
            isFree: true,
            modules: {
              create: c.modules.map((m) => ({
                title: m.title,
                description: m.description,
                orderIndex: m.orderIndex,
                lessons: {
                  create: m.lessons.map((l) => ({
                    title: l.title,
                    description: l.description,
                    youtubeUrl: l.youtubeUrl || null,
                    durationLabel: l.durationLabel || null,
                    orderIndex: l.orderIndex,
                    hasCompiler: l.hasCompiler,
                    starterCodeJson: l.starterCodeJson as any,
                  })),
                },
              })),
            },
          },
        });
      }
      seedCheckDone = true;
    } catch (err) {
      console.warn('[Courses Seed Warning]:', err);
    } finally {
      seedPromise = null;
    }
  })();
  await seedPromise;
}

async function resolveOptionalUser(req: Request) {
  const token =
    req.cookies?.token ||
    (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
  if (!token) return null;
  const decoded = verifyUserToken(token);
  if (!decoded) return null;
  return applyAdminStudentPreview(await resolveLiveAuthUser(decoded), req);
}

function slugifyCourse(value: string): string {
  const base = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || `course-${Date.now().toString(36)}`;
}

function extractYouTubeVideoIdServer(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    const host = u.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const vParam = u.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;
      const parts = u.pathname.split('/').filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
      if (embedIdx !== -1 && parts[embedIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[embedIdx + 1])) {
        return parts[embedIdx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

const STREAM_SALT = 'ABH_PY_2026_SEC';
function encodeStreamKey(videoId: string | null): string | null {
  if (!videoId) return null;
  const xored = Array.from(videoId)
    .map((ch, idx) => ch.charCodeAt(0) ^ STREAM_SALT.charCodeAt(idx % STREAM_SALT.length))
    .map((code) => code.toString(16).padStart(2, '0'))
    .join('');
  return Buffer.from(xored.split('').reverse().join(''), 'utf8').toString('base64url');
}

function sanitizeSafeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.protocol === 'http:' ? trimmed : null;
  } catch {
    return null;
  }
}

function sanitizeStarterFiles(input: unknown): StarterCodeFile[] {
  if (!Array.isArray(input)) return [];
  const out: StarterCodeFile[] = [];
  for (const item of input.slice(0, 15)) {
    if (!item || typeof item !== 'object') continue;
    const rawPath = String((item as any).path || '').trim().replace(/\\/g, '/');
    const cleanPath = rawPath.replace(/^\/+/, '').replace(/\.\.+/g, '');
    if (!cleanPath || cleanPath.length > 100) continue;
    const content = String((item as any).content ?? '').slice(0, 200_000);
    out.push({ path: cleanPath, content });
  }
  return out;
}

// ─── GET /api/courses ────────────────────────────────────────────────────
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      const track = req.query.track ? String(req.query.track).toUpperCase() : null;
      const list = DEFAULT_COURSES_SEED.filter((c) => !track || c.track === track).map((c, idx) => ({
        id: `seed-${idx + 1}`,
        slug: c.slug,
        title: c.title,
        subtitle: c.subtitle,
        description: c.description,
        track: c.track,
        category: c.category,
        level: c.level,
        language: c.language,
        isPublished: true,
        isFree: true,
        moduleCount: c.modules.length,
        lessonCount: c.modules.reduce((acc, m) => acc + m.lessons.length, 0),
        enrolled: false,
        completedLessons: 0,
      }));
      res.json({ success: true, courses: list });
      return;
    }

    const user = await resolveOptionalUser(req);
    const isStaff = isTeacherOrAdminUser(user);
    const track = req.query.track ? String(req.query.track).toUpperCase() : null;
    const includeDrafts = isStaff && req.query.includeDrafts === 'true';

    const where: any = {};
    if (track === 'SKILL' || track === 'SCHOOL_COLLEGE' || track === 'IIT_JAM') {
      where.track = track;
    }
    if (!includeDrafts) {
      where.isPublished = true;
    }
    if (user && !isStaff && user.role === 'STUDENT' && user.targetExam !== 'IIT_JAM') {
      if (track === 'IIT_JAM') {
        res.json({ success: true, courses: [] });
        return;
      }
      if (!track) {
        where.track = { not: 'IIT_JAM' };
      }
    }
    if (track === 'SCHOOL_COLLEGE' && user && !isStaff && user.role === 'STUDENT' && user.academicClass) {
      where.OR = [{ academicClass: user.academicClass }, { academicClass: null }];
    }

    const courseFindArgs: any = {
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        modules: {
          orderBy: { orderIndex: 'asc' },
          include: {
            lessons: {
              orderBy: { orderIndex: 'asc' },
              select: { id: true, linkedTestId: true },
            },
          },
        },
        ...(user
          ? {
              enrollments: {
                where: { userId: user.id },
                select: { id: true, lastLessonId: true },
              },
            }
          : {}),
      },
    };

    const [initialCourses, progresses] = await Promise.all([
      prisma.course.findMany(courseFindArgs) as Promise<any[]>,
      user
        ? prisma.lessonProgress.findMany({
            where: { userId: user.id, completed: true },
            select: { lessonId: true },
          })
        : Promise.resolve([]),
    ]);

    let courses = initialCourses;
    if (courses.length === 0 && !track && !includeDrafts) {
      await ensureDefaultCoursesSeeded();
      courses = (await prisma.course.findMany(courseFindArgs)) as any[];
    }

    const completedLessonSet = new Set(progresses.map((p) => p.lessonId));

    const formatted = courses.map((c: any) => {
      const allLessons = c.modules.flatMap((m: any) => m.lessons || []);
      const lessonIds = allLessons.map((l: any) => l.id);
      const linkedTestCount = allLessons.filter((l: any) => Boolean(l.linkedTestId)).length;
      const completedCount = lessonIds.filter((id: string) => completedLessonSet.has(id)).length;
      return {
        id: c.id,
        slug: c.slug,
        title: c.title,
        subtitle: c.subtitle,
        description: c.description,
        track: c.track,
        category: c.category,
        level: c.level,
        language: c.language,
        isPublished: c.isPublished,
        isFree: c.isFree,
        moduleCount: c.modules.length,
        lessonCount: lessonIds.length,
        linkedTestCount,
        enrolled: Boolean(c.enrollments && c.enrollments.length > 0),
        lastLessonId: c.enrollments?.[0]?.lastLessonId || null,
        completedLessons: completedCount,
      };
    });

    res.setHeader(
      'Cache-Control',
      user ? 'private, no-store' : 'public, max-age=30, s-maxage=60, stale-while-revalidate=180'
    );
    res.json({ success: true, courses: formatted });
  } catch (err: any) {
    console.error('GET /api/courses error:', err);
    res.status(500).json({ error: err?.message || 'Failed to load courses.' });
  }
});

async function hasPaidCourseAccess(
  user: AuthUser | null,
  course: { id: string; slug: string; isFree: boolean; track?: string }
): Promise<boolean> {
  if (course.isFree) return true;
  if (!user || !prisma) return false;
  if (course.track === 'IIT_JAM') {
    return hasJamLecturesAccess(user);
  }
  const activeTier = String(user.subscriptionTier || '').toLowerCase().trim();
  const notExpired = !user.subscriptionUntil || new Date(user.subscriptionUntil).getTime() > Date.now();
  if (user.isSubscribed && notExpired && (activeTier === 'complete-pro-pass' || activeTier === 'skill-pro')) {
    return true;
  }
  const tierFilters = [`skill-${course.slug}`, `course-${course.id}`];
  if (course.slug === 'python-basic') tierFilters.push('skill-python-basic');
  const paidRows = await prisma.paymentRecord.findMany({
    where: {
      userId: user.id,
      status: 'VERIFIED',
      planId: { in: tierFilters },
    },
    select: { verifiedAt: true, createdAt: true },
    orderBy: { verifiedAt: 'desc' },
    take: 5,
  });
  const now = Date.now();
  return paidRows.some((r) => (r.verifiedAt || r.createdAt).getTime() + 365 * 86_400_000 > now);
}

// ─── GET /api/courses/jam-linkable-tests (Teacher/Admin) ─────────────────
router.get(
  '/jam-linkable-tests',
  requireTeacherOrAdmin,
  async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      if (!isDbConfigured || !prisma) {
        res.json({ success: true, tests: [] });
        return;
      }
      const tests = await prisma.publishedTest.findMany({
        where: { isOfficial: true, examCategory: 'IIT_JAM' },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          title: true,
          subject: true,
          category: true,
          totalQuestions: true,
          totalMarks: true,
          durationMinutes: true,
          isFree: true,
          opensAt: true,
        },
      });
      res.json({
        success: true,
        tests: tests.map((t) => ({
          ...t,
          opensAt: t.opensAt ? t.opensAt.toISOString() : null,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load IIT JAM linkable tests.' });
    }
  }
);

// ─── GET /api/courses/:slug ──────────────────────────────────────────────
router.get('/:slug', async (req: Request, res: Response): Promise<void> => {
  try {
    const slug = String(req.params.slug || '').trim();
    if (!slug) {
      res.status(400).json({ error: 'Course slug is required.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      const match = DEFAULT_COURSES_SEED.find((c) => c.slug === slug);
      if (!match) {
        res.status(404).json({ error: 'Course not found.' });
        return;
      }
      res.json({
        success: true,
        requiresAuth: true,
        requiresEnrollment: true,
        course: {
          id: `seed-${slug}`,
          ...match,
          isPublished: true,
          isFree: true,
          modules: match.modules.map((m, mi) => ({
            id: `seed-m-${mi}`,
            ...m,
            lessons: m.lessons.map((l, li) => ({
              id: `seed-l-${mi}-${li}`,
              title: l.title,
              description: l.description,
              durationLabel: l.durationLabel || null,
              orderIndex: l.orderIndex,
              hasCompiler: l.hasCompiler,
              hasVideo: Boolean(l.youtubeUrl),
              streamKey: null,
              youtubeUrl: null,
              starterCodeJson: null,
              quizJson: null,
              colabUrl: null,
            })),
          })),
        },
        enrollment: null,
        progressByLesson: {},
      });
      return;
    }

    const [user, course] = await Promise.all([
      resolveOptionalUser(req),
      prisma.course.findUnique({
        where: { slug },
        include: {
          modules: {
            orderBy: { orderIndex: 'asc' },
            include: {
              lessons: {
                orderBy: { orderIndex: 'asc' },
                include: {
                  linkedTest: {
                    select: {
                      id: true,
                      title: true,
                      subject: true,
                      category: true,
                      examCategory: true,
                      totalQuestions: true,
                      totalMarks: true,
                      durationMinutes: true,
                      isFree: true,
                      opensAt: true,
                    },
                  },
                },
              },
            },
          },
        },
      }),
    ]);
    const isStaff = isTeacherOrAdminUser(user);

    if (!course || (!course.isPublished && !isStaff)) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }

    if (course.track === 'IIT_JAM' && user && !isStaff && user.role === 'STUDENT' && user.targetExam !== 'IIT_JAM') {
      res.status(403).json({ error: 'This video lecture series is exclusively for IIT JAM students.' });
      return;
    }

    let enrollment: any = null;
    const progressByLesson: Record<string, any> = {};
    const reportByTestId: Record<string, { score: number; maxMarks: number; submittedAt: string }> = {};

    const linkedTestIds = Array.from(
      new Set(
        course.modules
          .flatMap((m) => m.lessons.map((l) => l.linkedTestId))
          .filter((id): id is string => Boolean(id))
      )
    );

    if (user) {
      const lessonIds = course.modules.flatMap((m) => m.lessons.map((l) => l.id));
      const [foundEnrollment, progresses, linkedReports] = await Promise.all([
        prisma.courseEnrollment.findUnique({
          where: { userId_courseId: { userId: user.id, courseId: course.id } },
        }),
        lessonIds.length > 0
          ? prisma.lessonProgress.findMany({
              where: { userId: user.id, lessonId: { in: lessonIds } },
            })
          : Promise.resolve([]),
        linkedTestIds.length > 0
          ? prisma.reportCard.findMany({
              where: { userId: user.id, publishedTestId: { in: linkedTestIds } },
              orderBy: { submittedAt: 'desc' },
              select: { publishedTestId: true, score: true, maxMarks: true, submittedAt: true },
            })
          : Promise.resolve([]),
      ]);
      enrollment = foundEnrollment;
      for (const rep of linkedReports) {
        if (rep.publishedTestId && !reportByTestId[rep.publishedTestId]) {
          reportByTestId[rep.publishedTestId] = {
            score: rep.score,
            maxMarks: rep.maxMarks,
            submittedAt: rep.submittedAt.toISOString(),
          };
        }
      }
      if (enrollment || isStaff || course.track === 'IIT_JAM') {
        for (const p of progresses) {
          progressByLesson[p.lessonId] = {
            completed: p.completed,
            notes: p.notes || '',
            savedCodeJson: p.savedCodeJson || null,
            updatedAt: p.updatedAt,
          };
        }
      }
    }

    // Strict Course Enrollment Isolation: Student MUST be enrolled (auto-unlocked for accessible IIT_JAM courses)
    const paidAccess =
      isStaff || !user
        ? isStaff
        : await hasPaidCourseAccess(user, {
            id: course.id,
            slug: course.slug,
            isFree: course.isFree,
            track: course.track,
          });

    const effectiveEnrolled = Boolean(enrollment || (course.track === 'IIT_JAM' && user && paidAccess));
    const canAccessPaidContent = Boolean(isStaff || (user && effectiveEnrolled && paidAccess));

    const formatLinkedTest = (lt: any) =>
      lt
        ? {
            id: lt.id,
            title: lt.title,
            subject: lt.subject,
            category: lt.category,
            examCategory: lt.examCategory,
            totalQuestions: lt.totalQuestions,
            totalMarks: lt.totalMarks,
            durationMinutes: lt.durationMinutes,
            isFree: lt.isFree,
            opensAt: lt.opensAt ? lt.opensAt.toISOString() : null,
            userAttempt: reportByTestId[lt.id] || null,
          }
        : null;

    const safeCourse = !canAccessPaidContent
      ? {
          ...course,
          modules: course.modules.map((m) => ({
            ...m,
            lessons: m.lessons.map((l) => ({
              ...l,
              hasVideo: Boolean(l.youtubeUrl),
              streamKey: null,
              youtubeUrl: null,
              starterCodeJson: null,
              quizJson: null,
              colabUrl: null,
              linkedTest: formatLinkedTest(l.linkedTest),
            })),
          })),
        }
      : {
          ...course,
          modules: course.modules.map((m) => ({
            ...m,
            lessons: m.lessons.map((l) => {
              const videoId = extractYouTubeVideoIdServer(l.youtubeUrl);
              return {
                ...l,
                hasVideo: Boolean(videoId || l.youtubeUrl),
                streamKey: encodeStreamKey(videoId),
                // Hide raw YouTube watch/share URLs from non-staff JSON responses
                youtubeUrl: isStaff ? l.youtubeUrl : null,
                linkedTest: formatLinkedTest(l.linkedTest),
              };
            }),
          })),
        };

    res.json({
      success: true,
      requiresAuth: !user,
      requiresEnrollment: Boolean(!effectiveEnrolled && !isStaff),
      requiresSubscription: Boolean(user && !paidAccess && !isStaff),
      course: safeCourse,
      enrollment,
      progressByLesson,
    });
  } catch (err: any) {
    console.error('GET /api/courses/:slug error:', err);
    res.status(500).json({ error: err?.message || 'Failed to load course details.' });
  }
});

// ─── POST /api/courses/:courseId/enroll ──────────────────────────────────
router.post('/:courseId/enroll', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma || !req.user) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    const courseId = String(req.params.courseId || '');
    const isStaff = isTeacherOrAdminUser(req.user);
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, slug: true, isPublished: true, isFree: true, track: true },
    });
    if (!course || (!course.isPublished && !isStaff)) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    const paidAccess = isStaff || (await hasPaidCourseAccess(req.user, course));
    if (!paidAccess) {
      res.status(403).json({
        error:
          course.track === 'IIT_JAM'
            ? 'Please unlock the IIT JAM Lectures + Tests Combo Pass to access this lecture course.'
            : 'Please unlock this ₹299 Skill Course to enroll.',
      });
      return;
    }

    const enrollment = await prisma.courseEnrollment.upsert({
      where: { userId_courseId: { userId: req.user.id, courseId } },
      update: {},
      create: { userId: req.user.id, courseId },
    });

    res.json({ success: true, enrollment });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Enrollment failed.' });
  }
});

// ─── DELETE /api/courses/:courseId/enroll ────────────────────────────────
router.delete('/:courseId/enroll', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma || !req.user) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    const courseId = String(req.params.courseId || '');
    await prisma.courseEnrollment.deleteMany({
      where: { userId: req.user.id, courseId },
    });
    res.json({ success: true, courseId });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to unenroll from course.' });
  }
});

// ─── PUT /api/courses/lessons/:lessonId/progress ─────────────────────────
router.put('/lessons/:lessonId/progress', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma || !req.user) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    const lessonId = String(req.params.lessonId || '');
    const isStaff = isTeacherOrAdminUser(req.user);
    const lesson = await prisma.courseLesson.findUnique({
      where: { id: lessonId },
      include: {
        module: {
          select: {
            courseId: true,
            course: { select: { id: true, slug: true, isPublished: true, isFree: true, track: true } },
          },
        },
      },
    });
    if (!lesson || (!lesson.module.course.isPublished && !isStaff)) {
      res.status(404).json({ error: 'Lesson not found.' });
      return;
    }
    const paidAccess = isStaff || (await hasPaidCourseAccess(req.user, lesson.module.course));
    if (!paidAccess) {
      res.status(403).json({
        error:
          lesson.module.course.track === 'IIT_JAM'
            ? 'IIT JAM Lectures + Tests Combo Pass required to access this lecture.'
            : 'Course purchase (₹299) required to access this lesson.',
      });
      return;
    }

    if (!isStaff && lesson.module.course.track !== 'IIT_JAM') {
      const enrollment = await prisma.courseEnrollment.findUnique({
        where: { userId_courseId: { userId: req.user.id, courseId: lesson.module.courseId } },
      });
      if (!enrollment) {
        res.status(403).json({ error: 'Please enroll in this course before accessing or saving lessons.' });
        return;
      }
    }

    const { completed, notes, savedCodeJson } = req.body || {};
    const sanitizedCode = savedCodeJson !== undefined ? sanitizeStarterFiles(savedCodeJson) : undefined;
    const updateData: any = {};
    if (typeof completed === 'boolean') updateData.completed = completed;
    if (typeof notes === 'string') updateData.notes = notes.slice(0, 20_000);
    if (sanitizedCode !== undefined) {
      updateData.savedCodeJson = sanitizedCode;
    }

    const progress = await prisma.lessonProgress.upsert({
      where: { userId_lessonId: { userId: req.user.id, lessonId } },
      update: updateData,
      create: {
        userId: req.user.id,
        lessonId,
        completed: typeof completed === 'boolean' ? completed : false,
        notes: typeof notes === 'string' ? notes.slice(0, 20_000) : null,
        ...(sanitizedCode !== undefined ? { savedCodeJson: sanitizedCode as any } : {}),
      },
    });

    if (isStaff || lesson.module.course.track === 'IIT_JAM') {
      await prisma.courseEnrollment.upsert({
        where: { userId_courseId: { userId: req.user.id, courseId: lesson.module.courseId } },
        update: { lastLessonId: lessonId },
        create: { userId: req.user.id, courseId: lesson.module.courseId, lastLessonId: lessonId },
      });
    } else {
      await prisma.courseEnrollment.update({
        where: { userId_courseId: { userId: req.user.id, courseId: lesson.module.courseId } },
        data: { lastLessonId: lessonId },
      });
    }

    res.json({ success: true, progress });
  } catch (err: any) {
    console.error('PUT /lessons/:lessonId/progress error:', err);
    res.status(500).json({ error: err?.message || 'Failed to save lesson progress.' });
  }
});

// ─── TEACHER / ADMIN COURSE BUILDER ROUTES ───────────────────────────────
router.post('/', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    const { title, subtitle, description, track, category, level, isPublished, isFree } = req.body || {};
    if (!title || typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ error: 'Course title is required.' });
      return;
    }

    const baseSlug = slugifyCourse(title);
    const existingSlug = await prisma.course.findUnique({ where: { slug: baseSlug }, select: { id: true } });
    const finalSlug = existingSlug ? `${baseSlug}-${Date.now().toString(36).slice(-4)}` : baseSlug;
    const normalizedTrack =
      track === 'SCHOOL_COLLEGE' ? 'SCHOOL_COLLEGE' : track === 'IIT_JAM' ? 'IIT_JAM' : 'SKILL';

    const course = await prisma.course.create({
      data: {
        slug: finalSlug,
        title: title.trim(),
        subtitle: typeof subtitle === 'string' ? subtitle.trim() : null,
        description: typeof description === 'string' ? description.trim() : null,
        track: normalizedTrack,
        category:
          typeof category === 'string' && category.trim()
            ? category.trim()
            : normalizedTrack === 'IIT_JAM'
            ? 'IIT JAM Video Lectures'
            : 'Python & Programming',
        level: typeof level === 'string' && level.trim() ? level.trim() : 'Beginner',
        language: normalizedTrack === 'IIT_JAM' ? 'none' : 'python',
        isPublished: typeof isPublished === 'boolean' ? isPublished : true,
        isFree: typeof isFree === 'boolean' ? isFree : true,
        createdById: req.user?.id || null,
      },
    });

    res.status(201).json({ success: true, course });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create course.' });
  }
});

router.put('/:id', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    const id = String(req.params.id || '');
    const existingCourse = await prisma.course.findUnique({ where: { id }, select: { id: true } });
    if (!existingCourse) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    const { title, subtitle, description, track, category, level, isPublished, isFree } = req.body || {};
    const updateData: any = {};
    if (typeof title === 'string' && title.trim()) updateData.title = title.trim();
    if (typeof subtitle === 'string') updateData.subtitle = subtitle.trim();
    if (typeof description === 'string') updateData.description = description.trim();
    if (track === 'SKILL' || track === 'SCHOOL_COLLEGE' || track === 'IIT_JAM') updateData.track = track;
    if (typeof category === 'string' && category.trim()) updateData.category = category.trim();
    if (typeof level === 'string' && level.trim()) updateData.level = level.trim();
    if (typeof isPublished === 'boolean') updateData.isPublished = isPublished;
    if (typeof isFree === 'boolean') updateData.isFree = isFree;

    const course = await prisma.course.update({ where: { id }, data: updateData });
    res.json({ success: true, course });
  } catch (err: any) {
    if (err?.code === 'P2025') {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    res.status(500).json({ error: err?.message || 'Failed to update course.' });
  }
});

router.delete('/:id', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    const id = String(req.params.id || '');
    const existingCourse = await prisma.course.findUnique({ where: { id }, select: { id: true } });
    if (!existingCourse) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    await prisma.course.delete({ where: { id } });
    res.json({ success: true });
  } catch (err: any) {
    if (err?.code === 'P2025') {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    res.status(500).json({ error: err?.message || 'Failed to delete course.' });
  }
});

router.post('/:courseId/modules', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    const courseId = String(req.params.courseId || '');
    const parentCourse = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true } });
    if (!parentCourse) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    const { title, description, orderIndex } = req.body || {};
    if (!title || typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ error: 'Module title is required.' });
      return;
    }
    const modCount = await prisma.courseModule.count({ where: { courseId } });
    const parsedOrder = Number(orderIndex);
    const mod = await prisma.courseModule.create({
      data: {
        courseId,
        title: title.trim(),
        description: typeof description === 'string' ? description.trim() : null,
        orderIndex: Number.isFinite(parsedOrder) ? Math.max(0, Math.round(parsedOrder)) : modCount,
      },
    });
    res.status(201).json({ success: true, module: mod });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create module.' });
  }
});

router.put('/modules/:moduleId', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    const moduleId = String(req.params.moduleId || '');
    const { title, description, orderIndex } = req.body || {};
    const updateData: any = {};
    if (typeof title === 'string' && title.trim()) updateData.title = title.trim();
    if (typeof description === 'string') updateData.description = description.trim();
    if (orderIndex !== undefined && Number.isFinite(Number(orderIndex))) {
      updateData.orderIndex = Math.max(0, Math.round(Number(orderIndex)));
    }
    const mod = await prisma.courseModule.update({ where: { id: moduleId }, data: updateData });
    res.json({ success: true, module: mod });
  } catch (err: any) {
    if (err?.code === 'P2025') {
      res.status(404).json({ error: 'Module not found.' });
      return;
    }
    res.status(500).json({ error: err?.message || 'Failed to update module.' });
  }
});

router.delete('/modules/:moduleId', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    const moduleId = String(req.params.moduleId || '');
    await prisma.courseModule.delete({ where: { id: moduleId } });
    res.json({ success: true });
  } catch (err: any) {
    if (err?.code === 'P2025') {
      res.status(404).json({ error: 'Module not found.' });
      return;
    }
    res.status(500).json({ error: err?.message || 'Failed to delete module.' });
  }
});

router.post('/modules/:moduleId/lessons', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    const moduleId = String(req.params.moduleId || '');
    const existingMod = await prisma.courseModule.findUnique({
      where: { id: moduleId },
      select: { id: true, course: { select: { track: true } } },
    });
    if (!existingMod) {
      res.status(404).json({ error: 'Module not found.' });
      return;
    }
    const {
      title,
      description,
      youtubeUrl,
      durationLabel,
      hasCompiler,
      starterCodeJson,
      colabUrl,
      orderIndex,
      linkedTestId,
    } = req.body || {};
    if (!title || typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ error: 'Lesson title is required.' });
      return;
    }
    let resolvedLinkedTestId: string | null = null;
    if (typeof linkedTestId === 'string' && linkedTestId.trim()) {
      const targetTest = await prisma.publishedTest.findUnique({
        where: { id: linkedTestId.trim() },
        select: { id: true },
      });
      if (!targetTest) {
        res.status(400).json({ error: 'Selected linked test was not found in Test Series.' });
        return;
      }
      resolvedLinkedTestId = targetTest.id;
    }
    const isJamCourse = existingMod.course?.track === 'IIT_JAM';
    const lessonCount = await prisma.courseLesson.count({ where: { moduleId } });
    const starterFiles = sanitizeStarterFiles(starterCodeJson);
    const parsedLessonOrder = Number(orderIndex);
    const lesson = await prisma.courseLesson.create({
      data: {
        moduleId,
        title: title.trim(),
        description: typeof description === 'string' ? description.trim() : null,
        youtubeUrl: sanitizeSafeHttpUrl(youtubeUrl),
        durationLabel: typeof durationLabel === 'string' && durationLabel.trim() ? durationLabel.trim() : null,
        hasCompiler: typeof hasCompiler === 'boolean' ? hasCompiler : !isJamCourse,
        starterCodeJson:
          isJamCourse
            ? undefined
            : starterFiles.length > 0
            ? (starterFiles as any)
            : ([{ path: 'main.py', content: '# Write your Python code here\nprint("Hello Abhiyantra!")\n' }] as any),
        colabUrl: sanitizeSafeHttpUrl(colabUrl),
        linkedTestId: resolvedLinkedTestId,
        orderIndex: Number.isFinite(parsedLessonOrder) ? Math.max(0, Math.round(parsedLessonOrder)) : lessonCount,
      },
      include: {
        linkedTest: {
          select: {
            id: true,
            title: true,
            subject: true,
            category: true,
            examCategory: true,
            totalQuestions: true,
            totalMarks: true,
            durationMinutes: true,
            isFree: true,
            opensAt: true,
          },
        },
      },
    });
    res.status(201).json({ success: true, lesson });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create lesson.' });
  }
});

router.put('/lessons/:lessonId', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    const lessonId = String(req.params.lessonId || '');
    const {
      title,
      description,
      youtubeUrl,
      durationLabel,
      hasCompiler,
      starterCodeJson,
      colabUrl,
      linkedTestId,
    } = req.body || {};
    const updateData: any = {};
    if (typeof title === 'string' && title.trim()) updateData.title = title.trim();
    if (typeof description === 'string') updateData.description = description.trim();
    if (youtubeUrl !== undefined) {
      updateData.youtubeUrl = sanitizeSafeHttpUrl(youtubeUrl);
    }
    if (durationLabel !== undefined) {
      updateData.durationLabel =
        typeof durationLabel === 'string' && durationLabel.trim() ? durationLabel.trim() : null;
    }
    if (typeof hasCompiler === 'boolean') updateData.hasCompiler = hasCompiler;
    if (starterCodeJson !== undefined) updateData.starterCodeJson = sanitizeStarterFiles(starterCodeJson);
    if (colabUrl !== undefined) {
      updateData.colabUrl = sanitizeSafeHttpUrl(colabUrl);
    }
    if (linkedTestId !== undefined) {
      if (typeof linkedTestId === 'string' && linkedTestId.trim()) {
        const targetTest = await prisma.publishedTest.findUnique({
          where: { id: linkedTestId.trim() },
          select: { id: true },
        });
        if (!targetTest) {
          res.status(400).json({ error: 'Selected linked test was not found in Test Series.' });
          return;
        }
        updateData.linkedTestId = targetTest.id;
      } else {
        updateData.linkedTestId = null;
      }
    }

    const lesson = await prisma.courseLesson.update({
      where: { id: lessonId },
      data: updateData,
      include: {
        linkedTest: {
          select: {
            id: true,
            title: true,
            subject: true,
            category: true,
            examCategory: true,
            totalQuestions: true,
            totalMarks: true,
            durationMinutes: true,
            isFree: true,
            opensAt: true,
          },
        },
      },
    });
    res.json({ success: true, lesson });
  } catch (err: any) {
    if (err?.code === 'P2025') {
      res.status(404).json({ error: 'Lesson not found.' });
      return;
    }
    res.status(500).json({ error: err?.message || 'Failed to update lesson.' });
  }
});

router.delete('/lessons/:lessonId', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    const lessonId = String(req.params.lessonId || '');
    await prisma.courseLesson.delete({ where: { id: lessonId } });
    res.json({ success: true });
  } catch (err: any) {
    if (err?.code === 'P2025') {
      res.status(404).json({ error: 'Lesson not found.' });
      return;
    }
    res.status(500).json({ error: err?.message || 'Failed to delete lesson.' });
  }
});

export default router;
