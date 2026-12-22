import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { categoryChoiceGroups, categoryPathName, isAssignableCategory } from '../../frontend/src/domain/categories';
import { isCommitmentDate } from '../../frontend/src/domain/commitments';
import { defaultMovementProduct, impactsBalance, movementDestinations, movementKindLabel, movementSources, parseMovementMinor, suggestedOverdraftTransfer, type MovementDraft, type MovementKind } from '../../frontend/src/domain/movements';
import type { FinancialData, FinancialProduct, Transaction } from '../../frontend/src/domain/models';
import { productName } from './selectors';
import { useTheme } from './theme';
import { Button, ErrorNotice, Field, Label, Panel } from './ui';

type Option = { id: string; label: string };

function Choice({ id, label, selected, disabled, onSelect }: Option & { selected: boolean; disabled: boolean; onSelect: (id: string) => void }) {
  const t = useTheme();
  return <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={() => onSelect(id)}
    style={{ padding: 12, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: selected ? t.accent : t.border, backgroundColor: selected ? t.tint : t.surface, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
    <View style={{ flex: 1 }}><Label bold={selected}>{label}</Label></View>
    {selected && <Label color={t.accent}>✓</Label>}
  </Pressable>;
}

function Reference({ product, date, included, disabled, onChange }: { product?: FinancialProduct; date: string; included?: boolean; disabled: boolean; onChange: (included: boolean) => void }) {
  if (!product?.balanceReferenceDate) return null;
  return <>
    {date === product.balanceReferenceDate && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1 }}><Label>Ya incluido en el saldo de {productName(product)}</Label></View>
      <Switch accessibilityLabel={`Ya incluido en el saldo de ${productName(product)}`} value={!!included} disabled={disabled} onValueChange={onChange}/>
    </View>}
    {!impactsBalance(product, date, included) && <Label muted>Movimiento histórico en {productName(product)}. No modifica su saldo o cupo.</Label>}
  </>;
}

export type NewMovement = { draft: MovementDraft; id: string; counterpartId: string };

function buildTransactions(data: FinancialData, { draft, id, counterpartId }: NewMovement): Transaction[] {
  const amount = parseMovementMinor(draft.amount, 'CLP');
  const name = draft.name.trim();
  const source = movementSources(data, draft.kind).find(p => p.id === draft.productId);
  if (!name || name.length > 90 || !Number.isSafeInteger(amount) || !isCommitmentDate(draft.date) || !source) {
    throw new Error('Completa el nombre, monto entero en CLP, fecha y producto válidos.');
  }
  if (!isAssignableCategory(data.categories, draft.category, draft.kind)) throw new Error('Selecciona una subcategoría compatible.');
  const transaction: Transaction = {
    id, productId: source.id, name, description: name, note: draft.note.trim() || undefined,
    amount: { minor: draft.kind === 'income' ? amount : -amount, currency: 'CLP' }, date: draft.date,
    kind: draft.kind, categoryId: draft.category || undefined, source: 'manual',
    includedOnReferenceDate: draft.date === source.balanceReferenceDate ? !!draft.includedOnReferenceDate : undefined,
  };
  if (draft.kind !== 'transfer') return [transaction];
  const destination = movementDestinations(data, source.id).find(p => p.id === draft.toId);
  if (!destination) throw new Error('Selecciona un producto de destino distinto del origen.');
  transaction.kind = destination.type === 'credit-card' || destination.type === 'credit-line' ? 'card-payment' : 'transfer';
  transaction.counterpartId = counterpartId;
  return [transaction, { ...transaction, id: counterpartId, productId: destination.id, amount: { minor: amount, currency: 'CLP' }, counterpartId: id,
    includedOnReferenceDate: draft.date === destination.balanceReferenceDate ? !!draft.destinationIncluded : undefined }];
}

