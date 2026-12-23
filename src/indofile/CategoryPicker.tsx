import { useEffect, useState } from "react";
import { childrenOf, parentsOf } from "./categories";
import type { CategoryNode } from "./types";

interface Props {
  categories: CategoryNode[];
  /** category_id tujuan (sub-folder, atau induk tanpa sub-folder). Kosong = belum dipilih. */
  value: string;
  onChange: (categoryId: string) => void;
}

/** Dua pilihan bertingkat: Kategori Induk -> Sub-folder Brand. */
export function CategoryPicker({ categories, value, onChange }: Props) {
  const selected = categories.find(c => c.category_id === value);
  // Induk disimpan lokal: setelah memilih induk, tujuan belum final sampai sub-folder dipilih.
  const [parentId, setParentId] = useState(selected ? selected.parent_id || selected.category_id : "");
  useEffect(() => {
    if (selected) setParentId(selected.parent_id || selected.category_id);
  }, [selected]);
  const subs = parentId ? childrenOf(categories, parentId) : [];

  const pickParent = (id: string) => {
    setParentId(id);
    onChange(id && !childrenOf(categories, id).length ? id : "");
  };

  return (
    <>
      <label>
        Kategori induk
        <select value={parentId} onChange={e => pickParent(e.target.value)}>
          <option value="">— pilih —</option>
          {parentsOf(categories).map(c => <option key={c.category_id} value={c.category_id}>{c.nama_folder}</option>)}
        </select>
      </label>
      {subs.length > 0 && (
        <label>
          Sub-folder
          <select value={selected?.parent_id ? value : ""} onChange={e => onChange(e.target.value)}>
            <option value="">— pilih sub-folder —</option>
            {subs.map(c => <option key={c.category_id} value={c.category_id}>{c.nama_folder}</option>)}
          </select>
        </label>
      )}
    </>
  );
}
