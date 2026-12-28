// ============================================================
// Scoring / Grading Utility — Official GATE Marking Scheme
// ============================================================
import type {
  Question, UserResponse, QuestionResult, TestResults, TestData,
  TestMode, TypeBreakdown, QuestionType, NATAnswer
} from '../types';

/** Calculate negative marks for MCQ based on mark value */
function getNegativeMarks(marks: number): number {
  if (marks === 1) return -1 / 3;   // -0.3333
  if (marks === 2) return -2 / 3;   // -0.6667
  return 0;
}

/** Check if an MCQ answer is correct */
function checkMCQ(question: Question, response: UserResponse): { isCorrect: boolean; isAttempted: boolean } {
  const isAttempted = !!response.selectedOptions && response.selectedOptions.length === 1;
  if (!isAttempted) return { isCorrect: false, isAttempted: false };
  const ansIdx = Number(question.answer);
  const isCorrect = Number.isInteger(ansIdx) && response.selectedOptions![0] === ansIdx;
  return { isCorrect, isAttempted: true };
}

/** Check if an MSQ answer is correct — exact match required */
function checkMSQ(question: Question, response: UserResponse): { isCorrect: boolean; isAttempted: boolean } {
  const isAttempted = !!response.selectedOptions && response.selectedOptions.length > 0;
  if (!isAttempted) return { isCorrect: false, isAttempted: false };

  const ansArr = Array.isArray(question.answer)
    ? question.answer.map(Number)
    : typeof question.answer === 'number'
    ? [question.answer]
    : [];
  const correctSet = new Set(ansArr);
  const userSet = new Set(response.selectedOptions!);

  if (correctSet.size === 0 || correctSet.size !== userSet.size) return { isCorrect: false, isAttempted: true };
  for (const val of correctSet) {
    if (!userSet.has(val)) return { isCorrect: false, isAttempted: true };
  }
  return { isCorrect: true, isAttempted: true };
}

/** Check if a NAT answer is correct — exact or within range */
function checkNAT(question: Question, response: UserResponse): { isCorrect: boolean; isAttempted: boolean } {
  const raw = response.natInput ? response.natInput.trim() : '';
  if (!raw) {
    return { isCorrect: false, isAttempted: false };
  }
  const userValue = Number(raw);
  if (!Number.isFinite(userValue)) return { isCorrect: false, isAttempted: true };

  const answer = question.answer;
  if (typeof answer === 'number') {
    const isCorrect = Math.abs(userValue - answer) < 0.01;
    return { isCorrect, isAttempted: true };
  } else if (typeof answer === 'string' && answer.trim() !== '' && Number.isFinite(Number(answer.trim()))) {
    const isCorrect = Math.abs(userValue - Number(answer.trim())) < 0.01;
    return { isCorrect, isAttempted: true };
  } else if (answer && typeof answer === 'object' && 'min' in answer && 'max' in answer) {
    const range = answer as NATAnswer;
    const min = Number(range.min);
    const max = Number(range.max);
    if (!Number.isFinite(min) || !Number.isFinite(max)) return { isCorrect: false, isAttempted: true };
    const isCorrect = userValue >= min && userValue <= max;
    return { isCorrect, isAttempted: true };
  }
  return { isCorrect: false, isAttempted: true };
}

/** Check if a descriptive / long answer response is attempted */
function checkDescriptive(response: UserResponse, examCategory?: string): { isCorrect: boolean; isAttempted: boolean } {
  // School & College subjective questions are written on paper and evaluated from the uploaded answer sheet, never auto-scored.
  if (examCategory === 'OTHER') {
    return { isCorrect: false, isAttempted: false };
  }
  const isAttempted = !!(response.textResponse && response.textResponse.trim().length > 0);
  // In CBT practice/mock mode, an attempted descriptive answer is counted towards score for self-evaluation against model solution
  return { isCorrect: isAttempted, isAttempted };
}

