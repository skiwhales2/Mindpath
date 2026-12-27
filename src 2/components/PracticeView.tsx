import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Flag,
  GripVertical,
  Layers,
  Loader2,
  MessageSquare,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { generateValidatedExercises, gradeExplainItAnswer } from '../lib/api';
import {
  deleteExerciseRecord,
  loadMaterialChunks,
  makeId,
  saveExerciseRecord,
  saveFlashcardRecord,
  savePracticeAttempt,
  updateExerciseFlags,
  updateKcMasteryRecord,
} from '../lib/db';
import { updateKcAfterAttempt } from '../lib/mastery';
import type {
  AdaptiveRecommendation,
  Course,
  DifficultyLevel,
  Exercise,
  ExerciseType,
  Flashcard,
  KnowledgeComponent,
  PracticeAttempt,
  StudyMaterial,
  UserProfile,
} from '../types/mindpath';
import { formatPracticeQuestionDraft } from '../lib/tutorPrompt';
import { MathText } from './MathText';

interface PracticeViewProps {
  uid: string;
  profile: UserProfile;
  courses: Course[];
  materials: StudyMaterial[];
  kcsByCourse: Record<string, KnowledgeComponent[]>;
  exercises: Exercise[];
  recommendations: AdaptiveRecommendation[];
  initialCourseId: string | null;
  initialKcId: string | null;
  onExercisesChange: React.Dispatch<React.SetStateAction<Exercise[]>>;
  onFlashcardsChange: React.Dispatch<React.SetStateAction<Flashcard[]>>;
  onKcsChange: React.Dispatch<React.SetStateAction<Record<string, KnowledgeComponent[]>>>;
  onAttemptsChange: React.Dispatch<React.SetStateAction<PracticeAttempt[]>>;
  onAwardXp: (xpDelta: number) => Promise<void>;
  onCheckAchievements: (overrides?: {
    explainHighScoresCount?: number;
    masteredCount?: number;
  }) => Promise<void>;
  onOpenTutorWithContext: (ctx: {
    courseId: string;
    kcId?: string;
    initialMode?: 'misconception' | 'worked_example' | 'explain';
    initialDraft?: string;
    draftNonce?: number;
  }) => void;
  onOpenCourse: (courseId: string) => void;
}

const TYPE_META: Record<ExerciseType, { label: string; desc: string }> = {
  multiple_choice: { label: 'Multiple choice', desc: 'Pick the best option' },
  fill_blank: { label: 'Fill in the blank', desc: 'Short exact answer' },
  matching: { label: 'Matching pairs', desc: 'Tap tiles to pair concepts' },
  ordering: { label: 'Order the steps', desc: 'Put a derivation in order' },
  find_mistake: { label: 'Spot the mistake', desc: 'Find the slipped step' },
  explain_it: { label: 'Explain it', desc: 'In your own words (rubric)' },
};

