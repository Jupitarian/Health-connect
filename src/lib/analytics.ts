import type { ChronometerDay, HourlySlot, MergedDay, MetricStats, SharedMetricKey } from '../types/health';
import { METRIC_KEYS, METRICS } from './sampleData';

export function average(values: Array<number | undefined>): number {
  const clean = values.filter((v): v is number => Number.isFinite(v));
  if (!clean.length) return Number.NaN;
  return clean.reduce((sum, v) => sum + v, 0) / clean.length;
}

export function formatNum(val: number | undefined, decimals: number): string {
  if (val === undefined || !Number.isFinite(val)) return '—';
  if (decimals === 0) return Math.round(val).toLocaleString();
  return val.toFixed(decimals);
}

export function computeMetricStats(rows: MergedDay[], key: SharedMetricKey): MetricStats {
  const pairs = rows
    .map((r) => ({ o: r.oura[key], g: r.google[key] }))
    .filter((p): p is { o: number; g: number } => Number.isFinite(p.o) && Number.isFinite(p.g));

  if (!pairs.length) {
    return {
      key,
      r: 0,
      meanDelta: 0,
      mae: 0,
      diverged: 0,
      total: 0,
      status: 'No data',
      meanO: Number.NaN,
      meanG: Number.NaN,
    };
  }

  const n = pairs.length;
  const meanO = average(pairs.map((p) => p.o));
  const meanG = average(pairs.map((p) => p.g));
  const threshold = METRICS[key].threshold;

  let num = 0;
  let denO = 0;
  let denG = 0;
  let sumDelta = 0;
  let sumAbs = 0;
  let diverged = 0;

  for (const p of pairs) {
    const dO = p.o - meanO;
    const dG = p.g - meanG;
    num += dO * dG;
    denO += dO * dO;
    denG += dG * dG;
    const diff = p.o - p.g;
    sumDelta += diff;
    sumAbs += Math.abs(diff);
    if (Math.abs(diff) > threshold) diverged++;
  }

  const r = denO && denG ? num / Math.sqrt(denO * denG) : 0;
  const meanDelta = sumDelta / n;
  const mae = sumAbs / n;
  const rate = diverged / n;

  let status: MetricStats['status'] = 'Converged';
  if (rate >= 0.35 || r < 0.45) {
    status = 'Diverged';
  } else if (rate >= 0.15 || Math.abs(meanDelta) > threshold * 0.7) {
    status = 'Offset';
  }

  return { key, r, meanDelta, mae, diverged, total: n, status, meanO, meanG };
}

export function getDivergedMetricKeys(row: MergedDay): SharedMetricKey[] {
  return METRIC_KEYS.filter((k) => {
    const o = row.oura[k];
    const g = row.google[k];
    return Number.isFinite(o) && Number.isFinite(g) && Math.abs((o as number) - (g as number)) > METRICS[k].threshold;
  });
}

export function computeOverallSummary(rows: MergedDay[]) {
  const statsMap = {} as Record<SharedMetricKey, MetricStats>;
  let totalPairs = 0;
  let totalDiverged = 0;
  let strongestKey: SharedMetricKey = METRIC_KEYS[0];
  let weakestKey: SharedMetricKey = METRIC_KEYS[0];

  for (const k of METRIC_KEYS) {
    const st = computeMetricStats(rows, k);
    statsMap[k] = st;
    totalPairs += st.total;
    totalDiverged += st.diverged;
    if (st.r > statsMap[strongestKey].r) strongestKey = k;
    const curRate = st.diverged / (st.total || 1);
    const worstRate = statsMap[weakestKey].diverged / (statsMap[weakestKey].total || 1);
    if (curRate > worstRate) weakestKey = k;
  }

  const convergencePct = totalPairs ? Math.round(((totalPairs - totalDiverged) / totalPairs) * 100) : 0;

  return {
    statsMap,
    totalPairs,
    totalDiverged,
    convergencePct,
    strongestKey,
    weakestKey,
  };
}

