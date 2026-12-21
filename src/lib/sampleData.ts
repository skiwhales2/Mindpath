import type {
  CourseModule,
  DifficultyLevel,
  ExerciseDataPayload,
  ExerciseType,
  MasteryStatus,
  VisualAidSpec,
} from '../types/mindpath';

export const SAMPLE_MATERIAL_ID = 'sample_mat_circuits';
export const SAMPLE_COURSE_ID = 'sample_course_ee101';

export const SAMPLE_MATERIAL = {
  id: SAMPLE_MATERIAL_ID,
  title: 'DC Circuits & Kirchhoff Lecture Notes',
  folder: 'Electrical Engineering',
  fileType: 'pasted' as const,
  status: 'ready' as const,
  summary:
    'Foundational DC circuit notes covering charge, voltage, current, resistance, Ohm’s Law, series/parallel equivalence, and Kirchhoff’s Current and Voltage Laws.',
  chunkCount: 2,
  courseIds: [SAMPLE_COURSE_ID],
};

export const SAMPLE_CHUNKS = [
  {
    id: 'chunk_1',
    index: 0,
    heading: '1. Voltage, Current, Resistance & Ohm’s Law',
    pageOrSection: 'Section 1 · Page 1',
    content:
      'Electric current I (amperes, A) is the rate of charge flow past a cross-section (I = dQ/dt). Voltage V (volts, V) is electrical potential difference per unit charge driving current through a path. Resistance R (ohms, Ω) opposes current flow. For ohmic linear conductors at constant temperature, Ohm’s Law states V = I · R. Doubling voltage across a fixed resistor doubles current; doubling resistance halves current.',
  },
  {
    id: 'chunk_2',
    index: 1,
    heading: '2. Series/Parallel Equivalence & Kirchhoff’s Laws',
    pageOrSection: 'Section 2 · Page 2',
    content:
      'In series circuits, identical current flows through each element and equivalent resistance is R_eq = R1 + R2 + ... In parallel branches, voltage is shared across branches and 1/R_eq = 1/R1 + 1/R2. Kirchhoff’s Current Law (KCL) expresses conservation of charge: the algebraic sum of currents entering a node equals zero. Kirchhoff’s Voltage Law (KVL) expresses conservation of energy: the algebraic sum of potential rises and drops around any closed loop equals zero.',
  },
];

export const SAMPLE_MODULES: CourseModule[] = [
  {
    id: 'mod_01',
    title: 'Foundations of DC Electricity',
    objective: 'Connect voltage, current, and resistance using Ohm’s Law.',
    position: 0,
    lessons: [
      {
        id: 'les_01',
        title: "Understanding Ohm's Law",
        summary: 'Relate voltage, current, and resistance with intuition and worked calculations.',
        estimatedMinutes: 6,
        kcIds: ['kc_01', 'kc_02'],
      },
      {
        id: 'les_02',
        title: 'Series and Parallel Networks',
        summary: 'Compute equivalent resistance and predict current/voltage sharing.',
        estimatedMinutes: 7,
        kcIds: ['kc_03'],
      },
    ],
  },
  {
    id: 'mod_02',
    title: "Kirchhoff's Conservation Laws",
    objective: 'Apply KCL at nodes and KVL around closed loops.',
    position: 1,
    lessons: [
      {
        id: 'les_03',
        title: "Kirchhoff's Current Law (KCL)",
        summary: 'Balance incoming and outgoing currents at circuit junctions.',
        estimatedMinutes: 6,
        kcIds: ['kc_04'],
      },
      {
        id: 'les_04',
        title: "Kirchhoff's Voltage Law (KVL)",
        summary: 'Track potential rises and drops across closed loops.',
        estimatedMinutes: 7,
        kcIds: ['kc_05'],
      },
    ],
  },
  {
    id: 'mod_03',
    title: 'Multi-Loop Circuit Analysis',
    objective: 'Combine Ohm’s Law and Kirchhoff’s Laws to solve multi-branch circuits.',
    position: 2,
    lessons: [
      {
        id: 'les_05',
        title: 'Solving Two-Loop Circuits Step by Step',
        summary: 'Set up simultaneous loop and node equations cleanly.',
        estimatedMinutes: 8,
        kcIds: ['kc_06'],
      },
    ],
  },
];

