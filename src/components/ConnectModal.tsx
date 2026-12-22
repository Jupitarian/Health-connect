import { useEffect, useRef, useState } from 'react';
import {
  buildGoogleHealthAuthorizeUrl,
  GOOGLE_DATA_SOURCE_FAMILIES,
  GOOGLE_HEALTH_SCOPES,
} from '../lib/googleHealthConnector';
import { parseHealthConnectFile } from '../lib/healthConnectParser';
import { buildOuraAuthorizeUrl, OURA_SCOPES, parseOuraExport } from '../lib/ouraConnector';
import type {
  GoogleDataSourceFamily,
  GoogleHealthAuthConfig,
  GoogleHealthTokenSet,
  ImportReport,
  OuraAuthConfig,
  OuraTokenSet,
} from '../types/health';

interface ConnectModalProps {
  open: boolean;
  onClose: () => void;
  onOuraDaysImported: (days: Array<{ date: string; data: Record<string, number | undefined> }>, report: ImportReport) => void;
  onGoogleDaysImported: (days: Array<{ date: string; data: Record<string, number | undefined> }>, report: ImportReport) => void;
  onResetSample: () => void;
  ouraConfig: OuraAuthConfig;
  onSaveOuraConfig: (cfg: OuraAuthConfig) => void;
  ouraToken: OuraTokenSet | null;
  onSyncOuraLive: () => Promise<void>;
  onDisconnectOura: () => void;
  syncingOura: boolean;
  ouraSyncStatus: string;
  googleConfig: GoogleHealthAuthConfig;
  onSaveGoogleConfig: (cfg: GoogleHealthAuthConfig) => void;
  googleToken: GoogleHealthTokenSet | null;
  onSyncGoogleLive: () => Promise<void>;
  onDisconnectGoogle: () => void;
  syncingGoogle: boolean;
  googleSyncStatus: string;
}

