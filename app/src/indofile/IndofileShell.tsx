import { useCallback, useState, type ReactNode } from 'react';
import { openUrl } from '@tauri-apps/plugin-opener';
import { toast } from 'sonner';
import { formatGb, normalizeWaNumber, waLink, type CatalogItem } from './api';
import { usePortal } from './PortalContext';
import { CatalogView } from './CatalogView';
import { MemberUploadView } from './MemberUploadView';
import { AdminApprovalView, AdminCategoriesView, AdminMembersView, AdminUploadView, useAdminDashboard } from './AdminViews';
import { downloadToDownloads, useTransferRows } from './transfers';
import { SafeView } from './SafeView';
import { btnGhost, messageOf } from './ui';

type View = 'CATALOG' | 'MEMBER_UPLOAD' | 'ADMIN_UPLOAD' | 'ADMIN_APPROVAL' | 'ADMIN_MEMBERS' | 'ADMIN_CATEGORIES';

interface QuotaReply { quota_used_gb: number; quota_limit_gb: number; reservation_id?: string }

function maskHwid(hwid: string): string {
  return hwid.length > 14 ? `${hwid.slice(0, 8)}…${hwid.slice(-4)}` : hwid || 'belum terikat';
}

function NavButton({ active, onClick, children, badge }: { active: boolean; onClick: () => void; children: ReactNode; badge?: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`mb-1 flex w-full items-center justify-between rounded-lg border px-3 py-2 text-start text-xs font-medium ${active ? 'border-app-accent bg-app-accent/15 text-app-text' : 'border-transparent text-app-text-secondary hover:bg-app-canvas'}`}
    >
      <span>{children}</span>
      {badge ? <span className="rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-black">{badge}</span> : null}
    </button>
  );
}

/**
 * Full-screen Indofile Cloud workspace. It sits on top of the Telegram Drive
 * dashboard (which keeps the MTProto session alive underneath). Members cannot
 * leave it; admins may switch to the original drive explorer for maintenance.
 */
