import { AmountInput } from '../components/amount-input';
import { clp, pendingCommitmentAmount } from '../domain/finance';
import { impactsBalance } from '../domain/movements';
import type { FinancialData, FinancialProduct, TransactionKind } from '../domain/models';

export function ReferenceField({product,date,included,onChange}:{product?:FinancialProduct;date:string;included?:boolean;onChange:(v:boolean)=>void}){
  if(!product?.balanceReferenceDate)return null;
  return <div className="form-stack"><strong>{product.alias??product.name}</strong>{date===product.balanceReferenceDate&&<label className="checkbox-label"><input type="checkbox" checked={!!included} onChange={e=>onChange(e.target.checked)}/> Ya incluido en el saldo registrado</label>}{!impactsBalance(product,date,included)&&<p className="form-help">Movimiento histórico: no modifica el saldo ni el cupo utilizado.</p>}</div>;
}

export function LinkFields({data,kind,value,amount,refund,onChange}:{data:FinancialData;kind:TransactionKind;value:string;amount:string;refund:boolean;onChange:(v:{commitmentId?:string;linkedAmount?:string;refund?:boolean})=>void}){
  if(kind!=='expense'&&kind!=='income')return null;
  const options=data.commitments.filter(c=>c.currency==='CLP'&&((c.direction==='payable')!==refund)===(kind==='expense'));
  return <div className="form-stack"><label>Vincular a un compromiso<select value={value} onChange={e=>onChange({commitmentId:e.target.value,linkedAmount:''})}><option value="">Sin compromiso</option>{options.map(c=>{const card=data.products.find(p=>p.id===c.cardProductId);return <option key={c.id} value={c.id}>{c.name}{card?' · '+(card.alias??card.name):''} · {clp(pendingCommitmentAmount(c.dueItems))} pendiente</option>})}</select></label><label className="checkbox-label"><input type="checkbox" checked={refund} onChange={e=>onChange({refund:e.target.checked,commitmentId:'',linkedAmount:''})}/> Devolución de excedente</label>{value&&<label>Monto a vincular (CLP, vacío = total del movimiento)<AmountInput currency="CLP" value={amount} onValueChange={linkedAmount=>onChange({linkedAmount})}/></label>}</div>;
}

export function InstallmentFields({count,paid,financed,first,onChange,amount}:{count:string;paid:string;financed:string;first:string;amount:number;onChange:(v:{installmentCount?:string;paidCount?:string;financed?:string;firstPaymentDate?:string})=>void}){
  return <div className="form-stack"><label>Cuotas<select value={count} onChange={e=>onChange({installmentCount:e.target.value,paidCount:'0'})}><option value="1">Sin cuotas</option>{Array.from({length:119},(_,i)=>i+2).map(n=><option key={n} value={n}>{n} cuotas</option>)}</select></label>{Number(count)>1&&<><label>Monto total financiado (CLP, vacío = sin interés)<AmountInput currency="CLP" value={financed} onValueChange={v=>onChange({financed:v})}/></label><label>Primera fecha de pago<input type="date" required value={first} onChange={e=>onChange({firstPaymentDate:e.target.value})}/></label><label>Cuotas ya pagadas<input type="number" min="0" max={count} value={paid} required onChange={e=>onChange({paidCount:e.target.value})}/></label><p className="form-help">Cuota estimada: {clp(Math.floor((Number(financed)||amount)/Number(count)))}; diferencia de redondeo en la última cuota.</p></>}</div>;
}
