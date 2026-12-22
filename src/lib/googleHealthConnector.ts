import type {
  ChronometerDay,
  GoogleDaily,
  GoogleDataSourceFamily,
  GoogleHealthAuthConfig,
  GoogleHealthTokenSet,
  HourlySlot,
  SleepStageLabel,
} from '../types/health';

export interface NormalizedGoogleDay {
  date: string;
  data: GoogleDaily;
}

export interface GoogleScopeOption {
  scope: string;
  label: string;
  detail: string;
}

export const GOOGLE_HEALTH_SCOPES: GoogleScopeOption[] = [
  {
    scope: 'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly',
    label: 'activity_and_fitness',
    detail: 'Steps, active calories, AZM, floors',
  },
  {
    scope: 'https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly',
    label: 'health_metrics',
    detail: 'RHR, HRV, SpO₂, weight, body fat',
  },
  {
    scope: 'https://www.googleapis.com/auth/googlehealth.sleep.readonly',
    label: 'sleep',
    detail: 'Main sleep & naps',
  },
  {
    scope: 'https://www.googleapis.com/auth/googlehealth.nutrition.readonly',
    label: 'nutrition',
    detail: 'Hydration logs',
  },
];

export const DEFAULT_GOOGLE_HEALTH_SCOPES: string[] = GOOGLE_HEALTH_SCOPES.map((s) => s.scope);

export const GOOGLE_DATA_SOURCE_FAMILIES: Array<{
  value: GoogleDataSourceFamily;
  label: string;
  note: string;
}> = [
  {
    value: 'users/me/dataSourceFamilies/google-wearables',
    label: 'google-wearables (Pixel Watch / Fitbit)',
    note: 'Isolates Google wearable telemetry from Oura writes.',
  },
  {
    value: 'users/me/dataSourceFamilies/google-sources',
    label: 'google-sources (Google apps & devices)',
    note: 'Includes Pixel Watch, Fitbit, and Google Fit app entries.',
  },
  {
    value: 'users/me/dataSourceFamilies/all-sources',
    label: 'all-sources (All Health Connect apps)',
    note: 'Includes third-party apps (may overlap with Oura if synced).',
  },
];

export class GoogleUnauthorizedError extends Error {
  constructor(message = 'Google Health access token expired or unauthorized (401).') {
    super(message);
    this.name = 'GoogleUnauthorizedError';
  }
}

const num = (v: unknown): number | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

function toLocalDateObj(d: Date): { year: number; month: number; day: number } {
  return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
}

function toLocalDateIso(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function civilDateToIso(v: unknown): string | null {
  if (!v) return null;
  if (typeof v === 'string') {
    const match = v.match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : null;
  }
  if (typeof v !== 'object') return null;
  const obj = v as Record<string, unknown>;
  const target =
    obj.date && typeof obj.date === 'object' ? (obj.date as Record<string, unknown>) : obj;
  const year = num(target.year);
  const month = num(target.month);
  const day = num(target.day);
  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    year < 1900 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  return `${Math.round(year)}-${pad2(Math.round(month))}-${pad2(Math.round(day))}`;
}

export function buildGoogleHealthAuthorizeUrl(
  cfg: GoogleHealthAuthConfig,
  state = 'marmalade-google',
): string {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: cfg.clientId.trim(),
    redirect_uri: cfg.redirectUri.trim(),
    scope: cfg.scopes.join(' '),
    access_type: 'offline',
    include_granted_scopes: 'true',
    prompt: 'consent',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGoogleHealthCode(
  cfg: GoogleHealthAuthConfig,
  code: string,
): Promise<GoogleHealthTokenSet> {
  if (!cfg.clientId || !cfg.clientSecret) {
    throw new Error('Google Client ID and Client Secret are required for token exchange.');
  }
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: cfg.redirectUri,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
  });
  const res = await fetch('/api/google-oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google token exchange failed (${res.status}): ${errText}`);
  }
  const json = await res.json();
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    expiresAt: json.expires_in ? Date.now() + Number(json.expires_in) * 1000 : undefined,
  };
}

