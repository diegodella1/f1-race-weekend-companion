import { selectWeekendSession } from '@f1/domain';
import { getRequestRuntime, runtimeHealthMode } from '@/lib/server/runtime';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const runtime = await getRequestRuntime(request);
  const mode = runtimeHealthMode(runtime);
  if (mode === 'schedule') {
    return Response.json({
      provider: runtime.provider.name,
      mode,
      state: 'fresh',
      lastSuccessAt: null,
      consecutiveFailures: 0,
      rateLimited: false,
      message: 'Weekend schedule is current; historical timing is available after each session'
    });
  }
  if (runtime.engine.getHealth().lastSuccessAt === null) {
    const session = selectWeekendSession(runtime.meeting.sessions, new Date())?.session;
    if (session) {
      try {
        await runtime.engine.getSnapshot(session.id, { delaySeconds: 0, favoriteDriverId: null });
      } catch {
        // The engine records provider failures; health remains readable during outages.
      }
    }
  }
  const health = runtime.engine.getHealth(mode);
  return Response.json(health.lastSuccessAt === null && mode === 'historical'
    ? { ...health, state: 'unavailable', message: 'Historical session data is still processing' }
    : health);
}
