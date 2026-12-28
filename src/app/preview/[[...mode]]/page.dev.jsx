'use client';

import { useEffect } from 'react';
import { useParams } from 'next/navigation';
import { startPreview } from '@/lib/preview';

/** Development only: /preview shows the dashboard with sample data, /preview/setup the first steps. */
export default function PreviewPage() {
  const { mode } = useParams();
  useEffect(() => startPreview(mode?.[0] === 'setup' ? 'new' : 'owner'), [mode]);
  return null;
}
