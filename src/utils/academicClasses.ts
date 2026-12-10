export type AcademicClassCode =
  | 'CLASS_8'
  | 'CLASS_9'
  | 'CLASS_10'
  | 'CLASS_11'
  | 'CLASS_12'
  | 'BTECH';

export const ACADEMIC_CLASS_OPTIONS: ReadonlyArray<{
  code: AcademicClassCode;
  label: string;
  shortLabel: string;
  subtitle: string;
}> = [
  { code: 'CLASS_8', label: 'Class 8', shortLabel: '8th', subtitle: 'Foundation & School Mocks' },
  { code: 'CLASS_9', label: 'Class 9', shortLabel: '9th', subtitle: 'Pre-Board Foundation' },
  { code: 'CLASS_10', label: 'Class 10 Boards', shortLabel: '10th', subtitle: 'CBSE / ICSE Class 10' },
  { code: 'CLASS_11', label: 'Class 11', shortLabel: '11th', subtitle: 'CBSE / ISC Class 11' },
  { code: 'CLASS_12', label: 'Class 12 Boards', shortLabel: '12th', subtitle: 'CBSE / ISC / UP Board 12th' },
  { code: 'BTECH', label: 'B.Tech / College', shortLabel: 'B.Tech', subtitle: 'University & Semester Exams' },
];

export function formatAcademicClassLabel(code?: string | null): string {
  if (!code) return 'School & College';
  const upper = String(code).trim().toUpperCase();
  if (upper === 'ALL') return 'All Classes';
  const found = ACADEMIC_CLASS_OPTIONS.find((opt) => opt.code === upper);
  if (found) return found.label;
  return code;
}
