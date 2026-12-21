import type {
  AdaptiveRecommendation,
  Course,
  DifficultyLevel,
  Flashcard,
  KnowledgeComponent,
  MasteryStatus,
  PracticeAttempt,
} from '../types/mindpath';

export function computeMasteryScore(parts: {
  accuracy: number;
  consistency: number;
  delayedRecall: number;
  difficultyScore: number;
  explanationScore: number;
}): number {
  const weighted =
    0.35 * parts.accuracy +
    0.2 * parts.consistency +
    0.2 * parts.delayedRecall +
    0.15 * parts.difficultyScore +
    0.1 * parts.explanationScore;
  return Math.max(0, Math.min(100, Math.round(weighted)));
}

export function deriveMasteryStatus(score: number, attemptsCount: number): MasteryStatus {
  if (attemptsCount === 0) return 'unseen';
  if (score >= 88 && attemptsCount >= 3) return 'mastered';
  if (score >= 72) return 'proficient';
  if (score >= 50) return 'familiar';
  return 'learning';
}

export function updateKcAfterAttempt(
  kc: KnowledgeComponent,
  params: {
    isCorrect: boolean;
    score: number;
    difficulty: DifficultyLevel;
    isExplainIt?: boolean;
    explanationScore?: number;
  },
): Pick<
  KnowledgeComponent,
  | 'masteryScore'
  | 'masteryStatus'
  | 'accuracy'
  | 'consistency'
  | 'delayedRecall'
  | 'difficultyScore'
  | 'explanationScore'
  | 'attemptsCount'
  | 'lastPracticedAt'
  | 'nextReviewAt'
> {
  const prevAttempts = kc.attemptsCount || 0;
  const nextAttempts = prevAttempts + 1;
  const scoreVal = Math.max(0, Math.min(100, params.score));

  const nextAccuracy = Math.round(
    (kc.accuracy * prevAttempts + scoreVal) / nextAttempts,
  );

  const consistencyDelta = params.isCorrect ? 16 : -14;
  const nextConsistency = Math.max(
    0,
    Math.min(100, (prevAttempts === 0 ? 50 : kc.consistency) + consistencyDelta),
  );

  const now = new Date();
  const prevDate = kc.lastPracticedAt ? new Date(kc.lastPracticedAt) : null;
  const hoursSinceLast = prevDate
    ? (now.getTime() - prevDate.getTime()) / (1000 * 60 * 60)
    : 0;
  const delayedBonus =
    params.isCorrect && hoursSinceLast >= 12
      ? 22
      : params.isCorrect
        ? 8
        : -12;
  const nextDelayedRecall = Math.max(
    0,
    Math.min(100, (prevAttempts === 0 ? 45 : kc.delayedRecall) + delayedBonus),
  );

  const diffMultiplier =
    params.difficulty === 'advanced' ? 1.15 : params.difficulty === 'intermediate' ? 1.0 : 0.85;
  const rawDiffPerf = Math.min(100, Math.round(scoreVal * diffMultiplier));
  const nextDifficultyScore =
    prevAttempts === 0
      ? rawDiffPerf
      : Math.round(0.65 * kc.difficultyScore + 0.35 * rawDiffPerf);

  const nextExplanationScore =
    params.isExplainIt && typeof params.explanationScore === 'number'
      ? Math.round(
          prevAttempts === 0
            ? params.explanationScore
            : 0.5 * kc.explanationScore + 0.5 * params.explanationScore,
        )
      : kc.explanationScore || (params.isCorrect ? 60 : 35);

  const masteryScore = computeMasteryScore({
    accuracy: nextAccuracy,
    consistency: nextConsistency,
    delayedRecall: nextDelayedRecall,
    difficultyScore: nextDifficultyScore,
    explanationScore: nextExplanationScore,
  });

  const masteryStatus = deriveMasteryStatus(masteryScore, nextAttempts);

  let intervalDays = 1;
  if (!params.isCorrect) {
    intervalDays = 0.25;
  } else if (masteryScore >= 85) {
    intervalDays = 14;
  } else if (masteryScore >= 70) {
    intervalDays = 7;
  } else if (masteryScore >= 50) {
    intervalDays = 3;
  }

  const nextReviewDate = new Date(now.getTime() + intervalDays * 24 * 60 * 60 * 1000);

  return {
    masteryScore,
    masteryStatus,
    accuracy: nextAccuracy,
    consistency: nextConsistency,
    delayedRecall: nextDelayedRecall,
    difficultyScore: nextDifficultyScore,
    explanationScore: nextExplanationScore,
    attemptsCount: nextAttempts,
    lastPracticedAt: now.toISOString(),
    nextReviewAt: nextReviewDate.toISOString(),
  };
}

