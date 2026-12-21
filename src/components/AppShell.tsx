import React, { useState } from 'react';
import {
  Award,
  BookOpen,
  CalendarDays,
  Flame,
  Folder,
  Home,
  Layers,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Plus,
  Settings,
  Sparkles,
  Sun,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import type { NavSection, ThemeMode, UserProfile } from '../types/mindpath';
import { MindPathLogo } from './MindPathLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface AppShellProps {
  activeNav: NavSection;
  onNavigate: (section: NavSection) => void;
  profile: UserProfile;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onSignOut: () => void;
  onQuickCreateCourse: () => void;
  onOpenTutorDrawer: () => void;
  dueFlashcardsCount: number;
  hideFloatingTutor?: boolean;
  children: React.ReactNode;
}

const PRIMARY_NAV: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Home', icon: Home },
  { id: 'courses', label: 'Courses', icon: BookOpen },
  { id: 'materials', label: 'Materials', icon: Folder },
  { id: 'practice', label: 'Practice', icon: Target },
  { id: 'flashcards', label: 'Flashcards', icon: Layers },
  { id: 'planner', label: 'Exams', icon: CalendarDays },
  { id: 'tutor', label: 'Tutor', icon: Sparkles },
  { id: 'progress', label: 'Progress', icon: TrendingUp },
  { id: 'achievements', label: 'Achievements', icon: Award },
];

