import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { type Category } from './config';
import { formatGb, parseSizeToGb, type AdminMember, type CategoryNode, type UploadRequest } from './api';
import { CategoryPicker } from './CategoryPicker';
import { buildCategoryTree, categoryLabel, channelForCategory, type CategoryTreeNode } from './categories';
import { usePortal } from './PortalContext';
import { pickLocalFile, uploadToChannel, type PickedFile } from './transfers';
import { btnGhost, btnGreen, btnPrimary, btnRed, card, inputClass, messageOf, pillClass, td, text, th } from './ui';

interface DashboardReply {
  members: AdminMember[];
  upload_requests: UploadRequest[];
}

const asArray = <T,>(value: unknown): T[] => (Array.isArray(value) ? value.filter(item => item && typeof item === 'object') as T[] : []);
const num = (value: unknown): number => { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : 0; };

/** The Sheet can hold blank or odd cells; make every field a plain string/number before rendering. */
function normalizeMember(raw: Partial<Record<keyof AdminMember, unknown>>): AdminMember {
  return {
    username: text(raw.username), nama: text(raw.nama), konter: text(raw.konter), whatsapp: text(raw.whatsapp),
    paket: text(raw.paket), hwid: text(raw.hwid), role: text(raw.role), status: text(raw.status),
    expired_date: text(raw.expired_date).slice(0, 10), quota_used_gb: num(raw.quota_used_gb), quota_limit_gb: num(raw.quota_limit_gb),
  };
}
function normalizeRequest(raw: Partial<Record<keyof UploadRequest, unknown>>): UploadRequest {
  return {
    request_id: text(raw.request_id), tanggal: text(raw.tanggal), nama_file: text(raw.nama_file), kategori: text(raw.kategori),
    ukuran_gb: num(raw.ukuran_gb), status: text(raw.status), username: text(raw.username), hwid: text(raw.hwid),
  };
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
      setData({
        members: asArray<Partial<Record<keyof AdminMember, unknown>>>(reply.members).map(normalizeMember),
        upload_requests: asArray<Partial<Record<keyof UploadRequest, unknown>>>(reply.upload_requests).map(normalizeRequest),
      });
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
  const [category, setCategory] = useState<Category>('');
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
    const channelId = channelForCategory(category, session?.categories ?? [], session?.serverConfig.channels ?? {});
    if (!picked) { toast.error('Pilih file dari PC terlebih dahulu.'); return; }
    if (!category) { toast.error('Pilih kategori tujuan terlebih dahulu.'); return; }
    if (!channelId) { toast.error('Kategori ini belum punya channel Telegram. Isi Channel ID di tab Kelola Kategori atau di sheet Settings.'); return; }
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
        <div className="block text-xs"><CategoryPicker categories={session?.categories ?? []} value={category} onChange={setCategory} /></div>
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
  const { call, session } = usePortal();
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
              <td className={td}>{categoryLabel(request.kategori, session?.categories ?? [])}</td>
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
          {members.length === 0 && <tr><td className={`${td} text-center text-app-text-secondary`} colSpan={7}>{loading ? 'Memuat…' : 'Belum ada member.'}</td></tr>}
          {members.map((member, index) => {
            const isAdmin = String(member.role).toUpperCase() === 'ADMIN';
            return (
              <tr key={`${member.username}-${index}`}>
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

export function AdminCategoriesView() {
  const { call, session, setCategories } = usePortal();
  const categories = session?.categories ?? [];
  const tree = buildCategoryTree(categories);
  const [parentName, setParentName] = useState('');
  const [parentChannel, setParentChannel] = useState('');
  const [parentId, setParentId] = useState('');
  const [childName, setChildName] = useState('');
  const [childChannel, setChildChannel] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async (parent: string, name: string, channel: string) => {
    if (!name.trim()) { toast.error('Nama folder wajib diisi.'); return false; }
    setBusy(true);
    try {
      const reply = await call<{ categories: CategoryNode[] }>('admin_create_category', {
        parent_id: parent, nama_folder: name.trim(), channel_id: channel.trim(),
      });
      setCategories(reply.categories ?? []);
      toast.success(`Folder "${name.trim()}" berhasil dibuat.`);
      return true;
    } catch (error) {
      toast.error(messageOf(error));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const remove = async (node: CategoryTreeNode) => {
    if (!window.confirm(`Hapus kategori "${node.nama_folder}" beserta seluruh sub-foldernya?`)) return;
    try {
      const reply = await call<{ categories: CategoryNode[] }>('admin_delete_category', { category_id: node.category_id });
      setCategories(reply.categories ?? []);
      toast.success(`Kategori "${node.nama_folder}" dihapus.`);
    } catch (error) {
      toast.error(messageOf(error));
    }
  };

  const renderTree = (nodes: CategoryTreeNode[], depth: number): ReactNode => nodes.map(node => (
    <div key={node.category_id}>
      <div className="flex items-center justify-between gap-3 py-1.5 text-xs" style={{ paddingInlineStart: depth * 16 }}>
        <span className="truncate">
          {depth === 0 ? '📁' : '📂'} <b>{node.nama_folder}</b>
          {node.effective_channel_id
            ? <span className="ms-2 font-mono text-app-text-tertiary">{node.channel_id ? '' : 'channel warisan: '}{node.effective_channel_id}</span>
            : <span className="ms-2 text-amber-300">belum ada channel</span>}
        </span>
        <button type="button" className={btnRed} disabled={busy} onClick={() => void remove(node)}>Hapus</button>
      </div>
      {node.children.length > 0 && renderTree(node.children, depth + 1)}
    </div>
  ));

  return (
    <div className="space-y-4">
      <form className={`${card} border-violet-400/40`} onSubmit={event => {
        event.preventDefault();
        void create('', parentName, parentChannel).then(ok => { if (ok) { setParentName(''); setParentChannel(''); } });
      }}>
        <h3 className="text-sm font-bold text-violet-300">📁 Buat Kategori Induk Baru</h3>
        <p className="mb-3 mt-1 text-xs text-app-text-secondary">Contoh: <b>Android File</b>, <b>Dump</b>, <b>Skematik</b>. Channel opsional; kosongkan agar memakai channel utama.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs">Nama Folder<input className={`${inputClass} mt-1`} value={parentName} onChange={e => setParentName(e.target.value)} required /></label>
          <label className="block text-xs">Channel ID (opsional)<input className={`${inputClass} mt-1`} value={parentChannel} onChange={e => setParentChannel(e.target.value)} placeholder="-1005699934447" /></label>
        </div>
        <button type="submit" className={`${btnPrimary} mt-3`} disabled={busy}>Buat Induk</button>
      </form>

      <form className={card} onSubmit={event => {
        event.preventDefault();
        if (!parentId) { toast.error('Pilih kategori induk terlebih dahulu.'); return; }
        void create(parentId, childName, childChannel).then(ok => { if (ok) { setChildName(''); setChildChannel(''); } });
      }}>
        <h3 className="text-sm font-bold">🗂️ Buat Sub-Folder Brand</h3>
        <p className="mb-3 mt-1 text-xs text-app-text-secondary">Contoh: di bawah <b>Android File</b> tambahkan <b>Oppo</b>, <b>Vivo</b>, <b>Samsung</b>, <b>Xiaomi</b>.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-xs">Induk
            <select className={`${inputClass} mt-1`} value={parentId} onChange={e => setParentId(e.target.value)}>
              <option value="">— pilih induk —</option>
              {tree.map(root => <option key={root.category_id} value={root.category_id}>{root.nama_folder}</option>)}
            </select>
          </label>
          <label className="block text-xs">Nama Sub-Folder<input className={`${inputClass} mt-1`} value={childName} onChange={e => setChildName(e.target.value)} required /></label>
          <label className="block text-xs">Channel ID (opsional)<input className={`${inputClass} mt-1`} value={childChannel} onChange={e => setChildChannel(e.target.value)} placeholder="kosong = ikut induk" /></label>
        </div>
        <button type="submit" className={`${btnPrimary} mt-3`} disabled={busy}>Tambah Sub-Folder</button>
      </form>

      <div className={`${card} p-5`}>
        <h3 className="mb-2 text-sm font-bold">Pohon Kategori Saat Ini</h3>
        {tree.length === 0 && <p className="text-xs text-app-text-secondary">Belum ada kategori. Buat kategori induk di atas.</p>}
        {renderTree(tree, 0)}
      </div>
    </div>
  );
}