export interface SampleKcSeed {
  id: string;
  code: string;
  name: string;
  description: string;
  learningObjective: string;
  prerequisiteKcIds: string[];
  sourceRefs: string[];
  difficulty: DifficultyLevel;
  masteryScore: number;
  masteryStatus: MasteryStatus;
  accuracy: number;
  consistency: number;
  delayedRecall: number;
  difficultyScore: number;
  explanationScore: number;
  attemptsCount: number;
}

export const SAMPLE_KCS: SampleKcSeed[] = [
  {
    id: 'kc_01',
    code: 'KC 01',
    name: 'Basic Electrical Quantities',
    description: 'Distinguish voltage (V), current (A), and resistance (Ω) physically and by units.',
    learningObjective: 'Identify units and physical roles of V, I, and R.',
    prerequisiteKcIds: [],
    sourceRefs: ['DC Circuits & Kirchhoff Lecture Notes · Section 1'],
    difficulty: 'basic',
    masteryScore: 86,
    masteryStatus: 'proficient',
    accuracy: 90,
    consistency: 85,
    delayedRecall: 82,
    difficultyScore: 84,
    explanationScore: 80,
    attemptsCount: 3,
  },
  {
    id: 'kc_02',
    code: 'KC 02',
    name: "Ohm's Law Calculations",
    description: 'Solve for voltage, current, or resistance using V = I · R.',
    learningObjective: 'Calculate unknown circuit variables across linear resistors.',
    prerequisiteKcIds: ['kc_01'],
    sourceRefs: ['DC Circuits & Kirchhoff Lecture Notes · Section 1'],
    difficulty: 'basic',
    masteryScore: 76,
    masteryStatus: 'proficient',
    accuracy: 80,
    consistency: 74,
    delayedRecall: 72,
    difficultyScore: 76,
    explanationScore: 70,
    attemptsCount: 2,
  },
  {
    id: 'kc_03',
    code: 'KC 03',
    name: 'Series & Parallel Resistance',
    description: 'Reduce series and parallel resistor networks into equivalent resistance.',
    learningObjective: 'Compute R_eq accurately for series and parallel combinations.',
    prerequisiteKcIds: ['kc_02'],
    sourceRefs: ['DC Circuits & Kirchhoff Lecture Notes · Section 2'],
    difficulty: 'intermediate',
    masteryScore: 54,
    masteryStatus: 'familiar',
    accuracy: 55,
    consistency: 52,
    delayedRecall: 50,
    difficultyScore: 58,
    explanationScore: 55,
    attemptsCount: 2,
  },
  {
    id: 'kc_04',
    code: 'KC 04',
    name: "Kirchhoff's Current Law (KCL)",
    description: 'Apply charge conservation at circuit junctions to balance branch currents.',
    learningObjective: 'Write and solve KCL node equations.',
    prerequisiteKcIds: ['kc_01', 'kc_03'],
    sourceRefs: ['DC Circuits & Kirchhoff Lecture Notes · Section 2'],
    difficulty: 'intermediate',
    masteryScore: 42,
    masteryStatus: 'learning',
    accuracy: 40,
    consistency: 42,
    delayedRecall: 40,
    difficultyScore: 45,
    explanationScore: 45,
    attemptsCount: 2,
  },
  {
    id: 'kc_05',
    code: 'KC 05',
    name: "Kirchhoff's Voltage Law (KVL)",
    description: 'Trace potential rises and drops around closed loops to balance voltages.',
    learningObjective: 'Write sign-consistent KVL loop equations.',
    prerequisiteKcIds: ['kc_02', 'kc_03'],
    sourceRefs: ['DC Circuits & Kirchhoff Lecture Notes · Section 2'],
    difficulty: 'intermediate',
    masteryScore: 0,
    masteryStatus: 'unseen',
    accuracy: 0,
    consistency: 0,
    delayedRecall: 0,
    difficultyScore: 0,
    explanationScore: 0,
    attemptsCount: 0,
  },
  {
    id: 'kc_06',
    code: 'KC 06',
    name: 'Multi-Loop Circuit Analysis',
    description: 'Combine Ohm’s Law, KCL, and KVL to find currents in multi-loop circuits.',
    learningObjective: 'Solve coupled loop/node equations systematically.',
    prerequisiteKcIds: ['kc_04', 'kc_05'],
    sourceRefs: ['DC Circuits & Kirchhoff Lecture Notes · Section 2'],
    difficulty: 'advanced',
    masteryScore: 0,
    masteryStatus: 'unseen',
    accuracy: 0,
    consistency: 0,
    delayedRecall: 0,
    difficultyScore: 0,
    explanationScore: 0,
    attemptsCount: 0,
  },
];