export function buildMergedCsv(rows: MergedDay[]): string {
  const header = [
    'date',
    'oura_sleep_h',
    'google_sleep_h',
    'oura_hrv_ms',
    'google_hrv_ms',
    'oura_rhr_bpm',
    'google_rhr_bpm',
    'oura_steps',
    'google_steps',
    'oura_active_kcal',
    'google_active_kcal',
    'oura_spo2_pct',
    'google_spo2_pct',
    'oura_readiness',
    'oura_temp_delta_c',
    'oura_stress_mins',
    'oura_restored_mins',
    'oura_sleep_latency_mins',
    'oura_cardio_age_delta',
    'google_cardio_load',
    'google_azm_mod',
    'google_azm_vig',
    'google_weight_kg',
    'google_body_fat_pct',
    'google_floors',
    'google_bp_sys',
    'google_bp_dia',
    'google_hydration_l',
  ];

  const lines = rows.map((r) =>
    [
      r.date,
      r.oura.sleepHours ?? '',
      r.google.sleepHours ?? '',
      r.oura.hrv ?? '',
      r.google.hrv ?? '',
      r.oura.rhr ?? '',
      r.google.rhr ?? '',
      r.oura.steps ?? '',
      r.google.steps ?? '',
      r.oura.activeCalories ?? '',
      r.google.activeCalories ?? '',
      r.oura.spo2 ?? '',
      r.google.spo2 ?? '',
      r.oura.readiness ?? '',
      r.oura.tempDelta ?? '',
      r.oura.stressMins ?? '',
      r.oura.restoredMins ?? '',
      r.oura.sleepLatencyMins ?? '',
      r.oura.cardioAgeDelta ?? '',
      r.google.cardioLoad ?? '',
      r.google.azmModerate ?? '',
      r.google.azmVigorous ?? '',
      r.google.weightKg ?? '',
      r.google.bodyFatPct ?? '',
      r.google.floorsClimbed ?? '',
      r.google.systolicBp ?? '',
      r.google.diastolicBp ?? '',
      r.google.hydrationL ?? '',
    ].join(','),
  );

  return [header.join(','), ...lines].join('\n');
}

export function mergeDayRecords(
  existing: MergedDay[],
  source: 'oura' | 'google',
  incoming: Array<{ date: string; data: Record<string, number | undefined> }>,
): MergedDay[] {
  const map = new Map<string, MergedDay>();
  for (const r of existing) {
    map.set(r.date, {
      ...r,
      oura: { ...r.oura },
      google: { ...r.google },
    });
  }

  for (const item of incoming) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.date)) continue;
    let entry = map.get(item.date);
    if (!entry) {
      const d = new Date(`${item.date}T00:00:00`);
      entry = {
        date: item.date,
        dayLabel: Number.isNaN(d.getTime()) ? item.date : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        shortDay: Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { weekday: 'short' }),
        oura: {},
        google: {},
      };
      map.set(item.date, entry);
    }

    const target = entry[source] as Record<string, number | undefined>;
    for (const [k, v] of Object.entries(item.data)) {
      if (v !== undefined && Number.isFinite(v)) {
        target[k] = v;
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function makeEmptyHours(): HourlySlot[] {
  return Array.from({ length: 24 }, (_, h) => ({ h }));
}

export function mergeChronometerDays(
  existing: ChronometerDay[],
  source: 'oura' | 'google',
  incoming: ChronometerDay[],
  maxDays = 7,
): ChronometerDay[] {
  const map = new Map<string, ChronometerDay>();
  for (const day of existing) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date)) continue;
    const hours = makeEmptyHours();
    for (const slot of day.hours ?? []) {
      if (slot && slot.h >= 0 && slot.h <= 23) {
        hours[slot.h] = { ...slot };
      }
    }
    map.set(day.date, { date: day.date, hours });
  }

  for (const day of incoming) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date)) continue;
    let entry = map.get(day.date);
    if (!entry) {
      entry = { date: day.date, hours: makeEmptyHours() };
      map.set(day.date, entry);
    }

    for (const slot of day.hours ?? []) {
      if (!slot || slot.h < 0 || slot.h > 23) continue;
      const target = entry.hours[slot.h];
      if (source === 'oura') {
        if (slot.ouraHrv !== undefined && Number.isFinite(slot.ouraHrv)) target.ouraHrv = slot.ouraHrv;
        if (slot.ouraSteps !== undefined && Number.isFinite(slot.ouraSteps)) target.ouraSteps = slot.ouraSteps;
        if (slot.ouraHr !== undefined && Number.isFinite(slot.ouraHr)) target.ouraHr = slot.ouraHr;
        if (slot.ouraStage !== undefined) target.ouraStage = slot.ouraStage;
      } else {
        if (slot.hcHrv !== undefined && Number.isFinite(slot.hcHrv)) target.hcHrv = slot.hcHrv;
        if (slot.hcSteps !== undefined && Number.isFinite(slot.hcSteps)) target.hcSteps = slot.hcSteps;
        if (slot.hcHr !== undefined && Number.isFinite(slot.hcHr)) target.hcHr = slot.hcHr;
        if (slot.hcStage !== undefined) target.hcStage = slot.hcStage;
      }
    }
  }

  return Array.from(map.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-maxDays);
}

