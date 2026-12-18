import type { DemoData, FinancialProduct, Transaction } from '../domain/models';
import { migrateRootAssignments, validateCategoryAssignments } from '../domain/categories.ts';
import { validateCommitmentSchedule } from '../domain/commitments.ts';
import { buildMovementEdit, movementSources, type MovementEdit } from '../domain/movements.ts';
import { seedDemoData } from './fixtures.ts';

/** Replace this adapter with HTTP; components must never call Okaname or storage directly. */
const key = (id: string) => `minori:demo:data:v1:${id}`;

/** Add missing illustrative child categories to old demo sessions, without reclassifying user data. */
function restoreDemoSubcategories(data: DemoData, userId: string): DemoData {
  const defaults = seedDemoData(userId).categories.filter(c => c.parentId);
  const missing = defaults.flatMap(c => {
    const parent = data.categories.find(p => p.id === c.parentId && !p.parentId);
    if (!parent || data.categories.some(p => p.id === c.id || (p.parentId === c.parentId && p.name.toLocaleLowerCase('es-CL') === c.name.toLocaleLowerCase('es-CL')))) return [];
    return [{...c, uses: parent.uses}];
  });
  return missing.length ? {...data, categories:[...data.categories,...missing]} : data;
}

/** Provision the base cash wallet, including migration of older demo profiles. */
export function ensureDefaultCash(data: DemoData, userId: string): DemoData {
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

export const demoRepository = {
  load(userId: string): DemoData {
    try { const data = sessionStorage.getItem(key(userId)); if (data) return ensureDefaultCash(migrateRootAssignments(restoreDemoSubcategories(JSON.parse(data) as DemoData, userId)), userId); } catch { /* private browsing */ }
    return ensureDefaultCash(seedDemoData(userId), userId);
  },
  save(userId: string, data: DemoData, previousData?: DemoData): DemoData {
    const previous = ensureDefaultCash(previousData ?? demoRepository.load(userId), userId);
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
    try { sessionStorage.setItem(key(userId), JSON.stringify(normalized)); } catch { /* remains in memory */ }
    return normalized;
  },
  reset(userId: string) { try { sessionStorage.removeItem(key(userId)); } catch { /* private browsing */ } return ensureDefaultCash(seedDemoData(userId), userId); },
};

export function applyTransactions(data: DemoData, transactions: Transaction[]): DemoData {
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
export function editTransaction(data:DemoData,id:string,edit:MovementEdit):DemoData {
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
    if (!Number.isSafeInteger(used) || used < 0 || used > balance.limitMinor) throw new Error('La operación supera los límites del cupo de demostración.');
    balance.usedMinor = used; balance.availableMinor = balance.limitMinor - used;
  } else {
    if (!product.availableBalance || product.availableBalance.currency !== amount.currency) throw new Error('La moneda debe coincidir con la cuenta.');
    product.availableBalance = { ...product.availableBalance, minor: product.availableBalance.minor + amount.minor };
    if (!Number.isSafeInteger(product.availableBalance.minor) || product.availableBalance.minor < 0) throw new Error('No hay saldo disponible para este movimiento de prueba.');
  }
}
