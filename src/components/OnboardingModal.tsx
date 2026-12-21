import React, { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronRight,
  Clock,
  Eye,
  Info,
  Lightbulb,
  Moon,
  Sparkles,
  Star,
  Sun,
  Target,
} from 'lucide-react';
import type {
  EducationLevel,
  LearningPreference,
  ThemeMode,
  UserProfile,
} from '../types/mindpath';
import { MindPathLogo } from './MindPathLogo';

interface OnboardingModalProps {
  profile: UserProfile;
  theme?: ThemeMode;
  onToggleTheme?: (next: ThemeMode) => void;
  onComplete: (updates: {
    educationLevel: EducationLevel;
    learningGoal: string;
    subjects: string[];
    learningPreference: LearningPreference;
    dailyGoalMinutes: number;
    themePreference?: ThemeMode;
    onboardingCompleted: boolean;
  }) => Promise<void>;
  onSkip: () => Promise<void>;
}

const EDUCATION_LEVELS: Array<{ id: EducationLevel; label: string; desc: string }> = [
  { id: 'secondary', label: 'Secondary school', desc: 'GCSE, A-level, high school or equivalent' },
  { id: 'undergraduate', label: 'University', desc: 'Bachelor’s or college coursework' },
  { id: 'postgraduate', label: 'Postgraduate', desc: 'Master’s, doctoral or research study' },
  { id: 'independent', label: 'Independent learner', desc: 'Self-study, exams or skill building' },
];

const GOALS = [
  'Feel calm and ready for my exams',
  'Improve school or university grades',
  'Master technical or STEM subjects',
  'Learn steadily at my own pace',
];

const SUBJECT_PRESETS = [
  'Control Systems',
  'Circuit Analysis',
  'Linear Algebra',
  'Electrical Engineering',
  'Mathematics',
  'Physics',
  'Computer Science',
  'Biology',
  'Chemistry',
  'Economics',
  'Academic Writing',
  'History',
];

const STYLE_OPTIONS: Array<{
  id: LearningPreference;
  title: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'short_lessons', title: 'Short lessons', desc: '5-minute bites you can fit anywhere', icon: Clock },
  { id: 'detailed', title: 'Detailed explanations', desc: 'Step-by-step reasoning, every “why”', icon: BookOpen },
  { id: 'practice_heavy', title: 'Practice-heavy', desc: 'Learn by doing lots of problems', icon: Target },
  { id: 'visual', title: 'Visual', desc: 'Diagrams, graphs and concept maps', icon: Eye },
  { id: 'balanced', title: 'Balanced', desc: 'A bit of everything, mixed well', icon: Sparkles },
];

