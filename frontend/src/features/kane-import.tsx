import { useState } from 'react';
import { useData, useSession } from '../app/providers';
import { financeApi, type KaneImportCommand } from '../data/account-api';
import { isAssignableCategory } from '../domain/categories';
import { formatMoney, productLabel } from '../domain/finance';
import { impactsBalance, isMovementProduct, parseMovementMinor } from '../domain/movements';
import type { CreditBalance, FinancialData, FinancialProduct, Money, Transaction } from '../domain/models';

type KaneExpense = { id: string; name: string; productId: string; productName: string; date: string; amount: Money; categoryName?: string };
type KaneProduct = { id: string; name: string; type?: string; institutionName?: string; numberLast4?: string; balances: unknown[] };
type KaneFile = { expenses: KaneExpense[]; products: KaneProduct[]; transfers: number };
const normalize = (value: string) => value.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const importError = (error: unknown) => error instanceof Error ? error.message : 'No se pudo completar la importación.';

function readFile(value: unknown): KaneFile {
  if (!object(value) || !Array.isArray(value.expenses) || !Array.isArray(value.products)) throw new Error('Elige un JSON de Kane con los gastos y sus productos.');
  const expenses: KaneExpense[] = [];
  const seen = new Set<string>();
  let transfers = 0;
  for (const [index, row] of value.expenses.entries()) {
    if (object(row) && row.isTransfer === true) { transfers++; continue; }
    if (!object(row) || row.isTransfer !== false || typeof row.id !== 'string' || !/^[a-zA-Z0-9_-]{1,145}$/.test(row.id)
      || seen.has(row.id) || typeof row.name !== 'string' || !row.name.trim() || typeof row.productId !== 'string' || !row.productId
      || typeof row.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)
      || (row.currency !== 'CLP' && row.currency !== 'USD') || typeof row.amount !== 'number' || row.amount >= 0
      || (row.currency === 'CLP' && !Number.isSafeInteger(row.amount))) throw new Error(`Revisa el gasto de Kane en la fila ${index + 1}.`);
    const minor = parseMovementMinor(String(-row.amount), row.currency);
    if (!Number.isSafeInteger(minor)) throw new Error(`El monto de la fila ${index + 1} no tiene una precisión válida.`);
    seen.add(row.id);
    expenses.push({ id: `kane-${row.id}`, name: row.name.trim(), productId: row.productId,
      productName: typeof row.productName === 'string' ? row.productName : 'Producto de Kane', date: row.date,
      amount: { minor: -minor, currency: row.currency }, categoryName: typeof row.categoryName === 'string' ? row.categoryName : undefined });
  }
  if (!expenses.length || expenses.length > 1000) throw new Error('El archivo debe contener entre 1 y 1000 gastos en CLP o USD.');
  const products: KaneProduct[] = value.products.flatMap(p => object(p) && typeof p.id === 'string' && typeof p.name === 'string' ? [{
    id: p.id, name: p.name, type: typeof p.type === 'string' ? p.type : undefined,
    institutionName: typeof p.institutionName === 'string' ? p.institutionName : undefined,
    numberLast4: typeof p.numberLast4 === 'string' && /^\d{4}$/.test(p.numberLast4) ? p.numberLast4 : undefined,
    balances: Array.isArray(p.balances) ? p.balances : [],
  }] : []);
  return { expenses, products, transfers };
}

const chileDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' });

function sameCard(card: FinancialProduct, source: KaneProduct) {
  return card.type === 'credit-card' && normalize(card.institutionName ?? '') === normalize(source.institutionName ?? '')
    && (card.last4 && source.numberLast4 ? card.last4 === source.numberLast4 : normalize(card.name) === normalize(source.name));
}

