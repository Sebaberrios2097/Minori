import { useState, type FormEvent } from 'react';
import { ArrowUpRight, CalendarDays, Check, CreditCard, Minus, Pencil, Plus, ReceiptText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CardStatusBadges } from '../components/card-status';
import { useData } from '../app/providers';
import { Empty, MonthPicker, SideDrawer } from '../components/ui';
import type { CloseDialog } from '../components/modal-dialog';
import { InlineSelect } from '../components/inline-select';
import { OkanameCardArtwork } from '../components/okaname-card-artwork';
import { productAppearanceProps } from '../components/product-appearance';
import { currentMonth, dateLabel, formatMoney, moneyDate, productPath } from '../domain/finance';
import { isCommitmentDate } from '../domain/commitments';
import { datedStatements, hasUndatedStatement, isCreditCard, paymentDateStatus, statementBreakdown, statementRows, type StatementRow } from '../domain/card-statements';
import { hasCardSchedule, upcomingCardClose } from '../domain/card-schedule';
import { minorAsInput, parseProductAmount } from '../domain/products';
import type { CreditStatement, CreditStatementAmount, Currency, FinancialProduct } from '../domain/models';
import { AccountForm, AmountRow, DateRow } from './account-form';

const graphColors=['#9273E8','#E18B48','#369ABB','#46A583','#D273AD','#CDA44B','#627BCF'];
const cardName=(product:FinancialProduct)=>product.alias??product.name;
const cardSubtitle=(product:FinancialProduct)=>[product.institutionName,product.last4&&`•••• ${product.last4}`].filter(Boolean).join(' · ')||'Tarjeta de crédito';
const fullDate=(date?:string)=>isCommitmentDate(date)?`${dateLabel(date)} ${date.slice(0,4)}`:'Sin informar';

function CardThumb({product}:{product:FinancialProduct}){
  const appearance=productAppearanceProps(product);
  return <OkanameCardArtwork product={product} fallback={<span className={`shortcut-icon credit-card statement-thumb${appearance.className}`} style={appearance.style} aria-hidden="true"><CreditCard size={19} strokeWidth={1.8}/></span>}/>;
}

function BillingSummary({rows,currency,currencies,onCurrency,excluded,onToggle,products}:{rows:StatementRow[];currency:Currency;currencies:Currency[];onCurrency:(value:Currency)=>void;excluded:Set<string>;onToggle:(id:string)=>void;products:FinancialProduct[]}){
  const summary=statementBreakdown(rows,currency,excluded);
  const color=(id:string)=>graphColors[Math.max(0,products.findIndex(p=>p.id===id))%graphColors.length];
  const totalText=summary.totalMinor===null?'Fuera de rango':summary.entries.length?formatMoney({minor:summary.totalMinor,currency}):'—';
  return <section className="panel statement-summary" aria-labelledby="statement-total-heading">
    <header className="statement-summary-heading"><div><h2 id="statement-total-heading">Total facturado</h2><p>{summary.statementCount} {summary.statementCount===1?'estado incluido':'estados incluidos'}</p></div><div className="statement-currency-selector" role="group" aria-label="Moneda facturada">{currencies.map(c=><button key={c} type="button" aria-pressed={currency===c} onClick={()=>onCurrency(c)}>{c}</button>)}</div></header>
    <div className="statement-total" aria-live="polite"><strong>{totalText}</strong><span>{currency}</span></div>
    <div className="statement-distribution" aria-hidden="true">{summary.entries.filter(row=>row.included&&row.share>0).map(row=><span key={row.product.id} style={{width:`${row.share}%`,backgroundColor:color(row.product.id)}}/>)}</div>
    {!summary.entries.length?<p className="statement-summary-empty">No hay montos facturados informados en {currency} para este período.</p>:<>
      <p className="statement-summary-hint">Selecciona qué tarjetas incluir en el total.</p>
      <div className="statement-breakdown">{summary.entries.map(row=><button key={row.product.id} type="button" className={'statement-breakdown-row'+(row.included?'':' is-excluded')} aria-pressed={row.included} aria-label={`${cardName(row.product)}: ${row.included?'incluida':'excluida'} del total`} onClick={()=>onToggle(row.product.id)}>
        <i className="statement-chart-marker" style={{backgroundColor:color(row.product.id)}} aria-hidden="true"/><CardThumb product={row.product}/><span className="statement-name"><strong>{cardName(row.product)}</strong><small>{cardSubtitle(row.product)}{row.count>1?` · ${row.count} cierres`:''}</small></span><strong className="statement-breakdown-amount">{row.amountMinor===null?'Fuera de rango':formatMoney({minor:row.amountMinor,currency})}</strong><span className="statement-include-check" aria-hidden="true">{row.included?<Check size={15}/>:<Minus size={15}/>}</span>
      </button>)}</div>
    </>}
    <p className="form-help statement-summary-note">Total de los estados informados, no saldo pendiente de pago.</p>
  </section>;
}

