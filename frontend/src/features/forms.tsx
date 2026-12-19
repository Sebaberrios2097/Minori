import { useState, type FormEvent } from 'react';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { useData } from '../app/providers';
import { SegmentedChoice } from '../components/ui';
import { CategoryChooser } from './movement-editor';
import { CategoryPill, CenteredMovementDialog } from '../components/movement-ui';
import { AmountInput } from '../components/amount-input';
import type { CloseDialog } from '../components/modal-dialog';
import { clp, moneyDate } from '../domain/finance';
import type { Commitment, CommitmentSchedule, RepeatUnit } from '../domain/models';
import { commitmentSchedulePreview, frequencyPresets, isCommitmentDate, MAX_COMMITMENT_OCCURRENCES, MAX_REPEAT_INTERVAL, subscriptionPlanLocked, frequencyLabel } from '../domain/commitments';

const amountValid = (v: string) => Number.isSafeInteger(Number(v)) && Number(v) > 0 && v.trim().length > 0;
const id = () => crypto.randomUUID();
export { MovementForm } from './movement-editor';
export { AccountForm } from './account-form';
const shortDate = (date: string) => new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'));
type FrequencyKey = typeof frequencyPresets[number]['key'] | 'custom';

export function CommitmentForm({ onClose, commitment }: { onClose: () => void; commitment?:Commitment }) {
  const { data, update } = useData();
  const initial=commitment?.schedule;
  const linked=!!commitment&&data.transactions.some(t=>t.commitmentLink?.commitmentId===commitment.id);
  const locked=subscriptionPlanLocked(commitment,linked,moneyDate());
  const [direction, setDirection] = useState<Commitment['direction']>(commitment?.direction??'payable');
  const [type, setType] = useState<Commitment['type']>(commitment?.type??'balance');
  const [name, setName] = useState(commitment?.name??'');
  const [amount, setAmount] = useState(commitment?String(commitment.dueItems[0]?.amountMinor??''):'');
  const [date, setDate] = useState(initial?.firstDate??commitment?.dueItems[0]?.date??moneyDate());
  const [noDeadline, setNoDeadline] = useState(commitment?.type==='balance'&&commitment.dueItems[0]?.date===null);
  const [frequency, setFrequency] = useState<FrequencyKey>(initial?frequencyPresets.find(p=>p.every===initial.frequency.every&&p.unit===initial.frequency.unit)?.key??'custom':'monthly');
  const [interval, setInterval] = useState(String(initial?.frequency.every??1));
  const [unit, setUnit] = useState<RepeatUnit>(initial?.frequency.unit??'month');
  const [endKind, setEndKind] = useState<CommitmentSchedule['end']['kind']>(initial?.end.kind??'count');
  const [count, setCount] = useState(String(initial?.end.kind==='count'?initial.end.count:3));
  const [endDate, setEndDate] = useState(initial?.end.kind==='date'?initial.end.date:'');
  const [category, setCategory] = useState(commitment?.categoryId??'');
  const [cardProductId,setCardProductId]=useState(commitment?.cardProductId??'');
  const cards=data.products.filter(p=>p.active&&p.type==='credit-card'&&p.creditBalances.some(b=>b.currency==='CLP'));
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [description, setDescription] = useState(commitment?.description??'');
  const [error, setError] = useState('');

  const repeated = type !== 'balance';
  const preset = frequencyPresets.find(p => p.key === frequency);
  const schedule: CommitmentSchedule | undefined = locked ? initial : repeated ? {
    firstDate: date,
    frequency: preset ? { every: preset.every, unit: preset.unit } : { every: Number(interval), unit },
    end: endKind === 'indefinite' ? {kind:'indefinite'} : endKind === 'count' ? { kind: 'count', count: Number(count) } : { kind: 'date', date: endDate },
  } : undefined;
  let preview: ReturnType<typeof commitmentSchedulePreview> | null = null;
  let previewError = '';
  if (!locked&&schedule && amountValid(amount)) {
    try { preview = commitmentSchedulePreview(schedule, Number(amount)); }
    catch (err) { previewError = err instanceof Error ? err.message : 'No se pudo calcular el plan.'; }
  }

  const submit = async (e: FormEvent, close: CloseDialog) => {
    e.preventDefault(); setError('');
    if (!name.trim() || !amountValid(amount)) { setError('Completa el nombre y un monto válido.'); return; }
    try {
      if (!repeated && !noDeadline && !isCommitmentDate(date)) throw new Error('Indica una fecha de vencimiento válida o selecciona sin fecha límite.');
      const dates = locked?[]:schedule ? commitmentSchedulePreview(schedule, Number(amount)).dates : [noDeadline ? null : date];
      const dueItems=locked&&commitment?commitment.dueItems.map(i=>({...i,paidMinor:0})):dates.map(dueDate=>({id:commitment?.dueItems.find(i=>i.date===dueDate)?.id??(type==='balance'&&commitment?.type==='balance'?commitment.dueItems[0]?.id:undefined)??id(),date:dueDate,amountMinor:Number(amount),paidMinor:0}));
      const c: Commitment = {
        id: commitment?.id??id(), name: name.trim(), description: description.trim() || undefined, direction,
        categoryId: category || undefined, cardProductId:cardProductId||undefined, currency: 'CLP', type, schedule,
        dueItems,
      };
      await update({kind:commitment?'update-commitment':'create-commitment',commitment:c});
      close();
    } catch (err) { setError(err instanceof Error ? err.message : 'No pudimos registrar el compromiso.'); }
  };

  return <CenteredMovementDialog title={commitment?"Editar compromiso":"Nuevo compromiso"} onClose={onClose} wide={false}>
    {close=><form className="movement-form" onSubmit={e=>submit(e,close)}><div className="movement-form-body form-stack commitment-modal-body">
      <fieldset className="commitment-edit-fieldset" disabled={linked}><SegmentedChoice<Commitment['direction']> label="Tipo de compromiso" options={[{value:'payable',label:'Por pagar',icon:ArrowUpRight,tone:'expense'},{value:'receivable',label:'Por cobrar',icon:ArrowDownLeft,tone:'income'}]} value={direction} onChange={value => { if(value!==direction){setDirection(value); setCategory(''); setCategoryOpen(false);} }}/></fieldset>{linked&&<p className="form-help">El tipo no se puede cambiar mientras existan movimientos vinculados.</p>}
      <label className="movement-name-field"><span>Nombre</span><input required value={name} onChange={e => setName(e.target.value)} maxLength={90}/></label>
      <div className="movement-category-field"><span className="movement-field-heading">Categoría</span><CategoryPill categories={data.categories} id={category} onClick={()=>setCategoryOpen(open=>!open)} expanded={categoryOpen}/>
        {categoryOpen&&<CategoryChooser categories={data.categories} usage={direction==='payable'?'expense':'income'} value={category} onChange={value=>{setCategory(value);setCategoryOpen(false);}}/>}
      </div>
      <label>Tarjeta de crédito (opcional)<select value={cardProductId} onChange={e=>setCardProductId(e.target.value)}><option value="">Sin tarjeta asociada</option>{cards.map(p=><option key={p.id} value={p.id}>{p.alias??p.name}{p.last4?' · •••• '+p.last4:''}</option>)}</select></label>
      {locked?<section className="commitment-schedule-fields"><h3>Plan de suscripción</h3><p>{clp(Number(amount))} · {frequencyLabel(initial!.frequency)} · Desde {shortDate(initial!.firstDate)}</p><p className="form-help">La suscripción ya comenzó, finalizó o tiene abonos. Puedes editar sus datos generales; para cambiar condiciones futuras, finaliza esta recurrencia y crea otra.</p></section>:<>
      <label>Modalidad de pago<select value={type} onChange={e => { setType(e.target.value as Commitment['type']); if(e.target.value!=='recurring'&&endKind==='indefinite')setEndKind('count'); setError(''); }}>
        <option value="balance">Saldo único (sin repetición)</option>
        <option value="installments">En cuotas</option>
        <option value="recurring">Pago recurrente</option>
      </select></label>
      <div className={!repeated && noDeadline ? 'commitment-amount-row' : 'form-row commitment-amount-row'}>
        <label className={"movement-amount-field kind-"+(direction==="payable"?"expense":"income")}><span>{repeated ? (type === "installments" ? "Monto por cuota" : "Monto por período") : "Monto total"}</span><span className="movement-amount-input"><span aria-hidden="true">$</span><AmountInput aria-label="Monto en pesos chilenos" currency="CLP" required value={amount} onValueChange={setAmount}/><small>CLP</small></span></label>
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
        <label>Termina<select value={endKind} onChange={e=>setEndKind(e.target.value as CommitmentSchedule['end']['kind'])}><option value="count">Después de una cantidad de pagos</option><option value="date">En una fecha de término</option>{type==="recurring"&&<option value="indefinite">Sin fecha de término (suscripción)</option>}</select></label>
        {endKind==='count' ? <label>Cantidad total de pagos<input type="number" min="1" max={MAX_COMMITMENT_OCCURRENCES} step="1" required value={count} onChange={e=>setCount(e.target.value)}/></label> : endKind==='date'?<label>Hasta (inclusive)<input type="date" min={date || undefined} value={endDate} required onChange={e=>setEndDate(e.target.value)}/></label>:<p className="form-help">Se proyectará cada período hasta que finalices la recurrencia.</p>}
        {preview && endKind!=='indefinite' && <div className="commitment-schedule-preview" aria-live="polite"><div><span>Importe total previsto</span><strong>{clp(preview.totalMinor)}</strong></div><dl><div><dt>Pagos programados</dt><dd>{preview.dates.length}</dd></div><div><dt>Último vencimiento</dt><dd>{shortDate(preview.dates[preview.dates.length-1])}</dd></div></dl></div>}
        {previewError && <p className="form-help">{previewError}</p>}
        <p className="form-help">El primer vencimiento cuenta como el primer pago.</p>
      </fieldset>}
      </>}
      <label className="commitment-notes">Notas (opcional)<textarea rows={3} value={description} onChange={e=>setDescription(e.target.value)} maxLength={200}/></label>
      {!commitment&&!repeated && amountValid(amount) && <p className="form-help">Pendiente inicial: {clp(Number(amount))}.</p>}
      {commitment&&linked&&<p className="form-help">Los abonos y devoluciones vinculados se conservan y el saldo pendiente se recalcula al guardar.</p>}
      {commitment&&initial?.end.kind==='indefinite'&&!initial.end.date&&<button className="button secondary" type="button" onClick={async()=>{if(!window.confirm('¿Detener los vencimientos futuros de esta suscripción?'))return;try{await update({kind:'end-commitment',commitmentId:commitment.id});close();}catch(err){setError(err instanceof Error?err.message:'No se pudo finalizar.');}}}>Finalizar suscripción</button>}
      {error && <p className="form-error" role="alert">{error}</p>}
      </div><div className="movement-form-footer"><button type="button" className="button secondary" onClick={()=>close()}>Cancelar</button><button className="button primary">{commitment?'Guardar cambios':'Guardar compromiso'}</button></div>
    </form>}
  </CenteredMovementDialog>;
}
