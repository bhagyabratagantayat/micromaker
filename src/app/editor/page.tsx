import type { Metadata } from 'next';
import { Suspense } from 'react';
import { EditorWorkspaceLoader } from '@/components/EditorWorkspaceLoader';
import { AmLoadingScreen } from '@/components/ui/DesignSystem';

export const metadata: Metadata = {
  title: 'A4 Studio – Apna Micro',
  description: 'Apna Micro private A4 notes editing workspace.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function EditorStaticPage() {
  return (
    <Suspense fallback={<AmLoadingScreen message="Loading Apna Micro A4 Studio..." />}>
      <EditorWorkspaceLoader />
    </Suspense>
  );
}
