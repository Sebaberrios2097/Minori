import { useState } from 'react';
import { Tag, House, Building2, Utensils, ShoppingBasket, Coffee, Car, Bus, Fuel, Train, Bike, Plane, Gamepad2, Film, Music, Smartphone, Wifi, Zap, Droplets, Flame, Wrench, ShoppingBag, Shirt, Heart, HeartPulse, Pill, Stethoscope, Users, Baby, PawPrint, Gift, BookOpen, GraduationCap, Dumbbell, Wallet, Banknote, CreditCard, Landmark, PiggyBank, Receipt, Briefcase, ArrowLeftRight, CalendarDays, Truck, Monitor, Laptop, Headphones, Scissors, MapPin, Check, Search, type LucideIcon } from 'lucide-react';
import { isCategoryColor } from '../domain/categories';

const catalog: { key: string; label: string; icon: LucideIcon }[] = [
  ['tag','General',Tag], ['house','Hogar',House], ['building','Edificio / arriendo',Building2],
  ['utensils','Restaurante',Utensils], ['basket','Supermercado',ShoppingBasket], ['coffee','Café',Coffee],
  ['car','Automóvil / estacionamiento',Car], ['bus','Bus',Bus], ['fuel','Combustible',Fuel], ['train','Tren',Train], ['bike','Bicicleta',Bike], ['plane','Viajes',Plane],
  ['gamepad','Videojuegos',Gamepad2], ['film','Cine',Film], ['music','Música',Music], ['smartphone','Telefonía',Smartphone], ['wifi','Internet',Wifi],
  ['zap','Electricidad',Zap], ['water','Agua',Droplets], ['flame','Gas',Flame], ['wrench','Reparaciones',Wrench],
  ['bag','Compras',ShoppingBag], ['shirt','Ropa',Shirt], ['heart','Bienestar / apoyo',Heart], ['health','Salud',HeartPulse], ['pill','Medicamentos',Pill], ['doctor','Consulta médica',Stethoscope],
  ['users','Familia',Users], ['baby','Niños',Baby], ['pet','Mascotas',PawPrint], ['gift','Regalos',Gift], ['book','Libros',BookOpen], ['education','Educación',GraduationCap], ['fitness','Deporte',Dumbbell],
  ['wallet','Billetera',Wallet], ['banknote','Dinero',Banknote], ['card','Tarjetas',CreditCard], ['bank','Banco',Landmark], ['savings','Ahorro',PiggyBank], ['receipt','Boletas / cuentas',Receipt], ['briefcase','Trabajo',Briefcase], ['transfer','Transferencias',ArrowLeftRight], ['calendar','Suscripciones',CalendarDays],
  ['truck','Envíos',Truck], ['monitor','Tecnología',Monitor], ['laptop','Computador',Laptop], ['headphones','Audio',Headphones], ['scissors','Cuidado personal',Scissors], ['pin','Paseos',MapPin],
].map(([key,label,icon]) => ({ key: key as string, label: label as string, icon: icon as LucideIcon }));

const legacyIcons: Record<string,string> = { home:'house', food:'utensils', transport:'car', fun:'gamepad', other:'tag', salary:'wallet', family:'users', transfer:'transfer', 'home-rent':'building', 'home-services':'zap', 'food-market':'basket', 'food-restaurants':'coffee', 'transport-public':'bus', 'transport-parking':'car', 'fun-subscriptions':'smartphone' };
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export const categoryColor = (value: string) => isCategoryColor(value) ? value : '#5720B3';
export function categoryIconKey(icon?: string, id?: string) { return catalog.find(item => item.key === (icon ?? legacyIcons[id ?? '']))?.key ?? 'tag'; }
export function categoryForeground(hex: string) {
  const values = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return .2126*values[0]+.7152*values[1]+.0722*values[2] > .179 ? '#000000' : '#FFFFFF';
}
export function CategoryIcon({ icon, id, color, size = 32 }: { icon?: string; id?: string; color: string; size?: number }) {
  const selected = catalog.find(item => item.key === categoryIconKey(icon,id))!;
  const Icon = selected.icon;
  const background = categoryColor(color);
  return <span aria-hidden="true" className="category-icon" style={{width:size,height:size,backgroundColor:background,color:categoryForeground(background)}}><Icon size={Math.round(size*.52)} strokeWidth={2}/></span>;
}

export function CategoryIconPicker({ value, color, onChange }: { value: string; color: string; onChange: (key: string) => void }) {
  const [query,setQuery] = useState('');
  const results = catalog.filter(item => normalize(item.label).includes(normalize(query)) || item.key.includes(normalize(query)));
  const active = catalog.find(item => item.key === value) ?? catalog[0];
  return <fieldset className="category-icon-picker"><legend>Ícono</legend>
    <div className="category-icon-preview"><CategoryIcon icon={active.key} color={color} size={44}/><strong>{active.label}</strong></div>
    <label className="category-icon-search"><Search size={17}/><input aria-label="Buscar íconos" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar íconos…"/></label>
    <div className="category-icon-grid">{results.map(item=><button type="button" key={item.key} title={item.label} aria-label={item.label} aria-pressed={active.key===item.key} onClick={()=>onChange(item.key)}>
      <item.icon size={22} strokeWidth={1.8}/>{active.key===item.key && <Check className="category-icon-check" size={12}/>}
    </button>)}</div>
    {!results.length && <p className="muted-text">No se encontraron íconos.</p>}
  </fieldset>;
}
