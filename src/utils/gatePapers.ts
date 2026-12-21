// ============================================================
// Official GATE Papers Roster & Branch Configuration
// Extensible design: enables DA & AE now, with full registry ready
// ============================================================

export interface GatePaper {
  code: string;
  name: string;
  shortName: string;
  description: string;
  emoji: string;
  isActive: boolean; // Currently active for student selection
}

export const OFFICIAL_GATE_PAPERS: GatePaper[] = [
  // ─── Currently Active for Selection ───
  {
    code: 'DA',
    name: 'Data Science and Artificial Intelligence',
    shortName: 'Data Science & AI',
    description: 'Probability, Linear Algebra, Machine Learning, AI Search, Python/Data Structures & Database Systems.',
    emoji: '🤖',
    isActive: true,
  },
  {
    code: 'AE',
    name: 'Aerospace Engineering',
    shortName: 'Aerospace Engineering',
    description: 'Aerodynamics, Flight Mechanics, Space Dynamics, Propulsion, Aircraft Structures & Aerodynamics.',
    emoji: '🚀',
    isActive: true,
  },

  // ─── Future Expandable Roster (Toggle isActive: true when ready) ───
  {
    code: 'CS',
    name: 'Computer Science and Information Technology',
    shortName: 'Computer Science & IT',
    description: 'Algorithms, Data Structures, Operating Systems, DBMS, Computer Networks & Theory of Computation.',
    emoji: '💻',
    isActive: false,
  },
  {
    code: 'EC',
    name: 'Electronics and Communication Engineering',
    shortName: 'Electronics & Comm.',
    description: 'Signals & Systems, Digital Circuits, Analog Circuits, Communications, Electromagnetics & VLSI.',
    emoji: '📡',
    isActive: false,
  },
  {
    code: 'EE',
    name: 'Electrical Engineering',
    shortName: 'Electrical Engineering',
    description: 'Electric Circuits, Power Systems, Electrical Machines, Control Systems & Power Electronics.',
    emoji: '⚡',
    isActive: false,
  },
  {
    code: 'ME',
    name: 'Mechanical Engineering',
    shortName: 'Mechanical Engineering',
    description: 'Thermodynamics, Fluid Mechanics, Strength of Materials, Theory of Machines & Manufacturing.',
    emoji: '⚙️',
    isActive: false,
  },
  {
    code: 'CE',
    name: 'Civil Engineering',
    shortName: 'Civil Engineering',
    description: 'Structural Engineering, Geotechnical, Water Resources, Transportation & Environmental.',
    emoji: '🏗️',
    isActive: true,
  },
  {
    code: 'IN',
    name: 'Instrumentation Engineering',
    shortName: 'Instrumentation',
    description: 'Sensors, Optical Instrumentation, Industrial Electronics & Control Systems.',
    emoji: '🎛️',
    isActive: false,
  },
  {
    code: 'CH',
    name: 'Chemical Engineering',
    shortName: 'Chemical Engineering',
    description: 'Heat & Mass Transfer, Chemical Reaction Engineering, Plant Design & Thermodynamics.',
    emoji: '🧪',
    isActive: false,
  },
  {
    code: 'BT',
    name: 'Biotechnology',
    shortName: 'Biotechnology',
    description: 'Biochemistry, Microbiology, Molecular Biology, Bioprocess Engineering & Genetics.',
    emoji: '🧬',
    isActive: false,
  },
  {
    code: 'BM',
    name: 'Biomedical Engineering',
    shortName: 'Biomedical Engineering',
    description: 'Biomaterials, Biomechanics, Medical Imaging & Biosignal Processing.',
    emoji: '🩺',
    isActive: false,
  },
  {
    code: 'RA',
    name: 'Robotics and Automation',
    shortName: 'Robotics & Automation',
    description: 'Kinematics, Dynamics, Robot Vision, Mechatronics & Autonomous Navigation.',
    emoji: '🦾',
    isActive: false,
  },
  {
    code: 'XE',
    name: 'Engineering Sciences',
    shortName: 'Engineering Sciences',
    description: 'Engineering Mathematics, Fluid Mechanics, Materials Science, Solid Mechanics & Thermodynamics.',
    emoji: '📐',
    isActive: false,
  },
  {
    code: 'PI',
    name: 'Production and Industrial Engineering',
    shortName: 'Production & Industrial',
    description: 'Operations Research, Quality Management, Machining, Metrology & Supply Chain.',
    emoji: '🏭',
    isActive: false,
  },
  {
    code: 'MT',
    name: 'Metallurgical Engineering',
    shortName: 'Metallurgy',
    description: 'Physical Metallurgy, Thermodynamics of Materials, Extractive Metallurgy & Mechanical Metallurgy.',
    emoji: '⛏️',
    isActive: false,
  },
  {
    code: 'PE',
    name: 'Petroleum Engineering',
    shortName: 'Petroleum Engineering',
    description: 'Drilling, Petroleum Production, Reservoir Engineering & Formation Evaluation.',
    emoji: '🛢️',
    isActive: false,
  },
  {
    code: 'MN',
    name: 'Mining Engineering',
    shortName: 'Mining Engineering',
    description: 'Mine Ventilation, Surface Mining, Rock Mechanics & Mineral Processing.',
    emoji: '⛏️',
    isActive: false,
  },
  {
    code: 'NM',
    name: 'Naval Architecture & Marine Engineering',
    shortName: 'Naval Architecture',
    description: 'Ship Hydrostatics, Marine Propulsion, Resistance & Offshore Structures.',
    emoji: '⚓',
    isActive: false,
  },
  {
    code: 'GE',
    name: 'Geomatics Engineering',
    shortName: 'Geomatics',
    description: 'Surveying, Remote Sensing, GIS & Global Positioning Systems.',
    emoji: '🗺️',
    isActive: false,
  },
  {
    code: 'ES',
    name: 'Environmental Science and Engineering',
    shortName: 'Environmental Science',
    description: 'Air Pollution, Water & Wastewater Treatment, Solid Waste & Ecology.',
    emoji: '🌱',
    isActive: false,
  },
  {
    code: 'AG',
    name: 'Agricultural Engineering',
    shortName: 'Agricultural Engg.',
    description: 'Farm Machinery, Soil & Water Conservation, Post-Harvest Processing & Dairy Engineering.',
    emoji: '🌾',
    isActive: false,
  },
  {
    code: 'AR',
    name: 'Architecture and Planning',
    shortName: 'Architecture & Planning',
    description: 'Urban Planning, Architecture Design, History of Architecture, Building Services & Structure.',
    emoji: '🏛️',
    isActive: false,
  },
  {
    code: 'CY',
    name: 'Chemistry',
    shortName: 'Chemistry',
    description: 'Physical Chemistry, Inorganic Chemistry, Organic Chemistry & Spectroscopy.',
    emoji: '⚗️',
    isActive: false,
  },
  {
    code: 'MA',
    name: 'Mathematics',
    shortName: 'Mathematics',
    description: 'Linear Algebra, Real Analysis, Complex Analysis, Abstract Algebra & Topology.',
    emoji: '🔢',
    isActive: false,
  },
  {
    code: 'PH',
    name: 'Physics',
    shortName: 'Physics',
    description: 'Quantum Mechanics, Classical Mechanics, Electrodynamics & Statistical Physics.',
    emoji: '🌌',
    isActive: false,
  },
  {
    code: 'ST',
    name: 'Statistics',
    shortName: 'Statistics',
    description: 'Probability Theory, Statistical Inference, Sampling Theory & Stochastic Processes.',
    emoji: '📊',
    isActive: false,
  },
  {
    code: 'GG',
    name: 'Geology and Geophysics',
    shortName: 'Geology & Geophysics',
    description: 'Mineralogy, Petrology, Structural Geology, Seismology & Geochemical Exploration.',
    emoji: '🌋',
    isActive: false,
  },
  {
    code: 'EY',
    name: 'Ecology and Evolution',
    shortName: 'Ecology & Evolution',
    description: 'Ecology, Evolutionary Biology, Behavioural Ecology & Conservation Biology.',
    emoji: '🌿',
    isActive: false,
  },
  {
    code: 'XL',
    name: 'Life Sciences',
    shortName: 'Life Sciences',
    description: 'Chemistry (compulsory) with choice of Biochemistry, Botany, Microbiology, Zoology, Food Tech.',
    emoji: '🔬',
    isActive: false,
  },
  {
    code: 'XH',
    name: 'Humanities and Social Sciences',
    shortName: 'Humanities & Social Sciences',
    description: 'Economics, English, Linguistics, Philosophy, Psychology & Sociology.',
    emoji: '📚',
    isActive: false,
  },
];

