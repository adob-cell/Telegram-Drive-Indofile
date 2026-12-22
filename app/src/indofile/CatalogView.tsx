import { useMemo, useState } from 'react';
import { CATEGORIES, CATEGORY_LABEL, type Category } from './config';
import { formatGb, type CatalogItem } from './api';
import { btnPrimary, card, pillClass, td, th, inputClass } from './ui';

export function CatalogView({ catalog, busyIds, onDownload }: {
  catalog: CatalogItem[];
  busyIds: Set<string>;
  onDownload: (item: CatalogItem) => void;
}) {
  const [category, setCategory] = useState<'ALL' | Category>('ALL');
  const [query, setQuery] = useState('');

  const counts = useMemo(() => {
    const map: Record<string, number> = { ALL: catalog.length };
    for (const item of catalog) map[item.kategori] = (map[item.kategori] ?? 0) + 1;
    return map;
  }, [catalog]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return catalog.filter(item =>
      (category === 'ALL' || item.kategori === category)
      && (!needle || item.nama_file.toLowerCase().includes(needle) || item.kategori.toLowerCase().includes(needle)));
  }, [catalog, category, query]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(['ALL', ...CATEGORIES] as const).map(key => (
          <button
            key={key}
            type="button"
            onClick={() => setCategory(key)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${category === key ? 'border-app-accent bg-app-accent/15 text-app-text' : 'border-app-border text-app-text-secondary'}`}
          >
            {key === 'ALL' ? 'Semua File' : CATEGORY_LABEL[key]} <span className="ms-1 opacity-70">{counts[key] ?? 0}</span>
          </button>
        ))}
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
                <td className={td}><span className={pillClass('INFO')}>{item.kategori}</span></td>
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
  );
}
