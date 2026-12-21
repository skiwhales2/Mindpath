import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Loader2,
  MessageSquare,
  Plus,
  Search,
  Send,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { generateValidatedExercises, streamTutorReply } from '../lib/api';
import {
  loadMaterialChunks,
  makeId,
  saveExerciseRecord,
  saveTutorThreadRecord,
} from '../lib/db';
import type {
  Course,
  Exercise,
  KnowledgeComponent,
  LessonContent,
  StudyMaterial,
  TutorMessage,
  TutorMode,
  TutorThread,
} from '../types/mindpath';
import type { TutorOpenContext } from '../lib/tutorPrompt';
import { MathText } from './MathText';

interface TutorPanelProps {
  uid: string;
  isDrawer?: boolean;
  onCloseDrawer?: () => void;
  courses: Course[];
  materials: StudyMaterial[];
  kcsByCourse: Record<string, KnowledgeComponent[]>;
  lessonsByCourse: Record<string, Record<string, LessonContent>>;
  tutorThreads: TutorThread[];
  initialContext: TutorOpenContext | null;
  onThreadsChange: React.Dispatch<React.SetStateAction<TutorThread[]>>;
  onExercisesChange: React.Dispatch<React.SetStateAction<Exercise[]>>;
  onNavigateToPractice: (courseId: string, kcId?: string) => void;
}

const TUTOR_MODES: Array<{ id: TutorMode; label: string; hint: string }> = [
  { id: 'explain', label: 'Explain simply', hint: 'Clear intuition + everyday analogy' },
  { id: 'deep_dive', label: 'Go deeper', hint: 'First-principles derivation' },
  { id: 'socratic', label: 'Coach me', hint: 'Guides you with gentle questions' },
  { id: 'worked_example', label: 'Walk through', hint: 'Step-by-step solved example' },
  { id: 'misconception', label: 'Spot my slip', hint: 'Repairs common mix-ups' },
  { id: 'exam_prep', label: 'Exam angle', hint: 'High-yield framing & pitfalls' },
];

const QUICK_PROMPTS = [
  'Explain this idea simply with an everyday analogy',
  'Walk me through a concrete worked example step by step',
  'Ask me a gentle question to test if I really get it',
  'What mistake do students most commonly make here?',
];

function getThreadTimestampMs(thread: TutorThread): number {
  const lastMsg = thread.messages[thread.messages.length - 1];
  if (lastMsg?.createdAt) {
    const parsed = new Date(lastMsg.createdAt).getTime();
    if (Number.isFinite(parsed)) return parsed;
  }
  const u = thread.updatedAt;
  if (u && typeof u === 'object') {
    if ('toMillis' in u && typeof (u as { toMillis: () => number }).toMillis === 'function') {
      return (u as { toMillis: () => number }).toMillis();
    }
    if ('seconds' in u && typeof (u as { seconds: number }).seconds === 'number') {
      return (u as { seconds: number }).seconds * 1000;
    }
  }
  if (typeof u === 'string' || typeof u === 'number') {
    const parsed = new Date(u).getTime();
    if (Number.isFinite(parsed)) return parsed;
  }
  if (u instanceof Date) {
    return u.getTime();
  }
  return 0;
}

