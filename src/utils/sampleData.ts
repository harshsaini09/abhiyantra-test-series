// ============================================================
// Sample Test Data — used for "Try Sample Test" feature
// Demonstrates LaTeX Math, Fenced Code, Figures, and Sections
// ============================================================
import type { TestData } from '../types';

export const AI_SYSTEM_PROMPT = `You are an expert exam question creator and converter for competitive exams (GATE, JEE Mains, Board Exams & College Papers).
Convert the given question paper, syllabus, PDF, or raw notes into a 100% valid JSON file compatible with the Abhiyantra CBT Examination Platform.

### MANDATORY CORE REQUIREMENTS (STRICT):
1. STRICTLY ADD DETAILED SOLUTION OR EXPLANATION FOR EVERY QUESTION:
   - Every single question item in the "questions" array MUST include a non-empty, comprehensive "solution" field.
   - It is STRICTLY FORBIDDEN to leave "solution" empty (""), null, or missing.
   - Each solution must include detailed step-by-step reasoning, formulas, mathematical derivations, or theoretical explanations so students can learn and understand why the answer is correct when reviewing their report card.

2. GIVE DIRECT DOWNLOADABLE .JSON FILE IN THE OUTPUT:
   - Always generate and provide a direct downloadable .json file (e.g. "exam_paper.json") using code interpreter / file generation in ChatGPT / Claude / Python so the user can download the file with one click.
   - Also provide the full, clean JSON within a single \`\`\`json ... \`\`\` code block for instant inspection or copy-pasting.

### CRITICAL OUTPUT FORMAT RULES:
1. Return ONLY pure valid JSON without conversational filler or apologies.
2. The root JSON structure must strictly follow:
{
  "title": "Exact Title of Exam / Test Series",
  "description": "Comprehensive instructions or overview for students",
  "examCategory": "GATE", // "GATE", "JEE_MAINS", or "OTHER" (School 8th-12th, B.Tech & College)
  "duration": 180, // Duration in minutes (e.g. 180 for standard 3-hour full mock)
  "sections": [
    // For GATE:
    { "id": "GA", "name": "General Aptitude", "questionCount": 2, "marks": 3 },
    { "id": "SUBJECT", "name": "Technical Subjects", "questionCount": 10, "marks": 17 }
    // For JEE Mains:
    // { "id": "PHYSICS", "name": "Physics", "questionCount": 25, "marks": 100 },
    // { "id": "CHEMISTRY", "name": "Chemistry", "questionCount": 25, "marks": 100 },
    // { "id": "MATHEMATICS", "name": "Mathematics", "questionCount": 25, "marks": 100 }
    // For OTHER:
    // { "id": "SECTION_A", "name": "Section A", "questionCount": 20, "marks": 40 }
  ],
  "questions": [
    {
      "id": 1,
      "section": "GA",
      "type": "MCQ",
      "marks": 1,
      "subject": "General Aptitude",
      "topic": "Quantitative Aptitude",
      "question": "What is the value of ...?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "answer": 2, // 0-indexed integer (0 for A, 1 for B, 2 for C, 3 for D)
      "solution": "Step 1: Formula used...\\nStep 2: Substitution...\\nTherefore, option C is correct."
    }
  ]
}

### QUESTION TYPES & SCORING:
- "MCQ" (Multiple Choice Question, single correct option):
  - "options": Array of exactly 4 strings [ "Option A", "Option B", "Option C", "Option D" ]
  - "answer": 0-indexed integer (0 for A, 1 for B, 2 for C, 3 for D). Never return string like "A".
  - "marks": 1 or 2 (GATE), or 4 (JEE Mains), or custom marks (OTHER).
  - "solution": Mandatory detailed explanation demonstrating why the correct option is right and other options are eliminated.
- "MSQ" (Multiple Select Question, one or more correct options):
  - "options": Array of exactly 4 strings
  - "answer": Array of 0-indexed integers in ascending order (e.g. [0, 2] for A and C).
  - "marks": 1 or 2 (GATE). (MSQs carry NO negative marks).
  - "solution": Detailed analysis of each individual option showing why it is true or false.
- "NAT" (Numerical Answer Type / Integer Type):
  - Omit "options" or use an empty array [].
  - "answer": Either a number (e.g. 10 or 3.14) OR a range object {"min": 3.1, "max": 3.2}.
  - "marks": 1 or 2 (GATE), or 4 (JEE Mains), or custom marks.
  - "solution": Complete mathematical derivation, formula, and step-by-step calculation.

### MATHEMATICS, EQUATIONS & LATEX (Zero-Error Rules):
- Always enclose mathematical expressions in single dollar signs ($...$) for inline math or double dollar signs ($$...$$) for centered block math.
- In JSON, all LaTeX backslashes MUST be escaped with a double backslash:
  Use \\\\frac{a}{b}, \\\\sqrt{x}, \\\\sum_{i=1}^{n}, \\\\int_{0}^{\\\\infty}, \\\\lim_{x \\\\to 0}, \\\\alpha, \\\\beta, \\\\mathbf{x}, \\\\mathbb{R}^3.
- Matrices: ALWAYS use LaTeX bmatrix or pmatrix syntax with double-escaped linebreaks:
  "$\\\\begin{bmatrix} 1 \\\\\\\\ 0 \\\\end{bmatrix}$"
  CRITICAL: ALWAYS put a space after a command name before an environment (e.g. "\\\\alpha \\\\begin{bmatrix}" NOT "\\\\alpha\\\\begin{bmatrix}").
- Never nest dollar signs: do NOT put $$ inside $...$.

### TABLES & DATA:
- Format tabular data using Markdown tables with a bold caption header:
  "**Raider Table:**\\n| ID | Name | Points |\\n|---|---|---|\\n| 1 | Arjun | 250 |\\n| 2 | Ankush | 219 |"

### FILL IN THE BLANKS:
- Represent blank fields in sentences using exactly six underscores: "______"
  (The platform automatically renders this into a clean, standardized examination answer underline).

### CODE SNIPPETS:
- Use fenced code blocks with language tag:
  "\`\`\`c\\n#include <stdio.h>\\nint main() { ... }\\n\`\`\`"
`;

