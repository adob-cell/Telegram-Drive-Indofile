import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { Session } from "./types";

export class ApiError extends Error {
  code: string;
  adminWa: string;
  constructor(message: string, code = "", adminWa = "") {
    super(message);
    this.code = code;
    this.adminWa = adminWa;
  }
}

/** Panggil Apps Script. Melempar ApiError bila `ok` bernilai false. */
export async function api<T = Record<string, unknown>>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  const reply = await invoke<{ ok?: boolean; code?: string; message?: string; error?: string; admin_wa?: string }>(
    "indofile_api",
    { body: { ...data, action } },
  ).catch(error => {
    throw new ApiError(String(error), "NETWORK");
  });
  if (!reply.ok) {
    throw new ApiError(reply.message || reply.error || "Permintaan ditolak server.", reply.code, String(reply.admin_wa ?? ""));
  }
  return reply as T;
}

export function toSession(reply: any): Session {
  return { token: reply.token, user: reply.user, config: reply.server_config, categories: reply.categories ?? [], catalog: reply.catalog ?? [] };
}

export function openWhatsApp(number: string, text: string) {
  let digits = String(number).replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  return openUrl(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`);
}

/** "-1001234567890" (Bot API) atau "1234567890" menjadi ID channel MTProto. */
export function channelId(value: string | number): number {
  const id = Number(String(value).trim().replace(/^-100/, "").replace(/^-/, ""));
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("ID channel belum diisi dengan benar di tab Settings.");
  return id;
}

export const GB = 1024 ** 3;
export const toGb = (bytes: number) => Math.max(0.001, Math.round((bytes / GB) * 1000) / 1000);
export const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
