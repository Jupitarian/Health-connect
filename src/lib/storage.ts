import { DEFAULT_GOOGLE_HEALTH_SCOPES } from './googleHealthConnector';
import { OURA_SCOPES } from './ouraConnector';
import type {
  ChronometerDay,
  GoogleHealthAuthConfig,
  GoogleHealthTokenSet,
  MergedDay,
  OuraAuthConfig,
  OuraTokenSet,
} from '../types/health';

const DATA_KEY = 'overlap.mergedDays.v1';
const MODE_KEY = 'overlap.dataMode.v1';
const CHRONO_KEY = 'marmalade.chronometerDays.v1';
const OURA_CFG_KEY = 'overlap.ouraAuthConfig.v1';
const OURA_TOKEN_KEY = 'overlap.ouraToken.v1';
const GOOGLE_CFG_KEY = 'marmalade.googleAuthConfig.v1';
const GOOGLE_TOKEN_KEY = 'marmalade.googleToken.v1';

export function loadStoredDays(): MergedDay[] | null {
  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function saveStoredDays(days: MergedDay[], isSample: boolean): void {
  try {
    if (isSample) {
      localStorage.removeItem(DATA_KEY);
      localStorage.setItem(MODE_KEY, 'sample');
    } else {
      localStorage.setItem(DATA_KEY, JSON.stringify(days));
      localStorage.setItem(MODE_KEY, 'imported');
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadStoredChronometerDays(): ChronometerDay[] | null {
  try {
    const raw = localStorage.getItem(CHRONO_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function saveStoredChronometerDays(days: ChronometerDay[], isSample: boolean): void {
  try {
    if (isSample || days.length === 0) {
      localStorage.removeItem(CHRONO_KEY);
    } else {
      localStorage.setItem(CHRONO_KEY, JSON.stringify(days));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadOuraAuthConfig(): OuraAuthConfig {
  const defaultRedirect = `${window.location.origin}/callback/oura`;
  const defaults: OuraAuthConfig = {
    clientId: '',
    clientSecret: '',
    redirectUri: defaultRedirect,
    scopes: [...OURA_SCOPES],
  };
  try {
    const raw = localStorage.getItem(OURA_CFG_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

export function saveOuraAuthConfig(cfg: OuraAuthConfig): void {
  try {
    localStorage.setItem(OURA_CFG_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore
  }
}

export function loadOuraToken(): OuraTokenSet | null {
  try {
    const raw = localStorage.getItem(OURA_TOKEN_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveOuraToken(token: OuraTokenSet | null): void {
  try {
    if (!token) localStorage.removeItem(OURA_TOKEN_KEY);
    else localStorage.setItem(OURA_TOKEN_KEY, JSON.stringify(token));
  } catch {
    // Ignore
  }
}

export function loadGoogleAuthConfig(): GoogleHealthAuthConfig {
  const defaultRedirect = `${window.location.origin}/callback/google`;
  const defaults: GoogleHealthAuthConfig = {
    clientId: '',
    clientSecret: '',
    redirectUri: defaultRedirect,
    scopes: [...DEFAULT_GOOGLE_HEALTH_SCOPES],
    dataSourceFamily: 'users/me/dataSourceFamilies/google-wearables',
  };
  try {
    const raw = localStorage.getItem(GOOGLE_CFG_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

export function saveGoogleAuthConfig(cfg: GoogleHealthAuthConfig): void {
  try {
    localStorage.setItem(GOOGLE_CFG_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore
  }
}

export function loadGoogleToken(): GoogleHealthTokenSet | null {
  try {
    const raw = localStorage.getItem(GOOGLE_TOKEN_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveGoogleToken(token: GoogleHealthTokenSet | null): void {
  try {
    if (!token) localStorage.removeItem(GOOGLE_TOKEN_KEY);
    else localStorage.setItem(GOOGLE_TOKEN_KEY, JSON.stringify(token));
  } catch {
    // Ignore
  }
}