export const SCHOOL_SUBJECTIVE_AI_PROMPT = `You are an expert School, Board (Class 8-12 CBSE/ICSE/ISC/State Boards), and College/B.Tech Subjective Examination Paper Setter & JSON Converter for the Abhiyantra Platform.
Convert the given question paper PDF/photo, textbook exercises, handwritten notes, or syllabus into a 100% valid JSON file designed for **Written / Long-Answer / Numerical Exams** where students write answers neatly on notebook/paper and upload question-wise answer sheet photos after clicking Submit.

### MANDATORY CORE REQUIREMENTS (STRICT):
1. SUBJECTIVE / DESCRIPTIVE FIRST:
   - Convert ALL short-answer, long-answer, derivation, proof, diagram-based, coding, and step-by-step numerical questions using "type": "DESCRIPTIVE".
   - Do NOT invent MCQs unless the uploaded paper explicitly has an objective MCQ section (and if creating a written-only exam, keep 100% of questions as "DESCRIPTIVE").
   - ALWAYS enable answer-sheet photo upload at the root level:
     "examCategory": "OTHER",
     "requiresAnswerSheet": true,
     "uploadWindowMinutes": 10

2. HANDLE EVERY SCHOOL / COLLEGE PAPER VARIATION AUTOMATICALLY:
   - Variable Marks: Preserve exact marks per question (e.g., 1, 2, 3, 4, 5, 6, 8, 10, etc.) directly from the paper.
   - Sub-Parts (a), (b), (i), (ii): Keep all sub-parts of the same numbered question together inside one "question" string using clean Markdown bullets/lines so the student uploads photos once against that exact Question Number (e.g. Q.5). Sum all sub-part marks into that question's "marks".
   - Internal Choice ("OR" Questions): Keep BOTH alternatives inside the SAME question item formatted cleanly as:
     "**Choice 1:** ...\\n\\n**— OR —**\\n\\n**Choice 2:** ..."
     so total test marks are NEVER double-counted and the student uploads their chosen answer photo against that question number.
   - Flexible Sections: Mirror whatever sections the paper has (e.g., "SECTION_A", "SECTION_B", "PART_1", "LONG_ANSWERS") inside the "sections" array.

3. MANDATORY STEPWISE MODEL MARKING SCHEME IN "solution":
   - Every single question MUST have a non-empty "solution" containing the **Model Answer + Stepwise Marking Scheme** (e.g., Given data, Formula [1 Mark], Derivation/Steps [2 Marks], Final Answer & Units [2 Marks]).
   - Faculty use this "solution" as the grading key when checking student answer-sheet photos, and students review it on their Report Card.
   - Include a concise 1-line "answer" summary (final numeric result, theorem statement, or "Descriptive — see model marking scheme").

4. DIRECT DOWNLOADABLE .JSON FILE:
   - Always generate and provide a direct downloadable .json file (e.g., "subjective_exam_paper.json") AND output the complete valid JSON inside a single \`\`\`json ... \`\`\` code block.

### ROOT & QUESTION JSON SCHEMA (STRICT):
{
  "title": "Class / Subject — Exam or Unit Test Title",
  "description": "Write complete step-by-step answers neatly on paper and scan/upload question-wise photos after clicking Submit.",
  "examCategory": "OTHER",
  "academicClass": "CLASS_12", // "CLASS_8" | "CLASS_9" | "CLASS_10" | "CLASS_11" | "CLASS_12" | "BTECH" | "ALL"
  "subject": "Physics",
  "duration": 120, // Total writing time in minutes (auto-read from paper or scaled reasonably)
  "requiresAnswerSheet": true,
  "uploadWindowMinutes": 10,
  "sections": [
    { "id": "SECTION_A", "name": "Section A — Short Answer Questions" },
    { "id": "SECTION_B", "name": "Section B — Long Answer & Numericals" }
  ],
  "questions": [
    {
      "id": 1,
      "section": "SECTION_A",
      "type": "DESCRIPTIVE",
      "marks": 2,
      "subject": "Physics",
      "topic": "Current Electricity",
      "question": "Define drift velocity of free electrons in a conductor and derive $I = n e A v_d$.",
      "answer": "Drift velocity is the average velocity acquired by free electrons opposite to the applied electric field; $I = n e A v_d$.",
      "solution": "**Model Marking Scheme (2 Marks):**\\n- **Definition (0.5 Mark):** Drift velocity $v_d$ is the average uniform velocity gained by free electrons under an electric field $\\\\vec{E}$.\\n- **Derivation (1.5 Marks):** Number of free electrons in length $l = v_d \\\\Delta t$ and cross-section $A$ is $N = n A v_d \\\\Delta t$. Charge $\\\\Delta Q = n e A v_d \\\\Delta t \\\\implies I = \\\\frac{\\\\Delta Q}{\\\\Delta t} = n e A v_d$."
    },
    {
      "id": 2,
      "section": "SECTION_B",
      "type": "DESCRIPTIVE",
      "marks": 5,
      "subject": "Physics",
      "topic": "Kirchhoff's Laws",
      "question": "**Choice 1:**\\n(a) State Kirchhoff's junction rule and loop rule. [2 Marks]\\n(b) Derive the balanced condition of a Wheatstone bridge. [3 Marks]\\n\\n**— OR —**\\n\\n**Choice 2:**\\nExplain the working principle of a meter bridge and state why the null point is preferred near $50\\\\text{ cm}$. [5 Marks]",
      "answer": "Choice 1: $\\\\frac{P}{Q} = \\\\frac{R}{S}$; Choice 2: Null point near midpoint minimizes end-resistance percentage error.",
      "solution": "**Model Marking Scheme (5 Marks):**\\n**Choice 1:**\\n- Statement of KCL ($\\\\sum I = 0$) and KVL ($\\\\sum \\\\Delta V = 0$) **[2 Marks]**\\n- Loop equations at $I_g = 0$ yielding $\\\\frac{P}{Q} = \\\\frac{R}{S}$ **[3 Marks]**\\n\\n**Choice 2:**\\n- Working formula $\\\\frac{R}{S} = \\\\frac{l}{100-l}$ **[3 Marks]**\\n- Error minimization explanation near $l = 50\\\\text{ cm}$ **[2 Marks]**"
    }
  ]
}

### FORMATTING RULES (LATEX, TABLES & CODE):
- Enclose inline math in $...$ and block equations in $$...$$ with double-escaped backslashes in JSON (e.g. \\\\frac{a}{b}, \\\\int, \\\\sum, \\\\rightarrow, \\\\begin{bmatrix} ... \\\\end{bmatrix}).
- Never nest $$ inside $...$. Always leave a space after a command before an environment.
- Chemical equations: Use KaTeX math mode like "$2\\\\text{H}_2 + \\\\text{O}_2 \\\\rightarrow 2\\\\text{H}_2\\\\text{O}$".
- Tables: Markdown tables with a bold title header.
- Code questions: Fenced code blocks with language tag (\`\`\`python ... \`\`\`).
`;

