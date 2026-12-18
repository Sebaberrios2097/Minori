import { useState } from 'react';
import { CategoryIcon } from './category-icons';
import { Empty } from './ui';
import { expenseBreakdown, formatMoney, type CategorySpend, type ExpenseGrouping } from '../domain/finance';
import type { Currency } from '../domain/models';

export function ExpenseGroupingControl({ value, onChange }: { value: ExpenseGrouping; onChange: (value: ExpenseGrouping) => void }) {
  return <div className="expense-grouping" role="group" aria-label="Agrupar gastos">
    <button type="button" aria-pressed={value === 'classified'} onClick={() => onChange('classified')}>Categoría / subcategoría</button>
    <button type="button" aria-pressed={value === 'category'} onClick={() => onChange('category')}>Por categoría</button>
  </div>;
}

export function ExpenseBreakdown({ rows, currency = 'CLP', limit }: { rows: CategorySpend[]; currency?: Currency; limit?: number }) {
  const [grouping, setGrouping] = useState<ExpenseGrouping>('classified');
  const [showAll, setShowAll] = useState(false);
  const items = expenseBreakdown(rows, grouping);
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  const visible = limit && !showAll ? items.slice(0,limit) : items;
  if (!total) return <Empty title="Sin gastos en el periodo"/>;
  return <>
    <ExpenseGroupingControl value={grouping} onChange={value => { setGrouping(value); setShowAll(false); }}/>
    <div className="expense-breakdown-list">{visible.map(item => <div className="expense-breakdown-row" key={item.id}>
      <span className="expense-breakdown-name"><CategoryIcon {...item} size={26}/><span>{item.name}</span></span>
      <strong>{formatMoney({ minor:item.amount, currency })}</strong>
      <div className="bar-track"><div className="bar-fill" style={{ background:item.color, width:`${item.amount/total*100}%` }}/></div>
    </div>)}</div>
    {limit && items.length > limit && <button className="expense-more" type="button" aria-expanded={showAll} onClick={() => setShowAll(v=>!v)}>{showAll ? 'Ver menos' : `Ver todos (${items.length})`}</button>}
  </>;
}
