import { useEffect, useRef, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { QRCodeSVG } from "qrcode.react";
import { message } from "./api";
import type { Session } from "./types";

type QrReply = { status: string; url?: string; attempt?: number };

/** Sekali per PC: member menautkan akun Telegram-nya sendiri. API ID/Hash dari server. */
export function TelegramLink({ session, onDone, onCancel }: { session: Session; onDone: () => void; onCancel: () => void }) {
  const [step, setStep] = useState<"phone" | "code" | "password" | "qr">("phone");
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [qrUrl, setQrUrl] = useState("");
  const done = useRef(onDone);
  done.current = onDone;
  const apiId = Number(session.config.api_id);
  const apiHash = session.config.api_hash;

  useEffect(() => {
    if (step !== "qr") return;
    let stopped = false;
    let timer: number | undefined;
    let attempt: number | undefined;
    const handle = (reply: QrReply) => {
      if (stopped) return;
      attempt = reply.attempt ?? attempt;
      if (reply.status === "authorized") return done.current();
      if (reply.status === "password_required") return setStep("password");
      if (reply.status === "expired") return setError("QR kedaluwarsa. Klik Kembali lalu coba lagi.");
      if (reply.url) setQrUrl(reply.url);
      timer = window.setTimeout(() => {
        invoke<QrReply>("cmd_auth_qr_poll", { apiId, apiHash, attempt }).then(handle).catch(e => !stopped && setError(message(e)));
      }, 3000);
    };
    invoke<QrReply>("cmd_auth_qr_login", { apiId, apiHash }).then(handle).catch(e => !stopped && setError(message(e)));
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [step, apiId, apiHash]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (step === "phone") {
        const reply = await invoke<{ status: string }>("cmd_auth_request_code", { phone: value, apiId, apiHash });
        if (reply.status === "authorized") return done.current();
        setStep(reply.status === "qr_recommended" ? "qr" : "code");
      } else {
        const reply = await invoke<{ success: boolean; next_step?: string }>(
          step === "code" ? "cmd_auth_sign_in" : "cmd_auth_check_password",
          step === "code" ? { code: value } : { password: value },
        );
        if (reply.success) return done.current();
        if (reply.next_step === "password") setStep("password");
        else setError("Verifikasi gagal.");
      }
      setValue("");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const labels = { phone: "Nomor Telegram (contoh +628123456789)", code: "Kode yang dikirim Telegram", password: "Password verifikasi 2 langkah", qr: "" };

  return (
    <div className="ic-center">
      <div className="ic-card ic-pad">
        <h2>Tautkan akun Telegram</h2>
        <p className="ic-muted">Cukup sekali di PC ini, agar file bisa ditarik langsung dari server.</p>
        {error && <div className="ic-alert bad">{error}</div>}
        {step === "qr" ? (
          <div className="ic-qr">
            {qrUrl ? <QRCodeSVG value={qrUrl} size={220} includeMargin /> : <p>Membuat QR…</p>}
            <p className="ic-muted">Telegram di HP → Setelan → Perangkat → Tautkan Perangkat.</p>
          </div>
        ) : (
          <form onSubmit={submit}>
            <label>
              {labels[step]}
              <input required autoFocus type={step === "password" ? "password" : "text"} value={value} onChange={e => setValue(e.target.value)} />
            </label>
            <button className="ic-btn block" disabled={busy}>{busy ? "Memproses…" : "Lanjut"}</button>
          </form>
        )}
        <div className="ic-row">
          <button type="button" className="ic-btn ghost" onClick={() => { setError(""); setStep(step === "phone" ? "qr" : "phone"); }}>
            {step === "phone" ? "Pakai QR Code" : "Kembali"}
          </button>
          <button type="button" className="ic-btn ghost" onClick={onCancel}>Batal</button>
        </div>
      </div>
    </div>
  );
}
