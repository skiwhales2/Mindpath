import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import type { ThemeMode } from '../types/mindpath';

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    isNativeApp() ||
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export async function syncNativeStatusBar(theme: ThemeMode): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await StatusBar.setStyle({
      style: theme === 'dark' ? Style.Dark : Style.Light,
    });
    await StatusBar.setBackgroundColor({
      color: theme === 'dark' ? '#1C1B23' : '#FAF8F4',
    });
  } catch {
    // Safe no-op on platforms that restrict status bar color overrides
  }
}

export async function initNativeShell(theme: ThemeMode): Promise<void> {
  if (!isNativeApp()) return;
  await syncNativeStatusBar(theme);
  try {
    await SplashScreen.hide();
  } catch {
    // Safe no-op if splash screen already hidden
  }
}

/**
 * Registers Android hardware back-button handling so nested views return home
 * before exiting the app.
 */
export function registerAndroidBackButton(onBack: () => boolean): () => void {
  if (!isNativeApp()) return () => undefined;
  let removed = false;
  const handlePromise = CapApp.addListener('backButton', ({ canGoBack }) => {
    const handled = onBack();
    if (!handled) {
      if (canGoBack) {
        window.history.back();
      } else {
        void CapApp.exitApp();
      }
    }
  });
  return () => {
    removed = true;
    void handlePromise.then((h) => {
      if (removed) void h.remove();
    });
  };
}
