import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Edit3,
  FileText,
  GitBranch,
  Layers,
  Lightbulb,
  Loader2,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Sparkles,
  Star,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { generateLessonContent } from '../lib/api';
import {
  deleteCourseRecord,
  loadMaterialChunks,
  makeId,
  markLessonCompleted,
  saveLessonContent,
  updateCourseOutline,
} from '../lib/db';
import type {
  Course,
  CourseModule,
  DifficultyLevel,
  KnowledgeComponent,
  LessonContent,
  StudyMaterial,
  UserProfile,
} from '../types/mindpath';
import { formatQuickCheckDraft } from '../lib/tutorPrompt';
import { MathText } from './MathText';

interface CoursesViewProps {
  uid: string;
  profile: UserProfile;
  courses: Course[];
  materials: StudyMaterial[];
  kcsByCourse: Record<string, KnowledgeComponent[]>;
  lessonsByCourse: Record<string, Record<string, LessonContent>>;
  selectedCourseId: string | null;
  onSelectCourse: (courseId: string | null) => void;
  selectedLessonId?: string | null;
  onSelectLesson?: (lessonId: string | null) => void;
  onCoursesChange: React.Dispatch<React.SetStateAction<Course[]>>;
  onLessonsChange: React.Dispatch<
    React.SetStateAction<Record<string, Record<string, LessonContent>>>
  >;
  onOpenCreateCourse: () => void;
  onStartPractice: (courseId: string, kcId?: string) => void;
  onOpenTutorWithContext: (ctx: {
    courseId: string;
    lessonId?: string;
    kcId?: string;
    initialMode?: 'explain' | 'worked_example' | 'misconception';
    initialDraft?: string;
    draftNonce?: number;
  }) => void;
  onAwardXp: (xpDelta: number) => Promise<void>;
  onCheckAchievements: (overrides?: { completedLessonsCount?: number }) => Promise<void>;
  onOpenPlanner?: () => void;
}

const LEVEL_LABELS: Record<DifficultyLevel, string> = {
  basic: 'Foundational',
  intermediate: 'Intermediate',
  advanced: 'Deeper challenge',
};

