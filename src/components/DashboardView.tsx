import React, { useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardPaste,
  Clock,
  Flame,
  Layers,
  Lightbulb,
  Moon,
  Play,
  Sparkles,
  Star,
  Target,
  Type,
  Upload,
} from 'lucide-react';
import type {
  AdaptiveRecommendation,
  Course,
  ExamPlan,
  Flashcard,
  KnowledgeComponent,
  LessonContent,
  NavSection,
  ThemeMode,
  UserProfile,
} from '../types/mindpath';
import { MathText } from './MathText';

interface DashboardViewProps {
  profile: UserProfile;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
  courses: Course[];
  kcsByCourse: Record<string, KnowledgeComponent[]>;
  lessonsByCourse: Record<string, Record<string, LessonContent>>;
  flashcards: Flashcard[];
  examPlans: ExamPlan[];
  recommendations: AdaptiveRecommendation[];
  onOpenCourse: (courseId: string) => void;
  onStartPractice: (courseId: string, kcId?: string) => void;
  onNavigate: (nav: NavSection) => void;
  onOpenCreateCourse: () => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function formatTodayDate(): string {
  return new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function daysUntil(dateStr: string): number {
  const target = new Date(`${dateStr}T00:00:00`);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((target.getTime() - now.getTime()) / 86400000));
}

function formatExamDateShort(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

function courseStatusBadge(mastery: number, hasUpcomingExam: boolean): {
  label: string;
  className: string;
} {
  if (hasUpcomingExam) {
    return {
      label: 'EXAM SOON',
      className: 'bg-[#DDF0E9] text-[#1F6B56] dark:bg-[#1F3A33] dark:text-[#7CE0BF]',
    };
  }
  if (mastery >= 80) {
    return {
      label: 'MASTERED',
      className: 'bg-[#DDF0E9] text-[#1F6B56] dark:bg-[#1F3A33] dark:text-[#7CE0BF]',
    };
  }
  if (mastery >= 55) {
    return {
      label: 'CONFIDENT',
      className: 'bg-[#EBF0FD] text-[#355BC0] dark:bg-[#222C42] dark:text-[#86ADF8]',
    };
  }
  if (mastery >= 25) {
    return {
      label: 'LEARNING',
      className: 'bg-[#FDEBD5] text-[#9A581B] dark:bg-[#35281E] dark:text-[#F2A65A]',
    };
  }
  return {
    label: 'EVERYDAY',
    className: 'bg-[#F2EFFE] text-[#5B4BB7] dark:bg-[#2E2A44] dark:text-[#B8AEF0]',
  };
}

const COURSE_TILE_TONES = [
  'bg-[#DDF0E9] text-[#2F8F74] dark:bg-[#1F3A33] dark:text-[#7CE0BF]',
  'bg-[#EBF0FD] text-[#4E7EE6] dark:bg-[#222C42] dark:text-[#86ADF8]',
  'bg-[#FDEBD5] text-[#E09145] dark:bg-[#35281E] dark:text-[#F2A65A]',
  'bg-[#F2EFFE] text-[#7C6BD6] dark:bg-[#2E2A44] dark:text-[#B8AEF0]',
];

const COURSE_BAR_TONES = [
  'bg-[#2F8F74] dark:bg-[#6AD4B2]',
  'bg-[#5D8CF0] dark:bg-[#86ADF8]',
  'bg-[#E5984B] dark:bg-[#F2A65A]',
  'bg-[#8A7AE0] dark:bg-[#A89CF2]',
];

function extractFormulaFromText(text?: string): string | null {
  if (!text) return null;
  const displayMatch = text.match(/\$\$([^$]+)\$\$/);
  if (displayMatch) return `$$${displayMatch[1].trim()}$$`;
  const inlineMatch = text.match(/\$([^$]+)\$/);
  if (inlineMatch && inlineMatch[1].length >= 4 && inlineMatch[1].length <= 42) {
    return `$$${inlineMatch[1].trim()}$$`;
  }
  return null;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  profile,
  theme = 'light',
  courses,
  kcsByCourse,
  lessonsByCourse,
  flashcards,
  examPlans,
  recommendations,
  onOpenCourse,
  onStartPractice,
  onNavigate,
  onOpenCreateCourse,
}) => {
  const todayKey = new Date().toISOString().slice(0, 10);
  const [checkedTasks, setCheckedTasks] = useState<string[]>(() => {
    try {
      const saved = window.localStorage.getItem(`mindpath_today_done_${profile.uid}_${todayKey}`);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [dismissedRec, setDismissedRec] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [topicDraft, setTopicDraft] = useState('');

  const toggleTask = (id: string) => {
    setCheckedTasks((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      try {
        window.localStorage.setItem(
          `mindpath_today_done_${profile.uid}_${todayKey}`,
          JSON.stringify(next),
        );
      } catch {
        // ignore storage quota
      }
      return next;
    });
  };

  const firstName = (profile.displayName || 'there').trim().split(/\s+/)[0];
  const nowMs = Date.now();
  const dueFlashcards = flashcards.filter(
    (c) => !c.nextReviewAt || new Date(c.nextReviewAt).getTime() <= nowMs,
  );
  const topRec = !dismissedRec ? recommendations[0] : recommendations[1] || recommendations[0];
  const primaryCourse = courses[0];

  const upcomingExam = useMemo(() => {
    return examPlans.slice().sort((a, b) => a.examDate.localeCompare(b.examDate))[0];
  }, [examPlans]);

  const upcomingExamCourseKcs = upcomingExam ? kcsByCourse[upcomingExam.courseId] || [] : [];
  const upcomingExamReadiness =
    upcomingExamCourseKcs.length > 0
      ? Math.round(
          upcomingExamCourseKcs.reduce((sum, k) => sum + k.masteryScore, 0) /
            upcomingExamCourseKcs.length,
        )
      : 0;

  let nextLessonTitle = 'Start your first lesson';
  let nextLessonMinutes = 6;
  let nextFormula: string | null = null;
  if (primaryCourse) {
    const lessonMap = lessonsByCourse[primaryCourse.id] || {};
    for (const mod of primaryCourse.modules) {
      const pending = mod.lessons.find((l) => !lessonMap[l.id]?.completed);
      if (pending) {
        nextLessonTitle = pending.title;
        nextLessonMinutes = pending.estimatedMinutes || 6;
        const lessonObj = lessonMap[pending.id];
        nextFormula =
          extractFormulaFromText(lessonObj?.coreExplanation) ||
          extractFormulaFromText(lessonObj?.workedExample) ||
          null;
        break;
      }
    }
    if (!nextFormula) {
      const anyLesson = Object.values(lessonMap)[0];
      nextFormula =
        extractFormulaFromText(anyLesson?.coreExplanation) ||
        extractFormulaFromText(anyLesson?.workedExample) ||
        null;
    }
  }

  const weekDays = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const jsDay = new Date().getDay();
  const todayMonIdx = jsDay === 0 ? 6 : jsDay - 1;

  const todayItems = [
    {
      id: 'warm_flashcards',
      title:
        dueFlashcards.length > 0
          ? `Review ${dueFlashcards.length} flashcard${dueFlashcards.length === 1 ? '' : 's'}`
          : 'Quick flashcard refresh',
      subtitle: dueFlashcards.length > 0 ? 'Active recall' : 'All caught up today',
      minutes: Math.max(4, Math.min(12, Math.ceil(dueFlashcards.length * 0.4) || 4)),
      onClick: () => onNavigate('flashcards'),
      iconTone: 'text-[#E09145]',
      icon: Layers,
    },
    ...(primaryCourse
      ? [
          {
            id: 'next_lesson',
            title: `Lesson: ${nextLessonTitle}`,
            subtitle: primaryCourse.title,
            minutes: nextLessonMinutes,
            onClick: () => onOpenCourse(primaryCourse.id),
            iconTone: 'text-[#4E7EE6]',
            icon: BookOpen,
          },
        ]
      : []),
    {
      id: 'practice_set',
      title: topRec ? `Practice: ${topRec.kcName}` : 'Short adaptive practice set',
      subtitle: primaryCourse ? primaryCourse.title : 'Mixed topics',
      minutes: 10,
      onClick: () =>
        topRec ? onStartPractice(topRec.courseId, topRec.kcId) : onNavigate('practice'),
      iconTone: 'text-[#7C6BD6]',
      icon: Target,
    },
    {
      id: 'exam_check',
      title: upcomingExam ? `Check plan: ${upcomingExam.title}` : 'Plan an upcoming exam',
      subtitle: upcomingExam
        ? `${daysUntil(upcomingExam.examDate)} days left`
        : 'Steady daily pacing',
      minutes: 5,
      onClick: () => onNavigate('planner'),
      iconTone: 'text-[#2F8F74]',
      icon: CalendarDays,
    },
  ];

  const doneCount = todayItems.filter((item) => checkedTasks.includes(item.id)).length;
  const totalMinutes = todayItems.reduce((sum, item) => sum + item.minutes, 0);

  // Empty Home matching Desktop___Home___Empty
  if (courses.length === 0) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-[32px] font-semibold tracking-tight sm:text-[38px]">
              Welcome to MindPath, {firstName}.
            </h1>
            <p className="mt-1 text-[14.5px] text-[#5F6761] dark:text-[#B6B2C3]">
              Your space is ready. Let’s make your first course — it takes about a minute, and
              there’s no wrong way to start.
            </p>
          </div>
          <span className="pill-meta border border-[#EAE5DA] bg-white px-3.5 py-2 text-[11px] text-[#5F6761] shadow-2xs dark:border-[#363344] dark:bg-[#272531] dark:text-[#C8C4D4]">
            <Star className="h-3.5 w-3.5 text-[#858D86]" />
            <span>
              Level {profile.level} · {profile.xp.toLocaleString()} XP
            </span>
          </span>
        </div>

        {/* START HERE Hero White Card */}
        <section className="card-figma p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-lg">
              <span className="pill-meta bg-[#DDF0E9] px-3 py-1 text-[#1F6B56] dark:bg-[#1F3A33] dark:text-[#7CE0BF]">
                <Sparkles className="h-3 w-3" />
                <span>Start here</span>
              </span>
              <h2 className="mt-3 font-display text-[28px] font-semibold sm:text-[34px]">
                Create your first course
              </h2>
              <p className="mt-2 text-[14.5px] leading-relaxed text-[#5F6761] dark:text-[#B6B2C3]">
                Bring anything you’re studying — lecture slides, a messy page of notes, or just a
                topic name. We’ll turn it into bite-sized lessons, practice and flashcards.
              </p>
            </div>

            {/* 4-Icon Sand Stepper Graphic */}
            <div className="hidden items-center gap-3 rounded-2xl bg-[#F5F1E8] px-6 py-5 md:flex dark:bg-[#201F29]">
              {[
                { icon: Upload, active: true },
                { icon: BookOpen, active: false },
                { icon: Target, active: false },
                { icon: Star, active: false },
              ].map((step, idx) => {
                const Icon = step.icon;
                return (
                  <React.Fragment key={idx}>
                    <span
                      className={`flex h-11 w-11 items-center justify-center rounded-full ${
                        step.active
                          ? 'border-2 border-[#2F8F74] bg-[#DDF0E9] text-[#2F8F74] dark:border-[#6AD4B2] dark:bg-[#1F3A33] dark:text-[#6AD4B2]'
                          : 'border border-[#E2DBD0] bg-white text-[#858D86] dark:border-[#363344] dark:bg-[#2C2A39]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    {idx < 3 && (
                      <span className="w-4 border-t-2 border-dotted border-[#CFC8BB] dark:border-[#434054]" />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          <div className="mt-7 grid gap-4 md:grid-cols-3">
            {/* Upload Files */}
            <div className="flex flex-col rounded-[20px] border-2 border-dashed border-[#2F8F74]/60 bg-[#FAFDFB] p-5 dark:border-[#6AD4B2]/50 dark:bg-[#1C2724]">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#DDF0E9] text-[#2F8F74] dark:bg-[#1F3A33] dark:text-[#6AD4B2]">
                <Upload className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-[16px] font-bold">Upload files</h3>
              <p className="mt-1.5 flex-1 text-[13px] leading-relaxed text-[#5F6761] dark:text-[#B6B2C3]">
                Drop PDFs, slides or photos of your notes here.
              </p>
              <button
                type="button"
                onClick={onOpenCreateCourse}
                className="btn-teal mt-5 w-fit px-4 py-2 text-[13px]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Choose files</span>
              </button>
            </div>

            {/* Paste Text */}
            <div className="flex flex-col rounded-[20px] border border-[#EAE5DA] bg-white p-5 dark:border-[#363344] dark:bg-[#302D3C]">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EBF0FD] text-[#4E7EE6] dark:bg-[#222C42] dark:text-[#86ADF8]">
                <ClipboardPaste className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-[16px] font-bold">Paste text</h3>
              <p className="mt-1.5 flex-1 text-[13px] leading-relaxed text-[#5F6761] dark:text-[#B6B2C3]">
                Copy from your notes app, a document or a web page and paste it in.
              </p>
              <button
                type="button"
                onClick={onOpenCreateCourse}
                className="btn-white mt-5 w-fit px-4 py-2 text-[13px]"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                <span>Paste text</span>
              </button>
            </div>

            {/* Type a Topic */}
            <div className="flex flex-col rounded-[20px] border border-[#EAE5DA] bg-white p-5 dark:border-[#363344] dark:bg-[#302D3C]">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDEBD5] text-[#E09145] dark:bg-[#35281E] dark:text-[#F2A65A]">
                <Type className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-[16px] font-bold">Type a topic</h3>
              <p className="mt-1.5 flex-1 text-[13px] leading-relaxed text-[#5F6761] dark:text-[#B6B2C3]">
                Just name it — we’ll build a starter course you can add to later.
              </p>
              <div className="mt-5 flex items-center gap-2 rounded-2xl border border-[#DFD8CB] bg-[#FBF6EE] p-1 pl-3 dark:border-[#434054] dark:bg-[#22212B]">
                <input
                  type="text"
                  value={topicDraft}
                  onChange={(e) => setTopicDraft(e.target.value)}
                  placeholder="e.g. Phasors"
                  className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-[#969C96]"
                />
                <button
                  type="button"
                  onClick={onOpenCreateCourse}
                  className="btn-peach px-3.5 py-1.5 text-[12.5px]"
                >
                  Start
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom 2-Col: Sample Course Split + Getting Started Checklist */}
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="card-figma grid overflow-hidden sm:grid-cols-12 lg:col-span-7">
            <div className="flex flex-col items-center justify-center gap-3 bg-[#ECE7FC] py-7 sm:col-span-4 dark:bg-[#2C2642]">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#7C6BD6] shadow-xs dark:bg-[#3B3455] dark:text-[#C5BAFB]">
                <Moon className="h-5 w-5" />
              </span>
              <span className="h-4 border-l-2 border-dotted border-[#9B8DE3]/60" />
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#E09145] shadow-xs dark:bg-[#3B3455] dark:text-[#F2A65A]">
                <Lightbulb className="h-5 w-5" />
              </span>
              <span className="h-4 border-l-2 border-dotted border-[#9B8DE3]/60" />
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#2F8F74] shadow-xs dark:bg-[#3B3455] dark:text-[#6AD4B2]">
                <Star className="h-5 w-5" />
              </span>
            </div>
            <div className="flex flex-col justify-center p-6 sm:col-span-8">
              <div className="flex flex-wrap items-center gap-2">
                <span className="pill-meta bg-[#F2EFFE] text-[#5B4BB7] dark:bg-[#2E2A44] dark:text-[#B8AEF0]">
                  Sample course
                </span>
                <span className="pill-meta bg-[#DDF0E9] text-[#1F6B56] dark:bg-[#1F3A33] dark:text-[#7CE0BF]">
                  <Check className="h-3 w-3" />
                  <span>Ready to explore</span>
                </span>
              </div>
              <h3 className="mt-3 font-display text-[22px] font-semibold">
                Explore with your first topic
              </h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#5F6761] dark:text-[#B6B2C3]">
                Not ready to upload yet? Create a quick topic course to see how lessons, practice
                and flashcards feel.
              </p>
              <button
                type="button"
                onClick={onOpenCreateCourse}
                className="btn-peach mt-5 w-fit px-5 py-2.5 text-[13.5px]"
              >
                <ChevronRight className="h-4 w-4" />
                <span>Create starter course</span>
              </button>
            </div>
          </div>

          <div className="card-figma p-6 lg:col-span-5">
            <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#858D86] dark:text-[#9F9BB0]">
              Getting started
            </p>
            <h3 className="mt-1 text-[17px] font-bold">Four small steps, +60 XP</h3>
            <ul className="mt-4 space-y-3">
              {[
                { label: 'Finish your setup', xp: '+10 XP', done: true },
                { label: 'Create your first course', xp: '+20 XP', done: false },
                { label: 'Do a 5-minute lesson', xp: '+15 XP', done: false },
                { label: 'Ask the tutor anything', xp: '+15 XP', done: false },
              ].map((s, idx) => (
                <li key={s.label} className="flex items-center justify-between gap-3 text-[13.5px]">
                  <span className="flex items-center gap-3">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                        s.done
                          ? 'bg-[#2F8F74] text-white dark:bg-[#6AD4B2] dark:text-[#132620]'
                          : 'bg-[#F2EEE5] text-[#858D86] dark:bg-[#302D3C] dark:text-[#9F9BB0]'
                      }`}
                    >
                      {s.done ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                    </span>
                    <span className={s.done ? 'font-medium text-[#5F6761] dark:text-[#B6B2C3]' : 'font-semibold'}>
                      {s.label}
                    </span>
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-[#2F8F74] dark:text-[#6AD4B2]">
                    {s.xp}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    );
  }

  // Active Home Dashboard — pixel-matching Desktop___Home, Evening, & Mobile_web___Home
  return (
    <div className="space-y-5">
      {/* Greeting Header + Golden Level/XP Pill + Notification Bell */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-[30px] font-semibold leading-tight tracking-tight text-[#2B2733] sm:text-[36px] dark:text-[#F4F1EB]">
            {getGreeting()}, {firstName}. Nice to see you.
          </h1>
          <p className="mt-1 text-[13.5px] text-[#5F6761] dark:text-[#A9A5B8]">
            {formatTodayDate()} · Today’s plan is light and doable — about {totalMinutes} minutes.
          </p>
        </div>

        {/* Desktop Level Badge + Bell Button */}
        <div className="relative hidden items-center gap-2.5 sm:flex">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-[#EAE5DA] bg-white py-1.5 pl-1.5 pr-4 shadow-[0_1.5px_0_rgba(223,216,203,0.45)] dark:border-[#363344] dark:bg-[#272531] dark:shadow-none">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F5D372] font-mono text-[13px] font-bold text-[#3F2F07]">
              {profile.level}
            </span>
            <span className="text-[13px] font-bold">Level {profile.level}</span>
            <span className="font-mono text-[12px] tabular-nums text-[#7C827D] dark:text-[#A9A5B8]">
              {profile.xp.toLocaleString()} XP
            </span>
          </div>

          <button
            type="button"
            onClick={() => setNotifOpen((o) => !o)}
            aria-label="Study reminders"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[#EAE5DA] bg-white text-[#5F6761] shadow-[0_1.5px_0_rgba(223,216,203,0.45)] transition-colors hover:bg-[#F2EEE5] dark:border-[#363344] dark:bg-[#272531] dark:text-[#D5D1C8] dark:shadow-none"
          >
            <Bell className="h-4 w-4" />
          </button>

          {notifOpen && (
            <div className="card-figma absolute right-0 top-12 z-30 w-72 p-4 shadow-xl">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-bold">Today’s nudges</span>
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  className="text-[11px] font-semibold text-[#2F8F74] dark:text-[#6AD4B2]"
                >
                  Close
                </button>
              </div>
              <div className="mt-3 space-y-2 text-[12.5px]">
                <div className="rounded-xl bg-[#FBF6EE] p-2.5 dark:bg-[#1F1E28]">
                  {dueFlashcards.length > 0
                    ? `${dueFlashcards.length} flashcards are ready for a quick review.`
                    : 'All flashcards are caught up for today.'}
                </div>
                {upcomingExam && (
                  <div className="rounded-xl bg-[#FDEBD5] p-2.5 text-[#5A3918] dark:bg-[#35281E] dark:text-[#F6D6B3]">
                    {upcomingExam.title} is in {daysUntil(upcomingExam.examDate)} days.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Top Grid: Mint Hero Card (8 cols) + Right Exam & Streak Stack (4 cols) */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Hero YOUR NEXT STEP Card */}
        <section className="flex flex-col rounded-[26px] border border-[#CBE4DA] bg-[#DDF0E9] p-6 sm:p-7 lg:col-span-8 dark:border-[#2C4E44] dark:bg-[#1F3631]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#2F8F74] dark:text-[#6AD4B2]">
              {topRec ? 'Your next step' : 'Suggested next step'}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="pill-meta bg-white text-[#2B2733] shadow-2xs dark:bg-[#2A3F3A] dark:text-[#E5F2EE]">
                {topRec?.courseTitle || primaryCourse?.title}
              </span>
              <span className="pill-meta bg-white/80 text-[#4F5650] dark:bg-[#2A3F3A] dark:text-[#B9D8CF]">
                <Clock className="h-3 w-3" />
                <span>{nextLessonMinutes} min</span>
              </span>
            </div>
          </div>

          {/* 2-col Title + Equation Preview Box matching Figma Home */}
          <div className="mt-4 grid items-center gap-5 sm:grid-cols-12">
            <div className={nextFormula ? 'sm:col-span-7' : 'sm:col-span-12'}>
              <h2 className="font-display text-[26px] font-semibold leading-[1.15] text-[#2B2733] sm:text-[31px] dark:text-[#F4F1EB]">
                {topRec ? `A quick refresher on ${topRec.kcName}` : nextLessonTitle}
              </h2>
              <p className="mt-2.5 text-[14px] leading-relaxed text-[#3F5950] dark:text-[#B8D4CC]">
                {topRec
                  ? 'A few short bites and focused practice questions, then you’re done.'
                  : 'Pick up right where you left off — calm, self-paced, and built from your notes.'}
              </p>
            </div>

            {nextFormula && (
              <div className="rounded-2xl border border-[#CBE4DA] bg-white px-4 py-5 text-center shadow-xs sm:col-span-5 dark:border-[#34594E] dark:bg-[#182925]">
                <MathText text={nextFormula} />
              </div>
            )}
          </div>

          {/* Nested "Why this, now" Lightbulb Card */}
          <div className="mt-5 flex items-start gap-3 rounded-2xl border border-[#CBE4DA]/70 bg-white/95 px-4 py-3.5 dark:border-[#363344] dark:bg-[#272531]">
            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[#E09145]" />
            <div className="text-[13px] leading-relaxed">
              <div className="font-bold text-[#2B2733] dark:text-[#F4F1EB]">Why this, now</div>
              <p className="mt-0.5 text-[#5F6761] dark:text-[#B6B2C3]">
                {topRec
                  ? topRec.reason
                  : `Consistent short steps in ${primaryCourse?.title} build lasting recall without cramming.`}
              </p>
            </div>
          </div>

          {/* Hero Bottom Action Row */}
          <div className="mt-5 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() =>
                topRec
                  ? onStartPractice(topRec.courseId, topRec.kcId)
                  : primaryCourse && onOpenCourse(primaryCourse.id)
              }
              className="btn-teal px-5 py-2.5 text-[14px]"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{topRec ? 'Start refresher' : 'Start lesson'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDismissedRec((prev) => !prev)}
              className="text-[13.5px] font-semibold text-[#1F6B56] hover:underline dark:text-[#7CE0BF]"
            >
              {dismissedRec ? 'Show top pick' : 'Maybe later'}
            </button>

            <span className="font-mono text-[12px] text-[#4B6B60] dark:text-[#98C0B4]">
              · Earn +15 XP
            </span>
          </div>
        </section>

        {/* Right Stacked Column: NEXT EXAM + STREAK */}
        <div className="grid grid-cols-2 gap-4 lg:col-span-4 lg:flex lg:flex-col">
          {/* Next Exam Card */}
          <button
            type="button"
            onClick={() => onNavigate('planner')}
            className="card-figma flex flex-col p-5 text-left transition-colors hover:border-[#E8CBA7] dark:hover:border-[#5D4630]"
          >
            <div className="flex w-full items-center justify-between">
              <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#858D86] dark:text-[#9F9BB0]">
                {upcomingExam ? 'Next exam' : 'Exam plan'}
              </span>
              <CalendarDays className="h-4 w-4 text-[#858D86]" />
            </div>

            {upcomingExam ? (
              <>
                <div className="mt-4 flex items-center gap-3.5">
                  <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-[#FDEBD5] text-[#8A511B] dark:bg-[#3A2B1F] dark:text-[#F2A65A]">
                    <span className="font-display text-[24px] font-semibold leading-none tabular-nums">
                      {daysUntil(upcomingExam.examDate)}
                    </span>
                    <span className="mt-0.5 text-[10px] font-semibold">days</span>
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-[14.5px] font-bold">{upcomingExam.title}</div>
                    <div className="mt-0.5 truncate text-[12px] text-[#7C827D] dark:text-[#9F9BB0]">
                      {formatExamDateShort(upcomingExam.examDate)}
                    </div>
                    <div className="mt-0.5 text-[12px] font-semibold text-[#2F8F74] dark:text-[#6AD4B2]">
                      On track — {upcomingExamReadiness}% ready
                    </div>
                  </div>
                </div>
                <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[#EFEAE0] dark:bg-[#363344]">
                  <div
                    className="h-full rounded-full bg-[#2F8F74] transition-all dark:bg-[#6AD4B2]"
                    style={{ width: `${Math.max(6, upcomingExamReadiness)}%` }}
                  />
                </div>
              </>
            ) : (
              <div className="mt-4">
                <div className="text-[14.5px] font-bold">Plan your next exam</div>
                <p className="mt-1 text-[12px] leading-relaxed text-[#7C827D] dark:text-[#9F9BB0]">
                  Pick a date and MindPath spreads gentle daily steps for you.
                </p>
              </div>
            )}
          </button>

          {/* Streak Card with 7 Circular Weekday Dots */}
          <div className="card-figma flex flex-col justify-between p-5">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FDEBD5] text-[#E09145] dark:bg-[#3A2B1F] dark:text-[#F2A65A]">
                <Flame className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="text-[15.5px] font-bold tabular-nums">
                  {profile.streakDays}-day streak
                </div>
                <div className="truncate text-[12px] text-[#7C827D] dark:text-[#9F9BB0]">
                  Steady and kind to yourself.
                </div>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-7 gap-1.5 text-center">
              {weekDays.map((label, idx) => {
                const isToday = idx === todayMonIdx;
                const daysAgo = todayMonIdx - idx;
                const completed =
                  daysAgo >= 0 && daysAgo < profile.streakDays && (daysAgo > 0 || profile.streakDays > 0);
                return (
                  <div key={`${label}-${idx}`} className="flex flex-col items-center gap-1.5">
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                        completed && !isToday
                          ? 'bg-[#E5984B] text-white dark:bg-[#E89C50] dark:text-[#231507]'
                          : isToday
                            ? 'border-2 border-[#E5984B] bg-white text-[#E5984B] dark:border-[#F2A65A] dark:bg-transparent dark:text-[#F2A65A]'
                            : 'bg-[#F0EBE1] dark:bg-[#333142]'
                      }`}
                    >
                      {completed && !isToday && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </span>
                    <span
                      className={`font-mono text-[10.5px] font-semibold ${
                        isToday
                          ? 'text-[#2B2733] dark:text-[#F4F1EB]'
                          : 'text-[#858D86] dark:text-[#8E8AA0]'
                      }`}
                    >
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom 2-Column Row: TODAY Checklist + ACTIVE COURSES */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* TODAY Card */}
        <section className="card-figma p-6 lg:col-span-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#858D86] dark:text-[#9F9BB0]">
                Today
              </p>
              <h2 className="mt-1 font-body text-[17.5px] font-bold tracking-tight text-[#2B2733] dark:text-[#F4F1EB]">
                About {totalMinutes} minutes in total
              </h2>
            </div>
            <span className="pill-meta bg-[#DDF0E9] px-2.5 py-1 text-[#1F6B56] dark:bg-[#1F3A33] dark:text-[#7CE0BF]">
              {doneCount} of {todayItems.length} done
            </span>
          </div>

          <ul className="mt-4 space-y-2.5">
            {todayItems.map((item) => {
              const Icon = item.icon;
              const checked = checkedTasks.includes(item.id);
              return (
                <li
                  key={item.id}
                  className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 transition-colors ${
                    checked
                      ? 'border-[#DCEAE3] bg-[#F4F9F6] dark:border-[#2C4A41] dark:bg-[#1D2D29]'
                      : 'border-[#EAE5DA] bg-white hover:bg-[#FCFBF8] dark:border-[#363344] dark:bg-[#2F2D3B] dark:hover:bg-[#353243]'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <button
                      type="button"
                      onClick={() => toggleTask(item.id)}
                      aria-label={`Mark ${item.title} ${checked ? 'incomplete' : 'complete'}`}
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                        checked
                          ? 'border-[#2F8F74] bg-[#2F8F74] text-white dark:border-[#6AD4B2] dark:bg-[#6AD4B2] dark:text-[#132620]'
                          : 'border-[#CFC8BB] bg-white dark:border-[#4D4960] dark:bg-[#23212D]'
                      }`}
                    >
                      {checked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </button>
                    <Icon className={`h-4 w-4 shrink-0 ${item.iconTone}`} />
                    <button
                      type="button"
                      onClick={item.onClick}
                      className={`min-w-0 flex-1 truncate text-left text-[13.5px] font-semibold hover:text-[#2F8F74] dark:hover:text-[#6AD4B2] ${
                        checked ? 'text-[#6B716C] line-through decoration-[#9BB5AC] dark:text-[#8E9B97]' : ''
                      }`}
                    >
                      {item.title}
                    </button>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F2EEE5] px-2.5 py-1 font-mono text-[10.5px] font-semibold tabular-nums text-[#5F6761] dark:bg-[#252330] dark:text-[#B6B2C3]">
                    <Clock className="h-3 w-3" />
                    {item.minutes} min
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        {/* ACTIVE COURSES Card */}
        <section className="card-figma p-6 lg:col-span-6">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#858D86] dark:text-[#9F9BB0]">
                Active courses
              </p>
              <h2 className="mt-1 font-body text-[17.5px] font-bold tracking-tight text-[#2B2733] dark:text-[#F4F1EB]">
                Gentle progress, week by week
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('courses')}
              className="text-[13px] font-semibold text-[#2F8F74] hover:underline dark:text-[#6AD4B2]"
            >
              See all
            </button>
          </div>

          <ul className="mt-4 divide-y divide-[#F0EBE1] dark:divide-[#363344]">
            {courses.slice(0, 4).map((course, idx) => {
              const kcs = kcsByCourse[course.id] || [];
              const avgMastery =
                kcs.length > 0
                  ? Math.round(kcs.reduce((s, k) => s + k.masteryScore, 0) / kcs.length)
                  : 0;
              const hasExam = examPlans.some(
                (p) => p.courseId === course.id && daysUntil(p.examDate) <= 14,
              );
              const badge = courseStatusBadge(avgMastery, hasExam);
              const firstKc = kcs.slice().sort((a, b) => a.masteryScore - b.masteryScore)[0];
              const toneClass = COURSE_TILE_TONES[idx % COURSE_TILE_TONES.length];
              const barClass = COURSE_BAR_TONES[idx % COURSE_BAR_TONES.length];

              return (
                <li key={course.id}>
                  <button
                    type="button"
                    onClick={() => onOpenCourse(course.id)}
                    className="flex w-full items-center justify-between gap-4 py-3.5 text-left transition-colors hover:opacity-85"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3.5">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${toneClass}`}
                      >
                        <BookOpen className="h-[18px] w-[18px]" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[14px] font-bold">{course.title}</span>
                          <span className={`pill-meta py-0.5 text-[9.5px] ${badge.className}`}>
                            {badge.label}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[12px] text-[#7C827D] dark:text-[#9F9BB0]">
                          {firstKc ? `Next: ${firstKc.name}` : course.subject}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                      <div className="hidden h-2 w-20 overflow-hidden rounded-full bg-[#EFEAE0] sm:block dark:bg-[#363344]">
                        <div
                          className={`h-full rounded-full ${barClass}`}
                          style={{ width: `${Math.max(4, avgMastery)}%` }}
                        />
                      </div>
                      <span className="w-9 text-right font-mono text-[12px] font-semibold tabular-nums text-[#5F6761] dark:text-[#B6B2C3]">
                        {avgMastery}%
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
};
