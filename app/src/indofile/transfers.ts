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

/** Uploads a local file to a category channel; files above ~1.9 GB are split natively. */
export async function uploadToChannel(opts: {
  accountId: string | null;
  channelId: string | number;
  path: string;
  sizeGb: number;
  transferId: string;
}): Promise<UploadOutcome> {
  const folderId = toChannelId(opts.channelId);
  if (folderId === null) throw new Error('ID channel kategori ini belum diisi di server.');
  const reply = await invoke<string>('cmd_upload_file', {
    ownerId: opts.accountId ?? undefined,
    path: opts.path,
    folderId,
    transferId: opts.transferId,
    protectionMode: 'standard',
    videoUploadMode: 'file',
  });
  const messageId = String(reply).trim().match(/\d+/)?.[0] ?? '';
  if (!messageId) throw new Error('Upload selesai tetapi ID pesan tidak terbaca.');
  const parts = Math.ceil((opts.sizeGb * BYTES_PER_GB) / 1_900_000_000);
  return { messageId, partsInfo: parts > 1 ? `${parts} parts (Auto-Merge Utuh)` : 'Single File' };
}
