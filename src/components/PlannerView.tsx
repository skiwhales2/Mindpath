import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  FileCheck2,
  Flag,
  Loader2,
  Minus,
  Play,
  Plus,
  Sparkles,
  Square,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  generateExamPlanSchedule,
  generateMockExam,
  gradeExplainItAnswer,
  type MockQuestion,
} from '../lib/api';
import {
  loadMaterialChunks,
  makeId,
  saveExamPlanRecord,
  savePracticeAttempt,
  updateKcMasteryRecord,
} from '../lib/db';
import { updateKcAfterAttempt } from '../lib/mastery';
import type {
  Course,
  DifficultyLevel,
  ExamPlan,
  KnowledgeComponent,
  MockExamReport,
  PracticeAttempt,
  StudyMaterial,
  UserProfile,
} from '../types/mindpath';
import { MathText } from './MathText';

interface PlannerViewProps {
  uid: string;
  profile: UserProfile;
  courses: Course[];
  materials: StudyMaterial[];
  kcsByCourse: Record<string, KnowledgeComponent[]>;
  examPlans: ExamPlan[];
  onExamPlansChange: React.Dispatch<React.SetStateAction<ExamPlan[]>>;
  onKcsChange: React.Dispatch<React.SetStateAction<Record<string, KnowledgeComponent[]>>>;
  onAttemptsChange: React.Dispatch<React.SetStateAction<PracticeAttempt[]>>;
  onAwardXp: (xpDelta: number) => Promise<void>;
  onCheckAchievements: (overrides?: { completedMockCount?: number }) => Promise<void>;
  onStartPractice?: (courseId: string, kcId?: string) => void;
}

interface RichReportMeta {
  courseId: string;
  courseTitle: string;
  flaggedCount: number;
  difficulty: DifficultyLevel;
  previousScore: number | null;
  topicStats: Array<{
    kcId: string;
    name: string;
    total: number;
    correct: number;
    pct: number;
    seconds: number;
    prevPct: number;
  }>;
}

const DAILY_PRESETS = [20, 30, 40, 60];
const TIME_PRESETS = [30, 60, 90];

function getDaysUntil(dateStr: string): number {
  const target = new Date(`${dateStr}T00:00:00`).getTime();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.max(0, Math.ceil((target - today.getTime()) / 86400000));
}

