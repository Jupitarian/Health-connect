import JSZip from 'jszip';
import type { GoogleDaily, ImportReport } from '../types/health';
import { parseCsvRows } from './ouraConnector';

export interface NormalizedGoogleDay {
  date: string;
  data: GoogleDaily;
}

const DEFAULT_EXCLUDED_PACKAGES = ['com.ouraring.oura', 'com.oura'];

const num = (v: unknown): number | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

function isOuraPackage(pkg: unknown): boolean {
  if (!pkg) return false;
  const lower = String(pkg).toLowerCase();
  return DEFAULT_EXCLUDED_PACKAGES.some((ex) => lower.includes(ex));
}

function normalizeRecords(
  rawRows: Record<string, unknown>[],
  fileName: string,
): { days: NormalizedGoogleDay[]; report: ImportReport } {
  const byDay = new Map<string, GoogleDaily>();
  const packagesSeen = new Set<string>();
  const warnings: string[] = [];
  let excludedOura = 0;

  for (const rec of rawRows) {
    const pkg =
      rec.packageName ??
      rec.dataOrigin ??
      rec.DataOriginPackageName ??
      rec.sourcePackage ??
      rec.source ??
      '';
    if (pkg) packagesSeen.add(String(pkg));

    // Crucial deduplication: skip Oura records inside Health Connect so we never compare Oura vs Oura.
    if (isOuraPackage(pkg)) {
      excludedOura++;
      continue;
    }

    const rawDate = String(
      rec.date ??
        rec.day ??
        rec.startTime ??
        rec.startDate ??
        rec.Time ??
        rec.time ??
        rec.StartTime ??
        '',
    );
    const date = rawDate.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;

    let e = byDay.get(date);
    if (!e) {
      e = {};
      byDay.set(date, e);
    }

    const sleepSec = num(rec.sleepDurationSeconds ?? rec.total_sleep_duration);
    const sleepH =
      num(rec.sleepHours ?? rec.sleep_hours) ??
      (sleepSec !== undefined ? +(sleepSec / 3600).toFixed(2) : undefined);
    if (sleepH !== undefined) e.sleepHours = sleepH;

    const hrv = num(rec.hrv ?? rec.hrvRmssd ?? rec.heartRateVariabilityMillis ?? rec.hrv_ms);
    if (hrv !== undefined) e.hrv = +hrv.toFixed(1);

    const rhr = num(rec.rhr ?? rec.restingHeartRate ?? rec.BeatsPerMinute ?? rec.resting_hr);
    if (rhr !== undefined) e.rhr = +rhr.toFixed(1);

    const steps = num(rec.steps ?? rec.Count ?? rec.step_count);
    if (steps !== undefined) e.steps = Math.round(steps);

    const cal = num(rec.activeCalories ?? rec.active_calories ?? rec.energyKcal ?? rec.Energy);
    if (cal !== undefined) e.activeCalories = Math.round(cal);

    const spo2 = num(rec.spo2 ?? rec.oxygenSaturation ?? rec.Percentage);
    if (spo2 !== undefined) e.spo2 = +spo2.toFixed(1);

    const cardioLoad = num(rec.cardioLoad ?? rec.cardio_load);
    if (cardioLoad !== undefined) e.cardioLoad = Math.round(cardioLoad);

    const azmMod = num(rec.azmModerate ?? rec.activeMinutesModerate ?? rec.active_minutes_mod);
    if (azmMod !== undefined) e.azmModerate = Math.round(azmMod);

    const azmVig = num(rec.azmVigorous ?? rec.activeMinutesVigorous ?? rec.active_minutes_vig);
    if (azmVig !== undefined) e.azmVigorous = Math.round(azmVig);

    const weightKg = num(rec.weightKg ?? rec.weight ?? rec.WeightValue ?? rec.weight_kg);
    if (weightKg !== undefined) e.weightKg = +weightKg.toFixed(1);

    const bodyFat = num(rec.bodyFatPct ?? rec.bodyFatPercentage ?? rec.body_fat_pct);
    if (bodyFat !== undefined) e.bodyFatPct = +bodyFat.toFixed(1);

    const floors = num(rec.floorsClimbed ?? rec.floors ?? rec.Floors);
    if (floors !== undefined) e.floorsClimbed = Math.round(floors);

    const sys = num(rec.systolicBp ?? rec.systolic ?? rec.Systolic);
    if (sys !== undefined) e.systolicBp = Math.round(sys);

    const dia = num(rec.diastolicBp ?? rec.diastolic ?? rec.Diastolic);
    if (dia !== undefined) e.diastolicBp = Math.round(dia);

    const hydro = num(rec.hydrationL ?? rec.hydration_l ?? rec.VolumeLiters);
    if (hydro !== undefined) e.hydrationL = +hydro.toFixed(1);
  }

  const days = Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, data]) => ({ date, data }));

  if (!days.length && excludedOura > 0) {
    warnings.push('All records in this file came from Oura (com.ouraring.oura) and were skipped to avoid double-counting.');
  } else if (!days.length) {
    warnings.push('No valid YYYY-MM-DD Health Connect records found.');
  }

  return {
    days,
    report: {
      source: 'google',
      fileName,
      daysUpdated: days.length,
      recordsRead: rawRows.length,
      recordsExcludedOura: excludedOura,
      warnings,
      packagesSeen: Array.from(packagesSeen),
    },
  };
}

/**
 * Parses a Google Health Connect export (.json, .csv, or .zip containing JSON/CSV files).
 */
export async function parseHealthConnectFile(
  file: File,
): Promise<{ days: NormalizedGoogleDay[]; report: ImportReport }> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.zip')) {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const combinedRows: Record<string, unknown>[] = [];
    const warnings: string[] = [];

    const entryNames = Object.keys(zip.files).filter(
      (n) => !zip.files[n].dir && (n.toLowerCase().endsWith('.json') || n.toLowerCase().endsWith('.csv')),
    );

    if (!entryNames.length) {
      return {
        days: [],
        report: {
          source: 'google',
          fileName: file.name,
          daysUpdated: 0,
          recordsRead: 0,
          recordsExcludedOura: 0,
          warnings: [
            'ZIP archive did not contain JSON/CSV files. (If this is an on-device Android SQLite .db export, export tables as CSV/JSON first.)',
          ],
          packagesSeen: [],
        },
      };
    }

    for (const name of entryNames) {
      const content = await zip.files[name].async('string');
      try {
        if (name.toLowerCase().endsWith('.json')) {
          const parsed = JSON.parse(content);
          const list = Array.isArray(parsed)
            ? parsed
            : Array.isArray(parsed?.records)
              ? parsed.records
              : Array.isArray(parsed?.data)
                ? parsed.data
                : [];
          combinedRows.push(...list);
        } else {
          combinedRows.push(...parseCsvRows(content));
        }
      } catch {
        warnings.push(`Skipped unreadable archive entry: ${name}`);
      }
    }

    const res = normalizeRecords(combinedRows, file.name);
    res.report.warnings.unshift(...warnings);
    return res;
  }

  const text = await file.text();
  return parseHealthConnectText(text, file.name);
}

export function parseHealthConnectText(
  text: string,
  fileName: string,
): { days: NormalizedGoogleDay[]; report: ImportReport } {
  let rawRows: Record<string, unknown>[] = [];
  if (fileName.toLowerCase().endsWith('.json')) {
    const parsed = JSON.parse(text);
    rawRows = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.records)
        ? parsed.records
        : Array.isArray(parsed?.data)
          ? parsed.data
          : [];
  } else {
    rawRows = parseCsvRows(text);
  }
  return normalizeRecords(rawRows, fileName);
}