function ClosingCalendar({products,today}:{products:FinancialProduct[];today:string}){
  const dates=products.flatMap(product=>{const closing=upcomingCardClose(product,today);return closing?[{product,...closing}]:[];}).sort((a,b)=>a.date.localeCompare(b.date));
  return <section className="panel statement-calendar"><header><span className="statement-calendar-icon"><CalendarDays size={21}/></span><div><h2>Próximos cierres</h2><p>Fechas de facturación previstas</p></div></header>
    {dates.length?<div className="statement-calendar-list">{dates.map(({product,date,estimated})=><Link to={productPath(product.id)} className="statement-calendar-row" key={product.id}><span className="statement-calendar-date"><strong>{date.slice(8)}</strong><small>{new Intl.DateTimeFormat('es-CL',{month:'short'}).format(new Date(`${date}T12:00:00`))}</small></span><span className="statement-name"><strong>{cardName(product)}</strong><small>{fullDate(date)}{estimated?' · Estimado':date<today?' · Fecha anterior a hoy':' · Informado'}</small></span><ArrowUpRight size={16} className="muted-text"/></Link>)}</div>:<div className="statement-calendar-empty"><CalendarDays size={26}/><p>No hay próximos cierres configurados.</p><Link className="text-link" to="/cuentas">Configurar tarjetas <ArrowUpRight size={14}/></Link></div>}
  </section>;
}

function StatementItem({row,today,onEdit}:{row:StatementRow;today:string;onEdit:()=>void}){
  const {product,statement}=row;
  const {data}=useData();
  const status=paymentDateStatus(statement.dueDate,today);
  const dateText=status==='unknown'?'Fecha de pago sin informar':status==='past'?`Fecha de pago anterior · ${fullDate(statement.dueDate)}`:status==='today'?'Fecha de pago · Hoy':`Fecha de pago · ${fullDate(statement.dueDate)}`;
  return <article className="panel statement-item">
    <div className="statement-item-identity"><CardThumb product={product}/><div className="statement-name"><Link to={productPath(product.id)} className="statement-product-link">{cardName(product)} <ArrowUpRight size={14}/></Link><small>{cardSubtitle(product)}</small>{statement.billingDate===product.lastBillingDate&&<CardStatusBadges product={product} transactions={data.transactions}/>}<span className={'statement-due-date '+(status==='past'||status==='today'?' date-attention':'')}><CalendarDays size={14}/>{dateText}</span></div></div>
    <div className="statement-item-amounts">{statement.amounts.length?statement.amounts.map(amount=><div className="statement-item-amount" key={amount.currency}><small>Facturado {amount.currency}</small><strong>{formatMoney({minor:amount.billedMinor,currency:amount.currency})}</strong>{amount.minimumPaymentMinor!==undefined&&<small>Pago mínimo {formatMoney({minor:amount.minimumPaymentMinor,currency:amount.currency})}</small>}</div>):<span className="muted-text">Monto sin informar</span>}</div>
    {product.source==='manual'&&<button className="icon-button statement-edit" type="button" title="Editar estado de cuenta" aria-label={`Editar estado de ${cardName(product)}, cierre ${fullDate(statement.billingDate)}`} onClick={onEdit}><Pencil size={18}/></button>}
  </article>;
}

type EditorTarget={productId?:string;statement?:CreditStatement;undated?:boolean};
type AmountDraft={currency:Currency;billed:string;minimum:string};
function initialFields(product:FinancialProduct,statement?:CreditStatement,undated=false){
  const existing=statement?.amounts??(undated?product.statementAmounts??[]:[]);
  const currencies=[...new Set([...product.creditBalances.map(b=>b.currency),...existing.map(a=>a.currency)])];
  return {billingDate:statement?.billingDate??'',dueDate:statement?.dueDate??(undated?product.paymentDueDate??'':''),amounts:currencies.map(currency=>{const value=existing.find(a=>a.currency===currency);return {currency,billed:minorAsInput(value?.billedMinor,currency),minimum:minorAsInput(value?.minimumPaymentMinor,currency)};})};
}

