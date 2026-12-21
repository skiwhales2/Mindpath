import { auth } from './firebase';
import type {
  Course,
  DifficultyLevel,
  ExerciseType,
  KnowledgeComponent,
  LessonContent,
  StudyTask,
  TopicPriority,
  TutorMode,
} from '../types/mindpath';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to run AI study operations.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function resolveApiUrl(path: string): string {
  if (!API_BASE_URL) return path;
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

function assertOnlineForAi(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'You’re offline right now. Cached lessons and flashcards still work, and AI features will resume once you reconnect.',
    );
  }
}

async function postJson<T>(url: string, body: unknown, retries = 1): Promise<T> {
  assertOnlineForAi();
  const targetUrl = resolveApiUrl(url);
  for (let attempt = 0; attempt <= retries; attempt++) {
    const headers = await getAuthHeaders();
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 48_000);

    let res: Response;
    try {
      res = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (err) {
      window.clearTimeout(timeoutId);
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('The AI service timed out while generating. Please try again.');
      }
      if (attempt < retries) {
        await sleep(1000);
        continue;
      }
      throw err;
    }
    window.clearTimeout(timeoutId);

    if (res.ok) {
      return (await res.json()) as T;
    }

    const rawText = await res.text().catch(() => '');
    let parsedError = '';
    try {
      const parsed = JSON.parse(rawText) as { error?: string };
      if (parsed?.error) parsedError = parsed.error;
    } catch {
      // Non-JSON proxy response (e.g. 502/504 HTML)
    }

    const isTransient = res.status === 502 || res.status === 503 || res.status === 504;
    if (isTransient && attempt < retries) {
      await sleep(1000);
      continue;
    }

    if (parsedError) {
      throw new Error(parsedError);
    }
    if (res.status === 429) {
      throw new Error('AI rate limit reached. Please wait a few seconds and try again.');
    }
    if (res.status === 502 || res.status === 504) {
      throw new Error('The AI service timed out while generating. Please try again.');
    }
    throw new Error(`Request failed with status ${res.status}`);
  }
  throw new Error('Request failed after retries.');
}

export async function ingestStudyMaterial(params: {
  title: string;
  fileType: 'pdf' | 'image' | 'docx' | 'pptx' | 'txt' | 'pasted';
  mimeType?: string;
  base64Data?: string;
  rawText?: string;
}): Promise<{
  summary: string;
  chunks: Array<{ index: number; heading: string; pageOrSection: string; content: string }>;
}> {
  return postJson('/api/ingest', params);
}

export async function generateCourseCurriculum(params: {
  mode: 'material' | 'topic';
  topic?: string;
  educationLevel: string;
  learningGoal: string;
  depth: 'overview' | 'balanced' | 'comprehensive';
  examDate?: string;
  chunks?: Array<{
    materialTitle: string;
    heading: string;
    pageOrSection: string;
    content: string;
  }>;
}): Promise<{
  title: string;
  description: string;
  subject: string;
  difficulty: DifficultyLevel;
  warnings: string[];
  modules: Course['modules'];
  kcs: Array<{
    id: string;
    code: string;
    name: string;
    description: string;
    learningObjective: string;
    prerequisiteKcIds: string[];
    sourceRefs: string[];
    difficulty: DifficultyLevel;
  }>;
}> {
  return postJson('/api/courses/generate', params);
}

export async function generateLessonContent(params: {
  courseTitle: string;
  subject: string;
  moduleTitle: string;
  lessonTitle: string;
  lessonSummary: string;
  difficulty: DifficultyLevel;
  educationLevel: string;
  kcs: Array<{ id: string; name: string; description: string }>;
  sourceChunks?: Array<{ materialTitle: string; pageOrSection: string; content: string }>;
}): Promise<
  Omit<
    LessonContent,
    'id' | 'ownerId' | 'courseId' | 'moduleId' | 'title' | 'difficulty' | 'kcIds' | 'completed' | 'checkPassed' | 'updatedAt'
  >
> {
  return postJson('/api/lessons/generate', params);
}

export interface GeneratedExercisePayload {
  type: ExerciseType;
  difficulty: DifficultyLevel;
  prompt: string;
  options?: string[];
  correctAnswer?: string;
  blanksAnswer?: string;
  pairs?: Array<{ left: string; right: string }>;
  steps?: string[];
  flawedLines?: string[];
  mistakeIndex?: number;
  correctedLine?: string;
  expectedKeyPoints?: string[];
  explanation: string;
  sourceRefs: string[];
  qaVerified: boolean;
  qaNotes?: string;
}