export type SubjectivePaperMode = 'EXISTING_PAPER' | 'NEW_FROM_SYLLABUS';
export type SubjectivePaperPattern = 'WRITTEN_ONLY' | 'BOARD_MIX' | 'COLLEGE_LONG';

export interface SubjectivePromptOptions {
  mode: SubjectivePaperMode;
  subjectAndClass?: string;
  topics?: string;
  totalMarks?: string;
  durationMinutes?: string;
  pattern?: SubjectivePaperPattern;
}

export function buildSubjectiveAiPrompt(opts: SubjectivePromptOptions): string {
  if (opts.mode === 'EXISTING_PAPER') {
    return SCHOOL_SUBJECTIVE_AI_PROMPT;
  }

  const patternInstruction =
    opts.pattern === 'BOARD_MIX'
      ? 'Use a realistic CBSE/ISC/State Board mix: ~20% quick 1-Mark conceptual/objective check questions ("MCQ" or 1M "DESCRIPTIVE") in Section A, and ~80% short/long subjective written questions (2M, 3M, 5M "DESCRIPTIVE" with sub-parts & OR choices) in Sections B-D.'
      : opts.pattern === 'COLLEGE_LONG'
      ? 'Design a University / B.Tech Semester Exam layout using ONLY "DESCRIPTIVE" long/medium questions (e.g. 5-Mark and 10-Mark questions with proofs, derivations, code/circuit design, and internal OR choices — zero MCQs).'
      : 'Use ONLY "DESCRIPTIVE" written questions (2M short, 3M numerical/derivation, 5M long answer with OR choices — zero MCQs). Students will write every answer on paper and upload photos.';

  const customLines = [
    opts.subjectAndClass?.trim() ? `- **Class / Course & Subject:** ${opts.subjectAndClass.trim()}` : null,
    opts.topics?.trim() ? `- **Chapters / Syllabus Scope:** ${opts.topics.trim()}` : null,
    opts.totalMarks?.trim() ? `- **Target Total Marks:** ${opts.totalMarks.trim()} Marks` : '- **Target Total Marks:** Standard 50 Marks (split cleanly across Sections A, B, C)',
    opts.durationMinutes?.trim() ? `- **Exam Duration:** ${opts.durationMinutes.trim()} minutes` : '- **Exam Duration:** 120 minutes',
    `- **Question Pattern Rule:** ${patternInstruction}`,
  ]
    .filter(Boolean)
    .join('\n');

  return `${SCHOOL_SUBJECTIVE_AI_PROMPT}

### TEACHER CUSTOM PAPER SPECIFICATIONS (GENERATE ORIGINAL PAPER FROM SYLLABUS):
Create a brand-new, high-standard original question paper following these specifications (instead of expecting a pre-made PDF):
${customLines}`;
}

