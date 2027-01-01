export function formatReelExamLabel(exam: string): string {
  switch (exam) {
    case 'JEE_MAIN':
      return 'JEE Main';
    case 'JEE_ADVANCED':
      return 'JEE Adv';
    case 'GATE':
      return 'GATE';
    case 'IIT_JAM':
      return 'IIT JAM';
    case 'CLASS_12':
      return 'Class 12';
    case 'CLASS_10':
      return 'Class 10';
    default:
      return exam || 'PYQ';
  }
}
