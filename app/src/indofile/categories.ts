import type { CatalogFile, CategoryNode } from "./types";

const byOrder = (a: CategoryNode, b: CategoryNode) => a.urutan - b.urutan || a.nama_folder.localeCompare(b.nama_folder);

export const parentsOf = (all: CategoryNode[]) => all.filter(c => !c.parent_id).sort(byOrder);
export const childrenOf = (all: CategoryNode[], parentId: string) => all.filter(c => c.parent_id === parentId).sort(byOrder);

/** Folder yang boleh dipilih sebagai tujuan file: sub-folder, atau induk yang tidak punya sub-folder. */
export function leaves(all: CategoryNode[]): CategoryNode[] {
  return all.filter(c => !all.some(x => x.parent_id === c.category_id));
}

/** "Android File › Oppo". Kategori lama/tak dikenal ditampilkan apa adanya. */
export function categoryPath(all: CategoryNode[], id: string): string {
  const node = all.find(c => c.category_id === id);
  if (!node) return id;
  const parent = node.parent_id ? all.find(c => c.category_id === node.parent_id) : undefined;
  return parent ? `${parent.nama_folder} › ${node.nama_folder}` : node.nama_folder;
}

/** ID kategori yang dicakup satu pilihan filter (induk mencakup semua sub-foldernya). */
export function scopeIds(all: CategoryNode[], id: string): Set<string> {
  return new Set([id, ...childrenOf(all, id).map(c => c.category_id)]);
}

export function countFiles(all: CategoryNode[], catalog: CatalogFile[], id: string): number {
  const ids = scopeIds(all, id);
  return catalog.filter(f => ids.has(f.kategori)).length;
}
