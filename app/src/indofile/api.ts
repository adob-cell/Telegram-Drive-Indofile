import { invoke } from '@tauri-apps/api/core';
import { PORTAL_URL, isPortalConfigured } from './config';

export type Role = 'ADMIN' | 'MEMBER';

export interface PortalUser {
  username: string;
  nama: string;
  konter: string;
  whatsapp: string;
  kota: string;
  telegram_user: string;
  paket: string;
  hwid: string;
  role: Role;
  status: string;
  expired_date: string;
  quota_used_gb: number;
  quota_limit_gb: number;
  last_reset_date: string;
  next_reset_date: string;
}

export interface ServerConfig {
  api_id: string;
  api_hash: string;
  admin_wa: string;
  channels: Record<string, string>;
}

export interface CategoryNode {
  category_id: string;
  parent_id: string;
  nama_folder: string;
  channel_id: string;
  /** Channel actually used for uploads (own -> parent -> CHANNEL_<BRAND> -> main). */
  effective_channel_id: string;
  urutan: number;
}

export interface CatalogItem {
  file_id: string;
  tanggal: string;
  nama_file: string;
  kategori: string;
  kontributor: string;
  ukuran_gb: number;
  struktur_part: string;
  channel_id: string | number;
  message_id: string | number;
}

export interface UploadRequest {
  request_id: string;
  tanggal: string;
  nama_file: string;
  kategori: string;
  ukuran_gb: number;
  status: string;
  username?: string;
  hwid?: string;
}

export interface AdminMember {
  username: string;
  nama: string;
  konter: string;
  whatsapp: string;
  paket: string;
  hwid: string;
  role: string;
  status: string;
  expired_date: string;
  quota_used_gb: number;
  quota_limit_gb: number;
}

export interface Credentials {
  username: string;
  password: string;
  hwid: string;
}

export class PortalApiError extends Error {
  code: string;
  adminWa: string;
  constructor(code: string, message: string, adminWa = '') {
    super(message);
    this.name = 'PortalApiError';
    this.code = code;
    this.adminWa = adminWa;
  }
}

interface RawReply {
  ok?: boolean;
  code?: string;
  error?: string;
  message?: string;
  admin_wa?: string;
}

/** POST one action to the Apps Script backend through the Rust bridge. */
export async function portalPost<T extends object>(payload: Record<string, unknown>): Promise<T & RawReply> {
  if (!isPortalConfigured) {
    throw new PortalApiError('NOT_CONFIGURED', 'URL server Indofile Cloud belum dikonfigurasi pada aplikasi ini.');
  }
  let reply: (T & RawReply) | null = null;
  try {
    reply = await invoke<T & RawReply>('portal_request', { url: PORTAL_URL, payload });
  } catch (error) {
    const text = String(error);
    throw new PortalApiError(
      'NETWORK',
      text.includes('PORTAL_NETWORK')
        ? 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.'
        : `Server tidak merespons dengan benar (${text}).`,
    );
  }
  if (!reply || reply.ok !== true) {
    throw new PortalApiError(
      reply?.code || reply?.error || 'SERVER_ERROR',
      reply?.message || reply?.error || 'Permintaan ditolak server.',
      reply?.admin_wa || '',
    );
  }
  return reply;
}

export async function getMachineHwid(): Promise<string> {
  return invoke<string>('get_machine_hwid');
}

/** "-1001234567890" / "1234567890" -> 1234567890 (the id the Telegram client uses). */
export function toChannelId(value: string | number): number | null {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const stripped = raw.startsWith('-100') ? raw.slice(4) : raw.replace(/^-/, '');
  const parsed = Number(stripped);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function toMessageId(value: string | number): number | null {
  const first = String(value ?? '').split(',')[0]?.trim();
  const parsed = Number(first);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function formatGb(value: number): string {
  if (!Number.isFinite(value)) return '0 GB';
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(2).replace(/\.?0+$/, '')} GB`;
}

/** Accepts "2.45 GB", "850 MB", "2,5" (GB assumed) and returns gigabytes. */
export function parseSizeToGb(input: string): number {
  const match = input.trim().toLowerCase().replace(',', '.').match(/^([0-9]*\.?[0-9]+)\s*(tb|gb|mb|kb)?$/);
  if (!match) return NaN;
  const amount = Number(match[1]);
  switch (match[2]) {
    case 'tb': return amount * 1024;
    case 'mb': return amount / 1024;
    case 'kb': return amount / (1024 * 1024);
    default: return amount;
  }
}

export function waLink(number: string, text: string): string {
  const digits = number.replace(/[^0-9]/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/** Local numbers starting with 0 are Indonesian; wa.me needs the country code. */
export function normalizeWaNumber(number: string): string {
  const digits = number.replace(/[^0-9]/g, '');
  return digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
}
