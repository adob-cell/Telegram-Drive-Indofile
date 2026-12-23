export const card = 'rounded-xl border border-app-border bg-app-surface-raised p-5';
export const inputClass = 'w-full rounded-lg border border-app-border bg-app-canvas px-3 py-2 text-sm text-app-text outline-none focus:border-app-accent';
export const btnPrimary = 'rounded-lg bg-app-accent px-3.5 py-2 text-xs font-semibold text-app-accent-contrast disabled:opacity-50';
export const btnGhost = 'rounded-lg border border-app-border px-3 py-1.5 text-xs font-medium text-app-text disabled:opacity-50';
export const btnGreen = 'rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50';
export const btnRed = 'rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50';
export const th = 'px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-app-text-secondary';
export const td = 'border-t border-app-border px-3 py-3 align-middle text-sm';

/** Safe text for any Sheets value (blank, number, date or object never reaches React as a child). */
export function text(value: unknown): string {
  return value === null || value === undefined || typeof value === 'object' ? '' : String(value);
}

export function pillClass(status: unknown): string {
  const base = 'inline-block rounded px-2 py-0.5 text-[11px] font-semibold ';
  switch (text(status).toUpperCase()) {
    case 'APPROVED': case 'ACTIVE': case 'UPLOADED': return base + 'bg-emerald-500/15 text-emerald-300';
    case 'REJECTED': case 'EXPIRED': case 'BLOCKED': return base + 'bg-rose-500/15 text-rose-300';
    case 'PENDING': return base + 'bg-amber-500/15 text-amber-300';
    default: return base + 'bg-sky-500/15 text-sky-300';
  }
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
