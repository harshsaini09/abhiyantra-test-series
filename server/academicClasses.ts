export const ALLOWED_ACADEMIC_CLASSES = new Set([
  'CLASS_8',
  'CLASS_9',
  'CLASS_10',
  'CLASS_11',
  'CLASS_12',
  'BTECH',
]);

export function normalizeAcademicClass(raw: unknown, allowAll = false): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const upper = trimmed.toUpperCase().replace(/\s+/g, '_').replace(/\./g, '');
  if (allowAll && (upper === 'ALL' || upper === 'ALL_CLASSES')) return 'ALL';
  if (ALLOWED_ACADEMIC_CLASSES.has(upper)) return upper;

  const lower = trimmed.toLowerCase();
  if (/b\.?\s?tech|btech|college|semester/.test(lower)) return 'BTECH';
  if (/(^|\b)(class\s*)?(12|xii|12th)\b/.test(lower)) return 'CLASS_12';
  if (/(^|\b)(class\s*)?(11|xi|11th)\b/.test(lower)) return 'CLASS_11';
  if (/(^|\b)(class\s*)?(10|x|10th)\b/.test(lower)) return 'CLASS_10';
  if (/(^|\b)(class\s*)?(9|ix|9th)\b/.test(lower)) return 'CLASS_9';
  if (/(^|\b)(class\s*)?(8|viii|8th)\b/.test(lower)) return 'CLASS_8';
  return null;
}

export function announcementMatchesStudentClass(
  announcementTargetClass: string | null | undefined,
  studentAcademicClass: string | null | undefined
): boolean {
  if (!studentAcademicClass) return true;
  const raw = (announcementTargetClass || 'ALL').trim();
  if (!raw || raw.toUpperCase() === 'ALL') return true;
  const norm = normalizeAcademicClass(raw, true);
  if (norm === 'ALL') return true;
  if (norm) return norm === studentAcademicClass;
  // Legacy range labels fallback (e.g. "Class 11–12", "Class 8–10")
  const lower = raw.toLowerCase();
  if (lower.includes('11') && lower.includes('12')) {
    return studentAcademicClass === 'CLASS_11' || studentAcademicClass === 'CLASS_12';
  }
  if (lower.includes('8') && lower.includes('10')) {
    return (
      studentAcademicClass === 'CLASS_8' ||
      studentAcademicClass === 'CLASS_9' ||
      studentAcademicClass === 'CLASS_10'
    );
  }
  return false;
}
