import type { CategoryNode } from './api';
import { CATEGORY_LABEL, LEGACY_CATEGORIES, type LegacyCategory } from './config';

export interface CategoryTreeNode extends CategoryNode {
  children: CategoryTreeNode[];
}

export function isLegacyCategory(id: string): boolean {
  return (LEGACY_CATEGORIES as readonly string[]).includes(id);
}

/** Builds the parent -> sub-folder tree from the flat `Categories` sheet rows. */
export function buildCategoryTree(categories: CategoryNode[]): CategoryTreeNode[] {
  const byParent = new Map<string, CategoryNode[]>();
  for (const category of categories) {
    const key = category.parent_id || '';
    byParent.set(key, [...(byParent.get(key) ?? []), category]);
  }
  const build = (parentId: string, seen: Set<string>): CategoryTreeNode[] =>
    [...(byParent.get(parentId) ?? [])]
      .sort((a, b) => (Number(a.urutan) || 0) - (Number(b.urutan) || 0) || String(a.nama_folder ?? '').localeCompare(String(b.nama_folder ?? '')))
      .filter(category => !seen.has(category.category_id))
      .map(category => {
        seen.add(category.category_id);
        return { ...category, children: build(category.category_id, seen) };
      });
  return build('', new Set());
}

/** Human label such as "Android File › Oppo"; legacy codes fall back to their old names. */
export function categoryLabel(id: string, categories: CategoryNode[]): string {
  const node = categories.find(category => category.category_id === id);
  if (node) {
    const parent = node.parent_id ? categories.find(category => category.category_id === node.parent_id) : undefined;
    return parent ? `${parent.nama_folder} › ${node.nama_folder}` : node.nama_folder;
  }
  return isLegacyCategory(id) ? CATEGORY_LABEL[id as LegacyCategory] : id;
}

/** The category itself plus every sub-folder below it. */
export function descendantIds(id: string, categories: CategoryNode[]): string[] {
  const ids = [id];
  for (const category of categories) {
    if (category.parent_id === id) ids.push(...descendantIds(category.category_id, categories));
  }
  return ids;
}

/** Channel that receives uploads for a category (server resolves inheritance). */
export function channelForCategory(id: string, categories: CategoryNode[], channels: Record<string, string>): string {
  const node = categories.find(category => category.category_id === id);
  if (node) return node.effective_channel_id || node.channel_id || '';
  if (isLegacyCategory(id)) return channels[id] ?? '';
  return '';
}
