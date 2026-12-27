import React, { useMemo, useState } from 'react';
import { CheckCircle2, Flame, Lightbulb, Sparkles, Target, TrendingUp } from 'lucide-react';
import { deriveLearningInsights } from '../lib/mastery';
import type {
  Course,
  Flashcard,
  KnowledgeComponent,
  PracticeAttempt,
} from '../types/mindpath';

interface ProgressViewProps {
  courses: Course[];
  kcsByCourse: Record<string, KnowledgeComponent[]>;
  attempts: PracticeAttempt[];
  flashcards: Flashcard[];
  onStartPractice: (courseId: string, kcId?: string) => void;
}

function toDateMs(value: unknown): number | null {
  if (!value) return null;
  if (typeof value === 'string' || typeof value === 'number') {
    const ms = new Date(value).getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  if (typeof value === 'object') {
    const obj = value as { toDate?: () => Date; seconds?: number };
    if (typeof obj.toDate === 'function') {
      const ms = obj.toDate().getTime();
      return Number.isNaN(ms) ? null : ms;
    }
    if (typeof obj.seconds === 'number') {
      return obj.seconds * 1000;
    }
  }
  return null;
}

export const ProgressView: React.FC<ProgressViewProps> = ({
  courses,
  kcsByCourse,
  attempts,
  flashcards,
  onStartPractice,
}) => {
  const [selectedCourseId, setSelectedCourseId] = useState<string>('all');
  const [timeframe, setTimeframe] = useState<'week' | 'month' | 'term'>('week');

  const allKcs = useMemo(() => {
    if (selectedCourseId === 'all') return Object.values(kcsByCourse).flat();
    return kcsByCourse[selectedCourseId] || [];
  }, [kcsByCourse, selectedCourseId]);

  const filteredAttempts = useMemo(() => {
    const now = Date.now();
    const cutoffMs =
      timeframe === 'week'
        ? now - 7 * 86400000
        : timeframe === 'month'
          ? now - 30 * 86400000
          : 0;
    return attempts.filter((a) => {
      if (selectedCourseId !== 'all' && a.courseId !== selectedCourseId) return false;
      const ms = toDateMs(a.createdAt);
      if (cutoffMs > 0 && ms !== null && ms < cutoffMs) return false;
      return true;
    });
  }, [attempts, selectedCourseId, timeframe]);

  const nowMs = Date.now();
  const dueFlashcardsCount = flashcards.filter(
    (c) => !c.nextReviewAt || new Date(c.nextReviewAt).getTime() <= nowMs,
  ).length;

  const insights = useMemo(
    () => deriveLearningInsights(allKcs, filteredAttempts, dueFlashcardsCount),
    [allKcs, filteredAttempts, dueFlashcardsCount],
  );

  // Concept maturity buckets
  const maturityCounts = useMemo(() => {
    const counts = { mastered: 0, confident: 0, learning: 0, new: 0 };
    for (const k of allKcs) {
      if (k.attemptsCount === 0 && k.masteryScore === 0) counts.new += 1;
      else if (k.masteryScore >= 85) counts.mastered += 1;
      else if (k.masteryScore >= 60) counts.confident += 1;
      else counts.learning += 1;
    }
    return counts;
  }, [allKcs]);

  const avgAccuracy = useMemo(() => {
    if (filteredAttempts.length === 0) return 0;
    const ok = filteredAttempts.filter((a) => a.isCorrect).length;
    return Math.round((ok / filteredAttempts.length) * 100);
  }, [filteredAttempts]);

  const totalXpEarned = useMemo(
    () => filteredAttempts.reduce((sum, a) => sum + (a.xpAwarded || 0), 0),
    [filteredAttempts],
  );

  // Weekly rhythm bar chart (Mon–Sun)
  const weeklyRhythm = useMemo(() => {
    const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const counts = [0, 0, 0, 0, 0, 0, 0];
    for (const a of attempts) {
      const ms = toDateMs(a.createdAt);
      if (ms === null) continue;
      const d = new Date(ms);
      const dayIdx = (d.getDay() + 6) % 7;
      counts[dayIdx] += 1;
    }
    return labels.map((label, idx) => ({ label, count: counts[idx] }));
  }, [attempts]);

  const maxRhythm = Math.max(1, ...weeklyRhythm.map((w) => w.count));

  // Accuracy trend SVG polyline from most recent 10 attempts (chronological)
  const accuracyPoints = useMemo(() => {
    const recent = [...filteredAttempts].slice(0, 12).reverse();
    if (recent.length < 2) return null;
    const width = 320;
    const height = 84;
    const pts = recent.map((att, idx) => {
      const x = (idx / (recent.length - 1)) * width;
      const y = height - (Math.min(100, Math.max(0, att.score)) / 100) * (height - 12) - 6;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return { pts: pts.join(' '), width, height };
  }, [filteredAttempts]);

  const kcNameMap = useMemo(() => {
    const map = new Map<string, string>();
    Object.values(kcsByCourse)
      .flat()
      .forEach((k) => map.set(k.id, k.name));
    return map;
  }, [kcsByCourse]);

  const totalKcsSafe = Math.max(1, allKcs.length);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2F8F74] dark:text-[#6AD4B2]">
            Quiet momentum
          </p>
          <h1 className="mt-1 font-display text-3xl font-medium tracking-tight text-[#2B2733] dark:text-[#F8F5EE]">
            My progress
          </h1>
          <p className="mt-1 text-sm text-[#6B716E] dark:text-[#A9A5B5]">
            Watch your ideas settle from new to mastered — at your own pace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl bg-[#F3EFE6] p-1 dark:bg-[#1E1D25]">
            {(['week', 'month', 'term'] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                  timeframe === tf
                    ? 'bg-white text-[#2B2733] shadow-xs dark:bg-[#2C2A38] dark:text-[#F8F5EE]'
                    : 'text-[#6B716E] dark:text-[#9A96A8]'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <select
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(e.target.value)}
            className="rounded-xl border border-[#EAE5DA] bg-white px-3 py-2 text-xs text-[#2B2733] focus:border-[#2F8F74] focus:outline-none dark:border-[#363344] dark:bg-[#272531] dark:text-[#F8F5EE]"
          >
            <option value="all">All courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Highlight Banner */}
      <div className="flex items-start gap-3 rounded-2xl border border-[#B8D7CC] bg-[#DDF0E9] p-5 dark:border-[#2C5A4C] dark:bg-[#1E342E]">
        <Lightbulb className="mt-0.5 h-5 w-5 shrink-0 text-[#2F8F74] dark:text-[#6AD4B2]" />
        <div className="space-y-1 text-sm text-[#1D4B3D] dark:text-[#C6F0DF]">
          {insights.slice(0, 2).map((line, i) => (
            <p key={i} className={i === 0 ? 'font-semibold' : 'text-xs opacity-90'}>
              {line}
            </p>
          ))}
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#EAE5DA] bg-white p-5 dark:border-[#363344] dark:bg-[#272531]">
          <div className="flex items-center justify-between text-xs text-[#6B716E] dark:text-[#9A96A8]">
            <span>Mastered ideas</span>
            <CheckCircle2 className="h-4 w-4 text-[#2F8F74] dark:text-[#6AD4B2]" />
          </div>
          <div className="mt-2 font-display text-3xl font-medium tabular-nums text-[#2B2733] dark:text-[#F8F5EE]">
            {maturityCounts.mastered}
            <span className="ml-1 text-base text-[#8E938F]">/ {allKcs.length}</span>
          </div>
        </div>
        <div className="rounded-2xl border border-[#EAE5DA] bg-white p-5 dark:border-[#363344] dark:bg-[#272531]">
          <div className="flex items-center justify-between text-xs text-[#6B716E] dark:text-[#9A96A8]">
            <span>Average accuracy</span>
            <TrendingUp className="h-4 w-4 text-[#4E7EE6]" />
          </div>
          <div className="mt-2 font-display text-3xl font-medium tabular-nums text-[#2B2733] dark:text-[#F8F5EE]">
            {avgAccuracy}%
          </div>
        </div>
        <div className="rounded-2xl border border-[#EAE5DA] bg-white p-5 dark:border-[#363344] dark:bg-[#272531]">
          <div className="flex items-center justify-between text-xs text-[#6B716E] dark:text-[#9A96A8]">
            <span>Questions tried</span>
            <Flame className="h-4 w-4 text-[#E09145]" />
          </div>
          <div className="mt-2 font-display text-3xl font-medium tabular-nums text-[#2B2733] dark:text-[#F8F5EE]">
            {filteredAttempts.length}
          </div>
        </div>
        <div className="rounded-2xl border border-[#EAE5DA] bg-white p-5 dark:border-[#363344] dark:bg-[#272531]">
          <div className="flex items-center justify-between text-xs text-[#6B716E] dark:text-[#9A96A8]">
            <span>XP this {timeframe}</span>
            <Sparkles className="h-4 w-4 text-[#7C6BD6]" />
          </div>
          <div className="mt-2 font-display text-3xl font-medium tabular-nums text-[#2B2733] dark:text-[#F8F5EE]">
            +{totalXpEarned}
          </div>
        </div>
      </div>

      {/* Concept Maturity Stacked Bar */}
      <div className="card-figma p-6 dark:border-[#363344] dark:bg-[#272531]">
        <h2 className="font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
          Concept maturity
        </h2>
        <div className="mt-4 flex h-4 w-full overflow-hidden rounded-full bg-[#EFECE5] dark:bg-[#2C2A38]">
          {maturityCounts.mastered > 0 && (
            <div
              className="h-full bg-[#2F8F74] dark:bg-[#6AD4B2]"
              style={{ width: `${(maturityCounts.mastered / totalKcsSafe) * 100}%` }}
            />
          )}
          {maturityCounts.confident > 0 && (
            <div
              className="h-full bg-[#4E7EE6]"
              style={{ width: `${(maturityCounts.confident / totalKcsSafe) * 100}%` }}
            />
          )}
          {maturityCounts.learning > 0 && (
            <div
              className="h-full bg-[#E09145]"
              style={{ width: `${(maturityCounts.learning / totalKcsSafe) * 100}%` }}
            />
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-5 text-xs text-[#4F5A56] dark:text-[#C4C0CE]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#2F8F74] dark:bg-[#6AD4B2]" />
            Mastered ({maturityCounts.mastered})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#4E7EE6]" />
            Confident ({maturityCounts.confident})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#E09145]" />
            Learning ({maturityCounts.learning})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#D9D3C7] dark:bg-[#3A384A]" />
            New ({maturityCounts.new})
          </span>
        </div>
      </div>

      {/* Weekly Rhythm + Accuracy Trend */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card-figma p-6 dark:border-[#363344] dark:bg-[#272531]">
          <h2 className="font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
            Weekly study rhythm
          </h2>
          <div className="mt-6 grid grid-cols-7 gap-2">
            {weeklyRhythm.map((day) => {
              const h = day.count > 0 ? Math.max(18, Math.round((day.count / maxRhythm) * 86)) : 6;
              return (
                <div key={day.label} className="flex flex-col items-center gap-2">
                  <span className="font-mono text-[11px] tabular-nums text-[#6B716E] dark:text-[#9A96A8]">
                    {day.count}
                  </span>
                  <div className="flex h-24 w-full items-end justify-center">
                    <div
                      style={{ height: `${h}px` }}
                      className={`w-full max-w-[34px] rounded-lg ${
                        day.count > 0
                          ? 'bg-[#2F8F74] dark:bg-[#6AD4B2]'
                          : 'bg-[#EFECE5] dark:bg-[#2C2A38]'
                      }`}
                    />
                  </div>
                  <span className="text-[11px] text-[#6B716E] dark:text-[#9A96A8]">{day.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card-figma p-6 dark:border-[#363344] dark:bg-[#272531]">
          <h2 className="font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
            Accuracy trend
          </h2>
          {accuracyPoints ? (
            <div className="mt-6">
              <svg viewBox={`0 0 ${accuracyPoints.width} ${accuracyPoints.height}`} className="w-full">
                <polyline
                  fill="none"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={accuracyPoints.pts}
                  className="stroke-[#2F8F74] dark:stroke-[#6AD4B2]"
                />
              </svg>
              <p className="mt-2 text-xs text-[#6B716E] dark:text-[#9A96A8]">
                Last {Math.min(12, filteredAttempts.length)} practice attempts
              </p>
            </div>
          ) : (
            <p className="mt-6 text-xs text-[#6B716E] dark:text-[#9A96A8]">
              Complete a couple of practice questions to plot your accuracy curve.
            </p>
          )}
        </div>
      </div>

      {/* Recent Attempts Ledger */}
      <div className="card-figma p-6 dark:border-[#363344] dark:bg-[#272531]">
        <h2 className="font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
          Recent attempts
        </h2>
        {filteredAttempts.length === 0 ? (
          <p className="mt-3 text-xs text-[#6B716E] dark:text-[#9A96A8]">
            No practice attempts in this timeframe yet.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#EFECE5] text-[#6B716E] dark:border-[#363344] dark:text-[#9A96A8]">
                <tr>
                  <th className="py-2.5 pr-4 font-semibold">Concept</th>
                  <th className="py-2.5 pr-4 font-semibold">Style</th>
                  <th className="py-2.5 pr-4 font-semibold">Result</th>
                  <th className="py-2.5 pr-4 text-right font-semibold">Score</th>
                  <th className="py-2.5 text-right font-semibold">XP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5] dark:divide-[#363344]">
                {filteredAttempts.slice(0, 15).map((att) => (
                  <tr key={att.id}>
                    <td className="py-3 pr-4 font-medium text-[#2B2733] dark:text-[#F8F5EE]">
                      <button
                        type="button"
                        onClick={() => onStartPractice(att.courseId, att.kcId)}
                        className="inline-flex items-center gap-1 hover:text-[#2F8F74] dark:hover:text-[#6AD4B2]"
                      >
                        <Target className="h-3 w-3 opacity-60" />
                        <span>{kcNameMap.get(att.kcId) || att.kcId}</span>
                      </button>
                    </td>
                    <td className="py-3 pr-4 capitalize text-[#6B716E] dark:text-[#9A96A8]">
                      {att.exerciseType.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                          att.isCorrect
                            ? 'bg-[#DDF0E9] text-[#1F6B56] dark:bg-[#1E342E] dark:text-[#6AD4B2]'
                            : 'bg-[#FDEBD5] text-[#9A581B] dark:bg-[#36281F] dark:text-[#F0BD89]'
                        }`}
                      >
                        {att.isCorrect ? 'Got it' : 'Revisit'}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums text-[#2B2733] dark:text-[#EAE6DD]">
                      {att.score}%
                    </td>
                    <td className="py-3 text-right font-mono font-semibold tabular-nums text-[#2F8F74] dark:text-[#6AD4B2]">
                      +{att.xpAwarded}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
