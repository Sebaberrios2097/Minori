import { commitmentItemsThrough } from './commitments.ts';
import type { Commitment, Category, Currency, FinancialData, DueItem, FinancialProduct, Money, Transaction } from './models';

export const currencyFactors: Record<Currency, number> = { CLP: 1, USD: 100, CLF: 10000 };
export const formatMoney = ({ minor, currency }: Money): string => {
  if (currency === 'CLF') return `${(minor / 10000).toLocaleString('es-CL', { minimumFractionDigits: 4, maximumFractionDigits: 4 })} UF`;
  return new Intl.NumberFormat('es-CL', { style: 'currency', currency, currencyDisplay: currency === 'USD' ? 'code' : 'narrowSymbol', minimumFractionDigits: currency === 'USD' ? 2 : 0, maximumFractionDigits: currency === 'USD' ? 2 : 0 }).format(minor / currencyFactors[currency]);
};
export const clp = (minor: number) => formatMoney({ minor, currency: 'CLP' });
export const signedMoney = (money: Money) => `${money.minor < 0 ? '−' : '+'}${formatMoney({ ...money, minor: Math.abs(money.minor) })}`;
export const dateLabel = (date: string) => new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short' }).format(new Date(`${date}T12:00:00`));
export const monthLabel = (month: string) => new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric' }).format(new Date(`${month}-01T12:00:00`));
export const addMonths = (month: string, count: number): string => { const [y, m] = month.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + count, 1)); return d.toISOString().slice(0, 7); };

export function moneyDate(date = new Date()): string {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
}
export const currentMonth = () => moneyDate().slice(0, 7);
export const spendable = (product: FinancialProduct) => product.active && (product.type === 'depositary' || product.type === 'cash');
export const isInternalTransfer = (transaction: Transaction) => transaction.kind === 'transfer' || transaction.kind === 'card-payment';
export const currentAvailable = (data: FinancialData) => data.products.filter(spendable).reduce((sum, p) => sum + (p.availableBalance?.currency === 'CLP' ? p.availableBalance.minor : 0), 0);
export function availableWithCreditLines(data:FinancialData) {
  const safe=(n:bigint):number|null=>n>BigInt(Number.MAX_SAFE_INTEGER)||n<BigInt(Number.MIN_SAFE_INTEGER)?null:Number(n);
  // Each account contributes its own spendable cash, never a negative amount.
  const real=data.products.filter(spendable).reduce((sum,p)=>sum+BigInt(p.availableBalance?.currency==='CLP'?Math.max(0,p.availableBalance.minor):0),0n);
  const lines=data.products.filter(p=>p.active&&p.type==='credit-line');
  const credit=lines.reduce((sum,p)=>sum+BigInt(p.creditBalances.find(b=>b.currency==='CLP')?.availableMinor??0),0n);
  // Reserve only the reported credit of the account(s) that have a pending overdraft.
  // Negative deposits contribute zero cash; only their linked credit is reduced.
  const creditByAccount=new Map<string,bigint>();
  for(const line of lines){
    if(!line.linkedDepositAccountId)continue;
    const available=BigInt(line.creditBalances.find(b=>b.currency==='CLP')?.availableMinor??0);
    creditByAccount.set(line.linkedDepositAccountId,(creditByAccount.get(line.linkedDepositAccountId)??0n)+available);
  }
  const reserved=data.products.filter(p=>p.active&&p.type==='depositary'&&p.availableBalance?.currency==='CLP'&&p.availableBalance.minor<0).reduce((sum,p)=>{
    const overdraft=-BigInt(p.availableBalance!.minor),linked=creditByAccount.get(p.id)??0n;
    return sum+(overdraft<linked?overdraft:linked);
  },0n);
  return {real:safe(real),credit:safe(credit),creditAfterOverdraft:safe(credit-reserved),reserved:safe(reserved),total:safe(real+credit-reserved),hasLines:lines.length>0};
}
/** A balance without a due date has no month of obligation. */
export const commitmentItemsForMonth = (items: DueItem[], month: string) => items.filter((item): item is DueItem & { date: string } => typeof item.date === 'string' && item.date.startsWith(month + '-'));
export const commitmentMonthItems=(c:Commitment,month:string)=>{const end=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate();return commitmentItemsForMonth(commitmentItemsThrough(c,month+'-'+String(end).padStart(2,'0')),month);};
export const undatedCommitmentItems = (items: DueItem[]) => items.filter(item => item.date === null);
export const pendingCommitmentAmount = (items: DueItem[]) => items.reduce((sum, item) => sum + Math.max(0, item.amountMinor - item.paidMinor), 0);
export const summarizeMonth = (data: FinancialData, month: string) => {
  const transactions = data.transactions.filter(t => t.date.startsWith(month));
  const expenses = transactions.filter(t => t.kind === 'expense' && t.amount.currency === 'CLP');
  const income = transactions.filter(t => t.kind === 'income' && t.amount.currency === 'CLP');
  const unclassifiedCount = transactions.filter(t => t.kind === 'unclassified').length;
  const sumDirection = (direction: 'payable' | 'receivable') => data.commitments.filter(c => c.direction === direction && c.currency === 'CLP').flatMap(c => commitmentMonthItems(c, month)).reduce((sum, i) => sum + Math.max(0, i.amountMinor - i.paidMinor), 0);
  return { transactions, expenses, income, unclassifiedCount, spent: expenses.reduce((s, t) => s - t.amount.minor, 0), earned: income.reduce((s, t) => s + t.amount.minor, 0), payable: sumDirection('payable'), receivable: sumDirection('receivable') };
};
/** Latest recorded movements, without reordering the aggregate. */
export const latestMovements = (transactions:readonly Transaction[],limit=3) => [...transactions].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,limit);
export const productLabel: Record<FinancialProduct['type'], string> = { depositary: 'Cuenta bancaria', 'credit-card': 'Tarjeta de crédito', 'credit-line': 'Línea de crédito', cash: 'Efectivo', investment: 'Inversión', 'time-deposit': 'Depósito a plazo', other: 'Otro producto' };

