import { View } from 'react-native';
import { router } from 'expo-router';
import type { Doc } from '../lib/api';
import { docState, kindLabel } from '../lib/kinds';
import { useApp } from '../lib/session';
import { npr } from '../lib/format';
import { Row, Status, Txt, useDateLabel } from './kit';
import { space } from './theme';

/* A draft has no posted total yet: estimate it from its lines, journal debits or entered amount. */
export function draftTotal(payload: Record<string, unknown>) {
  const lines = Array.isArray(payload.lines) ? payload.lines as Array<Record<string, string>> : [];
  if (lines.length) return lines.reduce((s, x) => s + Number(x.quantity || 0) * Number(x.unit_price || 0) - Number(x.discount || 0), 0);
  const entries = Array.isArray(payload.entries) ? payload.entries as Array<Record<string, string>> : [];
  if (entries.length) return entries.reduce((s, x) => s + Number(x.debit || 0), 0);
  return Number(payload.amount ?? 0);
}

/* One transaction in a list. Opens its detail screen. */
export function DocRow({ doc, last, showContact = true }: { doc: Doc; last?: boolean; showContact?: boolean }) {
  const { t, me, colors } = useApp();
  const state = docState(doc, me.today);
  const total = doc.status === 'draft' ? draftTotal(doc.payload as Record<string, unknown>) : Number(doc.total);
  const owed = ['sale', 'purchase_bill'].includes(doc.kind) && doc.status === 'posted' && Number(doc.outstanding) > 0;
  const who = showContact && doc.contact_name ? doc.contact_name : t(...(kindLabel[doc.kind] ?? [doc.kind, doc.kind]));
  const plain = ['sale', 'purchase_bill'].includes(doc.kind);
  const what = [doc.number || t('Draft', 'मस्यौदा'), showContact && doc.contact_name && !plain ? t(...(kindLabel[doc.kind] ?? [doc.kind, doc.kind])) : ''].filter(Boolean).join(', ');
  return <Row title={who} detail={what} right={npr(total)}
    rightDetail={owed ? t(`${npr(doc.outstanding)} due`, `${npr(doc.outstanding)} बाँकी`) : state === 'draft' ? t('Draft', 'मस्यौदा') : state === 'paid' ? t('Paid', 'भुक्तानी भयो') : undefined}
    tone={state === 'overdue' ? 'error' : state === 'draft' ? 'warning' : undefined}
    onPress={() => router.push(`/documents/${doc.id}`)} last={last}
    accessibilityLabel={`${who}, ${what}, ${npr(total)}${owed ? `, ${npr(doc.outstanding)} due` : ''}${state === 'overdue' ? ', overdue' : ''}`}
    icon={state === 'overdue' || state === 'draft' ? <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: state === 'overdue' ? colors.error : colors.warning }}/> : undefined}/>;
}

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
  const heading = day === me.today ? t('Today', 'आज') : label;
  return <View>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingBottom: space.xs, borderBottomWidth: 2, borderBottomColor: colors.ink }}>
      <Txt size="small" weight="bold">{heading}</Txt>
      {day === me.today && <Txt size="small" color={colors.muted}>{label}</Txt>}
    </View>
    {docs.map((d, i) => <DocRow key={d.id} doc={d} showContact={showContact} last={i === docs.length - 1}/>)}
  </View>;
}

export { Status };
