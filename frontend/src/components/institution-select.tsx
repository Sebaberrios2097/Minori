import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown, Landmark, Search } from 'lucide-react';
import { institutionGroups, institutionByCode, normalizeInstitutionText, searchInstitutions, type Institution } from '../domain/institutions';

type Selection={institutionName:string;institutionCode?:string};
type Choice={key:string;label:string;group:string;institution?:Institution;custom?:boolean};

export function InstitutionSelect({name,code,onChange}:{name:string;code?:string;onChange:(selection:Selection)=>void}) {
  const id=useId();
  const root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),input=useRef<HTMLInputElement>(null),list=useRef<HTMLDivElement>(null);
  const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[active,setActive]=useState(0),[above,setAbove]=useState(false),[height,setHeight]=useState(300);
  const results=searchInstitutions(query);
  const typed=query.trim();
  const choices:Choice[]=[
    ...(!typed?[{key:'none',label:'Sin institución',group:'Opciones'}]:[]),
    ...results.map(institution=>({key:institution.code,label:institution.name,group:institutionGroups[institution.group],institution})),
    ...(typed&&!results.some(item=>normalizeInstitutionText(item.name)===normalizeInstitutionText(typed))?[{key:'custom',label:`Usar «${typed}»`,group:'Otra institución',custom:true}]:[]),
  ];
  const selected=(choice:Choice)=>choice.key==='none'?!name:choice.institution?(code===choice.key||(!code&&name===choice.label)):!code&&name===typed;
  const close=()=>{setOpen(false);};
  const choose=(choice?:Choice)=>{
    if(!choice)return;
    onChange(choice.institution?{institutionName:choice.institution.name,institutionCode:choice.institution.code}:choice.custom?{institutionName:typed,institutionCode:undefined}:{institutionName:'',institutionCode:undefined});
    close();trigger.current?.focus({preventScroll:true});
  };
  const show=()=>{
    const bounds=root.current?.getBoundingClientRect(),drawer=root.current?.closest('.side-drawer-body')?.getBoundingClientRect();
    if(bounds){
      const below=Math.min(window.innerHeight,drawer?.bottom??window.innerHeight)-bounds.bottom-8;
      const before=bounds.top-Math.max(0,drawer?.top??0)-8;
      const preferAbove=below<315&&before>below;
      setAbove(preferAbove);setHeight(Math.max(160,Math.min(340,preferAbove?before:below)));
    }
    const all=searchInstitutions('');
    const index=all.findIndex(item=>item.code===code||(!code&&item.name===name));
    setQuery('');setActive(index<0?0:index+1);setOpen(true);
  };
  useEffect(()=>{
    if(!open)return;
    input.current?.focus({preventScroll:true});
    const dismiss=(event:PointerEvent)=>{if(event.target instanceof Node&&!root.current?.contains(event.target))setOpen(false);};
    document.addEventListener('pointerdown',dismiss);
    return ()=>document.removeEventListener('pointerdown',dismiss);
  },[open]);
  useEffect(()=>{
    const menu=list.current,option=menu?.querySelector<HTMLElement>('[data-active="true"]');
    if(!open||!menu||!option)return;
    const bounds=menu.getBoundingClientRect(),item=option.getBoundingClientRect();
    if(item.top<bounds.top)menu.scrollTop+=item.top-bounds.top;
    else if(item.bottom>bounds.bottom)menu.scrollTop+=item.bottom-bounds.bottom;
  },[open,active,query]);
  const onKeyDown=(event:KeyboardEvent<HTMLInputElement>)=>{
    if(event.key==='Escape'){
      event.preventDefault();event.stopPropagation();close();trigger.current?.focus({preventScroll:true});
    }else if(event.key==='Enter'){
      event.preventDefault();choose(choices[active]);
    }else if(event.key==='ArrowDown'||event.key==='ArrowUp'){
      event.preventDefault();setActive(index=>Math.max(0,Math.min(choices.length-1,index+(event.key==='ArrowDown'?1:-1))));
    }
  };
  const groupNames=[...new Set(choices.map(choice=>choice.group))];
  const current=institutionByCode(code)?.name??name;
  return <div ref={root} className="institution-select inline-select-row" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))close();}}>
    <button ref={trigger} className="institution-select-trigger" type="button" aria-expanded={open} aria-haspopup="listbox" aria-controls={open?id+'-list':undefined} aria-label={`Institución (opcional): ${current||'Seleccionar'}`} onClick={()=>open?close():show()}>
      <Landmark size={18} aria-hidden="true"/><span className={current?'':'institution-placeholder'}>{current||'Institución (opcional)'}</span><ChevronDown size={17} aria-hidden="true"/>
    </button>
    {open&&<div className={'institution-select-popup inline-select-menu'+(above?' opens-above':'')} style={{maxHeight:height}}>
      <div className="institution-search"><Search size={17} aria-hidden="true"/><input ref={input} type="text" role="combobox" aria-label="Buscar institución" aria-expanded={true} aria-autocomplete="list" aria-controls={id+'-list'} aria-activedescendant={choices[active]?id+'-option-'+active:undefined} autoComplete="off" maxLength={60} placeholder="Buscar o escribir institución" value={query} onChange={event=>{setQuery(event.target.value);setActive(0);}} onKeyDown={onKeyDown}/></div>
      <div ref={list} role="listbox" id={id+'-list'} aria-label="Instituciones financieras" className="institution-select-list">
        {groupNames.map((group,groupIndex)=><div role="group" key={group} aria-labelledby={id+'-group-'+groupIndex}>
          <div className="institution-group-label" id={id+'-group-'+groupIndex}>{group}</div>
          {choices.filter(choice=>choice.group===group).map(choice=>{
            const index=choices.indexOf(choice),isSelected=selected(choice);
            return <div key={choice.key} role="option" aria-selected={isSelected} id={id+'-option-'+index} data-active={active===index} className={'inline-select-option'+(active===index?' is-active':'')} onPointerDown={event=>event.preventDefault()} onMouseMove={()=>setActive(index)} onClick={()=>choose(choice)}>
              <span>{choice.label}</span>{isSelected&&<Check size={17} aria-hidden="true"/>}
            </div>;
          })}
        </div>)}
        {!choices.length&&<p className="form-help">Escribe el nombre de la institución.</p>}
      </div>
    </div>}
  </div>;
}
