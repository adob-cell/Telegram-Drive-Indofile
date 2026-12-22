import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { apiCall, UPLOAD_CATEGORIES, waLink } from '../../config/serverApi';
import { useMember } from '../../context/MemberContext';
import { cancelPermit, getActivePermit, startApprovedUpload, subscribePermit } from '../../services/uploadPermit';
import { openUrl } from '@tauri-apps/plugin-opener';

type Tab = 'quota' | 'request' | 'members' | 'approvals' | 'settings';

interface UploadRequest { request_id: string; username: string; nama_file: string; kategori: string; ukuran_gb: number; status: string }
interface MemberRow {
    username: string; nama: string; konter: string; wa: string; kota: string; tg: string; paket: string; hwid: string;
    status: string; expired: string; used: number; limit: number; next_reset: string;
}

const card = 'rounded-xl border border-app-border-subtle bg-app-surface-raised p-4';
const input = 'rounded-lg border border-app-border-subtle bg-app-canvas px-2.5 py-1.5 text-sm text-app-text outline-none focus:border-app-accent';
const btn = 'quiet-control px-2.5 py-1 text-xs font-medium';
const btnPrimary = 'rounded-lg bg-app-accent px-3 py-1.5 text-xs font-semibold text-app-accent-contrast disabled:opacity-50';
const th = 'px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-telegram-subtext';
const td = 'px-3 py-2 align-middle text-sm';

const gb = (value: number) => `${Math.round(value * 100) / 100} GB`;
const errText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const shortHwid = (hwid: string) => (hwid ? `${hwid.slice(0, 8)}…${hwid.slice(-4)}` : '(belum terikat)');

function StatusPill({ status }: { status: string }) {
    const map: Record<string, [string, string]> = {
        PENDING: ['Menunggu', 'bg-amber-500/20 text-amber-300'],
        APPROVED: ['Disetujui — siap upload', 'bg-app-success/20 text-app-success'],
        REJECTED: ['Ditolak', 'bg-app-danger/20 text-app-danger'],
        UPLOADED: ['Terbit di katalog', 'bg-sky-500/20 text-sky-300'],
        ACTIVE: ['ACTIVE', 'bg-app-success/20 text-app-success'],
    };
    const [label, cls] = map[status] ?? [status, 'bg-white/10 text-telegram-subtext'];
    return <span className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{label}</span>;
}

/** Compact launcher shown over the dashboard; opens the member/admin panel. */
export function MemberPortalLauncher() {
    const { session } = useMember();
    const [open, setOpen] = useState(false);
    if (!session) return null;
    const q = session.quota;
    const label = session.role === 'ADMIN' ? 'Indofile · Admin' : `Indofile · ${gb(q.used)} / ${gb(q.limit)}`;
    return (
        <>
            <button type="button" onClick={() => setOpen(true)} aria-label="Buka panel Indofile Cloud"
                className="fixed bottom-4 right-4 z-[300] rounded-full border border-app-border-subtle bg-app-surface-raised px-4 py-2 text-xs font-semibold text-app-text shadow-lg hover:border-app-accent">
                {label}
            </button>
            {open && <MemberPortal onClose={() => setOpen(false)} />}
        </>
    );
}