export const PlannerView: React.FC<PlannerViewProps> = ({
  uid,
  profile,
  courses,
  materials,
  kcsByCourse,
  examPlans,
  onExamPlansChange,
  onKcsChange,
  onAttemptsChange,
  onAwardXp,
  onCheckAchievements,
  onStartPractice,
}) => {
  const [selectedPlanId, setSelectedPlanId] = useState<string>(examPlans[0]?.id || '');
  const [showCreateForm, setShowCreateForm] = useState(examPlans.length === 0);

  // Create plan state
  const [title, setTitle] = useState('');
  const [courseId, setCourseId] = useState(courses[0]?.id || '');
  const [examDate, setExamDate] = useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
  );
  const [dailyMinutes, setDailyMinutes] = useState(profile.dailyGoalMinutes || 30);
  const [syllabusNotes, setSyllabusNotes] = useState('');
  const [creatingPlan, setCreatingPlan] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  // Mock exam state
  const [mockSession, setMockSession] = useState<{
    planId: string;
    courseId: string;
    timed: boolean;
    difficulty: DifficultyLevel;
    questions: MockQuestion[];
    currentQIdx: number;
    answers: Record<string, string>;
    flagged: Record<string, boolean>;
    timeByQuestion: Record<string, number>;
    secondsElapsed: number;
    secondsRemaining: number;
  } | null>(null);
  const [startingMock, setStartingMock] = useState(false);
  const [submittingMock, setSubmittingMock] = useState(false);
  const [latestReport, setLatestReport] = useState<MockExamReport | null>(null);
  const [latestReportMeta, setLatestReportMeta] = useState<RichReportMeta | null>(null);
  const [mockConfigModal, setMockConfigModal] = useState<{
    plan: ExamPlan;
    timed: boolean;
    questionCount: number;
    difficulty: DifficultyLevel;
    minutes: number;
  } | null>(null);

  const selectedPlan = useMemo(
    () => examPlans.find((p) => p.id === selectedPlanId) || examPlans[0] || null,
    [examPlans, selectedPlanId],
  );

  // Timer ticks overall clock + current question elapsed seconds
  useEffect(() => {
    if (!mockSession) return;
    const timer = window.setInterval(() => {
      setMockSession((prev) => {
        if (!prev) return null;
        const activeQ = prev.questions[prev.currentQIdx];
        const nextTimeByQ = activeQ
          ? {
              ...prev.timeByQuestion,
              [activeQ.id]: (prev.timeByQuestion[activeQ.id] || 0) + 1,
            }
          : prev.timeByQuestion;
        return {
          ...prev,
          timeByQuestion: nextTimeByQ,
          secondsElapsed: prev.secondsElapsed + 1,
          secondsRemaining: prev.timed ? Math.max(0, prev.secondsRemaining - 1) : 0,
        };
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [Boolean(mockSession)]);

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const course = courses.find((c) => c.id === courseId) || courses[0];
    if (!course) return;
    const kcs = kcsByCourse[course.id] || [];
    setCreatingPlan(true);
    setPlanError(null);
    try {
      const generated = await generateExamPlanSchedule({
        title: title.trim() || `${course.subject} Exam Plan`,
        subject: course.subject,
        courseTitle: course.title,
        examDate,
        todayDate: new Date().toISOString().slice(0, 10),
        dailyMinutes,
        syllabusNotes: syllabusNotes.trim(),
        kcs: kcs.map((k) => ({
          id: k.id,
          name: k.name,
          masteryScore: k.masteryScore,
          prerequisiteKcIds: k.prerequisiteKcIds,
        })),
      });

      const saved = await saveExamPlanRecord(
        uid,
        {
          id: makeId('exam'),
          title: title.trim() || `${course.subject} Exam Plan`,
          courseId: course.id,
          subject: course.subject,
          examDate,
          dailyMinutes,
          syllabusNotes: syllabusNotes.trim(),
          topicPriorities: generated.topicPriorities,
          tasks: generated.tasks,
          mockReports: [],
        },
        true,
      );

      onExamPlansChange((prev) => [saved, ...prev]);
      setSelectedPlanId(saved.id);
      setShowCreateForm(false);
      setTitle('');
      setSyllabusNotes('');
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Unable to generate exam plan.');
    } finally {
      setCreatingPlan(false);
    }
  };

  const handleToggleTask = async (plan: ExamPlan, taskId: string) => {
    const nextTasks = plan.tasks.map((t) =>
      t.id === taskId ? { ...t, completed: !t.completed } : t,
    );
    const updated: ExamPlan = { ...plan, tasks: nextTasks };
    await saveExamPlanRecord(uid, updated, false);
    onExamPlansChange((prev) => prev.map((p) => (p.id === plan.id ? updated : p)));
    const toggledTask = nextTasks.find((t) => t.id === taskId);
    if (toggledTask?.completed) {
      await onAwardXp(15);
    }
  };

  const openMockConfigModal = (plan: ExamPlan, timed: boolean) => {
    const course = courses.find((c) => c.id === plan.courseId);
    setMockConfigModal({
      plan,
      timed,
      questionCount: 8,
      difficulty: course?.difficulty || 'intermediate',
      minutes: 30,
    });
  };

  const handleStartMockExam = async (config: {
    plan: ExamPlan;
    timed: boolean;
    questionCount: number;
    difficulty: DifficultyLevel;
    minutes: number;
  }) => {
    const { plan, timed, questionCount, difficulty, minutes } = config;
    const course = courses.find((c) => c.id === plan.courseId);
    const kcs = kcsByCourse[plan.courseId] || [];
    if (!course || kcs.length === 0) return;

    setMockConfigModal(null);
    setStartingMock(true);
    setLatestReport(null);
    setLatestReportMeta(null);
    try {
      const matMap = new Map(materials.map((m) => [m.id, m.title]));
      const chunks = await loadMaterialChunks(uid, course.materialIds);
      const sourceChunks = chunks.slice(0, 6).map((c) => ({
        materialTitle: matMap.get(c.materialId) || 'Source',
        pageOrSection: c.pageOrSection,
        content: c.content,
      }));
      const clampedCount = Math.min(15, Math.max(3, Math.round(questionCount)));
      const res = await generateMockExam({
        courseTitle: course.title,
        subject: course.subject,
        difficulty,
        kcs: kcs.map((k) => ({ id: k.id, name: k.name, masteryScore: k.masteryScore })),
        questionCount: clampedCount,
        sourceChunks: sourceChunks.length > 0 ? sourceChunks : undefined,
      });

      setMockSession({
        planId: plan.id,
        courseId: course.id,
        timed,
        difficulty,
        questions: res.questions,
        currentQIdx: 0,
        answers: {},
        flagged: {},
        timeByQuestion: {},
        secondsElapsed: 0,
        secondsRemaining: Math.max(60, Math.round(minutes) * 60),
      });
    } finally {
      setStartingMock(false);
    }
  };

  const handleSubmitMockExam = async () => {
    if (!mockSession) return;
    const plan = examPlans.find((p) => p.id === mockSession.planId);
    if (!plan) return;
    const course = courses.find((c) => c.id === mockSession.courseId);
    setSubmittingMock(true);
    try {
      let correctCount = 0;
      const kcStats = new Map<
        string,
        { kcId: string; name: string; total: number; correct: number; seconds: number; prevPct: number }
      >();
      let currentCourseKcs = [...(kcsByCourse[mockSession.courseId] || [])];

      for (const q of mockSession.questions) {
        const userAns = (mockSession.answers[q.id] || '').trim();
        let isCorrect = false;
        let score = 0;
        let explanationScore: number | undefined;

        if (q.type === 'multiple_choice') {
          isCorrect = userAns === (q.correctAnswer || '');
          score = isCorrect ? 100 : 0;
        } else if (q.type === 'fill_blank') {
          isCorrect =
            userAns.length > 0 &&
            userAns.toLowerCase() === (q.correctAnswer || '').trim().toLowerCase();
          score = isCorrect ? 100 : 0;
        } else if (userAns.length >= 8) {
          const graded = await gradeExplainItAnswer({
            exercisePrompt: q.prompt,
            expectedKeyPoints: q.expectedKeyPoints || [],
            studentAnswer: userAns,
            kcName: q.kcName,
            educationLevel: profile.educationLevel,
          });
          isCorrect = graded.isCorrect;
          score = graded.score;
          explanationScore = graded.explanationScore;
        }

        if (isCorrect) correctCount += 1;
        const kcObj = currentCourseKcs.find((k) => k.id === q.kcId);
        const prevStat = kcStats.get(q.kcId) || {
          kcId: q.kcId,
          name: q.kcName,
          total: 0,
          correct: 0,
          seconds: 0,
          prevPct: kcObj?.masteryScore ?? 0,
        };
        kcStats.set(q.kcId, {
          ...prevStat,
          total: prevStat.total + 1,
          correct: prevStat.correct + (isCorrect ? 1 : 0),
          seconds: prevStat.seconds + (mockSession.timeByQuestion[q.id] || 0),
        });

        if (kcObj) {
          const kcUpdate = updateKcAfterAttempt(kcObj, {
            isCorrect,
            score,
            difficulty: mockSession.difficulty,
            isExplainIt: q.type === 'explain_it',
            explanationScore,
          });
          await updateKcMasteryRecord(uid, mockSession.courseId, kcObj.id, kcUpdate);
          currentCourseKcs = currentCourseKcs.map((k) =>
            k.id === kcObj.id ? { ...k, ...kcUpdate } : k,
          );
        }

        const attempt = await savePracticeAttempt(uid, {
          id: makeId('att'),
          courseId: mockSession.courseId,
          kcId: q.kcId,
          exerciseId: q.id,
          exerciseType: `mock_${q.type}`,
          isCorrect,
          score,
          xpAwarded: isCorrect ? 20 : 5,
          feedback: q.explanation,
        });
        onAttemptsChange((prev) => [attempt, ...prev]);
      }

      onKcsChange((prev) => ({
        ...prev,
        [mockSession.courseId]: currentCourseKcs,
      }));

      const scorePercent =
        mockSession.questions.length > 0
          ? Math.round((correctCount / mockSession.questions.length) * 100)
          : 0;

      const statArr = Array.from(kcStats.values());
      const weakestKcNames = statArr
        .filter((s) => s.correct < s.total)
        .map((s) => s.name)
        .slice(0, 3);
      const strongestKcNames = statArr
        .filter((s) => s.correct === s.total)
        .map((s) => s.name)
        .slice(0, 3);

      const previousScore = plan.mockReports[0]?.scorePercent ?? null;
      const flaggedCount = Object.values(mockSession.flagged).filter(Boolean).length;

      const report: MockExamReport = {
        id: makeId('rep'),
        completedAt: new Date().toISOString(),
        scorePercent,
        timeSpentSeconds: mockSession.secondsElapsed,
        totalQuestions: mockSession.questions.length,
        correctCount,
        weakestKcNames,
        strongestKcNames,
        summaryNote:
          weakestKcNames.length > 0
            ? `Solid progress. Spend a few extra minutes on ${weakestKcNames.join(' and ')} to lift your score even higher.`
            : `Everything clicked on this mock! Keep light daily reviews active until exam day.`,
      };

      const updatedPlan: ExamPlan = {
        ...plan,
        mockReports: [report, ...plan.mockReports].slice(0, 20),
      };
      await saveExamPlanRecord(uid, updatedPlan, false);
      onExamPlansChange((prev) => prev.map((p) => (p.id === plan.id ? updatedPlan : p)));

      setLatestReport(report);
      setLatestReportMeta({
        courseId: mockSession.courseId,
        courseTitle: course?.title || plan.subject,
        flaggedCount,
        difficulty: mockSession.difficulty,
        previousScore,
        topicStats: statArr.map((s) => ({
          kcId: s.kcId,
          name: s.name,
          total: s.total,
          correct: s.correct,
          pct: Math.round((s.correct / Math.max(1, s.total)) * 100),
          seconds: s.seconds,
          prevPct: s.prevPct,
        })),
      });
      setMockSession(null);

      await onAwardXp(50);
      const totalMocks = examPlans.reduce(
        (sum, p) => sum + (p.id === plan.id ? updatedPlan.mockReports.length : p.mockReports.length),
        0,
      );
      await onCheckAchievements({ completedMockCount: totalMocks });
    } finally {
      setSubmittingMock(false);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // =========================================================================
  // 1. RICH DIAGNOSTIC REPORT (Matches Desktop · Diagnostic report.pdf)
  // =========================================================================
  if (latestReport && latestReportMeta) {
    const firstName = (profile.displayName || 'Learner').split(' ')[0];
    const delta =
      latestReportMeta.previousScore !== null
        ? latestReport.scorePercent - latestReportMeta.previousScore
        : null;
    const radius = 56;
    const circumference = 2 * Math.PI * radius;
    const dashOffset = circumference * (1 - latestReport.scorePercent / 100);
    const strongTopics = latestReportMeta.topicStats.filter((t) => t.pct >= 75);
    const weakTopics = latestReportMeta.topicStats.filter((t) => t.pct < 75);
    const maxSec = Math.max(30, ...latestReportMeta.topicStats.map((t) => t.seconds));
    const minutesSpent = Math.max(1, Math.round(latestReport.timeSpentSeconds / 60));

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#257A64] dark:text-[#6AD4B2]">
              Diagnostic report · {latestReportMeta.courseTitle}
            </p>
            <h1 className="mt-1 font-display text-3xl font-medium tracking-tight text-[#1F2421] sm:text-4xl dark:text-[#F8F5EE]">
              Nice work, {firstName} — {latestReport.correctCount} of {latestReport.totalQuestions}{' '}
              correct
            </h1>
            <p className="mt-1 text-sm text-[#6B716E] dark:text-[#A9A5B5]">
              {latestReport.summaryNote}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setLatestReport(null);
              setLatestReportMeta(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE5DA] bg-white px-4 py-2 text-xs font-medium text-[#1F2421] hover:bg-[#F3EFE6] dark:border-[#363344] dark:bg-[#272531] dark:text-[#F8F5EE]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to exam plan</span>
          </button>
        </div>

        {/* Ready for next step banner */}
        {onStartPractice && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#B8D7CC] bg-[#DDF0E9] p-5 dark:border-[#2C5A4C] dark:bg-[#1E342E]">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#257A64] shadow-xs dark:bg-[#272531] dark:text-[#6AD4B2]">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#1F2421] dark:text-[#F8F5EE]">
                  Ready for the next step?
                </p>
                <p className="text-xs text-[#4F5A56] dark:text-[#C4C0CE]">
                  {weakTopics.length > 0
                    ? `We’ll focus a short practice set on ${weakTopics.map((w) => w.name).slice(0, 2).join(' and ')}.`
                    : 'Keep your momentum going with a quick refresher set.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onStartPractice(latestReportMeta.courseId, weakTopics[0]?.kcId)
              }
              className="inline-flex items-center gap-2 rounded-xl bg-[#257A64] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#195847] dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
            >
              <Sparkles className="h-4 w-4" />
              <span>Turn weak areas into practice</span>
            </button>
          </div>
        )}

        {/* Score Ring + Comparison Bars */}
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="flex flex-col items-center justify-between card-figma p-6 text-center lg:col-span-4 dark:border-[#363344] dark:bg-[#272531]">
            <div className="relative flex h-36 w-36 items-center justify-center">
              <svg className="h-36 w-36 -rotate-90" viewBox="0 0 132 132">
                <circle
                  cx="66"
                  cy="66"
                  r={radius}
                  fill="none"
                  strokeWidth="12"
                  className="stroke-[#EFECE5] dark:stroke-[#2C2A38]"
                />
                <circle
                  cx="66"
                  cy="66"
                  r={radius}
                  fill="none"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className="stroke-[#257A64] transition-all duration-700 dark:stroke-[#6AD4B2]"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-3xl font-medium tabular-nums text-[#1F2421] dark:text-[#F8F5EE]">
                  {latestReport.scorePercent}%
                </span>
                <span className="text-xs text-[#6B716E] dark:text-[#9A96A8]">
                  {latestReport.correctCount} of {latestReport.totalQuestions}
                </span>
              </div>
            </div>

            {delta !== null && (
              <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-[#DDF0E9] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#195847] dark:bg-[#1E342E] dark:text-[#6AD4B2]">
                <TrendingUp className="h-3 w-3" />
                {delta >= 0 ? `+${delta}%` : `${delta}%`} since last mock
              </span>
            )}

            <div className="mt-5 grid w-full grid-cols-3 gap-2 border-t border-[#EFECE5] pt-4 text-xs dark:border-[#363344]">
              <div>
                <div className="font-semibold text-[#1F2421] dark:text-[#F8F5EE]">
                  {minutesSpent} min
                </div>
                <div className="text-[11px] text-[#6B716E] dark:text-[#9A96A8]">spent</div>
              </div>
              <div>
                <div className="font-semibold text-[#1F2421] dark:text-[#F8F5EE]">
                  {latestReportMeta.flaggedCount}
                </div>
                <div className="text-[11px] text-[#6B716E] dark:text-[#9A96A8]">flagged</div>
              </div>
              <div>
                <div className="font-semibold capitalize text-[#1F2421] dark:text-[#F8F5EE]">
                  {latestReportMeta.difficulty}
                </div>
                <div className="text-[11px] text-[#6B716E] dark:text-[#9A96A8]">level</div>
              </div>
            </div>
          </div>

          <div className="card-figma p-6 lg:col-span-8 dark:border-[#363344] dark:bg-[#272531]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-medium text-[#1F2421] dark:text-[#F8F5EE]">
                  Compared with your mastery
                </h2>
                <p className="text-xs text-[#6B716E] dark:text-[#9A96A8]">
                  Prior average vs this mock session
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-[#6B716E] dark:text-[#9A96A8]">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#DED8CC] dark:bg-[#3A384A]" />
                  Before
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#257A64] dark:bg-[#6AD4B2]" />
                  Today
                </span>
              </div>
            </div>

            <div className="mt-5 space-y-4">
              {latestReportMeta.topicStats.map((t) => (
                <div key={t.kcId} className="grid items-center gap-3 sm:grid-cols-12">
                  <div className="truncate text-xs font-medium text-[#1F2421] sm:col-span-4 dark:text-[#EAE6DD]">
                    {t.name}
                  </div>
                  <div className="space-y-1 sm:col-span-6">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#F3EFE6] dark:bg-[#2C2A38]">
                      <div
                        className="h-full rounded-full bg-[#DED8CC] dark:bg-[#4B485C]"
                        style={{ width: `${Math.max(4, t.prevPct)}%` }}
                      />
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#F3EFE6] dark:bg-[#2C2A38]">
                      <div
                        className="h-full rounded-full bg-[#257A64] dark:bg-[#6AD4B2]"
                        style={{ width: `${Math.max(4, t.pct)}%` }}
                      />
                    </div>
                  </div>
                  <div className="text-right font-mono text-xs font-semibold tabular-nums text-[#4F5A56] sm:col-span-2 dark:text-[#C4C0CE]">
                    {t.prevPct} → {t.pct}%
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Going well vs Revisit next */}
        <div className="grid gap-5 md:grid-cols-2">
          <div className="card-figma p-6 dark:border-[#363344] dark:bg-[#272531]">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#257A64] dark:text-[#6AD4B2]">
              What’s going well
            </p>
            <h3 className="mt-1 font-display text-xl font-medium text-[#1F2421] dark:text-[#F8F5EE]">
              You’re really getting these
            </h3>
            <div className="mt-4 space-y-2.5">
              {strongTopics.length === 0 ? (
                <p className="text-xs text-[#6B716E] dark:text-[#9A96A8]">
                  Keep practicing — strong spots will show up here after your next session.
                </p>
              ) : (
                strongTopics.map((t) => (
                  <div
                    key={t.kcId}
                    className="flex items-center gap-3 rounded-2xl bg-[#FCFBF8] p-3.5 dark:bg-[#1E1D25]"
                  >
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-[#257A64] dark:text-[#6AD4B2]" />
                    <div>
                      <p className="text-sm font-semibold text-[#1F2421] dark:text-[#F8F5EE]">
                        {t.name}
                      </p>
                      <p className="text-xs text-[#6B716E] dark:text-[#9A96A8]">
                        {t.correct} of {t.total} correct · {t.pct}%
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="card-figma p-6 dark:border-[#363344] dark:bg-[#272531]">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#A65F20] dark:text-[#EBB275]">
              Revisit next
            </p>
            <h3 className="mt-1 font-display text-xl font-medium text-[#1F2421] dark:text-[#F8F5EE]">
              Areas worth another look
            </h3>
            <div className="mt-4 space-y-2.5">
              {weakTopics.length === 0 ? (
                <p className="text-xs text-[#6B716E] dark:text-[#9A96A8]">
                  No weak areas flagged on this mock — great work!
                </p>
              ) : (
                weakTopics.map((t) => (
                  <div
                    key={t.kcId}
                    className="rounded-2xl border border-[#F1D5B2] bg-[#FDEBD5]/70 p-4 dark:border-[#5D4331] dark:bg-[#2F241E]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#1F2421] dark:text-[#F8F5EE]">
                        {t.name}
                      </span>
                      <span className="rounded-md bg-white/80 px-2 py-0.5 text-[10px] font-bold uppercase text-[#A65F20] dark:bg-[#1C1B23]/40 dark:text-[#EBB275]">
                        {t.correct} of {t.total} correct
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#7D4616] dark:text-[#E2C8AE]">
                      One quick worked example and a short drill should lock this in.
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Time Spent Per Topic Bar Chart */}
        <div className="card-figma p-6 dark:border-[#363344] dark:bg-[#272531]">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-xl font-medium text-[#1F2421] dark:text-[#F8F5EE]">
              Time spent per topic
            </h3>
            <span className="font-mono text-xs text-[#6B716E] dark:text-[#9A96A8]">
              {formatTimer(latestReport.timeSpentSeconds)} total
            </span>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
            {latestReportMeta.topicStats.slice(0, 6).map((t) => {
              const barHeight = Math.max(18, Math.round((t.seconds / maxSec) * 110));
              const isSlow = t.pct < 75;
              return (
                <div key={t.kcId} className="flex flex-col items-center gap-2">
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#4F5A56] dark:text-[#C4C0CE]">
                    {t.seconds >= 60 ? `${Math.round(t.seconds / 60)}m` : `${t.seconds}s`}
                  </span>
                  <div className="flex h-28 w-full items-end justify-center">
                    <div
                      style={{ height: `${barHeight}px` }}
                      className={`w-full max-w-[68px] rounded-xl transition-all ${
                        isSlow ? 'bg-[#E09145]' : 'bg-[#6E97EC]'
                      }`}
                    />
                  </div>
                  <span className="line-clamp-1 text-center text-[11px] text-[#6B716E] dark:text-[#9A96A8]">
                    {t.name}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. FOCUSED MOCK EXAM SCREEN (with Question Navigator grid)
  // =========================================================================
  if (mockSession) {
    const activeQ = mockSession.questions[mockSession.currentQIdx];
    const answeredCount = mockSession.questions.filter(
      (q) => (mockSession.answers[q.id] || '').trim().length > 0,
    ).length;
    const isFlagged = Boolean(mockSession.flagged[activeQ.id]);

    const mockProgressPct =
      mockSession.questions.length > 0
        ? Math.round((answeredCount / mockSession.questions.length) * 100)
        : 0;

    return (
      <div className="fixed inset-0 z-40 overflow-y-auto bg-[#FAF8F4] text-[#1F2421] dark:bg-[#1C1B23] dark:text-[#F4F1EB]">
        <div className="mx-auto max-w-[1100px] space-y-6 px-4 py-5 sm:px-8 sm:py-7">
        {/* Top Mock Header matching Desktop___Mock_exam */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <button
              type="button"
              onClick={() => setMockSession(null)}
              className="btn-white shrink-0 px-4 py-2 text-xs"
            >
              Exit
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-[#1F2421] dark:text-[#F4F1EB]">
                {mockSession.timed ? 'Timed mock exam' : 'Untimed diagnostic'} · Question{' '}
                {mockSession.currentQIdx + 1} of {mockSession.questions.length}
              </p>
              <div className="mt-1.5 flex items-center gap-3">
                <div className="h-1.5 w-full max-w-[340px] overflow-hidden rounded-full bg-[#E8E2D5] dark:bg-[#323041]">
                  <div
                    className="h-full rounded-full bg-[#257A64] transition-all dark:bg-[#6AD4B2]"
                    style={{ width: `${Math.max(4, mockProgressPct)}%` }}
                  />
                </div>
                <span className="shrink-0 text-[11.5px] text-[#7C827D] dark:text-[#9F9BB0]">
                  {answeredCount} answered
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FDEBD5] px-4 py-1.5 font-mono text-[12.5px] font-bold tabular-nums text-[#8A511B] dark:bg-[#35281E] dark:text-[#F2A65A]">
              <Clock className="h-4 w-4" />
              {mockSession.timed
                ? `${formatTimer(mockSession.secondsRemaining)} left`
                : formatTimer(mockSession.secondsElapsed)}
            </span>
            <button
              type="button"
              disabled={submittingMock}
              onClick={() => void handleSubmitMockExam()}
              className="btn-teal px-4 py-2 text-xs"
            >
              {submittingMock && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{submittingMock ? 'Grading...' : 'Finish exam'}</span>
            </button>
          </div>
        </div>

        {/* Left Navigator + Right Question Sheet */}
        <div className="grid gap-5 lg:grid-cols-12">
          <aside className="card-figma p-5 lg:col-span-4 dark:border-[#363344] dark:bg-[#272531]">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#6B716E] dark:text-[#9A96A8]">
              Question navigator
            </p>
            <div className="mt-4 grid grid-cols-5 gap-2">
              {mockSession.questions.map((q, idx) => {
                const answered = (mockSession.answers[q.id] || '').trim().length > 0;
                const flagged = Boolean(mockSession.flagged[q.id]);
                const active = idx === mockSession.currentQIdx;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setMockSession({ ...mockSession, currentQIdx: idx })}
                    className={`relative flex h-10 items-center justify-center rounded-xl border font-mono text-xs font-semibold transition-all ${
                      active
                        ? 'border-[#257A64] ring-2 ring-[#257A64]/25 dark:border-[#6AD4B2]'
                        : 'border-transparent'
                    } ${
                      flagged
                        ? 'bg-[#FDEBD5] text-[#A65F20] dark:bg-[#36281F] dark:text-[#EBB275]'
                        : answered
                          ? 'bg-[#DDF0E9] text-[#195847] dark:bg-[#1E342E] dark:text-[#6AD4B2]'
                          : 'bg-[#F3EFE6] text-[#6B716E] dark:bg-[#2C2A38] dark:text-[#9A96A8]'
                    }`}
                  >
                    {idx + 1}
                    {flagged && (
                      <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#E09145]" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-5 space-y-2 border-t border-[#EFECE5] pt-4 text-[11px] text-[#6B716E] dark:border-[#363344] dark:text-[#9A96A8]">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded bg-[#DDF0E9] dark:bg-[#1E342E]" />
                <span>Answered</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded bg-[#FDEBD5] dark:bg-[#36281F]" />
                <span>Flagged for review</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded bg-[#F3EFE6] dark:bg-[#2C2A38]" />
                <span>Not yet answered</span>
              </div>
            </div>
          </aside>

          <div className="flex flex-col justify-between card-figma p-6 sm:p-8 lg:col-span-8 dark:border-[#363344] dark:bg-[#272531]">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-[#DDF0E9] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#195847] dark:bg-[#1E342E] dark:text-[#6AD4B2]">
                    Question {mockSession.currentQIdx + 1} of {mockSession.questions.length}
                  </span>
                  <span className="rounded-md bg-[#F3EFE6] px-2.5 py-1 text-[11px] font-medium text-[#4F5A56] dark:bg-[#2C2A38] dark:text-[#C4C0CE]">
                    {activeQ.kcName}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setMockSession((prev) =>
                      prev
                        ? {
                            ...prev,
                            flagged: {
                              ...prev.flagged,
                              [activeQ.id]: !prev.flagged[activeQ.id],
                            },
                          }
                        : null,
                    )
                  }
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                    isFlagged
                      ? 'border-[#E09145] bg-[#FDEBD5] text-[#A65F20] dark:bg-[#36281F] dark:text-[#EBB275]'
                      : 'border-[#EAE5DA] text-[#6B716E] hover:bg-[#F3EFE6] dark:border-[#363344] dark:text-[#A9A5B5]'
                  }`}
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>{isFlagged ? 'Flagged' : 'Flag for review'}</span>
                </button>
              </div>

              <div className="mt-5">
                <MathText
                  text={activeQ.prompt}
                  className="font-display text-xl font-medium leading-snug text-[#1F2421] dark:text-[#F8F5EE]"
                />
              </div>

              {activeQ.type === 'multiple_choice' && (
                <div className="mt-6 space-y-2.5">
                  {(activeQ.options || []).map((opt, idx) => {
                    const chosen = mockSession.answers[activeQ.id] === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          setMockSession((prev) =>
                            prev
                              ? { ...prev, answers: { ...prev.answers, [activeQ.id]: opt } }
                              : null,
                          )
                        }
                        className={`flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left text-sm transition-colors ${
                          chosen
                            ? 'border-[#257A64] bg-[#DDF0E9] dark:border-[#6AD4B2] dark:bg-[#1E342E]'
                            : 'border-[#EAE5DA] bg-[#FCFBF8] hover:border-[#257A64]/60 dark:border-[#363344] dark:bg-[#1E1D25]'
                        }`}
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#F3EFE6] font-mono text-xs font-semibold text-[#4F5A56] dark:bg-[#2C2A38] dark:text-[#C4C0CE]">
                          {String.fromCharCode(65 + idx)}
                        </span>
                        <span className="flex-1 text-[#1F2421] dark:text-[#EAE6DD]">
                          <MathText text={opt} inline />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {activeQ.type === 'fill_blank' && (
                <input
                  type="text"
                  value={mockSession.answers[activeQ.id] || ''}
                  onChange={(e) =>
                    setMockSession((prev) =>
                      prev
                        ? { ...prev, answers: { ...prev.answers, [activeQ.id]: e.target.value } }
                        : null,
                    )
                  }
                  placeholder="Enter exact answer..."
                  className="mt-6 w-full rounded-2xl border border-[#EAE5DA] bg-[#FCFBF8] px-4 py-3 font-mono text-sm text-[#1F2421] focus:border-[#257A64] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
                />
              )}

              {activeQ.type === 'explain_it' && (
                <textarea
                  rows={4}
                  value={mockSession.answers[activeQ.id] || ''}
                  onChange={(e) =>
                    setMockSession((prev) =>
                      prev
                        ? { ...prev, answers: { ...prev.answers, [activeQ.id]: e.target.value } }
                        : null,
                    )
                  }
                  placeholder="Write your clear explanation..."
                  className="mt-6 w-full rounded-2xl border border-[#EAE5DA] bg-[#FCFBF8] px-4 py-3 text-sm text-[#1F2421] focus:border-[#257A64] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
                />
              )}
            </div>

            <div className="mt-8 flex items-center justify-between border-t border-[#EFEAE0] pt-5 dark:border-[#363344]">
              <button
                type="button"
                disabled={mockSession.currentQIdx === 0}
                onClick={() =>
                  setMockSession({
                    ...mockSession,
                    currentQIdx: Math.max(0, mockSession.currentQIdx - 1),
                  })
                }
                className="btn-white px-4 py-2 text-xs"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => {
                  if (mockSession.currentQIdx < mockSession.questions.length - 1) {
                    setMockSession({
                      ...mockSession,
                      currentQIdx: mockSession.currentQIdx + 1,
                    });
                  } else {
                    void handleSubmitMockExam();
                  }
                }}
                className="btn-teal px-5 py-2 text-xs"
              >
                {mockSession.currentQIdx < mockSession.questions.length - 1
                  ? 'Next question'
                  : 'Submit exam'}
              </button>
            </div>
          </div>
        </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 3. EXAM PLANNER HUB
  // =========================================================================
  const daysLeft = selectedPlan ? getDaysUntil(selectedPlan.examDate) : null;
  const completedTasksCount = selectedPlan
    ? selectedPlan.tasks.filter((t) => t.completed).length
    : 0;
  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#257A64] dark:text-[#6AD4B2]">
            Exam prep
          </p>
          <h1 className="mt-1 font-display text-3xl font-medium tracking-tight text-[#1F2421] dark:text-[#F8F5EE]">
            Exam planner
          </h1>
          <p className="mt-1 text-sm text-[#6B716E] dark:text-[#A9A5B5]">
            A calm day-by-day path leading right up to exam morning — with mock exams to check how you feel.
          </p>
        </div>

        {courses.length > 0 && (
          <button
            type="button"
            onClick={() => setShowCreateForm((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#257A64] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#195847] dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
          >
            <Plus className="h-4 w-4" />
            <span>{showCreateForm ? 'Close form' : 'New exam plan'}</span>
          </button>
        )}
      </div>

      {/* Create Plan Form */}
      {showCreateForm && courses.length > 0 && (
        <form
          onSubmit={(e) => void handleCreatePlan(e)}
          className="space-y-5 card-figma p-6 shadow-xs dark:border-[#363344] dark:bg-[#272531]"
        >
          <h2 className="font-display text-xl font-medium text-[#1F2421] dark:text-[#F8F5EE]">
            Build your study countdown
          </h2>
          {planError && (
            <div className="rounded-xl border border-[#F0C8BE] bg-[#FDEEE9] px-3.5 py-2.5 text-xs text-[#A44432] dark:border-[#623934] dark:bg-[#3A2322] dark:text-[#F4ACA0]">
              {planError}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[#4F5A56] dark:text-[#C4C0CE]">
                Exam title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Control Systems Midterm"
                className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3.5 py-2 text-sm text-[#1F2421] focus:border-[#257A64] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4F5A56] dark:text-[#C4C0CE]">
                Course
              </label>
              <select
                value={courseId}
                onChange={(e) => setCourseId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3.5 py-2 text-sm text-[#1F2421] focus:border-[#257A64] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4F5A56] dark:text-[#C4C0CE]">
                Exam date
              </label>
              <input
                type="date"
                required
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3.5 py-2 text-sm text-[#1F2421] focus:border-[#257A64] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-[#4F5A56] dark:text-[#C4C0CE]">
              Daily study time
            </span>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {DAILY_PRESETS.map((min) => (
                <button
                  key={min}
                  type="button"
                  onClick={() => setDailyMinutes(min)}
                  className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    dailyMinutes === min
                      ? 'border-[#257A64] bg-[#DDF0E9] text-[#195847] dark:border-[#6AD4B2] dark:bg-[#1E342E] dark:text-[#6AD4B2]'
                      : 'border-[#EAE5DA] bg-[#FCFBF8] text-[#4F5A56] dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#C4C0CE]'
                  }`}
                >
                  {min} min
                </button>
              ))}
              <input
                type="number"
                min={10}
                max={240}
                value={dailyMinutes}
                onChange={(e) => setDailyMinutes(Number(e.target.value) || 30)}
                className="w-20 rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3 py-1.5 text-center font-mono text-xs font-semibold text-[#1F2421] dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4F5A56] dark:text-[#C4C0CE]">
              Syllabus notes (optional)
            </label>
            <textarea
              rows={2}
              value={syllabusNotes}
              onChange={(e) => setSyllabusNotes(e.target.value)}
              placeholder="Any specific chapters or past-paper emphasis..."
              className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3.5 py-2 text-sm text-[#1F2421] focus:border-[#257A64] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creatingPlan}
              className="inline-flex items-center gap-2 rounded-xl bg-[#257A64] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#195847] disabled:opacity-60 dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
            >
              {creatingPlan && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{creatingPlan ? 'Building schedule...' : 'Create exam plan'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Active Plan Dashboard */}
      {selectedPlan && (
        <div className="space-y-6">
          {examPlans.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {examPlans.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPlanId(p.id)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    p.id === selectedPlan.id
                      ? 'border-[#257A64] bg-[#DDF0E9] text-[#195847] dark:border-[#6AD4B2] dark:bg-[#1E342E] dark:text-[#6AD4B2]'
                      : 'border-[#EAE5DA] bg-white text-[#4F5A56] dark:border-[#363344] dark:bg-[#272531] dark:text-[#C4C0CE]'
                  }`}
                >
                  {p.title}
                </button>
              ))}
            </div>
          )}

          {/* Plan Summary Banner */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#F1D5B2] bg-[#FDEBD5] p-6 dark:border-[#5D4331] dark:bg-[#2F241E]">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/80 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#A65F20] dark:bg-[#1C1B23]/40 dark:text-[#EBB275]">
                <CalendarDays className="h-3.5 w-3.5" />
                {daysLeft === 0 ? 'Exam day!' : `Exam in ${daysLeft} days`}
              </span>
              <h2 className="mt-2 font-display text-2xl font-medium text-[#1F2421] dark:text-[#F8F5EE]">
                {selectedPlan.title}
              </h2>
              <p className="mt-1 text-xs text-[#7D4616] dark:text-[#E2C8AE]">
                {selectedPlan.dailyMinutes} min/day · {completedTasksCount} of{' '}
                {selectedPlan.tasks.length} study blocks done
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={startingMock}
                onClick={() => openMockConfigModal(selectedPlan, true)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#E09145] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#C97C33] disabled:opacity-60"
              >
                {startingMock ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4 fill-current" />
                )}
                <span>Timed mock exam</span>
              </button>
              <button
                type="button"
                disabled={startingMock}
                onClick={() => openMockConfigModal(selectedPlan, false)}
                className="rounded-xl border border-[#E09145]/40 bg-white/80 px-4 py-2.5 text-sm font-medium text-[#7D4616] hover:bg-white dark:bg-[#272531] dark:text-[#F0BD89]"
              >
                Untimed diagnostic
              </button>
            </div>
          </div>

          {/* Visual Day-by-Day Calendar Strip */}
          {selectedPlan.tasks.length > 0 && (
            <div className="card-figma p-5 dark:border-[#363344] dark:bg-[#272531]">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-[#6B716E] dark:text-[#9A96A8]">
                Day-by-day checklist
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {selectedPlan.tasks.map((task) => {
                  const isToday = task.date === todayStr;
                  return (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => void handleToggleTask(selectedPlan, task.id)}
                      className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition-all ${
                        task.completed
                          ? 'border-[#B8D7CC] bg-[#DDF0E9]/50 dark:border-[#2C5A4C] dark:bg-[#1E342E]/50'
                          : isToday
                            ? 'border-[#E09145] bg-[#FDEBD5]/60 dark:border-[#E09145] dark:bg-[#2F241E]'
                            : 'border-[#EAE5DA] bg-[#FCFBF8] hover:border-[#257A64]/50 dark:border-[#363344] dark:bg-[#1E1D25]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                            isToday
                              ? 'bg-[#E09145] text-white'
                              : 'bg-[#F3EFE6] text-[#6B716E] dark:bg-[#2C2A38] dark:text-[#A9A5B5]'
                          }`}
                        >
                          {isToday ? 'Today' : task.date}
                        </span>
                        {task.completed ? (
                          <CheckSquare className="h-4 w-4 shrink-0 text-[#257A64] dark:text-[#6AD4B2]" />
                        ) : (
                          <Square className="h-4 w-4 shrink-0 text-[#B7B1A3] dark:text-[#666277]" />
                        )}
                      </div>
                      <p
                        className={`mt-2.5 text-sm font-medium ${
                          task.completed
                            ? 'line-through text-[#6B716E] dark:text-[#868295]'
                            : 'text-[#1F2421] dark:text-[#F8F5EE]'
                        }`}
                      >
                        {task.title}
                      </p>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-[#6B716E] dark:text-[#9A96A8]">
                        <span className="capitalize">{task.taskType.replace(/_/g, ' ')}</span>
                        <span className="font-mono">{task.estimatedMinutes}m</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Where to focus first + Mock History */}
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="card-figma p-6 lg:col-span-7 dark:border-[#363344] dark:bg-[#272531]">
              <h3 className="font-display text-xl font-medium text-[#1F2421] dark:text-[#F8F5EE]">
                Where to focus first
              </h3>
              <p className="mt-1 text-xs text-[#6B716E] dark:text-[#9A96A8]">
                Ordered by your current mastery so you get the biggest lift early.
              </p>
              <div className="mt-4 space-y-2.5">
                {selectedPlan.topicPriorities.map((tp, i) => (
                  <div
                    key={`${tp.kcId}_${i}`}
                    className="rounded-2xl border border-[#EFECE5] bg-[#FCFBF8] p-4 dark:border-[#363344] dark:bg-[#1E1D25]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#1F2421] dark:text-[#F8F5EE]">
                        {tp.topicName}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          tp.priorityLevel === 'high'
                            ? 'bg-[#FDEEE9] text-[#A44432] dark:bg-[#3A2322] dark:text-[#F4ACA0]'
                            : tp.priorityLevel === 'medium'
                              ? 'bg-[#FDEBD5] text-[#9A581B] dark:bg-[#36281F] dark:text-[#F0BD89]'
                              : 'bg-[#DDF0E9] text-[#195847] dark:bg-[#1E342E] dark:text-[#6AD4B2]'
                        }`}
                      >
                        {tp.priorityLevel} · {tp.targetMinutes}m
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#6B716E] dark:text-[#A9A5B5]">
                      {tp.priorityReason}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="card-figma p-6 lg:col-span-5 dark:border-[#363344] dark:bg-[#272531]">
              <h3 className="flex items-center gap-2 font-display text-xl font-medium text-[#1F2421] dark:text-[#F8F5EE]">
                <FileCheck2 className="h-5 w-5 text-[#257A64] dark:text-[#6AD4B2]" />
                <span>Past mocks</span>
              </h3>
              {selectedPlan.mockReports.length === 0 ? (
                <p className="mt-3 text-xs leading-relaxed text-[#6B716E] dark:text-[#A9A5B5]">
                  No mock exams taken yet. Launch a timed or untimed diagnostic above whenever you feel ready.
                </p>
              ) : (
                <div className="mt-4 space-y-2.5">
                  {selectedPlan.mockReports.map((rep) => (
                    <div
                      key={rep.id}
                      className="rounded-2xl border border-[#EFECE5] bg-[#FCFBF8] p-4 dark:border-[#363344] dark:bg-[#1E1D25]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-lg font-medium text-[#257A64] dark:text-[#6AD4B2]">
                          {rep.scorePercent}%
                        </span>
                        <span className="font-mono text-xs text-[#6B716E] dark:text-[#9A96A8]">
                          {rep.correctCount}/{rep.totalQuestions} · {formatTimer(rep.timeSpentSeconds)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#6B716E] dark:text-[#A9A5B5]">
                        {rep.summaryNote}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Customize Mock Exam Modal */}
      {mockConfigModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1B23]/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleStartMockExam(mockConfigModal);
            }}
            className="w-full max-w-md space-y-5 card-figma p-6 shadow-2xl sm:p-7 dark:border-[#363344] dark:bg-[#272531]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[#A65F20] dark:text-[#EBB275]">
                  {mockConfigModal.plan.title}
                </p>
                <h3 className="mt-1 font-display text-2xl font-medium text-[#1F2421] dark:text-[#F8F5EE]">
                  Customize mock exam
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMockConfigModal(null)}
                className="rounded-lg p-1.5 text-[#6B716E] hover:bg-[#F3EFE6] dark:text-[#A9A5B5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMockConfigModal({ ...mockConfigModal, timed: true })}
                className={`rounded-2xl border py-2.5 text-xs font-semibold transition-colors ${
                  mockConfigModal.timed
                    ? 'border-[#E09145] bg-[#FDEBD5] text-[#9A581B] dark:bg-[#36281F] dark:text-[#EBB275]'
                    : 'border-[#EAE5DA] text-[#6B716E] dark:border-[#363344] dark:text-[#9A96A8]'
                }`}
              >
                Timed exam
              </button>
              <button
                type="button"
                onClick={() => setMockConfigModal({ ...mockConfigModal, timed: false })}
                className={`rounded-2xl border py-2.5 text-xs font-semibold transition-colors ${
                  !mockConfigModal.timed
                    ? 'border-[#257A64] bg-[#DDF0E9] text-[#195847] dark:border-[#6AD4B2] dark:bg-[#1E342E] dark:text-[#6AD4B2]'
                    : 'border-[#EAE5DA] text-[#6B716E] dark:border-[#363344] dark:text-[#9A96A8]'
                }`}
              >
                Untimed diagnostic
              </button>
            </div>

            <div className="rounded-2xl border border-[#EFECE5] bg-[#FCFBF8] p-4 dark:border-[#363344] dark:bg-[#1E1D25]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#6B716E] dark:text-[#9A96A8]">
                  Questions
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setMockConfigModal({
                        ...mockConfigModal,
                        questionCount: Math.max(3, mockConfigModal.questionCount - 1),
                      })
                    }
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#EAE5DA] bg-white text-[#1F2421] dark:border-[#363344] dark:bg-[#2C2A38] dark:text-[#F8F5EE]"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="number"
                    min={3}
                    max={15}
                    value={mockConfigModal.questionCount}
                    onChange={(e) => {
                      const next = Math.min(15, Math.max(3, Math.round(Number(e.target.value) || 6)));
                      setMockConfigModal({ ...mockConfigModal, questionCount: next });
                    }}
                    className="w-12 rounded-lg border border-[#EAE5DA] bg-white py-1 text-center font-mono text-sm font-semibold text-[#1F2421] dark:border-[#363344] dark:bg-[#2C2A38] dark:text-[#F8F5EE]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setMockConfigModal({
                        ...mockConfigModal,
                        questionCount: Math.min(15, mockConfigModal.questionCount + 1),
                      })
                    }
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#EAE5DA] bg-white text-[#1F2421] dark:border-[#363344] dark:bg-[#2C2A38] dark:text-[#F8F5EE]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={3}
                max={15}
                step={1}
                value={mockConfigModal.questionCount}
                onChange={(e) =>
                  setMockConfigModal({
                    ...mockConfigModal,
                    questionCount: Number(e.target.value),
                  })
                }
                className="mindpath-slider mt-3 w-full"
              />
            </div>

            {mockConfigModal.timed && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold uppercase tracking-wider text-[#6B716E] dark:text-[#9A96A8]">
                    Time limit
                  </span>
                  <span className="font-mono text-[#6B716E] dark:text-[#9A96A8]">
                    ~{(mockConfigModal.minutes / mockConfigModal.questionCount).toFixed(1)} min/q
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {TIME_PRESETS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMockConfigModal({ ...mockConfigModal, minutes: m })}
                      className={`flex-1 rounded-xl border py-2 text-xs font-semibold ${
                        mockConfigModal.minutes === m
                          ? 'border-[#E09145] bg-[#FDEBD5] text-[#9A581B] dark:bg-[#36281F] dark:text-[#EBB275]'
                          : 'border-[#EAE5DA] text-[#4F5A56] dark:border-[#363344] dark:text-[#C4C0CE]'
                      }`}
                    >
                      {m} min
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <span className="block text-xs font-semibold uppercase tracking-wider text-[#6B716E] dark:text-[#9A96A8]">
                Tone
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'basic', label: 'Gentle' },
                    { id: 'intermediate', label: 'Balanced' },
                    { id: 'advanced', label: 'Stretch' },
                  ] as const
                ).map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => setMockConfigModal({ ...mockConfigModal, difficulty: lvl.id })}
                    className={`rounded-xl border py-2 text-xs font-semibold ${
                      mockConfigModal.difficulty === lvl.id
                        ? 'border-[#257A64] bg-[#DDF0E9] text-[#195847] dark:border-[#6AD4B2] dark:bg-[#1E342E] dark:text-[#6AD4B2]'
                        : 'border-[#EAE5DA] text-[#6B716E] dark:border-[#363344] dark:text-[#9A96A8]'
                    }`}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#EFECE5] pt-4 dark:border-[#363344]">
              <button
                type="button"
                onClick={() => setMockConfigModal(null)}
                className="rounded-xl border border-[#EAE5DA] px-4 py-2 text-xs font-medium text-[#4F5A56] dark:border-[#363344] dark:text-[#C4C0CE]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#257A64] px-5 py-2 text-xs font-semibold text-white hover:bg-[#195847] dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Start mock exam</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
