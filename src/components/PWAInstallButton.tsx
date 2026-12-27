import React, { useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'card' | 'menu';
  onActionDone?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'card',
  onActionDone,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const handleInstall = async () => {
    const accepted = await install();
    if (accepted) onActionDone?.();
  };

  // In mobile menu drawer, hide entirely when already running as an installed app
  if (variant === 'menu') {
    if (isInstalled) return null;
    if (!isInstallable && !isIOS) return null;

    return (
      <>
        <button
          type="button"
          onClick={() => {
            if (isInstallable) {
              void handleInstall();
            } else {
              setShowGuide(true);
            }
          }}
          className="btn-mint-soft w-full justify-center px-3.5 py-2 text-xs"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{isInstallable ? 'Install MindPath App' : 'Add to Home Screen'}</span>
        </button>

        {showGuide && (
          <InstallGuideModal
            isIOS={isIOS}
            onClose={() => setShowGuide(false)}
          />
        )}
      </>
    );
  }

  // Settings card variant
  return (
    <div className="card-figma p-6 dark:border-[#363344] dark:bg-[#272531]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#DDF0E9] text-[#2F8F74] dark:bg-[#1F3A33] dark:text-[#6AD4B2]">
            <Smartphone className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-display text-xl font-medium text-[#2B2733] dark:text-[#F8F5EE]">
              MindPath app & offline study
            </h2>
            <p className="mt-0.5 max-w-md text-xs leading-relaxed text-[#6B716E] dark:text-[#9A96A8]">
              Install MindPath on your Android or iPhone home screen for a full-screen experience
              with cached lessons and flashcards when you’re offline.
            </p>
          </div>
        </div>

        {isInstalled ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DDF0E9] px-3 py-1.5 text-xs font-semibold text-[#1F6B56] dark:bg-[#1F3A33] dark:text-[#6AD4B2]">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Installed as app</span>
          </span>
        ) : isInstallable ? (
          <button
            type="button"
            onClick={() => void handleInstall()}
            className="btn-teal px-4 py-2 text-xs"
          >
            <Download className="h-4 w-4" />
            <span>Install MindPath</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowGuide(true)}
            className="btn-white px-4 py-2 text-xs"
          >
            <Download className="h-4 w-4 text-[#2F8F74] dark:text-[#6AD4B2]" />
            <span>{isIOS ? 'How to install on iPhone' : 'How to install on Android'}</span>
          </button>
        )}
      </div>

      {showGuide && (
        <InstallGuideModal
          isIOS={isIOS}
          onClose={() => setShowGuide(false)}
        />
      )}
    </div>
  );
};

const InstallGuideModal: React.FC<{ isIOS: boolean; onClose: () => void }> = ({
  isIOS,
  onClose,
}) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
    <div
      className="fixed inset-0 bg-[#17161C]/50 backdrop-blur-xs"
      onClick={onClose}
    />
    <div className="relative z-10 w-full max-w-sm card-figma p-6 dark:border-[#363344] dark:bg-[#272531]">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-display text-lg font-medium text-[#2B2733] dark:text-[#F8F5EE]">
          {isIOS ? 'Install on iPhone or iPad' : 'Install on Android'}
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close install instructions"
          className="rounded-xl p-1 text-[#6B716E] hover:bg-[#F3EFE6] dark:hover:bg-[#323040]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {isIOS ? (
        <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-[#4F5A56] dark:text-[#C4C0CE]">
          <li className="flex items-start gap-2">
            <span className="font-mono font-semibold text-[#2F8F74] dark:text-[#6AD4B2]">1.</span>
            <span>
              Tap the <Share className="inline h-3.5 w-3.5" /> <strong>Share</strong> button in
              Safari.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="font-mono font-semibold text-[#2F8F74] dark:text-[#6AD4B2]">2.</span>
            <span>
              Scroll down and choose <strong>Add to Home Screen</strong>.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="font-mono font-semibold text-[#2F8F74] dark:text-[#6AD4B2]">3.</span>
            <span>
              Tap <strong>Add</strong> to launch MindPath full-screen.
            </span>
          </li>
        </ol>
      ) : (
        <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-[#4F5A56] dark:text-[#C4C0CE]">
          <li className="flex items-start gap-2">
            <span className="font-mono font-semibold text-[#2F8F74] dark:text-[#6AD4B2]">1.</span>
            <span>Open this page in Chrome on your Android phone.</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="font-mono font-semibold text-[#2F8F74] dark:text-[#6AD4B2]">2.</span>
            <span>
              Tap the <strong>⋮ menu</strong> in the top corner.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="font-mono font-semibold text-[#2F8F74] dark:text-[#6AD4B2]">3.</span>
            <span>
              Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.
            </span>
          </li>
        </ol>
      )}

      <button
        type="button"
        onClick={onClose}
        className="btn-teal mt-5 w-full py-2.5 text-xs"
      >
        Got it
      </button>
    </div>
  </div>
);
