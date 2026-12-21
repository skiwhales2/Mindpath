import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { AchievementsView } from './components/AchievementsView';
import { AppShell } from './components/AppShell';
import { CoursesView } from './components/CoursesView';
import { CreateCourseModal } from './components/CreateCourseModal';
import { DashboardView } from './components/DashboardView';
import { FlashcardsView } from './components/FlashcardsView';
import { MaterialsView } from './components/MaterialsView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OnboardingModal } from './components/OnboardingModal';
import { PlannerView } from './components/PlannerView';
import { PracticeView } from './components/PracticeView';
import { ProgressView } from './components/ProgressView';
import { SettingsView } from './components/SettingsView';
import { SignInView } from './components/SignInView';
import { TutorPanel } from './components/TutorPanel';
import {
  initNativeShell,
  registerAndroidBackButton,
  syncNativeStatusBar,
} from './lib/native';
import {
  clearOfflineSnapshot,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
} from './lib/offlineCache';
import {
  awardStudyXpAndStreak,
  getOrCreateUserProfile,
  loadAllWorkspaceData,
  seedSampleCourseIfNeeded,
  unlockAchievementIfNew,
  updateUserOnboardingOrPreferences,
} from './lib/db';
import {
  auth,
  formatAuthError,
  signInWithGoogle,
  signInWithGoogleAlternateDomain,
  signOutUser,
  testConnection,
} from './lib/firebase';
import { ACHIEVEMENT_CATALOG, composeAdaptiveRecommendations } from './lib/mastery';
import type {
  AchievementRecord,
  Course,
  ExamPlan,
  Exercise,
  Flashcard,
  KnowledgeComponent,
  LessonContent,
  NavSection,
  PracticeAttempt,
  StudyMaterial,
  ThemeMode,
  TutorMode,
  TutorThread,
  UserProfile,
} from './types/mindpath';

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = window.localStorage.getItem('mindpath_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  // Core Workspace State
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [kcsByCourse, setKcsByCourse] = useState<Record<string, KnowledgeComponent[]>>({});
  const [lessonsByCourse, setLessonsByCourse] = useState<
    Record<string, Record<string, LessonContent>>
  >({});
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [attempts, setAttempts] = useState<PracticeAttempt[]>([]);
  const [examPlans, setExamPlans] = useState<ExamPlan[]>([]);
  const [tutorThreads, setTutorThreads] = useState<TutorThread[]>([]);
  const [achievements, setAchievements] = useState<AchievementRecord[]>([]);
  const [usingOfflineCache, setUsingOfflineCache] = useState(false);

  // Navigation & Modal State
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [practiceTarget, setPracticeTarget] = useState<{
    courseId: string | null;
    kcId: string | null;
  }>({ courseId: null, kcId: null });
  const [createCourseModal, setCreateCourseModal] = useState<{
    open: boolean;
    preselectedMaterialIds: string[];
  }>({ open: false, preselectedMaterialIds: [] });
  const [tutorDrawer, setTutorDrawer] = useState<{
    open: boolean;
    context: {
      courseId?: string;
      lessonId?: string;
      kcId?: string;
      initialMode?: TutorMode;
      initialDraft?: string;
      draftNonce?: number;
    } | null;
  }>({ open: false, context: null });

  // Sync Tailwind .dark class on root html element + Android status bar color
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('mindpath_theme', theme);
    void syncNativeStatusBar(theme);
  }, [theme]);

  // Hide native Capacitor splash screen once app shell mounts
  useEffect(() => {
    void initNativeShell(theme);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applySnapshot = useCallback(
    (snap: NonNullable<ReturnType<typeof loadOfflineSnapshot>>) => {
      setProfile(snap.profile);
      setMaterials(snap.materials);
      setCourses(snap.courses);
      setKcsByCourse(snap.kcsByCourse);
      setLessonsByCourse(snap.lessonsByCourse);
      setExercises(snap.exercises);
      setFlashcards(snap.flashcards);
      setAttempts(snap.attempts);
      setExamPlans(snap.examPlans);
      setTutorThreads(snap.tutorThreads);
      setAchievements(snap.achievements);
    },
    [],
  );

  const hydrateUserWorkspace = useCallback(
    async (user: User) => {
      setWorkspaceLoading(true);
      setWorkspaceError(null);

      // Immediate offline launch using cached lessons & flashcards when offline
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const cached = loadOfflineSnapshot(user.uid);
        if (cached) {
          applySnapshot(cached);
          setUsingOfflineCache(true);
          setWorkspaceLoading(false);
          return;
        }
        setWorkspaceError(
          'You’re offline and no cached lessons were found on this device yet. Connect once to sync your courses.',
        );
        setWorkspaceLoading(false);
        return;
      }

      try {
        await testConnection();
        const userProfile = await getOrCreateUserProfile({
          uid: user.uid,
          displayName: user.displayName || 'MindPath Learner',
          email: user.email,
          defaultTheme:
            window.localStorage.getItem('mindpath_theme') === 'dark' ? 'dark' : 'light',
        });

        if (userProfile.themePreference === 'dark' || userProfile.themePreference === 'light') {
          setTheme(userProfile.themePreference);
        }

        const seededNow = await seedSampleCourseIfNeeded(userProfile);
        const finalProfile = seededNow ? { ...userProfile, seededSample: true } : userProfile;
        setProfile(finalProfile);

        const data = await loadAllWorkspaceData(user.uid);
        setMaterials(data.materials);
        setCourses(data.courses);
        setKcsByCourse(data.kcsByCourse);
        setLessonsByCourse(data.lessonsByCourse);
        setExercises(data.exercises);
        setFlashcards(data.flashcards);
        setAttempts(data.attempts);
        setExamPlans(data.examPlans);
        setTutorThreads(data.tutorThreads);
        setAchievements(data.achievements);
        setUsingOfflineCache(false);

        saveOfflineSnapshot(user.uid, {
          profile: finalProfile,
          materials: data.materials,
          courses: data.courses,
          kcsByCourse: data.kcsByCourse,
          lessonsByCourse: data.lessonsByCourse,
          exercises: data.exercises,
          flashcards: data.flashcards,
          attempts: data.attempts,
          examPlans: data.examPlans,
          tutorThreads: data.tutorThreads,
          achievements: data.achievements,
        });
      } catch (err) {
        const cached = loadOfflineSnapshot(user.uid);
        if (cached) {
          applySnapshot(cached);
          setUsingOfflineCache(true);
        } else {
          setWorkspaceError(
            err instanceof Error ? err.message : 'Unable to load your MindPath workspace.',
          );
        }
      } finally {
        setWorkspaceLoading(false);
      }
    },
    [applySnapshot],
  );

  // Keep local offline cache fresh after online study updates
  useEffect(() => {
    if (!profile || usingOfflineCache) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const timer = window.setTimeout(() => {
      saveOfflineSnapshot(profile.uid, {
        profile,
        materials,
        courses,
        kcsByCourse,
        lessonsByCourse,
        exercises,
        flashcards,
        attempts,
        examPlans,
        tutorThreads,
        achievements,
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    profile,
    materials,
    courses,
    kcsByCourse,
    lessonsByCourse,
    exercises,
    flashcards,
    attempts,
    examPlans,
    tutorThreads,
    achievements,
    usingOfflineCache,
  ]);

  // Refresh workspace automatically when reconnecting after offline fallback
  useEffect(() => {
    const handleOnline = () => {
      if (firebaseUser && usingOfflineCache) {
        void hydrateUserWorkspace(firebaseUser);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [firebaseUser, usingOfflineCache, hydrateUserWorkspace]);

  // Android hardware back button navigates up inside MindPath before exiting
  useEffect(() => {
    return registerAndroidBackButton(() => {
      if (tutorDrawer.open) {
        setTutorDrawer({ open: false, context: null });
        return true;
      }
      if (createCourseModal.open) {
        setCreateCourseModal({ open: false, preselectedMaterialIds: [] });
        return true;
      }
      if (activeNav === 'courses' && selectedLessonId) {
        setSelectedLessonId(null);
        return true;
      }
      if (activeNav === 'courses' && selectedCourseId) {
        setSelectedCourseId(null);
        return true;
      }
      if (activeNav !== 'dashboard') {
        setActiveNav('dashboard');
        return true;
      }
      return false;
    });
  }, [tutorDrawer.open, createCourseModal.open, activeNav, selectedLessonId, selectedCourseId]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        void hydrateUserWorkspace(user);
      } else {
        setProfile(null);
        setCourses([]);
        setMaterials([]);
        setKcsByCourse({});
        setLessonsByCourse({});
        setExercises([]);
        setFlashcards([]);
        setAttempts([]);
        setExamPlans([]);
        setTutorThreads([]);
        setAchievements([]);
      }
    });
    return () => unsub();
  }, [hydrateUserWorkspace]);

  const handleToggleTheme = async () => {
    const nextTheme: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    if (profile) {
      setProfile({ ...profile, themePreference: nextTheme });
      await updateUserOnboardingOrPreferences(profile.uid, { themePreference: nextTheme }).catch(
        () => undefined,
      );
    }
  };

  const handleSignIn = async (useAlternateDomain = false) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      if (useAlternateDomain) {
        await signInWithGoogleAlternateDomain();
      } else {
        await signInWithGoogle();
      }
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const resetWorkspaceNavigation = () => {
    setActiveNav('dashboard');
    setSelectedCourseId(null);
    setSelectedLessonId(null);
  };

  const handleSignOut = async () => {
    await signOutUser();
    resetWorkspaceNavigation();
  };

  const handleAccountDeleted = () => {
    if (profile?.uid) clearOfflineSnapshot(profile.uid);
    resetWorkspaceNavigation();
    setProfile(null);
    setFirebaseUser(null);
    setAuthError(null);
    setUsingOfflineCache(false);
  };

  const handleAwardXp = async (xpDelta: number) => {
    if (!profile) return;
    const updated = await awardStudyXpAndStreak(profile.uid, profile, xpDelta);
    setProfile((prev) => (prev ? { ...prev, ...updated } : null));
  };

  const handleCheckAchievements = async (overrides?: {
    completedLessonsCount?: number;
    totalReviewsCount?: number;
    completedMockCount?: number;
    masteredCount?: number;
    explainHighScoresCount?: number;
  }) => {
    if (!profile) return;
    const existingKeys = new Set(achievements.map((a) => a.key));

    const completedLessons =
      overrides?.completedLessonsCount ??
      Object.values(lessonsByCourse).reduce(
        (sum, map) => sum + Object.values(map).filter((l) => l.completed).length,
        0,
      );
    const masteredCount =
      overrides?.masteredCount ??
      Object.values(kcsByCourse)
        .flat()
        .filter((k) => k.masteryStatus === 'mastered').length;
    const totalMocks =
      overrides?.completedMockCount ??
      examPlans.reduce((sum, p) => sum + p.mockReports.length, 0);
    const explainHighCount =
      overrides?.explainHighScoresCount ??
      attempts.filter((a) => a.exerciseType.includes('explain_it') && a.score >= 70).length;

    const checks: Array<{ key: string; met: boolean }> = [
      { key: 'first_lesson', met: completedLessons >= 1 },
      { key: 'five_lessons', met: completedLessons >= 5 },
      { key: 'flashcard_25', met: (overrides?.totalReviewsCount ?? 0) >= 25 },
      { key: 'streak_3', met: profile.streakDays >= 3 },
      { key: 'kc_master_3', met: masteredCount >= 3 },
      { key: 'exam_ready', met: totalMocks >= 1 },
      { key: 'deep_thinker', met: explainHighCount >= 3 },
    ];

    const newlyEarned: AchievementRecord[] = [];
    for (const chk of checks) {
      if (!chk.met || existingKeys.has(chk.key)) continue;
      const spec = ACHIEVEMENT_CATALOG.find((a) => a.key === chk.key);
      if (!spec) continue;
      const earned = await unlockAchievementIfNew(profile.uid, existingKeys, spec);
      if (earned) {
        existingKeys.add(chk.key);
        newlyEarned.push(earned);
      }
    }
    if (newlyEarned.length > 0) {
      setAchievements((prev) => [...newlyEarned, ...prev]);
    }
  };

  const recommendations = useMemo(
    () => composeAdaptiveRecommendations(courses, kcsByCourse),
    [courses, kcsByCourse],
  );

  const dueFlashcardsCount = useMemo(() => {
    const now = Date.now();
    return flashcards.filter(
      (c) => !c.nextReviewAt || new Date(c.nextReviewAt).getTime() <= now,
    ).length;
  }, [flashcards]);

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F6F1] dark:bg-[#17161C]">
        <Loader2 className="h-6 w-6 animate-spin text-[#257A64] dark:text-[#5CC9A7]" />
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <SignInView
        theme={theme}
        onToggleTheme={() => void handleToggleTheme()}
        onSignIn={() => void handleSignIn(false)}
        onSignInAlternate={() => void handleSignIn(true)}
        loading={signingIn}
        error={authError}
      />
    );
  }

  if (workspaceLoading || !profile) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F8F6F1] px-4 text-center dark:bg-[#17161C]">
        {workspaceError ? (
          <div className="max-w-md rounded-3xl border border-[#F0C8BE] bg-white p-7 dark:border-[#623934] dark:bg-[#24222D]">
            <h2 className="font-display text-xl font-medium text-[#A44432] dark:text-[#F4ACA0]">
              Unable to connect workspace
            </h2>
            <p className="mt-2 text-xs text-[#4F5A56] dark:text-[#C4C0CE]">{workspaceError}</p>
            <button
              type="button"
              onClick={() => void hydrateUserWorkspace(firebaseUser)}
              className="mt-4 rounded-xl bg-[#257A64] px-5 py-2 text-xs font-semibold text-white dark:bg-[#5CC9A7] dark:text-[#17161C]"
            >
              Retry connection
            </button>
          </div>
        ) : (
          <>
            <Loader2 className="h-7 w-7 animate-spin text-[#257A64] dark:text-[#5CC9A7]" />
            <p className="text-sm text-[#6B716E] dark:text-[#A9A5B5]">
              Opening your study space...
            </p>
          </>
        )}
      </div>
    );
  }

  const openCourse = (courseId: string) => {
    setSelectedCourseId(courseId);
    setSelectedLessonId(null);
    setActiveNav('courses');
  };

  const startPractice = (courseId: string, kcId?: string) => {
    setPracticeTarget({ courseId, kcId: kcId || null });
    setActiveNav('practice');
  };

  return (
    <>
      <AppShell
        activeNav={activeNav}
        onNavigate={(section) => setActiveNav(section)}
        profile={profile}
        theme={theme}
        onToggleTheme={() => void handleToggleTheme()}
        onSignOut={() => void handleSignOut()}
        onQuickCreateCourse={() =>
          setCreateCourseModal({ open: true, preselectedMaterialIds: [] })
        }
        onOpenTutorDrawer={() => {
          const activeCourseId = selectedCourseId || courses[0]?.id;
          const activeCourseLesson =
            activeCourseId && selectedLessonId
              ? lessonsByCourse[activeCourseId]?.[selectedLessonId]
              : undefined;
          setTutorDrawer({
            open: true,
            context: {
              courseId: activeCourseId,
              lessonId: activeNav === 'courses' && selectedLessonId ? selectedLessonId : undefined,
              kcId: activeCourseLesson?.kcIds?.[0],
            },
          });
        }}
        dueFlashcardsCount={dueFlashcardsCount}
      >
        {activeNav === 'dashboard' && (
          <DashboardView
            profile={profile}
            courses={courses}
            kcsByCourse={kcsByCourse}
            lessonsByCourse={lessonsByCourse}
            flashcards={flashcards}
            examPlans={examPlans}
            recommendations={recommendations}
            onOpenCourse={openCourse}
            onStartPractice={startPractice}
            onNavigate={setActiveNav}
            onOpenCreateCourse={() =>
              setCreateCourseModal({ open: true, preselectedMaterialIds: [] })
            }
            theme={theme}
            onToggleTheme={() => void handleToggleTheme()}
          />
        )}

        {activeNav === 'courses' && (
          <CoursesView
            uid={profile.uid}
            profile={profile}
            courses={courses}
            materials={materials}
            kcsByCourse={kcsByCourse}
            lessonsByCourse={lessonsByCourse}
            selectedCourseId={selectedCourseId}
            onSelectCourse={(cId) => {
              setSelectedCourseId(cId);
              setSelectedLessonId(null);
            }}
            selectedLessonId={selectedLessonId}
            onSelectLesson={setSelectedLessonId}
            onCoursesChange={setCourses}
            onLessonsChange={setLessonsByCourse}
            onOpenCreateCourse={() =>
              setCreateCourseModal({ open: true, preselectedMaterialIds: [] })
            }
            onStartPractice={startPractice}
            onOpenTutorWithContext={(ctx) => setTutorDrawer({ open: true, context: ctx })}
            onAwardXp={handleAwardXp}
            onCheckAchievements={handleCheckAchievements}
            onOpenPlanner={() => setActiveNav('planner')}
          />
        )}

        {activeNav === 'practice' && (
          <PracticeView
            uid={profile.uid}
            profile={profile}
            courses={courses}
            materials={materials}
            kcsByCourse={kcsByCourse}
            exercises={exercises}
            recommendations={recommendations}
            initialCourseId={practiceTarget.courseId}
            initialKcId={practiceTarget.kcId}
            onExercisesChange={setExercises}
            onFlashcardsChange={setFlashcards}
            onKcsChange={setKcsByCourse}
            onAttemptsChange={setAttempts}
            onAwardXp={handleAwardXp}
            onCheckAchievements={handleCheckAchievements}
            onOpenTutorWithContext={(ctx) => setTutorDrawer({ open: true, context: ctx })}
            onOpenCourse={openCourse}
          />
        )}

        {activeNav === 'flashcards' && (
          <FlashcardsView
            uid={profile.uid}
            courses={courses}
            kcsByCourse={kcsByCourse}
            flashcards={flashcards}
            onFlashcardsChange={setFlashcards}
            onAwardXp={handleAwardXp}
            onCheckAchievements={handleCheckAchievements}
            streakDays={profile.streakDays}
            xp={profile.xp}
            onStartPractice={startPractice}
          />
        )}

        {activeNav === 'planner' && (
          <PlannerView
            uid={profile.uid}
            profile={profile}
            courses={courses}
            materials={materials}
            kcsByCourse={kcsByCourse}
            examPlans={examPlans}
            onExamPlansChange={setExamPlans}
            onKcsChange={setKcsByCourse}
            onAttemptsChange={setAttempts}
            onAwardXp={handleAwardXp}
            onCheckAchievements={handleCheckAchievements}
            onStartPractice={startPractice}
          />
        )}

        {activeNav === 'tutor' && (
          <TutorPanel
            uid={profile.uid}
            courses={courses}
            materials={materials}
            kcsByCourse={kcsByCourse}
            lessonsByCourse={lessonsByCourse}
            tutorThreads={tutorThreads}
            initialContext={{
              courseId: selectedCourseId || courses[0]?.id,
              lessonId: selectedLessonId || undefined,
            }}
            onThreadsChange={setTutorThreads}
            onExercisesChange={setExercises}
            onNavigateToPractice={startPractice}
          />
        )}

        {activeNav === 'progress' && (
          <ProgressView
            courses={courses}
            kcsByCourse={kcsByCourse}
            attempts={attempts}
            flashcards={flashcards}
            onStartPractice={startPractice}
          />
        )}

        {activeNav === 'achievements' && (
          <AchievementsView profile={profile} achievements={achievements} />
        )}

        {activeNav === 'materials' && (
          <MaterialsView
            uid={profile.uid}
            materials={materials}
            onMaterialsChange={setMaterials}
            onBuildCourseFromMaterials={(matIds) =>
              setCreateCourseModal({ open: true, preselectedMaterialIds: matIds })
            }
          />
        )}

        {activeNav === 'settings' && (
          <SettingsView
            profile={profile}
            theme={theme}
            courses={courses}
            flashcards={flashcards}
            onToggleTheme={() => void handleToggleTheme()}
            onProfileUpdate={setProfile}
            onAccountDeleted={handleAccountDeleted}
          />
        )}
      </AppShell>

      {/* Skippable First-Time Onboarding */}
      {!profile.onboardingCompleted && (
        <OnboardingModal
          profile={profile}
          theme={theme}
          onToggleTheme={() => void handleToggleTheme()}
          onComplete={async (updates) => {
            await updateUserOnboardingOrPreferences(profile.uid, updates);
            setProfile((prev) => (prev ? { ...prev, ...updates } : null));
          }}
          onSkip={async () => {
            await updateUserOnboardingOrPreferences(profile.uid, {
              onboardingCompleted: true,
            });
            setProfile((prev) => (prev ? { ...prev, onboardingCompleted: true } : null));
          }}
        />
      )}

      {/* Course Creation Modal */}
      {createCourseModal.open && (
        <CreateCourseModal
          uid={profile.uid}
          profile={profile}
          materials={materials}
          preselectedMaterialIds={createCourseModal.preselectedMaterialIds}
          onMaterialCreated={(mat) => setMaterials((prev) => [mat, ...prev])}
          onClose={() => setCreateCourseModal({ open: false, preselectedMaterialIds: [] })}
          onCourseCreated={(course, kcs) => {
            setCourses((prev) => [course, ...prev]);
            setKcsByCourse((prev) => ({ ...prev, [course.id]: kcs }));
            setCreateCourseModal({ open: false, preselectedMaterialIds: [] });
            setSelectedCourseId(course.id);
            setActiveNav('courses');
          }}
        />
      )}

      {/* Contextual Slide-Over AI Tutor Drawer */}
      {tutorDrawer.open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-[#17161C]/50 backdrop-blur-xs"
            onClick={() => setTutorDrawer({ open: false, context: null })}
          />
          <div className="relative z-10 flex h-full w-full max-w-lg flex-col border-l border-[#E7E2D8] bg-[#FCFBF8] shadow-2xl dark:border-[#343242] dark:bg-[#1E1D25]">
            <TutorPanel
              uid={profile.uid}
              isDrawer
              onCloseDrawer={() => setTutorDrawer({ open: false, context: null })}
              courses={courses}
              materials={materials}
              kcsByCourse={kcsByCourse}
              lessonsByCourse={lessonsByCourse}
              tutorThreads={tutorThreads}
              initialContext={tutorDrawer.context}
              onThreadsChange={setTutorThreads}
              onExercisesChange={setExercises}
              onNavigateToPractice={(cId, kId) => {
                setTutorDrawer({ open: false, context: null });
                startPractice(cId, kId);
              }}
            />
          </div>
        </div>
      )}

      {/* Non-intrusive offline / cached study mode indicator */}
      <OfflineIndicator usingCache={usingOfflineCache} />
    </>
  );
}
