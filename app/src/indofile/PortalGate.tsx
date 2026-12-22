import { useState, type FormEvent, type ReactNode } from 'react';
import { openUrl } from '@tauri-apps/plugin-opener';
import { writeText } from '@tauri-apps/plugin-clipboard-manager';
import { PLANS, isPortalConfigured } from './config';
import { PortalApiError, normalizeWaNumber, waLink } from './api';
import { usePortal, type RegisterForm } from './PortalContext';

type Tab = 'login' | 'register';

interface Notice {
  tone: 'ok' | 'error';
  text: string;
  code?: string;
  adminWa?: string;
}

const inputClass = 'w-full rounded-lg border border-app-border bg-app-canvas px-3 py-2 text-sm text-app-text outline-none focus:border-app-accent';
const labelClass = 'mb-1 block text-xs font-medium text-app-text-secondary';
const primaryButton = 'w-full rounded-lg bg-app-accent px-4 py-2.5 text-sm font-semibold text-app-accent-contrast disabled:opacity-50';
const secondaryButton = 'w-full rounded-lg border border-app-border px-4 py-2.5 text-sm font-semibold text-app-text';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block"><span className={labelClass}>{label}</span>{children}</label>;
}

const emptyForm: RegisterForm = {
  nama: '', konter: '', whatsapp: '', kota: '', telegram_user: '', username: '', password: '', paket: PLANS[0],
};

