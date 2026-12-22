import { useEffect, useRef, useState } from 'react';

interface HourlyPoint {
  h: number;
  stage: string;
  asleep: boolean;
  hrv: number;
  steps: number;
  oSteps: number;
  oHr: number;
  hcHr: number;
  rule: 'priority_oura' | 'priority_hc' | 'merged_union';
  ctx: string;
  note: string;
}

const HOURLY_DATA: HourlyPoint[] = [
  { h: 0, stage: 'Light', asleep: true, hrv: 54, steps: 0, oSteps: 0, oHr: 56, hcHr: 57, rule: 'priority_oura', ctx: 'Light sleep', note: 'Both sensors agree on sleep onset timing within 2 minutes.' },
  { h: 1, stage: 'Deep', asleep: true, hrv: 64, steps: 0, oSteps: 0, oHr: 52, hcHr: 53, rule: 'priority_oura', ctx: 'Deep sleep', note: 'Restorative deep sleep phase confirmed by both streams.' },
  { h: 2, stage: 'Deep', asleep: true, hrv: 68, steps: 0, oSteps: 0, oHr: 51, hcHr: 52, rule: 'priority_oura', ctx: 'Peak HRV', note: 'Peak parasympathetic rebound recorded overnight.' },
  { h: 3, stage: 'REM', asleep: true, hrv: 59, steps: 0, oSteps: 0, oHr: 54, hcHr: 55, rule: 'priority_oura', ctx: 'REM · 14m offset', note: 'Watch classified REM transition 14 minutes earlier than ring.' },
  { h: 4, stage: 'Deep', asleep: true, hrv: 63, steps: 0, oSteps: 0, oHr: 52, hcHr: 53, rule: 'priority_oura', ctx: 'Deep sleep', note: 'Second restorative deep-sleep block.' },
  { h: 5, stage: 'REM', asleep: true, hrv: 57, steps: 0, oSteps: 0, oHr: 55, hcHr: 57, rule: 'priority_oura', ctx: 'REM sleep', note: 'Pre-wake REM cycle with mild heart-rate rise.' },
  { h: 6, stage: 'Light', asleep: true, hrv: 52, steps: 60, oSteps: 54, oHr: 59, hcHr: 61, rule: 'priority_oura', ctx: 'Wake taper', note: 'Light sleep taper just before morning alarm at 06:54.' },
  { h: 7, stage: 'Awake', asleep: false, hrv: 49, steps: 2480, oSteps: 2390, oHr: 126, hcHr: 129, rule: 'merged_union', ctx: 'Commute · 52m net', note: '12m Oura unique + 33m overlap counted once + 7m HC unique = 52 min net.' },
  { h: 8, stage: 'Awake', asleep: false, hrv: 46, steps: 1180, oSteps: 1138, oHr: 92, hcHr: 95, rule: 'priority_hc', ctx: 'Cooldown', note: 'Close step-count agreement during post-commute cooldown.' },
  { h: 9, stage: 'Awake', asleep: false, hrv: 48, steps: 420, oSteps: 408, oHr: 68, hcHr: 69, rule: 'priority_hc', ctx: 'Desk baseline', note: 'Desk cadence; both streams track a steady baseline.' },
  { h: 10, stage: 'Awake', asleep: false, hrv: 44, steps: 260, oSteps: 252, oHr: 66, hcHr: 67, rule: 'priority_hc', ctx: 'Focus block', note: 'Seated focus block with minimal variance.' },
  { h: 11, stage: 'Awake', asleep: false, hrv: 41, steps: 310, oSteps: 298, oHr: 69, hcHr: 70, rule: 'priority_hc', ctx: 'Hallway break', note: 'Steady desk cadence with brief hallway break.' },
  { h: 12, stage: 'Awake', asleep: false, hrv: 45, steps: 1120, oSteps: 936, oHr: 84, hcHr: 88, rule: 'priority_hc', ctx: 'Midday walk', note: 'Lunchtime walk registered +184 steps higher on watch pedometer.' },
  { h: 13, stage: 'Awake', asleep: false, hrv: 42, steps: 410, oSteps: 396, oHr: 72, hcHr: 73, rule: 'priority_hc', ctx: 'Post-lunch', note: 'Heart rate settling back toward afternoon baseline.' },
  { h: 14, stage: 'Rest', asleep: false, hrv: 50, steps: 90, oSteps: 86, oHr: 61, hcHr: 62, rule: 'priority_oura', ctx: 'Restful block', note: 'Low-motion interval flagged as restful by ring optical sensor.' },
  { h: 15, stage: 'Awake', asleep: false, hrv: 43, steps: 290, oSteps: 281, oHr: 66, hcHr: 67, rule: 'priority_hc', ctx: 'Focus block', note: 'Afternoon focus block; tight agreement across streams.' },
  { h: 16, stage: 'Awake', asleep: false, hrv: 40, steps: 520, oSteps: 502, oHr: 74, hcHr: 76, rule: 'priority_hc', ctx: 'Errand walk', note: 'Short errand walk captured smoothly by both sensors.' },
  { h: 17, stage: 'Awake', asleep: false, hrv: 39, steps: 1460, oSteps: 1412, oHr: 104, hcHr: 108, rule: 'priority_hc', ctx: 'Evening transit', note: 'Evening commute favored wrist optical heart-rate sampling and Health Connect step cadence.' },
  { h: 18, stage: 'Awake', asleep: false, hrv: 44, steps: 920, oSteps: 894, oHr: 86, hcHr: 88, rule: 'priority_hc', ctx: 'Cooldown walk', note: 'Evening walk with close sensor alignment.' },
  { h: 19, stage: 'Awake', asleep: false, hrv: 47, steps: 580, oSteps: 562, oHr: 74, hcHr: 75, rule: 'priority_hc', ctx: 'Evening taper', note: 'Evening movement tapering down cleanly.' },
  { h: 20, stage: 'Awake', asleep: false, hrv: 49, steps: 320, oSteps: 311, oHr: 67, hcHr: 68, rule: 'priority_hc', ctx: 'Calm evening', note: 'Calm evening baseline with tight agreement.' },
  { h: 21, stage: 'Awake', asleep: false, hrv: 51, steps: 140, oSteps: 135, oHr: 64, hcHr: 65, rule: 'priority_oura', ctx: 'Wind-down', note: 'Wind-down period begins before overnight sleep window.' },
  { h: 22, stage: 'Light', asleep: true, hrv: 55, steps: 30, oSteps: 28, oHr: 58, hcHr: 59, rule: 'priority_oura', ctx: 'Sleep onset', note: 'Sleep onset window aligned within 1 bpm.' },
  { h: 23, stage: 'Light', asleep: true, hrv: 58, steps: 0, oSteps: 0, oHr: 55, hcHr: 56, rule: 'priority_oura', ctx: 'Light sleep', note: 'Transition into overnight sleep cycle.' },
];

