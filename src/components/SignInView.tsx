import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CalendarDays,
  ChevronRight,
  FileText,
  Flame,
  Layers,
  Lightbulb,
  MessageCircle,
  Moon,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sparkles,
  Sun,
  Target,
  WifiOff,
} from 'lucide-react';
import type { ThemeMode } from '../types/mindpath';
import { MathText } from './MathText';
import { MindPathLogo } from './MindPathLogo';

interface SignInViewProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onSignIn: () => void;
  onSignInAlternate: () => void;
  loading: boolean;
  error: string | null;
}

const GoogleMark: React.FC = () => (
  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

export const SignInView: React.FC<SignInViewProps> = ({
  theme,
  onToggleTheme,
  onSignIn,
  onSignInAlternate,
  loading,
  error,
}) => {
  const [showHelp, setShowHelp] = useState(false);

  if (showHelp) {
    return (
      <div className="min-h-screen bg-[#FBF6EE] px-4 py-6 text-[#2B2733] dark:bg-[#1C1B23] dark:text-[#F4F1EB]">
        <header className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <MindPathLogo size="md" />
          <button
            type="button"
            onClick={() => setShowHelp(false)}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-[#5F6761] hover:bg-[#EFEAE0] hover:text-[#2B2733] dark:text-[#B6B2C3] dark:hover:bg-[#2C2A39] dark:hover:text-[#F4F1EB]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to welcome</span>
          </button>
        </header>

        <main className="card-figma mx-auto mt-10 max-w-[540px] p-7 sm:p-10">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#EBF0FD] text-[#4E7EE6] dark:bg-[#222C42] dark:text-[#86ADF8]">
            <WifiOff className="h-5 w-5" />
          </span>

          <h1 className="mt-5 font-display text-[28px] font-semibold leading-[1.15] sm:text-[32px]">
            Looks like your network stopped the Google window
          </h1>
          <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#5F6761] dark:text-[#B6B2C3]">
            This happens a lot on school and home networks that block pop-up windows. It’s not
            something you did. Pick whichever option feels easiest:
          </p>

          {error && (
            <div className="mt-4 rounded-2xl border border-[#F0C8C8] bg-[#FCECEC] px-4 py-3 text-xs leading-relaxed text-[#8F2E2E] dark:border-[#6B3232] dark:bg-[#3A1F22] dark:text-[#F5B4B4]">
              {error}
            </div>
          )}

          <div className="mt-6 space-y-3.5">
            {/* Step 1: Easiest alternate domain */}
            <div className="rounded-2xl border-2 border-[#2F8F74] bg-[#F5FBF8] p-4 dark:border-[#6AD4B2] dark:bg-[#192D28]">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#DDF0E9] text-[#2F8F74] dark:bg-[#23433A] dark:text-[#6AD4B2]">
                  <ChevronRight className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-semibold">1. Open sign-in via alternate domain</span>
                    <span className="pill-meta bg-[#DDF0E9] text-[#1F6B56] dark:bg-[#23433A] dark:text-[#7CE0BF]">
                      Easiest
                    </span>
                  </div>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-[#5F6761] dark:text-[#B6B2C3]">
                    Uses our backup sign-in address instead of <span className="font-mono">firebaseapp.com</span> if
                    your network blocked the pop-up.
                  </p>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={onSignInAlternate}
                    className="btn-teal mt-3 px-4 py-2 text-xs"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                    <span>{loading ? 'Connecting...' : 'Open sign-in in this window'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Step 2: Allow pop-ups guide */}
            <div className="rounded-2xl border border-[#EAE5DA] bg-[#FBF9F5] p-4 dark:border-[#363344] dark:bg-[#211F2A]">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EBF0FD] text-[#4E7EE6] dark:bg-[#222C42] dark:text-[#86ADF8]">
                  <Shield className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-semibold">2. Allow pop-ups in your browser</div>
                  <ol className="mt-1.5 space-y-1 text-[12.5px] leading-relaxed text-[#5F6761] dark:text-[#B6B2C3]">
                    <li>1. Tap the blocked pop-up icon next to the address bar.</li>
                    <li>2. Allow pop-ups for this site (iPhone Safari: Settings → Safari → Block Pop-ups).</li>
                    <li>3. Pause any VPN or strict ad-blocker briefly while signing in.</li>
                  </ol>
                </div>
              </div>
            </div>

            {/* Step 3: Retry fresh */}
            <div className="rounded-2xl border border-[#EAE5DA] bg-[#FBF9F5] p-4 dark:border-[#363344] dark:bg-[#211F2A]">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FDEBD5] text-[#E09145] dark:bg-[#3B2E24] dark:text-[#F2A65A]">
                  <RefreshCw className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-semibold">3. Try the Google window again</div>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-[#5F6761] dark:text-[#B6B2C3]">
                    Sometimes a second try is all it takes — we’ll open it fresh.
                  </p>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={onSignIn}
                    className="btn-white mt-3 px-4 py-1.5 text-xs"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Try again</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 flex items-start gap-2.5 rounded-2xl border border-[#C7E5DA] bg-[#E3F1EC] px-4 py-3 text-xs dark:border-[#254A3E] dark:bg-[#192D28]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2F8F74] dark:text-[#6AD4B2]" />
            <div>
              <div className="font-semibold text-[#1F6B56] dark:text-[#7CE0BF]">Nothing is lost</div>
              <p className="text-[#4B6B60] dark:text-[#A6CFC0]">
                Your courses, notes, and streak are safe. You’ll pick up exactly where you left off.
              </p>
            </div>
          </div>
        </main>
        <p className="mt-5 text-center text-xs text-[#858D86] dark:text-[#8E8AA0]">
          Still stuck? Check your Wi-Fi or switch briefly to mobile data for sign-in.
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FBF6EE] text-[#2B2733] transition-colors dark:bg-[#1C1B23] dark:text-[#F4F1EB]">
      <header className="mx-auto flex max-w-[1140px] items-center justify-between gap-6 px-5 py-5 sm:px-8">
        <MindPathLogo size="md" />
        <div className="flex items-center gap-6">
          <nav className="hidden items-center gap-6 text-[13.5px] font-medium text-[#5F6761] md:flex dark:text-[#B6B2C3]">
            <a href="#what-you-get" className="hover:text-[#2B2733] dark:hover:text-[#F4F1EB]">
              How it works
            </a>
            <button
              type="button"
              onClick={() => setShowHelp(true)}
              className="hover:text-[#2B2733] dark:hover:text-[#F4F1EB]"
            >
              Sign-in help
            </button>
          </nav>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to daytime theme' : 'Switch to evening theme'}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#DFD8CB] bg-white text-[#5F6761] shadow-[0_1.5px_0_#DFD8CB] transition-colors hover:bg-[#F2EEE5] dark:border-[#3A3749] dark:bg-[#272531] dark:text-[#D5D1C8] dark:shadow-none"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1140px] px-5 pb-14 pt-4 sm:px-8 md:pt-10">
        {/* Mobile 4-Icon Journey Strip matching Mobile_web___Sign_in */}
        <div className="mb-7 flex items-center justify-center rounded-3xl bg-[#DDF0E9] px-5 py-6 lg:hidden dark:bg-[#1F3631]">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#4F5650] shadow-xs dark:bg-[#272531] dark:text-[#D5D1C8]">
              <FileText className="h-5 w-5" />
            </span>
            <span className="h-[2px] w-4 border-t-2 border-dotted border-[#2F8F74]/45 dark:border-[#6AD4B2]/45" />
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#2F8F74] text-white shadow-sm dark:bg-[#6AD4B2] dark:text-[#132620]">
              <BookOpen className="h-5 w-5" />
            </span>
            <span className="h-[2px] w-4 border-t-2 border-dotted border-[#2F8F74]/45 dark:border-[#6AD4B2]/45" />
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#4E7EE6] text-white shadow-sm">
              <Target className="h-5 w-5" />
            </span>
            <span className="h-[2px] w-4 border-t-2 border-dotted border-[#2F8F74]/45 dark:border-[#6AD4B2]/45" />
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#F2C94C] text-[#2B2733] shadow-sm">
              <Award className="h-5 w-5" />
            </span>
          </div>
        </div>

        <div className="grid items-center gap-12 lg:grid-cols-12">
          {/* Left Copy Column */}
          <div className="lg:col-span-6">
            <span className="pill-meta bg-[#DDF0E9] px-3 py-1 text-[#1F6B56] dark:bg-[#1F3A33] dark:text-[#7CE0BF]">
              <Sparkles className="h-3 w-3" />
              <span>Your notes, made learnable</span>
            </span>

            <h1 className="mt-5 font-display text-[38px] font-semibold leading-[1.06] tracking-tight text-[#2B2733] sm:text-[52px] dark:text-[#F4F1EB]">
              Study what you already have — one calm step at a time.
            </h1>

            <p className="mt-5 max-w-[460px] text-[15.5px] leading-relaxed text-[#5F6761] dark:text-[#B6B2C3]">
              Turn your own class notes, slides, and PDFs into bite-sized lessons, smart practice,
              flashcards and a patient tutor that meets you where you are.
            </p>

            {/* Mobile Benefit List matching Mobile_web___Sign_in */}
            <ul className="mt-6 space-y-3 lg:hidden">
              {[
                { icon: BookOpen, text: 'Lessons built from your own material' },
                { icon: Target, text: 'Practice that adapts to what you know' },
                { icon: CalendarDays, text: 'A study plan that counts down to exam day' },
              ].map((b) => {
                const Icon = b.icon;
                return (
                  <li key={b.text} className="flex items-center gap-3 text-[14.5px] font-medium text-[#2E3531] dark:text-[#EAE6DD]">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#EAE5DA] bg-white text-[#2F8F74] dark:border-[#363344] dark:bg-[#272531] dark:text-[#6AD4B2]">
                      <Icon className="h-4 w-4" />
                    </span>
                    <span>{b.text}</span>
                  </li>
                );
              })}
            </ul>

            {error && (
              <div className="mt-5 space-y-2.5 rounded-2xl border border-[#F0C8C8] bg-[#FCECEC] px-4 py-3 text-sm text-[#8F2E2E] dark:border-[#6B3232] dark:bg-[#3A1F22] dark:text-[#F5B4B4]">
                <p className="text-xs leading-relaxed">{error}</p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={onSignInAlternate}
                    className="btn-teal px-3 py-1.5 text-xs"
                  >
                    Try alternate sign-in
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowHelp(true)}
                    className="text-xs font-semibold underline hover:no-underline"
                  >
                    Open sign-in help
                  </button>
                </div>
              </div>
            )}

            <div className="mt-8 space-y-3">
              <button
                type="button"
                disabled={loading}
                onClick={onSignIn}
                className="btn-white w-full justify-center px-6 py-3.5 text-[15px] sm:w-auto sm:min-w-[260px]"
              >
                <GoogleMark />
                <span>{loading ? 'Signing you in...' : 'Continue with Google'}</span>
              </button>

              <p className="text-[13px] text-[#5F6761] dark:text-[#B6B2C3]">
                Sign-in window didn’t open?{' '}
                <button
                  type="button"
                  onClick={() => setShowHelp(true)}
                  className="font-semibold text-[#2F8F74] underline underline-offset-2 hover:text-[#1F6B56] dark:text-[#6AD4B2]"
                >
                  Get sign-in help
                </button>
              </p>

              <p className="flex items-center gap-1.5 text-[12px] text-[#858D86] dark:text-[#9692A8]">
                <Shield className="h-3.5 w-3.5 shrink-0" />
                <span>Your files stay private · We never post anything</span>
              </p>
            </div>
          </div>

          {/* Right Floating Preview Lesson Card matching Desktop___Welcome___sign_in */}
          <div className="relative hidden lg:col-span-6 lg:block">
            {/* Floating +10 XP badge top-left */}
            <div className="absolute -top-3.5 left-4 z-10 inline-flex items-center gap-1 rounded-full border border-[#EAE5DA] bg-white px-3 py-1 font-mono text-[11px] font-bold text-[#1F6B56] shadow-md dark:border-[#363344] dark:bg-[#272531] dark:text-[#6AD4B2]">
              <Sparkles className="h-3 w-3 text-[#2F8F74] dark:text-[#6AD4B2]" />
              <span>+10 XP</span>
            </div>

            <div className="card-figma relative p-7">
              <div className="flex items-center justify-between gap-3">
                <span className="pill-meta bg-[#DDF0E9] text-[#1F6B56] dark:bg-[#1F3A33] dark:text-[#7CE0BF]">
                  Control Systems I · Lesson 3
                </span>
                <span className="pill-meta bg-[#F2EEE5] text-[#5F6761] dark:bg-[#302D3C] dark:text-[#B6B2C3]">
                  4 min
                </span>
              </div>

              <h2 className="mt-4 font-display text-[24px] font-semibold leading-snug text-[#2B2733] dark:text-[#F4F1EB]">
                Why the Laplace transform makes life easier
              </h2>
              <p className="mt-2 text-[14px] leading-relaxed text-[#5F6761] dark:text-[#B6B2C3]">
                It turns tricky differential equations into simple algebra. A decaying signal
                becomes one tidy fraction:
              </p>

              <div className="mt-4 rounded-2xl border border-[#EAE5DA] bg-[#FCFBF8] px-4 py-5 text-center dark:border-[#363344] dark:bg-[#1F1E28]">
                <MathText className="[&_span]:!border-0 [&_.katex-display]:!p-0 [&>*>span.block]:!m-0 [&_span.rounded-2xl]:!bg-transparent [&_span.rounded-2xl]:!p-0" text={'$$\\mathcal{L}\\{e^{-at}\\} = \\frac{1}{s + a}$$'} />
              </div>

              <div className="mt-4 flex items-center gap-2.5 rounded-2xl bg-[#FDEBD5] px-4 py-3 text-[13px] font-medium text-[#6B4218] dark:bg-[#35281E] dark:text-[#F6D6B3]">
                <Lightbulb className="h-4 w-4 shrink-0 text-[#E09145]" />
                <span>Think of s as “how fast things change”. Bigger a, faster the fade.</span>
              </div>

              <div className="mt-5 flex items-center gap-3">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#EFEAE0] dark:bg-[#363344]">
                  <div className="h-full w-[60%] rounded-full bg-[#2F8F74] dark:bg-[#6AD4B2]" />
                </div>
                <span className="font-mono text-[11px] font-semibold text-[#7C827D] dark:text-[#9F9BB0]">
                  3 of 5 bites
                </span>
              </div>

              <button
                type="button"
                onClick={onSignIn}
                className="btn-teal mt-4 w-full py-3 text-[14.5px]"
              >
                <ChevronRight className="h-4 w-4" />
                <span>Continue</span>
              </button>
            </div>

            {/* Floating 12-DAY STREAK peach pill bottom-right */}
            <div className="absolute -bottom-3.5 right-4 z-10 inline-flex items-center gap-1.5 rounded-full border border-[#F2D3B0] bg-[#FDEBD5] px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wide text-[#8A511B] shadow-md dark:border-[#533D29] dark:bg-[#35281E] dark:text-[#F2A65A]">
              <Flame className="h-3.5 w-3.5 text-[#E09145]" />
              <span>12-day streak</span>
            </div>
          </div>
        </div>

        {/* Bottom "WHAT YOU GET" 4-Card Row */}
        <section id="what-you-get" className="mt-16 border-t border-[#EAE5DA] pt-9 dark:border-[#2F2D3C]">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[#858D86] dark:text-[#9F9BB0]">
            What you get
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: BookOpen,
                tone: 'bg-[#DDF0E9] text-[#2F8F74] dark:bg-[#1F3A33] dark:text-[#6AD4B2]',
                title: 'Bite-sized lessons',
                body: 'Long chapters become 5-minute reads with clear examples and real equations.',
              },
              {
                icon: Target,
                tone: 'bg-[#EBF0FD] text-[#4E7EE6] dark:bg-[#222C42] dark:text-[#86ADF8]',
                title: 'Practice that adapts',
                body: 'Questions get easier or harder based on what you actually know today.',
              },
              {
                icon: Layers,
                tone: 'bg-[#FDEBD5] text-[#E09145] dark:bg-[#35281E] dark:text-[#F2A65A]',
                title: 'Flashcards on autopilot',
                body: 'We remind you right before you’d forget — no planning needed.',
              },
              {
                icon: MessageCircle,
                tone: 'bg-[#F2EFFE] text-[#7C6BD6] dark:bg-[#2E2A44] dark:text-[#B8AEF0]',
                title: 'A patient tutor',
                body: 'Ask anything about your own notes, as many times as you like.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="card-figma p-5">
                  <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${item.tone}`}>
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                  <h3 className="mt-4 text-[15px] font-bold text-[#2B2733] dark:text-[#F4F1EB]">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-[#5F6761] dark:text-[#B6B2C3]">
                    {item.body}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-[1140px] flex-wrap items-center justify-between gap-4 border-t border-[#EAE5DA] px-5 py-6 text-xs text-[#858D86] sm:px-8 dark:border-[#2F2D3C] dark:text-[#8E8AA0]">
        <span>Made for students who learn at their own pace.</span>
        <div className="flex items-center gap-4">
          <span>Terms</span>
          <span>Privacy</span>
          <button
            type="button"
            onClick={() => setShowHelp(true)}
            className="hover:text-[#2B2733] dark:hover:text-[#F4F1EB]"
          >
            Help
          </button>
        </div>
      </footer>
    </div>
  );
};
