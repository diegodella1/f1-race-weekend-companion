import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { cookies } from 'next/headers';
import {
  SystemClock,
  refreshSessionPhases,
  selectWeekendSession,
  type DataMode,
  type Meeting,
  type SeasonCatalog,
  type SessionSnapshot,
  type Track
} from '@f1/domain';
import { OpenF1Adapter, ProviderError, ReplayAdapter, SessionEngine, type TimingProvider } from '@f1/providers';
import { getSeasonCatalog } from './season-catalog';

export type DataProviderMode = 'replay' | 'openf1-free' | 'openf1-live';

export interface AppRuntime {
  provider: TimingProvider;
  providerMode: DataProviderMode;
  dataMode: Exclude<DataMode, 'schedule'>;
  replayAdapter: ReplayAdapter;
  engine: SessionEngine;
  meeting: Meeting;
  track: Track;
}

interface RuntimeCacheEntry {
  promise: Promise<AppRuntime>;
  expiresAt: number;
}

declare global {
  var __f1RuntimePromises: Map<string, RuntimeCacheEntry> | undefined;
}

const replayCookieName = 'f1c_replay_run';
const safeRunId = /^[a-f0-9-]{36}$/u;
const connectedRuntimeTtlMs = 60 * 60_000;

function fixtureDirectory(): string {
  if (process.env.REPLAY_FIXTURE_DIR) return resolve(process.env.REPLAY_FIXTURE_DIR);
  const workspaceFixtureDirectory = resolve(process.cwd(), 'fixtures');
  return existsSync(workspaceFixtureDirectory) ? workspaceFixtureDirectory : resolve(process.cwd(), '../..', 'fixtures');
}

async function createRuntime(): Promise<AppRuntime> {
  const directory = fixtureDirectory();
  const clock = new SystemClock();
  const replayAdapter = await ReplayAdapter.create({
    fixturePath: resolve(directory, '2026-hungary-race.json'),
    eventsPath: resolve(directory, '2026-hungary-race.ndjson'),
    clock
  });
  const providerMode = configuredProviderMode();
  if (providerMode === 'replay') {
    return {
      provider: replayAdapter,
      providerMode,
      dataMode: 'replay',
      replayAdapter,
      engine: new SessionEngine(replayAdapter, clock),
      meeting: replayAdapter.getMeeting(),
      track: replayAdapter.getTrack()
    };
  }

  const dataMode = providerMode === 'openf1-free' ? 'historical' : 'live';
  const provider = new OpenF1Adapter({
    baseUrl: process.env.OPENF1_BASE_URL ?? 'https://api.openf1.org/v1',
    clock,
    access: providerMode === 'openf1-free' ? 'historical' : 'live',
    ...(process.env.OPENF1_USERNAME ? { username: process.env.OPENF1_USERNAME } : {}),
    ...(process.env.OPENF1_PASSWORD ? { password: process.env.OPENF1_PASSWORD } : {}),
    ...(process.env.OPENF1_ACCESS_TOKEN ? { accessToken: process.env.OPENF1_ACCESS_TOKEN } : {})
  });
  const catalog = await getSeasonCatalog();
  const now = clock.now();
  const fallbackMeeting = meetingFromCatalog(catalog, now);
  const meeting = await discoverCurrentMeeting(provider, now).catch((error: unknown) => {
    console.warn('OpenF1 schedule refresh failed; versioned schedule remains active', error instanceof Error ? error.message : 'Unknown provider error');
    return fallbackMeeting;
  }) ?? fallbackMeeting;
  if (!meeting) throw new Error('No current or upcoming 2026 meeting is available');
  const currentMeeting = { ...meeting, sessions: refreshSessionPhases(meeting.sessions, now) };
  const track = trackFromCatalog(catalog, currentMeeting);
  return {
    provider,
    providerMode,
    dataMode,
    replayAdapter,
    engine: new SessionEngine(provider, clock, undefined, dataMode),
    meeting: currentMeeting,
    track
  };
}

export function getRuntime(runId = 'default'): Promise<AppRuntime> {
  const providerMode = configuredProviderMode();
  const key = providerMode === 'replay' ? runId : providerMode;
  const runtimes = globalThis.__f1RuntimePromises ??= new Map();
  const existing = runtimes.get(key);
  if (existing && existing.expiresAt > Date.now()) return existing.promise;
  if (existing) runtimes.delete(key);
  if (runtimes.size >= 100) {
    const oldest = runtimes.keys().next().value as string | undefined;
    if (oldest && oldest !== providerMode) runtimes.delete(oldest);
  }
  const promise = createRuntime().catch((error: unknown) => {
    runtimes.delete(key);
    throw error;
  });
  runtimes.set(key, {
    promise,
    expiresAt: providerMode === 'replay' ? Number.POSITIVE_INFINITY : Date.now() + connectedRuntimeTtlMs
  });
  return promise;
}

