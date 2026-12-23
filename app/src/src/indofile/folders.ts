import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { channelId } from "./api";

/** Folder (channel) Telegram Drive asli milik akun yang sedang tersambung. */
export interface TgFolder {
  id: number;
  name: string;
}

/**
 * Ambil daftar channel "[TD]" yang benar-benar ada di akun Telegram ini.
 * Perintah ini juga mengisi cache peer di sisi Rust, sehingga upload/download ke
 * ID yang sama tidak lagi menghasilkan "Folder/Chat … not found".
 */
export async function scanFolders(): Promise<TgFolder[]> {
  const ownerId = await invoke<string>("cmd_workspace_account");
  const list = await invoke<TgFolder[]>("cmd_scan_folders", { ownerId });
  return list.map(f => ({ id: f.id, name: f.name }));
}

/** ID dari Google Sheets bisa "-1005699934447", "-5699934447" atau "5699934447". */
export function sameChannel(configured: string | number | undefined | null, id: number): boolean {
  if (configured === undefined || configured === null || String(configured).trim() === "") return false;
  try {
    return channelId(configured) === id;
  } catch {
    return false;
  }
}

export function findFolder(folders: TgFolder[], configured: string | number | undefined | null): TgFolder | undefined {
  return folders.find(f => sameChannel(configured, f.id));
}

export function missingFolderMessage(configured: string | number | undefined | null, folders: TgFolder[], who: "admin" | "member"): string {
  const have = folders.length ? folders.map(f => `"${f.name}"`).join(", ") : "(tidak ada channel [TD])";
  const shown = configured ? String(configured) : "(kosong)";
  return who === "admin"
    ? `Channel ${shown} tidak ada di akun Telegram ini. Pilih channel dari daftar (${have}) lewat menu Pengaturan Channel.`
    : `Channel tujuan ${shown} belum terlihat di akun Telegram Anda. Pastikan Anda sudah bergabung ke channel/grup tersebut, lalu coba lagi. Channel yang terlihat: ${have}.`;
}

/** Daftar folder dengan cache singkat; `reload()` memaksa pindai ulang. */
export function useFolders(onError?: (text: string) => void) {
  const [folders, setFolders] = useState<TgFolder[]>([]);
  const [loading, setLoading] = useState(false);
  const stamp = useRef(0);

  const reload = useCallback(async (): Promise<TgFolder[]> => {
    setLoading(true);
    try {
      const list = await scanFolders();
      setFolders(list);
      stamp.current = Date.now();
      return list;
    } catch (e) {
      onError?.(`Gagal membaca daftar channel Telegram: ${e instanceof Error ? e.message : String(e)}`);
      return [];
    } finally {
      setLoading(false);
    }
  }, [onError]);

  /** Pakai daftar terakhir bila masih baru (<60 dtk), selain itu pindai ulang. */
  const ensure = useCallback(async (): Promise<TgFolder[]> => {
    if (stamp.current && Date.now() - stamp.current < 60_000) return folders;
    return reload();
  }, [folders, reload]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { folders, loading, reload, ensure };
}