export async function refreshGoogleHealthToken(
  cfg: GoogleHealthAuthConfig,
  refreshToken: string,
): Promise<GoogleHealthTokenSet> {
  if (!cfg.clientId || !cfg.clientSecret) {
    throw new Error('Google Client ID and Client Secret are required to refresh the token.');
  }
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
  });
  const res = await fetch('/api/google-oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google token refresh failed (${res.status}): ${errText}`);
  }
  const json = await res.json();
  // Google often omits refresh_token on refresh responses; preserve existing one.
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? refreshToken,
    expiresAt: json.expires_in ? Date.now() + Number(json.expires_in) * 1000 : undefined,
  };
}

export interface GoogleHealthSyncPayloads {
  stepsRollups?: Record<string, unknown>[];
  activeEnergyRollups?: Record<string, unknown>[];
  azmRollups?: Record<string, unknown>[];
  floorsRollups?: Record<string, unknown>[];
  weightRollups?: Record<string, unknown>[];
  bodyFatRollups?: Record<string, unknown>[];
  hydrationRollups?: Record<string, unknown>[];
  sleepPoints?: Record<string, unknown>[];
  rhrPoints?: Record<string, unknown>[];
  hrvPoints?: Record<string, unknown>[];
  spo2Points?: Record<string, unknown>[];
}

export function normalizeGoogleHealthResponses(
  payloads: GoogleHealthSyncPayloads,
): NormalizedGoogleDay[] {
  const byDay = new Map<string, GoogleDaily>();
  const ensure = (date: string) => {
    let entry = byDay.get(date);
    if (!entry) {
      entry = {};
      byDay.set(date, entry);
    }
    return entry;
  };

  for (const row of payloads.stepsRollups ?? []) {
    const date = civilDateToIso(row.civilStartTime);
    const stepsObj = row.steps as Record<string, unknown> | undefined;
    const count = num(stepsObj?.countSum);
    if (date && count !== undefined) ensure(date).steps = Math.round(count);
  }

  for (const row of payloads.activeEnergyRollups ?? []) {
    const date = civilDateToIso(row.civilStartTime);
    const obj = row.activeEnergyBurned as Record<string, unknown> | undefined;
    const kcal = num(obj?.kcalSum);
    if (date && kcal !== undefined) ensure(date).activeCalories = Math.round(kcal);
  }

  for (const row of payloads.azmRollups ?? []) {
    const date = civilDateToIso(row.civilStartTime);
    const obj = row.activeZoneMinutes as Record<string, unknown> | undefined;
    if (!date || !obj) continue;
    const fatBurn = num(obj.sumInFatBurnHeartZone);
    const cardio = num(obj.sumInCardioHeartZone);
    const peak = num(obj.sumInPeakHeartZone);
    const e = ensure(date);
    if (fatBurn !== undefined) e.azmModerate = Math.round(fatBurn);
    if (cardio !== undefined || peak !== undefined) {
      e.azmVigorous = Math.round((cardio ?? 0) + (peak ?? 0));
    }
  }

  for (const row of payloads.floorsRollups ?? []) {
    const date = civilDateToIso(row.civilStartTime);
    const obj = row.floors as Record<string, unknown> | undefined;
    const count = num(obj?.countSum);
    if (date && count !== undefined) ensure(date).floorsClimbed = +count.toFixed(1);
  }

  for (const row of payloads.weightRollups ?? []) {
    const date = civilDateToIso(row.civilStartTime);
    const obj = row.weight as Record<string, unknown> | undefined;
    const grams = num(obj?.weightGramsAvg);
    if (date && grams !== undefined) ensure(date).weightKg = +(grams / 1000).toFixed(1);
  }

  for (const row of payloads.bodyFatRollups ?? []) {
    const date = civilDateToIso(row.civilStartTime);
    const obj = row.bodyFat as Record<string, unknown> | undefined;
    const pct = num(obj?.bodyFatPercentageAvg);
    if (date && pct !== undefined) ensure(date).bodyFatPct = +pct.toFixed(1);
  }

  for (const row of payloads.hydrationRollups ?? []) {
    const date = civilDateToIso(row.civilStartTime);
    const obj = row.hydrationLog as Record<string, unknown> | undefined;
    const consumed = obj?.amountConsumed as Record<string, unknown> | undefined;
    const ml = num(consumed?.millilitersSum);
    if (date && ml !== undefined) ensure(date).hydrationL = +(ml / 1000).toFixed(2);
  }

  // Prefer mainSleep === true over naps; otherwise keep longest session for the day.
  const sleepChoice = new Map<string, { hours: number; isMain: boolean }>();
  for (const pt of payloads.sleepPoints ?? []) {
    const sleep = pt.sleep as Record<string, unknown> | undefined;
    if (!sleep) continue;
    const interval = sleep.interval as Record<string, unknown> | undefined;
    const date = civilDateToIso(interval?.civilEndTime ?? interval?.endTime);
    const summary = sleep.summary as Record<string, unknown> | undefined;
    const mins = num(summary?.minutesAsleep);
    if (!date || mins === undefined) continue;
    const metadata = sleep.metadata as Record<string, unknown> | undefined;
    const isMain = metadata?.mainSleep === true;
    const hours = +(mins / 60).toFixed(2);
    const prev = sleepChoice.get(date);
    if (
      !prev ||
      (isMain && !prev.isMain) ||
      (isMain === prev.isMain && hours > prev.hours)
    ) {
      sleepChoice.set(date, { hours, isMain });
      ensure(date).sleepHours = hours;
    }
  }

  for (const pt of payloads.rhrPoints ?? []) {
    const obj = pt.dailyRestingHeartRate as Record<string, unknown> | undefined;
    const date = civilDateToIso(obj?.date);
    const bpm = num(obj?.beatsPerMinute);
    if (date && bpm !== undefined) ensure(date).rhr = +bpm.toFixed(1);
  }

  for (const pt of payloads.hrvPoints ?? []) {
    const obj = pt.dailyHeartRateVariability as Record<string, unknown> | undefined;
    const date = civilDateToIso(obj?.date);
    const hrv = num(obj?.averageHeartRateVariabilityMilliseconds);
    if (date && hrv !== undefined) ensure(date).hrv = +hrv.toFixed(1);
  }

  for (const pt of payloads.spo2Points ?? []) {
    const obj = pt.dailyOxygenSaturation as Record<string, unknown> | undefined;
    const date = civilDateToIso(obj?.date);
    const pct = num(obj?.averagePercentage ?? obj?.percentage ?? obj?.average);
    if (date && pct !== undefined) ensure(date).spo2 = +pct.toFixed(1);
  }

  return Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, data]) => ({ date, data }));
}

