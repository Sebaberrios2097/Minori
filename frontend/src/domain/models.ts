/** UI contracts independent of Okaname. Amounts use integer minor units. */
export type Currency = 'CLP' | 'USD' | 'CLF';
export type Money = { minor: number; currency: Currency };
export type ProductType = 'depositary' | 'credit-card' | 'credit-line' | 'cash' | 'investment' | 'time-deposit' | 'other';
export type AccountKind = 'checking' | 'sight' | 'savings' | 'wallet' | 'other';
export type ProductSource = 'manual' | 'okaname';
/** Available is max(0, limit - used); excess is separately derived from used - limit. */
export type CreditBalance = { currency: Currency; limitMinor: number; usedMinor: number; availableMinor: number };
export type CardPattern = 'solid' | 'rings' | 'diagonal' | 'wave' | 'grid' | 'dots' | 'facets' | 'aurora' | 'dragon' | 'japan';
export type ProductAppearance = { artUrl?: string; logoUrl?: string; backgroundColor?: string; accentColor?: string; textColor?: string; textColorMode?: 'custom'; pattern?: CardPattern };
export type CreditStatementAmount = { currency: Currency; billedMinor: number; minimumPaymentMinor?: number };
/** A manually recorded statement, uniquely identified by its closing date on one card. */
export type CreditStatement = { billingDate: string; dueDate?: string; amounts: CreditStatementAmount[] };
export interface FinancialProduct {
  id: string;
  name: string;
  alias?: string;
  institutionCode?: string;
  institutionName?: string;
  country: 'CL';
  type: ProductType;
  accountKind?: AccountKind;
  last4?: string;
  cardBlocked?: boolean;
  cardDelinquency?: 'automatic' | 'overdue' | 'current';
  cardBrand?: 'VISA' | 'MASTERCARD' | 'AMEX' | 'UNKNOWN';
  availableBalance?: Money;
  creditBalances: CreditBalance[];
  /** A credit line may belong to one active deposit account of the same owner. */
  linkedDepositAccountId?: string;
  /** Nominal monthly days, independent from actual statement dates. */
  billingMode?: CardDateMode;
  paymentMode?: CardDateMode;
  billingDay?: number;
  paymentDay?: number;
  nextBillingDate?: string;
  lastBillingDate?: string;
  paymentDueDate?: string;
  /** Optional reported payment date for the next billing cycle, not the last statement. */
  nextPaymentDueDate?: string;
  statementAmounts?: CreditStatementAmount[];
  /** Earlier dated statements; the latest capture remains in the existing billing fields. */
  statementHistory?: CreditStatement[];
  source: ProductSource;
  observedAt?: string;
  balanceQuality?: 'reported' | 'calculated' | 'unknown';
  appearance?: ProductAppearance;
  externalId?: string;
  connectionId?: string;
  active: boolean;
  /** Protected base cash product, provisioned for every account. */
  systemManaged?: boolean;
  balanceReferenceDate?: string;
  okanameKey?: string;
  artworkUrl?: string;
  calculatedBalance?: boolean;
}
export interface PaymentInstrument { id: string; productId: string; type: 'debit-card'; name: string; last4?: string; brand?: string; }
export type CategoryUsageKind = 'expense' | 'income' | 'transfer';
/** All seven non-empty combinations; "both" retains its original income + expense meaning. */
export type CategoryUsage = CategoryUsageKind | 'both' | 'expense-transfer' | 'income-transfer' | 'all';
export interface Category { id: string; name: string; color: string; icon?: string; uses: CategoryUsage; parentId?: string; }
export type TransactionKind = 'expense' | 'income' | 'transfer' | 'card-payment';
export type InstallmentPlan = { totalCount:number; paidCount:number; financedMinor:number; firstPaymentDate:string };
export type CommitmentLink = { commitmentId:string; minor:number; refund:boolean };
export interface Transaction {
  id: string; productId: string; name: string; description: string; note?: string;
  amount: Money; date: string; processingDate?: string; kind: TransactionKind;
  categoryId?: string; source: ProductSource | 'kane'; externalId?: string; counterpartId?: string;
  okanameKey?: string;
  billingStatus?: 'billed' | 'unbilled' | 'default'; originalAmount?: Money;
  installments?: { currentCount: number; totalCount: number; remainingCount: number; originalAmount?: Money; currentAmount?: Money; totalFinalAmount?: Money };
  observedAt?: string;
  includedOnReferenceDate?: boolean;
  installmentPlan?: InstallmentPlan;
  commitmentLink?: CommitmentLink;
  rulesLocked?: boolean;
}
export type MovementRuleCondition =
  | { field: 'description' | 'name'; operator: 'contains' | 'equals'; value: string }
  | { field: 'amount'; operator: 'equals' | 'greater-than' | 'less-than' | 'between'; amount: Money; upperMinor?: number }
  | { field: 'product' | 'source'; operator: 'equals'; value: string };
export type MovementRuleAction = { categoryId?: string; kind?: CategoryUsageKind; counterpartProductId?: string };
export type MovementRule = { id: string; name: string; enabled: boolean; conditions: MovementRuleCondition[]; action: MovementRuleAction };
export interface DueItem { id: string; date: string | null; amountMinor: number; paidMinor: number; }
export type RepeatUnit = 'day' | 'week' | 'month' | 'year';
export type CardDateMode = 'fixed' | 'business' | 'variable';
export interface CommitmentSchedule {
  firstDate: string;
  frequency: { every: number; unit: RepeatUnit };
  end: { kind: 'count'; count: number } | { kind: 'date'; date: string } | { kind: 'indefinite'; date?:string };
}
export interface Commitment {
  id: string; name: string; description?: string; direction: 'payable' | 'receivable';
  categoryId?: string; cardProductId?: string; currency: Currency; type: 'installments' | 'recurring' | 'balance'; schedule?: CommitmentSchedule; dueItems: DueItem[];
}
export interface FinancialData { defaultMovementProductId?: string; products: FinancialProduct[]; instruments: PaymentInstrument[]; transactions: Transaction[]; categories: Category[]; commitments: Commitment[]; movementRules?: MovementRule[]; }
export interface UserProfile { id: string; name: string; email: string; initials: string; }
export interface Session { userId: string; expiresAt: number; }
