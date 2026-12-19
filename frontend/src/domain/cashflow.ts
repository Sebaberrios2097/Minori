import type { Currency, FinancialData, Transaction } from './models.ts';
import { isCommitmentDate, commitmentItemsThrough } from './commitments.ts';
import type { CardCycleEstimate } from './card-projections.ts';

/** Use exact arithmetic and explicitly report totals beyond the representable range. */
export function sumMinor(values: Iterable<number | null>): number | null {
  let total = 0n;
  for (const value of values) {
    if (value === null || !Number.isSafeInteger(value)) return null;
    total += BigInt(value);
  }
  return total > BigInt(Number.MAX_SAFE_INTEGER) || total < BigInt(Number.MIN_SAFE_INTEGER) ? null : Number(total);
}

export function recordedFlow(transactions: Transaction[]) {
  const income = sumMinor(transactions.filter(t => t.kind === 'income').map(t => t.amount.minor));
  const expenses = sumMinor(transactions.filter(t => t.kind === 'expense').map(t => -t.amount.minor));
  const net = sumMinor(transactions.filter(t => t.kind === 'income' || t.kind === 'expense').map(t => t.amount.minor));
  return { income, expenses, net, transactions };
}

/** A Monday-first calendar of recorded activity, not an inferred bank balance. */
export function monthlyCalendar(data: FinancialData, month: string, currency: Currency) {
  if (!isCommitmentDate(month + '-01')) throw new Error('Mes inválido.');
  const transactions = data.transactions.filter(t => t.amount.currency === currency && t.date.slice(0, 7) === month && isCommitmentDate(t.date));
  const first = new Date(month + '-01T00:00:00Z');
  const offset = (first.getUTCDay() + 6) % 7;
  const next = new Date(first); next.setUTCMonth(next.getUTCMonth() + 1); next.setUTCDate(0);
  const days = Array.from({ length: next.getUTCDate() }, (_, i) => {
    const date = month + '-' + String(i + 1).padStart(2, '0');
    return { date, ...recordedFlow(transactions.filter(t => t.date === date)) };
  });
  const cells = [...Array<null>(offset).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  const byProduct = [...new Set(transactions.map(t => t.productId))].map(productId => ({ productId, ...recordedFlow(transactions.filter(t => t.productId === productId)) }));
  return { ...recordedFlow(transactions), days, cells, byProduct };
}

export function undatedProjectionCandidates(data: FinancialData) {
  return data.commitments.filter(c => c.currency === 'CLP').flatMap(c => c.dueItems
    .filter(i => i.date === null && i.amountMinor > i.paidMinor)
    .map(i => ({ id: JSON.stringify([c.id, i.id]), name: c.name, direction: c.direction, minor: i.amountMinor - i.paidMinor })));
}

export type ProjectionScenario = { month: string; mode: 'full' } | { month: string; mode: 'partial'; minor: number };
type ForecastBase = { id: string; name: string; month: string; minor: number | null };
export type SimulatedForecastEntry = ForecastBase & { kind: 'simulated-payable' | 'simulated-receivable'; date: null; minor: number; remainingMinor: number; mode: ProjectionScenario['mode'] };
export type ForecastEntry = (ForecastBase & { kind: 'payable' | 'receivable' | 'card'; date: string }) | SimulatedForecastEntry;

/** A partial payment must be positive, exact and no greater than the outstanding balance. */
export function projectionScenarioAmount(pending: number, scenario: ProjectionScenario): number | null {
  if (!Number.isSafeInteger(pending) || pending <= 0 || !isCommitmentDate(scenario.month + '-01')) return null;
  const minor = scenario.mode === 'full' ? pending : scenario.minor;
  return Number.isSafeInteger(minor) && minor > 0 && minor <= pending ? minor : null;
}

/** Scenarios are monthly view state only and never imply a specific day or a real payment. */
export function forecastEntries(data: FinancialData, cycles: CardCycleEstimate[], excluded: ReadonlySet<string>, scenarios: Readonly<Record<string, ProjectionScenario>>, through?:string): ForecastEntry[] {
  const dated = data.commitments.filter(c => c.currency === 'CLP').flatMap<ForecastEntry>(c => (through?commitmentItemsThrough(c,through):c.dueItems)
    .filter(i => isCommitmentDate(i.date) && i.amountMinor > i.paidMinor)
    .map(i => ({ id: JSON.stringify([c.id, i.id]), name: c.name, date: i.date!, month: i.date!.slice(0, 7), kind: c.direction, minor: i.amountMinor - i.paidMinor })));
  const simulated = undatedProjectionCandidates(data).flatMap<SimulatedForecastEntry>(c => {
    const scenario = scenarios[c.id];
    if (!scenario) return [];
    const minor = projectionScenarioAmount(c.minor, scenario);
    return minor === null ? [] : [{ id: c.id, name: c.name, date: null, month: scenario.month, kind: c.direction === 'payable' ? 'simulated-payable' : 'simulated-receivable', mode: scenario.mode, minor, remainingMinor: c.minor - minor }];
  });
  const cardPayments = cycles.flatMap<ForecastEntry>(c => {
    const amount = c.amounts.find(a => a.currency === 'CLP');
    return c.payment && amount && !excluded.has(c.product.id) ? [{ id: JSON.stringify([c.product.id, c.installmentPayment?c.payment.date:c.cycle?.closingDate, c.installmentPayment?'installments':'card']), name: (c.product.alias ?? c.product.name)+(c.installmentPayment?' · Cuotas':''), date: c.payment.date, month: c.payment.date.slice(0, 7), kind: 'card', minor: amount.minor }] : [];
  });
  return [...dated, ...simulated, ...cardPayments].sort((a, b) => a.month.localeCompare(b.month) || (a.date ?? '\uffff').localeCompare(b.date ?? '\uffff'));
}

export function forecastTotals(entries: ForecastEntry[]) {
  const amount = (kind: ForecastEntry['kind']) => sumMinor(entries.filter(e => e.kind === kind).map(e => e.minor));
  const payable = amount('payable'), cards = amount('card'), receivable = amount('receivable');
  const simulatedPayable = amount('simulated-payable'), simulatedReceivable = amount('simulated-receivable');
  const baselinePayable = sumMinor([payable, cards]);
  const total = sumMinor([baselinePayable, simulatedPayable]);
  const totalReceivable = sumMinor([receivable, simulatedReceivable]);
  const baselineNet = sumMinor([receivable, baselinePayable === null ? null : -baselinePayable]);
  const net = sumMinor([totalReceivable, total === null ? null : -total]);
  return { payable, cards, receivable, simulatedPayable, simulatedReceivable, baselinePayable, total, totalReceivable, baselineNet, net };
}
