import { prisma } from './db.js';
import { computeContentHash } from './contentHash.js';
import {
  canonicalizeSubject,
  canonicalizeTopic,
  inferSubjectFromContext,
  OFFICIAL_GATE_DA_SUBJECTS,
  OFFICIAL_GATE_AE_SUBJECTS,
  OFFICIAL_GATE_CE_SUBJECTS,
} from './syllabusNormalizer.js';

export interface IngestQuestionInput {
  id?: number;
  type?: 'MCQ' | 'MSQ' | 'NAT' | string;
  marks?: 1 | 2 | number;
  difficulty?: 'EASY' | 'MEDIUM' | 'HARD' | string;
  subject?: string;
  topic?: string;
  question?: string;
  questionText?: string;
  text?: string;
  options?: string[];
  answer?: unknown;
  solution?: string;
  explanation?: string;
  imageUrl?: string | null;
  solutionImageUrl?: string | null;
}

export interface IngestTestInput {
  title?: string;
  examCategory?: string;
  gatePaper?: string | null;
  subject?: string;
  topic?: string;
  defaultSubject?: string;
  defaultTopic?: string;
  questions: IngestQuestionInput[];
}

export interface IngestResult {
  totalProcessed: number;
  newInserted: number;
  duplicatesSkipped: number;
  insertedIds: number[];
}

function inferTopicFromQuestion(qText: string, defaultTopic: string = 'General'): string {
  const text = (qText || '').toLowerCase();
  if (
    text.includes('relation') ||
    text.includes('bijective') ||
    text.includes('onto') ||
    text.includes('injective') ||
    text.includes('domain of the function') ||
    text.includes('invertible function')
  ) {
    return 'Relations & Functions';
  }
  if (
    text.includes('sin^{-1}') ||
    text.includes('cos^{-1}') ||
    text.includes('tan^{-1}') ||
    text.includes('cot^{-1}') ||
    text.includes('sec^{-1}') ||
    text.includes('csc^{-1}')
  ) {
    return 'Inverse Trigonometric Functions';
  }
  if (
    text.includes('matrix') ||
    text.includes('matrices') ||
    text.includes('determinant') ||
    text.includes('adjoint') ||
    text.includes('linear equations') ||
    text.includes('symmetric')
  ) {
    return 'Matrices & Determinants';
  }
  if (
    text.includes('derivative') ||
    text.includes('integral') ||
    text.includes('limit') ||
    text.includes('continuity') ||
    text.includes('differentiab')
  ) {
    return 'Calculus';
  }
  if (
    text.includes('vector') ||
    text.includes('plane') ||
    text.includes('line in space') ||
    text.includes('direction cosine')
  ) {
    return 'Vectors & 3D Geometry';
  }
  if (
    text.includes('probability') ||
    text.includes('bayes') ||
    text.includes('random variable') ||
    text.includes('distribution')
  ) {
    return 'Probability';
  }
  if (
    text.includes('search') ||
    text.includes('bfs') ||
    text.includes('dfs') ||
    text.includes('heuristic') ||
    text.includes('a*') ||
    text.includes('uninformed') ||
    text.includes('informed')
  ) {
    return 'Search Algorithms (Informed & Uninformed)';
  }
  if (
    text.includes('propositional') ||
    text.includes('first-order') ||
    text.includes('predicate') ||
    text.includes('logic')
  ) {
    return 'Logic & Reasoning';
  }
  return defaultTopic;
}

function inferGatePaperFromTitle(title?: string): string | null {
  if (!title) return null;
  const lower = title.toLowerCase();
  if (
    lower.includes('aerospace') ||
    lower.includes('aerodynamics') ||
    lower.includes('flight mechanics') ||
    lower.includes('space dynamics') ||
    lower.includes('propulsion') ||
    lower.includes('gate ae') ||
    lower.includes('(ae)') ||
    lower.includes('ae:')
  ) return 'AE';
  if (
    lower.includes('civil engineering') ||
    lower.includes('geotechnical') ||
    lower.includes('structural engineering') ||
    lower.includes('water resources') ||
    lower.includes('transportation engineering') ||
    lower.includes('geomatics') ||
    lower.includes('gate ce') ||
    lower.includes('(ce)') ||
    lower.includes('ce:')
  ) return 'CE';
  if (
    lower.includes('data science') ||
    lower.includes('machine learning') ||
    lower.includes('artificial intelligence') ||
    lower.includes('gate da') ||
    lower.includes('(da)') ||
    lower.includes('da:')
  ) return 'DA';
  return null;
}

