import type { SessionPhase, SessionSummary } from './models';

export type WeekendSessionState = 'upcoming' | 'active' | 'completed';

export interface SelectedWeekendSession {
  session: SessionSummary;
  state: WeekendSessionState;
}

export function selectWeekendSession(sessions: SessionSummary[], now: Date): SelectedWeekendSession | null {
  const sorted = [...sessions].sort((left, right) => left.startsAt.localeCompare(right.startsAt));
  const active = sorted.find((session) => isActive(session, now));
  if (active) return { session: withCurrentPhase(active, 'live'), state: 'active' };

  const completed = [...sorted].reverse().find((session) => hasEnded(session, now));
  if (completed) return { session: withCurrentPhase(completed, 'finished_provisional'), state: 'completed' };

  const upcoming = sorted.find((session) => Date.parse(session.startsAt) > now.getTime());
  return upcoming
    ? { session: withCurrentPhase(upcoming, upcomingPhase(upcoming, now)), state: 'upcoming' }
    : null;
}

export function refreshSessionPhases(sessions: SessionSummary[], now: Date): SessionSummary[] {
  return sessions.map((session) => {
    if (isActive(session, now)) return withCurrentPhase(session, 'live');
    if (hasEnded(session, now)) return withCurrentPhase(session, 'finished_provisional');
    return withCurrentPhase(session, upcomingPhase(session, now));
  });
}

function isActive(session: SessionSummary, now: Date): boolean {
  const nowMs = now.getTime();
  const endsAtMs = session.endsAt ? Date.parse(session.endsAt) : Number.POSITIVE_INFINITY;
  return Date.parse(session.startsAt) <= nowMs && nowMs < endsAtMs;
}

function hasEnded(session: SessionSummary, now: Date): boolean {
  return session.endsAt !== null && Date.parse(session.endsAt) <= now.getTime();
}

function upcomingPhase(session: SessionSummary, now: Date): SessionPhase {
  return Date.parse(session.startsAt) - now.getTime() <= 30 * 60_000 ? 'pre_live' : 'scheduled';
}

function withCurrentPhase(session: SessionSummary, phase: SessionPhase): SessionSummary {
  return session.phase === phase ? session : { ...session, phase };
}
