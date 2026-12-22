import type { MergedDay, MetricMeta, SharedMetricKey } from '../types/health';

export const METRICS: Record<SharedMetricKey, MetricMeta> = {
  sleepHours: {
    key: 'sleepHours',
    label: 'Sleep Duration',
    unit: 'hrs',
    decimals: 2,
    threshold: 0.6,
    note: 'Oura and Pixel Watch often split awake vs light sleep boundaries differently.',
  },
  hrv: {
    key: 'hrv',
    label: 'HRV (RMSSD)',
    unit: 'ms',
    decimals: 1,
    threshold: 8.0,
    note: 'Positive offset reflects Oura nighttime finger PPG vs Fitbit rolling averages.',
  },
  rhr: {
    key: 'rhr',
    label: 'Resting Heart Rate',
    unit: 'bpm',
    decimals: 1,
    threshold: 3.5,
    note: 'Oura uses lowest nighttime HR; Google / Fitbit weights 24h quiet resting windows.',
  },
  steps: {
    key: 'steps',
    label: 'Steps',
    unit: 'steps',
    decimals: 0,
    threshold: 1200,
    note: 'Wrist wearables catch hand gestures and outdoor workouts more aggressively than rings.',
  },
  activeCalories: {
    key: 'activeCalories',
    label: 'Active Calories',
    unit: 'kcal',
    decimals: 0,
    threshold: 180,
    note: 'Workout-day gaps come from GPS/HR zone modeling on Pixel Watch vs ring auto-detect.',
  },
  spo2: {
    key: 'spo2',
    label: 'SpO₂',
    unit: '%',
    decimals: 1,
    threshold: 1.5,
    note: 'Blood oxygen normally converges tightly unless sensor fit loosens overnight.',
  },
};

export const METRIC_KEYS: SharedMetricKey[] = [
  'sleepHours',
  'hrv',
  'rhr',
  'steps',
  'activeCalories',
  'spo2',
];

export const SAMPLE_HR_24H = [
  82, 72, 66, 62, 58, 56, 54, 51, 56, 64, 82, 88, 76, 78, 90, 80, 74, 84, 82, 76, 88, 110, 146, 104, 82,
];

export function formatDayLabels(dateStr: string): { dayLabel: string; shortDay: string } {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) {
    return { dayLabel: dateStr, shortDay: '' };
  }
  return {
    dayLabel: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    shortDay: d.toLocaleDateString('en-US', { weekday: 'short' }),
  };
}

export function buildSampleData(): MergedDay[] {
  const rows: MergedDay[] = [];
  const base = new Date('2026-11-22T00:00:00');
  const seeded = (n: number) => {
    const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  };

  for (let i = 0; i < 30; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const date = d.toISOString().slice(0, 10);
    const { dayLabel, shortDay } = formatDayLabels(date);
    const r = (off: number) => (seeded(i * 17 + off) - 0.5) * 2;

    const isWorkout = i === 10 || i === 19 || i === 26;
    const isSick = i === 22 || i === 23;
    const lateRun = i === 25;

    const baseSleep = 7.35 + r(1) * 0.65 + (isSick ? 0.5 : 0) - (lateRun ? 1.1 : 0);
    const ouraSleep = +(baseSleep + r(2) * 0.25 + (i === 14 ? 0.85 : 0)).toFixed(2);
    const googleSleep = +(baseSleep - 0.14 + r(3) * 0.22).toFixed(2);

    const baseHrv = (isSick ? 36 : 54) + r(4) * 6;
    const ouraHrv = +(baseHrv + 5.8 + r(5) * 2.4).toFixed(1);
    const googleHrv = +(baseHrv + r(6) * 2.1 + (isSick ? 4.5 : 0)).toFixed(1);

    const baseRhr = (isSick ? 62 : 53) + r(7) * 2.2;
    const ouraRhr = +(baseRhr - 1.1 + r(8) * 1.1 + (isSick ? 3.2 : 0)).toFixed(1);
    const googleRhr = +(baseRhr + r(9) * 1.0).toFixed(1);

    const baseSteps = isWorkout ? 12800 : 8100 + r(10) * 2400;
    const ouraSteps = Math.round(baseSteps + r(11) * 350 - (isWorkout ? 1450 : 0));
    const googleSteps = Math.round(baseSteps + 640 + r(12) * 360);

    const baseCal = isWorkout ? 740 : 420 + r(13) * 130;
    const ouraCal = Math.round(baseCal + r(14) * 45 - (isWorkout ? 190 : 0));
    const googleCal = Math.round(baseCal + 55 + r(15) * 45);

    const baseSpo2 = isSick ? 95.8 : 97.6 + r(16) * 0.6;

    rows.push({
      date,
      dayLabel,
      shortDay,
      eventNote: isSick
        ? 'Early temp spike signal'
        : isWorkout
          ? 'High-intensity workout'
          : lateRun
            ? 'Late 8 pm run → short night'
            : i === 14
              ? 'Sleep staging split'
              : '',
      oura: {
        sleepHours: ouraSleep,
        hrv: ouraHrv,
        rhr: ouraRhr,
        steps: ouraSteps,
        activeCalories: ouraCal,
        spo2: +Math.min(99.5, baseSpo2 + r(17) * 0.35).toFixed(1),
        readiness: Math.round(Math.max(48, Math.min(95, (isSick ? 58 : 82) + r(19) * 8))),
        tempDelta: +(isSick ? 0.55 + r(20) * 0.15 : r(20) * 0.22).toFixed(2),
        stressMins: Math.round(isSick ? 195 : Math.max(30, 85 + r(21) * 55)),
        restoredMins: Math.round(isSick ? 40 : Math.max(45, 110 + r(22) * 45)),
        sleepLatencyMins: Math.round(Math.max(4, 12 + r(23) * 8)),
        cardioAgeDelta: +(-2.4 + (i > 20 ? -0.2 : 0) + r(24) * 0.15).toFixed(1),
        tagsCount: isSick || lateRun ? 1 : 0,
      },
      google: {
        sleepHours: googleSleep,
        hrv: googleHrv,
        rhr: googleRhr,
        steps: googleSteps,
        activeCalories: googleCal,
        spo2: +Math.min(99.5, baseSpo2 + r(18) * 0.4).toFixed(1),
        cardioLoad: Math.round(isWorkout ? 165 : Math.max(35, 88 + r(25) * 35)),
        azmModerate: Math.round(isWorkout ? 52 : lateRun ? 38 : Math.max(8, 26 + r(26) * 14)),
        azmVigorous: Math.round(isWorkout ? 28 : lateRun ? 14 : Math.max(0, 9 + r(27) * 8)),
        weightKg: +(74.6 + Math.sin(i / 6) * 0.35 + r(28) * 0.2).toFixed(1),
        bodyFatPct: +(17.4 + r(29) * 0.3).toFixed(1),
        floorsClimbed: Math.round(isWorkout ? 18 : Math.max(2, 8 + r(30) * 5)),
        systolicBp: Math.round(116 + r(31) * 5),
        diastolicBp: Math.round(74 + r(32) * 4),
        hydrationL: +(2.1 + r(33) * 0.5).toFixed(1),
      },
    });
  }

  return rows;
}
