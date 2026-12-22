import { toast } from 'sonner';
import { apiCall, getSession, setSession, type QuotaInfo } from '../config/serverApi';

/**
 * Weekly download quota, enforced by the Indofile server.
 * A download is charged (reserved) BEFORE it starts and refunded if it fails or is cancelled.
 * Reservation ids are kept in localStorage so a queue restored after a restart is not charged twice.
 */
const STORAGE_KEY = 'indofile.quotaReservations.v1';
const BYTES_PER_GB = 1024 * 1024 * 1024;

type ReservationMap = Record<string, string>;

function load(): ReservationMap {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === 'object' ? parsed as ReservationMap : {};
    } catch { return {}; }
}

function save(map: ReservationMap) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(map)); } catch { /* storage unavailable: in-memory only */ }
}

let memory: ReservationMap = load();

export class QuotaDeniedError extends Error {
    constructor(message: string) { super(message); this.name = 'QuotaDeniedError'; }
}

export interface QuotaItem { id: string; filename: string; sizeBytes: number }

/** Round UP to 0.01 GB so a file is never under-charged; minimum 0.01 GB. */
export function bytesToChargedGb(bytes: number): number {
    if (!Number.isFinite(bytes) || bytes <= 0) return 0.01;
    return Math.max(0.01, Math.ceil((bytes / BYTES_PER_GB) * 100) / 100);
}

function pushQuota(quota: QuotaInfo | undefined) {
    const current = getSession();
    if (current && quota) setSession({ ...current, quota });
}

export function quotaApplies(): boolean {
    const current = getSession();
    return Boolean(current && current.role !== 'ADMIN');
}

export function hasReservation(itemId: string): boolean { return Boolean(memory[itemId]); }

/** Reserve quota for every item in one server call. Throws QuotaDeniedError when it does not fit. */
export async function reserveDownloads(items: QuotaItem[]): Promise<void> {
    if (!quotaApplies() || items.length === 0) return;
    const pending = items.filter(item => !memory[item.id]);
    if (pending.length === 0) return;
    try {
        const reply = await apiCall<{ reservations: { key: string; reservation_id: string }[]; quota: QuotaInfo }>('reserve_quota', {
            items: pending.map(item => ({ key: item.id, file_name: item.filename, size_gb: bytesToChargedGb(item.sizeBytes) })),
        });
        const next = { ...memory };
        for (const reservation of reply.reservations) if (reservation.key) next[reservation.key] = reservation.reservation_id;
        memory = next; save(memory);
        pushQuota(reply.quota);
    } catch (error) {
        throw new QuotaDeniedError(error instanceof Error ? error.message : String(error));
    }
}

/** Return the quota of failed/cancelled downloads. Safe to call twice: the server refunds each reservation once. */
export async function refundDownloads(itemIds: string[], reason: string): Promise<void> {
    const ids = itemIds.filter(id => memory[id]);
    if (ids.length === 0) return;
    const reservationIds = ids.map(id => memory[id]);
    try {
        const reply = await apiCall<{ quota: QuotaInfo }>('refund_quota', { reservation_ids: reservationIds, reason });
        pushQuota(reply.quota);
        const next = { ...memory };
        ids.forEach(id => { delete next[id]; });
        memory = next; save(memory);
    } catch {
        // Keep the reservation id so the refund is retried on the next queue change.
    }
}

/** A finished download keeps its charge; forget the reservation id. */
export function settleDownloads(itemIds: string[]) {
    const ids = itemIds.filter(id => memory[id]);
    if (ids.length === 0) return;
    const next = { ...memory };
    ids.forEach(id => { delete next[id]; });
    memory = next; save(memory);
}

export function notifyQuotaDenied(error: unknown) {
    toast.error(error instanceof Error ? error.message : 'Kuota download tidak cukup.');
}