const TOTAL_STEPS = 4;

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  profile,
  theme = 'light',
  onToggleTheme,
  onComplete,
  onSkip,
}) => {
  const [step, setStep] = useState(2);
  const [educationLevel, setEducationLevel] = useState<EducationLevel>(
    profile.educationLevel || 'undergraduate',
  );
  const [learningGoal, setLearningGoal] = useState(profile.learningGoal || GOALS[0]);
  const [subjects, setSubjects] = useState<string[]>(
    profile.subjects && profile.subjects.length > 0
      ? profile.subjects
      : ['Circuit Analysis', 'Mathematics'],
  );
  const [learningPreference, setLearningPreference] = useState<LearningPreference>(
    profile.learningPreference || 'practice_heavy',
  );
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(profile.dailyGoalMinutes || 20);
  const [chosenTheme, setChosenTheme] = useState<ThemeMode>(theme);
  const [saving, setSaving] = useState(false);

  const toggleSubject = (subj: string) => {
    setSubjects((prev) =>
      prev.includes(subj)
        ? prev.filter((s) => s !== subj)
        : prev.length < 15
          ? [...prev, subj]
          : prev,
    );
  };

  const handleThemePick = (next: ThemeMode) => {
    setChosenTheme(next);
    onToggleTheme?.(next);
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      await onComplete({
        educationLevel,
        learningGoal,
        subjects: subjects.length > 0 ? subjects : ['General Study'],
        learningPreference,
        dailyGoalMinutes,
        themePreference: chosenTheme,
        onboardingCompleted: true,
      });
    } finally {
      setSaving(false);
    }
  };

  const stageLabel = EDUCATION_LEVELS.find((e) => e.id === educationLevel)?.label || 'University';
  const sliderPct = Math.round(((dailyGoalMinutes - 10) / (60 - 10)) * 100);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#FAF8F4] text-[#1F2421] dark:bg-[#1C1B23] dark:text-[#F4F1EB]">
      {/* Top Bar matching Desktop___First-time_setup */}
      <header className="shrink-0 border-b border-[#EAE5DA] bg-[#FAF8F4] px-5 py-4 sm:px-8 dark:border-[#2F2D3C] dark:bg-[#1C1B23]">
        <div className="mx-auto flex max-w-[1140px] items-center justify-between gap-4">
          <MindPathLogo size="md" />

          {/* Numbered Dotted Stepper */}
          <div className="hidden items-center gap-2 sm:flex">
            {[0, 1, 2, 3].map((idx) => {
              const done = idx < step;
              const current = idx === step;
              return (
                <React.Fragment key={idx}>
                  <button
                    type="button"
                    onClick={() => setStep(idx)}
                    aria-label={`Go to step ${idx + 1}`}
                    className={`flex h-7 w-7 items-center justify-center rounded-full font-mono text-[11px] font-bold transition-colors ${
                      done
                        ? 'bg-[#257A64] text-white dark:bg-[#6AD4B2] dark:text-[#132620]'
                        : current
                          ? 'border-2 border-[#257A64] bg-white text-[#257A64] dark:border-[#6AD4B2] dark:bg-[#272531] dark:text-[#6AD4B2]'
                          : 'bg-[#ECE7DC] text-[#858D86] dark:bg-[#302D3C] dark:text-[#8E8AA0]'
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                  </button>
                  {idx < 3 && (
                    <span
                      className={`h-[2px] w-7 border-t-2 border-dotted ${
                        idx < step
                          ? 'border-[#257A64] dark:border-[#6AD4B2]'
                          : 'border-[#D8D1C4] dark:border-[#3D3A4D]'
                      }`}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() => void onSkip()}
            className="text-[13px] font-medium text-[#5F6761] hover:text-[#1F2421] dark:text-[#B6B2C3] dark:hover:text-[#F4F1EB]"
          >
            Skip for now
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-8 sm:py-8">
        <div className="mx-auto grid max-w-[1140px] gap-6 lg:grid-cols-12">
          {/* Left Column: Summary Strip + Active Step Card */}
          <div className="space-y-5 lg:col-span-8">
            {/* Compact Summary Strip */}
            <div className="card-figma-sm divide-y divide-[#EFEAE0] px-5 dark:divide-[#363344]">
              {[
                { label: 'Stage of studies', value: stageLabel, editStep: 0 },
                { label: 'Goal', value: learningGoal, editStep: 1 },
                {
                  label: 'Subjects',
                  value: subjects.length > 0 ? subjects.slice(0, 4).join(' · ') : 'Choose subjects',
                  editStep: 1,
                },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-4 py-3 text-[13px]">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#DDF0E9] text-[#257A64] dark:bg-[#1F3A33] dark:text-[#6AD4B2]">
                      <Check className="h-3 w-3" />
                    </span>
                    <span className="w-28 shrink-0 font-medium text-[#7C827D] dark:text-[#9F9BB0]">
                      {row.label}
                    </span>
                    <span className="truncate font-semibold text-[#1F2421] dark:text-[#F4F1EB]">
                      {row.value}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(row.editStep)}
                    className="shrink-0 text-[12.5px] font-semibold text-[#257A64] hover:underline dark:text-[#6AD4B2]"
                  >
                    Edit
                  </button>
                </div>
              ))}
            </div>

            {/* Active Step Card */}
            <div className="card-figma p-6 sm:p-8">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#858D86] dark:text-[#9F9BB0]">
                Step {step + 1} of {TOTAL_STEPS}
              </p>

              {step === 0 && (
                <>
                  <h1 className="mt-2 font-display text-[28px] font-semibold sm:text-[32px]">
                    Where are you in your studies?
                  </h1>
                  <p className="mt-1.5 text-[14.5px] text-[#5F6761] dark:text-[#B6B2C3]">
                    This helps MindPath tune examples, wording, and problem depth from day one.
                  </p>
                  <div className="mt-6 grid gap-3 sm:grid-cols-2">
                    {EDUCATION_LEVELS.map((opt) => {
                      const active = educationLevel === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setEducationLevel(opt.id)}
                          className={`rounded-2xl border p-4 text-left transition-all ${
                            active
                              ? 'border-[#257A64] bg-[#EDF7F3] shadow-[0_2px_0_#B7DBCC] dark:border-[#6AD4B2] dark:bg-[#1E352F]'
                              : 'border-[#EAE5DA] bg-white hover:bg-[#FAF7F2] dark:border-[#363344] dark:bg-[#302D3C]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[15px] font-bold">{opt.label}</span>
                            {active && (
                              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#257A64] text-white dark:bg-[#6AD4B2] dark:text-[#132620]">
                                <Check className="h-3 w-3" />
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[12.5px] text-[#5F6761] dark:text-[#B6B2C3]">{opt.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {step === 1 && (
                <>
                  <h1 className="mt-2 font-display text-[28px] font-semibold sm:text-[32px]">
                    What matters most right now?
                  </h1>
                  <p className="mt-1.5 text-[14.5px] text-[#5F6761] dark:text-[#B6B2C3]">
                    Pick a main goal and a few subjects you’re studying. You can change these anytime.
                  </p>
                  <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
                    {GOALS.map((g) => {
                      const active = learningGoal === g;
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() => setLearningGoal(g)}
                          className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-left text-[13.5px] font-semibold transition-all ${
                            active
                              ? 'border-[#257A64] bg-[#EDF7F3] text-[#195847] dark:border-[#6AD4B2] dark:bg-[#1E352F] dark:text-[#7CE0BF]'
                              : 'border-[#EAE5DA] bg-white text-[#474E49] dark:border-[#363344] dark:bg-[#302D3C] dark:text-[#D5D1C8]'
                          }`}
                        >
                          <span>{g}</span>
                          {active && <Check className="h-4 w-4 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>

                  <p className="mt-6 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#858D86] dark:text-[#9F9BB0]">
                    Subjects you’re focusing on
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {SUBJECT_PRESETS.map((subj) => {
                      const active = subjects.includes(subj);
                      return (
                        <button
                          key={subj}
                          type="button"
                          onClick={() => toggleSubject(subj)}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12.5px] font-semibold transition-all ${
                            active
                              ? 'border-[#257A64] bg-[#DDF0E9] text-[#195847] dark:border-[#6AD4B2] dark:bg-[#1F3A33] dark:text-[#7CE0BF]'
                              : 'border-[#E2DBD0] bg-white text-[#4F5650] hover:bg-[#F4F0E8] dark:border-[#363344] dark:bg-[#302D3C] dark:text-[#C8C4D4]'
                          }`}
                        >
                          {active && <Check className="h-3.5 w-3.5" />}
                          <span>{subj}</span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {step === 2 && (
                <>
                  <h1 className="mt-2 font-display text-[28px] font-semibold sm:text-[32px]">
                    How do you like to learn?
                  </h1>
                  <p className="mt-1.5 text-[14.5px] text-[#5F6761] dark:text-[#B6B2C3]">
                    There’s no wrong answer — MindPath will shape lessons around this, and you can
                    change it any time.
                  </p>

                  <p className="mt-6 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#858D86] dark:text-[#9F9BB0]">
                    Learning style
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
                    {STYLE_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const active = learningPreference === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setLearningPreference(opt.id)}
                          className={`relative flex flex-col items-start rounded-2xl border p-3.5 text-left transition-all ${
                            active
                              ? 'border-2 border-[#257A64] bg-[#EAF6F1] shadow-[0_2px_0_#B7DBCC] dark:border-[#6AD4B2] dark:bg-[#1E3630]'
                              : 'border-[#EAE5DA] bg-white hover:bg-[#FAF7F2] dark:border-[#363344] dark:bg-[#302D3C]'
                          }`}
                        >
                          {active && (
                            <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#257A64] text-white dark:bg-[#6AD4B2] dark:text-[#132620]">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                          <span
                            className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                              active
                                ? 'bg-white text-[#257A64] dark:bg-[#27463E] dark:text-[#6AD4B2]'
                                : 'bg-[#F2EEE5] text-[#5F6761] dark:bg-[#262432] dark:text-[#B6B2C3]'
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="mt-3 text-[13px] font-bold leading-snug">{opt.title}</span>
                          <span className="mt-1 text-[11.5px] leading-snug text-[#6B716C] dark:text-[#A9A5B8]">
                            {opt.desc}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Bottom 2-col: Daily Minutes Slider + Daytime/Evening Toggle */}
                  <div className="mt-7 grid gap-6 sm:grid-cols-2">
                    <div>
                      <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#858D86] dark:text-[#9F9BB0]">
                        Daily minutes
                      </p>
                      <div className="mt-2 flex items-baseline gap-2">
                        <span className="font-display text-[32px] font-semibold tabular-nums">
                          {dailyGoalMinutes}
                        </span>
                        <span className="text-[14px] text-[#5F6761] dark:text-[#B6B2C3]">
                          minutes a day
                        </span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={60}
                        step={5}
                        value={dailyGoalMinutes}
                        onChange={(e) => setDailyGoalMinutes(Number(e.target.value))}
                        style={{
                          background: `linear-gradient(to right, ${chosenTheme === 'dark' ? '#6AD4B2' : '#257A64'} ${sliderPct}%, ${chosenTheme === 'dark' ? '#363344' : '#EAE5DA'} ${sliderPct}%)`,
                        }}
                        className="mindpath-slider mt-3 w-full"
                      />
                      <div className="mt-3.5 flex flex-wrap gap-2">
                        {[10, 20, 30, 45].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setDailyGoalMinutes(m)}
                            className={`rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-all ${
                              dailyGoalMinutes === m
                                ? 'bg-[#257A64] text-white shadow-[0_2px_0_#195847] dark:bg-[#6AD4B2] dark:text-[#132620]'
                                : 'border border-[#EAE5DA] bg-white text-[#5F6761] hover:bg-[#F2EEE5] dark:border-[#363344] dark:bg-[#302D3C] dark:text-[#C8C4D4]'
                            }`}
                          >
                            {m} min
                          </button>
                        ))}
                      </div>
                      <p className="mt-2.5 text-[12px] text-[#7C827D] dark:text-[#9F9BB0]">
                        Enough for one lesson and a quick review.
                      </p>
                    </div>

                    <div>
                      <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#858D86] dark:text-[#9F9BB0]">
                        When do you usually study?
                      </p>
                      <div className="mt-3 grid grid-cols-2 rounded-2xl bg-[#F2EEE5] p-1.5 dark:bg-[#1E1D27]">
                        <button
                          type="button"
                          onClick={() => handleThemePick('light')}
                          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-[13px] font-semibold transition-all ${
                            chosenTheme === 'light'
                              ? 'bg-white text-[#1F2421] shadow-sm dark:bg-[#323041] dark:text-[#F4F1EB]'
                              : 'text-[#6B716C] dark:text-[#9F9BB0]'
                          }`}
                        >
                          <Sun className="h-4 w-4 text-[#E09145]" />
                          <span>Daytime</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleThemePick('dark')}
                          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-[13px] font-semibold transition-all ${
                            chosenTheme === 'dark'
                              ? 'bg-white text-[#1F2421] shadow-sm dark:bg-[#323041] dark:text-[#F4F1EB]'
                              : 'text-[#6B716C] dark:text-[#9F9BB0]'
                          }`}
                        >
                          <Moon className="h-4 w-4 text-[#7C6BD6]" />
                          <span>Evening</span>
                        </button>
                      </div>
                      <p className="mt-3 text-[12.5px] leading-relaxed text-[#7C827D] dark:text-[#9F9BB0]">
                        {chosenTheme === 'dark'
                          ? 'We’ll keep things soft and easy on your eyes for evening sessions.'
                          : 'Warm, calm paper tones for bright daytime focus.'}
                      </p>
                    </div>
                  </div>
                </>
              )}

              {step === 3 && (
                <>
                  <h1 className="mt-2 font-display text-[28px] font-semibold sm:text-[32px]">
                    You’re all set, {profile.displayName?.split(' ')[0] || 'there'}!
                  </h1>
                  <p className="mt-2 text-[14.5px] leading-relaxed text-[#5F6761] dark:text-[#B6B2C3]">
                    Your personal study space is ready. Upload your first PDF, paste notes, or
                    explore a sample course to see how lessons, practice, and flashcards feel.
                  </p>
                  <div className="mt-6 grid gap-3 sm:grid-cols-3">
                    {[
                      { label: 'Pace', value: `${dailyGoalMinutes} min / day` },
                      { label: 'Style', value: STYLE_OPTIONS.find((s) => s.id === learningPreference)?.title || 'Balanced' },
                      { label: 'Theme', value: chosenTheme === 'dark' ? 'Evening' : 'Daytime' },
                    ].map((stat) => (
                      <div key={stat.label} className="rounded-2xl border border-[#EAE5DA] bg-[#FAF8F4] p-4 dark:border-[#363344] dark:bg-[#1F1E28]">
                        <div className="font-mono text-[10.5px] font-semibold uppercase tracking-wide text-[#858D86]">
                          {stat.label}
                        </div>
                        <div className="mt-1 text-[15px] font-bold">{stat.value}</div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Right Column: Lavender Sample Course Card + Why We Ask */}
          <div className="space-y-4 lg:col-span-4">
            <div className="card-figma overflow-hidden">
              <div className="flex items-center justify-center gap-3 bg-[#ECE7FC] px-6 py-8 dark:bg-[#2C2642]">
                {[Moon, Clock, Lightbulb, Star].map((Icon, idx) => (
                  <React.Fragment key={idx}>
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#7C6BD6] shadow-xs dark:bg-[#3A3354] dark:text-[#C5BAFB]">
                      <Icon className="h-4 w-4" />
                    </span>
                    {idx < 3 && (
                      <span className="w-3 border-t-2 border-dotted border-[#9B8DE3]/60" />
                    )}
                  </React.Fragment>
                ))}
              </div>
              <div className="p-6">
                <span className="pill-meta bg-[#DDF0E9] text-[#195847] dark:bg-[#1F3A33] dark:text-[#7CE0BF]">
                  <Check className="h-3 w-3" />
                  <span>Ready for you</span>
                </span>
                <h3 className="mt-3 font-display text-[20px] font-semibold">
                  Your sample course is ready
                </h3>
                <p className="mt-1 text-[13.5px] font-semibold text-[#5E4FB3] dark:text-[#B8AEF0]">
                  The Science of Sleep
                </p>
                <p className="mt-2 text-[13px] leading-relaxed text-[#5F6761] dark:text-[#B6B2C3]">
                  Take MindPath for a gentle test drive: why we dream, how sleep locks in memories,
                  and what 90-minute cycles really mean.
                </p>
                <div className="mt-4 flex items-center gap-4 text-[12px] text-[#7C827D] dark:text-[#9F9BB0]">
                  <span>6 lessons</span>
                  <span>24 cards</span>
                  <span>~40 min</span>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleFinish()}
                  className="btn-peach mt-5 w-full py-2.5 text-[13.5px]"
                >
                  <ChevronRight className="h-4 w-4" />
                  <span>Explore sample course</span>
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-[#DCE5FA] bg-[#EBF0FD] p-4 dark:border-[#2E3C5C] dark:bg-[#20293E]">
              <div className="flex items-start gap-2.5">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#4E7EE6] dark:text-[#86ADF8]" />
                <div>
                  <div className="text-[13px] font-bold text-[#253B6E] dark:text-[#C5D8FF]">
                    Why we ask
                  </div>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-[#465C8E] dark:text-[#A3BCEF]">
                    Your answers decide how long lessons are and when practice shows up. Nothing
                    here is graded.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Pinned Bottom Action Bar */}
      <footer className="shrink-0 border-t border-[#EAE5DA] bg-[#FAF8F4] px-5 py-4 sm:px-8 dark:border-[#2F2D3C] dark:bg-[#1C1B23]">
        <div className="mx-auto flex max-w-[1140px] items-center justify-between gap-4">
          <button
            type="button"
            disabled={step === 0 || saving}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="btn-white px-5 py-2.5 text-[13.5px]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>

          <span className="hidden text-[12.5px] text-[#858D86] sm:inline dark:text-[#9F9BB0]">
            {step < 3 ? 'About 1 minute left' : 'Ready when you are'}
          </span>

          {step < TOTAL_STEPS - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1))}
              className="btn-teal px-6 py-2.5 text-[13.5px]"
            >
              <span>Continue</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleFinish()}
              className="btn-teal px-6 py-2.5 text-[13.5px]"
            >
              <span>{saving ? 'Saving...' : 'Enter MindPath'}</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </footer>
    </div>
  );
};
