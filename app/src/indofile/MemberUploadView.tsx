import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { type Category } from './config';
import { CategoryPicker } from './CategoryPicker';
import { categoryLabel, channelForCategory } from './categories';
import { formatGb, parseSizeToGb, type UploadRequest } from './api';
import { usePortal } from './PortalContext';
import { pickLocalFile, uploadToChannel, type PickedFile } from './transfers';
import { btnGhost, btnGreen, btnPrimary, card, inputClass, messageOf, pillClass, td, th } from './ui';

const pathKey = (requestId: string) => `indofile.upload-path.${requestId}`;

function rememberPath(requestId: string, path: string) {
  try { localStorage.setItem(pathKey(requestId), path); } catch { /* storage unavailable */ }
}
function recallPath(requestId: string): string | null {
  try { return localStorage.getItem(pathKey(requestId)); } catch { return null; }
}

interface UploadActions {
  accountId: string | null;
  runUpload: (name: string, job: (transferId: string) => Promise<void>) => Promise<void>;
  onAskAdmin: (fileName: string) => void;
}

export function MemberUploadView({ accountId, runUpload, onAskAdmin }: UploadActions) {
  const { call, session, refreshCatalog } = usePortal();
  const [requests, setRequests] = useState<UploadRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [picked, setPicked] = useState<PickedFile | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Category>('');
  const [size, setSize] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const reply = await call<{ uploads: UploadRequest[] }>('my_uploads');
      setRequests(reply.uploads ?? []);
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setLoading(false);
    }
  }, [call]);

  useEffect(() => { void load(); }, [load]);

  const choose = async () => {
    try {
      const file = await pickLocalFile();
      if (!file) return;
      setPicked(file);
      setName(file.name);
      setSize(`${file.sizeGb} GB`);
    } catch (error) {
      toast.error(messageOf(error));
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const sizeGb = parseSizeToGb(size);
    if (!picked) { toast.error('Pilih file dari PC terlebih dahulu.'); return; }
    if (!category) { toast.error('Pilih kategori tujuan terlebih dahulu.'); return; }
    if (!Number.isFinite(sizeGb) || sizeGb <= 0) { toast.error('Ukuran file tidak valid. Contoh: 2.45 GB'); return; }
    setBusy('submit');
    try {
      const reply = await call<{ request_id: string }>('request_upload', { file_name: name.trim(), category, size_gb: sizeGb });
      rememberPath(reply.request_id, picked.path);
      toast.success('Pengajuan terkirim. Tunggu persetujuan Admin.');
      setPicked(null); setName(''); setSize('');
      await load();
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setBusy(null);
    }
  };

  const start = async (request: UploadRequest) => {
    let path = recallPath(request.request_id);
    let sizeGb = request.ukuran_gb;
    if (!path) {
      const file = await pickLocalFile().catch(() => null);
      if (!file) return;
      path = file.path;
      sizeGb = file.sizeGb || sizeGb;
    }
    const channelId = channelForCategory(request.kategori, session?.categories ?? [], session?.serverConfig.channels ?? {});
    if (!channelId) { toast.error('Channel kategori ini belum diatur di server.'); return; }
    setBusy(request.request_id);
    try {
      await runUpload(request.nama_file, async transferId => {
        const outcome = await uploadToChannel({ accountId, channelId, path: path!, sizeGb, transferId });
        const reply = await call<{ catalog: never[] }>('complete_member_upload', {
          request_id: request.request_id,
          channel_id: channelId,
          message_id: outcome.messageId,
          parts_info: outcome.partsInfo,
        });
        await refreshCatalog(reply.catalog);
      });
      await load();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <form className={card} onSubmit={submit}>
        <h3 className="text-sm font-bold">📤 Ajukan &amp; Upload File Kontribusi</h3>
        <p className="mb-4 mt-1 text-xs text-app-text-secondary">Pilih file, kirim pengajuan, lalu tunggu persetujuan Admin. Setelah disetujui tombol <b>Mulai Upload</b> aktif.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs">Nama File
            <input className={`${inputClass} mt-1`} value={name} onChange={e => setName(e.target.value)} required placeholder="Vivo_Y21_PD2139F_Dump_UFS.rar" />
          </label>
          <div className="block text-xs"><CategoryPicker categories={session?.categories ?? []} value={category} onChange={setCategory} /></div>
          <label className="block text-xs">Ukuran File
            <input className={`${inputClass} mt-1`} value={size} onChange={e => setSize(e.target.value)} required placeholder="2.45 GB" />
          </label>
          <div className="block text-xs">File dari PC
            <button type="button" className={`${btnGhost} mt-1 block w-full truncate text-left`} onClick={() => void choose()}>
              {picked ? picked.path : 'Pilih file…'}
            </button>
          </div>
        </div>
        <div className="mt-4 flex gap-2">
          <button type="submit" className={btnPrimary} disabled={busy === 'submit'}>Ajukan Izin Upload ke Admin</button>
          <button type="button" className={btnGhost} onClick={() => onAskAdmin(name)}>Konfirmasi via WA Admin</button>
        </div>
      </form>

      <div className={`${card} overflow-x-auto p-0`}>
        <div className="flex items-center justify-between px-5 py-3">
          <h3 className="text-sm font-bold">Status Pengajuan Upload Saya</h3>
          <button type="button" className={btnGhost} onClick={() => void load()} disabled={loading}>{loading ? 'Memuat…' : 'Segarkan'}</button>
        </div>
        <table className="w-full min-w-[640px] border-collapse">
          <thead><tr><th className={th}>Nama File</th><th className={th}>Kategori</th><th className={th}>Ukuran</th><th className={th}>Status</th><th className={`${th} text-right`}>Tindakan</th></tr></thead>
          <tbody>
            {requests.length === 0 && <tr><td className={`${td} text-center text-app-text-secondary`} colSpan={5}>Belum ada pengajuan.</td></tr>}
            {requests.map(request => (
              <tr key={request.request_id}>
                <td className={`${td} font-semibold`}>{request.nama_file}</td>
                <td className={td}>{categoryLabel(request.kategori, session?.categories ?? [])}</td>
                <td className={td}>{formatGb(request.ukuran_gb)}</td>
                <td className={td}><span className={pillClass(request.status)}>{request.status}</span></td>
                <td className={`${td} text-right`}>
                  {request.status === 'APPROVED'
                    ? <button type="button" className={btnGreen} disabled={busy === request.request_id} onClick={() => void start(request)}>🚀 Mulai Upload</button>
                    : request.status === 'PENDING'
                      ? <button type="button" className={btnGhost} onClick={() => onAskAdmin(request.nama_file)}>Ingatkan Admin (WA)</button>
                      : <span className="text-xs text-app-text-secondary">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