const PAIR_BADGE_COLORS = [
  'bg-[#2F8F74] text-white dark:bg-[#6AD4B2] dark:text-[#1C1B23]',
  'bg-[#4E7EE6] text-white',
  'bg-[#E09145] text-white',
  'bg-[#7C6BD6] text-white',
  'bg-[#C4533E] text-white',
];

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const PracticeView: React.FC<PracticeViewProps> = ({
  uid,
  profile,
  courses,
  materials,
  kcsByCourse,
  exercises,
  recommendations,
  initialCourseId,
  initialKcId,
  onExercisesChange,
  onFlashcardsChange,
  onKcsChange,
  onAttemptsChange,
  onAwardXp,
  onCheckAchievements,
  onOpenTutorWithContext,
  onOpenCourse,
}) => {
  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    initialCourseId || recommendations[0]?.courseId || courses[0]?.id || '',
  );
  const [selectedKcId, setSelectedKcId] = useState<string>(initialKcId || 'all');
  const [filterMode, setFilterMode] = useState<'all' | 'saved'>('all');
  const [currentIndex, setCurrentIndex] = useState(0);

  // Exercise interaction states
  const [mcChoice, setMcChoice] = useState('');
  const [blankInput, setBlankInput] = useState('');
  const [matchingChoices, setMatchingChoices] = useState<Record<string, string>>({});
  const [activeMatchLeft, setActiveMatchLeft] = useState<string | null>(null);
  const [rightOptionsShuffled, setRightOptionsShuffled] = useState<string[]>([]);
  const [orderedSteps, setOrderedSteps] = useState<string[]>([]);
  const [mistakeLineIdx, setMistakeLineIdx] = useState<number | null>(null);
  const [explainInput, setExplainInput] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [inSession, setInSession] = useState(false);
  const [genNotice, setGenNotice] = useState<string | null>(null);
  const [consecutiveMisses, setConsecutiveMisses] = useState(0);
  const [feedback, setFeedback] = useState<{
    isCorrect: boolean;
    score: number;
    xpAwarded: number;
    message: string;
    missingConcepts?: string[];
    followUpTip?: string;
    correctedLine?: string;
  } | null>(null);
  const [savedFlashcardIds, setSavedFlashcardIds] = useState<Set<string>>(new Set());

  // Customize Practice Set Modal State
  const [showCustomizeDialog, setShowCustomizeDialog] = useState(false);
  const [customCount, setCustomCount] = useState(6);
  const [customDifficulty, setCustomDifficulty] = useState<DifficultyLevel>('intermediate');
  const [customKcId, setCustomKcId] = useState<string>('');
  const [customTypes, setCustomTypes] = useState<ExerciseType[]>([
    'multiple_choice',
    'fill_blank',
    'matching',
    'ordering',
    'find_mistake',
    'explain_it',
  ]);

  useEffect(() => {
    if (initialCourseId) setSelectedCourseId(initialCourseId);
    if (initialKcId) setSelectedKcId(initialKcId);
  }, [initialCourseId, initialKcId]);

  const activeCourse = courses.find((c) => c.id === selectedCourseId) || courses[0] || null;
  const courseKcs = useMemo(
    () => (activeCourse ? kcsByCourse[activeCourse.id] || [] : []),
    [activeCourse, kcsByCourse],
  );
  const kcMap = useMemo(() => new Map(courseKcs.map((k) => [k.id, k])), [courseKcs]);

  const filteredExercises = useMemo(() => {
    return exercises.filter((ex) => {
      if (activeCourse && ex.courseId !== activeCourse.id) return false;
      if (selectedKcId !== 'all' && ex.kcId !== selectedKcId) return false;
      if (filterMode === 'saved' && !ex.savedToRevision) return false;
      return true;
    });
  }, [exercises, activeCourse, selectedKcId, filterMode]);

  const currentExercise =
    filteredExercises.length > 0
      ? filteredExercises[currentIndex % filteredExercises.length]
      : null;

  useEffect(() => {
    setMcChoice('');
    setBlankInput('');
    setMatchingChoices({});
    setActiveMatchLeft(null);
    setMistakeLineIdx(null);
    setExplainInput('');
    setFeedback(null);
    if (currentExercise?.type === 'matching' && currentExercise.data.pairs) {
      setRightOptionsShuffled(shuffleArray(currentExercise.data.pairs.map((p) => p.right)));
    } else {
      setRightOptionsShuffled([]);
    }
    if (currentExercise?.type === 'ordering' && currentExercise.data.steps) {
      setOrderedSteps(shuffleArray(currentExercise.data.steps));
    } else {
      setOrderedSteps([]);
    }
  }, [currentExercise?.id]);

  const activeRec = useMemo(() => {
    if (!activeCourse) return recommendations[0] || null;
    return (
      recommendations.find(
        (r) =>
          r.courseId === activeCourse.id &&
          (selectedKcId === 'all' || r.kcId === selectedKcId),
      ) || recommendations[0] || null
    );
  }, [recommendations, activeCourse, selectedKcId]);

  const openCustomizeDialog = (presetDifficulty?: DifficultyLevel) => {
    if (!activeCourse) return;
    const defaultKc =
      (selectedKcId !== 'all' ? kcMap.get(selectedKcId) : undefined) ||
      (activeRec && activeRec.courseId === activeCourse.id
        ? kcMap.get(activeRec.kcId)
        : undefined) ||
      courseKcs[0];
    setCustomKcId(defaultKc?.id || '');
    setCustomDifficulty(
      presetDifficulty || defaultKc?.difficulty || activeCourse.difficulty || 'intermediate',
    );
    setShowCustomizeDialog(true);
  };

  const toggleCustomType = (type: ExerciseType) => {
    setCustomTypes((prev) => {
      if (prev.includes(type)) {
        return prev.length > 1 ? prev.filter((t) => t !== type) : prev;
      }
      return [...prev, type];
    });
  };

  const handleGenerateSet = async (options?: {
    targetDifficulty?: DifficultyLevel;
    kcId?: string;
    count?: number;
    requestedTypes?: ExerciseType[];
  }) => {
    if (!activeCourse) return;
    const targetKc =
      (options?.kcId ? kcMap.get(options.kcId) : undefined) ||
      (selectedKcId !== 'all' ? kcMap.get(selectedKcId) : undefined) ||
      (activeRec && activeRec.courseId === activeCourse.id
        ? kcMap.get(activeRec.kcId)
        : undefined) ||
      courseKcs[0];
    if (!targetKc) return;

    const finalCount = Math.min(12, Math.max(2, Math.round(options?.count ?? customCount)));
    const finalDifficulty =
      options?.targetDifficulty || targetKc.difficulty || activeCourse.difficulty;
    const finalTypes =
      options?.requestedTypes && options.requestedTypes.length > 0
        ? options.requestedTypes
        : undefined;

    setShowCustomizeDialog(false);
    setGenerating(true);
    setGenNotice(null);
    try {
      const matMap = new Map(materials.map((m) => [m.id, m.title]));
      const chunks = await loadMaterialChunks(uid, activeCourse.materialIds);
      const sourceChunks = chunks.slice(0, 6).map((c) => ({
        materialTitle: matMap.get(c.materialId) || 'Source',
        pageOrSection: c.pageOrSection,
        content: c.content,
      }));

      const res = await generateValidatedExercises({
        courseTitle: activeCourse.title,
        subject: activeCourse.subject,
        kc: targetKc,
        difficulty: finalDifficulty,
        requestedTypes: finalTypes,
        sourceChunks: sourceChunks.length > 0 ? sourceChunks : undefined,
        count: finalCount,
      });

      const created: Exercise[] = [];
      for (const item of res.exercises) {
        const saved = await saveExerciseRecord(uid, {
          id: makeId('ex'),
          courseId: activeCourse.id,
          kcId: targetKc.id,
          type: item.type,
          difficulty: item.difficulty,
          prompt: item.prompt,
          data: {
            ...(item.options ? { options: item.options } : {}),
            ...(item.correctAnswer ? { correctAnswer: item.correctAnswer } : {}),
            ...(item.blanksAnswer ? { blanksAnswer: item.blanksAnswer } : {}),
            ...(item.pairs ? { pairs: item.pairs } : {}),
            ...(item.steps ? { steps: item.steps } : {}),
            ...(item.flawedLines ? { flawedLines: item.flawedLines } : {}),
            ...(typeof item.mistakeIndex === 'number'
              ? { mistakeIndex: item.mistakeIndex }
              : {}),
            ...(item.correctedLine ? { correctedLine: item.correctedLine } : {}),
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

      const newCards: Flashcard[] = [];
      for (const fc of res.flashcards) {
        const card = await saveFlashcardRecord(uid, {
          id: makeId('fc'),
          courseId: activeCourse.id,
          kcId: targetKc.id,
          deckName: activeCourse.subject,
          front: fc.front,
          back: fc.back,
          sourceRef: fc.sourceRef,
          difficulty: targetKc.difficulty,
          easeFactor: 2.5,
          intervalDays: 0,
          repetitions: 0,
          nextReviewAt: new Date().toISOString(),
        });
        newCards.push(card);
      }

      setInSession(created.length > 0);
      onExercisesChange((prev) => [...created, ...prev]);
      if (newCards.length > 0) {
        onFlashcardsChange((prev) => [...newCards, ...prev]);
      }
      setSelectedKcId(targetKc.id);
      setCurrentIndex(0);
      setGenNotice(
        `Ready! Created ${created.length} practice question${created.length === 1 ? '' : 's'}${
          newCards.length > 0 ? ` and ${newCards.length} flashcard${newCards.length === 1 ? '' : 's'}` : ''
        } for ${targetKc.name}.`,
      );
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Unable to generate exercises.';
      try {
        const parsed = JSON.parse(msg) as { error?: string };
        if (parsed?.error) msg = parsed.error;
      } catch {
        // Not JSON
      }
      setGenNotice(msg);
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmitAnswer = async () => {
    if (!currentExercise || !activeCourse || feedback) return;
    const targetKc = kcMap.get(currentExercise.kcId);
    if (!targetKc) return;

    setSubmitting(true);
    try {
      let isCorrect = false;
      let score = 0;
      let explanationScore: number | undefined;
      let message = currentExercise.explanation;
      let missingConcepts: string[] | undefined;
      let followUpTip: string | undefined;

      if (currentExercise.type === 'multiple_choice') {
        isCorrect = mcChoice === currentExercise.data.correctAnswer;
        score = isCorrect ? 100 : 0;
      } else if (currentExercise.type === 'fill_blank') {
        const expected = (currentExercise.data.blanksAnswer || '').trim().toLowerCase();
        const actual = blankInput.trim().toLowerCase();
        isCorrect = actual.length > 0 && actual === expected;
        score = isCorrect ? 100 : 0;
      } else if (currentExercise.type === 'matching') {
        const pairs = currentExercise.data.pairs || [];
        const matched = pairs.filter((p) => matchingChoices[p.left] === p.right).length;
        score = pairs.length > 0 ? Math.round((matched / pairs.length) * 100) : 0;
        isCorrect = matched === pairs.length && pairs.length > 0;
      } else if (currentExercise.type === 'ordering') {
        const expected = currentExercise.data.steps || [];
        const matches = expected.filter((s, idx) => orderedSteps[idx] === s).length;
        score = expected.length > 0 ? Math.round((matches / expected.length) * 100) : 0;
        isCorrect = matches === expected.length && expected.length > 0;
      } else if (currentExercise.type === 'find_mistake') {
        isCorrect = mistakeLineIdx === currentExercise.data.mistakeIndex;
        score = isCorrect ? 100 : 0;
      } else if (currentExercise.type === 'explain_it') {
        const graded = await gradeExplainItAnswer({
          exercisePrompt: currentExercise.prompt,
          expectedKeyPoints: currentExercise.data.expectedKeyPoints || [],
          studentAnswer: explainInput.trim(),
          kcName: targetKc.name,
          educationLevel: profile.educationLevel,
        });
        isCorrect = graded.isCorrect;
        score = graded.score;
        explanationScore = graded.explanationScore;
        message = graded.feedback;
        missingConcepts = graded.missingConcepts;
        followUpTip = graded.followUpTip;
      }

      const xpAwarded = isCorrect ? 25 : 8;

      const kcUpdate = updateKcAfterAttempt(targetKc, {
        isCorrect,
        score,
        difficulty: currentExercise.difficulty,
        isExplainIt: currentExercise.type === 'explain_it',
        explanationScore,
      });

      await updateKcMasteryRecord(uid, activeCourse.id, targetKc.id, kcUpdate);

      const attempt = await savePracticeAttempt(uid, {
        id: makeId('att'),
        courseId: activeCourse.id,
        kcId: targetKc.id,
        exerciseId: currentExercise.id,
        exerciseType: currentExercise.type,
        isCorrect,
        score,
        xpAwarded,
        feedback: message,
      });

      const updatedCourseKcs = courseKcs.map((k) =>
        k.id === targetKc.id ? { ...k, ...kcUpdate } : k,
      );
      onKcsChange((prev) => ({
        ...prev,
        [activeCourse.id]: updatedCourseKcs,
      }));
      onAttemptsChange((prev) => [attempt, ...prev]);

      setConsecutiveMisses((prev) => (isCorrect ? 0 : prev + 1));
      setFeedback({
        isCorrect,
        score,
        xpAwarded,
        message,
        missingConcepts,
        followUpTip,
        correctedLine: currentExercise.data.correctedLine,
      });

      await onAwardXp(xpAwarded);
      const allKcsUpdated = Object.values({
        ...kcsByCourse,
        [activeCourse.id]: updatedCourseKcs,
      }).flat();
      const masteredCount = allKcsUpdated.filter((k) => k.masteryStatus === 'mastered').length;
      await onCheckAchievements({ masteredCount });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveAsFlashcard = async (ex: Exercise) => {
    if (!activeCourse) return;
    const front = ex.prompt;
    const back =
      ex.data.correctAnswer ||
      ex.data.blanksAnswer ||
      ex.data.correctedLine ||
      ex.explanation;
    const card = await saveFlashcardRecord(uid, {
      id: makeId('fc'),
      courseId: ex.courseId,
      kcId: ex.kcId,
      deckName: activeCourse.subject,
      front,
      back,
      sourceRef: ex.sourceRefs[0],
      difficulty: ex.difficulty,
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: new Date().toISOString(),
    });
    onFlashcardsChange((prev) => [card, ...prev]);
    setSavedFlashcardIds((prev) => new Set(prev).add(ex.id));
  };

  const canSubmit = (() => {
    if (!currentExercise || submitting || feedback) return false;
    if (currentExercise.type === 'multiple_choice') return mcChoice.length > 0;
    if (currentExercise.type === 'fill_blank') return blankInput.trim().length > 0;
    if (currentExercise.type === 'matching') {
      const pairs = currentExercise.data.pairs || [];
      return pairs.length > 0 && pairs.every((p) => Boolean(matchingChoices[p.left]));
    }
    if (currentExercise.type === 'ordering') return orderedSteps.length > 0;
    if (currentExercise.type === 'find_mistake') return mistakeLineIdx !== null;
    if (currentExercise.type === 'explain_it') return explainInput.trim().length >= 10;
    return false;
  })();

  if (courses.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-[#D9D3C7] bg-white p-12 text-center dark:border-[#363344] dark:bg-[#272531]">
        <h3 className="font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
          Create a course first
        </h3>
        <p className="mt-1.5 text-sm text-[#6B716E] dark:text-[#A9A5B5]">
          Once you have a course, MindPath builds practice sets tailored to your weak spots.
        </p>
      </div>
    );
  }

  const currentKc = currentExercise ? kcMap.get(currentExercise.kcId) : undefined;
  const showRemediation =
    consecutiveMisses >= 2 ||
    (feedback && !feedback.isCorrect && currentKc && currentKc.masteryScore < 55);

  const pairsList = currentExercise?.data.pairs || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2F8F74] dark:text-[#6AD4B2]">
            Active recall
          </p>
          <h1 className="mt-1 font-display text-3xl font-medium tracking-tight text-[#2B2733] dark:text-[#F8F5EE]">
            Practice
          </h1>
          <p className="mt-1 text-sm text-[#6B716E] dark:text-[#A9A5B5]">
            Mix question styles, spot sneaky mistakes, and get gentle feedback right away.
          </p>
        </div>

        <button
          type="button"
          disabled={generating || courseKcs.length === 0}
          onClick={() => openCustomizeDialog()}
          className="inline-flex items-center gap-2 rounded-xl bg-[#2F8F74] px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-[#1F6B56] disabled:opacity-60 dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
        >
          {generating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          <span>{generating ? 'Building practice set...' : 'Customize practice'}</span>
        </button>
      </div>

      {/* Gentle Recommendation Card */}
      {activeRec && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#B8D7CC] bg-[#DDF0E9]/70 p-5 dark:border-[#2C5A4C] dark:bg-[#1E342E]">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1F6B56] dark:text-[#6AD4B2]">
              Suggested next
            </p>
            <h2 className="mt-0.5 font-display text-lg font-medium text-[#2B2733] dark:text-[#F8F5EE]">
              {activeRec.actionLabel}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#4F5A56] dark:text-[#C4C0CE]">
              {activeRec.reason}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedCourseId(activeRec.courseId);
              setSelectedKcId(activeRec.kcId);
              setCurrentIndex(0);
            }}
            className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-[#1F6B56] shadow-xs hover:bg-[#FBF6EE] dark:bg-[#272531] dark:text-[#6AD4B2]"
          >
            Focus this concept
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EAE5DA] bg-white p-3.5 dark:border-[#363344] dark:bg-[#272531]">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeCourse?.id || ''}
            onChange={(e) => {
              setSelectedCourseId(e.target.value);
              setSelectedKcId('all');
              setCurrentIndex(0);
            }}
            className="rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3 py-2 text-xs font-medium text-[#2B2733] focus:border-[#2F8F74] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>

          <select
            value={selectedKcId}
            onChange={(e) => {
              setSelectedKcId(e.target.value);
              setCurrentIndex(0);
            }}
            className="rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3 py-2 text-xs font-medium text-[#2B2733] focus:border-[#2F8F74] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
          >
            <option value="all">All concepts ({courseKcs.length})</option>
            {courseKcs.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name} ({k.masteryScore}%)
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-[#F3EFE6] p-1 dark:bg-[#1E1D25]">
          <button
            type="button"
            onClick={() => {
              setFilterMode('all');
              setCurrentIndex(0);
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              filterMode === 'all'
                ? 'bg-white text-[#2B2733] shadow-xs dark:bg-[#2C2A38] dark:text-[#F8F5EE]'
                : 'text-[#6B716E] dark:text-[#9A96A8]'
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => {
              setFilterMode('saved');
              setCurrentIndex(0);
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              filterMode === 'saved'
                ? 'bg-white text-[#2B2733] shadow-xs dark:bg-[#2C2A38] dark:text-[#F8F5EE]'
                : 'text-[#6B716E] dark:text-[#9A96A8]'
            }`}
          >
            Saved
          </button>
        </div>
      </div>

      {genNotice && (
        <div className="rounded-2xl border border-[#B8D7CC] bg-[#DDF0E9] px-4 py-3 text-xs font-medium text-[#1D4B3D] dark:border-[#2C5A4C] dark:bg-[#1E342E] dark:text-[#C6F0DF]">
          {genNotice}
        </div>
      )}

      {/* Remediation Helper */}
      {showRemediation && activeCourse && currentKc && (
        <div className="rounded-2xl border border-[#F1D5B2] bg-[#FDEBD5] p-4 dark:border-[#5D4331] dark:bg-[#2F241E]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E09145]" />
              <div className="text-xs">
                <p className="font-semibold text-[#7D4616] dark:text-[#F0BD89]">
                  Want a quick reset on {currentKc.name}?
                </p>
                <p className="mt-0.5 text-[#9A581B] dark:text-[#E2C8AE]">
                  Slip-ups are part of learning. Walk through it with your tutor or try a gentler warmup.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onOpenTutorWithContext({
                    courseId: activeCourse.id,
                    kcId: currentKc.id,
                    initialMode: 'misconception',
                    ...(currentExercise
                      ? {
                          initialDraft: formatPracticeQuestionDraft(
                            currentExercise,
                            {
                              mcChoice,
                              blankInput,
                              matchingChoices,
                              orderedSteps,
                              mistakeLineIdx,
                              explainInput,
                            },
                            feedback,
                          ),
                          draftNonce: Date.now(),
                        }
                      : {}),
                  })
                }
                className="rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[#7D4616] shadow-xs dark:bg-[#272531] dark:text-[#F0BD89]"
              >
                Ask tutor
              </button>
              <button
                type="button"
                onClick={() => openCustomizeDialog('basic')}
                className="rounded-xl border border-[#E09145]/40 px-3 py-1.5 text-xs font-medium text-[#7D4616] dark:text-[#F0BD89]"
              >
                Try gentle warmup
              </button>
              <button
                type="button"
                onClick={() => onOpenCourse(activeCourse.id)}
                className="rounded-xl border border-[#E09145]/40 px-3 py-1.5 text-xs font-medium text-[#7D4616] dark:text-[#F0BD89]"
              >
                Open lesson
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Exercise Surface */}
      {!currentExercise ? (
        <div className="rounded-3xl border border-dashed border-[#D9D3C7] bg-white p-12 text-center dark:border-[#363344] dark:bg-[#272531]">
          <h3 className="font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
            {courseKcs.length === 0
              ? 'This course has no concepts yet'
              : 'Ready for a fresh set?'}
          </h3>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-[#6B716E] dark:text-[#A9A5B5]">
            {courseKcs.length === 0
              ? 'Try creating a fresh course or switch to another course above.'
              : 'Pick your question count, comfort level, and formats to start practicing.'}
          </p>
          {courseKcs.length > 0 && (
            <button
              type="button"
              disabled={generating}
              onClick={() => openCustomizeDialog()}
              className="btn-teal mt-5 px-5 py-2.5 text-sm"
            >
              <Sparkles className="h-4 w-4" />
              <span>Customize practice</span>
            </button>
          )}
        </div>
      ) : !inSession ? (
        <div className="card-figma flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div>
            <h2 className="font-display text-2xl font-semibold">Ready when you are</h2>
            <p className="mt-1 text-sm text-[#6B716E] dark:text-[#A9A5B5]">
              {filteredExercises.length} {filteredExercises.length === 1 ? 'question' : 'questions'} waiting, one at a time.
            </p>
          </div>
          <button type="button" onClick={() => setInSession(true)} className="btn-teal w-full px-6 py-3 text-sm sm:w-auto">
            Start practice
          </button>
        </div>
      ) : (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-[#FBF6EE] pb-10 text-[#2B2733] dark:bg-[#1C1B23] dark:text-[#F4F1EB]">
          <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-[#EAE5DA] bg-[#FFFDF8] px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:gap-5 sm:px-6 dark:border-[#363344] dark:bg-[#201F29]">
            <button type="button" onClick={() => setInSession(false)} className="btn-white shrink-0 px-4 py-2 text-xs">
              <X className="h-4 w-4" />
              <span>Exit</span>
            </button>
            <div className="min-w-0 max-w-md flex-1">
              <p className="truncate text-xs">
                Question {(currentIndex % filteredExercises.length) + 1} of {filteredExercises.length} · {activeCourse?.title}
              </p>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#F1EBE0] dark:bg-[#363344]">
                <div
                  className="h-full rounded-full bg-[#2F8F74] dark:bg-[#6AD4B2]"
                  style={{ width: `${(((currentIndex % filteredExercises.length) + 1) / filteredExercises.length) * 100}%` }}
                />
              </div>
            </div>
            <span className="ml-auto hidden rounded-full bg-[#DDF0E9] px-3 py-1 text-xs font-bold text-[#1F6B56] sm:inline dark:bg-[#1F3A33] dark:text-[#7CE0BF]">
              {profile.xp.toLocaleString()} XP
            </span>
            <span className="rounded-full bg-[#FDEBD5] px-3 py-1 text-xs font-bold text-[#8A511B] dark:bg-[#35281E] dark:text-[#F2A65A]">
              {profile.streakDays} days
            </span>
          </header>
        <div className="mx-auto max-w-3xl space-y-5 px-4 pt-6 sm:pt-10">
          {/* Progress header */}
          <div className="flex items-center justify-between gap-3 px-1">
            <div className="flex flex-wrap items-center gap-2">
              {currentKc && (
                <span className="rounded-md bg-[#EBF0FD] px-2.5 py-1 text-[11px] font-medium text-[#2F59B4] dark:bg-[#202B42] dark:text-[#8FB0F7]">
                  {currentKc.name}
                </span>
              )}
              <span className="rounded-md bg-[#F3EFE6] px-2.5 py-1 text-[11px] font-medium capitalize text-[#4F5A56] dark:bg-[#2C2A38] dark:text-[#C4C0CE]">
                {currentExercise.difficulty}
              </span>
              <span className="rounded-md bg-[#DDF0E9] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#1F6B56] dark:bg-[#1E342E] dark:text-[#6AD4B2]">
                {TYPE_META[currentExercise.type].label}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              
              <button
                type="button"
                title="Save for later review"
                onClick={async () => {
                  const nextVal = !currentExercise.savedToRevision;
                  await updateExerciseFlags(uid, currentExercise.id, {
                    savedToRevision: nextVal,
                  });
                  onExercisesChange((prev) =>
                    prev.map((e) =>
                      e.id === currentExercise.id ? { ...e, savedToRevision: nextVal } : e,
                    ),
                  );
                }}
                className="rounded-lg p-1.5 text-[#6B716E] hover:bg-[#EFECE5] dark:text-[#9A96A8] dark:hover:bg-[#2C2A38]"
              >
                {currentExercise.savedToRevision ? (
                  <BookmarkCheck className="h-4 w-4 text-[#2F8F74] dark:text-[#6AD4B2]" />
                ) : (
                  <Bookmark className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                title="Flag a question"
                onClick={async () => {
                  await updateExerciseFlags(uid, currentExercise.id, { reported: true });
                  onExercisesChange((prev) =>
                    prev.map((e) =>
                      e.id === currentExercise.id ? { ...e, reported: true } : e,
                    ),
                  );
                }}
                className={`rounded-lg p-1.5 hover:bg-[#EFECE5] dark:hover:bg-[#2C2A38] ${
                  currentExercise.reported ? 'text-[#E09145]' : 'text-[#6B716E] dark:text-[#9A96A8]'
                }`}
              >
                <Flag className="h-4 w-4" />
              </button>
              <button
                type="button"
                title="Delete question"
                onClick={async () => {
                  await deleteExerciseRecord(uid, currentExercise.id);
                  onExercisesChange((prev) => prev.filter((e) => e.id !== currentExercise.id));
                  setCurrentIndex(0);
                }}
                className="rounded-lg p-1.5 text-[#6B716E] hover:bg-[#FDEEE9] hover:text-[#C4533E] dark:text-[#9A96A8]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div>
            <MathText
              text={currentExercise.prompt}
              className="font-display text-xl font-medium leading-snug text-[#2B2733] sm:text-2xl dark:text-[#F8F5EE]"
            />

            {/* 1. Multiple Choice (Lettered A / B / C / D) */}
            {currentExercise.type === 'multiple_choice' && (
              <div className="mt-6 space-y-2.5">
                {(currentExercise.data.options || []).map((opt, idx) => {
                  const letter = String.fromCharCode(65 + idx);
                  const chosen = mcChoice === opt;
                  const isAnswer = opt === currentExercise.data.correctAnswer;
                  let style =
                    'border-[#EAE5DA] bg-[#FCFBF8] hover:border-[#2F8F74] dark:border-[#363344] dark:bg-[#1E1D25] dark:hover:border-[#6AD4B2]';
                  let badgeStyle =
                    'bg-[#F3EFE6] text-[#4F5A56] dark:bg-[#2C2A38] dark:text-[#C4C0CE]';
                  if (feedback) {
                    if (isAnswer) {
                      style =
                        'border-[#2F8F74] bg-[#DDF0E9] dark:border-[#6AD4B2] dark:bg-[#1E342E]';
                      badgeStyle =
                        'bg-[#2F8F74] text-white dark:bg-[#6AD4B2] dark:text-[#1C1B23]';
                    } else if (chosen) {
                      style =
                        'border-[#E09145] bg-[#FDEBD5] dark:border-[#E09145] dark:bg-[#36281F]';
                      badgeStyle = 'bg-[#E09145] text-white';
                    }
                  } else if (chosen) {
                    style =
                      'border-[#2F8F74] bg-[#DDF0E9]/70 dark:border-[#6AD4B2] dark:bg-[#1E342E]';
                    badgeStyle =
                      'bg-[#2F8F74] text-white dark:bg-[#6AD4B2] dark:text-[#1C1B23]';
                  }
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={Boolean(feedback)}
                      onClick={() => setMcChoice(opt)}
                      className={`flex w-full items-center gap-3.5 rounded-2xl border px-4 py-3.5 text-left text-sm transition-colors ${style}`}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-semibold ${badgeStyle}`}
                      >
                        {letter}
                      </span>
                      <span className="flex-1 text-[#2B2733] dark:text-[#EAE6DD]">
                        <MathText text={opt} inline />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* 2. Fill in the Blank */}
            {currentExercise.type === 'fill_blank' && (
              <div className="mt-6">
                <input
                  type="text"
                  disabled={Boolean(feedback)}
                  value={blankInput}
                  onChange={(e) => setBlankInput(e.target.value)}
                  placeholder="Type your answer..."
                  className="w-full rounded-2xl border border-[#EAE5DA] bg-[#FCFBF8] px-4 py-3.5 font-mono text-sm text-[#2B2733] focus:border-[#2F8F74] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
                />
              </div>
            )}

            {/* 3. Interactive Tile-Pairing Matching */}
            {currentExercise.type === 'matching' && (
              <div className="mt-6 space-y-3">
                <p className="text-xs text-[#6B716E] dark:text-[#9A96A8]">
                  Tap a card on the left, then tap its partner on the right to pair them.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {/* Left column */}
                  <div className="space-y-2.5">
                    {pairsList.map((pair, idx) => {
                      const isSelected = activeMatchLeft === pair.left;
                      const pairedRight = matchingChoices[pair.left];
                      const badgeColor = PAIR_BADGE_COLORS[idx % PAIR_BADGE_COLORS.length];
                      return (
                        <button
                          key={pair.left}
                          type="button"
                          disabled={Boolean(feedback)}
                          onClick={() => {
                            if (pairedRight && !isSelected) {
                              setMatchingChoices((prev) => {
                                const next = { ...prev };
                                delete next[pair.left];
                                return next;
                              });
                            }
                            setActiveMatchLeft(isSelected ? null : pair.left);
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-2xl border p-3.5 text-left text-sm transition-all ${
                            isSelected
                              ? 'border-[#2F8F74] bg-[#DDF0E9] ring-2 ring-[#2F8F74]/20 dark:border-[#6AD4B2] dark:bg-[#1E342E]'
                              : pairedRight
                                ? 'border-[#D9D3C7] bg-[#FCFBF8] dark:border-[#3A384A] dark:bg-[#1E1D25]'
                                : 'border-[#EAE5DA] bg-white hover:border-[#2F8F74]/60 dark:border-[#363344] dark:bg-[#272531]'
                          }`}
                        >
                          <span className="text-[#2B2733] dark:text-[#EAE6DD]">
                            <MathText text={pair.left} inline />
                          </span>
                          {pairedRight ? (
                            <span
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold ${badgeColor}`}
                            >
                              {idx + 1}
                            </span>
                          ) : (
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F3EFE6] font-mono text-[11px] font-semibold text-[#6B716E] dark:bg-[#2C2A38] dark:text-[#A9A5B5]">
                              {idx + 1}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Right column */}
                  <div className="space-y-2.5">
                    {rightOptionsShuffled.map((rightVal) => {
                      const matchedLeftIdx = pairsList.findIndex(
                        (p) => matchingChoices[p.left] === rightVal,
                      );
                      const isMatched = matchedLeftIdx >= 0;
                      const badgeColor =
                        isMatched
                          ? PAIR_BADGE_COLORS[matchedLeftIdx % PAIR_BADGE_COLORS.length]
                          : '';
                      return (
                        <button
                          key={rightVal}
                          type="button"
                          disabled={Boolean(feedback)}
                          onClick={() => {
                            if (activeMatchLeft) {
                              setMatchingChoices((prev) => {
                                const next = { ...prev };
                                // Remove rightVal from any previous left key
                                for (const k of Object.keys(next)) {
                                  if (next[k] === rightVal) delete next[k];
                                }
                                next[activeMatchLeft] = rightVal;
                                return next;
                              });
                              setActiveMatchLeft(null);
                            } else if (isMatched) {
                              const leftKey = pairsList[matchedLeftIdx].left;
                              setMatchingChoices((prev) => {
                                const next = { ...prev };
                                delete next[leftKey];
                                return next;
                              });
                            }
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-2xl border p-3.5 text-left text-sm transition-all ${
                            isMatched
                              ? 'border-[#D9D3C7] bg-[#FCFBF8] dark:border-[#3A384A] dark:bg-[#1E1D25]'
                              : activeMatchLeft
                                ? 'border-[#2F8F74]/60 border-dashed bg-white hover:bg-[#DDF0E9]/50 dark:border-[#6AD4B2]/60 dark:bg-[#272531]'
                                : 'border-[#EAE5DA] bg-white dark:border-[#363344] dark:bg-[#272531]'
                          }`}
                        >
                          <span className="text-[#2B2733] dark:text-[#EAE6DD]">
                            <MathText text={rightVal} inline />
                          </span>
                          {isMatched && (
                            <span
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold ${badgeColor}`}
                            >
                              {matchedLeftIdx + 1}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* 4. Order the Steps (with grip handle) */}
            {currentExercise.type === 'ordering' && (
              <div className="mt-6 space-y-2.5">
                {orderedSteps.map((step, idx) => (
                  <div
                    key={`${step}_${idx}`}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[#EAE5DA] bg-[#FCFBF8] px-4 py-3 text-sm dark:border-[#363344] dark:bg-[#1E1D25]"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <GripVertical className="h-4 w-4 shrink-0 text-[#B7B1A3] dark:text-[#666277]" />
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#DDF0E9] font-mono text-xs font-semibold text-[#1F6B56] dark:bg-[#1E342E] dark:text-[#6AD4B2]">
                        {idx + 1}
                      </span>
                      <span className="text-[#2B2733] dark:text-[#EAE6DD]">
                        <MathText text={step} inline />
                      </span>
                    </div>
                    {!feedback && (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => {
                            const next = [...orderedSteps];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            setOrderedSteps(next);
                          }}
                          className="rounded-lg border border-[#EAE5DA] bg-white p-1.5 text-[#4F5A56] hover:bg-[#F3EFE6] disabled:opacity-30 dark:border-[#363344] dark:bg-[#272531] dark:text-[#C4C0CE]"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === orderedSteps.length - 1}
                          onClick={() => {
                            const next = [...orderedSteps];
                            [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                            setOrderedSteps(next);
                          }}
                          className="rounded-lg border border-[#EAE5DA] bg-white p-1.5 text-[#4F5A56] hover:bg-[#F3EFE6] disabled:opacity-30 dark:border-[#363344] dark:bg-[#272531] dark:text-[#C4C0CE]"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* 5. Spot the Mistake */}
            {currentExercise.type === 'find_mistake' && (
              <div className="mt-6 space-y-2.5">
                <p className="text-xs text-[#6B716E] dark:text-[#9A96A8]">
                  Tap the step where the slip happened:
                </p>
                {(currentExercise.data.flawedLines || []).map((line, idx) => {
                  const selected = mistakeLineIdx === idx;
                  const isTrueMistake = idx === currentExercise.data.mistakeIndex;
                  let style =
                    'border-[#EAE5DA] bg-[#FCFBF8] hover:border-[#2F8F74] dark:border-[#363344] dark:bg-[#1E1D25]';
                  if (feedback) {
                    if (isTrueMistake) {
                      style =
                        'border-[#2F8F74] bg-[#DDF0E9] dark:border-[#6AD4B2] dark:bg-[#1E342E]';
                    } else if (selected) {
                      style =
                        'border-[#C4533E] bg-[#FDEEE9] dark:border-[#C4533E] dark:bg-[#3A2322]';
                    }
                  } else if (selected) {
                    style =
                      'border-[#E09145] bg-[#FDEBD5] dark:border-[#E09145] dark:bg-[#36281F]';
                  }
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={Boolean(feedback)}
                      onClick={() => setMistakeLineIdx(idx)}
                      className={`flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left text-sm transition-colors ${style}`}
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F3EFE6] font-mono text-xs font-semibold text-[#4F5A56] dark:bg-[#2C2A38] dark:text-[#C4C0CE]">
                        {idx + 1}
                      </span>
                      <span className="flex-1 text-[#2B2733] dark:text-[#EAE6DD]">
                        <MathText text={line} inline />
                      </span>
                      {feedback && isTrueMistake && (
                        <span className="shrink-0 rounded-md bg-[#2F8F74] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white dark:bg-[#6AD4B2] dark:text-[#1C1B23]">
                          The slip
                        </span>
                      )}
                      {feedback && selected && !isTrueMistake && (
                        <span className="shrink-0 rounded-md bg-[#C4533E] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                          Your pick
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* 6. Explain It */}
            {currentExercise.type === 'explain_it' && (
              <div className="mt-6 space-y-2.5">
                <textarea
                  rows={4}
                  disabled={Boolean(feedback)}
                  value={explainInput}
                  onChange={(e) => setExplainInput(e.target.value)}
                  placeholder="Write your explanation in plain words — like explaining it to a friend..."
                  className="w-full rounded-2xl border border-[#EAE5DA] bg-[#FCFBF8] px-4 py-3.5 text-sm leading-relaxed text-[#2B2733] focus:border-[#2F8F74] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
                />
                <p className="text-xs text-[#6B716E] dark:text-[#9A96A8]">
                  Checked for the key ideas, not exact wording.
                </p>
              </div>
            )}

            {/* Feedback Sheet */}
            {feedback && (
              <div
                className={`mt-6 rounded-2xl border p-5 text-sm ${
                  feedback.isCorrect
                    ? 'border-[#B8D7CC] bg-[#DDF0E9] text-[#1D4B3D] dark:border-[#2C5A4C] dark:bg-[#1E342E] dark:text-[#C6F0DF]'
                    : 'border-[#F1D5B2] bg-[#FDEBD5] text-[#7D4616] dark:border-[#5D4331] dark:bg-[#36281F] dark:text-[#F0DEC8]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold">
                    {feedback.isCorrect ? (
                      <CheckCircle2 className="h-5 w-5 text-[#2F8F74] dark:text-[#6AD4B2]" />
                    ) : (
                      <XCircle className="h-5 w-5 text-[#E09145]" />
                    )}
                    <span>
                      {feedback.isCorrect
                        ? 'Nicely done!'
                        : 'So close — here’s the gentle walkthrough'}
                    </span>
                  </div>
                  <span className="rounded-full bg-white/70 px-2.5 py-0.5 font-mono text-xs font-semibold dark:bg-[#1C1B23]/40">
                    +{feedback.xpAwarded} XP
                  </span>
                </div>

                <div className="mt-2 leading-relaxed">
                  <MathText text={feedback.message} inline />
                </div>

                {feedback.correctedLine && (
                  <div className="mt-3 rounded-xl bg-white/60 p-3 text-xs dark:bg-[#1C1B23]/35">
                    <span className="font-semibold">Fixed step: </span>
                    <MathText text={feedback.correctedLine} inline />
                  </div>
                )}

                {currentExercise.type === 'fill_blank' && !feedback.isCorrect && (
                  <div className="mt-3 rounded-xl bg-white/60 p-3 text-xs dark:bg-[#1C1B23]/35">
                    <span className="font-semibold">Answer: </span>
                    <MathText text={currentExercise.data.blanksAnswer || ''} inline />
                  </div>
                )}

                {currentExercise.type === 'explain_it' &&
                  currentExercise.data.expectedKeyPoints &&
                  currentExercise.data.expectedKeyPoints.length > 0 && (
                    <div className="mt-3 space-y-1.5">
                      {currentExercise.data.expectedKeyPoints.map((kp, i) => {
                        const missing = (feedback.missingConcepts || []).some((m) =>
                          m.toLowerCase().includes(kp.toLowerCase().slice(0, 10)),
                        );
                        return (
                          <div
                            key={i}
                            className="flex items-center gap-2 rounded-xl bg-white/60 px-3 py-2 text-xs dark:bg-[#1C1B23]/35"
                          >
                            <span
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                missing
                                  ? 'bg-[#FDEBD5] text-[#9A581B] dark:bg-[#36281F] dark:text-[#F0BD89]'
                                  : 'bg-[#DDF0E9] text-[#1F6B56] dark:bg-[#1E342E] dark:text-[#6AD4B2]'
                              }`}
                            >
                              {missing ? 'Partly' : 'Met'}
                            </span>
                            <span>{kp}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                {feedback.followUpTip && (
                  <p className="mt-2 text-xs italic opacity-90">
                    <MathText text={feedback.followUpTip} inline />
                  </p>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-black/5 pt-3 dark:border-white/10">
                  <button
                    type="button"
                    disabled={savedFlashcardIds.has(currentExercise.id)}
                    onClick={() => void handleSaveAsFlashcard(currentExercise)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[#2B2733] shadow-xs hover:bg-[#FBF6EE] disabled:opacity-60 dark:bg-[#272531] dark:text-[#F8F5EE]"
                  >
                    <Layers className="h-3.5 w-3.5 text-[#2F8F74] dark:text-[#6AD4B2]" />
                    <span>
                      {savedFlashcardIds.has(currentExercise.id)
                        ? 'Saved to flashcards'
                        : 'Save as flashcard'}
                    </span>
                  </button>
                  {activeCourse && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenTutorWithContext({
                          courseId: activeCourse.id,
                          kcId: currentExercise.kcId,
                          initialMode: 'explain',
                          initialDraft: formatPracticeQuestionDraft(
                            currentExercise,
                            {
                              mcChoice,
                              blankInput,
                              matchingChoices,
                              orderedSteps,
                              mistakeLineIdx,
                              explainInput,
                            },
                            feedback,
                          ),
                          draftNonce: Date.now(),
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[#2B2733] shadow-xs hover:bg-[#FBF6EE] dark:bg-[#272531] dark:text-[#F8F5EE]"
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-[#2F8F74] dark:text-[#6AD4B2]" />
                      <span>Ask tutor</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Action Bar */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#EFECE5] pt-5 dark:border-[#363344]">
              <button
                type="button"
                onClick={() => setCurrentIndex((i) => (i + 1) % filteredExercises.length)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B716E] hover:text-[#2B2733] dark:text-[#9A96A8] dark:hover:text-[#F8F5EE]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Skip for now</span>
              </button>

              {!feedback ? (
                <button
                  type="button"
                  disabled={!canSubmit}
                  onClick={() => void handleSubmitAnswer()}
                  className="btn-teal px-6 py-2.5 text-sm"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{submitting ? 'Checking...' : 'Check answer'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setCurrentIndex((i) => (i + 1) % filteredExercises.length)}
                  className="btn-teal px-6 py-2.5 text-sm"
                >
                  <span>Next question</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>
        </div>
      )}

      {/* Customize Practice Modal (matches Figma Customize practice) */}
      {showCustomizeDialog && activeCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1B23]/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleGenerateSet({
                kcId: customKcId,
                count: customCount,
                targetDifficulty: customDifficulty,
                requestedTypes: customTypes,
              });
            }}
            className="card-figma max-h-[92vh] w-full max-w-[560px] space-y-5 overflow-y-auto p-6 shadow-2xl sm:p-7"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[#2F8F74] dark:text-[#6AD4B2]">
                  {activeCourse.title}
                </p>
                <h3 className="mt-1 font-display text-2xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
                  Customize practice
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomizeDialog(false)}
                aria-label="Close customize practice dialog"
                className="rounded-lg p-1.5 text-[#6B716E] hover:bg-[#F3EFE6] dark:text-[#A9A5B5] dark:hover:bg-[#2C2A38]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Topic chips */}
            <div>
              <span className="block text-xs font-semibold uppercase tracking-wider text-[#6B716E] dark:text-[#9A96A8]">
                Focus concept
              </span>
              <div className="mt-2 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                {courseKcs.map((k) => {
                  const selected = customKcId === k.id;
                  return (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setCustomKcId(k.id)}
                      className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                        selected
                          ? 'border-[#2F8F74] bg-[#DDF0E9] text-[#1F6B56] dark:border-[#6AD4B2] dark:bg-[#1E342E] dark:text-[#6AD4B2]'
                          : 'border-[#EAE5DA] bg-[#FCFBF8] text-[#4F5A56] hover:border-[#2F8F74]/50 dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#C4C0CE]'
                      }`}
                    >
                      {k.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Synced Slider + Stepper + Numeric Input */}
            <div className="rounded-2xl border border-[#EFECE5] bg-[#FCFBF8] p-4 dark:border-[#363344] dark:bg-[#1E1D25]">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="practice-question-count"
                  className="text-xs font-semibold uppercase tracking-wider text-[#6B716E] dark:text-[#9A96A8]"
                >
                  How many questions?
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCustomCount((c) => Math.max(2, c - 1))}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#EAE5DA] bg-white text-[#2B2733] hover:bg-[#F3EFE6] dark:border-[#363344] dark:bg-[#2C2A38] dark:text-[#F8F5EE]"
                    aria-label="Decrease question count"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    id="practice-question-count"
                    type="number"
                    min={2}
                    max={12}
                    value={customCount}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        setCustomCount(Math.min(12, Math.max(2, Math.round(val))));
                      }
                    }}
                    className="w-12 rounded-lg border border-[#EAE5DA] bg-white py-1 text-center font-mono text-sm font-semibold tabular-nums text-[#2B2733] dark:border-[#363344] dark:bg-[#2C2A38] dark:text-[#F8F5EE]"
                  />
                  <button
                    type="button"
                    onClick={() => setCustomCount((c) => Math.min(12, c + 1))}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#EAE5DA] bg-white text-[#2B2733] hover:bg-[#F3EFE6] dark:border-[#363344] dark:bg-[#2C2A38] dark:text-[#F8F5EE]"
                    aria-label="Increase question count"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={2}
                max={12}
                step={1}
                value={customCount}
                onChange={(e) => setCustomCount(Number(e.target.value))}
                className="mindpath-slider mt-3 w-full"
              />
              <div className="mt-1.5 flex justify-between text-[11px] text-[#6B716E] dark:text-[#9A96A8]">
                <span>2 · Quick</span>
                <span>~{Math.round(customCount * 1.5)} min</span>
                <span>12 · Deep drill</span>
              </div>
            </div>

            {/* Comfort Level Segmented Control */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold uppercase tracking-wider text-[#6B716E] dark:text-[#9A96A8]">
                Level of challenge
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'basic', label: 'Basic', desc: 'Gentle recall' },
                    { id: 'intermediate', label: 'Intermediate', desc: 'Applied steps' },
                    { id: 'advanced', label: 'Advanced', desc: 'Exam stretch' },
                  ] as const
                ).map((lvl) => {
                  const selected = customDifficulty === lvl.id;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => setCustomDifficulty(lvl.id)}
                      className={`rounded-2xl border p-3 text-left transition-colors ${
                        selected
                          ? 'border-[#2F8F74] bg-[#DDF0E9] text-[#1F6B56] dark:border-[#6AD4B2] dark:bg-[#1E342E] dark:text-[#6AD4B2]'
                          : 'border-[#EAE5DA] bg-[#FCFBF8] text-[#4F5A56] dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#C4C0CE]'
                      }`}
                    >
                      <div className="text-xs font-semibold">{lvl.label}</div>
                      <div className="mt-0.5 text-[11px] opacity-80">{lvl.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 6 Question Style Toggle Switches */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold uppercase tracking-wider text-[#6B716E] dark:text-[#9A96A8]">
                Question styles
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(Object.keys(TYPE_META) as ExerciseType[]).map((type) => {
                  const enabled = customTypes.includes(type);
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => toggleCustomType(type)}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                        enabled
                          ? 'border-[#B8D7CC] bg-[#DDF0E9]/50 dark:border-[#2C5A4C] dark:bg-[#1E342E]/70'
                          : 'border-[#EAE5DA] bg-[#FCFBF8] opacity-75 dark:border-[#363344] dark:bg-[#1E1D25]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[#2B2733] dark:text-[#F8F5EE]">
                          {TYPE_META[type].label}
                        </div>
                        <div className="truncate text-[10px] text-[#6B716E] dark:text-[#9A96A8]">
                          {TYPE_META[type].desc}
                        </div>
                      </div>
                      <span
                        className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                          enabled ? 'bg-[#2F8F74] dark:bg-[#6AD4B2]' : 'bg-[#D9D3C7] dark:bg-[#3A384A]'
                        }`}
                      >
                        <span
                          className={`h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                            enabled ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-[#EFECE5] pt-4 dark:border-[#363344]">
              <span className="text-xs font-medium text-[#6B716E] dark:text-[#9A96A8]">
                Up to +{customCount * 25} XP
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCustomizeDialog(false)}
                  className="rounded-xl border border-[#EAE5DA] px-4 py-2 text-xs font-medium text-[#4F5A56] hover:bg-[#F3EFE6] dark:border-[#363344] dark:text-[#C4C0CE]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F8F74] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1F6B56] dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Start {customCount} questions</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