export const isSupportedProduct = (p: FinancialProduct) => p.type !== 'investment' && p.type !== 'time-deposit';
export const productPath = (id: string) => `/cuentas/${encodeURIComponent(id)}`;

export function groupFinancialProducts(products: FinancialProduct[]) {
  const active = products.filter(p => p.active && isSupportedProduct(p));
  return {
    creditCards: active.filter(p => p.type === 'credit-card'),
    accounts: active.filter(p => p.type === 'depositary'),
    creditLines: active.filter(p => p.type === 'credit-line'),
    cash: active.filter(p => p.type === 'cash'),
    other: active.filter(p => p.type === 'other'),
  };
}

/** Canonical product directory order for navigation and the accounts catalog. */
export function financialProductSections(products: FinancialProduct[], showEmpty = false) {
  const groups = groupFinancialProducts(products);
  return ([
    { key: 'credit-card', title: 'Tarjetas de crédito', subtitle: 'Cupo disponible en tus tarjetas', products: groups.creditCards, empty: 'Sin tarjetas de crédito', addLabel: 'Agregar tarjeta de crédito' },
    { key: 'depositary', title: 'Cuentas de depósito', subtitle: 'Saldos de tus cuentas bancarias y billeteras digitales', products: groups.accounts, empty: 'Sin cuentas de depósito', addLabel: 'Agregar cuenta de depósito' },
    { key: 'credit-line', title: 'Líneas de crédito', subtitle: 'Cupo disponible en tus líneas de crédito', products: groups.creditLines, empty: 'Sin líneas de crédito', addLabel: undefined },
    { key: 'cash', title: 'Efectivo', subtitle: 'Tu dinero físico', products: groups.cash, empty: 'Sin efectivo', addLabel: undefined },
    { key: 'other', title: 'Otros productos', subtitle: '', products: groups.other, empty: '', addLabel: 'Agregar otro producto' },
  ] as const).filter(group => group.products.length > 0 || (showEmpty && group.key !== 'other'));
}