export function scheduleFlashcardReview(
  card: Flashcard,
  rating: 'again' | 'hard' | 'good' | 'easy',
): Pick<Flashcard, 'easeFactor' | 'intervalDays' | 'repetitions' | 'nextReviewAt' | 'lastRating'> {
  let ease = card.easeFactor || 2.5;
  let interval = card.intervalDays || 0;
  let reps = card.repetitions || 0;

  if (rating === 'again') {
    reps = 0;
    interval = 0.25;
    ease = Math.max(1.3, ease - 0.2);
  } else if (rating === 'hard') {
    reps = Math.max(1, reps);
    interval = interval < 1 ? 1 : Math.max(1, Math.round(interval * 1.2));
    ease = Math.max(1.3, ease - 0.12);
  } else if (rating === 'good') {
    reps += 1;
    if (reps === 1) interval = 1;
    else if (reps === 2) interval = 3;
    else interval = Math.round(interval * ease);
  } else {
    reps += 1;
    if (reps === 1) interval = 4;
    else interval = Math.round(Math.max(4, interval * ease * 1.3));
    ease = Math.min(3.5, ease + 0.15);
  }

  const nextDate = new Date(Date.now() + interval * 24 * 60 * 60 * 1000);
  return {
    easeFactor: Number(ease.toFixed(2)),
    intervalDays: interval,
    repetitions: reps,
    nextReviewAt: nextDate.toISOString(),
    lastRating: rating,
  };
}

export function composeAdaptiveRecommendations(
  courses: Course[],
  kcsByCourse: Record<string, KnowledgeComponent[]>,
): AdaptiveRecommendation[] {
  const recs: AdaptiveRecommendation[] = [];
  const now = Date.now();

  for (const course of courses) {
    const kcs = kcsByCourse[course.id] || [];
    const kcMap = new Map(kcs.map((k) => [k.id, k]));

    for (const kc of kcs) {
      const prereqs = kc.prerequisiteKcIds
        .map((id) => kcMap.get(id))
        .filter((k): k is KnowledgeComponent => Boolean(k));
      const weakPrereq = prereqs.find(
        (p) => p.attemptsCount === 0 || p.masteryScore < 60,
      );

      if (kc.attemptsCount > 0 && kc.masteryScore < 55 && weakPrereq) {
        recs.push({
          kind: 'prerequisite_gap',
          courseId: course.id,
          courseTitle: course.title,
          kcId: weakPrereq.id,
          kcName: weakPrereq.name,
          masteryScore: weakPrereq.masteryScore,
          prerequisiteBlockerName: kc.name,
          actionLabel: `Review prerequisite: ${weakPrereq.name}`,
          reason: `You're revisiting ${weakPrereq.name} (${weakPrereq.masteryScore}% mastery) because it is a foundation required for ${kc.name}.`,
          priorityScore: 95 - weakPrereq.masteryScore,
        });
      } else if (kc.attemptsCount > 0 && kc.masteryScore < 65) {
        recs.push({
          kind: 'remediation',
          courseId: course.id,
          courseTitle: course.title,
          kcId: kc.id,
          kcName: kc.name,
          masteryScore: kc.masteryScore,
          actionLabel: `Strengthen ${kc.name}`,
          reason: `Your recent accuracy (${kc.accuracy}%) on ${kc.name} suggests targeted guided practice and a worked example will help.`,
          priorityScore: 88 - kc.masteryScore,
        });
      } else if (kc.nextReviewAt && new Date(kc.nextReviewAt).getTime() <= now) {
        recs.push({
          kind: 'delayed_recall',
          courseId: course.id,
          courseTitle: course.title,
          kcId: kc.id,
          kcName: kc.name,
          masteryScore: kc.masteryScore,
          actionLabel: `Scheduled review: ${kc.name}`,
          reason: `${kc.name} is due for spaced retrieval practice to lock in long-term retention.`,
          priorityScore: 72,
        });
      } else if (kc.attemptsCount === 0 && !weakPrereq) {
        recs.push({
          kind: 'new_learning',
          courseId: course.id,
          courseTitle: course.title,
          kcId: kc.id,
          kcName: kc.name,
          masteryScore: kc.masteryScore,
          actionLabel: `Learn next: ${kc.name}`,
          reason: `Prerequisites are clear, making ${kc.name} the optimal next concept to tackle in ${course.title}.`,
          priorityScore: 60,
        });
      } else if (kc.attemptsCount > 0 && kc.masteryScore < 90) {
        recs.push({
          kind: 'mixed_practice',
          courseId: course.id,
          courseTitle: course.title,
          kcId: kc.id,
          kcName: kc.name,
          masteryScore: kc.masteryScore,
          actionLabel: `Challenge practice: ${kc.name}`,
          reason: `You are ${kc.masteryStatus} in ${kc.name}; mixed-format application will push this skill to Mastered.`,
          priorityScore: 45,
        });
      }
    }
  }

  return recs.sort((a, b) => b.priorityScore - a.priorityScore);
}

