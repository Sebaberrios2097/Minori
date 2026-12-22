import type { FinancialData, FinancialProduct, Transaction } from '../../frontend/src/domain/models.ts';
import { availableWithCreditLines, categorySpending, financialProductSections, formatMoney, latestMovements, moneyDate, summarizeMonth } from '../../frontend/src/domain/finance.ts';
import { cardCycleEstimates } from '../../frontend/src/domain/card-projections.ts';
import { forecastEntries, forecastTotals } from '../../frontend/src/domain/cashflow.ts';
import { commitmentListRows, partitionCommitmentRows, groupCommitmentRows } from '../../frontend/src/domain/commitment-list.ts';
import { commitmentMonthEnd } from '../../frontend/src/domain/commitments.ts';

export const amountLabel = (minor: number | null) => minor === null || !Number.isSafeInteger(minor) ? 'Fuera de rango' : formatMoney({ minor, currency: 'CLP' });
export const productName = (p: FinancialProduct) => p.alias || p.name;
export const productFor = (data: FinancialData, t: Transaction) => data.products.find(p => p.id === t.productId);
export function overview(data: FinancialData, month: string) {
  return { availability: availableWithCreditLines(data), totals: summarizeMonth(data, month), categories: categorySpending(data.categories, data.transactions, month).filter(c => c.amount > 0), latest: latestMovements(data.transactions.filter(t => t.date.startsWith(month)), 5) };
}
export const accounts = (data: FinancialData) => financialProductSections(data.products, true);
export function projection(data: FinancialData, month: string, today = moneyDate()) {
  const entries = forecastEntries(data, cardCycleEstimates(data, today), new Set(), {}, commitmentMonthEnd(month)).filter(e => e.month === month);
  return { entries, totals: forecastTotals(entries) };
}
export function commitments(data: FinancialData, month: string, today = moneyDate()) {
  return partitionCommitmentRows(commitmentListRows(data.commitments, data.categories, data.transactions, today), month).map(section => ({ ...section, groups: groupCommitmentRows(section.rows) }));
}
