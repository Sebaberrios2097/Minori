import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, CreditCard, Landmark, Moon, Pencil, Star, Sun, Wallet, X, type LucideIcon } from 'lucide-react';
import { useTheme } from '../app/providers';
import { clp, dateLabel, formatMoney, monthLabel, addMonths, productLabel, signedMoney, isInternalTransfer } from '../domain/finance';
import type { Category, FinancialProduct, Transaction } from '../domain/models';
import { CategoryIcon } from './category-icons';
import { categoryChoiceGroups, categoryPathName } from '../domain/categories';
import { isCreditProduct } from '../domain/products';
import { isCommitmentDate } from '../domain/commitments';
import { productAppearanceProps } from './product-appearance';

export function CategorySelect({ categories, usage, value, onChange }: { categories: Category[]; usage: 'income' | 'expense'; value: string; onChange: (value: string) => void }) {
  const contextId = useId();
  const groups = categoryChoiceGroups(categories, usage);
  const selected = groups.find(group => group.options.some(option => option.id === value));
  const showContext = selected?.grouped;
  const selectedCategory = categories.find(c => c.id === value);
  return <div className="category-select-field"><label>Subcategoría
    <select value={value} aria-describedby={showContext ? contextId : undefined} onChange={e => onChange(e.target.value)}>
      <option value="">Sin categoría</option>
      {groups.map(group => <optgroup key={group.id} label={group.name}>{group.options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}</optgroup>)}
    </select></label>
    {showContext && <small id={contextId} className="category-selection-context">{selectedCategory && <CategoryIcon {...selectedCategory} size={24}/>} Categoría principal: <strong>{selected.name}</strong></small>}
  </div>;
}

/** A labelled, mutually exclusive choice for forms and drawer controls. */
type SegmentedOption<T> = { value: T; label: string; icon: LucideIcon; tone?: 'expense' | 'income' | 'neutral' };
export function SegmentedChoice<T extends string>({ label, options, value, onChange }: { label: string; options: readonly SegmentedOption<T>[]; value: T; onChange: (value: T) => void }) {
  return <fieldset className="segmented-field">
    <legend>{label}</legend>
    <div className="segmented segmented-choice">
      {options.map(({ value: optionValue, label: optionLabel, icon: Icon, tone = 'neutral' }) => <button key={optionValue} type="button" aria-pressed={value === optionValue} className={value === optionValue ? 'selected' : ''} onClick={() => onChange(optionValue)}>
        <span className="segmented-choice-top" aria-hidden="true">
          <span className={`segmented-choice-icon segmented-choice-icon--${tone}`}><Icon size={19} strokeWidth={2}/></span>
          <span className="segmented-choice-check"><Check size={12} strokeWidth={3}/></span>
        </span>
        <span className="segmented-choice-label">{optionLabel}</span>
      </button>)}
    </div>
  </fieldset>;
}