export function MovementForm({ data, entry, change, busy, submit }: { data: FinancialData; entry: NewMovement; change: (draft: MovementDraft) => void; busy: boolean; submit: (transactions: Transaction[]) => Promise<void> }) {
  const { draft } = entry;
  const [open, setOpen] = useState<'source' | 'destination' | 'category' | null>(null);
  const [error, setError] = useState('');
  const t = useTheme();
  const sources = movementSources(data, draft.kind);
  const source = sources.find(p => p.id === draft.productId);
  const destinations = movementDestinations(data, draft.productId);
  const destination = destinations.find(p => p.id === draft.toId);
  const transfer = draft.kind === 'transfer';
  const overdraft = transfer ? suggestedOverdraftTransfer(data, draft.productId) : undefined;
  const edit = (patch: Partial<MovementDraft>) => { change({ ...draft, ...patch }); setError(''); };
  const changeKind = (kind: MovementKind) => {
    if (kind === draft.kind) return;
    edit({ kind, productId: defaultMovementProduct(data, kind, draft.productId), toId: '', category: '', includedOnReferenceDate: false, destinationIncluded: false });
    setOpen(null);
  };
  const save = async () => {
    setError('');
    try { await submit(buildTransactions(data, entry)); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo registrar el movimiento.'); }
  };
  return <Panel>
    <Label bold>Tipo de movimiento</Label>
    <View accessibilityRole="radiogroup" style={{ gap: 8 }}>{(['expense', 'income', 'transfer'] as const).map(kind => <Choice key={kind} id={kind} label={movementKindLabel[kind]} selected={draft.kind === kind} disabled={busy} onSelect={() => changeKind(kind)}/>)}</View>
    <Field label="Nombre del movimiento" placeholder="Ej. Supermercado" value={draft.name} maxLength={90} editable={!busy} onChangeText={name => edit({ name })}/>
    <Field label="Monto (CLP)" placeholder="0" keyboardType="number-pad" value={draft.amount} editable={!busy} onChangeText={amount => edit({ amount })}/>
    <Field label="Fecha (AAAA-MM-DD)" placeholder="AAAA-MM-DD" value={draft.date} maxLength={10} editable={!busy} onChangeText={date => edit({ date, includedOnReferenceDate: false, destinationIncluded: false })}/>
    <Label bold>{transfer ? 'Cuenta de origen' : 'Cuenta o tarjeta'}</Label>
    <Button secondary title={source ? productName(source) : 'Seleccionar cuenta'} disabled={busy} onPress={() => setOpen(open === 'source' ? null : 'source')}/>
    {open === 'source' && <View style={{ gap: 6 }}>{sources.map(p => <Choice key={p.id} id={p.id} label={productName(p)} selected={p.id === source?.id} disabled={busy} onSelect={productId => { edit({ productId, toId: productId === draft.toId ? '' : draft.toId, includedOnReferenceDate: false }); setOpen(null); }}/>)}</View>}
    {source?.cardBlocked && <Label muted>Tarjeta marcada como bloqueada. Registra solo movimientos que efectivamente ocurrieron.</Label>}
    {transfer && <>
      <Label bold>Cuenta de destino</Label>
      <Button secondary title={destination ? productName(destination) : 'Seleccionar destino'} disabled={busy} onPress={() => setOpen(open === 'destination' ? null : 'destination')}/>
      {open === 'destination' && <View style={{ gap: 6 }}>{destinations.map(p => <Choice key={p.id} id={p.id} label={productName(p)} selected={p.id === destination?.id} disabled={busy} onSelect={toId => { edit({ toId, destinationIncluded: false }); setOpen(null); }}/>)}</View>}
      {destination && (destination.type === 'credit-card' || destination.type === 'credit-line') && <Label muted>Se registrará como pago de crédito.</Label>}
      {overdraft && <Button secondary title="Regularizar sobregiro" disabled={busy} onPress={() => edit({ toId: overdraft.destinationId, amount: String(overdraft.amount), name: draft.name.trim() || 'Regularización de sobregiro', destinationIncluded: false })}/>}
    </>}
    <Label bold>Categoría</Label>
    <Button secondary title={categoryPathName(data.categories, draft.category)} disabled={busy} onPress={() => setOpen(open === 'category' ? null : 'category')}/>
    {open === 'category' && <View style={{ gap: 8 }}>
      <Choice id="" label="Sin categoría" selected={!draft.category} disabled={busy} onSelect={category => { edit({ category }); setOpen(null); }}/>
      {categoryChoiceGroups(data.categories, draft.kind).map(group => <View key={group.id} style={{ gap: 6 }}><Label bold color={t.muted}>{group.name}</Label>{group.options.map(option => <Choice key={option.id} {...option} selected={option.id === draft.category} disabled={busy} onSelect={category => { edit({ category }); setOpen(null); }}/>)}</View>)}
    </View>}
    <Reference product={source} date={draft.date} included={draft.includedOnReferenceDate} disabled={busy} onChange={includedOnReferenceDate => edit({ includedOnReferenceDate })}/>
    {transfer && <Reference product={destination} date={draft.date} included={draft.destinationIncluded} disabled={busy} onChange={destinationIncluded => edit({ destinationIncluded })}/>}
    <Field label="Notas (opcional)" value={draft.note} multiline maxLength={200} editable={!busy} onChangeText={note => edit({ note })}/>
    <ErrorNotice message={error}/>
    <Button title={busy ? 'Guardando…' : 'Guardar movimiento'} disabled={busy} onPress={() => void save()}/>
  </Panel>;
}
