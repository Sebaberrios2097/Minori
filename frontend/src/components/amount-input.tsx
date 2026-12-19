import type { InputHTMLAttributes } from 'react';
import type { Currency } from '../domain/models';
import { clpInputDigits, formatClpInput } from '../domain/money-input';

type Props=Omit<InputHTMLAttributes<HTMLInputElement>,'type'|'inputMode'|'value'|'onChange'> & {currency:Currency;allowNegative?:boolean;value:string;onValueChange:(value:string)=>void};

/** Store unformatted digits, display grouped pesos and preserve the caret while editing. */
export function AmountInput({currency,value,onValueChange,onPaste,allowNegative=false,maxLength=24,...props}:Props){
  const isClp=currency==='CLP';
  const format=(v:string)=>allowNegative&&v.startsWith('-')?'-'+formatClpInput(v.slice(1)):formatClpInput(v);
  return <input {...props} type="text" inputMode={allowNegative?'text':isClp?'numeric':'decimal'} maxLength={maxLength} value={isClp?format(value):value}
    onPaste={event=>{
      onPaste?.(event);
      if(isClp&&clpInputDigits(allowNegative?event.clipboardData.getData('text').trim().replace(/^-/,''):event.clipboardData.getData('text'))===null)event.preventDefault();
    }}
    onChange={event=>{
      const input=event.currentTarget;
      if(!isClp){onValueChange(input.value);return;}
      const text=input.value;
      if(!(allowNegative?/^-?[\d.]*$/:/^[\d.]*$/).test(text))return;
      const raw=text.replace(/\./g,'');
      const leftDigits=text.slice(0,input.selectionStart??text.length).replace(/\./g,'').length;
      const next=format(raw);
      let caret=0,seen=0;
      while(caret<next.length&&seen<leftDigits){if(/\d|-/.test(next[caret]))seen++;caret++;}
      if(raw===value&&(event.nativeEvent as InputEvent).inputType==='deleteContentForward'&&next[caret]==='.')caret++;
      onValueChange(raw);
      requestAnimationFrame(()=>{if(document.activeElement===input&&input.value===next)input.setSelectionRange(caret,caret);});
    }}/>
}
