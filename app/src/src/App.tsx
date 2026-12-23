import { useCallback, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Dashboard } from "./indofile/Dashboard";
import { PortalAuth } from "./indofile/PortalAuth";
import { TelegramLink } from "./indofile/TelegramLink";
import type { Session } from "./indofile/types";
import "./indofile/indofile.css";

type Stage =
  | { name: "portal"; notice?: string }
  | { name: "connecting"; session: Session }
  | { name: "telegram" | "dashboard"; session: Session };

export default function App() {
  const [stage, setStage] = useState<Stage>({ name: "portal" });

  const onLogin = useCallback(async (session: Session) => {
    const apiId = Number(session.config.api_id);
    if (!apiId || !session.config.api_hash) {
      setStage({ name: "portal", notice: "Server belum mengisi TELEGRAM_API_ID / TELEGRAM_API_HASH di tab Settings." });
      return;
    }
    setStage({ name: "connecting", session });
    // Batas kuota dipegang server; batas lokal bawaan (250 GB) dilonggarkan.
    await invoke("cmd_set_weekly_quota", { limitBytes: 1024 ** 5 }).catch(() => undefined);
    await invoke("cmd_store_api_hash", { apiHash: session.config.api_hash }).catch(() => undefined);
    try {
      await invoke("cmd_connect", { apiId });
      const ok = await invoke<boolean>("cmd_check_connection");
      setStage({ name: ok ? "dashboard" : "telegram", session });
    } catch {
      setStage({ name: "telegram", session });
    }
  }, []);

  const logout = useCallback((notice?: string) => setStage({ name: "portal", notice }), []);
  const updateSession = useCallback(
    (session: Session) => setStage(current => (current.name === "dashboard" ? { name: "dashboard", session } : current)),
    [],
  );

  if (stage.name === "portal") return <PortalAuth notice={stage.notice} onLogin={onLogin} />;
  if (stage.name === "connecting") {
    return (
      <div className="ic-center">
        <div className="ic-card ic-pad">
          <div className="ic-logo">IC</div>
          <h2>Menghubungkan ke Indofile Cloud…</h2>
          <p className="ic-muted">Membuka jalur MTProto Telegram.</p>
        </div>
      </div>
    );
  }
  if (stage.name === "telegram") {
    return (
      <TelegramLink
        session={stage.session}
        onDone={() => setStage({ name: "dashboard", session: stage.session })}
        onCancel={() => logout()}
      />
    );
  }
  return <Dashboard session={stage.session} onSession={updateSession} onLogout={logout} />;
}
