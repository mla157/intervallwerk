import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  IntervalsApiError,
  IntervalsClient,
  type IntervalsClientConfig,
  type IcuEventPayload,
} from '../src/index';

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
type FetchMock = ReturnType<typeof vi.fn<FetchLike>>;

const API_KEY = 'test-api-key-123';

function mockFetch(handler: FetchLike): FetchMock {
  return vi.fn<FetchLike>(handler);
}

function makeClient(fetchMock: FetchMock, overrides: Partial<IntervalsClientConfig> = {}): IntervalsClient {
  return new IntervalsClient({
    apiKey: API_KEY,
    fetchImpl: fetchMock as unknown as typeof fetch,
    userAgent: 'unit-test-agent',
    ...overrides,
  });
}

function jsonResponse(
  body: unknown,
  init: { status?: number; statusText?: string; headers?: Record<string, string> } = {},
): Response {
  const status = init.status ?? 200;
  return new Response(JSON.stringify(body), {
    status,
    statusText: init.statusText ?? '',
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
}

function textResponse(body: string, init: { status?: number; headers?: Record<string, string> } = {}): Response {
  return new Response(body, {
    status: init.status ?? 200,
    headers: { 'Content-Type': 'text/plain', ...(init.headers ?? {}) },
  });
}

function lastCall(fetchMock: FetchMock, index = 0): { url: string; method: string | undefined; headers: Headers; body: unknown; signal: AbortSignal | undefined } {
  const call = fetchMock.mock.calls[index];
  if (!call) throw new Error(`fetch call ${index} was not made`);
  const [input, init] = call;
  return {
    url: String(input),
    method: init?.method,
    headers: new Headers(init?.headers),
    body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    signal: init?.signal ?? undefined,
  };
}

async function captureError(promise: Promise<unknown>): Promise<IntervalsApiError> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof IntervalsApiError) return err;
    throw err;
  }
  throw new Error('Expected the promise to reject with IntervalsApiError');
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('IntervalsClient', () => {
  it('sends Basic auth as API_KEY:<apiKey> to the default base URL with query params and a timeout signal', async () => {
    const fetchMock = mockFetch(async () => jsonResponse([{ id: 'a1', type: 'Ride' }]));
    const client = makeClient(fetchMock);

    const result = await client.listActivities('2026-01-01', '2026-01-31');
    expect(result).toEqual([{ id: 'a1', type: 'Ride' }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const call = lastCall(fetchMock);
    expect(call.url).toBe('https://intervals.icu/api/v1/athlete/0/activities?oldest=2026-01-01&newest=2026-01-31');
    expect(call.method).toBe('GET');
    expect(call.headers.get('authorization')).toBe(`Basic ${Buffer.from(`API_KEY:${API_KEY}`).toString('base64')}`);
    expect(call.headers.get('accept')).toBe('application/json');
    expect(call.headers.get('user-agent')).toBe('unit-test-agent');
    expect(call.headers.get('content-type')).toBeNull();
    expect(call.body).toBeUndefined();
    expect(call.signal).toBeInstanceOf(AbortSignal);
    // The API key must never appear in the URL.
    expect(call.url).not.toContain(API_KEY);
  });

  it('normalizes baseUrl, encodes athleteId path segments, URL-encodes query values and defaults the User-Agent', async () => {
    const customFetch = mockFetch(async () => jsonResponse([]));
    const custom = makeClient(customFetch, { baseUrl: 'https://example.test/icu/api/v1///', athleteId: 'i12345' });
    await custom.listWellness('2026-01-01', '2026-02-01');
    expect(lastCall(customFetch).url).toBe(
      'https://example.test/icu/api/v1/athlete/i12345/wellness?oldest=2026-01-01&newest=2026-02-01',
    );

    const specialFetch = mockFetch(async () => jsonResponse([]));
    const special = makeClient(specialFetch, { athleteId: 'a/b c?d', userAgent: undefined });
    await special.listEvents('2026-01-01T00:00:00+02:00', '2026-01-07T23:59:59+02:00');
    const call = lastCall(specialFetch);
    expect(call.url).toBe(
      'https://intervals.icu/api/v1/athlete/a%2Fb%20c%3Fd/events?oldest=2026-01-01T00%3A00%3A00%2B02%3A00&newest=2026-01-07T23%3A59%3A59%2B02%3A00',
    );
    expect(call.headers.get('user-agent')).toMatch(/ai-coach/);
  });

  it('getAthlete returns only whitelisted fields, strips secrets and sanitizes embedded sportSettings', async () => {
    const rawAthlete = {
      id: 'i12345',
      name: 'Alex Rider',
      firstname: 'Alex',
      lastname: 'Rider',
      timezone: 'Europe/Berlin',
      weight: 72.5,
      icu_weight: 71.8,
      icu_resting_hr: 48,
      sex: 'M',
      city: 'Berlin',
      state: 'BE',
      country: 'DE',
      measurement_preference: 'METRIC',
      fahrenheit: false,
      locale: 'de_DE',
      icu_date_of_birth: '1990-05-01',
      active_sport: 'Ride',
      sports: ['Ride', 'Run'],
      sport_filters: [{ field: 'type', value: 'Ride' }],
      // Secrets / private fields that must never be returned:
      email: 'alex@example.com',
      icu_api_key: 'super-secret-api-key',
      icu_friend_invite_token: 'invite-token',
      private_wellness_keys: ['menstrual_cycle'],
      bio: 'private bio',
      has_password: true,
      scope: 'FULL',
      sportSettings: [
        {
          id: 1,
          types: ['Ride'],
          ftp: 280,
          indoor_ftp: 270,
          lthr: 168,
          max_hr: 190,
          w_prime: 20000,
          power_zones: [55, 75, 90, 105, 120, 150],
          updated: '2026-12-01',
          api_key: 'nested-secret',
          email: 'nested@example.com',
        },
        'not-an-object',
        { id: 2, types: ['Run'], lthr: 170, threshold_pace: 4.2, pace_units: 'MINS_PER_KM' },
      ],
    };
    const fetchMock = mockFetch(async () => jsonResponse(rawAthlete));
    const client = makeClient(fetchMock);

    const athlete = await client.getAthlete();
    expect(lastCall(fetchMock).url).toBe('https://intervals.icu/api/v1/athlete/0');
    expect(athlete).toEqual({
      id: 'i12345',
      name: 'Alex Rider',
      firstname: 'Alex',
      timezone: 'Europe/Berlin',
      weight: 72.5,
      icu_weight: 71.8,
      icu_resting_hr: 48,
      sex: 'M',
      city: 'Berlin',
      state: 'BE',
      country: 'DE',
      measurement_preference: 'METRIC',
      fahrenheit: false,
      locale: 'de_DE',
      icu_date_of_birth: '1990-05-01',
      active_sport: 'Ride',
      sports: ['Ride', 'Run'],
      sport_filters: [{ field: 'type', value: 'Ride' }],
      sportSettings: [
        {
          id: 1,
          types: ['Ride'],
          ftp: 280,
          indoor_ftp: 270,
          lthr: 168,
          max_hr: 190,
          w_prime: 20000,
          power_zones: [55, 75, 90, 105, 120, 150],
          updated: '2026-12-01',
        },
        { id: 2, types: ['Run'], lthr: 170, threshold_pace: 4.2, pace_units: 'MINS_PER_KM' },
      ],
    });

    const serialized = JSON.stringify(athlete);
    for (const secret of ['super-secret-api-key', 'alex@example.com', 'invite-token', 'private bio', 'nested-secret', 'menstrual_cycle']) {
      expect(serialized).not.toContain(secret);
    }
    expect(athlete).not.toHaveProperty('icu_api_key');
    expect(athlete).not.toHaveProperty('email');
    expect(athlete).not.toHaveProperty('lastname');

    // Minimal / odd payloads still produce a sanitized athlete.
    const minimal = await makeClient(mockFetch(async () => jsonResponse({ id: 42, icu_api_key: 'k' }))).getAthlete();
    expect(minimal).toEqual({ id: '42' });

    const missingId = await makeClient(mockFetch(async () => jsonResponse({ name: 'No Id' })), { athleteId: 'i99' }).getAthlete();
    expect(missingId).toEqual({ id: 'i99', name: 'No Id' });
  });

  it('getSportSettings and list endpoints use the expected paths and tolerate null list responses', async () => {
    const settings = [{ id: 1, types: ['Ride'], ftp: 280, lthr: 168, max_hr: 190 }];
    const settingsFetch = mockFetch(async () => jsonResponse(settings));
    expect(await makeClient(settingsFetch).getSportSettings()).toEqual(settings);
    expect(lastCall(settingsFetch).url).toBe('https://intervals.icu/api/v1/athlete/0/sport-settings');

    const activitiesFetch = mockFetch(async () => jsonResponse(null));
    expect(await makeClient(activitiesFetch).listActivities('2026-01-01', '2026-01-31')).toEqual([]);
    expect(lastCall(activitiesFetch).url).toBe(
      'https://intervals.icu/api/v1/athlete/0/activities?oldest=2026-01-01&newest=2026-01-31',
    );

    const wellnessFetch = mockFetch(async () => jsonResponse(null));
    expect(await makeClient(wellnessFetch).listWellness('2026-01-01', '2026-01-31')).toEqual([]);
    expect(lastCall(wellnessFetch).url).toBe(
      'https://intervals.icu/api/v1/athlete/0/wellness?oldest=2026-01-01&newest=2026-01-31',
    );

    const eventsFetch = mockFetch(async () => jsonResponse(null));
    expect(await makeClient(eventsFetch).listEvents('2026-01-01', '2026-04-30')).toEqual([]);
    expect(lastCall(eventsFetch).url).toBe(
      'https://intervals.icu/api/v1/athlete/0/events?oldest=2026-01-01&newest=2026-04-30',
    );

    // Sparse objects with missing optional fields are returned untouched (no crash).
    const sparse = [{ id: 'w1' }, { id: 'w2', hrv: null, ctl: 55.2, sportInfo: [{ type: 'Ride', eftp: 281 }] }];
    expect(await makeClient(mockFetch(async () => jsonResponse(sparse))).listWellness('a', 'b')).toEqual(sparse);
  });

  it('createEvents, getEvent and deleteEvents use the documented endpoints and payloads', async () => {
    const events: IcuEventPayload[] = [
      {
        category: 'WORKOUT',
        start_date_local: '2026-12-22T00:00:00',
        type: 'Ride',
        name: 'VO2max 5x4',
        description: 'Warmup\n- 10m 60%',
        moving_time: 2760,
        target: 'POWER',
        external_id: 'ai-coach:demo-2026-12-22',
        indoor: false,
      },
      {
        category: 'NOTE',
        start_date_local: '2026-12-23T00:00:00',
        name: 'Rest day',
        description: 'Sleep well',
      },
    ];

    const createFetch = mockFetch(async () => jsonResponse([{ id: 101, name: 'VO2max 5x4' }]));
    const created = await makeClient(createFetch).createEvents(events);
    expect(created).toEqual([{ id: 101, name: 'VO2max 5x4' }]);
    const createCall = lastCall(createFetch);
    expect(createCall.url).toBe('https://intervals.icu/api/v1/athlete/0/events/bulk?upsert=false');
    expect(createCall.method).toBe('POST');
    expect(createCall.headers.get('content-type')).toBe('application/json');
    expect(createCall.body).toEqual(events);

    const upsertFetch = mockFetch(async () => jsonResponse([{ id: 101 }]));
    await makeClient(upsertFetch).createEvents(events, { upsert: true });
    expect(lastCall(upsertFetch).url).toBe('https://intervals.icu/api/v1/athlete/0/events/bulk?upsert=true');
    expect(lastCall(upsertFetch).method).toBe('POST');

    const eventFetch = mockFetch(async () => jsonResponse({ id: 101, name: 'VO2max 5x4', workout_doc: { steps: [] } }));
    const event = await makeClient(eventFetch).getEvent(101);
    expect(event).toEqual({ id: 101, name: 'VO2max 5x4', workout_doc: { steps: [] } });
    expect(lastCall(eventFetch).url).toBe('https://intervals.icu/api/v1/athlete/0/events/101');

    await makeClient(mockFetch(async () => jsonResponse({ id: 1 }))).getEvent('a/b');
    expect(fetchMockUrlOf(mockFetch)).toBeUndefined(); // placeholder replaced below
  });
});

// __REST_TESTS__
