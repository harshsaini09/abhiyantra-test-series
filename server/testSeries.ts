import { Router, Request, Response } from 'express';
import { prisma, isDbConfigured } from './db.js';
import { requireAuth, requireTeacherOrAdmin, AuthenticatedRequest, verifyUserToken } from './auth.js';
import { ingestQuestions } from './ingest.js';

const router = Router();

// In-memory TTL cache for official test series listings (invalidated on mutations)
const officialTestsCache = new Map<string, { tests: any[]; ts: number }>();
const OFFICIAL_TESTS_CACHE_TTL_MS = 30 * 1000;
function clearOfficialTestsCache() {
  officialTestsCache.clear();
}

// Helper to auto-infer subject from title if missing
function inferSubjectFromTitle(title?: string, examCategory?: string): string {
  if (!title) return examCategory === 'JEE_MAINS' ? 'Mathematics' : examCategory === 'OTHER' ? 'General Subject' : 'Core Engineering';
  const lower = title.toLowerCase();
  if (lower.includes('mathematics') || lower.includes('maths') || lower.includes('math')) return 'Mathematics';
  if (lower.includes('physics')) return 'Physics';
  if (lower.includes('chemistry')) return 'Chemistry';
  if (lower.includes('biology')) return 'Biology';
  if (lower.includes('science')) return 'Science';
  if (lower.includes('social') || lower.includes('history') || lower.includes('civics') || lower.includes('geography')) return 'Social Science';
  if (lower.includes('english')) return 'English';
  if (lower.includes('artificial intelligence') || lower.includes('ai mock') || lower.includes('search —') || lower.includes('da:')) return 'Artificial Intelligence (AI)';
  if (lower.includes('data structures') || lower.includes('algorithms')) return 'Data Structures & Algorithms';
  if (lower.includes('database') || lower.includes('dbms')) return 'Database Management Systems (DBMS)';
  if (lower.includes('operating system') || lower.includes('os ')) return 'Operating Systems';
  if (lower.includes('computer network') || lower.includes('cn ')) return 'Computer Networks';
  if (lower.includes('theory of computation') || lower.includes('toc')) return 'Theory of Computation';
  if (lower.includes('compiler')) return 'Compiler Design';
  if (lower.includes('digital logic')) return 'Digital Logic';
  if (lower.includes('general aptitude') || lower.includes('aptitude')) return 'General Aptitude';
  if (lower.includes('machine learning') || lower.includes('ml ')) return 'Machine Learning';
  return examCategory === 'JEE_MAINS' ? 'Mathematics' : examCategory === 'OTHER' ? 'General Subject' : 'Technical Subject';
}

// Helper to auto-infer GATE paper from title
function inferGatePaperFromTitle(title?: string): string | null {
  if (!title) return null;
  const lower = title.toLowerCase();
  if (
    lower.includes('aerospace') ||
    lower.includes('aerodynamics') ||
    lower.includes('flight mechanics') ||
    lower.includes('space dynamics') ||
    lower.includes('propulsion') ||
    lower.includes('aircraft structures') ||
    lower.includes('gate ae') ||
    lower.includes('(ae)') ||
    lower.includes('ae:')
  ) return 'AE';
  if (
    lower.includes('data science') ||
    lower.includes('machine learning') ||
    lower.includes('artificial intelligence') ||
    lower.includes('deep learning') ||
    lower.includes('gate da') ||
    lower.includes('(da)') ||
    lower.includes('da:') ||
    lower.includes('linear regression') ||
    lower.includes('support vector machine') ||
    lower.includes('dbms') ||
    lower.includes('database management')
  ) return 'DA';
  return null;
}

