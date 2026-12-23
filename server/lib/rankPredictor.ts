import { prisma, isDbConfigured } from '../db.js';
import { normalizeExamCategory } from './reportMetrics.js';

export type SupportedRankExam = 'GATE' | 'IIT_JAM' | 'JEE_MAINS';

export interface RankPredictionInput {
  publishedTestId?: string | null;
  category?: string | null;
  examCategory?: string | null;
  gatePaper?: string | null;
  totalQuestions: number;
  maxMarks: number;
  score: number;
  accuracy: number;
  correctCount: number;
  incorrectCount: number;
  unattemptedCount: number;
  positiveMarks: number;
  negativeMarks: number;
}

export interface RankPrediction {
  examCategory: SupportedRankExam;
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

export const MIN_COHORT_FOR_LIVE = 30;

// Piecewise [scorePercent, percentile] calibration curves per competitive exam
const PERCENTILE_CURVES: Record<SupportedRankExam, Array<[number, number]>> = {
  GATE: [
    [-25, 0.5],
    [0, 8],
    [15, 38],
    [28, 72],
    [35, 83],
    [45, 92],
    [55, 96.2],
    [65, 98.4],
    [75, 99.45],
    [85, 99.88],
    [95, 99.98],
    [100, 99.995],
  ],
  IIT_JAM: [
    [-25, 0.5],
    [0, 7],
    [12, 35],
    [25, 70],
    [35, 84],
    [45, 92.5],
    [55, 97.0],
    [65, 99.0],
    [75, 99.7],
    [85, 99.93],
    [95, 99.99],
    [100, 99.998],
  ],
  JEE_MAINS: [
    [-25, 0.2],
    [0, 4],
    [10, 28],
    [20, 62],
    [30, 87],
    [40, 93.2],
    [50, 96.8],
    [60, 98.5],
    [65, 99.05],
    [75, 99.6],
    [85, 99.88],
    [95, 99.98],
    [100, 99.999],
  ],
};

function resolveExamMeta(
  examCategory: string | null | undefined,
  gatePaper?: string | null
): { exam: SupportedRankExam; label: string; referencePool: number } | null {
  const norm = normalizeExamCategory(examCategory);
  if (norm === 'GATE') {
    const paper = (gatePaper || '').toUpperCase();
    if (paper === 'DA') return { exam: 'GATE', label: 'GATE DA', referencePool: 60_000 };
    if (paper === 'AE') return { exam: 'GATE', label: 'GATE AE', referencePool: 12_000 };
    if (paper === 'CE') return { exam: 'GATE', label: 'GATE CE', referencePool: 110_000 };
    return { exam: 'GATE', label: paper && paper !== 'ALL' && paper !== 'ENG_MATH' ? `GATE ${paper}` : 'GATE', referencePool: 100_000 };
  }
  if (norm === 'IIT_JAM') {
    return { exam: 'IIT_JAM', label: 'IIT JAM', referencePool: 20_000 };
  }
  if (norm === 'JEE_MAINS') {
    return { exam: 'JEE_MAINS', label: 'JEE Mains', referencePool: 1_300_000 };
  }
  return null;
}

export function isEligibleFullMock(input: Pick<RankPredictionInput, 'examCategory' | 'category' | 'totalQuestions' | 'maxMarks'>): boolean {
  const norm = normalizeExamCategory(input.examCategory);
  if (norm !== 'GATE' && norm !== 'IIT_JAM' && norm !== 'JEE_MAINS') return false;
  if (input.category === 'FULL_MOCK') return true;
  return input.totalQuestions >= 60 && input.maxMarks >= 100;
}

function interpolatePercentile(exam: SupportedRankExam, scorePercent: number): number {
  const knots = PERCENTILE_CURVES[exam];
  if (scorePercent <= knots[0][0]) return knots[0][1];
  if (scorePercent >= knots[knots.length - 1][0]) return knots[knots.length - 1][1];
  for (let i = 0; i < knots.length - 1; i++) {
    const [x0, y0] = knots[i];
    const [x1, y1] = knots[i + 1];
    if (scorePercent >= x0 && scorePercent <= x1) {
      const t = (scorePercent - x0) / Math.max(x1 - x0, 1e-6);
      return Number((y0 + t * (y1 - y0)).toFixed(2));
    }
  }
  return 50;
}

export async function computeRankPrediction(input: RankPredictionInput): Promise<RankPrediction | null> {
  if (!isEligibleFullMock(input)) return null;
  const meta = resolveExamMeta(input.examCategory, input.gatePaper);
  if (!meta) return null;

  const maxMarks = Math.max(1, Number(input.maxMarks) || 100);
  const score = Number(input.score) || 0;
  const scorePercent = (score / maxMarks) * 100;

  let cohortSampleSize = 0;
  let livePercentile: number | null = null;

  if (input.publishedTestId && isDbConfigured && prisma) {
    try {
      const attempts = await prisma.reportCard.findMany({
        where: {
          publishedTestId: String(input.publishedTestId),
          mode: 'EXAM',
        },
        orderBy: { submittedAt: 'asc' },
        select: { userId: true, score: true },
      });

      // Keep each student's first official attempt so re-attempts don't skew cohort stats
      const firstScoreByUser = new Map<string, number>();
      for (const a of attempts) {
        if (!firstScoreByUser.has(a.userId)) {
          firstScoreByUser.set(a.userId, a.score);
        }
      }

      const peerScores = Array.from(firstScoreByUser.values());
      cohortSampleSize = peerScores.length;

      if (cohortSampleSize >= MIN_COHORT_FOR_LIVE) {
        let below = 0;
        let equal = 0;
        for (const ps of peerScores) {
          if (ps < score - 1e-6) below++;
          else if (Math.abs(ps - score) <= 1e-6) equal++;
        }
        const rawPct = ((below + 0.5 * equal) / cohortSampleSize) * 100;
        livePercentile = Number(Math.max(0.1, Math.min(99.99, rawPct)).toFixed(2));
      }
    } catch {
      // Non-fatal: fall back to calibrated benchmark curve
    }
  }

  const basisMode: 'LIVE_COHORT' | 'BENCHMARK_ESTIMATE' =
    livePercentile !== null ? 'LIVE_COHORT' : 'BENCHMARK_ESTIMATE';

  const estimatedPercentile =
    livePercentile !== null ? livePercentile : interpolatePercentile(meta.exam, scorePercent);

  const centerRank = Math.max(
    1,
    Math.round(((100 - estimatedPercentile) / 100) * meta.referencePool)
  );
  const spreadRatio = basisMode === 'LIVE_COHORT' ? 0.14 : 0.22;
  const minSpread = Math.max(3, Math.round(centerRank * spreadRatio));
  const rankMin = Math.max(1, centerRank - minSpread);
  const rankMax = Math.max(rankMin + 1, centerRank + minSpread);

  const attemptedCount = Math.max(
    0,
    (Number(input.correctCount) || 0) + (Number(input.incorrectCount) || 0)
  );

  const disclaimer =
    basisMode === 'LIVE_COHORT'
      ? `Percentile is computed from ${cohortSampleSize} unique student attempts on this mock. National ${meta.label} rank range is estimated against a ~${meta.referencePool.toLocaleString('en-IN')} candidate pool.`
      : `Estimated using ${meta.label} historical score-vs-percentile benchmarks (only ${cohortSampleSize} real attempt${cohortSampleSize === 1 ? '' : 's'} on this mock so far). This is an estimate, not an exact rank guarantee.`;

  return {
    examCategory: meta.exam,
    examLabel: meta.label,
    referencePool: meta.referencePool,
    cohortSampleSize,
    minCohortForLive: MIN_COHORT_FOR_LIVE,
    isEstimated: true,
    basisMode,
    estimatedPercentile,
    rankMin,
    rankMax,
    breakdown: {
      score: Number(score.toFixed(2)),
      maxMarks,
      positiveMarks: Number((Number(input.positiveMarks) || 0).toFixed(2)),
      negativeMarks: Number((Number(input.negativeMarks) || 0).toFixed(2)),
      accuracy: Number((Number(input.accuracy) || 0).toFixed(2)),
      attemptedCount,
      totalQuestions: Number(input.totalQuestions) || attemptedCount + (Number(input.unattemptedCount) || 0),
      correctCount: Number(input.correctCount) || 0,
      incorrectCount: Number(input.incorrectCount) || 0,
      unattemptedCount: Number(input.unattemptedCount) || 0,
    },
    disclaimer,
  };
}
