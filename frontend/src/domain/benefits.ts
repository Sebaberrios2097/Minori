import type { FinancialProduct, ProductType } from './models';

export type BenefitKind = 'discount' | 'cashback' | 'installments' | 'special-price';
export type Benefit = {
  id: string; merchant: string; category: string; kind: BenefitKind; offer: string; description: string;
  institutionCode: string; institutionName: string; eligibleTypes: ProductType[];
  startsOn: string; endsOn: string; weekdays?: number[]; terms: string;
  source: 'demo' | 'provider'; sourceUrl?: string; verifiedAt?: string;
};
export function benefitsForDate(catalog: Benefit[], products: FinancialProduct[], date: string) {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return catalog.filter(b => b.startsOn <= date && b.endsOn >= date && (!b.weekdays?.length || b.weekdays.includes(weekday))).map(benefit => ({ benefit, products: products.filter(p => p.active && p.institutionCode === benefit.institutionCode && benefit.eligibleTypes.includes(p.type)) })).filter(row => row.products.length > 0);
}
export function addDays(date: string, amount: number) {
  const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate()+amount); return d.toISOString().slice(0,10);
}
