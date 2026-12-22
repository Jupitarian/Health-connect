import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChronometerDay, HourlySlot, SleepStageLabel } from '../types/health';

interface SampleHourlyMeta {
  h: number;
  stage: SleepStageLabel;
  ouraHrv: number;
  hcSteps: number;
  ouraSteps: number;
  ouraHr: number;
  hcHr: number;
  rule: string;
  ctx: string;
  note: string;
}

const SAMPLE_HOURLY: SampleHourlyMeta[] = [
  { h: 0, stage: 'Light', ouraHrv: 54, hcSteps: 0, ouraSteps: 0, ouraHr: 56, hcHr: 57, rule: 'Oura optical priority', ctx: 'Light sleep', note: 'Both sensors agree on sleep onset timing within 2 minutes.' },
  { h: 1, stage: 'Deep', ouraHrv: 64, hcSteps: 0, ouraSteps: 0, ouraHr: 52, hcHr: 53, rule: 'Oura optical priority', ctx: 'Deep sleep', note: 'Restorative deep sleep phase confirmed by both streams.' },
  { h: 2, stage: 'Deep', ouraHrv: 68, hcSteps: 0, ouraSteps: 0, ouraHr: 51, hcHr: 52, rule: 'Oura optical priority', ctx: 'Peak HRV', note: 'Peak parasympathetic rebound recorded overnight.' },
  { h: 3, stage: 'REM', ouraHrv: 59, hcSteps: 0, ouraSteps: 0, ouraHr: 54, hcHr: 55, rule: 'Oura optical priority', ctx: 'REM · 14m offset', note: 'Watch classified REM transition 14 minutes earlier than ring.' },
  { h: 4, stage: 'Deep', ouraHrv: 63, hcSteps: 0, ouraSteps: 0, ouraHr: 52, hcHr: 53, rule: 'Oura optical priority', ctx: 'Deep sleep', note: 'Second restorative deep-sleep block.' },
  { h: 5, stage: 'REM', ouraHrv: 57, hcSteps: 0, ouraSteps: 0, ouraHr: 55, hcHr: 57, rule: 'Oura optical priority', ctx: 'REM sleep', note: 'Pre-wake REM cycle with mild heart-rate rise.' },
  { h: 6, stage: 'Light', ouraHrv: 52, hcSteps: 60, ouraSteps: 54, ouraHr: 59, hcHr: 61, rule: 'Oura optical priority', ctx: 'Wake taper', note: 'Light sleep taper just before morning alarm at 06:54.' },
  { h: 7, stage: 'Awake', ouraHrv: 49, hcSteps: 2480, ouraSteps: 2390, ouraHr: 126, hcHr: 129, rule: 'Interval union', ctx: 'Commute · 52m net', note: '12m Oura unique + 33m overlap counted once + 7m HC unique = 52 min net.' },
  { h: 8, stage: 'Awake', ouraHrv: 46, hcSteps: 1180, ouraSteps: 1138, ouraHr: 92, hcHr: 95, rule: 'Health Connect priority', ctx: 'Cooldown', note: 'Close step-count agreement during post-commute cooldown.' },
  { h: 9, stage: 'Awake', ouraHrv: 48, hcSteps: 420, ouraSteps: 408, ouraHr: 68, hcHr: 69, rule: 'Health Connect priority', ctx: 'Desk baseline', note: 'Desk cadence; both streams track a steady baseline.' },
  { h: 10, stage: 'Awake', ouraHrv: 44, hcSteps: 260, ouraSteps: 252, ouraHr: 66, hcHr: 67, rule: 'Health Connect priority', ctx: 'Focus block', note: 'Seated focus block with minimal variance.' },
  { h: 11, stage: 'Awake', ouraHrv: 41, hcSteps: 310, ouraSteps: 298, ouraHr: 69, hcHr: 70, rule: 'Health Connect priority', ctx: 'Hallway break', note: 'Steady desk cadence with brief hallway break.' },
  { h: 12, stage: 'Awake', ouraHrv: 45, hcSteps: 1120, ouraSteps: 936, ouraHr: 84, hcHr: 88, rule: 'Health Connect priority', ctx: 'Midday walk', note: 'Lunchtime walk registered +184 steps higher on watch pedometer.' },
  { h: 13, stage: 'Awake', ouraHrv: 42, hcSteps: 410, ouraSteps: 396, ouraHr: 72, hcHr: 73, rule: 'Health Connect priority', ctx: 'Post-lunch', note: 'Heart rate settling back toward afternoon baseline.' },
  { h: 14, stage: 'Rest', ouraHrv: 50, hcSteps: 90, ouraSteps: 86, ouraHr: 61, hcHr: 62, rule: 'Oura optical priority', ctx: 'Restful block', note: 'Low-motion interval flagged as restful by ring optical sensor.' },
  { h: 15, stage: 'Awake', ouraHrv: 43, hcSteps: 290, ouraSteps: 281, ouraHr: 66, hcHr: 67, rule: 'Health Connect priority', ctx: 'Focus block', note: 'Afternoon focus block; tight agreement across streams.' },
  { h: 16, stage: 'Awake', ouraHrv: 40, hcSteps: 520, ouraSteps: 502, ouraHr: 74, hcHr: 76, rule: 'Health Connect priority', ctx: 'Errand walk', note: 'Short errand walk captured smoothly by both sensors.' },
  { h: 17, stage: 'Awake', ouraHrv: 39, hcSteps: 1460, ouraSteps: 1412, ouraHr: 104, hcHr: 108, rule: 'Health Connect priority', ctx: 'Evening transit', note: 'Evening commute favored wrist optical heart-rate sampling and Health Connect step cadence.' },
  { h: 18, stage: 'Awake', ouraHrv: 44, hcSteps: 920, ouraSteps: 894, ouraHr: 86, hcHr: 88, rule: 'Health Connect priority', ctx: 'Cooldown walk', note: 'Evening walk with close sensor alignment.' },
  { h: 19, stage: 'Awake', ouraHrv: 47, hcSteps: 580, ouraSteps: 562, ouraHr: 74, hcHr: 75, rule: 'Health Connect priority', ctx: 'Evening taper', note: 'Evening movement tapering down cleanly.' },
  { h: 20, stage: 'Awake', ouraHrv: 49, hcSteps: 320, ouraSteps: 311, ouraHr: 67, hcHr: 68, rule: 'Health Connect priority', ctx: 'Calm evening', note: 'Calm evening baseline with tight agreement.' },
  { h: 21, stage: 'Awake', ouraHrv: 51, hcSteps: 140, ouraSteps: 135, ouraHr: 64, hcHr: 65, rule: 'Oura optical priority', ctx: 'Wind-down', note: 'Wind-down period begins before overnight sleep window.' },
  { h: 22, stage: 'Light', ouraHrv: 55, hcSteps: 30, ouraSteps: 28, ouraHr: 58, hcHr: 59, rule: 'Oura optical priority', ctx: 'Sleep onset', note: 'Sleep onset window aligned within 1 bpm.' },
  { h: 23, stage: 'Light', ouraHrv: 58, hcSteps: 0, ouraSteps: 0, ouraHr: 55, hcHr: 56, rule: 'Oura optical priority', ctx: 'Light sleep', note: 'Transition into overnight sleep cycle.' },
];

