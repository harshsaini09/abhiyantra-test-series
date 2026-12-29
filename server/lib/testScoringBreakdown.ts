export interface FacultyGradingMetadata {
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

export function roundScore(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100) / 100;
}

export function computeReportGradingBreakdown(params: {
  detailedReviewJson?: unknown;
  breakdownJson?: unknown;
  maxMarks: number;
  score: number;
  examCategory?: string | null;
  teacherScore?: number | null;
}): ReportGradingBreakdown {
  const maxMarks = roundScore(Math.max(0, Number(params.maxMarks) || 0));
  const examCat = String(params.examCategory || '').toUpperCase();
  const reviews = Array.isArray(params.detailedReviewJson) ? (params.detailedReviewJson as any[]) : [];

  let objectiveScore = 0;
  let objectiveMaxMarks = 0;
  let objectiveCorrect = 0;
  let objectiveIncorrect = 0;
  let objectiveAttempted = 0;
  let descriptiveCount = 0;
  let descriptiveMaxMarks = 0;

  if (reviews.length > 0) {
    for (const r of reviews) {
      if (!r || typeof r !== 'object') continue;
      const q = (r.question || {}) as Record<string, any>;
      const qMax = examCat === 'JEE_MAINS' ? 4 : Math.max(0, Number(q.marks) || 1);
      const qType = String(q.type || 'MCQ').toUpperCase();

      if (qType === 'DESCRIPTIVE') {
        descriptiveCount += 1;
        descriptiveMaxMarks += qMax;
      } else {
        objectiveMaxMarks += qMax;
        objectiveScore += Number(r.marksAwarded) || 0;
        if (r.isAttempted) {
          objectiveAttempted += 1;
          if (r.isCorrect) objectiveCorrect += 1;
          else objectiveIncorrect += 1;
        }
      }
    }
  } else if (params.breakdownJson && typeof params.breakdownJson === 'object') {
    const bj = params.breakdownJson as Record<string, any>;
    const fg = bj.facultyGrading as FacultyGradingMetadata | undefined;
    if (fg && typeof fg === 'object') {
      objectiveScore = Number(fg.objectiveScore) || 0;
      objectiveMaxMarks = Number(fg.objectiveMaxMarks) || 0;
      descriptiveMaxMarks = Number(fg.descriptiveMaxMarks) || 0;
    } else if (bj.byType && typeof bj.byType === 'object') {
      const byType = bj.byType as Record<string, any>;
      for (const [k, entry] of Object.entries(byType)) {
        if (!entry || typeof entry !== 'object') continue;
        const m = Number(entry.maxMarks) || 0;
        if (k === 'DESCRIPTIVE') {
          descriptiveMaxMarks += m;
          descriptiveCount += Number(entry.total) || 0;
        } else {
          objectiveMaxMarks += m;
          objectiveScore += Number(entry.marksScored) || 0;
          objectiveCorrect += Number(entry.correct) || 0;
          objectiveIncorrect += Number(entry.incorrect) || 0;
          objectiveAttempted += (Number(entry.correct) || 0) + (Number(entry.incorrect) || 0);
        }
      }
    }
  }

  objectiveScore = roundScore(objectiveScore);
  objectiveMaxMarks = roundScore(objectiveMaxMarks);
  descriptiveMaxMarks =
    descriptiveMaxMarks > 0
      ? roundScore(descriptiveMaxMarks)
      : roundScore(Math.max(0, maxMarks - objectiveMaxMarks));

  const objectiveAccuracy =
    objectiveAttempted > 0 ? roundScore((objectiveCorrect / objectiveAttempted) * 100) : 0;

  const hasTeacherScore = params.teacherScore !== null && params.teacherScore !== undefined && Number.isFinite(Number(params.teacherScore));
  const totalScore = hasTeacherScore ? roundScore(Number(params.teacherScore)) : roundScore(Number(params.score) || 0);

  let writtenScore: number | null = null;
  if (hasTeacherScore) {
    const fg =
      params.breakdownJson && typeof params.breakdownJson === 'object'
        ? ((params.breakdownJson as Record<string, any>).facultyGrading as FacultyGradingMetadata | undefined)
        : undefined;
    if (fg && fg.totalScore === totalScore && typeof fg.writtenScore === 'number') {
      writtenScore = roundScore(fg.writtenScore);
    } else if (descriptiveMaxMarks > 0) {
      writtenScore = roundScore(Math.max(0, totalScore - objectiveScore));
    } else {
      writtenScore = 0;
    }
  }

  return {
    objectiveScore,
    objectiveMaxMarks,
    objectiveCorrect,
    objectiveIncorrect,
    objectiveAttempted,
    objectiveAccuracy,
    descriptiveCount,
    descriptiveMaxMarks,
    writtenScore,
    totalScore,
    maxMarks,
    hasObjective: objectiveMaxMarks > 0,
    hasDescriptive: descriptiveMaxMarks > 0,
  };
}

