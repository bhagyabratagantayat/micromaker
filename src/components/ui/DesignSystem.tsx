'use client';

import React from 'react';
import { Loader2, X } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';

/**
 * Shared Red (#E31E24) / Black (#111111) / White (#FFFFFF) design system tokens & primitives.
 */
export const AM_CLASSES = {
  btnPrimary:
    'inline-flex items-center justify-center gap-2 rounded-xl bg-[#E31E24] hover:bg-[#C8191E] active:bg-[#B01419] text-white font-bold transition-colors disabled:opacity-50 cursor-pointer',
  btnBlack:
    'inline-flex items-center justify-center gap-2 rounded-xl bg-[#111111] hover:bg-[#262626] text-white font-bold transition-colors disabled:opacity-50 cursor-pointer',
  btnOutline:
    'inline-flex items-center justify-center gap-2 rounded-xl border border-[#D4D4D4] bg-white hover:bg-[#F5F5F5] hover:border-[#111111] text-[#111111] font-semibold transition-colors disabled:opacity-50 cursor-pointer',
  btnRedOutline:
    'inline-flex items-center justify-center gap-2 rounded-xl border border-[#E31E24] bg-white hover:bg-[#FEF2F2] text-[#E31E24] font-bold transition-colors disabled:opacity-50 cursor-pointer',
  card: 'bg-white rounded-2xl border border-[#E5E5E5]',
  cardInteractive:
    'bg-white rounded-2xl border border-[#E5E5E5] hover:border-[#E31E24] hover:shadow-sm transition-all',
  input:
    'w-full px-3 py-2 text-sm sm:text-xs border border-[#D4D4D4] rounded-xl bg-white text-[#111111] placeholder:text-[#737373] focus:border-[#E31E24] focus:outline-none',
  select:
    'w-full px-3 py-2 text-sm sm:text-xs border border-[#D4D4D4] rounded-xl bg-white text-[#111111] focus:border-[#E31E24] focus:outline-none',
  badgeRed:
    'inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF2F2] border border-[#FECACA] text-[#E31E24] text-[10px] font-bold',
  badgeBlack:
    'inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#111111] text-white text-[10px] font-bold',
  badgeNeutral:
    'inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F5F5F5] border border-[#E5E5E5] text-[#111111] text-[10px] font-semibold',
};

export function AmLoadingScreen({ message = 'Loading Apna Micro Studio...' }: { message?: string }) {
  return (
    <div className="min-h-dvh flex flex-col items-center justify-center gap-4 bg-white text-[#111111] p-6">
      <BrandMark variant="full" compact />
      <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#E5E5E5] bg-[#FAFAFA] text-xs font-bold text-[#111111]">
        <Loader2 className="w-4 h-4 animate-spin text-[#E31E24]" />
        <span>{message}</span>
      </div>
    </div>
  );
}

export function AmEmptyState({
  title,
  description,
  action,
  showLogo = true,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  showLogo?: boolean;
}) {
  return (
    <div className="p-6 sm:p-10 rounded-2xl bg-white border border-dashed border-[#D4D4D4] text-center flex flex-col items-center gap-3">
      {showLogo && (
        <div className="p-2.5 rounded-2xl bg-[#FAFAFA] border border-[#E5E5E5]">
          <BrandMark variant="symbol" />
        </div>
      )}
      <div className="space-y-1 max-w-md">
        <p className="text-sm font-bold text-[#111111]">{title}</p>
        <p className="text-xs text-[#525252] leading-relaxed">{description}</p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

export function AmStatusBanner({
  tone,
  message,
  busy = false,
  onDismiss,
}: {
  tone: 'error' | 'busy' | 'success';
  message: string;
  busy?: boolean;
  onDismiss?: () => void;
}) {
  const toneClasses =
    tone === 'error'
      ? 'bg-[#FEF2F2] text-[#E31E24] border border-[#FECACA]'
      : tone === 'busy'
        ? 'bg-[#111111] text-white border border-[#111111]'
        : 'bg-white text-[#111111] border border-[#111111]';

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 ${toneClasses}`}
    >
      <span className="flex items-center gap-2 min-w-0">
        {busy && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-[#E31E24]" />}
        {tone === 'success' && !busy && <span className="w-2 h-2 rounded-full bg-[#E31E24] shrink-0" />}
        <span className="break-words">{message}</span>
      </span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="shrink-0 p-1 rounded-lg hover:bg-black/10"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