export type CategorySpend = { id: string; name: string; color: string; icon?: string; amount: number; direct: number; children: { id: string; name: string; color: string; icon?: string; amount: number }[] };
export type ExpenseGrouping = 'classified' | 'category';
export type ExpenseBreakdownItem = { id: string; name: string; color: string; icon?: string; amount: number };
/** Each expense contributes once to its root, including expenses without a valid category. */
export function categorySpending(categories: Category[], transactions: Transaction[], month: string, currency: Currency = 'CLP'): CategorySpend[] {
  const roots = categories.filter(c => !c.parentId);
  const amounts = new Map<string, number>();
  const expenses = transactions.filter(t => t.date.startsWith(month) && t.kind === 'expense' && t.amount.currency === currency && t.amount.minor < 0);
  const validIds = new Set(categories.filter(c => !c.parentId || roots.some(r => r.id === c.parentId)).map(c => c.id));
  for (const t of expenses) {
    const id = t.categoryId && validIds.has(t.categoryId) ? t.categoryId : 'uncategorized';
    amounts.set(id, (amounts.get(id) ?? 0) - t.amount.minor);
  }
  const rows: CategorySpend[] = roots.map(c => {
    const children = categories.filter(k => k.parentId === c.id).map(k => ({ id: k.id, name: k.name, color: k.color, icon: k.icon, amount: amounts.get(k.id) ?? 0 })).sort((a,b) => b.amount-a.amount);
    const direct = amounts.get(c.id) ?? 0;
    return { id: c.id, name: c.name, color: c.color, icon: c.icon, direct, children, amount: direct + children.reduce((sum,k) => sum + k.amount, 0) };
  });
  const other = amounts.get('uncategorized') ?? 0;
  if (other) rows.push({ id: 'uncategorized', name: 'Sin categoría', color: '#837491', direct: other, children: [], amount: other });
  return rows.sort((a,b) => b.amount-a.amount);
}

/** Choose the aggregated roots or the exact classifications without counting child totals twice. */
export function expenseBreakdown(rows: CategorySpend[], grouping: ExpenseGrouping): ExpenseBreakdownItem[] {
  if (grouping === 'category') return rows.filter(r => r.amount > 0).map(({ id, name, color, icon, amount }) => ({ id, name, color, icon, amount })).sort((a,b) => b.amount-a.amount);
  return rows.flatMap(root => [
    ...(root.direct > 0 ? [{ id: root.id, name: root.name, color: root.color, icon: root.icon, amount: root.direct }] : []),
    ...root.children.filter(c => c.amount > 0).map(c => ({ id: c.id, name: `${root.name} / ${c.name}`, color: c.color, icon: c.icon, amount: c.amount })),
  ]).sort((a,b) => b.amount-a.amount);
}

export function productActivity(transactions: Transaction[], productId: string, month: string, currency: Currency = 'CLP') {
  const records = transactions.filter(t => t.productId === productId && t.date.startsWith(month) && t.amount.currency === currency);
  const days = new Date(Date.UTC(Number(month.slice(0,4)), Number(month.slice(5)), 0)).getUTCDate();
  const daily = Array.from({ length: days }, (_, i) => ({ day: i+1, incoming: 0, outgoing: 0 }));
  let income = 0, expenses = 0, incoming = 0, outgoing = 0;
  for (const t of records) {
    const day = daily[Number(t.date.slice(-2))-1];
    if (t.amount.minor > 0) { incoming += t.amount.minor; if (day) day.incoming += t.amount.minor; }
    else { outgoing -= t.amount.minor; if (day) day.outgoing -= t.amount.minor; }
    if (t.kind === 'income') income += t.amount.minor;
    if (t.kind === 'expense') expenses -= t.amount.minor;
  }
  return { records, daily, incoming, outgoing, income, expenses, net: incoming - outgoing };
}
