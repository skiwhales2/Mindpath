import type {
  AchievementRecord,
  Course,
  ExamPlan,
  Exercise,
  Flashcard,
  KnowledgeComponent,
  LessonContent,
  PracticeAttempt,
  StudyMaterial,
  TutorThread,
  UserProfile,
} from '../types/mindpath';

export interface OfflineWorkspaceSnapshot {
  savedAt: string;
  profile: UserProfile;
  materials: StudyMaterial[];
  courses: Course[];
  kcsByCourse: Record<string, KnowledgeComponent[]>;
  lessonsByCourse: Record<string, Record<string, LessonContent>>;
  exercises: Exercise[];
  flashcards: Flashcard[];
  attempts: PracticeAttempt[];
  examPlans: ExamPlan[];
  tutorThreads: TutorThread[];
  achievements: AchievementRecord[];
}

const KEY_PREFIX = 'mindpath_offline_v1_';

function storageKey(uid: string): string {
  return `${KEY_PREFIX}${uid}`;
}

export function saveOfflineSnapshot(uid: string, snapshot: Omit<OfflineWorkspaceSnapshot, 'savedAt'>): void {
  if (!uid || typeof window === 'undefined' || !window.localStorage) return;
  const payload: OfflineWorkspaceSnapshot = {
    ...snapshot,
    savedAt: new Date().toISOString(),
  };

  try {
    window.localStorage.setItem(storageKey(uid), JSON.stringify(payload));
  } catch {
    // Storage quota guard: retry with compact core study data (lessons + flashcards + courses)
    try {
      const compact: OfflineWorkspaceSnapshot = {
        ...payload,
        exercises: payload.exercises.slice(0, 40),
        attempts: payload.attempts.slice(0, 40),
        tutorThreads: payload.tutorThreads.slice(0, 10),
        materials: payload.materials.map((m) => ({ ...m })),
      };
      window.localStorage.setItem(storageKey(uid), JSON.stringify(compact));
    } catch {
      // Ignore quota failures so online studying is never interrupted
    }
  }
}

export function loadOfflineSnapshot(uid: string): OfflineWorkspaceSnapshot | null {
  if (!uid || typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(storageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineWorkspaceSnapshot>;
    if (!parsed || !parsed.profile || !Array.isArray(parsed.courses)) return null;
    return {
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : '',
      profile: parsed.profile,
      materials: Array.isArray(parsed.materials) ? parsed.materials : [],
      courses: parsed.courses,
      kcsByCourse: parsed.kcsByCourse || {},
      lessonsByCourse: parsed.lessonsByCourse || {},
      exercises: Array.isArray(parsed.exercises) ? parsed.exercises : [],
      flashcards: Array.isArray(parsed.flashcards) ? parsed.flashcards : [],
      attempts: Array.isArray(parsed.attempts) ? parsed.attempts : [],
      examPlans: Array.isArray(parsed.examPlans) ? parsed.examPlans : [],
      tutorThreads: Array.isArray(parsed.tutorThreads) ? parsed.tutorThreads : [],
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
    };
  } catch {
    return null;
  }
}

export function clearOfflineSnapshot(uid: string): void {
  if (!uid || typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(storageKey(uid));
  } catch {
    // Ignore storage access failures
  }
}
