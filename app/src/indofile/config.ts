/**
 * Indofile Cloud runtime configuration.
 *
 * Set the Apps Script Web App URL either here or, preferably, at build time with
 * the VITE_INDOFILE_PORTAL_URL environment variable (a GitHub Actions variable).
 */
const PLACEHOLDER = 'GANTI_DENGAN_URL_WEB_APP_APPS_SCRIPT';

export const PORTAL_URL: string =
  (import.meta.env.VITE_INDOFILE_PORTAL_URL as string | undefined)?.trim() || PLACEHOLDER;

export const isPortalConfigured = PORTAL_URL.startsWith('https://script.google.com/');

export const LEGACY_CATEGORIES = ['VIVO', 'OPPO', 'XIAOMI', 'SAMSUNG'] as const;
export type LegacyCategory = (typeof LEGACY_CATEGORIES)[number];
/** Category ids are dynamic (sheet Categories): either a legacy code or a CAT-* id. */
export type Category = string;

export const CATEGORY_LABEL: Record<LegacyCategory, string> = {
  VIVO: 'Vivo Dump & Firmware',
  OPPO: 'Oppo / Realme Dump',
  XIAOMI: 'Xiaomi Eng / Diag',
  SAMSUNG: 'Samsung UFS Dump',
};

export const PLANS = [
  'Paket 3 Bulan (Rp 100.000)',
  'Paket 6 Bulan (Rp 180.000)',
  'Paket 1 Tahun VIP (Rp 300.000)',
] as const;

/** Bytes per GB used by the quota ledger (decimal, matching Telegram's size labels). */
export const BYTES_PER_GB = 1024 * 1024 * 1024;
