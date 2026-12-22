import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { openUrl } from '@tauri-apps/plugin-opener';
import { apiCall, isApiConfigured, loadPublicInfo, waLink } from '../config/serverApi';
import { useMember } from '../context/MemberContext';

const PLANS = [
    { value: '3 Bulan', label: 'Paket 3 Bulan — Rp 100.000 (1 PC HWID Lock)' },
    { value: '6 Bulan', label: 'Paket 6 Bulan — Rp 180.000 (1 PC HWID Lock)' },
    { value: '1 Tahun VIP', label: 'Paket 1 Tahun VIP — Rp 300.000 (1 PC + Bebas Request)' },
];

const inputClass = 'w-full rounded-lg border border-app-border-subtle bg-app-canvas px-3 py-2 text-sm text-app-text outline-none focus:border-app-accent';
const primaryClass = 'w-full rounded-lg bg-app-accent px-4 py-2.5 text-sm font-semibold text-app-accent-contrast disabled:opacity-50';

function Field({ label, children }: { label: string; children: ReactNode }) {
    return (
        <label className="block">
            <span className="mb-1 block text-xs font-medium text-telegram-subtext">{label}</span>
            {children}
        </label>
    );
}

export function IndofileAuth() {
    const { hwid, hwidError, login } = useMember();
    const [tab, setTab] = useState<'login' | 'register'>('login');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [waUrl, setWaUrl] = useState<string | null>(null);
    const [form, setForm] = useState({
        username: '', password: '', nama: '', konter: '', wa: '', kota: '', email: '', tg: '', paket: PLANS[0].value,
    });
    useEffect(() => { if (isApiConfigured()) void loadPublicInfo(); }, []);
    const set = (key: keyof typeof form) => (event: { target: { value: string } }) =>
        setForm(previous => ({ ...previous, [key]: event.target.value }));

    const switchTab = (next: 'login' | 'register') => { setTab(next); setError(null); setNotice(null); setWaUrl(null); };

    const submitLogin = async (event: FormEvent) => {
        event.preventDefault();
        setBusy(true); setError(null);
        setWaUrl(null);
        try { await login(form.username.trim(), form.password); }
        catch (e) {
            const message = e instanceof Error ? e.message : String(e);
            setError(message);
            const username = form.username.trim().toLowerCase();
            if (/terikat ke PC lain/i.test(message)) {
                setWaUrl(waLink(`Halo Admin Indofile Cloud, mohon RESET HWID akun saya.\nUsername: ${username}\nHWID PC baru: ${hwid}`));
            } else if (/belum aktif|Masa aktif/i.test(message)) {
                setWaUrl(waLink(`Halo Admin Indofile Cloud, mohon aktivasi/perpanjang akun saya.\nUsername: ${username}\nHWID PC: ${hwid}`));
            }
        }
        finally { setBusy(false); }
    };

    const submitRegister = async (event: FormEvent) => {
        event.preventDefault();
        setBusy(true); setError(null); setNotice(null);
        try {
            await apiCall('register', {
                username: form.username.trim().toLowerCase(), password: form.password, nama: form.nama.trim(), konter: form.konter.trim(),
                wa: form.wa.trim(), kota: form.kota.trim(), email: form.email.trim(), tg: form.tg.trim(), paket: form.paket, hwid,
            }, false);
            const message = [
                '*AKTIVASI MEMBER BARU — INDOFILE CLOUD*', '------------------------------------',
                `Nama Lengkap  : ${form.nama.trim()}`, `Nama Konter   : ${form.konter.trim()}`, `Kota/Provinsi : ${form.kota.trim()}`,
                `No. WhatsApp  : ${form.wa.trim()}`, `Email         : ${form.email.trim() || '-'}`, `Username TG   : ${form.tg.trim()}`,
                `Username App  : ${form.username.trim().toLowerCase()}`, `Paket         : ${form.paket}`, `HWID PC       : ${hwid}`,
                '------------------------------------', 'Mohon aktivasi akun & ikat HWID tersebut ke server. Terima kasih Admin.',
            ].join('\n');
            setWaUrl(waLink(message));
            setNotice('Pendaftaran tersimpan (status PENDING). Kirim data ke WhatsApp Admin untuk aktivasi.');
        } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
        finally { setBusy(false); }
    };

    const copyHwid = () => { void navigator.clipboard?.writeText(hwid).catch(() => undefined); };

    return (
        <main className="flex min-h-screen w-screen items-center justify-center overflow-y-auto bg-telegram-bg p-6 text-telegram-text">
            <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-app-border-subtle bg-app-surface-raised shadow-2xl">
                <header className="border-b border-app-border-subtle px-6 py-5 text-center">
                    <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-app-accent text-lg font-extrabold text-app-accent-contrast">IC</div>
                    <h1 className="text-xl font-bold">Indofile Cloud</h1>
                    <p className="mt-1 text-xs text-telegram-subtext">Portal Firmware, Dump UFS/eMMC &amp; Skematik Teknisi</p>
                </header>

                <div className="mx-6 mt-4 flex items-center justify-between rounded-lg border border-app-border-subtle bg-app-canvas px-3 py-2">
                    <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-wide text-app-success">● Hardware ID terdeteksi (terikat 1 PC)</div>
                        <div className="mt-0.5 truncate font-mono text-sm">{hwid || (hwidError ? 'Tidak terbaca' : 'Membaca…')}</div>
                    </div>
                    <button type="button" onClick={copyHwid} disabled={!hwid} className="quiet-control ml-3 shrink-0 px-2 py-1 text-xs">Salin HWID</button>
                </div>
                {hwidError && <p role="alert" className="mx-6 mt-2 text-xs text-app-danger">{hwidError}</p>}
                {!isApiConfigured() && (
                    <p role="alert" className="mx-6 mt-2 text-xs text-app-danger">Alamat server belum diisi (src/config/serverApi.ts). Aplikasi belum bisa login.</p>
                )}

                <div className="mx-6 mt-4 grid grid-cols-2 gap-1 rounded-lg border border-app-border-subtle bg-app-canvas p-1">
                    {(['login', 'register'] as const).map(id => (
                        <button key={id} type="button" onClick={() => switchTab(id)}
                            className={`rounded-md px-3 py-2 text-xs font-semibold ${tab === id ? 'bg-app-accent text-app-accent-contrast' : 'text-telegram-subtext'}`}>
                            {id === 'login' ? 'Masuk Akun' : 'Daftar Member Baru'}
                        </button>
                    ))}
                </div>

                {error && <p role="alert" className="mx-6 mt-3 rounded-lg border border-app-danger/40 bg-app-danger/10 px-3 py-2 text-xs text-app-danger">{error}</p>}
                {notice && <p role="status" className="mx-6 mt-3 rounded-lg border border-app-success/40 bg-app-success/10 px-3 py-2 text-xs text-app-success">{notice}</p>}

                {tab === 'login' ? (
                    <form onSubmit={submitLogin} className="space-y-3 px-6 pb-6 pt-4">
                        <Field label="Username"><input className={inputClass} value={form.username} onChange={set('username')} autoComplete="username" required /></Field>
                        <Field label="Password"><input className={inputClass} type="password" value={form.password} onChange={set('password')} autoComplete="current-password" required /></Field>
                        <button type="submit" disabled={busy || !hwid} className={primaryClass}>{busy ? 'Memeriksa…' : 'Masuk & Sinkronkan Server →'}</button>
                        {waUrl && (
                            <button type="button" onClick={() => { void openUrl(waUrl).catch(() => setError('Tidak dapat membuka WhatsApp. Salin HWID dan hubungi Admin secara manual.')); }}
                                className="block w-full rounded-lg bg-app-success px-4 py-2.5 text-center text-sm font-semibold text-white">
                                Hubungi Admin via WhatsApp →
                            </button>
                        )}
                        <p className="border-t border-app-border-subtle pt-3 text-center text-xs text-telegram-subtext">
                            Belum punya akun? <button type="button" className="font-semibold text-app-accent" onClick={() => switchTab('register')}>Daftar Member Baru →</button>
                        </p>
                    </form>
                ) : (
                    <form onSubmit={submitRegister} className="space-y-3 px-6 pb-6 pt-4">
                        <div className="grid grid-cols-2 gap-3">
                            <Field label="Nama Lengkap"><input className={inputClass} value={form.nama} onChange={set('nama')} required /></Field>
                            <Field label="Nama Konter / Bengkel"><input className={inputClass} value={form.konter} onChange={set('konter')} required /></Field>
                            <Field label="No. WhatsApp Aktif"><input className={inputClass} type="tel" value={form.wa} onChange={set('wa')} required /></Field>
                            <Field label="Kota / Provinsi"><input className={inputClass} value={form.kota} onChange={set('kota')} required /></Field>
                            <Field label="Username Login"><input className={inputClass} value={form.username} onChange={set('username')} autoComplete="off" required /></Field>
                            <Field label="Password (min. 6 karakter)"><input className={inputClass} type="password" value={form.password} onChange={set('password')} autoComplete="new-password" minLength={6} required /></Field>
                            <Field label="Email (opsional)"><input className={inputClass} type="email" value={form.email} onChange={set('email')} /></Field>
                            <Field label="Username Telegram"><input className={inputClass} value={form.tg} onChange={set('tg')} placeholder="@username" required /></Field>
                        </div>
                        <Field label="Paket Member">
                            <select className={inputClass} value={form.paket} onChange={set('paket')}>
                                {PLANS.map(plan => <option key={plan.value} value={plan.value}>{plan.label}</option>)}
                            </select>
                        </Field>
                        <button type="submit" disabled={busy || !hwid} className={primaryClass}>{busy ? 'Menyimpan…' : 'Simpan Data Pendaftaran'}</button>
                        {waUrl && (
                            <button type="button" onClick={() => { void openUrl(waUrl).catch(() => setError('Tidak dapat membuka WhatsApp. Salin HWID dan hubungi Admin secara manual.')); }}
                                className="block w-full rounded-lg bg-app-success px-4 py-2.5 text-center text-sm font-semibold text-white">
                                Kirim Data Aktivasi ke WhatsApp Admin →
                            </button>
                        )}
                    </form>
                )}
            </div>
        </main>
    );
}

/** Blocks the whole app until a member (or admin) has signed in to the Indofile server. */
export function MemberGate({ children }: { children: ReactNode }) {
    const { session } = useMember();
    return session ? <>{children}</> : <IndofileAuth />;
}
