import { memo } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import type { Doc } from '../lib/api';
import { docState, kindLabel } from '../lib/kinds';
import { useApp } from '../lib/session';
import { addDays, daysBetween, npr } from '../lib/format';
import { Avatar, Card, Row, Status, Txt, useDateLabel } from './kit';
import { space } from './theme';

/* A draft has no posted total yet: estimate it from its lines, journal debits or entered amount. */
export function draftTotal(payload: Record<string, unknown>) {
  const lines = Array.isArray(payload.lines) ? payload.lines as Record<string, string>[] : [];
  if (lines.length) return lines.reduce((s, x) => s + Number(x.quantity || 0) * Number(x.unit_price || 0) - Number(x.discount || 0), 0);
  const entries = Array.isArray(payload.entries) ? payload.entries as Record<string, string>[] : [];
  if (entries.length) return entries.reduce((s, x) => s + Number(x.debit || 0), 0);
  return Number(payload.amount ?? 0);
}

/*
 * One transaction in a list. Opens its detail screen. The line under the amount says where the money stands
 * in plain words, coloured the same way everywhere: red late, amber waiting, green paid.
 */
/* Memoised: long lists re-render only the rows whose data changed. */
export const DocRow = memo(function DocRow({ doc, last, showContact = true }: { doc: Doc; last?: boolean; showContact?: boolean }) {
  const { t, me } = useApp();
  const state = docState(doc, me.today);
  const total = doc.status === 'draft' ? draftTotal(doc.payload as Record<string, unknown>) : Number(doc.total);
  const invoice = ['sale', 'purchase_bill'].includes(doc.kind);
  const owed = invoice && doc.status === 'posted' && Number(doc.outstanding) > 0;
  const who = showContact && doc.contact_name ? doc.contact_name : t(...(kindLabel[doc.kind] ?? [doc.kind, doc.kind]));
  const what = [doc.number || t('Draft', 'मस्यौदा'), showContact && doc.contact_name && !invoice ? t(...(kindLabel[doc.kind] ?? [doc.kind, doc.kind])) : ''].filter(Boolean).join(', ');
  let note: string | undefined; let tone: 'error' | 'warning' | 'success' | undefined;
  if (state === 'draft') { note = t('Draft', 'मस्यौदा'); tone = 'warning'; }
  else if (state === 'paid') { note = t('Paid', 'भुक्तानी भयो'); tone = 'success'; }
  else if (state === 'overdue' && doc.due_date) {
    const d = daysBetween(doc.due_date, me.today);
    note = Number(doc.outstanding) < Number(doc.total) ? t(`Part paid, ${d} ${d === 1 ? 'day' : 'days'} late`, `आंशिक, ${d} दिन ढिला`) : t(`${d} ${d === 1 ? 'day' : 'days'} late`, `${d} दिन ढिला`);
    tone = 'error';
  } else if (owed && doc.due_date) {
    const d = daysBetween(me.today, doc.due_date);
    const part = Number(doc.outstanding) < Number(doc.total);
    note = d === 0 ? t(part ? 'Part paid, due today' : 'Due today', 'आज तिर्नुपर्ने') : t(`${part ? 'Part paid, due' : 'Due'} in ${d} ${d === 1 ? 'day' : 'days'}`, `${d} दिनमा तिर्नुपर्ने`);
    tone = doc.due_date <= addDays(me.today, 3) ? 'warning' : undefined;
  } else if (owed) note = t(`${npr(doc.outstanding)} due`, `${npr(doc.outstanding)} बाँकी`);
  return <Row title={who} detail={what} right={npr(total)} rightDetail={note} noteTone={tone}
    onPress={() => router.push(`/documents/${doc.id}`)} last={last}
    accessibilityLabel={`${who}, ${what}, ${npr(total)}${note ? `, ${note}` : ''}`}
    icon={showContact && doc.contact_name ? <Avatar name={doc.contact_name} size={36}/> : undefined}/>;
});

/* Transactions grouped under the day they happened, newest first, like a day book. */
export function DayBook({ docs, showContact = true }: { docs: Doc[]; showContact?: boolean }) {
  const days: [string, Doc[]][] = [];
  for (const d of docs) {
    const last = days[days.length - 1];
    if (last && last[0] === d.date) last[1].push(d); else days.push([d.date, [d]]);
  }
  return <View style={{ gap: space.lg }}>{days.map(([day, list]) => <DayGroup key={day} day={day} docs={list} showContact={showContact}/>)}</View>;
}

function DayGroup({ day, docs, showContact }: { day: string; docs: Doc[]; showContact: boolean }) {
  const { colors, me, t } = useApp();
  const label = useDateLabel(day);
  const heading = day === me.today ? t('Today', 'आज') : day === addDays(me.today, -1) ? t('Yesterday', 'हिजो') : label;
  // An iOS inset-grouped section: a quiet header line above one rounded group of rows per day.
  return <View style={{ gap: space.sm }}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.xs }}>
      <Txt size="small" weight="semibold" color={colors.ink2} accessibilityRole="header">{heading}</Txt>
      {(day === me.today || day === addDays(me.today, -1)) && <Txt size="small" color={colors.muted}>{label}</Txt>}
    </View>
    <Card style={{ paddingVertical: space.xs }}>
      {docs.map((d, i) => <DocRow key={d.id} doc={d} showContact={showContact} last={i === docs.length - 1}/>)}
    </Card>
  </View>;
}

export { Status };
