import { Router, Request, Response } from 'express';
import { prisma, isDbConfigured } from './db.js';
import {
  AuthenticatedRequest,
  isTeacherOrAdminUser,
  requireAuth,
  requireTeacherOrAdmin,
  resolveLiveAuthUser,
  verifyUserToken,
} from './auth.js';

const router = Router();

export interface StarterCodeFile {
  path: string;
  content: string;
}

const DEFAULT_COURSES_SEED = [
  {
    slug: 'python-programming-mastery',
    title: 'Python Programming & Problem Solving',
    subtitle: 'Learn Python from zero to building data & automation projects directly in your browser.',
    description:
      'Complete hands-on Python foundation with live runnable notebooks, multi-file projects, NumPy/Pandas fundamentals, and automatic GitHub portfolio sync.',
    track: 'SKILL',
    category: 'Python & Programming',
    level: 'Beginner',
    language: 'python',
    modules: [
      {
        title: 'Module 1: Python Fundamentals & Control Flow',
        description: 'Variables, loops, functions, and clean problem solving.',
        orderIndex: 0,
        lessons: [
          {
            title: '1. Variables, Data Types & I/O',
            description: 'Understand ints, floats, strings, f-strings, and basic calculations in Python.',
            youtubeUrl: '',
            durationLabel: 'Video Coming Soon',
            orderIndex: 0,
            hasCompiler: true,
            starterCodeJson: [
              {
                path: 'main.py',
                content:
                  '# Lesson 1: Python Variables & Formatted Output\nstudent_name = "Abhiyantra Learner"\nscore = 94.5\nprint(f"Welcome, {student_name}! Current Score: {score}%")\n\n# Try editing the calculation below:\nmarks = [88, 92, 95, 90]\nprint("Average marks:", sum(marks) / len(marks))\n',
              },
            ],
          },
          {
            title: '2. Lists, Dictionaries & Functions',
            description: 'Organize structured data and build reusable functions.',
            youtubeUrl: '',
            durationLabel: 'Video Coming Soon',
            orderIndex: 1,
            hasCompiler: true,
            starterCodeJson: [
              {
                path: 'main.py',
                content:
                  'def analyze_scores(scores):\n    return {\n        "count": len(scores),\n        "highest": max(scores),\n        "average": round(sum(scores) / len(scores), 2),\n    }\n\nsample = [78, 84, 91, 96, 89]\nprint("Summary:", analyze_scores(sample))\n',
              },
            ],
          },
        ],
      },
      {
        title: 'Module 2: Scientific Python & Data Visualization',
        description: 'NumPy arrays, Pandas tables, and Matplotlib charts inside the browser.',
        orderIndex: 1,
        lessons: [
          {
            title: '3. NumPy Arrays & Plotting with Matplotlib',
            description: 'Compute vectorized math and render publication-ready charts in browser.',
            youtubeUrl: '',
            durationLabel: 'Video Coming Soon',
            orderIndex: 0,
            hasCompiler: true,
            starterCodeJson: [
              {
                path: 'main.py',
                content:
                  'import numpy as np\nimport matplotlib.pyplot as plt\n\nx = np.linspace(0, 2 * np.pi, 100)\ny = np.sin(x)\n\nplt.figure(figsize=(6, 3.5))\nplt.plot(x, y, label="sin(x)", color="#4f46e5", linewidth=2)\nplt.title("Abhiyantra In-Browser Matplotlib Plot")\nplt.xlabel("x (radians)")\nplt.ylabel("Amplitude")\nplt.grid(True, alpha=0.3)\nplt.legend()\nplt.tight_layout()\nplt.show()\n',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'data-science-pandas-foundations',
    title: 'Data Analysis with Python & Pandas',
    subtitle: 'Analyze CSV datasets, clean missing rows, and visualize insights in browser.',
    description:
      'Designed for GATE DA & Tech Career aspirants who want practical Pandas + NumPy fluency with multi-file datasets.',
    track: 'SKILL',
    category: 'Data Science',
    level: 'Intermediate',
    language: 'python',
    modules: [
      {
        title: 'Module 1: Working with Datasets',
        description: 'Multi-file CSV reading, aggregation, and statistical summaries.',
        orderIndex: 0,
        lessons: [
          {
            title: '1. Reading Multi-File CSV Data in Python',
            description: 'Load sample_scores.csv right alongside main.py in your coding workspace.',
            youtubeUrl: '',
            durationLabel: 'Video Coming Soon',
            orderIndex: 0,
            hasCompiler: true,
            starterCodeJson: [
              {
                path: 'main.py',
                content:
                  'import csv\n\nwith open("sample_scores.csv", "r", encoding="utf-8") as f:\n    rows = list(csv.DictReader(f))\n\nprint(f"Loaded {len(rows)} rows from sample_scores.csv:")\nfor row in rows:\n    print(row["Student"], "->", row["Marks"])\n',
              },
              {
                path: 'sample_scores.csv',
                content: 'Student,Subject,Marks\nAarav,Maths,92\nDiya,Physics,89\nRohan,Python,96\n',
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
async function ensureDefaultCoursesSeeded() {
  if (seedCheckDone || !isDbConfigured || !prisma) return;
  try {
    const count = await prisma.course.count();
    if (count > 0) {
      seedCheckDone = true;
      return;
    }
    for (const c of DEFAULT_COURSES_SEED) {
      await prisma.course.create({
        data: {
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
  }
}

async function resolveOptionalUser(req: Request) {
  const token =
    req.cookies?.token ||
    (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
  if (!token) return null;
  const decoded = verifyUserToken(token);
  if (!decoded) return null;
  return resolveLiveAuthUser(decoded);
}

function slugifyCourse(value: string): string {
  const base = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || `course-${Date.now().toString(36)}`;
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

    await ensureDefaultCoursesSeeded();
    const user = await resolveOptionalUser(req);
    const isStaff = isTeacherOrAdminUser(user);
    const track = req.query.track ? String(req.query.track).toUpperCase() : null;
    const includeDrafts = isStaff && req.query.includeDrafts === 'true';

    const where: any = {};
    if (track === 'SKILL' || track === 'SCHOOL_COLLEGE') {
      where.track = track;
    }
    if (!includeDrafts) {
      where.isPublished = true;
    }

    const courses = await prisma.course.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        modules: {
          orderBy: { orderIndex: 'asc' },
          include: {
            lessons: {
              orderBy: { orderIndex: 'asc' },
              select: { id: true },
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
    });

    let completedLessonSet = new Set<string>();
    if (user) {
      const progresses = await prisma.lessonProgress.findMany({
        where: { userId: user.id, completed: true },
        select: { lessonId: true },
      });
      completedLessonSet = new Set(progresses.map((p) => p.lessonId));
    }

    const formatted = courses.map((c: any) => {
      const lessonIds = c.modules.flatMap((m: any) => m.lessons.map((l: any) => l.id));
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
        enrolled: Boolean(c.enrollments && c.enrollments.length > 0),
        lastLessonId: c.enrollments?.[0]?.lastLessonId || null,
        completedLessons: completedCount,
      };
    });

    res.json({ success: true, courses: formatted });
  } catch (err: any) {
    console.error('GET /api/courses error:', err);
    res.status(500).json({ error: err?.message || 'Failed to load courses.' });
  }
});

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
              ...l,
            })),
          })),
        },
        enrollment: null,
        progressByLesson: {},
      });
      return;
    }

    await ensureDefaultCoursesSeeded();
    const user = await resolveOptionalUser(req);
    const isStaff = isTeacherOrAdminUser(user);

    const course = await prisma.course.findUnique({
      where: { slug },
      include: {
        modules: {
          orderBy: { orderIndex: 'asc' },
          include: {
            lessons: {
              orderBy: { orderIndex: 'asc' },
            },
          },
        },
      },
    });

    if (!course || (!course.isPublished && !isStaff)) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }

    let enrollment: any = null;
    const progressByLesson: Record<string, any> = {};

    if (user) {
      enrollment = await prisma.courseEnrollment.findUnique({
        where: { userId_courseId: { userId: user.id, courseId: course.id } },
      });
      const lessonIds = course.modules.flatMap((m) => m.lessons.map((l) => l.id));
      if (lessonIds.length > 0) {
        const progresses = await prisma.lessonProgress.findMany({
          where: { userId: user.id, lessonId: { in: lessonIds } },
        });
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

    res.json({
      success: true,
      course,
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
    const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true } });
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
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

// ─── PUT /api/courses/lessons/:lessonId/progress ─────────────────────────
router.put('/lessons/:lessonId/progress', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma || !req.user) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    const lessonId = String(req.params.lessonId || '');
    const lesson = await prisma.courseLesson.findUnique({
      where: { id: lessonId },
      include: { module: { select: { courseId: true } } },
    });
    if (!lesson) {
      res.status(404).json({ error: 'Lesson not found.' });
      return;
    }

    const { completed, notes, savedCodeJson } = req.body || {};
    const updateData: any = {};
    if (typeof completed === 'boolean') updateData.completed = completed;
    if (typeof notes === 'string') updateData.notes = notes.slice(0, 20_000);
    if (savedCodeJson !== undefined) {
      updateData.savedCodeJson = sanitizeStarterFiles(savedCodeJson);
    }

    const progress = await prisma.lessonProgress.upsert({
      where: { userId_lessonId: { userId: req.user.id, lessonId } },
      update: updateData,
      create: {
        userId: req.user.id,
        lessonId,
        completed: typeof completed === 'boolean' ? completed : false,
        notes: typeof notes === 'string' ? notes.slice(0, 20_000) : null,
        savedCodeJson: savedCodeJson !== undefined ? (sanitizeStarterFiles(savedCodeJson) as any) : null,
      },
    });

    await prisma.courseEnrollment.upsert({
      where: { userId_courseId: { userId: req.user.id, courseId: lesson.module.courseId } },
      update: { lastLessonId: lessonId },
      create: { userId: req.user.id, courseId: lesson.module.courseId, lastLessonId: lessonId },
    });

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
    const { title, subtitle, description, track, category, level, isPublished } = req.body || {};
    if (!title || typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ error: 'Course title is required.' });
      return;
    }

    const baseSlug = slugifyCourse(title);
    const existingSlug = await prisma.course.findUnique({ where: { slug: baseSlug }, select: { id: true } });
    const finalSlug = existingSlug ? `${baseSlug}-${Date.now().toString(36).slice(-4)}` : baseSlug;

    const course = await prisma.course.create({
      data: {
        slug: finalSlug,
        title: title.trim(),
        subtitle: typeof subtitle === 'string' ? subtitle.trim() : null,
        description: typeof description === 'string' ? description.trim() : null,
        track: track === 'SCHOOL_COLLEGE' ? 'SCHOOL_COLLEGE' : 'SKILL',
        category: typeof category === 'string' && category.trim() ? category.trim() : 'Python & Programming',
        level: typeof level === 'string' && level.trim() ? level.trim() : 'Beginner',
        language: 'python',
        isPublished: typeof isPublished === 'boolean' ? isPublished : true,
        isFree: true,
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
    const { title, subtitle, description, track, category, level, isPublished } = req.body || {};
    const updateData: any = {};
    if (typeof title === 'string' && title.trim()) updateData.title = title.trim();
    if (typeof subtitle === 'string') updateData.subtitle = subtitle.trim();
    if (typeof description === 'string') updateData.description = description.trim();
    if (track === 'SKILL' || track === 'SCHOOL_COLLEGE') updateData.track = track;
    if (typeof category === 'string' && category.trim()) updateData.category = category.trim();
    if (typeof level === 'string' && level.trim()) updateData.level = level.trim();
    if (typeof isPublished === 'boolean') updateData.isPublished = isPublished;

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
    const { title, description, orderIndex } = req.body || {};
    if (!title || typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ error: 'Module title is required.' });
      return;
    }
    const modCount = await prisma.courseModule.count({ where: { courseId } });
    const mod = await prisma.courseModule.create({
      data: {
        courseId,
        title: title.trim(),
        description: typeof description === 'string' ? description.trim() : null,
        orderIndex: Number.isFinite(Number(orderIndex)) ? Number(orderIndex) : modCount,
      },
    });
    res.status(201).json({ success: true, module: mod });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create module.' });
  }
});

router.delete('/modules/:moduleId', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.status(503).json({ error: 'Database unavailable.' });
      return;
    }
    await prisma.courseModule.delete({ where: { id: String(req.params.moduleId || '') } });
    res.json({ success: true });
  } catch (err: any) {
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
    const { title, description, youtubeUrl, durationLabel, hasCompiler, starterCodeJson, colabUrl, orderIndex } =
      req.body || {};
    if (!title || typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ error: 'Lesson title is required.' });
      return;
    }
    const lessonCount = await prisma.courseLesson.count({ where: { moduleId } });
    const starterFiles = sanitizeStarterFiles(starterCodeJson);
    const lesson = await prisma.courseLesson.create({
      data: {
        moduleId,
        title: title.trim(),
        description: typeof description === 'string' ? description.trim() : null,
        youtubeUrl: typeof youtubeUrl === 'string' && youtubeUrl.trim() ? youtubeUrl.trim() : null,
        durationLabel: typeof durationLabel === 'string' && durationLabel.trim() ? durationLabel.trim() : null,
        hasCompiler: typeof hasCompiler === 'boolean' ? hasCompiler : true,
        starterCodeJson:
          starterFiles.length > 0
            ? (starterFiles as any)
            : ([{ path: 'main.py', content: '# Write your Python code here\nprint("Hello Abhiyantra!")\n' }] as any),
        colabUrl: typeof colabUrl === 'string' && colabUrl.trim() ? colabUrl.trim() : null,
        orderIndex: Number.isFinite(Number(orderIndex)) ? Number(orderIndex) : lessonCount,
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
    const { title, description, youtubeUrl, durationLabel, hasCompiler, starterCodeJson, colabUrl } = req.body || {};
    const updateData: any = {};
    if (typeof title === 'string' && title.trim()) updateData.title = title.trim();
    if (typeof description === 'string') updateData.description = description.trim();
    if (youtubeUrl !== undefined) {
      updateData.youtubeUrl = typeof youtubeUrl === 'string' && youtubeUrl.trim() ? youtubeUrl.trim() : null;
    }
    if (durationLabel !== undefined) {
      updateData.durationLabel =
        typeof durationLabel === 'string' && durationLabel.trim() ? durationLabel.trim() : null;
    }
    if (typeof hasCompiler === 'boolean') updateData.hasCompiler = hasCompiler;
    if (starterCodeJson !== undefined) updateData.starterCodeJson = sanitizeStarterFiles(starterCodeJson);
    if (colabUrl !== undefined) {
      updateData.colabUrl = typeof colabUrl === 'string' && colabUrl.trim() ? colabUrl.trim() : null;
    }

    const lesson = await prisma.courseLesson.update({ where: { id: lessonId }, data: updateData });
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
    await prisma.courseLesson.delete({ where: { id: String(req.params.lessonId || '') } });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to delete lesson.' });
  }
});

export default router;