async function fetchDailyRollUp(
  dataType: string,
  accessToken: string,
  startDateObj: { year: number; month: number; day: number },
  endDateObj: { year: number; month: number; day: number },
  dataSourceFamily: GoogleDataSourceFamily,
): Promise<Record<string, unknown>[]> {
  const results: Record<string, unknown>[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < 5; page++) {
    const body: Record<string, unknown> = {
      range: {
        start: { date: startDateObj, time: { hours: 0, minutes: 0, seconds: 0, nanos: 0 } },
        end: { date: endDateObj, time: { hours: 0, minutes: 0, seconds: 0, nanos: 0 } },
      },
      windowSizeDays: 1,
      pageSize: 90,
      dataSourceFamily,
    };
    if (pageToken) body.pageToken = pageToken;

    const res = await fetch(
      `/api/google-health/v4/users/me/dataTypes/${dataType}/dataPoints:dailyRollUp`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      },
    );
    if (!res.ok) {
      if (res.status === 401) {
        throw new GoogleUnauthorizedError(`Google Health API returned 401 for ${dataType}.`);
      }
      if (res.status === 403 || res.status === 404) {
        throw new Error(`Google Health ${dataType} returned ${res.status} (scope missing or no data).`);
      }
      const errText = await res.text();
      throw new Error(`Google Health ${dataType} failed (${res.status}): ${errText.slice(0, 140)}`);
    }
    const json = await res.json();
    if (Array.isArray(json.rollupDataPoints)) {
      results.push(...json.rollupDataPoints);
    }
    if (!json.nextPageToken) break;
    pageToken = String(json.nextPageToken);
  }

  return results;
}

