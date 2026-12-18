import type { UserProfile, Session } from '../../src/domain/models';
import { initialFinancialData, localRepository } from './repository.ts';

export const ACCOUNT_KEY = 'minori:local:accounts:v1';
export const SESSION_KEY = 'minori:local:session:v1';
export const DRAFT_VERSION = '0.3';
export const AGE_DECLARATION_VERSION = '1';
const ITERATIONS = 600_000;
const SESSION_DURATION = 8 * 60 * 60 * 1000;
const encoder = new TextEncoder();

export interface Registration {
  email: string; alias: string; password: string; confirmation: string;
  adult: boolean; terms: boolean; privacy: boolean; testOnly: boolean;
}
type Evidence = { accepted: true; version: string; recordedAt: string };
type Account = {
  id: string; email: string; alias: string; createdAt: string;
  password: { algorithm: 'PBKDF2-SHA256'; iterations: number; salt: string; hash: string };
  evidence: { adult: Evidence; terms: Evidence; privacy: Evidence; testOnly: Evidence };
  analytics: { active: boolean; version: string; recordedAt: string | null };
};
export type LocalAccountInfo = { profile: UserProfile; createdAt: string; evidence: Account['evidence']; analytics: Account['analytics'] };

const normalizeEmail = (value: string) => value.trim().toLowerCase();
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
function fromHex(value: string) {
  if (!/^[0-9a-f]+$/i.test(value) || value.length % 2) throw new Error('Credenciales locales inválidas.');
  return Uint8Array.from(value.match(/.{2}/g)!, part => parseInt(part, 16));
}
function checkedAlias(value: string) {
  const alias = value.trim();
  if (!alias || alias.length > 40) throw new Error('Elige un alias de entre 1 y 40 caracteres.');
  return alias;
}
function accounts(): Account[] {
  const raw = localStorage.getItem(ACCOUNT_KEY);
  if (raw === null) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('No se pudieron leer las cuentas locales.');
  return parsed as Account[];
}
function writeAccounts(next: Account[]) { localStorage.setItem(ACCOUNT_KEY, JSON.stringify(next)); }
function profile(account: Account): UserProfile {
  const initials = account.alias.split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toLocaleUpperCase('es-CL');
  return { id: account.id, name: account.alias, email: account.email, initials };
}
function information(account: Account): LocalAccountInfo {
  return { profile: profile(account), createdAt: account.createdAt, evidence: account.evidence, analytics: account.analytics };
}
async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  if (!globalThis.crypto?.subtle) throw new Error('Esta prueba requiere HTTPS o localhost y un navegador compatible.');
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const hash = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, 256);
  return hex(new Uint8Array(hash));
}
function sessionFor(userId: string): Session {
  return { userId, expiresAt: Date.now() + SESSION_DURATION };
}
function getAccount(userId: string) {
  const account = accounts().find(a => a.id === userId);
  if (!account) throw new Error('No se encontró la cuenta local.');
  return account;
}

export async function registerLocal(input: Registration): Promise<UserProfile> {
  if (input.adult !== true) throw new Error('Debes declarar que tienes 18 años o más.');
  if (input.terms !== true || input.privacy !== true || input.testOnly !== true) throw new Error('Confirma las condiciones de esta prueba y la información de privacidad.');
  const email = normalizeEmail(input.email);
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Ingresa un correo válido de prueba.');
  const alias = checkedAlias(input.alias);
  if (input.password.length < 12 || input.password.length > 128) throw new Error('La contraseña de prueba debe tener entre 12 y 128 caracteres.');
  if (input.password !== input.confirmation) throw new Error('Las contraseñas no coinciden.');
  if (accounts().some(a => a.email === email)) throw new Error('Ya existe una cuenta local con ese correo.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(input.password, salt, ITERATIONS);
  const existing = accounts();
  if (existing.some(a => a.email === email)) throw new Error('Ya existe una cuenta local con ese correo.');
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const evidence = (version: string): Evidence => ({ accepted: true, version, recordedAt: now });
  const account: Account = {
    id, email, alias, createdAt: now,
    password: { algorithm: 'PBKDF2-SHA256', iterations: ITERATIONS, salt: hex(salt), hash },
    evidence: { adult: evidence(AGE_DECLARATION_VERSION), terms: evidence(DRAFT_VERSION), privacy: evidence(DRAFT_VERSION), testOnly: evidence('1') },
    analytics: { active: false, version: '1', recordedAt: null },
  };
  localRepository.save(id, initialFinancialData(id));
  try { writeAccounts([...existing, account]); } catch (error) { localRepository.remove(id); throw error; }
  return profile(account);
}
export async function authenticateLocal(email: string, password: string): Promise<UserProfile | null> {
  const account = accounts().find(a => a.email === normalizeEmail(email));
  if (!account || password.length > 128 || account.password.algorithm !== 'PBKDF2-SHA256' || account.password.iterations !== ITERATIONS) return null;
  const hash = await derive(password, fromHex(account.password.salt), account.password.iterations);
  if (hash !== account.password.hash) return null;
  return profile(account);
}
export function readLocalSession(): { session: Session; user: UserProfile } | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as Session;
    if (!Number.isFinite(session.expiresAt) || session.expiresAt <= Date.now()) { clearLocalSession(); return null; }
    return { session, user: profile(getAccount(session.userId)) };
  } catch { clearLocalSession(); return null; }
}
export function startLocalSession(user: UserProfile): Session {
  const session = sessionFor(user.id);
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}
export function clearLocalSession() { try { sessionStorage.removeItem(SESSION_KEY); } catch { /* unavailable */ } }
export function localAccountInfo(userId: string): LocalAccountInfo { return information(getAccount(userId)); }
export function changeLocalAlias(userId: string, value: string): UserProfile {
  const alias = checkedAlias(value);
  const account = { ...getAccount(userId), alias };
  writeAccounts(accounts().map(a => a.id === userId ? account : a));
  return profile(account);
}
export function setLocalAnalytics(userId: string, active: boolean): LocalAccountInfo {
  const account = { ...getAccount(userId), analytics: { active, version: '1', recordedAt: new Date().toISOString() } };
  writeAccounts(accounts().map(a => a.id === userId ? account : a));
  return information(account);
}
export function deleteLocalAccount(userId: string) {
  getAccount(userId);
  localRepository.remove(userId);
  writeAccounts(accounts().filter(a => a.id !== userId));
  clearLocalSession();
}
