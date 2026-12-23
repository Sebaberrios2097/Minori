import { useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useData } from '../app/providers';
import { AmountInput } from '../components/amount-input';
import { Empty, SideDrawer } from '../components/ui';
import { allowsCategoryUsage, categoryPathName } from '../domain/categories';
import type { CategoryUsageKind, Currency, FinancialData, MovementRule, MovementRuleCondition } from '../domain/models';
import { minorAsInput, parseProductAmount } from '../domain/products';

type Field = MovementRuleCondition['field'];
type Operator = MovementRuleCondition['operator'];
type ConditionDraft = { id: string; field: Field; operator: Operator; value: string; currency: Currency; upper: string };
type RuleDraft = { id: string; name: string; enabled: boolean; conditions: ConditionDraft[]; categoryId: string; kind: CategoryUsageKind | ''; counterpartProductId: string };

const fields: Record<Field, string> = { description: 'Glosa bancaria', name: 'Nombre del movimiento', amount: 'Monto', product: 'Cuenta o producto', source: 'Origen' };
const operators: Record<Operator, string> = { contains: 'Contiene', equals: 'Es igual a', 'greater-than': 'Es mayor que', 'less-than': 'Es menor que', between: 'Está entre' };
const operatorOptions: Record<Field, Operator[]> = { description: ['contains', 'equals'], name: ['contains', 'equals'], amount: ['equals', 'greater-than', 'less-than', 'between'], product: ['equals'], source: ['equals'] };
const sources: Record<string, string> = { manual: 'Registro manual', okaname: 'Okaname', kane: 'Kane' };
const kinds: Record<CategoryUsageKind, string> = { expense: 'Gasto', income: 'Ingreso', transfer: 'Transferencia' };

function newCondition(field: Field = 'description'): ConditionDraft {
  return { id: crypto.randomUUID(), field, operator: operatorOptions[field][0], value: '', currency: 'CLP', upper: '' };
}

function editDraft(rule?: MovementRule): RuleDraft {
  if (!rule) return { id: crypto.randomUUID(), name: '', enabled: true, conditions: [newCondition()], categoryId: '', kind: '', counterpartProductId: '' };
  const conditions = rule.conditions.map(condition => {
    const draft = { ...newCondition(condition.field), operator: condition.operator };
    if (condition.field === 'amount') {
      const { currency, minor } = condition.amount;
      return { ...draft, currency, value: minorAsInput(minor, currency), upper: minorAsInput(condition.upperMinor, currency) };
    }
    return { ...draft, value: condition.value };
  });
  return { id: rule.id, name: rule.name, enabled: rule.enabled, conditions, categoryId: rule.action.categoryId ?? '', kind: rule.action.kind ?? '', counterpartProductId: rule.action.counterpartProductId ?? '' };
}

function buildRule(draft: RuleDraft): MovementRule {
  if (!draft.categoryId && !draft.kind) throw new Error('Selecciona una subcategoría o un tipo de movimiento.');
  const conditions = draft.conditions.map((condition): MovementRuleCondition => {
    const { field, operator, currency, value, upper } = condition;
    if (field === 'amount') {
      if (operator === 'contains') throw new Error('Selecciona una comparación de monto.');
      const amount = { currency, minor: parseProductAmount(value, currency, 'Monto') };
      const upperMinor = operator === 'between' ? parseProductAmount(upper, currency, 'Monto máximo') : undefined;
      if (upperMinor !== undefined && upperMinor < amount.minor) throw new Error('El monto máximo debe ser igual o mayor que el mínimo.');
      return { field, operator, amount, upperMinor };
    }
    if (field === 'product' || field === 'source') return { field, operator: 'equals', value };
    return { field, operator: operator === 'equals' ? 'equals' : 'contains', value: value.trim() };
  });
  return { id: draft.id, name: draft.name.trim(), enabled: draft.enabled, conditions,
    action: { categoryId: draft.categoryId || undefined, kind: draft.kind || undefined, counterpartProductId: draft.kind === 'transfer' ? draft.counterpartProductId : undefined } };
}

function productLabel(data: FinancialData, id: string) {
  const product = data.products.find(p => p.id === id);
  return product ? product.alias ?? product.name : 'Producto no disponible';
}

function describeCondition(data: FinancialData, condition: MovementRuleCondition) {
  if (condition.field === 'amount') {
    const { amount, upperMinor, operator } = condition;
    const value = minorAsInput(amount.minor, amount.currency).replace('.', ',');
    const upper = upperMinor === undefined ? '' : ` y ${minorAsInput(upperMinor, amount.currency).replace('.', ',')}`;
    return `${fields.amount} ${operators[operator].toLowerCase()} ${value}${upper} ${amount.currency}`;
  }
  const value = condition.field === 'product' ? productLabel(data, condition.value)
    : condition.field === 'source' ? sources[condition.value] : `«${condition.value}»`;
  return `${fields[condition.field]} ${operators[condition.operator].toLowerCase()} ${value}`;
}