const SAMPLE_DAY: ChronometerDay = {
  date: 'Sample 24h',
  hours: SAMPLE_HOURLY.map((s) => ({
    h: s.h,
    ouraHrv: s.ouraHrv,
    ouraSteps: s.ouraSteps,
    hcSteps: s.hcSteps,
    ouraHr: s.ouraHr,
    hcHr: s.hcHr,
    ouraStage: s.stage,
    hcStage: s.stage,
  })),
};

function countPopulatedHours(day: ChronometerDay): number {
  return day.hours.filter(
    (s) =>
      s.ouraHrv !== undefined ||
      s.hcHrv !== undefined ||
      s.ouraHr !== undefined ||
      s.hcHr !== undefined ||
      s.hcSteps !== undefined ||
      s.ouraSteps !== undefined ||
      s.ouraStage !== undefined ||
      s.hcStage !== undefined,
  ).length;
}

function isAsleep(stage?: SleepStageLabel): boolean {
  return stage === 'Deep' || stage === 'REM' || stage === 'Light';
}

function describeLiveSlot(slot: HourlySlot): { rule: string; ctx: string; note: string } {
  const stage = slot.ouraStage ?? slot.hcStage;
  const hasAny =
    slot.ouraHrv !== undefined ||
    slot.hcHrv !== undefined ||
    slot.ouraHr !== undefined ||
    slot.hcHr !== undefined ||
    slot.hcSteps !== undefined ||
    slot.ouraSteps !== undefined ||
    stage !== undefined;

  if (!hasAny) {
    return {
      rule: 'No samples',
      ctx: 'Empty hour',
      note: 'No intraday telemetry recorded during this hour.',
    };
  }

  if (isAsleep(slot.ouraStage) || isAsleep(slot.hcStage)) {
    const parts: string[] = [];
    if (slot.ouraStage && slot.hcStage) {
      parts.push(
        slot.ouraStage === slot.hcStage
          ? `Both sensors agree on ${slot.ouraStage} sleep.`
          : `Oura logged ${slot.ouraStage} while Health Connect logged ${slot.hcStage}.`,
      );
    } else if (slot.ouraStage) {
      parts.push(`Oura logged ${slot.ouraStage} sleep.`);
    } else if (slot.hcStage) {
      parts.push(`Health Connect logged ${slot.hcStage} sleep.`);
    }

    if (slot.ouraHrv !== undefined && slot.hcHrv !== undefined) {
      const diff = slot.ouraHrv - slot.hcHrv;
      parts.push(`HRV delta ${diff >= 0 ? '+' : ''}${diff} ms (Oura − HC).`);
    }
    if (slot.ouraHr !== undefined && slot.hcHr !== undefined) {
      const diff = slot.ouraHr - slot.hcHr;
      parts.push(`Heart rate delta ${diff >= 0 ? '+' : ''}${diff} bpm.`);
    }

    return {
      rule: 'Oura optical priority',
      ctx: `${stage} sleep`,
      note: parts.join(' '),
    };
  }

  const parts: string[] = [];
  if (slot.hcSteps !== undefined) {
    parts.push(`Health Connect logged ${slot.hcSteps.toLocaleString()} steps (Oura API v2 exposes daily step totals only).`);
  }
  if (slot.ouraHr !== undefined && slot.hcHr !== undefined) {
    const diff = slot.ouraHr - slot.hcHr;
    parts.push(`Heart rate delta ${diff >= 0 ? '+' : ''}${diff} bpm (Oura − HC).`);
  } else if (slot.ouraHr !== undefined) {
    parts.push(`Oura average heart rate: ${slot.ouraHr} bpm.`);
  } else if (slot.hcHr !== undefined) {
    parts.push(`Health Connect average heart rate: ${slot.hcHr} bpm.`);
  }

  return {
    rule: slot.hcSteps !== undefined ? 'Health Connect priority' : 'Oura optical priority',
    ctx: stage ?? 'Awake',
    note: parts.join(' ') || 'Synced reading for this hour.',
  };
}

