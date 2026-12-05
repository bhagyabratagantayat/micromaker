'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AuthPanel } from '@/components/AuthPanel';
import { PublicSiteChrome } from '@/components/PublicSiteChrome';
import { completeGoogleRedirectSignIn, subscribeToAuth } from '@/lib/firebase/auth';

export function LoginClient({ initialMode = 'login' }: { initialMode?: 'login' | 'signup' }) {
  const router = useRouter();

  useEffect(() => {
    completeGoogleRedirectSignIn().catch(() => undefined);
    return subscribeToAuth((user) => {
      if (user) router.replace('/');
    });
  }, [router]);

  return (
    <PublicSiteChrome>
      <div className="max-w-md mx-auto px-4 py-8 sm:py-12">
        <AuthPanel
          initialMode={initialMode}
          onSuccess={() => router.replace('/')}
          onContinueOffline={() => router.replace('/')}
        />
      </div>
    </PublicSiteChrome>
  );
}