export function getRequestRuntime(request: Request): Promise<AppRuntime> {
  const cookieHeader = request.headers.get('cookie') ?? '';
  const runId = cookieHeader.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${replayCookieName}=`))?.slice(replayCookieName.length + 1);
  return getRuntime(runId && safeRunId.test(runId) ? runId : 'default');
}

export async function getServerRuntime(): Promise<AppRuntime> {
  const runId = (await cookies()).get(replayCookieName)?.value;
  return getRuntime(runId && safeRunId.test(runId) ? runId : 'default');
}

export function runtimeHealthMode(runtime: AppRuntime, now = new Date()): DataMode {
  if (runtime.dataMode !== 'historical') return runtime.dataMode;
  return selectWeekendSession(runtime.meeting.sessions, now)?.state === 'completed' ? 'historical' : 'schedule';
}

export async function getRuntimeSnapshot(
  runtime: AppRuntime,
  options: { sessionId?: string; favoriteDriverId?: string | null } = {}
): Promise<SessionSnapshot | null> {
  const selected = selectWeekendSession(runtime.meeting.sessions, new Date());
  const session = options.sessionId
    ? runtime.meeting.sessions.find((candidate) => candidate.id === options.sessionId)
    : selected?.session;
  if (!session) return null;
  if (runtime.dataMode === 'historical') {
    const endsAt = session.endsAt ? Date.parse(session.endsAt) : Number.POSITIVE_INFINITY;
    if (endsAt > Date.now()) return null;
  }
  try {
    return await runtime.engine.getSnapshot(session.id, {
      delaySeconds: 0,
      favoriteDriverId: options.favoriteDriverId ?? null
    });
  } catch (error) {
    if (error instanceof ProviderError) return null;
    throw error;
  }
}

function configuredProviderMode(): DataProviderMode {
  const value = process.env.DATA_PROVIDER;
  if (value === 'openf1-free') return value;
  if (value === 'openf1-live' || value === 'openf1') return 'openf1-live';
  return 'replay';
}

async function discoverCurrentMeeting(provider: TimingProvider, now: Date): Promise<Meeting | null> {
  const from = new Date(now.getTime() - 4 * 24 * 60 * 60_000).toISOString();
  const to = new Date(now.getTime() + 21 * 24 * 60 * 60_000).toISOString();
  const meetings = (await provider.getMeetings({ from, to })).filter((meeting) => !meeting.isCancelled);
  return chooseMeeting(meetings, now);
}

function meetingFromCatalog(catalog: SeasonCatalog, now: Date): Meeting | null {
  const events = catalog.events.filter((event) => event.status !== 'cancelled');
  const event = chooseMeeting(events, now);
  if (!event) return null;
  const circuit = catalog.circuits.find((candidate) => candidate.id === event.circuitId);
  if (!circuit) return null;
  const following = events.find((candidate) => candidate.startsAt > event.startsAt);
  return {
    id: event.id,
    name: event.name,
    countryCode: circuit.countryCode,
    circuitId: circuit.id,
    circuitName: circuit.name,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    isCancelled: false,
    circuitImageUrl: circuit.layoutImageUrl,
    circuitInfoUrl: circuit.layoutSourceUrl,
    sessions: refreshSessionPhases(event.sessions, now),
    ...(following ? { nextMeeting: { id: following.id, name: following.name, startsAt: following.startsAt } } : {})
  };
}

function chooseMeeting<T extends { startsAt: string; endsAt: string }>(meetings: T[], now: Date): T | null {
  const sorted = [...meetings].sort((left, right) => left.startsAt.localeCompare(right.startsAt));
  const nowMs = now.getTime();
  return sorted.find((meeting) => Date.parse(meeting.startsAt) <= nowMs && nowMs <= Date.parse(meeting.endsAt))
    ?? sorted.find((meeting) => Date.parse(meeting.startsAt) > nowMs)
    ?? [...sorted].reverse().find((meeting) => Date.parse(meeting.endsAt) < nowMs)
    ?? null;
}

function trackFromCatalog(catalog: SeasonCatalog, meeting: Meeting): Track {
  const circuit = catalog.circuits.find((candidate) => candidate.id === meeting.circuitId);
  return {
    id: meeting.circuitId,
    name: meeting.circuitName,
    countryCode: meeting.countryCode,
    lengthKm: null,
    laps: null,
    pitLossSec: null,
    drsZones: [],
    sectors: [],
    layoutPath: circuit?.layoutStatus === 'verified' ? circuit.layoutImageUrl : null,
    layoutSourceUrl: circuit?.layoutSourceUrl ?? null,
    layoutVerifiedAt: circuit?.layoutVerifiedAt ?? null,
    layoutStatus: circuit?.layoutStatus ?? 'unavailable'
  };
}