export function ConnectModal({
  open,
  onClose,
  onOuraDaysImported,
  onGoogleDaysImported,
  onResetSample,
  ouraConfig,
  onSaveOuraConfig,
  ouraToken,
  onSyncOuraLive,
  onDisconnectOura,
  syncingOura,
  ouraSyncStatus,
  googleConfig,
  onSaveGoogleConfig,
  googleToken,
  onSyncGoogleLive,
  onDisconnectGoogle,
  syncingGoogle,
  googleSyncStatus,
}: ConnectModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [ouraReport, setOuraReport] = useState<ImportReport | null>(null);
  const [googleReport, setGoogleReport] = useState<ImportReport | null>(null);
  const [parseError, setParseError] = useState('');
  const [ouraCfg, setOuraCfg] = useState<OuraAuthConfig>(ouraConfig);
  const [googleCfg, setGoogleCfg] = useState<GoogleHealthAuthConfig>(googleConfig);
  const [generatedOuraUrl, setGeneratedOuraUrl] = useState('');
  const [generatedGoogleUrl, setGeneratedGoogleUrl] = useState('');

  useEffect(() => {
    setOuraCfg(ouraConfig);
  }, [ouraConfig]);

  useEffect(() => {
    setGoogleCfg(googleConfig);
  }, [googleConfig]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const handleOuraFile = async (file: File | undefined) => {
    if (!file) return;
    setParseError('');
    try {
      const text = await file.text();
      const { days, report } = parseOuraExport(text, file.name);
      setOuraReport(report);
      if (days.length) {
        onOuraDaysImported(
          days.map((d) => ({ date: d.date, data: d.data as Record<string, number | undefined> })),
          report,
        );
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to parse Oura file.');
    }
  };

  const handleGoogleFile = async (file: File | undefined) => {
    if (!file) return;
    setParseError('');
    try {
      const { days, report } = await parseHealthConnectFile(file);
      setGoogleReport(report);
      if (days.length) {
        onGoogleDaysImported(
          days.map((d) => ({ date: d.date, data: d.data as Record<string, number | undefined> })),
          report,
        );
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to parse Health Connect file.');
    }
  };

  const handleDownloadTemplate = () => {
    const tpl = [
      {
        date: '2026-12-20',
        sleepHours: 7.5,
        hrv: 61.2,
        rhr: 52,
        steps: 8420,
        activeCalories: 460,
        spo2: 97.8,
        readiness: 86,
        tempDelta: 0.05,
        stressMins: 82,
        restoredMins: 118,
      },
      {
        date: '2026-12-21',
        sleepHours: 6.9,
        hrv: 54.0,
        rhr: 55,
        steps: 10200,
        activeCalories: 590,
        spo2: 97.4,
        cardioLoad: 122,
        azmModerate: 35,
        azmVigorous: 18,
        weightKg: 74.3,
        packageName: 'com.google.android.apps.fitness',
      },
    ];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(tpl, null, 2)], { type: 'application/json' }));
    a.download = 'marmalade-import-template.json';
    a.click();
  };

  const toggleOuraScope = (scope: string) => {
    setOuraCfg((prev) => {
      const has = prev.scopes.includes(scope);
      const nextScopes = has ? prev.scopes.filter((s) => s !== scope) : [...prev.scopes, scope];
      return { ...prev, scopes: nextScopes.length ? nextScopes : ['daily'] };
    });
  };

  const toggleGoogleScope = (scope: string) => {
    setGoogleCfg((prev) => {
      const has = prev.scopes.includes(scope);
      const nextScopes = has ? prev.scopes.filter((s) => s !== scope) : [...prev.scopes, scope];
      return {
        ...prev,
        scopes: nextScopes.length ? nextScopes : [GOOGLE_HEALTH_SCOPES[0].scope],
      };
    });
  };

  const handleBuildOuraUrl = () => {
    onSaveOuraConfig(ouraCfg);
    setGeneratedOuraUrl(buildOuraAuthorizeUrl(ouraCfg));
  };

  const handleLaunchOuraOAuth = () => {
    setParseError('');
    if (!ouraCfg.clientId.trim()) {
      setParseError('Enter your Oura Client ID before starting OAuth2 sign-in.');
      return;
    }
    onSaveOuraConfig(ouraCfg);
    window.location.href = buildOuraAuthorizeUrl(ouraCfg);
  };

  const handleBuildGoogleUrl = () => {
    onSaveGoogleConfig(googleCfg);
    setGeneratedGoogleUrl(buildGoogleHealthAuthorizeUrl(googleCfg));
  };

  const handleLaunchGoogleOAuth = () => {
    setParseError('');
    if (!googleCfg.clientId.trim()) {
      setParseError('Enter your Google OAuth Client ID before starting Google Health sign-in.');
      return;
    }
    onSaveGoogleConfig(googleCfg);
    window.location.href = buildGoogleHealthAuthorizeUrl(googleCfg);
  };

  const selectedFamily = GOOGLE_DATA_SOURCE_FAMILIES.find(
    (f) => f.value === googleCfg.dataSourceFamily,
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="connect-dialog-title"
      onClose={onClose}
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) {
          onClose();
        }
      }}
    >
      <div style={{ padding: '22px 26px', borderBottom: '1px solid var(--ink)', background: 'var(--paper-lift)', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
        <div>
          <div className="eyebrow" style={{ marginBottom: 6 }}>Ingestion &middot; Local-first</div>
          <h1 id="connect-dialog-title" className="display" style={{ margin: 0, fontSize: 28, fontWeight: 400, lineHeight: 1.1, letterSpacing: '-0.02em' }}>
            Connect data sources
          </h1>
          <p style={{ margin: '6px 0 0', fontSize: 13.5, color: 'var(--ink-muted)' }}>
            Imported files remain in your browser. OAuth2 exchanges run through Vite&apos;s local <code>/api/oura</code> and <code>/api/google-health</code> proxies.
          </p>
        </div>
        <button
          type="button"
          aria-label="Close dialog"
          onClick={onClose}
          style={{ border: '1px solid var(--ink)', background: 'transparent', color: 'var(--ink)', width: 32, height: 32, cursor: 'pointer', fontFamily: 'var(--font-mono)', flexShrink: 0 }}
        >
          &times;
        </button>
      </div>

      <div style={{ padding: '22px 26px', display: 'flex', flexDirection: 'column', gap: 22 }}>
        {parseError && (
          <div style={{ padding: '10px 12px', border: '1px solid var(--oura)', background: '#FFFFFF', color: 'var(--oura)', fontSize: 13, fontWeight: 500 }}>
            {parseError}
          </div>
        )}

        {/* Section 1: Live Oura API v2 (OAuth2) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div className="eyebrow">01 &middot; Live Oura API v2 (OAuth2)</div>
            <span className={`status-badge ${ouraToken ? 'ok' : 'oura'}`}>
              {ouraToken ? 'Connected' : 'PATs retired Dec 2025'}
            </span>
          </div>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-secondary)' }}>
            Register an app at <code>cloud.ouraring.com/oauth/applications</code> with redirect URI{' '}
            <code>{ouraCfg.redirectUri}</code>. Includes <code>stress</code> and <code>heart_health</code> scopes.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, fontWeight: 500 }}>
              <span className="mono" style={{ textTransform: 'uppercase', color: 'var(--ink-muted)' }}>Client ID</span>
              <input className="modal-input" type="text" value={ouraCfg.clientId} onChange={(e) => setOuraCfg({ ...ouraCfg, clientId: e.target.value })} placeholder="a1b2c3d4-..." />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, fontWeight: 500 }}>
              <span className="mono" style={{ textTransform: 'uppercase', color: 'var(--ink-muted)' }}>Client Secret (dev proxy)</span>
              <input className="modal-input" type="password" value={ouraCfg.clientSecret ?? ''} onChange={(e) => setOuraCfg({ ...ouraCfg, clientSecret: e.target.value })} placeholder="Optional for URL preview" />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, fontWeight: 500 }}>
              <span className="mono" style={{ textTransform: 'uppercase', color: 'var(--ink-muted)' }}>Redirect URI</span>
              <input className="modal-input" type="url" value={ouraCfg.redirectUri} onChange={(e) => setOuraCfg({ ...ouraCfg, redirectUri: e.target.value })} />
            </label>
          </div>

          <div className="mono" style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 12 }}>
            {OURA_SCOPES.map((sc) => (
              <label key={sc} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                <input type="checkbox" checked={ouraCfg.scopes.includes(sc)} onChange={() => toggleOuraScope(sc)} />
                {sc}
              </label>
            ))}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            {ouraToken ? (
              <>
                <button type="button" className="btn btn-primary btn-sm" disabled={syncingOura} onClick={onSyncOuraLive}>
                  {syncingOura ? 'Syncing Oura…' : 'Sync last 30 days'}
                </button>
                <button type="button" className="btn btn-subtle btn-sm" onClick={onDisconnectOura}>
                  Disconnect Oura
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleLaunchOuraOAuth}>
                  Sign in with Oura
                </button>
                <button type="button" className="btn btn-subtle btn-sm" onClick={handleBuildOuraUrl}>
                  Preview URL
                </button>
              </>
            )}
          </div>

          {ouraSyncStatus && <div className="mono" style={{ fontSize: 12, color: 'var(--oura)' }}>{ouraSyncStatus}</div>}
          {generatedOuraUrl && <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)', wordBreak: 'break-all' }}>{generatedOuraUrl}</div>}
        </div>

        <hr style={{ border: 0, borderTop: '1px solid rgba(20,19,17,0.2)', margin: 0 }} />

        {/* Section 2: Live Google Health API (v4 OAuth2) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div className="eyebrow">02 &middot; Live Google Health API (v4 OAuth2)</div>
            <span className={`status-badge ${googleToken ? 'ok' : 'hc'}`}>
              {googleToken ? 'Connected' : 'Replaced Fitbit API Nov 2026'}
            </span>
          </div>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-secondary)' }}>
            Enable Google Health API in Google Cloud Console, set OAuth consent screen to <strong>External &rarr; Testing</strong>, add your personal Gmail as a <strong>Test user</strong>, and register redirect URI <code>{googleCfg.redirectUri}</code>. (Testing refresh tokens expire every 7 days.)
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, fontWeight: 500 }}>
              <span className="mono" style={{ textTransform: 'uppercase', color: 'var(--ink-muted)' }}>Client ID</span>
              <input className="modal-input" type="text" value={googleCfg.clientId} onChange={(e) => setGoogleCfg({ ...googleCfg, clientId: e.target.value })} placeholder="123456-....apps.googleusercontent.com" />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, fontWeight: 500 }}>
              <span className="mono" style={{ textTransform: 'uppercase', color: 'var(--ink-muted)' }}>Client Secret (dev proxy)</span>
              <input className="modal-input" type="password" value={googleCfg.clientSecret ?? ''} onChange={(e) => setGoogleCfg({ ...googleCfg, clientSecret: e.target.value })} placeholder="Optional for URL preview" />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, fontWeight: 500 }}>
              <span className="mono" style={{ textTransform: 'uppercase', color: 'var(--ink-muted)' }}>Redirect URI</span>
              <input className="modal-input" type="url" value={googleCfg.redirectUri} onChange={(e) => setGoogleCfg({ ...googleCfg, redirectUri: e.target.value })} />
            </label>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, fontWeight: 500 }}>
            <span className="mono" style={{ textTransform: 'uppercase', color: 'var(--ink-muted)' }}>Data source family (wearable metrics)</span>
            <select
              className="modal-input"
              value={googleCfg.dataSourceFamily}
              onChange={(e) =>
                setGoogleCfg({
                  ...googleCfg,
                  dataSourceFamily: e.target.value as GoogleDataSourceFamily,
                })
              }
              style={{ cursor: 'pointer' }}
            >
              {GOOGLE_DATA_SOURCE_FAMILIES.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
            {selectedFamily && (
              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontWeight: 400 }}>
                {selectedFamily.note} Weight, body fat &amp; hydration always query <code>all-sources</code>.
              </span>
            )}
          </label>

          <div className="mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '8px 14px', fontSize: 11.5 }}>
            {GOOGLE_HEALTH_SCOPES.map((sc) => (
              <label key={sc.scope} style={{ display: 'flex', alignItems: 'flex-start', gap: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={googleCfg.scopes.includes(sc.scope)}
                  onChange={() => toggleGoogleScope(sc.scope)}
                  style={{ marginTop: 2 }}
                />
                <span>
                  <strong>{sc.label}</strong>
                  <span style={{ display: 'block', fontSize: 10.5, color: 'var(--ink-muted)' }}>{sc.detail}</span>
                </span>
              </label>
            ))}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            {googleToken ? (
              <>
                <button type="button" className="btn btn-primary btn-sm" disabled={syncingGoogle} onClick={onSyncGoogleLive}>
                  {syncingGoogle ? 'Syncing Google…' : 'Sync last 30 days'}
                </button>
                <button type="button" className="btn btn-subtle btn-sm" onClick={onDisconnectGoogle}>
                  Disconnect Google
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleLaunchGoogleOAuth}>
                  Sign in with Google Health
                </button>
                <button type="button" className="btn btn-subtle btn-sm" onClick={handleBuildGoogleUrl}>
                  Preview URL
                </button>
              </>
            )}
          </div>

          {googleSyncStatus && <div className="mono" style={{ fontSize: 12, color: 'var(--hc)' }}>{googleSyncStatus}</div>}
          {generatedGoogleUrl && <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)', wordBreak: 'break-all' }}>{generatedGoogleUrl}</div>}
        </div>

        <hr style={{ border: 0, borderTop: '1px solid rgba(20,19,17,0.2)', margin: 0 }} />

        {/* Section 3: File Imports */}
        <div>
          <div className="eyebrow" style={{ marginBottom: 12 }}>03 &middot; Import exported files (JSON / CSV / ZIP)</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 16, background: 'var(--paper-lift)', border: '1px solid var(--ink)', borderTop: '3px solid var(--oura)', cursor: 'pointer' }}>
              <strong style={{ fontSize: 14, color: 'var(--oura)' }}>Oura Ring Export</strong>
              <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>JSON or CSV (API v2 dumps or daily rows)</span>
              <input type="file" accept=".json,.csv" onChange={(e) => handleOuraFile(e.target.files?.[0])} style={{ fontSize: 12 }} />
              {ouraReport && (
                <span className="mono" style={{ fontSize: 11.5, color: 'var(--ink)' }}>
                  Loaded {ouraReport.daysUpdated}d from {ouraReport.recordsRead} rows.
                  {ouraReport.warnings.length > 0 && ` ${ouraReport.warnings[0]}`}
                </span>
              )}
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 16, background: 'var(--paper-lift)', border: '1px solid var(--ink)', borderTop: '3px solid var(--hc)', cursor: 'pointer' }}>
              <strong style={{ fontSize: 14, color: 'var(--hc)' }}>Google Health Connect</strong>
              <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                ZIP, JSON, or CSV (skips <code>com.ouraring.oura</code>)
              </span>
              <input type="file" accept=".zip,.json,.csv" onChange={(e) => handleGoogleFile(e.target.files?.[0])} style={{ fontSize: 12 }} />
              {googleReport && (
                <div className="mono" style={{ fontSize: 11.5, color: 'var(--ink)' }}>
                  Loaded {googleReport.daysUpdated}d &middot; Skipped {googleReport.recordsExcludedOura} Oura dupes.
                  {googleReport.packagesSeen.length > 0 && (
                    <div style={{ color: 'var(--ink-muted)', marginTop: 2 }}>
                      Sources: {googleReport.packagesSeen.join(', ')}
                    </div>
                  )}
                  {googleReport.warnings.length > 0 && (
                    <div style={{ color: 'var(--oura)', marginTop: 2 }}>{googleReport.warnings[0]}</div>
                  )}
                </div>
              )}
            </label>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, marginTop: 12 }}>
            <button type="button" onClick={handleDownloadTemplate} className="link-underline" style={{ fontSize: 12.5 }}>
              Download sample JSON template
            </button>
            <button
              type="button"
              onClick={() => {
                setOuraReport(null);
                setGoogleReport(null);
                setParseError('');
                onResetSample();
              }}
              className="link-underline"
              style={{ fontSize: 12.5 }}
            >
              Reset to 30-day sample archive
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 10, borderTop: '1px solid rgba(20,19,17,0.2)' }}>
          <button type="button" onClick={onClose} className="btn btn-primary btn-sm">Done</button>
        </div>
      </div>
    </dialog>
  );
}
