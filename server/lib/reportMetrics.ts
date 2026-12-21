import type { Response } from 'express';

export type CanonicalExamCategory = 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER';
export type ReportScope = 'ALL' | 'COMPETITIVE' | 'ACADEMICS' | 'GATE' | 'JEE_MAINS' | 'IIT_JAM' | 'OTHER';

export interface DeduplicatableReportCard {
  id?: string;
  publishedTestId?: string | null;
  testTitle: string;
  examCategory?: string | null;
  mode?: string | null;
  score: number;
  maxMarks: number;
  accuracy: number;
  timeTakenSeconds?: number | null;
  submittedAt: Date | string;
  answerSheetSubmission?: unknown | null;
}

export interface ComputedReportMetrics {
  totalTests: number;
  avgScorePercent: number;
  avgAccuracy: number;
  highestScore: number;
  totalTimeSpentSeconds: number;
}

export interface CategoryBreakdownCounts {
  all: number;
  competitive: number;
  academics: number;
  gate: number;
  jeeMains: number;
  iitJam: number;
  other: number;
}

export function normalizeExamCategory(raw?: unknown): CanonicalExamCategory {
  const val = String(raw || '').trim().toUpperCase();
  if (val === 'OTHER' || val === 'ACADEMICS' || val === 'BOARD' || val === 'SCHOOL') return 'OTHER';
  if (val === 'JEE_MAINS' || val === 'JEE' || val === 'JEE_MAIN') return 'JEE_MAINS';
  if (val === 'IIT_JAM' || val === 'JAM') return 'IIT_JAM';
  return 'GATE';
}

export function parseReportScope(
  rawScope?: unknown,
  rawExamCategory?: unknown,
  defaultScope: ReportScope = 'ALL'
): ReportScope {
  const s = String(rawScope || '').trim().toUpperCase();
  if (s === 'ALL') return 'ALL';
  if (s === 'COMPETITIVE') return 'COMPETITIVE';
  if (s === 'ACADEMICS' || s === 'OTHER') return 'ACADEMICS';
  if (s === 'GATE') return 'GATE';
  if (s === 'JEE_MAINS' || s === 'JEE' || s === 'JEE_MAIN') return 'JEE_MAINS';
  if (s === 'IIT_JAM' || s === 'JAM') return 'IIT_JAM';

  const cat = String(rawExamCategory || '').trim().toUpperCase();
  if (cat === 'OTHER' || cat === 'ACADEMICS') return 'ACADEMICS';
  if (cat === 'GATE') return 'GATE';
  if (cat === 'JEE_MAINS' || cat === 'JEE') return 'JEE_MAINS';
  if (cat === 'IIT_JAM' || cat === 'JAM') return 'IIT_JAM';

  return defaultScope;
}

export function matchesReportScope(examCategory: string | null | undefined, scope: ReportScope): boolean {
  const cat = normalizeExamCategory(examCategory);
  if (scope === 'ALL') return true;
  if (scope === 'COMPETITIVE') return cat === 'GATE' || cat === 'JEE_MAINS' || cat === 'IIT_JAM';
  if (scope === 'ACADEMICS' || scope === 'OTHER') return cat === 'OTHER';
  if (scope === 'GATE') return cat === 'GATE';
  if (scope === 'JEE_MAINS') return cat === 'JEE_MAINS';
  if (scope === 'IIT_JAM') return cat === 'IIT_JAM';
  return true;
}

export function buildPrismaExamCategoryWhere(scope: ReportScope): Record<string, unknown> {
  if (scope === 'ALL') return {};
  if (scope === 'COMPETITIVE') return { examCategory: { in: ['GATE', 'JEE_MAINS', 'IIT_JAM'] } };
  if (scope === 'ACADEMICS' || scope === 'OTHER') return { examCategory: 'OTHER' };
  if (scope === 'GATE') return { examCategory: 'GATE' };
  if (scope === 'JEE_MAINS') return { examCategory: 'JEE_MAINS' };
  if (scope === 'IIT_JAM') return { examCategory: 'IIT_JAM' };
  return {};
}

/**
 * Deduplicates accidental rapid double-click submissions on the same test within windowMs (default 15s),
 * preserving whichever record carries an AnswerSheetSubmission if present.
 */
export function deduplicateReportCards<T extends DeduplicatableReportCard>(
  cards: T[],
  windowMs = 15_000
): T[] {
  const deduped: T[] = [];
  for (const item of cards) {
    const itemTitle = String(item.testTitle || '').trim().toLowerCase();
    const itemMode = String(item.mode || 'EXAM').toUpperCase();
    const itemTime = new Date(item.submittedAt).getTime();

    const dupeIndex = deduped.findIndex((existing) => {
      if (existing.publishedTestId && item.publishedTestId && existing.publishedTestId !== item.publishedTestId) {
        return false;
      }
      if (String(existing.testTitle || '').trim().toLowerCase() !== itemTitle) return false;
      if (String(existing.mode || 'EXAM').toUpperCase() !== itemMode) return false;
      if (Math.abs((Number(existing.score) || 0) - (Number(item.score) || 0)) > 0.01) return false;
      const existingTime = new Date(existing.submittedAt).getTime();
      return Math.abs(existingTime - itemTime) < windowMs;
    });

    if (dupeIndex === -1) {
      deduped.push(item);
    } else if (!deduped[dupeIndex].answerSheetSubmission && item.answerSheetSubmission) {
      // Prefer the entry linked to an answer sheet submission
      deduped[dupeIndex] = item;
    }
  }
  return deduped;
}

export function computeReportMetrics(cards: DeduplicatableReportCard[]): ComputedReportMetrics {
  const totalTests = cards.length;
  if (totalTests === 0) {
    return {
      totalTests: 0,
      avgScorePercent: 0,
      avgAccuracy: 0,
      highestScore: 0,
      totalTimeSpentSeconds: 0,
    };
  }

  let scorePctSum = 0;
  let accuracySum = 0;
  let highestScore = -Infinity;
  let totalTimeSpentSeconds = 0;

  for (const c of cards) {
    const score = Number(c.score) || 0;
    const maxMarks = Number(c.maxMarks) || 0;
    const scorePct = maxMarks > 0 ? (score / maxMarks) * 100 : 0;
    scorePctSum += scorePct;
    accuracySum += Number(c.accuracy) || 0;
    if (score > highestScore) highestScore = score;
    totalTimeSpentSeconds += Number(c.timeTakenSeconds) || 0;
  }

  return {
    totalTests,
    avgScorePercent: Number(Math.max(0, scorePctSum / totalTests).toFixed(1)),
    avgAccuracy: Number(Math.max(0, accuracySum / totalTests).toFixed(1)),
    highestScore: Number((Number.isFinite(highestScore) ? highestScore : 0).toFixed(2)),
    totalTimeSpentSeconds,
  };
}

export function computeCategoryCounts(cards: Array<{ examCategory?: string | null }>): CategoryBreakdownCounts {
  let gate = 0;
  let jeeMains = 0;
  let iitJam = 0;
  let other = 0;
  for (const c of cards) {
    const cat = normalizeExamCategory(c.examCategory);
    if (cat === 'OTHER') other++;
    else if (cat === 'JEE_MAINS') jeeMains++;
    else if (cat === 'IIT_JAM') iitJam++;
    else gate++;
  }
  return {
    all: cards.length,
    competitive: gate + jeeMains + iitJam,
    academics: other,
    gate,
    jeeMains,
    iitJam,
    other,
  };
}

export function setNoStoreHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}