function StatementEditor({products,target,onClose,onSaved}:{products:FinancialProduct[];target:EditorTarget;onClose:()=>void;onSaved:(date:string)=>void}){
  const {update}=useData();
  const manual=products.filter(p=>p.source==='manual');
  const initial=target.productId?manual.find(p=>p.id===target.productId):manual[0];
  const [productId,setProductId]=useState(initial?.id??'');
  const product=manual.find(p=>p.id===productId);
  const [fields,setFields]=useState(()=>initial?initialFields(initial,target.statement,target.undated||(!target.statement&&hasUndatedStatement(initial))):{billingDate:'',dueDate:'',amounts:[] as AmountDraft[]});
  const [error,setError]=useState('');
  const editing=!!target.statement||!!(product&&hasUndatedStatement(product));
  const changeProduct=(id:string)=>{const next=manual.find(p=>p.id===id);if(!next)return;setProductId(id);setFields(initialFields(next,undefined,hasUndatedStatement(next)));setError('');};
  const changeAmount=(currency:Currency,patch:Partial<AmountDraft>)=>setFields(f=>({...f,amounts:f.amounts.map(a=>a.currency===currency?{...a,...patch}:a)}));
  const submit=async (event:FormEvent,close:CloseDialog)=>{
    event.preventDefault();setError('');
    try{
      if(!product)throw new Error('Selecciona una tarjeta de crédito.');
      const amounts:CreditStatementAmount[]=fields.amounts.filter(a=>a.billed.trim()||a.minimum.trim()).map(a=>{
        if(!a.billed.trim())throw new Error('Indica el monto facturado antes del pago mínimo.');
        return {currency:a.currency,billedMinor:parseProductAmount(a.billed,a.currency,'Monto facturado'),minimumPaymentMinor:a.minimum.trim()?parseProductAmount(a.minimum,a.currency,'Pago mínimo'):undefined};
      });
      const statement={billingDate:fields.billingDate,dueDate:fields.dueDate||undefined,amounts};
      await update({kind:'record-statement',productId:product.id,statement,editingDate:target.statement?.billingDate??(hasUndatedStatement(product)?'':undefined)});
      close(()=>onSaved(statement.billingDate));
    }catch(err){setError(err instanceof Error?err.message:'No se pudo guardar el estado de cuenta.');}
  };
  return <SideDrawer title={editing?'Editar estado de cuenta':'Registrar estado de cuenta'} onClose={onClose}>{close=><form className="form-stack product-editor statement-editor-form" onSubmit={e=>submit(e,close)}>
    <div className="product-editor-fields account-identity-fields">{target.statement||target.undated?<div className="product-editor-row"><span>Tarjeta</span><strong>{product?cardName(product):'No disponible'}</strong></div>:<InlineSelect label="Tarjeta" value={productId} options={manual.map(p=>({value:p.id,label:cardName(p)}))} onChange={changeProduct}/>}</div>
    {product&&<div className="statement-editor-card"><CardThumb product={product}/><span className="statement-name"><strong>{cardName(product)}</strong><small>{cardSubtitle(product)}</small></span></div>}
    {product&&hasUndatedStatement(product)&&<p className="form-help">Hay un estado sin fecha de cierre. Completa su fecha para incorporarlo al historial.</p>}
    {product&&hasCardSchedule(product)&&<p className="form-help">Calendario habitual: facturación día {product.billingDay}, pago día {product.paymentDay}. Aquí puedes informar las fechas efectivas, aunque difieran de ese calendario.</p>}
    <section className="product-editor-section"><header><h3>Fechas del estado</h3></header><div className="product-editor-fields"><DateRow label="Fecha de facturación" value={fields.billingDate} required onChange={billingDate=>setFields(f=>({...f,billingDate}))}/><DateRow label="Fecha de pago (opcional)" value={fields.dueDate} onChange={dueDate=>setFields(f=>({...f,dueDate}))}/></div></section>
    {fields.amounts.map(amount=><section className="product-editor-section" key={amount.currency}><header><h3>Facturación {amount.currency}</h3></header><div className="product-editor-fields"><AmountRow label="Monto facturado" currency={amount.currency} optional placeholder="Sin informar" value={amount.billed} onChange={billed=>changeAmount(amount.currency,{billed})}/><AmountRow label="Pago mínimo" currency={amount.currency} optional placeholder="Sin informar" value={amount.minimum} onChange={minimum=>changeAmount(amount.currency,{minimum})}/></div></section>)}
    <p className="form-help">Registrar un estado de cuenta no modifica los cupos ni crea un movimiento o un pago. Utiliza las cifras del estado de cuenta.</p>
    {error&&<p className="form-error" role="alert">{error}</p>}
    <div className="drawer-actions"><button type="button" className="button secondary" onClick={()=>close()}>Cancelar</button><button type="submit" className="button primary" disabled={!product}>Guardar estado</button></div>
  </form>}</SideDrawer>;
}

