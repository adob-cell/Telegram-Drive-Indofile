import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { api, message, toGb } from "./api";
import { categoryPath, childrenOf, parentsOf } from "./categories";
import { CategoryPicker } from "./CategoryPicker";
import { findFolder, missingFolderMessage, type useFolders } from "./folders";
import { pickFile, type PickedFile } from "./MemberUpload";
import type { CategoryNode, MemberRow, Session, UploadRequest } from "./types";
import { partsInfo, type Transfers } from "./useTransfers";

type Say = (text: string) => void;

type FolderApi = ReturnType<typeof useFolders>;

export function AdminUpload({ session, transfers, folderApi, say }: { session: Session; transfers: Transfers; folderApi: FolderApi; say: Say }) {
  const { categories, config } = session;
  const { folders, loading, reload, ensure } = folderApi;
  const [file, setFile] = useState<PickedFile | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [folderId, setFolderId] = useState("");

  // Channel awal: milik kategori -> channel utama -> satu-satunya channel yang ada.
  const suggested = useMemo(() => {
    const own = categories.find(c => c.category_id === category)?.channel_id;
    return findFolder(folders, own) ?? findFolder(folders, config.main_channel) ?? (folders.length === 1 ? folders[0] : undefined);
  }, [categories, category, folders, config.main_channel]);
  const suggestedId = suggested ? String(suggested.id) : "";
  // Hanya mengisi otomatis saat kategori/daftar channel berubah, supaya pilihan manual Admin tidak tertimpa.
  useEffect(() => {
    if (suggestedId) setFolderId(suggestedId);
  }, [suggestedId]);
  const chosenFolder = folders.some(f => String(f.id) === folderId) ? folderId : "";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file) return say("Pilih file dulu.");
    if (!category) return say("Pilih kategori dan sub-folder tujuan.");
    try {
      const fresh = await ensure();
      const target = fresh.find(f => String(f.id) === chosenFolder);
      if (!target) return say(missingFolderMessage(folderId, fresh, "admin"));
      await transfers.upload({
        path: file.path,
        fileName: file.name,
        sizeBytes: file.size,
        channel: target.id,
        then: { kind: "admin_upload", category, channel: target.id, fileName: title || file.name, sizeGb: toGb(file.size), partsInfo: partsInfo(file.size) },
      });
      say(`Upload ke "${target.name}" masuk antrean. Masuk katalog otomatis setelah selesai.`);
      setFile(null);
      setTitle("");
    } catch (e) {
      say(message(e));
    }
  };

  return (
    <form className="ic-panel" onSubmit={submit}>
      <h3>Upload Langsung ke Channel</h3>
      <div className="ic-row">
        <button
          type="button"
          className="ic-btn ghost"
          onClick={() => void pickFile().then(f => { if (f) { setFile(f); setTitle(f.name); } }).catch(e => say(message(e)))}
        >
          Pilih File
        </button>
        <span className="ic-grow">{file ? `${file.name} (${toGb(file.size)} GB)` : "Belum ada file (>2 GB dipecah otomatis)"}</span>
      </div>
      <label>Nama di katalog<input required value={title} onChange={e => setTitle(e.target.value)} /></label>
      <CategoryPicker categories={categories} value={category} onChange={setCategory} />
      <label>
        Channel Penyimpanan Telegram
        <div className="ic-row">
          <select className="ic-grow" value={chosenFolder} onChange={e => setFolderId(e.target.value)}>
            <option value="">{loading ? "Membaca channel…" : "— pilih channel —"}</option>
            {folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <button type="button" className="ic-btn ghost" onClick={() => void reload()}>Muat ulang</button>
        </div>
      </label>
      {!loading && !folders.length && <p className="ic-muted">Belum ada channel [TD] di akun Telegram ini. Buat folder baru di Telegram Drive (nama berakhiran [TD]) lalu klik Muat ulang.</p>}
      <button className="ic-btn purple block" disabled={!file || !category || !chosenFolder}>Upload & Terbitkan</button>
    </form>
  );
}

function useDashboard(token: string, say: Say) {
  const [data, setData] = useState<{ members: MemberRow[]; upload_requests: UploadRequest[] }>({ members: [], upload_requests: [] });
  const load = useCallback(() => {
    api<typeof data>("admin_get_dashboard", { token }).then(setData).catch(e => say(message(e)));
  }, [token, say]);
  useEffect(load, [load]);
  const run = async (action: string, body: Record<string, unknown>) => {
    try {
      await api(action, { token, ...body });
      say("Tersimpan.");
      load();
    } catch (e) {
      say(message(e));
    }
  };
  return { ...data, load, run };
}