function getDaysUntil(dateStr?: string): number | null {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T00:00:00`).getTime();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.ceil((target - today.getTime()) / 86400000);
  return Number.isFinite(diff) ? diff : null;
}

function getMasteryTone(score: number, attempts: number) {
  if (attempts === 0 && score === 0) {
    return {
      label: 'NEW',
      badge: 'bg-[#EFECE5] text-[#6B716E] dark:bg-[#2C2A38] dark:text-[#A9A5B5]',
      nodeBg: 'border-[#D9D3C7] bg-[#FBF6EE] text-[#6B716E] dark:border-[#3A384A] dark:bg-[#272531] dark:text-[#9A96A8]',
      text: 'text-[#6B716E] dark:text-[#9A96A8]',
    };
  }
  if (score >= 85) {
    return {
      label: 'MASTERED',
      badge: 'bg-[#DDF0E9] text-[#1F6B56] dark:bg-[#1E342E] dark:text-[#6AD4B2]',
      nodeBg: 'border-[#2F8F74] bg-[#2F8F74] text-white dark:border-[#6AD4B2] dark:bg-[#6AD4B2] dark:text-[#1C1B23]',
      text: 'text-[#1F6B56] dark:text-[#6AD4B2]',
    };
  }
  if (score >= 60) {
    return {
      label: 'CONFIDENT',
      badge: 'bg-[#EBF0FD] text-[#2F59B4] dark:bg-[#202B42] dark:text-[#8FB0F7]',
      nodeBg: 'border-[#4E7EE6] bg-[#EBF0FD] text-[#2F59B4] dark:border-[#6E97EC] dark:bg-[#202B42] dark:text-[#8FB0F7]',
      text: 'text-[#2F59B4] dark:text-[#8FB0F7]',
    };
  }
  return {
    label: 'LEARNING',
    badge: 'bg-[#FDEBD5] text-[#9A581B] dark:bg-[#36281F] dark:text-[#F0BD89]',
    nodeBg: 'border-[#E09145] bg-[#FDEBD5] text-[#A65F20] dark:border-[#E09145] dark:bg-[#36281F] dark:text-[#EBB275]',
    text: 'text-[#A65F20] dark:text-[#EBB275]',
  };
}

export const CoursesView: React.FC<CoursesViewProps> = ({
  uid,
  profile,
  courses,
  materials,
  kcsByCourse,
  lessonsByCourse,
  selectedCourseId,
  onSelectCourse,
  selectedLessonId,
  onSelectLesson,
  onCoursesChange,
  onLessonsChange,
  onOpenCreateCourse,
  onStartPractice,
  onOpenTutorWithContext,
  onAwardXp,
  onCheckAchievements,
  onOpenPlanner,
}) => {
  const [internalLessonId, setInternalLessonId] = useState<string | null>(null);
  const activeLessonId = selectedLessonId !== undefined ? selectedLessonId : internalLessonId;
  const setActiveLessonId = (id: string | null) => {
    setInternalLessonId(id);
    onSelectLesson?.(id);
  };
  const [activeSubTab, setActiveSubTab] = useState<'modules' | 'journey' | 'editor'>('modules');
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const [generatingLessonKey, setGeneratingLessonKey] = useState<string | null>(null);
  const [lessonError, setLessonError] = useState<string | null>(null);
  const [selectedCheckOption, setSelectedCheckOption] = useState<string>('');
  const [checkSubmitted, setCheckSubmitted] = useState<boolean>(false);
  const [savingLessonComplete, setSavingLessonComplete] = useState(false);

  // Course outline editor state
  const [editDraft, setEditDraft] = useState<{
    title: string;
    description: string;
    subject: string;
    difficulty: DifficultyLevel;
    examDate: string;
    modules: CourseModule[];
  } | null>(null);
  const [savingOutline, setSavingOutline] = useState(false);
  const [confirmDeleteCourseId, setConfirmDeleteCourseId] = useState<string | null>(null);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) || null,
    [courses, selectedCourseId],
  );

  const courseKcs = useMemo(
    () => (selectedCourse ? kcsByCourse[selectedCourse.id] || [] : []),
    [selectedCourse, kcsByCourse],
  );

  const courseLessons = useMemo(
    () => (selectedCourse ? lessonsByCourse[selectedCourse.id] || {} : {}),
    [selectedCourse, lessonsByCourse],
  );

  const activeLesson = activeLessonId ? courseLessons[activeLessonId] || null : null;

  const openEditorForCourse = (course: Course) => {
    setEditDraft({
      title: course.title,
      description: course.description,
      subject: course.subject,
      difficulty: course.difficulty,
      examDate: course.examDate || '',
      modules: course.modules.map((m) => ({
        ...m,
        lessons: m.lessons.map((l) => ({ ...l, kcIds: [...l.kcIds] })),
      })),
    });
    setActiveSubTab('editor');
  };

  const handleOpenOrGenerateLesson = async (
    course: Course,
    mod: CourseModule,
    lessonId: string,
    overrideDifficulty?: DifficultyLevel,
  ) => {
    setLessonError(null);
    setSelectedCheckOption('');
    setCheckSubmitted(false);

    const existing = courseLessons[lessonId];
    if (existing && !overrideDifficulty) {
      setActiveLessonId(lessonId);
      return;
    }

    const outline = mod.lessons.find((l) => l.id === lessonId);
    if (!outline) return;

    const targetDifficulty = overrideDifficulty || existing?.difficulty || course.difficulty;
    setGeneratingLessonKey(`${lessonId}_${targetDifficulty}`);
    try {
      const matMap = new Map(materials.map((m) => [m.id, m.title]));
      const chunks = await loadMaterialChunks(uid, course.materialIds);
      const sourceChunks = chunks.slice(0, 8).map((c) => ({
        materialTitle: matMap.get(c.materialId) || 'Course Source',
        pageOrSection: c.pageOrSection,
        content: c.content,
      }));

      const relevantKcs = (kcsByCourse[course.id] || []).filter((k) =>
        outline.kcIds.includes(k.id),
      );
      const generated = await generateLessonContent({
        courseTitle: course.title,
        subject: course.subject,
        moduleTitle: mod.title,
        lessonTitle: outline.title,
        lessonSummary: outline.summary,
        difficulty: targetDifficulty,
        educationLevel: profile.educationLevel,
        kcs:
          relevantKcs.length > 0
            ? relevantKcs.map((k) => ({
                id: k.id,
                name: k.name,
                description: k.description,
              }))
            : [{ id: 'general', name: outline.title, description: outline.summary }],
        sourceChunks: sourceChunks.length > 0 ? sourceChunks : undefined,
      });

      const saved = await saveLessonContent(uid, {
        id: lessonId,
        courseId: course.id,
        moduleId: mod.id,
        title: existing?.title || outline.title,
        difficulty: targetDifficulty,
        estimatedMinutes: generated.estimatedMinutes || outline.estimatedMinutes || 8,
        learningObjective: generated.learningObjective,
        introduction: generated.introduction,
        coreExplanation: generated.coreExplanation,
        workedExample: generated.workedExample,
        visualAid: generated.visualAid,
        misconceptions: generated.misconceptions,
        knowledgeCheck: generated.knowledgeCheck,
        summary: generated.summary,
        kcIds: existing?.kcIds || outline.kcIds,
        sourceRefs: existing ? existing.sourceRefs : generated.sourceRefs,
        completed: existing?.completed ?? false,
        checkPassed: existing?.checkPassed ?? false,
      });

      onLessonsChange((prev) => ({
        ...prev,
        [course.id]: {
          ...(prev[course.id] || {}),
          [lessonId]: saved,
        },
      }));
      setActiveLessonId(lessonId);
    } catch (err) {
      setLessonError(
        err instanceof Error ? err.message : 'Unable to generate lesson right now.',
      );
    } finally {
      setGeneratingLessonKey(null);
    }
  };

  const handleCompleteLesson = async (lesson: LessonContent) => {
    if (!selectedCourse) return;
    setSavingLessonComplete(true);
    try {
      const passedCheck =
        checkSubmitted && selectedCheckOption === lesson.knowledgeCheck.correctAnswer;
      await markLessonCompleted(uid, selectedCourse.id, lesson.id, passedCheck);
      const updatedLessonsForCourse = {
        ...(lessonsByCourse[selectedCourse.id] || {}),
        [lesson.id]: {
          ...lesson,
          completed: true,
          checkPassed: passedCheck || lesson.checkPassed,
        },
      };
      onLessonsChange((prev) => ({
        ...prev,
        [selectedCourse.id]: updatedLessonsForCourse,
      }));
      if (!lesson.completed) {
        await onAwardXp(passedCheck ? 35 : 25);
        const totalCompleted = Object.values({
          ...lessonsByCourse,
          [selectedCourse.id]: updatedLessonsForCourse,
        }).reduce(
          (sum, map) => sum + Object.values(map).filter((l) => l.completed).length,
          0,
        );
        await onCheckAchievements({ completedLessonsCount: totalCompleted });
      }
    } finally {
      setSavingLessonComplete(false);
    }
  };

  const handleSaveOutline = async () => {
    if (!selectedCourse || !editDraft) return;
    setSavingOutline(true);
    try {
      const normalizedModules = editDraft.modules.map((m, idx) => ({
        ...m,
        position: idx + 1,
      }));
      await updateCourseOutline(uid, selectedCourse.id, {
        title: editDraft.title.trim() || selectedCourse.title,
        description: editDraft.description.trim(),
        subject: editDraft.subject.trim() || selectedCourse.subject,
        difficulty: editDraft.difficulty,
        examDate: editDraft.examDate || undefined,
        modules: normalizedModules,
      });
      onCoursesChange((prev) =>
        prev.map((c) =>
          c.id === selectedCourse.id
            ? {
                ...c,
                title: editDraft.title.trim() || selectedCourse.title,
                description: editDraft.description.trim(),
                subject: editDraft.subject.trim() || selectedCourse.subject,
                difficulty: editDraft.difficulty,
                examDate: editDraft.examDate || undefined,
                modules: normalizedModules,
              }
            : c,
        ),
      );
      setActiveSubTab('modules');
    } finally {
      setSavingOutline(false);
    }
  };

  const handleDeleteCourse = async (courseId: string) => {
    await deleteCourseRecord(uid, courseId);
    onCoursesChange((prev) => prev.filter((c) => c.id !== courseId));
    setConfirmDeleteCourseId(null);
    if (selectedCourseId === courseId) {
      onSelectCourse(null);
      setActiveLessonId(null);
    }
  };

  // =========================================================================
  // 1. WARM EDITORIAL LESSON READER
  // =========================================================================
  if (selectedCourse && activeLesson) {
    const kcMap = new Map(courseKcs.map((k) => [k.id, k]));
    const isCorrectCheck =
      checkSubmitted && selectedCheckOption === activeLesson.knowledgeCheck.correctAnswer;
    const mod = selectedCourse.modules.find((m) => m.id === activeLesson.moduleId);

    return (
      <div className="mx-auto max-w-[1140px] pb-24 lg:pb-10">
        <div className="grid items-start gap-6 xl:grid-cols-12">
          {/* Left Editorial Lesson Sheet (8 cols on XL) */}
          <div className="space-y-5 xl:col-span-8">
            {/* Reader Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setActiveLessonId(null);
                  setCheckSubmitted(false);
                  setSelectedCheckOption('');
                }}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#5F6761] hover:text-[#2B2733] dark:text-[#B6B2C3] dark:hover:text-[#F4F1EB]"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>
                  {selectedCourse.title}
                  {mod ? ` · ${mod.title}` : ''}
                </span>
              </button>

              <div className="flex items-center gap-1 rounded-2xl border border-[#EAE5DA] bg-[#F2EEE5] p-1 dark:border-[#363344] dark:bg-[#272531]">
                {(['basic', 'intermediate', 'advanced'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    disabled={generatingLessonKey !== null}
                    onClick={() => {
                      if (mod && lvl !== activeLesson.difficulty) {
                        void handleOpenOrGenerateLesson(selectedCourse, mod, activeLesson.id, lvl);
                      }
                    }}
                    className={`rounded-xl px-3 py-1.5 text-[12px] font-semibold transition-all ${
                      activeLesson.difficulty === lvl
                        ? 'bg-white text-[#1F6B56] shadow-2xs dark:bg-[#302D3C] dark:text-[#6AD4B2]'
                        : 'text-[#6B716C] hover:text-[#2B2733] dark:text-[#9F9BB0]'
                    }`}
                  >
                    {generatingLessonKey === `${activeLesson.id}_${lvl}`
                      ? 'Updating...'
                      : LEVEL_LABELS[lvl]}
                  </button>
                ))}
              </div>
            </div>

            {/* Main Editorial Lesson Sheet */}
            <article className="card-figma space-y-7 p-6 sm:p-10">
          <header className="space-y-4 border-b border-[#EFECE5] pb-6 dark:border-[#363344]">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-md bg-[#DDF0E9] px-2.5 py-1 font-semibold uppercase tracking-wider text-[#1F6B56] dark:bg-[#1E342E] dark:text-[#6AD4B2]">
                {selectedCourse.subject}
              </span>
              <span className="rounded-md bg-[#EFECE5] px-2.5 py-1 font-medium text-[#4F5A56] dark:bg-[#2C2A38] dark:text-[#C4C0CE]">
                {LEVEL_LABELS[activeLesson.difficulty]}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[#6B716E] dark:text-[#9A96A8]">
                <Clock className="h-3.5 w-3.5" />
                {activeLesson.estimatedMinutes} min read
              </span>
              {activeLesson.completed && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#DDF0E9] px-2.5 py-1 font-semibold text-[#1F6B56] dark:bg-[#1E342E] dark:text-[#6AD4B2]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Completed
                </span>
              )}
            </div>

            <h1 className="font-display text-3xl font-medium leading-tight tracking-tight text-[#2B2733] sm:text-4xl dark:text-[#F8F5EE]">
              {activeLesson.title}
            </h1>

            {/* Goal Card */}
            <div className="rounded-2xl border border-[#B8D7CC] bg-[#DDF0E9]/65 p-4 dark:border-[#2C5A4C] dark:bg-[#1E342E]/60">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1F6B56] dark:text-[#6AD4B2]">
                Today’s goal
              </p>
              <p className="mt-1 text-sm leading-relaxed text-[#2B2733] dark:text-[#EAE6DD]">
                {activeLesson.learningObjective}
              </p>
            </div>

            {activeLesson.kcIds.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {activeLesson.kcIds.map((id) => (
                  <span
                    key={id}
                    className="rounded-full border border-[#EAE5DA] bg-[#FCFBF8] px-2.5 py-0.5 text-[11px] text-[#6B716E] dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#9A96A8]"
                  >
                    {kcMap.get(id)?.name || id}
                  </span>
                ))}
              </div>
            )}
          </header>

          {/* 1. Introduction */}
          <section className="space-y-2.5">
            <h2 className="font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
              The big idea
            </h2>
            <MathText
              text={activeLesson.introduction}
              className="text-[15px] leading-relaxed text-[#2F3A36] dark:text-[#DCD8CE]"
            />
          </section>

          {/* 2. Core Concept */}
          <section className="space-y-2.5 border-t border-[#EFECE5] pt-6 dark:border-[#363344]">
            <h2 className="font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
              How it works
            </h2>
            <MathText
              text={activeLesson.coreExplanation}
              className="text-[15px] leading-relaxed text-[#2B2733] dark:text-[#EAE6DD]"
            />
          </section>

          {/* 3. Visual Concept Flow */}
          {activeLesson.visualAid && activeLesson.visualAid.nodes.length > 0 && (
            <section className="space-y-3 border-t border-[#EFECE5] pt-6 dark:border-[#363344]">
              <div>
                <h2 className="font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
                  {activeLesson.visualAid.title}
                </h2>
                <p className="mt-1 text-xs text-[#6B716E] dark:text-[#9A96A8]">
                  {activeLesson.visualAid.caption}
                </p>
              </div>
              <div className="overflow-x-auto rounded-2xl border border-[#EAE5DA] bg-[#FCFBF8] p-5 dark:border-[#363344] dark:bg-[#1E1D25]">
                <div className="flex flex-wrap items-center gap-3">
                  {activeLesson.visualAid.nodes.map((node, i) => {
                    const edgeOut = activeLesson.visualAid?.edges.find((e) => e.from === node.id);
                    return (
                      <React.Fragment key={node.id}>
                        <div className="min-w-[150px] max-w-[210px] rounded-2xl border border-[#B8D7CC] bg-white px-4 py-3 shadow-xs dark:border-[#2C5A4C] dark:bg-[#272531]">
                          <div className="text-xs font-semibold text-[#1F6B56] dark:text-[#6AD4B2]">
                            <MathText text={node.label} inline />
                          </div>
                          <div className="mt-1 text-[11px] leading-snug text-[#4F5A56] dark:text-[#C4C0CE]">
                            <MathText text={node.detail} inline />
                          </div>
                        </div>
                        {i < (activeLesson.visualAid?.nodes.length || 0) - 1 && (
                          <div className="flex items-center gap-1 text-[11px] font-medium text-[#6B716E] dark:text-[#9A96A8]">
                            <MathText text={edgeOut?.label || 'leads to'} inline />
                            <ChevronRight className="h-4 w-4 text-[#2F8F74] dark:text-[#6AD4B2]" />
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* 4. Worked Example */}
          <section className="space-y-3 border-t border-[#EFECE5] pt-6 dark:border-[#363344]">
            <h2 className="font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
              Worked example
            </h2>
            <div className="rounded-2xl border border-[#EAE5DA] bg-[#FCFBF8] p-5 sm:p-6 dark:border-[#363344] dark:bg-[#1E1D25]">
              <MathText
                text={activeLesson.workedExample}
                className="text-[15px] leading-relaxed text-[#2B2733] dark:text-[#EAE6DD]"
              />
            </div>
          </section>

          {/* 5. Common Pitfalls */}
          {activeLesson.misconceptions.length > 0 && (
            <section className="space-y-3 border-t border-[#EFECE5] pt-6 dark:border-[#363344]">
              <h2 className="font-display text-xl font-medium text-[#9A581B] dark:text-[#EBB275]">
                Common pitfalls to watch out for
              </h2>
              <div className="space-y-2.5">
                {activeLesson.misconceptions.map((m, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-3 rounded-2xl border border-[#F1D5B2] bg-[#FDEBD5]/65 p-4 text-sm text-[#4D3014] dark:border-[#5D4331] dark:bg-[#2F241E] dark:text-[#F0DEC8]"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E09145]" />
                    <MathText text={m} />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 6. Interactive Quick Check */}
          <section className="space-y-4 border-t border-[#EFECE5] pt-6 dark:border-[#363344]">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
                Quick check
              </h2>
              <span className="rounded-full bg-[#EBF0FD] px-2.5 py-0.5 text-[11px] font-semibold text-[#2F59B4] dark:bg-[#202B42] dark:text-[#8FB0F7]">
                +10 bonus XP
              </span>
            </div>

            <div className="rounded-2xl border border-[#EAE5DA] bg-[#FCFBF8] p-5 dark:border-[#363344] dark:bg-[#1E1D25]">
              <MathText
                text={activeLesson.knowledgeCheck.prompt}
                className="text-[15px] font-medium text-[#2B2733] dark:text-[#F8F5EE]"
              />
              <div className="mt-4 space-y-2.5">
                {activeLesson.knowledgeCheck.options.map((opt, idx) => {
                  const chosen = selectedCheckOption === opt;
                  const isAnswer = opt === activeLesson.knowledgeCheck.correctAnswer;
                  const letter = String.fromCharCode(65 + idx);
                  let style =
                    'border-[#EAE5DA] bg-white hover:border-[#2F8F74] dark:border-[#363344] dark:bg-[#272531] dark:hover:border-[#6AD4B2]';
                  if (checkSubmitted) {
                    if (isAnswer) {
                      style =
                        'border-[#2F8F74] bg-[#DDF0E9] text-[#2B2733] dark:border-[#6AD4B2] dark:bg-[#1E342E] dark:text-[#EAE6DD]';
                    } else if (chosen && !isAnswer) {
                      style =
                        'border-[#E09145] bg-[#FDEBD5] text-[#2B2733] dark:border-[#E09145] dark:bg-[#36281F] dark:text-[#F0DEC8]';
                    }
                  } else if (chosen) {
                    style =
                      'border-[#2F8F74] bg-[#DDF0E9]/70 dark:border-[#6AD4B2] dark:bg-[#1E342E]';
                  }
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={checkSubmitted}
                      onClick={() => setSelectedCheckOption(opt)}
                      className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-colors ${style}`}
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#F3EFE6] font-mono text-xs font-semibold text-[#4F5A56] dark:bg-[#2C2A38] dark:text-[#C4C0CE]">
                        {letter}
                      </span>
                      <span className="flex-1">
                        <MathText text={opt} inline />
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4">
                {!checkSubmitted ? (
                  <button
                    type="button"
                    disabled={!selectedCheckOption}
                    onClick={() => setCheckSubmitted(true)}
                    className="rounded-xl bg-[#2F8F74] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1F6B56] disabled:opacity-40 dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
                  >
                    Check answer
                  </button>
                ) : (
                  <div
                    className={`rounded-2xl border p-4 text-sm ${
                      isCorrectCheck
                        ? 'border-[#B8D7CC] bg-[#DDF0E9] text-[#1D4B3D] dark:border-[#2C5A4C] dark:bg-[#1E342E] dark:text-[#C6F0DF]'
                        : 'border-[#F1D5B2] bg-[#FDEBD5] text-[#7D4616] dark:border-[#5D4331] dark:bg-[#36281F] dark:text-[#F0DEC8]'
                    }`}
                  >
                    <p className="font-semibold">
                      {isCorrectCheck ? 'Spot on!' : 'So close — let’s peek at why'}
                    </p>
                    <div className="mt-1 leading-relaxed">
                      <MathText text={activeLesson.knowledgeCheck.explanation} inline />
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {!isCorrectCheck && (
                        <button
                          type="button"
                          onClick={() => {
                            setCheckSubmitted(false);
                            setSelectedCheckOption('');
                          }}
                          className="rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-[#2B2733] shadow-xs hover:bg-[#F3EFE6] dark:bg-[#272531] dark:text-[#F8F5EE]"
                        >
                          Try again
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onOpenTutorWithContext({
                            courseId: selectedCourse.id,
                            lessonId: activeLesson.id,
                            kcId: activeLesson.kcIds[0],
                            initialMode: 'explain',
                            initialDraft: formatQuickCheckDraft(
                              activeLesson.knowledgeCheck,
                              selectedCheckOption,
                              checkSubmitted,
                            ),
                            draftNonce: Date.now(),
                          })
                        }
                        className="rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-[#2B2733] shadow-xs hover:bg-[#F3EFE6] dark:bg-[#272531] dark:text-[#F8F5EE]"
                      >
                        Explain it differently
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartPractice(selectedCourse.id, activeLesson.kcIds[0])}
                        className="rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-[#2B2733] shadow-xs hover:bg-[#F3EFE6] dark:bg-[#272531] dark:text-[#F8F5EE]"
                      >
                        Try a similar one
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* 7. Summary & Source Chips */}
          <section className="space-y-3 border-t border-[#EFECE5] pt-6 dark:border-[#363344]">
            <h2 className="font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
              Key takeaway
            </h2>
            <MathText
              text={activeLesson.summary}
              className="text-sm leading-relaxed text-[#4F5A56] dark:text-[#C4C0CE]"
            />
            {activeLesson.sourceRefs.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {activeLesson.sourceRefs.map((ref, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1 rounded-full bg-[#F3EFE6] px-2.5 py-1 text-[11px] text-[#4F5A56] dark:bg-[#2C2A38] dark:text-[#C4C0CE]"
                  >
                    <FileText className="h-3 w-3 text-[#2F8F74] dark:text-[#6AD4B2]" />
                    {ref}
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* Desktop Bottom Action Bar matching Desktop___Lesson_reader */}
          <footer className="hidden flex-wrap items-center justify-between gap-3 border-t border-[#EFEAE0] pt-6 sm:flex dark:border-[#363344]">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  onOpenTutorWithContext({
                    courseId: selectedCourse.id,
                    lessonId: activeLesson.id,
                    kcId: activeLesson.kcIds[0],
                  })
                }
                className="btn-white px-4 py-2.5 text-[13px]"
              >
                <MessageSquare className="h-4 w-4 text-[#2F8F74] dark:text-[#6AD4B2]" />
                <span>Ask tutor about this</span>
              </button>
              <button
                type="button"
                onClick={() => onStartPractice(selectedCourse.id, activeLesson.kcIds[0])}
                className="btn-mint-soft px-4 py-2.5 text-[13px]"
              >
                <Target className="h-4 w-4" />
                <span>Practice this idea</span>
              </button>
            </div>

            <button
              type="button"
              disabled={savingLessonComplete}
              onClick={() => void handleCompleteLesson(activeLesson)}
              className="btn-teal px-6 py-2.5 text-[13.5px]"
            >
              {savingLessonComplete ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              <span>{activeLesson.completed ? 'Completed' : 'Mark complete'}</span>
            </button>
          </footer>
        </article>
          </div>

          {/* Right Docked "Your tutor" Side Panel matching Desktop___Lesson_reader */}
          <aside className="card-figma hidden sticky top-6 flex-col p-5 xl:col-span-4 xl:flex">
            <div className="flex items-center justify-between border-b border-[#EFEAE0] pb-3.5 dark:border-[#363344]">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#DDF0E9] text-[#2F8F74] dark:bg-[#1F3A33] dark:text-[#6AD4B2]">
                  <Sparkles className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-[13.5px] font-bold">Your tutor</div>
                  <div className="text-[11px] text-[#7C827D] dark:text-[#9F9BB0]">
                    Patient, and knows your notes
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-3">
              <span className="pill-meta bg-[#DDF0E9] text-[#1F6B56] dark:bg-[#1F3A33] dark:text-[#7CE0BF]">
                <BookOpen className="h-3 w-3" />
                <span className="max-w-[200px] truncate">Reading: {activeLesson.title}</span>
              </span>
            </div>

            <div className="mt-4 space-y-3">
              <div className="rounded-2xl bg-[#FBF6EE] p-3.5 text-[12.5px] leading-relaxed text-[#4F5650] dark:bg-[#1F1E28] dark:text-[#C8C4D4]">
                Stuck on a step or symbol in this lesson? I can see the full lesson and your
                course notes — ask in plain words.
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onOpenTutorWithContext({
                      courseId: selectedCourse.id,
                      lessonId: activeLesson.id,
                      kcId: activeLesson.kcIds[0],
                      initialMode: 'explain',
                    })
                  }
                  className="btn-white px-3 py-1.5 text-[11.5px]"
                >
                  Explain this simply
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenTutorWithContext({
                      courseId: selectedCourse.id,
                      lessonId: activeLesson.id,
                      kcId: activeLesson.kcIds[0],
                      initialMode: 'worked_example',
                    })
                  }
                  className="btn-white px-3 py-1.5 text-[11.5px]"
                >
                  Show a step response
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenTutorWithContext({
                      courseId: selectedCourse.id,
                      lessonId: activeLesson.id,
                      kcId: activeLesson.kcIds[0],
                      initialMode: 'misconception',
                    })
                  }
                  className="btn-white px-3 py-1.5 text-[11.5px]"
                >
                  Quiz me on this
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                onOpenTutorWithContext({
                  courseId: selectedCourse.id,
                  lessonId: activeLesson.id,
                  kcId: activeLesson.kcIds[0],
                })
              }
              className="btn-teal mt-6 w-full py-2.5 text-[13px]"
            >
              <MessageSquare className="h-4 w-4" />
              <span>Ask about this lesson...</span>
            </button>
          </aside>
        </div>

        {/* Sticky Mobile Lesson Footer matching Mobile_web___Lesson */}
        <div className="fixed bottom-16 left-0 right-0 z-20 space-y-2 border-t border-[#EAE5DA] bg-[#FBF6EE]/95 px-4 py-3 backdrop-blur-xs sm:hidden dark:border-[#2F2D3C] dark:bg-[#1C1B23]/95">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() =>
                onOpenTutorWithContext({
                  courseId: selectedCourse.id,
                  lessonId: activeLesson.id,
                  kcId: activeLesson.kcIds[0],
                })
              }
              className="btn-white py-2 text-[12.5px]"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Ask tutor</span>
            </button>
            <button
              type="button"
              onClick={() => onStartPractice(selectedCourse.id, activeLesson.kcIds[0])}
              className="btn-white py-2 text-[12.5px]"
            >
              <Target className="h-3.5 w-3.5" />
              <span>Practice</span>
            </button>
          </div>
          <button
            type="button"
            disabled={savingLessonComplete}
            onClick={() => void handleCompleteLesson(activeLesson)}
            className="btn-teal w-full py-2.5 text-[13.5px]"
          >
            <Check className="h-4 w-4" />
            <span>{activeLesson.completed ? 'Completed' : 'Mark complete'}</span>
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. COURSE DETAIL VIEW (Matches Desktop · Course · Control Systems I.pdf)
  // =========================================================================
  if (selectedCourse) {
    const kcMap = new Map(courseKcs.map((k) => [k.id, k]));
    const allLessonItems = selectedCourse.modules.flatMap((m) =>
      m.lessons.map((l) => ({ mod: m, lesson: l })),
    );
    const totalLessons = allLessonItems.length;
    const completedLessons = allLessonItems.filter(
      (item) => courseLessons[item.lesson.id]?.completed,
    ).length;
    const progressPct = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;
    const nextItem =
      allLessonItems.find((item) => !courseLessons[item.lesson.id]?.completed) ||
      allLessonItems[0] ||
      null;
    const daysToExam = getDaysUntil(selectedCourse.examDate);

    // Find current active journey KC (first non-mastered with some progress, or first non-mastered)
    const activeJourneyKcIdx = Math.max(
      0,
      courseKcs.findIndex((k) => k.masteryScore < 85),
    );
    const weakKcs = [...courseKcs]
      .filter((k) => k.masteryScore < 75)
      .sort((a, b) => a.masteryScore - b.masteryScore)
      .slice(0, 3);

    const isModuleOpen = (modId: string, idx: number) => {
      if (expandedModules[modId] !== undefined) return expandedModules[modId];
      if (nextItem) return nextItem.mod.id === modId;
      return idx === 0;
    };

    return (
      <div className="space-y-6">
        {/* Top Course Header Card */}
        <div className="card-figma p-6 shadow-xs sm:p-7 dark:border-[#363344] dark:bg-[#272531]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs text-[#6B716E] dark:text-[#9A96A8]">
                <button
                  type="button"
                  onClick={() => {
                    onSelectCourse(null);
                    setActiveLessonId(null);
                  }}
                  className="hover:text-[#2B2733] dark:hover:text-[#F8F5EE]"
                >
                  Courses
                </button>
                <ChevronRight className="h-3.5 w-3.5" />
                <span className="truncate font-medium text-[#2B2733] dark:text-[#EAE6DD]">
                  {selectedCourse.title}
                </span>
              </div>

              <h1 className="mt-2 font-display text-3xl font-medium tracking-tight text-[#2B2733] sm:text-4xl dark:text-[#F8F5EE]">
                {selectedCourse.title}
              </h1>

              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider">
                {daysToExam !== null && daysToExam >= 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#FDEBD5] px-2.5 py-1 text-[#A65F20] dark:bg-[#332721] dark:text-[#EBB275]">
                    <Calendar className="h-3.5 w-3.5" />
                    Exam in {daysToExam} {daysToExam === 1 ? 'day' : 'days'}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#F3EFE6] px-2.5 py-1 text-[#4F5A56] dark:bg-[#2C2A38] dark:text-[#C4C0CE]">
                  <Layers className="h-3.5 w-3.5" />
                  {selectedCourse.modules.length} modules · {totalLessons} lessons
                </span>
                {selectedCourse.materialIds.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#F3EFE6] px-2.5 py-1 text-[#4F5A56] dark:bg-[#2C2A38] dark:text-[#C4C0CE]">
                    <FileText className="h-3.5 w-3.5" />
                    From {selectedCourse.materialIds.length}{' '}
                    {selectedCourse.materialIds.length === 1 ? 'file' : 'files'}
                  </span>
                )}
              </div>
            </div>

            <div className="flex shrink-0 flex-col gap-2 sm:min-w-[210px]">
              {nextItem && (
                <button
                  type="button"
                  disabled={generatingLessonKey !== null}
                  onClick={() =>
                    void handleOpenOrGenerateLesson(
                      selectedCourse,
                      nextItem.mod,
                      nextItem.lesson.id,
                    )
                  }
                  className="btn-teal px-5 py-2.5 text-[13.5px]"
                >
                  {generatingLessonKey ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  <span className="truncate">Continue: {nextItem.mod.title.split(' ')[0]}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => openEditorForCourse(selectedCourse)}
                className="btn-white px-4 py-2 text-[12.5px]"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>Tweak outline</span>
              </button>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="mt-5 flex flex-wrap items-center gap-4">
            <div className="h-2 min-w-[200px] flex-1 overflow-hidden rounded-full bg-[#EFECE5] dark:bg-[#2C2A38]">
              <div
                className="h-full rounded-full bg-[#2F8F74] transition-all dark:bg-[#6AD4B2]"
                style={{ width: `${Math.max(progressPct > 0 ? 4 : 0, progressPct)}%` }}
              />
            </div>
            <span className="font-mono text-xs font-semibold tabular-nums text-[#2B2733] dark:text-[#EAE6DD]">
              {progressPct}% · {completedLessons} of {totalLessons} lessons
            </span>
          </div>
        </div>

        {/* Sub-tab switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 rounded-2xl border border-[#EAE5DA] bg-[#F3EFE6] p-1 dark:border-[#363344] dark:bg-[#1E1D25]">
            <button
              type="button"
              onClick={() => setActiveSubTab('modules')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium transition-colors ${
                activeSubTab === 'modules'
                  ? 'bg-white text-[#2B2733] shadow-xs dark:bg-[#2C2A38] dark:text-[#F8F5EE]'
                  : 'text-[#6B716E] hover:text-[#2B2733] dark:text-[#9A96A8]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Modules</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('journey')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium transition-colors ${
                activeSubTab === 'journey'
                  ? 'bg-white text-[#2B2733] shadow-xs dark:bg-[#2C2A38] dark:text-[#F8F5EE]'
                  : 'text-[#6B716E] hover:text-[#2B2733] dark:text-[#9A96A8]'
              }`}
            >
              <GitBranch className="h-3.5 w-3.5" />
              <span>Concept journey</span>
            </button>
            <button
              type="button"
              onClick={() => openEditorForCourse(selectedCourse)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium transition-colors ${
                activeSubTab === 'editor'
                  ? 'bg-white text-[#2B2733] shadow-xs dark:bg-[#2C2A38] dark:text-[#F8F5EE]'
                  : 'text-[#6B716E] hover:text-[#2B2733] dark:text-[#9A96A8]'
              }`}
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>Tweak outline</span>
            </button>
          </div>

          <span className="text-xs text-[#6B716E] dark:text-[#9A96A8]">
            See how ideas build on each other. Tap any idea to jump in.
          </span>
        </div>

        {lessonError && (
          <div className="rounded-2xl border border-[#F0C8BE] bg-[#FDEEE9] px-4 py-3 text-xs text-[#A44432] dark:border-[#623934] dark:bg-[#3A2322] dark:text-[#F4ACA0]">
            {lessonError}
          </div>
        )}

        {/* Horizontal Concept Journey Map (shown in Modules & Journey views) */}
        {activeSubTab !== 'editor' && courseKcs.length > 0 && (
          <div className="card-figma p-6 dark:border-[#363344] dark:bg-[#272531]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
                Your concept journey
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#6B716E] dark:text-[#9A96A8]">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full border border-[#C9C2B4] bg-[#FBF6EE] dark:bg-[#2C2A38]" />
                  New
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full border-2 border-[#E09145]" />
                  Learning
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full border-2 border-[#4E7EE6]" />
                  Confident
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#2F8F74] dark:bg-[#6AD4B2]" />
                  Mastered
                </span>
              </div>
            </div>

            <div className="mt-6 overflow-x-auto pb-2">
              <div className="flex min-w-max items-start gap-2 px-2">
                {courseKcs.slice(0, 7).map((kc, idx, arr) => {
                  const tone = getMasteryTone(kc.masteryScore, kc.attemptsCount);
                  const isHere = idx === activeJourneyKcIdx;
                  const offsetClass = idx % 2 === 1 ? 'mt-7' : '';
                  return (
                    <React.Fragment key={kc.id}>
                      <button
                        type="button"
                        onClick={() => onStartPractice(selectedCourse.id, kc.id)}
                        className={`group flex w-32 flex-col items-center text-center transition-transform hover:-translate-y-0.5 ${offsetClass}`}
                      >
                        <div
                          className={`flex h-16 w-16 items-center justify-center rounded-full border-2 shadow-xs transition-all group-hover:scale-105 ${tone.nodeBg} ${
                            isHere ? 'ring-4 ring-[#DDF0E9] dark:ring-[#1E342E]' : ''
                          }`}
                        >
                          {kc.masteryScore >= 85 ? (
                            <Check className="h-7 w-7" />
                          ) : kc.masteryScore >= 60 ? (
                            <Star className="h-6 w-6" />
                          ) : kc.attemptsCount > 0 ? (
                            <Target className="h-6 w-6" />
                          ) : (
                            <Shield className="h-6 w-6" />
                          )}
                        </div>
                        {isHere && (
                          <span className="mt-2 rounded-full bg-[#DDF0E9] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#1F6B56] dark:bg-[#1E342E] dark:text-[#6AD4B2]">
                            You are here
                          </span>
                        )}
                        <span className="mt-2 line-clamp-2 text-xs font-semibold text-[#2B2733] dark:text-[#F8F5EE]">
                          {kc.name}
                        </span>
                        <span className={`mt-0.5 text-[10px] font-bold uppercase tracking-wider ${tone.text}`}>
                          {tone.label}
                        </span>
                      </button>

                      {idx < arr.length - 1 && (
                        <svg
                          viewBox="0 0 64 44"
                          className={`mt-6 h-11 w-14 shrink-0 ${idx % 2 === 1 ? '-scale-y-100' : ''}`}
                          aria-hidden="true"
                        >
                          <path
                            d="M 2 10 Q 32 40 62 28"
                            fill="none"
                            strokeWidth="2.2"
                            strokeDasharray="4 4"
                            strokeLinecap="round"
                            className="stroke-[#CFC8BA] dark:stroke-[#47435A]"
                          />
                        </svg>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Modules + Right Sidebar */}
        {activeSubTab === 'modules' && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-8">
              <p className="px-1 text-[11px] font-semibold uppercase tracking-widest text-[#6B716E] dark:text-[#9A96A8]">
                Modules
              </p>

              {selectedCourse.modules.map((mod, mIdx) => {
                const open = isModuleOpen(mod.id, mIdx);
                const modDone = mod.lessons.filter((l) => courseLessons[l.id]?.completed).length;
                const modPct =
                  mod.lessons.length > 0 ? Math.round((modDone / mod.lessons.length) * 100) : 0;
                const modTone = getMasteryTone(modPct, modDone);

                return (
                  <div
                    key={mod.id}
                    className={`overflow-hidden rounded-2xl border bg-white transition-colors dark:bg-[#272531] ${
                      open
                        ? 'border-[#2F8F74] dark:border-[#6AD4B2]'
                        : 'border-[#EAE5DA] dark:border-[#363344]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedModules((prev) => ({ ...prev, [mod.id]: !open }))
                      }
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-mono text-sm font-semibold ${
                            modDone === mod.lessons.length && mod.lessons.length > 0
                              ? 'bg-[#DDF0E9] text-[#1F6B56] dark:bg-[#1E342E] dark:text-[#6AD4B2]'
                              : open
                                ? 'bg-[#EBF0FD] text-[#2F59B4] dark:bg-[#202B42] dark:text-[#8FB0F7]'
                                : 'bg-[#F3EFE6] text-[#6B716E] dark:bg-[#2C2A38] dark:text-[#A9A5B5]'
                          }`}
                        >
                          {mIdx + 1}
                        </span>
                        <div className="min-w-0">
                          <h3 className="truncate font-display text-base font-medium text-[#2B2733] dark:text-[#F8F5EE]">
                            {mod.title}
                          </h3>
                          <p className="text-xs text-[#6B716E] dark:text-[#9A96A8]">
                            {modDone} of {mod.lessons.length} lessons
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5">
                        <span className={`hidden rounded-md px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider sm:inline-block ${modTone.badge}`}>
                          {modTone.label}
                        </span>
                        {open ? (
                          <ChevronDown className="h-4 w-4 text-[#6B716E]" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-[#6B716E]" />
                        )}
                      </div>
                    </button>

                    {open && (
                      <div className="border-t border-[#EFECE5] px-5 py-3 dark:border-[#363344]">
                        {mod.lessons.map((les) => {
                          const loaded = courseLessons[les.id];
                          const isDone = Boolean(loaded?.completed);
                          const isNext = nextItem?.lesson.id === les.id;
                          const isGenerating = generatingLessonKey?.startsWith(`${les.id}_`);
                          return (
                            <button
                              key={les.id}
                              type="button"
                              disabled={generatingLessonKey !== null}
                              onClick={() =>
                                void handleOpenOrGenerateLesson(selectedCourse, mod, les.id)
                              }
                              className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                                isNext
                                  ? 'bg-[#DDF0E9]/70 dark:bg-[#1E342E]/70'
                                  : 'hover:bg-[#FCFBF8] dark:hover:bg-[#2C2A38]/50'
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                {isGenerating ? (
                                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#2F8F74] dark:text-[#6AD4B2]" />
                                ) : isDone ? (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2F8F74] dark:text-[#6AD4B2]" />
                                ) : isNext ? (
                                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 border-[#2F8F74] dark:border-[#6AD4B2]">
                                    <span className="h-1.5 w-1.5 rounded-full bg-[#2F8F74] dark:bg-[#6AD4B2]" />
                                  </span>
                                ) : (
                                  <span className="h-4 w-4 shrink-0 rounded-full border border-[#D9D3C7] dark:border-[#4A475C]" />
                                )}
                                <span
                                  className={`truncate text-sm ${
                                    isNext
                                      ? 'font-semibold text-[#2B2733] dark:text-[#F8F5EE]'
                                      : isDone
                                        ? 'text-[#4F5A56] dark:text-[#C4C0CE]'
                                        : 'text-[#2B2733] dark:text-[#EAE6DD]'
                                  }`}
                                >
                                  {les.title}
                                </span>
                              </div>
                              <span
                                className={`shrink-0 font-mono text-xs ${
                                  isNext
                                    ? 'font-semibold text-[#1F6B56] dark:text-[#6AD4B2]'
                                    : 'text-[#6B716E] dark:text-[#9A96A8]'
                                }`}
                              >
                                {isGenerating
                                  ? 'Opening...'
                                  : isDone
                                    ? 'Done'
                                    : isNext
                                      ? `Continue · ${les.estimatedMinutes} min`
                                      : `${les.estimatedMinutes} min`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Delete course subtle footer action */}
              <div className="pt-2">
                {confirmDeleteCourseId === selectedCourse.id ? (
                  <div className="inline-flex items-center gap-2 rounded-xl border border-[#F0C8BE] bg-[#FDEEE9] px-3.5 py-2 text-xs dark:border-[#623934] dark:bg-[#3A2322]">
                    <span className="text-[#A44432] dark:text-[#F4ACA0]">Delete this course?</span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCourse(selectedCourse.id)}
                      className="rounded-lg bg-[#C4533E] px-2.5 py-1 font-semibold text-white hover:bg-[#A44432]"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCourseId(null)}
                      className="rounded-lg border border-[#EAE5DA] bg-white px-2.5 py-1 text-[#4F5A56] dark:border-[#363344] dark:bg-[#272531] dark:text-[#C4C0CE]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteCourseId(selectedCourse.id)}
                    className="inline-flex items-center gap-1.5 text-xs text-[#6B716E] hover:text-[#C4533E] dark:text-[#9A96A8]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete course</span>
                  </button>
                )}
              </div>
            </div>

            {/* Right Sidebar */}
            <aside className="space-y-4 lg:col-span-4">
              {daysToExam !== null && daysToExam >= 0 && (
                <div className="rounded-3xl border border-[#F1D5B2] bg-[#FDEBD5] p-5 dark:border-[#5D4331] dark:bg-[#2F241E]">
                  <div className="flex items-center gap-2 text-[#A65F20] dark:text-[#EBB275]">
                    <Calendar className="h-4 w-4" />
                    <span className="font-display text-lg font-medium">
                      Exam in {daysToExam} {daysToExam === 1 ? 'day' : 'days'}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#7D4616] dark:text-[#E2C8AE]">
                    You’re on track. Steady daily sessions get you through every module with breathing room to review.
                  </p>
                  {onOpenPlanner && (
                    <button
                      type="button"
                      onClick={onOpenPlanner}
                      className="mt-4 w-full rounded-xl bg-[#E09145] py-2.5 text-xs font-semibold text-white hover:bg-[#C97C33]"
                    >
                      See exam plan
                    </button>
                  )}
                </div>
              )}

              {weakKcs.length > 0 && (
                <div className="card-figma p-5 dark:border-[#363344] dark:bg-[#272531]">
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-[#6B716E] dark:text-[#9A96A8]">
                    Ideas to revisit
                  </p>
                  <div className="mt-3 space-y-2">
                    {weakKcs.map((kc) => (
                      <button
                        key={kc.id}
                        type="button"
                        onClick={() => onStartPractice(selectedCourse.id, kc.id)}
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#EFECE5] bg-[#FCFBF8] px-3.5 py-2.5 text-left hover:border-[#2F8F74] dark:border-[#363344] dark:bg-[#1E1D25] dark:hover:border-[#6AD4B2]"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-[#2B2733] dark:text-[#F8F5EE]">
                            {kc.name}
                          </div>
                          <div className="text-[11px] text-[#6B716E] dark:text-[#9A96A8]">
                            {kc.masteryScore}% mastery
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-[#6B716E]" />
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartPractice(selectedCourse.id, weakKcs[0]?.id)}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#DDF0E9] py-2.5 text-xs font-semibold text-[#1F6B56] hover:bg-[#D4E7DF] dark:bg-[#1E342E] dark:text-[#6AD4B2]"
                  >
                    <Target className="h-3.5 w-3.5" />
                    <span>Practice these</span>
                  </button>
                </div>
              )}

              <div className="flex items-start gap-2.5 rounded-2xl border border-[#B8D7CC] bg-[#DDF0E9]/70 p-4 text-xs leading-relaxed text-[#1D4B3D] dark:border-[#2C5A4C] dark:bg-[#1E342E] dark:text-[#C6F0DF]">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[#2F8F74] dark:text-[#6AD4B2]" />
                <span>
                  Early ideas unlock the ones after them — spending a few extra minutes on weak spots pays off fast.
                </span>
              </div>
            </aside>
          </div>
        )}

        {/* Expanded Concept Journey Cards Tab */}
        {activeSubTab === 'journey' && (
          <div className="grid gap-4 md:grid-cols-2">
            {courseKcs.map((kc) => {
              const tone = getMasteryTone(kc.masteryScore, kc.attemptsCount);
              const prereqNames = kc.prerequisiteKcIds
                .map((id) => kcMap.get(id)?.name || id)
                .join(', ');
              return (
                <div
                  key={kc.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#EAE5DA] bg-white p-5 dark:border-[#363344] dark:bg-[#272531]"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${tone.badge}`}>
                        {tone.label}
                      </span>
                      <span className="font-mono text-sm font-semibold tabular-nums text-[#2B2733] dark:text-[#F8F5EE]">
                        {kc.masteryScore}%
                      </span>
                    </div>
                    <h3 className="mt-2.5 font-display text-lg font-medium text-[#2B2733] dark:text-[#F8F5EE]">
                      {kc.name}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#6B716E] dark:text-[#A9A5B5]">
                      {kc.learningObjective}
                    </p>
                    {prereqNames && (
                      <p className="mt-2 text-[11px] text-[#6B716E] dark:text-[#9A96A8]">
                        Builds on: <span className="font-medium text-[#2B2733] dark:text-[#EAE6DD]">{prereqNames}</span>
                      </p>
                    )}
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-[#EFECE5] pt-3.5 dark:border-[#363344]">
                    <span className="text-xs text-[#6B716E] dark:text-[#9A96A8]">
                      {kc.attemptsCount} practice {kc.attemptsCount === 1 ? 'try' : 'tries'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onStartPractice(selectedCourse.id, kc.id)}
                      className="rounded-xl bg-[#2F8F74] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1F6B56] dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
                    >
                      Practice
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Outline Editor Tab */}
        {activeSubTab === 'editor' && editDraft && (
          <div className="space-y-5 card-figma p-6 dark:border-[#363344] dark:bg-[#272531]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
                Tweak your course outline
              </h2>
              <button
                type="button"
                disabled={savingOutline}
                onClick={() => void handleSaveOutline()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F8F74] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1F6B56] disabled:opacity-60 dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
              >
                {savingOutline ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>Save changes</span>
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#4F5A56] dark:text-[#C4C0CE]">
                  Course title
                </label>
                <input
                  type="text"
                  value={editDraft.title}
                  onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3.5 py-2 text-sm text-[#2B2733] focus:border-[#2F8F74] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4F5A56] dark:text-[#C4C0CE]">
                  Target exam date (optional)
                </label>
                <input
                  type="date"
                  value={editDraft.examDate}
                  onChange={(e) => setEditDraft({ ...editDraft, examDate: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3.5 py-2 text-sm text-[#2B2733] focus:border-[#2F8F74] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4F5A56] dark:text-[#C4C0CE]">
                Description
              </label>
              <textarea
                rows={2}
                value={editDraft.description}
                onChange={(e) => setEditDraft({ ...editDraft, description: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3.5 py-2 text-sm text-[#2B2733] focus:border-[#2F8F74] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
              />
            </div>

            <div className="space-y-3">
              {editDraft.modules.map((mod, mIdx) => (
                <div
                  key={mod.id}
                  className="rounded-2xl border border-[#EFECE5] bg-[#FCFBF8] p-4 dark:border-[#363344] dark:bg-[#1E1D25]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={mod.title}
                      onChange={(e) => {
                        const next = [...editDraft.modules];
                        next[mIdx] = { ...mod, title: e.target.value };
                        setEditDraft({ ...editDraft, modules: next });
                      }}
                      className="flex-1 rounded-xl border border-[#EAE5DA] bg-white px-3 py-1.5 text-sm font-medium text-[#2B2733] dark:border-[#363344] dark:bg-[#272531] dark:text-[#F8F5EE]"
                    />
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={mIdx === 0}
                        onClick={() => {
                          const next = [...editDraft.modules];
                          [next[mIdx - 1], next[mIdx]] = [next[mIdx], next[mIdx - 1]];
                          setEditDraft({ ...editDraft, modules: next });
                        }}
                        className="rounded-lg p-1.5 text-[#6B716E] hover:bg-white disabled:opacity-30 dark:hover:bg-[#2C2A38]"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={mIdx === editDraft.modules.length - 1}
                        onClick={() => {
                          const next = [...editDraft.modules];
                          [next[mIdx + 1], next[mIdx]] = [next[mIdx], next[mIdx + 1]];
                          setEditDraft({ ...editDraft, modules: next });
                        }}
                        className="rounded-lg p-1.5 text-[#6B716E] hover:bg-white disabled:opacity-30 dark:hover:bg-[#2C2A38]"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditDraft({
                            ...editDraft,
                            modules: editDraft.modules.filter((_, i) => i !== mIdx),
                          })
                        }
                        className="rounded-lg p-1.5 text-[#6B716E] hover:text-[#C4533E]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 space-y-2">
                    {mod.lessons.map((les, lIdx) => (
                      <div key={les.id} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={les.title}
                          onChange={(e) => {
                            const next = [...editDraft.modules];
                            const lessons = [...mod.lessons];
                            lessons[lIdx] = { ...les, title: e.target.value };
                            next[mIdx] = { ...mod, lessons };
                            setEditDraft({ ...editDraft, modules: next });
                          }}
                          className="flex-1 rounded-lg border border-[#EAE5DA] bg-white px-2.5 py-1.5 text-xs text-[#2B2733] dark:border-[#363344] dark:bg-[#272531] dark:text-[#F8F5EE]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...editDraft.modules];
                            next[mIdx] = {
                              ...mod,
                              lessons: mod.lessons.filter((_, i) => i !== lIdx),
                            };
                            setEditDraft({ ...editDraft, modules: next });
                          }}
                          className="rounded-lg p-1 text-[#6B716E] hover:text-[#C4533E]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const next = [...editDraft.modules];
                        next[mIdx] = {
                          ...mod,
                          lessons: [
                            ...mod.lessons,
                            {
                              id: makeId('les'),
                              title: 'New lesson topic',
                              summary: 'Custom lesson added in course outline editor.',
                              estimatedMinutes: 8,
                              kcIds: courseKcs[0] ? [courseKcs[0].id] : [],
                            },
                          ],
                        };
                        setEditDraft({ ...editDraft, modules: next });
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#2F8F74] hover:underline dark:text-[#6AD4B2]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add lesson</span>
                    </button>
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setEditDraft({
                    ...editDraft,
                    modules: [
                      ...editDraft.modules,
                      {
                        id: makeId('mod'),
                        title: `Module ${editDraft.modules.length + 1}: New Unit`,
                        objective: 'Explore additional topics in this course.',
                        position: editDraft.modules.length + 1,
                        lessons: [],
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-[#C9C2B4] px-4 py-2 text-xs font-medium text-[#4F5A56] hover:border-[#2F8F74] dark:border-[#3A384A] dark:text-[#C4C0CE]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add module</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // 3. COURSES DIRECTORY VIEW
  // =========================================================================
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2F8F74] dark:text-[#6AD4B2]">
            Your library
          </p>
          <h1 className="mt-1 font-display text-3xl font-medium tracking-tight text-[#2B2733] dark:text-[#F8F5EE]">
            Your courses
          </h1>
          <p className="mt-1 text-sm text-[#6B716E] dark:text-[#A9A5B5]">
            Calm, bite-sized courses built from your notes or any topic you want to learn.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenCreateCourse}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F8F74] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1F6B56] dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
        >
          <Plus className="h-4 w-4" />
          <span>New course</span>
        </button>
      </div>

      {courses.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#D9D3C7] bg-white p-12 text-center dark:border-[#363344] dark:bg-[#272531]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DDF0E9] text-[#2F8F74] dark:bg-[#1E342E] dark:text-[#6AD4B2]">
            <Sparkles className="h-6 w-6" />
          </div>
          <h3 className="mt-4 font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
            No courses yet
          </h3>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-[#6B716E] dark:text-[#A9A5B5]">
            Drop in lecture notes, slides, or simply type a topic to build your first course.
          </p>
          <button
            type="button"
            onClick={onOpenCreateCourse}
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#2F8F74] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1F6B56] dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
          >
            <Plus className="h-4 w-4" />
            <span>Create your first course</span>
          </button>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {courses.map((course) => {
            const kcs = kcsByCourse[course.id] || [];
            const avg =
              kcs.length > 0
                ? Math.round(kcs.reduce((s, k) => s + k.masteryScore, 0) / kcs.length)
                : 0;
            const totalLessons = course.modules.reduce((s, m) => s + m.lessons.length, 0);
            const doneLessons = Object.values(lessonsByCourse[course.id] || {}).filter(
              (l) => l.completed,
            ).length;
            const days = getDaysUntil(course.examDate);

            return (
              <div
                key={course.id}
                className="flex flex-col justify-between card-figma p-6 transition-colors hover:border-[#2F8F74]/45 dark:border-[#363344] dark:bg-[#272531] dark:hover:border-[#6AD4B2]/45"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider">
                    <span className="rounded-md bg-[#F3EFE6] px-2.5 py-0.5 text-[#4F5A56] dark:bg-[#2C2A38] dark:text-[#C4C0CE]">
                      {course.subject}
                    </span>
                    {days !== null && days >= 0 ? (
                      <span className="rounded-md bg-[#FDEBD5] px-2.5 py-0.5 text-[#A65F20] dark:bg-[#332721] dark:text-[#EBB275]">
                        Exam in {days}d
                      </span>
                    ) : (
                      <span className="font-mono text-[#6B716E] dark:text-[#9A96A8]">
                        {doneLessons}/{totalLessons} lessons
                      </span>
                    )}
                  </div>
                  <h3 className="mt-3 font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
                    {course.title}
                  </h3>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#6B716E] dark:text-[#A9A5B5]">
                    {course.description}
                  </p>

                  <div className="mt-5 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#6B716E] dark:text-[#9A96A8]">
                        {course.modules.length} modules · {doneLessons}/{totalLessons} lessons
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-[#2F8F74] dark:text-[#6AD4B2]">
                        {avg}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFECE5] dark:bg-[#2C2A38]">
                      <div
                        className="h-full rounded-full bg-[#2F8F74] dark:bg-[#6AD4B2]"
                        style={{ width: `${Math.max(avg > 0 ? 4 : 0, avg)}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex items-center gap-2.5 border-t border-[#EFECE5] pt-4 dark:border-[#363344]">
                  <button
                    type="button"
                    onClick={() => onSelectCourse(course.id)}
                    className="flex-1 rounded-xl bg-[#2F8F74] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1F6B56] dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
                  >
                    Open course
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartPractice(course.id)}
                    className="rounded-xl border border-[#EAE5DA] px-4 py-2.5 text-xs font-medium text-[#2B2733] hover:bg-[#F3EFE6] dark:border-[#363344] dark:text-[#F8F5EE] dark:hover:bg-[#2C2A38]"
                  >
                    Practice
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
