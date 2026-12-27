import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Moon,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { deleteAllUserData, updateUserOnboardingOrPreferences } from '../lib/db';
import {
  auth,
  deleteCurrentFirebaseAccount,
  formatAuthError,
  reauthenticateCurrentUser,
} from '../lib/firebase';
import type {
  Course,
  EducationLevel,
  Flashcard,
  LearningPreference,
  ThemeMode,
  UserProfile,
} from '../types/mindpath';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  profile: UserProfile;
  theme: ThemeMode;
  courses: Course[];
  flashcards: Flashcard[];
  onToggleTheme: () => void;
  onProfileUpdate: (updated: UserProfile) => void;
  onAccountDeleted: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  theme,
  courses,
  flashcards,
  onToggleTheme,
  onProfileUpdate,
  onAccountDeleted,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [educationLevel, setEducationLevel] = useState<EducationLevel>(profile.educationLevel);
  const [learningPreference, setLearningPreference] = useState<LearningPreference>(
    profile.learningPreference,
  );
  const [learningGoal, setLearningGoal] = useState(profile.learningGoal || '');
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(profile.dailyGoalMinutes || 20);
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);

  // Delete account modal state
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [confirmAck, setConfirmAck] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteStep, setDeleteStep] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedFlag(false);
    try {
      const updates = {
        displayName: displayName.trim() || profile.displayName,
        educationLevel,
        learningPreference,
        learningGoal: learningGoal.trim(),
        dailyGoalMinutes: Math.max(5, Math.min(480, dailyGoalMinutes)),
      };
      await updateUserOnboardingOrPreferences(profile.uid, updates);
      onProfileUpdate({ ...profile, ...updates });
      setSavedFlag(true);
    } finally {
      setSaving(false);
    }
  };

  const handleExportAllData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      profile,
      courses,
      flashcards,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'mindpath-study-export.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  const closeDeleteModal = () => {
    if (deleting) return;
    setShowDeleteModal(false);
    setConfirmAck(false);
    setConfirmText('');
    setDeleteError(null);
    setDeleteStep(null);
  };

  const handleDeleteAccount = async (useAlternateDomain = false) => {
    if (!confirmAck || confirmText.trim().toUpperCase() !== 'DELETE' || deleting) return;
    setDeleting(true);
    setDeleteError(null);

    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error('No active session found. Please sign in again.');
      }

      const lastSignInMs = currentUser.metadata.lastSignInTime
        ? new Date(currentUser.metadata.lastSignInTime).getTime()
        : 0;
      const needsReauth = useAlternateDomain || Date.now() - lastSignInMs > 4 * 60 * 1000;

      if (needsReauth) {
        setDeleteStep('Confirming your identity with Google...');
        await reauthenticateCurrentUser(useAlternateDomain);
      }

      setDeleteStep('Erasing your courses, flashcards, and study history...');
      await deleteAllUserData(profile.uid);

      setDeleteStep('Deleting your MindPath account...');
      await deleteCurrentFirebaseAccount();

      window.localStorage.removeItem('mindpath_theme');
      onAccountDeleted();
    } catch (err) {
      setDeleteError(formatAuthError(err));
    } finally {
      setDeleting(false);
      setDeleteStep(null);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#2F8F74] dark:text-[#6AD4B2]">
          Preferences
        </p>
        <h1 className="mt-1 font-display text-3xl font-medium tracking-tight text-[#2B2733] dark:text-[#F8F5EE]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[#6B716E] dark:text-[#A9A5B5]">
          Adjust how MindPath feels, looks, and paces your daily study sessions.
        </p>
      </div>

      {/* Daytime / Evening Visual Switcher */}
      <div className="card-figma p-6 dark:border-[#363344] dark:bg-[#272531]">
        <h2 className="font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
          Appearance
        </h2>
        <p className="mt-1 text-xs text-[#6B716E] dark:text-[#9A96A8]">
          Pick warm cream paper for daytime or cozy plum-charcoal for late-night review.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              if (theme === 'dark') onToggleTheme();
            }}
            className={`rounded-2xl border p-4 text-left transition-all ${
              theme === 'light'
                ? 'border-[#2F8F74] bg-[#FBF6EE] ring-2 ring-[#2F8F74]/20'
                : 'border-[#EAE5DA] bg-[#FBF6EE] opacity-80 hover:opacity-100 dark:border-[#363344]'
            }`}
          >
            <div className="flex items-center justify-between">
              <Sun className="h-4 w-4 text-[#E09145]" />
              {theme === 'light' && (
                <span className="rounded-full bg-[#2F8F74] px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                  Active
                </span>
              )}
            </div>
            <p className="mt-3 font-display text-base font-medium text-[#2B2733]">Daytime</p>
            <p className="text-[11px] text-[#6B716E]">Warm cream & forest teal</p>
          </button>

          <button
            type="button"
            onClick={() => {
              if (theme === 'light') onToggleTheme();
            }}
            className={`rounded-2xl border p-4 text-left transition-all ${
              theme === 'dark'
                ? 'border-[#6AD4B2] bg-[#1E1D25] ring-2 ring-[#6AD4B2]/25'
                : 'border-[#363344] bg-[#1E1D25] opacity-85 hover:opacity-100'
            }`}
          >
            <div className="flex items-center justify-between">
              <Moon className="h-4 w-4 text-[#B7A6F5]" />
              {theme === 'dark' && (
                <span className="rounded-full bg-[#6AD4B2] px-2 py-0.5 text-[10px] font-bold uppercase text-[#1C1B23]">
                  Active
                </span>
              )}
            </div>
            <p className="mt-3 font-display text-base font-medium text-[#F8F5EE]">Evening</p>
            <p className="text-[11px] text-[#A9A5B5]">Calm plum-charcoal & mint</p>
          </button>
        </div>
      </div>

      {/* Install MindPath App & Offline Study */}
      <PWAInstallButton variant="card" />

      {/* Study Profile Form */}
      <form
        onSubmit={(e) => void handleSave(e)}
        className="space-y-5 card-figma p-6 dark:border-[#363344] dark:bg-[#272531]"
      >
        <div>
          <h2 className="font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
            Study profile
          </h2>
          <p className="mt-0.5 text-xs text-[#6B716E] dark:text-[#9A96A8]">
            Tailors lesson depth, practice pacing, and daily recommendations.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-[#4F5A56] dark:text-[#C4C0CE]">
              Display name
            </label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3.5 py-2 text-sm text-[#2B2733] focus:border-[#2F8F74] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#4F5A56] dark:text-[#C4C0CE]">
              Daily study goal (minutes)
            </label>
            <input
              type="number"
              min={5}
              max={480}
              value={dailyGoalMinutes}
              onChange={(e) => setDailyGoalMinutes(Number(e.target.value) || 20)}
              className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3.5 py-2 text-sm text-[#2B2733] focus:border-[#2F8F74] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-[#4F5A56] dark:text-[#C4C0CE]">
              Education level
            </label>
            <select
              value={educationLevel}
              onChange={(e) => setEducationLevel(e.target.value as EducationLevel)}
              className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3.5 py-2 text-sm text-[#2B2733] focus:border-[#2F8F74] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
            >
              <option value="secondary">High School / Secondary</option>
              <option value="undergraduate">University / Undergraduate</option>
              <option value="postgraduate">Graduate / Professional</option>
              <option value="independent">Independent Self-Learner</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#4F5A56] dark:text-[#C4C0CE]">
              Preferred study style
            </label>
            <select
              value={learningPreference}
              onChange={(e) => setLearningPreference(e.target.value as LearningPreference)}
              className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3.5 py-2 text-sm text-[#2B2733] focus:border-[#2F8F74] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
            >
              <option value="balanced">Balanced (lessons + practice)</option>
              <option value="short_lessons">Short micro-lessons</option>
              <option value="detailed">Deep step-by-step explanations</option>
              <option value="practice_heavy">Practice-first active recall</option>
              <option value="visual">Visual concept diagrams</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#4F5A56] dark:text-[#C4C0CE]">
            Current learning goal
          </label>
          <input
            type="text"
            value={learningGoal}
            onChange={(e) => setLearningGoal(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3.5 py-2 text-sm text-[#2B2733] focus:border-[#2F8F74] focus:outline-none dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
          />
        </div>

        <div className="flex items-center justify-between pt-2">
          {savedFlag ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2F8F74] dark:text-[#6AD4B2]">
              <CheckCircle2 className="h-4 w-4" />
              <span>Saved</span>
            </span>
          ) : (
            <span />
          )}
          <button
            type="submit"
            disabled={saving}
            className="btn-teal px-5 py-2.5 text-xs"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>Save preferences</span>
          </button>
        </div>
      </form>

      {/* Export Study Archive */}
      <div className="flex flex-wrap items-center justify-between gap-4 card-figma p-6 dark:border-[#363344] dark:bg-[#272531]">
        <div>
          <h3 className="font-display text-lg font-medium text-[#2B2733] dark:text-[#F8F5EE]">
            Export study archive
          </h3>
          <p className="mt-0.5 text-xs text-[#6B716E] dark:text-[#9A96A8]">
            Download a JSON backup of your profile, courses, and flashcards.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportAllData}
          className="inline-flex items-center gap-2 rounded-xl border border-[#EAE5DA] px-4 py-2 text-xs font-medium text-[#2B2733] hover:bg-[#F3EFE6] dark:border-[#363344] dark:text-[#F8F5EE] dark:hover:bg-[#2C2A38]"
        >
          <Download className="h-4 w-4" />
          <span>Export JSON</span>
        </button>
      </div>

      {/* Danger Zone: Delete Account */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#F0C8BE] bg-[#FDEEE9]/70 p-6 dark:border-[#623934] dark:bg-[#332020]">
        <div className="max-w-md">
          <h3 className="flex items-center gap-2 font-display text-lg font-medium text-[#A44432] dark:text-[#F4ACA0]">
            <AlertTriangle className="h-4.5 w-4.5 shrink-0" />
            <span>Delete account</span>
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#7E382B] dark:text-[#E5B8B0]">
            Permanently remove your MindPath account and erase all courses, lessons, uploaded materials, flashcards, practice history, exam plans, and achievements. This cannot be undone.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowDeleteModal(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-[#C4533E] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#A44432]"
        >
          <Trash2 className="h-4 w-4" />
          <span>Delete account</span>
        </button>
      </div>

      {/* Delete Account Warning Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1B23]/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-[#F0C8BE] bg-white p-6 shadow-2xl dark:border-[#623934] dark:bg-[#272531]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 text-[#A44432] dark:text-[#F4ACA0]">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FDEEE9] dark:bg-[#3A2322]">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-medium">
                    Permanently delete account?
                  </h3>
                  <p className="text-xs text-[#6B716E] dark:text-[#9A96A8]">
                    This action is immediate and irreversible.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={closeDeleteModal}
                aria-label="Close delete account dialog"
                className="rounded-lg p-1 text-[#6B716E] hover:bg-[#F3EFE6] disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-[#F0C8BE] bg-[#FDEEE9] p-4 text-xs leading-relaxed text-[#7E382B] dark:border-[#623934] dark:bg-[#332020] dark:text-[#F0C6BE]">
              <p className="font-semibold">Everything below will be permanently erased:</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                <li>All courses, modules, lessons, and mastery history</li>
                <li>All uploaded study materials and extracted notes</li>
                <li>All practice questions, attempts, and flashcards</li>
                <li>All exam plans, mock reports, tutor chats, XP, and achievements</li>
              </ul>
              <p className="mt-2 font-medium">
                Tip: Export your JSON backup first if you want a personal copy.
              </p>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#2B2733] dark:text-[#EAE6DD]">
              <input
                type="checkbox"
                checked={confirmAck}
                disabled={deleting}
                onChange={(e) => setConfirmAck(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#C9C2B4] accent-[#C4533E]"
              />
              <span>
                I understand that deleting my account cannot be undone and all my MindPath data will be permanently lost.
              </span>
            </label>

            <div>
              <label className="block text-xs font-medium text-[#2B2733] dark:text-[#EAE6DD]">
                Type <span className="font-mono font-bold text-[#C4533E] dark:text-[#F4ACA0]">DELETE</span> to confirm
              </label>
              <input
                type="text"
                value={confirmText}
                disabled={deleting}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="DELETE"
                className="mt-1 w-full rounded-xl border border-[#EAE5DA] bg-[#FCFBF8] px-3.5 py-2 font-mono text-sm text-[#2B2733] dark:border-[#363344] dark:bg-[#1E1D25] dark:text-[#F8F5EE]"
              />
            </div>

            {deleteStep && (
              <div className="flex items-center gap-2 text-xs text-[#4F5A56] dark:text-[#C4C0CE]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2F8F74] dark:text-[#6AD4B2]" />
                <span>{deleteStep}</span>
              </div>
            )}

            {deleteError && (
              <div className="space-y-2 rounded-xl border border-[#F0C8BE] bg-[#FDEEE9] p-3 text-xs text-[#A44432] dark:border-[#623934] dark:bg-[#3A2322] dark:text-[#F4ACA0]">
                <p>{deleteError}</p>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDeleteAccount(true)}
                  className="font-semibold underline"
                >
                  Re-verify via alternate Google Sign-In (web.app)
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={closeDeleteModal}
                className="rounded-xl border border-[#EAE5DA] px-4 py-2 text-xs font-medium text-[#4F5A56] hover:bg-[#F3EFE6] disabled:opacity-50 dark:border-[#363344] dark:text-[#C4C0CE]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!confirmAck || confirmText.trim().toUpperCase() !== 'DELETE' || deleting}
                onClick={() => void handleDeleteAccount(false)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#C4533E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#A44432] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{deleting ? 'Deleting...' : 'Delete permanently'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