export async function generateValidatedExercises(params: {
  courseTitle: string;
  subject: string;
  kc: Pick<KnowledgeComponent, 'id' | 'name' | 'description' | 'learningObjective'>;
  difficulty: DifficultyLevel;
  requestedTypes?: ExerciseType[];
  sourceChunks?: Array<{ materialTitle: string; pageOrSection: string; content: string }>;
  count?: number;
}): Promise<{
  exercises: GeneratedExercisePayload[];
  rejectedCount: number;
  flashcards: Array<{ front: string; back: string; sourceRef: string }>;
}> {
  return postJson('/api/exercises/generate', params);
}

export async function gradeExplainItAnswer(params: {
  exercisePrompt: string;
  expectedKeyPoints: string[];
  studentAnswer: string;
  kcName: string;
  educationLevel: string;
}): Promise<{
  isCorrect: boolean;
  score: number;
  explanationScore: number;
  feedback: string;
  missingConcepts: string[];
  followUpTip: string;
}> {
  return postJson('/api/exercises/grade', params);
}

export interface TutorCourseOutlinePayload {
  description?: string;
  modules: Array<{
    title: string;
    objective: string;
    lessons: Array<{
      id: string;
      title: string;
      summary: string;
      isGenerated: boolean;
    }>;
  }>;
  kcs: Array<{
    code: string;
    name: string;
    learningObjective: string;
    masteryScore: number;
  }>;
}

export interface TutorLessonContentPayload {
  title: string;
  difficulty: DifficultyLevel;
  learningObjective: string;
  introduction: string;
  coreExplanation: string;
  workedExample: string;
  visualAid?: {
    title: string;
    caption: string;
    nodes: Array<{ label: string; detail: string }>;
  };
  misconceptions: string[];
  knowledgeCheck?: {
    prompt: string;
    options: string[];
    correctAnswer: string;
    explanation: string;
  };
  summary: string;
  sourceRefs: string[];
}

export async function streamTutorReply(
  params: {
    mode: TutorMode;
    courseTitle: string;
    courseOutline?: TutorCourseOutlinePayload;
    lessonTitle?: string;
    lessonContent?: TutorLessonContentPayload;
    generatedLessons?: TutorLessonContentPayload[];
    kcName?: string;
    kcMastery?: number;
    sourceChunks?: Array<{ materialTitle: string; pageOrSection: string; content: string }>;
    history: Array<{ role: 'user' | 'model'; content: string }>;
    message: string;
  },
  onDelta: (textChunk: string) => void,
): Promise<void> {
  assertOnlineForAi();
  const headers = await getAuthHeaders();
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 45_000);

  let res: Response;
  try {
    res = await fetch(resolveApiUrl('/api/tutor/chat'), {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
      signal: controller.signal,
    });
  } catch (err) {
    window.clearTimeout(timeoutId);
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Tutor request timed out. Please try again.');
    }
    throw err;
  }
  window.clearTimeout(timeoutId);

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Tutor request failed (${res.status})`);
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error('Streaming response unavailable.');
  }

  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonText = trimmed.slice('data:'.length).trim();
      if (!jsonText) continue;
      const parsed = JSON.parse(jsonText) as {
        delta?: string;
        done?: boolean;
        error?: string;
      };
      if (parsed.error) {
        throw new Error(parsed.error);
      }
      if (parsed.delta) {
        onDelta(parsed.delta);
      }
    }
  }
}

export async function generateExamPlanSchedule(params: {
  title: string;
  subject: string;
  courseTitle: string;
  examDate: string;
  todayDate: string;
  dailyMinutes: number;
  syllabusNotes: string;
  kcs: Array<{
    id: string;
    name: string;
    masteryScore: number;
    prerequisiteKcIds: string[];
  }>;
}): Promise<{
  topicPriorities: TopicPriority[];
  tasks: StudyTask[];
}> {
  return postJson('/api/exams/plan', params);
}

export interface MockQuestion {
  id: string;
  kcId: string;
  kcName: string;
  type: 'multiple_choice' | 'fill_blank' | 'explain_it';
  prompt: string;
  options?: string[];
  correctAnswer?: string;
  expectedKeyPoints?: string[];
  explanation: string;
}

export async function generateMockExam(params: {
  courseTitle: string;
  subject: string;
  difficulty: DifficultyLevel;
  kcs: Array<{ id: string; name: string; masteryScore: number }>;
  questionCount?: number;
  sourceChunks?: Array<{ materialTitle: string; pageOrSection: string; content: string }>;
}): Promise<{ questions: MockQuestion[] }> {
  return postJson('/api/exams/mock', params);
}
