import { Fragment, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { addMonths, dateLabel, formatMoney, monthLabel, productLabel, moneyDate } from '../../frontend/src/domain/finance';
import { categoryPathName } from '../../frontend/src/domain/categories';
import { movementKindLabel, groupMovementsByDate } from '../../frontend/src/domain/movements';
import { cardVisual } from '../../frontend/src/domain/products';
import { datedStatements } from '../../frontend/src/domain/card-statements';
import type { FinancialData, FinancialProduct, Transaction } from '../../frontend/src/domain/models';
import { accounts, amountLabel, commitments, overview, productFor, productName, projection } from './selectors';
import { Empty, IconButton, Label, Panel, Section } from './ui';
import { brand, useTheme } from './theme';

const row = {flexDirection:'row', alignItems:'center', justifyContent:'space-between', gap:12} as const;
export function MonthSelector({month, change}: {month: string; change: (m: string) => void}) {
  const t=useTheme();
  return <View style={[row,{backgroundColor:t.surface,borderColor:t.border,borderWidth:1,borderRadius:16,padding:6}]}>
    <IconButton name="back" label="Mes anterior" onPress={()=>change(addMonths(month,-1))}/>
    <Label bold>{monthLabel(month)}</Label>
    <Pressable accessibilityRole="button" accessibilityLabel="Mes siguiente" onPress={()=>change(addMonths(month,1))} style={{width:48,height:48,borderRadius:24,backgroundColor:t.tint,alignItems:'center',justifyContent:'center'}}><Text style={{color:t.accent,fontSize:22}}>›</Text></Pressable>
  </View>;
}
function Metric({label, value, color}: {label:string; value:string; color?:string}) { return <Panel style={{flex:1}}><Label muted size={13}>{label}</Label><Label bold size={20} color={color}>{value}</Label></Panel>; }
function MovementRow({data, item, onPress}: {data:FinancialData; item:Transaction; onPress:()=>void}) {
  const t=useTheme(); const p=productFor(data,item); const color=item.kind==='expense'?t.expense:item.kind==='income'?t.income:t.text;
  return <Pressable accessibilityRole="button" onPress={onPress} style={{...row,minHeight:68,paddingVertical:9}}>
    <View style={{width:42,height:42,borderRadius:21,backgroundColor:t.tint,alignItems:'center',justifyContent:'center'}}><Label bold color={t.accent} size={21}>{item.kind==='expense'?'↗':item.kind==='income'?'↙':'⇄'}</Label></View>
    <View style={{flex:1,gap:4}}><Label bold>{item.name}</Label><Label muted size={12}>{p?productName(p):movementKindLabel[item.kind]} · {dateLabel(item.date)}</Label></View>
    <Label bold color={color}>{formatMoney(item.amount)}</Label>
  </Pressable>;
}
export function Summary({data,month,onMovement}: {data:FinancialData;month:string;onMovement:(id:string)=>void}) {
  const t=useTheme(); const report=overview(data,month);
  return <>
    <View style={{backgroundColor:brand,borderRadius:24,padding:22,gap:13,overflow:'hidden'}}>
      <View pointerEvents="none" style={{position:'absolute',width:220,height:220,borderWidth:30,borderColor:'#FFFFFF15',borderRadius:110,right:-90,top:-85}}/>
      <Label color="#EAE0FF">Disponible actual</Label><Label size={36} bold color="#FFFFFF">{amountLabel(report.availability.real)}</Label>
      <View style={{height:1,backgroundColor:'#FFFFFF35'}}/>
      <View style={row}><Label color="#EAE0FF" size={14}>Con líneas de crédito</Label><Label bold color="#FFFFFF">{amountLabel(report.availability.total)}</Label></View>
    </View>
    <View style={row}><Metric label="Ingresos del mes" value={amountLabel(report.totals.earned)} color={t.income}/><Metric label="Gastos del mes" value={amountLabel(report.totals.spent)} color={t.expense}/></View>
    <Section>¿En qué gastaste?</Section>
    {report.categories.length===0?<Empty message="No hay gastos en CLP durante este mes."/>:<Panel>{report.categories.map(c=><View key={c.id} style={{gap:7}}><View style={row}><Label>{c.name}</Label><Label bold>{amountLabel(c.amount)}</Label></View><View style={{height:7,backgroundColor:t.subtle,borderRadius:5,overflow:'hidden'}}><View style={{height:7,backgroundColor:c.color,width:`${Math.max(0,Math.min(100,c.amount/report.totals.spent*100))}%`}}/></View></View>)}</Panel>}
    <Section>Compromisos del mes</Section><View style={row}><Metric label="Por pagar" value={amountLabel(report.totals.payable)} color={t.expense}/><Metric label="Por cobrar" value={amountLabel(report.totals.receivable)} color={t.income}/></View>
    <Section>Últimos movimientos</Section>{report.latest.length?<Panel>{report.latest.map(m=><MovementRow key={m.id} data={data} item={m} onPress={()=>onMovement(m.id)}/>)}</Panel>:<Empty message="No hay movimientos en este mes."/>}
  </>;
}
function ProductCard({p,preferred,onPress}: {p:FinancialProduct;preferred:boolean;onPress?:()=>void}) {
  const t=useTheme(); const visual=cardVisual(p.appearance); const background=visual?.surface??t.surface; const color=visual?.text??t.text;
  const container={backgroundColor:background,borderColor:t.border,borderWidth:1,borderRadius:18,padding:18,minHeight:134,gap:12,overflow:'hidden' as const};
  const content=<View style={container}>
    {visual&&visual.pattern!=='solid'&&<View pointerEvents="none" style={{position:'absolute',width:150,height:150,borderRadius:75,right:-40,top:-45,borderWidth:18,borderColor:visual.accent,opacity:visual.opacity}}/>}
    <View style={row}><Label color={color} bold size={19}>{productName(p)}</Label><Label color={color}>{preferred?'★':p.last4?`•• ${p.last4}`:''}</Label></View>
    {p.availableBalance&&<View><Label color={color} size={13}>Saldo actual</Label><Label color={color} bold size={24}>{formatMoney(p.availableBalance)}</Label></View>}
    {p.creditBalances.map(b=><View key={b.currency} style={{gap:4}}><Label color={color} size={13}>Disponible · {b.currency}</Label><Label color={color} bold size={24}>{formatMoney({minor:b.availableMinor,currency:b.currency})}</Label><Label color={color} size={12}>Utilizado {formatMoney({minor:b.usedMinor,currency:b.currency})} / {formatMoney({minor:b.limitMinor,currency:b.currency})}</Label></View>)}
  </View>;
  return onPress?<Pressable accessibilityRole="button" accessibilityLabel={`Consultar ${productName(p)}`} onPress={onPress}>{content}</Pressable>:content;
}
export function Accounts({data,onProduct}: {data:FinancialData;onProduct:(id:string)=>void}) { return <>{accounts(data).map(group=><Fragment key={group.key}><Section>{group.title}</Section>{group.products.length?group.products.map(p=><ProductCard key={p.id} p={p} preferred={data.defaultMovementProductId===p.id} onPress={()=>onProduct(p.id)}/>):<Empty message={group.empty}/>}</Fragment>)}</>; }
export function ProductDetail({data,p,month,onMovement}: {data:FinancialData;p:FinancialProduct;month:string;onMovement:(id:string)=>void}) {
  const entries=data.transactions.filter(m=>m.productId===p.id&&m.date.startsWith(month));
  return <><Label muted>{productLabel[p.type]}{p.institutionName?` · ${p.institutionName}`:''}</Label><ProductCard p={p} preferred={data.defaultMovementProductId===p.id}/>
    {p.balanceReferenceDate&&<Panel><Label muted>Fecha de referencia del saldo</Label><Label bold>{p.balanceReferenceDate}</Label></Panel>}
    {p.type==='credit-card'&&<><Section>Facturación registrada</Section>{datedStatements(p).length?datedStatements(p).map(s=><Panel key={s.billingDate}><Label bold>Cierre {s.billingDate}</Label><Label muted>Pago {s.dueDate??'Sin fecha informada'}</Label>{s.amounts.map(a=><Label key={a.currency}>{formatMoney({minor:a.billedMinor,currency:a.currency})}</Label>)}</Panel>):<Empty message="No hay cierres confirmados."/>}</>}
    <Section>Movimientos del mes</Section><MovementList data={data} records={entries} onMovement={onMovement}/></>;
}
function MovementList({data,records,onMovement}: {data:FinancialData;records:Transaction[];onMovement:(id:string)=>void}) { return records.length?<>{groupMovementsByDate(records).map(g=><Fragment key={g.date}><Label muted bold>{dateLabel(g.date)}</Label><Panel>{g.records.map(item=><MovementRow key={item.id} data={data} item={item} onPress={()=>onMovement(item.id)}/>)}</Panel></Fragment>)}</>:<Empty message="No hay movimientos para mostrar."/>; }
export function Movements({data,month,onMovement}: {data:FinancialData;month:string;onMovement:(id:string)=>void}) {
  const t=useTheme();const [filter,setFilter]=useState<'all'|'expense'|'income'|'transfer'>('all');
  const records=data.transactions.filter(m=>m.date.startsWith(month)&&(filter==='all'||m.kind===filter||(filter==='transfer'&&m.kind==='card-payment')));
  const options=[['all','Todos'],['expense','Gastos'],['income','Ingresos'],['transfer','Traspasos']] as const;
  return <><View style={{flexDirection:'row',gap:6,flexWrap:'wrap'}}>{options.map(([key,label])=><Pressable key={key} accessibilityRole="button" accessibilityState={{selected:filter===key}} onPress={()=>setFilter(key)} style={{padding:10,minHeight:44,borderRadius:20,backgroundColor:filter===key?t.tint:t.surface,borderWidth:1,borderColor:filter===key?t.accent:t.border}}><Label bold={filter===key} color={filter===key?t.accent:t.muted} size={13}>{label}</Label></Pressable>)}</View><MovementList data={data} records={records} onMovement={onMovement}/></>;
}
export function MovementDetail({data,item}: {data:FinancialData;item:Transaction}) {
  const p=productFor(data,item);const t=useTheme();const linked=data.commitments.find(c=>c.id===item.commitmentLink?.commitmentId);
  return <Panel><Label bold size={28} color={item.kind==='expense'?t.expense:item.kind==='income'?t.income:t.text}>{formatMoney(item.amount)}</Label><Label>{movementKindLabel[item.kind]} · {item.date}</Label><Label muted>Producto</Label><Label bold>{p?productName(p):'No disponible'}</Label><Label muted>Categoría</Label><Label bold>{categoryPathName(data.categories,item.categoryId)||'Sin categoría'}</Label>{item.note&&<><Label muted>Notas</Label><Label>{item.note}</Label></>}{item.installmentPlan&&<><Label muted>Cuotas</Label><Label>{item.installmentPlan.paidCount} de {item.installmentPlan.totalCount} pagadas</Label></>}{linked&&<><Label muted>Compromiso vinculado</Label><Label>{linked.name}</Label></>}{item.includedOnReferenceDate&&<Label muted>Incluido en el saldo de referencia</Label>}</Panel>;
}
export function Projection({data,month}: {data:FinancialData;month:string}) {
  const t=useTheme();const result=projection(data,month);
  return <><Panel><Label muted>Flujo neto proyectado · CLP</Label><Label bold size={32}>{amountLabel(result.totals.baselineNet)}</Label></Panel><View style={row}><Metric label="Por pagar" value={amountLabel(result.totals.baselinePayable)} color={t.expense}/><Metric label="Por cobrar" value={amountLabel(result.totals.receivable)} color={t.income}/></View><Section>Pagos y cobros previstos</Section><Label muted size={13}>Estimaciones por fecha de pago. No son movimientos registrados.</Label>{result.entries.length?result.entries.map(e=><Panel key={e.id}><View style={row}><View style={{flex:1,gap:5}}><Label bold>{e.name}</Label><Label muted size={13}>{e.date?dateLabel(e.date):'Sin fecha'} · {e.kind==='card'?'Tarjeta de crédito':e.kind==='receivable'?'Por cobrar':'Por pagar'}</Label></View><Label bold>{amountLabel(e.minor)}</Label></View></Panel>):<Empty message="No hay vencimientos proyectados en CLP para este mes."/>}</>;
}
const periodTitles={month:'Compromisos del mes',overdue:'Pendientes anteriores',undated:'Sin fecha definida',upcoming:'Próximos compromisos'};
export function Commitments({data,month}: {data:FinancialData;month:string}) {
  const sections=commitments(data,month,moneyDate()); const t=useTheme();
  return <>{sections.map(section=><Fragment key={section.period}><Section>{periodTitles[section.period]}</Section>{!section.rows.length?<Empty message="Sin compromisos en este grupo."/>:section.groups.map(group=><Fragment key={group.category?.id??'other'}><View style={{borderBottomWidth:1,borderBottomColor:t.border,paddingBottom:6}}><Label bold>{group.category?.name??'Sin categoría'}</Label></View>{group.subgroups.map(sub=><Fragment key={sub.subcategory?.id??'other'}>{sub.subcategory&&<Label muted>{sub.subcategory.name}</Label>}{sub.rows.map(r=><Panel key={r.commitment.id}><Label bold>{r.commitment.name}</Label><View style={row}><Label muted size={13}>{r.commitment.direction==='payable'?'Por pagar':'Por cobrar'} · {r.periodItems[0]?.date??'Sin fecha'}</Label><Label bold>{formatMoney({minor:r.periodItems.reduce((sum,i)=>sum+Math.max(0,i.amountMinor-i.paidMinor),0),currency:r.commitment.currency})}</Label></View>{r.excess>0&&<Label muted>Excedente: {formatMoney({minor:r.excess,currency:r.commitment.currency})}</Label>}</Panel>)}</Fragment>)}</Fragment>)}</Fragment>)}</>;
}
