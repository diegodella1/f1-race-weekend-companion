import { describe, expect, it } from 'vitest';
import type { SessionSummary } from '../models';
import { selectWeekendSession } from '../weekend';

const sessions: SessionSummary[] = [
  {
    id: 'session:openf1:1',
    name: 'Practice 1',
    kind: 'practice',
    startsAt: '2026-08-21T10:30:00.000Z',
    endsAt: '2026-08-21T11:30:00.000Z',
    phase: 'scheduled'
  },
  {
    id: 'session:openf1:2',
    name: 'Sprint Qualifying',
    kind: 'qualifying',
    startsAt: '2026-08-21T14:30:00.000Z',
    endsAt: '2026-08-21T15:15:00.000Z',
    phase: 'scheduled'
  },
  {
    id: 'session:openf1:3',
    name: 'Race',
    kind: 'race',
    startsAt: '2026-08-23T13:00:00.000Z',
    endsAt: '2026-08-23T15:00:00.000Z',
    phase: 'scheduled'
  }
];

describe('weekend session selection', () => {
  it('selects the next session before a weekend starts', () => {
    expect(selectWeekendSession(sessions, new Date('2026-08-21T09:00:00.000Z'))).toMatchObject({
      state: 'upcoming',
      session: { id: 'session:openf1:1', phase: 'scheduled' }
    });
  });

  it('selects the active session without trusting a stored phase', () => {
    expect(selectWeekendSession(sessions, new Date('2026-08-21T14:45:00.000Z'))).toMatchObject({
      state: 'active',
      session: { id: 'session:openf1:2', phase: 'live' }
    });
  });

  it('selects the latest completed session between sessions', () => {
    expect(selectWeekendSession(sessions, new Date('2026-08-22T09:00:00.000Z'))).toMatchObject({
      state: 'completed',
      session: { id: 'session:openf1:2', phase: 'finished_provisional' }
    });
  });
});
