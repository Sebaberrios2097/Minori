import { isMovementProduct, parseMovementMinor } from './movements.ts';
import type { CreditBalance, FinancialProduct, Money } from './models';

export type KaneExpense = { id: string; name: string; productId: string; productName: string; date: string; amount: Money; categoryName?: string };
export type KaneProduct = { id: string; name: string; type?: string; institutionName?: string; numberLast4?: string; balances: unknown[] };
export type KaneFile = { expenses: KaneExpense[]; products: KaneProduct[]; transfers: number };
export const normalize = (value: string) => value.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

export function readKaneFile(value: unknown): KaneFile {
  if (!object(value) || !Array.isArray(value.expenses) || !Array.isArray(value.products)) throw new Error('Elige un JSON de Kane con los gastos y sus productos.');
  const expenses: KaneExpense[] = [];
  const seen = new Set<string>();
  let transfers = 0;
  for (const [index, row] of value.expenses.entries()) {
    if (object(row) && row.isTransfer === true) { transfers++; continue; }
    if (!object(row) || row.isTransfer !== false || typeof row.id !== 'string' || !/^[a-zA-Z0-9_-]{1,145}$/.test(row.id)
      || seen.has(row.id) || typeof row.name !== 'string' || !row.name.trim() || typeof row.productId !== 'string' || !row.productId
      || typeof row.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)
      || (row.currency !== 'CLP' && row.currency !== 'USD') || typeof row.amount !== 'number' || row.amount >= 0
      || (row.currency === 'CLP' && !Number.isSafeInteger(row.amount))) throw new Error(`Revisa el gasto de Kane en la fila ${index + 1}.`);
    const minor = parseMovementMinor(String(-row.amount), row.currency);
    if (!Number.isSafeInteger(minor)) throw new Error(`El monto de la fila ${index + 1} no tiene una precisión válida.`);
    seen.add(row.id);
    expenses.push({ id: `kane-${row.id}`, name: row.name.trim(), productId: row.productId,
      productName: typeof row.productName === 'string' ? row.productName : 'Producto de Kane', date: row.date,
      amount: { minor: -minor, currency: row.currency }, categoryName: typeof row.categoryName === 'string' ? row.categoryName : undefined });
  }
  if (!expenses.length || expenses.length > 1000) throw new Error('El archivo debe contener entre 1 y 1000 gastos en CLP o USD.');
  const products: KaneProduct[] = value.products.flatMap(p => object(p) && typeof p.id === 'string' && typeof p.name === 'string' ? [{
    id: p.id, name: p.name, type: typeof p.type === 'string' ? p.type : undefined,
    institutionName: typeof p.institutionName === 'string' ? p.institutionName : undefined,
    numberLast4: typeof p.numberLast4 === 'string' && /^\d{4}$/.test(p.numberLast4) ? p.numberLast4 : undefined,
    balances: Array.isArray(p.balances) ? p.balances : [],
  }] : []);
  if (new Set(products.map(p => p.id)).size !== products.length) throw new Error('El archivo contiene productos de Kane repetidos.');
  return { expenses, products, transfers };
}

const chileDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' });
const productTypes = new Map<string, FinancialProduct['type']>([
  ['creditCard', 'credit-card'], ['depositaryAccount', 'depositary'], ['depositaryAccountCreditLine', 'credit-line'], ['cash', 'cash'],
]);

export function kaneTargets(source: KaneProduct | undefined, rows: KaneExpense[], products: FinancialProduct[]) {
  const type = productTypes.get(source?.type ?? '');
  return products.filter(p => p.type === type && rows.every(row => isMovementProduct(p, 'expense', row.amount.currency)));
}

function observedDate(asOf: unknown) {
  if (typeof asOf !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(asOf) || !Number.isFinite(Date.parse(asOf))) return;
  const parts = chileDate.formatToParts(new Date(asOf));
  return ['year', 'month', 'day'].map(part => parts.find(p => p.type === part)?.value).join('-');
}