// Helper to sanitize test data payload
function sanitizeTestData(input: any, defaultTitle = 'GATE Test Paper') {
  let questions: any[] = [];
  let title = defaultTitle;
  let description = 'Official GATE Mock Test Series Paper';
  let duration = 180;

  if (Array.isArray(input)) {
    questions = input;
  } else if (input && Array.isArray(input.questions)) {
    questions = input.questions;
    title = input.title || title;
    description = input.description || description;
    duration = input.duration || duration;
  } else if (input && Array.isArray(input.test?.questions)) {
    questions = input.test.questions;
    title = input.test.title || title;
    description = input.test.description || description;
    duration = input.test.duration || duration;
  } else if (input && Array.isArray(input.data?.questions)) {
    questions = input.data.questions;
    title = input.data.title || title;
    description = input.data.description || description;
    duration = input.data.duration || duration;
  }

  // Normalize questions so solution / explanation / questionText are always populated
  const normalizedQuestions = questions.map((q: any, idx: number) => {
    const sol = (q.solution || q.explanation || q.detailedSolution || q.solutionText || q.rationale || '').toString().trim();
    const qText = (q.question || q.questionText || q.text || q.statement || '').toString().trim();
    return {
      ...q,
      id: q.id !== undefined ? q.id : idx + 1,
      question: qText,
      questionText: qText,
      solution: sol,
      explanation: sol,
    };
  });

  // Calculate total marks
  const totalMarks = normalizedQuestions.reduce((sum: number, q: any) => sum + (Number(q.marks) || 1), 0);
  const totalQuestions = normalizedQuestions.length;

  return {
    title,
    description,
    duration,
    totalQuestions,
    totalMarks,
    questions: normalizedQuestions,
  };
}

// ─── 1. Get Official Teacher-Made Test Series (Public / Student View) ───
router.get('/official', async (req: Request, res: Response): Promise<void> => {
  try {
    if (!isDbConfigured || !prisma) {
      res.json({ tests: [] });
      return;
    }

    const token = req.cookies?.token || (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
    const user = token ? verifyUserToken(token) : null;

    const { examCategory, gatePaper } = req.query;
    const whereClause: any = { isOfficial: true };

    const isTeacherOrAdmin = user && (user.role === 'ADMIN' || user.role === 'TEACHER' || ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user.email.toLowerCase()));

    // Strict Track & Branch Isolation for Student Accounts:
    // Enrolled students can ONLY view their enrolled track and open OTHER category.
    // For GATE students with a gateSubject (e.g. DA or AE), they only see their branch's tests and common tests.
    if (user && user.role === 'STUDENT' && !isTeacherOrAdmin) {
      if (examCategory === 'OTHER') {
        whereClause.examCategory = 'OTHER';
      } else if (user.targetExam === 'GATE') {
        if (examCategory === 'GATE' || !examCategory || examCategory === 'ALL') {
          whereClause.examCategory = 'GATE';
          if (user.gateSubject) {
            whereClause.OR = [
              { gatePaper: user.gateSubject },
              { gatePaper: null },
              { gatePaper: 'ALL' },
            ];
          }
        } else {
          whereClause.examCategory = user.targetExam;
        }
      } else if (user.targetExam === 'JEE_MAINS') {
        whereClause.examCategory = 'JEE_MAINS';
      } else if (user.targetExam) {
        whereClause.examCategory = user.targetExam;
      } else {
        whereClause.examCategory = { in: ['OTHER'] };
      }
    } else {
      // Faculty, Admin, or Guest view
      if (examCategory && examCategory !== 'ALL') {
        whereClause.examCategory = examCategory;
      }
      if (gatePaper && gatePaper !== 'ALL') {
        whereClause.gatePaper = gatePaper;
      }
    }

    const cacheKey = JSON.stringify({
      role: isTeacherOrAdmin ? 'STAFF' : user?.role || 'GUEST',
      targetExam: user?.targetExam || null,
      gateSubject: user?.gateSubject || null,
      examCategory: examCategory || 'ALL',
      gatePaper: gatePaper || 'ALL',
    });
    const cachedEntry = officialTestsCache.get(cacheKey);
    if (cachedEntry && Date.now() - cachedEntry.ts < OFFICIAL_TESTS_CACHE_TTL_MS) {
      res.json({ tests: cachedEntry.tests });
      return;
    }

    const tests = await prisma.publishedTest.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        title: true,
        description: true,
        category: true,
        examCategory: true,
        gatePaper: true,
        subject: true,
        totalQuestions: true,
        totalMarks: true,
        durationMinutes: true,
        creatorRole: true,
        isOfficial: true,
        isFree: true,
        createdAt: true,
        creator: {
          select: {
            name: true,
            email: true,
            avatarUrl: true,
          },
        },
      },
    });

    const sanitizedTests = tests.map((t) => ({
      ...t,
      subject: t.subject || inferSubjectFromTitle(t.title, t.examCategory),
    }));

    officialTestsCache.set(cacheKey, { tests: sanitizedTests, ts: Date.now() });
    res.json({ tests: sanitizedTests });
  } catch (err: any) {
    console.error('Error fetching official test series:', err);
    res.status(500).json({ error: 'Failed to fetch official test series.' });
  }
});

