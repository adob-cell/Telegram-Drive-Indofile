import { useMemo, useState, type ReactNode } from 'react';
import { LEGACY_CATEGORIES, CATEGORY_LABEL } from './config';
import { formatGb, type CatalogItem, type CategoryNode } from './api';
import { buildCategoryTree, categoryLabel, descendantIds, type CategoryTreeNode } from './categories';
import { btnPrimary, card, pillClass, td, th, inputClass } from './ui';

export function CatalogView({ catalog, categories, busyIds, onDownload }: {
  catalog: CatalogItem[];
  categories: CategoryNode[];
  busyIds: Set<string>;
  onDownload: (item: CatalogItem) => void;
}) {
  const [selected, setSelected] = useState<string>('ALL');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of catalog) map[item.kategori] = (map[item.kategori] ?? 0) + 1;
    return map;
  }, [catalog]);

  const countOf = (id: string) => descendantIds(id, categories).reduce((sum, key) => sum + (counts[key] ?? 0), 0);
  const tree = useMemo(() => buildCategoryTree(categories), [categories]);
  const legacyInUse = LEGACY_CATEGORIES.filter(key => (counts[key] ?? 0) > 0);

  const visible = useMemo(() => {
    const scope = selected === 'ALL' ? null : new Set(descendantIds(selected, categories));
    const needle = query.trim().toLowerCase();
    return catalog.filter(item =>
      (!scope || scope.has(item.kategori))
      && (!needle || item.nama_file.toLowerCase().includes(needle) || categoryLabel(item.kategori, categories).toLowerCase().includes(needle)));
  }, [catalog, categories, selected, query]);

  const toggle = (id: string) => setCollapsed(previous => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const row = (id: string, label: string, depth: number, hasChildren: boolean, open: boolean, key: string): ReactNode => (
    <div key={key}>
      <div
        className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs ${selected === id ? 'bg-app-accent/15 text-app-text' : 'text-app-text-secondary hover:bg-app-canvas'}`}
        style={{ paddingInlineStart: 8 + depth * 14 }}
      >
        <button type="button" className="w-4 shrink-0 text-center" onClick={() => toggle(id)} disabled={!hasChildren} aria-label={open ? 'Tutup' : 'Buka'}>
          {hasChildren ? (open ? '▾' : '▸') : ''}
        </button>
        <button type="button" className="flex min-w-0 flex-1 items-center justify-between text-start" onClick={() => setSelected(id)}>
          <span className="truncate">📁 {label}</span>
          <span className="ms-2 shrink-0 opacity-70">{countOf(id)}</span>
        </button>
      </div>
    </div>
  );

  const renderNodes = (nodes: CategoryTreeNode[], depth: number): ReactNode[] => nodes.map(node => {
    const open = !collapsed.has(node.category_id);
    return (
      <div key={node.category_id}>
        {row(node.category_id, node.nama_folder, depth, node.children.length > 0, open, `n-${node.category_id}`)}
        {open && node.children.length > 0 && <div>{renderNodes(node.children, depth + 1)}</div>}
      </div>
    );
  });

  return (
    <div className="flex flex-col gap-4 md:flex-row">
      <aside className={`${card} h-fit w-full shrink-0 p-3 md:w-64`}>
        <div className="mb-2 text-[10px] font-bold uppercase tracking-wide text-app-text-tertiary">Pohon Kategori</div>
        {row('ALL', 'Semua File', 0, false, false, 'all')}
        {renderNodes(tree, 0)}
        {legacyInUse.length > 0 && (
          <>
            <div className="mb-1 mt-3 text-[10px] font-bold uppercase tracking-wide text-app-text-tertiary">Kode Lama</div>
            {legacyInUse.map(key => row(key, CATEGORY_LABEL[key], 0, false, false, `legacy-${key}`))}
          </>
        )}
      </aside>

      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="text-xs text-app-text-secondary">Menampilkan: <b className="text-app-text">{selected === 'ALL' ? 'Semua File' : categoryLabel(selected, categories)}</b></div>
          <input
            className={`${inputClass} ms-auto max-w-xs`}
            placeholder="Cari tipe HP, seri UFS, dump, atau firmware…"
            value={query}
            onChange={event => setQuery(event.target.value)}
          />
        </div>

        <div className={`${card} overflow-x-auto p-0`}>
          <table className="w-full min-w-[720px] border-collapse">
            <thead>
              <tr><th className={th}>Nama File</th><th className={th}>Kategori</th><th className={th}>Kontributor</th><th className={th}>Ukuran &amp; Struktur</th><th className={`${th} text-right`}>Aksi</th></tr>
            </thead>
            <tbody>
              {visible.length === 0 && (
                <tr><td className={`${td} text-center text-app-text-secondary`} colSpan={5}>Belum ada file pada kategori ini.</td></tr>
              )}
              {visible.map(item => (
                <tr key={item.file_id}>
                  <td className={`${td} font-semibold`}>{item.nama_file}</td>
                  <td className={td}><span className={pillClass('INFO')}>{categoryLabel(item.kategori, categories)}</span></td>
                  <td className={`${td} text-xs text-app-text-secondary`}>{item.kontributor}</td>
                  <td className={td}>{formatGb(item.ukuran_gb)} <span className={`${pillClass('PENDING')} ms-1`}>{item.struktur_part || 'Single File'}</span></td>
                  <td className={`${td} text-right`}>
                    <button type="button" className={btnPrimary} disabled={busyIds.has(item.file_id)} onClick={() => onDownload(item)}>
                      {busyIds.has(item.file_id) ? 'Mengunduh…' : '⬇ Download'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
