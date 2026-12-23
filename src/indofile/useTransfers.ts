import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { downloadDir, join } from "@tauri-apps/api/path";
import {
  clearTerminalTransfers,
  enqueueDesktopTransfers,
  listDesktopTransfers,
  listenToDesktopTransfers,
  transferItemAction,
  type DesktopTransferJob,
} from "../services/desktopTransferEngine";
import { api, message } from "./api";
import type { CatalogFile, Session } from "./types";

/** Apa yang harus dilakukan ke server setelah sebuah transfer selesai. */
type Pending =
  | { kind: "download"; reservationId: string }
  | { kind: "member_upload"; requestId: string; partsInfo: string }
  | { kind: "admin_upload"; category: string; fileName: string; sizeGb: number; channel: number; partsInfo: string };

export interface UploadJob {
  path: string;
  fileName: string;
  sizeBytes: number;
  channel: number;
  then: Exclude<Pending, { kind: "download" }>;
}

const read = (key: string): Record<string, Pending> => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "{}");
  } catch {
    return {};
  }
};

export const partsInfo = (bytes: number) => (bytes > 1_900_000_000 ? "Multipart (auto-merge)" : "Single File");

export function useTransfers(session: Session, onChanged: () => void, onError: (text: string) => void) {
  const [jobs, setJobs] = useState<Record<string, DesktopTransferJob>>({});
  const busy = useRef(new Set<string>());
  const storageKey = `indofile.pending.${session.user.username}`;
  const token = session.token;

  const setPending = useCallback(
    (id: string, value: Pending | null) => {
      const all = read(storageKey);
      if (value) all[id] = value;
      else delete all[id];
      localStorage.setItem(storageKey, JSON.stringify(all));
    },
    [storageKey],
  );

  const settle = useCallback(
    async (job: DesktopTransferJob) => {
      const todo = read(storageKey)[job.id];
      if (!todo || busy.current.has(job.id)) return;
      busy.current.add(job.id);
      try {
        if (todo.kind === "download") {
          if (job.status === "completed") {
            await api("confirm_download", { token, reservation_id: todo.reservationId });
          } else if (job.status === "failed" || job.status === "cancelled") {
            // Batalkan dulu supaya tidak bisa diulang setelah kuota dikembalikan.
            if (job.status === "failed") await transferItemAction("cancel", job.id, job.ownerId ?? undefined);
            await api("refund_quota", { token, reservation_id: todo.reservationId });
            if (job.error) onError(`Unduhan gagal, kuota dikembalikan: ${job.error}`);
          } else return;
        } else if (job.status === "completed" && job.messageId) {
          if (todo.kind === "member_upload") {
            await api("complete_member_upload", {
              token,
              request_id: todo.requestId,
              message_id: String(job.messageId),
              parts_info: todo.partsInfo,
            });
          } else {
            await api("admin_publish_file", {
              token,
              file_name: todo.fileName,
              category: todo.category,
              size_gb: todo.sizeGb,
              channel_id: String(todo.channel),
              message_id: String(job.messageId),
              parts_info: todo.partsInfo,
            });
          }
        } else if (job.status !== "cancelled") return;
        setPending(job.id, null);
        onChanged();
      } catch (e) {
        // Catatan tetap tersimpan; dicoba lagi otomatis.
        onError(`Belum tercatat di server: ${message(e)}`);
      } finally {
        busy.current.delete(job.id);
      }
    },
    [storageKey, token, setPending, onChanged, onError],
  );

  useEffect(() => {
    let disposed = false;
    let stop: (() => void) | undefined;
    const upsert = (job: DesktopTransferJob) => {
      if (disposed) return;
      setJobs(current => ((current[job.id]?.revision ?? -1) > job.revision ? current : { ...current, [job.id]: job }));
      void settle(job);
    };
    const refresh = () => listDesktopTransfers().then(list => list.forEach(upsert)).catch(e => onError(message(e)));
    void listenToDesktopTransfers(upsert, id =>
      setJobs(current => {
        const next = { ...current };
        delete next[id];
        return next;
      }),
    ).then(unlisten => {
      if (disposed) unlisten();
      else {
        stop = unlisten;
        void refresh();
      }
    });
    const retry = window.setInterval(refresh, 30_000);
    return () => {
      disposed = true;
      window.clearInterval(retry);
      stop?.();
    };
  }, [settle, onError]);

  const ownerId = () => invoke<string>("cmd_workspace_account");

  const download = useCallback(
    async (file: CatalogFile, folderId: number) => {
      const owner = await ownerId();
      const safeName = file.nama_file.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_");
      const savePath = await join(await downloadDir(), safeName);
      const reply = await api<{ reservation_id: string }>("reserve_quota", { token, file_id: file.file_id });
      const id = crypto.randomUUID();
      setPending(id, { kind: "download", reservationId: reply.reservation_id });
      try {
        await enqueueDesktopTransfers([
          {
            id,
            ownerId: owner,
            direction: "download",
            kind: "download",
            folderId,
            messageId: Number(file.message_id),
            filename: safeName,
            savePath,
            collisionPolicy: "keep_both",
          },
        ]);
      } catch (e) {
        setPending(id, null);
        await api("refund_quota", { token, reservation_id: reply.reservation_id });
        throw e;
      } finally {
        onChanged();
      }
    },
    [token, setPending, onChanged],
  );

  const upload = useCallback(
    async (job: UploadJob) => {
      const owner = await ownerId();
      const id = crypto.randomUUID();
      setPending(id, job.then);
      try {
        await enqueueDesktopTransfers([
          {
            id,
            ownerId: owner,
            direction: "upload",
            kind: "local_upload",
            path: job.path,
            folderId: job.channel,
            filename: job.fileName,
            protectionMode: "standard",
            dedupMode: "off",
            totalBytes: job.sizeBytes,
          },
        ]);
      } catch (e) {
        setPending(id, null);
        throw e;
      }
    },
    [setPending],
  );

  const act = useCallback(
    async (action: "pause" | "resume" | "cancel" | "retry", job: DesktopTransferJob) => {
      try {
        await transferItemAction(action, job.id, job.ownerId ?? undefined);
      } catch (e) {
        onError(message(e));
      }
    },
    [onError],
  );

  const clear = useCallback(async () => {
    // Jangan hapus transfer yang hasilnya belum tercatat di server.
    const pending = read(storageKey);
    if (Object.values(jobs).some(job => job.status === "completed" && pending[job.id])) {
      throw new Error("Tunggu sebentar: hasil transfer masih dicatat ke server.");
    }
    const owner = await ownerId();
    await clearTerminalTransfers("download", true, owner);
    await clearTerminalTransfers("upload", false, owner);
  }, [jobs, storageKey]);

  const isPending = useCallback(
    (requestId: string) => Object.values(read(storageKey)).some(p => p.kind === "member_upload" && p.requestId === requestId),
    [storageKey],
  );

  return { jobs: Object.values(jobs).sort((a, b) => b.createdAt - a.createdAt), download, upload, act, clear, isPending };
}

export type Transfers = ReturnType<typeof useTransfers>;