// ─── 2. Get Single Official Test Details (With full questions for CBT) ───
router.get('/official/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    if (!isDbConfigured || !prisma) {
      res.status(404).json({ error: 'Database not connected.' });
      return;
    }

    const test = await prisma.publishedTest.findFirst({
      where: { id, isOfficial: true },
      include: {
        creator: {
          select: { name: true, email: true },
        },
      },
    });

    if (!test) {
      res.status(404).json({ error: 'Test paper not found.' });
      return;
    }

    // Enforce track isolation for student accounts
    const token = req.cookies?.token || (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
    const user = token ? verifyUserToken(token) : null;
    if (user && user.role === 'STUDENT' && !isTeacherOrAdmin) {
      // 'OTHER' category exams can be accessed by all students, or if tracks match
      if (test.examCategory !== 'OTHER' && user.targetExam !== 'OTHER' && test.examCategory !== user.targetExam) {
        res.status(403).json({
          error: `Access restricted. Your account is enrolled in the ${user.targetExam === 'JEE_MAINS' ? 'JEE Mains' : 'GATE'} track. You cannot access ${test.examCategory === 'JEE_MAINS' ? 'JEE Mains' : 'GATE'} test papers.`,
        });
        return;
      }
      // Branch-level isolation for GATE students
      if (user.targetExam === 'GATE' && test.examCategory === 'GATE' && user.gateSubject) {
        if (test.gatePaper && test.gatePaper !== 'ALL' && test.gatePaper !== user.gateSubject) {
          res.status(403).json({
            error: `Access restricted. This paper is specifically curated for GATE ${test.gatePaper}. Your enrolled track is GATE ${user.gateSubject}.`,
          });
          return;
        }
      }
    }

    // Access check: Free for all if test.isFree OR test.examCategory === 'OTHER', otherwise requires subscribed student or teacher/admin
    const isOtherExam = test.examCategory === 'OTHER';
    const isTeacherOrAdmin = user && (user.role === 'ADMIN' || user.role === 'TEACHER' || ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user.email.toLowerCase()));
    if (!test.isFree && !isOtherExam && !isTeacherOrAdmin && (!user || !user.isSubscribed)) {
      res.status(403).json({
        error: 'This test series paper is locked for Pro / Test Series Pass subscribers. Please unlock with a pass to start.',
        requiresSubscription: true,
      });
      return;
    }

    const rawQuestions = JSON.parse(test.questionsJson);
    const parsedQuestions = Array.isArray(rawQuestions)
      ? rawQuestions.map((q: any, idx: number) => {
          const sol = (q.solution || q.explanation || q.detailedSolution || q.solutionText || q.rationale || '').toString().trim();
          const qText = (q.question || q.questionText || q.text || q.statement || '').toString().trim();
          return {
            ...q,
            id: q.id !== undefined ? q.id : idx + 1,
            question: qText || q.question,
            solution: sol || q.solution || '',
            explanation: sol || q.explanation || '',
          };
        })
      : rawQuestions;
    res.json({
      test: {
        id: test.id,
        title: test.title,
        description: test.description,
        duration: test.durationMinutes,
        totalQuestions: test.totalQuestions,
        totalMarks: test.totalMarks,
        category: test.category,
        examCategory: test.examCategory,
        gatePaper: test.gatePaper,
        subject: test.subject || inferSubjectFromTitle(test.title, test.examCategory),
        isFree: test.isFree,
        questions: parsedQuestions,
        creator: test.creator,
      },
    });
  } catch (err: any) {
    console.error('Error fetching official test item:', err);
    res.status(500).json({ error: 'Failed to load test paper.' });
  }
});