export function deriveLearningInsights(
  kcs: KnowledgeComponent[],
  attempts: PracticeAttempt[],
  dueFlashcardsCount: number,
): string[] {
  const insights: string[] = [];
  if (kcs.length === 0) {
    return ['Create or open a course to start collecting Knowledge Component insights.'];
  }

  const masteredCount = kcs.filter((k) => k.masteryStatus === 'mastered').length;
  const weakKcs = kcs.filter((k) => k.attemptsCount > 0 && k.masteryScore < 60);
  const unseenCount = kcs.filter((k) => k.attemptsCount === 0).length;

  if (weakKcs.length > 0) {
    const names = weakKcs
      .slice(0, 2)
      .map((k) => k.name)
      .join(' and ');
    insights.push(
      `Targeted remediation recommended for ${names}, where recent scores average below 60%.`,
    );
  }

  if (dueFlashcardsCount > 0) {
    insights.push(
      `You have ${dueFlashcardsCount} spaced-repetition flashcard${dueFlashcardsCount === 1 ? '' : 's'} due today to prevent forgetting.`,
    );
  }

  const explainAttempts = attempts.filter((a) => a.exerciseType === 'explain_it');
  const mcAttempts = attempts.filter((a) => a.exerciseType === 'multiple_choice');
  if (explainAttempts.length > 0 && mcAttempts.length > 0) {
    const explainAvg =
      explainAttempts.reduce((s, a) => s + a.score, 0) / explainAttempts.length;
    const mcAvg = mcAttempts.reduce((s, a) => s + a.score, 0) / mcAttempts.length;
    if (mcAvg - explainAvg >= 15) {
      insights.push(
        'You recognize answers well on multiple-choice questions, but written Explain-It prompts show room to sharpen active recall.',
      );
    } else if (explainAvg >= 80) {
      insights.push(
        'Your written explanations demonstrate strong conceptual articulation across practiced topics.',
      );
    }
  }

  if (masteredCount > 0) {
    insights.push(
      `You have reached Mastered status on ${masteredCount} of ${kcs.length} tracked Knowledge Components.`,
    );
  } else if (unseenCount === kcs.length) {
    insights.push(
      'Complete a lesson knowledge check or adaptive practice session to calibrate your initial mastery profile.',
    );
  }

  return insights;
}

export function computeLevelFromXp(xp: number): number {
  return Math.max(1, Math.floor(Math.sqrt(xp / 100)) + 1);
}

export const ACHIEVEMENT_CATALOG = [
  {
    key: 'first_lesson',
    title: 'First Steps',
    description: 'Complete your first structured lesson and knowledge check.',
  },
  {
    key: 'five_lessons',
    title: 'Curious Mind',
    description: 'Complete five lessons across your courses.',
  },
  {
    key: 'flashcard_25',
    title: 'Active Recall Builder',
    description: 'Complete 25 spaced-repetition flashcard reviews.',
  },
  {
    key: 'streak_3',
    title: 'Consistent Learner',
    description: 'Maintain a 3-day meaningful study streak.',
  },
  {
    key: 'kc_master_3',
    title: 'Concept Master',
    description: 'Reach Mastered status on 3 distinct Knowledge Components.',
  },
  {
    key: 'exam_ready',
    title: 'Exam Ready',
    description: 'Complete a timed or untimed mock examination.',
  },
  {
    key: 'deep_thinker',
    title: 'Deep Thinker',
    description: 'Score 70% or higher on 3 constructed Explain-It responses.',
  },
] as const;
