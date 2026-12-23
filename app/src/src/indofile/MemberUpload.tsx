import { useCallback, useEffect, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { api, message, openWhatsApp, toGb } from "./api";
import { categoryPath } from "./categories";
import { CategoryPicker } from "./CategoryPicker";
import { findFolder, missingFolderMessage, type useFolders } from "./folders";
import type { Session, UploadRequest } from "./types";
import { partsInfo, type Transfers } from "./useTransfers";

export interface PickedFile {
  path: string;
  name: string;
  size: number;
}

export async function pickFile(): Promise<PickedFile | null> {
  const path = await open({ multiple: false, directory: false });
  if (typeof path !== "string") return null;
  const info = await invoke<{ name: string; size: number }>("indofile_file_info", { path });
  return { path, ...info };
}

export function MemberUpload({ session, transfers, folderApi, say }: { session: Session; transfers: Transfers; folderApi: ReturnType<typeof useFolders>; say: (t: string) => void }) {
  const [file, setFile] = useState<PickedFile | null>(null);
  const [category, setCategory] = useState("");
  const [requests, setRequests] = useState<UploadRequest[]>([]);
  const [busy, setBusy] = useState(false);
  const token = session.token;

  const load = useCallback(() => {
    api<{ uploads: UploadRequest[] }>("my_uploads", { token }).then(r => setRequests(r.uploads)).catch(e => say(message(e)));
  }, [token, say]);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file) return say("Pilih file dulu.");
    if (!category) return say("Pilih kategori dan sub-folder tujuan.");
    setBusy(true);
    try {
      await api("request_upload", { token, file_name: file.name, category, size_gb: toGb(file.size) });
      say("Pengajuan terkirim. Tunggu persetujuan Admin.");
      setFile(null);
      load();
    } catch (e) {
      say(message(e));
    } finally {
      setBusy(false);
    }
  };

  const start = async (request: UploadRequest) => {
    setBusy(true);
    try {
      // Cek ulang status di server sebelum mengunggah.
      const fresh = await api<{ uploads: UploadRequest[] }>("my_uploads", { token });
      if (fresh.uploads.find(r => r.request_id === request.request_id)?.status !== "APPROVED") {
        throw new Error("Pengajuan belum/tidak lagi disetujui.");
      }
      const picked = await pickFile();
      if (!picked) return;
      if (picked.name !== request.nama_file || Math.abs(toGb(picked.size) - request.ukuran_gb) > 0.002) {
        throw new Error(`Pilih file yang sama dengan yang diajukan: ${request.nama_file}`);
      }
      // Urutan sama dengan server: pengaturan Admin -> channel kategori -> channel utama.
      const configured =
        session.config.upload_member_channel ||
        session.categories.find(c => c.category_id === request.kategori)?.channel_id ||
        session.config.main_channel;
      const folders = await folderApi.ensure();
      const folder = findFolder(folders, configured);
      if (!folder) throw new Error(missingFolderMessage(configured, folders, "member"));
      await transfers.upload({
        path: picked.path,
        fileName: picked.name,
        sizeBytes: picked.size,
        channel: folder.id,
        then: { kind: "member_upload", requestId: request.request_id, partsInfo: partsInfo(picked.size) },
      });
      say("Upload masuk antrean.");
    } catch (e) {
      say(message(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <form className="ic-panel" onSubmit={submit}>
        <h3>Ajukan Upload File</h3>
        <div className="ic-row">
          <button type="button" className="ic-btn ghost" onClick={() => void pickFile().then(f => f && setFile(f)).catch(e => say(message(e)))}>
            Pilih File
          </button>
          <span className="ic-grow">{file ? `${file.name} (${toGb(file.size)} GB)` : "Belum ada file"}</span>
        </div>
        <CategoryPicker categories={session.categories} value={category} onChange={setCategory} />
        <button className="ic-btn green" disabled={busy || !file || !category}>Ajukan ke Admin</button>
      </form>
      <table>
        <thead><tr><th>Nama File</th><th>Kategori</th><th>Ukuran</th><th>Status</th><th /></tr></thead>
        <tbody>
          {requests.map(r => (
            <tr key={r.request_id}>
              <td>{r.nama_file}</td>
              <td>{categoryPath(session.categories, r.kategori)}</td>
              <td>{r.ukuran_gb} GB</td>
              <td><span className={`ic-pill ${r.status}`}>{r.status}</span></td>
              <td className="ic-actions">
                <button
                  type="button"
                  className="ic-btn"
                  disabled={busy || r.status !== "APPROVED" || transfers.isPending(r.request_id)}
                  onClick={() => void start(r)}
                >
                  Mulai Upload
                </button>
                {r.status === "PENDING" && (
                  <button type="button" className="ic-btn ghost" onClick={() => void openWhatsApp(session.config.admin_wa, `Halo Admin, mohon setujui upload "${r.nama_file}" (${r.request_id}).`)}>
                    Ingatkan (WA)
                  </button>
                )}
              </td>
            </tr>
          ))}
          {!requests.length && <tr><td colSpan={5} className="ic-muted">Belum ada pengajuan.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