const RULE_LABELS: Record<HourlyPoint['rule'], string> = {
  priority_oura: 'Oura optical priority',
  priority_hc: 'Health Connect priority',
  merged_union: 'Interval union',
};

export function ChronometerDial() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [selectedHour, setSelectedHour] = useState(17);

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

      // Dotted HRV reference rings (40 / 60 / 80 ms)
      ctx.setLineDash([2, 4]);
      [40, 60, 80].forEach((ms) => {
        const rr = R * (0.44 + ((ms - 34) / 48) * 0.21);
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

      // Smooth closed Catmull-Rom HRV spline
      const hrvPts = HOURLY_DATA.map((d, i) => {
        const aMid = ((i + 0.5) / 24) * Math.PI * 2 - Math.PI / 2;
        const rr = R * (0.44 + ((d.hrv - 34) / 48) * 0.21);
        return { x: cx + Math.cos(aMid) * rr, y: cy + Math.sin(aMid) * rr };
      });
      ctx.beginPath();
      const n = hrvPts.length;
      ctx.moveTo(hrvPts[0].x, hrvPts[0].y);
      for (let i = 0; i < n; i++) {
        const p0 = hrvPts[(i - 1 + n) % n];
        const p1 = hrvPts[i];
        const p2 = hrvPts[(i + 1) % n];
        const p3 = hrvPts[(i + 2) % n];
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

      // Sleep arcs + HC Steps radial bars
      HOURLY_DATA.forEach((d, i) => {
        const a0 = (i / 24) * Math.PI * 2 - Math.PI / 2 + 0.015;
        const a1 = ((i + 1) / 24) * Math.PI * 2 - Math.PI / 2 - 0.015;
        const isSel = i === selectedHour;

        if (d.asleep) {
          ctx.beginPath();
          ctx.arc(cx, cy, R * 0.265, a0, a1);
          ctx.strokeStyle = d.stage === 'Deep' ? '#FAF6EE' : d.stage === 'REM' ? '#B5AEA0' : '#6B655B';
          ctx.lineWidth = 32;
          ctx.stroke();
        }

        if (isSel) {
          ctx.beginPath();
          ctx.arc(hrvPts[i].x, hrvPts[i].y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.strokeStyle = '#161513';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        if (d.steps > 0) {
          for (let s = 0; s < 3; s++) {
            const sa = ((i + 0.22 + s * 0.28) / 24) * Math.PI * 2 - Math.PI / 2;
            const scale = s === 1 ? 1.0 : s === 0 ? 0.82 : 0.92;
            const barLen = Math.max(8, ((d.steps * scale) / 2500) * (R * 0.21));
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
  }, [selectedHour]);

  const d = HOURLY_DATA[selectedHour];

  return (
    <section id="chronometer" style={{ padding: '80px 0', background: 'var(--night)', color: 'var(--paper)' }}>
      <div className="shell chrono-grid">
        <div>
          <div className="mono" style={{ fontSize: 10.5, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.12em', color: '#D8D2C6', marginBottom: 12 }}>
            Chronometer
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
                {d.stage} &middot; {d.ctx}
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
                <td style={{ padding: '13px 0', textAlign: 'right', color: 'var(--oura-dark)', fontWeight: 500 }}>{d.hrv}</td>
                <td style={{ padding: '13px 0', textAlign: 'right', color: '#9E988D' }}>&mdash;</td>
              </tr>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
                <td className="sans" style={{ padding: '13px 0', color: 'var(--paper-tint)' }}>Steps</td>
                <td style={{ padding: '13px 0', textAlign: 'right', color: '#D8D2C6' }}>{d.oSteps.toLocaleString()}</td>
                <td style={{ padding: '13px 0', textAlign: 'right', color: 'var(--hc-dark)', fontWeight: 600 }}>{d.steps.toLocaleString()}</td>
              </tr>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
                <td className="sans" style={{ padding: '13px 0', color: 'var(--paper-tint)' }}>Heart rate (bpm)</td>
                <td style={{ padding: '13px 0', textAlign: 'right', color: '#D8D2C6' }}>{d.oHr}</td>
                <td style={{ padding: '13px 0', textAlign: 'right', color: 'var(--hc-dark)', fontWeight: 600 }}>{d.hcHr}</td>
              </tr>
              <tr>
                <td className="sans" style={{ padding: '13px 0', color: 'var(--paper-tint)' }}>Sleep stage</td>
                <td style={{ padding: '13px 0', textAlign: 'right', color: '#D8D2C6' }}>{d.stage}</td>
                <td style={{ padding: '13px 0', textAlign: 'right', color: '#D8D2C6' }}>{d.stage}</td>
              </tr>
            </tbody>
          </table>

          <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid rgba(255,255,255,0.25)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
              <span style={{ color: '#C9C3B6' }}>Active rule</span>
              <span style={{ color: '#FFFFFF', fontWeight: 500 }}>{RULE_LABELS[d.rule]}</span>
            </div>
            <p style={{ margin: '8px 0 0', fontSize: 13.5, lineHeight: 1.6, color: '#D8D2C6' }}>{d.note}</p>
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
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 12, height: 2, background: 'var(--oura-dark)' }} />Oura HRV (40–80 ms)</span>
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