function minorUnits(amount: unknown, currency: Money['currency']) {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || (currency === 'CLP' && !Number.isSafeInteger(amount))) return NaN;
  return amount === 0 ? 0 : Math.sign(amount) * parseMovementMinor(String(Math.abs(amount)), currency);
}

function draftProduct(source: KaneProduct, type: FinancialProduct['type'], prefix: string, products: FinancialProduct[]) {
  const id = prefix + source.id;
  if (productTypes.get(source.type ?? '') !== type || !/^[a-zA-Z0-9_-]+$/.test(source.id) || id.length > 150 || !source.name.trim()) return;
  const institutionName = source.institutionName?.trim().slice(0, 60) || undefined;
  const name = source.name.trim().slice(0, 70);
  if (products.some(p => p.id === id || (p.type === type && normalize(p.institutionName ?? '') === normalize(institutionName ?? '')
    && (p.last4 && source.numberLast4 ? p.last4 === source.numberLast4 : normalize(p.name) === normalize(name))))) return;
  return { id, name, institutionName, last4: source.numberLast4, country: 'CL', type, source: 'manual', active: true } as const;
}

function creditSnapshot(source: KaneProduct) {
  const creditBalances: CreditBalance[] = [];
  const dates = new Set<string>();
  for (const balance of source.balances) {
    if (!object(balance) || (balance.currency !== 'CLP' && balance.currency !== 'USD')) continue;
    const { currency } = balance;
    const date = observedDate(balance.asOf);
    const limitMinor = minorUnits(balance.creditLimit, currency);
    const usedMinor = minorUnits(balance.creditUsed, currency);
    if (!date || !Number.isSafeInteger(limitMinor) || !Number.isSafeInteger(usedMinor) || limitMinor < 0 || usedMinor < 0
      || creditBalances.some(b => b.currency === currency)) return;
    dates.add(date);
    creditBalances.push({ currency, limitMinor, usedMinor, availableMinor: Math.max(0, limitMinor - usedMinor) });
  }
  if (dates.size === 1 && creditBalances.some(b => b.currency === 'CLP')) {
    return { balanceReferenceDate: [...dates][0], creditBalances };
  }
}

export function newKaneProduct(source: KaneProduct, expenses: KaneExpense[], products: FinancialProduct[]): FinancialProduct | undefined {
  if (source.type === 'creditCard') {
    const card = draftProduct(source, 'credit-card', 'kane-card-', products);
    const snapshot = card && creditSnapshot(source);
    if (card && snapshot && expenses.every(row => snapshot.creditBalances.some(b => b.currency === row.amount.currency))) {
      return { ...card, ...snapshot };
    }
  }
  if (source.type === 'depositaryAccount') {
    const account = draftProduct(source, 'depositary', 'kane-account-', products);
    const currency = expenses[0]?.amount.currency;
    if (!account || !currency || expenses.some(row => row.amount.currency !== currency)) return;
    const readings = source.balances.filter((b): b is Record<string, unknown> => object(b) && b.currency === currency);
    if (readings.length !== 1) return;
    const balanceReferenceDate = observedDate(readings[0].asOf);
    const minor = minorUnits(readings[0].available, currency);
    if (balanceReferenceDate && Number.isSafeInteger(minor)) {
      return { ...account, balanceReferenceDate, availableBalance: { currency, minor }, creditBalances: [] };
    }
  }
}

export function kaneLineOptions(account: FinancialProduct, sources: KaneProduct[], products: FinancialProduct[]): FinancialProduct[] {
  const institution = normalize(account.institutionName ?? '');
  const currency = account.availableBalance?.currency;
  if (!institution || !currency) return [];
  return sources.flatMap(source => {
    if (normalize(source.institutionName ?? '') !== institution) return [];
    const line = draftProduct(source, 'credit-line', 'kane-line-', products);
    const snapshot = line && creditSnapshot(source);
    return line && snapshot?.creditBalances.some(b => b.currency === currency)
      ? [{ ...line, ...snapshot, linkedDepositAccountId: account.id }] : [];
  });
}
