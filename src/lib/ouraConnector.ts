import type { ImportReport, OuraAuthConfig, OuraDaily, OuraTokenSet } from '../types/health';

export interface NormalizedOuraDay {
  date: string;
  data: OuraDaily;
}

const num = (v: unknown): number | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

export function parseCsvRows(text: string): Record<string, string>[] {
  const lines = text.trim().split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  return lines.slice(1).map((line) => {
    // Handle basic quoted fields
    const cols: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        cols.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur.trim());
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = (cols[i] ?? '').replace(/^"|"$/g, '');
    });
    return obj;
  });
}

export const OURA_SCOPES = [
  'daily',
  'heartrate',
  'spo2',
  'workout',
  'tag',
  'stress',
  'heart_health',
] as const;

export class OuraUnauthorizedError extends Error {
  constructor(message = 'Oura access token expired or unauthorized (401).') {
    super(message);
    this.name = 'OuraUnauthorizedError';
  }
}

export function buildOuraAuthorizeUrl(cfg: OuraAuthConfig, state = 'marmalade-oura'): string {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: cfg.clientId.trim(),
    redirect_uri: cfg.redirectUri.trim(),
    scope: cfg.scopes.join(' '),
    state,
  });
  return `https://cloud.ouraring.com/oauth/authorize?${params.toString()}`;
}

export async function exchangeOuraCode(
  cfg: OuraAuthConfig,
  code: string,
): Promise<OuraTokenSet> {
  if (!cfg.clientId || !cfg.clientSecret) {
    throw new Error('Client ID and Client Secret are required for token exchange.');
  }
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: cfg.redirectUri,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
  });
  const res = await fetch('/api/oura/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Oura token exchange failed (${res.status}): ${errText}`);
  }
  const json = await res.json();
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    expiresAt: json.expires_in ? Date.now() + Number(json.expires_in) * 1000 : undefined,
  };
}

export async function refreshOuraToken(
  cfg: OuraAuthConfig,
  refreshToken: string,
): Promise<OuraTokenSet> {
  if (!cfg.clientId || !cfg.clientSecret) {
    throw new Error('Client ID and Client Secret are required to refresh the Oura token.');
  }
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
  });
  const res = await fetch('/api/oura/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Oura token refresh failed (${res.status}): ${errText}`);
  }
  const json = await res.json();
  // Oura refresh tokens are single-use; persist the returned token immediately.
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? refreshToken,
    expiresAt: json.expires_in ? Date.now() + Number(json.expires_in) * 1000 : undefined,
  };
}

