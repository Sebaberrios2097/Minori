import type { Category, Commitment, CommitmentLink, InstallmentPlan, CreditStatement, Currency, FinancialData, FinancialProduct, Money, Session, Transaction, UserProfile } from '../domain/models';
import type { MovementEdit } from '../domain/movements';
/* Uso privado: contrato legal anterior conservado para reactivación.
export const LEGAL_VERSION = "1.0";
export type LegalAcceptance = { terms: boolean; privacy: boolean; legalVersion: string };
export type Registration = LegalAcceptance & { email: string; alias: string; password: string; confirmation: string; adult: boolean };
type Evidence = { accepted: boolean; version: string; recordedAt: string };
export type AccountInfo = { profile: UserProfile; createdAt: string; evidence: { adult: Evidence; terms: Evidence; privacy: Evidence } };
*/
export type Registration = { email: string; alias: string; password: string; confirmation: string };
export type AccountInfo = { profile: UserProfile; createdAt: string };

export type AccountSession = { session: Session; user: UserProfile };
export type FinancialSnapshot = { revision: number; data: FinancialData };
export type FinanceCommand =
  | { kind: 'save-product'; product: FinancialProduct; reconcile?:boolean; linkedLine?:FinancialProduct }
  | { kind: 'default-product'; productId: string }
  | { kind: 'save-category'; category: Category }
  | { kind: 'delete-category'; categoryId: string }
  | { kind: 'base-categories' }
  | { kind: 'create-movement'; transactions: Transaction[] }
  | KaneImportCommand
  | { kind: 'edit-movement'; movementId: string; edit: MovementEdit }
  | { kind: 'create-commitment' | 'update-commitment'; commitment: Commitment }
  | { kind: 'delete-commitment'; commitmentId:string }
  | { kind: 'end-commitment'; commitmentId:string }
  | { kind: 'link-movement'; movementId:string; link?:CommitmentLink }
  | { kind: 'update-installments'; movementId:string; installmentPlan:InstallmentPlan }
  | { kind: 'reference-inclusion'; movementId:string; includedOnReferenceDate:boolean }
  | { kind: 'record-statement'; productId: string; statement: CreditStatement; editingDate?: string }
  | { kind: 'reset' };
export type KaneDeposit = { account: FinancialProduct; linkedLine?: FinancialProduct };
export type KaneImportCommand = { kind: 'import-kane-expenses'; transactions: Transaction[]; kaneCards?: FinancialProduct[]; kaneDeposits?: KaneDeposit[] };

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

async function request<T>(path: string, method = 'GET', body?: unknown, owner?: string): Promise<T> {
  const response = await fetch('/api/v1' + path, {
    method, credentials: 'same-origin', cache: 'no-store',
    headers: { 'X-Minori-Request': '1', ...(owner ? { 'X-Minori-Owner': owner } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }).catch(() => { throw new Error('No se pudo conectar con la API de Minori.'); });
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    throw new ApiError(response.status, response.status === 429 ? 'Demasiados intentos. Intenta nuevamente en un minuto.' :
      response.status === 401 ? 'Tu sesión no está disponible.' : problem?.detail ?? 'No se pudo completar la solicitud.');
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
async function optionalSession(path: string, method = 'GET', body?: unknown) {
  try { return await request<AccountSession>(path, method, body); }
  catch (error) { if (error instanceof ApiError && error.status === 401) return null; throw error; }
}
export const accountApi = {
  session: () => optionalSession('/auth/session'),
  // login: (email: string, password: string, acceptance?: LegalAcceptance) => optionalSession('/auth/login', 'POST', { email, password, ...acceptance }),
  login: (email: string, password: string) => optionalSession('/auth/login', 'POST', { email, password }),
  register: (input: Registration) => request<AccountSession>('/auth/register', 'POST', input),
  logout: (owner?: string) => request<void>('/auth/logout', 'POST', undefined, owner),
  info: (owner: string) => request<AccountInfo>('/account', 'GET', undefined, owner),
  changeAlias: (owner: string, alias: string) => request<UserProfile>('/account/alias', 'PATCH', { alias }, owner),
  remove: (owner: string, password: string) => request<void>('/account', 'DELETE', { password }, owner),
};
export const financeApi = {
  load: (owner: string) => request<FinancialSnapshot>('/finance', 'GET', undefined, owner),
  execute: (owner: string, revision: number, command: FinanceCommand) =>
    request<FinancialSnapshot>('/finance/commands', 'POST', { ...command, revision }, owner),
  previewKaneImport: (owner: string, revision: number, command: KaneImportCommand) =>
    request<FinancialSnapshot>('/finance/commands', 'POST', { ...command, revision, preview: true }, owner),
};

export type OkanameProduct = {
  id: string; type: 'credit-card' | 'depositary' | 'credit-line'; name: string; institution: string; last4?: string;
  observedAt: string; connectionStatus: string; artworkUrl?: string; logoUrl?: string;
  balances: { currency: Currency; availableMinor?: number; limitMinor?: number; spendableMinor?: number; calculated: boolean }[];
};
export type OkanameSnapshot = {
  updatedAt: string; from: string; to: string; products: OkanameProduct[]; omittedMovements: number; artworkUnavailable: boolean;
  movements: { id: string; productId: string; date: string; description: string; amount: Money; billingStatus?: string }[];
};
export type OkanameState = { available: false } | { available: true; environment: 'test' | 'live'; snapshot?: OkanameSnapshot };
export const okanameApi = {
  load: (owner: string) => request<OkanameState>('/okaname', 'GET', undefined, owner),
  refresh: (owner: string) => request<OkanameState>('/okaname/refresh', 'POST', undefined, owner),
};