function newCardFromKane(source: KaneProduct, expenses: KaneExpense[], products: FinancialProduct[]): FinancialProduct | undefined {
  const id = `kane-card-${source.id}`;
  if (source.type !== 'creditCard' || !/^[a-zA-Z0-9_-]{1,140}$/.test(source.id) || !source.name.trim()
      || products.some(p => p.id === id || sameCard(p, source))) return;
  const balances: CreditBalance[] = [];
  const dates = new Set<string>();
  for (const balance of source.balances) {
    if (!object(balance) || (balance.currency !== 'CLP' && balance.currency !== 'USD')) continue;
    const { currency, creditLimit, creditUsed, asOf } = balance;
    if (typeof asOf !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(asOf) || !Number.isFinite(Date.parse(asOf))) return;
    const toMinor = (amount: unknown) => typeof amount !== 'number' || amount < 0 || !Number.isFinite(amount)
      || (currency === 'CLP' && !Number.isSafeInteger(amount)) ? NaN : amount === 0 ? 0 : parseMovementMinor(String(amount), currency);
    const limitMinor = toMinor(creditLimit);
    const usedMinor = toMinor(creditUsed);
    if (!Number.isSafeInteger(limitMinor) || !Number.isSafeInteger(usedMinor) || balances.some(b => b.currency === currency)) return;
    const parts = chileDate.formatToParts(new Date(asOf));
    dates.add(['year', 'month', 'day'].map(part => parts.find(p => p.type === part)?.value).join('-'));
    balances.push({ currency, limitMinor, usedMinor, availableMinor: Math.max(0, limitMinor - usedMinor) });
  }
  if (dates.size !== 1 || !balances.some(b => b.currency === 'CLP')
      || expenses.some(row => !balances.some(b => b.currency === row.amount.currency))) return;
  return { id, name: source.name.trim().slice(0, 70), institutionName: source.institutionName?.trim().slice(0, 60) || undefined,
    last4: source.numberLast4, country: 'CL', type: 'credit-card', source: 'manual', active: true,
    balanceReferenceDate: [...dates][0], creditBalances: balances };
}

function balanceChanges(before: FinancialData, after: FinancialData) {
  return before.products.flatMap(product => {
    const next = after.products.find(p => p.id === product.id);
    if (!next) return [];
    const name = product.alias ?? product.name;
    const changes = product.creditBalances.flatMap(balance => {
      const updated = next.creditBalances.find(b => b.currency === balance.currency);
      return updated && updated.usedMinor !== balance.usedMinor ? [{ name, label: 'cupo utilizado', currency: balance.currency, before: balance.usedMinor, after: updated.usedMinor }] : [];
    });
    if (product.availableBalance && next.availableBalance && product.availableBalance.minor !== next.availableBalance.minor) {
      changes.push({ name, label: 'saldo', currency: product.availableBalance.currency, before: product.availableBalance.minor, after: next.availableBalance.minor });
    }
    return changes;
  });
}

function projectedDebits(data: FinancialData, transactions: Transaction[]) {
  const groups = new Map<string, { name: string; currency: Money['currency']; debit: bigint; count: number }>();
  for (const transaction of transactions) {
    const product = data.products.find(p => p.id === transaction.productId);
    if (!impactsBalance(product, transaction.date, transaction.includedOnReferenceDate)) continue;
    const { currency, minor } = transaction.amount;
    const key = `${transaction.productId}:${currency}`;
    const previous = groups.get(key);
    groups.set(key, { name: product?.alias ?? product?.name ?? 'Producto', currency,
      debit: (previous?.debit ?? 0n) - BigInt(minor), count: (previous?.count ?? 0) + 1 });
  }
  return [...groups].map(([key, group]) => ({ key, ...group }));
}

