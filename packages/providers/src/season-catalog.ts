import {
  seasonCatalogSchema,
  type CircuitProfile,
  type SeasonCatalog,
  type SeasonEvent,
  type SessionKind,
  type SessionSummary
} from '@f1/domain';
import { z } from 'zod';
import { ProviderError } from './types';

const rawMeetingSchema = z.object({
  meeting_key: z.number().int().nonnegative(),
  meeting_name: z.string().min(1),
  meeting_official_name: z.string().min(1).nullable().optional(),
  location: z.string().min(1),
  country_code: z.string().min(2).max(3),
  country_name: z.string().min(1),
  circuit_key: z.number().int().nonnegative(),
  circuit_short_name: z.string().min(1),
  circuit_type: z.string().nullable().optional(),
  circuit_info_url: z.string().url().nullable().optional(),
  circuit_image: z.string().url().nullable().optional(),
  date_start: z.string(),
  date_end: z.string(),
  year: z.literal(2026),
  is_cancelled: z.boolean().default(false)
});

const rawMeetingsSchema = z.array(rawMeetingSchema);
const rawSessionSchema = z.object({
  session_key: z.number().int().nonnegative(),
  meeting_key: z.number().int().nonnegative(),
  session_name: z.string().min(1),
  date_start: z.string(),
  date_end: z.string().nullable().optional()
});
const rawSessionsSchema = z.array(rawSessionSchema);
type RawMeeting = z.infer<typeof rawMeetingSchema>;
type RawSession = z.infer<typeof rawSessionSchema>;
type CatalogFetcher = (input: string, init?: RequestInit) => Promise<Response>;

export async function syncSeasonCatalog(
  fallback: SeasonCatalog,
  options: { baseUrl?: string; fetcher?: CatalogFetcher; now?: Date } = {}
): Promise<SeasonCatalog> {
  const baseUrl = (options.baseUrl ?? 'https://api.openf1.org/v1').replace(/\/$/u, '');
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? new Date();
  const response = await fetchMeetings(fetcher, `${baseUrl}/meetings?year=2026`);
  const meetings = rawMeetingsSchema.parse(response).filter(isGrandPrix);
  if (meetings.length < 20) throw new ProviderError('OpenF1 returned an incomplete 2026 calendar', 'INVALID_PROVIDER_RESPONSE', false, 502);
  const sessionResponse = await fetchOpenF1(fetcher, `${baseUrl}/sessions?year=2026`, 'sessions');
  const sessions = rawSessionsSchema.parse(sessionResponse);
  assertCompleteSchedule(meetings, sessions);
  return buildCatalog(fallback, meetings, sessions, now);
}

function assertCompleteSchedule(meetings: RawMeeting[], sessions: RawSession[]): void {
  const scheduledMeetingKeys = new Set(sessions.map((session) => session.meeting_key));
  const missing = meetings.filter((meeting) => !meeting.is_cancelled && !scheduledMeetingKeys.has(meeting.meeting_key));
  if (missing.length > 0) {
    throw new ProviderError('OpenF1 returned an incomplete 2026 session schedule', 'INVALID_PROVIDER_RESPONSE', false, 502);
  }
}

async function fetchMeetings(fetcher: CatalogFetcher, url: string): Promise<unknown> {
  return fetchOpenF1(fetcher, url, 'catalog');
}

async function fetchOpenF1(fetcher: CatalogFetcher, url: string, resource: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetcher(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) });
  } catch {
    throw new ProviderError(`2026 ${resource} sync could not connect`, 'PROVIDER_NETWORK_ERROR', true, 503);
  }
  if (!response.ok) throw new ProviderError(`2026 ${resource} sync failed (${response.status})`, 'PROVIDER_ERROR', response.status >= 500, response.status);
  return response.json();
}

function buildCatalog(fallback: SeasonCatalog, meetings: RawMeeting[], sessions: RawSession[], now: Date): SeasonCatalog {
  const approvedCircuits = new Map(fallback.circuits.map((circuit) => [circuit.circuitKey, circuit]));
  const sessionsByMeeting = groupSessionsByMeeting(sessions, now);
  const circuits = uniqueCircuits(meetings).map((meeting) => normalizeCircuit(meeting, approvedCircuits.get(meeting.circuit_key)));
  const events = meetings
    .map((meeting) => normalizeEvent(meeting, sessionsByMeeting.get(meeting.meeting_key) ?? [], now))
    .sort((left, right) => left.startsAt.localeCompare(right.startsAt));
  return seasonCatalogSchema.parse({
    ...fallback,
    generatedAt: now.toISOString(),
    events,
    circuits
  });
}

