import React from 'react';

interface BrandMarkProps {
  compact?: boolean;
  inverted?: boolean;
  showTagline?: boolean;
}

export function BrandMark({ compact = false, inverted = false, showTagline = false }: BrandMarkProps) {
  return (
    <span className="inline-flex items-center gap-2.5 min-w-0">
      <span
        className={`shrink-0 inline-flex items-center justify-center rounded-xl shadow-sm ${
          compact ? 'w-8 h-8' : 'w-9 h-9'
        } ${inverted ? 'bg-white text-blue-700' : 'bg-blue-700 text-white'}`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 32 32" className={compact ? 'w-5 h-5' : 'w-5.5 h-5.5'} fill="none">
          <rect
            x="5"
            y="4"
            width="22"
            height="24"
            rx="3"
            fill={inverted ? '#eff6ff' : '#ffffff'}
          />
          <line x1="10.5" y1="8" x2="10.5" y2="24" stroke="#94a3b8" strokeWidth="1.2" />
          <line x1="16" y1="8" x2="16" y2="24" stroke="#94a3b8" strokeWidth="1.2" />
          <line x1="21.5" y1="8" x2="21.5" y2="24" stroke="#94a3b8" strokeWidth="1.2" />
          <rect x="6.7" y="9" width="2.4" height="2.4" rx="0.5" fill="#1d4ed8" />
          <rect x="12.2" y="9" width="2.4" height="2.4" rx="0.5" fill="#1d4ed8" />
          <rect x="17.7" y="9" width="2.4" height="2.4" rx="0.5" fill="#1d4ed8" />
          <rect x="23" y="9" width="2.4" height="2.4" rx="0.5" fill="#1d4ed8" />
        </svg>
      </span>
      <span className="min-w-0 flex flex-col">
        <span
          className={`font-extrabold tracking-tight leading-tight truncate ${
            compact ? 'text-sm' : 'text-base'
          } ${inverted ? 'text-white' : 'text-slate-900'}`}
        >
          Apna Micro
        </span>
        {showTagline ? (
          <span
            className={`text-[11px] font-medium truncate ${
              inverted ? 'text-blue-100' : 'text-slate-600'
            }`}
          >
            Bade Answers, Chhote Notes.
          </span>
        ) : (
          <span
            className={`text-[10px] font-semibold truncate ${
              inverted ? 'text-blue-100' : 'text-slate-600'
            }`}
          >
            A4 Micro Notes Studio
          </span>
        )}
      </span>
    </span>
  );
}