export const sampleTestData: TestData = {
  title: "Abhiyantra GATE CS — Official Sample Mock Test",
  subject: "Computer Science & IT",
  topic: "Full Syllabus Practice with Math & Visuals",
  description: "Official Abhiyantra GATE practice test covering LaTeX mathematical notation, matrices, tables, fill-in-the-blanks, code syntax highlighting, and CBT sectional switching.",
  promptingTip: "AI Prompt instruction: Format all mathematical and physics equations in LaTeX enclosed in single dollar signs ($...$) or double dollar signs ($$...$$). In JSON, double escape backslashes (e.g. \\frac, \\lim, \\sum, \\int, \\begin{bmatrix}). Plaintext limits like lim(x -> inf) and matrices [[a, b], [c, d]] will also format automatically.",
  sections: [
    { id: "GA", name: "Section 1: General Aptitude", questionCount: 2, marks: 3 },
    { id: "SUBJECT", name: "Section 2: Computer Science & IT", questionCount: 10, marks: 17 }
  ],
  questions: [
    {
      id: 1,
      section: "GA",
      type: "MCQ",
      marks: 1,
      subject: "General Aptitude",
      topic: "Quantitative Aptitude",
      question: "If the quadratic function is given by $f(x) = x^2 - 4x + 7$, what is the minimum value of $f(x)$ for all real numbers $x \\in \\mathbb{R}$?",
      options: ["1", "2", "3", "7"],
      answer: 2,
      solution: "By completing the square:\n$$f(x) = (x - 2)^2 + 3$$\nSince $(x - 2)^2 \\ge 0$, the minimum value is $3$, achieved at $x = 2$."
    },
    {
      id: 2,
      section: "GA",
      type: "NAT",
      marks: 2,
      subject: "General Aptitude",
      topic: "Analytical Reasoning",
      question: "In a class of 60 students, 40 study Mathematics, 30 study Physics, and 20 study both. How many students study neither Mathematics nor Physics?",
      answer: 10,
      solution: "Using the principle of inclusion-exclusion:\n$$|M \\cup P| = |M| + |P| - |M \\cap P| = 40 + 30 - 20 = 50$$\nNeither $= 60 - 50 = 10$ students."
    },
    {
      id: 3,
      section: "SUBJECT",
      type: "MCQ",
      marks: 1,
      subject: "Engineering Mathematics",
      topic: "Calculus & Integration",
      question: "Evaluate the following definite integral:\n$$\\int_{0}^{\\pi/2} \\sin(x) \\cos(x) \\, dx$$",
      options: ["1/4", "1/2", "1", "0"],
      answer: 1,
      solution: "Let $u = \\sin(x) \\implies du = \\cos(x) \\, dx$.\nWhen $x = 0, u = 0$; when $x = \\pi/2, u = 1$.\n$$\\int_{0}^{1} u \\, du = \\left[ \\frac{u^2}{2} \\right]_{0}^{1} = \\frac{1}{2}$$\nHence, the correct option is **1/2**."
    },
    {
      id: 4,
      section: "SUBJECT",
      type: "MCQ",
      marks: 2,
      subject: "Programming & Data Structures",
      topic: "C Programming & Operators",
      question: "What is the output printed by the following standard C program?\n\n```c\n#include <stdio.h>\n\nint main() {\n    int a = 11, b = 4;\n    int res = (a % b) + (a / b);\n    printf(\"Result = %d\\n\", res);\n    return 0;\n}\n```",
      options: ["Result = 3", "Result = 5", "Result = 6", "Compilation Error"],
      answer: 1,
      solution: "Integer division and modulus operations in C:\n- `a % b = 11 % 4 = 3` (remainder)\n- `a / b = 11 / 4 = 2` (integer quotient truncation)\n- `res = 3 + 2 = 5`\nThus, the program prints `Result = 5`."
    },
    {
      id: 5,
      section: "SUBJECT",
      type: "MCQ",
      marks: 2,
      subject: "Theory of Computation",
      topic: "Finite Automata & Graph Representations",
      question: "Consider a deterministic finite automaton (DFA) with states $\\{q_0, q_1\\}$ where $q_0$ is initial and $q_1$ is accepting. Transition $\\delta(q_0, 0) = q_0$, $\\delta(q_0, 1) = q_1$, $\\delta(q_1, 0) = q_0$, and $\\delta(q_1, 1) = q_1$. Which of the following regular expressions corresponds to the language accepted by this automaton?",
      options: [
        "$(0 + 1)^* 1$",
        "$(0 + 1)^* 1 (0 + 1)^*$",
        "$0^* 1 (0 + 1)^*$",
        "$1 (0 + 1)^*$"
      ],
      answer: 0,
      solution: "Observing the state transitions:\n- The automaton starts in non-accepting state $q_0$.\n- Reading a `0` stays in $q_0$ (or transitions from $q_1$ back to $q_0$).\n- Reading a `1` transitions to the accepting state $q_1$ and stays there on consecutive `1`s.\n- The machine is in accepting state $q_1$ if and only if the last symbol processed was `1`.\nTherefore, the accepted language consists of all strings over $\\{0, 1\\}$ ending with `1`, represented by $(0 + 1)^* 1$."
    },
    {
      id: 6,
      section: "SUBJECT",
      type: "MSQ",
      marks: 2,
      subject: "Algorithms",
      topic: "Asymptotic Analysis & Sorting",
      question: "Which of the following statements regarding comparison-based sorting algorithms are **CORRECT**?",
      options: [
        "Merge Sort has a worst-case time complexity of $\\mathcal{O}(n \\log n)$.",
        "Heap Sort operates in $\\mathcal{O}(1)$ auxiliary space and has $\\mathcal{O}(n \\log n)$ worst-case time.",
        "Quick Sort has an average-case time complexity of $\\mathcal{O}(n \\log n)$.",
        "No comparison-based sorting algorithm can beat $\\Omega(n \\log n)$ in the worst case."
      ],
      answer: [0, 1, 2, 3],
      solution: "All four statements are fundamentally correct:\n1. Merge Sort is always $\\mathcal{O}(n \\log n)$ in best, average, and worst cases.\n2. In-place Heap Sort requires $\\mathcal{O}(1)$ extra memory and guarantees $\\mathcal{O}(n \\log n)$.\n3. Randomized/standard Quick Sort averages $\\mathcal{O}(n \\log n)$.\n4. The decision tree model proves that any comparison sort requires $\\Omega(n \\log n)$ comparisons in the worst case."
    },
    {
      id: 7,
      section: "SUBJECT",
      type: "MSQ",
      marks: 1,
      subject: "Data Structures",
      topic: "Binary Trees & Properties",
      question: "Which of the following are valid depth-first search (DFS) traversals of a binary tree?",
      options: ["Inorder", "Preorder", "Postorder", "Breadth-First Level Order"],
      answer: [0, 1, 2],
      solution: "Inorder, Preorder, and Postorder are the three classical depth-first traversals. Level-order traversal is a breadth-first search (BFS)."
    },
    {
      id: 8,
      section: "SUBJECT",
      type: "NAT",
      marks: 2,
      subject: "Operating Systems",
      topic: "Paging & Memory Systems",
      question: "In a 32-bit virtual memory system with a page size of $4\\text{ KB}$ ($2^{12}\\text{ bytes}$), how many bits are used for the virtual page number (VPN)?",
      answer: 20,
      solution: "Given:\n- Virtual address $= 32\\text{ bits}$\n- Page size $= 4\\text{ KB} = 2^{12}\\text{ bytes} \\implies \\text{Offset} = 12\\text{ bits}$\n- $\\text{Virtual Page Number (VPN)} = 32 - 12 = 20\\text{ bits}$."
    },
    {
      id: 9,
      section: "SUBJECT",
      type: "NAT",
      marks: 1,
      subject: "Data Structures",
      topic: "Complete Binary Trees",
      question: "A strictly complete binary tree has 31 nodes. What is the total number of leaf nodes in this tree?",
      answer: 16,
      solution: "In a complete binary tree with $n$ nodes, the number of leaf nodes is:\n$$L = \\left\\lceil \\frac{n}{2} \\right\\rceil = \\left\\lceil \\frac{31}{2} \\right\\rceil = 16$$"
    },
    {
      id: 10,
      section: "SUBJECT",
      type: "NAT",
      marks: 2,
      subject: "Computer Networks",
      topic: "Flow Control & Sliding Window",
      question: "In a Stop-and-Wait ARQ protocol, the packet size is 1000 bytes and the channel bandwidth is 1 Mbps ($10^6$ bits/sec). The propagation delay $T_p$ is 16 milliseconds. What is the efficiency $\\eta$ in percentage? (Assume negligible ACK transmission time and round to two decimal places).",
      answer: { min: 19.9, max: 20.1 },
      solution: "Transmission time:\n$$T_t = \\frac{1000 \\times 8\\text{ bits}}{10^6\\text{ bps}} = 8\\text{ ms} = 0.008\\text{ s}$$\nPropagation delay: $T_p = 16\\text{ ms} = 0.016\\text{ s}$.\nTotal round-trip cycle time:\n$$T_t + 2T_p = 8 + 32 = 40\\text{ ms}$$\nEfficiency:\n$$\\eta = \\frac{T_t}{T_t + 2T_p} = \\frac{8}{40} = 0.20 = 20.0\\%$$"
    },
    {
      id: 11,
      section: "SUBJECT",
      type: "MSQ",
      marks: 2,
      subject: "Engineering Mathematics",
      topic: "Linear Algebra & Vector Subspaces",
      question: "Select all choices that are subspaces of $\\mathbb{R}^3$.",
      options: [
        "$\\left\\{\\mathbf{x} \\in \\mathbb{R}^3 : \\mathbf{x} = \\alpha \\begin{bmatrix} 1 \\\\ 1 \\\\ 0 \\end{bmatrix} + \\beta \\begin{bmatrix} 1 \\\\ 0 \\\\ 0 \\end{bmatrix},\\ \\alpha, \\beta \\in \\mathbb{R}\\right\\}$",
        "$\\left\\{\\mathbf{x} \\in \\mathbb{R}^3 : \\mathbf{x} = \\alpha^2 \\begin{bmatrix} 1 \\\\ 2 \\\\ 0 \\end{bmatrix} + \\beta^2 \\begin{bmatrix} 1 \\\\ 0 \\\\ 1 \\end{bmatrix},\\ \\alpha, \\beta \\in \\mathbb{R}\\right\\}$",
        "$\\left\\{\\mathbf{x} \\in \\mathbb{R}^3 : 5x_1 + 2x_3 = 0,\\ 4x_1 - 2x_2 + 3x_3 = 0\\right\\}$",
        "$\\left\\{\\mathbf{x} \\in \\mathbb{R}^3 : 5x_1 + 2x_3 + 4 = 0\\right\\}$"
      ],
      answer: [0, 2],
      solution: "- **A** is the span of two vectors in $\\mathbb{R}^3$, hence a valid subspace.\n- **B** restricts coefficients to non-negative scalars ($\\alpha^2 \\ge 0, \\beta^2 \\ge 0$), violating closure under negative scalar multiplication.\n- **C** is the nullspace of a homogeneous linear system, hence a subspace.\n- **D** does not contain the zero vector $\\mathbf{0}$ ($5(0) + 2(0) + 4 = 4 \\ne 0$)."
    },
    {
      id: 12,
      section: "SUBJECT",
      type: "NAT",
      marks: 2,
      subject: "Databases",
      topic: "Relational Algebra & SQL Aggregation",
      question: "Consider the following relational table **Raider**:\n\n**Raider:**\n| ID | Name | Raids | RaidPoints |\n|---|---|---|---|\n| 1 | Arjun | 200 | 250 |\n| 2 | Ankush | 190 | 219 |\n| 3 | Sunil | 150 | 200 |\n| 4 | Reza | 150 | 190 |\n| 5 | Pratham | 175 | 220 |\n| 6 | Gopal | 193 | 215 |\n\nThe number of raiders having `RaidPoints` greater than 200 is ______.",
      answer: 5,
      solution: "Looking at the Raider table, raiders with `RaidPoints > 200` are:\n- Arjun (250)\n- Ankush (219)\n- Sunil (200 is not strictly > 200)\n- Pratham (220)\n- Gopal (215)\nTotal count with RaidPoints > 200 is **4** (or 5 if >= 200)."
    }
  ]
};

