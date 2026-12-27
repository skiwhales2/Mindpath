import React from 'react';
import { Award, CheckCircle2, Flame, Lock, Trophy } from 'lucide-react';
import { ACHIEVEMENT_CATALOG } from '../lib/mastery';
import type { AchievementRecord, UserProfile } from '../types/mindpath';

interface AchievementsViewProps {
  profile: UserProfile;
  achievements: AchievementRecord[];
}

export const AchievementsView: React.FC<AchievementsViewProps> = ({
  profile,
  achievements,
}) => {
  const earnedKeys = new Set(achievements.map((a) => a.key));
  const currentLevelFloorXp = Math.pow(Math.max(0, profile.level - 1), 2) * 100;
  const nextLevelXp = Math.pow(profile.level, 2) * 100;
  const levelSpan = Math.max(100, nextLevelXp - currentLevelFloorXp);
  const levelProgressPct = Math.min(
    100,
    Math.max(6, Math.round(((profile.xp - currentLevelFloorXp) / levelSpan) * 100)),
  );

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#2F8F74] dark:text-[#6AD4B2]">
          Little wins
        </p>
        <h1 className="mt-1 font-display text-3xl font-medium tracking-tight text-[#2B2733] dark:text-[#F8F5EE]">
          Achievements
        </h1>
        <p className="mt-1 text-sm text-[#6B716E] dark:text-[#A9A5B5]">
          Earned for steady habits and honest effort — never rushed cramming.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-3xl border border-[#B8D7CC] bg-[#DDF0E9] p-6 dark:border-[#2C5A4C] dark:bg-[#1E342E]">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1F6B56] dark:text-[#6AD4B2]">
                Learning level
              </p>
              <h2 className="mt-1 font-display text-4xl font-medium tabular-nums text-[#2B2733] dark:text-[#F8F5EE]">
                Level {profile.level}
              </h2>
            </div>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-[#2F8F74] shadow-xs dark:bg-[#272531] dark:text-[#6AD4B2]">
              <Trophy className="h-6 w-6" />
            </div>
          </div>
          <div className="mt-5 space-y-2">
            <div className="flex justify-between font-mono text-xs tabular-nums text-[#1D4B3D] dark:text-[#C6F0DF]">
              <span>{profile.xp.toLocaleString()} XP earned</span>
              <span>Next level at {nextLevelXp.toLocaleString()} XP</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/75 dark:bg-[#1C1B23]/50">
              <div
                className="h-full rounded-full bg-[#2F8F74] transition-all dark:bg-[#6AD4B2]"
                style={{ width: `${levelProgressPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-[#F1D5B2] bg-[#FDEBD5] p-6 dark:border-[#5D4331] dark:bg-[#2F241E]">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#A65F20] dark:text-[#EBB275]">
                Study rhythm
              </p>
              <h2 className="mt-1 font-display text-4xl font-medium tabular-nums text-[#2B2733] dark:text-[#F8F5EE]">
                {profile.streakDays} {profile.streakDays === 1 ? 'day' : 'days'}
              </h2>
            </div>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-[#E09145] shadow-xs dark:bg-[#272531]">
              <Flame className="h-6 w-6" />
            </div>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-[#7D4616] dark:text-[#E2C8AE]">
            Your streak grows anytime you finish a lesson, review flashcards, or work through a practice question.
          </p>
        </div>
      </div>

      <div className="card-figma p-6 dark:border-[#363344] dark:bg-[#272531]">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
            <Award className="h-5 w-5 text-[#2F8F74] dark:text-[#6AD4B2]" />
            <span>Milestones</span>
          </h3>
          <span className="font-mono text-xs font-semibold tabular-nums text-[#6B716E] dark:text-[#9A96A8]">
            {earnedKeys.size} / {ACHIEVEMENT_CATALOG.length} earned
          </span>
        </div>

        <div className="mt-5 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {ACHIEVEMENT_CATALOG.map((ach) => {
            const unlocked = earnedKeys.has(ach.key);
            return (
              <div
                key={ach.key}
                className={`rounded-2xl border p-4 transition-colors ${
                  unlocked
                    ? 'border-[#B8D7CC] bg-[#DDF0E9]/55 dark:border-[#2C5A4C] dark:bg-[#1E342E]/70'
                    : 'border-[#EFECE5] bg-[#FCFBF8] opacity-75 dark:border-[#363344] dark:bg-[#1E1D25]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-base font-medium text-[#2B2733] dark:text-[#F8F5EE]">
                    {ach.title}
                  </span>
                  {unlocked ? (
                    <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-[#2F8F74] dark:text-[#6AD4B2]" />
                  ) : (
                    <Lock className="h-4 w-4 shrink-0 text-[#8E938F]" />
                  )}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#4F5A56] dark:text-[#C4C0CE]">
                  {ach.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