// ─── 3. Upload & Publish Official Test Series (Teachers & Admins Only) ───
router.post('/upload', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user;
    if (!user || !user.id) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    const { title, description, category = 'FULL_MOCK', examCategory = 'GATE', gatePaper, subject, isFree, testData } = req.body;
    const rawData = testData || req.body;
    const sanitized = sanitizeTestData(rawData, title || 'Official GATE Test Series');

    if (!sanitized.questions || sanitized.questions.length === 0) {
      res.status(400).json({ error: 'Test file must contain at least 1 valid question in a "questions" array.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const effectiveExamCategory = (examCategory === 'JEE_MAINS' || examCategory === 'OTHER') ? examCategory : 'GATE';
    const effectiveGatePaper = effectiveExamCategory === 'GATE'
      ? (gatePaper && gatePaper !== 'ALL' ? gatePaper.toUpperCase() : inferGatePaperFromTitle(title || sanitized.title) || null)
      : null;

    const created = await prisma.publishedTest.create({
      data: {
        title: title || sanitized.title,
        description: description || sanitized.description,
        category: category || (sanitized.totalQuestions >= 50 ? 'FULL_MOCK' : 'SUBJECT_PACK'),
        examCategory: effectiveExamCategory,
        gatePaper: effectiveGatePaper,
        subject: subject || sanitized.questions[0]?.subject || inferSubjectFromTitle(title || sanitized.title, examCategory),
        totalQuestions: sanitized.totalQuestions,
        totalMarks: sanitized.totalMarks,
        durationMinutes: sanitized.duration || (sanitized.totalQuestions >= 50 ? 180 : Math.ceil(sanitized.totalQuestions * 2.5)),
        questionsJson: JSON.stringify(sanitized.questions),
        creatorId: user.id,
        creatorRole: user.role || 'TEACHER',
        isOfficial: true,
        isFree: examCategory === 'OTHER' ? true : Boolean(isFree),
      },
    });
    clearOfficialTestsCache();

    // Automatically synchronize questions into the Question Bank (QB)
    let qbResult = null;
    try {
      qbResult = await ingestQuestions({
        title: title || sanitized.title,
        examCategory: effectiveExamCategory,
        gatePaper: effectiveGatePaper,
        subject: subject || (sanitized.questions[0]?.subject || undefined),
        defaultSubject: subject || (sanitized.questions[0]?.subject || undefined),
        questions: sanitized.questions,
      });
    } catch (ingestErr) {
      console.warn('Non-critical: failed to sync questions to Question Bank during test series upload:', ingestErr);
    }

    const qbSummary = qbResult && qbResult.newInserted > 0
      ? ` and ${qbResult.newInserted} new questions synced to Question Bank.`
      : ' and synced with Question Bank.';

    res.status(201).json({
      success: true,
      message: `Official Test Series published${qbSummary}`,
      test: {
        id: created.id,
        title: created.title,
        totalQuestions: created.totalQuestions,
        totalMarks: created.totalMarks,
        category: created.category,
      },
      qbResult,
    });
  } catch (err: any) {
    console.error('Error uploading official test series:', err);
    res.status(500).json({ error: err?.message || 'Failed to publish official test series.' });
  }
});

// ─── 4. Get Student's "My Personal Test Series" (Authenticated Student / Creator) ───
router.get('/my-personal', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user;
    if (!user || !user.id) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.json({ tests: [] });
      return;
    }

    const { examCategory } = req.query;
    const whereClause: any = {
      creatorId: user.id,
      isOfficial: false,
    };
    if (examCategory && examCategory !== 'ALL') {
      whereClause.examCategory = examCategory;
    }

    const tests = await prisma.publishedTest.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        title: true,
        description: true,
        category: true,
        examCategory: true,
        subject: true,
        totalQuestions: true,
        totalMarks: true,
        durationMinutes: true,
        createdAt: true,
      },
    });

    const sanitizedTests = tests.map((t) => ({
      ...t,
      subject: t.subject || inferSubjectFromTitle(t.title, t.examCategory),
    }));

    res.json({ tests: sanitizedTests });
  } catch (err: any) {
    console.error('Error fetching personal test series:', err);
    res.status(500).json({ error: 'Failed to fetch personal test series.' });
  }
});