function getInitials(name: string): string {
  const parts = (name || 'M').trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

export const AppShell: React.FC<AppShellProps> = ({
  activeNav,
  onNavigate,
  profile,
  theme,
  onToggleTheme,
  onSignOut,
  onQuickCreateCourse,
  onOpenTutorDrawer,
  dueFlashcardsCount,
  hideFloatingTutor = false,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSelectNav = (id: NavSection) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  const firstName = (profile.displayName || 'there').trim().split(/\s+/)[0];
  const initials = getInitials(profile.displayName);

  return (
    <div className="flex min-h-screen bg-[#FAF8F4] text-[#1F2421] transition-colors dark:bg-[#1C1B23] dark:text-[#F4F1EB]">
      {/* Persistent Desktop Sidebar — exact Figma proportions & warmth */}
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r border-[#EAE5DA] bg-[#F8F5EE] px-4 py-5 lg:flex dark:border-[#2F2D3C] dark:bg-[#201F29]">
        <div className="flex shrink-0 flex-col gap-4">
          <div className="flex items-center justify-between px-1.5">
            <button
              type="button"
              onClick={() => handleSelectNav('dashboard')}
              className="focus:outline-none"
            >
              <MindPathLogo size="md" />
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to daytime theme' : 'Switch to evening theme'}
              title={theme === 'dark' ? 'Daytime mode' : 'Evening mode'}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#6B716C] transition-colors hover:bg-[#ECE7DC] hover:text-[#1F2421] dark:text-[#A6A2B5] dark:hover:bg-[#2E2C3B] dark:hover:text-[#F4F1EB]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onOpenTutorDrawer}
              className="btn-teal w-full py-2.5 px-4 text-[14px]"
            >
              <Sparkles className="h-4 w-4" />
              <span>Ask your tutor</span>
            </button>
            <button
              type="button"
              onClick={onQuickCreateCourse}
              className="flex w-full items-center gap-1.5 rounded-xl px-2.5 py-1 text-[13.5px] font-semibold text-[#257A64] transition-colors hover:bg-[#E3F1EC] dark:text-[#6AD4B2] dark:hover:bg-[#1F3631]"
            >
              <Plus className="h-4 w-4" />
              <span>New course</span>
            </button>
          </div>
        </div>

        {/* Navigation Links */}
        <nav
          className="mt-4 flex-1 space-y-0.5 overflow-y-auto pr-0.5"
          aria-label="Primary navigation"
        >
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-[14px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#DDF0E9] font-semibold text-[#195847] dark:bg-[#1F3A33] dark:text-[#7CE0BF]'
                    : 'text-[#4F5650] hover:bg-[#EFEAE0] hover:text-[#1F2421] dark:text-[#B6B2C3] dark:hover:bg-[#2C2A39] dark:hover:text-[#F4F1EB]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className={`h-[17px] w-[17px] shrink-0 ${active ? 'text-[#1D6452] dark:text-[#6AD4B2]' : ''}`} />
                  <span>{item.label}</span>
                </span>
                {item.id === 'flashcards' && dueFlashcardsCount > 0 && (
                  <span className="rounded-full bg-[#E5984B] px-2 py-0.5 font-mono text-[11px] font-bold leading-none tabular-nums text-white dark:bg-[#E5984B] dark:text-[#231507]">
                    {dueFlashcardsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Pinned Bottom: Streak Rhythm Card + Settings + Stacked Profile & Log out Pill */}
        <div className="mt-3 shrink-0 space-y-2 pt-2">
          <div className="rounded-2xl border border-[#F2D3B0] bg-[#FDEBD5] px-3.5 py-2.5 dark:border-[#4D3B2B] dark:bg-[#33271D]">
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/80 text-[#E09145] shadow-2xs dark:bg-[#463425] dark:text-[#F2A65A]">
                <Flame className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="truncate text-[12.5px] font-semibold text-[#4B3014] dark:text-[#F9E1C8]">
                  {profile.streakDays > 0 ? `${profile.streakDays}-day rhythm` : 'Your streak starts today'}
                </div>
                <div className="truncate text-[11px] text-[#8A5D31] dark:text-[#CCA680]">
                  {profile.streakDays > 0
                    ? `Lovely consistency, ${firstName}`
                    : 'One small step is enough'}
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleSelectNav('settings')}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-[14px] font-medium transition-colors ${
              activeNav === 'settings'
                ? 'bg-[#DDF0E9] font-semibold text-[#195847] dark:bg-[#1F3A33] dark:text-[#7CE0BF]'
                : 'text-[#4F5650] hover:bg-[#EFEAE0] hover:text-[#1F2421] dark:text-[#B6B2C3] dark:hover:bg-[#2C2A39] dark:hover:text-[#F4F1EB]'
            }`}
          >
            <Settings className="h-[17px] w-[17px] shrink-0" />
            <span>Settings</span>
          </button>

          {/* Cleanly Stacked Profile + Full-Width Figma Pill Log out Button (Zero Overlap) */}
          <div className="space-y-2 border-t border-[#E6DFD2] pt-3 dark:border-[#323041]">
            <div className="flex items-center gap-2.5 px-1">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#ECE8FB] text-[12px] font-semibold text-[#5E4FB3] dark:bg-[#312D48] dark:text-[#C2B9F6]">
                {initials}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] font-semibold text-[#1F2421] dark:text-[#F4F1EB]">
                  {profile.displayName}
                </div>
                <div className="truncate font-mono text-[10.5px] tabular-nums text-[#7C827D] dark:text-[#9F9BB0]">
                  Level {profile.level} · {profile.xp.toLocaleString()} XP
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              aria-label="Log out"
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#DFD8CB] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#474E49] shadow-[0_1.5px_0_#DFD8CB] transition-all hover:border-[#E5B8B8] hover:bg-[#FDF2F2] hover:text-[#B44141] hover:shadow-[0_1.5px_0_#E5B8B8] active:translate-y-[1px] dark:border-[#403D50] dark:bg-[#2B2938] dark:text-[#DCD8E6] dark:shadow-[0_1.5px_0_#17161E] dark:hover:border-[#6B3232] dark:hover:bg-[#3A2024] dark:hover:text-[#F5A8A8]"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              <span>Log out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Workspace Canvas */}
      <div className="flex min-w-0 flex-1 flex-col pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">
        {/* Mobile Top Bar matching Mobile_web___Home */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[#EAE5DA] bg-[#FAF8F4]/95 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 backdrop-blur-xs lg:hidden dark:border-[#2F2D3C] dark:bg-[#1C1B23]/95">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#1F2421] hover:bg-[#EFEAE0] dark:text-[#F4F1EB] dark:hover:bg-[#2C2A39]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button type="button" onClick={() => handleSelectNav('dashboard')} className="shrink-0">
              <MindPathLogo size="sm" />
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-[#F2D3B0] bg-[#FDEBD5] px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-[#8A511B] dark:border-[#533D29] dark:bg-[#35281E] dark:text-[#F2A65A]">
              <Flame className="h-3.5 w-3.5" />
              {profile.streakDays}
            </span>
            <button
              type="button"
              onClick={() => handleSelectNav('settings')}
              aria-label="Open settings"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[#F2D3B0] bg-[#FDEBD5] text-xs font-bold text-[#7A4718] dark:border-[#533D29] dark:bg-[#35281E] dark:text-[#F2A65A]"
            >
              {initials}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1140px] flex-1 px-4 py-5 sm:px-8 sm:py-8">
          {children}
        </main>
      </div>

      {/* Floating Bottom-Right "Ask tutor" Pill — Desktop & Mobile matching Figma Home */}
      {activeNav !== 'tutor' && !hideFloatingTutor && (
        <button
          type="button"
          onClick={onOpenTutorDrawer}
          className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-20 inline-flex items-center gap-2 rounded-full bg-[#257A64] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_6px_18px_rgba(31,36,33,0.18)] transition-all hover:scale-[1.03] lg:bottom-6 lg:right-6 lg:bg-[#1F2421] lg:px-5 lg:py-3 lg:text-white lg:hover:bg-[#2E3531] dark:bg-[#6AD4B2] dark:text-[#132620] lg:dark:bg-[#FAF8F4] lg:dark:text-[#1C1B23] lg:dark:hover:bg-white"
        >
          <MessageCircle className="h-4 w-4 text-white lg:text-[#6AD4B2] dark:text-[#132620] lg:dark:text-[#257A64]" />
          <span>Ask tutor</span>
        </button>
      )}

      {/* Mobile Slide-Over Menu matching Mobile_web___Menu */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#17161C]/45 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 flex h-full w-[82vw] max-w-[310px] flex-col rounded-r-[28px] bg-[#FAF8F4] shadow-2xl dark:bg-[#201F29]">
            <div className="flex shrink-0 items-center justify-between px-5 pt-5 pb-3">
              <MindPathLogo size="md" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F0EBE1] text-[#5F6761] dark:bg-[#2E2C3B] dark:text-[#D5D1C8]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 pb-4">
              {/* Profile Card */}
              <div className="mt-2 flex items-center justify-between gap-2 rounded-2xl border border-[#EAE5DA] bg-white p-3 dark:border-[#363344] dark:bg-[#272531]">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FDEBD5] text-xs font-bold text-[#8A511B] dark:bg-[#3B2E24] dark:text-[#F2A65A]">
                    {initials}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[#1F2421] dark:text-[#F4F1EB]">
                      {profile.displayName}
                    </div>
                    <div className="truncate font-mono text-[11px] tabular-nums text-[#7C827D] dark:text-[#9F9BB0]">
                      Level {profile.level} · {profile.xp.toLocaleString()} XP
                    </div>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FDEBD5] px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[#8A511B] dark:bg-[#3B2E24] dark:text-[#F2A65A]">
                  <Flame className="h-3 w-3" />
                  {profile.streakDays}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onQuickCreateCourse();
                }}
                className="btn-teal mt-3.5 w-full py-2.5 text-sm"
              >
                <Plus className="h-4 w-4" />
                <span>New course</span>
              </button>

              <nav className="mt-4 space-y-0.5">
                {[...PRIMARY_NAV, { id: 'settings' as const, label: 'Settings', icon: Settings }].map(
                  (item) => {
                    const Icon = item.icon;
                    const active = activeNav === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectNav(item.id)}
                        className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-[14.5px] font-medium ${
                          active
                            ? 'bg-[#DDF0E9] font-semibold text-[#195847] dark:bg-[#1F3A33] dark:text-[#7CE0BF]'
                            : 'text-[#3D4540] hover:bg-[#EFEAE0] dark:text-[#D5D1C8] dark:hover:bg-[#2C2A39]'
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon className="h-[18px] w-[18px] shrink-0" />
                          <span>{item.label}</span>
                        </span>
                        {item.id === 'flashcards' && dueFlashcardsCount > 0 && (
                          <span className="rounded-full bg-[#FDEBD5] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide tabular-nums text-[#8A511B] dark:bg-[#3B2E24] dark:text-[#F2A65A]">
                            {dueFlashcardsCount} due
                          </span>
                        )}
                      </button>
                    );
                  },
                )}
              </nav>
            </div>

            {/* Pinned Non-Overlapping Footer */}
            <div className="shrink-0 space-y-2 border-t border-[#EAE5DA] bg-[#F8F5EE] px-5 pt-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] dark:border-[#323041] dark:bg-[#1B1A22]">
              <PWAInstallButton
                variant="menu"
                onActionDone={() => setMobileMenuOpen(false)}
              />
              <button
                type="button"
                onClick={onToggleTheme}
                className="btn-white w-full justify-between px-3.5 py-2 text-xs"
              >
                <span className="flex items-center gap-2">
                  {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  <span>{theme === 'dark' ? 'Switch to daytime' : 'Switch to evening'}</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onSignOut();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#E8C6C6] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#B44141] shadow-[0_1.5px_0_#E8C6C6] hover:bg-[#FCECEC] dark:border-[#6B3232] dark:bg-[#2B1B1D] dark:text-[#F29D9D] dark:shadow-none"
              >
                <LogOut className="h-4 w-4" />
                <span>Log out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom 5-Tab Navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-[#EAE5DA] bg-[#FAF8F4]/95 px-2 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] backdrop-blur-xs lg:hidden dark:border-[#2F2D3C] dark:bg-[#201F29]/95"
      >
        {[
          { id: 'dashboard' as const, label: 'Home', icon: Home },
          { id: 'courses' as const, label: 'Courses', icon: BookOpen },
          { id: 'practice' as const, label: 'Practice', icon: Target },
          { id: 'flashcards' as const, label: 'Flashcards', icon: Layers },
          { id: 'planner' as const, label: 'Exams', icon: CalendarDays },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectNav(item.id)}
              className={`flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl px-3 text-[11px] transition-colors ${
                active
                  ? 'bg-[#DDF0E9]/80 font-semibold text-[#195847] dark:bg-[#1F3A33] dark:text-[#7CE0BF]'
                  : 'font-medium text-[#7C827D] dark:text-[#9F9BB0]'
              }`}
            >
              <Icon className="h-[18px] w-[18px]" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
