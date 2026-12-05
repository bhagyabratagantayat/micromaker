'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogIn, Menu, UserPlus, X } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';

const NAV_LINKS = [
  { href: '/', label: 'Studio' },
  { href: '/features/', label: 'Features' },
  { href: '/about/', label: 'About' },
  { href: '/contact/', label: 'Contact' },
];

export function PublicSiteChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/' || pathname === '';
    return pathname === href || pathname === href.replace(/\/$/, '');
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[#FAFAFA] text-[#111111] overflow-x-hidden">
      <header className="sticky top-0 z-30 bg-white border-b border-[#E5E5E5]">
        <div className="h-1 w-full bg-[#E31E24]" aria-hidden="true" />
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="min-w-0 flex items-center py-1 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E31E24]"
          >
            <BrandMark variant="horizontal" compact showTagline />
          </Link>

          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-1.5">
            {NAV_LINKS.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-3.5 py-2 rounded-xl text-sm font-bold transition-colors ${
                    active
                      ? 'bg-[#E31E24] text-white'
                      : 'text-[#111111] hover:bg-[#F5F5F5] hover:text-[#E31E24]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <span className="h-5 w-px bg-[#E5E5E5] mx-1" aria-hidden="true" />
            <Link
              href="/login/"
              className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors inline-flex items-center gap-1.5 ${
                isActive('/login/')
                  ? 'border-[#111111] bg-[#111111] text-white'
                  : 'border-[#D4D4D4] bg-white text-[#111111] hover:border-[#111111]'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" /> Sign In
            </Link>
            <Link
              href="/register/"
              className={`px-3 py-2 rounded-xl text-xs font-bold transition-colors inline-flex items-center gap-1.5 ${
                isActive('/register/')
                  ? 'bg-[#E31E24] text-white'
                  : 'bg-[#111111] text-white hover:bg-[#262626]'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" /> Register
            </Link>
          </nav>

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls="public-mobile-nav"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-xl border border-[#E5E5E5] bg-white text-[#111111] hover:border-[#E31E24] hover:text-[#E31E24]"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {menuOpen && (
          <nav
            id="public-mobile-nav"
            aria-label="Mobile navigation"
            className="md:hidden border-t border-[#E5E5E5] bg-white px-4 py-3 space-y-1.5 shadow-lg"
          >
            {NAV_LINKS.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className={`flex items-center min-h-[44px] px-3.5 rounded-xl text-sm font-bold ${
                    active
                      ? 'bg-[#E31E24] text-white'
                      : 'text-[#111111] hover:bg-[#F5F5F5]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E5E5E5]">
              <Link
                href="/login/"
                onClick={() => setMenuOpen(false)}
                className="flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl border border-[#D4D4D4] bg-white text-xs font-bold text-[#111111]"
              >
                <LogIn className="w-3.5 h-3.5" /> Sign In
              </Link>
              <Link
                href="/register/"
                onClick={() => setMenuOpen(false)}
                className="flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl bg-[#111111] text-white text-xs font-bold"
              >
                <UserPlus className="w-3.5 h-3.5" /> Register
              </Link>
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1 w-full">{children}</main>

      <footer className="bg-white border-t border-[#E5E5E5] mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-2">
            <BrandMark variant="horizontal" compact />
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#E31E24]">
              Micro Notes Maker for Students
            </p>
            <p className="text-xs text-[#525252] max-w-md">
              AI-powered A4 Micro Notes Studio for structured 1–4 column study sheets, vector PDFs, and Ultra-HD PNGs.
            </p>
          </div>
          <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-bold text-[#111111]">
            <Link href="/" className="hover:text-[#E31E24] py-1">
              Studio Dashboard
            </Link>
            <Link href="/features/" className="hover:text-[#E31E24] py-1">
              Features
            </Link>
            <Link href="/about/" className="hover:text-[#E31E24] py-1">
              About
            </Link>
            <Link href="/contact/" className="hover:text-[#E31E24] py-1">
              Contact
            </Link>
            <Link href="/login/" className="hover:text-[#E31E24] py-1">
              Sign In
            </Link>
            <Link href="/register/" className="hover:text-[#E31E24] py-1">
              Register
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
