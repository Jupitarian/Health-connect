import { useState } from 'react';
import { average, formatNum } from '../lib/analytics';
import { METRICS } from '../lib/sampleData';
import type { MergedDay, SharedMetricKey } from '../types/health';

export type ArbitrationRule = 'high' | 'oura' | 'ghealth' | 'avg';

const RULES: Array<{ id: ArbitrationRule; title: string; sub: string }> = [
  { id: 'high', title: 'Source priority', sub: 'Best sensor per metric' },
  { id: 'oura', title: 'Trust Oura', sub: 'Ring only' },
  { id: 'ghealth', title: 'Trust Health Connect', sub: 'Android only' },
  { id: 'avg', title: 'Weighted average', sub: 'Equal 50 / 50 blend' },
];

const ARBITRATION_ROWS: Array<{ key: SharedMetricKey; label: string; pref: 'oura' | 'hc' }> = [
  { key: 'steps', label: 'Daily steps', pref: 'hc' },
  { key: 'sleepHours', label: 'Sleep duration (h)', pref: 'oura' },
  { key: 'hrv', label: 'Overnight HRV (ms)', pref: 'oura' },
  { key: 'rhr', label: 'Resting HR (bpm)', pref: 'oura' },
  { key: 'activeCalories', label: 'Active burn (kcal)', pref: 'hc' },
];

interface ArbitrationMatrixProps {
  allDays: MergedDay[];
  onSelectMetric?: (k: SharedMetricKey) => void;
}

