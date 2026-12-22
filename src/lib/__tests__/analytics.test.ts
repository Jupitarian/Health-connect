import { describe, expect, it } from 'vitest';
import {
  computeMetricStats,
  computeOverallSummary,
  mergeChronometerDays,
  mergeDayRecords,
} from '../analytics';
import {
  buildGoogleHealthAuthorizeUrl,
  civilDateToIso,
  DEFAULT_GOOGLE_HEALTH_SCOPES,
  normalizeGoogleHealthResponses,
  normalizeGoogleIntradayResponses,
} from '../googleHealthConnector';
import { parseHealthConnectText } from '../healthConnectParser';
import {
  buildOuraAuthorizeUrl,
  normalizeOuraIntradayResponses,
  OURA_SCOPES,
  parseOuraExport,
} from '../ouraConnector';
import { buildSampleData } from '../sampleData';

describe('Health Connect deduplication parser', () => {
  it('excludes com.ouraring.oura records so Oura is never compared against itself', () => {
    const payload = JSON.stringify([
      { date: '2026-12-20', steps: 9100, packageName: 'com.google.android.apps.fitness' },
      { date: '2026-12-20', steps: 7200, packageName: 'com.ouraring.oura' },
      { date: '2026-12-21', weightKg: 74.2, packageName: 'com.fitbit.FitbitMobile' },
    ]);

    const { days, report } = parseHealthConnectText(payload, 'health-connect.json');
    expect(report.recordsRead).toBe(3);
    expect(report.recordsExcludedOura).toBe(1);
    expect(days).toHaveLength(2);
    expect(days[0].data.steps).toBe(9100);
    expect(days[1].data.weightKg).toBe(74.2);
  });
});

describe('Oura export parser', () => {
  it('normalizes Oura API v2 style seconds fields into hours and minutes', () => {
    const payload = JSON.stringify({
      data: [
        {
          day: '2026-12-20',
          total_sleep_duration: 27000, // 7.5 hrs
          average_hrv: 62.4,
          lowest_heart_rate: 51,
          latency: 720, // 12 min
          score: 88,
          temperature_deviation: 0.12,
        },
      ],
    });

    const { days, report } = parseOuraExport(payload, 'oura.json');
    expect(report.daysUpdated).toBe(1);
    expect(days[0].data.sleepHours).toBe(7.5);
    expect(days[0].data.sleepLatencyMins).toBe(12);
    expect(days[0].data.readiness).toBe(88);
  });

  it('builds Oura OAuth2 URL including stress and heart_health scopes and default state', () => {
    const url = new URL(
      buildOuraAuthorizeUrl({
        clientId: 'oura-client-123',
        redirectUri: 'http://localhost:5173/callback/oura',
        scopes: [...OURA_SCOPES],
      }),
    );
    expect(url.origin + url.pathname).toBe('https://cloud.ouraring.com/oauth/authorize');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('client_id')).toBe('oura-client-123');
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:5173/callback/oura');
    expect(url.searchParams.get('state')).toBe('marmalade-oura');
    const scopes = url.searchParams.get('scope')?.split(' ') ?? [];
    expect(scopes).toContain('stress');
    expect(scopes).toContain('heart_health');
    expect(scopes).toContain('tag');
  });
});

