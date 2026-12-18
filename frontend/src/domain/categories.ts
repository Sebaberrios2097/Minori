import type { Category, DemoData } from './models';

export const categoryUsageLabel: Record<Category['uses'], string> = { expense: 'Gastos', income: 'Ingresos', both: 'Ingresos y gastos', transfer: 'Transferencias' };
export function categoryPathName(categories: Category[], id?: string) {
  const c = categories.find(c => c.id === id);
  const parent = categories.find(p => p.id === c?.parentId);
  return c ? parent ? `${parent.name} / ${c.name}` : c.name : 'Sin categoría';
}

/** The group identifies the parent; child option labels are only their own names. */
export function categoryChoiceGroups(categories: Category[], usage: 'expense' | 'income' | 'transfer') {
  return categories.filter(c => !c.parentId && (c.uses === usage || (c.uses === 'both' && usage !== 'transfer'))).map(root => ({
    id: root.id, name: root.name, grouped: true,
    options: categories.filter(c => c.parentId === root.id).map(child => ({ id: child.id, label: child.name })),
  })).filter(group => group.options.length > 0);
}

export const isCategoryColor = (color: string) => /^#[0-9a-f]{6}$/i.test(color);
export function isAssignableCategory(categories: Category[], id: string | undefined, usage: 'income' | 'expense' | 'transfer'): boolean {
  if (!id) return true;
  const child = categories.find(c => c.id === id && c.parentId);
  const parent = categories.find(c => c.id === child?.parentId && !c.parentId);
  return !!(child && parent && child.uses === parent.uses && (parent.uses === usage || (parent.uses === 'both' && usage !== 'transfer')));
}

export function validateCategoryAssignments(data: DemoData) {
  for (const t of data.transactions) {
    if (!isAssignableCategory(data.categories, t.categoryId, t.kind === 'card-payment' ? 'transfer' : t.kind)) throw new Error('Selecciona una subcategoría compatible con el tipo de movimiento.');
  }
  for (const c of data.commitments) {
    if (!isAssignableCategory(data.categories, c.categoryId, c.direction === 'payable' ? 'expense' : 'income')) throw new Error('Selecciona una subcategoría compatible con el tipo de compromiso.');
  }
}

/** Preserve legacy root assignments by moving them to an existing or new General child. */
export function migrateRootAssignments(data: DemoData): DemoData {
  const references = new Set([...data.transactions, ...data.commitments].map(r => r.categoryId));
  const categories = [...data.categories];
  const replacements = new Map<string, string>();
  for (const root of data.categories.filter(c => !c.parentId && references.has(c.id))) {
    let child = categories.find(c => c.parentId === root.id && (c.name.toLocaleLowerCase('es-CL') === 'general' || (root.uses === 'transfer' && c.id === 'transfer-internal')));
    if (!child) {
      let id = root.id + '-general', suffix = 1;
      while (categories.some(c => c.id === id)) id = root.id + '-general-' + suffix++;
      child = { id, parentId: root.id, name: 'General', color: root.color, uses: root.uses, icon: root.icon };
      categories.push(child);
    }
    replacements.set(root.id, child.id);
  }
  if (!replacements.size) return data;
  const reassign = <T extends { categoryId?: string }>(r: T): T => r.categoryId && replacements.has(r.categoryId) ? { ...r, categoryId: replacements.get(r.categoryId) } : r;
  return { ...data, categories, transactions: data.transactions.map(reassign), commitments: data.commitments.map(reassign) };
}

/** A root is created independently; a child is created in the context of an existing root. */
export function createCategoryDraft(id: string, parent?: Category): Category {
  if (parent?.parentId) throw new Error('Solo una categoría principal puede contener subcategorías.');
  return parent
    ? { id, name: '', uses: parent.uses, color: parent.color, parentId: parent.id }
    : { id, name: '', uses: 'expense', color: '#5720B3' };
}

/** Two levels, leaf uses inherited; preserve assignments on name or color changes. */
export function saveCategory(data: DemoData, draft: Category): DemoData {
  const old = data.categories.find(c => c.id === draft.id);
  const name = draft.name.trim();
  if (!name || name.length > 60) throw new Error('Escribe un nombre de hasta 60 caracteres.');
  if (old && (old.parentId ?? '') !== (draft.parentId ?? '')) throw new Error('No se puede cambiar la categoría superior de un registro existente.');
  const parent = data.categories.find(c => c.id === draft.parentId && !c.parentId && c.id !== draft.id);
  if (draft.parentId && !parent) throw new Error('Selecciona una categoría principal válida.');
  if (data.categories.some(c => c.id !== draft.id && (c.parentId ?? '') === (draft.parentId ?? '') && c.name.trim().toLocaleLowerCase('es-CL') === name.toLocaleLowerCase('es-CL'))) throw new Error('Ya existe una categoría con ese nombre en este nivel.');
  if (!isCategoryColor(draft.color)) throw new Error('Escribe un color hexadecimal válido (por ejemplo, #5720B3).');
  const next = { ...draft, name, uses: parent?.uses ?? draft.uses, color: draft.color.toUpperCase() };
  const ids = new Set([next.id, ...data.categories.filter(c => c.parentId === next.id).map(c => c.id)]);
  const matches = (kind: string) => next.uses === kind || (next.uses === 'both' && ['income','expense'].includes(kind));
  if (data.transactions.some(t => t.categoryId && ids.has(t.categoryId) && !matches(t.kind === 'card-payment' ? 'transfer' : t.kind)) || data.commitments.some(c => c.categoryId && ids.has(c.categoryId) && !matches(c.direction === 'payable' ? 'expense' : 'income'))) throw new Error('El nuevo uso no es compatible con los movimientos o compromisos ya asignados.');
  const categories = data.categories.map(c => c.id === next.id ? next : c.parentId === next.id ? { ...c, uses: next.uses } : c);
  if (!old) categories.push(next);
  return { ...data, categories };
}