interface ChronometerDialProps {
  days?: ChronometerDay[];
  isLive?: boolean;
}

export function ChronometerDial({ days = [], isLive = false }: ChronometerDialProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const usingLive = isLive && days.length > 0;

  const defaultDayIndex = useMemo(() => {
    if (!days.length) return 0;
    for (let i = days.length - 1; i >= 0; i--) {
      if (countPopulatedHours(days[i]) >= 8) return i;
    }
    return days.length - 1;
  }, [days]);

  const [selectedDayIdx, setSelectedDayIdx] = useState(defaultDayIndex);
  const [selectedHour, setSelectedHour] = useState(17);

  useEffect(() => {
    setSelectedDayIdx(defaultDayIndex);
  }, [defaultDayIndex]);

  const activeDay = usingLive ? (days[Math.min(selectedDayIdx, days.length - 1)] ?? days[0]) : SAMPLE_DAY;

  const hours = useMemo<HourlySlot[]>(() => {
    const normalized = Array.from({ length: 24 }, (_, h) => ({ h })) as HourlySlot[];
    for (const s of activeDay.hours) {
      if (s && s.h >= 0 && s.h <= 23) normalized[s.h] = s;
    }
    return normalized;
  }, [activeDay]);

  useEffect(() => {
    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(320, rect.width) * dpr;
      canvas.height = Math.max(320, rect.height) * dpr;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2;
      const R = Math.min(w, h) * 0.41;

      // Active 15° hour sector wedge
      const wA0 = (selectedHour / 24) * Math.PI * 2 - Math.PI / 2;
      const wA1 = ((selectedHour + 1) / 24) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(wA0) * (R * 0.18), cy + Math.sin(wA0) * (R * 0.18));
      ctx.arc(cx, cy, R, wA0, wA1);
      ctx.arc(cx, cy, R * 0.18, wA1, wA0, true);
      ctx.closePath();
      ctx.fillStyle = 'rgba(244, 241, 234, 0.12)';
      ctx.fill();

      // Concentric structural rings
      [
        { f: 0.18, s: 'rgba(234,228,216,0.22)', lw: 1.0 },
        { f: 0.36, s: 'rgba(234,228,216,0.16)', lw: 0.8 },
        { f: 0.44, s: 'rgba(234,228,216,0.12)', lw: 0.7 },
        { f: 0.65, s: 'rgba(234,228,216,0.12)', lw: 0.7 },
        { f: 0.70, s: 'rgba(234,228,216,0.28)', lw: 1.0 },
        { f: 0.92, s: 'rgba(234,228,216,0.32)', lw: 0.9 },
        { f: 1.00, s: 'rgba(244,241,234,0.82)', lw: 1.8 },
      ].forEach(({ f, s, lw }) => {
        ctx.beginPath();
        ctx.arc(cx, cy, R * f, 0, Math.PI * 2);
        ctx.strokeStyle = s;
        ctx.lineWidth = lw;
        ctx.stroke();
      });

      // Dynamic HRV bounds
      const allHrvs = hours
        .flatMap((d) => [d.ouraHrv, d.hcHrv])
        .filter((v): v is number => v !== undefined && Number.isFinite(v));
      const hrvMin = allHrvs.length ? Math.min(30, Math.min(...allHrvs) - 5) : 34;
      const hrvMax = allHrvs.length ? Math.max(85, Math.max(...allHrvs) + 5) : 82;
      const hrvSpan = Math.max(10, hrvMax - hrvMin);
      const hrvRadius = (val: number) =>
        R * (0.44 + Math.max(0, Math.min(1, (val - hrvMin) / hrvSpan)) * 0.21);

      // Dotted HRV reference rings
      ctx.setLineDash([2, 4]);
      [0.2, 0.5, 0.8].forEach((f) => {
        const rr = R * (0.44 + f * 0.21);
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 176, 162, 0.22)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      });
      ctx.setLineDash([]);

      // 192 calibrated bezel graduations
      for (let t = 0; t < 192; t++) {
        const ang = (t / 192) * Math.PI * 2 - Math.PI / 2;
        const isMajor = t % 24 === 0;
        const isHour = t % 8 === 0;
        const isHalf = t % 4 === 0;
        const rIn = isMajor ? R * 0.885 : isHour ? R * 0.925 : isHalf ? R * 0.955 : R * 0.978;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * rIn, cy + Math.sin(ang) * rIn);
        ctx.lineTo(cx + Math.cos(ang) * R, cy + Math.sin(ang) * R);
        ctx.strokeStyle = isMajor
          ? '#FAF6EE'
          : isHour
            ? 'rgba(234,228,216,0.62)'
            : isHalf
              ? 'rgba(234,228,216,0.34)'
              : 'rgba(234,228,216,0.14)';
        ctx.lineWidth = isMajor ? 2.2 : isHour ? 1.0 : 0.6;
        ctx.stroke();
      }

      // Oura HRV path (handles sparse intraday hours without spiking to center)
      const ouraPts = hours.map((d, i) => {
        const aMid = ((i + 0.5) / 24) * Math.PI * 2 - Math.PI / 2;
        if (d.ouraHrv === undefined) return null;
        const rr = hrvRadius(d.ouraHrv);
        return { x: cx + Math.cos(aMid) * rr, y: cy + Math.sin(aMid) * rr };
      });
      const validOuraCount = ouraPts.filter(Boolean).length;

      if (validOuraCount === 24) {
        const pts = ouraPts as Array<{ x: number; y: number }>;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 0; i < 24; i++) {
          const p0 = pts[(i - 1 + 24) % 24];
          const p1 = pts[i];
          const p2 = pts[(i + 1) % 24];
          const p3 = pts[(i + 2) % 24];
          ctx.bezierCurveTo(
            p1.x + (p2.x - p0.x) / 6,
            p1.y + (p2.y - p0.y) / 6,
            p2.x - (p3.x - p1.x) / 6,
            p2.y - (p3.y - p1.y) / 6,
            p2.x,
            p2.y,
          );
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(255, 176, 162, 0.08)';
        ctx.fill();
        ctx.strokeStyle = '#FFB0A2';
        ctx.lineWidth = 2.4;
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#FFB0A2';
        ctx.lineWidth = 2.4;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        let drawing = false;
        for (let i = 0; i < 24; i++) {
          const pt = ouraPts[i];
          if (!pt) {
            drawing = false;
            continue;
          }
          if (!drawing) {
            ctx.moveTo(pt.x, pt.y);
            drawing = true;
          } else {
            ctx.lineTo(pt.x, pt.y);
          }
        }
        ctx.stroke();

        // Plot isolated dots so single-hour points remain visible
        ouraPts.forEach((pt, i) => {
          if (!pt) return;
          const prev = i > 0 ? ouraPts[i - 1] : null;
          const next = i < 23 ? ouraPts[i + 1] : null;
          if (!prev && !next) {
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2);
            ctx.fillStyle = '#FFB0A2';
            ctx.fill();
          }
        });
      }

      // Google Health HRV cobalt markers (when intraday HRV is present)
      hours.forEach((d, i) => {
        if (d.hcHrv === undefined) return;
        const aMid = ((i + 0.5) / 24) * Math.PI * 2 - Math.PI / 2;
        const rr = hrvRadius(d.hcHrv);
        const px = cx + Math.cos(aMid) * rr;
        const py = cy + Math.sin(aMid) * rr;
        ctx.beginPath();
        ctx.arc(px, py, i === selectedHour ? 4.5 : 3.2, 0, Math.PI * 2);
        ctx.fillStyle = '#A6C8FF';
        ctx.fill();
        ctx.strokeStyle = '#161513';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      });

      const maxSteps = Math.max(
        1500,
        ...hours.map((d) => d.hcSteps ?? 0),
      );

      // Sleep arcs + HC Steps radial bars
      hours.forEach((d, i) => {
        const a0 = (i / 24) * Math.PI * 2 - Math.PI / 2 + 0.015;
        const a1 = ((i + 1) / 24) * Math.PI * 2 - Math.PI / 2 - 0.015;
        const isSel = i === selectedHour;
        const stage = d.ouraStage ?? d.hcStage;

        if (isAsleep(stage)) {
          ctx.beginPath();
          ctx.arc(cx, cy, R * 0.265, a0, a1);
          ctx.strokeStyle = stage === 'Deep' ? '#FAF6EE' : stage === 'REM' ? '#B5AEA0' : '#6B655B';
          ctx.lineWidth = 32;
          ctx.stroke();
        }

        const selOuraPt = ouraPts[i];
        if (isSel && selOuraPt) {
          ctx.beginPath();
          ctx.arc(selOuraPt.x, selOuraPt.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.strokeStyle = '#161513';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        if ((d.hcSteps ?? 0) > 0) {
          const steps = d.hcSteps as number;
          for (let s = 0; s < 3; s++) {
            const sa = ((i + 0.22 + s * 0.28) / 24) * Math.PI * 2 - Math.PI / 2;
            const scale = s === 1 ? 1.0 : s === 0 ? 0.82 : 0.92;
            const barLen = Math.max(6, Math.min(R * 0.21, ((steps * scale) / maxSteps) * (R * 0.21)));
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(sa) * (R * 0.7), cy + Math.sin(sa) * (R * 0.7));
            ctx.lineTo(cx + Math.cos(sa) * (R * 0.7 + barLen), cy + Math.sin(sa) * (R * 0.7 + barLen));
            ctx.strokeStyle = isSel ? '#FFFFFF' : '#A6C8FF';
            ctx.lineWidth = isSel ? 5.0 : 4.2;
            ctx.stroke();
          }
        }
      });

      // Hairline cursor
      const selAng = ((selectedHour + 0.5) / 24) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(cx - Math.cos(selAng) * (R * 0.08), cy - Math.sin(selAng) * (R * 0.08));
      ctx.lineTo(cx + Math.cos(selAng) * (R * 1.02), cy + Math.sin(selAng) * (R * 1.02));
      ctx.strokeStyle = '#F4F1EA';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx + Math.cos(selAng) * R, cy + Math.sin(selAng) * R, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#F4F1EA';
      ctx.fill();
      ctx.strokeStyle = '#161513';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Center pivot
      ctx.beginPath();
      ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = '#161513';
      ctx.fill();
      ctx.strokeStyle = '#F4F1EA';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 2, 0, Math.PI * 2);
      ctx.fillStyle = '#FFB0A2';
      ctx.fill();

      // Inner selected-hour readout
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#FAF6EE';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${String(selectedHour).padStart(2, '0')}:00`, cx, cy - R * 0.105);

      // All 8 cardinal numerals
      ctx.font = '600 11.5px "IBM Plex Mono", monospace';
      [0, 3, 6, 9, 12, 15, 18, 21].forEach((hr) => {
        const ang = (hr / 24) * Math.PI * 2 - Math.PI / 2;
        const isNear = Math.min(Math.abs(hr - selectedHour), 24 - Math.abs(hr - selectedHour)) <= 1;
        ctx.fillStyle = isNear ? '#FFFFFF' : '#D8D2C6';
        ctx.fillText(`${String(hr).padStart(2, '0')}:00`, cx + Math.cos(ang) * (R * 1.135), cy + Math.sin(ang) * (R * 1.135));
      });
    };

    draw();
    window.addEventListener('resize', draw);
    return () => window.removeEventListener('resize', draw);
  }, [hours, selectedHour]);

  const slot = hours[selectedHour];
  const meta = usingLive
    ? describeLiveSlot(slot)
    : SAMPLE_HOURLY[selectedHour];
  const hasHcHrvAny = hours.some((s) => s.hcHrv !== undefined);

  return (
    <section id="chronometer" className="chrono-section">
      <div className="chrono-backdrop" aria-hidden="true">
        <img src="/assets/chronometer-still.jpg" alt="" />
        <div className="chrono-scrim-x" />
        <div className="chrono-scrim-y" />
      </div>
      <div className="shell chrono-grid chrono-foreground">
        <div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
            <div className="mono" style={{ fontSize: 10.5, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.12em', color: '#D8D2C6' }}>
              Chronometer &middot; {usingLive ? `Live · ${activeDay.date}` : 'Sample 24h profile'}
            </div>
            {usingLive && days.length > 1 && (
              <div className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#D8D2C6' }}>
                <button
                  type="button"
                  aria-label="Previous day"
                  disabled={selectedDayIdx <= 0}
                  onClick={() => setSelectedDayIdx((i) => Math.max(0, i - 1))}
                  style={{ width: 24, height: 24, border: '1px solid rgba(255,255,255,0.4)', color: '#FFFFFF', background: 'transparent', cursor: selectedDayIdx <= 0 ? 'default' : 'pointer', opacity: selectedDayIdx <= 0 ? 0.35 : 1, fontFamily: 'var(--font-mono)' }}
                >
                  &larr;
                </button>
                <span>{activeDay.date}</span>
                <button
                  type="button"
                  aria-label="Next day"
                  disabled={selectedDayIdx >= days.length - 1}
                  onClick={() => setSelectedDayIdx((i) => Math.min(days.length - 1, i + 1))}
                  style={{ width: 24, height: 24, border: '1px solid rgba(255,255,255,0.4)', color: '#FFFFFF', background: 'transparent', cursor: selectedDayIdx >= days.length - 1 ? 'default' : 'pointer', opacity: selectedDayIdx >= days.length - 1 ? 0.35 : 1, fontFamily: 'var(--font-mono)' }}
                >
                  &rarr;
                </button>
              </div>
            )}
          </div>
          <h2 className="display" style={{ margin: 0, fontSize: 'clamp(36px, 4.4vw, 50px)', fontWeight: 400, lineHeight: 1.02, letterSpacing: '-0.025em', color: '#FFFFFF' }}>
            Twenty-four hours, aligned
          </h2>

          <div style={{ marginTop: 30, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, paddingBottom: 20, borderBottom: '1px solid rgba(255,255,255,0.25)' }}>
            <div>
              <div className="mono tnum" style={{ fontSize: 50, fontWeight: 500, lineHeight: 1, color: '#FFFFFF' }}>
                {String(selectedHour).padStart(2, '0')}:00
              </div>
              <div className="mono" style={{ fontSize: 11.5, color: '#D8D2C6', marginTop: 8 }}>
                {meta.ctx}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                aria-label="Previous hour"
                onClick={() => setSelectedHour((h) => (h + 23) % 24)}
                style={{ width: 36, height: 36, border: '1px solid rgba(255,255,255,0.55)', color: '#FFFFFF', background: 'transparent', cursor: 'pointer', fontFamily: 'var(--font-mono)' }}
              >
                &larr;
              </button>
              <button
                type="button"
                aria-label="Next hour"
                onClick={() => setSelectedHour((h) => (h + 1) % 24)}
                style={{ width: 36, height: 36, border: '1px solid rgba(255,255,255,0.55)', color: '#FFFFFF', background: 'transparent', cursor: 'pointer', fontFamily: 'var(--font-mono)' }}
              >
                &rarr;
              </button>
            </div>
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8 }} className="tnum">
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.2)', fontSize: 11.5 }}>
                <th style={{ textAlign: 'left', padding: '10px 0', color: '#D8D2C6', fontWeight: 600 }}>Signal</th>
                <th style={{ textAlign: 'right', padding: '10px 0', color: 'var(--oura-dark)', fontWeight: 600 }}>Oura</th>
                <th style={{ textAlign: 'right', padding: '10px 0', color: 'var(--hc-dark)', fontWeight: 600 }}>Health Connect</th>
              </tr>
            </thead>
            <tbody className="mono" style={{ fontSize: 13 }}>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
                <td className="sans" style={{ padding: '13px 0', color: 'var(--paper-tint)' }}>HRV (ms)</td>
                <td style={{ padding: '13px 0', textAlign: 'right', color: 'var(--oura-dark)', fontWeight: 500 }}>{slot.ouraHrv ?? '—'}</td>
                <td style={{ padding: '13px 0', textAlign: 'right', color: slot.hcHrv !== undefined ? 'var(--hc-dark)' : '#9E988D', fontWeight: slot.hcHrv !== undefined ? 600 : 400 }}>{slot.hcHrv ?? '—'}</td>
              </tr>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
                <td className="sans" style={{ padding: '13px 0', color: 'var(--paper-tint)' }}>Steps</td>
                <td style={{ padding: '13px 0', textAlign: 'right', color: slot.ouraSteps !== undefined ? '#D8D2C6' : '#9E988D' }}>{slot.ouraSteps?.toLocaleString() ?? '—'}</td>
                <td style={{ padding: '13px 0', textAlign: 'right', color: slot.hcSteps !== undefined ? 'var(--hc-dark)' : '#9E988D', fontWeight: slot.hcSteps !== undefined ? 600 : 400 }}>{slot.hcSteps?.toLocaleString() ?? '—'}</td>
              </tr>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
                <td className="sans" style={{ padding: '13px 0', color: 'var(--paper-tint)' }}>Heart rate (bpm)</td>
                <td style={{ padding: '13px 0', textAlign: 'right', color: slot.ouraHr !== undefined ? '#D8D2C6' : '#9E988D' }}>{slot.ouraHr ?? '—'}</td>
                <td style={{ padding: '13px 0', textAlign: 'right', color: slot.hcHr !== undefined ? 'var(--hc-dark)' : '#9E988D', fontWeight: slot.hcHr !== undefined ? 600 : 400 }}>{slot.hcHr ?? '—'}</td>
              </tr>
              <tr>
                <td className="sans" style={{ padding: '13px 0', color: 'var(--paper-tint)' }}>Sleep stage</td>
                <td style={{ padding: '13px 0', textAlign: 'right', color: slot.ouraStage ? '#D8D2C6' : '#9E988D' }}>{slot.ouraStage ?? '—'}</td>
                <td style={{ padding: '13px 0', textAlign: 'right', color: slot.hcStage ? '#D8D2C6' : '#9E988D' }}>{slot.hcStage ?? '—'}</td>
              </tr>
            </tbody>
          </table>

          <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid rgba(255,255,255,0.25)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
              <span style={{ color: '#C9C3B6' }}>Active rule</span>
              <span style={{ color: '#FFFFFF', fontWeight: 500 }}>{meta.rule}</span>
            </div>
            <p style={{ margin: '8px 0 0', fontSize: 13.5, lineHeight: 1.6, color: '#D8D2C6' }}>{meta.note}</p>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <canvas
            id="bioCanvas"
            ref={canvasRef}
            style={{ width: '100%', height: 500, display: 'block' }}
            aria-label="Interactive 24-hour chronometer dial"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              let ang = Math.atan2(e.clientY - rect.top - rect.height / 2, e.clientX - rect.left - rect.width / 2) + Math.PI / 2;
              if (ang < 0) ang += Math.PI * 2;
              setSelectedHour(Math.floor((ang / (Math.PI * 2)) * 24) % 24);
            }}
          />
          <div className="mono" style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '6px 18px', fontSize: 10.5, color: '#D8D2C6' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 12, height: 2, background: 'var(--oura-dark)' }} />Oura HRV</span>
            {hasHcHrvAny && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--hc-dark)' }} />HC HRV</span>
            )}
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 9, height: 9, background: 'var(--hc-dark)' }} />HC Steps</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 9, height: 9, background: '#FAF6EE' }} />Deep</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 9, height: 9, background: '#B5AEA0' }} />REM</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 9, height: 9, background: '#6B655B' }} />Light</span>
          </div>
        </div>
      </div>
    </section>
  );
}
