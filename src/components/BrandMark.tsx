import React from 'react';

export interface BrandMarkProps {
  variant?: 'horizontal' | 'full' | 'symbol';
  compact?: boolean;
  inverted?: boolean;
  showTagline?: boolean;
  className?: string;
}

/**
 * Official Apna Micro brand mark derived directly from the supplied Red / Black / White logo.
 * Never alters logo colors, proportions, or typography.
 */
export function BrandMark({
  variant = 'horizontal',
  compact = false,
  inverted = false,
  showTagline = false,
  className = '',
}: BrandMarkProps) {
  if (variant === 'full') {
    return (
      <span
        className={`inline-flex flex-col items-center justify-center ${
          inverted ? 'bg-white px-4 py-3 rounded-2xl border border-[#E5E5E5]' : ''
        } ${className}`}
      >
        <img
          src="/brand/apnamicro-logo-transparent.png"
          alt="Apna Micro – Micro Notes Maker for Students"
          className={compact ? 'h-24 w-auto object-contain' : 'h-32 sm:h-36 w-auto object-contain'}
        />
      </span>
    );
  }

  if (variant === 'symbol') {
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 ${
          inverted ? 'bg-white p-1.5 rounded-xl border border-[#E5E5E5]' : ''
        } ${className}`}
      >
        <img
          src="/brand/apnamicro-symbol.png"
          alt="Apna Micro"
          className={compact ? 'h-7 w-7 object-contain' : 'h-9 w-9 object-contain'}
        />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-2 min-w-0 ${
        inverted ? 'bg-white px-2.5 py-1 rounded-xl' : ''
      } ${className}`}
    >
      <img
        src="/brand/apnamicro-logo-horizontal.png"
        alt="Apna Micro – Micro Notes Maker for Students"
        className={`${
          compact ? 'h-7 sm:h-8' : 'h-8 sm:h-9'
        } w-auto max-w-full object-contain object-left shrink-0`}
      />
      {showTagline && (
        <span className="hidden xl:inline-block border-l border-[#D4D4D4] pl-2.5 text-[10px] font-bold uppercase tracking-wider text-[#525252] truncate">
          Micro Notes Maker for Students
        </span>
      )}
    </span>
  );
}
