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
    expect(call.headers.get('user-agent')).toMatch(/intervallwerk/);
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

    const specialEventFetch = mockFetch(async () => jsonResponse({ id: 1 }));
    await makeClient(specialEventFetch).getEvent('a/b c');
    expect(lastCall(specialEventFetch).url).toBe('https://intervals.icu/api/v1/athlete/0/events/a%2Fb%20c');

    const refs = [{ id: 101 }, { external_id: 'ai-coach:demo-2026-12-22' }];
    const deleteFetch = mockFetch(async () => jsonResponse({ eventsDeleted: 2 }));
    const deleteResult = await makeClient(deleteFetch).deleteEvents(refs);
    expect(deleteResult).toEqual({ eventsDeleted: 2 });
    const deleteCall = lastCall(deleteFetch);
    expect(deleteCall.url).toBe('https://intervals.icu/api/v1/athlete/0/events/bulk-delete');
    expect(deleteCall.method).toBe('PUT');
    expect(deleteCall.headers.get('content-type')).toBe('application/json');
    expect(deleteCall.body).toEqual(refs);

    // An empty 204 response is tolerated for deleteEvents (returns null).
    const emptyDeleteFetch = mockFetch(async () => new Response(null, { status: 204 }));
    expect(await makeClient(emptyDeleteFetch).deleteEvents([{ id: 1 }])).toBeNull();
  });

  it('handles weather endpoints: config, normalized forecast, offline raw normalization and activity weather summary', async () => {
    const config = {
      forecasts: [{ id: 1, provider: 'OPEN_WEATHER', location: 'Berlin', label: 'Home', lat: 52.52, lon: 13.4, enabled: true }],
    };
    const configFetch = mockFetch(async () => jsonResponse(config));
    expect(await makeClient(configFetch).getWeatherConfig()).toEqual(config);
    expect(lastCall(configFetch).url).toBe('https://intervals.icu/api/v1/athlete/0/weather-config');

    const rawForecast = {
      forecasts: [
        {
          id: 1,
          provider: 'OPEN_WEATHER',
          location: 'Berlin',
          label: 'Home',
          lat: 52.52,
          lon: 13.4,
          enabled: true,
          daily: [
            {
              id: '2026-12-19',
              temp: { day: 5, min: 1, max: 7 },
              feels_like: { day: 3 },
              humidity: 80,
              wind_speed: 5,
              wind_gust: 8,
              rain: 1.2,
              weather: [{ id: 500, main: 'Rain', description: 'light rain' }],
            },
          ],
          three_hourly: [
            {
              dt: Date.UTC(2026, 11, 19, 12, 0, 0) / 1000,
              main: { temp: 4, feels_like: 2, humidity: 78 },
              wind: { speed: 4, gust: 10 },
              rain: { '3h': 2.4 },
              pop: 0.6,
              weather: [{ id: 800, main: 'Clear', description: 'clear sky' }],
            },
          ],
        },
      ],
    };
    const forecastFetch = mockFetch(async () => jsonResponse(rawForecast));
    const forecast = await makeClient(forecastFetch).getWeatherForecast();
    expect(lastCall(forecastFetch).url).toBe('https://intervals.icu/api/v1/athlete/0/weather-forecast');
    expect(forecast.raw).toEqual(rawForecast);
    expect(forecast.warnings).toEqual([]);
    expect(forecast.locations).toHaveLength(1);
    expect(forecast.locations[0]).toMatchObject({ id: 1, label: 'Home', location: 'Berlin', enabled: true });
    expect(forecast.locations[0].slots).toHaveLength(2);
    expect(forecast.locations[0].slots[0]).toMatchObject({
      date: '2026-12-19',
      precision: 'daily',
      tempC: 5,
      feelsLikeC: 3,
      windKmh: 18,
      gustKmh: 28.8,
      rainMm: 1.2,
      storm: false,
      snow: false,
      condition: 'light rain',
    });
    expect(forecast.locations[0].slots[1]).toMatchObject({
      date: '2026-12-19',
      time: '12:00',
      precision: 'hourly',
      tempC: 4,
      windKmh: 14.4,
      gustKmh: 36,
      rainMm: 2.4,
      precipProbabilityPct: 60,
    });

    // Passing a raw payload normalizes it without making an HTTP request.
    const offlineFetch = mockFetch(async () => {
      throw new Error('fetch should not be called for offline normalization');
    });
    const offline = await makeClient(offlineFetch).getWeatherForecast(rawForecast);
    expect(offlineFetch).not.toHaveBeenCalled();
    expect(offline.raw).toBe(rawForecast);
    expect(offline.locations).toHaveLength(1);
    expect(offline.locations[0].slots).toHaveLength(2);

    // Non-JSON forecast bodies still fail the request (the response contract is JSON).
    const htmlFetch = mockFetch(async () => textResponse('<html>maintenance</html>'));
    const htmlError = await captureError(makeClient(htmlFetch).getWeatherForecast());
    expect(htmlError.status).toBe(200);
    expect(htmlError.message).toMatch(/non-JSON/);

    const summary = {
      average_temp: 12.5,
      average_feels_like: 11.2,
      average_wind_speed: 5.4,
      average_wind_gust: 9.1,
      max_rain: 0.8,
      headwind_percent: 22,
      tailwind_percent: 31,
      description: 'Cool with a headwind on the way out.',
      future_field: true,
    };
    const summaryFetch = mockFetch(async () => jsonResponse(summary));
    expect(await makeClient(summaryFetch).getActivityWeatherSummary('i123456')).toEqual(summary);
    expect(lastCall(summaryFetch).url).toBe('https://intervals.icu/api/v1/activity/i123456/weather-summary');

    const encodedSummaryFetch = mockFetch(async () => jsonResponse({}));
    await makeClient(encodedSummaryFetch).getActivityWeatherSummary('act/1 2');
    expect(lastCall(encodedSummaryFetch).url).toBe('https://intervals.icu/api/v1/activity/act%2F1%202/weather-summary');
  });
});

