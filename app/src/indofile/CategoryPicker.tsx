import type { CategoryNode } from './api';
import { buildCategoryTree } from './categories';
import { CATEGORY_LABEL, LEGACY_CATEGORIES } from './config';
import { inputClass } from './ui';

/**
 * Two-step category choice: pick the parent folder, then (optionally) a sub-folder brand.
 * Choosing the parent alone stores the parent's own id.
 */
export function CategoryPicker({ categories, value, onChange }: {
  categories: CategoryNode[];
  value: string;
  onChange: (id: string) => void;
}) {
  const tree = buildCategoryTree(categories);
  const rootId = value ? (categories.find(category => category.category_id === value)?.parent_id || value) : '';
  const rootNode = tree.find(root => root.category_id === rootId);
  const children = rootNode?.children ?? [];

  return (
    <div className="space-y-2">
      <label className="block text-xs">Kategori Induk
        <select className={`${inputClass} mt-1`} value={rootId} onChange={event => onChange(event.target.value)}>
          <option value="">— pilih kategori —</option>
          {tree.map(root => <option key={root.category_id} value={root.category_id}>{root.nama_folder}</option>)}
          <optgroup label="Kode lama">
            {LEGACY_CATEGORIES.map(key => <option key={key} value={key}>{CATEGORY_LABEL[key]}</option>)}
          </optgroup>
        </select>
      </label>
      {rootNode && children.length > 0 && (
        <label className="block text-xs">Sub-Folder Brand
          <select className={`${inputClass} mt-1`} value={value} onChange={event => onChange(event.target.value)}>
            <option value={rootNode.category_id}>(langsung di {rootNode.nama_folder})</option>
            {children.map(child => <option key={child.category_id} value={child.category_id}>{child.nama_folder}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}