export function ArbitrationMatrix({ allDays, onSelectMetric }: ArbitrationMatrixProps) {
  const [rule, setRule] = useState<ArbitrationRule>('high');
  const latest = allDays[allDays.length - 1];

  return (
    <section id="arbitration" style={{ padding: '72px 0 84px', background: 'var(--paper)', borderTop: '1px solid rgba(20,19,17,0.2)' }}>
      <div className="shell">
        <div style={{ maxWidth: 640 }}>
          <div className="eyebrow" style={{ marginBottom: 12 }}>Arbitration</div>
          <h2 className="display" style={{ margin: 0, fontSize: 'clamp(36px, 4.4vw, 52px)', fontWeight: 400, lineHeight: 1.02, letterSpacing: '-0.025em' }}>
            Choose a policy
          </h2>
          <p style={{ margin: '14px 0 0', fontSize: 15.5, lineHeight: 1.6, color: 'var(--ink-secondary)' }}>
            Every wearable excels at different measurements. Switch rules below to shift each resolved value along your rolling baseline (0%).
          </p>
        </div>

        <div className="policy-tablist" role="tablist" aria-label="Arbitration policy">
          {RULES.map((r) => (
            <button
              key={r.id}
              type="button"
              role="tab"
              aria-selected={rule === r.id}
              className={`policy-tab ${rule === r.id ? 'active' : ''}`}
              onClick={() => setRule(r.id)}
            >
              <span className="tab-title">{r.title}</span>
              <span className="tab-sub">{r.sub}</span>
            </button>
          ))}
        </div>

        <div style={{ marginTop: 28, borderTop: '2px solid var(--ink)' }}>
          <div className="barbell-row" style={{ padding: '12px 0', borderBottom: '1px solid var(--ink)', fontSize: 11, fontWeight: 600, color: 'var(--ink-subtle)' }}>
            <div className="barbell-nums">
              <span>Metric</span>
              <span style={{ textAlign: 'right', color: 'var(--oura)' }}>Oura</span>
              <span style={{ textAlign: 'right', color: 'var(--hc)' }}>HC</span>
              <span style={{ textAlign: 'right', color: 'var(--ink)' }}>Resolved</span>
            </div>
            <div className="barbell-track-wrap">
              <div className="barbell-track-inner">
                <div className="mono" style={{ position: 'relative', height: 16, fontSize: 10, color: 'var(--ink-secondary)' }}>
                  <span style={{ position: 'absolute', left: 0 }}>&minus;10%</span>
                  <span style={{ position: 'absolute', left: '25%', transform: 'translateX(-50%)' }}>&minus;5%</span>
                  <span style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', color: 'var(--ink)', fontWeight: 600 }}>0% baseline</span>
                  <span style={{ position: 'absolute', left: '75%', transform: 'translateX(-50%)' }}>+5%</span>
                  <span style={{ position: 'absolute', right: 0 }}>+10%</span>
                </div>
              </div>
            </div>
          </div>

          <div className="accounting-double-bottom" style={{ position: 'relative' }}>
            {ARBITRATION_ROWS.map((item) => {
              const meta = METRICS[item.key];
              const ouraVal = latest?.oura[item.key] ?? average(allDays.map((d) => d.oura[item.key]));
              const hcVal = latest?.google[item.key] ?? average(allDays.map((d) => d.google[item.key]));
              const baseVal = average(
                allDays.flatMap((d) => [d.oura[item.key], d.google[item.key]]).filter((v): v is number => Number.isFinite(v)),
              ) || 1;

              let resolved = item.pref === 'oura' ? ouraVal : hcVal;
              if (rule === 'oura') resolved = ouraVal;
              else if (rule === 'ghealth') resolved = hcVal;
              else if (rule === 'avg') resolved = (ouraVal + hcVal) / 2;

              const toX = (val: number) => {
                const pct = ((val - baseVal) / baseVal) * 100;
                return ((Math.max(-10, Math.min(10, pct)) + 10) / 20) * 100;
              };

              const hasOura = Number.isFinite(ouraVal);
              const hasHc = Number.isFinite(hcVal);
              const hasRes = Number.isFinite(resolved);
              const xOura = hasOura ? toX(ouraVal) : 0;
              const xHc = hasHc ? toX(hcVal) : 0;
              const xRes = hasRes ? toX(resolved) : 0;
              const spanLeft = Math.min(xOura, xHc);
              const spanW = Math.abs(xHc - xOura);

              return (
                <div
                  key={item.key}
                  className="barbell-row tnum"
                  style={{ cursor: onSelectMetric ? 'pointer' : 'default' }}
                  onClick={() => onSelectMetric?.(item.key)}
                >
                  <div className="barbell-nums">
                    <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--ink)', whiteSpace: 'nowrap' }}>{item.label}</span>
                    <span className="mono" style={{ textAlign: 'right', fontSize: 12.5, color: 'var(--oura)' }}>{formatNum(ouraVal, meta.decimals)}</span>
                    <span className="mono" style={{ textAlign: 'right', fontSize: 12.5, color: 'var(--hc)' }}>{formatNum(hcVal, meta.decimals)}</span>
                    <span className="mono" style={{ textAlign: 'right', fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>{formatNum(resolved, meta.decimals)}</span>
                  </div>

                  <div className="barbell-track-wrap">
                    <div className="barbell-track-inner">
                      <div style={{ position: 'relative', height: 28, display: 'flex', alignItems: 'center' }}>
                        <div style={{ position: 'absolute', left: 0, right: 0, height: 1, background: 'rgba(20,19,17,0.12)' }} />
                        <div style={{ position: 'absolute', left: '25%', top: -12, bottom: -12, width: 1, background: 'rgba(20,19,17,0.1)' }} />
                        <div style={{ position: 'absolute', left: '50%', top: -12, bottom: -12, width: 1.5, background: 'rgba(20,19,17,0.65)', transform: 'translateX(-50%)' }} />
                        <div style={{ position: 'absolute', left: '75%', top: -12, bottom: -12, width: 1, background: 'rgba(20,19,17,0.1)' }} />

                        {hasOura && hasHc && (
                          <div style={{ position: 'absolute', left: `${spanLeft}%`, width: `${spanW}%`, height: 2, background: 'var(--ink)' }} />
                        )}
                        {hasOura && (
                          <div style={{ position: 'absolute', left: `${xOura}%`, width: 10, height: 10, borderRadius: '50%', background: 'var(--oura)', transform: 'translateX(-50%)', zIndex: 2 }} />
                        )}
                        {hasHc && (
                          <div style={{ position: 'absolute', left: `${xHc}%`, width: 10, height: 10, borderRadius: '50%', background: 'var(--hc)', transform: 'translateX(-50%)', zIndex: 2 }} />
                        )}
                        {hasRes && (
                          <div style={{ position: 'absolute', left: `${xRes}%`, width: 22, height: 22, borderRadius: '50%', border: '2px solid var(--ink)', background: 'transparent', transform: 'translateX(-50%)', zIndex: 3, transition: 'left 0.2s ease' }} />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ paddingTop: 14, display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, fontSize: 11.5, color: 'var(--ink-subtle)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--oura)' }} />Oura</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--hc)' }} />Health Connect</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 13, height: 13, borderRadius: '50%', border: '2px solid var(--ink)' }} />Resolved</span>
            </div>
            <span className="mono" style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
              Latest day ({latest?.date ?? '—'}) vs rolling {allDays.length}-day baseline
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
