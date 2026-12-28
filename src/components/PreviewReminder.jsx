'use client';

import { lazy, Suspense } from 'react';
import { previewMode } from '@/lib/preview';
import useHydrated from '@/lib/useHydrated';

// Development only: production builds leave this out
const PreviewBar = process.env.NODE_ENV === 'development' ? lazy(() => import('@/dev/PreviewBar')) : null;

export default function PreviewReminder() {
  const ready = useHydrated();
  return PreviewBar && ready && previewMode ? <Suspense><PreviewBar /></Suspense> : null;
}
