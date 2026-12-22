import { useEffect, useRef, useState } from 'react';
import { formatNum } from '../lib/analytics';
import { METRICS } from '../lib/sampleData';
import type { MergedDay, SharedMetricKey } from '../types/health';

interface ComparisonChartProps {
  rows: MergedDay[];
  metricKey: SharedMetricKey;
}

interface PointMeta {
  x: number;
  yO: number | null;
  yG: number | null;
  row: MergedDay;
}

export function ComparisonChart({ rows, metricKey }: ComparisonChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointsRef = useRef<PointMeta[]>([]);
  const [hoverIdx, setHoverIdx] = useState<number>(-1);
  const [tooltipPos, setTooltipPos] = useState<{ left: number; top: number }>({ left: 8, top: 10 });

  useEffect(() => {
    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(dpr, dpr);

      const meta = METRICS[metricKey];
      const pad = { top: 16, right: 34, bottom: 28, left: 50 };
      const w = rect.width - pad.left - pad.right;
      const h = rect.height - pad.top - pad.bottom;

      const vals: number[] = [];
      for (const r of rows) {
        if (Number.isFinite(r.oura[metricKey])) vals.push(r.oura[metricKey] as number);
        if (Number.isFinite(r.google[metricKey])) vals.push(r.google[metricKey] as number);
      }
      if (!vals.length) {
        ctx.clearRect(0, 0, rect.width, rect.height);
        return;
      }

      let minV = Math.min(...vals);
      let maxV = Math.max(...vals);
      const span = maxV - minV || 1;
      minV -= span * 0.14;
      maxV += span * 0.14;

      const xAt = (i: number) => pad.left + (rows.length <= 1 ? w / 2 : (i / (rows.length - 1)) * w);
      const yAt = (v: number) => pad.top + ((maxV - v) / (maxV - minV)) * h;

      // Subtle hairline grid
      ctx.strokeStyle = 'rgba(20, 19, 17, 0.1)';
      ctx.lineWidth = 1;
      ctx.font = '500 10.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#54504A';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';

      for (let t = 0; t <= 4; t++) {
        const v = minV + ((maxV - minV) * t) / 4;
        const y = yAt(v);
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(pad.left + w, y);
        ctx.stroke();
        const label =
          meta.decimals === 0
            ? v >= 1000
              ? `${(v / 1000).toFixed(1)}k`
              : String(Math.round(v))
            : v.toFixed(1);
        ctx.fillText(label, pad.left - 8, y);
      }

      // Highlighted divergence bands in warm paper tint
      const bandW = rows.length > 1 ? Math.max(8, (w / rows.length) * 0.72) : 16;
      rows.forEach((r, i) => {
        const o = r.oura[metricKey];
        const g = r.google[metricKey];
        if (Number.isFinite(o) && Number.isFinite(g) && Math.abs((o as number) - (g as number)) > meta.threshold) {
          ctx.fillStyle = 'rgba(181, 49, 34, 0.08)';
          ctx.fillRect(xAt(i) - bandW / 2, pad.top, bandW, h);
        }
      });

      const strokeSeries = (getter: (r: MergedDay) => number | undefined, color: string) => {
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        let started = false;
        rows.forEach((r, i) => {
          const v = getter(r);
          if (!Number.isFinite(v)) return;
          if (!started) {
            ctx.moveTo(xAt(i), yAt(v as number));
            started = true;
          } else {
            ctx.lineTo(xAt(i), yAt(v as number));
          }
        });
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.stroke();
      };

      strokeSeries((r) => r.oura[metricKey], '#B53122');
      strokeSeries((r) => r.google[metricKey], '#1A428A');

      // Baseline axis
      ctx.strokeStyle = 'rgba(20, 19, 17, 0.3)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, pad.top + h);
      ctx.lineTo(pad.left + w, pad.top + h);
      ctx.stroke();

      ctx.fillStyle = '#34312C';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const step = Math.max(1, Math.ceil(rows.length / 6));
      rows.forEach((r, i) => {
        if (i === 0 || i === rows.length - 1 || i % step === 0) {
          ctx.fillText(r.dayLabel, xAt(i), pad.top + h + 8);
        }
      });

      pointsRef.current = rows.map((r, i) => ({
        x: xAt(i),
        yO: Number.isFinite(r.oura[metricKey]) ? yAt(r.oura[metricKey] as number) : null,
        yG: Number.isFinite(r.google[metricKey]) ? yAt(r.google[metricKey] as number) : null,
        row: r,
      }));

      if (hoverIdx >= 0 && hoverIdx < pointsRef.current.length) {
        const pt = pointsRef.current[hoverIdx];
        ctx.save();
        ctx.strokeStyle = 'rgba(20, 19, 17, 0.45)';
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pt.x, pad.top);
        ctx.lineTo(pt.x, pad.top + h);
        ctx.stroke();
        ctx.restore();

        if (pt.yO !== null) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.yO, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = '#B53122';
          ctx.fill();
        }
        if (pt.yG !== null) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.yG, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = '#1A428A';
          ctx.fill();
        }
      }
    };

    draw();
    window.addEventListener('resize', draw);
    return () => window.removeEventListener('resize', draw);
  }, [rows, metricKey, hoverIdx]);

  const activePoint = hoverIdx >= 0 ? pointsRef.current[hoverIdx] : null;
  const meta = METRICS[metricKey];
  const oVal = activePoint?.row.oura[metricKey];
  const gVal = activePoint?.row.google[metricKey];
  const diff = Number.isFinite(oVal) && Number.isFinite(gVal) ? (oVal as number) - (gVal as number) : null;
  const isDiv = diff !== null && Math.abs(diff) > meta.threshold;

  return (
    <div style={{ position: 'relative', width: '100%', height: 260 }}>
      <canvas
        ref={canvasRef}
        style={{ width: '100%', height: '100%', display: 'block' }}
        onPointerMove={(e) => {
          const pts = pointsRef.current;
          if (!pts.length) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          let best = 0;
          let bestDist = Infinity;
          pts.forEach((p, idx) => {
            const d = Math.abs(p.x - mx);
            if (d < bestDist) {
              bestDist = d;
              best = idx;
            }
          });
          setHoverIdx(best);
          setTooltipPos({ left: Math.min(rect.width - 190, Math.max(8, pts[best].x + 12)), top: 10 });
        }}
        onPointerLeave={() => setHoverIdx(-1)}
      />

      {activePoint && (
        <div
          className="tnum"
          style={{
            pointerEvents: 'none',
            position: 'absolute',
            left: tooltipPos.left,
            top: tooltipPos.top,
            zIndex: 5,
            background: '#FFFFFF',
            border: '1px solid #141311',
            borderTop: '2px solid #141311',
            padding: '10px 12px',
            fontSize: 12,
            minWidth: 175,
          }}
        >
          <div style={{ fontWeight: 600, display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 6, borderBottom: '1px solid rgba(20,19,17,0.12)', paddingBottom: 4 }}>
            <span>{activePoint.row.dayLabel}</span>
            {isDiv && <span className="mono" style={{ color: '#B53122', fontSize: 10 }}>Diverged</span>}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, color: '#B53122' }}>
            <span>Oura</span>
            <span className="mono">{formatNum(oVal, meta.decimals)} {meta.unit}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, color: '#1A428A', marginTop: 2 }}>
            <span>HC</span>
            <span className="mono">{formatNum(gVal, meta.decimals)} {meta.unit}</span>
          </div>
          {diff !== null && (
            <div style={{ marginTop: 5, paddingTop: 4, borderTop: '1px solid rgba(20,19,17,0.15)', display: 'flex', justifyContent: 'space-between', gap: 12, fontWeight: 600 }}>
              <span>Delta</span>
              <span className="mono">{diff >= 0 ? '+' : ''}{formatNum(diff, meta.decimals)} {meta.unit}</span>
            </div>
          )}
          {activePoint.row.eventNote && (
            <div style={{ marginTop: 4, fontSize: 11, color: '#54504A' }}>{activePoint.row.eventNote}</div>
          )}
        </div>
      )}
    </div>
  );
}
