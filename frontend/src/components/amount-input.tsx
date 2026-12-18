import type { InputHTMLAttributes } from 'react';
import type { Currency } from '../domain/models';
import { clpInputDigits, formatClpInput } from '../domain/money-input';

type Props=Omit<InputHTMLAttributes<HTMLInputElement>,'type'|'inputMode'|'value'|'onChange'> & {currency:Currency;value:string;onValueChange:(value:string)=>void};

/** Store unformatted digits, display grouped pesos and preserve the caret while editing. */
export function AmountInput({currency,value,onValueChange,onPaste,maxLength=24,...props}:Props){
  const isClp=currency==='CLP';
  return <input {...props} type="text" inputMode={isClp?'numeric':'decimal'} maxLength={maxLength} value={isClp?formatClpInput(value):value}
    onPaste={event=>{
      onPaste?.(event);
      if(isClp&&clpInputDigits(event.clipboardData.getData('text'))===null)event.preventDefault();
    }}
    onChange={event=>{
      const input=event.currentTarget;
      if(!isClp){onValueChange(input.value);return;}
      const text=input.value;
      if(!/^[\d.]*$/.test(text))return;
      const raw=text.replace(/\./g,'');
      const leftDigits=text.slice(0,input.selectionStart??text.length).replace(/\./g,'').length;
      const next=formatClpInput(raw);
      let caret=0,seen=0;
      while(caret<next.length&&seen<leftDigits){if(/\d/.test(next[caret]))seen++;caret++;}
      if(raw===value&&(event.nativeEvent as InputEvent).inputType==='deleteContentForward'&&next[caret]==='.')caret++;
      onValueChange(raw);
      requestAnimationFrame(()=>{if(document.activeElement===input&&input.value===next)input.setSelectionRange(caret,caret);});
    }}/>
}