// ─── 5. Get Single Personal Test Details for CBT Exam ───
router.get('/my-personal/:id', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user;
    const { id } = req.params;

    if (!user || !user.id) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.status(404).json({ error: 'Database not connected.' });
      return;
    }

    const test = await prisma.publishedTest.findFirst({
      where: {
        id,
        creatorId: user.id,
      },
    });

    if (!test) {
      res.status(404).json({ error: 'Personal test paper not found.' });
      return;
    }

    const rawQuestions = JSON.parse(test.questionsJson);
    const parsedQuestions = Array.isArray(rawQuestions)
      ? rawQuestions.map((q: any, idx: number) => {
          const sol = (q.solution || q.explanation || q.detailedSolution || q.solutionText || q.rationale || '').toString().trim();
          const qText = (q.question || q.questionText || q.text || q.statement || '').toString().trim();
          return {
            ...q,
            id: q.id !== undefined ? q.id : idx + 1,
            question: qText || q.question,
            solution: sol || q.solution || '',
            explanation: sol || q.explanation || '',
          };
        })
      : rawQuestions;
    res.json({
      test: {
        id: test.id,
        title: test.title,
        description: test.description,
        duration: test.durationMinutes,
        totalQuestions: test.totalQuestions,
        totalMarks: test.totalMarks,
        category: test.category,
        examCategory: test.examCategory,
        gatePaper: test.gatePaper,
        subject: test.subject || inferSubjectFromTitle(test.title, test.examCategory),
        questions: parsedQuestions,
      },
    });
  } catch (err: any) {
    console.error('Error loading personal test:', err);
    res.status(500).json({ error: 'Failed to load personal test paper.' });
  }
});

// ─── 6. Save Test to "My Personal Test Series" (Pro Pass ₹59 or Teacher/Admin) ───
router.post('/save-personal', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user;
    if (!user || !user.id) {
      res.status(401).json({ error: 'Please sign in to save tests to your personal series.' });
      return;
    }

    // Must have ₹59 Pro Pass or be Teacher/Admin
    const isTeacherOrAdmin = user.role === 'ADMIN' || user.role === 'TEACHER' || ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user.email.toLowerCase());
    const isProPassHolder = user.isSubscribed && user.subscriptionTier !== 'gate-booster-pass';

    if (!isTeacherOrAdmin && !isProPassHolder) {
      res.status(403).json({
        error: 'Creating personal test series requires the ₹59 Complete Pro Pass. Please upgrade your pass to unlock this feature.',
      });
      return;
    }

    const { title, description, category = 'PERSONAL', examCategory = 'GATE', subject, testData } = req.body;
    const rawData = testData || req.body;
    const sanitized = sanitizeTestData(rawData, title || 'My Custom Test Paper');

    if (!sanitized.questions || sanitized.questions.length === 0) {
      res.status(400).json({ error: 'Cannot save empty test. Please select at least 1 question.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const created = await prisma.publishedTest.create({
      data: {
        title: title || sanitized.title,
        description: description || sanitized.description,
        category,
        examCategory: (examCategory === 'JEE_MAINS' || examCategory === 'OTHER') ? examCategory : 'GATE',
        subject: subject || (sanitized.questions[0]?.subject || 'Custom Mix'),
        totalQuestions: sanitized.totalQuestions,
        totalMarks: sanitized.totalMarks,
        durationMinutes: sanitized.duration || Math.ceil(sanitized.totalQuestions * 2.5),
        questionsJson: JSON.stringify(sanitized.questions),
        creatorId: user.id,
        creatorRole: user.role || 'STUDENT',
        isOfficial: false,
      },
    });

    res.status(201).json({
      success: true,
      message: 'Test saved to "My Personal Test Series".',
      test: {
        id: created.id,
        title: created.title,
        totalQuestions: created.totalQuestions,
        totalMarks: created.totalMarks,
      },
    });
  } catch (err: any) {
    console.error('Error saving personal test:', err);
    res.status(500).json({ error: err?.message || 'Failed to save personal test.' });
  }
});

// ─── 7. Delete Test Paper (Creator or Admin) ───
router.delete('/:id', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user;
    const { id } = req.params;

    if (!user || !user.id) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const isMasterAdmin = user.role === 'ADMIN' || ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user.email.toLowerCase());

    const test = await prisma.publishedTest.findUnique({
      where: { id },
    });

    if (!test) {
      res.status(404).json({ error: 'Test not found.' });
      return;
    }

    // Only creator or master admin can delete
    if (test.creatorId !== user.id && !isMasterAdmin) {
      res.status(403).json({ error: 'Access denied. You can only delete your own tests.' });
      return;
    }

    await prisma.publishedTest.delete({
      where: { id },
    });
    clearOfficialTestsCache();

    res.json({ success: true, message: 'Test deleted successfully.' });
  } catch (err: any) {
    console.error('Error deleting test:', err);
    res.status(500).json({ error: 'Failed to delete test.' });
  }
});

