// Canonical Official Syllabus Normalizer for GATE DA, GATE AE, and JEE Mains

export const OFFICIAL_GATE_DA_SUBJECTS = [
  'General Aptitude',
  'Probability and Statistics',
  'Linear Algebra',
  'Calculus and Optimization',
  'Programming, Data Structures and Algorithms',
  'Database Management and Warehousing',
  'Machine Learning',
  'Artificial Intelligence',
] as const;

export const OFFICIAL_GATE_AE_SUBJECTS = [
  'General Aptitude',
  'Engineering Mathematics',
  'Flight Mechanics',
  'Space Dynamics',
  'Aerodynamics',
  'Structures',
  'Propulsion',
] as const;

export const OFFICIAL_GATE_CE_SUBJECTS = [
  'General Aptitude',
  'Engineering Mathematics',
  'Structural Engineering',
  'Geotechnical Engineering',
  'Water Resources Engineering',
  'Environmental Engineering',
  'Transportation Engineering',
  'Geomatics Engineering',
] as const;

export const OFFICIAL_JEE_SUBJECTS = ['Physics', 'Chemistry', 'Mathematics'] as const;

const ML_KEYWORDS = [
  'machine learning',
  'svm',
  'support vector',
  'linear regression',
  'ridge regression',
  'lasso regression',
  'logistic regression',
  'kernel trick',
  'kernel regression',
  'hinge loss',
  'hyperplane',
  'margin calculation',
  'decision function',
  'gradient descent',
  'ordinary least squares',
  'ols',
  'multicollinearity',
  'bias-variance',
  'regularization',
  'clustering',
  'k-means',
  'k-nearest',
  'decision tree',
  'naive bayes',
  'neural network',
  'perceptron',
  'pca',
  'principal component',
  'lda',
  'linear discriminant',
  'cross-validation',
  'error metrics',
  'r-squared',
  'coefficient of determination',
  'loss function',
  'feature engineering',
  'model selection',
];

const AI_KEYWORDS = [
  'artificial intelligence',
  'informed search',
  'uninformed search',
  'adversarial search',
  'search algorithms',
  'minimax',
  'alpha-beta',
  'propositional logic',
  'first-order logic',
  'predicate logic',
  'bayesian network',
  'variable elimination',
  'a* search',
  'heuristic search',
];

