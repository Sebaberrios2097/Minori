import { AlertTriangle, CheckCircle, LockKeyhole } from 'lucide-react';
import type { FinancialProduct, Transaction } from '../domain/models';
import { cardPaymentLabels, cardPaymentStatus } from '../domain/card-status';

export function CardStatusBadges({product,transactions=[],detailed=false}:{product:FinancialProduct;transactions?:readonly Transaction[];detailed?:boolean}){
  if(product.type!=='credit-card')return null;
  const status=cardPaymentStatus(product,transactions);
  const warning=status==='possible-overdue'||status==='verify'||status==='confirmed-overdue';
  const manualCurrent=status==='confirmed-current';
  return <span className="card-status-badges">
    {product.cardBlocked&&<span className="card-status-badge blocked"><LockKeyhole size={13}/> Bloqueada</span>}
    {(warning||manualCurrent||detailed)&&<span className={'card-status-badge '+(warning?'warning':manualCurrent||status==='minimum-covered'?'good':'neutral')}>{warning?<AlertTriangle size={13}/>:manualCurrent||status==='minimum-covered'?<CheckCircle size={13}/>:null}{cardPaymentLabels[status]}</span>}
  </span>;
}
