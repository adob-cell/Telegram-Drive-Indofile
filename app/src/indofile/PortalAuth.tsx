import { useEffect, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { api, ApiError, message, openWhatsApp, toSession } from "./api";
import type { Session } from "./types";

const PLANS = ["Paket 3 Bulan (Rp 100.000)", "Paket 6 Bulan (Rp 180.000)", "Paket 1 Tahun VIP (Rp 300.000)"];

const FIELDS = [
  ["nama", "Nama Lengkap", "text"],
  ["konter", "Nama Konter / Bengkel", "text"],
  ["whatsapp", "No. WhatsApp", "tel"],
  ["kota", "Kota / Provinsi", "text"],
  ["telegram_user", "Username Telegram", "text"],
  ["username", "Username Login", "text"],
  ["password", "Password (min. 6 karakter)", "password"],
] as const;

export function PortalAuth({ notice, onLogin }: { notice?: string; onLogin: (session: Session) => void }) {
  const [tab, setTab] = useState<"login" | "register">("login");
  const [hwid, setHwid] = useState("");
  const [form, setForm] = useState<Record<string, string>>({ paket: PLANS[0] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [info, setInfo] = useState(notice ?? "");

  useEffect(() => {
    invoke<string>("get_machine_hwid").then(setHwid).catch(e => setError(new ApiError(message(e))));
  }, []);

  const field = (name: string) => ({
    value: form[name] ?? "",
    onChange: (e: { target: { value: string } }) => setForm(f => ({ ...f, [name]: e.target.value })),
  });

  const run = async (event: FormEvent, task: () => Promise<void>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setInfo("");
    try {
      await task();
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(message(e)));
    } finally {
      setBusy(false);
    }
  };

  const login = (event: FormEvent) =>
    run(event, async () => {
      const reply = await api("login", { username: form.username, password: form.password, hwid });
      onLogin(toSession(reply));
    });

  const register = (event: FormEvent) =>
    run(event, async () => {
      const reply = await api<{ admin_wa: string }>("register", { ...form, hwid });
      const text = [
        "*AKTIVASI MEMBER BARU — INDOFILE CLOUD*",
        `Nama Lengkap : ${form.nama}`,
        `Nama Konter  : ${form.konter}`,
        `Kota/Provinsi: ${form.kota}`,
        `No. WhatsApp : ${form.whatsapp}`,
        `Telegram     : ${form.telegram_user}`,
        `Username     : ${form.username}`,
        `Paket        : ${form.paket}`,
        `HWID PC      : ${hwid}`,
      ].join("\n");
      setTab("login");
      setInfo("Pendaftaran tersimpan (PENDING). Kirim pesan WhatsApp ke Admin untuk aktivasi.");
      if (reply.admin_wa) await openWhatsApp(reply.admin_wa, text);
    });

  return (
    <div className="ic-center">
      <div className="ic-card">
        <header className="ic-head">
          <div className="ic-logo">IC</div>
          <h1>Indofile Cloud</h1>
          <p className="ic-muted">Portal Firmware & Dump UFS/eMMC Teknisi</p>
        </header>
        <div className="ic-pad">
          <div className="ic-row ic-box">
            <div>
              <small className="ic-muted">Hardware ID PC ini</small>
              <div className="ic-mono">{hwid || "Membaca…"}</div>
            </div>
            <button type="button" className="ic-btn ghost" disabled={!hwid} onClick={() => void navigator.clipboard.writeText(hwid)}>
              Salin
            </button>
          </div>

          <div className="ic-tabs">
            <button type="button" className={tab === "login" ? "on" : ""} onClick={() => setTab("login")}>Masuk Member</button>
            <button type="button" className={tab === "register" ? "on" : ""} onClick={() => setTab("register")}>Daftar Member Baru</button>
          </div>

          {info && <div className="ic-alert ok">{info}</div>}
          {error && (
            <div className="ic-alert bad">
              {error.message}
              {error.adminWa && (
                <button
                  type="button"
                  className="ic-btn green block"
                  onClick={() =>
                    void openWhatsApp(
                      error.adminWa,
                      error.code === "HWID_MISMATCH"
                        ? `Halo Admin, mohon Reset HWID akun "${form.username}". HWID PC baru: ${hwid}`
                        : `Halo Admin, mohon aktivasi/perpanjang akun "${form.username}". HWID: ${hwid}`,
                    )
                  }
                >
                  {error.code === "HWID_MISMATCH" ? "Minta Reset HWID ke Admin (WA)" : "Hubungi Admin (WA)"}
                </button>
              )}
            </div>
          )}

          {tab === "login" ? (
            <form onSubmit={login}>
              <label>Username<input required {...field("username")} /></label>
              <label>Password<input required type="password" {...field("password")} /></label>
              <button className="ic-btn block" disabled={busy || !hwid}>{busy ? "Memeriksa…" : "Masuk"}</button>
            </form>
          ) : (
            <form onSubmit={register}>
              <div className="ic-grid">
                {FIELDS.map(([name, label, type]) => (
                  <label key={name}>{label}<input required type={type} minLength={name === "password" ? 6 : undefined} {...field(name)} /></label>
                ))}
                <label>
                  Pilihan Paket
                  <select {...field("paket")}>{PLANS.map(p => <option key={p}>{p}</option>)}</select>
                </label>
              </div>
              <button className="ic-btn green block" disabled={busy || !hwid}>{busy ? "Menyimpan…" : "Daftar & Kirim ke WA Admin"}</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
