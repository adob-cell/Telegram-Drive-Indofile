import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { api, ApiError, message, openWhatsApp, toSession } from "./api";
import { AdminApproval, AdminCategories, AdminChannels, AdminMembers, AdminUpload } from "./AdminPanels";
import { categoryPath, childrenOf, countFiles, parentsOf, scopeIds } from "./categories";
import { findFolder, missingFolderMessage, useFolders } from "./folders";
import { MemberUpload } from "./MemberUpload";
import type { CatalogFile, Session } from "./types";
import { useTransfers } from "./useTransfers";

type View = "catalog" | "member_upload" | "admin_upload" | "admin_approval" | "admin_members" | "admin_categories" | "admin_channels";

interface Props {
  session: Session;
  onSession: (session: Session) => void;
  onLogout: (notice?: string) => void;
}

export function Dashboard({ session, onSession, onLogout }: Props) {
  const [view, setView] = useState<View>("catalog");
  const [category, setCategory] = useState("ALL");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState("");
  const [toast, setToast] = useState("");
  const [starting, setStarting] = useState("");
  const { user, token } = session;
  const isAdmin = user.role === "ADMIN";
  const say = useCallback((text: string) => setToast(text), []);

  const refresh = useCallback(() => {
    api("me", { token })
      .then(reply => onSession(toSession(reply)))
      .catch(e => {
        if (e instanceof ApiError && e.code === "SESSION_EXPIRED") onLogout(e.message);
        else say(message(e));
      });
  }, [token, onSession, onLogout, say]);

  useEffect(() => {
    const timer = window.setInterval(refresh, 120_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const transfers = useTransfers(session, refresh, say);
  const folderApi = useFolders(say);

  const download = async (file: CatalogFile) => {
    setStarting(file.file_id);
    try {
      // Pastikan channel file ini terlihat di akun Telegram SEBELUM kuota dipesan.
      const list = await folderApi.ensure();
      const folder = findFolder(list, file.channel_id);
      if (!folder) throw new Error(missingFolderMessage(file.channel_id, list, "member"));
      await transfers.download(file, folder.id);
      say("Unduhan dimulai. File disimpan ke folder Downloads.");
    } catch (e) {
      say(message(e));
    } finally {
      setStarting("");
    }
  };

  const unlink = async () => {
    try {
      await invoke("cmd_logout");
      onLogout("Akun Telegram di PC ini sudah diputus.");
    } catch (e) {
      say(message(e));
    }
  };

  const nav = (target: View, label: string) => (
    <button type="button" className={`ic-nav ${view === target ? "on" : ""}`} onClick={() => setView(target)}>{label}</button>
  );

  const scope = category === "ALL" ? null : scopeIds(session.categories, category);
  const files = session.catalog.filter(
    f => (!scope || scope.has(f.kategori)) && `${f.nama_file} ${categoryPath(session.categories, f.kategori)}`.toLowerCase().includes(query.toLowerCase()),
  );
  const percent = user.quota_limit_gb ? Math.min(100, (user.quota_used_gb / user.quota_limit_gb) * 100) : 0;

  return (
    <div className="ic-app">
      <aside>
        <h2>Indofile Cloud</h2>
        {isAdmin ? (
          <>
            <small>PANEL ADMIN</small>
            {nav("admin_upload", "Upload Langsung")}
            {nav("admin_approval", "Persetujuan Upload")}
            {nav("admin_categories", "Kelola Kategori & Folder")}
            {nav("admin_channels", "Pengaturan Channel")}
            {nav("admin_members", "Kelola Member")}
          </>
        ) : (
          <>
            <small>KONTRIBUSI</small>
            {nav("member_upload", "Ajukan & Upload File")}
          </>
        )}
        <small>KATALOG</small>
        <button type="button" className={`ic-nav ${view === "catalog" && category === "ALL" ? "on" : ""}`} onClick={() => { setCategory("ALL"); setView("catalog"); }}>
          Semua File<span>{session.catalog.length}</span>
        </button>
        {parentsOf(session.categories).map(parent => {
          const kids = childrenOf(session.categories, parent.category_id);
          const expanded = open[parent.category_id] ?? false;
          return (
            <div key={parent.category_id}>
              <button
                type="button"
                className={`ic-nav ${view === "catalog" && category === parent.category_id ? "on" : ""}`}
                onClick={() => {
                  setCategory(parent.category_id);
                  setView("catalog");
                  if (kids.length) setOpen(current => ({ ...current, [parent.category_id]: !expanded }));
                }}
              >
                {kids.length ? (expanded ? "▾ " : "▸ ") : ""}📁 {parent.nama_folder}
                <span>{countFiles(session.categories, session.catalog, parent.category_id)}</span>
              </button>
              {expanded && kids.map(child => (
                <button
                  type="button"
                  key={child.category_id}
                  className={`ic-nav ic-sub ${view === "catalog" && category === child.category_id ? "on" : ""}`}
                  onClick={() => { setCategory(child.category_id); setView("catalog"); }}
                >
                  📂 {child.nama_folder}
                  <span>{countFiles(session.categories, session.catalog, child.category_id)}</span>
                </button>
              ))}
            </div>
          );
        })}
        <div className="ic-box ic-account">
          <div className="ic-row"><strong className="ic-grow">{user.nama}</strong><span className="ic-pill ACTIVE">{user.role}</span></div>
          <div>Masa aktif: {user.expired_date || "-"}</div>
          <div className="ic-mono">{user.hwid}</div>
          <div>Kuota mingguan: {user.quota_used_gb} / {user.quota_limit_gb} GB</div>
          <div className="ic-bar"><i style={{ width: `${percent}%` }} /></div>
          <div className="ic-muted">Reset: {user.next_reset_date}</div>
          <button type="button" className="ic-btn ghost block" onClick={() => onLogout()}>Keluar</button>
          <button type="button" className="ic-btn ghost block" onClick={() => void unlink()}>Putuskan Telegram</button>
        </div>
      </aside>

      <main>
        <div className="ic-row ic-top">
          <input className="ic-grow" placeholder="Cari tipe HP, seri UFS, dump, firmware…" value={query} onChange={e => { setQuery(e.target.value); setView("catalog"); }} />
          <button type="button" className="ic-btn ghost" onClick={refresh}>Segarkan</button>
          {!isAdmin && (
            <button type="button" className="ic-btn green" onClick={() => void openWhatsApp(session.config.admin_wa, `Halo Admin, saya ${user.username} ingin request file: `)}>
              Request via WA
            </button>
          )}
        </div>
        {toast && <div className="ic-alert ok ic-row"><span className="ic-grow">{toast}</span><button type="button" className="ic-btn ghost" onClick={() => setToast("")}>Tutup</button></div>}

        <section>
          {view === "catalog" && (
            <table>
              <thead><tr><th>Nama File</th><th>Kategori</th><th>Kontributor</th><th>Ukuran</th><th /></tr></thead>
              <tbody>
                {files.map(f => (
                  <tr key={f.file_id}>
                    <td>{f.nama_file}<div className="ic-muted">{f.tanggal} · {f.struktur_part}</div></td>
                    <td>{categoryPath(session.categories, f.kategori)}</td>
                    <td>{f.kontributor}</td>
                    <td>{f.ukuran_gb} GB</td>
                    <td className="ic-actions">
                      <button type="button" className="ic-btn" disabled={!!starting} onClick={() => void download(f)}>
                        {starting === f.file_id ? "…" : "Download"}
                      </button>
                    </td>
                  </tr>
                ))}
                {!files.length && <tr><td colSpan={5} className="ic-muted">Belum ada file.</td></tr>}
              </tbody>
            </table>
          )}
          {view === "member_upload" && !isAdmin && <MemberUpload session={session} transfers={transfers} folderApi={folderApi} say={say} />}
          {view === "admin_upload" && isAdmin && <AdminUpload session={session} transfers={transfers} folderApi={folderApi} say={say} />}
          {view === "admin_categories" && isAdmin && <AdminCategories session={session} folderApi={folderApi} onChanged={refresh} say={say} />}
          {view === "admin_channels" && isAdmin && <AdminChannels session={session} folderApi={folderApi} onChanged={refresh} say={say} />}
          {view === "admin_approval" && isAdmin && <AdminApproval session={session} say={say} />}
          {view === "admin_members" && isAdmin && <AdminMembers session={session} say={say} />}
        </section>

        {transfers.jobs.length > 0 && (
          <footer>
            <div className="ic-row">
              <strong className="ic-grow">Transfer</strong>
              <button type="button" className="ic-btn ghost" onClick={() => void transfers.clear().catch(e => say(message(e)))}>Bersihkan</button>
            </div>
            {transfers.jobs.map(job => {
              const finished = job.status === "completed" || job.status === "cancelled";
              return (
                <div key={job.id} className="ic-job">
                  <div className="ic-row">
                    <span className="ic-grow">{job.direction === "upload" ? "↑" : "↓"} {job.filename}</span>
                    <span className="ic-muted">{job.status} {job.progress}%</span>
                    {job.status === "paused" && <button type="button" className="ic-btn ghost" onClick={() => void transfers.act("resume", job)}>Lanjut</button>}
                    {job.status === "failed" && job.direction === "upload" && <button type="button" className="ic-btn ghost" onClick={() => void transfers.act("retry", job)}>Coba lagi</button>}
                    {!finished && <button type="button" className="ic-btn red" onClick={() => void transfers.act("cancel", job)}>Batal</button>}
                  </div>
                  <div className="ic-bar"><i style={{ width: `${job.progress}%` }} /></div>
                  {job.error && !finished && <div className="ic-muted">{job.error}</div>}
                </div>
              );
            })}
          </footer>
        )}
      </main>
    </div>
  );
}