/** Currently active GATE papers available for student selection */
export const ACTIVE_GATE_PAPERS = OFFICIAL_GATE_PAPERS.filter((p) => p.isActive);

/** Lookup helper by paper code (e.g. 'DA' or 'AE') */
export function getGatePaperByCode(code?: string | null): GatePaper | undefined {
  if (!code) return undefined;
  const normalized = code.trim().toUpperCase();
  return OFFICIAL_GATE_PAPERS.find(
    (p) => p.code === normalized || p.shortName.toUpperCase() === normalized || p.name.toUpperCase() === normalized
  );
}

/** Formatted display name for a GATE paper code (e.g. "Data Science & AI (DA)" or "Aerospace Engineering (AE)") */
export function formatGatePaperLabel(code?: string | null): string {
  const paper = getGatePaperByCode(code);
  if (!paper) return code || 'GATE Paper';
  return `${paper.shortName} (${paper.code})`;
}

/** Auto-infer GATE paper code from text (title, description, or subject) */
export function inferGatePaperFromText(text?: string | null): string | null {
  if (!text) return null;
  const lower = text.toLowerCase();

  // Aerospace Engineering keywords
  if (
    lower.includes('aerospace') ||
    lower.includes('aerodynamics') ||
    lower.includes('flight mechanics') ||
    lower.includes('space dynamics') ||
    lower.includes('propulsion') ||
    lower.includes('aircraft structures') ||
    lower.includes('gate ae') ||
    lower.includes('(ae)') ||
    lower.includes(' ae:') ||
    lower.includes('gate-ae')
  ) {
    return 'AE';
  }

  // Civil Engineering keywords
  if (
    lower.includes('civil engineering') ||
    lower.includes('geotechnical') ||
    lower.includes('structural engineering') ||
    lower.includes('water resources') ||
    lower.includes('transportation engineering') ||
    lower.includes('geomatics') ||
    lower.includes('gate ce') ||
    lower.includes('(ce)') ||
    lower.includes(' ce:') ||
    lower.includes('gate-ce')
  ) {
    return 'CE';
  }

  // Data Science and AI keywords
  if (
    lower.includes('data science') ||
    lower.includes('machine learning') ||
    lower.includes('artificial intelligence') ||
    lower.includes('deep learning') ||
    lower.includes('neural network') ||
    lower.includes('gate da') ||
    lower.includes('(da)') ||
    lower.includes(' da:') ||
    lower.includes('gate-da') ||
    lower.includes('linear regression') ||
    lower.includes('support vector machine') ||
    lower.includes('dbms') ||
    lower.includes('database management')
  ) {
    return 'DA';
  }

  // Computer Science keywords (future)
  if (
    lower.includes('computer science') ||
    lower.includes('operating systems') ||
    lower.includes('computer networks') ||
    lower.includes('theory of computation') ||
    lower.includes('compiler design') ||
    lower.includes('gate cs') ||
    lower.includes('(cs)')
  ) {
    return 'CS';
  }

  return null;
}

