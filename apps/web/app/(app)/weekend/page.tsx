import { WeekendMode } from '@/components/modes/weekend-mode';
import { PreWeekend } from '@/components/modes/pre-weekend';
import { selectWeekendSession } from '@f1/domain';
import { getRuntimeSnapshot, getServerRuntime } from '@/lib/server/runtime';

export const dynamic = 'force-dynamic';

export default async function WeekendPage() {
  const runtime = await getServerRuntime();
  const selected = selectWeekendSession(runtime.meeting.sessions, new Date());
  if (!selected) return <PreWeekend meeting={runtime.meeting} availability="unavailable" />;
  if (runtime.dataMode === 'historical' && selected.state !== 'completed') {
    return <PreWeekend meeting={runtime.meeting} focusSession={selected.session} availability={selected.state} />;
  }
  const snapshot = await getRuntimeSnapshot(runtime, { sessionId: selected.session.id });
  if (!snapshot) {
    return <PreWeekend meeting={runtime.meeting} focusSession={selected.session} availability="processing" />;
  }
  return <WeekendMode meeting={runtime.meeting} snapshot={snapshot} />;
}