describe('Google Health API v4 connector', () => {
  it('builds Google Health OAuth2 URL with offline consent and readonly scopes', () => {
    const url = new URL(
      buildGoogleHealthAuthorizeUrl({
        clientId: 'google-client-456.apps.googleusercontent.com',
        redirectUri: 'http://localhost:5173/callback/google',
        scopes: DEFAULT_GOOGLE_HEALTH_SCOPES,
        dataSourceFamily: 'users/me/dataSourceFamilies/google-wearables',
      }),
    );
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('include_granted_scopes')).toBe('true');
    expect(url.searchParams.get('prompt')).toBe('consent');
    expect(url.searchParams.get('state')).toBe('marmalade-google');
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:5173/callback/google');
    expect(url.searchParams.get('scope')).toContain(
      'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly',
    );
    expect(url.searchParams.get('scope')).toContain(
      'https://www.googleapis.com/auth/googlehealth.sleep.readonly',
    );
  });

  it('converts civil dates, date objects, and ISO strings with civilDateToIso', () => {
    expect(civilDateToIso({ year: 2026, month: 12, day: 5 })).toBe('2026-12-05');
    expect(
      civilDateToIso({ date: { year: 2026, month: 1, day: 9 }, time: { hours: 7 } }),
    ).toBe('2026-01-09');
    expect(civilDateToIso('2026-12-21T07:15:00Z')).toBe('2026-12-21');
    expect(civilDateToIso({ year: 2026, month: 13, day: 1 })).toBeNull();
    expect(civilDateToIso(undefined)).toBeNull();
  });

  it('normalizes all 11 Google Health API v4 rollup and reconcile metrics', () => {
    const days = normalizeGoogleHealthResponses({
      stepsRollups: [
        { civilStartTime: { date: { year: 2026, month: 12, day: 20 } }, steps: { countSum: '9842' } },
      ],
      activeEnergyRollups: [
        {
          civilStartTime: { date: { year: 2026, month: 12, day: 20 } },
          activeEnergyBurned: { kcalSum: 512.7 },
        },
      ],
      azmRollups: [
        {
          civilStartTime: { date: { year: 2026, month: 12, day: 20 } },
          activeZoneMinutes: {
            sumInFatBurnHeartZone: 34,
            sumInCardioHeartZone: 12,
            sumInPeakHeartZone: 6,
          },
        },
      ],
      floorsRollups: [
        { civilStartTime: { date: { year: 2026, month: 12, day: 20 } }, floors: { countSum: '14' } },
      ],
      weightRollups: [
        {
          civilStartTime: { date: { year: 2026, month: 12, day: 20 } },
          weight: { weightGramsAvg: 74260 },
        },
      ],
      bodyFatRollups: [
        {
          civilStartTime: { date: { year: 2026, month: 12, day: 20 } },
          bodyFat: { bodyFatPercentageAvg: 18.44 },
        },
      ],
      hydrationRollups: [
        {
          civilStartTime: { date: { year: 2026, month: 12, day: 20 } },
          hydrationLog: { amountConsumed: { millilitersSum: 2350 } },
        },
      ],
      sleepPoints: [
        {
          sleep: {
            interval: { civilEndTime: { date: { year: 2026, month: 12, day: 20 } } },
            metadata: { mainSleep: false },
            summary: { minutesAsleep: 480 },
          },
        },
        {
          sleep: {
            interval: { civilEndTime: '2026-12-20T07:05:00' },
            metadata: { mainSleep: true },
            summary: { minutesAsleep: 420 },
          },
        },
        {
          sleep: {
            interval: { endTime: '2026-12-21T14:00:00Z' },
            metadata: { mainSleep: false },
            summary: { minutesAsleep: 45 },
          },
        },
        {
          sleep: {
            interval: { endTime: '2026-12-21T07:00:00Z' },
            metadata: { mainSleep: false },
            summary: { minutesAsleep: 390 },
          },
        },
      ],
      rhrPoints: [
        {
          dailyRestingHeartRate: {
            date: { year: 2026, month: 12, day: 20 },
            beatsPerMinute: '54',
          },
        },
      ],
      hrvPoints: [
        {
          dailyHeartRateVariability: {
            date: '2026-12-20',
            averageHeartRateVariabilityMilliseconds: 58.36,
          },
        },
      ],
      spo2Points: [
        {
          dailyOxygenSaturation: {
            date: '2026-12-20',
            averagePercentage: 97.64,
          },
        },
        {
          dailyOxygenSaturation: {
            date: '2026-12-21',
            percentage: 98.1,
          },
        },
      ],
    });

    expect(days).toHaveLength(2);
    expect(days[0]).toEqual({
      date: '2026-12-20',
      data: {
        steps: 9842,
        activeCalories: 513,
        azmModerate: 34,
        azmVigorous: 18,
        floorsClimbed: 14,
        weightKg: 74.3,
        bodyFatPct: 18.4,
        hydrationL: 2.35,
        sleepHours: 7, // mainSleep preferred over nap
        rhr: 54,
        hrv: 58.4,
        spo2: 97.6,
      },
    });
    expect(days[1]).toEqual({
      date: '2026-12-21',
      data: {
        sleepHours: 6.5, // longest session when neither is marked mainSleep
        spo2: 98.1,
      },
    });
  });
});

describe('Convergence & divergence analytics', () => {
  it('computes summary stats across the 30-day sample dataset', () => {
    const sample = buildSampleData();
    const summary = computeOverallSummary(sample);
    expect(summary.totalPairs).toBe(180);
    expect(summary.convergencePct).toBeGreaterThan(0);
    expect(summary.convergencePct).toBeLessThanOrEqual(100);

    const hrvStats = computeMetricStats(sample, 'hrv');
    expect(hrvStats.meanDelta).toBeGreaterThan(0); // Oura reads higher HRV in sample
  });

  it('merges imported records by date without clobbering the other source', () => {
    const base = buildSampleData().slice(0, 2);
    const merged = mergeDayRecords(base, 'google', [
      { date: base[0].date, data: { steps: 12345 } },
    ]);
    expect(merged[0].google.steps).toBe(12345);
    expect(merged[0].oura.sleepHours).toBe(base[0].oura.sleepHours);
  });
});

