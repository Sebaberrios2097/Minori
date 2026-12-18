import { useState, type FormEvent } from 'react';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { useData } from '../app/providers';
import { CategorySelect, SegmentedChoice, SideDrawer } from '../components/ui';
import { clp, moneyDate, productLabel } from '../domain/finance';
import type { AccountKind, Commitment, CommitmentSchedule, FinancialProduct, ProductType, RepeatUnit } from '../domain/models';
import { commitmentSchedulePreview, frequencyPresets, isCommitmentDate, MAX_COMMITMENT_OCCURRENCES, MAX_REPEAT_INTERVAL } from '../domain/commitments';

const amountValid = (v: string) => Number.isSafeInteger(Number(v)) && Number(v) > 0 && v.trim().length > 0;
const id = () => crypto.randomUUID();
export { MovementForm } from './movement-editor';
export function AccountForm({ onClose }: { onClose: () => void }) {
  const { update } = useData(); const [type, setType] = useState<ProductType>('depositary'); const [kind, setKind] = useState<AccountKind>('checking'); const [name, setName] = useState(''); const [bank, setBank] = useState(''); const [last4, setLast4] = useState(''); const [balance, setBalance] = useState('0'); const [limit, setLimit] = useState(''); const [error, setError] = useState(''); const credit = type === 'credit-card' || type === 'credit-line';
  const submit = (e: FormEvent) => { e.preventDefault(); if (['cash','investment','time-deposit'].includes(type)) { setError('Este tipo de producto no se puede agregar manualmente.'); return; } const n = Number(balance), l = Number(limit); if (!name.trim() || !Number.isSafeInteger(n) || n < 0 || (credit && (!amountValid(limit) || n > l)) || (last4 && !/^\d{4}$/.test(last4))) { setError('Verifica el monto, cupo y últimos cuatro dígitos.'); return; } const product: FinancialProduct = { id: id(), name: name.trim(), country: 'CL', institutionName: bank.trim() || undefined, type, accountKind: type === 'depositary' ? kind : undefined, last4: last4 || undefined, availableBalance: credit ? undefined : { minor: n, currency: 'CLP' }, creditBalances: credit ? [{ currency: 'CLP', limitMinor: l, usedMinor: n, availableMinor: l - n }] : [], source: 'manual', active: true }; try { update(d => ({ ...d, products: [...d.products, product] })); onClose(); } catch (err) { setError(err instanceof Error ? err.message : "No se pudo guardar el producto."); } };
  return <SideDrawer title="Agregar producto financiero" onClose={onClose}><form onSubmit={submit} className="form-stack"><label>Tipo<select value={type} onChange={e => setType(e.target.value as ProductType)}>{Object.entries(productLabel).filter(([value]) => !['cash','investment','time-deposit'].includes(value)).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>{type === 'depositary' && <label>Clase de cuenta<select value={kind} onChange={e => setKind(e.target.value as AccountKind)}><option value="checking">Corriente</option><option value="sight">Vista</option><option value="savings">Ahorro</option><option value="wallet">Billetera digital</option><option value="other">Otra</option></select></label>}<label>Nombre<input required maxLength={70} value={name} onChange={e => setName(e.target.value)} placeholder="Ej. Cuenta principal"/></label>{type !== 'cash' && <><label>Institución (opcional)<input value={bank} onChange={e => setBank(e.target.value)} maxLength={60}/></label><label>Últimos 4 dígitos (opcional)<input inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={last4} onChange={e => setLast4(e.target.value.replace(/\D/g, ''))}/></label></>}<label>{credit ? 'Cupo utilizado (CLP)' : 'Saldo inicial (CLP)'}<input type="number" min="0" step="1" required value={balance} onChange={e => setBalance(e.target.value)}/></label>{credit && <label>Cupo total (CLP)<input type="number" required min="1" step="1" value={limit} onChange={e => setLimit(e.target.value)}/></label>}{error && <p className="form-error" role="alert">{error}</p>}<p className="form-help">No ingreses números completos de tarjetas ni datos bancarios reales.</p><div className="drawer-actions"><button className="button secondary" type="button" onClick={onClose}>Cancelar</button><button className="button primary">Agregar producto</button></div></form></SideDrawer>;
}
const shortDate = (date: string) => new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'));
type FrequencyKey = typeof frequencyPresets[number]['key'] | 'custom';

export function CommitmentForm({ onClose }: { onClose: () => void }) {
  const { data, update } = useData();
  const [direction, setDirection] = useState<Commitment['direction']>('payable');
  const [type, setType] = useState<Commitment['type']>('balance');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(moneyDate());
  const [noDeadline, setNoDeadline] = useState(false);
  const [frequency, setFrequency] = useState<FrequencyKey>('monthly');
  const [interval, setInterval] = useState('1');
  const [unit, setUnit] = useState<RepeatUnit>('month');
  const [endKind, setEndKind] = useState<CommitmentSchedule['end']['kind']>('count');
  const [count, setCount] = useState('3');
  const [endDate, setEndDate] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  const repeated = type !== 'balance';
  const preset = frequencyPresets.find(p => p.key === frequency);
  const schedule: CommitmentSchedule | undefined = repeated ? {
    firstDate: date,
    frequency: preset ? { every: preset.every, unit: preset.unit } : { every: Number(interval), unit },
    end: endKind === 'count' ? { kind: 'count', count: Number(count) } : { kind: 'date', date: endDate },
  } : undefined;
  let preview: ReturnType<typeof commitmentSchedulePreview> | null = null;
  let previewError = '';
  if (schedule && amountValid(amount)) {
    try { preview = commitmentSchedulePreview(schedule, Number(amount)); }
    catch (err) { previewError = err instanceof Error ? err.message : 'No se pudo calcular el plan.'; }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault(); setError('');
    if (!name.trim() || !amountValid(amount)) { setError('Completa el nombre y un monto válido.'); return; }
    try {
      if (!repeated && !noDeadline && !isCommitmentDate(date)) throw new Error('Indica una fecha de vencimiento válida o selecciona sin fecha límite.');
      const dates = schedule ? commitmentSchedulePreview(schedule, Number(amount)).dates : [noDeadline ? null : date];
      const c: Commitment = {
        id: id(), name: name.trim(), description: description.trim() || undefined, direction,
        categoryId: category || undefined, currency: 'CLP', type, schedule,
        dueItems: dates.map(dueDate => ({ id: id(), date: dueDate, amountMinor: Number(amount), paidMinor: 0 })),
      };
      update(d => ({ ...d, commitments: [...d.commitments, c] }));
      onClose();
    } catch (err) { setError(err instanceof Error ? err.message : 'No pudimos registrar el compromiso.'); }
  };

  return <SideDrawer title="Nuevo compromiso" onClose={onClose}>
    <form className="form-stack" onSubmit={submit}>
      <SegmentedChoice<Commitment['direction']> label="Tipo de compromiso" options={[{value:'payable',label:'Por pagar',icon:ArrowUpRight,tone:'expense'},{value:'receivable',label:'Por cobrar',icon:ArrowDownLeft,tone:'income'}]} value={direction} onChange={value => { setDirection(value); setCategory(''); }}/>
      <label>Nombre<input required value={name} onChange={e => setName(e.target.value)} maxLength={90}/></label>
      <CategorySelect categories={data.categories} usage={direction === 'payable' ? 'expense' : 'income'} value={category} onChange={setCategory}/>
      <label>Modalidad de pago<select value={type} onChange={e => { setType(e.target.value as Commitment['type']); setError(''); }}>
        <option value="balance">Saldo único (sin repetición)</option>
        <option value="installments">En cuotas</option>
        <option value="recurring">Pago recurrente</option>
      </select></label>
      <div className={!repeated && noDeadline ? undefined : 'form-row'}>
        <label>{repeated ? (type === 'installments' ? 'Monto por cuota (CLP)' : 'Monto por período (CLP)') : 'Monto total (CLP)'}<input type="number" min="1" step="1" required value={amount} onChange={e=>setAmount(e.target.value)}/></label>
        {(repeated || !noDeadline) && <label>{repeated ? 'Primer vencimiento' : 'Vencimiento'}<input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label>}
      </div>
      {!repeated && <><label className="checkbox-label"><input type="checkbox" checked={noDeadline} onChange={e=>setNoDeadline(e.target.checked)}/> Sin fecha límite</label>{noDeadline && <p className="form-help">El saldo queda pendiente hasta liquidarlo y no se incluye en las proyecciones mensuales.</p>}</>}
      {repeated && <fieldset className="commitment-schedule-fields">
        <legend>Repetición y duración</legend>
        <label>Frecuencia<select value={frequency} onChange={e=>setFrequency(e.target.value as FrequencyKey)}>{frequencyPresets.map(p=><option key={p.key} value={p.key}>{p.label}</option>)}<option value="custom">Personalizada</option></select></label>
        {frequency==='custom' && <div className="form-row">
          <label>Repetir cada<input type="number" required min="1" max={MAX_REPEAT_INTERVAL} step="1" value={interval} onChange={e=>setInterval(e.target.value)}/></label>
          <label>Unidad<select value={unit} onChange={e=>setUnit(e.target.value as RepeatUnit)}><option value="day">Día(s)</option><option value="week">Semana(s)</option><option value="month">Mes(es)</option><option value="year">Año(s)</option></select></label>
        </div>}
        <label>Termina<select value={endKind} onChange={e=>setEndKind(e.target.value as CommitmentSchedule['end']['kind'])}><option value="count">Después de una cantidad de pagos</option><option value="date">En una fecha de término</option></select></label>
        {endKind==='count' ? <label>Cantidad total de pagos<input type="number" min="1" max={MAX_COMMITMENT_OCCURRENCES} step="1" required value={count} onChange={e=>setCount(e.target.value)}/></label> : <label>Hasta (inclusive)<input type="date" min={date || undefined} value={endDate} required onChange={e=>setEndDate(e.target.value)}/></label>}
        {preview && <div className="commitment-schedule-preview" aria-live="polite"><div><span>Importe total previsto</span><strong>{clp(preview.totalMinor)}</strong></div><dl><div><dt>Pagos programados</dt><dd>{preview.dates.length}</dd></div><div><dt>Último vencimiento</dt><dd>{shortDate(preview.dates[preview.dates.length-1])}</dd></div></dl></div>}
        {previewError && <p className="form-help">{previewError}</p>}
        <p className="form-help">El primer vencimiento cuenta como el primer pago.</p>
      </fieldset>}
      <label>Notas (opcional)<textarea rows={3} value={description} onChange={e=>setDescription(e.target.value)} maxLength={200}/></label>
      {!repeated && amountValid(amount) && <p className="form-help">Pendiente inicial: {clp(Number(amount))}.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="drawer-actions"><button type="button" className="button secondary" onClick={onClose}>Cancelar</button><button className="button primary">Guardar compromiso</button></div>
    </form>
  </SideDrawer>;
}
