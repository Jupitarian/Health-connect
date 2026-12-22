export type SharedMetricKey =
  | 'sleepHours'
  | 'hrv'
  | 'rhr'
  | 'steps'
  | 'activeCalories'
  | 'spo2';

export interface OuraDaily {
  sleepHours?: number;
  hrv?: number;
  rhr?: number;
  steps?: number;
  activeCalories?: number;
  spo2?: number;
  // Oura-unique insights
  readiness?: number;
  tempDelta?: number;
  stressMins?: number;
  restoredMins?: number;
  sleepLatencyMins?: number;
  cardioAgeDelta?: number;
  tagsCount?: number;
}

export interface GoogleDaily {
  sleepHours?: number;
  hrv?: number;
  rhr?: number;
  steps?: number;
  activeCalories?: number;
  spo2?: number;
  // Google Health Connect (Pixel Watch / Fitbit / third-party) unique insights
  cardioLoad?: number;
  azmModerate?: number;
  azmVigorous?: number;
  weightKg?: number;
  bodyFatPct?: number;
  floorsClimbed?: number;
  systolicBp?: number;
  diastolicBp?: number;
  hydrationL?: number;
}

export interface MergedDay {
  date: string; // YYYY-MM-DD
  dayLabel: string; // e.g. Dec 21
  shortDay: string; // e.g. Mon
  eventNote?: string;
  oura: OuraDaily;
  google: GoogleDaily;
}

export interface MetricMeta {
  key: SharedMetricKey;
  label: string;
  unit: string;
  decimals: number;
  threshold: number;
  note: string;
}

export type AgreementStatus = 'Converged' | 'Offset' | 'Diverged' | 'No data';

export interface MetricStats {
  key: SharedMetricKey;
  r: number;
  meanDelta: number; // Oura - Google
  mae: number;
  diverged: number;
  total: number;
  status: AgreementStatus;
  meanO: number;
  meanG: number;
}

export interface ImportReport {
  source: 'oura' | 'google';
  fileName: string;
  daysUpdated: number;
  recordsRead: number;
  recordsExcludedOura: number;
  warnings: string[];
  packagesSeen: string[];
}

export interface OuraAuthConfig {
  clientId: string;
  clientSecret?: string;
  redirectUri: string;
  scopes: string[];
}

export interface OuraTokenSet {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number; // epoch ms
}

export type GoogleDataSourceFamily =
  | 'users/me/dataSourceFamilies/google-wearables'
  | 'users/me/dataSourceFamilies/google-sources'
  | 'users/me/dataSourceFamilies/all-sources';

export interface GoogleHealthAuthConfig {
  clientId: string;
  clientSecret?: string;
  redirectUri: string;
  scopes: string[];
  dataSourceFamily: GoogleDataSourceFamily;
}

export interface GoogleHealthTokenSet {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number; // epoch ms
}

export type SleepStageLabel = 'Deep' | 'REM' | 'Light' | 'Awake' | 'Rest';

export interface HourlySlot {
  h: number; // 0..23
  ouraHrv?: number;
  hcHrv?: number;
  ouraSteps?: number;
  hcSteps?: number;
  ouraHr?: number;
  hcHr?: number;
  ouraStage?: SleepStageLabel;
  hcStage?: SleepStageLabel;
}

export interface ChronometerDay {
  date: string; // YYYY-MM-DD (local)
  hours: HourlySlot[]; // 24 slots, h: 0..23
}

export type DataSourceMode = 'sample' | 'imported' | 'mixed';