export const SAMPLE_LESSONS: Array<{
  id: string;
  moduleId: string;
  title: string;
  difficulty: DifficultyLevel;
  estimatedMinutes: number;
  learningObjective: string;
  introduction: string;
  coreExplanation: string;
  workedExample: string;
  visualAid: VisualAidSpec;
  misconceptions: string[];
  knowledgeCheck: {
    prompt: string;
    options: string[];
    correctAnswer: string;
    explanation: string;
  };
  summary: string;
  kcIds: string[];
  sourceRefs: string[];
}> = [
  {
    id: 'les_01',
    moduleId: 'mod_01',
    title: "Understanding Ohm's Law",
    difficulty: 'basic',
    estimatedMinutes: 6,
    learningObjective:
      'Relate voltage, current, and resistance quantitatively using Ohm’s Law and predict how changing one affects the others.',
    introduction:
      'Every electronic circuit balances electrical push against physical opposition. Ohm’s Law captures that balance in one compact equation used across circuit design and diagnostics.',
    coreExplanation:
      'In a linear resistive element, electrical potential difference **V** (in volts) is proportional to current **I** (in amperes) multiplied by resistance **R** (in ohms, $\\Omega$):\n\n$$V = I \\cdot R$$\n\nRearranging lets us solve for current ($I = V / R$) or resistance ($R = V / I$). When resistance stays constant, doubling voltage doubles current; when voltage stays constant, doubling resistance halves current.',
    workedExample:
      'A $12\\text{ V}$ battery feeds a single $4\\text{ }\\Omega$ resistor.\n\n1. Identify known quantities: $V = 12\\text{ V}$, $R = 4\\text{ }\\Omega$.\n2. Solve for current using $I = V / R$:\n\n$$I = \\frac{12\\text{ V}}{4\\text{ }\\Omega} = 3\\text{ A}$$\n\nSo $3\\text{ A}$ flows continuously around the loop.',
    visualAid: {
      title: 'DC Ohm’s Law Cause-and-Effect Chain',
      caption: 'Potential difference drives charge through resistance to establish steady current.',
      nodes: [
        { id: 'n1', label: 'Voltage Source (V)', detail: 'Supplies potential push in Volts' },
        { id: 'n2', label: 'Resistor (R)', detail: 'Opposes charge flow in Ohms' },
        { id: 'n3', label: 'Loop Current (I = V/R)', detail: 'Resulting flow in Amperes' },
      ],
      edges: [
        { from: 'n1', to: 'n2', label: 'Applies V' },
        { from: 'n2', to: 'n3', label: 'Limits I' },
      ],
    },
    misconceptions: [
      'Voltage does not "flow" through a wire—charge (current) flows, while voltage is measured across two points.',
      'Higher resistance does not consume all current to zero; it scales current down proportionally ($I = V/R$).',
    ],
    knowledgeCheck: {
      prompt: 'If resistance remains constant at 6 Ω and voltage doubles from 6 V to 12 V, what happens to the current?',
      options: [
        'It doubles from 1 A to 2 A',
        'It halves from 2 A to 1 A',
        'It stays constant at 1 A',
        'It quadruples to 4 A',
      ],
      correctAnswer: 'It doubles from 1 A to 2 A',
      explanation: 'Since $I = V / R$ with fixed $R$, $I$ is directly proportional to $V$: $12 / 6 = 2\\text{ A}$.',
    },
    summary:
      'Use $V = I \\cdot R$ for linear resistors: voltage measures potential difference across points, current measures charge flow rate, and resistance sets the ratio between them.',
    kcIds: ['kc_01', 'kc_02'],
    sourceRefs: ['DC Circuits & Kirchhoff Lecture Notes · Section 1 · Page 1'],
  },
];

