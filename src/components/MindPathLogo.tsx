import React from 'react';

interface MindPathLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

export const MindPathLogo: React.FC<MindPathLogoProps> = ({
  size = 'md',
  showWordmark = true,
  className = '',
}) => {
  const boxClass =
    size === 'sm' ? 'h-7 w-7 rounded-lg' : size === 'lg' ? 'h-10 w-10 rounded-xl' : 'h-8 w-8 rounded-lg';
  const iconClass = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5';
  const textClass =
    size === 'sm'
      ? 'text-lg'
      : size === 'lg'
        ? 'text-2xl'
        : 'text-xl';

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <span
        className={`flex shrink-0 items-center justify-center bg-[#2F8F74] text-white shadow-xs dark:bg-[#5CC9A7] dark:text-[#17161C] ${boxClass}`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" fill="none" className={iconClass}>
          <path
            d="M7 7.5C7 6.12 8.12 5 9.5 5H15C16.38 5 17.5 6.12 17.5 7.5C17.5 8.88 16.38 10 15 10H9C7.62 10 6.5 11.12 6.5 12.5V12.5C6.5 13.88 7.62 15 9 15H14.5C15.88 15 17 16.12 17 17.5C17 18.88 15.88 20 14.5 20H9"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="9.2" cy="7.5" r="1.4" fill="currentColor" />
          <circle cx="14.8" cy="17.5" r="1.4" fill="currentColor" />
        </svg>
      </span>
      {showWordmark && (
        <span
          className={`font-display font-semibold tracking-tight text-[#2B2733] whitespace-nowrap dark:text-[#F4F1EB] ${textClass}`}
        >
          MindPath
        </span>
      )}
    </span>
  );
};