export function IndofileShell({ accountId }: { accountId: string | null }) {
  const { session, logout, call, setQuota, refreshCatalog } = usePortal();
  const { rows, start, finish, clearFinished } = useTransferRows();
  const [view, setView] = useState<View>('CATALOG');
  const [hidden, setHidden] = useState(false);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const admin = useAdminDashboard(session?.user.role === 'ADMIN');

  const user = session?.user;
  const isAdmin = user?.role === 'ADMIN';

  const askAdmin = useCallback((text: string) => {
    const number = session?.serverConfig.admin_wa;
    if (!number) return;
    void openUrl(waLink(normalizeWaNumber(number), text));
  }, [session]);

  const runUpload = useCallback(async (name: string, job: (transferId: string) => Promise<void>) => {
    const id = crypto.randomUUID();
    start({ id, kind: 'upload', name });
    try {
      await job(id);
      finish(id, true, 'Terbit di katalog');
      toast.success(`${name} berhasil diupload dan terbit di katalog.`);
    } catch (error) {
      finish(id, false, messageOf(error));
      toast.error(messageOf(error));
    }
  }, [finish, start]);

  const download = useCallback(async (item: CatalogItem) => {
    const transferId = crypto.randomUUID();
    let reservation: QuotaReply;
    try {
      reservation = await call<QuotaReply>('reserve_quota', { file_size_gb: item.ukuran_gb, file_name: item.nama_file });
      setQuota(reservation.quota_used_gb, reservation.quota_limit_gb);
    } catch (error) {
      toast.error(messageOf(error));
      return;
    }
    setBusyIds(previous => new Set(previous).add(item.file_id));
    start({ id: transferId, kind: 'download', name: item.nama_file });
    try {
      const outcome = await downloadToDownloads({
        accountId, channelId: item.channel_id, messageId: item.message_id, fileName: item.nama_file, transferId,
      });
      finish(transferId, true, outcome.savePath);
      toast.success(`Selesai: ${outcome.savePath}`);
      void call('complete_download', { reservation_id: reservation.reservation_id }).catch(() => undefined);
    } catch (error) {
      finish(transferId, false, messageOf(error));
      toast.error(`Unduhan gagal: ${messageOf(error)}`);
      try {
        const refund = await call<QuotaReply>('refund_quota', {
          file_size_gb: item.ukuran_gb, file_name: item.nama_file, reservation_id: reservation.reservation_id,
        });
        setQuota(refund.quota_used_gb, refund.quota_limit_gb);
      } catch (refundError) {
        toast.error(`Kuota belum dikembalikan: ${messageOf(refundError)}`);
      }
    } finally {
      setBusyIds(previous => { const next = new Set(previous); next.delete(item.file_id); return next; });
    }
  }, [accountId, call, finish, setQuota, start]);

  if (!session || !user) return null;

  if (hidden) {
    return (
      <button type="button" className="fixed bottom-4 end-4 z-[500] rounded-full bg-app-accent px-4 py-2 text-xs font-semibold text-app-accent-contrast shadow-lg" onClick={() => setHidden(false)}>
        ← Kembali ke Indofile Cloud
      </button>
    );
  }

  const pendingCount = admin.upload_requests.filter(request => request.status === 'PENDING').length;
  const quotaPercent = user.quota_limit_gb > 0 ? Math.min(100, (user.quota_used_gb / user.quota_limit_gb) * 100) : 0;
  const unlimited = isAdmin && user.quota_limit_gb >= 100000;

  return (
    <div className="fixed inset-0 z-[500] flex bg-telegram-bg text-app-text">
      <aside className="flex w-72 shrink-0 flex-col justify-between overflow-y-auto border-e border-app-border bg-app-surface-raised p-4">
        <div>
          <div className="mb-4 flex items-center gap-3 border-b border-app-border pb-4">
            <div className={`flex h-9 w-9 items-center justify-center rounded-lg text-xs font-extrabold text-white ${isAdmin ? 'bg-violet-600' : 'bg-sky-600'}`}>IC</div>
            <div>
              <div className="text-sm font-bold">Indofile Cloud</div>
              <div className={`text-[11px] ${isAdmin ? 'text-violet-300' : 'text-emerald-400'}`}>{isAdmin ? '● Mode Administrator' : '● Server Terhubung'}</div>
            </div>
          </div>

          <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-app-text-tertiary">Katalog</div>
          <NavButton active={view === 'CATALOG'} onClick={() => setView('CATALOG')}>📁 Katalog File Server</NavButton>

          {!isAdmin && (
            <>
              <div className="mb-1 mt-4 text-[10px] font-bold uppercase tracking-wide text-sky-300">Kontribusi Member</div>
              <NavButton active={view === 'MEMBER_UPLOAD'} onClick={() => setView('MEMBER_UPLOAD')}>📤 Ajukan &amp; Upload File</NavButton>
            </>
          )}

          {isAdmin && (
            <>
              <div className="mb-1 mt-4 text-[10px] font-bold uppercase tracking-wide text-violet-300">Panel Admin</div>
              <NavButton active={view === 'ADMIN_UPLOAD'} onClick={() => setView('ADMIN_UPLOAD')}>⬆️ Upload Langsung ke Channel</NavButton>
              <NavButton active={view === 'ADMIN_APPROVAL'} onClick={() => setView('ADMIN_APPROVAL')} badge={pendingCount}>⏳ Persetujuan Upload Member</NavButton>
              <NavButton active={view === 'ADMIN_CATEGORIES'} onClick={() => setView('ADMIN_CATEGORIES')}>📁 Kelola Kategori &amp; Folder</NavButton>
              <NavButton active={view === 'ADMIN_MEMBERS'} onClick={() => setView('ADMIN_MEMBERS')}>👥 Kelola Member &amp; Kuota</NavButton>
              <button type="button" className={`${btnGhost} mt-3 w-full`} onClick={() => setHidden(true)}>Buka Telegram Drive (lanjutan)</button>
            </>
          )}
        </div>

        <div className="mt-6 rounded-xl border border-app-border bg-app-canvas p-3 text-[11px]">
          <div className="mb-2 flex items-center justify-between">
            <strong className="text-sm">{user.nama || user.username}</strong>
            <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${isAdmin ? 'bg-violet-500/20 text-violet-300' : 'bg-emerald-500/15 text-emerald-300'}`}>{user.role}</span>
          </div>
          <div className="text-app-text-secondary">Masa Aktif: <b className="text-app-text">{isAdmin ? 'Tanpa batas' : user.expired_date || '-'}</b></div>
          <div className="mb-2 text-app-text-secondary">HWID: <span className="font-mono text-sky-300">{isAdmin ? 'Bebas perangkat' : maskHwid(user.hwid)}</span></div>
          <div className="flex justify-between text-[10px] text-app-text-secondary">
            <span>Kuota Mingguan</span>
            <span>{unlimited ? `${formatGb(user.quota_used_gb)} / ∞` : `${formatGb(user.quota_used_gb)} / ${formatGb(user.quota_limit_gb)}`}</span>
          </div>
          <div className="my-1.5 h-1.5 overflow-hidden rounded bg-app-border"><div className="h-full bg-sky-500" style={{ width: `${unlimited ? 2 : quotaPercent}%` }} /></div>
          {!isAdmin && <div className="text-[10px] text-app-text-tertiary">Reset berikutnya: {user.next_reset_date}</div>}
          <button type="button" className="mt-3 w-full rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1.5 text-xs text-rose-300" onClick={logout}>Keluar Akun</button>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-app-border bg-app-surface-raised px-6 py-3">
          <div className="text-sm font-semibold">
            {{ CATALOG: 'Katalog File Server', MEMBER_UPLOAD: 'Ajukan & Upload File', ADMIN_UPLOAD: 'Upload Langsung (Admin)', ADMIN_APPROVAL: 'Persetujuan Upload Member', ADMIN_MEMBERS: 'Kelola Member & Kuota', ADMIN_CATEGORIES: 'Kelola Kategori & Folder' }[view]}
          </div>
          <div className="flex gap-2">
            <button type="button" className={btnGhost} onClick={() => void refreshCatalog().catch(error => toast.error(messageOf(error)))}>Segarkan Katalog</button>
            {!isAdmin && <button type="button" className={btnGhost} onClick={() => askAdmin(`Halo Admin Indofile Cloud, saya member (${user.username}) ingin request upload file firmware/dump: `)}>+ Request WA Admin</button>}
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-6">
          {view === 'CATALOG' && <CatalogView catalog={session.catalog} categories={session.categories} busyIds={busyIds} onDownload={item => void download(item)} />}
          {view === 'MEMBER_UPLOAD' && !isAdmin && (
            <MemberUploadView
              accountId={accountId}
              runUpload={runUpload}
              onAskAdmin={name => askAdmin(`Halo Admin Indofile Cloud, saya member ${user.username} (HWID: ${user.hwid}) mengajukan izin upload: *${name || 'File Firmware/Dump'}*. Mohon persetujuannya di Panel Admin.`)}
            />
          )}
          {view === 'ADMIN_UPLOAD' && isAdmin && <SafeView name="Upload Langsung"><AdminUploadView accountId={accountId} runUpload={runUpload} /></SafeView>}
          {view === 'ADMIN_APPROVAL' && isAdmin && <SafeView name="Persetujuan Upload"><AdminApprovalView requests={admin.upload_requests} loading={admin.loading} reload={admin.reload} /></SafeView>}
          {view === 'ADMIN_MEMBERS' && isAdmin && <SafeView name="Kelola Member"><AdminMembersView members={admin.members} loading={admin.loading} reload={admin.reload} /></SafeView>}
          {view === 'ADMIN_CATEGORIES' && isAdmin && <SafeView name="Kelola Kategori"><AdminCategoriesView /></SafeView>}
        </div>

        {rows.length > 0 && (
          <section className="max-h-52 overflow-y-auto border-t-2 border-app-accent bg-app-surface-raised px-6 py-3">
            <div className="mb-2 flex items-center justify-between text-xs">
              <strong>Transfer</strong>
              <button type="button" className="text-app-text-secondary underline" onClick={clearFinished}>Bersihkan yang selesai</button>
            </div>
            {rows.map(row => (
              <div key={row.id} className="mb-2 text-xs">
                <div className="flex justify-between gap-3">
                  <span className="truncate">{row.kind === 'download' ? '⬇' : '⬆'} {row.name}</span>
                  <span className={row.status === 'error' ? 'text-rose-300' : row.status === 'done' ? 'text-emerald-300' : 'text-app-text-secondary'}>
                    {row.status === 'running' ? `${row.percent}%` : row.status === 'done' ? 'Selesai' : 'Gagal'}
                  </span>
                </div>
                <div className="my-1 h-1.5 overflow-hidden rounded bg-app-border"><div className={`h-full ${row.status === 'error' ? 'bg-rose-500' : 'bg-emerald-500'}`} style={{ width: `${row.percent}%` }} /></div>
                {row.note && <div className="truncate text-[11px] text-app-text-secondary">{row.note}</div>}
              </div>
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
