import { useEffect, useMemo, useRef, useState } from 'react';
import { ArbitrationMatrix } from './components/ArbitrationMatrix';
import { ChronometerDial } from './components/ChronometerDial';
import { ComparisonChart } from './components/ComparisonChart';
import { ConnectModal } from './components/ConnectModal';
import { InfoTip } from './components/InfoTip';
import {
  average,
  buildMergedCsv,
  computeOverallSummary,
  formatNum,
  getDivergedMetricKeys,
  mergeChronometerDays,
  mergeDayRecords,
} from './lib/analytics';
import {
  exchangeGoogleHealthCode,
  GoogleUnauthorizedError,
  refreshGoogleHealthToken,
  syncGoogleHealthApiV4,
} from './lib/googleHealthConnector';
import {
  exchangeOuraCode,
  OuraUnauthorizedError,
  refreshOuraToken,
  syncOuraApiV2,
} from './lib/ouraConnector';
import { buildSampleData, METRIC_KEYS, METRICS } from './lib/sampleData';
import {
  loadGoogleAuthConfig,
  loadGoogleToken,
  loadOuraAuthConfig,
  loadOuraToken,
  loadStoredChronometerDays,
  loadStoredDays,
  saveGoogleAuthConfig,
  saveGoogleToken,
  saveOuraAuthConfig,
  saveOuraToken,
  saveStoredChronometerDays,
  saveStoredDays,
} from './lib/storage';
import type {
  ChronometerDay,
  GoogleHealthAuthConfig,
  GoogleHealthTokenSet,
  ImportReport,
  MergedDay,
  OuraAuthConfig,
  OuraTokenSet,
  SharedMetricKey,
} from './types/health';

function sparkSvg(vals: Array<number | undefined>, stroke: string) {
  const c = vals.filter((v): v is number => Number.isFinite(v));
  if (c.length < 2) return null;
  const min = Math.min(...c);
  const max = Math.max(...c);
  const span = max - min || 1;
  const W = 180;
  const H = 26;
  const pts = c
    .map((v, i) => `${((i / (c.length - 1)) * W).toFixed(1)},${(H - 3 - ((v - min) / span) * (H - 6)).toFixed(1)}`)
    .join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 26, display: 'block' }} aria-hidden="true">
      <polyline fill="none" stroke={stroke} strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" points={pts} />
    </svg>
  );
}

function VennMark({ dark = false }: { dark?: boolean }) {
  return (
    <svg width="28" height="18" viewBox="0 0 30 20" fill="none" aria-hidden="true">
      <circle cx="10.5" cy="10" r="7.5" stroke={dark ? '#FFB0A2' : '#B53122'} strokeWidth="2" />
      <circle cx="19.5" cy="10" r="7.5" stroke={dark ? '#A6C8FF' : '#1A428A'} strokeWidth="2" />
      <path d="M15 4.2a7.5 7.5 0 0 1 0 11.6 7.5 7.5 0 0 1 0-11.6Z" fill={dark ? '#EAE4D8' : '#141311'} />
    </svg>
  );
}