export function inferSubjectFromContext(
  title?: string,
  examCategory?: string,
  topicOrQuestion?: string
): string {
  const combined = `${title || ''} ${topicOrQuestion || ''}`.toLowerCase();

  if (examCategory === 'OTHER') {
    if (combined.includes('biology')) return 'Biology';
    if (combined.includes('chemistry')) return 'Chemistry';
    if (combined.includes('physics')) return 'Physics';
    if (combined.includes('math')) return 'Mathematics';
    if (combined.includes('english')) return 'English';
    if (combined.includes('social') || combined.includes('history')) return 'Social Science';
    if (combined.includes('science')) return 'Science';
    return 'General Subject';
  }

  if (examCategory === 'JEE_MAINS') {
    if (combined.includes('physics')) return 'Physics';
    if (combined.includes('chemistry')) return 'Chemistry';
    return 'Mathematics';
  }

  if (examCategory === 'IIT_JAM') {
    if (combined.includes('biology')) return 'Biology';
    if (combined.includes('chemistry')) return 'Chemistry';
    if (combined.includes('physics')) return 'Physics';
    if (combined.includes('math')) return 'Mathematics';
    if (combined.includes('biotech')) return 'Biotechnology';
    return 'Biotechnology';
  }

  // Aerospace Engineering (AE)
  if (combined.includes('flight mechanics') || combined.includes('v-n diagram') || combined.includes('static stability')) {
    return 'Flight Mechanics';
  }
  if (combined.includes('space dynamics') || combined.includes('kepler') || combined.includes('hohmann') || combined.includes('orbital')) {
    return 'Space Dynamics';
  }
  if (combined.includes('aerodynamics') || combined.includes('airfoil') || combined.includes('kutta-joukowski') || combined.includes('prandtl')) {
    return 'Aerodynamics';
  }
  if (combined.includes('propulsion') || combined.includes('turbomachinery') || combined.includes('brayton') || combined.includes('ramjet') || combined.includes('rocket')) {
    return 'Propulsion';
  }
  if (combined.includes('flight structures') || combined.includes('aircraft structures') || combined.includes('shear flow')) {
    return 'Structures';
  }

  // Civil Engineering (CE)
  if (combined.includes('structural engineering') || combined.includes('reinforced concrete') || combined.includes('steel structure') || combined.includes('bending moment') || combined.includes('shear force')) {
    return 'Structural Engineering';
  }
  if (combined.includes('geotechnical') || combined.includes('soil mechanics') || combined.includes('foundation engineering') || combined.includes('terzaghi')) {
    return 'Geotechnical Engineering';
  }
  if (combined.includes('water resources') || combined.includes('fluid mechanics') || combined.includes('open channel') || combined.includes('hydrology') || combined.includes('irrigation')) {
    return 'Water Resources Engineering';
  }
  if (combined.includes('environmental engineering') || combined.includes('wastewater') || combined.includes('sewage') || combined.includes('bod') || combined.includes('air pollution')) {
    return 'Environmental Engineering';
  }
  if (combined.includes('transportation engineering') || combined.includes('highway') || combined.includes('pavement') || combined.includes('traffic engineering')) {
    return 'Transportation Engineering';
  }
  if (combined.includes('geomatics') || combined.includes('surveying') || combined.includes('theodolite') || combined.includes('photogrammetry')) {
    return 'Geomatics Engineering';
  }

  // Check Engineering Mathematics BEFORE DA-specific math subjects if explicitly titled Engineering Mathematics
  if (combined.includes('engineering mathematics')) {
    return 'Engineering Mathematics';
  }

  // Strip full GATE DA paper name so it doesn't falsely trigger Artificial Intelligence for every question
  const cleanedCombined = combined.replace(/data science and artificial intelligence/g, ' ');

  // GATE DA (Check specific subjects BEFORE generic labels!)
  if (ML_KEYWORDS.some((kw) => cleanedCombined.includes(kw))) {
    return 'Machine Learning';
  }
  if (AI_KEYWORDS.some((kw) => cleanedCombined.includes(kw))) {
    return 'Artificial Intelligence';
  }
  if (cleanedCombined.includes('general aptitude') || cleanedCombined.includes('verbal aptitude') || cleanedCombined.includes('spatial aptitude')) {
    return 'General Aptitude';
  }
  if (cleanedCombined.includes('probability') || cleanedCombined.includes('statistics') || cleanedCombined.includes('bayes') || cleanedCombined.includes('central limit')) {
    return 'Probability and Statistics';
  }
  if (cleanedCombined.includes('linear algebra') || cleanedCombined.includes('eigenvalue') || cleanedCombined.includes('singular value') || cleanedCombined.includes('svd') || cleanedCombined.includes('lu decomposition')) {
    return 'Linear Algebra';
  }
  if (cleanedCombined.includes('calculus') || cleanedCombined.includes('optimization') || cleanedCombined.includes('lagrange multiplier') || cleanedCombined.includes('taylor')) {
    return 'Calculus and Optimization';
  }
  if (cleanedCombined.includes('database') || cleanedCombined.includes('dbms') || cleanedCombined.includes('sql') || cleanedCombined.includes('relational algebra') || cleanedCombined.includes('warehousing')) {
    return 'Database Management and Warehousing';
  }
  if (
    cleanedCombined.includes('data structure') ||
    cleanedCombined.includes('algorithm') ||
    cleanedCombined.includes('python') ||
    cleanedCombined.includes('binary tree') ||
    cleanedCombined.includes('binary search') ||
    cleanedCombined.includes('quicksort') ||
    cleanedCombined.includes('hashing') ||
    cleanedCombined.includes('double-ended queue') ||
    cleanedCombined.includes('tree traversal') ||
    cleanedCombined.includes('graph theory')
  ) {
    return 'Programming, Data Structures and Algorithms';
  }
  if (combined.includes('engineering mathematics')) {
    return 'Engineering Mathematics';
  }

  return 'Technical Subject';
}

