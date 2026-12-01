import { StrategyMode } from '@/components/strategy/strategy-mode';
import { getRuntimeSnapshot, getServerRuntime } from '@/lib/server/runtime';

export const dynamic = 'force-dynamic';

export default async function StrategyPage({ searchParams }: { searchParams: Promise<{ a?: string; b?: string }> }) {
  const params = await searchParams;
  const runtime = await getServerRuntime();
  const snapshot = await getRuntimeSnapshot(runtime, { favoriteDriverId: params.a ?? null });
  if (!snapshot) return <main className="center-state"><h1>Strategy unavailable</h1><p>Historical timing appears after the current session is published.</p></main>;
  return <StrategyMode meeting={runtime.meeting} initialSnapshot={snapshot} requestedPrimaryId={params.a ?? null} requestedRivalId={params.b ?? null} />;
}