export const TutorPanel: React.FC<TutorPanelProps> = ({
  uid,
  isDrawer = false,
  onCloseDrawer,
  courses,
  materials,
  kcsByCourse,
  lessonsByCourse,
  tutorThreads,
  initialContext,
  onThreadsChange,
  onExercisesChange,
  onNavigateToPractice,
}) => {
  const [courseId, setCourseId] = useState<string>(
    initialContext?.courseId || courses[0]?.id || '',
  );
  const [lessonId, setLessonId] = useState<string>(initialContext?.lessonId || '');
  const [kcId, setKcId] = useState<string>(initialContext?.kcId || '');
  const [mode, setMode] = useState<TutorMode>(initialContext?.initialMode || 'explain');
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [threadSearch, setThreadSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [isPrefilledDraft, setIsPrefilledDraft] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [sending, setSending] = useState(false);
  const [convertingExercise, setConvertingExercise] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastAutoCourseIdRef = useRef<string | null>(null);
  const lastConsumedDraftNonceRef = useRef<number | null>(null);

  useEffect(() => {
    if (initialContext?.courseId) {
      setCourseId(initialContext.courseId);
      setLessonId(initialContext.lessonId || '');
      setKcId(initialContext.kcId || '');
    } else {
      if (initialContext?.lessonId !== undefined) setLessonId(initialContext.lessonId || '');
      if (initialContext?.kcId !== undefined) setKcId(initialContext.kcId || '');
    }
    if (initialContext?.initialMode) setMode(initialContext.initialMode);
  }, [
    initialContext?.courseId,
    initialContext?.lessonId,
    initialContext?.kcId,
    initialContext?.initialMode,
  ]);

  // Pre-fill the composer without auto-sending whenever a fresh draftNonce arrives
  useEffect(() => {
    if (
      initialContext?.draftNonce !== undefined &&
      initialContext.draftNonce !== lastConsumedDraftNonceRef.current &&
      initialContext.initialDraft !== undefined
    ) {
      lastConsumedDraftNonceRef.current = initialContext.draftNonce;
      setDraft(initialContext.initialDraft);
      setIsPrefilledDraft(Boolean(initialContext.initialDraft.trim()));
      setStatusNote(null);
      requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }
      });
    }
  }, [initialContext?.draftNonce, initialContext?.initialDraft]);

  // Auto-size textarea smoothly for multi-line formatted question drafts
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(Math.max(el.scrollHeight, 56), 220);
    el.style.height = `${nextHeight}px`;
  }, [draft]);

  const activeCourse = courses.find((c) => c.id === courseId) || courses[0] || null;
  const courseKcs = useMemo(
    () => (activeCourse ? kcsByCourse[activeCourse.id] || [] : []),
    [activeCourse, kcsByCourse],
  );
  const courseLessonsMap = useMemo(
    () => (activeCourse ? lessonsByCourse[activeCourse.id] || {} : {}),
    [activeCourse, lessonsByCourse],
  );
  const allCourseOutlines = useMemo(
    () =>
      activeCourse
        ? activeCourse.modules.flatMap((m) =>
            m.lessons.map((l) => ({
              id: l.id,
              title: l.title,
              moduleTitle: m.title,
              summary: l.summary,
              kcIds: l.kcIds,
              generated: courseLessonsMap[l.id] || null,
            })),
          )
        : [],
    [activeCourse, courseLessonsMap],
  );
  const activeLessonOutline =
    allCourseOutlines.find((l) => l.id === lessonId) || null;
  const activeLessonContent = activeLessonOutline?.generated || null;
  const activeKc = courseKcs.find((k) => k.id === kcId) || courseKcs[0] || null;

  // Strictly scope and sort threads to the active course (newest first)
  const courseThreads = useMemo(() => {
    if (!activeCourse) return [];
    return tutorThreads
      .filter((t) => t.courseId === activeCourse.id)
      .sort((a, b) => getThreadTimestampMs(b) - getThreadTimestampMs(a));
  }, [tutorThreads, activeCourse]);

  // On initial mount or whenever switching courses:
  // - new course with 0 chats -> blank slate (null)
  // - returning course with saved chats -> latest chat for that course
  useEffect(() => {
    const nextCourseId = activeCourse?.id || null;
    if (nextCourseId !== lastAutoCourseIdRef.current) {
      lastAutoCourseIdRef.current = nextCourseId;
      setActiveThreadId(courseThreads[0]?.id || null);
      setStatusNote(null);
      setThreadSearch('');
    }
  }, [activeCourse?.id, courseThreads]);

  const activeThread = useMemo(
    () => courseThreads.find((t) => t.id === activeThreadId) || null,
    [courseThreads, activeThreadId],
  );

  // Group course-scoped threads into Today / This week / Earlier
  const groupedThreads = useMemo(() => {
    const q = threadSearch.trim().toLowerCase();
    const filtered = courseThreads.filter((t) =>
      q ? t.title.toLowerCase().includes(q) : true,
    );
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const weekAgo = todayStart.getTime() - 6 * 86400000;

    const groups: { today: TutorThread[]; week: TutorThread[]; earlier: TutorThread[] } = {
      today: [],
      week: [],
      earlier: [],
    };
    for (const t of filtered) {
      const ts = getThreadTimestampMs(t);
      if (ts >= todayStart.getTime()) groups.today.push(t);
      else if (ts >= weekAgo) groups.week.push(t);
      else groups.earlier.push(t);
    }
    return groups;
  }, [courseThreads, threadSearch]);

  const totalFilteredThreads =
    groupedThreads.today.length + groupedThreads.week.length + groupedThreads.earlier.length;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.messages.length, streamingText]);

  const startNewThread = () => {
    setActiveThreadId(null);
    setStatusNote(null);
  };

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || !activeCourse || sending) return;

    setSending(true);
    setStatusNote(null);
    setDraft('');
    setIsPrefilledDraft(false);
    setStreamingText('');

    const userMessage: TutorMessage = {
      id: makeId('msg'),
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };

    const existingThread = activeThread;
    const threadId = existingThread ? existingThread.id : makeId('thr');
    const historyBefore = existingThread ? existingThread.messages : [];
    const updatedMessagesWithUser = [...historyBefore, userMessage];

    const optimisticThread: TutorThread = {
      id: threadId,
      ownerId: uid,
      courseId: activeCourse.id,
      lessonId: lessonId || '',
      kcId: activeKc?.id || '',
      title: existingThread?.title || trimmed.slice(0, 60),
      mode,
      messages: updatedMessagesWithUser,
    };

    onThreadsChange((prev) => {
      const exists = prev.some((t) => t.id === threadId);
      return exists
        ? prev.map((t) => (t.id === threadId ? optimisticThread : t))
        : [optimisticThread, ...prev];
    });
    setActiveThreadId(threadId);

    try {
      const matMap = new Map(materials.map((m) => [m.id, m.title]));
      const chunks = await loadMaterialChunks(uid, activeCourse.materialIds);
      const sourceChunks = chunks.slice(0, 6).map((c) => ({
        materialTitle: matMap.get(c.materialId) || 'Source',
        pageOrSection: c.pageOrSection,
        content: c.content,
      }));

      const courseOutline = {
        description: activeCourse.description,
        modules: activeCourse.modules.map((m) => ({
          title: m.title,
          objective: m.objective,
          lessons: m.lessons.map((l) => ({
            id: l.id,
            title: l.title,
            summary: l.summary,
            isGenerated: Boolean(courseLessonsMap[l.id]),
          })),
        })),
        kcs: courseKcs.map((k) => ({
          code: k.code,
          name: k.name,
          learningObjective: k.learningObjective,
          masteryScore: k.masteryScore,
        })),
      };

      const serializeLesson = (l: LessonContent) => ({
        title: l.title,
        difficulty: l.difficulty,
        learningObjective: l.learningObjective,
        introduction: l.introduction,
        coreExplanation: l.coreExplanation,
        workedExample: l.workedExample,
        visualAid: l.visualAid
          ? {
              title: l.visualAid.title,
              caption: l.visualAid.caption,
              nodes: l.visualAid.nodes.map((n) => ({ label: n.label, detail: n.detail })),
            }
          : undefined,
        misconceptions: l.misconceptions,
        knowledgeCheck: l.knowledgeCheck,
        summary: l.summary,
        sourceRefs: l.sourceRefs,
      });

      const otherGeneratedLessons = Object.values(courseLessonsMap)
        .filter((l) => !activeLessonContent || l.id !== activeLessonContent.id)
        .slice(0, 5)
        .map(serializeLesson);

      let accumulated = '';
      await streamTutorReply(
        {
          mode,
          courseTitle: activeCourse.title,
          courseOutline,
          lessonTitle: activeLessonOutline?.title,
          lessonContent: activeLessonContent ? serializeLesson(activeLessonContent) : undefined,
          generatedLessons:
            otherGeneratedLessons.length > 0 ? otherGeneratedLessons : undefined,
          kcName: activeKc?.name,
          kcMastery: activeKc?.masteryScore,
          sourceChunks: sourceChunks.length > 0 ? sourceChunks : undefined,
          history: historyBefore.map((m) => ({ role: m.role, content: m.content })),
          message: trimmed,
        },
        (delta) => {
          accumulated += delta;
          setStreamingText(accumulated);
        },
      );

      const modelMessage: TutorMessage = {
        id: makeId('msg'),
        role: 'model',
        content: accumulated || 'Let us look at that idea together.',
        createdAt: new Date().toISOString(),
      };

      const finalMessages = [...updatedMessagesWithUser, modelMessage].slice(-60);
      const saved = await saveTutorThreadRecord(
        uid,
        {
          id: threadId,
          courseId: activeCourse.id,
          lessonId: lessonId || existingThread?.lessonId || '',
          kcId: activeKc?.id || existingThread?.kcId || '',
          title: optimisticThread.title,
          mode,
          messages: finalMessages,
        },
        !existingThread,
      );

      onThreadsChange((prev) => prev.map((t) => (t.id === threadId ? saved : t)));
      setStreamingText('');
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : 'Unable to reach your tutor right now.');
    } finally {
      setSending(false);
    }
  };

  const handleTurnIntoPractice = async () => {
    if (!activeCourse || !activeKc || convertingExercise) return;
    setConvertingExercise(true);
    setStatusNote(null);
    try {
      const res = await generateValidatedExercises({
        courseTitle: activeCourse.title,
        subject: activeCourse.subject,
        kc: activeKc,
        difficulty: activeKc.difficulty,
        requestedTypes: ['multiple_choice', 'explain_it'],
        count: 2,
      });
      const created: Exercise[] = [];
      for (const item of res.exercises) {
        const saved = await saveExerciseRecord(uid, {
          id: makeId('ex'),
          courseId: activeCourse.id,
          kcId: activeKc.id,
          type: item.type,
          difficulty: item.difficulty,
          prompt: item.prompt,
          data: {
            ...(item.options ? { options: item.options } : {}),
            ...(item.correctAnswer ? { correctAnswer: item.correctAnswer } : {}),
            ...(item.expectedKeyPoints ? { expectedKeyPoints: item.expectedKeyPoints } : {}),
          },
          explanation: item.explanation,
          sourceRefs: item.sourceRefs,
          qaVerified: item.qaVerified,
          qaNotes: item.qaNotes,
          reported: false,
          savedToRevision: false,
        });
        created.push(saved);
      }
      onExercisesChange((prev) => [...created, ...prev]);
      setStatusNote(
        `Created ${created.length} practice questions for ${activeKc.name}.`,
      );
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : 'Could not create practice questions.');
    } finally {
      setConvertingExercise(false);
    }
  };

  const renderThreadGroup = (label: string, items: TutorThread[]) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-1">
        <p className="px-2.5 pt-2 text-[10px] font-semibold uppercase tracking-widest text-[#8E938F] dark:text-[#7E7A8E]">
          {label}
        </p>
        {items.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setActiveThreadId(t.id);
              if (t.courseId) setCourseId(t.courseId);
              setLessonId(t.lessonId || '');
              if (t.kcId) setKcId(t.kcId);
              setMode(t.mode);
            }}
            className={`w-full rounded-xl px-3 py-2 text-left transition-colors ${
              t.id === activeThreadId
                ? 'bg-[#DDF0E9] text-[#195847] dark:bg-[#1E342E] dark:text-[#6AD4B2]'
                : 'text-[#4F5A56] hover:bg-[#F3EFE6] dark:text-[#C4C0CE] dark:hover:bg-[#2C2A38]'
            }`}
          >
            <div className="truncate text-xs font-medium">{t.title}</div>
            <div className="mt-0.5 text-[10px] opacity-75">
              {t.messages.length} {t.messages.length === 1 ? 'message' : 'messages'}
            </div>
          </button>
        ))}
      </div>
    );
  };

  const messagesToDisplay = activeThread?.messages || [];

  return (
    <div
      className={
        isDrawer
          ? 'flex h-full flex-col bg-[#FCFBF8] dark:bg-[#1E1D25]'
          : 'grid min-h-[74vh] gap-5 lg:grid-cols-12'
      }
    >
      {/* Left Thread Sidebar (Full Page Mode) */}
      {!isDrawer && (
        <aside className="flex flex-col card-figma p-4 lg:col-span-4 xl:col-span-3 dark:border-[#363344] dark:bg-[#272531]">
          <div className="flex items-center justify-between border-b border-[#EFECE5] pb-3 dark:border-[#363344]">
            <h3 className="font-display text-lg font-medium text-[#1F2421] dark:text-[#F8F5EE]">
              Chats
            </h3>
            <button
              type="button"
              onClick={startNewThread}
              className="btn-teal px-3 py-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New</span>
            </button>
          </div>

          <div className="relative mt-3">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#8E938F]" />
            <input
              type="text"
              value={threadSearch}
              onChange={(e) => setThreadSearch(e.target.value)}
              placeholder="Search chats..."
              className="w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] py-2 pl-8 pr-3 text-xs text-[#1F2421] focus:border-[#257A64] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
            />
          </div>

          <div className="mt-2 flex-1 space-y-2 overflow-y-auto">
            {courseThreads.length === 0 ? (
              <p className="p-3 text-xs leading-relaxed text-[#6B716E] dark:text-[#9A96A8]">
                {activeCourse
                  ? `No chats for ${activeCourse.title} yet. Ask a question to start a fresh thread.`
                  : 'Your study chats will stay neatly organized here.'}
              </p>
            ) : totalFilteredThreads === 0 ? (
              <p className="p-3 text-xs leading-relaxed text-[#6B716E] dark:text-[#9A96A8]">
                No chats match your search.
              </p>
            ) : (
              <>
                {renderThreadGroup('Today', groupedThreads.today)}
                {renderThreadGroup('This week', groupedThreads.week)}
                {renderThreadGroup('Earlier', groupedThreads.earlier)}
              </>
            )}
          </div>
        </aside>
      )}

      {/* Main Tutor Chat Workspace */}
      <div
        className={
          isDrawer
            ? 'flex flex-1 flex-col overflow-hidden'
            : 'flex flex-col card-figma lg:col-span-8 xl:col-span-9 dark:border-[#363344] dark:bg-[#272531]'
        }
      >
        {/* Header & Context Selectors */}
        <div className="border-b border-[#EFECE5] p-4 sm:px-5 dark:border-[#363344]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#DDF0E9] text-[#257A64] dark:bg-[#1E342E] dark:text-[#6AD4B2]">
                <MessageSquare className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-base font-medium text-[#1F2421] dark:text-[#F8F5EE]">
                  Your study tutor
                </h2>
                <p className="text-[11px] text-[#6B716E] dark:text-[#9A96A8]">
                  Reads your generated lessons & uploaded notes
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isDrawer && activeCourse && (
                <button
                  type="button"
                  onClick={startNewThread}
                  title="Start a new chat for this course"
                  className="inline-flex items-center gap-1 rounded-xl border border-[#EAE5DA] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1F2421] hover:bg-[#F3EFE6] dark:border-[#363344] dark:bg-[#272531] dark:text-[#F8F5EE] dark:hover:bg-[#323040]"
                >
                  <Plus className="h-3.5 w-3.5 text-[#257A64] dark:text-[#6AD4B2]" />
                  <span className="hidden sm:inline">New</span>
                </button>
              )}
              {activeCourse && activeKc && (
                <button
                  type="button"
                  disabled={convertingExercise}
                  onClick={() => void handleTurnIntoPractice()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8D7CC] bg-[#DDF0E9] px-3 py-1.5 text-xs font-semibold text-[#195847] hover:bg-[#D4E7DF] disabled:opacity-60 dark:border-[#2C5A4C] dark:bg-[#1E342E] dark:text-[#6AD4B2]"
                >
                  {convertingExercise ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">Turn into practice</span>
                </button>
              )}
              {isDrawer && onCloseDrawer && (
                <button
                  type="button"
                  onClick={onCloseDrawer}
                  aria-label="Close tutor drawer"
                  className="rounded-xl p-1.5 text-[#6B716E] hover:bg-[#F3EFE6] dark:text-[#A9A5B5] dark:hover:bg-[#2C2A38]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <select
              value={activeCourse?.id || ''}
              onChange={(e) => {
                setCourseId(e.target.value);
                setLessonId('');
                setKcId('');
              }}
              className="max-w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3 py-1.5 text-xs text-[#1F2421] focus:border-[#257A64] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
            {allCourseOutlines.length > 0 && (
              <select
                value={activeLessonOutline?.id || ''}
                onChange={(e) => {
                  const nextLessonId = e.target.value;
                  setLessonId(nextLessonId);
                  const matched = allCourseOutlines.find((l) => l.id === nextLessonId);
                  if (matched?.kcIds?.[0]) setKcId(matched.kcIds[0]);
                }}
                className="max-w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3 py-1.5 text-xs text-[#1F2421] focus:border-[#257A64] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
              >
                <option value="">
                  All lessons ({Object.keys(courseLessonsMap).length} ready)
                </option>
                {allCourseOutlines.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title} {l.generated ? '· Ready' : ''}
                  </option>
                ))}
              </select>
            )}
            {courseKcs.length > 0 && (
              <select
                value={activeKc?.id || ''}
                onChange={(e) => setKcId(e.target.value)}
                className="max-w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3 py-1.5 text-xs text-[#1F2421] focus:border-[#257A64] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
              >
                {courseKcs.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name} ({k.masteryScore}%)
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* 6 Friendly Mode Pills */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {TUTOR_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                title={m.hint}
                onClick={() => setMode(m.id)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  mode === m.id
                    ? 'bg-[#257A64] text-white dark:bg-[#6AD4B2] dark:text-[#1C1B23]'
                    : 'bg-[#F3EFE6] text-[#4F5A56] hover:bg-[#EAE5DA] dark:bg-[#2C2A38] dark:text-[#C4C0CE]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Messages Stream */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {messagesToDisplay.length === 0 && !streamingText ? (
            <div className="space-y-4 py-4">
              <div className="rounded-2xl border border-[#EAE5DA] bg-[#FCFBF8] p-4 text-xs leading-relaxed text-[#4F5A56] dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#C4C0CE]">
                {activeCourse ? (
                  <>
                    Starting fresh for <strong className="font-semibold text-[#1F2421] dark:text-[#F8F5EE]">{activeCourse.title}</strong>. Ask anything about your lessons, formulas, or exam prep — I’ll cite your notes whenever I find a match.
                  </>
                ) : (
                  'Ask anything about your lessons, formulas, or exam prep. I’ll cite your notes whenever I find a match — and gently flag anything outside them.'
                )}
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {QUICK_PROMPTS.map((qp) => (
                  <button
                    key={qp}
                    type="button"
                    onClick={() => void sendMessage(qp)}
                    className="rounded-2xl border border-[#EAE5DA] bg-[#FCFBF8] p-3.5 text-left text-xs leading-relaxed text-[#1F2421] transition-colors hover:border-[#257A64] hover:bg-[#DDF0E9]/50 dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#EAE6DD] dark:hover:border-[#6AD4B2]"
                  >
                    {qp}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messagesToDisplay.map((msg) => {
                const isOutsideNotes =
                  msg.role === 'model' &&
                  /beyond uploaded material|not in your uploaded|general knowledge/i.test(
                    msg.content,
                  );
                return (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[88%] space-y-2 rounded-2xl px-4 py-3 text-sm ${
                        msg.role === 'user'
                          ? 'bg-[#257A64] text-white dark:bg-[#6AD4B2] dark:text-[#1C1B23]'
                          : 'border border-[#EAE5DA] bg-[#FCFBF8] text-[#1F2421] dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#EAE6DD]'
                      }`}
                    >
                      {isOutsideNotes && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#EFEBF9] px-2.5 py-0.5 text-[10px] font-semibold text-[#5A48AE] dark:bg-[#2F2948] dark:text-[#C4B8F5]">
                          General knowledge · not from your notes
                        </span>
                      )}
                      {msg.role === 'user' ? (
                        <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                      ) : (
                        <MathText text={msg.content} className="text-sm leading-relaxed" />
                      )}
                      {msg.role === 'model' && activeCourse && (
                        <div className="flex flex-wrap items-center gap-2 border-t border-[#EFECE5] pt-2 dark:border-[#2C2A38]">
                          <button
                            type="button"
                            onClick={() => void sendMessage('Can you go a little deeper on that?')}
                            className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-[#4F5A56] shadow-xs hover:text-[#1F2421] dark:bg-[#272531] dark:text-[#C4C0CE]"
                          >
                            Go deeper
                          </button>
                          {activeKc && (
                            <button
                              type="button"
                              disabled={convertingExercise}
                              onClick={() => void handleTurnIntoPractice()}
                              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-[#195847] shadow-xs hover:bg-[#DDF0E9] dark:bg-[#272531] dark:text-[#6AD4B2]"
                            >
                              <Sparkles className="h-3 w-3" />
                              Turn this into practice questions
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              {streamingText && (
                <div className="flex justify-start">
                  <div className="max-w-[88%] rounded-2xl border border-[#EAE5DA] bg-[#FCFBF8] px-4 py-3 text-sm dark:border-[#363344] dark:bg-[#1E1D25]">
                    <MathText text={streamingText} className="text-sm leading-relaxed" />
                  </div>
                </div>
              )}
            </>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Active lesson source chip */}
        {activeLessonOutline && (
          <div className="mx-4 mb-2 flex items-center gap-1.5 text-[11px] text-[#6B716E] dark:text-[#9A96A8]">
            <FileText className="h-3.5 w-3.5 text-[#257A64] dark:text-[#6AD4B2]" />
            <span className="truncate">Grounded in: {activeLessonOutline.title}</span>
          </div>
        )}

        {statusNote && (
          <div className="mx-4 mb-2 flex items-center justify-between gap-2 rounded-xl border border-[#B8D7CC] bg-[#DDF0E9] px-3.5 py-2 text-xs text-[#1D4B3D] dark:border-[#2C5A4C] dark:bg-[#1E342E] dark:text-[#C6F0DF]">
            <span>{statusNote}</span>
            {activeCourse && statusNote.startsWith('Created') && (
              <button
                type="button"
                onClick={() => onNavigateToPractice(activeCourse.id, activeKc?.id)}
                className="inline-flex shrink-0 items-center gap-1 font-semibold underline"
              >
                <Target className="h-3 w-3" />
                <span>Practice now</span>
              </button>
            )}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(draft);
          }}
          className="border-t border-[#EFECE5] p-4 dark:border-[#363344]"
        >
          {isPrefilledDraft && draft.trim() && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[#B8D7CC] bg-[#DDF0E9]/70 px-3 py-1.5 text-[11px] font-medium text-[#195847] dark:border-[#2C5A4C] dark:bg-[#1E342E]/80 dark:text-[#6AD4B2]">
              <span>Ready to review — edit anything before sending</span>
              <button
                type="button"
                onClick={() => {
                  setDraft('');
                  setIsPrefilledDraft(false);
                  textareaRef.current?.focus();
                }}
                className="shrink-0 font-semibold underline hover:opacity-80"
              >
                Clear
              </button>
            </div>
          )}
          <div className="flex items-end gap-2">
            <textarea
              ref={textareaRef}
              rows={2}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (!e.target.value.trim()) setIsPrefilledDraft(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage(draft);
                }
              }}
              placeholder={
                activeCourse
                  ? `Ask about ${activeKc?.name || activeCourse.title}...`
                  : 'Create a course first to chat with your tutor'
              }
              disabled={!activeCourse || sending}
              className="max-h-[220px] min-h-[56px] flex-1 resize-none overflow-y-auto rounded-2xl border border-[#EAE5DA] bg-[#FCFBF8] px-4 py-2.5 text-sm leading-relaxed text-[#1F2421] focus:border-[#257A64] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
            />
            <button
              type="submit"
              disabled={!activeCourse || sending || !draft.trim()}
              aria-label="Send message"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#257A64] text-white hover:bg-[#195847] disabled:opacity-40 dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
