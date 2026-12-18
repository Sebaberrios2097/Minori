import { useEffect, useState, type CSSProperties } from 'react';
import { ChevronDown, ChevronRight, Pencil, Plus, Settings2 } from 'lucide-react';
import { useData } from '../app/providers';
import { Empty, SideDrawer, MonthPicker, SectionTitle } from '../components/ui';
import { categorySpending, clp, currentMonth, expenseBreakdown, type ExpenseGrouping } from '../domain/finance';
import { categoryUsageLabel, createCategoryDraft, saveCategory, isCategoryColor } from '../domain/categories';
import { ExpenseGroupingControl } from '../components/expense-breakdown';
import { CategoryIcon, CategoryIconPicker, categoryColor, categoryIconKey } from '../components/category-icons';
import type { Category } from '../domain/models';

const palette = ['#5720B3','#B92A8B','#FC7A26','#9270D6','#168A5B','#837491','#247FAD','#B77512'];
function CategoryMeter({ item, fraction, share = fraction, expanded, toggle, child = false }: { item: { id: string; name: string; color: string; icon?: string; amount: number }; fraction: number; share?: number; expanded?: boolean; toggle?: () => void; child?: boolean }) {
  const percent = Math.round(share * 100);
  const content = <><span className="category-meter-track" style={{'--category-color':categoryColor(item.color)} as CSSProperties}>
    <span className="category-meter-fill" style={{width: fraction*100 + '%'}}/>
    <span className="category-meter-label">{toggle && (expanded ? <ChevronDown size={17}/> : <ChevronRight size={17}/>)}<CategoryIcon {...item} size={child?26:32}/><span>{item.name}</span></span>
  </span><span className="category-meter-amount"><strong>{clp(item.amount)}</strong><small>{percent}%</small></span></>;
  return toggle ? <button type="button" className="category-meter" aria-expanded={expanded} onClick={toggle}>{content}</button> : <div className={child?'category-meter category-meter-child':'category-meter'}>{content}</div>;
}
export function Categories() {
  const { data, update } = useData(); const [month,setMonth] = useState(currentMonth);
  const [manage,setManage] = useState(false); const [grouping,setGrouping] = useState<ExpenseGrouping>('classified'); const [expanded,setExpanded] = useState<string[]>([]);
  const [draft,setDraft] = useState<Category | null>(null); const [error,setError] = useState(''); const [createdRoot,setCreatedRoot] = useState<string | null>(null);
  const rows = categorySpending(data.categories,data.transactions,month);
  const total = rows.reduce((sum,r) => sum+r.amount,0);
  const maximum = Math.max(0,...rows.map(r=>r.amount));
  const positive = expenseBreakdown(rows,grouping);
  let position = 0;
  const gradient = total ? `conic-gradient(${positive.map(r => { const start = position; position += r.amount/total*100; return `${r.color} ${start}% ${position}%`; }).join(',')})` : 'var(--surface-subtle)';
  const roots = data.categories.filter(c => !c.parentId);
  const isEditing = draft && data.categories.some(c => c.id === draft.id);
  const parent = roots.find(root => root.id === draft?.parentId);
  const openRoot = () => { setError(''); setDraft(createCategoryDraft(crypto.randomUUID())); };
  const openChild = (root: Category) => { setError(''); setDraft(createCategoryDraft(crypto.randomUUID(),root)); };
  const openEdit = (category: Category) => { setError(''); setDraft({...category,icon:categoryIconKey(category.icon,category.id)}); };
  const toggle = (id: string) => setExpanded(old => old.includes(id) ? old.filter(x => x !== id) : [...old,id]);
  useEffect(() => {
    if (!createdRoot || !manage) return;
    const frame = requestAnimationFrame(() => {
      const button = document.getElementById(`add-child-${createdRoot}`);
      button?.scrollIntoView({ block:'nearest', behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth' });
      button?.focus({preventScroll:true});
      setCreatedRoot(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [createdRoot,manage]);
  return <><div className="page-heading"><div><h1>Categorías<span className="accent-dot">.</span></h1><p>Entiende en qué se va tu dinero y organiza la clasificación.</p></div><div className="heading-actions"><MonthPicker month={month} onChange={setMonth}/><button className="button secondary" onClick={() => setManage(v=>!v)}><Settings2 size={18}/>{manage?'Ver análisis':'Administrar'}</button><button className="button primary" onClick={openRoot}><Plus size={18}/> Categoría</button></div></div>
    {!manage ? <><section className="panel category-report-hero"><div className="category-ring" style={{background:gradient}} role="img" aria-label={`Distribución de gastos: ${positive.map(r=>`${r.name} ${clp(r.amount)}`).join(', ') || 'sin gastos'}`}><div><span>Gasto del mes</span><strong>{clp(total)}</strong><small>CLP</small></div></div><div className="category-report-summary"><SectionTitle title="Distribución de gastos" subtitle={grouping === 'category' ? 'Totales consolidados por categoría principal.' : 'Gastos según su clasificación exacta.'}/><ExpenseGroupingControl value={grouping} onChange={setGrouping}/>{positive.map(r=><div className="category-legend-row" key={r.id}><span><CategoryIcon {...r} size={24}/>{r.name}</span><strong>{Math.round(r.amount/total*100)}% · {clp(r.amount)}</strong></div>)}{!total && <p className="muted-text">No hay gastos registrados en este periodo.</p>}</div></section>
      <section className="panel category-report-list"><SectionTitle title="Desglose mensual" subtitle="Barras comparadas con el mayor gasto. Porcentajes del total mensual y, al expandir, de cada categoría."/>
      {rows.filter(r=>r.amount>0 || roots.find(c=>c.id===r.id && ['expense','both'].includes(c.uses))).map(r=><div className="category-meter-group" key={r.id}>
        <CategoryMeter item={r} fraction={maximum?r.amount/maximum:0} share={total?r.amount/total:0} expanded={expanded.includes(r.id)} toggle={r.children.length?()=>toggle(r.id):undefined}/>
        {expanded.includes(r.id)&&r.children.length>0&&<div className="category-meter-children">{r.children.map(k=><CategoryMeter key={k.id} item={k} child fraction={r.amount?k.amount/r.amount:0}/>)}{r.direct>0&&<CategoryMeter item={{id:'legacy-'+r.id,name:'General (registro anterior)',color:r.color,icon:r.icon,amount:r.direct}} child fraction={r.amount?r.direct/r.amount:0}/>}</div>}
      </div>)}
      {rows.length===0&&<Empty title="Sin categorías"/>}</section></> : <section className="panel category-management">
      <SectionTitle title="Categorías y subcategorías" subtitle="Añade subcategorías dentro de su categoría principal."/>
      {!roots.length && <Empty title="Sin categorías" text="Crea una categoría principal para comenzar."/>}
      {roots.map(root=><section className="category-management-group" key={root.id}>
        <div className="category-management-row">
          <span className="category-management-name"><CategoryIcon {...root}/>{root.name}</span>
          <small>{categoryUsageLabel[root.uses]}</small>
          <button type="button" className="icon-button compact category-edit-button" aria-label={`Editar ${root.name}`} onClick={()=>openEdit(root)}><Pencil size={16}/></button>
        </div>
        {data.categories.filter(c=>c.parentId===root.id).map(c=><div className="category-management-child" key={c.id}><span className="category-management-name"><CategoryIcon {...c} size={26}/>{c.name}</span><button type="button" className="icon-button compact" aria-label={`Editar ${root.name} / ${c.name}`} onClick={()=>openEdit(c)}><Pencil size={15}/></button></div>)}
        <div className="category-add-child-row"><button type="button" id={`add-child-${root.id}`} className="category-add-child" aria-label={`Añadir subcategoría a ${root.name}`} onClick={()=>openChild(root)}><Plus size={16}/> Añadir subcategoría</button></div>
      </section>)}
    </section>}
    {draft&&<SideDrawer title={draft.parentId ? (isEditing?'Editar subcategoría':'Nueva subcategoría') : (isEditing?'Editar categoría':'Nueva categoría')} onClose={()=>setDraft(null)}>
      <form className="form-stack" onSubmit={e=>{
        e.preventDefault();
        try {
          update(d=>saveCategory(d,{...draft,icon:categoryIconKey(draft.icon,draft.id)}));
          if (!isEditing && !draft.parentId) { setManage(true); setCreatedRoot(draft.id); }
          setDraft(null);
        } catch(err) { setError(err instanceof Error?err.message:'No se pudo guardar la categoría.'); }
      }}>
        {draft.parentId && <div className="category-parent-context">
          <span>Categoría principal</span>
          <strong><CategoryIcon color={parent?.color??draft.color} icon={parent?.icon} id={parent?.id}/>{parent?.name??'Categoría no disponible'}</strong>
          {parent && <small>{categoryUsageLabel[parent.uses]} · Uso heredado</small>}
        </div>}
        <label>Nombre<input required maxLength={60} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
        {!draft.parentId && <>
          <label>Uso permitido<select value={draft.uses} onChange={e=>setDraft({...draft,uses:e.target.value as Category['uses']})}>{Object.entries(categoryUsageLabel).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
        </>}
        <fieldset className="category-color-picker"><legend>Color</legend>
          <div className="category-swatches">{palette.map(color=><button type="button" key={color} aria-label={'Color '+color} aria-pressed={draft.color.toUpperCase()===color} className="color-choice" style={{background:color}} onClick={()=>setDraft({...draft,color})}/>)}</div>
          <div className="category-custom-color"><label>Personalizado<input type="color" value={categoryColor(draft.color)} onChange={e=>setDraft({...draft,color:e.target.value.toUpperCase()})}/></label><label>Hexadecimal<input value={draft.color} aria-invalid={!isCategoryColor(draft.color)} maxLength={7} pattern="#[0-9a-fA-F]{6}" required onChange={e=>setDraft({...draft,color:e.target.value.toUpperCase()})}/></label></div>
        </fieldset>
        <CategoryIconPicker key={draft.id} value={categoryIconKey(draft.icon,draft.id)} color={draft.color} onChange={icon=>setDraft({...draft,icon})}/>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="drawer-actions"><button type="button" className="button secondary" onClick={()=>setDraft(null)}>Cancelar</button><button className="button primary">Guardar</button></div>
      </form>
    </SideDrawer>}
  </>;
}