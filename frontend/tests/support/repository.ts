import type { FinancialData, FinancialProduct, Transaction } from '../../src/domain/models';
import { migrateRootAssignments, validateCategoryAssignments } from '../../src/domain/categories.ts';
import { addBaseCategories } from '../../src/domain/base-categories.ts';
import { validateCommitmentSchedule } from '../../src/domain/commitments.ts';
import { availableCredit, migrateCreditAvailability, validateProductChanges } from '../../src/domain/products.ts';
import { buildMovementEdit, movementSources, type MovementEdit } from '../../src/domain/movements.ts';

/** Separate namespace: never import or migrate old demo profiles. */
export function emptyFinancialData(userId: string): FinancialData {
  return ensureDefaultCash({ products: [], instruments: [], transactions: [], categories: [], commitments: [] }, userId);
}
export function initialFinancialData(userId: string): FinancialData {
  return addBaseCategories(emptyFinancialData(userId),userId);
}

/** Provision the base cash wallet, including migration of older demo profiles. */
export function ensureDefaultCash(data: FinancialData, userId: string): FinancialData {
  const existing = data.products.find(p => p.type === 'cash' && p.systemManaged)
    ?? data.products.find(p => p.type === 'cash' && p.availableBalance?.currency === 'CLP');

  if (existing) {
    if (existing.active && existing.systemManaged && existing.availableBalance) return data;
    return {
      ...data,
      products: data.products.map(p => p.id === existing.id
        ? { ...p, active: true, systemManaged: true, availableBalance: p.availableBalance ?? { currency: 'CLP', minor: 0 } }
        : p),
    };
  }

  const cash: FinancialProduct = {
    id: `cash-base-${userId}`,
    name: 'Efectivo',
    country: 'CL',
    type: 'cash',
    availableBalance: { currency: 'CLP', minor: 0 },
    creditBalances: [],
    source: 'manual',
    active: true,
    systemManaged: true,
  };
  return { ...data, products: [...data.products, cash] };
}

export function createFinancialRepository(storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, initial = emptyFinancialData, namespace = 'minori:local:finance:v1:', resetInitial = initial) {
  const key = (id: string) => namespace + id;
  const repository = {
  load(userId: string): FinancialData {
    const raw = storage().getItem(key(userId));
    if (raw === null) return initial(userId);
    const parsed = JSON.parse(raw) as FinancialData;
    if (!parsed || !['products', 'instruments', 'transactions', 'categories', 'commitments'].every(field => Array.isArray(parsed[field as keyof FinancialData]))) {
      throw new Error('No se pudieron leer los datos locales. No se han reemplazado.');
    }
    return ensureDefaultCash(migrateCreditAvailability(migrateRootAssignments(parsed)), userId);
  },
  save(userId: string, data: FinancialData, previousData?: FinancialData): FinancialData {
    const previous = ensureDefaultCash(previousData ?? repository.load(userId), userId);
    const base = previous.products.find(p => p.type === 'cash' && p.systemManaged);
    if (base && !data.products.some(p => p.id === base.id && p.type === 'cash' && p.active && p.systemManaged)) {
      throw new Error('El efectivo base no puede eliminarse, desactivarse ni cambiar de tipo.');
    }
    if (data.products.some(p => p.type === 'cash' && !previous.products.some(old => old.id === p.id && old.type === 'cash'))) {
      throw new Error('El efectivo base se crea automáticamente; no se puede agregar otro manualmente.');
    }
    if (data.products.some(p => (p.type === 'investment' || p.type === 'time-deposit') && !previous.products.some(old => old.id === p.id && old.type === p.type))) {
      throw new Error('Minori no admite inversiones ni depósitos a plazo.');
    }
    validateProductChanges(data, previous);
    validateCategoryAssignments(data);
    if (data.defaultMovementProductId && !movementSources(data,'expense').some(p=>p.id===data.defaultMovementProductId)) throw new Error('El producto predeterminado no es compatible con gastos en CLP.');
    for (const c of data.commitments) {
      validateCommitmentSchedule(c);
      for (const item of c.dueItems) {
        if (item.date === null) {
          if (c.type !== 'balance') throw new Error('Las cuotas y recurrentes requieren un vencimiento.');
          continue;
        }
        if (typeof item.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) throw new Error('Indica una fecha de vencimiento válida o selecciona sin fecha límite.');
        const parsed = new Date(item.date + 'T00:00:00Z');
        if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0,10) !== item.date) throw new Error('La fecha de vencimiento no es válida.');
      }
    }
    const normalized = ensureDefaultCash(data, userId);
    storage().setItem(key(userId), JSON.stringify(normalized));
    return normalized;
  },
  reset(userId: string): FinancialData {
    const data = resetInitial(userId);
    storage().setItem(key(userId), JSON.stringify(data));
    return data;
  },
  remove(userId: string) { storage().removeItem(key(userId)); },
  };
  return repository;
}

