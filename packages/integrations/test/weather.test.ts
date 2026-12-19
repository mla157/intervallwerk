import { describe, expect, it } from 'vitest';
import { normalizeWeatherForecast } from '../src/index';

const unix = (iso: string) => Date.parse(iso) / 1000;

function hourlyOpenWeather(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    dt: unix('2026-12-19T12:00:00Z'),
    main: { temp: 4.5, feels_like: 2.1, humidity: 78 },
    wind: { speed: 4, gust: 10, deg: 200 },
    rain: { '3h': 2.4 },
    snow: { '3h': 0 },
    pop: 0.65,
    weather: [{ id: 801, main: 'Clouds', description: 'few clouds', icon: '02d' }],
    ...overrides,
  };
}

describe('normalizeWeatherForecast', () => {
  it('normalizes OpenWeather-like daily and 3-hourly buckets from forecasts[]', () => {
    const raw = {
      forecasts: [
        {
          id: 7,
          provider: 'OPEN_WEATHER',
          location: 'Berlin',
          label: 'Home',
          lat: 52.52,
          lon: 13.405,
          enabled: true,
          daily: [
            {
              id: '2026-12-19',
              temp: { day: 5.2, min: 1, max: 7, morn: 2, eve: 4, night: 0 },
              feels_like: { day: 2.8, min: -1, max: 5, morn: 0, eve: 2, night: -2 },
              humidity: 80,
              wind_speed: 5,
              wind_gust: 8,
              wind_deg: 220,
              rain: 1.2,
              weather: [{ id: 500, main: 'Rain', description: 'light rain', icon: '10d' }],
            },
            {
              id: '2026-12-20',
              temp: { day: 3, min: 0, max: 4 },
              humidity: 90,
              wind_speed: 10,
              pop: 0.85,
              rain: { '3h': 8.5 },
              weather: [{ id: 202, main: 'Thunderstorm', description: 'thunderstorm with heavy rain', icon: '11d' }],
            },
            {
              id: '2026-12-21',
              temp: { day: -2, min: -5, max: -1 },
              feels_like: { day: -6 },
              humidity: 85,
              wind_speed: 3,
              wind_gust: 4,
              snow: 2.5,
              weather: [{ id: 600, main: 'Snow', description: 'light snow', icon: '13d' }],
            },
          ],
          three_hourly: [
            hourlyOpenWeather(),
            {
              dt_txt: '2026-12-19 15:00:00',
              // dt is intentionally different: dt_txt (local wall-clock) must win.
              dt: unix('2026-12-19T09:00:00Z'),
              main: { temp: 6, feels_like: 5, humidity: 70 },
              wind: { speed: 2.5, gust: 6.5 },
              pop: 1,
              weather: [{ id: 500, main: 'Rain', description: 'thunderstorm' }],
            },
            {
              dt: unix('2026-12-19T18:00:00Z'),
              main: { temp: -1, feels_like: -4, humidity: 88 },
              wind: { speed: 6 },
              snow: { '3h': 1.5 },
              weather: [{ id: 601, main: 'Snow', description: 'snow' }],
            },
          ],
        },
      ],
    };

    const result = normalizeWeatherForecast(raw);
    expect(result.warnings).toEqual([]);
    expect(result.locations).toHaveLength(1);

    const location = result.locations[0];
    expect(location).toMatchObject({
      id: 7,
      provider: 'OPEN_WEATHER',
      location: 'Berlin',
      label: 'Home',
      lat: 52.52,
      lon: 13.405,
      enabled: true,
    });
    expect(location.slots).toHaveLength(6);

    // Daily 1: temperature, feels-like, m/s -> km/h, rain, condition.
    expect(location.slots[0]).toEqual({
      date: '2026-12-19',
      precision: 'daily',
      tempC: 5.2,
      feelsLikeC: 2.8,
      humidityPct: 80,
      windKmh: 18,
      gustKmh: 28.8,
      rainMm: 1.2,
      snow: false,
      storm: false,
      condition: 'light rain',
    });
    expect('time' in location.slots[0]).toBe(false);

    // Daily 2: storm from weather id 2xx, pop fraction -> percent, missing feels_like.
    expect(location.slots[1].tempC).toBe(3);
    expect(location.slots[1].feelsLikeC).toBeUndefined();
    expect(location.slots[1].humidityPct).toBe(90);
    expect(location.slots[1].windKmh).toBe(36);
    expect(location.slots[1].gustKmh).toBeUndefined();
    expect(location.slots[1].rainMm).toBe(8.5);
    expect(location.slots[1].precipProbabilityPct).toBe(85);
    expect(location.slots[1].storm).toBe(true);
    expect(location.slots[1].snow).toBe(false);
    expect(location.slots[1].condition).toBe('thunderstorm with heavy rain');

    // Daily 3: snow from amount + main Snow.
    expect(location.slots[2].tempC).toBe(-2);
    expect(location.slots[2].feelsLikeC).toBe(-6);
    expect(location.slots[2].windKmh).toBe(10.8);
    expect(location.slots[2].gustKmh).toBe(14.4);
    expect(location.slots[2].snowMm).toBe(2.5);
    expect(location.slots[2].snow).toBe(true);
    expect(location.slots[2].storm).toBe(false);
    expect(location.slots[2].condition).toBe('light snow');

    // Hourly 1: unix dt -> UTC date/time, main.*, wind.speed/gust m/s -> km/h.
    expect(location.slots[3]).toEqual({
      date: '2026-12-19',
      time: '12:00',
      precision: 'hourly',
      tempC: 4.5,
      feelsLikeC: 2.1,
      humidityPct: 78,
      windKmh: 14.4,
      gustKmh: 36,
      rainMm: 2.4,
      snowMm: 0,
      precipProbabilityPct: 65,
      snow: false,
      storm: false,
      condition: 'few clouds',
    });

    // Hourly 2: dt_txt local wall-clock wins over dt; storm from description; pop 1 -> 100.
    expect(location.slots[4].date).toBe('2026-12-19');
    expect(location.slots[4].time).toBe('15:00');
    expect(location.slots[4].tempC).toBe(6);
    expect(location.slots[4].feelsLikeC).toBe(5);
    expect(location.slots[4].humidityPct).toBe(70);
    expect(location.slots[4].windKmh).toBe(9);
    expect(location.slots[4].gustKmh).toBe(23.4);
    expect(location.slots[4].precipProbabilityPct).toBe(100);
    expect(location.slots[4].storm).toBe(true);
    expect(location.slots[4].snow).toBe(false);
    expect(location.slots[4].condition).toBe('thunderstorm');

    // Hourly 3: snow from snow['3h'] > 0 and main Snow.
    expect(location.slots[5].date).toBe('2026-12-19');
    expect(location.slots[5].time).toBe('18:00');
    expect(location.slots[5].tempC).toBe(-1);
    expect(location.slots[5].windKmh).toBe(21.6);
    expect(location.slots[5].snowMm).toBe(1.5);
    expect(location.slots[5].snow).toBe(true);
    expect(location.slots[5].storm).toBe(false);
    expect(location.slots[5].condition).toBe('snow');
  });

  it('supports list / hourly / three_hourly / threeHourly bucket variants and falls back past empty hourly', () => {
    const raw = {
      forecasts: [
        { id: 1, label: 'FromList', list: [hourlyOpenWeather()] },
        { id: 2, label: 'FromHourly', hourly: [hourlyOpenWeather()] },
        {
          id: 3,
          label: 'FromThreeHourly',
          hourly: [],
          three_hourly: [hourlyOpenWeather({ dt_txt: '2026-12-19 09:00:00' })],
        },
        { id: 4, label: 'FromCamel', threeHourly: [hourlyOpenWeather()] },
      ],
    };

    const result = normalizeWeatherForecast(raw);
    expect(result.warnings).toEqual([]);
    expect(result.locations.map((location) => location.label)).toEqual([
      'FromList',
      'FromHourly',
      'FromThreeHourly',
      'FromCamel',
    ]);
    for (const location of result.locations) {
      expect(location.slots).toHaveLength(1);
      expect(location.slots[0].precision).toBe('hourly');
      expect(location.slots[0].tempC).toBe(4.5);
      expect(location.slots[0].windKmh).toBe(14.4);
    }
    expect(result.locations[2].slots[0].time).toBe('09:00');
  });

  it('wraps root-level daily/hourly payloads as a single location and falls back to temp.max', () => {
    const raw = {
      label: 'Root',
      daily: [
        {
          dt: unix('2026-12-19T12:00:00Z'),
          temp: { max: 7, min: 1 },
          weather: [{ id: 800, main: 'Clear', description: 'clear sky' }],
        },
      ],
      hourly: [
        {
          dt_txt: '2026-12-19 06:00:00',
          main: { temp: 0.5, humidity: 92 },
          wind: { speed: 2 },
        },
      ],
    };

    const result = normalizeWeatherForecast(raw);
    expect(result.warnings).toEqual([]);
    expect(result.locations).toHaveLength(1);
    expect(result.locations[0].label).toBe('Root');
    expect(result.locations[0].slots).toHaveLength(2);
    expect(result.locations[0].slots[0]).toEqual({
      date: '2026-12-19',
      precision: 'daily',
      tempC: 7,
      snow: false,
      storm: false,
      condition: 'clear sky',
    });
    expect(result.locations[0].slots[1]).toEqual({
      date: '2026-12-19',
      time: '06:00',
      precision: 'hourly',
      tempC: 0.5,
      humidityPct: 92,
      windKmh: 7.2,
      snow: false,
      storm: false,
    });
  });

  it('passes through already-normalized locations/slots without unit conversion', () => {
    const hourlySlot = {
      date: '2026-12-19',
      time: '07:00',
      tempC: 12,
      feelsLikeC: 13.5,
      humidityPct: 55,
      windKmh: 9.5,
      gustKmh: 20,
      rainMm: 0.2,
      snowMm: 0,
      precipProbabilityPct: 15,
      snow: false,
      storm: true,
      condition: 'stormy',
      precision: 'hourly',
    };
    const raw = {
      forecasts: [
        {
          id: 3,
          label: 'Normalized',
          slots: [
            hourlySlot,
            { date: '2026-12-20', tempC: 8, windKmh: 12, precision: 'daily' },
            { date: '2026-12-21', time: '12:00', tempC: 4, precision: 'daily' },
          ],
        },
      ],
    };

    const result = normalizeWeatherForecast(raw);
    expect(result.warnings).toEqual([]);
    const slots = result.locations[0].slots;
    expect(slots[0]).toEqual(hourlySlot);
    // windKmh stays 9.5 km/h (not multiplied by 3.6).
    expect(slots[0].windKmh).toBe(9.5);
    expect(slots[1]).toEqual({
      date: '2026-12-20',
      tempC: 8,
      windKmh: 12,
      precision: 'daily',
      snow: false,
      storm: false,
    });
    expect(slots[2]).toEqual({
      date: '2026-12-21',
      time: '12:00',
      tempC: 4,
      precision: 'daily',
      snow: false,
      storm: false,
    });
  });

  it('accepts an already-normalized { locations } container and a flat slot array', () => {
    const container = {
      locations: [
        {
          id: 9,
          label: 'Container',
          enabled: true,
          error: null,
          slots: [{ date: '2026-12-19', time: '06:00', tempC: 3, precision: 'hourly' }],
        },
      ],
      warnings: [],
    };
    const containerResult = normalizeWeatherForecast(container);
    expect(containerResult.warnings).toEqual([]);
    expect(containerResult.locations[0]).toMatchObject({ id: 9, label: 'Container', enabled: true, error: null });
    expect(containerResult.locations[0].slots[0]).toMatchObject({ date: '2026-12-19', time: '06:00', tempC: 3 });

    const flat = [
      { date: '2026-12-19', tempC: 10, precision: 'daily' },
      null,
      { dt_txt: '2026-12-19 06:00:00', main: { temp: 3 }, wind: { speed: 2 } },
      { id: '2026-12-20', temp: { day: 1, min: -1, max: 2 } },
    ];
    const flatResult = normalizeWeatherForecast(flat);
    expect(flatResult.locations).toHaveLength(1);
    expect(flatResult.locations[0].slots).toHaveLength(3);
    expect(flatResult.locations[0].slots[0]).toMatchObject({ date: '2026-12-19', precision: 'daily', tempC: 10 });
    expect(flatResult.locations[0].slots[1]).toMatchObject({
      date: '2026-12-19',
      time: '06:00',
      precision: 'hourly',
      tempC: 3,
      windKmh: 7.2,
    });
    expect(flatResult.locations[0].slots[2]).toMatchObject({ date: '2026-12-20', precision: 'daily', tempC: 1 });
    expect(flatResult.warnings).toHaveLength(1);
    expect(flatResult.warnings[0]).toMatch(/not an object/);
  });

  it('accepts a single normalized slot object', () => {
    const result = normalizeWeatherForecast({ date: '2026-12-19', time: '08:00', tempC: 5, precision: 'hourly' });
    expect(result.warnings).toEqual([]);
    expect(result.locations).toHaveLength(1);
    expect(result.locations[0].slots).toEqual([
      { date: '2026-12-19', time: '08:00', precision: 'hourly', tempC: 5, snow: false, storm: false },
    ]);
  });

  it('converts OpenWeather-style wind values from m/s to km/h and honors explicit km/h fields', () => {
    const raw = {
      forecasts: [
        {
          daily: [
            { id: '2026-12-19', windKmh: 21, wind_kmh: 19, wind_speed: 10, wind_gust: 5 },
            { id: '2026-12-20', wind_kmh: 12.5, wind_gust_kmh: 30, wind_speed: 20 },
            { id: '2026-12-21', wind_speed: 30, wind_gust: 30 },
          ],
          hourly: [
            { dt_txt: '2026-12-19 12:00:00', wind: { speed: 7.5, gust: 12.5 } },
            { dt_txt: '2026-12-19 15:00:00', wind_speed: 3, wind_gust: 4 },
          ],
        },
      ],
    };

    const slots = normalizeWeatherForecast(raw).locations[0].slots;
    // Explicit km/h wins for wind; OpenWeather-style gust is still converted m/s -> km/h.
    expect(slots[0].windKmh).toBe(21);
    expect(slots[0].gustKmh).toBe(18);
    expect(slots[1].windKmh).toBe(12.5);
    expect(slots[1].gustKmh).toBe(30);
    // No <= 40 "maybe m/s" heuristic: OpenWeather-style fields are always m/s.
    expect(slots[2].windKmh).toBe(108);
    expect(slots[2].gustKmh).toBe(108);
    expect(slots[3].windKmh).toBe(27);
    expect(slots[3].gustKmh).toBe(45);
    expect(slots[4].windKmh).toBe(10.8);
    expect(slots[4].gustKmh).toBe(14.4);
  });

  it('detects storms and snow from ids, text, amounts and explicit normalized flags', () => {
    const slots = normalizeWeatherForecast({
      forecasts: [
        {
          daily: [
            {
              id: '2026-12-19',
              // 2xx weather id is a thunderstorm group even if the text does not say so.
              weather: [{ id: 210, main: 'Squalls', description: 'ragged showers' }],
            },
            {
              id: '2026-12-20',
              rain: 4,
              weather: [{ id: 500, main: 'Rain', description: 'heavy Storm' }],
            },
            {
              id: '2026-12-21',
              // Snow main without a snow amount.
              weather: [{ id: 600, main: 'Snow', description: 'snow' }],
            },
            {
              id: '2026-12-22',
              // Isolated snow amount with a rain condition.
              snow: { '1h': 0.4 },
              weather: [{ id: 500, main: 'Rain', description: 'light rain' }],
            },
            {
              id: '2026-12-23',
              snow: 0,
              weather: [{ id: 500, main: 'Rain', description: 'light rain' }],
            },
            {
              id: '2026-12-24',
              weather: [{ id: 800, main: 'Clear', description: 'clear sky' }],
            },
          ],
          hourly: [
            { date: '2026-12-19', time: '06:00', condition: 'Thunderstorm', tempC: 14 },
            { date: '2026-12-19', time: '09:00', condition: 'Stormy', storm: false, snow: true, tempC: 2 },
            { dt_txt: '2026-12-19 12:00:00', weather: 'not-an-array-shape', main: { temp: 5 } },
          ],
        },
      ],
    }).locations[0].slots;

    expect(slots[0]).toMatchObject({ storm: true, snow: false, condition: 'ragged showers' });
    expect(slots[1]).toMatchObject({ storm: true, snow: false, rainMm: 4, condition: 'heavy Storm' });
    expect(slots[2]).toMatchObject({ storm: false, snow: true });
    expect(slots[3]).toMatchObject({ storm: false, snow: true, snowMm: 0.4 });
    expect(slots[4]).toMatchObject({ storm: false, snow: false, snowMm: 0 });
    expect(slots[5]).toMatchObject({ storm: false, snow: false, condition: 'clear sky' });
    // Explicit booleans on normalized slots win over text inference.
    expect(slots[6]).toMatchObject({ storm: true, snow: false, condition: 'Thunderstorm', precision: 'hourly' });
    expect(slots[7]).toMatchObject({ storm: false, snow: true });
    expect(slots[7].snowMm).toBeUndefined();
    // Unknown weather shapes do not throw.
    expect(slots[8]).toMatchObject({ date: '2026-12-19', time: '12:00', tempC: 5, storm: false, snow: false });
  });

  it('converts pop fractions and percentages safely', () => {
    const make = (pop: unknown) => ({
      id: '2026-12-19',
      pop,
      weather: [{ id: 800, main: 'Clear', description: 'clear sky' }],
    });
    const slots = normalizeWeatherForecast({
      forecasts: [{ daily: [make(0), make(0.65), make(1), make('0.4'), make(40), make(150), make(-1), make(undefined)] }],
    }).locations[0].slots;

    expect(slots[0].precipProbabilityPct).toBe(0);
    expect(slots[1].precipProbabilityPct).toBe(65);
    expect(slots[2].precipProbabilityPct).toBe(100);
    expect(slots[3].precipProbabilityPct).toBe(40);
    expect(slots[4].precipProbabilityPct).toBe(40);
    expect(slots[5].precipProbabilityPct).toBe(100);
    expect(slots[6].precipProbabilityPct).toBeUndefined();
    expect(slots[7].precipProbabilityPct).toBeUndefined();
  });

  it('warns about bad locations/items and keeps the valid leftovers without throwing', () => {
    const raw = {
      forecasts: [
        null,
        { label: 'Broken', daily: 'nope', hourly: { bad: true }, error: 'Provider unavailable' },
        {
          label: 'Mixed',
          daily: [
            null,
            'oops',
            { id: 'not-a-date' },
            { id: '2026-13-40', temp: { day: 1 } },
            { id: '2026-12-19' },
          ],
          three_hourly: [{}, { dt_txt: '2026-12-19 09:00:00' }],
        },
      ],
    };

    const result = normalizeWeatherForecast(raw);
    expect(result.locations).toHaveLength(2);
    expect(result.locations[0]).toMatchObject({
      label: 'Broken',
      error: 'Provider unavailable',
      slots: [],
    });
    expect(result.locations[1].label).toBe('Mixed');
    expect(result.locations[1].slots).toEqual([
      { date: '2026-12-19', precision: 'daily', snow: false, storm: false },
      { date: '2026-12-19', time: '09:00', precision: 'hourly', snow: false, storm: false },
    ]);

    const warnings = result.warnings;
    expect(warnings.some((w) => /Forecast location 0 is not an object/.test(w))).toBe(true);
    expect(warnings.some((w) => /Provider unavailable/.test(w))).toBe(true);
    expect(warnings.some((w) => /"daily" is not an array/.test(w))).toBe(true);
    expect(warnings.some((w) => /"hourly" is not an array/.test(w))).toBe(true);
    expect(warnings.filter((w) => /\(Mixed\): skipped daily item/.test(w))).toHaveLength(4);
    expect(warnings.filter((w) => /\(Mixed\): skipped hourly item/.test(w))).toHaveLength(1);
  });

  it('never throws for empty, null or malformed top-level payloads', () => {
    for (const input of [null, undefined, 'oops', 42, true]) {
      const result = normalizeWeatherForecast(input);
      expect(result.locations).toEqual([]);
      expect(result.warnings.length).toBeGreaterThan(0);
    }

    expect(normalizeWeatherForecast([])).toEqual({ locations: [], warnings: [] });

    const emptyForecasts = normalizeWeatherForecast({ forecasts: [] });
    expect(emptyForecasts.locations).toEqual([]);
    expect(emptyForecasts.warnings.some((w) => /no forecast locations/.test(w))).toBe(true);

    const badForecasts = normalizeWeatherForecast({ forecasts: 'nope' });
    expect(badForecasts.locations).toEqual([]);
    expect(badForecasts.warnings.some((w) => /"forecasts" field is not an array/.test(w))).toBe(true);

    const emptyObject = normalizeWeatherForecast({});
    expect(emptyObject.locations).toEqual([]);
    expect(emptyObject.warnings.length).toBeGreaterThan(0);

    // A location that only has metadata is preserved with no slots and no warnings.
    const metadataOnly = normalizeWeatherForecast({ forecasts: [{ id: 5, label: 'NoData', enabled: false }] });
    expect(metadataOnly.locations).toEqual([{ id: 5, label: 'NoData', enabled: false, slots: [] }]);
    expect(metadataOnly.warnings).toEqual([]);

    // Root-level buckets next to a malformed forecasts field are still parsed.
    const fallbackRoot = normalizeWeatherForecast({
      forecasts: 'bad',
      daily: [{ id: '2026-12-19', temp: { day: 2 }, weather: [{ id: 800, main: 'Clear', description: 'clear sky' }] }],
    });
    expect(fallbackRoot.locations).toHaveLength(1);
    expect(fallbackRoot.locations[0].slots).toHaveLength(1);
    expect(fallbackRoot.warnings.some((w) => /"forecasts" field is not an array/.test(w))).toBe(true);
  });
});