async function fetchReconcilePoints(
  dataType: string,
  accessToken: string,
  filter: string,
  dataSourceFamily: GoogleDataSourceFamily,
  pageSize: number,
): Promise<Record<string, unknown>[]> {
  const results: Record<string, unknown>[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < 5; page++) {
    const params = new URLSearchParams({
      pageSize: String(pageSize),
      dataSourceFamily,
      filter,
    });
    if (pageToken) params.set('pageToken', pageToken);

    const res = await fetch(
      `/api/google-health/v4/users/me/dataTypes/${dataType}/dataPoints:reconcile?${params.toString()}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );
    if (!res.ok) {
      if (res.status === 401) {
        throw new GoogleUnauthorizedError(`Google Health API returned 401 for ${dataType}.`);
      }
      if (res.status === 403 || res.status === 404) {
        throw new Error(`Google Health ${dataType} returned ${res.status} (scope missing or no data).`);
      }
      const errText = await res.text();
      throw new Error(`Google Health ${dataType} failed (${res.status}): ${errText.slice(0, 140)}`);
    }
    const json = await res.json();
    if (Array.isArray(json.dataPoints)) {
      results.push(...json.dataPoints);
    }
    if (!json.nextPageToken) break;
    pageToken = String(json.nextPageToken);
  }

  return results;
}

async function fetchHourlyRollUp(
  dataType: string,
  accessToken: string,
  startUtcIso: string,
  endUtcIso: string,
  dataSourceFamily: GoogleDataSourceFamily,
): Promise<Record<string, unknown>[]> {
  const results: Record<string, unknown>[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < 5; page++) {
    const body: Record<string, unknown> = {
      range: { startTime: startUtcIso, endTime: endUtcIso },
      windowSize: '3600s',
      pageSize: 100,
      dataSourceFamily,
    };
    if (pageToken) body.pageToken = pageToken;

    const res = await fetch(
      `/api/google-health/v4/users/me/dataTypes/${dataType}/dataPoints:rollUp`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      },
    );
    if (!res.ok) {
      if (res.status === 401) {
        throw new GoogleUnauthorizedError(`Google Health API returned 401 for ${dataType}.`);
      }
      if (res.status === 403 || res.status === 404) {
        throw new Error(`Google Health ${dataType} hourly rollUp returned ${res.status} (scope missing or no data).`);
      }
      const errText = await res.text();
      throw new Error(`Google Health ${dataType} hourly rollUp failed (${res.status}): ${errText.slice(0, 140)}`);
    }
    const json = await res.json();
    if (Array.isArray(json.rollupDataPoints)) {
      results.push(...json.rollupDataPoints);
    }
    if (!json.nextPageToken) break;
    pageToken = String(json.nextPageToken);
  }

  return results;
}

const GOOGLE_STAGE_MAP: Record<string, SleepStageLabel> = {
  DEEP: 'Deep',
  REM: 'REM',
  LIGHT: 'Light',
  ASLEEP: 'Light',
  AWAKE: 'Awake',
  RESTLESS: 'Awake',
};

function makeEmptyGoogleHours(): HourlySlot[] {
  return Array.from({ length: 24 }, (_, h) => ({ h }));
}

export function normalizeGoogleIntradayResponses(params: {
  hourlyStepsRollups?: Record<string, unknown>[];
  hourlyHrRollups?: Record<string, unknown>[];
  intradayHrvPoints?: Record<string, unknown>[];
  sleepPoints?: Record<string, unknown>[];
  targetDates?: string[];
}): ChronometerDay[] {
  const stepsByKey = new Map<string, number>();
  const hrByKey = new Map<string, number>();
  const hrvBuckets = new Map<string, number[]>();
  const stageMs = new Map<string, Record<SleepStageLabel, number>>();
  const touchedDates = new Set<string>();

  for (const row of params.hourlyStepsRollups ?? []) {
    const startMs = typeof row.startTime === 'string' ? Date.parse(row.startTime) : Number.NaN;
    const stepsObj = row.steps as Record<string, unknown> | undefined;
    const count = num(stepsObj?.countSum);
    if (!Number.isFinite(startMs) || count === undefined) continue;
    const dt = new Date(startMs);
    const date = toLocalDateIso(dt);
    touchedDates.add(date);
    stepsByKey.set(`${date}|${dt.getHours()}`, Math.round(count));
  }

  for (const row of params.hourlyHrRollups ?? []) {
    const startMs = typeof row.startTime === 'string' ? Date.parse(row.startTime) : Number.NaN;
    const hrObj = row.heartRate as Record<string, unknown> | undefined;
    const avg = num(hrObj?.beatsPerMinuteAvg);
    if (!Number.isFinite(startMs) || avg === undefined || avg <= 0) continue;
    const dt = new Date(startMs);
    const date = toLocalDateIso(dt);
    touchedDates.add(date);
    hrByKey.set(`${date}|${dt.getHours()}`, Math.round(avg));
  }

  for (const pt of params.intradayHrvPoints ?? []) {
    const obj = pt.heartRateVariability as Record<string, unknown> | undefined;
    if (!obj) continue;
    const sampleTime = obj.sampleTime as Record<string, unknown> | undefined;
    const rmssd = num(obj.rootMeanSquareOfSuccessiveDifferencesMilliseconds);
    if (rmssd === undefined || rmssd <= 0) continue;

    let date: string | null = null;
    let hour: number | null = null;
    if (typeof sampleTime?.physicalTime === 'string') {
      const ms = Date.parse(sampleTime.physicalTime);
      if (Number.isFinite(ms)) {
        const dt = new Date(ms);
        date = toLocalDateIso(dt);
        hour = dt.getHours();
      }
    } else if (sampleTime?.civilTime && typeof sampleTime.civilTime === 'object') {
      const civil = sampleTime.civilTime as Record<string, unknown>;
      date = civilDateToIso(civil);
      const t = civil.time as Record<string, unknown> | undefined;
      const h = num(t?.hours);
      if (h !== undefined) hour = Math.max(0, Math.min(23, Math.floor(h)));
    }

    if (!date || hour === null) continue;
    touchedDates.add(date);
    const key = `${date}|${hour}`;
    const arr = hrvBuckets.get(key);
    if (arr) arr.push(rmssd);
    else hrvBuckets.set(key, [rmssd]);
  }

  // Distribute each sleep stage segment overlap across local clock hours.
  for (const pt of params.sleepPoints ?? []) {
    const sleep = pt.sleep as Record<string, unknown> | undefined;
    const stages = Array.isArray(sleep?.stages) ? (sleep.stages as Record<string, unknown>[]) : [];
    for (const seg of stages) {
      const stageLabel = GOOGLE_STAGE_MAP[String(seg.type ?? '')];
      const segStart = typeof seg.startTime === 'string' ? Date.parse(seg.startTime) : Number.NaN;
      const segEnd = typeof seg.endTime === 'string' ? Date.parse(seg.endTime) : Number.NaN;
      if (!stageLabel || !Number.isFinite(segStart) || !Number.isFinite(segEnd) || segEnd <= segStart) {
        continue;
      }

      let cursor = segStart;
      while (cursor < segEnd) {
        const curDt = new Date(cursor);
        const nextHour = new Date(
          curDt.getFullYear(),
          curDt.getMonth(),
          curDt.getDate(),
          curDt.getHours() + 1,
          0,
          0,
          0,
        ).getTime();
        const sliceEnd = Math.min(segEnd, nextHour);
        const overlap = sliceEnd - cursor;
        if (overlap > 0) {
          const date = toLocalDateIso(curDt);
          const key = `${date}|${curDt.getHours()}`;
          touchedDates.add(date);
          let rec = stageMs.get(key);
          if (!rec) {
            rec = { Deep: 0, REM: 0, Light: 0, Awake: 0, Rest: 0 };
            stageMs.set(key, rec);
          }
          rec[stageLabel] += overlap;
        }
        cursor = sliceEnd;
      }
    }
  }

  const allowedDates = params.targetDates ? new Set(params.targetDates) : null;
  const candidateDates = Array.from(touchedDates)
    .filter((d) => !allowedDates || allowedDates.has(d))
    .sort((a, b) => a.localeCompare(b));

  const out: ChronometerDay[] = [];
  for (const date of candidateDates) {
    const hours = makeEmptyGoogleHours();
    let populated = false;

    for (let h = 0; h < 24; h++) {
      const key = `${date}|${h}`;
      const slot = hours[h];

      const steps = stepsByKey.get(key);
      if (steps !== undefined) {
        slot.hcSteps = steps;
        populated = true;
      }

      const hr = hrByKey.get(key);
      if (hr !== undefined) {
        slot.hcHr = hr;
        populated = true;
      }

      const hrvArr = hrvBuckets.get(key);
      if (hrvArr && hrvArr.length > 0) {
        slot.hcHrv = Math.round(hrvArr.reduce((s, v) => s + v, 0) / hrvArr.length);
        populated = true;
      }

      const rec = stageMs.get(key);
      if (rec) {
        const total = rec.Deep + rec.REM + rec.Light + rec.Awake;
        const asleepTotal = rec.Deep + rec.REM + rec.Light;
        if (total > 0) {
          if (asleepTotal / total >= 0.25) {
            let best: SleepStageLabel = 'Light';
            if (rec.Deep >= rec.REM && rec.Deep >= rec.Light) best = 'Deep';
            else if (rec.REM >= rec.Deep && rec.REM >= rec.Light) best = 'REM';
            slot.hcStage = best;
          } else {
            slot.hcStage = 'Awake';
          }
          populated = true;
        }
      } else if (slot.hcSteps !== undefined || slot.hcHr !== undefined) {
        slot.hcStage = 'Awake';
      }
    }

    if (populated) {
      out.push({ date, hours });
    }
  }

  return out;
}

/**
 * Fetches live Google Health API v4 metrics via dailyRollUp and reconcile endpoints,
 * plus 24-hour intraday Chronometer data for the most recent 2 local calendar days.
 * Filter fields MUST use snake_case while endpoint paths use kebab-case.
 */
export async function syncGoogleHealthApiV4(
  accessToken: string,
  options?: { daysBack?: number; dataSourceFamily?: GoogleDataSourceFamily },
): Promise<{ days: NormalizedGoogleDay[]; chronometerDays: ChronometerDay[]; warnings: string[] }> {
  const daysBack = options?.daysBack ?? 30;
  const dataSourceFamily: GoogleDataSourceFamily =
    options?.dataSourceFamily ?? 'users/me/dataSourceFamilies/google-wearables';
  const allSources: GoogleDataSourceFamily = 'users/me/dataSourceFamilies/all-sources';

  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysBack);
  const endExclusive = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const startMinus1 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysBack - 1);
  const endPlus1 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2);

  const startDateObj = toLocalDateObj(start);
  const endDateObj = toLocalDateObj(endExclusive);
  const startIso = toLocalDateIso(start);
  const endIso = toLocalDateIso(endExclusive);
  const yesterdayIso = toLocalDateIso(yesterday);
  const todayIso = toLocalDateIso(now);
  const spo2StartIso = toLocalDateIso(startMinus1);
  const spo2EndIso = toLocalDateIso(endPlus1);
  const intradayStartUtc = yesterday.toISOString();
  const intradayEndUtc = endExclusive.toISOString();

  const warnings: string[] = [];

  const safeRun = async (fn: () => Promise<Record<string, unknown>[]>, label: string) => {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof GoogleUnauthorizedError) throw err;
      warnings.push(err instanceof Error ? err.message : `Failed to fetch ${label}`);
      return [];
    }
  };

  const [
    stepsRollups,
    activeEnergyRollups,
    azmRollups,
    floorsRollups,
    weightRollups,
    bodyFatRollups,
    hydrationRollups,
    sleepPoints,
    rhrPoints,
    hrvPoints,
    spo2Points,
    hourlyStepsRollups,
    hourlyHrRollups,
    intradayHrvPoints,
  ] = await Promise.all([
    safeRun(
      () => fetchDailyRollUp('steps', accessToken, startDateObj, endDateObj, dataSourceFamily),
      'steps',
    ),
    safeRun(
      () =>
        fetchDailyRollUp(
          'active-energy-burned',
          accessToken,
          startDateObj,
          endDateObj,
          dataSourceFamily,
        ),
      'active-energy-burned',
    ),
    safeRun(
      () =>
        fetchDailyRollUp(
          'active-zone-minutes',
          accessToken,
          startDateObj,
          endDateObj,
          dataSourceFamily,
        ),
      'active-zone-minutes',
    ),
    safeRun(
      () => fetchDailyRollUp('floors', accessToken, startDateObj, endDateObj, dataSourceFamily),
      'floors',
    ),
    // Include smart scales and third-party hydration loggers via all-sources.
    safeRun(
      () => fetchDailyRollUp('weight', accessToken, startDateObj, endDateObj, allSources),
      'weight',
    ),
    safeRun(
      () => fetchDailyRollUp('body-fat', accessToken, startDateObj, endDateObj, allSources),
      'body-fat',
    ),
    safeRun(
      () => fetchDailyRollUp('hydration-log', accessToken, startDateObj, endDateObj, allSources),
      'hydration-log',
    ),
    // Google Health API v4 enforces max pageSize=25 on sleep reconcile.
    safeRun(
      () =>
        fetchReconcilePoints(
          'sleep',
          accessToken,
          `sleep.interval.civil_end_time >= "${startIso}" AND sleep.interval.civil_end_time < "${endIso}"`,
          dataSourceFamily,
          25,
        ),
      'sleep',
    ),
    safeRun(
      () =>
        fetchReconcilePoints(
          'daily-resting-heart-rate',
          accessToken,
          `daily_resting_heart_rate.date >= "${startIso}" AND daily_resting_heart_rate.date < "${endIso}"`,
          dataSourceFamily,
          100,
        ),
      'daily-resting-heart-rate',
    ),
    safeRun(
      () =>
        fetchReconcilePoints(
          'daily-heart-rate-variability',
          accessToken,
          `daily_heart_rate_variability.date >= "${startIso}" AND daily_heart_rate_variability.date < "${endIso}"`,
          dataSourceFamily,
          100,
        ),
      'daily-heart-rate-variability',
    ),
    // Query one extra day on both ends because daily-oxygen-saturation date uses UTC endTime.
    safeRun(
      () =>
        fetchReconcilePoints(
          'daily-oxygen-saturation',
          accessToken,
          `daily_oxygen_saturation.date >= "${spo2StartIso}" AND daily_oxygen_saturation.date < "${spo2EndIso}"`,
          dataSourceFamily,
          100,
        ),
      'daily-oxygen-saturation',
    ),
    safeRun(
      () => fetchHourlyRollUp('steps', accessToken, intradayStartUtc, intradayEndUtc, dataSourceFamily),
      'steps (hourly)',
    ),
    safeRun(
      () => fetchHourlyRollUp('heart-rate', accessToken, intradayStartUtc, intradayEndUtc, dataSourceFamily),
      'heart-rate (hourly)',
    ),
    safeRun(
      () =>
        fetchReconcilePoints(
          'heart-rate-variability',
          accessToken,
          `heart_rate_variability.sample_time.physical_time >= "${intradayStartUtc}" AND heart_rate_variability.sample_time.physical_time < "${intradayEndUtc}"`,
          dataSourceFamily,
          500,
        ),
      'heart-rate-variability (intraday)',
    ),
  ]);

  const days = normalizeGoogleHealthResponses({
    stepsRollups,
    activeEnergyRollups,
    azmRollups,
    floorsRollups,
    weightRollups,
    bodyFatRollups,
    hydrationRollups,
    sleepPoints,
    rhrPoints,
    hrvPoints,
    spo2Points,
  });

  const chronometerDays = normalizeGoogleIntradayResponses({
    hourlyStepsRollups,
    hourlyHrRollups,
    intradayHrvPoints,
    sleepPoints,
    targetDates: [yesterdayIso, todayIso],
  });

  return { days, chronometerDays, warnings };
}
