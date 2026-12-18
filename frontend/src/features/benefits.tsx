import { useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Coffee, House, Search, ShoppingBasket, Tag } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useData } from '../app/providers';
import { Empty, SideDrawer } from '../components/ui';
import { addDays, benefitsForDate, type Benefit, type BenefitKind } from '../domain/benefits';
import { benefitsRepository } from '../data/benefits-repository';
import { dateLabel, moneyDate, productPath } from '../domain/finance';

const kindLabels: Record<BenefitKind,string> = {discount:'Descuentos',cashback:'Cashback',installments:'Cuotas sin interés','special-price':'Precio especial'};
const icons = { 'Gastronomía': Coffee, 'Supermercados': ShoppingBasket, 'Hogar': House, 'Cultura': BookOpen };
export function Benefits() {
  const {data} = useData(); const [date,setDate] = useState(moneyDate()); const [start,setStart] = useState(moneyDate());
  const [search,setSearch] = useState(''); const [kind,setKind] = useState<BenefitKind|'all'>('all'); const [category,setCategory] = useState('all'); const [selected,setSelected] = useState<Benefit|null>(null);
  const catalog = benefitsRepository.list(); const eligible = benefitsForDate(catalog,data.products,date);
  const rows = eligible.filter(({benefit:b}) => (kind==='all'||b.kind===kind)&&(category==='all'||b.category===category)&&`${b.merchant} ${b.description} ${b.institutionName} ${b.offer}`.toLowerCase().includes(search.toLowerCase()));
  const dates = Array.from({length:7},(_,i)=>addDays(start,i));
  const move = (offset:number) => { const next = addDays(start,offset); setStart(next);setDate(next); };
  return <><div className="page-heading"><div><h1>Beneficios<span className="accent-dot">.</span></h1><p>Encuentra promociones compatibles con tus productos, según el día.</p></div><Link className="button secondary" to="/tarjetas">Mis tarjetas</Link></div>
    <div className="benefit-demo-note"><Tag size={18}/><span><strong>Catálogo de demostración.</strong> Comercios y ofertas ficticios; no son promociones vigentes.</span></div>
    <section className="panel benefit-filters"><div className="benefit-date-toolbar"><button className="icon-button compact" onClick={()=>move(-7)} aria-label="Semana anterior"><ArrowLeft size={18}/></button><div className="benefit-days">{dates.map(d=><button key={d} type="button" aria-pressed={date===d} className={date===d?'active':''} onClick={()=>setDate(d)}><small>{new Intl.DateTimeFormat('es-CL',{weekday:'short',timeZone:'UTC'}).format(new Date(`${d}T12:00:00Z`))}</small><strong>{d.slice(-2)}</strong><small>{dateLabel(d).split(' ').at(-1)}</small></button>)}</div><button className="icon-button compact" onClick={()=>move(7)} aria-label="Semana siguiente"><ArrowRight size={18}/></button></div><div className="list-controls"><label className="search-field"><Search size={18}/><input aria-label="Buscar beneficios" placeholder="Buscar comercio o banco" value={search} onChange={e=>setSearch(e.target.value)}/></label><select aria-label="Rubro" value={category} onChange={e=>setCategory(e.target.value)}><option value="all">Todos los rubros</option>{[...new Set(catalog.map(b=>b.category))].map(c=><option key={c}>{c}</option>)}</select><select aria-label="Tipo de beneficio" value={kind} onChange={e=>setKind(e.target.value as BenefitKind|'all')}><option value="all">Todos los beneficios</option>{Object.entries(kindLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></div></section>
    <div className="benefit-results-heading"><h2>{dateLabel(date)}</h2><span>{rows.length} beneficios compatibles</span></div>
    <div className="benefits-grid">{rows.map(({benefit:b,products})=>{const Icon=icons[b.category as keyof typeof icons]??Tag;return <button className="panel benefit-card" key={b.id} onClick={()=>setSelected(b)}><span className="benefit-card-top"><span className="benefit-icon"><Icon size={25} strokeWidth={1.6}/></span><span className="badge">{kindLabels[b.kind]}</span></span><strong className="benefit-offer">{b.offer}</strong><h3>{b.merchant}</h3><p>{b.description}</p><div className="benefit-bank"><strong>{b.institutionName}</strong><small>{products.map(p=>p.alias??p.name).join(' · ')}</small></div><span className="benefit-validity">Vigencia hasta {dateLabel(b.endsOn)} <ArrowRight size={16}/></span></button>;})}</div>
    {!rows.length&&<div className="panel"><Empty title="No hay beneficios compatibles" text="Prueba otro día o cambia los filtros. Solo aparecen ofertas del catálogo que coinciden con tus productos activos."/></div>}
    {selected&&<SideDrawer title={selected.merchant} onClose={()=>setSelected(null)}><div className="detail-block"><span className="badge">{kindLabels[selected.kind]}</span><div className="detail-balance"><span>Beneficio de ejemplo</span><strong>{selected.offer}</strong></div><p>{selected.description}</p><p>{selected.terms}</p><p>Vigencia de ejemplo: {dateLabel(selected.startsOn)} – {dateLabel(selected.endsOn)}</p><h3>Productos compatibles</h3>{eligible.find(r=>r.benefit.id===selected.id)?.products.map(p=><Link key={p.id} className="text-link" to={productPath(p.id)}>{p.alias??p.name} <ArrowRight size={15}/></Link>)}</div></SideDrawer>}
  </>;
}
