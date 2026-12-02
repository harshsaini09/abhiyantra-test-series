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

function inferSubjectFromTitle(title?: string, examCategory?: string): string {
  if (!title) return examCategory === 'JEE_MAINS' ? 'Mathematics' : 'Core Engineering';
  const lower = title.toLowerCase();
  if (lower.includes('mathematics') || lower.includes('maths') || lower.includes('math')) return 'Mathematics';
  if (lower.includes('physics')) return 'Physics';
  if (lower.includes('chemistry')) return 'Chemistry';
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
  return examCategory === 'JEE_MAINS' ? 'Mathematics' : 'Technical Subject';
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
  const examCat = data.examCategory === 'JEE_MAINS' ? 'JEE_MAINS' : data.examCategory === 'OTHER' ? 'OTHER' : 'GATE';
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
    if (subjectCache.has(name)) return subjectCache.get(name)!;
    const isCommon = ['General Aptitude', 'Engineering Mathematics'].some(c => name.toLowerCase().includes(c.toLowerCase()));
    const isCsOnly = CS_ONLY_SUBJECTS.has(name);
    const subGatePaper = isCommon
      ? null
      : isCsOnly
      ? 'CS'
      : paperCode || (examCat === 'GATE' ? inferGatePaperFromSubject(name) : null);
    const subj = await prisma.subject.upsert({
      where: { name },
      create: { name, examCategory: examCat, gatePaper: subGatePaper },
      update: { examCategory: examCat, ...(subGatePaper ? { gatePaper: subGatePaper } : {}) },
      select: { id: true },
    });
    subjectCache.set(name, subj.id);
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
    qType: 'MCQ' | 'MSQ' | 'NAT';
    qMarks: 1 | 2;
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
    const qType = (['MCQ', 'MSQ', 'NAT'].includes(rawType) ? rawType : 'MCQ') as 'MCQ' | 'MSQ' | 'NAT';
    const qMarks = (q.marks === 2 ? 2 : 1) as 1 | 2;
    const solutionText = (q.solution || q.explanation || '').trim();
    const contentHash = computeContentHash(rawQuestionText, qType, q.options);

    hashes.push(contentHash);
    prepared.push({
      rawQuestionText,
      subjectName,
      topicName,
      qType,
      qMarks,
      solutionText,
      contentHash,
      optionsJson: q.options ? JSON.stringify(q.options) : null,
      answerJson: q.answer !== undefined ? JSON.stringify(q.answer) : '0',
      imageUrl: q.imageUrl || null,
      solutionImageUrl: q.solutionImageUrl || null,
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

      const created = await prisma.question.create({
        data: {
          contentHash: p.contentHash,
          subjectId,
          topicId,
          type: p.qType,
          marks: p.qMarks,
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
      // Mark as existing in current batch to prevent intra-batch duplicates
      existingMap.set(p.contentHash, { id: created.id, contentHash: p.contentHash, isArchived: false });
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
