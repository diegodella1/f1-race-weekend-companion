import Link from 'next/link';
import type { Meeting, SessionSummary, WeekendSessionState } from '@f1/domain';
import { ApexScreen } from '@/components/shared/apex-screen';
import { HistoricalRefresh } from './historical-refresh';

type Availability = WeekendSessionState | 'processing' | 'unavailable';

export function PreWeekend({ meeting, focusSession, availability = 'upcoming' }: {
  meeting: Meeting;
  focusSession?: SessionSummary | undefined;
  availability?: Availability | undefined;
}) {
  const nextSession = focusSession
    ?? meeting.sessions.find((session) => ['scheduled', 'pre_live'].includes(session.phase))
    ?? meeting.sessions[0];
  const copy = availabilityCopy(availability);
  return (
    <ApexScreen>
      <main className="pre-weekend page-frame">
        <p className="eyebrow">NEXT RACE WEEKEND · {meeting.countryCode}</p>
        <h1>{meeting.name}</h1>
        <p className="pre-weekend__circuit">{meeting.circuitName}</p>
        <section className="countdown-card">
          <small>{copy.label}</small>
          <h2>{nextSession?.name ?? 'Schedule pending'}</h2>
          <time>{nextSession ? new Date(nextSession.startsAt).toLocaleString() : 'Time unavailable'}</time>
          <p>{copy.message}</p>
        </section>
        <ol className="session-schedule">{meeting.sessions.map((session) => <li key={session.id}><span>{session.name}</span><time>{new Date(session.startsAt).toLocaleString()}</time></li>)}</ol>
        <Link className="primary-action" href="/settings">Choose favorite driver</Link>
        {meeting.nextMeeting ? <p className="next-race">After this: <b>{meeting.nextMeeting.name}</b> · {new Date(meeting.nextMeeting.startsAt).toLocaleDateString()}</p> : null}
        {availability === 'processing' ? <HistoricalRefresh /> : null}
      </main>
    </ApexScreen>
  );
}

function availabilityCopy(availability: Availability): { label: string; message: string } {
  if (availability === 'active') return {
    label: 'SESSION IN PROGRESS',
    message: 'OpenF1 Free publishes historical timing after the session ends.'
  };
  if (availability === 'processing') return {
    label: 'RESULTS PROCESSING',
    message: 'Session complete. Historical data will appear when OpenF1 publishes it.'
  };
  if (availability === 'completed') return {
    label: 'LATEST SESSION',
    message: 'Historical timing is available for completed sessions.'
  };
  if (availability === 'unavailable') return {
    label: 'SCHEDULE ONLY',
    message: 'OpenF1 is unavailable. Showing the versioned weekend schedule.'
  };
  return {
    label: 'NEXT SESSION',
    message: 'Historical timing will be available after this session ends.'
  };
}
