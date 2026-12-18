import type { Commitment, DemoData, FinancialProduct, Transaction, UserProfile } from '../domain/models';
import { DEMO_MONTH } from '../domain/finance.ts';

export const DEMO_USERS: UserProfile[] = [
  { id: 'demo-alex', name: 'Alex Rivera', email: 'alex@example.com', initials: 'AR' },
  { id: 'demo-sofia', name: 'Sofía Lagos', email: 'sofia@example.com', initials: 'SL' },
];
export const DEMO_PASSWORD = 'minori-demo';
const product = (p: Partial<FinancialProduct> & Pick<FinancialProduct, 'id' | 'name' | 'type'>): FinancialProduct => ({ country: 'CL', source: 'manual', creditBalances: [], active: true, ...p });
const tx = (id: string, productId: string, name: string, day: number, minor: number, categoryId: string, kind: Transaction['kind'] = minor > 0 ? 'income' : 'expense'): Transaction => ({ id, productId, name, description: name, date: `${DEMO_MONTH}-${String(day).padStart(2, '0')}`, amount: { currency: 'CLP', minor }, categoryId, kind, source: 'manual' });

export function seedDemoData(userId: string): DemoData {
  const categories: DemoData['categories'] = [
    { id: 'home', icon: 'house', name: 'Hogar', color: '#5720B3', uses: 'expense' },
    { id: 'food', icon: 'utensils', name: 'Alimentación', color: '#B92A8B', uses: 'expense' },
    { id: 'transport', icon: 'car', name: 'Transporte', color: '#FC7A26', uses: 'expense' },
    { id: 'fun', icon: 'gamepad', name: 'Entretención', color: '#9270D6', uses: 'expense' },
    { id: 'other', icon: 'tag', name: 'Otros', color: '#837491', uses: 'both' },
    { id: 'salary', icon: 'wallet', name: 'Sueldo', color: '#168A5B', uses: 'income' },
    { id: 'family', icon: 'users', name: 'Familia', color: '#B92A8B', uses: 'both' },
    { id: 'transfer', icon: 'transfer', name: 'Transferencia propia', color: '#837491', uses: 'transfer' },
    { id: 'home-rent', icon: 'building', name: 'Arriendo', color: '#5720B3', uses: 'expense', parentId: 'home' },
    { id: 'home-services', icon: 'zap', name: 'Servicios básicos', color: '#5720B3', uses: 'expense', parentId: 'home' },
    { id: 'food-market', icon: 'basket', name: 'Supermercado', color: '#B92A8B', uses: 'expense', parentId: 'food' },
    { id: 'food-restaurants', icon: 'coffee', name: 'Restaurantes y cafeterías', color: '#B92A8B', uses: 'expense', parentId: 'food' },
    { id: 'transport-public', icon: 'bus', name: 'Transporte público', color: '#FC7A26', uses: 'expense', parentId: 'transport' },
    { id: 'transport-parking', icon: 'car', name: 'Estacionamiento', color: '#FC7A26', uses: 'expense', parentId: 'transport' },
    { id: 'fun-subscriptions', icon: 'smartphone', name: 'Suscripciones', color: '#9270D6', uses: 'expense', parentId: 'fun' },
    { id: 'salary-income', name: 'Remuneraciones', color: '#168A5B', icon: 'briefcase', uses: 'income', parentId: 'salary' },
    { id: 'other-general', name: 'General', color: '#837491', icon: 'tag', uses: 'both', parentId: 'other' },
    { id: 'family-support', name: 'Apoyo familiar', color: '#B92A8B', icon: 'heart', uses: 'both', parentId: 'family' },
    { id: 'transfer-internal', name: 'Entre mis cuentas', color: '#837491', icon: 'transfer', uses: 'transfer', parentId: 'transfer' },
  ];
  if (userId === 'demo-sofia') return {
    categories, instruments: [],
    products: [product({ id: 'sofia-bank', name: 'Cuenta vista', institutionName: 'BancoEstado', institutionCode: 'CL_BANCO_ESTADO_PERSONAS', type: 'depositary', accountKind: 'sight', last4: '2713', availableBalance: { currency: 'CLP', minor: 375000 } }), product({ id: 'sofia-cash', name: 'Efectivo', type: 'cash', systemManaged: true, availableBalance: { currency: 'CLP', minor: 45000 } })],
    transactions: [tx('s1', 'sofia-bank', 'Honorarios', 2, 530000, 'salary-income'), tx('s2', 'sofia-bank', 'Mercado', 12, -35990, 'food-market'), tx('s3', 'sofia-cash', 'Café', 16, -3900, 'food-restaurants')],
    commitments: [{ id: 's-commit', name: 'Internet', direction: 'payable', categoryId: 'home-services', currency: 'CLP', type: 'recurring', dueItems: [{ id: 's-due', date: '2026-12-25', amountMinor: 22990, paidMinor: 0 }] }],
  };
  // Only the two named demo profiles receive pre-populated financial data.
  if (userId !== 'demo-alex') return { categories, products: [], instruments: [], transactions: [], commitments: [] };
  const products = [
    product({ id: 'bank', name: 'Cuenta corriente', alias: 'Mi cuenta principal', institutionName: 'Banco Falabella', institutionCode: 'CL_BANCO_FALABELLA_PERSONAS', type: 'depositary', accountKind: 'checking', last4: '4208', availableBalance: { currency: 'CLP', minor: 648350 } }),
    product({ id: 'wallet', name: 'Billetera digital', institutionName: 'Mercado Pago', institutionCode: 'CL_MERCADO_PAGO', type: 'depositary', accountKind: 'wallet', availableBalance: { currency: 'CLP', minor: 102650 } }),
    product({ id: 'cash', name: 'Efectivo', type: 'cash', systemManaged: true, availableBalance: { currency: 'CLP', minor: 34000 } }),
    product({ id: 'credit', name: 'Visa Platinum', institutionName: 'Banco Ripley', institutionCode: 'CL_BANCO_RIPLEY_PERSONAS', type: 'credit-card', last4: '4821', cardBrand: 'VISA', creditBalances: [{ currency: 'CLP', limitMinor: 1200000, usedMinor: 425000, availableMinor: 775000 }, { currency: 'USD', limitMinor: 100000, usedMinor: 12500, availableMinor: 87500 }], nextBillingDate: '2026-12-26' }),
    product({ id: 'credit2', name: 'Mastercard', institutionName: 'Bci', institutionCode: 'CL_BCI_PERSONAS', type: 'credit-card', last4: '7096', cardBrand: 'MASTERCARD', creditBalances: [{ currency: 'CLP', limitMinor: 900000, usedMinor: 287000, availableMinor: 613000 }], nextBillingDate: '2026-12-29' }),
    product({ id: 'credit-line', name: 'Línea de crédito', institutionName: 'Banco Falabella', institutionCode: 'CL_BANCO_FALABELLA_PERSONAS', type: 'credit-line', creditBalances: [{ currency: 'CLP', limitMinor: 250000, usedMinor: 0, availableMinor: 250000 }] }),
  ];
  const transactions: Transaction[] = [
    tx('t-1', 'bank', 'Sueldo diciembre', 1, 1150000, 'salary-income'),
    tx('t-2', 'bank', 'Arriendo', 2, -270000, 'home-rent'),
    tx('t-3', 'bank', 'Supermercado', 5, -62850, 'food-market'),
    tx('t-4', 'credit', 'Internet hogar', 8, -19990, 'home-services'),
    tx('t-5', 'bank', 'Transporte', 9, -24500, 'transport-public'),
    tx('t-6', 'bank', 'Honorarios', 10, 80000, 'other-general'),
    tx('t-7', 'wallet', 'Almuerzo', 11, -12900, 'food-restaurants'),
    tx('t-8', 'credit2', 'Suscripción', 12, -8990, 'fun-subscriptions'),
    tx('t-9', 'bank', 'Supermercado', 14, -54900, 'food-market'),
    tx('t-10', 'wallet', 'Cafetería', 15, -4900, 'food-restaurants'),
    tx('t-11', 'bank', 'Estacionamiento', 16, -4500, 'transport-parking'),
    tx('t-12', 'credit', 'Restaurante', 17, -28500, 'food-restaurants'),
    tx('t-13', 'bank', 'Reembolso', 17, 35000, 'other-general'),
    { ...tx('tr-a', 'bank', 'Transferencia a billetera', 13, -50000, 'transfer-internal', 'transfer'), counterpartId: 'tr-b' },
    { ...tx('tr-b', 'wallet', 'Transferencia desde cuenta', 13, 50000, 'transfer-internal', 'transfer'), counterpartId: 'tr-a' },
    { ...tx('prev-1', 'bank', 'Sueldo noviembre', 1, 1150000, 'salary-income'), date: '2026-11-01' },
    { ...tx('prev-2', 'bank', 'Arriendo', 2, -270000, 'home-rent'), date: '2026-11-02' },
    { ...tx('prev-3', 'bank', 'Supermercado', 14, -74000, 'food-market'), date: '2026-11-14' },
  ];
  const commitments: Commitment[] = [
    { id: 'c1', name: 'Préstamo familiar', description: 'Últimas cuotas', direction: 'payable', currency: 'CLP', categoryId: 'family-support', type: 'installments', dueItems: [{ id: 'c1-1', date: '2026-12-20', amountMinor: 40000, paidMinor: 15000 }, { id: 'c1-2', date: '2027-01-20', amountMinor: 40000, paidMinor: 0 }, { id: 'c1-3', date: '2027-02-20', amountMinor: 40000, paidMinor: 0 }] },
    { id: 'c2', name: 'Curso de especialización', direction: 'payable', currency: 'CLP', categoryId: 'other-general', type: 'installments', dueItems: [{ id: 'c2-1', date: '2026-12-23', amountMinor: 65000, paidMinor: 0 }, { id: 'c2-2', date: '2027-01-23', amountMinor: 65000, paidMinor: 0 }] },
    { id: 'c3', name: 'Plan de telefonía', direction: 'payable', currency: 'CLP', categoryId: 'home-services', type: 'recurring', dueItems: Array.from({ length: 4 }, (_, i) => ({ id: `c3-${i}`, date: `${i === 0 ? '2026-12' : `2027-0${i}`}-28`, amountMinor: 35000, paidMinor: 0 })) },
    { id: 'c4', name: 'Préstamo a familiar', direction: 'receivable', currency: 'CLP', categoryId: 'family-support', type: 'balance', dueItems: [{ id: 'c4-1', date: '2026-12-24', amountMinor: 100000, paidMinor: 40000 }] },
  ];
  return { products, instruments: [{ id: 'debit-one', productId: 'bank', type: 'debit-card', name: 'Débito Visa', last4: '4208', brand: 'VISA' }], categories, transactions, commitments };
}