describe('Chronometer intraday normalization & merging', () => {
  it('normalizes Oura sleep_phase_5_min, HRV items, and /heartrate into hourly slots', () => {
    const t0 = new Date(2026, 11, 21, 1, 0, 0).toISOString();
    const tHr = new Date(2026, 11, 21, 14, 15, 0).toISOString();
    const tHr2 = new Date(2026, 11, 21, 14, 45, 0).toISOString();

    const days = normalizeOuraIntradayResponses({
      sleepRows: [
        {
          bedtime_start: t0,
          // 12 x 5-min slots = 1 hour: mostly Deep ('1'), two Light ('2'), one REM ('3'), one Awake ('4')
          sleep_phase_5_min: '111111112234',
          hrv: { timestamp: t0, interval: 1200, items: [60, null, 70] },
        },
      ],
      heartRateRows: [
        { timestamp: tHr, bpm: 80 },
        { timestamp: tHr2, bpm: 90 },
      ],
      targetDates: ['2026-12-21'],
    });

    expect(days).toHaveLength(1);
    expect(days[0].date).toBe('2026-12-21');
    expect(days[0].hours[1].ouraStage).toBe('Deep');
    expect(days[0].hours[1].ouraHrv).toBe(65);
    expect(days[0].hours[14].ouraHr).toBe(85);
    expect(days[0].hours[14].ouraStage).toBe('Awake');
  });

  it('normalizes Google Health hourly steps, heart-rate, intraday HRV, and sleep stages', () => {
    const h2Start = new Date(2026, 11, 21, 2, 0, 0).toISOString();
    const h2End = new Date(2026, 11, 21, 3, 0, 0).toISOString();
    const h17Start = new Date(2026, 11, 21, 17, 0, 0).toISOString();

    const days = normalizeGoogleIntradayResponses({
      hourlyStepsRollups: [
        { startTime: h17Start, steps: { countSum: '1460' } },
      ],
      hourlyHrRollups: [
        { startTime: h17Start, heartRate: { beatsPerMinuteAvg: 108.4 } },
      ],
      intradayHrvPoints: [
        {
          heartRateVariability: {
            sampleTime: { physicalTime: h2Start },
            rootMeanSquareOfSuccessiveDifferencesMilliseconds: 52,
          },
        },
        {
          heartRateVariability: {
            sampleTime: { physicalTime: new Date(2026, 11, 21, 2, 30, 0).toISOString() },
            rootMeanSquareOfSuccessiveDifferencesMilliseconds: 58,
          },
        },
      ],
      sleepPoints: [
        {
          sleep: {
            stages: [
              { startTime: h2Start, endTime: h2End, type: 'REM' },
            ],
          },
        },
      ],
      targetDates: ['2026-12-21'],
    });

    expect(days).toHaveLength(1);
    expect(days[0].hours[2].hcStage).toBe('REM');
    expect(days[0].hours[2].hcHrv).toBe(55);
    expect(days[0].hours[17].hcSteps).toBe(1460);
    expect(days[0].hours[17].hcHr).toBe(108);
    expect(days[0].hours[17].hcStage).toBe('Awake');
  });

  it('merges Oura and Google ChronometerDay arrays without clobbering the other source', () => {
    const emptyHours = (): Array<{
      h: number;
      ouraHrv?: number;
      hcHrv?: number;
      hcSteps?: number;
      hcHr?: number;
      ouraStage?: 'Deep' | 'REM' | 'Light' | 'Awake' | 'Rest';
      hcStage?: 'Deep' | 'REM' | 'Light' | 'Awake' | 'Rest';
    }> => Array.from({ length: 24 }, (_, h) => ({ h }));
    const ouraDay = { date: '2026-12-21', hours: emptyHours() };
    ouraDay.hours[2] = { h: 2, ouraHrv: 64, ouraStage: 'Deep' };

    const hcDay = { date: '2026-12-21', hours: emptyHours() };
    hcDay.hours[2] = { h: 2, hcHrv: 58, hcStage: 'REM' };
    hcDay.hours[17] = { h: 17, hcSteps: 1200, hcHr: 102 };

    const afterOura = mergeChronometerDays([], 'oura', [ouraDay]);
    const merged = mergeChronometerDays(afterOura, 'google', [hcDay]);

    expect(merged).toHaveLength(1);
    expect(merged[0].hours[2]).toEqual({
      h: 2,
      ouraHrv: 64,
      ouraStage: 'Deep',
      hcHrv: 58,
      hcStage: 'REM',
    });
    expect(merged[0].hours[17]).toEqual({ h: 17, hcSteps: 1200, hcHr: 102 });
  });
});