async function fetchOuraCollection(
  endpoint: string,
  accessToken: string,
  startDate: string,
  endDate: string,
): Promise<Record<string, unknown>[]> {
  const url = `/api/oura/v2/usercollection/${endpoint}?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    if (res.status === 401) {
      throw new OuraUnauthorizedError(`Oura API returned 401 for ${endpoint}.`);
    }
    if (res.status === 403) {
      throw new Error(`Oura API returned 403 for ${endpoint}. Check that your Gen3+ Oura Membership is active and scope is authorized.`);
    }
    throw new Error(`Oura API ${endpoint} failed (${res.status}).`);
  }
  const json = await res.json();
  return Array.isArray(json.data) ? json.data : [];
}

/**
 * Fetches live Oura API v2 collections for the given date window and merges them by day.
 */
export async function syncOuraApiV2(
  accessToken: string,
  daysBack = 30,
): Promise<{ days: NormalizedOuraDay[]; warnings: string[] }> {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - daysBack);
  const startDate = start.toISOString().slice(0, 10);
  const endDate = end.toISOString().slice(0, 10);
  const warnings: string[] = [];

  const safeFetch = async (ep: string) => {
    try {
      return await fetchOuraCollection(ep, accessToken, startDate, endDate);
    } catch (err) {
      if (err instanceof OuraUnauthorizedError) throw err;
      warnings.push(err instanceof Error ? err.message : `Failed to fetch ${ep}`);
      return [];
    }
  };

  const [sleepRows, readinessRows, activityRows, spo2Rows, stressRows, cardioRows, tagRows] =
    await Promise.all([
      safeFetch('sleep'),
      safeFetch('daily_readiness'),
      safeFetch('daily_activity'),
      safeFetch('daily_spo2'),
      safeFetch('daily_stress'),
      safeFetch('daily_cardiovascular_age'),
      safeFetch('enhanced_tag'),
    ]);

  const byDay = new Map<string, OuraDaily>();
  const ensure = (day: string) => {
    let entry = byDay.get(day);
    if (!entry) {
      entry = {};
      byDay.set(day, entry);
    }
    return entry;
  };

  for (const r of sleepRows) {
    const day = String(r.day ?? '').slice(0, 10);
    if (!day) continue;
    const e = ensure(day);
    const totalSec = num(r.total_sleep_duration);
    if (totalSec !== undefined && (e.sleepHours === undefined || totalSec / 3600 > e.sleepHours)) {
      e.sleepHours = +(totalSec / 3600).toFixed(2);
    }
    const hrv = num(r.average_hrv);
    if (hrv !== undefined) e.hrv = +hrv.toFixed(1);
    const rhr = num(r.lowest_heart_rate);
    if (rhr !== undefined) e.rhr = +rhr.toFixed(1);
    const latencySec = num(r.latency);
    if (latencySec !== undefined) e.sleepLatencyMins = Math.round(latencySec / 60);
  }

  for (const r of readinessRows) {
    const day = String(r.day ?? '').slice(0, 10);
    if (!day) continue;
    const e = ensure(day);
    const score = num(r.score);
    if (score !== undefined) e.readiness = Math.round(score);
    const temp = num(r.temperature_deviation);
    if (temp !== undefined) e.tempDelta = +temp.toFixed(2);
  }

  for (const r of activityRows) {
    const day = String(r.day ?? '').slice(0, 10);
    if (!day) continue;
    const e = ensure(day);
    const steps = num(r.steps);
    if (steps !== undefined) e.steps = Math.round(steps);
    const cal = num(r.active_calories);
    if (cal !== undefined) e.activeCalories = Math.round(cal);
  }

  for (const r of spo2Rows) {
    const day = String(r.day ?? '').slice(0, 10);
    if (!day) continue;
    const pctObj = r.spo2_percentage as Record<string, unknown> | undefined;
    const avg = num(pctObj?.average ?? r.spo2);
    if (avg !== undefined) ensure(day).spo2 = +avg.toFixed(1);
  }

  for (const r of stressRows) {
    const day = String(r.day ?? '').slice(0, 10);
    if (!day) continue;
    const e = ensure(day);
    const stressHigh = num(r.stress_high);
    if (stressHigh !== undefined) e.stressMins = Math.round(stressHigh / 60);
    const recHigh = num(r.recovery_high);
    if (recHigh !== undefined) e.restoredMins = Math.round(recHigh / 60);
  }

  for (const r of cardioRows) {
    const day = String(r.day ?? '').slice(0, 10);
    if (!day) continue;
    const v = num(r.vascular_age);
    if (v !== undefined) ensure(day).cardioAgeDelta = +v.toFixed(1);
  }

  for (const r of tagRows) {
    const day = String(r.start_day ?? r.day ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    const e = ensure(day);
    e.tagsCount = (e.tagsCount ?? 0) + 1;
  }

  const days = Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, data]) => ({ date, data }));

  return { days, warnings };
}

/**
 * Parses an exported Oura JSON or CSV file (flat daily rows or Oura API v2 { data: [...] }).
 */
export function parseOuraExport(
  text: string,
  fileName: string,
): { days: NormalizedOuraDay[]; report: ImportReport } {
  const warnings: string[] = [];
  let rawRows: Record<string, unknown>[] = [];

  if (fileName.toLowerCase().endsWith('.json')) {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      rawRows = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.data)) rawRows = obj.data;
      else if (Array.isArray(obj.sleep) || Array.isArray(obj.daily_readiness) || Array.isArray(obj.daily_activity)) {
        rawRows = [
          ...(Array.isArray(obj.sleep) ? obj.sleep : []),
          ...(Array.isArray(obj.daily_readiness) ? obj.daily_readiness : []),
          ...(Array.isArray(obj.daily_activity) ? obj.daily_activity : []),
          ...(Array.isArray(obj.daily_spo2) ? obj.daily_spo2 : []),
        ];
      }
    }
  } else {
    rawRows = parseCsvRows(text);
  }

  const byDay = new Map<string, OuraDaily>();
  for (const rec of rawRows) {
    const date = String(rec.date ?? rec.day ?? rec.startDate ?? rec.bedtime_start ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    let e = byDay.get(date);
    if (!e) {
      e = {};
      byDay.set(date, e);
    }

    const sleepSec = num(rec.total_sleep_duration);
    const sleepH = num(rec.sleepHours ?? rec.sleep_hours) ?? (sleepSec !== undefined ? +(sleepSec / 3600).toFixed(2) : undefined);
    if (sleepH !== undefined) e.sleepHours = sleepH;

    const hrv = num(rec.hrv ?? rec.average_hrv ?? rec.hrv_ms);
    if (hrv !== undefined) e.hrv = +hrv.toFixed(1);

    const rhr = num(rec.rhr ?? rec.lowest_heart_rate ?? rec.resting_heart_rate);
    if (rhr !== undefined) e.rhr = +rhr.toFixed(1);

    const steps = num(rec.steps ?? rec.step_count);
    if (steps !== undefined) e.steps = Math.round(steps);

    const cal = num(rec.activeCalories ?? rec.active_calories ?? rec.cal_active);
    if (cal !== undefined) e.activeCalories = Math.round(cal);

    const spo2Pct = (rec.spo2_percentage as Record<string, unknown> | undefined)?.average;
    const spo2 = num(rec.spo2 ?? spo2Pct);
    if (spo2 !== undefined) e.spo2 = +spo2.toFixed(1);

    const readiness = num(rec.readiness ?? rec.readiness_score ?? rec.score);
    if (readiness !== undefined) e.readiness = Math.round(readiness);

    const temp = num(rec.tempDelta ?? rec.temperature_deviation ?? rec.temp_delta);
    if (temp !== undefined) e.tempDelta = +temp.toFixed(2);

    const stressHigh = num(rec.stress_high);
    const stressMins = num(rec.stressMins ?? rec.stress_mins) ?? (stressHigh !== undefined ? Math.round(stressHigh / 60) : undefined);
    if (stressMins !== undefined) e.stressMins = Math.round(stressMins);

    const restoredHigh = num(rec.recovery_high);
    const restoredMins = num(rec.restoredMins ?? rec.restored_mins) ?? (restoredHigh !== undefined ? Math.round(restoredHigh / 60) : undefined);
    if (restoredMins !== undefined) e.restoredMins = Math.round(restoredMins);

    const latSec = num(rec.latency);
    const latMins = num(rec.sleepLatencyMins ?? rec.sleep_latency_mins) ?? (latSec !== undefined ? Math.round(latSec / 60) : undefined);
    if (latMins !== undefined) e.sleepLatencyMins = Math.round(latMins);

    const cardioAge = num(rec.cardioAgeDelta ?? rec.vascular_age);
    if (cardioAge !== undefined) e.cardioAgeDelta = +cardioAge.toFixed(1);
  }

  const days = Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, data]) => ({ date, data }));

  if (!days.length) {
    warnings.push('No valid YYYY-MM-DD records found in the Oura file.');
  }

  return {
    days,
    report: {
      source: 'oura',
      fileName,
      daysUpdated: days.length,
      recordsRead: rawRows.length,
      recordsExcludedOura: 0,
      warnings,
      packagesSeen: ['com.ouraring.oura'],
    },
  };
}