export function canonicalizeSubject(
  rawName?: string | null,
  examCategory?: string,
  titleContext?: string
): string {
  const trimmed = (rawName || '').trim();
  const lower = trimmed.toLowerCase();

  if (!trimmed || lower === 'technical subject' || lower === 'core engineering') {
    const inferred = inferSubjectFromContext(titleContext, examCategory);
    if (inferred !== 'Technical Subject') return inferred;
  }

  if (examCategory === 'JEE_MAINS') {
    if (lower.includes('physic')) return 'Physics';
    if (lower.includes('chemist')) return 'Chemistry';
    if (lower.includes('math')) return 'Mathematics';
  }

  if (examCategory === 'IIT_JAM') {
    if (lower.includes('biolog')) return 'Biology';
    if (lower.includes('chemist')) return 'Chemistry';
    if (lower.includes('physic')) return 'Physics';
    if (lower.includes('math')) return 'Mathematics';
    if (lower.includes('biotech')) return 'Biotechnology';
  }

  // Canonical GATE DA / AE mappings
  if (lower === 'machine learning' || lower === 'ml' || lower.includes('machine learning')) {
    return 'Machine Learning';
  }
  if (lower === 'artificial intelligence' || lower === 'artificial intelligence (ai)' || lower === 'ai') {
    return 'Artificial Intelligence';
  }
  if (
    lower === 'databases' ||
    lower === 'dbms' ||
    lower === 'database management systems (dbms)' ||
    lower === 'database management and warehousing'
  ) {
    return 'Database Management and Warehousing';
  }
  if (
    lower === 'programming, data structures and algorithms' ||
    lower === 'programming & data structures' ||
    lower === 'data structures & algorithms' ||
    lower === 'data structures' ||
    lower === 'algorithms'
  ) {
    return 'Programming, Data Structures and Algorithms';
  }
  if (lower === 'probability and statistics' || lower === 'probability & statistics') {
    return 'Probability and Statistics';
  }
  if (lower === 'linear algebra') {
    return 'Linear Algebra';
  }
  if (lower === 'calculus and optimization' || lower === 'calculus & optimization') {
    return 'Calculus and Optimization';
  }
  if (lower === 'general aptitude') {
    return 'General Aptitude';
  }
  if (lower === 'engineering mathematics') {
    return 'Engineering Mathematics';
  }
  if (lower === 'flight structures' || lower === 'aircraft structures' || lower === 'structures') {
    return 'Structures';
  }

  return trimmed || inferSubjectFromContext(titleContext, examCategory);
}

const TOPIC_ALIAS_MAP: Record<string, string> = {
  'singular value decomposition (svd)': 'Singular Value Decomposition',
  'bayes theorem': "Conditional Probability and Bayes' Theorem",
  'hard-margin svm & support vectors': 'Hard-Margin SVM',
  'soft-margin svm & slack variables': 'Soft-Margin SVM',
  'ml concepts & svm': 'Support Vector Machines',
  'svm properties': 'Support Vector Machines',
  'ml model properties': 'Bias-Variance & Generalization',
  'uninformed & informed search': 'Informed Search',
};

export function canonicalizeTopic(rawTopic?: string | null): string {
  const trimmed = (rawTopic || '').trim();
  if (!trimmed) return 'General';
  const mapped = TOPIC_ALIAS_MAP[trimmed.toLowerCase()];
  return mapped || trimmed;
}
