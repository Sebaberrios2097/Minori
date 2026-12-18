import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { inlineSelectPlacement } from './inline-select-placement';

type Option<T extends string> = { value: T; label: string };

/** A select-only combobox that stays inside the drawer's modal focus scope. */
export function InlineSelect<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly Option<T>[]; onChange: (value: T) => void;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [above, setAbove] = useState(false);
  const [menuHeight, setMenuHeight] = useState(240);
  const selected = Math.max(0, options.findIndex(option => option.value === value));

  const show = (index = selected) => {
    setActive(index);
    setOpen(true);
  };
  useLayoutEffect(() => {
    if (!open) return;
    const drawer = root.current?.closest('.side-drawer-body');
    const position = () => {
      const bounds = root.current?.getBoundingClientRect();
      if (!bounds) return;
      const viewport = drawer?.getBoundingClientRect();
      const top = Math.max(0, viewport?.top ?? 0);
      const bottom = Math.min(window.innerHeight, viewport?.bottom ?? window.innerHeight);
      const placement = inlineSelectPlacement(bounds,{top,bottom},options.length);
      if (!placement) { setOpen(false); return; }
      setAbove(placement.above);
      setMenuHeight(placement.maxHeight);
    };
    position();
    drawer?.addEventListener('scroll', position, {passive:true});
    window.addEventListener('resize', position);
    return () => { drawer?.removeEventListener('scroll', position); window.removeEventListener('resize', position); };
  }, [open, options.length]);
  const choose = (index: number) => {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    window.document.addEventListener('pointerdown', dismiss);
    return () => window.document.removeEventListener('pointerdown', dismiss);
  }, [open]);
  useEffect(() => {
    const list = menu.current, option = optionRefs.current[active];
    if (!open || !list || !option) return;
    const listBounds = list.getBoundingClientRect(), optionBounds = option.getBoundingClientRect();
    if (optionBounds.top < listBounds.top) list.scrollTop += optionBounds.top - listBounds.top;
    if (optionBounds.bottom > listBounds.bottom) list.scrollTop += optionBounds.bottom - listBounds.bottom;
  }, [active, open]);

  function keyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Tab') { setOpen(false); return; }
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (open) choose(active); else show();
      return;
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
        : Math.max(0, Math.min(options.length - 1, (open ? active : selected) + (event.key === 'ArrowDown' ? 1 : -1)));
      if (open) setActive(next); else show(next);
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const character = event.key.toLocaleLowerCase('es-CL');
      const index = options.findIndex(option => option.label.toLocaleLowerCase('es-CL').startsWith(character));
      if (index >= 0) {
        event.preventDefault();
        if (open) setActive(index); else show(index);
      }
    }
  }
  return <div ref={root} className="product-editor-row inline-select-row" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <span id={id + '-label'}>{label}</span>
    <button ref={trigger} type="button" role="combobox" className="inline-select-trigger"
      aria-labelledby={id + '-label ' + id + '-value'} aria-expanded={open} aria-haspopup="listbox"
      aria-controls={open ? id + '-list' : undefined} aria-activedescendant={open ? id + '-option-' + active : undefined}
      onClick={() => open ? setOpen(false) : show()} onKeyDown={keyDown}>
      <span id={id + '-value'}>{options[selected]?.label ?? 'Seleccionar'}</span><ChevronDown size={17} aria-hidden="true"/>
    </button>
    {open && <div ref={menu} id={id + '-list'} role="listbox" aria-labelledby={id + '-label'}
      className={'inline-select-menu' + (above ? ' opens-above' : '')} style={{ maxHeight: menuHeight }}>
      {options.map((option, index) => <div key={option.value} id={id + '-option-' + index}
        ref={element => { optionRefs.current[index] = element; }} role="option" aria-selected={value === option.value}
        className={'inline-select-option' + (index === active ? ' is-active' : '')}
        onPointerDown={event => { event.preventDefault(); }} onMouseMove={() => setActive(index)} onClick={() => choose(index)}>
        <span>{option.label}</span>{value === option.value && <Check size={17} aria-hidden="true"/>}
      </div>)}
    </div>}
  </div>;
}