export function PortalGate({ children }: { children: ReactNode }) {
  const { session, hwid, hwidError, login, register } = usePortal();
  const [tab, setTab] = useState<Tab>('login');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [form, setForm] = useState<RegisterForm>(emptyForm);

  if (session) return <>{children}</>;

  const openWa = (number: string, text: string) => {
    void openUrl(waLink(normalizeWaNumber(number), text));
  };

  const onLogin = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await login(username, password);
    } catch (error) {
      if (error instanceof PortalApiError) {
        setNotice({ tone: 'error', text: error.message, code: error.code, adminWa: error.adminWa });
      } else {
        setNotice({ tone: 'error', text: String(error) });
      }
    } finally {
      setBusy(false);
    }
  };

  const onRegister = async (event: FormEvent) => {
    event.preventDefault();
    if (form.password.length < 6) {
      setNotice({ tone: 'error', text: 'Password minimal 6 karakter.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const { adminWa } = await register({ ...form, username: form.username.trim().toLowerCase() });
      setNotice({ tone: 'ok', text: 'Pendaftaran tersimpan. Mengalihkan ke WhatsApp Admin untuk aktivasi…' });
      const message = [
        '*AKTIVASI MEMBER BARU — INDOFILE CLOUD*',
        '------------------------------------',
        `Nama Lengkap  : ${form.nama}`,
        `Nama Konter   : ${form.konter}`,
        `Kota/Provinsi : ${form.kota}`,
        `No. WhatsApp  : ${form.whatsapp}`,
        `Username TG   : ${form.telegram_user}`,
        `Username App  : ${form.username}`,
        `Paket         : ${form.paket}`,
        `HWID PC       : ${hwid ?? '-'}`,
        '------------------------------------',
        'Mohon aktivasi akun & ikat HWID tersebut ke server. Terima kasih Admin.',
      ].join('\n');
      if (adminWa) openWa(adminWa, message);
      setUsername(form.username);
      setPassword('');
      setForm(emptyForm);
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  };

  const adminAction = (): { label: string; text: string } | null => {
    if (!notice?.adminWa) return null;
    if (notice.code === 'PENDING_ACTIVATION') {
      return {
        label: 'Hubungi Admin untuk Aktivasi (WA)',
        text: `Halo Admin Indofile Cloud, mohon aktivasi akun saya.\nUsername: ${username}\nHWID: ${hwid ?? '-'}`,
      };
    }
    if (notice.code === 'HWID_MISMATCH') {
      return {
        label: 'Minta Reset HWID ke Admin (WA)',
        text: `Halo Admin Indofile Cloud, saya ingin reset HWID akun saya (ganti PC).\nUsername: ${username}\nHWID PC baru: ${hwid ?? '-'}`,
      };
    }
    if (notice.code === 'ACCOUNT_EXPIRED') {
      return {
        label: 'Perpanjang Langganan (WA)',
        text: `Halo Admin Indofile Cloud, saya ingin memperpanjang langganan.\nUsername: ${username}\nHWID: ${hwid ?? '-'}`,
      };
    }
    return null;
  };

  const action = adminAction();
  const setField = (key: keyof RegisterForm) => (event: { target: { value: string } }) =>
    setForm(previous => ({ ...previous, [key]: event.target.value }));

  return (
    <main className="flex min-h-screen w-screen items-center justify-center overflow-y-auto bg-telegram-bg p-6 text-app-text">
      <div className="w-full max-w-lg rounded-2xl border border-app-border bg-app-surface-raised shadow-xl">
        <div className="border-b border-app-border px-6 py-5 text-center">
          <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-app-accent text-base font-extrabold text-app-accent-contrast">IC</div>
          <h1 className="text-xl font-bold">Indofile Cloud</h1>
          <p className="mt-1 text-xs text-app-text-secondary">Portal Firmware, Dump UFS/eMMC &amp; Skematik Teknisi</p>
        </div>

        <div className="mx-6 mt-4 flex items-center justify-between gap-3 rounded-lg border border-app-border bg-app-canvas px-3 py-2">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-400">Hardware ID PC Ini (terikat 1 PC)</div>
            <div className="truncate font-mono text-sm">{hwid ?? (hwidError ? 'HWID tidak terbaca' : 'Membaca…')}</div>
          </div>
          <button
            type="button"
            disabled={!hwid}
            className="shrink-0 rounded-md border border-app-border px-2.5 py-1 text-xs"
            onClick={() => { if (hwid) void writeText(hwid); }}
          >Salin</button>
        </div>

        <div className="mx-6 mt-4 grid grid-cols-2 gap-1 rounded-lg border border-app-border bg-app-canvas p-1">
          {([['login', 'Masuk Member'], ['register', 'Daftar Member Baru']] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => { setTab(key); setNotice(null); }}
              className={`rounded-md px-3 py-2 text-xs font-semibold ${tab === key ? 'bg-app-accent text-app-accent-contrast' : 'text-app-text-secondary'}`}
            >{label}</button>
          ))}
        </div>

        {!isPortalConfigured && (
          <p className="mx-6 mt-4 rounded-lg border border-app-danger/40 p-3 text-xs text-app-danger">
            URL server belum dikonfigurasi. Isi variabel build <code>VITE_INDOFILE_PORTAL_URL</code> dengan URL Web App Apps Script.
          </p>
        )}

        {notice && (
          <div className={`mx-6 mt-4 rounded-lg border p-3 text-xs leading-relaxed ${notice.tone === 'ok' ? 'border-emerald-500/40 text-emerald-300' : 'border-app-danger/40 text-app-danger'}`} role="alert">
            {notice.text}
            {action && notice.adminWa && (
              <button type="button" className={`${secondaryButton} mt-3`} onClick={() => openWa(notice.adminWa!, action.text)}>{action.label}</button>
            )}
          </div>
        )}

        {tab === 'login' ? (
          <form className="space-y-3 px-6 pb-6 pt-4" onSubmit={onLogin}>
            <Field label="Username"><input className={inputClass} value={username} onChange={e => setUsername(e.target.value)} required autoComplete="username" /></Field>
            <Field label="Password"><input className={inputClass} type="password" value={password} onChange={e => setPassword(e.target.value)} required autoComplete="current-password" /></Field>
            <button className={primaryButton} type="submit" disabled={busy || !hwid || !isPortalConfigured}>{busy ? 'Memverifikasi…' : 'Masuk & Sinkronkan Server →'}</button>
          </form>
        ) : (
          <form className="space-y-3 px-6 pb-6 pt-4" onSubmit={onRegister}>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Nama Lengkap"><input className={inputClass} value={form.nama} onChange={setField('nama')} required /></Field>
              <Field label="Nama Konter / Bengkel"><input className={inputClass} value={form.konter} onChange={setField('konter')} required /></Field>
              <Field label="No. WhatsApp Aktif"><input className={inputClass} type="tel" value={form.whatsapp} onChange={setField('whatsapp')} placeholder="08123456789" required /></Field>
              <Field label="Kota / Provinsi"><input className={inputClass} value={form.kota} onChange={setField('kota')} required /></Field>
              <Field label="Username Telegram"><input className={inputClass} value={form.telegram_user} onChange={setField('telegram_user')} placeholder="@namatelegram" required /></Field>
              <Field label="Username Login"><input className={inputClass} value={form.username} onChange={setField('username')} required autoComplete="off" /></Field>
            </div>
            <Field label="Password (min. 6 karakter)"><input className={inputClass} type="password" value={form.password} onChange={setField('password')} required autoComplete="new-password" /></Field>
            <Field label="Pilih Paket">
              <select className={inputClass} value={form.paket} onChange={setField('paket')}>
                {PLANS.map(plan => <option key={plan} value={plan}>{plan}</option>)}
              </select>
            </Field>
            <button className={primaryButton} type="submit" disabled={busy || !hwid || !isPortalConfigured}>{busy ? 'Menyimpan…' : 'Simpan Data & Kirim Aktivasi ke WA Admin'}</button>
          </form>
        )}
      </div>
    </main>
  );
}
