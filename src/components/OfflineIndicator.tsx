import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface OfflineIndicatorProps {
  usingCache?: boolean;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ usingCache = false }) => {
  const isOnline = useOnlineStatus();

  if (isOnline && !usingCache) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[78px] left-4 right-4 z-40 mx-auto flex max-w-md items-center gap-2.5 rounded-2xl border border-[#F2D3B0] bg-[#FDEBD5]/95 px-3.5 py-2.5 text-xs font-medium text-[#7D4616] shadow-lg backdrop-blur-xs lg:bottom-5 lg:left-6 lg:right-auto lg:mx-0 dark:border-[#5D4331] dark:bg-[#35281E]/95 dark:text-[#F0DEC8]"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-[#E09145]" />
      <span>
        {isOnline
          ? 'Showing your cached study space — reconnect to refresh'
          : 'Offline mode — cached lessons & flashcards stay available'}
      </span>
    </div>
  );
};
