import type { Category, CategoryUsage, CategoryUsageKind, FinancialData } from './models';

export const categoryUsageOptions = [
  { kind: 'expense', label: 'Gastos' },
  { kind: 'income', label: 'Ingresos' },
  { kind: 'transfer', label: 'Transferencias' },
] as const satisfies readonly { kind: CategoryUsageKind; label: string }[];
const categoryUsageKinds: Record<CategoryUsage, readonly CategoryUsageKind[]> = {
  expense: ['expense'], income: ['income'], transfer: ['transfer'],
  both: ['expense', 'income'], 'expense-transfer': ['expense', 'transfer'],
  'income-transfer': ['income', 'transfer'], all: ['expense', 'income', 'transfer'],
};
export const categoryUsageLabel: Record<CategoryUsage, string> = {
  expense: 'Gastos', income: 'Ingresos', both: 'Ingresos y gastos', transfer: 'Transferencias',
  'expense-transfer': 'Gastos y transferencias', 'income-transfer': 'Ingresos y transferencias',
  all: 'Gastos, ingresos y transferencias',
};
export type CategoryDraft = Omit<Category, 'uses'> & { uses: CategoryUsage | null };
export function isCategoryUsage(value: unknown): value is CategoryUsage {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(categoryUsageKinds, value);
}
export function allowsCategoryUsage(uses: CategoryUsage | null, kind: CategoryUsageKind): boolean {
  return isCategoryUsage(uses) && categoryUsageKinds[uses].includes(kind);
}
/** Null is a temporary, unsavable draft state when all three buttons are deselected. */
export function toggleCategoryUsage(uses: CategoryUsage | null, kind: CategoryUsageKind): CategoryUsage | null {
  const selected = new Set<CategoryUsageKind>(isCategoryUsage(uses) ? categoryUsageKinds[uses] : []);
  if (selected.has(kind)) selected.delete(kind); else selected.add(kind);
  return (Object.keys(categoryUsageKinds) as CategoryUsage[]).find(value => {
    const kinds = categoryUsageKinds[value];
    return kinds.length === selected.size && kinds.every(k => selected.has(k));
  }) ?? null;
}
export function categoryPathName(categories: Category[], id?: string) {
  const c = categories.find(c => c.id === id);
  const parent = categories.find(p => p.id === c?.parentId);
  return c ? parent ? `${parent.name} / ${c.name}` : c.name : 'Sin categoría';
}

/** The group identifies the parent; child option labels are only their own names. */
export function categoryChoiceGroups(categories: Category[], usage: CategoryUsageKind) {
  return categories.filter(c => !c.parentId && allowsCategoryUsage(c.uses, usage)).map(root => ({
    id: root.id, name: root.name, grouped: true,
    options: categories.filter(c => c.parentId === root.id && c.uses === root.uses).map(child => ({ id: child.id, label: child.name })),
  })).filter(group => group.options.length > 0);
}

export const isCategoryColor = (color: string) => /^#[0-9a-f]{6}$/i.test(color);
export function isAssignableCategory(categories: Category[], id: string | undefined, usage: CategoryUsageKind): boolean {
  if (!id) return true;
  const child = categories.find(c => c.id === id && c.parentId);
  const parent = categories.find(c => c.id === child?.parentId && !c.parentId);
  return !!(child && parent && child.uses === parent.uses && allowsCategoryUsage(parent.uses, usage));
}

export function validateCategoryAssignments(data: FinancialData) {
  if (data.categories.some(c => !isCategoryUsage(c.uses))) throw new Error('Selecciona al menos un uso válido para cada categoría.');
  const categoriesById = new Map(data.categories.map(c => [c.id, c]));
  if (categoriesById.size !== data.categories.length) throw new Error('No puede haber categorías con identificadores duplicados.');
  for (const c of data.categories) {
    if (!c.parentId) continue;
    const parent = categoriesById.get(c.parentId);
    if (!parent || parent.parentId || parent.uses !== c.uses) throw new Error('Cada subcategoría debe pertenecer a una categoría principal válida y heredar sus usos.');
  }
  for (const t of data.transactions) {
    if (t.kind === 'unclassified' ? !!t.categoryId : !isAssignableCategory(data.categories, t.categoryId, t.kind === 'card-payment' ? 'transfer' : t.kind)) throw new Error('Selecciona una subcategoría compatible con el tipo de movimiento.');
  }
  for (const c of data.commitments) {
    if (!isAssignableCategory(data.categories, c.categoryId, c.direction === 'payable' ? 'expense' : 'income')) throw new Error('Selecciona una subcategoría compatible con el tipo de compromiso.');
  }
}

