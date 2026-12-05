'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';

const NAV_LINKS = [
  { href: '/', label: 'Studio' },
  { href: '/features', label: 'Features' },
  { href: '/about', label: 'About' },
  { href: '/contact', label: 'Contact' },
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

  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 text-slate-900 overflow-x-hidden">
      <header className="sticky top-0 z-30 bg-blue-700 text-white shadow-sm">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link href="/" className="min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-lg">
            <BrandMark compact inverted showTagline />
          </Link>

          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-1">
            {NAV_LINKS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors ${
                    active ? 'bg-white text-blue-700' : 'text-blue-50 hover:bg-blue-600'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls="public-mobile-nav"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-xl hover:bg-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {menuOpen && (
          <nav
            id="public-mobile-nav"
            aria-label="Mobile navigation"
            className="md:hidden border-t border-blue-600 bg-blue-800 px-4 py-3 space-y-1"
          >
            {NAV_LINKS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className={`flex items-center min-h-[44px] px-3.5 rounded-xl text-sm font-semibold ${
                    active ? 'bg-white text-blue-700' : 'text-blue-50 hover:bg-blue-700'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        )}
      </header>

      <main className="flex-1 w-full">{children}</main>

      <footer className="bg-white border-t border-slate-200 mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <BrandMark compact />
            <p className="text-xs font-semibold text-blue-700">
              Bade Answers, Chhote Notes. Apna Micro!
            </p>
            <p className="text-xs text-slate-600 max-w-md">
              AI-powered A4 Micro Notes Studio for structured 1–4 column study sheets, vector PDFs, and Ultra-HD PNGs.
            </p>
          </div>
          <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-slate-700">
            <Link href="/" className="hover:text-blue-700 py-1">
              Studio Dashboard
            </Link>
            <Link href="/features" className="hover:text-blue-700 py-1">
              Features
            </Link>
            <Link href="/about" className="hover:text-blue-700 py-1">
              About
            </Link>
            <Link href="/contact" className="hover:text-blue-700 py-1">
              Contact
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