export function App() {
  const [allData, setAllData] = useState<MergedDay[]>(() => loadStoredDays() ?? buildSampleData());
  const [chronometerDays, setChronometerDays] = useState<ChronometerDay[]>(
    () => loadStoredChronometerDays() ?? [],
  );
  const [isSample, setIsSample] = useState<boolean>(() => loadStoredDays() === null);
  const [range, setRange] = useState<7 | 14 | 30>(30);
  const [metric, setMetric] = useState<SharedMetricKey>('sleepHours');
  const [tableFilter, setTableFilter] = useState<'all' | 'diverged' | 'converged'>('all');
  const [connectOpen, setConnectOpen] = useState(false);

  const [ouraConfig, setOuraConfig] = useState<OuraAuthConfig>(() => loadOuraAuthConfig());
  const [ouraToken, setOuraToken] = useState<OuraTokenSet | null>(() => loadOuraToken());
  const [syncingOura, setSyncingOura] = useState(false);
  const [ouraSyncStatus, setOuraSyncStatus] = useState('');

  const [googleConfig, setGoogleConfig] = useState<GoogleHealthAuthConfig>(() =>
    loadGoogleAuthConfig(),
  );
  const [googleToken, setGoogleToken] = useState<GoogleHealthTokenSet | null>(() =>
    loadGoogleToken(),
  );
  const [syncingGoogle, setSyncingGoogle] = useState(false);
  const [googleSyncStatus, setGoogleSyncStatus] = useState('');

  const oauthHandledRef = useRef(false);
  const isSampleRef = useRef(isSample);
  useEffect(() => {
    isSampleRef.current = isSample;
  }, [isSample]);

  useEffect(() => {
    saveStoredDays(allData, isSample);
    saveStoredChronometerDays(chronometerDays, isSample);
  }, [allData, chronometerDays, isSample]);

  const applyIncomingDays = (
    source: 'oura' | 'google',
    incoming: Array<{ date: string; data: Record<string, number | undefined> }>,
    incomingChrono?: ChronometerDay[],
  ) => {
    const hasDaily = incoming.length > 0;
    const hasChrono = Boolean(incomingChrono && incomingChrono.length > 0);
    if (!hasDaily && !hasChrono) return;
    const replacingSample = isSampleRef.current;
    isSampleRef.current = false;
    if (hasDaily) {
      setAllData((prev) => mergeDayRecords(replacingSample ? [] : prev, source, incoming));
    }
    if (hasChrono && incomingChrono) {
      setChronometerDays((prev) =>
        mergeChronometerDays(replacingSample ? [] : prev, source, incomingChrono),
      );
    }
    setIsSample(false);
  };

  const runOuraSync = async (tokenOverride?: OuraTokenSet) => {
    const startToken = tokenOverride ?? ouraToken;
    if (!startToken) return;
    setSyncingOura(true);
    setOuraSyncStatus('Syncing sleep, readiness, activity, SpO₂, stress, cardio age, tags & 24h dial…');
    try {
      let activeToken = startToken;
      let refreshed = false;

      if (
        activeToken.expiresAt &&
        Date.now() >= activeToken.expiresAt - 60_000 &&
        activeToken.refreshToken
      ) {
        setOuraSyncStatus('Refreshing Oura token…');
        activeToken = await refreshOuraToken(ouraConfig, activeToken.refreshToken);
        setOuraToken(activeToken);
        saveOuraToken(activeToken);
        refreshed = true;
      }

      let result;
      try {
        result = await syncOuraApiV2(activeToken.accessToken, 30);
      } catch (err) {
        if (err instanceof OuraUnauthorizedError && !refreshed && activeToken.refreshToken) {
          setOuraSyncStatus('Oura token expired — refreshing and retrying…');
          activeToken = await refreshOuraToken(ouraConfig, activeToken.refreshToken);
          setOuraToken(activeToken);
          saveOuraToken(activeToken);
          result = await syncOuraApiV2(activeToken.accessToken, 30);
        } else {
          throw err;
        }
      }

      const { days, chronometerDays: chronoDays, warnings } = result;
      if (days.length || chronoDays.length) {
        applyIncomingDays(
          'oura',
          days.map((d) => ({ date: d.date, data: d.data as Record<string, number | undefined> })),
          chronoDays,
        );
      }
      setOuraSyncStatus(
        warnings.length
          ? `Synced ${days.length} day(s) with warnings: ${warnings[0]}`
          : days.length
            ? `Synced ${days.length} day(s) live from Oura API v2.`
            : 'Connected, but Oura returned 0 days for the last 30 days.',
      );
    } catch (err) {
      setOuraSyncStatus(err instanceof Error ? err.message : 'Oura sync failed.');
    } finally {
      setSyncingOura(false);
    }
  };

  const runGoogleSync = async (tokenOverride?: GoogleHealthTokenSet) => {
    const startToken = tokenOverride ?? googleToken;
    if (!startToken) return;
    setSyncingGoogle(true);
    setGoogleSyncStatus(
      'Syncing steps, calories, AZM, floors, sleep, RHR, HRV, SpO₂, body comp, hydration & 24h dial…',
    );
    try {
      let activeToken = startToken;
      let refreshed = false;

      if (
        activeToken.expiresAt &&
        Date.now() >= activeToken.expiresAt - 60_000 &&
        activeToken.refreshToken
      ) {
        setGoogleSyncStatus('Refreshing Google Health token…');
        activeToken = await refreshGoogleHealthToken(googleConfig, activeToken.refreshToken);
        setGoogleToken(activeToken);
        saveGoogleToken(activeToken);
        refreshed = true;
      }

      let result;
      try {
        result = await syncGoogleHealthApiV4(activeToken.accessToken, {
          daysBack: 30,
          dataSourceFamily: googleConfig.dataSourceFamily,
        });
      } catch (err) {
        if (err instanceof GoogleUnauthorizedError && !refreshed && activeToken.refreshToken) {
          setGoogleSyncStatus('Google token expired — refreshing and retrying…');
          activeToken = await refreshGoogleHealthToken(googleConfig, activeToken.refreshToken);
          setGoogleToken(activeToken);
          saveGoogleToken(activeToken);
          result = await syncGoogleHealthApiV4(activeToken.accessToken, {
            daysBack: 30,
            dataSourceFamily: googleConfig.dataSourceFamily,
          });
        } else {
          throw err;
        }
      }

      const { days, chronometerDays: chronoDays, warnings } = result;
      if (days.length || chronoDays.length) {
        applyIncomingDays(
          'google',
          days.map((d) => ({ date: d.date, data: d.data as Record<string, number | undefined> })),
          chronoDays,
        );
      }
      setGoogleSyncStatus(
        warnings.length
          ? `Synced ${days.length} day(s) with warnings: ${warnings[0]}`
          : days.length
            ? `Synced ${days.length} day(s) live from Google Health API v4.`
            : 'Connected, but Google Health returned 0 days for the last 30 days.',
      );
    } catch (err) {
      setGoogleSyncStatus(err instanceof Error ? err.message : 'Google Health sync failed.');
    } finally {
      setSyncingGoogle(false);
    }
  };

  useEffect(() => {
    if (oauthHandledRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const oauthError = params.get('error');
    const oauthErrorDesc = params.get('error_description');
    const state = params.get('state') ?? '';
    const path = window.location.pathname;
    if (!code && !oauthError) return;

    const isGoogle = path === '/callback/google' || state === 'marmalade-google';
    const isOura =
      !isGoogle &&
      (path === '/callback/oura' ||
        path === '/callback' ||
        state.toLowerCase().includes('oura'));
    if (!isGoogle && !isOura) return;

    oauthHandledRef.current = true;
    window.history.replaceState({}, document.title, '/');
    setConnectOpen(true);

    if (oauthError) {
      const msg = `Authorization denied: ${oauthErrorDesc ?? oauthError}`;
      if (isGoogle) setGoogleSyncStatus(msg);
      else setOuraSyncStatus(msg);
      return;
    }

    if (isGoogle && code) {
      setGoogleSyncStatus('Exchanging Google Health authorization code…');
      exchangeGoogleHealthCode(googleConfig, code)
        .then((tok) => {
          setGoogleToken(tok);
          saveGoogleToken(tok);
          void runGoogleSync(tok);
        })
        .catch((err) => {
          setGoogleSyncStatus(
            err instanceof Error ? err.message : 'Google Health OAuth2 token exchange failed.',
          );
        });
    } else if (isOura && code) {
      setOuraSyncStatus('Exchanging Oura authorization code…');
      exchangeOuraCode(ouraConfig, code)
        .then((tok) => {
          setOuraToken(tok);
          saveOuraToken(tok);
          void runOuraSync(tok);
        })
        .catch((err) => {
          setOuraSyncStatus(err instanceof Error ? err.message : 'Oura OAuth2 token exchange failed.');
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rows = useMemo(() => allData.slice(-range), [allData, range]);
  const summary = useMemo(() => computeOverallSummary(rows), [rows]);
  const currentStats = summary.statsMap[metric];
  const currentMeta = METRICS[metric];

  const handleOuraDaysImported = (
    incoming: Array<{ date: string; data: Record<string, number | undefined> }>,
    _report: ImportReport,
  ) => {
    applyIncomingDays('oura', incoming);
  };

  const handleGoogleDaysImported = (
    incoming: Array<{ date: string; data: Record<string, number | undefined> }>,
    _report: ImportReport,
  ) => {
    applyIncomingDays('google', incoming);
  };

  const handleSyncOuraLive = () => runOuraSync();
  const handleSyncGoogleLive = () => runGoogleSync();
  const handleSyncAll = () => {
    if (!ouraToken && !googleToken) {
      setConnectOpen(true);
      return;
    }
    if (ouraToken) void runOuraSync();
    if (googleToken) void runGoogleSync();
  };

  const handleExportCsv = () => {
    const csv = buildMergedCsv(rows);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `marmalade-oura-hc-${range}d.csv`;
    a.click();
  };

  const tableRows = useMemo(() => {
    return rows
      .slice()
      .reverse()
      .filter((r) => {
        const div = getDivergedMetricKeys(r).length > 0;
        if (tableFilter === 'diverged') return div;
        if (tableFilter === 'converged') return !div;
        return true;
      });
  }, [rows, tableFilter]);

  const ouraUnique = [
    { label: 'Readiness Score', val: formatNum(average(rows.map((r) => r.oura.readiness)), 0), unit: '/ 100', note: 'Composite recovery index', vals: rows.map((r) => r.oura.readiness) },
    { label: 'Skin Temp Δ', val: `${(average(rows.map((r) => r.oura.tempDelta)) || 0) >= 0 ? '+' : ''}${formatNum(average(rows.map((r) => r.oura.tempDelta)), 2)}`, unit: '°C', note: 'Overnight finger deviation', vals: rows.map((r) => r.oura.tempDelta) },
    { label: 'Daytime Stress', val: formatNum(average(rows.map((r) => r.oura.stressMins)), 0), unit: 'min/d', note: `Restored: ${formatNum(average(rows.map((r) => r.oura.restoredMins)), 0)} min/d`, vals: rows.map((r) => r.oura.stressMins) },
    { label: 'Sleep Latency', val: formatNum(average(rows.map((r) => r.oura.sleepLatencyMins)), 0), unit: 'min', note: 'Time to sleep onset', vals: rows.map((r) => r.oura.sleepLatencyMins) },
    { label: 'Cardiovascular Age', val: formatNum(average(rows.map((r) => r.oura.cardioAgeDelta)), 1), unit: 'yrs Δ', note: 'Pulse wave velocity trend', vals: rows.map((r) => r.oura.cardioAgeDelta) },
    { label: 'Tags & Symptom Radar', val: String(rows.reduce((s, r) => s + (r.oura.tagsCount ?? 0), 0)), unit: 'events', note: 'Annotated recovery shifts', vals: [] },
  ];

  const hcUnique = [
    { label: 'Cardio Load', val: formatNum(average(rows.map((r) => r.google.cardioLoad)), 0), unit: 'avg/d', note: 'Continuous HR zone strain', vals: rows.map((r) => r.google.cardioLoad) },
    { label: 'Active Zone Minutes', val: formatNum(average(rows.map((r) => (r.google.azmModerate ?? 0) + (r.google.azmVigorous ?? 0) * 2)), 0), unit: 'AZM/d', note: `Vigorous: ${formatNum(average(rows.map((r) => r.google.azmVigorous)), 0)} min/d`, vals: rows.map((r) => (r.google.azmModerate ?? 0) + (r.google.azmVigorous ?? 0) * 2) },
    { label: 'Body Composition', val: formatNum(rows[rows.length - 1]?.google.weightKg, 1), unit: 'kg', note: `Body fat: ${formatNum(average(rows.map((r) => r.google.bodyFatPct)), 1)}%`, vals: rows.map((r) => r.google.weightKg) },
    { label: 'Blood Pressure', val: `${formatNum(average(rows.map((r) => r.google.systolicBp)), 0)}/${formatNum(average(rows.map((r) => r.google.diastolicBp)), 0)}`, unit: 'mmHg', note: 'Connected cuff records', vals: rows.map((r) => r.google.systolicBp) },
    { label: 'Floors Climbed', val: formatNum(average(rows.map((r) => r.google.floorsClimbed)), 1), unit: '/d', note: 'Barometer elevation gain', vals: rows.map((r) => r.google.floorsClimbed) },
    { label: 'Hydration & Nutrition', val: formatNum(average(rows.map((r) => r.google.hydrationL)), 1), unit: 'L/d', note: 'Third-party app sync', vals: rows.map((r) => r.google.hydrationL) },
  ];

  const signBias = currentStats.meanDelta >= 0 ? '+' : '';
  const bestStats = summary.statsMap[summary.strongestKey];
  const worstStats = summary.statsMap[summary.weakestKey];

  return (
    <div id="top">
      {/* HEADER */}
      <header className="site-header">
        <div className="shell header-inner">
          <a href="#top" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', color: 'var(--ink)' }}>
            <VennMark />
            <span className="display" style={{ fontSize: 22, fontWeight: 500, letterSpacing: '-0.02em' }}>Marmalade</span>
          </a>

          <nav className="header-nav" aria-label="Primary">
            <a href="#arbitration">Arbitration</a>
            <a href="#chronometer">Chronometer</a>
            <a href="#divergence">Convergence</a>
            <a href="#unique">Unique signals</a>
            <a href="#ledger">Ledger</a>
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className={`status-badge ${ouraToken || googleToken || !isSample ? 'ok' : ''}`}>
              {ouraToken && googleToken
                ? `Oura + Google · ${allData.length}d`
                : ouraToken
                  ? `Oura live · ${allData.length}d`
                  : googleToken
                    ? `Google live · ${allData.length}d`
                    : isSample
                      ? `Sample · ${range}d`
                      : `Imported · ${allData.length}d`}
            </span>
            {(ouraToken || googleToken) && (
              <button
                type="button"
                className="link-underline"
                style={{ fontSize: 13 }}
                disabled={syncingOura || syncingGoogle}
                onClick={handleSyncAll}
              >
                {syncingOura || syncingGoogle ? 'Syncing…' : 'Sync now'}
              </button>
            )}
            <button type="button" className="link-underline" style={{ fontSize: 13 }} onClick={() => setConnectOpen(true)}>
              Connect data
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* 1. HERO — EDITORIAL LEAD (Meridian Lithograph ambient dawn↔dusk loop) */}
        <section className="hero-circadian">
          <div className="hero-circadian-media" aria-hidden="true">
            <img
              className="hero-circadian-img morning"
              src="/hero/meridian-morning.webp"
              alt=""
              loading="eager"
              decoding="async"
            />
            <img
              className="hero-circadian-img evening"
              src="/hero/meridian-evening.webp"
              alt=""
              loading="eager"
              decoding="async"
            />
          </div>
          <div className="hero-circadian-sweep" aria-hidden="true" />
          <div className="hero-circadian-scrim" aria-hidden="true" />
          <div className="shell">
            <div>
              <h1
                className="display"
                style={{
                  margin: 0,
                  fontSize: 'clamp(46px, 6.2vw, 80px)',
                  fontWeight: 400,
                  lineHeight: 0.98,
                  letterSpacing: '-0.03em',
                  maxWidth: '15ch',
                }}
              >
                Your ring and watch keep <em style={{ fontStyle: 'italic', letterSpacing: '-0.02em' }}>different books.</em>
              </h1>
              <p className="hero-circadian-sub">
                Reconcile Oura Ring and Google Health&nbsp;Connect records into one auditable archive — surfacing where they converge, where they diverge, and what each measures alone.
              </p>
              <div style={{ marginTop: 34, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={syncingOura || syncingGoogle}
                  onClick={handleSyncAll}
                >
                  {syncingOura || syncingGoogle ? 'Syncing…' : 'Sync now'}
                </button>
                <button type="button" className="btn btn-subtle" onClick={() => setConnectOpen(true)}>
                  Connect data
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 2. ARBITRATION POLICY BARBELL */}
        <ArbitrationMatrix allDays={rows} onSelectMetric={(k) => setMetric(k)} />

        {/* 3. DARK 24-HOUR CHRONOMETER */}
        <ChronometerDial days={chronometerDays} isLive={!isSample && chronometerDays.length > 0} />

        {/* 4. CONVERGENCE & DIVERGENCE TREND + AGREEMENT MATRIX */}
        <section id="divergence" style={{ padding: '76px 0', background: 'var(--paper)' }}>
          <div className="shell">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20 }}>
              <div style={{ maxWidth: 660 }}>
                <div className="eyebrow" style={{ marginBottom: 12 }}>Convergence &amp; Divergence</div>
                <h2 className="display" style={{ margin: 0, fontSize: 'clamp(34px, 4.2vw, 48px)', fontWeight: 400, lineHeight: 1.04, letterSpacing: '-0.025em' }}>
                  {summary.convergencePct}% aligned across six metrics
                </h2>
                <p style={{ margin: '12px 0 0', fontSize: 15, lineHeight: 1.6, color: 'var(--ink-secondary)' }}>
                  Strongest convergence is <strong>{METRICS[summary.strongestKey].label}</strong> (r = {bestStats.r.toFixed(2)}). Biggest split is <strong>{METRICS[summary.weakestKey].label}</strong> ({worstStats.diverged}/{worstStats.total} days exceeding ±{METRICS[summary.weakestKey].threshold} {METRICS[summary.weakestKey].unit}).
                </p>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                <div className="seg-group" role="group" aria-label="Date range">
                  {([7, 14, 30] as const).map((d) => (
                    <button key={d} type="button" className={`seg-btn ${range === d ? 'active' : ''}`} onClick={() => setRange(d)}>
                      {d}D
                    </button>
                  ))}
                </div>
                <select
                  aria-label="Choose metric to plot"
                  value={metric}
                  onChange={(e) => setMetric(e.target.value as SharedMetricKey)}
                  className="modal-input"
                  style={{ width: 'auto', cursor: 'pointer' }}
                >
                  {METRIC_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {METRICS[k].label} ({METRICS[k].unit})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="specimen-card" style={{ marginTop: 28 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginBottom: 14 }}>
                <div>
                  <span style={{ fontWeight: 600, fontSize: 14 }}>{currentMeta.label}</span>
                  <span className="mono" style={{ marginLeft: 10, fontSize: 11, color: 'var(--ink-muted)' }}>
                    Threshold ±{currentMeta.threshold} {currentMeta.unit}
                  </span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 18px', fontSize: 11.5 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--oura)' }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--oura)' }} />Oura</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--hc)' }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--hc)' }} />Health Connect</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--ink-muted)' }}>
                    <span style={{ width: 10, height: 10, background: 'rgba(181, 49, 34, 0.14)', border: '1px solid rgba(181, 49, 34, 0.35)' }} />
                    Diverged day (&gt; &plusmn;{currentMeta.threshold} {currentMeta.unit})
                  </span>
                </div>
              </div>

              <ComparisonChart rows={rows} metricKey={metric} />

              <div className="mono tnum" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid rgba(20,19,17,0.18)', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '6px 20px', fontSize: 11.5, color: 'var(--ink-secondary)' }}>
                <span>Oura avg: <strong style={{ color: 'var(--oura)' }}>{formatNum(currentStats.meanO, currentMeta.decimals)} {currentMeta.unit}</strong></span>
                <span>HC avg: <strong style={{ color: 'var(--hc)' }}>{formatNum(currentStats.meanG, currentMeta.decimals)} {currentMeta.unit}</strong></span>
                <span>Mean bias (O&minus;G): <strong>{signBias}{formatNum(currentStats.meanDelta, currentMeta.decimals)} {currentMeta.unit}</strong></span>
                <span>Pearson r = <strong>{currentStats.r.toFixed(2)}</strong> &middot; {currentStats.diverged}/{currentStats.total}d diverged</span>
              </div>
            </div>

            <div className="metrics-grid" style={{ marginTop: 22 }}>
              {METRIC_KEYS.map((k) => {
                const m = METRICS[k];
                const st = summary.statsMap[k];
                const sign = st.meanDelta >= 0 ? '+' : '';
                const isSel = k === metric;
                const tipText =
                  k === 'hrv'
                    ? 'RMSSD (Root Mean Square of Successive Differences) measures beat-to-beat variation in overnight heart rate in milliseconds (ms). Higher values generally indicate stronger recovery.'
                    : k === 'spo2'
                      ? 'Blood oxygen saturation (%) — the estimated percentage of oxygen carried by red blood cells, sampled overnight.'
                      : null;
                return (
                  <div
                    key={k}
                    className={`metric-card ${isSel ? 'selected' : ''}`}
                    onClick={() => setMetric(k)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: 8 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                        <button
                          type="button"
                          aria-pressed={isSel}
                          className="metric-card-title"
                          onClick={(e) => {
                            e.stopPropagation();
                            setMetric(k);
                          }}
                        >
                          {m.label}
                        </button>
                        {tipText && <InfoTip label={m.label} content={tipText} />}
                      </span>
                    </div>
                    <div className="mono tnum" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, width: '100%', fontSize: 12 }}>
                      <div><div style={{ fontSize: 10, color: 'var(--ink-muted)' }}>r</div><strong>{st.r.toFixed(2)}</strong></div>
                      <div><div style={{ fontSize: 10, color: 'var(--ink-muted)' }}>Bias O&minus;G</div><strong>{sign}{formatNum(st.meanDelta, m.decimals)}</strong></div>
                      <div><div style={{ fontSize: 10, color: 'var(--ink-muted)' }}>Diverged</div><strong>{st.diverged}/{st.total}d</strong></div>
                    </div>
                    <div style={{ fontSize: 12, lineHeight: 1.45, color: 'var(--ink-muted)' }}>{m.note}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 5. UNIQUE SIGNALS — OURA vs HEALTH CONNECT */}
        <section id="unique" style={{ padding: '76px 0', background: 'var(--paper-tint)', borderTop: '1px solid rgba(20,19,17,0.18)' }}>
          <div className="shell">
            <div style={{ maxWidth: 640, marginBottom: 32 }}>
              <div className="eyebrow" style={{ marginBottom: 12 }}>Coverage asymmetry</div>
              <h2 className="display" style={{ margin: 0, fontSize: 'clamp(34px, 4.2vw, 48px)', fontWeight: 400, lineHeight: 1.04, letterSpacing: '-0.025em' }}>
                What each platform sees alone
              </h2>
              <p style={{ margin: '12px 0 0', fontSize: 15, lineHeight: 1.6, color: 'var(--ink-secondary)' }}>
                Signals exclusive to Oura Ring&apos;s overnight finger PPG vs. Google Health&nbsp;Connect&apos;s Android hub (excluding <code>com.ouraring.oura</code>).
              </p>
            </div>

            <div className="two-col-grid">
              {/* Unique to Oura */}
              <div style={{ background: 'var(--paper-lift)', border: '1px solid var(--ink)', borderTop: '3px solid var(--oura)', padding: '22px 24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', paddingBottom: 12, borderBottom: '1px solid var(--ink)' }}>
                  <h3 className="display" style={{ margin: 0, fontSize: 24, fontWeight: 400, color: 'var(--oura)' }}>Unique to Oura</h3>
                  <span className="mono" style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>6 SIGNALS &middot; API v2</span>
                </div>
                <div className="tnum">
                  {ouraUnique.map((item) => (
                    <div key={item.label} style={{ display: 'grid', gridTemplateColumns: '1fr 90px 100px', gap: 12, alignItems: 'center', padding: '13px 0', borderBottom: '1px solid rgba(20,19,17,0.1)' }}>
                      <div>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 500, color: 'var(--ink)' }}>
                          <span>{item.label}</span>
                          {item.label === 'Cardiovascular Age' && (
                            <InfoTip
                              label="Cardiovascular Age"
                              content="Oura's estimate of arterial stiffness relative to your chronological age, derived from overnight pulse wave velocity."
                            />
                          )}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{item.note}</div>
                      </div>
                      <div>{sparkSvg(item.vals, '#B53122')}</div>
                      <div className="mono" style={{ textAlign: 'right' }}>
                        <strong style={{ fontSize: 14, color: 'var(--ink)' }}>{item.val}</strong>
                        <span style={{ fontSize: 10.5, color: 'var(--ink-muted)', marginLeft: 3 }}>{item.unit}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Unique to Health Connect */}
              <div style={{ background: 'var(--paper-lift)', border: '1px solid var(--ink)', borderTop: '3px solid var(--hc)', padding: '22px 24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', paddingBottom: 12, borderBottom: '1px solid var(--ink)' }}>
                  <h3 className="display" style={{ margin: 0, fontSize: 24, fontWeight: 400, color: 'var(--hc)' }}>Unique to Health Connect</h3>
                  <span className="mono" style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>6 SIGNALS &middot; NON-OURA</span>
                </div>
                <div className="tnum">
                  {hcUnique.map((item) => (
                    <div key={item.label} style={{ display: 'grid', gridTemplateColumns: '1fr 90px 100px', gap: 12, alignItems: 'center', padding: '13px 0', borderBottom: '1px solid rgba(20,19,17,0.1)' }}>
                      <div>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 500, color: 'var(--ink)' }}>
                          <span>{item.label}</span>
                          {item.label === 'Active Zone Minutes' && (
                            <InfoTip
                              label="Active Zone Minutes"
                              content="Google / Fitbit heart-rate zone minutes: 1 AZM per minute in Fat Burn zone, 2 AZM per minute in Cardio or Peak zones."
                            />
                          )}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{item.note}</div>
                      </div>
                      <div>{sparkSvg(item.vals, '#1A428A')}</div>
                      <div className="mono" style={{ textAlign: 'right' }}>
                        <strong style={{ fontSize: 14, color: 'var(--ink)' }}>{item.val}</strong>
                        <span style={{ fontSize: 10.5, color: 'var(--ink-muted)', marginLeft: 3 }}>{item.unit}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. DAY-BY-DAY LEDGER */}
        <section id="ledger" style={{ padding: '76px 0', background: 'var(--paper)', borderTop: '1px solid rgba(20,19,17,0.18)' }}>
          <div className="shell">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, marginBottom: 22 }}>
              <div>
                <div className="eyebrow" style={{ marginBottom: 10 }}>Daily archive</div>
                <h2 className="display" style={{ margin: 0, fontSize: 'clamp(32px, 4vw, 44px)', fontWeight: 400, lineHeight: 1.04, letterSpacing: '-0.025em' }}>
                  Day-by-day ledger
                </h2>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                <div className="seg-group" role="group" aria-label="Filter ledger days">
                  {(['all', 'diverged', 'converged'] as const).map((f) => (
                    <button key={f} type="button" className={`seg-btn ${tableFilter === f ? 'active' : ''}`} onClick={() => setTableFilter(f)}>
                      {f[0].toUpperCase() + f.slice(1)}
                    </button>
                  ))}
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleExportCsv}>
                  Export CSV
                </button>
              </div>
            </div>

            <div tabIndex={0} role="region" aria-label="Daily comparison ledger" className="ledger-wrap">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Sleep (O / HC)</th>
                    <th scope="col">HRV ms (O / HC)</th>
                    <th scope="col">RHR bpm (O / HC)</th>
                    <th scope="col">Steps (O / HC)</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {tableRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--ink-muted)' }}>No days match this filter.</td>
                    </tr>
                  ) : (
                    tableRows.map((r) => {
                      const cnt = getDivergedMetricKeys(r).length;
                      const pair = (k: SharedMetricKey) => {
                        const m = METRICS[k];
                        const o = r.oura[k];
                        const g = r.google[k];
                        const diff = Number.isFinite(o) && Number.isFinite(g) ? (o as number) - (g as number) : null;
                        const isD = diff !== null && Math.abs(diff) > m.threshold;
                        return (
                          <span className="mono" style={{ fontSize: 12 }}>
                            <span style={{ color: 'var(--oura)' }}>{formatNum(o, m.decimals)}</span>
                            <span style={{ color: 'var(--ink-muted)' }}> / </span>
                            <span style={{ color: 'var(--hc)' }}>{formatNum(g, m.decimals)}</span>
                            {diff !== null && (
                              <span style={{ marginLeft: 8, fontSize: 10.5, color: isD ? 'var(--oura)' : 'var(--ink-muted)', fontWeight: isD ? 600 : 400 }}>
                                ({diff >= 0 ? '+' : ''}{formatNum(diff, m.decimals)})
                              </span>
                            )}
                          </span>
                        );
                      };
                      return (
                        <tr key={r.date}>
                          <th scope="row">
                            <span className="mono" style={{ fontSize: 12 }}>{r.date}</span>
                            {r.eventNote && <div style={{ fontSize: 11, fontWeight: 400, color: 'var(--ink-muted)' }}>{r.eventNote}</div>}
                          </th>
                          <td data-label="Sleep (O / HC)">{pair('sleepHours')}</td>
                          <td data-label="HRV ms (O / HC)">{pair('hrv')}</td>
                          <td data-label="RHR bpm (O / HC)">{pair('rhr')}</td>
                          <td data-label="Steps (O / HC)">{pair('steps')}</td>
                          <td data-label="Status">
                            <span className={`status-badge ${cnt > 0 ? 'oura' : 'ok'}`}>
                              {cnt > 0 ? `${cnt} diverged` : 'Converged'}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 7. CLOSING BOOKEND */}
        <section style={{ padding: '72px 0', background: 'rgba(234,228,216,0.65)', borderTop: '1px solid rgba(20,19,17,0.15)' }}>
          <div className="shell" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 28 }}>
            <div>
              <h2 className="display" style={{ margin: 0, fontSize: 'clamp(40px, 5vw, 60px)', fontWeight: 400, lineHeight: 0.98, letterSpacing: '-0.028em' }}>
                Keep <em style={{ fontStyle: 'italic' }}>one set of books.</em>
              </h2>
              <p style={{ margin: '14px 0 0', fontSize: 15.5, color: 'var(--ink-secondary)', maxWidth: '44ch' }}>
                Import your Oura Ring and Google Health&nbsp;Connect exports now, or connect Oura API v2 and Google Health API v4 live.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-primary" onClick={() => setConnectOpen(true)}>
                Connect data sources
              </button>
              <button type="button" className="btn btn-subtle" onClick={handleExportCsv}>
                Export merged CSV
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer style={{ background: 'var(--night)', color: 'var(--paper)' }}>
        <div className="shell" style={{ padding: '48px 2rem', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 32 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <VennMark dark />
              <span className="display" style={{ fontSize: 20, fontWeight: 500, color: '#FFFFFF' }}>Marmalade</span>
            </div>
            <p style={{ margin: '12px 0 0', fontSize: 13, color: '#B5AEA0', maxWidth: '38ch' }}>
              Local-first biometric reconciliation for Oura Ring and Google Health Connect. Not medical advice.
            </p>
            <div style={{ marginTop: 14, fontSize: 12, color: '#8E887D' }}>&copy; 2026 Marmalade</div>
          </div>

          <div style={{ display: 'flex', gap: 56, fontSize: 13 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#B5AEA0', marginBottom: 12 }}>Ledger</div>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <li><a href="#arbitration" style={{ color: 'var(--paper-tint)', textDecoration: 'none' }}>Arbitration</a></li>
                <li><a href="#chronometer" style={{ color: 'var(--paper-tint)', textDecoration: 'none' }}>Chronometer</a></li>
                <li><a href="#divergence" style={{ color: 'var(--paper-tint)', textDecoration: 'none' }}>Convergence</a></li>
              </ul>
            </div>
            <div>
              <div style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#B5AEA0', marginBottom: 12 }}>Reference</div>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <li><a href="#unique" style={{ color: 'var(--paper-tint)', textDecoration: 'none' }}>Unique signals</a></li>
                <li><a href="#ledger" style={{ color: 'var(--paper-tint)', textDecoration: 'none' }}>Daily archive</a></li>
              </ul>
            </div>
          </div>
        </div>
      </footer>

      <ConnectModal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        onOuraDaysImported={handleOuraDaysImported}
        onGoogleDaysImported={handleGoogleDaysImported}
        onResetSample={() => {
          setAllData(buildSampleData());
          setChronometerDays([]);
          setIsSample(true);
        }}
        ouraConfig={ouraConfig}
        onSaveOuraConfig={(cfg) => {
          setOuraConfig(cfg);
          saveOuraAuthConfig(cfg);
        }}
        ouraToken={ouraToken}
        onSyncOuraLive={handleSyncOuraLive}
        onDisconnectOura={() => {
          setOuraToken(null);
          saveOuraToken(null);
          setOuraSyncStatus('Disconnected from Oura.');
        }}
        syncingOura={syncingOura}
        ouraSyncStatus={ouraSyncStatus}
        googleConfig={googleConfig}
        onSaveGoogleConfig={(cfg) => {
          setGoogleConfig(cfg);
          saveGoogleAuthConfig(cfg);
        }}
        googleToken={googleToken}
        onSyncGoogleLive={handleSyncGoogleLive}
        onDisconnectGoogle={() => {
          setGoogleToken(null);
          saveGoogleToken(null);
          setGoogleSyncStatus('Disconnected from Google Health.');
        }}
        syncingGoogle={syncingGoogle}
        googleSyncStatus={googleSyncStatus}
      />
    </div>
  );
}
