import type { Commitment, CommitmentSchedule, RepeatUnit } from './models';

export const MAX_COMMITMENT_OCCURRENCES = 1000;
export const MAX_REPEAT_INTERVAL = 1000;

const units: Record<RepeatUnit, [string, string]> = { day: ['día', 'días'], week: ['semana', 'semanas'], month: ['mes', 'meses'], year: ['año', 'años'] };
export const frequencyPresets = [
  { key: 'daily', label: 'Diaria', every: 1, unit: 'day' },
  { key: 'weekly', label: 'Semanal', every: 1, unit: 'week' },
  { key: 'biweekly', label: 'Cada 2 semanas', every: 2, unit: 'week' },
  { key: 'monthly', label: 'Mensual', every: 1, unit: 'month' },
  { key: 'quarterly', label: 'Trimestral', every: 3, unit: 'month' },
  { key: 'semiannual', label: 'Semestral', every: 6, unit: 'month' },
  { key: 'annual', label: 'Anual', every: 1, unit: 'year' },
] as const;

export function frequencyLabel({ every, unit }: CommitmentSchedule['frequency']) {
  const preset = frequencyPresets.find(p => p.every === every && p.unit === unit);
  return preset?.label ?? ('Cada ' + every + ' ' + units[unit][every === 1 ? 0 : 1]);
}

export function isCommitmentDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function occurrenceDate(firstDate: string, frequency: CommitmentSchedule['frequency'], index: number): string | null {
  const date = new Date(firstDate + 'T00:00:00Z');
  const step = frequency.every * index;
  if (frequency.unit === 'day' || frequency.unit === 'week') {
    date.setUTCDate(date.getUTCDate() + step * (frequency.unit === 'week' ? 7 : 1));
  } else {
    // Always anchor to the first day-of-month, recovering it after short months.
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + step * (frequency.unit === 'year' ? 12 : 1));
    const end = new Date(date);
    end.setUTCMonth(end.getUTCMonth() + 1);
    end.setUTCDate(0);
    date.setUTCDate(Math.min(day, end.getUTCDate()));
  }
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) return null;
  return date.toISOString().slice(0, 10);
}

/** The first occurrence is included; an end date is inclusive, not an extra payment. */
export function commitmentDates(schedule: CommitmentSchedule): string[] {
  if (!isCommitmentDate(schedule.firstDate)) throw new Error('Indica una fecha de primer vencimiento válida.');
  const { every, unit } = schedule.frequency;
  if (!Object.hasOwn(units, unit) || !Number.isSafeInteger(every) || every < 1 || every > MAX_REPEAT_INTERVAL) {
    throw new Error('El intervalo de repetición debe ser un entero entre 1 y ' + MAX_REPEAT_INTERVAL + '.');
  }
  const { end } = schedule;
  if (end.kind === 'count' && (!Number.isSafeInteger(end.count) || end.count < 1 || end.count > MAX_COMMITMENT_OCCURRENCES)) {
    throw new Error('La cantidad de pagos debe estar entre 1 y ' + MAX_COMMITMENT_OCCURRENCES + '.');
  }
  if (end.kind === 'date' && (!isCommitmentDate(end.date) || end.date < schedule.firstDate)) throw new Error('La fecha de término debe ser igual o posterior al primer vencimiento.');
  if (end.kind === 'indefinite') return [schedule.firstDate];
  if (end.kind !== 'date' && end.kind !== 'count') throw new Error('Selecciona cómo termina la repetición.');

  const result: string[] = [];
  for (let index = 0; ; index++) {
    if (end.kind === 'count' && index >= end.count) break;
    const date = occurrenceDate(schedule.firstDate, schedule.frequency, index);
    if (end.kind === 'date' && (date === null || date > end.date)) break;
    if (date === null) throw new Error('El último vencimiento queda fuera del rango de fechas.');
    if (result.length >= MAX_COMMITMENT_OCCURRENCES) throw new Error('El plan supera el máximo de ' + MAX_COMMITMENT_OCCURRENCES + ' vencimientos.');
    result.push(date);
  }
  return result;
}

