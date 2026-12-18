import type { Category, CategoryUsage, FinancialData } from './models';

type Entry = { key: string; name: string; icon: string };
type Group = Entry & { color: string; uses: CategoryUsage; children: readonly Entry[] };
const entry = (key: string, name: string, icon: string): Entry => ({key,name,icon});
/** Editable starter taxonomy, not sample movements or a statistical ranking. */
export const baseCategoryGroups: readonly Group[] = [
  { ...entry('housing','Hogar','house'), color:'#5720B3', uses:'expense', children:[
    entry('rent','Arriendo o dividendo','building'),entry('bills','Servicios básicos','zap'),entry('internet','Internet y telefonía','wifi'),entry('maintenance','Mantención del hogar','wrench')] },
  { ...entry('food','Alimentación','utensils'), color:'#B92A8B', uses:'expense', children:[
    entry('groceries','Supermercado','basket'),entry('restaurants','Restaurantes','utensils'),entry('cafes','Cafeterías','coffee'),entry('delivery','Comida a domicilio','truck')] },
  { ...entry('transport','Transporte','car'), color:'#FC7A26', uses:'expense', children:[
    entry('public','Transporte público','bus'),entry('fuel','Combustible','fuel'),entry('parking','Estacionamiento y peajes','car'),entry('maintenance','Mantención del vehículo','wrench'),entry('taxi','Taxi y aplicaciones','car')] },
  { ...entry('health','Salud','health'), color:'#168A5B', uses:'expense', children:[
    entry('medical','Consultas y exámenes','doctor'),entry('medicine','Medicamentos','pill'),entry('insurance','Seguros y salud','health')] },
  { ...entry('shopping','Compras personales','bag'), color:'#9270D6', uses:'expense', children:[
    entry('clothes','Ropa y calzado','shirt'),entry('care','Cuidado personal','scissors'),entry('tech','Tecnología','monitor'),entry('other','Otras compras','bag')] },
  { ...entry('leisure','Ocio y entretenimiento','gamepad'), color:'#B92A8B', uses:'expense', children:[
    entry('subscriptions','Suscripciones','calendar'),entry('events','Cine y eventos','film'),entry('sports','Deporte','fitness'),entry('games','Videojuegos','gamepad'),entry('travel','Viajes y vacaciones','plane')] },
  { ...entry('education','Educación','education'), color:'#247FAD', uses:'expense', children:[
    entry('tuition','Matrícula y mensualidades','education'),entry('courses','Cursos','book'),entry('supplies','Libros y materiales','book')] },
  { ...entry('family','Familia y mascotas','users'), color:'#B77512', uses:'expense', children:[
    entry('family','Apoyo familiar','users'),entry('children','Hijos','baby'),entry('pets','Mascotas','pet'),entry('gifts','Regalos y donaciones','gift')] },
  { ...entry('finance','Gastos financieros','bank'), color:'#837491', uses:'expense', children:[
    entry('fees','Comisiones bancarias','receipt'),entry('interest','Intereses','banknote'),entry('tax','Impuestos y trámites','receipt')] },
  { ...entry('income','Ingresos','wallet'), color:'#168A5B', uses:'income', children:[
    entry('salary','Sueldo','briefcase'),entry('freelance','Honorarios','banknote'),entry('sales','Ventas','bag'),entry('bonus','Bonos y otros ingresos','wallet'),entry('refund','Reembolsos','receipt')] },
  { ...entry('transfer','Transferencias','transfer'), color:'#247FAD', uses:'transfer', children:[
    entry('accounts','Entre mis cuentas','transfer'),entry('card','Pago de tarjeta','card'),entry('saving','Traspaso a ahorros','savings')] },
  { ...entry('other','Otros','tag'), color:'#837491', uses:'both', children:[
    entry('general','General','tag')] },
];
const normalizedName = (name: string) => name.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-CL');

/** Merge missing entries within the owner only, never changing existing records or their permissions. */
export function addBaseCategories(data: FinancialData, ownerId: string): FinancialData {
  const categories = [...data.categories];
  const prefix = 'base-category-' + ownerId + '-';
  const add = (item: Entry, id: string, uses: CategoryUsage, color: string, parentId?: string): Category | undefined => {
    const byId = categories.find(c=>c.id===id);
    if (byId && byId.parentId !== parentId) return undefined;
    const existing = byId ?? categories.find(c=>c.parentId===parentId && normalizedName(c.name)===normalizedName(item.name));
    if (existing) return existing;
    const next: Category = {id,name:item.name,icon:item.icon,color,uses,...(parentId?{parentId}:{})};
    categories.push(next);
    return next;
  };
  for (const group of baseCategoryGroups) {
    const root = add(group,prefix+group.key,group.uses,group.color);
    if (!root || root.uses !== group.uses) continue;
    for (const item of group.children) add(item,prefix+group.key+'-'+item.key,root.uses,root.color,root.id);
  }
  return categories.length===data.categories.length ? data : {...data,categories};
}
