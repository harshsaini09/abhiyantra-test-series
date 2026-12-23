import type { RankPrediction } from '../types';

type SupportedExam = 'GATE' | 'IIT_JAM' | 'JEE_MAINS';

const CURVES: Record<SupportedExam, Array<[number, number]>> = {
  GATE: [
    [-25, 0.5], [0, 8], [15, 38], [28, 72], [35, 83],
    [45, 92], [55, 96.2], [65, 98.4], [75, 99.45], [85, 99.88], [95, 99.98], [100, 99.995],
  ],
  IIT_JAM: [
    [-25, 0.5], [0, 7], [12, 35], [25, 70], [35, 84],
    [45, 92.5], [55, 97.0], [65, 99.0], [75, 99.7], [85, 99.93], [95, 99.99], [100, 99.998],
  ],
  JEE_MAINS: [
    [-25, 0.2], [0, 4], [10, 28], [20, 62], [30, 87],
    [40, 93.2], [50, 96.8], [60, 98.5], [65, 99.05], [75, 99.6], [85, 99.88], [95, 99.98], [100, 99.999],
  ],
};

function normalizeExam(raw?: string | null): SupportedExam | null {
  const s = (raw || '').toUpperCase().replace(/[\s-]+/g, '_');
  if (s === 'GATE') return 'GATE';
  if (s === 'IIT_JAM' || s === 'JAM') return 'IIT_JAM';
  if (s === 'JEE_MAINS' || s === 'JEE') return 'JEE_MAINS';
  return null;
}

function interpolate(exam: SupportedExam, pct: number): number {
  const k = CURVES[exam];
  if (pct <= k[0][0]) return k[0][1];
  if (pct >= k[k.length - 1][0]) return k[k.length - 1][1];
  for (let i = 0; i < k.length - 1; i++) {
    const [x0, y0] = k[i];
    const [x1, y1] = k[i + 1];
    if (pct >= x0 && pct <= x1) {
      return Number((y0 + ((pct - x0) / Math.max(x1 - x0, 1e-6)) * (y1 - y0)).toFixed(2));
    }
  }
  return 50;
}

export function computeFallbackRankPrediction(params: {
  examCategory?: string | null;
  gatePaper?: string | null;
  category?: string | null;
  totalQuestions: number;
  maxMarks: number;
  score: number;
  accuracy: number;
  correctCount: number;
  incorrectCount: number;
  unattemptedCount: number;
  positiveMarks: number;
  negativeMarks: number;
}): RankPrediction | null {
  const exam = normalizeExam(params.examCategory);
  if (!exam) return null;
  const isFullMock =
    params.category === 'FULL_MOCK' ||
    (params.totalQuestions >= 60 && params.maxMarks >= 100);
  if (!isFullMock) return null;

  let examLabel: string = exam === 'IIT_JAM' ? 'IIT JAM' : exam === 'JEE_MAINS' ? 'JEE Mains' : 'GATE';
  let referencePool = exam === 'IIT_JAM' ? 20_000 : exam === 'JEE_MAINS' ? 1_300_000 : 100_000;
  if (exam === 'GATE') {
    const paper = (params.gatePaper || '').toUpperCase();
    if (paper === 'DA') { examLabel = 'GATE DA'; referencePool = 60_000; }
    else if (paper === 'AE') { examLabel = 'GATE AE'; referencePool = 12_000; }
    else if (paper === 'CE') { examLabel = 'GATE CE'; referencePool = 110_000; }
    else if (paper && paper !== 'ALL' && paper !== 'ENG_MATH') { examLabel = `GATE ${paper}`; }
  }

  const maxMarks = Math.max(1, Number(params.maxMarks) || 100);
  const score = Number(params.score) || 0;
  const estimatedPercentile = interpolate(exam, (score / maxMarks) * 100);
  const center = Math.max(1, Math.round(((100 - estimatedPercentile) / 100) * referencePool));
  const spread = Math.max(3, Math.round(center * 0.22));
  const rankMin = Math.max(1, center - spread);
  const rankMax = Math.max(rankMin + 1, center + spread);
  const attemptedCount = Math.max(0, (Number(params.correctCount) || 0) + (Number(params.incorrectCount) || 0));

  return {
    examCategory: exam,
    examLabel,
    referencePool,
    cohortSampleSize: 0,
    minCohortForLive: 30,
    isEstimated: true,
    basisMode: 'BENCHMARK_ESTIMATE',
    estimatedPercentile,
    rankMin,
    rankMax,
    breakdown: {
      score: Number(score.toFixed(2)),
      maxMarks,
      positiveMarks: Number((Number(params.positiveMarks) || 0).toFixed(2)),
      negativeMarks: Number((Number(params.negativeMarks) || 0).toFixed(2)),
      accuracy: Number((Number(params.accuracy) || 0).toFixed(2)),
      attemptedCount,
      totalQuestions: Number(params.totalQuestions) || attemptedCount + (Number(params.unattemptedCount) || 0),
      correctCount: Number(params.correctCount) || 0,
      incorrectCount: Number(params.incorrectCount) || 0,
      unattemptedCount: Number(params.unattemptedCount) || 0,
    },
    disclaimer: `Estimated using ${examLabel} historical score-vs-percentile benchmarks. This is an estimate, not an exact rank guarantee.`,
  };
}