export const SAMPLE_EXERCISES: Array<{
  id: string;
  kcId: string;
  type: ExerciseType;
  difficulty: DifficultyLevel;
  prompt: string;
  data: ExerciseDataPayload;
  explanation: string;
  sourceRefs: string[];
}> = [
  {
    id: 'ex_sample_01',
    kcId: 'kc_04',
    type: 'multiple_choice',
    difficulty: 'intermediate',
    prompt:
      'At junction A, 5 A enters from branch 1 and 2 A enters from branch 2. A single third branch leaves junction A. What is the outgoing current?',
    data: {
      options: ['7 A', '3 A', '2.5 A', '10 A'],
      correctAnswer: '7 A',
    },
    explanation:
      'By Kirchhoff’s Current Law (charge conservation), total incoming current (5 A + 2 A = 7 A) must equal total outgoing current (7 A).',
    sourceRefs: ['DC Circuits & Kirchhoff Lecture Notes · Section 2'],
  },
  {
    id: 'ex_sample_02',
    kcId: 'kc_02',
    type: 'fill_blank',
    difficulty: 'basic',
    prompt:
      'A circuit carries 2.5 A through an 8 Ω resistor. Using Ohm’s Law, the voltage drop across the resistor is ____ V.',
    data: {
      blanksAnswer: '20',
    },
    explanation: 'Multiply current by resistance: $V = I \\cdot R = 2.5 \\times 8 = 20\\text{ V}$.',
    sourceRefs: ['DC Circuits & Kirchhoff Lecture Notes · Section 1'],
  },
  {
    id: 'ex_sample_03',
    kcId: 'kc_01',
    type: 'matching',
    difficulty: 'basic',
    prompt: 'Match each electrical quantity to its correct SI unit and physical meaning.',
    data: {
      pairs: [
        { left: 'Voltage (V)', right: 'Volts (V) — potential difference per unit charge' },
        { left: 'Current (I)', right: 'Amperes (A) — rate of charge flow' },
        { left: 'Resistance (R)', right: 'Ohms (Ω) — opposition to current flow' },
      ],
    },
    explanation:
      'Voltage drives charge (Volts), current measures flow rate (Amperes), and resistance opposes flow (Ohms).',
    sourceRefs: ['DC Circuits & Kirchhoff Lecture Notes · Section 1'],
  },
  {
    id: 'ex_sample_04',
    kcId: 'kc_03',
    type: 'ordering',
    difficulty: 'intermediate',
    prompt:
      'Order the steps to find total current from a 12 V source connected to a 4 Ω and 12 Ω resistor in parallel.',
    data: {
      steps: [
        'Compute reciprocal sum: 1/R_eq = 1/4 + 1/12 = 4/12',
        'Invert to find equivalent resistance: R_eq = 3 Ω',
        'Apply Ohm’s Law to total circuit: I = 12 V / 3 Ω = 4 A',
      ],
    },
    explanation:
      'Parallel resistors combine via reciprocals first ($R_{eq} = 3\\text{ }\\Omega$), then Ohm’s Law yields total source current ($4\\text{ A}$).',
    sourceRefs: ['DC Circuits & Kirchhoff Lecture Notes · Section 2'],
  },
  {
    id: 'ex_sample_05',
    kcId: 'kc_03',
    type: 'find_mistake',
    difficulty: 'intermediate',
    prompt:
      'A student tried to calculate the equivalent resistance of two parallel 6 Ω resistors. Select the line that contains the mistake.',
    data: {
      flawedLines: [
        'Step 1: Both resistors share the same voltage across two nodes, so they are in parallel.',
        'Step 2: Apply the parallel formula: R_eq = 6 Ω + 6 Ω = 12 Ω.',
        'Step 3: Because resistance increased, total branch current decreases.',
      ],
      mistakeIndex: 1,
      correctedLine: 'Parallel resistance uses reciprocals: 1/R_eq = 1/6 + 1/6 = 2/6, so R_eq = 3 Ω.',
    },
    explanation:
      'Adding resistances directly ($R_1 + R_2$) applies to series circuits, not parallel circuits. Parallel paths always produce a smaller equivalent resistance.',
    sourceRefs: ['DC Circuits & Kirchhoff Lecture Notes · Section 2'],
  },
  {
    id: 'ex_sample_06',
    kcId: 'kc_04',
    type: 'explain_it',
    difficulty: 'intermediate',
    prompt:
      'Explain in your own words why Kirchhoff’s Current Law holds at any node in a steady DC circuit.',
    data: {
      expectedKeyPoints: [
        'Charge is conserved and cannot accumulate indefinitely at a node',
        'Total current entering a junction equals total current leaving the junction',
      ],
    },
    explanation:
      'Because electric charge cannot be created, destroyed, or continuously pile up at a wire junction in steady state, incoming charge per second must equal outgoing charge per second.',
    sourceRefs: ['DC Circuits & Kirchhoff Lecture Notes · Section 2'],
  },
];

