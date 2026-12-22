import { toast } from 'sonner';
import { apiCall, getSession } from '../config/serverApi';

/**
 * Members may upload only after an Admin approved the request. The permit is granted by the server
 * (begin_upload), is single-use, and is consumed by the next upload batch.
 */
interface Permit { requestId: string; channelId: number | null; fileName: string }
let permit: Permit | null = null;
const listeners = new Set<() => void>();

export function getActivePermit(): Permit | null { return permit; }
export function subscribePermit(listener: () => void): () => void { listeners.add(listener); return () => { listeners.delete(listener); }; }
function emit() { listeners.forEach(listener => listener()); }

export async function startApprovedUpload(requestId: string): Promise<Permit> {
    const reply = await apiCall<{ kategori: string; channel_id: string }>('begin_upload', { request_id: requestId });
    const parsed = Number(reply.channel_id);
    permit = { requestId, channelId: Number.isFinite(parsed) && reply.channel_id.trim() !== '' ? parsed : null, fileName: '' };
    emit();
    return permit;
}

export function cancelPermit() { permit = null; emit(); }

/**
 * Applied to every upload batch. Admins pass through. Members need an active permit; the batch is then
 * redirected to the approved category channel and the request is marked UPLOADED.
 * Returns the items to enqueue, or null when the upload must not start.
 */
export function authorizeUpload<T extends { folderId: number | null }>(items: T[]): { items: T[]; onQueued: () => void } | null {
    const session = getSession();
    if (!session) { toast.error('Silakan login ke Indofile Cloud dulu.'); return null; }
    if (session.role === 'ADMIN') return { items, onQueued: () => undefined };
    const active = permit;
    if (!active) {
        toast.error('Upload member butuh persetujuan Admin. Buka menu Indofile → Ajukan Upload.');
        return null;
    }
    const redirected = active.channelId === null ? items : items.map(item => ({ ...item, folderId: active.channelId }));
    return {
        items: redirected,
        onQueued: () => {
            permit = null; emit();
            void apiCall('mark_uploaded', { request_id: active.requestId }).catch(() => undefined);
        },
    };
}