const brandIcon = `${import.meta.env.BASE_URL}Isotipo.svg`;
export function Brand({ small = false }: { small?: boolean }) {
  const [loaded, setLoaded] = useState(false);
  const showIsotype = () => {
    setLoaded(true);
    // Use the supplied vector for the browser tab only after it has loaded successfully.
    let icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!icon) {
      icon = document.createElement('link');
      icon.rel = 'icon';
      icon.type = 'image/svg+xml';
      document.head.append(icon);
    }
    icon.href = brandIcon;
  };
  return <div className={`brand ${small ? 'brand--small' : ''}`} aria-label="Minori">
    <img src={brandIcon} alt="" className="brand-isotype" hidden={!loaded} onLoad={showIsotype} onError={() => setLoaded(false)} width="44" height="44"/>
    <span className="brand-name">minori<span>.</span></span>
  </div>;
}
export function ThemeButton() { const { theme, toggle } = useTheme(); const Icon = theme === 'dark' ? Sun : Moon; return <button type="button" className="icon-button" onClick={event => toggle(event.currentTarget)} aria-label={theme === 'dark' ? 'Activar modo claro' : 'Activar modo oscuro'} title={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}><Icon size={19} strokeWidth={1.8}/></button>; }
export function MonthPicker({ month, onChange }: { month: string; onChange: (value: string) => void }) { return <div className="month-picker" aria-label="Mes seleccionado"><button className="icon-button compact" onClick={() => onChange(addMonths(month, -1))} aria-label="Mes anterior"><ChevronLeft size={18}/></button><span>{monthLabel(month)}</span><button className="icon-button compact" onClick={() => onChange(addMonths(month, 1))} aria-label="Mes siguiente"><ChevronRight size={18}/></button></div>; }
export function SectionTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) { return <div className="section-title"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</div>; }
export function Empty({ title, text }: { title: string; text?: string }) { return <div className="empty-state"><Wallet size={26} strokeWidth={1.5}/><h3>{title}</h3>{text && <p>{text}</p>}</div>; }
export function Metric({ label, amount, icon: Icon, tone, detail }: { label: string; amount: number; icon: LucideIcon; tone: 'income' | 'expense' | 'brand' | 'muted'; detail: string }) { return <div className="metric panel"><div className="metric-top"><span className={`metric-icon ${tone}`}><Icon size={19} strokeWidth={1.8}/></span><span>{label}</span></div><strong className={tone === 'expense' ? 'expense-text' : tone === 'income' ? 'income-text' : ''}>{clp(amount)}</strong><small>{detail}</small></div>; }
export function ProductCard({ product, onClick, onEdit, onDefault, selected = false, association, preview = false }: {
  product: FinancialProduct; onClick?: () => void; onEdit?: () => void; onDefault?: () => void; selected?: boolean; association?: string; preview?: boolean;
}) {
  const isCredit = isCreditProduct(product);
  const credit = isCredit ? product.creditBalances.find(c => c.currency === 'CLP') ?? product.creditBalances[0] : undefined;
  const balance = isCredit ? credit && { minor: credit.availableMinor, currency: credit.currency } : product.availableBalance;
  const Icon = product.type === 'credit-card' ? CreditCard : product.type === 'credit-line' ? ArrowLeftRight : product.type === 'cash' ? Wallet : Landmark;
  const variant = product.type === 'credit-card' ? 'product-card--credit' : product.type === 'credit-line' ? 'product-card--line' : '';
  const label = isCredit ? credit?.currency === 'CLP' ? 'Cupo nacional disponible' : credit ? `Cupo disponible en ${credit.currency}` : 'Cupo disponible' : 'Saldo disponible';
  const appearance=productAppearanceProps(product.appearance);
  const name=product.alias || product.name || 'Nombre del producto';
  const actions=!!(onEdit||onDefault);
  const cardClass=`product-card ${variant}${appearance.className}${actions?' has-card-actions':''}`;
  const content=<>
    <span className="product-heading"><span className="product-icon"><Icon size={19} strokeWidth={1.75}/></span>{!actions&&onClick&&<ArrowUpRight size={16} className="product-arrow"/>}</span>
    <span className="product-institution">{product.institutionName || productLabel[product.type]}</span>
    <strong className="product-name">{name}</strong>
    <span className="product-label">{label}</span>
    <strong className="product-amount">{balance ? formatMoney(balance) : 'No informado'}</strong>
    {credit&&<span className="product-meta">Utilizado {formatMoney({minor:credit.usedMinor,currency:credit.currency})} de {formatMoney({minor:credit.limitMinor,currency:credit.currency})}</span>}
    {credit&&credit.availableMinor<0&&<span className="product-meta credit-excess-label">Cupo excedido en {formatMoney({minor:-credit.availableMinor,currency:credit.currency})}</span>}
    {isCredit&&product.creditBalances.filter(b=>b.currency!==credit?.currency).map(b=><span className="product-meta" key={b.currency}>Disponible {formatMoney({minor:b.availableMinor,currency:b.currency})}{b.availableMinor<0?' · Cupo excedido':''}</span>)}
    {product.type==='credit-card'&&product.paymentDueDate&&isCommitmentDate(product.paymentDueDate)&&<span className="product-meta">Vence el {dateLabel(product.paymentDueDate)} {product.paymentDueDate.slice(0,4)}</span>}
    {association&&<span className="product-meta product-association">{association}</span>}
    {(product.last4||product.cardBrand&&product.cardBrand!=='UNKNOWN')&&<span className="product-last4">{product.cardBrand&&product.cardBrand!=='UNKNOWN'?product.cardBrand+' ':''}{product.last4?'•••• '+product.last4:''}</span>}
  </>;
  return <div className={`product-card-shell${preview?' product-preview-shell':''}`}>
    {onClick?<button type="button" className={cardClass} style={appearance.style} onClick={onClick} aria-label={name+', '+label+': '+(balance?formatMoney(balance):'No informado')+'. Ver detalle'}>{content}</button>:<div className={cardClass} style={appearance.style}>{content}</div>}
    {actions&&<div className="product-card-actions">
      {onEdit&&<button type="button" className="product-card-action" title="Editar producto" aria-label={'Editar '+name} onClick={onEdit}><Pencil size={15}/></button>}
      {onDefault&&<button type="button" className={`product-card-action product-star${selected?' is-default':''}`} title={selected?'Producto predeterminado para gastos':'Usar como predeterminado para gastos'} aria-label={name+': predeterminado para gastos'} aria-pressed={selected} onClick={onDefault}><Star size={18} fill={selected?'currentColor':'none'}/></button>}
    </div>}
  </div>;
}
export function TransactionList({ transactions, categories, products, compact = false }: { transactions: Transaction[]; categories: Category[]; products: FinancialProduct[]; compact?: boolean }) {
  if (!transactions.length) return <Empty title="No hay movimientos" text="Los registros de este periodo aparecerán aquí."/>;
  return <div className="transaction-list">{transactions.map(t => { const transfer = isInternalTransfer(t), positive = t.amount.minor > 0, account = products.find(p => p.id === t.productId); const Icon = transfer ? ArrowLeftRight : positive ? ArrowDownLeft : ArrowUpRight; return <div className="transaction-row" key={t.id}><span className={`transaction-icon ${transfer ? 'neutral' : positive ? 'income' : 'expense'}`}><Icon size={17} strokeWidth={1.8}/></span><div className="transaction-name"><strong>{t.name}</strong><small>{categoryPathName(categories, t.categoryId)}{!compact && ` · ${account?.name ?? 'Producto'}`}</small></div>{!compact && <span className="transaction-date hide-small">{dateLabel(t.date)}</span>}<div className="transaction-value"><strong className={transfer ? 'muted-text' : positive ? 'income-text' : 'expense-text'}>{signedMoney(t.amount)}</strong>{compact && <small>{dateLabel(t.date)}</small>}</div></div>; })}</div>;
}
export function SideDrawer({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const backdropPress = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return <dialog
    ref={ref}
    className="side-drawer"
    aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onPointerDown={event => {
      const rect = event.currentTarget.getBoundingClientRect();
      backdropPress.current = event.target === event.currentTarget && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom);
    }}
    onClick={event => {
      if (backdropPress.current && event.target === event.currentTarget) onClose();
      backdropPress.current = false;
    }}
  >
    <header className="side-drawer-header"><h2 id={titleId}>{title}</h2><button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar panel"><X size={20}/></button></header>
    <div className="side-drawer-body">{children}</div>
  </dialog>;
}