function uniqueCircuits(meetings: RawMeeting[]): RawMeeting[] {
  const circuits = new Map<number, RawMeeting>();
  for (const meeting of meetings) circuits.set(meeting.circuit_key, meeting);
  return [...circuits.values()];
}

function normalizeEvent(meeting: RawMeeting, sessions: SessionSummary[], now: Date): SeasonEvent {
  const startsAt = requiredIso(meeting.date_start);
  const endsAt = requiredIso(meeting.date_end);
  const status = meeting.is_cancelled ? 'cancelled' : Date.parse(endsAt) < now.getTime() ? 'completed' : 'scheduled';
  return {
    id: `meeting:openf1:${meeting.meeting_key}`,
    meetingKey: meeting.meeting_key,
    name: meeting.meeting_name,
    officialName: meeting.meeting_official_name ?? meeting.meeting_name,
    circuitId: circuitId(meeting.circuit_key),
    startsAt,
    endsAt,
    status,
    sessions
  };
}

function groupSessionsByMeeting(sessions: RawSession[], now: Date): Map<number, SessionSummary[]> {
  const grouped = new Map<number, SessionSummary[]>();
  for (const session of sessions) {
    const kind = sessionKind(session.session_name);
    if (!kind) continue;
    const normalized: SessionSummary = {
      id: `session:openf1:${session.session_key}`,
      name: session.session_name,
      kind,
      startsAt: requiredIso(session.date_start),
      endsAt: session.date_end ? requiredIso(session.date_end) : null,
      phase: sessionPhase(session.date_start, session.date_end ?? null, now)
    };
    const meetingSessions = grouped.get(session.meeting_key) ?? [];
    meetingSessions.push(normalized);
    meetingSessions.sort((left, right) => left.startsAt.localeCompare(right.startsAt));
    grouped.set(session.meeting_key, meetingSessions);
  }
  return grouped;
}

function sessionKind(name: string): SessionKind | null {
  const normalized = name.toLowerCase();
  if (normalized.includes('sprint qualifying') || normalized.includes('shootout') || normalized.includes('qualifying')) return 'qualifying';
  if (normalized.includes('practice')) return 'practice';
  if (normalized.includes('sprint')) return 'sprint';
  if (normalized.includes('race')) return 'race';
  return null;
}

function sessionPhase(startsAt: string, endsAt: string | null, now: Date): SessionSummary['phase'] {
  if (now.getTime() < Date.parse(startsAt) - 30 * 60_000) return 'scheduled';
  if (now.getTime() < Date.parse(startsAt)) return 'pre_live';
  if (endsAt && now.getTime() >= Date.parse(endsAt)) return 'finished_provisional';
  return 'live';
}

function normalizeCircuit(meeting: RawMeeting, approved?: CircuitProfile): CircuitProfile {
  const candidateImage = formulaOneImage(meeting.circuit_image);
  const unchangedAssociation = approved?.upstreamImageUrl === candidateImage;
  return {
    id: circuitId(meeting.circuit_key),
    circuitKey: meeting.circuit_key,
    name: meeting.circuit_short_name,
    location: meeting.location,
    countryCode: meeting.country_code.toUpperCase(),
    countryName: meeting.country_name,
    type: circuitType(meeting.circuit_type),
    upstreamImageUrl: candidateImage,
    layoutImageUrl: unchangedAssociation ? approved.layoutImageUrl : null,
    layoutSourceUrl: unchangedAssociation ? approved.layoutSourceUrl : null,
    layoutStatus: unchangedAssociation ? approved.layoutStatus : 'pending',
    layoutVerifiedAt: unchangedAssociation ? approved.layoutVerifiedAt : null
  };
}

function isGrandPrix(meeting: RawMeeting): boolean {
  return !/testing/iu.test(meeting.meeting_name);
}

function circuitId(key: number): string {
  return `track:openf1:${key}`;
}

function formulaOneImage(value: string | null | undefined): string | null {
  if (!value) return null;
  const url = new URL(value);
  return url.protocol === 'https:' && url.hostname === 'media.formula1.com' ? url.toString() : null;
}

function circuitType(value: string | null | undefined): CircuitProfile['type'] {
  if (/street/iu.test(value ?? '')) return 'Street';
  if (/temporary/iu.test(value ?? '')) return 'Temporary';
  if (/permanent/iu.test(value ?? '')) return 'Permanent';
  return 'Unknown';
}

function requiredIso(value: string): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) throw new ProviderError('OpenF1 returned an invalid catalog date', 'INVALID_PROVIDER_RESPONSE', false, 502);
  return new Date(timestamp).toISOString();
}
