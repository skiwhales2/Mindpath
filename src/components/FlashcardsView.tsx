import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Eye,
  Flame,
  Layers,
  Moon,
  Plus,
  Shuffle,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteFlashcardRecord,
  makeId,
  saveFlashcardRecord,
  updateFlashcardRecord,
} from '../lib/db';
import { scheduleFlashcardReview } from '../lib/mastery';
import type {
  Course,
  DifficultyLevel,
  Flashcard,
  KnowledgeComponent,
} from '../types/mindpath';
import { MathText } from './MathText';

interface FlashcardsViewProps {
  uid: string;
  courses: Course[];
  kcsByCourse: Record<string, KnowledgeComponent[]>;
  flashcards: Flashcard[];
  onFlashcardsChange: React.Dispatch<React.SetStateAction<Flashcard[]>>;
  onAwardXp: (xpDelta: number) => Promise<void>;
  onCheckAchievements: (overrides?: { totalReviewsCount?: number }) => Promise<void>;
  streakDays?: number;
  xp?: number;
  onStartPractice?: (courseId: string, kcId?: string) => void;
}

const MATH_SNIPPETS: Array<{ label: string; title: string; snippet: string }> = [
  { label: 'a/b', title: 'Fraction', snippet: '$\\frac{a}{b}$' },
  { label: 'x²', title: 'Power / Exponent', snippet: '$x^{2}$' },
  { label: 'xₙ', title: 'Subscript', snippet: '$x_{n}$' },
  { label: '√x', title: 'Square root', snippet: '$\\sqrt{x}$' },
  { label: 'ω', title: 'Omega', snippet: '$\\omega$' },
  { label: 'ℒ', title: 'Laplace transform', snippet: '$\\mathcal{L}\\{f(t)\\}$' },
  { label: 'Σ', title: 'Summation', snippet: '$\\sum_{n=0}^{\\infty}$' },
  { label: '∫', title: 'Integral', snippet: '$\\int_{0}^{\\infty}$' },
  { label: '→', title: 'Arrow', snippet: '$\\rightarrow$' },
];

type CardBucket = 'new' | 'learning' | 'confident' | 'mastered';

function getCardBucket(card: Flashcard): CardBucket {
  if (card.repetitions === 0) return 'new';
  if (card.intervalDays >= 14) return 'mastered';
  if (card.intervalDays >= 4) return 'confident';
  return 'learning';
}

function getBucketLabel(bucket: CardBucket): string {
  if (bucket === 'mastered') return 'MASTERED';
  if (bucket === 'confident') return 'CONFIDENT';
  if (bucket === 'learning') return 'LEARNING';
  return 'NEW';
}

function getPlainEnglishRatings(card: Flashcard) {
  const nextDaysGood =
    card.repetitions === 0
      ? 1
      : card.repetitions === 1
        ? 3
        : Math.max(4, Math.round((card.intervalDays || 3) * (card.easeFactor || 2.5)));
  const nextDaysEasy = Math.max(nextDaysGood + 2, 4);

  const goodHint =
    nextDaysGood <= 1
      ? 'Come back tomorrow'
      : nextDaysGood <= 5
        ? 'In a few days'
        : nextDaysGood <= 10
          ? 'About a week'
          : 'A couple of weeks';

  const easyHint =
    nextDaysEasy <= 5
      ? 'In a few days'
      : nextDaysEasy <= 12
        ? 'See next week'
        : 'See much later';

  return [
    {
      id: 'again' as const,
      label: "Didn't get it",
      hint: 'Show again soon',
      classes:
        'border-[#F0C8BE] bg-[#FDEEE9] text-[#A44432] hover:bg-[#FADFD7] dark:border-[#623934] dark:bg-[#3A2322] dark:text-[#F4ACA0] dark:hover:bg-[#492C2B]',
      dot: 'bg-[#C4533E]',
    },
    {
      id: 'hard' as const,
      label: 'A bit shaky',
      hint: 'Come back tomorrow',
      classes:
        'border-[#F1D5B2] bg-[#FDEBD5] text-[#9A581B] hover:bg-[#F7E3CC] dark:border-[#624831] dark:bg-[#36281F] dark:text-[#F0BD89] dark:hover:bg-[#453326]',
      dot: 'bg-[#E09145]',
    },
    {
      id: 'good' as const,
      label: 'Got it',
      hint: goodHint,
      classes:
        'border-[#B8D7CC] bg-[#DDF0E9] text-[#195847] hover:bg-[#D4E7DF] dark:border-[#2C5A4C] dark:bg-[#1E342E] dark:text-[#6CD6B5] dark:hover:bg-[#25423A]',
      dot: 'bg-[#257A64] dark:bg-[#6AD4B2]',
    },
    {
      id: 'easy' as const,
      label: 'Super easy',
      hint: easyHint,
      classes:
        'border-[#C5D8F6] bg-[#EBF0FD] text-[#2F59B4] hover:bg-[#DCE7FA] dark:border-[#344A75] dark:bg-[#202B42] dark:text-[#8FB0F7] dark:hover:bg-[#293754]',
      dot: 'bg-[#4E7EE6]',
    },
  ];
}

