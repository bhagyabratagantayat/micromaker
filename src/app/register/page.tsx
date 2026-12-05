import type { Metadata } from 'next';
import { LoginClient } from '@/components/LoginClient';

export const metadata: Metadata = {
  title: 'Create Account – Apna Micro',
  description: 'Create a free Apna Micro account to organize and sync your A4 study micro notes.',
  robots: { index: false, follow: false },
};

export default function RegisterPage() {
  return <LoginClient initialMode="signup" />;
}
