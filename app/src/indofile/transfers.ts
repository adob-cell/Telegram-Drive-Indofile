import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { downloadDir, join } from '@tauri-apps/api/path';
import { open as pickFile } from '@tauri-apps/plugin-dialog';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BYTES_PER_GB } from './config';
import { toChannelId, toMessageId } from './api';

export interface TransferRow {
  id: string;
  kind: 'download' | 'upload';
  name: string;
  percent: number;
  status: 'running' | 'done' | 'error';
  note: string;
}

interface ProgressPayload { id: string; percent: number }

/** Windows-safe file name: strips path separators and reserved characters. */
export function safeFileName(name: string): string {
  const cleaned = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/g, '').trim();
  return cleaned || 'file.bin';
}

export function useTransferRows() {
  const [rows, setRows] = useState<TransferRow[]>([]);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const stops: Array<() => void> = [];
    const progress = (event: { payload: ProgressPayload }) => {
      const { id, percent } = event.payload;
      setRows(previous => previous.map(row => row.id === id && row.status === 'running' ? { ...row, percent } : row));
    };
    for (const name of ['download-progress', 'upload-progress']) {
      void listen<ProgressPayload>(name, progress).then(stop => {
        if (mounted.current) stops.push(stop); else stop();
      });
    }
    return () => { mounted.current = false; stops.forEach(stop => stop()); };
  }, []);

  const start = useCallback((row: Omit<TransferRow, 'percent' | 'status' | 'note'>) => {
    const created: TransferRow = { ...row, percent: 0, status: 'running', note: '' };
    setRows(previous => [created, ...previous].slice(0, 30));
  }, []);
  const finish = useCallback((id: string, ok: boolean, note: string) => {
    setRows(previous => previous.map(row => row.id === id
      ? { ...row, status: (ok ? 'done' : 'error') as TransferRow['status'], percent: ok ? 100 : row.percent, note }
      : row));
  }, []);
  const clearFinished = useCallback(() => setRows(previous => previous.filter(row => row.status === 'running')), []);

  return { rows, start, finish, clearFinished };
}

export interface DownloadOutcome { savePath: string; skipped: boolean }

/**
 * Downloads one catalog message straight into the PC's Downloads folder.
 * Multipart (.tdpart) manifests are downloaded and merged by the native engine.
 */
export async function downloadToDownloads(opts: {
  accountId: string | null;
  channelId: string | number;
  messageId: string | number;
  fileName: string;
  transferId: string;
}): Promise<DownloadOutcome> {
  const folderId = toChannelId(opts.channelId);
  const messageId = toMessageId(opts.messageId);
  if (folderId === null || messageId === null) {
    throw new Error('Data channel/pesan file ini belum lengkap di server. Hubungi Admin.');
  }
  const directory = await join(await downloadDir(), 'Indofile Cloud');
  const savePath = await join(directory, safeFileName(opts.fileName));
  const reply = await invoke<string>('cmd_download_file', {
    req: {
      owner_id: opts.accountId ?? undefined,
      message_id: messageId,
      save_path: savePath,
      folder_id: folderId,
      transfer_id: opts.transferId,
      collision_policy: 'keep_both',
    },
  });
  try {
    const parsed = JSON.parse(reply) as { outcome?: string; savePath?: string };
    return { savePath: parsed.savePath ?? savePath, skipped: parsed.outcome === 'skipped' };
  } catch {
    return { savePath, skipped: false };
  }
}

export interface PickedFile { path: string; name: string; sizeGb: number }

export async function pickLocalFile(): Promise<PickedFile | null> {
  const selected = await pickFile({ multiple: false, directory: false });
  if (!selected || Array.isArray(selected)) return null;
  const path = String(selected);
  const bytes = await invoke<number>('portal_file_size', { path });
  const name = path.split(/[\\/]/).pop() ?? path;
  return { path, name, sizeGb: +(bytes / BYTES_PER_GB).toFixed(2) };
}

export interface UploadOutcome { messageId: string; partsInfo: string }

interface TelegramFolderSummary { id: number; name: string }

/**
 * Refresh the native Telegram dialog snapshot before publishing. The portal's
 * Google Sheet is configuration, not an authority for Telegram peer IDs. The
 * Rust command returns the IDs Grammers actually uses and warms its peer cache.
 */
async function resolveActiveTelegramFolder(
  accountId: string | null,
  configuredChannelId: string | number,
): Promise<number> {
  const requestedId = toChannelId(configuredChannelId);
  if (requestedId === null) throw new Error('ID channel dari server tidak valid. Periksa kolom Channel_ID di Settings/Categories.');

  let folders: TelegramFolderSummary[];
  try {
    folders = await invoke<TelegramFolderSummary[]>('cmd_scan_folders', {
      ownerId: accountId ?? undefined,
    });
  } catch (error) {
    throw new Error(`Tidak dapat membaca channel Telegram aktif. Pastikan akun Telegram tersambung, lalu coba lagi. Detail: ${String(error)}`);
  }

  const match = (folders ?? []).find(folder => Number(folder.id) === requestedId);
  if (!match) {
    const available = (folders ?? []).map(folder => `${folder.name} (${folder.id})`).slice(0, 12);
    throw new Error(
      `Channel ID ${requestedId} dari server tidak ditemukan pada akun Telegram yang sedang aktif. ` +
      (available.length ? `Channel terdeteksi: ${available.join(', ')}.` : 'Belum ada channel penyimpanan [TD] yang terdeteksi.') +
      ' Periksa apakah akun ini sudah bergabung dan memiliki akses tulis ke channel tujuan, lalu samakan Channel_ID di Google Sheets.'
    );
  }
  return Number(match.id);
}

/** Uploads a local file to a category channel; files above ~1.9 GB are split natively. */
export async function uploadToChannel(opts: {
  accountId: string | null;
  channelId: string | number;
  path: string;
  sizeGb: number;
  transferId: string;
}): Promise<UploadOutcome> {
  const folderId = await resolveActiveTelegramFolder(opts.accountId, opts.channelId);
  let reply: string;
  try {
    reply = await invoke<string>('cmd_upload_file', {
      ownerId: opts.accountId ?? undefined,
      path: opts.path,
      folderId,
      transferId: opts.transferId,
      protectionMode: 'standard',
      videoUploadMode: 'file',
    });
  } catch (error) {
    const detail = String(error);
    if (/ChatWriteForbidden|CHAT_WRITE_FORBIDDEN|not enough rights|write forbidden/i.test(detail)) {
      throw new Error('Telegram menolak izin upload ke channel tujuan. Akun Telegram yang sedang aktif harus menjadi admin atau memiliki izin posting pada channel penyimpanan bersama. Upload ke Saved Messages tidak dapat menggantikan channel bersama karena member lain tidak akan bisa mengunduh file tersebut.');
    }
    if (/Folder\/Chat .* not found/i.test(detail)) {
      throw new Error(`Channel Telegram ${folderId} tidak ditemukan pada sesi aktif. Segarkan koneksi Telegram dan pastikan akun sudah bergabung ke channel penyimpanan.`);
    }
    throw error;
  }
  const messageId = String(reply).trim();
  if (!messageId) throw new Error('Upload selesai tetapi ID pesan tidak terbaca.');
  const parts = Math.ceil((opts.sizeGb * BYTES_PER_GB) / 1_900_000_000);
  return { messageId, partsInfo: parts > 1 ? `${parts} parts (Auto-Merge Utuh)` : 'Single File' };
}