export const localRepository = createFinancialRepository(() => localStorage, initialFinancialData, 'minori:local:finance:v1:', emptyFinancialData);

export const apiLocalRepository = createFinancialRepository(() => localStorage, initialFinancialData, 'minori:api-test:finance:v1:', emptyFinancialData);

export function applyTransactions(data: FinancialData, transactions: Transaction[]): FinancialData {
  if (transactions.some(t => !Number.isSafeInteger(t.amount.minor) || t.amount.minor === 0)) throw new Error('El monto debe ser un entero válido y mayor que cero.');
  const products = data.products.map(p => ({ ...p, creditBalances: p.creditBalances.map(b => ({ ...b })) }));
  for (const transaction of transactions) {
    const p = products.find(product => product.id === transaction.productId && product.active);
    if (!p) throw new Error('El producto no está disponible.');
    updateProduct(p, transaction);
  }
  const next = { ...data, products, transactions: [...transactions, ...data.transactions] };
  validateCategoryAssignments(next);
  return next;
}
/** Rebook only the difference in the observed demo balance; never replay history. */
export function editTransaction(data:FinancialData,id:string,edit:MovementEdit):FinancialData {
  const {before,after}=buildMovementEdit(data,id,edit);
  const deltas=new Map<string,{transaction:Transaction;minor:number}>();
  for(const [records,sign] of [[before,-1],[after,1]] as const){
    for(const transaction of records){
      const key=JSON.stringify([transaction.productId,transaction.amount.currency]);
      const entry=deltas.get(key)??{transaction,minor:0};
      entry.minor+=sign*transaction.amount.minor;
      if(!Number.isSafeInteger(entry.minor))throw new Error('El cambio supera el rango de importes admitido.');
      deltas.set(key,entry);
    }
  }
  const products=data.products.map(p=>({...p,creditBalances:p.creditBalances.map(b=>({...b}))}));
  for(const {transaction,minor} of deltas.values()){
    if(minor===0)continue;
    const product=products.find(p=>p.id===transaction.productId&&p.active);
    if(!product)throw new Error('El producto no está disponible para editar este saldo.');
    updateProduct(product,{...transaction,amount:{...transaction.amount,minor}});
  }
  const replacements=new Map(after.map(t=>[t.id,t]));
  const next={...data,products,transactions:data.transactions.map(t=>replacements.get(t.id)??t)};
  validateCategoryAssignments(next);
  return next;
}

function updateProduct(product: FinancialProduct, transaction: Transaction) {
  const { amount } = transaction;
  if (product.type === 'credit-card' || product.type === 'credit-line') {
    const balance = product.creditBalances.find(b => b.currency === amount.currency);
    if (!balance) throw new Error('El producto no posee cupo en esta moneda.');
    const used = balance.usedMinor - amount.minor;
    // A reduced limit can leave an existing excess. Accept payments and corrections
    // that reduce it, but do not authorize additional usage beyond available credit.
    if (!Number.isSafeInteger(used) || used < 0 || used > Math.max(balance.limitMinor, balance.usedMinor)) throw new Error('La operación supera los límites del cupo.');
    balance.usedMinor = used; balance.availableMinor = availableCredit(balance.limitMinor, used);
  } else {
    if (!product.availableBalance || product.availableBalance.currency !== amount.currency) throw new Error('La moneda debe coincidir con la cuenta.');
    product.availableBalance = { ...product.availableBalance, minor: product.availableBalance.minor + amount.minor };
    if (!Number.isSafeInteger(product.availableBalance.minor) || product.availableBalance.minor < 0) throw new Error('No hay saldo disponible para este movimiento.');
  }
}
