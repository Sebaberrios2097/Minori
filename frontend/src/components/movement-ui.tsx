import { useEffect, useId, useRef, type ReactNode, type CSSProperties } from 'react';
import { CalendarDays, CreditCard, Landmark, Wallet, Tag, ChevronDown, ChevronLeft, ChevronRight, Check, X } from 'lucide-react';
import type { Category, FinancialProduct } from '../domain/models';
import { categoryPathName } from '../domain/categories';
import { categoryColor, CategoryIcon } from './category-icons';
import { productLabel } from '../domain/finance';
import { productAppearanceProps } from './product-appearance';

export function CategoryPill({ categories, id, onClick, expanded }: { categories: Category[]; id?: string; onClick?: () => void; expanded?: boolean }) {
  const category=categories.find(c=>c.id===id);
  const style = { '--pill-color':category ? categoryColor(category.color) : '#837491' } as CSSProperties;
  const label=categoryPathName(categories,id);
  const content=<>{category?<CategoryIcon {...category} size={23}/>:<Tag size={15} aria-hidden="true"/>}<span>{label}</span>{onClick&&<ChevronDown size={15}/>}</>;
  return onClick?<button type="button" className="movement-category-pill is-picker" style={style} onClick={onClick} aria-expanded={expanded} aria-label={'Clasificación: '+label}>{content}</button>:<span className="movement-category-pill" style={style}>{content}</span>;
}

export function ProductGlyph({product}: {product?:FinancialProduct}) {
  const Icon=product?.type==='cash'?Wallet:product?.type.startsWith('credit')?CreditCard:Landmark;
  return <span className={'movement-product-glyph '+(product?.type==='cash'?'cash':product?.type.startsWith('credit')?'credit':'')}><Icon size={17} aria-hidden="true"/></span>;
}

export function PaymentProductFace({product,defaultSelected=false}: {product:FinancialProduct;defaultSelected?:boolean}) {
  const Icon=product.type==='cash'?Wallet:product.type.startsWith('credit')?CreditCard:Landmark;
  const appearance=productAppearanceProps(product.appearance);
  return <span className={'payment-product-face '+(product.type==='cash'?'cash':product.type.startsWith('credit')?'credit':'depositary')+appearance.className} style={appearance.style}>
    <span className="payment-product-top"><span>{product.institutionName??productLabel[product.type]}</span><Icon size={20} strokeWidth={1.8}/></span>
    <span className="payment-product-name">{product.alias??product.name}</span>
    <span className="payment-product-bottom"><span>{product.last4?'•••• '+product.last4:productLabel[product.type]}</span>{defaultSelected&&<span className="payment-product-default"><Check size={12}/> Predet.</span>}</span>
  </span>;
}

export function ProductCarousel({ products, value, defaultId, label, expanded, onExpand, onChange }: {
  products:FinancialProduct[]; value:string; defaultId?:string; label:string; expanded:boolean; onExpand:()=>void; onChange:(id:string)=>void;
}) {
  const active=products.find(p=>p.id===value);
  const rail=useRef<HTMLDivElement>(null);
  const activeButton=useRef<HTMLButtonElement>(null);
  const singleButton=useRef<HTMLButtonElement>(null);
  const wasExpanded=useRef(false);
  useEffect(()=>{
    if(expanded && rail.current && activeButton.current) {
      const offset=activeButton.current.offsetLeft-(rail.current.clientWidth-activeButton.current.offsetWidth)/2;
      rail.current.scrollLeft=Math.max(0,offset);
      activeButton.current.focus({preventScroll:true});
    } else if (!expanded && wasExpanded.current) { singleButton.current?.focus({preventScroll:true}); }
    wasExpanded.current=expanded;
  },[expanded]);
  const scroll=(direction:number)=>{
    if(!rail.current)return;
    rail.current.scrollBy({left:direction*200,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  };
  return <div className="movement-product-picker">
    <div className="movement-field-heading"><span>{label}</span>{expanded&&<button type="button" className="text-link" onClick={onExpand}>Cerrar selección</button>}</div>
    {expanded?<div className="payment-carousel">
      <button className="carousel-arrow icon-button" type="button" aria-label="Productos anteriores" onClick={()=>scroll(-1)}><ChevronLeft size={20}/></button>
      <div className="payment-carousel-rail" ref={rail} aria-label={label}>
        {products.map((p,index)=><button type="button" key={p.id} ref={p.id===value?activeButton:undefined} className="payment-choice" style={{'--card-index':Math.min(index,7)} as CSSProperties} onClick={()=>onChange(p.id)} aria-pressed={p.id===value} aria-label={p.alias??p.name}><PaymentProductFace product={p} defaultSelected={p.id===defaultId}/></button>)}
        {!products.length&&<p className="muted-text">No hay productos compatibles.</p>}
      </div>
      <button className="carousel-arrow icon-button" type="button" aria-label="Productos siguientes" onClick={()=>scroll(1)}><ChevronRight size={20}/></button>
    </div>:<button type="button" className="payment-choice single" ref={singleButton} onClick={onExpand} aria-label={active?'Cambiar '+label.toLowerCase()+': '+(active.alias??active.name):'Seleccionar '+label.toLowerCase()} aria-expanded={false}>{active?<PaymentProductFace product={active} defaultSelected={active.id===defaultId}/>:<span className="payment-product-empty"><CreditCard size={26}/> Seleccionar producto</span>}<span className="payment-change">Cambiar <ChevronDown size={14}/></span></button>}
  </div>;
}

export function CenteredMovementDialog({ children,onClose,wide }: {children:ReactNode;onClose:()=>void;wide:boolean}) {
  const ref=useRef<HTMLDialogElement>(null);
  const titleId=useId();
  const outside=useRef(false);
  useEffect(()=>{
    const dialog=ref.current;if(!dialog)return;
    const opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const previous=document.body.style.overflow;document.body.style.overflow='hidden';
    if(!dialog.open)dialog.showModal();
    return()=>{if(dialog.open)dialog.close();document.body.style.overflow=previous;if(opener?.isConnected)opener.focus({preventScroll:true});};
  },[]);
  return <dialog ref={ref} className={'movement-dialog '+(wide?'is-wide':'')} aria-labelledby={titleId}
    onCancel={e=>{e.preventDefault();onClose();}}
    onPointerDown={e=>{const r=e.currentTarget.getBoundingClientRect();outside.current=e.target===e.currentTarget&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom);}}
    onClick={e=>{if(outside.current&&e.target===e.currentTarget)onClose();outside.current=false;}}>
    <header className="movement-dialog-header"><div><span className="movement-dialog-icon"><CalendarDays size={20}/></span><h2 id={titleId}>Nuevo movimiento</h2></div><button type="button" className="icon-button" aria-label="Cerrar ventana (conservar borrador)" onClick={onClose}><X size={21}/></button></header>
    {children}
  </dialog>;
}