/** Check if a GATE subject is common across multiple papers (e.g. Aptitude, Math) */
export function isSubjectCommonGate(subjectName?: string | null): boolean {
  if (!subjectName) return false;
  const lower = subjectName.toLowerCase();
  return (
    lower.includes('general aptitude') ||
    lower.includes('aptitude') ||
    lower.includes('engineering mathematics')
  );
}

/** Returns styling metadata and badges for a given GATE paper code */
export function getGatePaperBadge(code?: string | null): {
  label: string;
  emoji: string;
  badgeClass: string;
} {
  if (code?.toUpperCase() === 'ENG_MATH') {
    return {
      label: 'Eng. Maths · Common',
      emoji: '📐',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (code?.toUpperCase() === 'GEN_APT' || code?.toUpperCase() === 'APTITUDE') {
    return {
      label: 'General Aptitude',
      emoji: '🧠',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  const paper = getGatePaperByCode(code);
  if (paper?.code === 'DA') {
    return {
      label: 'GATE · DA',
      emoji: '🤖',
      badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    };
  }
  if (paper?.code === 'AE') {
    return {
      label: 'GATE · Aerospace',
      emoji: '🚀',
      badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
    };
  }
  if (paper) {
    return {
      label: `GATE · ${paper.code}`,
      emoji: paper.emoji,
      badgeClass: 'bg-slate-100 text-slate-800 border-slate-200',
    };
  }
  return {
    label: 'GATE · All Branches',
    emoji: '🎓',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  };
}