function inferGatePaperFromSubject(subjectName?: string): string | null {
  if (!subjectName) return null;
  if (['General Aptitude', 'Engineering Mathematics'].some((c) => subjectName.toLowerCase().includes(c.toLowerCase()))) {
    return null;
  }
  if ((OFFICIAL_GATE_DA_SUBJECTS as readonly string[]).includes(subjectName)) return 'DA';
  if ((OFFICIAL_GATE_AE_SUBJECTS as readonly string[]).includes(subjectName)) return 'AE';
  if ((OFFICIAL_GATE_CE_SUBJECTS as readonly string[]).includes(subjectName)) return 'CE';
  return null;
}

export async function ingestQuestions(data: IngestTestInput): Promise<IngestResult> {
  let newInserted = 0;
  let duplicatesSkipped = 0;
  const insertedIds: number[] = [];

  const testTitle = data.title?.trim() || 'Imported Test';
  const examCat =
    data.examCategory === 'JEE_MAINS'
      ? 'JEE_MAINS'
      : data.examCategory === 'IIT_JAM'
      ? 'IIT_JAM'
      : data.examCategory === 'OTHER'
      ? 'OTHER'
      : 'GATE';
  const defaultSub = canonicalizeSubject(
    data.defaultSubject?.trim() || data.subject?.trim() || inferSubjectFromContext(data.title, examCat),
    examCat,
    data.title
  );
  const defaultTop = canonicalizeTopic(data.defaultTopic?.trim() || data.topic?.trim() || 'General');
  const paperCode = data.gatePaper || (examCat === 'GATE' ? inferGatePaperFromTitle(data.title) : null);

  // In-memory caches to eliminate redundant roundtrips across the network
  const subjectCache = new Map<string, number>();
  const topicCache = new Map<string, number>();

  // Helper to resolve Subject ID quickly
  const CS_ONLY_SUBJECTS = new Set([
    'Operating Systems',
    'Computer Networks',
    'Theory of Computation',
    'Compiler Design',
    'Digital Logic',
  ]);
  async function getSubjectId(name: string): Promise<number> {
    const cacheKey = `${examCat}:::${name}`;
    if (subjectCache.has(cacheKey)) return subjectCache.get(cacheKey)!;
    const isCommon = ['General Aptitude', 'Engineering Mathematics'].some(c => name.toLowerCase().includes(c.toLowerCase()));
    const isCsOnly = CS_ONLY_SUBJECTS.has(name);
    const subGatePaper = isCommon
      ? null
      : isCsOnly
      ? 'CS'
      : paperCode || (examCat === 'GATE' ? inferGatePaperFromSubject(name) : null);
    const subj = await prisma.subject.upsert({
      where: {
        name_examCategory: {
          name,
          examCategory: examCat,
        },
      },
      create: { name, examCategory: examCat, gatePaper: subGatePaper },
      update: {},
      select: { id: true },
    });
    subjectCache.set(cacheKey, subj.id);
    return subj.id;
  }

  // Helper to resolve Topic ID quickly
  async function getTopicId(subjectId: number, name: string): Promise<number> {
    const key = `${subjectId}:::${name}`;
    if (topicCache.has(key)) return topicCache.get(key)!;
    const top = await prisma.topic.upsert({
      where: {
        subjectId_name: {
          subjectId,
          name,
        },
      },
      create: {
        subjectId,
        name,
      },
      update: {},
      select: { id: true },
    });
    topicCache.set(key, top.id);
    return top.id;
  }

  // Step 1: Pre-process questions and compute hashes in memory
  interface PreparedQuestion {
    rawQuestionText: string;
    subjectName: string;
    topicName: string;
    qType: 'MCQ' | 'MSQ' | 'NAT' | 'DESCRIPTIVE';
    qMarks: number;
    difficulty: 'EASY' | 'MEDIUM' | 'HARD';
    solutionText: string;
    contentHash: string;
    optionsJson: string | null;
    answerJson: string;
    imageUrl: string | null;
    solutionImageUrl: string | null;
  }

  const prepared: PreparedQuestion[] = [];
  const hashes: string[] = [];

  for (const q of data.questions) {
    const rawQuestionText = (q.question || q.questionText || q.text || '').trim();
    if (!rawQuestionText) continue;

    const rawTopicName = q.topic?.trim() || inferTopicFromQuestion(rawQuestionText, defaultTop);
    const topicName = canonicalizeTopic(rawTopicName);
    const inferredFromQuestion =
      !q.subject?.trim() && !data.defaultSubject?.trim() && !data.subject?.trim()
        ? inferSubjectFromContext(undefined, examCat, rawQuestionText)
        : null;
    const subjectName = canonicalizeSubject(
      q.subject?.trim() ||
        (inferredFromQuestion && inferredFromQuestion !== 'Technical Subject'
          ? inferredFromQuestion
          : defaultSub),
      examCat,
      `${testTitle} ${topicName}`
    );
    const rawType = (q.type || 'MCQ').toString().trim().toUpperCase();
    const mappedType = rawType === 'SUBJECTIVE' ? 'DESCRIPTIVE' : rawType;
    const qType = (['MCQ', 'MSQ', 'NAT', 'DESCRIPTIVE'].includes(mappedType) ? mappedType : 'MCQ') as 'MCQ' | 'MSQ' | 'NAT' | 'DESCRIPTIVE';
    const parsedMarks = Number(q.marks);
    const qMarks = Number.isInteger(parsedMarks) && parsedMarks > 0 ? parsedMarks : 1;
    const rawDiff = String(q.difficulty || 'MEDIUM').trim().toUpperCase();
    const difficulty = (rawDiff === 'EASY' || rawDiff === 'HARD' ? rawDiff : 'MEDIUM') as 'EASY' | 'MEDIUM' | 'HARD';
    const solutionText = (q.solution || q.explanation || '').trim();
    const contentHash = computeContentHash(rawQuestionText, qType, q.options);

    hashes.push(contentHash);
    prepared.push({
      rawQuestionText,
      subjectName,
      topicName,
      qType,
      qMarks,
      difficulty,
      solutionText,
      contentHash,
      optionsJson: q.options ? JSON.stringify(q.options) : null,
      answerJson: q.answer !== undefined ? JSON.stringify(q.answer) : '0',
      imageUrl: typeof q.imageUrl === 'string' && /^https?:\/\//i.test(q.imageUrl.trim()) ? q.imageUrl.trim().slice(0, 1000) : null,
      solutionImageUrl: typeof q.solutionImageUrl === 'string' && /^https?:\/\//i.test(q.solutionImageUrl.trim()) ? q.solutionImageUrl.trim().slice(0, 1000) : null,
    });
  }

  if (prepared.length === 0) {
    return { totalProcessed: 0, newInserted: 0, duplicatesSkipped: 0, insertedIds: [] };
  }

  // Step 2: Batch fetch all existing questions by hash in a SINGLE database query
  const existingQuestions = await prisma.question.findMany({
    where: { contentHash: { in: hashes } },
    select: { id: true, contentHash: true, isArchived: true },
  });
  const existingMap = new Map(existingQuestions.map((eq) => [eq.contentHash, eq]));

  // Step 3: Insert or update questions using cached subject & topic IDs
  const unarchiveIds: number[] = [];

  for (const p of prepared) {
    const existing = existingMap.get(p.contentHash);

    if (existing) {
      duplicatesSkipped++;
      if (existing.isArchived) {
        unarchiveIds.push(existing.id);
      }
      insertedIds.push(existing.id);
    } else {
      const subjectId = await getSubjectId(p.subjectName);
      const topicId = await getTopicId(subjectId, p.topicName);

      const isCommonSub = ['General Aptitude', 'Engineering Mathematics'].some(c => p.subjectName.toLowerCase().includes(c.toLowerCase()));
      const qGatePaper = isCommonSub ? null : (paperCode || (examCat === 'GATE' ? inferGatePaperFromSubject(p.subjectName) : null));

      try {
        const created = await prisma.question.create({
          data: {
            contentHash: p.contentHash,
            subjectId,
            topicId,
            type: p.qType,
            marks: p.qMarks,
            difficulty: p.difficulty,
            questionText: p.rawQuestionText,
            optionsJson: p.optionsJson,
            answerJson: p.answerJson,
            solution: p.solutionText,
            imageUrl: p.imageUrl,
            solutionImageUrl: p.solutionImageUrl,
            sourceTestTitle: testTitle,
            gatePaper: qGatePaper,
            isArchived: false,
          },
          select: { id: true },
        });
        newInserted++;
        insertedIds.push(created.id);
        existingMap.set(p.contentHash, { id: created.id, contentHash: p.contentHash, isArchived: false });
      } catch (createErr: any) {
        if (createErr?.code === 'P2002') {
          const raced = await prisma.question.findUnique({
            where: { contentHash: p.contentHash },
            select: { id: true, isArchived: true },
          });
          if (raced) {
            duplicatesSkipped++;
            if (raced.isArchived) unarchiveIds.push(raced.id);
            insertedIds.push(raced.id);
            existingMap.set(p.contentHash, { id: raced.id, contentHash: p.contentHash, isArchived: raced.isArchived });
            continue;
          }
        }
        throw createErr;
      }
    }
  }

  // Batch unarchive if any were found
  if (unarchiveIds.length > 0) {
    await prisma.question.updateMany({
      where: { id: { in: unarchiveIds } },
      data: { isArchived: false },
    });
  }

  return {
    totalProcessed: data.questions.length,
    newInserted,
    duplicatesSkipped,
    insertedIds,
  };
}