export function commitmentSchedulePreview(schedule: CommitmentSchedule, amountMinor: number) {
  const dates = commitmentDates(schedule);
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 1 || !Number.isSafeInteger(amountMinor * dates.length)) throw new Error('Indica un monto por pago válido; el importe total debe estar dentro del rango admitido.');
  return { dates, totalMinor: amountMinor * dates.length };
}

/** Persist generated dates as individual obligations, never recreate them on reload. */
export function validateCommitmentSchedule(commitment: Commitment) {
  if (!commitment.schedule) return;
  if (commitment.type === 'balance') throw new Error('Un saldo único no puede tener un plan de repetición.');
  if(commitment.schedule.end.kind==='indefinite'){if(commitment.type!=='recurring'||commitment.dueItems.length<1||commitment.dueItems.some((i,index)=>i.date!==occurrenceDate(commitment.schedule!.firstDate,commitment.schedule!.frequency,index)))throw new Error('Recurrencia indefinida inválida.');return;}
  const dates = commitmentDates(commitment.schedule);
  if (commitment.dueItems.length !== dates.length || commitment.dueItems.some((i, index) => i.date !== dates[index])) throw new Error('Los vencimientos no coinciden con el plan de repetición.');
  if (commitment.dueItems.some(item => !Number.isSafeInteger(item.amountMinor) || item.amountMinor < 1 || !Number.isSafeInteger(item.paidMinor) || item.paidMinor < 0) || !Number.isSafeInteger(commitment.dueItems.reduce((sum,item)=>sum+item.amountMinor,0))) throw new Error('El plan contiene importes fuera del rango admitido.');
}

/** Derived occurrences are read-only until the server materializes them for abonos. */
export function commitmentItemsThrough(commitment:Commitment,through:string) {
  const {schedule,dueItems}=commitment;
  if(schedule?.end.kind!=='indefinite'||!dueItems.length||!isCommitmentDate(through))return dueItems;
  if(schedule.end.date&&schedule.end.date<schedule.firstDate)return [];
  if(schedule.end.date&&schedule.end.date<through)through=schedule.end.date;
  const items=[...dueItems];
  for(let index=items.length;index<100000;index++){
    const date=occurrenceDate(schedule.firstDate,schedule.frequency,index);
    if(!date||date>through)break;
    items.push({id:'future-'+commitment.id+'-'+date,date,amountMinor:dueItems[0].amountMinor,paidMinor:0});
  }
  return items;
}

/** Finite plans expose all remaining future obligations; indefinite subscriptions expose only the next one. */
export function futureCommitmentItems(commitment:Commitment,after:string){
  const {schedule,dueItems}=commitment;
  if(!isCommitmentDate(after))return [];
  const future=dueItems.filter(i=>i.date!==null&&i.date>after&&i.paidMinor<i.amountMinor);
  if(schedule?.end.kind!=='indefinite')return future;
  if(!dueItems.length)return [];
  const stop=schedule.end.date;
  if(stop&&stop<schedule.firstDate)return [];
  if(future.length)return future.filter(i=>!stop||i.date!<=stop).slice(0,1);
  for(let index=dueItems.length;index<100000;index++){
    const date=occurrenceDate(schedule.firstDate,schedule.frequency,index);
    if(!date||stop&&date>stop)break;
    if(date>after)return [{id:'future-'+commitment.id+'-'+date,date,amountMinor:dueItems[0].amountMinor,paidMinor:0}];
  }
  return [];
}
/** The display month does not remove pending obligations before or after that month. */
export function commitmentMonthEnd(month:string){
  return new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).toISOString().slice(0,10);
}
export function subscriptionPlanLocked(commitment:Commitment|undefined,linked:boolean,today:string){
  return !!commitment&&commitment.schedule?.end.kind==='indefinite'&&(!!commitment.schedule.end.date||commitment.schedule.firstDate<=today||linked);
}