function MemberPortal({ onClose }: { onClose: () => void }) {
    const { session, logout, refreshQuota } = useMember();
    const isAdmin = session?.role === 'ADMIN';
    const [tab, setTab] = useState<Tab>(isAdmin ? 'members' : 'quota');
    useEffect(() => { void refreshQuota().catch(() => undefined); }, [refreshQuota]);
    if (!session) return null;
    const q = session.quota;
    const pct = q.limit > 0 ? Math.min(100, (q.used / q.limit) * 100) : 100;

    const tabs: [Tab, string][] = isAdmin
        ? [['members', 'Kelola Member & Kuota'], ['approvals', 'Persetujuan Upload'], ['settings', 'Pengaturan Kuota']]
        : [['quota', 'Kuota Saya'], ['request', 'Ajukan Upload']];

    return (
        <div className="fixed inset-0 z-[350] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Panel Indofile Cloud">
            <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-app-border-subtle bg-telegram-bg text-telegram-text shadow-2xl">
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-app-border-subtle px-5 py-3">
                    <div>
                        <div className="text-sm font-bold">{session.nama} <span className="ml-2 rounded bg-app-accent/20 px-1.5 py-0.5 text-[10px] font-bold text-app-accent">{isAdmin ? 'ADMIN SERVER' : session.paket}</span></div>
                        <div className="text-xs text-telegram-subtext">Masa aktif: {isAdmin ? 'Tanpa batas' : session.expired} · HWID {shortHwid(session.hwid)}</div>
                    </div>
                    {!isAdmin && (
                        <div className="min-w-[220px]">
                            <div className="flex justify-between text-[11px] text-telegram-subtext"><span>Kuota download minggu ini</span><span>{gb(q.used)} / {gb(q.limit)}</span></div>
                            <div className="my-1 h-2 overflow-hidden rounded bg-white/10"><div className={`h-full ${pct >= 95 ? 'bg-app-danger' : pct >= 70 ? 'bg-amber-400' : 'bg-app-accent'}`} style={{ width: `${pct}%` }} /></div>
                            <div className="text-[10px] text-telegram-subtext">Reset: {q.next_reset || '-'}</div>
                        </div>
                    )}
                    <div className="flex gap-2">
                        <button type="button" className={btn} onClick={() => { logout(); }}>Keluar Akun</button>
                        <button type="button" className={btn} onClick={onClose}>Tutup</button>
                    </div>
                </header>
                <nav className="flex flex-wrap gap-1 border-b border-app-border-subtle px-5 py-2">
                    {tabs.map(([id, label]) => (
                        <button key={id} type="button" onClick={() => setTab(id)}
                            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${tab === id ? 'bg-app-accent text-app-accent-contrast' : 'text-telegram-subtext hover:text-telegram-text'}`}>{label}</button>
                    ))}
                </nav>
                <div className="min-h-0 flex-1 overflow-y-auto p-5">
                    {tab === 'quota' && <QuotaTab />}
                    {tab === 'request' && <RequestTab onClose={onClose} />}
                    {tab === 'members' && <MembersTab />}
                    {tab === 'approvals' && <ApprovalsTab />}
                    {tab === 'settings' && <SettingsTab />}
                </div>
            </div>
        </div>
    );
}

function Loading({ error, children }: { error: string | null; children?: ReactNode }) {
    if (error) return <p role="alert" className="text-sm text-app-danger">{error}</p>;
    return <>{children ?? <p className="text-sm text-telegram-subtext">Memuat…</p>}</>;
}

/* ---------------------------- Member ---------------------------- */

function QuotaTab() {
    const { session } = useMember();
    if (!session) return null;
    const q = session.quota;
    return (
        <div className={`${card} max-w-xl space-y-2 text-sm`}>
            <p>Batas download mingguan: <strong>{gb(q.limit)}</strong></p>
            <p>Terpakai: <strong>{gb(q.used)}</strong> · Sisa: <strong>{gb(q.remaining)}</strong></p>
            <p>Reset berikutnya: <strong>{q.next_reset || '-'}</strong></p>
            <p className="text-xs text-telegram-subtext">Kuota dipotong saat download dimulai dan dikembalikan otomatis jika download gagal atau dibatalkan.
                Butuh tambahan kuota? Minta Admin.</p>
            <button type="button" className={btn} onClick={() => { void openUrl(waLink(`Halo Admin Indofile Cloud, saya ${session.username} (HWID: ${session.hwid}) ingin request tambahan kuota download.`)).catch(() => undefined); }}>Minta tambahan kuota via WhatsApp</button>
        </div>
    );
}

function RequestTab({ onClose }: { onClose: () => void }) {
    const { session } = useMember();
    const permit = useSyncExternalStore(subscribePermit, getActivePermit, getActivePermit);
    const [rows, setRows] = useState<UploadRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [form, setForm] = useState({ nama: '', kategori: UPLOAD_CATEGORIES[0].id as string, ukuran: '' });

    const load = useCallback(async () => {
        try { setRows((await apiCall<{ requests: UploadRequest[] }>('my_uploads')).requests); setError(null); }
        catch (e) { setError(errText(e)); }
    }, []);
    useEffect(() => { void load(); }, [load]);

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        setBusy(true);
        try {
            await apiCall('request_upload', { nama_file: form.nama.trim(), kategori: form.kategori, ukuran_gb: Number(form.ukuran) });
            setForm(previous => ({ ...previous, nama: '', ukuran: '' }));
            toast.success('Pengajuan terkirim. Tunggu persetujuan Admin.');
            await load();
        } catch (e) { toast.error(errText(e)); }
        finally { setBusy(false); }
    };

    const begin = async (id: string) => {
        try {
            await startApprovedUpload(id);
            toast.success('Izin aktif. Klik tombol Upload di aplikasi lalu pilih file — file akan masuk ke channel kategori yang disetujui.');
            onClose();
        } catch (e) { toast.error(errText(e)); }
    };

    return (
        <div className="space-y-4">
            {permit && (
                <div className={`${card} flex items-center justify-between gap-3 border-app-success/50 text-sm`}>
                    <span>Izin upload aktif — pilih file lewat tombol Upload di aplikasi (berlaku untuk satu kali unggah).</span>
                    <button type="button" className={btn} onClick={cancelPermit}>Batalkan izin</button>
                </div>
            )}
            <form onSubmit={submit} className={`${card} space-y-3`}>
                <h3 className="text-sm font-bold">📤 Ajukan izin upload file kontribusi</h3>
                <div className="grid gap-3 sm:grid-cols-3">
                    <input className={input} placeholder="Nama file (contoh: Vivo_Y21_Dump_UFS.rar)" value={form.nama} onChange={e => setForm({ ...form, nama: e.target.value })} required />
                    <select className={input} value={form.kategori} onChange={e => setForm({ ...form, kategori: e.target.value })}>
                        {UPLOAD_CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                    <input className={input} type="number" step="0.01" min="0.01" placeholder="Ukuran (GB)" value={form.ukuran} onChange={e => setForm({ ...form, ukuran: e.target.value })} required />
                </div>
                <button type="submit" disabled={busy} className={btnPrimary}>{busy ? 'Mengirim…' : 'Ajukan izin ke Admin'}</button>
                {session && <button type="button" className={`${btn} ml-2`} onClick={() => { void openUrl(waLink(`Halo Admin, saya ${session.username} (HWID: ${session.hwid}) sudah mengajukan izin upload. Mohon persetujuannya.`)).catch(() => undefined); }}>Ingatkan Admin (WA)</button>}
            </form>
            <div className={card}>
                <h3 className="mb-2 text-sm font-bold">Status pengajuan saya</h3>
                <Loading error={error}>
                    {rows === null ? undefined : rows.length === 0 ? <p className="text-sm text-telegram-subtext">Belum ada pengajuan.</p> : (
                        <table className="w-full">
                            <thead><tr><th className={th}>Nama file</th><th className={th}>Kategori</th><th className={th}>Ukuran</th><th className={th}>Status</th><th className={th} /></tr></thead>
                            <tbody>{rows.map(r => (
                                <tr key={r.request_id} className="border-t border-app-border-subtle">
                                    <td className={td}>{r.nama_file}</td><td className={td}>{r.kategori}</td><td className={td}>{gb(r.ukuran_gb)}</td>
                                    <td className={td}><StatusPill status={r.status} /></td>
                                    <td className={`${td} text-right`}>{r.status === 'APPROVED' && <button type="button" className={btnPrimary} onClick={() => void begin(r.request_id)}>🚀 Mulai Upload</button>}</td>
                                </tr>
                            ))}</tbody>
                        </table>
                    )}
                </Loading>
            </div>
        </div>
    );
}

/* ---------------------------- Admin ---------------------------- */

function MembersTab() {
    const [rows, setRows] = useState<MemberRow[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [limits, setLimits] = useState<Record<string, string>>({});
    const load = useCallback(async () => {
        try { setRows((await apiCall<{ members: MemberRow[] }>('admin_list_members')).members); setError(null); }
        catch (e) { setError(errText(e)); }
    }, []);
    useEffect(() => { void load(); }, [load]);

    const run = async (action: string, payload: Record<string, unknown>, okMessage: string) => {
        try { await apiCall(action, payload); toast.success(okMessage); await load(); }
        catch (e) { toast.error(errText(e)); }
    };

    return (
        <div className={`${card} overflow-x-auto`}>
            <h3 className="mb-2 text-sm font-bold">👥 Kelola member &amp; kuota</h3>
            <Loading error={error}>
                {rows === null ? undefined : (
                    <table className="w-full min-w-[900px]">
                        <thead><tr><th className={th}>Member</th><th className={th}>Paket</th><th className={th}>Status</th><th className={th}>HWID</th><th className={th}>Masa aktif</th><th className={th}>Pemakaian</th><th className={th}>Batas (GB)</th><th className={th}>Aksi</th></tr></thead>
                        <tbody>{rows.map(m => (
                            <tr key={m.username} className="border-t border-app-border-subtle">
                                <td className={td}><strong>{m.username}</strong><div className="text-xs text-telegram-subtext">{m.nama} · {m.konter}</div><div className="text-[11px] text-telegram-subtext">{m.kota} · {m.wa} · {m.tg}</div></td>
                                <td className={td}>{m.paket}</td>
                                <td className={td}><StatusPill status={m.status} /></td>
                                <td className={`${td} font-mono text-xs`}>{shortHwid(m.hwid)}</td>
                                <td className={td}>{m.expired || '-'}</td>
                                <td className={td}>{gb(m.used)}<div className="text-[11px] text-telegram-subtext">reset {m.next_reset}</div></td>
                                <td className={td}>
                                    <input className={`${input} w-20`} type="number" min={0} value={limits[m.username] ?? String(m.limit)} onChange={e => setLimits({ ...limits, [m.username]: e.target.value })} />
                                    <button type="button" className={`${btn} ml-1`} onClick={() => void run('admin_set_limit', { username: m.username, limit_gb: Number(limits[m.username] ?? m.limit) }, 'Batas disimpan.')}>Simpan</button>
                                </td>
                                <td className={td}>
                                    <div className="flex flex-wrap gap-1">
                                        {m.status === 'PENDING' && <button type="button" className={btnPrimary} onClick={() => void run('admin_activate', { username: m.username }, `${m.username} diaktifkan.`)}>Aktifkan</button>}
                                        <button type="button" className={btn} onClick={() => void run('reset_hwid', { username: m.username }, 'HWID direset.')}>Reset HWID</button>
                                        <button type="button" className={btn} onClick={() => void run('admin_reset_usage', { username: m.username }, 'Pemakaian direset.')}>Reset pemakaian</button>
                                        <button type="button" className={btn} onClick={() => void run('admin_set_limit', { username: m.username, limit_gb: m.limit + 100 }, 'Batas +100 GB.')}>+100 GB</button>
                                    </div>
                                </td>
                            </tr>
                        ))}</tbody>
                    </table>
                )}
            </Loading>
        </div>
    );
}

function ApprovalsTab() {
    const [rows, setRows] = useState<UploadRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const load = useCallback(async () => {
        try { setRows((await apiCall<{ requests: UploadRequest[] }>('admin_list_requests')).requests); setError(null); }
        catch (e) { setError(errText(e)); }
    }, []);
    useEffect(() => { void load(); }, [load]);
    const decide = async (id: string, decision: 'APPROVED' | 'REJECTED') => {
        try { await apiCall('approve_upload', { request_id: id, decision }); toast.success(decision === 'APPROVED' ? 'Disetujui.' : 'Ditolak.'); await load(); }
        catch (e) { toast.error(errText(e)); }
    };
    return (
        <div className={`${card} overflow-x-auto`}>
            <h3 className="mb-2 text-sm font-bold">⏳ Antrean persetujuan upload member</h3>
            <Loading error={error}>
                {rows === null ? undefined : rows.length === 0 ? <p className="text-sm text-telegram-subtext">Antrean kosong.</p> : (
                    <table className="w-full min-w-[700px]">
                        <thead><tr><th className={th}>Member</th><th className={th}>Nama file &amp; ukuran</th><th className={th}>Kategori</th><th className={th}>Status</th><th className={th} /></tr></thead>
                        <tbody>{rows.map(r => (
                            <tr key={r.request_id} className="border-t border-app-border-subtle">
                                <td className={td}><strong>{r.username}</strong></td>
                                <td className={td}>{r.nama_file}<div className="text-xs text-telegram-subtext">{gb(r.ukuran_gb)}</div></td>
                                <td className={td}>{r.kategori}</td>
                                <td className={td}><StatusPill status={r.status} /></td>
                                <td className={`${td} text-right`}>{r.status === 'PENDING' && (
                                    <div className="flex justify-end gap-1">
                                        <button type="button" className={btnPrimary} onClick={() => void decide(r.request_id, 'APPROVED')}>✔ Setujui</button>
                                        <button type="button" className={btn} onClick={() => void decide(r.request_id, 'REJECTED')}>✖ Tolak</button>
                                    </div>
                                )}</td>
                            </tr>
                        ))}</tbody>
                    </table>
                )}
            </Loading>
        </div>
    );
}

function SettingsTab() {
    const [form, setForm] = useState<{ quota: string; mode: string } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [applyAll, setApplyAll] = useState(false);
    useEffect(() => {
        apiCall<{ default_quota_gb: number; reset_mode: string }>('admin_get_settings')
            .then(s => setForm({ quota: String(s.default_quota_gb), mode: s.reset_mode }))
            .catch(e => setError(errText(e)));
    }, []);
    const save = async () => {
        if (!form) return;
        try {
            await apiCall('admin_save_settings', { default_quota_gb: Number(form.quota), reset_mode: form.mode, apply_to_all: applyAll });
            toast.success('Pengaturan disimpan.');
        } catch (e) { toast.error(errText(e)); }
    };
    return (
        <div className={`${card} max-w-xl space-y-3`}>
            <h3 className="text-sm font-bold">⚙️ Pengaturan kuota mingguan</h3>
            <Loading error={error}>
                {form === null ? undefined : (
                    <>
                        <label className="block text-xs text-telegram-subtext">Kuota default per minggu (GB)
                            <input className={`${input} mt-1 block w-40`} type="number" min={1} value={form.quota} onChange={e => setForm({ ...form, quota: e.target.value })} /></label>
                        <label className="block text-xs text-telegram-subtext">Jadwal reset kuota
                            <select className={`${input} mt-1 block`} value={form.mode} onChange={e => setForm({ ...form, mode: e.target.value })}>
                                <option value="MONDAY">Setiap hari Senin (semua member serentak)</option>
                                <option value="7DAYS">Tiap 7 hari sejak aktivasi / reset terakhir masing-masing</option>
                            </select></label>
                        <label className="flex items-center gap-2 text-xs text-telegram-subtext"><input type="checkbox" checked={applyAll} onChange={e => setApplyAll(e.target.checked)} /> Terapkan kuota default ini ke semua member sekarang</label>
                        <button type="button" className={btnPrimary} onClick={() => void save()}>Simpan pengaturan</button>
                    </>
                )}
            </Loading>
        </div>
    );
}