export function KaneImport() {
  const { user } = useSession();
  const { data, revision, update } = useData();
  const [file, setFile] = useState<KaneFile>();
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [included, setIncluded] = useState<Partial<Record<string, boolean>>>({});
  const [preview, setPreview] = useState<{ command: KaneImportCommand; revision: number; result?: FinancialData; provisional: boolean }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const persisted = new Set(data.transactions.map(t => t.id));
  const pending = file?.expenses.filter(row => !persisted.has(row.id)) ?? [];
  const productIds = [...new Set(pending.map(row => row.productId))];
  const optionsFor = (source: KaneProduct | undefined, rows: KaneExpense[]) => data.products.filter(p =>
    (source?.type !== 'creditCard' || p.type === 'credit-card') && rows.every(row => isMovementProduct(p, 'expense', row.amount.currency)));
  const associations = productIds.map(id => {
    const source = file?.products.find(p => p.id === id);
    const related = pending.filter(row => row.productId === id);
    const options = optionsFor(source, related);
    const newCard = source && newCardFromKane(source, related, data.products);
    const selected = options.find(p => p.id === mapping[id]) ?? (newCard?.id === mapping[id] ? newCard : undefined);
    return { id, source, related, options, newCard, selected };
  });
  const cards = associations.flatMap(({ newCard, selected }) => newCard?.id === selected?.id && newCard ? [newCard] : []);
  const draftData = { ...data, products: [...data.products, ...cards] };
  const matchingManual = new Map<string, number>();
  for (const t of data.transactions) {
    if (t.source !== 'manual' || t.kind !== 'expense') continue;
    const key = JSON.stringify([t.productId, t.date, t.amount.currency, t.amount.minor, normalize(t.name)]);
    matchingManual.set(key, (matchingManual.get(key) ?? 0) + 1);
  }
  const rows = pending.filter(row => {
    const key = JSON.stringify([mapping[row.productId], row.date, row.amount.currency, row.amount.minor, normalize(row.name.slice(0, 90))]);
    const remaining = matchingManual.get(key) ?? 0;
    if (!remaining) return true;
    matchingManual.set(key, remaining - 1);
    return false;
  });
  const referenceRows = rows.filter(row => draftData.products.find(p => p.id === mapping[row.productId])?.balanceReferenceDate === row.date);
  const mappingsValid = associations.every(association => association.selected);
  const clearPreview = () => { setPreview(undefined); setError(''); setNotice(''); };
  async function act(action: () => Promise<void>) {
    setBusy(true); setError('');
    try { await action(); } catch (err) { setError(importError(err)); } finally { setBusy(false); }
  }
  function load(input: File) {
    clearPreview(); setFile(undefined); setMapping({}); setIncluded({});
    void act(async () => {
      if (input.size > 5 * 1024 * 1024) throw new Error('El archivo supera el límite de 5 MB.');
      const next = readFile(JSON.parse(await input.text()) as unknown);
      const suggestions: Record<string, string> = {};
      for (const id of new Set(next.expenses.map(row => row.productId))) {
        const source = next.products.find(p => p.id === id);
        if (!source || source.type === 'creditCard') continue;
        const compatible = optionsFor(source, next.expenses.filter(row => row.productId === id)).filter(p =>
          normalize(p.institutionName ?? '') === normalize(source.institutionName ?? '')
          && (normalize(p.name) === normalize(source.name) || (!!source.numberLast4 && p.last4 === source.numberLast4)));
        if (compatible.length === 1) suggestions[id] = compatible[0].id;
      }
      setMapping(suggestions); setFile(next);
    });
  }
  function requestPreview() {
    if (!user) return;
    setPreview(undefined);
    void act(async () => {
      const transactions: Transaction[] = rows.map(row => {
        const categoryName = row.categoryName;
        const category = categoryName ? data.categories.filter(c => normalize(c.name) === normalize(categoryName) && isAssignableCategory(data.categories, c.id, 'expense')) : [];
        const name = row.name.slice(0, 90);
        return { id: row.id, productId: mapping[row.productId], date: row.date, amount: row.amount, name,
          description: name, source: 'kane', kind: 'expense', categoryId: category.length === 1 ? category[0].id : undefined,
          note: row.categoryName && category.length !== 1 ? `Categoría en Kane: ${row.categoryName}`.slice(0, 200) : undefined,
          includedOnReferenceDate: referenceRows.some(candidate => candidate.id === row.id) ? included[row.id] ?? true : undefined };
      });
      const command: KaneImportCommand = { kind: 'import-kane-expenses', transactions, kaneCards: cards.length ? cards : undefined };
      if (new Blob([JSON.stringify(command)]).size > 500 * 1024) throw new Error('El lote supera el tamaño permitido. Divide el archivo en partes.');
      const provisional = referenceRows.some(row => included[row.id] === undefined);
      setPreview({ command, revision, provisional });
      const next = await financeApi.previewKaneImport(user.id, revision, command);
      setPreview({ command, revision: next.revision, result: next.data, provisional });
    });
  }
  const changes = preview?.revision === revision && preview.result ? balanceChanges(draftData, preview.result) : [];
  return <details className="form-stack">
    <summary>Importar gastos de Kane</summary>
    <fieldset className="form-stack kane-import-fields" aria-label="Importación de gastos" disabled={busy}>
      <label>Archivo JSON de Kane<input type="file" accept="application/json,.json" onChange={event => { const selected = event.currentTarget.files?.[0]; if (selected) load(selected); event.currentTarget.value = ''; }}/></label>
      {file && <>
        <p>{file.expenses.length} gastos en el archivo · {file.transfers} traspasos omitidos · {file.expenses.length - pending.length} ya importados.</p>
        {associations.map(({ id, source, related, options, newCard }) => {
          return <label key={id}>{[source?.institutionName, source?.name ?? related[0].productName, source?.numberLast4 && `•••• ${source.numberLast4}`].filter(Boolean).join(' · ')} ({related.length})
            <select value={mapping[id] ?? ''} onChange={event => { const value = event.target.value; clearPreview(); setIncluded(old => Object.fromEntries(Object.entries(old).filter(([rowId]) => !related.some(row => row.id === rowId)))); setMapping(old => ({ ...old, [id]: value })); }}>
              <option value="">{source?.type === 'creditCard' ? 'Selecciona la tarjeta de destino' : 'Selecciona el producto en Minori'}</option>
              {options.map(p => <option key={p.id} value={p.id}>{p.alias ?? p.name} · {p.institutionName ?? productLabel[p.type]}{p.last4 ? ` · •••• ${p.last4}` : ''}</option>)}
              {newCard && <option value={newCard.id}>Crear tarjeta: {newCard.name}</option>}
            </select>
            {source?.type === 'creditCard' && !newCard && !options.length && <span>Configura una tarjeta activa con cupo en las monedas de estos gastos para continuar.</span>}
          </label>;
        })}
        {pending.length > rows.length && <p>{pending.length - rows.length} coincidencias exactas con gastos manuales se omitirán.</p>}
        {referenceRows.length > 0 && <p>Indica cuáles de estos gastos ya estaban incluidos en el saldo o cupo del día de referencia.</p>}
        {referenceRows.map(row => <label key={row.id}>{row.date} · {row.name} · {formatMoney(row.amount)}
          <select value={included[row.id] === undefined ? '' : String(included[row.id])} onChange={event => { const value = event.target.value; clearPreview(); setIncluded(old => ({ ...old, [row.id]: value ? value === 'true' : undefined })); }}>
            <option value="">Selecciona una opción</option><option value="true">Ya incluido en el saldo observado</option><option value="false">Aplicar al saldo</option>
          </select>
        </label>)}
        <button type="button" className="button secondary" disabled={!rows.length || !mappingsValid} onClick={requestPreview}>Validar vista previa</button>
      </>}
      {preview && preview.revision === revision && <>
        <p>{preview.command.transactions.filter(t => t.amount.currency === 'CLP').length} gastos en CLP y {preview.command.transactions.filter(t => t.amount.currency === 'USD').length} en USD en la vista previa.</p>
        {!!preview.command.kaneCards?.length && <ul>{preview.command.kaneCards.map(card => <li key={card.id}>Tarjeta nueva: {card.name} · cupo observado el {card.balanceReferenceDate} ({card.creditBalances.map(b => `${formatMoney({ currency: b.currency, minor: b.usedMinor })} utilizado de ${formatMoney({ currency: b.currency, minor: b.limitMinor })}`).join(' · ')})</li>)}</ul>}
        {preview.provisional && <p>La vista previa considera incluidos los gastos del día de referencia pendientes de confirmar. Confírmalos antes de importar.</p>}
        {preview.result && changes.length > 0 && <ul>{changes.map(change => <li key={`${change.name}-${change.currency}-${change.label}`}>{change.name}, {change.label}: {formatMoney({ minor: change.before, currency: change.currency })} → {formatMoney({ minor: change.after, currency: change.currency })}</li>)}</ul>}
        {preview.result && changes.length === 0 && <p>Los gastos no descuentan más del saldo o cupo observado.</p>}
        {!preview.result && <ul>{projectedDebits(draftData, preview.command.transactions).map(group => <li key={group.key}>{group.name} · {group.count} gastos afectan el saldo o cupo por {group.debit > BigInt(Number.MAX_SAFE_INTEGER) ? 'un total fuera de rango' : formatMoney({ minor: Number(group.debit), currency: group.currency })}</li>)}</ul>}
        {preview.result && !preview.provisional && <button type="button" className="button primary" onClick={() => void act(async () => {
          const cardCount = preview.command.kaneCards?.length ?? 0;
          await update(preview.command, preview.revision); setPreview(undefined);
          setNotice(`Se importaron ${preview.command.transactions.length} gastos de Kane.${cardCount ? ` Tarjetas creadas: ${cardCount}.` : ''}`);
        })}>Importar gastos</button>}
      </>}
      {preview && preview.revision !== revision && <p role="status">Los registros cambiaron. Genera otra vista previa.</p>}
    </fieldset>
    {busy && <p role="status">Procesando importación…</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </details>;
}
