/** CLP fields contain integer pesos. Periods are only valid as Chilean thousands separators. */
export function clpInputDigits(value:string):string|null {
  const text=value.trim();
  if(/^\d*$/.test(text))return text;
  return /^\d{1,3}(?:\.\d{3})+$/.test(text)?text.replace(/\./g,''):null;
}

/** Format the raw digit string without converting large values to floating point. */
export function formatClpInput(value:string):string {
  const digits=clpInputDigits(value);
  return digits===null?value:digits.replace(/\B(?=(\d{3})+(?!\d))/g,'.');
}
