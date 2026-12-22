import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { CATEGORIES, CATEGORY_LABEL, type Category } from './config';
import { formatGb, parseSizeToGb, type AdminMember, type UploadRequest } from './api';
import { usePortal } from './PortalContext';
import { pickLocalFile, uploadToChannel, type PickedFile } from './transfers';
import { btnGhost, btnGreen, btnPrimary, btnRed, card, inputClass, messageOf, pillClass, td, th } from './ui';

interface DashboardReply {
  members: AdminMember[];
  upload_requests: UploadRequest[];
}

export function useAdminDashboard(enabled: boolean) {
  const { call } = usePortal();
  const [data, setData] = useState<DashboardReply>({ members: [], upload_requests: [] });
  const [loading, setLoading] = useState(false);
  const reload = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      const reply = await call<DashboardReply>('admin_get_dashboard');
      setData({ members: reply.members ?? [], upload_requests: reply.upload_requests ?? [] });
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setLoading(false);
    }
  }, [call, enabled]);
  useEffect(() => { void reload(); }, [reload]);
  return { ...data, loading, reload };
}

export function AdminUploadView({ accountId, runUpload }: {
  accountId: string | null;
  runUpload: (name: string, job: (transferId: string) => Promise<void>) => Promise<void>;
}) {
  const { call, session, refreshCatalog } = usePortal();
  const [picked, setPicked] = useState<PickedFile | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Category>('VIVO');
  const [size, setSize] = useState('');
  const [busy, setBusy] = useState(false);

  const choose = async () => {
    try {
      const file = await pickLocalFile();
      if (!file) return;
      setPicked(file); setName(file.name); setSize(`${file.sizeGb} GB`);
    } catch (error) {
      toast.error(messageOf(error));
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const sizeGb = parseSizeToGb(size);
    const channelId = session?.serverConfig.channels[category];
    if (!picked) { toast.error('Pilih file dari PC terlebih dahulu.'); return; }
    if (!channelId) { toast.error(`ID channel ${category} belum diisi di sheet Settings.`); return; }
    if (!Number.isFinite(sizeGb) || sizeGb <= 0) { toast.error('Ukuran file tidak valid.'); return; }
    setBusy(true);
    try {
      await runUpload(name, async transferId => {
        const outcome = await uploadToChannel({ accountId, channelId, path: picked.path, sizeGb, transferId });
        const reply = await call<{ catalog: never[] }>('admin_publish_file', {
          file_name: name.trim(), category, size_gb: sizeGb,
          parts_info: outcome.partsInfo, channel_id: channelId, message_id: outcome.messageId,
        });
        await refreshCatalog(reply.catalog);
      });
      setPicked(null); setName(''); setSize('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={`${card} border-violet-400/40`} onSubmit={submit}>
      <h3 className="text-sm font-bold text-violet-300">⬆️ Admin Direct Upload ke Channel Server</h3>
      <p className="mb-4 mt-1 text-xs text-app-text-secondary">Tanpa persetujuan. File &gt; 1,9 GB dipecah otomatis lalu langsung tampil di katalog semua member.</p>
      <button type="button" className={`${btnGhost} mb-3 block w-full truncate py-6 text-center`} onClick={() => void choose()}>
        {picked ? picked.path : 'Klik untuk memilih file firmware / dump dari PC'}
      </button>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-xs">Nama di Katalog<input className={`${inputClass} mt-1`} value={name} onChange={e => setName(e.target.value)} required /></label>
        <label className="block text-xs">Kategori
          <select className={`${inputClass} mt-1`} value={category} onChange={e => setCategory(e.target.value as Category)}>
            {CATEGORIES.map(key => <option key={key} value={key}>{CATEGORY_LABEL[key]}</option>)}
          </select>
        </label>
        <label className="block text-xs">Ukuran<input className={`${inputClass} mt-1`} value={size} onChange={e => setSize(e.target.value)} required placeholder="3.20 GB" /></label>
      </div>
      <button type="submit" className={`${btnPrimary} mt-4 w-full py-3`} disabled={busy}>🚀 Upload Langsung &amp; Terbitkan ke Katalog</button>
    </form>
  );
}

export function AdminApprovalView({ requests, loading, reload }: {
  requests: UploadRequest[];
  loading: boolean;
  reload: () => Promise<void>;
}) {
  const { call } = usePortal();
  const decide = async (requestId: string, approve: boolean) => {
    try {
      await call(approve ? 'admin_approve_upload' : 'admin_reject_upload', { request_id: requestId });
      await reload();
    } catch (error) {
      toast.error(messageOf(error));
    }
  };
  return (
    <div className={`${card} overflow-x-auto border-amber-400/40 p-0`}>
      <div className="flex items-center justify-between px-5 py-3">
        <h3 className="text-sm font-bold text-amber-300">⏳ Antrean Persetujuan Upload Member</h3>
        <button type="button" className={btnGhost} onClick={() => void reload()} disabled={loading}>{loading ? 'Memuat…' : 'Segarkan'}</button>
      </div>
      <table className="w-full min-w-[720px] border-collapse">
        <thead><tr><th className={th}>Member</th><th className={th}>File &amp; Ukuran</th><th className={th}>Kategori</th><th className={th}>Status</th><th className={`${th} text-right`}>Keputusan</th></tr></thead>
        <tbody>
          {requests.length === 0 && <tr><td className={`${td} text-center text-app-text-secondary`} colSpan={5}>Belum ada pengajuan.</td></tr>}
          {requests.map(request => (
            <tr key={request.request_id}>
              <td className={td}><b>{request.username}</b><div className="font-mono text-[10px] text-app-text-tertiary">{request.hwid}</div></td>
              <td className={td}><b>{request.nama_file}</b><div className="text-xs text-app-text-secondary">{formatGb(request.ukuran_gb)}</div></td>
              <td className={td}>{request.kategori}</td>
              <td className={td}><span className={pillClass(request.status)}>{request.status}</span></td>
              <td className={`${td} text-right`}>
                {request.status === 'PENDING' ? (
                  <span className="inline-flex gap-1">
                    <button type="button" className={btnGreen} onClick={() => void decide(request.request_id, true)}>✔ Setujui</button>
                    <button type="button" className={btnRed} onClick={() => void decide(request.request_id, false)}>✖ Tolak</button>
                  </span>
                ) : <span className="text-xs text-app-text-secondary">—</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AdminMembersView({ members, loading, reload }: {
  members: AdminMember[];
  loading: boolean;
  reload: () => Promise<void>;
}) {
  const { call } = usePortal();
  const [expiry, setExpiry] = useState<Record<string, string>>({});
  const [limit, setLimit] = useState<Record<string, string>>({});

  const update = async (username: string, patch: Record<string, unknown>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    try {
      await call('admin_update_member', { target_username: username, ...patch });
      toast.success(`Akun ${username} diperbarui.`);
      await reload();
    } catch (error) {
      toast.error(messageOf(error));
    }
  };

  return (
    <div className={`${card} overflow-x-auto p-0`}>
      <div className="flex items-center justify-between px-5 py-3">
        <h3 className="text-sm font-bold">Kelola Member, HWID &amp; Kuota</h3>
        <button type="button" className={btnGhost} onClick={() => void reload()} disabled={loading}>{loading ? 'Memuat…' : 'Segarkan'}</button>
      </div>
      <table className="w-full min-w-[960px] border-collapse">
        <thead><tr><th className={th}>Member</th><th className={th}>Paket</th><th className={th}>Status</th><th className={th}>Masa Aktif</th><th className={th}>HWID</th><th className={th}>Kuota</th><th className={`${th} text-right`}>Aksi</th></tr></thead>
        <tbody>
          {members.map(member => {
            const isAdmin = String(member.role).toUpperCase() === 'ADMIN';
            return (
              <tr key={member.username}>
                <td className={td}><b>{member.username}</b><div className="text-xs text-app-text-secondary">{member.nama} · {member.konter}</div></td>
                <td className={`${td} text-xs`}>{member.paket}</td>
                <td className={td}><span className={pillClass(member.status)}>{member.status}</span></td>
                <td className={td}>
                  <input type="date" className={`${inputClass} w-36`} value={expiry[member.username] ?? member.expired_date ?? ''} onChange={e => setExpiry(prev => ({ ...prev, [member.username]: e.target.value }))} />
                </td>
                <td className={`${td} font-mono text-[11px]`}>{member.hwid || <span className="text-app-text-tertiary">belum terikat</span>}</td>
                <td className={td}>
                  <div className="text-xs">{formatGb(member.quota_used_gb)} / {formatGb(member.quota_limit_gb)}</div>
                  <input className={`${inputClass} mt-1 w-24`} inputMode="decimal" placeholder="limit GB" value={limit[member.username] ?? ''} onChange={e => setLimit(prev => ({ ...prev, [member.username]: e.target.value }))} />
                </td>
                <td className={`${td} text-right`}>
                  {isAdmin ? <span className="text-xs text-app-text-secondary">Admin</span> : (
                    <span className="inline-flex flex-wrap justify-end gap-1">
                      <button type="button" className={btnGreen} onClick={() => void update(member.username, { status: 'ACTIVE', ...(expiry[member.username] ? { expired_date: expiry[member.username] } : {}) })}>Aktifkan/Perpanjang</button>
                      <button type="button" className={btnGhost} onClick={() => void update(member.username, { reset_hwid: true }, `Reset HWID ${member.username}?`)}>Reset HWID</button>
                      <button type="button" className={btnGhost} onClick={() => void update(member.username, { reset_quota_used: true }, `Reset kuota ${member.username}?`)}>Reset Kuota</button>
                      <button type="button" className={btnGhost} disabled={!limit[member.username]} onClick={() => void update(member.username, { quota_limit_gb: Number(limit[member.username]) })}>Set Limit</button>
                      <button type="button" className={btnRed} onClick={() => void update(member.username, { status: 'BLOCKED' }, `Blokir ${member.username}?`)}>Blokir</button>
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