export function computePostFacultyReviewMetrics(params: {
  breakdown: ReportGradingBreakdown;
  writtenScore?: number | null;
  teacherScore?: number | null;
  hasWrittenInput: boolean;
}): {
  writtenScore: number;
  totalScore: number;
  updatedAccuracy: number;
  awardedWrittenXp: number;
  facultyGrading: FacultyGradingMetadata;
} {
  const { breakdown, hasWrittenInput } = params;
  const maxMarks = Math.max(0, breakdown.maxMarks);

  let writtenScore = 0;
  let totalScore = 0;

  if (hasWrittenInput) {
    writtenScore = roundScore(Math.max(0, Number(params.writtenScore) || 0));
    totalScore = roundScore(Math.min(maxMarks > 0 ? maxMarks : Number.MAX_SAFE_INTEGER, breakdown.objectiveScore + writtenScore));
  } else {
    totalScore = roundScore(Math.max(0, Number(params.teacherScore) || 0));
    if (maxMarks > 0 && totalScore > maxMarks) {
      totalScore = maxMarks;
    }
    writtenScore = breakdown.hasDescriptive
      ? roundScore(Math.max(0, totalScore - breakdown.objectiveScore))
      : 0;
  }

  // Marks-weighted accuracy combining auto-graded objective accuracy with faculty-graded descriptive percentage
  let updatedAccuracy = breakdown.objectiveAccuracy;
  if (breakdown.descriptiveMaxMarks > 0) {
    const writtenPct = Math.max(0, Math.min(100, (writtenScore / breakdown.descriptiveMaxMarks) * 100));
    if (breakdown.objectiveMaxMarks > 0 && breakdown.objectiveAttempted > 0) {
      const denom = breakdown.objectiveMaxMarks + breakdown.descriptiveMaxMarks;
      updatedAccuracy =
        denom > 0
          ? (breakdown.objectiveAccuracy * breakdown.objectiveMaxMarks + writtenPct * breakdown.descriptiveMaxMarks) / denom
          : writtenPct;
    } else if (breakdown.objectiveMaxMarks > 0 && breakdown.objectiveAttempted === 0) {
      updatedAccuracy = writtenPct;
    } else {
      updatedAccuracy = maxMarks > 0 ? Math.max(0, Math.min(100, (totalScore / maxMarks) * 100)) : writtenPct;
    }
  } else if (maxMarks > 0) {
    updatedAccuracy = breakdown.objectiveAttempted > 0
      ? breakdown.objectiveAccuracy
      : Math.max(0, Math.min(100, (totalScore / maxMarks) * 100));
  }
  updatedAccuracy = roundScore(Math.max(0, Math.min(100, updatedAccuracy)));

  const writtenEquivalentCorrect =
    breakdown.descriptiveMaxMarks > 0 && breakdown.descriptiveCount > 0
      ? Math.max(0, Math.round((writtenScore / breakdown.descriptiveMaxMarks) * breakdown.descriptiveCount))
      : breakdown.descriptiveMaxMarks > 0 && maxMarks > 0
      ? Math.max(0, Math.round((writtenScore / breakdown.descriptiveMaxMarks) * 5))
      : 0;
  const awardedWrittenXp = writtenEquivalentCorrect * 10;

  return {
    writtenScore,
    totalScore,
    updatedAccuracy,
    awardedWrittenXp,
    facultyGrading: {
      mode: breakdown.hasDescriptive && breakdown.hasObjective ? 'SPLIT_MCQ_PLUS_WRITTEN' : 'TOTAL_OVERRIDE',
      objectiveScore: breakdown.objectiveScore,
      objectiveMaxMarks: breakdown.objectiveMaxMarks,
      writtenScore,
      descriptiveMaxMarks: breakdown.descriptiveMaxMarks,
      totalScore,
      maxMarks,
      awardedWrittenXp,
      reviewedAt: new Date().toISOString(),
    },
  };
}