/** Grade a single question */
export function gradeQuestion(
  question: Question,
  response: UserResponse,
  timeSpentSeconds: number = 0,
  examCategory?: string
): QuestionResult {
  let checkResult: { isCorrect: boolean; isAttempted: boolean };

  switch (question.type) {
    case 'MCQ':
      checkResult = checkMCQ(question, response);
      break;
    case 'MSQ':
      checkResult = checkMSQ(question, response);
      break;
    case 'NAT':
      checkResult = checkNAT(question, response);
      break;
    case 'DESCRIPTIVE':
      checkResult = checkDescriptive(response, examCategory);
      break;
    default:
      checkResult = { isCorrect: false, isAttempted: false };
  }

  let marksAwarded = 0;
  if (checkResult.isAttempted) {
    if (checkResult.isCorrect) {
      marksAwarded = examCategory === 'JEE_MAINS' ? 4 : (question.marks || 1);
    } else {
      if (examCategory === 'JEE_MAINS') {
        marksAwarded = -1; // -1 for both MCQ and Numerical in JEE Mains
      } else if (examCategory === 'OTHER') {
        // Dynamic negative marking: uses question.negativeMarks if specified (>0), else 0
        const neg = question.negativeMarks !== undefined ? -Math.abs(question.negativeMarks) : 0;
        marksAwarded = neg;
      } else if (question.type === 'MCQ') {
        marksAwarded = getNegativeMarks(question.marks);
      }
    }
  }

  // Format correct answer string
  let correctAnswer: string;
  if (question.type === 'MCQ') {
    if (question.options && question.options.length > 0 && typeof question.answer === 'number') {
      const idx = question.answer;
      correctAnswer = `${String.fromCharCode(65 + idx)}) ${question.options[idx] ?? ''}`;
    } else {
      correctAnswer = typeof question.answer === 'string' ? question.answer : String(question.answer ?? '');
    }
  } else if (question.type === 'MSQ') {
    const indices = Array.isArray(question.answer) ? (question.answer as number[]) : [];
    correctAnswer = indices
      .map((i) =>
        question.options && question.options.length > 0
          ? `${String.fromCharCode(65 + i)}) ${question.options[i] ?? ''}`
          : String(i)
      )
      .join(', ');
  } else if (question.type === 'NAT') {
    const ans = question.answer as NATAnswer | number;
    if (typeof ans === 'number') {
      correctAnswer = String(ans);
    } else if (ans && typeof ans === 'object') {
      correctAnswer = `${ans.min} to ${ans.max}`;
    } else {
      correctAnswer = String(ans || '');
    }
  } else {
    // DESCRIPTIVE
    correctAnswer = typeof question.answer === 'string' ? question.answer : 'See detailed solution & marking scheme below';
  }

  // Format user answer string
  let userAnswer: string;
  if (question.type === 'DESCRIPTIVE' && examCategory === 'OTHER') {
    userAnswer = 'Written on Answer Sheet';
  } else if (!checkResult.isAttempted) {
    userAnswer = 'Not Attempted';
  } else if (question.type === 'NAT') {
    userAnswer = response.natInput || '';
  } else if (question.type === 'DESCRIPTIVE') {
    userAnswer = response.textResponse || 'Attempted';
  } else {
    const indices = response.selectedOptions || [];
    userAnswer = indices.map(i => question.options ? `${String.fromCharCode(65 + i)}) ${question.options[i]}` : String(i)).join(', ');
  }

  return {
    questionId: question.id,
    question,
    userResponse: response,
    isCorrect: checkResult.isCorrect,
    isAttempted: checkResult.isAttempted,
    marksAwarded,
    correctAnswer,
    userAnswer,
    timeSpentSeconds,
  };
}

