import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { computeLevelFromXp } from './mastery';
import {
  SAMPLE_CHUNKS,
  SAMPLE_COURSE_ID,
  SAMPLE_EXERCISES,
  SAMPLE_FLASHCARDS,
  SAMPLE_KCS,
  SAMPLE_LESSONS,
  SAMPLE_MATERIAL,
  SAMPLE_MATERIAL_ID,
  SAMPLE_MODULES,
} from './sampleData';
import type {
  AchievementRecord,
  Course,
  ExamPlan,
  Exercise,
  Flashcard,
  KnowledgeComponent,
  LessonContent,
  MaterialChunk,
  PracticeAttempt,
  StudyMaterial,
  ThemeMode,
  TutorThread,
  UserProfile,
} from '../types/mindpath';

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null) {
      out[k] = v;
    }
  }
  return out as T;
}

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export async function getOrCreateUserProfile(params: {
  uid: string;
  displayName: string;
  email?: string | null;
  defaultTheme?: ThemeMode;
}): Promise<UserProfile> {
  const path = `users/${params.uid}`;
  try {
    const ref = doc(db, 'users', params.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const newProfile: UserProfile = {
      uid: params.uid,
      displayName: (params.displayName || 'MindPath Learner').slice(0, 120),
      ...(params.email ? { email: params.email.slice(0, 200) } : {}),
      educationLevel: 'undergraduate',
      learningGoal: 'Master core concepts and prepare for assessments',
      subjects: ['Electrical Engineering', 'Mathematics'],
      learningPreference: 'balanced',
      themePreference: params.defaultTheme || 'light',
      onboardingCompleted: false,
      seededSample: false,
      xp: 0,
      level: 1,
      streakDays: 1,
      lastStudyDate: new Date().toISOString().slice(0, 10),
      dailyGoalMinutes: 20,
    };
    await setDoc(
      ref,
      stripUndefined({
        ...newProfile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    return newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserOnboardingOrPreferences(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      | 'displayName'
      | 'educationLevel'
      | 'learningGoal'
      | 'subjects'
      | 'learningPreference'
      | 'themePreference'
      | 'onboardingCompleted'
      | 'dailyGoalMinutes'
    >
  >,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(
      doc(db, 'users', uid),
      stripUndefined({
        ...updates,
        ...(updates.subjects ? { subjects: updates.subjects.slice(0, 15) } : {}),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function awardStudyXpAndStreak(
  uid: string,
  currentProfile: UserProfile,
  xpDelta: number,
): Promise<{ xp: number; level: number; streakDays: number; lastStudyDate: string }> {
  const path = `users/${uid}`;
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

  let nextStreak = currentProfile.streakDays || 1;
  if (currentProfile.lastStudyDate === yesterday) {
    nextStreak += 1;
  } else if (currentProfile.lastStudyDate && currentProfile.lastStudyDate !== today) {
    nextStreak = 1;
  }

  const nextXp = Math.max(0, (currentProfile.xp || 0) + Math.max(0, xpDelta));
  const nextLevel = computeLevelFromXp(nextXp);

  try {
    await updateDoc(doc(db, 'users', uid), {
      xp: nextXp,
      level: nextLevel,
      streakDays: nextStreak,
      lastStudyDate: today,
      updatedAt: serverTimestamp(),
    });
    return { xp: nextXp, level: nextLevel, streakDays: nextStreak, lastStudyDate: today };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function seedSampleCourseIfNeeded(profile: UserProfile): Promise<boolean> {
  if (profile.seededSample) return false;
  const uid = profile.uid;
  try {
    // Check if already created previously
    const existingCourse = await getDoc(
      doc(db, 'users', uid, 'courses', SAMPLE_COURSE_ID),
    );
    if (!existingCourse.exists()) {
      // 1. Create parent material and course first so subcollection exists() checks pass
      await setDoc(doc(db, 'users', uid, 'materials', SAMPLE_MATERIAL_ID), {
        ownerId: uid,
        title: SAMPLE_MATERIAL.title,
        folder: SAMPLE_MATERIAL.folder,
        fileType: SAMPLE_MATERIAL.fileType,
        status: SAMPLE_MATERIAL.status,
        summary: SAMPLE_MATERIAL.summary,
        chunkCount: SAMPLE_MATERIAL.chunkCount,
        courseIds: SAMPLE_MATERIAL.courseIds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const examDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
      await setDoc(doc(db, 'users', uid, 'courses', SAMPLE_COURSE_ID), {
        ownerId: uid,
        title: 'Electrical Engineering: DC Circuits & Kirchhoff’s Laws',
        description:
          'Master foundational DC circuit analysis from Ohm’s Law to multi-loop Kirchhoff systems with worked examples and adaptive practice.',
        subject: 'Electrical Engineering',
        difficulty: 'intermediate',
        sourceType: 'sample',
        materialIds: [SAMPLE_MATERIAL_ID],
        examDate,
        modules: SAMPLE_MODULES,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // 2. Batch subcollections & related records
      const batch = writeBatch(db);
      for (const ch of SAMPLE_CHUNKS) {
        batch.set(
          doc(db, 'users', uid, 'materials', SAMPLE_MATERIAL_ID, 'chunks', ch.id),
          {
            ownerId: uid,
            materialId: SAMPLE_MATERIAL_ID,
            index: ch.index,
            heading: ch.heading,
            pageOrSection: ch.pageOrSection,
            content: ch.content,
            createdAt: serverTimestamp(),
          },
        );
      }

      for (const kc of SAMPLE_KCS) {
        batch.set(doc(db, 'users', uid, 'courses', SAMPLE_COURSE_ID, 'kcs', kc.id), {
          ownerId: uid,
          courseId: SAMPLE_COURSE_ID,
          code: kc.code,
          name: kc.name,
          description: kc.description,
          learningObjective: kc.learningObjective,
          prerequisiteKcIds: kc.prerequisiteKcIds,
          sourceRefs: kc.sourceRefs,
          difficulty: kc.difficulty,
          masteryScore: kc.masteryScore,
          masteryStatus: kc.masteryStatus,
          accuracy: kc.accuracy,
          consistency: kc.consistency,
          delayedRecall: kc.delayedRecall,
          difficultyScore: kc.difficultyScore,
          explanationScore: kc.explanationScore,
          attemptsCount: kc.attemptsCount,
          updatedAt: serverTimestamp(),
        });
      }

      for (const les of SAMPLE_LESSONS) {
        batch.set(doc(db, 'users', uid, 'courses', SAMPLE_COURSE_ID, 'lessons', les.id), {
          ownerId: uid,
          courseId: SAMPLE_COURSE_ID,
          moduleId: les.moduleId,
          title: les.title,
          difficulty: les.difficulty,
          estimatedMinutes: les.estimatedMinutes,
          learningObjective: les.learningObjective,
          introduction: les.introduction,
          coreExplanation: les.coreExplanation,
          workedExample: les.workedExample,
          visualAid: les.visualAid,
          misconceptions: les.misconceptions,
          knowledgeCheck: les.knowledgeCheck,
          summary: les.summary,
          kcIds: les.kcIds,
          sourceRefs: les.sourceRefs,
          completed: false,
          checkPassed: false,
          updatedAt: serverTimestamp(),
        });
      }

      for (const ex of SAMPLE_EXERCISES) {
        batch.set(doc(db, 'users', uid, 'exercises', ex.id), {
          ownerId: uid,
          courseId: SAMPLE_COURSE_ID,
          kcId: ex.kcId,
          type: ex.type,
          difficulty: ex.difficulty,
          prompt: ex.prompt,
          data: ex.data,
          explanation: ex.explanation,
          sourceRefs: ex.sourceRefs,
          qaVerified: true,
          qaNotes: 'Verified sample exercise',
          reported: false,
          savedToRevision: false,
          createdAt: serverTimestamp(),
        });
      }

      const nowIso = new Date().toISOString();
      const futureIso = new Date(Date.now() + 2 * 86400000).toISOString();
      for (const fc of SAMPLE_FLASHCARDS) {
        batch.set(doc(db, 'users', uid, 'flashcards', fc.id), {
          ownerId: uid,
          courseId: SAMPLE_COURSE_ID,
          kcId: fc.kcId,
          deckName: fc.deckName,
          front: fc.front,
          back: fc.back,
          sourceRef: fc.sourceRef,
          difficulty: fc.difficulty,
          easeFactor: 2.5,
          intervalDays: fc.dueNow ? 0 : 2,
          repetitions: fc.dueNow ? 0 : 1,
          nextReviewAt: fc.dueNow ? nowIso : futureIso,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
    }

    await updateDoc(doc(db, 'users', uid), {
      seededSample: true,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/courses/${SAMPLE_COURSE_ID}`);
  }
}

export async function loadAllWorkspaceData(uid: string): Promise<{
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
}> {
  try {
    const [matSnap, courseSnap, exSnap, fcSnap, attSnap, examSnap, tutorSnap, achSnap] =
      await Promise.all([
        getDocs(
          query(
            collection(db, 'users', uid, 'materials'),
            where('ownerId', '==', uid),
            limit(50),
          ),
        ),
        getDocs(
          query(
            collection(db, 'users', uid, 'courses'),
            where('ownerId', '==', uid),
            limit(30),
          ),
        ),
        getDocs(
          query(
            collection(db, 'users', uid, 'exercises'),
            where('ownerId', '==', uid),
            limit(120),
          ),
        ),
        getDocs(
          query(
            collection(db, 'users', uid, 'flashcards'),
            where('ownerId', '==', uid),
            limit(150),
          ),
        ),
        getDocs(
          query(
            collection(db, 'users', uid, 'attempts'),
            where('ownerId', '==', uid),
            limit(150),
          ),
        ),
        getDocs(
          query(
            collection(db, 'users', uid, 'examPlans'),
            where('ownerId', '==', uid),
            limit(25),
          ),
        ),
        getDocs(
          query(
            collection(db, 'users', uid, 'tutorThreads'),
            where('ownerId', '==', uid),
            limit(40),
          ),
        ),
        getDocs(
          query(
            collection(db, 'users', uid, 'achievements'),
            where('ownerId', '==', uid),
            limit(30),
          ),
        ),
      ]);

    const courses: Course[] = courseSnap.docs.map((d) => ({
      ...(d.data() as Omit<Course, 'id'>),
      id: d.id,
    }));

    const kcsByCourse: Record<string, KnowledgeComponent[]> = {};
    const lessonsByCourse: Record<string, Record<string, LessonContent>> = {};

    await Promise.all(
      courses.map(async (course) => {
        const [kcSnap, lesSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'users', uid, 'courses', course.id, 'kcs'),
              where('ownerId', '==', uid),
              limit(60),
            ),
          ),
          getDocs(
            query(
              collection(db, 'users', uid, 'courses', course.id, 'lessons'),
              where('ownerId', '==', uid),
              limit(60),
            ),
          ),
        ]);

        kcsByCourse[course.id] = kcSnap.docs
          .map((d) => ({ ...(d.data() as Omit<KnowledgeComponent, 'id'>), id: d.id }))
          .sort((a, b) => a.code.localeCompare(b.code));

        const lessonMap: Record<string, LessonContent> = {};
        for (const lDoc of lesSnap.docs) {
          lessonMap[lDoc.id] = {
            ...(lDoc.data() as Omit<LessonContent, 'id'>),
            id: lDoc.id,
          };
        }
        lessonsByCourse[course.id] = lessonMap;
      }),
    );

    return {
      materials: matSnap.docs.map((d) => ({
        ...(d.data() as Omit<StudyMaterial, 'id'>),
        id: d.id,
      })),
      courses,
      kcsByCourse,
      lessonsByCourse,
      exercises: exSnap.docs.map((d) => ({
        ...(d.data() as Omit<Exercise, 'id'>),
        id: d.id,
      })),
      flashcards: fcSnap.docs.map((d) => ({
        ...(d.data() as Omit<Flashcard, 'id'>),
        id: d.id,
      })),
      attempts: attSnap.docs.map((d) => ({
        ...(d.data() as Omit<PracticeAttempt, 'id'>),
        id: d.id,
      })),
      examPlans: examSnap.docs.map((d) => ({
        ...(d.data() as Omit<ExamPlan, 'id'>),
        id: d.id,
      })),
      tutorThreads: tutorSnap.docs.map((d) => ({
        ...(d.data() as Omit<TutorThread, 'id'>),
        id: d.id,
      })),
      achievements: achSnap.docs.map((d) => ({
        ...(d.data() as Omit<AchievementRecord, 'id'>),
        id: d.id,
      })),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}`);
  }
}

export async function saveMaterialAndChunks(
  uid: string,
  material: Omit<StudyMaterial, 'ownerId' | 'createdAt' | 'updatedAt'>,
  chunks: Array<{ index: number; heading: string; pageOrSection: string; content: string }>,
): Promise<StudyMaterial> {
  const path = `users/${uid}/materials/${material.id}`;
  try {
    const docPayload = stripUndefined({
      ownerId: uid,
      title: material.title.slice(0, 200),
      folder: material.folder.slice(0, 80),
      fileType: material.fileType,
      status: material.status,
      errorMessage: material.errorMessage?.slice(0, 500),
      summary: material.summary.slice(0, 2000),
      chunkCount: chunks.length,
      courseIds: material.courseIds.slice(0, 20),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users', uid, 'materials', material.id), docPayload);

    const batch = writeBatch(db);
    for (const ch of chunks) {
      const chunkId = `chunk_${ch.index + 1}`;
      batch.set(doc(db, 'users', uid, 'materials', material.id, 'chunks', chunkId), {
        ownerId: uid,
        materialId: material.id,
        index: ch.index,
        heading: ch.heading.slice(0, 200),
        pageOrSection: ch.pageOrSection.slice(0, 80),
        content: ch.content.slice(0, 8000),
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();

    return {
      ...material,
      ownerId: uid,
      chunkCount: chunks.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadMaterialChunks(
  uid: string,
  materialIds: string[],
): Promise<Array<MaterialChunk & { materialTitle?: string }>> {
  if (materialIds.length === 0) return [];
  try {
    const allChunks: MaterialChunk[] = [];
    for (const matId of materialIds.slice(0, 5)) {
      const snap = await getDocs(
        query(
          collection(db, 'users', uid, 'materials', matId, 'chunks'),
          where('ownerId', '==', uid),
          limit(20),
        ),
      );
      for (const d of snap.docs) {
        allChunks.push({ ...(d.data() as Omit<MaterialChunk, 'id'>), id: d.id });
      }
    }
    return allChunks.sort((a, b) => a.index - b.index);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/materials`);
  }
}

export async function deleteMaterialRecord(uid: string, materialId: string): Promise<void> {
  const path = `users/${uid}/materials/${materialId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'materials', materialId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createCourseWithKcs(
  uid: string,
  course: Omit<Course, 'ownerId' | 'createdAt' | 'updatedAt'>,
  kcs: Array<{
    id: string;
    code: string;
    name: string;
    description: string;
    learningObjective: string;
    prerequisiteKcIds: string[];
    sourceRefs: string[];
    difficulty: KnowledgeComponent['difficulty'];
  }>,
): Promise<{ course: Course; kcs: KnowledgeComponent[] }> {
  const path = `users/${uid}/courses/${course.id}`;
  try {
    const coursePayload = stripUndefined({
      ownerId: uid,
      title: (course.title.trim() || 'Custom Course').slice(0, 180),
      description: (course.description || '').slice(0, 1500),
      subject: (course.subject.trim() || 'General').slice(0, 100),
      difficulty: course.difficulty,
      sourceType: course.sourceType,
      materialIds: course.materialIds.slice(0, 20),
      examDate: course.examDate ? course.examDate.slice(0, 32) : undefined,
      modules: course.modules.slice(0, 30),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const courseRef = doc(db, 'users', uid, 'courses', course.id);
    await setDoc(courseRef, coursePayload);

    const batch = writeBatch(db);
    const createdKcs: KnowledgeComponent[] = [];
    for (const kc of kcs) {
      const safeKcId =
        kc.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || makeId('kc');
      const kcFirestoreDoc = {
        ownerId: uid,
        courseId: course.id,
        code: (kc.code.trim() || 'KC').slice(0, 32),
        name: (kc.name.trim() || 'Core Concept').slice(0, 180),
        description: (kc.description || '').slice(0, 1000),
        learningObjective: (kc.learningObjective || '').slice(0, 500),
        prerequisiteKcIds: (kc.prerequisiteKcIds || []).slice(0, 20),
        sourceRefs: (kc.sourceRefs || []).slice(0, 10),
        difficulty: kc.difficulty,
        masteryScore: 0,
        masteryStatus: 'unseen' as const,
        accuracy: 0,
        consistency: 0,
        delayedRecall: 0,
        difficultyScore: 0,
        explanationScore: 0,
        attemptsCount: 0,
      };
      createdKcs.push({ id: safeKcId, ...kcFirestoreDoc });
      batch.set(doc(db, 'users', uid, 'courses', course.id, 'kcs', safeKcId), {
        ...kcFirestoreDoc,
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (batchErr) {
      await deleteDoc(courseRef).catch(() => undefined);
      throw batchErr;
    }

    return {
      course: { ...course, ownerId: uid },
      kcs: createdKcs,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCourseOutline(
  uid: string,
  courseId: string,
  updates: Pick<Course, 'title' | 'description' | 'subject' | 'difficulty' | 'modules'> & {
    examDate?: string;
  },
): Promise<void> {
  const path = `users/${uid}/courses/${courseId}`;
  try {
    await updateDoc(
      doc(db, 'users', uid, 'courses', courseId),
      stripUndefined({
        title: updates.title.slice(0, 180),
        description: updates.description.slice(0, 1500),
        subject: updates.subject.slice(0, 100),
        difficulty: updates.difficulty,
        modules: updates.modules.slice(0, 30),
        examDate: updates.examDate ? updates.examDate.slice(0, 32) : undefined,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCourseRecord(uid: string, courseId: string): Promise<void> {
  const path = `users/${uid}/courses/${courseId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'courses', courseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveLessonContent(
  uid: string,
  lesson: Omit<LessonContent, 'ownerId' | 'updatedAt'>,
): Promise<LessonContent> {
  const path = `users/${uid}/courses/${lesson.courseId}/lessons/${lesson.id}`;
  try {
    const payload = stripUndefined({
      ownerId: uid,
      courseId: lesson.courseId,
      moduleId: (lesson.moduleId || 'mod_1').slice(0, 128),
      title: (lesson.title.trim() || 'Lesson').slice(0, 200),
      difficulty: lesson.difficulty,
      estimatedMinutes: Math.max(1, Math.min(120, Math.round(lesson.estimatedMinutes || 8))),
      learningObjective: (lesson.learningObjective || '').slice(0, 500),
      introduction: (lesson.introduction || '').slice(0, 4000),
      coreExplanation: (lesson.coreExplanation || '').slice(0, 12000),
      workedExample: (lesson.workedExample || '').slice(0, 6000),
      visualAid: lesson.visualAid,
      misconceptions: (lesson.misconceptions || []).slice(0, 10),
      knowledgeCheck: lesson.knowledgeCheck,
      summary: (lesson.summary || '').slice(0, 3000),
      kcIds: (lesson.kcIds || []).slice(0, 15),
      sourceRefs: (lesson.sourceRefs || []).slice(0, 10),
      completed: lesson.completed,
      checkPassed: lesson.checkPassed,
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users', uid, 'courses', lesson.courseId, 'lessons', lesson.id), payload);
    return { ...lesson, ownerId: uid };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function markLessonCompleted(
  uid: string,
  courseId: string,
  lessonId: string,
  checkPassed: boolean,
): Promise<void> {
  const path = `users/${uid}/courses/${courseId}/lessons/${lessonId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'courses', courseId, 'lessons', lessonId), {
      completed: true,
      checkPassed,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateKcMasteryRecord(
  uid: string,
  courseId: string,
  kcId: string,
  updates: Partial<KnowledgeComponent>,
): Promise<void> {
  const path = `users/${uid}/courses/${courseId}/kcs/${kcId}`;
  try {
    await updateDoc(
      doc(db, 'users', uid, 'courses', courseId, 'kcs', kcId),
      stripUndefined({
        ...updates,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveExerciseRecord(
  uid: string,
  exercise: Omit<Exercise, 'ownerId' | 'createdAt'>,
): Promise<Exercise> {
  const path = `users/${uid}/exercises/${exercise.id}`;
  try {
    const payload = stripUndefined({
      ownerId: uid,
      courseId: exercise.courseId,
      kcId: exercise.kcId,
      type: exercise.type,
      difficulty: exercise.difficulty,
      prompt: (exercise.prompt.trim() || 'Practice question').slice(0, 3000),
      data: exercise.data,
      explanation: (exercise.explanation || '').slice(0, 3000),
      sourceRefs: exercise.sourceRefs.slice(0, 10),
      qaVerified: exercise.qaVerified,
      qaNotes: exercise.qaNotes?.slice(0, 500),
      reported: exercise.reported,
      savedToRevision: exercise.savedToRevision,
      createdAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users', uid, 'exercises', exercise.id), payload);
    return { ...exercise, ownerId: uid };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateExerciseFlags(
  uid: string,
  exerciseId: string,
  updates: Partial<Pick<Exercise, 'reported' | 'savedToRevision' | 'qaVerified' | 'qaNotes'>>,
): Promise<void> {
  const path = `users/${uid}/exercises/${exerciseId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'exercises', exerciseId), stripUndefined(updates));
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteExerciseRecord(uid: string, exerciseId: string): Promise<void> {
  const path = `users/${uid}/exercises/${exerciseId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'exercises', exerciseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function savePracticeAttempt(
  uid: string,
  attempt: Omit<PracticeAttempt, 'ownerId' | 'createdAt'>,
): Promise<PracticeAttempt> {
  const path = `users/${uid}/attempts/${attempt.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'attempts', attempt.id), {
      ownerId: uid,
      courseId: attempt.courseId,
      kcId: attempt.kcId,
      exerciseId: attempt.exerciseId,
      exerciseType: attempt.exerciseType.slice(0, 40),
      isCorrect: attempt.isCorrect,
      score: attempt.score,
      xpAwarded: attempt.xpAwarded,
      feedback: attempt.feedback.slice(0, 2000),
      createdAt: serverTimestamp(),
    });
    return { ...attempt, ownerId: uid };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveFlashcardRecord(
  uid: string,
  card: Omit<Flashcard, 'ownerId' | 'createdAt' | 'updatedAt'>,
): Promise<Flashcard> {
  const path = `users/${uid}/flashcards/${card.id}`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'flashcards', card.id),
      stripUndefined({
        ownerId: uid,
        courseId: card.courseId,
        kcId: card.kcId,
        deckName: (card.deckName.trim() || 'General').slice(0, 120),
        front: (card.front.trim() || 'Concept prompt').slice(0, 1500),
        back: (card.back.trim() || 'Concept summary').slice(0, 3000),
        sourceRef: card.sourceRef ? card.sourceRef.slice(0, 200) : undefined,
        difficulty: card.difficulty,
        easeFactor: card.easeFactor,
        intervalDays: card.intervalDays,
        repetitions: card.repetitions,
        nextReviewAt: card.nextReviewAt,
        lastRating: card.lastRating,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    return { ...card, ownerId: uid };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFlashcardRecord(
  uid: string,
  cardId: string,
  updates: Partial<Flashcard>,
): Promise<void> {
  const path = `users/${uid}/flashcards/${cardId}`;
  try {
    await updateDoc(
      doc(db, 'users', uid, 'flashcards', cardId),
      stripUndefined({
        ...updates,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFlashcardRecord(uid: string, cardId: string): Promise<void> {
  const path = `users/${uid}/flashcards/${cardId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'flashcards', cardId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveExamPlanRecord(
  uid: string,
  plan: Omit<ExamPlan, 'ownerId' | 'updatedAt'>,
  isNew: boolean,
): Promise<ExamPlan> {
  const path = `users/${uid}/examPlans/${plan.id}`;
  try {
    const payload = {
      ownerId: uid,
      title: plan.title.slice(0, 180),
      courseId: plan.courseId,
      subject: plan.subject.slice(0, 100),
      examDate: plan.examDate.slice(0, 32),
      dailyMinutes: plan.dailyMinutes,
      syllabusNotes: plan.syllabusNotes.slice(0, 3000),
      topicPriorities: plan.topicPriorities.slice(0, 30),
      tasks: plan.tasks.slice(0, 120),
      mockReports: plan.mockReports.slice(0, 20),
      updatedAt: serverTimestamp(),
    };
    if (isNew) {
      await setDoc(doc(db, 'users', uid, 'examPlans', plan.id), payload);
    } else {
      await updateDoc(doc(db, 'users', uid, 'examPlans', plan.id), {
        title: payload.title,
        examDate: payload.examDate,
        dailyMinutes: payload.dailyMinutes,
        syllabusNotes: payload.syllabusNotes,
        topicPriorities: payload.topicPriorities,
        tasks: payload.tasks,
        mockReports: payload.mockReports,
        updatedAt: serverTimestamp(),
      });
    }
    return { ...plan, ownerId: uid };
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function saveTutorThreadRecord(
  uid: string,
  thread: Omit<TutorThread, 'ownerId' | 'updatedAt'>,
  isNew: boolean,
): Promise<TutorThread> {
  const path = `users/${uid}/tutorThreads/${thread.id}`;
  try {
    const payload = {
      ownerId: uid,
      courseId: thread.courseId,
      lessonId: thread.lessonId,
      kcId: thread.kcId,
      title: thread.title.slice(0, 180),
      mode: thread.mode,
      messages: thread.messages.slice(-60),
      updatedAt: serverTimestamp(),
    };
    if (isNew) {
      await setDoc(doc(db, 'users', uid, 'tutorThreads', thread.id), payload);
    } else {
      await updateDoc(doc(db, 'users', uid, 'tutorThreads', thread.id), {
        title: payload.title,
        mode: payload.mode,
        messages: payload.messages,
        updatedAt: serverTimestamp(),
      });
    }
    return { ...thread, ownerId: uid };
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function unlockAchievementIfNew(
  uid: string,
  existingKeys: Set<string>,
  achievement: { key: string; title: string; description: string },
): Promise<AchievementRecord | null> {
  if (existingKeys.has(achievement.key)) return null;
  const id = `ach_${achievement.key}`;
  const path = `users/${uid}/achievements/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'achievements', id), {
      ownerId: uid,
      key: achievement.key,
      title: achievement.title,
      description: achievement.description,
      earnedAt: serverTimestamp(),
    });
    return {
      id,
      ownerId: uid,
      key: achievement.key,
      title: achievement.title,
      description: achievement.description,
      earnedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

async function deleteCollectionInBatches(
  uid: string,
  collectionPath: [string, ...string[]],
  onParentDoc?: (docId: string) => Promise<void>,
): Promise<void> {
  const [first, ...rest] = collectionPath;
  const colRef = collection(db, first, ...rest);
  while (true) {
    const snap = await getDocs(query(colRef, where('ownerId', '==', uid), limit(300)));
    if (snap.empty) break;
    if (onParentDoc) {
      for (const d of snap.docs) {
        await onParentDoc(d.id);
      }
    }
    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    await batch.commit();
    if (snap.docs.length < 300) break;
  }
}

export async function deleteAllUserData(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await deleteCollectionInBatches(uid, ['users', uid, 'materials'], async (matId) => {
      await deleteCollectionInBatches(uid, ['users', uid, 'materials', matId, 'chunks']);
    });

    await deleteCollectionInBatches(uid, ['users', uid, 'courses'], async (courseId) => {
      await deleteCollectionInBatches(uid, ['users', uid, 'courses', courseId, 'kcs']);
      await deleteCollectionInBatches(uid, ['users', uid, 'courses', courseId, 'lessons']);
    });

    const flatCollections = [
      'exercises',
      'flashcards',
      'attempts',
      'examPlans',
      'tutorThreads',
      'achievements',
    ] as const;

    for (const colName of flatCollections) {
      await deleteCollectionInBatches(uid, ['users', uid, colName]);
    }

    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

