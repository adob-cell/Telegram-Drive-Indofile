import { invoke } from '@tauri-apps/api/core';

/**
 * Indofile Cloud server settings — the only place that needs editing when the
 * Google Apps Script web app is (re)deployed.
 *
 * INDOFILE_API_URL: paste the "Web app" URL ending in /exec after Deploy.
 * ADMIN_WHATSAPP:   admin number in international format, no "+" or spaces.
 */
export const INDOFILE_API_URL = 'https://script.google.com/macros/s/PASTE_DEPLOYMENT_ID_HERE/exec';
export const ADMIN_WHATSAPP = '6281234567890';

export const UPLOAD_CATEGORIES = [
    { id: 'VIVO', label: 'Vivo Dump & Firmware' },
    { id: 'OPPO', label: 'Oppo / Realme Dump' },
    { id: 'XIAOMI', label: 'Xiaomi Eng / Diag' },
    { id: 'SAMSUNG', label: 'Samsung UFS Dump' },
    { id: 'INFINIX', label: 'Infinix / Tecno Dump' },
] as const;

export interface QuotaInfo {
    used: number;
    limit: number;
    remaining: number;
    next_reset: string;
    unlimited: boolean;
}

export interface MemberSession {
    token: string;
    username: string;
    hwid: string;
    role: 'ADMIN' | 'MEMBER';
    nama: string;
    paket: string;
    expired: string;
    quota: QuotaInfo;
}

export interface TelegramServerConfig {
    apiId: string;
    apiHash: string;
    channels: Record<string, string>;
}

export class ApiError extends Error {
    constructor(message: string, readonly sessionExpired = false) {
        super(message);
        this.name = 'ApiError';
    }
}

let session: MemberSession | null = null;
const listeners = new Set<() => void>();

export function getSession(): MemberSession | null { return session; }
export function setSession(next: MemberSession | null) {
    session = next;
    listeners.forEach(listener => listener());
}
export function subscribeSession(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}
export function isApiConfigured(): boolean { return !INDOFILE_API_URL.includes('PASTE_DEPLOYMENT_ID'); }
let adminWhatsapp = ADMIN_WHATSAPP;
/** Admin number: server value (Settings ADMIN_WA) when reachable, otherwise the constant above. */
export function getAdminWhatsapp(): string { return adminWhatsapp; }
export function waLink(message: string): string {
    return `https://wa.me/${adminWhatsapp}?text=${encodeURIComponent(message)}`;
}
/** Unauthenticated: reads ADMIN_WA so the WhatsApp buttons use the number set in Google Sheets. */
export async function loadPublicInfo(): Promise<void> {
    try {
        const { admin_wa } = await apiCall<{ admin_wa?: string }>('public_info', {}, false);
        const digits = String(admin_wa || '').replace(/\D/g, '');
        if (digits.length >= 8) adminWhatsapp = digits;
    } catch { /* keep the built-in number */ }
}

export async function getHwid(): Promise<string> {
    return invoke<string>('get_machine_hwid');
}

type Payload = Record<string, unknown>;

/** POST one action to the Apps Script. Authenticated calls add the session token. */
export async function apiCall<T = Record<string, never>>(action: string, payload: Payload = {}, authenticated = true): Promise<T> {
    if (!isApiConfigured()) throw new ApiError('Alamat server belum diisi. Isi INDOFILE_API_URL di src/config/serverApi.ts lalu build ulang.');
    const body = JSON.stringify({ action, ...payload, ...(authenticated && session ? { token: session.token } : {}) });
    let raw: string;
    try {
        raw = await invoke<string>('cmd_indofile_api', { url: INDOFILE_API_URL, body });
    } catch (error) {
        const text = String(error);
        throw new ApiError(text.replace(/^\[[A-Z_]+\]\s*/, '') || 'Tidak dapat menghubungi server Indofile.');
    }
    let parsed: { ok?: boolean; error?: string } & Record<string, unknown>;
    try { parsed = JSON.parse(raw); } catch { throw new ApiError('Respons server tidak dapat dibaca. Periksa deployment Apps Script.'); }
    if (!parsed.ok) {
        const message = String(parsed.error || 'Permintaan ditolak server.');
        const expired = authenticated && /Sesi (tidak valid|berakhir)|HWID tidak cocok|Akun tidak aktif|Masa aktif/.test(message);
        if (expired) setSession(null);
        throw new ApiError(message, expired);
    }
    return parsed as unknown as T;
}

export async function fetchTelegramConfig(): Promise<TelegramServerConfig | null> {
    const { config } = await apiCall<{ config: Record<string, string> }>('config');
    const apiId = (config.TELEGRAM_API_ID || config.Telegram_API_ID || '').trim();
    const apiHash = (config.TELEGRAM_API_HASH || config.Telegram_API_HASH || '').trim();
    const channels: Record<string, string> = {};
    for (const category of UPLOAD_CATEGORIES) channels[category.id] = (config[`CHANNEL_${category.id}`] || '').trim();
    return apiId && apiHash ? { apiId, apiHash, channels } : null;
}