export function MovementRules() {
  const { data, saving, update } = useData();
  const rules = data.movementRules ?? [];
  const [draft, setDraft] = useState<RuleDraft>();
  const [deleting, setDeleting] = useState<MovementRule>();
  const [applyToPast, setApplyToPast] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const activeProducts = data.products.filter(p => p.active);

  function open(rule?: MovementRule) {
    setError('');
    setMessage('');
    setApplyToPast(false);
    setDraft(editDraft(rule));
  }

  function change(patch: Partial<RuleDraft>) {
    setDraft(current => current && { ...current, ...patch });
  }

  function changeCondition(id: string, patch: Partial<ConditionDraft>) {
    setDraft(current => current && { ...current, conditions: current.conditions.map(condition => condition.id === id ? { ...condition, ...patch } : condition) });
  }

  async function save(event: FormEvent<HTMLFormElement>, close: () => void) {
    event.preventDefault();
    if (!draft || saving) return;
    setError('');
    try {
      const rule = buildRule(draft);
      const historical = draft.enabled && applyToPast;
      const original = historical ? new Map(data.transactions.map(t => [t.id, t])) : null;
      const updated = await update({ kind: 'save-movement-rule', rule, applyToPast: historical });
      close();
      if (!original) { setMessage('Regla guardada.'); return; }
      const changed = updated.transactions.filter(t => {
        const before = original.get(t.id);
        return before && (before.kind !== t.kind || before.categoryId !== t.categoryId || before.counterpartId !== t.counterpartId);
      }).length;
      setMessage(`Regla guardada. ${changed} ${changed === 1 ? 'movimiento anterior actualizado' : 'movimientos anteriores actualizados'}.`);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'No se pudo guardar la regla.'); }
  }

  async function move(id: string, ruleDirection: -1 | 1) {
    setError('');
    setMessage('');
    try { await update({ kind: 'move-movement-rule', ruleId: id, ruleDirection }); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'No se pudo cambiar el orden.'); }
  }

  async function remove(close: () => void) {
    if (!deleting || saving) return;
    setError('');
    try {
      await update({ kind: 'delete-movement-rule', ruleId: deleting.id });
      close();
      setMessage('Regla eliminada.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'No se pudo eliminar la regla.'); }
  }

  return <>
    <div className="page-heading"><div><h1>Reglas<span className="accent-dot">.</span></h1><p>Automatiza el tipo y la categoría de tus movimientos.</p></div>
      <div className="heading-actions"><button type="button" className="button primary" onClick={() => open()} disabled={saving || rules.length >= 50}><Plus size={18}/> Nueva regla</button></div>
    </div>
    {message && <p className="form-help" role="status">{message}</p>}
    {error && !draft && !deleting && <p className="form-error" role="alert">{error}</p>}
    {rules.length ? <section className="movement-rules-list" aria-label="Prioridad de las reglas">
      <p className="muted-text">Minori usa la primera regla activa que cumple todas las condiciones y puede ejecutar sus acciones.</p>
      {rules.map((rule, index) => <article className="panel settings-panel movement-rule-card" key={rule.id}>
        <div className="movement-rule-summary"><h2>{rule.name}</h2><small className="muted-text">{rule.enabled ? 'Activa' : 'Pausada'}</small>
          <ul>{rule.conditions.map((condition, i) => <li key={i}>{describeCondition(data, condition)}</li>)}</ul>
          {rule.action.kind && <p>Tipo de movimiento · {kinds[rule.action.kind]}</p>}
          {rule.action.counterpartProductId && <p>Contraparte · {productLabel(data, rule.action.counterpartProductId)}</p>}
          {rule.action.categoryId && <p>Subcategoría · {data.categories.some(c => c.id === rule.action.categoryId) ? categoryPathName(data.categories, rule.action.categoryId) : 'Subcategoría eliminada'}</p>}
        </div>
        <div className="heading-actions">
          <button type="button" className="icon-button" aria-label={`Subir prioridad de ${rule.name}`} disabled={saving || index === 0} onClick={() => void move(rule.id, -1)}><ArrowUp size={16}/></button>
          <button type="button" className="icon-button" aria-label={`Bajar prioridad de ${rule.name}`} disabled={saving || index === rules.length - 1} onClick={() => void move(rule.id, 1)}><ArrowDown size={16}/></button>
          <button type="button" className="icon-button" aria-label={`Editar ${rule.name}`} disabled={saving} onClick={() => open(rule)}><Pencil size={16}/></button>
          <button type="button" className="icon-button" aria-label={`Eliminar ${rule.name}`} disabled={saving} onClick={() => { setError(''); setMessage(''); setDeleting(rule); }}><Trash2 size={16}/></button>
        </div>
      </article>)}
    </section> : <section className="panel settings-panel"><Empty title="Sin reglas"/></section>}

    {draft && <SideDrawer title={rules.some(rule => rule.id === draft.id) ? 'Editar regla' : 'Nueva regla'} onClose={() => { setDraft(undefined); setError(''); }}>
      {close => <form className="form-stack" onSubmit={event => void save(event, close)}>
        <label>Nombre de la regla<input required maxLength={70} value={draft.name} onChange={event => change({ name: event.target.value })}/></label>
        <label className="checkbox-label"><input type="checkbox" checked={draft.enabled} onChange={event => change({ enabled: event.target.checked })}/> Regla activa</label>

        <h3>Si se cumplen todas estas condiciones</h3>
        {draft.conditions.map((condition, index) => <fieldset key={condition.id} className="form-stack rule-condition">
          <legend>Condición {index + 1}</legend>
          <div className="form-row">
            <label>Campo<select value={condition.field} onChange={event => changeCondition(condition.id, { ...newCondition(event.target.value as Field), id: condition.id })}>
              {Object.entries(fields).map(([field, label]) => <option key={field} value={field}>{label}</option>)}
            </select></label>
            <label>Comparación<select value={condition.operator} onChange={event => changeCondition(condition.id, { operator: event.target.value as Operator })}>
              {operatorOptions[condition.field].map(operator => <option key={operator} value={operator}>{operators[operator]}</option>)}
            </select></label>
          </div>
          {condition.field === 'amount' ? <div className="form-row">
            <label>Moneda<select value={condition.currency} onChange={event => changeCondition(condition.id, { currency: event.target.value as Currency, value: '', upper: '' })}><option>CLP</option><option>USD</option><option>CLF</option></select></label>
            <label>{condition.operator === 'between' ? 'Monto mínimo' : 'Monto'}<AmountInput required currency={condition.currency} value={condition.value} onValueChange={value => changeCondition(condition.id, { value })}/></label>
            {condition.operator === 'between' && <label>Monto máximo<AmountInput required currency={condition.currency} value={condition.upper} onValueChange={upper => changeCondition(condition.id, { upper })}/></label>}
          </div> : condition.field === 'product' || condition.field === 'source' ? <label>{fields[condition.field]}<select required value={condition.value} onChange={event => changeCondition(condition.id, { value: event.target.value })}>
            <option value="">Selecciona una opción</option>
            {condition.field === 'product' ? activeProducts.map(p => <option key={p.id} value={p.id}>{p.alias ?? p.name}</option>)
              : Object.entries(sources).map(([source, label]) => <option key={source} value={source}>{label}</option>)}
          </select></label> : <label>Texto<input required maxLength={90} value={condition.value} onChange={event => changeCondition(condition.id, { value: event.target.value })}/></label>}
          {draft.conditions.length > 1 && <button type="button" className="text-link" onClick={() => change({ conditions: draft.conditions.filter(c => c.id !== condition.id) })}>Quitar condición {index + 1}</button>}
        </fieldset>)}
        <button type="button" className="button secondary" disabled={draft.conditions.length >= 10} onClick={() => change({ conditions: [...draft.conditions, newCondition()] })}><Plus size={16}/> Añadir condición</button>

        <h3>Aplicar estas acciones</h3>
        <label>Tipo de movimiento<select value={draft.kind} onChange={event => change({ kind: event.target.value as RuleDraft['kind'], categoryId: '', counterpartProductId: '' })}>
          <option value="">Mantener el tipo existente</option>{Object.entries(kinds).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
        </select></label>
        {draft.kind === 'transfer' && <label>Producto de contraparte<select required value={draft.counterpartProductId} onChange={event => change({ counterpartProductId: event.target.value })}>
          <option value="">Selecciona la otra cuenta o tarjeta</option>{activeProducts.map(p => <option key={p.id} value={p.id}>{p.alias ?? p.name}</option>)}
        </select><small>Minori vincula ambos movimientos cuando coinciden en fecha, moneda y monto opuesto.</small></label>}
        <label>Subcategoría<select value={draft.categoryId} onChange={event => change({ categoryId: event.target.value })}>
          <option value="">Mantener la categoría existente</option>
          {data.categories.filter(c => c.parentId && (!draft.kind || allowsCategoryUsage(c.uses, draft.kind))).map(c => <option key={c.id} value={c.id}>{categoryPathName(data.categories, c.id)}</option>)}
        </select></label>
        <label className="checkbox-label"><input type="checkbox" disabled={!draft.enabled} checked={draft.enabled && applyToPast} onChange={event => setApplyToPast(event.target.checked)}/> Aplicar también a los movimientos anteriores</label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="heading-actions"><button type="button" className="button secondary" onClick={() => close()}>Cancelar</button><button className="button primary" disabled={saving}>Guardar regla</button></div>
      </form>}
    </SideDrawer>}
    {deleting && <SideDrawer title="Eliminar regla" onClose={() => { setDeleting(undefined); setError(''); }}>
      {close => <div className="form-stack"><p>Eliminar «{deleting.name}» detiene su aplicación futura. Se conservan las clasificaciones ya aplicadas.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="heading-actions"><button type="button" className="button secondary" onClick={() => close()}>Cancelar</button><button type="button" className="button danger" disabled={saving} onClick={() => void remove(close)}>Eliminar regla</button></div>
      </div>}
    </SideDrawer>}
  </>;
}