/** Preserve legacy root assignments by moving them to an existing or new General child. */
export function migrateRootAssignments(data: FinancialData): FinancialData {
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
export function saveCategory(data: FinancialData, draft: CategoryDraft): FinancialData {
  const old = data.categories.find(c => c.id === draft.id);
  const name = draft.name.trim();
  if (!name || name.length > 60) throw new Error('Escribe un nombre de hasta 60 caracteres.');
  if (old && (old.parentId ?? '') !== (draft.parentId ?? '')) throw new Error('No se puede cambiar la categoría superior de un registro existente.');
  const parent = data.categories.find(c => c.id === draft.parentId && !c.parentId && c.id !== draft.id);
  if (draft.parentId && !parent) throw new Error('Selecciona una categoría principal válida.');
  if (data.categories.some(c => c.id !== draft.id && (c.parentId ?? '') === (draft.parentId ?? '') && c.name.trim().toLocaleLowerCase('es-CL') === name.toLocaleLowerCase('es-CL'))) throw new Error('Ya existe una categoría con ese nombre en este nivel.');
  if (!isCategoryColor(draft.color)) throw new Error('Escribe un color hexadecimal válido (por ejemplo, #5720B3).');
  const uses = parent?.uses ?? draft.uses;
  if (!isCategoryUsage(uses)) throw new Error('Selecciona al menos un uso válido para la categoría.');
  const next: Category = { ...draft, name, uses, color: draft.color.toUpperCase() };
  const ids = new Set([next.id, ...data.categories.filter(c => c.parentId === next.id).map(c => c.id)]);
  const matches = (kind: CategoryUsageKind) => allowsCategoryUsage(next.uses, kind);
  if (data.transactions.some(t => t.categoryId && ids.has(t.categoryId) && (t.kind === 'unclassified' || !matches(t.kind === 'card-payment' ? 'transfer' : t.kind))) || data.commitments.some(c => c.categoryId && ids.has(c.categoryId) && !matches(c.direction === 'payable' ? 'expense' : 'income'))) throw new Error('El nuevo uso no es compatible con los movimientos o compromisos ya asignados.');
  const categories = data.categories.map(c => c.id === next.id ? next : c.parentId === next.id ? { ...c, uses: next.uses } : c);
  if (!old) categories.push(next);
  return { ...data, categories };
}

/** Compute the effect of deleting a category within the owner's financial aggregate. */
export function categoryDeletionImpact(data: FinancialData, id: string) {
  const category = data.categories.find(c => c.id === id);
  if (!category) throw new Error('La categoría ya no está disponible.');
  const children = category.parentId ? [] : data.categories.filter(c => c.parentId === id);
  const ids = new Set([id, ...children.map(c => c.id)]);
  const assigned = (record: {categoryId?: string}) => !!record.categoryId && ids.has(record.categoryId);
  return {
    category, ids, childCount: children.length,
    movementCount: data.transactions.filter(assigned).length,
    commitmentCount: data.commitments.filter(assigned).length,
  };
}

/** Remove only the classification; never delete or rebook financial records. */
export function deleteCategory(data: FinancialData, id: string): FinancialData {
  const {ids} = categoryDeletionImpact(data, id);
  const detach = <T extends {categoryId?: string}>(record: T): T => {
    if (!record.categoryId || !ids.has(record.categoryId)) return record;
    const next = {...record};
    delete next.categoryId;
    return next;
  };
  return {
    ...data,
    categories: data.categories.filter(c => !ids.has(c.id)),
    transactions: data.transactions.map(detach),
    commitments: data.commitments.map(detach),
  };
}