export function Cards(){
  const {data}=useData();
  const products=data.products.filter(isCreditCard);
  const [adding,setAdding]=useState(false),[editor,setEditor]=useState<EditorTarget|null>(null);
  const [mode,setMode]=useState<'latest'|'month'>('latest'),[month,setMonth]=useState(currentMonth);
  const [currency,setCurrency]=useState<Currency>('CLP'),[excluded,setExcluded]=useState(new Set<string>());
  const currencies=[...new Set<Currency>(['CLP',...products.flatMap(p=>[...p.creditBalances.map(b=>b.currency),...datedStatements(p).flatMap(s=>s.amounts.map(a=>a.currency))])])];
  const currentCurrency=currencies.includes(currency)?currency:'CLP';
  const rows=statementRows(products,mode==='latest'?'latest':month);
  const groups=[...new Set(rows.map(row=>row.statement.billingDate))];
  const missing=products.filter(p=>!datedStatements(p).length);
  const today=moneyDate();
  const toggle=(id:string)=>setExcluded(old=>{const next=new Set(old);if(next.has(id))next.delete(id);else next.add(id);return next;});
  return <div className="card-statements-page"><div className="page-heading product-detail-heading"><div><h1>Facturación de tarjetas<span className="accent-dot">.</span></h1><p>Estados de cuenta y fechas de facturación de tus tarjetas de crédito.</p></div><div className="heading-actions"><Link to="/cuentas" className="button secondary">Administrar productos</Link><button className="button secondary" onClick={()=>setAdding(true)}><Plus size={17}/> Agregar tarjeta</button><button className="button primary" disabled={!products.some(p=>p.source==='manual')} onClick={()=>setEditor({})}><ReceiptText size={18}/> Registrar estado</button></div></div>
    {!products.length?<section className="panel statement-empty"><Empty title="Sin tarjetas de crédito" text="Agrega una tarjeta para comenzar a registrar sus estados de cuenta."/><button type="button" className="button primary" onClick={()=>setAdding(true)}><Plus size={17}/> Agregar tarjeta</button></section>:<>
      <div className="statement-toolbar"><div className="statement-period" role="group" aria-label="Período de facturación"><button type="button" aria-pressed={mode==='latest'} onClick={()=>setMode('latest')}>Últimos estados</button><button type="button" aria-pressed={mode==='month'} onClick={()=>setMode('month')}>Por mes de cierre</button></div>{mode==='month'&&<MonthPicker month={month} onChange={setMonth}/>}</div>
      <div className="statement-dashboard"><BillingSummary rows={rows} currency={currentCurrency} currencies={currencies} onCurrency={setCurrency} excluded={excluded} onToggle={toggle} products={products}/><ClosingCalendar products={products} today={today}/></div>
      <section className="statement-list" aria-label="Estados de cuenta registrados"><header className="statement-list-heading"><div><h2>{mode==='latest'?'Últimos estados de cuenta':'Estados de cuenta del mes'}</h2><p>Ordenados por fecha de cierre. Los estados de tarjeta son informados o estimados según registros; no se verifican con el banco.</p></div><span className="badge">{rows.length} {rows.length===1?'estado':'estados'}</span></header>
        {groups.length?groups.map(date=><div className="statement-date-group" key={date}><h3><span className="statement-date-dot"/> Cierre del {fullDate(date)}</h3>{rows.filter(row=>row.statement.billingDate===date).map(row=><StatementItem key={row.product.id+':'+date} row={row} today={today} onEdit={()=>setEditor({productId:row.product.id,statement:row.statement})}/>)}</div>):<div className="panel"><Empty title="Sin estados de cuenta para este período" text="Los cierres aparecerán aquí cuando ingreses sus fechas de facturación."/></div>}
      </section>
      {!!missing.length&&<section className="panel statement-missing"><h2>Tarjetas sin estado fechado</h2>{missing.map(product=><div className="statement-missing-row" key={product.id}><CardThumb product={product}/><div className="statement-name"><strong>{cardName(product)}</strong><small>{hasUndatedStatement(product)?'Estado registrado sin fecha de cierre':'Sin estado registrado'}</small><CardStatusBadges product={product} transactions={data.transactions}/></div>{product.source==='manual'?<button type="button" className="button secondary" onClick={()=>setEditor({productId:product.id,undated:hasUndatedStatement(product)})}>{hasUndatedStatement(product)?'Completar fecha':'Registrar'}</button>:<Link className="text-link" to={productPath(product.id)}>Ver tarjeta <ArrowUpRight size={14}/></Link>}</div>)}</section>}
    </>}
    {adding&&<AccountForm initialType="credit-card" onClose={()=>setAdding(false)}/>}
    {editor&&<StatementEditor products={products} target={editor} onClose={()=>setEditor(null)} onSaved={date=>{setEditor(null);setMonth(date.slice(0,7));setMode('month');setExcluded(new Set());}}/>}
  </div>;
}