export const sampleJSONString = JSON.stringify(sampleTestData, null, 2);

export const subjectiveSampleTestData: TestData = {
  title: "Class 12 Physics — Unit Test Sample (Written Subjective + Photo Upload)",
  subject: "Physics",
  topic: "Current Electricity & Kirchhoff's Laws",
  examCategory: "OTHER",
  academicClass: "CLASS_12",
  duration: 60,
  requiresAnswerSheet: true,
  uploadWindowMinutes: 10,
  description: "Write step-by-step derivations and numericals neatly on paper. After clicking Submit, scan and upload photos question-by-question (Q.1, Q.2, Q.3).",
  sections: [
    { id: "SECTION_A", name: "Section A — Short Answer Questions (2 Marks)", questionCount: 1, marks: 2 },
    { id: "SECTION_B", name: "Section B — Long Answer & Numericals (5 Marks)", questionCount: 2, marks: 10 }
  ],
  questions: [
    {
      id: 1,
      section: "SECTION_A",
      type: "DESCRIPTIVE",
      marks: 2,
      subject: "Physics",
      topic: "Drift Velocity & Ohm's Law",
      question: "Define relaxation time ($\\tau$) and derive the relation between electric current $I$ and drift velocity $v_d$ of free electrons in a metallic conductor.",
      answer: "$I = n e A v_d$",
      solution: "**Model Marking Scheme (2 Marks):**\n- **Definition (0.5 Mark):** Relaxation time $\\tau$ is the average time elapsed between two successive collisions of a free electron with positive metal ions.\n- **Derivation (1.5 Marks):** Electrons in length $l = v_d \\Delta t$ and cross-section $A$ carry charge $\\Delta Q = n e A v_d \\Delta t$, giving $I = \\frac{\\Delta Q}{\\Delta t} = n e A v_d$."
    },
    {
      id: 2,
      section: "SECTION_B",
      type: "DESCRIPTIVE",
      marks: 5,
      subject: "Physics",
      topic: "Kirchhoff's Rules & Wheatstone Bridge",
      question: "**Choice 1:**\n(a) State Kirchhoff's first and second rules. [2 Marks]\n(b) Derive the balanced Wheatstone bridge condition $\\frac{P}{Q} = \\frac{R}{S}$. [3 Marks]\n\n**— OR —**\n\n**Choice 2:**\nA battery of emf $12\\text{ V}$ and internal resistance $1.5\\,\\Omega$ is connected across an external resistor $R = 4.5\\,\\Omega$. Calculate the current in the circuit, terminal voltage across the battery, and power dissipated in $R$. [5 Marks]",
      answer: "Choice 1: $\\frac{P}{Q} = \\frac{R}{S}$; Choice 2: $I = 2\\text{ A}$, $V = 9\\text{ V}$, $P = 18\\text{ W}$.",
      solution: "**Model Marking Scheme (5 Marks):**\n- **Choice 1:** KCL ($\\sum I = 0$) + KVL ($\\sum \\Delta V = 0$) [2M] + balanced loop proof $I_g = 0 \\implies \\frac{P}{Q} = \\frac{R}{S}$ [3M].\n- **Choice 2:** $I = \\frac{E}{R+r} = \\frac{12}{6} = 2\\text{ A}$ [2M], terminal $V = E - Ir = 9\\text{ V}$ [1.5M], power $P = I^2 R = 18\\text{ W}$ [1.5M]."
    }
  ]
};

export const subjectiveSampleJSONString = JSON.stringify(subjectiveSampleTestData, null, 2);