export const FlashcardsView: React.FC<FlashcardsViewProps> = ({
  uid,
  courses,
  kcsByCourse,
  flashcards,
  onFlashcardsChange,
  onAwardXp,
  onCheckAchievements,
  streakDays = 0,
  xp = 0,
  onStartPractice,
}) => {
  const [mode, setMode] = useState<'hub' | 'review' | 'browse'>('hub');
  const [reviewScope, setReviewScope] = useState<{
    deckName: string | null;
    filter: 'due' | 'weak' | 'all';
  }>({ deckName: null, filter: 'due' });
  const [shuffled, setShuffled] = useState(false);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [sessionReviewed, setSessionReviewed] = useState(0);
  const [sessionTotal, setSessionTotal] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');

  // Slide-in Card Editor Drawer state
  const [editingCard, setEditingCard] = useState<{
    id?: string;
    courseId: string;
    kcId: string;
    deckName: string;
    front: string;
    back: string;
    difficulty: DifficultyLevel;
  } | null>(null);
  const [activeField, setActiveField] = useState<'front' | 'back'>('front');
  const [savingCard, setSavingCard] = useState(false);
  const frontRef = useRef<HTMLTextAreaElement | null>(null);
  const backRef = useRef<HTMLTextAreaElement | null>(null);

  const allKcs = useMemo(() => Object.values(kcsByCourse).flat(), [kcsByCourse]);
  const kcMap = useMemo(() => new Map(allKcs.map((k) => [k.id, k])), [allKcs]);
  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const nowMs = Date.now();

  const totalDueCount = useMemo(
    () =>
      flashcards.filter(
        (c) => !c.nextReviewAt || new Date(c.nextReviewAt).getTime() <= nowMs,
      ).length,
    [flashcards, nowMs],
  );

  // Build Deck summaries
  const decks = useMemo(() => {
    const grouped = new Map<string, Flashcard[]>();
    for (const card of flashcards) {
      const name = card.deckName || courseMap.get(card.courseId)?.subject || 'General';
      const list = grouped.get(name) || [];
      list.push(card);
      grouped.set(name, list);
    }
    return Array.from(grouped.entries())
      .map(([name, cards]) => {
        const due = cards.filter(
          (c) => !c.nextReviewAt || new Date(c.nextReviewAt).getTime() <= nowMs,
        ).length;
        const counts = { new: 0, learning: 0, confident: 0, mastered: 0 };
        for (const c of cards) {
          counts[getCardBucket(c)] += 1;
        }
        const firstCourseId = cards[0]?.courseId || courses[0]?.id || '';
        return {
          name,
          cards,
          due,
          counts,
          courseId: firstCourseId,
          courseTitle: courseMap.get(firstCourseId)?.title || name,
        };
      })
      .sort((a, b) => b.due - a.due || b.cards.length - a.cards.length);
  }, [flashcards, courseMap, courses, nowMs]);

  // 7-day forecast for All Caught Up view
  const forecast = useMemo(() => {
    const dayLabels = ['Today', 'Tmrw', 'D+2', 'D+3', 'D+4', 'D+5', 'D+6'];
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return dayLabels.map((label, offset) => {
      const start = new Date(now);
      start.setDate(now.getDate() + offset);
      const end = new Date(start);
      end.setDate(start.getDate() + 1);
      const count = flashcards.filter((c) => {
        const t = c.nextReviewAt ? new Date(c.nextReviewAt).getTime() : now.getTime();
        if (offset === 0) return t < end.getTime();
        return t >= start.getTime() && t < end.getTime();
      }).length;
      return { label, count };
    });
  }, [flashcards]);

  const maxForecast = Math.max(1, ...forecast.map((f) => f.count));

  const reviewCards = useMemo(() => {
    const base = flashcards.filter((card) => {
      const cardDeck = card.deckName || courseMap.get(card.courseId)?.subject || 'General';
      if (reviewScope.deckName && cardDeck !== reviewScope.deckName) return false;
      if (reviewScope.filter === 'due') {
        return !card.nextReviewAt || new Date(card.nextReviewAt).getTime() <= nowMs;
      }
      if (reviewScope.filter === 'weak') {
        const kc = kcMap.get(card.kcId);
        return (
          !kc ||
          kc.masteryScore < 70 ||
          card.lastRating === 'again' ||
          card.lastRating === 'hard'
        );
      }
      return true;
    });
    if (!shuffled) return base;
    return [...base].sort((a, b) => a.front.localeCompare(b.front));
  }, [flashcards, reviewScope, shuffled, kcMap, courseMap, nowMs]);

  const browseCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return flashcards.filter((card) => {
      const cardDeck = card.deckName || courseMap.get(card.courseId)?.subject || 'General';
      if (reviewScope.deckName && cardDeck !== reviewScope.deckName) return false;
      if (!q) return true;
      return (
        card.front.toLowerCase().includes(q) ||
        card.back.toLowerCase().includes(q) ||
        cardDeck.toLowerCase().includes(q)
      );
    });
  }, [flashcards, reviewScope.deckName, searchQuery, courseMap]);

  const currentCard = reviewCards.length > 0 ? reviewCards[cardIndex % reviewCards.length] : null;

  useEffect(() => {
    setFlipped(false);
  }, [currentCard?.id]);

  const startReview = (deckName: string | null, filter: 'due' | 'weak' | 'all' = 'due') => {
    const matching = flashcards.filter((card) => {
      const cardDeck = card.deckName || courseMap.get(card.courseId)?.subject || 'General';
      if (deckName && cardDeck !== deckName) return false;
      if (filter === 'due') {
        return !card.nextReviewAt || new Date(card.nextReviewAt).getTime() <= nowMs;
      }
      return true;
    });
    setReviewScope({ deckName, filter });
    setCardIndex(0);
    setFlipped(false);
    setSessionReviewed(0);
    setSessionTotal(matching.length);
    setMode('review');
  };

  const goPrevCard = () => {
    if (reviewCards.length <= 1) return;
    setFlipped(false);
    setCardIndex((i) => (i - 1 + reviewCards.length) % reviewCards.length);
  };

  const goNextCard = () => {
    if (reviewCards.length <= 1) return;
    setFlipped(false);
    setCardIndex((i) => (i + 1) % reviewCards.length);
  };

  // Keyboard shortcuts during review
  useEffect(() => {
    if (mode !== 'review') return;
    const onKey = (e: KeyboardEvent) => {
      if (
        editingCard ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (!currentCard) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.code === 'ArrowLeft' && reviewCards.length > 1) {
        e.preventDefault();
        setFlipped(false);
        setCardIndex((i) => (i - 1 + reviewCards.length) % reviewCards.length);
      } else if (e.code === 'ArrowRight' && reviewCards.length > 1) {
        e.preventDefault();
        setFlipped(false);
        setCardIndex((i) => (i + 1) % reviewCards.length);
      } else if (flipped && ['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(e.code)) {
        e.preventDefault();
        const map: Record<string, 'again' | 'hard' | 'good' | 'easy'> = {
          Digit1: 'again',
          Digit2: 'hard',
          Digit3: 'good',
          Digit4: 'easy',
        };
        void handleRate(map[e.code]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, currentCard, editingCard, reviewCards.length, flipped]);

  const handleRate = async (rating: 'again' | 'hard' | 'good' | 'easy') => {
    if (!currentCard) return;
    const sched = scheduleFlashcardReview(currentCard, rating);
    await updateFlashcardRecord(uid, currentCard.id, sched);
    onFlashcardsChange((prev) =>
      prev.map((c) => (c.id === currentCard.id ? { ...c, ...sched } : c)),
    );
    const nextReviewed = sessionReviewed + 1;
    setSessionReviewed(nextReviewed);
    setFlipped(false);
    setCardIndex((i) => (reviewCards.length <= 1 ? 0 : i % Math.max(1, reviewCards.length - 1)));
    await onAwardXp(rating === 'again' ? 5 : 10);
    await onCheckAchievements({ totalReviewsCount: nextReviewed });
  };

  const openNewCardEditor = (deckName?: string, courseId?: string) => {
    const cid = courseId || courses[0]?.id || '';
    const defaultCourse = courseMap.get(cid);
    const defaultKc = (kcsByCourse[cid] || [])[0]?.id || 'general';
    setEditingCard({
      courseId: cid,
      kcId: defaultKc,
      deckName: deckName || defaultCourse?.subject || 'General',
      front: '',
      back: '',
      difficulty: 'intermediate',
    });
    setActiveField('front');
  };

  const insertMathSnippet = (snippet: string) => {
    if (!editingCard) return;
    const targetRef = activeField === 'front' ? frontRef.current : backRef.current;
    const currentText = editingCard[activeField];
    if (targetRef && typeof targetRef.selectionStart === 'number') {
      const start = targetRef.selectionStart;
      const end = targetRef.selectionEnd;
      const updated = currentText.slice(0, start) + snippet + currentText.slice(end);
      setEditingCard({ ...editingCard, [activeField]: updated });
      setTimeout(() => {
        targetRef.focus();
        targetRef.setSelectionRange(start + snippet.length, start + snippet.length);
      }, 0);
    } else {
      setEditingCard({
        ...editingCard,
        [activeField]: currentText ? `${currentText} ${snippet}` : snippet,
      });
    }
  };

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCard || !editingCard.front.trim() || !editingCard.back.trim()) return;
    setSavingCard(true);
    try {
      const cleanDeck = editingCard.deckName.trim() || 'General';
      if (editingCard.id) {
        await updateFlashcardRecord(uid, editingCard.id, {
          deckName: cleanDeck,
          front: editingCard.front.trim(),
          back: editingCard.back.trim(),
          difficulty: editingCard.difficulty,
        });
        onFlashcardsChange((prev) =>
          prev.map((c) =>
            c.id === editingCard.id
              ? {
                  ...c,
                  deckName: cleanDeck,
                  front: editingCard.front.trim(),
                  back: editingCard.back.trim(),
                  difficulty: editingCard.difficulty,
                }
              : c,
          ),
        );
      } else {
        const created = await saveFlashcardRecord(uid, {
          id: makeId('fc'),
          courseId: editingCard.courseId,
          kcId: editingCard.kcId,
          deckName: cleanDeck,
          front: editingCard.front.trim(),
          back: editingCard.back.trim(),
          difficulty: editingCard.difficulty,
          easeFactor: 2.5,
          intervalDays: 0,
          repetitions: 0,
          nextReviewAt: new Date().toISOString(),
        });
        onFlashcardsChange((prev) => [created, ...prev]);
      }
      setEditingCard(null);
    } finally {
      setSavingCard(false);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['Deck', 'Front', 'Back', 'Difficulty', 'Status'],
      ...flashcards.map((c) => [
        c.deckName,
        c.front.replace(/\n/g, ' '),
        c.back.replace(/\n/g, ' '),
        c.difficulty,
        getBucketLabel(getCardBucket(c)),
      ]),
    ];
    const csv = rows
      .map((r) => r.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'mindpath-flashcards.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  // Slide-in Card Editor Drawer (shared across Hub, Browse, Review)
  const renderEditorDrawer = () => {
    if (!editingCard) return null;
    const editorCourseKcs = kcsByCourse[editingCard.courseId] || [];

    return (
      <div className="fixed inset-0 z-50 flex justify-end bg-[#1C1B23]/45 backdrop-blur-xs">
        <div className="flex h-full w-full max-w-lg flex-col border-l border-[#EAE5DA] bg-[#FFFFFF] shadow-2xl dark:border-[#363344] dark:bg-[#1E1D25]">
          <div className="flex items-center justify-between border-b border-[#EFECE5] px-6 py-4 dark:border-[#2C2A38]">
            <div>
              <h3 className="font-display text-lg font-medium text-[#1F2421] dark:text-[#F8F5EE]">
                {editingCard.id ? 'Edit flashcard' : 'New flashcard'}
              </h3>
              <p className="text-xs text-[#6B716E] dark:text-[#9A96A8]">
                Write your prompt and answer with textbook math preview
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditingCard(null)}
              className="rounded-lg p-1.5 text-[#6B716E] hover:bg-[#F3EFE6] dark:text-[#A9A5B5] dark:hover:bg-[#2C2A38]"
              aria-label="Close card editor"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <form
            onSubmit={(e) => void handleSaveCard(e)}
            className="flex flex-1 flex-col overflow-y-auto px-6 py-5"
          >
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#4F5A56] dark:text-[#C4C0CE]">
                    Deck name
                  </label>
                  <input
                    type="text"
                    required
                    value={editingCard.deckName}
                    onChange={(e) => setEditingCard({ ...editingCard, deckName: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3 py-2 text-sm text-[#1F2421] focus:border-[#257A64] focus:outline-none dark:border-[#363344] dark:bg-[#272531] dark:text-[#F8F5EE]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4F5A56] dark:text-[#C4C0CE]">
                    Difficulty
                  </label>
                  <select
                    value={editingCard.difficulty}
                    onChange={(e) =>
                      setEditingCard({
                        ...editingCard,
                        difficulty: e.target.value as DifficultyLevel,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3 py-2 text-sm text-[#1F2421] focus:border-[#257A64] focus:outline-none dark:border-[#363344] dark:bg-[#272531] dark:text-[#F8F5EE]"
                  >
                    <option value="basic">Gentle</option>
                    <option value="intermediate">Steady</option>
                    <option value="advanced">Challenge</option>
                  </select>
                </div>
              </div>

              {courses.length > 0 && !editingCard.id && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[#4F5A56] dark:text-[#C4C0CE]">
                      Course
                    </label>
                    <select
                      value={editingCard.courseId}
                      onChange={(e) => {
                        const cid = e.target.value;
                        const c = courseMap.get(cid);
                        const firstKc = (kcsByCourse[cid] || [])[0]?.id || 'general';
                        setEditingCard({
                          ...editingCard,
                          courseId: cid,
                          kcId: firstKc,
                          deckName: c?.subject || editingCard.deckName,
                        });
                      }}
                      className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3 py-2 text-sm text-[#1F2421] focus:border-[#257A64] focus:outline-none dark:border-[#363344] dark:bg-[#272531] dark:text-[#F8F5EE]"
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
                      Concept
                    </label>
                    <select
                      value={editingCard.kcId}
                      onChange={(e) => setEditingCard({ ...editingCard, kcId: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3 py-2 text-sm text-[#1F2421] focus:border-[#257A64] focus:outline-none dark:border-[#363344] dark:bg-[#272531] dark:text-[#F8F5EE]"
                    >
                      {editorCourseKcs.length === 0 ? (
                        <option value="general">General concept</option>
                      ) : (
                        editorCourseKcs.map((k) => (
                          <option key={k.id} value={k.id}>
                            {k.name}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                </div>
              )}

              {/* Math Insert Toolbar */}
              <div className="rounded-xl border border-[#EAE5DA] bg-[#FAF8F4] p-2.5 dark:border-[#363344] dark:bg-[#272531]">
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-[#6B716E] dark:text-[#9A96A8]">
                  <span>Insert math into {activeField === 'front' ? 'Front' : 'Back'}</span>
                  <span>Auto-renders textbook style</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {MATH_SNIPPETS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      title={item.title}
                      onClick={() => insertMathSnippet(item.snippet)}
                      className="rounded-lg border border-[#EAE5DA] bg-white px-2.5 py-1 font-mono text-xs font-medium text-[#1F2421] transition-colors hover:border-[#257A64] hover:text-[#257A64] dark:border-[#363344] dark:bg-[#2C2A38] dark:text-[#EAE6DD] dark:hover:border-[#6AD4B2] dark:hover:text-[#6AD4B2]"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4F5A56] dark:text-[#C4C0CE]">
                  Front (question or prompt)
                </label>
                <textarea
                  ref={frontRef}
                  rows={3}
                  required
                  onFocus={() => setActiveField('front')}
                  value={editingCard.front}
                  onChange={(e) => setEditingCard({ ...editingCard, front: e.target.value })}
                  placeholder="e.g. Where must every pole sit for a system to be stable?"
                  className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3.5 py-2.5 text-sm text-[#1F2421] focus:border-[#257A64] focus:outline-none dark:border-[#363344] dark:bg-[#272531] dark:text-[#F8F5EE]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4F5A56] dark:text-[#C4C0CE]">
                  Back (answer or formula)
                </label>
                <textarea
                  ref={backRef}
                  rows={3}
                  required
                  onFocus={() => setActiveField('back')}
                  value={editingCard.back}
                  onChange={(e) => setEditingCard({ ...editingCard, back: e.target.value })}
                  placeholder="e.g. Strictly in the left half-plane: $\operatorname{Re}(p) < 0$."
                  className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3.5 py-2.5 text-sm text-[#1F2421] focus:border-[#257A64] focus:outline-none dark:border-[#363344] dark:bg-[#272531] dark:text-[#F8F5EE]"
                />
              </div>

              {/* Live Textbook Preview */}
              {(editingCard.front.trim() || editingCard.back.trim()) && (
                <div className="rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] p-4 dark:border-[#363344] dark:bg-[#1C1B23]">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-[#6B716E] dark:text-[#9A96A8]">
                    Live textbook preview
                  </p>
                  {editingCard.front.trim() && (
                    <div className="mt-2 font-display text-base font-medium text-[#1F2421] dark:text-[#F8F5EE]">
                      <MathText text={editingCard.front} inline />
                    </div>
                  )}
                  {editingCard.back.trim() && (
                    <div className="mt-2 border-t border-[#EFECE5] pt-2 text-sm text-[#4F5A56] dark:border-[#2C2A38] dark:text-[#C4C0CE]">
                      <MathText text={editingCard.back} inline />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="mt-auto flex items-center justify-end gap-2.5 border-t border-[#EFECE5] pt-5 dark:border-[#2C2A38]">
              <button
                type="button"
                onClick={() => setEditingCard(null)}
                className="rounded-xl border border-[#EAE5DA] px-4 py-2 text-xs font-medium text-[#4F5A56] hover:bg-[#F3EFE6] dark:border-[#363344] dark:text-[#C4C0CE] dark:hover:bg-[#2C2A38]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCard}
                className="rounded-xl bg-[#257A64] px-5 py-2 text-xs font-semibold text-white hover:bg-[#195847] disabled:opacity-60 dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
              >
                {savingCard ? 'Saving...' : 'Save card'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  };

  // =========================================================================
  // 1. FOCUSED REVIEW MODE (Matches Desktop · Flashcard review · Evening.pdf)
  // =========================================================================
  if (mode === 'review') {
    const remaining = reviewCards.length;
    const denominator = Math.max(sessionTotal, sessionReviewed + remaining, 1);
    const pct = Math.min(100, Math.round((sessionReviewed / denominator) * 100));
    const estMinutesLeft = Math.max(1, Math.round((remaining * 18) / 60));
    const activeTitle = reviewScope.deckName || 'All decks';

    // All Caught Up Celebration Screen
    if (!currentCard) {
      return (
        <div className="mx-auto max-w-2xl space-y-6 py-4">
          <button
            type="button"
            onClick={() => setMode('hub')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE5DA] bg-white px-3.5 py-2 text-xs font-medium text-[#4F5A56] hover:bg-[#F3EFE6] dark:border-[#363344] dark:bg-[#272531] dark:text-[#C4C0CE]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to decks</span>
          </button>

          <div className="card-figma p-8 text-center shadow-xs sm:p-10 dark:border-[#363344] dark:bg-[#272531]">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#DDF0E9] text-[#257A64] dark:bg-[#1E342E] dark:text-[#6AD4B2]">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-[#257A64] dark:text-[#6AD4B2]">
              {reviewScope.filter === 'due' ? 'All caught up' : 'Session complete'}
            </p>
            <h2 className="mt-2 font-display text-3xl font-medium text-[#1F2421] dark:text-[#F8F5EE]">
              Lovely work today
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[#6B716E] dark:text-[#A9A5B5]">
              {sessionReviewed > 0
                ? `You reviewed ${sessionReviewed} card${sessionReviewed === 1 ? '' : 's'}. MindPath will quietly bring each one back right before it fades.`
                : 'Every card in this deck is resting for now. Come back tomorrow, or browse anytime.'}
            </p>

            {/* 7-day forecast bar chart */}
            <div className="mt-8 rounded-2xl border border-[#EFECE5] bg-[#FCFBF8] p-5 text-left dark:border-[#363344] dark:bg-[#1E1D25]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#6B716E] dark:text-[#9A96A8]">
                  Coming up this week
                </span>
                <span className="font-mono text-xs text-[#6B716E] dark:text-[#9A96A8]">
                  {flashcards.length} total cards
                </span>
              </div>
              <div className="mt-5 grid grid-cols-7 gap-2">
                {forecast.map((day, idx) => {
                  const h = day.count > 0 ? Math.max(18, Math.round((day.count / maxForecast) * 84)) : 6;
                  return (
                    <div key={day.label} className="flex flex-col items-center gap-2">
                      <span className="font-mono text-[11px] font-medium tabular-nums text-[#4F5A56] dark:text-[#C4C0CE]">
                        {day.count}
                      </span>
                      <div className="flex h-24 w-full items-end justify-center">
                        <div
                          style={{ height: `${h}px` }}
                          className={`w-full max-w-[34px] rounded-lg transition-all ${
                            idx === 1 && day.count > 0
                              ? 'bg-[#E09145]'
                              : day.count > 0
                                ? 'bg-[#257A64] dark:bg-[#6AD4B2]'
                                : 'bg-[#EAE5DA] dark:bg-[#363344]'
                          }`}
                        />
                      </div>
                      <span className="text-[11px] text-[#6B716E] dark:text-[#9A96A8]">
                        {day.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => startReview(reviewScope.deckName, 'all')}
                className="rounded-xl border border-[#EAE5DA] bg-white px-5 py-2.5 text-sm font-medium text-[#1F2421] hover:bg-[#F3EFE6] dark:border-[#363344] dark:bg-[#2C2A38] dark:text-[#F8F5EE]"
              >
                Browse cards anyway
              </button>
              {onStartPractice && courses[0] && (
                <button
                  type="button"
                  onClick={() => onStartPractice(courses[0].id)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#257A64] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#195847] dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>Try a quick practice</span>
                </button>
              )}
            </div>
          </div>
          {renderEditorDrawer()}
        </div>
      );
    }

    const bucket = getCardBucket(currentCard);
    const kcName = kcMap.get(currentCard.kcId)?.name || currentCard.deckName || 'Concept';
    const ratings = getPlainEnglishRatings(currentCard);
    const dotCount = Math.min(reviewCards.length, 14);
    const activeDot = reviewCards.length <= 14
      ? cardIndex % reviewCards.length
      : Math.floor(((cardIndex % reviewCards.length) / reviewCards.length) * dotCount);

    return (
      <div className="fixed inset-0 z-40 overflow-y-auto bg-[#FAF8F4] text-[#1F2421] dark:bg-[#1C1B23] dark:text-[#F4F1EB]">
        <div className="mx-auto flex min-h-screen max-w-[920px] flex-col px-4 py-5 sm:px-8 sm:py-7">
          {/* Focused Full-Screen Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-4">
              <button
                type="button"
                onClick={() => setMode('hub')}
                className="btn-white shrink-0 px-4 py-2 text-xs"
              >
                <X className="h-3.5 w-3.5" />
                <span>Exit</span>
              </button>

              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] font-medium text-[#5F6761] dark:text-[#B6B2C3]">
                  Card {(cardIndex % reviewCards.length) + 1} of {reviewCards.length} · {activeTitle}
                </div>
                <div className="mt-1.5 h-1.5 w-full max-w-[420px] overflow-hidden rounded-full bg-[#E8E2D5] dark:bg-[#323041]">
                  <div
                    className="h-full rounded-full bg-[#257A64] transition-all dark:bg-[#6AD4B2]"
                    style={{ width: `${Math.max(6, pct)}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DDF0E9] px-3 py-1.5 font-mono text-[11.5px] font-bold tabular-nums text-[#195847] dark:bg-[#1F3A33] dark:text-[#7CE0BF]">
                <Sparkles className="h-3.5 w-3.5" />
                {xp.toLocaleString()} XP
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FDEBD5] px-3 py-1.5 font-mono text-[11.5px] font-bold tabular-nums text-[#8A511B] dark:bg-[#35281E] dark:text-[#F2A65A]">
                <Flame className="h-3.5 w-3.5" />
                {streakDays} days
              </span>
            </div>
          </div>

          <div className="mx-auto mt-8 flex w-full max-w-[680px] flex-1 flex-col gap-5">
            {/* Topic + Status Badges Row */}
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="pill-meta bg-[#DDF0E9] text-[#195847] dark:bg-[#1F3A33] dark:text-[#7CE0BF]">
                  {kcName}
                </span>
                <span
                  className={`pill-meta ${
                    bucket === 'mastered'
                      ? 'bg-[#DDF0E9] text-[#195847] dark:bg-[#1F3A33] dark:text-[#7CE0BF]'
                      : bucket === 'confident'
                        ? 'bg-[#EBF0FD] text-[#355BC0] dark:bg-[#222C42] dark:text-[#86ADF8]'
                        : bucket === 'learning'
                          ? 'bg-[#FDEBD5] text-[#9A581B] dark:bg-[#35281E] dark:text-[#F2A65A]'
                          : 'bg-[#F2EEE5] text-[#6B716C] dark:bg-[#302D3C] dark:text-[#A9A5B5]'
                  }`}
                >
                  {getBucketLabel(bucket)}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="mr-1 font-mono text-xs font-semibold tabular-nums text-[#6B716C] dark:text-[#A9A5B5]">
                  {(cardIndex % reviewCards.length) + 1} of {reviewCards.length}
                </span>
                <button
                  type="button"
                  onClick={() => setShuffled((s) => !s)}
                  title="Shuffle deck order"
                  className={`rounded-lg p-1.5 transition-colors ${
                    shuffled
                      ? 'bg-[#DDF0E9] text-[#257A64] dark:bg-[#1F3A33] dark:text-[#6AD4B2]'
                      : 'text-[#6B716C] hover:bg-[#EFEAE0] dark:text-[#9F9BB0] dark:hover:bg-[#2C2A39]'
                  }`}
                >
                  <Shuffle className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditingCard({
                      id: currentCard.id,
                      courseId: currentCard.courseId,
                      kcId: currentCard.kcId,
                      deckName: currentCard.deckName,
                      front: currentCard.front,
                      back: currentCard.back,
                      difficulty: currentCard.difficulty,
                    })
                  }
                  title="Edit card"
                  className="rounded-lg p-1.5 text-[#6B716C] hover:bg-[#EFEAE0] dark:text-[#9F9BB0] dark:hover:bg-[#2C2A39]"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteFlashcardRecord(uid, currentCard.id);
                    onFlashcardsChange((prev) => prev.filter((c) => c.id !== currentCard.id));
                    setCardIndex(0);
                  }}
                  title="Delete card"
                  className="rounded-lg p-1.5 text-[#6B716C] hover:bg-[#FDE8E8] hover:text-[#B84040] dark:text-[#9F9BB0] dark:hover:bg-[#3A2322]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Main Combined Question/Answer Flashcard Surface */}
            <div
              onClick={() => setFlipped((f) => !f)}
              className="card-figma flex min-h-[370px] cursor-pointer flex-col items-center justify-between px-6 py-9 text-center transition-colors hover:border-[#257A64]/45 sm:px-12 sm:py-10 dark:hover:border-[#6AD4B2]/45"
            >
              <div className="w-full max-w-xl">
                <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#858D86] dark:text-[#9F9BB0]">
                  Question
                </span>
                <div className="mt-4">
                  <MathText
                    text={currentCard.front}
                    className="font-display text-[22px] font-semibold leading-snug text-[#1F2421] sm:text-[26px] dark:text-[#F4F1EB]"
                  />
                </div>
              </div>

              {!flipped ? (
                <div className="mt-8 w-full max-w-md space-y-5">
                  <div className="flex flex-col items-center gap-2 rounded-2xl border border-[#EAE5DA] bg-[#FAF8F4] px-5 py-6 text-[13px] text-[#6B716C] dark:border-[#363344] dark:bg-[#2F2D3C] dark:text-[#B6B2C3]">
                    <Eye className="h-4 w-4 opacity-70" />
                    <span>Try answering in your head first</span>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFlipped(true);
                      }}
                      className="btn-teal px-7 py-3 text-[14.5px]"
                    >
                      <Eye className="h-4 w-4" />
                      <span>Show answer</span>
                    </button>
                    <p className="mt-2.5 text-[11.5px] text-[#858D86] dark:text-[#8E8AA0]">
                      Press space to flip
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-7 w-full max-w-xl border-t border-dashed border-[#D8D1C4] pt-7 dark:border-[#413E52]">
                  <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#257A64] dark:text-[#6AD4B2]">
                    Answer
                  </span>
                  <div className="mt-4">
                    <MathText
                      text={currentCard.back}
                      className="text-[19px] leading-relaxed text-[#1F2421] sm:text-[22px] dark:text-[#F4F1EB]"
                    />
                  </div>
                  {currentCard.sourceRef && (
                    <div className="mt-6">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F2EEE5] px-3 py-1 text-[11px] font-medium text-[#6B716C] dark:bg-[#302D3C] dark:text-[#B6B2C3]">
                        From {currentCard.sourceRef}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Previous / Dot Stepper / Next Row */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={reviewCards.length <= 1}
                  onClick={goPrevCard}
                  className="btn-white px-4 py-2.5 text-[13px]"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Previous</span>
                </button>

                <div className="flex items-center gap-1.5">
                  {Array.from({ length: dotCount }).map((_, idx) => (
                    <span
                      key={idx}
                      className={`h-2 rounded-full transition-all ${
                        idx === activeDot
                          ? 'w-5 bg-[#E5984B]'
                          : idx < activeDot
                            ? 'w-2 bg-[#257A64] dark:bg-[#6AD4B2]'
                            : 'w-2 bg-[#DDD7CB] dark:bg-[#3D3A4D]'
                      }`}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  disabled={reviewCards.length <= 1}
                  onClick={goNextCard}
                  className="btn-white px-4 py-2.5 text-[13px]"
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              <p className="text-center text-[11.5px] text-[#7C827D] dark:text-[#9F9BB0]">
                Browse freely with Previous and Next — rating is optional and helps MindPath know when to revisit a card.
              </p>
            </div>

            {/* Plain-English Tactile Rating Row (NO confusing raw times!) */}
            {flipped ? (
              <div className="space-y-3 pt-1">
                <p className="text-center text-[14px] font-bold text-[#1F2421] dark:text-[#F4F1EB]">
                  How well did you remember?
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {ratings.map((r, idx) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => void handleRate(r.id)}
                      className={`flex flex-col items-center justify-center rounded-2xl border px-3 py-3.5 text-center shadow-[0_2px_0_rgba(0,0,0,0.06)] transition-all active:translate-y-[1px] ${r.classes}`}
                    >
                      <span className="text-[13.5px] font-bold">{r.label}</span>
                      <span className="mt-1 text-[11px] opacity-85">{r.hint}</span>
                      <span className="mt-1.5 font-mono text-[9.5px] font-semibold uppercase tracking-wider opacity-60">
                        Key {idx + 1}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3 pt-1">
                <div className="card-figma-sm px-4 py-3.5">
                  <div className="font-display text-[24px] font-semibold tabular-nums text-[#257A64] dark:text-[#6AD4B2]">
                    {sessionReviewed}
                  </div>
                  <div className="text-[12px] text-[#6B716C] dark:text-[#9F9BB0]">reviewed</div>
                </div>
                <div className="card-figma-sm px-4 py-3.5">
                  <div className="font-display text-[24px] font-semibold tabular-nums text-[#E09145]">
                    {remaining}
                  </div>
                  <div className="text-[12px] text-[#6B716C] dark:text-[#9F9BB0]">to go</div>
                </div>
                <div className="card-figma-sm px-4 py-3.5">
                  <div className="font-display text-[24px] font-semibold tabular-nums text-[#4E7EE6] dark:text-[#86ADF8]">
                    ~{estMinutesLeft} min
                  </div>
                  <div className="text-[12px] text-[#6B716C] dark:text-[#9F9BB0]">left</div>
                </div>
              </div>
            )}

        {/* Cozy Evening Bedtime Note (visible in Evening/dark mode) */}
        <div className="hidden items-center gap-3 rounded-2xl border border-[#3E375C] bg-[#262236] px-5 py-3.5 dark:flex">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#383154] text-[#B7A6F5]">
            <Moon className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-semibold text-[#EAE6DD]">
              A short review before bed is a great habit
            </p>
            <p className="text-[11px] text-[#A9A5B5]">
              Sleep helps new memories settle. Wrap up in a few minutes and rest easy.
            </p>
          </div>
        </div>

          </div>
        </div>
        {renderEditorDrawer()}
      </div>
    );
  }

  // =========================================================================
  // 2. BROWSE CARDS MODE
  // =========================================================================
  if (mode === 'browse') {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMode('hub')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE5DA] bg-white px-3.5 py-2 text-xs font-medium text-[#1F2421] hover:bg-[#F3EFE6] dark:border-[#363344] dark:bg-[#272531] dark:text-[#F8F5EE]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>All decks</span>
            </button>
            <div>
              <h2 className="font-display text-2xl font-medium text-[#1F2421] dark:text-[#F8F5EE]">
                {reviewScope.deckName || 'All flashcards'}
              </h2>
              <p className="text-xs text-[#6B716E] dark:text-[#9A96A8]">
                {browseCards.length} card{browseCards.length === 1 ? '' : 's'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search cards..."
              className="rounded-xl border border-[#EAE5DA] bg-white px-3.5 py-2 text-xs text-[#1F2421] focus:border-[#257A64] focus:outline-none dark:border-[#363344] dark:bg-[#272531] dark:text-[#F8F5EE]"
            />
            <button
              type="button"
              onClick={() => openNewCardEditor(reviewScope.deckName || undefined)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#257A64] px-4 py-2 text-xs font-semibold text-white hover:bg-[#195847] dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add card</span>
            </button>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {browseCards.map((card) => {
            const bucket = getCardBucket(card);
            return (
              <div
                key={card.id}
                className="flex flex-col justify-between rounded-2xl border border-[#EAE5DA] bg-white p-5 dark:border-[#363344] dark:bg-[#272531]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-[#EFECE5] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#6B716E] dark:bg-[#2C2A38] dark:text-[#A9A5B5]">
                      {getBucketLabel(bucket)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingCard({
                            id: card.id,
                            courseId: card.courseId,
                            kcId: card.kcId,
                            deckName: card.deckName,
                            front: card.front,
                            back: card.back,
                            difficulty: card.difficulty,
                          })
                        }
                        className="rounded-lg p-1.5 text-[#6B716E] hover:bg-[#F3EFE6] dark:text-[#A9A5B5] dark:hover:bg-[#2C2A38]"
                        title="Edit card"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteFlashcardRecord(uid, card.id);
                          onFlashcardsChange((prev) => prev.filter((c) => c.id !== card.id));
                        }}
                        className="rounded-lg p-1.5 text-[#6B716E] hover:bg-[#FDEEE9] hover:text-[#C4533E] dark:text-[#A9A5B5]"
                        title="Delete card"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 font-display text-base font-medium text-[#1F2421] dark:text-[#F8F5EE]">
                    <MathText text={card.front} inline />
                  </div>
                  <div className="mt-2 border-t border-[#EFECE5] pt-2 text-xs text-[#4F5A56] dark:border-[#2C2A38] dark:text-[#C4C0CE]">
                    <MathText text={card.back} inline />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {renderEditorDrawer()}
      </div>
    );
  }

  // =========================================================================
  // 3. DECKS OVERVIEW HUB (Default view)
  // =========================================================================
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#257A64] dark:text-[#6AD4B2]">
            Spaced recall
          </p>
          <h1 className="mt-1 font-display text-3xl font-medium tracking-tight text-[#1F2421] dark:text-[#F8F5EE]">
            Your decks
          </h1>
          <p className="mt-1 text-sm text-[#6B716E] dark:text-[#A9A5B5]">
            Quick, gentle reviews timed so ideas stick without cramming.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={flashcards.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE5DA] bg-white px-3.5 py-2 text-xs font-medium text-[#4F5A56] hover:bg-[#F3EFE6] disabled:opacity-40 dark:border-[#363344] dark:bg-[#272531] dark:text-[#C4C0CE]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => openNewCardEditor()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#257A64] px-4 py-2 text-xs font-semibold text-white hover:bg-[#195847] dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
          >
            <Plus className="h-4 w-4" />
            <span>Add card</span>
          </button>
        </div>
      </div>

      {/* Due Now Banner */}
      {flashcards.length > 0 && (
        <div
          className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 ${
            totalDueCount > 0
              ? 'border-[#F1D5B2] bg-[#FDEBD5] dark:border-[#5D4331] dark:bg-[#2F241E]'
              : 'border-[#B8D7CC] bg-[#DDF0E9] dark:border-[#2C5A4C] dark:bg-[#1E342E]'
          }`}
        >
          <div>
            <p
              className={`text-xs font-semibold uppercase tracking-wider ${
                totalDueCount > 0
                  ? 'text-[#A65F20] dark:text-[#EBB275]'
                  : 'text-[#195847] dark:text-[#6AD4B2]'
              }`}
            >
              {totalDueCount > 0 ? 'Ready for review' : 'All caught up'}
            </p>
            <h2 className="mt-0.5 font-display text-xl font-medium text-[#1F2421] dark:text-[#F8F5EE]">
              {totalDueCount > 0
                ? `${totalDueCount} card${totalDueCount === 1 ? '' : 's'} waiting across ${decks.filter((d) => d.due > 0).length} deck${decks.filter((d) => d.due > 0).length === 1 ? '' : 's'}`
                : 'No cards due right now — enjoy your break'}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => startReview(null, totalDueCount > 0 ? 'due' : 'all')}
            className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold shadow-xs transition-colors ${
              totalDueCount > 0
                ? 'bg-[#E09145] text-white hover:bg-[#C97C33]'
                : 'bg-[#257A64] text-white hover:bg-[#195847] dark:bg-[#6AD4B2] dark:text-[#1C1B23]'
            }`}
          >
            <Layers className="h-4 w-4" />
            <span>{totalDueCount > 0 ? `Review all ${totalDueCount}` : 'Browse all cards'}</span>
          </button>
        </div>
      )}

      {/* Decks Grid or Empty State */}
      {decks.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#D9D3C7] bg-white p-12 text-center dark:border-[#363344] dark:bg-[#272531]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DDF0E9] text-[#257A64] dark:bg-[#1E342E] dark:text-[#6AD4B2]">
            <Layers className="h-6 w-6" />
          </div>
          <h3 className="mt-4 font-display text-xl font-medium text-[#1F2421] dark:text-[#F8F5EE]">
            No flashcards yet
          </h3>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-[#6B716E] dark:text-[#A9A5B5]">
            Add your own cards with math formatting, or save cards automatically while practicing your courses.
          </p>
          <button
            type="button"
            onClick={() => openNewCardEditor()}
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#257A64] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#195847] dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
          >
            <Plus className="h-4 w-4" />
            <span>Create your first card</span>
          </button>
        </div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            {decks.map((deck) => {
              const total = Math.max(1, deck.cards.length);
              return (
                <div
                  key={deck.name}
                  className="flex flex-col justify-between rounded-2xl border border-[#EAE5DA] bg-white p-5 transition-colors hover:border-[#257A64]/45 dark:border-[#363344] dark:bg-[#272531] dark:hover:border-[#6AD4B2]/45"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display text-lg font-medium text-[#1F2421] dark:text-[#F8F5EE]">
                          {deck.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#6B716E] dark:text-[#9A96A8]">
                          {deck.cards.length} card{deck.cards.length === 1 ? '' : 's'} · {deck.courseTitle}
                        </p>
                      </div>
                      {deck.due > 0 ? (
                        <span className="shrink-0 rounded-full bg-[#FDEBD5] px-2.5 py-1 text-[11px] font-semibold text-[#A65F20] dark:bg-[#332721] dark:text-[#EBB275]">
                          {deck.due} due
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-[#DDF0E9] px-2.5 py-1 text-[11px] font-semibold text-[#195847] dark:bg-[#1E342E] dark:text-[#6AD4B2]">
                          Caught up
                        </span>
                      )}
                    </div>

                    {/* 4-segment mastery bar */}
                    <div className="mt-4 flex h-2 w-full overflow-hidden rounded-full bg-[#EFECE5] dark:bg-[#2C2A38]">
                      {deck.counts.mastered > 0 && (
                        <div
                          className="h-full bg-[#257A64] dark:bg-[#6AD4B2]"
                          style={{ width: `${(deck.counts.mastered / total) * 100}%` }}
                        />
                      )}
                      {deck.counts.confident > 0 && (
                        <div
                          className="h-full bg-[#4E7EE6]"
                          style={{ width: `${(deck.counts.confident / total) * 100}%` }}
                        />
                      )}
                      {deck.counts.learning > 0 && (
                        <div
                          className="h-full bg-[#E09145]"
                          style={{ width: `${(deck.counts.learning / total) * 100}%` }}
                        />
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-[#6B716E] dark:text-[#9A96A8]">
                      <span>{deck.counts.mastered} mastered</span>
                      <span>{deck.counts.confident} confident</span>
                      <span>{deck.counts.learning} learning</span>
                      <span>{deck.counts.new} new</span>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#EFECE5] pt-4 dark:border-[#2C2A38]">
                    <button
                      type="button"
                      onClick={() => startReview(deck.name, deck.due > 0 ? 'due' : 'all')}
                      className="flex-1 rounded-xl bg-[#257A64] px-4 py-2 text-xs font-semibold text-white hover:bg-[#195847] dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
                    >
                      {deck.due > 0 ? `Review ${deck.due}` : 'Review deck'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReviewScope({ deckName: deck.name, filter: 'all' });
                        setSearchQuery('');
                        setMode('browse');
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#EAE5DA] px-3.5 py-2 text-xs font-medium text-[#4F5A56] hover:bg-[#F3EFE6] dark:border-[#363344] dark:text-[#C4C0CE] dark:hover:bg-[#2C2A38]"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Browse</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openNewCardEditor(deck.name, deck.courseId)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#EAE5DA] px-3 py-2 text-xs font-medium text-[#4F5A56] hover:bg-[#F3EFE6] dark:border-[#363344] dark:text-[#C4C0CE] dark:hover:bg-[#2C2A38]"
                      title="Add card to deck"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Color legend */}
          <div className="flex flex-wrap items-center gap-4 px-1 text-[11px] text-[#6B716E] dark:text-[#9A96A8]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#257A64] dark:bg-[#6AD4B2]" />
              Mastered
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#4E7EE6]" />
              Confident
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#E09145]" />
              Learning
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#EAE5DA] dark:bg-[#363344]" />
              New
            </span>
          </div>
        </>
      )}

      {renderEditorDrawer()}
    </div>
  );
};
