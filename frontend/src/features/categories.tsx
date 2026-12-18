import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Check, ChevronDown, ChevronRight, Pencil, Plus, Settings2, Trash2 } from 'lucide-react';
import { useData, useSession } from '../app/providers';
import { Empty, SideDrawer, MonthPicker, SectionTitle } from '../components/ui';
import { categorySpending, clp, currentMonth, expenseBreakdown, type ExpenseGrouping } from '../domain/finance';
import { allowsCategoryUsage, categoryUsageLabel, categoryUsageOptions, createCategoryDraft, saveCategory, isCategoryColor, toggleCategoryUsage, categoryDeletionImpact, categoryPathName, type CategoryDraft } from '../domain/categories';
import { addBaseCategories } from '../domain/base-categories';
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
  const { data, update, movementDraft, setMovementDraft } = useData(); const [month,setMonth] = useState(currentMonth);
  const {user}=useSession();
  const [baseNotice,setBaseNotice]=useState('');
  const [manage,setManage] = useState(false); const [grouping,setGrouping] = useState<ExpenseGrouping>('classified'); const [expanded,setExpanded] = useState<string[]>([]);
  const [draft,setDraft] = useState<CategoryDraft | null>(null); const [error,setError] = useState(''); const [createdRoot,setCreatedRoot] = useState<string | null>(null);
  const [deletion,setDeletion] = useState<ReturnType<typeof categoryDeletionImpact> | null>(null);
  const [deletionError,setDeletionError] = useState('');
  const addRootButton = useRef<HTMLButtonElement>(null);
  const rows = categorySpending(data.categories,data.transactions,month);
  const total = rows.reduce((sum,r) => sum+r.amount,0);
  const maximum = Math.max(0,...rows.map(r=>r.amount));
  const positive = expenseBreakdown(rows,grouping);
  let position = 0;
  const gradient = total ? `conic-gradient(${positive.map(r => { const start = position; position += r.amount/total*100; return `${r.color} ${start}% ${position}%`; }).join(',')})` : 'var(--surface-subtle)';
  const roots = data.categories.filter(c => !c.parentId);
  const baseAvailable=!!user&&addBaseCategories(data,user.id)!==data;
  const addBase=async ()=>{
    if(!user)return;
    try {await update({kind:'base-categories'});setBaseNotice('Categorías base añadidas. Tus categorías y movimientos se conservaron.');}
    catch {setBaseNotice('');}
  };
  const isEditing = draft && data.categories.some(c => c.id === draft.id);
  const parent = roots.find(root => root.id === draft?.parentId);
  const openRoot = () => { setError(''); setDraft(createCategoryDraft(crypto.randomUUID())); };
  const openChild = (root: Category) => { setError(''); setDraft(createCategoryDraft(crypto.randomUUID(),root)); };
  const openEdit = (category: Category) => { setError(''); setDraft({...category,icon:categoryIconKey(category.icon,category.id)}); };
  const openDelete = (category: Category) => {setDeletionError('');setBaseNotice('');setDeletion(categoryDeletionImpact(data,category.id));};
  const deleteImpact = deletion && data.categories.some(c=>c.id===deletion.category.id) ? categoryDeletionImpact(data,deletion.category.id) : deletion;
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
  return <><div className="page-heading"><div><h1>Categorías<span className="accent-dot">.</span></h1><p>Entiende en qué se va tu dinero y organiza la clasificación.</p></div><div className="heading-actions"><MonthPicker month={month} onChange={setMonth}/><button className="button secondary" onClick={() => setManage(v=>!v)}><Settings2 size={18}/>{manage?'Ver análisis':'Administrar'}</button><button ref={addRootButton} className="button primary" onClick={openRoot}><Plus size={18}/> Categoría</button></div></div>
    {!manage ? <><section className="panel category-report-hero"><div className="category-ring" style={{background:gradient}} role="img" aria-label={`Distribución de gastos: ${positive.map(r=>`${r.name} ${clp(r.amount)}`).join(', ') || 'sin gastos'}`}><div><span>Gasto del mes</span><strong>{clp(total)}</strong><small>CLP</small></div></div><div className="category-report-summary"><SectionTitle title="Distribución de gastos" subtitle={grouping === 'category' ? 'Totales consolidados por categoría principal.' : 'Gastos según su clasificación exacta.'}/><ExpenseGroupingControl value={grouping} onChange={setGrouping}/>{positive.map(r=><div className="category-legend-row" key={r.id}><span><CategoryIcon {...r} size={24}/>{r.name}</span><strong>{Math.round(r.amount/total*100)}% · {clp(r.amount)}</strong></div>)}{!total && <p className="muted-text">No hay gastos registrados en este periodo.</p>}</div></section>
      <section className="panel category-report-list"><SectionTitle title="Desglose mensual" subtitle="Barras comparadas con el mayor gasto. Porcentajes del total mensual y, al expandir, de cada categoría."/>
      {rows.filter(r=>r.amount>0 || roots.find(c=>c.id===r.id && allowsCategoryUsage(c.uses,'expense'))).map(r=><div className="category-meter-group" key={r.id}>
        <CategoryMeter item={r} fraction={maximum?r.amount/maximum:0} share={total?r.amount/total:0} expanded={expanded.includes(r.id)} toggle={r.children.length?()=>toggle(r.id):undefined}/>
        {expanded.includes(r.id)&&r.children.length>0&&<div className="category-meter-children">{r.children.map(k=><CategoryMeter key={k.id} item={k} child fraction={r.amount?k.amount/r.amount:0}/>)}{r.direct>0&&<CategoryMeter item={{id:'legacy-'+r.id,name:'General (registro anterior)',color:r.color,icon:r.icon,amount:r.direct}} child fraction={r.amount?r.direct/r.amount:0}/>}</div>}
      </div>)}
      {rows.length===0&&<Empty title="Sin categorías"/>}</section></> : <section className="panel category-management">
      <SectionTitle title="Categorías y subcategorías" subtitle="Añade subcategorías dentro de su categoría principal." action={baseAvailable&&<button type="button" className="button secondary category-base-action" onClick={addBase}><Plus size={16}/> Añadir categorías base</button>}/>
      {baseNotice&&<p className="form-help" role="status">{baseNotice}</p>}
      {!roots.length && <Empty title="Sin categorías" text="Crea una categoría principal para comenzar."/>}
      {roots.map(root=><section className="category-management-group" key={root.id}>
        <div className="category-management-row">
          <span className="category-management-name"><CategoryIcon {...root}/>{root.name}</span>
          <small>{categoryUsageLabel[root.uses]}</small>
          <div className="category-management-actions">
            <button type="button" className="icon-button compact" title="Editar categoría" aria-label={`Editar ${root.name}`} onClick={()=>openEdit(root)}><Pencil size={16}/></button>
            <button type="button" className="icon-button compact category-delete-button" title="Eliminar categoría" aria-label={`Eliminar ${root.name}`} onClick={()=>openDelete(root)}><Trash2 size={16}/></button>
          </div>
        </div>
        {data.categories.filter(c=>c.parentId===root.id).map(c=><div className="category-management-child" key={c.id}><span className="category-management-name"><CategoryIcon {...c} size={26}/>{c.name}</span><div className="category-management-actions">
          <button type="button" className="icon-button compact" title="Editar subcategoría" aria-label={`Editar ${root.name} / ${c.name}`} onClick={()=>openEdit(c)}><Pencil size={15}/></button>
          <button type="button" className="icon-button compact category-delete-button" title="Eliminar subcategoría" aria-label={`Eliminar ${root.name} / ${c.name}`} onClick={()=>openDelete(c)}><Trash2 size={15}/></button>
        </div></div>)}
        <div className="category-add-child-row"><button type="button" id={`add-child-${root.id}`} className="category-add-child" aria-label={`Añadir subcategoría a ${root.name}`} onClick={()=>openChild(root)}><Plus size={16}/> Añadir subcategoría</button></div>
      </section>)}
    </section>}
    {draft&&<SideDrawer title={draft.parentId ? (isEditing?'Editar subcategoría':'Nueva subcategoría') : (isEditing?'Editar categoría':'Nueva categoría')} onClose={()=>setDraft(null)}>
      {close=><form className="form-stack" onSubmit={async e=>{
        e.preventDefault();
        try {
          const category=saveCategory(data,{...draft,icon:categoryIconKey(draft.icon,draft.id)}).categories.find(c=>c.id===draft.id)!; await update({kind:'save-category',category});
          close(()=>{if (!isEditing && !draft.parentId) { setManage(true); setCreatedRoot(draft.id); } setDraft(null);});
        } catch(err) { setError(err instanceof Error?err.message:'No se pudo guardar la categoría.'); }
      }}>
        {draft.parentId && <div className="category-parent-context">
          <span>Categoría principal</span>
          <strong><CategoryIcon color={parent?.color??draft.color} icon={parent?.icon} id={parent?.id}/>{parent?.name??'Categoría no disponible'}</strong>
          {parent && <small>{categoryUsageLabel[parent.uses]} · Uso heredado</small>}
        </div>}
        <label>Nombre<input required maxLength={60} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
        {!draft.parentId && <fieldset className="category-usage-picker" aria-describedby="category-usage-help">
          <legend>Uso permitido</legend>
          <div className="category-usage-options">
            {categoryUsageOptions.map(({kind,label})=><button key={kind} type="button" aria-pressed={allowsCategoryUsage(draft.uses,kind)} onClick={()=>{setDraft({...draft,uses:toggleCategoryUsage(draft.uses,kind)});setError('');}}><Check size={15} aria-hidden="true"/>{label}</button>)}
          </div>
          <p className="form-help" id="category-usage-help">Selecciona uno o más usos.</p>
        </fieldset>}
        <fieldset className="category-color-picker"><legend>Color</legend>
          <div className="category-swatches">{palette.map(color=><button type="button" key={color} aria-label={'Color '+color} aria-pressed={draft.color.toUpperCase()===color} className="color-choice" style={{background:color}} onClick={()=>setDraft({...draft,color})}/>)}</div>
          <div className="category-custom-color"><label>Personalizado<input type="color" value={categoryColor(draft.color)} onChange={e=>setDraft({...draft,color:e.target.value.toUpperCase()})}/></label><label>Hexadecimal<input value={draft.color} aria-invalid={!isCategoryColor(draft.color)} maxLength={7} pattern="#[0-9a-fA-F]{6}" required onChange={e=>setDraft({...draft,color:e.target.value.toUpperCase()})}/></label></div>
        </fieldset>
        <CategoryIconPicker key={draft.id} value={categoryIconKey(draft.icon,draft.id)} color={draft.color} onChange={icon=>setDraft({...draft,icon})}/>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="drawer-actions"><button type="button" className="button secondary" onClick={()=>close()}>Cancelar</button><button className="button primary" disabled={!draft.parentId&&!draft.uses}>Guardar</button></div>
      </form>}
    </SideDrawer>}
    {deleteImpact&&<SideDrawer title={deleteImpact.category.parentId?'Eliminar subcategoría':'Eliminar categoría'} onClose={()=>setDeletion(null)}>
      {close=><div className="detail-block category-delete-confirm">
        <div className="category-delete-name"><CategoryIcon {...deleteImpact.category}/><strong>{data.categories.some(c=>c.id===deleteImpact.category.id)?categoryPathName(data.categories,deleteImpact.category.id):deleteImpact.category.name}</strong></div>
        <p>Esta acción eliminará la {deleteImpact.category.parentId?'subcategoría':'categoría'} seleccionada y no se puede deshacer.</p>
        {deleteImpact.childCount>0&&<p>También se eliminarán {deleteImpact.childCount} {deleteImpact.childCount===1?'subcategoría asociada':'subcategorías asociadas'}.</p>}
        {(deleteImpact.movementCount>0||deleteImpact.commitmentCount>0)&&<div className="category-delete-warning">
          <p><strong>Registros asociados</strong></p>
          <ul>
            {deleteImpact.movementCount>0&&<li>{deleteImpact.movementCount} {deleteImpact.movementCount===1?'movimiento':'movimientos'}</li>}
            {deleteImpact.commitmentCount>0&&<li>{deleteImpact.commitmentCount} {deleteImpact.commitmentCount===1?'compromiso':'compromisos'}</li>}
          </ul>
          <p>Se conservarán, pero quedarán sin categoría. No se eliminarán movimientos ni compromisos, ni se modificarán sus montos.</p>
        </div>}
        {deletionError&&<p className="form-error" role="alert">{deletionError}</p>}
        <div className="drawer-actions">
          <button type="button" className="button secondary" onClick={()=>close()}>Cancelar</button>
          <button type="button" className="button danger" onClick={async ()=>{
            try {
              await update({kind:'delete-category',categoryId:deleteImpact.category.id});
              if(movementDraft&&deleteImpact.ids.has(movementDraft.category))setMovementDraft({...movementDraft,category:''});
              setExpanded(old=>old.filter(id=>!deleteImpact.ids.has(id)));
              const parentId=deleteImpact.category.parentId;
              close(()=>{
                setDeletion(null);setBaseNotice('Categoría eliminada. Los registros financieros se conservaron.');
                requestAnimationFrame(()=>{const target=parentId?document.getElementById(`add-child-${parentId}`):addRootButton.current;target?.focus({preventScroll:true});});
              });
            } catch(err) {setDeletionError(err instanceof Error?err.message:'No se pudo eliminar la categoría.');}
          }}><Trash2 size={16}/> Eliminar</button>
        </div>
      </div>}
    </SideDrawer>}
  </>;
}