// ─── 8. Update Test Details and Specifications (Teachers & Admins) ───
router.put('/:id', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user;
    const { id } = req.params;
    const {
      title,
      description,
      category,
      examCategory,
      gatePaper,
      subject,
      duration,
      durationMinutes,
      totalMarks,
      isFree,
      questions,
    } = req.body;

    if (!user || !user.id) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const test = await prisma.publishedTest.findUnique({ where: { id } });
    if (!test) {
      res.status(404).json({ error: 'Test not found.' });
      return;
    }

    const isMasterAdmin = user.role === 'ADMIN' || ['harshsaini0912@gmail.com', 'harshsaini0912@gmail'].includes(user.email.toLowerCase());
    if (test.creatorId !== user.id && !isMasterAdmin && user.role !== 'TEACHER') {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const updateData: any = {};
    if (title !== undefined) updateData.title = String(title).trim();
    if (description !== undefined) updateData.description = String(description).trim();
    if (category !== undefined) updateData.category = category;
    if (examCategory !== undefined) {
      updateData.examCategory = (examCategory === 'JEE_MAINS' || examCategory === 'OTHER') ? examCategory : 'GATE';
    }
    if (gatePaper !== undefined) {
      updateData.gatePaper = gatePaper && gatePaper !== 'ALL' ? gatePaper.toUpperCase() : null;
    }
    if (subject !== undefined) updateData.subject = String(subject).trim() || null;

    const targetDuration = Number(duration ?? durationMinutes);
    if (!isNaN(targetDuration) && targetDuration > 0) {
      updateData.durationMinutes = Math.round(targetDuration);
    }

    if (totalMarks !== undefined && !isNaN(Number(totalMarks)) && Number(totalMarks) > 0) {
      updateData.totalMarks = Number(totalMarks);
    }

    if (updateData.examCategory === 'OTHER' || test.examCategory === 'OTHER') {
      updateData.isFree = true;
    } else if (isFree !== undefined) {
      updateData.isFree = Boolean(isFree);
    }

    if (Array.isArray(questions)) {
      updateData.questionsJson = JSON.stringify(questions);
      updateData.totalQuestions = questions.length;
      if (totalMarks === undefined) {
        updateData.totalMarks = questions.reduce((sum: number, q: any) => sum + (Number(q.marks) || 1), 0);
      }
    }

    const updated = await prisma.publishedTest.update({
      where: { id },
      data: updateData,
    });
    clearOfficialTestsCache();

    res.json({ success: true, message: 'Test series updated successfully.', test: updated });
  } catch (err: any) {
    console.error('Error updating test:', err);
    res.status(500).json({ error: err.message || 'Failed to update test series.' });
  }
});

// ─── 9. Toggle Free / Pro Pass Access for a Test Series (Admin & Teachers) ───
router.patch('/:id/access', requireTeacherOrAdmin, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user;
    const { id } = req.params;
    const { isFree } = req.body;

    if (!user || !user.id) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    if (!isDbConfigured || !prisma) {
      res.status(500).json({ error: 'Database not connected.' });
      return;
    }

    const test = await prisma.publishedTest.findUnique({ where: { id } });
    if (!test) {
      res.status(404).json({ error: 'Test not found.' });
      return;
    }

    const newIsFree = test.examCategory === 'OTHER' ? true : Boolean(isFree);
    const updated = await prisma.publishedTest.update({
      where: { id },
      data: { isFree: newIsFree },
    });
    clearOfficialTestsCache();

    res.json({
      success: true,
      message: updated.isFree
        ? 'Test series is now FREE for all students.'
        : 'Test series is now LOCKED for Pro / Paid subscribers.',
      test: {
        id: updated.id,
        title: updated.title,
        isFree: updated.isFree,
      },
    });
  } catch (err: any) {
    console.error('Error updating test access level:', err);
    res.status(500).json({ error: err.message || 'Failed to update test access level.' });
  }
});

export default router;