export const SAMPLE_FLASHCARDS = [
  {
    id: 'fc_sample_01',
    kcId: 'kc_01',
    deckName: 'DC Circuits & Kirchhoff',
    front: 'What physical quantity does electric current ($I$) measure, and in what SI unit?',
    back: 'Current measures the rate of electric charge flow ($I = dQ/dt$), measured in Amperes (A).',
    sourceRef: 'DC Circuits & Kirchhoff Lecture Notes · Section 1',
    difficulty: 'basic' as const,
    dueNow: true,
  },
  {
    id: 'fc_sample_02',
    kcId: 'kc_02',
    deckName: 'DC Circuits & Kirchhoff',
    front: 'State Ohm’s Law and how to rearrange it to solve for current.',
    back: '$V = I \\cdot R$, so current is $I = V / R$.',
    sourceRef: 'DC Circuits & Kirchhoff Lecture Notes · Section 1',
    difficulty: 'basic' as const,
    dueNow: true,
  },
  {
    id: 'fc_sample_03',
    kcId: 'kc_03',
    deckName: 'DC Circuits & Kirchhoff',
    front: 'How does equivalent resistance compare to the smallest resistor in a parallel network?',
    back: 'Parallel $R_{eq}$ is always strictly smaller than the smallest individual branch resistor.',
    sourceRef: 'DC Circuits & Kirchhoff Lecture Notes · Section 2',
    difficulty: 'intermediate' as const,
    dueNow: true,
  },
  {
    id: 'fc_sample_04',
    kcId: 'kc_04',
    deckName: 'DC Circuits & Kirchhoff',
    front: 'What conservation principle underlies Kirchhoff’s Current Law (KCL)?',
    back: 'Conservation of electric charge: $\\sum I_{in} = \\sum I_{out}$ at any node.',
    sourceRef: 'DC Circuits & Kirchhoff Lecture Notes · Section 2',
    difficulty: 'intermediate' as const,
    dueNow: false,
  },
  {
    id: 'fc_sample_05',
    kcId: 'kc_05',
    deckName: 'DC Circuits & Kirchhoff',
    front: 'What conservation principle underlies Kirchhoff’s Voltage Law (KVL)?',
    back: 'Conservation of energy: the algebraic sum of voltage rises and drops around any closed loop is zero.',
    sourceRef: 'DC Circuits & Kirchhoff Lecture Notes · Section 2',
    difficulty: 'intermediate' as const,
    dueNow: false,
  },
];
