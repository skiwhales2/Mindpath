import type { Exercise, LessonContent } from '../types/mindpath';

export interface PracticeFeedbackSnapshot {
  isCorrect: boolean;
  score: number;
  message: string;
  missingConcepts?: string[];
  followUpTip?: string;
  correctedLine?: string;
}

export interface PracticeAnswerSnapshot {
  mcChoice?: string;
  blankInput?: string;
  matchingChoices?: Record<string, string>;
  orderedSteps?: string[];
  mistakeLineIdx?: number | null;
  explainInput?: string;
}

export interface TutorOpenContext {
  courseId?: string;
  lessonId?: string;
  kcId?: string;
  initialMode?: 'explain' | 'deep_dive' | 'socratic' | 'worked_example' | 'misconception' | 'exam_prep';
  initialDraft?: string;
  draftNonce?: number;
}

function cleanBlock(value: string | undefined | null): string {
  return (value || '').trim();
}

export function formatPracticeQuestionDraft(
  exercise: Exercise,
  answer: PracticeAnswerSnapshot,
  feedback: PracticeFeedbackSnapshot | null,
): string {
  const sections: string[] = [];

  sections.push(`Question:\n${cleanBlock(exercise.prompt)}`);

  if (exercise.type === 'multiple_choice' && exercise.data.options?.length) {
    const optionsLines = exercise.data.options.map(
      (opt, idx) => `${String.fromCharCode(65 + idx)}. ${cleanBlock(opt)}`,
    );
    sections.push(`Options:\n${optionsLines.join('\n')}`);
    const chosen = cleanBlock(answer.mcChoice);
    if (chosen) {
      const idx = exercise.data.options.indexOf(answer.mcChoice || '');
      const label = idx >= 0 ? `${String.fromCharCode(65 + idx)}. ` : '';
      sections.push(`My answer:\n${label}${chosen}`);
    }
  } else if (exercise.type === 'fill_blank') {
    const typed = cleanBlock(answer.blankInput);
    if (typed) {
      sections.push(`My answer:\n${typed}`);
    }
    if (feedback && !feedback.isCorrect && cleanBlock(exercise.data.blanksAnswer)) {
      sections.push(`Expected answer:\n${cleanBlock(exercise.data.blanksAnswer)}`);
    }
  } else if (exercise.type === 'matching' && exercise.data.pairs?.length) {
    const leftItems = exercise.data.pairs.map((p, idx) => `${idx + 1}. ${cleanBlock(p.left)}`);
    const rightItems = exercise.data.pairs.map((p) => `- ${cleanBlock(p.right)}`);
    sections.push(`Items to match:\n${leftItems.join('\n')}\n\nChoices:\n${rightItems.join('\n')}`);
    const pairedEntries = exercise.data.pairs
      .map((p) => {
        const picked = cleanBlock(answer.matchingChoices?.[p.left]);
        return picked ? `${cleanBlock(p.left)} → ${picked}` : null;
      })
      .filter((line): line is string => Boolean(line));
    if (pairedEntries.length > 0) {
      sections.push(`My answer:\n${pairedEntries.join('\n')}`);
    }
  } else if (exercise.type === 'ordering') {
    const sourceSteps =
      answer.orderedSteps && answer.orderedSteps.length > 0
        ? answer.orderedSteps
        : exercise.data.steps || [];
    if (sourceSteps.length > 0) {
      const numbered = sourceSteps.map((step, idx) => `${idx + 1}. ${cleanBlock(step)}`);
      sections.push(
        answer.orderedSteps && answer.orderedSteps.length > 0
          ? `My answer (step order):\n${numbered.join('\n')}`
          : `Steps:\n${numbered.join('\n')}`,
      );
    }
  } else if (exercise.type === 'find_mistake' && exercise.data.flawedLines?.length) {
    const lines = exercise.data.flawedLines.map(
      (line, idx) => `Step ${idx + 1}: ${cleanBlock(line)}`,
    );
    sections.push(`Worked steps:\n${lines.join('\n')}`);
    if (typeof answer.mistakeLineIdx === 'number' && answer.mistakeLineIdx >= 0) {
      const chosenLine = cleanBlock(exercise.data.flawedLines[answer.mistakeLineIdx]);
      sections.push(
        `My answer:\nStep ${answer.mistakeLineIdx + 1}${chosenLine ? ` — ${chosenLine}` : ''}`,
      );
    }
  } else if (exercise.type === 'explain_it') {
    const typed = cleanBlock(answer.explainInput);
    if (typed) {
      sections.push(`My answer:\n${typed}`);
    }
    if (exercise.data.expectedKeyPoints?.length) {
      const keyPoints = exercise.data.expectedKeyPoints.map((kp) => `- ${cleanBlock(kp)}`);
      sections.push(`Key points checked:\n${keyPoints.join('\n')}`);
    }
  }

  if (feedback) {
    const fbLines: string[] = [
      feedback.isCorrect ? 'Result: Correct' : 'Result: Needs another look',
    ];
    if (cleanBlock(feedback.message)) {
      fbLines.push(cleanBlock(feedback.message));
    }
    if (cleanBlock(feedback.correctedLine)) {
      fbLines.push(`Fixed step: ${cleanBlock(feedback.correctedLine)}`);
    }
    if (feedback.missingConcepts?.length) {
      fbLines.push(`Still to tighten: ${feedback.missingConcepts.map(cleanBlock).join(', ')}`);
    }
    if (cleanBlock(feedback.followUpTip)) {
      fbLines.push(`Tip: ${cleanBlock(feedback.followUpTip)}`);
    }
    sections.push(`Feedback:\n${fbLines.join('\n')}`);
  }

  sections.push('Can you walk me through this step by step and help me understand?');
  return sections.join('\n\n');
}

export function formatQuickCheckDraft(
  check: LessonContent['knowledgeCheck'],
  selectedOption: string,
  submitted: boolean,
): string {
  const sections: string[] = [];

  sections.push(`Question:\n${cleanBlock(check.prompt)}`);

  if (check.options?.length) {
    const optionsLines = check.options.map(
      (opt, idx) => `${String.fromCharCode(65 + idx)}. ${cleanBlock(opt)}`,
    );
    sections.push(`Options:\n${optionsLines.join('\n')}`);
  }

  const chosen = cleanBlock(selectedOption);
  if (chosen) {
    const idx = check.options.indexOf(selectedOption);
    const label = idx >= 0 ? `${String.fromCharCode(65 + idx)}. ` : '';
    sections.push(`My answer:\n${label}${chosen}`);
  }

  if (submitted) {
    const isCorrect = selectedOption === check.correctAnswer;
    const fbLines = [
      isCorrect ? 'Result: Correct' : 'Result: Not quite yet',
      cleanBlock(check.explanation),
    ].filter(Boolean);
    sections.push(`Feedback:\n${fbLines.join('\n')}`);
  }

  sections.push('Can you explain this in a different way and walk me through the reasoning?');
  return sections.join('\n\n');
}