/** Grade all questions and produce full results */
export function gradeTest(
  testData: TestData,
  responses: UserResponse[],
  mode: TestMode,
  timeTaken: number,
  timeSpentPerQuestion?: Record<number, number>
): TestResults {
  const responseMap = new Map(responses.map(r => [r.questionId, r]));

  const questionResults: QuestionResult[] = testData.questions.map(q => {
    const response = responseMap.get(q.id) || {
      questionId: q.id,
      status: 'not-visited' as const,
    };
    const spent = timeSpentPerQuestion ? (timeSpentPerQuestion[q.id] || 0) : 0;
    return gradeQuestion(q, response, spent, testData.examCategory);
  });

  const totalScore = questionResults.reduce((sum, r) => sum + r.marksAwarded, 0);
  const maxMarks = testData.questions.reduce(
    (sum, q) => sum + (testData.examCategory === 'JEE_MAINS' ? 4 : (q.marks || 1)),
    0
  );
  const totalCorrect = questionResults.filter(r => r.isCorrect).length;
  const totalIncorrect = questionResults.filter(r => r.isAttempted && !r.isCorrect).length;
  const totalUnattempted = questionResults.filter(r => !r.isAttempted).length;
  const positiveMarks = questionResults.filter(r => r.marksAwarded > 0).reduce((sum, r) => sum + r.marksAwarded, 0);
  const negativeMarks = questionResults.filter(r => r.marksAwarded < 0).reduce((sum, r) => sum + r.marksAwarded, 0);
  const attempted = totalCorrect + totalIncorrect;
  const accuracy = attempted > 0 ? (totalCorrect / attempted) * 100 : 0;
  const percentage = maxMarks > 0 ? (totalScore / maxMarks) * 100 : 0;

  // Breakdown by type
  const byType: Record<QuestionType, TypeBreakdown> = {
    MCQ: createBreakdown(questionResults.filter(r => r.question.type === 'MCQ'), testData.examCategory),
    MSQ: createBreakdown(questionResults.filter(r => r.question.type === 'MSQ'), testData.examCategory),
    NAT: createBreakdown(questionResults.filter(r => r.question.type === 'NAT'), testData.examCategory),
    DESCRIPTIVE: createBreakdown(questionResults.filter(r => r.question.type === 'DESCRIPTIVE'), testData.examCategory),
  };

  // Breakdown by marks (dynamic: auto-detects 1-Mark, 2-Mark, 3-Mark, 5-Mark, etc.)
  const byMarks: Record<string, TypeBreakdown> = {};
  const markValues = Array.from(new Set(questionResults.map(r => r.question.marks || 1))).sort((a, b) => a - b);
  markValues.forEach(m => {
    byMarks[`${m}-Mark`] = createBreakdown(questionResults.filter(r => (r.question.marks || 1) === m), testData.examCategory);
  });

  // Breakdown by subject (if any question has a subject specified)
  const hasSubjects = questionResults.some(r => !!r.question.subject);
  let bySubject: Record<string, TypeBreakdown> | undefined = undefined;
  if (hasSubjects) {
    bySubject = {};
    const subjectMap = new Map<string, QuestionResult[]>();
    questionResults.forEach(r => {
      const subj = r.question.subject || 'General / Other';
      if (!subjectMap.has(subj)) subjectMap.set(subj, []);
      subjectMap.get(subj)!.push(r);
    });
    subjectMap.forEach((qList, subj) => {
      bySubject![subj] = createBreakdown(qList, testData.examCategory);
    });
  }

  return {
    testData,
    examCategory: testData.examCategory,
    mode,
    questionResults,
    totalScore: Math.round(totalScore * 100) / 100,
    maxMarks,
    percentage: Math.round(percentage * 100) / 100,
    accuracy: Math.round(accuracy * 100) / 100,
    totalCorrect,
    totalIncorrect,
    totalUnattempted,
    positiveMarks: Math.round(positiveMarks * 100) / 100,
    negativeMarks: Math.round(negativeMarks * 100) / 100,
    timeTaken,
    byType,
    byMarks,
    bySubject,
  };
}

function createBreakdown(results: QuestionResult[], examCategory?: string): TypeBreakdown {
  return {
    total: results.length,
    correct: results.filter(r => r.isCorrect).length,
    incorrect: results.filter(r => r.isAttempted && !r.isCorrect).length,
    unattempted: results.filter(r => !r.isAttempted).length,
    marksObtained: Math.round(results.reduce((s, r) => s + r.marksAwarded, 0) * 100) / 100,
    maxMarks: results.reduce((s, r) => s + (examCategory === 'JEE_MAINS' ? 4 : (r.question.marks || 1)), 0),
  };
}

/** Get negative marking info string for display */
export function getNegativeMarkingDisplay(
  type: QuestionType,
  marks: number,
  examCategory?: string,
  negativeMarks?: number
): string {
  if (examCategory === 'OTHER') {
    if (negativeMarks !== undefined && negativeMarks > 0) {
      return `−${negativeMarks.toFixed(2).replace(/\.00$/, '')}`;
    }
    return 'No Negative';
  }
  if (examCategory === 'JEE_MAINS') {
    return '−1.00';
  }
  if (type === 'MCQ') {
    const neg = marks === 1 ? '−⅓' : marks === 2 ? '−⅔' : '−⅓';
    return neg;
  }
  return 'No Negative';
}

/** Compute total test duration from question count (GATE formula) */
export function calculateDuration(questionCount: number): number {
  return Math.round(questionCount * (10800 / 65));
}

/** Format seconds as HH:MM:SS */
export function formatTime(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Format seconds as human-readable duration string */
export function formatDurationHuman(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const parts: string[] = [];
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  if (s > 0 || parts.length === 0) parts.push(`${s}s`);
  return parts.join(' ');
}