export function AdminApproval({ session, say }: { session: Session; say: Say }) {
  const { upload_requests, load, run } = useDashboard(session.token, say);
  return (
    <>
      <button type="button" className="ic-btn ghost" onClick={load}>Segarkan</button>
      <table>
        <thead><tr><th>Member</th><th>File</th><th>Kategori</th><th>Status</th><th /></tr></thead>
        <tbody>
          {upload_requests.map(r => (
            <tr key={r.request_id}>
              <td>{r.username}<div className="ic-mono ic-muted">{r.hwid}</div></td>
              <td>{r.nama_file}<div className="ic-muted">{r.ukuran_gb} GB · {r.tanggal}</div></td>
              <td>{categoryPath(session.categories, r.kategori)}</td>
              <td><span className={`ic-pill ${r.status}`}>{r.status}</span></td>
              <td className="ic-actions">
                {r.status === "PENDING" && (
                  <>
                    <button type="button" className="ic-btn green" onClick={() => void run("admin_approve_upload", { request_id: r.request_id })}>Approve</button>
                    <button type="button" className="ic-btn red" onClick={() => void run("admin_reject_upload", { request_id: r.request_id })}>Reject</button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function MemberEditor({ member, run }: { member: MemberRow; run: (body: Record<string, unknown>) => void }) {
  const [expired, setExpired] = useState(member.expired_date);
  const [limit, setLimit] = useState(String(member.quota_limit_gb));
  useEffect(() => {
    setExpired(member.expired_date);
    setLimit(String(member.quota_limit_gb));
  }, [member.expired_date, member.quota_limit_gb]);
  const send = (body: Record<string, unknown>) => run({ target_username: member.username, ...body });
  const active = member.status === "ACTIVE";
  return (
    <tr>
      <td>{member.username}<div className="ic-muted">{member.nama} · {member.konter}</div><div className="ic-muted">{member.whatsapp} · {member.paket}</div></td>
      <td><span className={`ic-pill ${member.status}`}>{member.status}</span></td>
      <td><input type="date" value={expired} onChange={e => setExpired(e.target.value)} /></td>
      <td>{member.quota_used_gb} / <input className="ic-small" type="number" min="0" value={limit} onChange={e => setLimit(e.target.value)} /> GB</td>
      <td className="ic-mono">{member.hwid || "-"}</td>
      <td className="ic-actions">
        <button type="button" className="ic-btn" onClick={() => send({ expired_date: expired, quota_limit_gb: Number(limit) })}>Simpan</button>
        <button type="button" className={`ic-btn ${active ? "red" : "green"}`} disabled={member.role === "ADMIN"} onClick={() => send({ status: active ? "SUSPENDED" : "ACTIVE" })}>
          {active ? "Nonaktifkan" : "Aktifkan"}
        </button>
        <button type="button" className="ic-btn ghost" onClick={() => send({ reset_hwid: true })}>Reset HWID</button>
        <button type="button" className="ic-btn ghost" onClick={() => send({ reset_quota_used: true })}>Reset Kuota</button>
      </td>
    </tr>
  );
}

export function AdminMembers({ session, say }: { session: Session; say: Say }) {
  const { members, load, run } = useDashboard(session.token, say);
  return (
    <>
      <button type="button" className="ic-btn ghost" onClick={load}>Segarkan</button>
      <p className="ic-muted">Isi Masa Aktif lalu klik Simpan sebelum mengaktifkan member baru.</p>
      <table>
        <thead><tr><th>Member</th><th>Status</th><th>Masa Aktif</th><th>Kuota</th><th>HWID</th><th /></tr></thead>
        <tbody>{members.map(m => <MemberEditor key={m.username} member={m} run={body => void run("admin_update_member", body)} />)}</tbody>
      </table>
    </>
  );
}

export function AdminCategories({ session, folderApi, onChanged, say }: { session: Session; folderApi: FolderApi; onChanged: () => void; say: Say }) {
  const { token, categories } = session;
  const { folders } = folderApi;
  const [parentName, setParentName] = useState("");
  const [parentChannel, setParentChannel] = useState("");
  const [subParent, setSubParent] = useState("");
  const [subName, setSubName] = useState("");
  const [subChannel, setSubChannel] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async (action: string, body: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try {
      await api(action, { token, ...body });
      say(ok);
      onChanged();
      return true;
    } catch (e) {
      say(message(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const channelSelect = (value: string, set: (v: string) => void) => (
    <select value={value} onChange={e => set(e.target.value)}>
      <option value="">Channel: ikut pengaturan umum</option>
      {folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
    </select>
  );

  const label = (node: CategoryNode) => {
    const own = folders.find(f => String(f.id) === node.channel_id)?.name;
    return node.channel_id ? ` · channel: ${own ?? node.channel_id}` : "";
  };

  return (
    <>
      <form className="ic-panel" onSubmit={async e => { e.preventDefault(); if (await send("admin_create_category", { nama_folder: parentName, channel_id: parentChannel }, "Kategori induk dibuat.")) { setParentName(""); setParentChannel(""); } }}>
        <h3>Buat Kategori Induk</h3>
        <div className="ic-row">
          <input className="ic-grow" required maxLength={60} placeholder="mis. Android File, Dump, Skematik" value={parentName} onChange={e => setParentName(e.target.value)} />
          {channelSelect(parentChannel, setParentChannel)}
          <button className="ic-btn green" disabled={busy}>Tambah</button>
        </div>
      </form>

      <form className="ic-panel" onSubmit={async e => { e.preventDefault(); if (await send("admin_create_category", { parent_id: subParent, nama_folder: subName, channel_id: subChannel }, "Sub-folder dibuat.")) { setSubName(""); setSubChannel(""); } }}>
        <h3>Buat Sub-Folder Brand</h3>
        <div className="ic-row">
          <select required value={subParent} onChange={e => setSubParent(e.target.value)}>
            <option value="">— pilih induk —</option>
            {parentsOf(categories).map(c => <option key={c.category_id} value={c.category_id}>{c.nama_folder}</option>)}
          </select>
          <input className="ic-grow" required maxLength={60} placeholder="mis. Oppo, Vivo, Samsung" value={subName} onChange={e => setSubName(e.target.value)} />
          {channelSelect(subChannel, setSubChannel)}
          <button className="ic-btn green" disabled={busy || !subParent}>Tambah</button>
        </div>
      </form>

      <div className="ic-panel">
        <h3>Pohon Kategori</h3>
        {!categories.length && <p className="ic-muted">Belum ada kategori.</p>}
        {parentsOf(categories).map(parent => (
          <div key={parent.category_id} className="ic-tree-block">
            <div className="ic-row">
              <strong className="ic-grow">📁 {parent.nama_folder}<span className="ic-muted">{label(parent)}</span></strong>
              <button type="button" className="ic-btn red" disabled={busy} onClick={() => { if (window.confirm(`Hapus kategori "${parent.nama_folder}"?`)) void send("admin_delete_category", { category_id: parent.category_id }, "Kategori dihapus."); }}>Hapus</button>
            </div>
            {childrenOf(categories, parent.category_id).map(child => (
              <div key={child.category_id} className="ic-row ic-tree-child">
                <span className="ic-grow">📂 {child.nama_folder}<span className="ic-muted">{label(child)}</span></span>
                <button type="button" className="ic-btn red" disabled={busy} onClick={() => { if (window.confirm(`Hapus sub-folder "${child.nama_folder}"?`)) void send("admin_delete_category", { category_id: child.category_id }, "Sub-folder dihapus."); }}>Hapus</button>
              </div>
            ))}
          </div>
        ))}
        <p className="ic-muted">Folder yang masih berisi file atau sub-folder tidak bisa dihapus.</p>
      </div>
    </>
  );
}

/** Pilih channel penyimpanan dari daftar asli, bukan mengetik ID (sumber error "Folder/Chat … not found"). */
export function AdminChannels({ session, folderApi, onChanged, say }: { session: Session; folderApi: FolderApi; onChanged: () => void; say: Say }) {
  const { token, config } = session;
  const { folders, loading, reload } = folderApi;
  const [main, setMain] = useState(config.main_channel);
  const [member, setMember] = useState(config.upload_member_channel);
  useEffect(() => {
    setMain(config.main_channel);
    setMember(config.upload_member_channel);
  }, [config.main_channel, config.upload_member_channel]);

  const option = (value: string) => (value && !findFolder(folders, value) ? <option value={value}>{`ID ${value} (tidak terlihat di akun ini)`}</option> : null);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await api("admin_update_settings", { token, MAIN_STORAGE_CHANNEL: main, CHANNEL_UPLOAD_MEMBER: member });
      say("Pengaturan channel tersimpan.");
      onChanged();
    } catch (e) {
      say(message(e));
    }
  };

  return (
    <form className="ic-panel" onSubmit={save}>
      <h3>Pengaturan Channel</h3>
      <p className="ic-muted">Daftar di bawah dibaca langsung dari akun Telegram ini, jadi ID selalu benar.</p>
      <label>
        Channel penyimpanan utama
        <select value={main} onChange={e => setMain(e.target.value)}>
          <option value="">— belum dipilih —</option>
          {option(main)}
          {folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </label>
      <label>
        Channel/grup untuk upload member
        <select value={member} onChange={e => setMember(e.target.value)}>
          <option value="">— ikut channel kategori / utama —</option>
          {option(member)}
          {folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </label>
      <p className="ic-muted">Member hanya bisa mengunggah ke channel yang mengizinkan anggota mengirim pesan (grup/supergrup [TD]), dan harus sudah bergabung di dalamnya.</p>
      <div className="ic-row">
        <button type="button" className="ic-btn ghost" onClick={() => void reload()}>{loading ? "Membaca…" : "Muat ulang channel"}</button>
        <button className="ic-btn green">Simpan</button>
      </div>
    </form>
  );
}
