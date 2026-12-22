import { useState } from 'react';
import { useData, useSession } from '../app/providers';
import { financeApi, type KaneDeposit, type KaneImportCommand } from '../data/account-api';
import { isAssignableCategory } from '../domain/categories';
import { formatMoney, productLabel } from '../domain/finance';
import { impactsBalance } from '../domain/movements';
import { kaneLineOptions, kaneTargets, newKaneProduct, normalize, readKaneFile, type KaneFile } from '../domain/kane-import';
import type { FinancialData, Money, Transaction } from '../domain/models';

const importError = (error: unknown) => error instanceof Error ? error.message : 'No se pudo completar la importación.';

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
  const [lineMapping, setLineMapping] = useState<Record<string, string>>({});
  const [included, setIncluded] = useState<Partial<Record<string, boolean>>>({});
  const [preview, setPreview] = useState<{ command: KaneImportCommand; revision: number; result?: FinancialData; provisional: boolean }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const persisted = new Set(data.transactions.map(t => t.id));
  const pending = file?.expenses.filter(row => !persisted.has(row.id)) ?? [];
  const productIds = [...new Set(pending.map(row => row.productId))];
  const associations = productIds.map(id => {
    const source = file?.products.find(p => p.id === id);
    const related = pending.filter(row => row.productId === id);
    const options = kaneTargets(source, related, data.products);
    const newProduct = source && newKaneProduct(source, related, data.products);
    const creating = newProduct && newProduct.id === mapping[id] ? newProduct : undefined;
    const selected = creating ?? options.find(p => p.id === mapping[id]);
    const needsLine = creating?.type === 'depositary' && (creating.availableBalance?.minor ?? 0) < 0;
    const lines = needsLine ? kaneLineOptions(creating, file?.products ?? [], data.products) : [];
    const linkedLine = lines.find(line => line.id === lineMapping[id]);
    return { id, source, related, options, newProduct, creating, selected, needsLine, lines, linkedLine };
  });
  const cards = associations.flatMap(({ creating }) => creating?.type === 'credit-card' ? [creating] : []);
  const deposits: KaneDeposit[] = associations.flatMap(({ creating, linkedLine }) => creating?.type === 'depositary' ? [{ account: creating, linkedLine }] : []);
  const newProducts = [...cards, ...deposits.flatMap(({ account, linkedLine }) => linkedLine ? [account, linkedLine] : [account])];
  const draftData = { ...data, products: [...data.products, ...newProducts] };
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
  const repeatedLine = new Set(newProducts.map(p => p.id)).size !== newProducts.length;
  const mappingsValid = !repeatedLine && associations.every(a => a.selected && (!a.needsLine || a.linkedLine));
  const clearPreview = () => { setPreview(undefined); setError(''); setNotice(''); };
  async function act(action: () => Promise<void>) {
    setBusy(true); setError('');
    try { await action(); } catch (err) { setError(importError(err)); } finally { setBusy(false); }
  }
  function load(input: File) {
    clearPreview(); setFile(undefined); setMapping({}); setLineMapping({}); setIncluded({});
    void act(async () => {
      if (input.size > 5 * 1024 * 1024) throw new Error('El archivo supera el límite de 5 MB.');
      const next = readKaneFile(JSON.parse(await input.text()) as unknown);
      const suggestions: Record<string, string> = {};
      for (const id of new Set(next.expenses.map(row => row.productId))) {
        const source = next.products.find(p => p.id === id);
        if (!source || source.type === 'creditCard') continue;
        const compatible = kaneTargets(source, next.expenses.filter(row => row.productId === id), data.products).filter(p =>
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
      const command: KaneImportCommand = { kind: 'import-kane-expenses', transactions, kaneCards: cards.length ? cards : undefined,
        kaneDeposits: deposits.length ? deposits : undefined };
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
        {associations.map(({ id, source, related, options, newProduct, needsLine, lines }) => <div key={id} className="form-stack">
          <label>{[source?.institutionName, source?.name ?? related[0].productName, source?.numberLast4 && `•••• ${source.numberLast4}`].filter(Boolean).join(' · ')} ({related.length})
            <select value={mapping[id] ?? ''} onChange={event => {
              const value = event.target.value;
              clearPreview();
              setIncluded(old => Object.fromEntries(Object.entries(old).filter(([rowId]) => !related.some(row => row.id === rowId))));
              setMapping(old => ({ ...old, [id]: value }));
              setLineMapping(old => ({ ...old, [id]: '' }));
            }}>
              <option value="">{source?.type === 'creditCard' ? 'Selecciona la tarjeta de destino' : source?.type === 'depositaryAccount' ? 'Selecciona la cuenta de destino' : 'Selecciona el producto de destino'}</option>
              {options.map(p => <option key={p.id} value={p.id}>{p.alias ?? p.name} · {p.institutionName ?? productLabel[p.type]}{p.last4 ? ` · •••• ${p.last4}` : ''}</option>)}
              {newProduct && <option value={newProduct.id}>{newProduct.type === 'credit-card' ? 'Crear tarjeta' : 'Crear cuenta'}: {newProduct.name}{newProduct.institutionName ? ` · ${newProduct.institutionName}` : ''}</option>}
            </select>
          </label>
          {!newProduct && !options.length && <p>El archivo no permite crear este producto. Configura en Minori un destino compatible con su tipo y moneda.</p>}
          {needsLine && <label>Línea de Kane para la cuenta con saldo negativo
            <select value={lineMapping[id] ?? ''} onChange={event => { const value = event.target.value; clearPreview(); setLineMapping(old => ({ ...old, [id]: value })); }}>
              <option value="">Selecciona la línea vinculada</option>
              {lines.map(line => <option key={line.id} value={line.id}>{line.name}{line.last4 ? ` · •••• ${line.last4}` : ''}</option>)}
            </select>
            {!lines.length && <span>Asocia los gastos a una cuenta existente con su línea vinculada o verifica las lecturas en Kane.</span>}
          </label>}
        </div>)}
        {repeatedLine && <p role="alert">Asocia cada línea de Kane a una sola cuenta.</p>}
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
        {!!preview.command.kaneDeposits?.length && <ul>{preview.command.kaneDeposits.map(({ account, linkedLine }) => <li key={account.id}>Cuenta nueva: {account.name} · saldo observado el {account.balanceReferenceDate} ({account.availableBalance && formatMoney(account.availableBalance)}){linkedLine ? ` · Línea vinculada: ${linkedLine.name}` : ''}</li>)}</ul>}
        {preview.provisional && <p>La vista previa considera incluidos los gastos del día de referencia pendientes de confirmar. Confírmalos antes de importar.</p>}
        {preview.result && changes.length > 0 && <ul>{changes.map(change => <li key={`${change.name}-${change.currency}-${change.label}`}>{change.name}, {change.label}: {formatMoney({ minor: change.before, currency: change.currency })} → {formatMoney({ minor: change.after, currency: change.currency })}</li>)}</ul>}
        {preview.result && changes.length === 0 && <p>Los gastos no descuentan más del saldo o cupo observado.</p>}
        {!preview.result && <ul>{projectedDebits(draftData, preview.command.transactions).map(group => <li key={group.key}>{group.name} · {group.count} gastos afectan el saldo o cupo por {group.debit > BigInt(Number.MAX_SAFE_INTEGER) ? 'un total fuera de rango' : formatMoney({ minor: Number(group.debit), currency: group.currency })}</li>)}</ul>}
        {preview.result && !preview.provisional && <button type="button" className="button primary" onClick={() => void act(async () => {
          const created = (preview.command.kaneCards?.length ?? 0) + (preview.command.kaneDeposits?.length ?? 0);
          await update(preview.command, preview.revision); setPreview(undefined);
          setNotice(`Se importaron ${preview.command.transactions.length} gastos de Kane.${created ? ` Cuentas o tarjetas creadas: ${created}.` : ''}`);
        })}>Importar gastos</button>}
      </>}
      {preview && preview.revision !== revision && <p role="status">Los registros cambiaron. Genera otra vista previa.</p>}
    </fieldset>
    {busy && <p role="status">Procesando importación…</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </details>;
}
