import type { Metadata } from 'next';
import { LoginClient } from '@/components/LoginClient';

export const metadata: Metadata = {
  title: 'Sign In – Apna Micro',
  description: 'Sign in or create a free Apna Micro account to sync your A4 study notes.',
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return <LoginClient />;
}
