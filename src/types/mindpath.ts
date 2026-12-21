export type EducationLevel = 'secondary' | 'undergraduate' | 'postgraduate' | 'independent';
export type LearningPreference =
  | 'short_lessons'
  | 'detailed'
  | 'practice_heavy'
  | 'visual'
  | 'balanced';
export type ThemeMode = 'light' | 'dark';
export type DifficultyLevel = 'basic' | 'intermediate' | 'advanced';
export type MasteryStatus = 'unseen' | 'learning' | 'familiar' | 'proficient' | 'mastered';
export type ExerciseType =
  | 'multiple_choice'
  | 'fill_blank'
  | 'matching'
  | 'ordering'
  | 'find_mistake'
  | 'explain_it';
export type TutorMode =
  | 'explain'
  | 'deep_dive'
  | 'socratic'
  | 'worked_example'
  | 'misconception'
  | 'exam_prep';

export type NavSection =
  | 'dashboard'
  | 'courses'
  | 'planner'
  | 'flashcards'
  | 'practice'
  | 'tutor'
  | 'progress'
  | 'achievements'
  | 'materials'
  | 'settings';

export const BLUEPRINT_LIMITS = {
  MAX_ID_LEN: 128,
  MAX_DISPLAY_NAME: 120,
  MAX_SUBJECTS: 15,
  MAX_TITLE: 180,
  MAX_SUMMARY: 2000,
  MAX_CONTENT_CHUNK: 8000,
  MAX_COURSE_MATERIALS: 20,
  MAX_MODULES: 30,
  MAX_PREREQS: 20,
  MAX_SOURCE_REFS: 10,
  MAX_EXAM_TASKS: 120,
  MAX_TUTOR_MESSAGES: 60,
} as const;

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  educationLevel: EducationLevel;
  learningGoal?: string;
  subjects?: string[];
  learningPreference: LearningPreference;
  themePreference: ThemeMode;
  onboardingCompleted: boolean;
  seededSample: boolean;
  xp: number;
  level: number;
  streakDays: number;
  lastStudyDate?: string;
  dailyGoalMinutes: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudyMaterial {
  id: string;
  ownerId: string;
  title: string;
  folder: string;
  fileType: 'pdf' | 'image' | 'docx' | 'pptx' | 'txt' | 'pasted';
  status: 'processing' | 'ready' | 'error';
  errorMessage?: string;
  summary: string;
  chunkCount: number;
  courseIds: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MaterialChunk {
  id: string;
  ownerId: string;
  materialId: string;
  index: number;
  heading: string;
  pageOrSection: string;
  content: string;
  createdAt?: unknown;
}

export interface LessonOutline {
  id: string;
  title: string;
  summary: string;
  estimatedMinutes: number;
  kcIds: string[];
}

export interface CourseModule {
  id: string;
  title: string;
  objective: string;
  position: number;
  lessons: LessonOutline[];
}

export interface Course {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  subject: string;
  difficulty: DifficultyLevel;
  sourceType: 'material' | 'topic' | 'sample';
  materialIds: string[];
  examDate?: string;
  modules: CourseModule[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface KnowledgeComponent {
  id: string;
  ownerId: string;
  courseId: string;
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
  lastPracticedAt?: string;
  nextReviewAt?: string;
  updatedAt?: unknown;
}

export interface VisualAidSpec {
  title: string;
  caption: string;
  nodes: Array<{ id: string; label: string; detail: string }>;
  edges: Array<{ from: string; to: string; label: string }>;
}

export interface LessonContent {
  id: string;
  ownerId: string;
  courseId: string;
  moduleId: string;
  title: string;
  difficulty: DifficultyLevel;
  estimatedMinutes: number;
  learningObjective: string;
  introduction: string;
  coreExplanation: string;
  workedExample: string;
  visualAid?: VisualAidSpec;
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
  completed: boolean;
  checkPassed: boolean;
  updatedAt?: unknown;
}

export interface ExerciseDataPayload {
  options?: string[];
  correctAnswer?: string;
  blanksAnswer?: string;
  pairs?: Array<{ left: string; right: string }>;
  steps?: string[];
  flawedLines?: string[];
  mistakeIndex?: number;
  correctedLine?: string;
  expectedKeyPoints?: string[];
}

export interface Exercise {
  id: string;
  ownerId: string;
  courseId: string;
  kcId: string;
  type: ExerciseType;
  difficulty: DifficultyLevel;
  prompt: string;
  data: ExerciseDataPayload;
  explanation: string;
  sourceRefs: string[];
  qaVerified: boolean;
  qaNotes?: string;
  reported: boolean;
  savedToRevision: boolean;
  createdAt?: unknown;
}

export interface Flashcard {
  id: string;
  ownerId: string;
  courseId: string;
  kcId: string;
  deckName: string;
  front: string;
  back: string;
  sourceRef?: string;
  difficulty: DifficultyLevel;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  nextReviewAt: string;
  lastRating?: 'again' | 'hard' | 'good' | 'easy';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PracticeAttempt {
  id: string;
  ownerId: string;
  courseId: string;
  kcId: string;
  exerciseId: string;
  exerciseType: string;
  isCorrect: boolean;
  score: number;
  xpAwarded: number;
  feedback: string;
  createdAt?: unknown;
}

export interface TopicPriority {
  kcId: string;
  topicName: string;
  priorityLevel: 'high' | 'medium' | 'low';
  priorityReason: string;
  targetMinutes: number;
}

export interface StudyTask {
  id: string;
  date: string;
  title: string;
  taskType:
    | 'lesson'
    | 'weak_practice'
    | 'flashcards'
    | 'mixed_quiz'
    | 'mock_exam'
    | 'rest_buffer'
    | 'final_revision';
  kcId: string;
  estimatedMinutes: number;
  completed: boolean;
}

export interface MockExamReport {
  id: string;
  completedAt: string;
  scorePercent: number;
  timeSpentSeconds: number;
  totalQuestions: number;
  correctCount: number;
  weakestKcNames: string[];
  strongestKcNames: string[];
  summaryNote: string;
}

export interface ExamPlan {
  id: string;
  ownerId: string;
  title: string;
  courseId: string;
  subject: string;
  examDate: string;
  dailyMinutes: number;
  syllabusNotes: string;
  topicPriorities: TopicPriority[];
  tasks: StudyTask[];
  mockReports: MockExamReport[];
  updatedAt?: unknown;
}

export interface TutorMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  createdAt: string;
}

export interface TutorThread {
  id: string;
  ownerId: string;
  courseId: string;
  lessonId: string;
  kcId: string;
  title: string;
  mode: TutorMode;
  messages: TutorMessage[];
  updatedAt?: unknown;
}

export interface AchievementRecord {
  id: string;
  ownerId: string;
  key: string;
  title: string;
  description: string;
  earnedAt?: unknown;
}

export interface AdaptiveRecommendation {
  kind: 'remediation' | 'prerequisite_gap' | 'delayed_recall' | 'new_learning' | 'mixed_practice';
  courseId: string;
  courseTitle: string;
  kcId: string;
  kcName: string;
  masteryScore: number;
  actionLabel: string;
  reason: string;
  priorityScore: number;
  prerequisiteBlockerName?: string;
}