describe('IntervalsClient error handling', () => {
  it('maps HTTP errors to IntervalsApiError with status, Retry-After seconds and redacted body snippets', async () => {
    const authFetch = mockFetch(async () =>
      jsonResponse(
        { error: `invalid key ${API_KEY}`, icu_api_key: API_KEY, note: 'x'.repeat(900) },
        { status: 401 },
      ),
    );
    const authError = await captureError(makeClient(authFetch).getAthlete());
    expect(authError).toBeInstanceOf(IntervalsApiError);
    expect(authError.name).toBe('IntervalsApiError');
    expect(authError.status).toBe(401);
    expect(authError.message).toContain('HTTP 401');
    expect(authError.message).toContain('[REDACTED]');
    expect(authError.message).not.toContain(API_KEY);
    expect(authError.message).not.toContain(`API_KEY:${API_KEY}`);
    expect(authError.bodySnippet).toBeDefined();
    expect(authError.bodySnippet!.length).toBeLessThan(300);
    expect(authError.bodySnippet!).not.toContain(API_KEY);
    expect(authError.message.length).toBeLessThan(500);

    const rateFetch = mockFetch(async () => textResponse('slow down', { status: 429, headers: { 'Retry-After': '120' } }));
    const rateError = await captureError(makeClient(rateFetch).listActivities('2026-01-01', '2026-01-31'));
    expect(rateError.status).toBe(429);
    expect(rateError.retryAfterSeconds).toBe(120);
    expect(rateError.bodySnippet).toBe('slow down');
    expect(rateError.message).toContain('HTTP 429');
    expect(rateError.message).toContain('slow down');

    // An HTTP-date Retry-After is not numeric and is ignored.
    const dateFetch = mockFetch(async () =>
      new Response('busy', { status: 429, headers: { 'Retry-After': 'Wed, 21 Oct 2026 07:28:00 GMT' } }),
    );
    const dateError = await captureError(makeClient(dateFetch).getAthlete());
    expect(dateError.status).toBe(429);
    expect(dateError.retryAfterSeconds).toBeUndefined();
    expect(dateError.bodySnippet).toBe('busy');

    // No body -> no snippet / retry-after values.
    const emptyFetch = mockFetch(async () => new Response(null, { status: 429 }));
    const emptyError = await captureError(makeClient(emptyFetch).getAthlete());
    expect(emptyError.status).toBe(429);
    expect(emptyError.bodySnippet).toBeUndefined();
    expect(emptyError.retryAfterSeconds).toBeUndefined();

    const longFetch = mockFetch(async () => textResponse('y'.repeat(1000), { status: 500 }));
    const longError = await captureError(makeClient(longFetch).getAthlete());
    expect(longError.status).toBe(500);
    expect(longError.bodySnippet!.length).toBeLessThan(300);
    expect(longError.message).toContain('HTTP 500');
    // Without a numeric Retry-After header the value stays undefined.
    expect(longError.retryAfterSeconds).toBeUndefined();
  });

  it('maps network failures and abort/timeout errors to IntervalsApiError with status 0', async () => {
    const networkFetch = mockFetch(async () => {
      throw new TypeError(`fetch failed while using ${API_KEY}`);
    });
    const networkError = await captureError(makeClient(networkFetch).getAthlete());
    expect(networkError).toBeInstanceOf(IntervalsApiError);
    expect(networkError.status).toBe(0);
    expect(networkError.message).toMatch(/network/i);
    expect(networkError.message).toContain('fetch failed');
    expect(networkError.message).not.toContain(API_KEY);

    const timeoutFetch = mockFetch(async () => {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    });
    const timeoutError = await captureError(makeClient(timeoutFetch, { timeoutMs: 1234 }).getAthlete());
    expect(timeoutError.status).toBe(0);
    expect(timeoutError.message).toMatch(/timed out/i);
    expect(timeoutError.message).toContain('1234ms');

    const abortFetch = mockFetch(async () => {
      throw new DOMException('Aborted', 'AbortError');
    });
    const abortError = await captureError(makeClient(abortFetch, { timeoutMs: 50 }).getAthlete());
    expect(abortError.status).toBe(0);
    expect(abortError.message).toMatch(/timed out/i);

    // The configured timeoutMs is wired through AbortSignal.timeout.
    const capturedSignals: AbortSignal[] = [];
    const okFetch = mockFetch(async (_input, init) => {
      if (init?.signal) capturedSignals.push(init.signal);
      return jsonResponse([]);
    });
    await makeClient(okFetch, { timeoutMs: 25 }).listActivities('2026-01-01', '2026-01-02');
    expect(capturedSignals).toHaveLength(1);
    expect(capturedSignals[0]).toBeInstanceOf(AbortSignal);
    expect(capturedSignals[0].aborted).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(capturedSignals[0].aborted).toBe(true);
    expect((capturedSignals[0].reason as { name?: string } | undefined)?.name).toBe('TimeoutError');
  });

  it('fails meaningfully on non-JSON, wrong shapes and empty bodies, and tolerates json()-only mocks', async () => {
    const htmlFetch = mockFetch(async () =>
      textResponse('<html>not json</html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    );
    const htmlError = await captureError(makeClient(htmlFetch).listActivities('2026-01-01', '2026-01-31'));
    expect(htmlError.status).toBe(200);
    expect(htmlError.message).toMatch(/non-JSON/);
    expect(htmlError.bodySnippet).toBe('<html>not json</html>');

    const objectInsteadOfArray = await captureError(
      makeClient(mockFetch(async () => jsonResponse({ activities: [] }))).listActivities('2026-01-01', '2026-01-31'),
    );
    expect(objectInsteadOfArray.status).toBe(200);
    expect(objectInsteadOfArray.message).toMatch(/expected an array but received an object/);

    const settingsObject = await captureError(
      makeClient(mockFetch(async () => jsonResponse({ ftp: 280 }))).getSportSettings(),
    );
    expect(settingsObject.message).toMatch(/expected an array but received an object/);

    const createObject = await captureError(
      makeClient(mockFetch(async () => jsonResponse({ id: 1 }))).createEvents([
        { category: 'NOTE', start_date_local: '2026-12-22T00:00:00', name: 'x' },
      ]),
    );
    expect(createObject.message).toMatch(/expected an array but received an object/);

    const arrayInsteadOfObject = await captureError(
      makeClient(mockFetch(async () => jsonResponse([{ id: 'x' }]))).getAthlete(),
    );
    expect(arrayInsteadOfObject.message).toMatch(/expected an object but received an array/);

    const nullAthlete = await captureError(makeClient(mockFetch(async () => jsonResponse(null))).getAthlete());
    expect(nullAthlete.message).toMatch(/expected an object but received null/);

    const emptyFetch = mockFetch(async () => new Response('', { status: 200 }));
    const emptyError = await captureError(makeClient(emptyFetch).getAthlete());
    expect(emptyError.status).toBe(200);
    expect(emptyError.message).toMatch(/empty response/);

    // Weather forecast tolerates JSON null and reports warnings instead of crashing.
    const nullForecast = await makeClient(mockFetch(async () => jsonResponse(null))).getWeatherForecast();
    expect(nullForecast.raw).toBeNull();
    expect(nullForecast.locations).toEqual([]);
    expect(nullForecast.warnings.length).toBeGreaterThan(0);

    // A minimal Response-like mock that only implements json() still works.
    const jsonOnlyMock = mockFetch(async () =>
      ({
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers(),
        json: async () => [{ id: 'a1', type: 'Ride' }],
      }) as unknown as Response,
    );
    const fromJsonOnly = await makeClient(jsonOnlyMock).listActivities('2026-01-01', '2026-01-31');
    expect(fromJsonOnly).toEqual([{ id: 'a1', type: 'Ride' }]);
  });

  it('testConnection returns ok with a sanitized athlete or a stable failure without throwing', async () => {
    const okFetch = mockFetch(async () => jsonResponse({ id: 'i1', name: 'Alex', icu_api_key: 'secret-key-xyz' }));
    const okResult = await makeClient(okFetch).testConnection();
    expect(okResult).toEqual({ ok: true, athlete: { id: 'i1', name: 'Alex' } });
    expect(JSON.stringify(okResult)).not.toContain('secret-key-xyz');

    const unauthorized = await makeClient(
      mockFetch(async () => jsonResponse({ error: 'bad key' }, { status: 401 })),
    ).testConnection();
    expect(unauthorized).toEqual({ ok: false, error: 'Invalid Intervals.icu API key', status: 401 });

    const rateLimited = await makeClient(mockFetch(async () => textResponse('too many', { status: 429 }))).testConnection();
    expect(rateLimited.ok).toBe(false);
    if (!rateLimited.ok) {
      expect(rateLimited.error).toMatch(/rate limit/i);
      expect(rateLimited.status).toBe(429);
    }

    const serverError = await makeClient(mockFetch(async () => textResponse('boom', { status: 500 }))).testConnection();
    expect(serverError.ok).toBe(false);
    if (!serverError.ok) {
      expect(serverError.status).toBe(500);
      expect(serverError.error).toContain('HTTP 500');
    }

    const network = await makeClient(
      mockFetch(async () => {
        throw new TypeError('fetch failed');
      }),
    ).testConnection();
    expect(network.ok).toBe(false);
    if (!network.ok) {
      expect(network.status).toBe(0);
      expect(network.error).toMatch(/^Network error:/);
    }

    const timeout = await makeClient(
      mockFetch(async () => {
        throw new DOMException('timeout', 'TimeoutError');
      }),
      { timeoutMs: 4321 },
    ).testConnection();
    expect(timeout.ok).toBe(false);
    if (!timeout.ok) {
      expect(timeout.status).toBe(0);
      expect(timeout.error).toMatch(/Network error:.*timed out.*4321ms/);
    }

    const forbidden = await makeClient(mockFetch(async () => jsonResponse({}, { status: 403 }))).testConnection();
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) {
      expect(forbidden.status).toBe(403);
      expect(forbidden.error).toMatch(/denied/i);
    }
  });

  it('never logs API keys or secrets to the console during failures', async () => {
    const spies = [
      vi.spyOn(console, 'log').mockImplementation(() => {}),
      vi.spyOn(console, 'info').mockImplementation(() => {}),
      vi.spyOn(console, 'warn').mockImplementation(() => {}),
      vi.spyOn(console, 'error').mockImplementation(() => {}),
      vi.spyOn(console, 'debug').mockImplementation(() => {}),
    ];
    const fetchMock = mockFetch(async () =>
      jsonResponse(
        { error: `invalid key ${API_KEY}`, icu_api_key: API_KEY, authorization: `Basic ${API_KEY}` },
        { status: 401 },
      ),
    );
    const client = makeClient(fetchMock);
    const error = await captureError(client.getAthlete());
    expect(error.message).not.toContain(API_KEY);
    await client.testConnection();
    await captureError(client.listActivities('2026-01-01', '2026-01-31'));
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it('falls back to the global fetch when fetchImpl is not supplied', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse([{ id: 'global' }]));
    const client = new IntervalsClient({ apiKey: API_KEY });
    const result = await client.listActivities('2026-01-01', '2026-01-02');
    expect(result).toEqual([{ id: 'global' }]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0][0])).toBe(
      'https://intervals.icu/api/v1/athlete/0/activities?oldest=2026-01-01&newest=2026-01-02',
    );
  });
});
