'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

const refreshIntervalMs = 5 * 60_000;

export function HistoricalRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timeout = window.setTimeout(() => router.refresh(), refreshIntervalMs);
    return () => window.clearTimeout(timeout);
  }, [router]);
  return null;
}
