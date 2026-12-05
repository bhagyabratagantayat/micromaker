'use client';

import React, { useState } from 'react';
import { Loader2, LogIn, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import {
  AuthUserSummary,
  sendResetPassword,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '@/lib/firebase/auth';

interface AuthPanelProps {
  onSuccess?: (user: AuthUserSummary | null) => void;
  onContinueOffline?: () => void;
  compact?: boolean;
  initialMode?: 'login' | 'signup' | 'reset';
}

export function AuthPanel({
  onSuccess,
  onContinueOffline,
  compact = false,
  initialMode = 'login',
}: AuthPanelProps) {
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (mode === 'reset') {
        await sendResetPassword(email);
        setInfo('Password reset email sent. Check your inbox.');
        setMode('login');
        return;
      }
      const user =
        mode === 'signup'
          ? await signUpWithEmail(email, password, displayName)
          : await signInWithEmail(email, password);
      onSuccess?.(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const user = await signInWithGoogle();
      if (user) onSuccess?.(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`bg-white rounded-2xl border border-[#E5E5E5] shadow-sm ${
        compact ? 'p-4 sm:p-5' : 'p-5 sm:p-7'
      } space-y-4`}
    >
      <div className="flex flex-col items-center text-center space-y-2 pb-1">
        <BrandMark variant={compact ? 'horizontal' : 'full'} compact />
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FEF2F2] border border-[#FECACA] text-[#E31E24] text-[10px] font-bold uppercase tracking-wide">
          <ShieldCheck className="w-3.5 h-3.5" /> Firebase Auth · Spark Free Tier
        </div>
        <h1 className="text-lg sm:text-xl font-extrabold text-[#111111]">
          {mode === 'login' && 'Sign in to Apna Micro'}
          {mode === 'signup' && 'Create your free Apna Micro account'}
          {mode === 'reset' && 'Reset Your Password'}
        </h1>
        <p className="text-xs text-[#525252] max-w-sm">
          Sync your A4 Micro Notes across devices using Cloud Firestore, or work locally inside your browser.
        </p>
      </div>

      <div className="flex gap-1.5 p-1 bg-[#F5F5F5] border border-[#E5E5E5] rounded-xl text-xs font-bold">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setError(null);
          }}
          className={`flex-1 py-2 rounded-lg transition-colors cursor-pointer ${
            mode === 'login'
              ? 'bg-[#111111] text-white'
              : 'text-[#525252] hover:text-[#111111]'
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('signup');
            setError(null);
          }}
          className={`flex-1 py-2 rounded-lg transition-colors cursor-pointer ${
            mode === 'signup'
              ? 'bg-[#E31E24] text-white'
              : 'text-[#525252] hover:text-[#111111]'
          }`}
        >
          Create Account
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#E31E24] font-semibold"
        >
          {error}
        </div>
      )}
      {info && (
        <div className="p-3 rounded-xl bg-white border border-[#111111] text-xs text-[#111111] font-semibold">
          {info}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3 text-sm sm:text-xs">
        {mode === 'signup' && (
          <div>
            <label htmlFor="auth-name" className="font-bold text-[#111111] block mb-1">
              Full Name
            </label>
            <input
              id="auth-name"
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g., Bhagyabrata Gantayat"
              className="w-full px-3 py-2.5 border border-[#D4D4D4] rounded-xl bg-white text-[#111111] focus:border-[#E31E24] focus:outline-none"
            />
          </div>
        )}

        <div>
          <label htmlFor="auth-email" className="font-bold text-[#111111] block mb-1">
            Email Address
          </label>
          <input
            id="auth-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full px-3 py-2.5 border border-[#D4D4D4] rounded-xl bg-white text-[#111111] focus:border-[#E31E24] focus:outline-none"
          />
        </div>

        {mode !== 'reset' && (
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="auth-password" className="font-bold text-[#111111]">
                Password
              </label>
              {mode === 'login' && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('reset');
                    setError(null);
                  }}
                  className="text-[11px] font-bold text-[#E31E24] hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full px-3 py-2.5 border border-[#D4D4D4] rounded-xl bg-white text-[#111111] focus:border-[#E31E24] focus:outline-none"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#E31E24] hover:bg-[#C8191E] text-white font-bold disabled:opacity-50 transition-colors cursor-pointer"
        >
          {busy ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : mode === 'signup' ? (
            <UserPlus className="w-4 h-4" />
          ) : mode === 'reset' ? (
            <Mail className="w-4 h-4" />
          ) : (
            <LogIn className="w-4 h-4" />
          )}
          {mode === 'login' && 'Sign In'}
          {mode === 'signup' && 'Create Free Account'}
          {mode === 'reset' && 'Send Reset Link'}
        </button>

        {mode === 'reset' && (
          <button
            type="button"
            onClick={() => setMode('login')}
            className="w-full py-2 text-xs font-bold text-[#525252] hover:text-[#111111] cursor-pointer"
          >
            Back to Sign In
          </button>
        )}
      </form>

      <div className="relative flex py-1 items-center">
        <div className="flex-grow border-t border-[#E5E5E5]" />
        <span className="shrink mx-3 text-[10px] font-bold uppercase tracking-wider text-[#525252]">OR</span>
        <div className="flex-grow border-t border-[#E5E5E5]" />
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={handleGoogle}
        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#111111] bg-white hover:bg-[#F5F5F5] text-[#111111] text-xs font-bold disabled:opacity-50 transition-colors cursor-pointer"
      >
        <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            d="M21.8 10.23h-9.6v3.94h5.52c-.24 1.28-.96 2.36-2.04 3.08v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.5 0-.7-.06-1.4-.22-2.08ZM12.2 22c2.75 0 5.06-.91 6.75-2.46l-3.3-2.56c-.91.61-2.08.97-3.45.97-2.65 0-4.9-1.79-5.7-4.2H3.1v2.64C4.78 19.72 8.22 22 12.2 22ZM6.5 13.75a6.06 6.06 0 0 1 0-3.5V7.61H3.1a10 10 0 0 0 0 8.78l3.4-2.64Zm5.7-7.7c1.5 0 2.84.51 3.9 1.52l2.92-2.92C17.25 3 14.95 2 12.2 2 8.22 2 4.78 4.28 3.1 7.61l3.4 2.64c.8-2.41 3.05-4.2 5.7-4.2Z"
          />
        </svg>
        Continue with Google
      </button>

      {onContinueOffline && (
        <button
          type="button"
          onClick={onContinueOffline}
          className="w-full py-2 text-xs font-bold text-[#E31E24] hover:underline cursor-pointer"
        >
          Continue in Local Browser Mode (IndexedDB · No Sign-In Required)
        </button>
      )}
    </div>
  );
}
