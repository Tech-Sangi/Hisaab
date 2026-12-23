import { useState } from 'react';
import { Linking, Pressable, Share, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil, Phone, Share2 } from 'lucide-react-native';
import { adLabel, bsLabel, npr } from '../../../lib/format';
import { can } from '../../../lib/kinds';
import { useApp, useData } from '../../../lib/session';
import type { Aging } from '../../../lib/api';
import { DayBook } from '../../../ui/docs';
import { Button, Card, Divider, Empty, Header, IconButton, Notice, Pair, QueryView, Row, Screen, Segmented, Txt, useDateLabel } from '../../../ui/kit';
import { space } from '../../../ui/theme';
import { useDirectionColor } from '../../../features/contacts/ContactRow';
import { RemindButton } from '../../../features/contacts/RemindButton';
import { AgeBar } from '../../../features/contacts/AgeBar';
import { canEditContact, dialable, direction, directionLabel, kindName, statementText, type LedgerLine, type Statement } from '../../../features/contacts/model';

type Tab = 'unpaid' | 'all' | 'ledger';
const LEDGER_PAGE = 50;

export default function ContactStatement() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, me, colors, calendar, language } = useApp();
  const cache = useQueryClient();
  const query = useData<Statement>(`/contacts/${id}/statement`, !!id);
  const [tab, setTab] = useState<Tab>('unpaid');
  const data = query.data;

  // Dates already looked up on screen are reused in BS; anything else falls back to AD.
  const dateLabel = (iso: string) => {
    const bs = calendar === 'bs' ? cache.getQueryData<{ bs: string }>(['bs', iso.slice(0, 10)]) : undefined;
    return bs ? bsLabel(bs.bs, language) : adLabel(iso);
  };
  const share = async () => {
    if (!data) return;
    try { await Share.share({ message: statementText(data, { t, company: me.company.name, asOf: me.today, dateLabel }), title: data.contact.name }); } catch { /* dismissed */ }
  };

  const actions = data ? <View style={{ flexDirection: 'row' }}>
    <IconButton label={t('Share statement', 'विवरण पठाउनुहोस्')} onPress={share}><Share2 size={21} color={colors.ink}/></IconButton>
    {canEditContact(me, data.contact.kind) && <IconButton label={t('Edit contact', 'सम्पर्क सम्पादन')} onPress={() => router.push(`/contacts/edit?id=${data.contact.id}`)}><Pencil size={20} color={colors.ink}/></IconButton>}
  </View> : undefined;

  return <>
    <Header title={data?.contact.name ?? t('Statement', 'हिसाब विवरण')} subtitle={data ? kindName(data.contact.kind, t) : undefined} actions={actions}/>
    <Screen refreshing={query.isRefetching} onRefresh={() => query.refetch()}>
      <QueryView query={query}>
        {d => <>
          <Details data={d}/>
          <BalanceCard data={d}/>
          <QuickActions data={d}/>
          <Segmented<Tab> value={tab} onChange={setTab} options={[
            { value: 'unpaid', label: t('Unpaid', 'नतिरिएको') },
            { value: 'all', label: t('All', 'सबै') },
            { value: 'ledger', label: t('Ledger', 'खाता') },
          ]}/>
          {tab === 'unpaid' ? <Unpaid data={d}/> : tab === 'all' ? <AllTransactions data={d}/> : <Ledger rows={d.ledger}/>}
        </>}
      </QueryView>
    </Screen>
  </>;
}

function Details({ data }: { data: Statement }) {
  const { t, colors } = useApp();
  const c = data.contact;
  const call = () => { Linking.openURL(`tel:${dialable(c.phone ?? '')}`).catch(() => undefined); };
  if (!c.phone && !c.address && !c.pan && !c.email) return null;
  return <Card>
    {c.phone ? <Pressable accessibilityRole="button" accessibilityLabel={t(`Call ${c.phone}`, `${c.phone} मा फोन गर्नुहोस्`)} onPress={call}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44, opacity: pressed ? 0.6 : 1 })}>
      <Phone size={18} color={colors.link}/>
      <Txt weight="semibold" color={colors.link} numeric style={{ flex: 1 }}>{c.phone}</Txt>
      <Txt size="small" weight="semibold" color={colors.link}>{t('Call', 'फोन गर्नुहोस्')}</Txt>
    </Pressable> : null}
    {c.address ? <Pair label={t('Address', 'ठेगाना')} value={c.address}/> : null}
    {c.email ? <Pair label={t('Email', 'इमेल')} value={c.email}/> : null}
    {c.pan ? <Pair label="PAN" value={c.pan}/> : null}
    <Pair label={t('Credit days', 'उधारो दिन')} value={t(`${c.credit_days ?? 0} days`, `${c.credit_days ?? 0} दिन`)}/>
  </Card>;
}

function BalanceCard({ data }: { data: Statement }) {
  const { t, colors } = useApp();
  const tone = useDirectionColor();
  const d = direction(data.contact.kind, data.balance);
  const amount = Math.abs(Number(data.balance));
  const unallocated = Number(data.unallocated);
  const overdue = data.aging.filter(a => a.days_overdue > 0).reduce((s, a) => s + Number(a.amount), 0);
  return <Card>
    <Txt size="small" weight="semibold" color={colors.ink2}>{directionLabel(d, t)}</Txt>
    {d === 'settled'
      ? <Txt size="title" weight="bold" color={colors.muted}>{t('Nothing due either way', 'कसैको बाँकी छैन')}</Txt>
      : <Txt size="display" weight="bold" numeric color={tone(d)}>{npr(amount)}</Txt>}
    {overdue > 0 && <Txt size="small" color={colors.error}>{t(`${npr(overdue)} of it is past the due date`, `यसमध्ये ${npr(overdue)} भाका नाघेको`)}</Txt>}
    {unallocated > 0 && <>
      <Divider/>
      <Pair label={t('Advance not yet set against bills', 'बीजकमा मिलान नभएको अग्रिम')}><Txt size="small" weight="bold" numeric>{npr(unallocated)}</Txt></Pair>
    </>}
  </Card>;
}

function QuickActions({ data }: { data: Statement }) {
  const { t, me } = useApp();
  const kind = data.contact.kind;
  const buys = kind === 'customer' || kind === 'both';
  const sells = kind === 'supplier' || kind === 'both';
  const list: { title: string; href: string }[] = [];
  const id = data.contact.id;
  if (buys && can(me, 'receipt')) list.push({ title: kind === 'both' ? t('Record payment received', 'प्राप्त भुक्तानी लेख्नुहोस्') : t('Record payment', 'भुक्तानी लेख्नुहोस्'), href: `/new/receipt?contact=${id}` });
  if (sells && can(me, 'payment')) list.push({ title: kind === 'both' ? t('Record payment made', 'गरेको भुक्तानी लेख्नुहोस्') : t('Record payment', 'भुक्तानी लेख्नुहोस्'), href: `/new/payment?contact=${id}` });
  if (buys && can(me, 'sale')) list.push({ title: t('New sale', 'नयाँ बिक्री'), href: `/new/sale?contact=${id}` });
  // The regular who buys the same things each time: their last posted sale, again, at today's prices.
  const lastSale = data.documents.filter(d => d.kind === 'sale' && d.status === 'posted').sort((a, b) => b.date.localeCompare(a.date))[0];
  if (buys && can(me, 'sale') && lastSale) list.push({ title: t('Repeat last sale', 'पछिल्लो बिक्री दोहोर्‍याउनुहोस्'), href: `/new/sale?repeat=${lastSale.id}` });
  if (sells && can(me, 'purchase_bill')) list.push({ title: t('New supplier bill', 'नयाँ आपूर्तिकर्ता बीजक'), href: `/new/purchase_bill?contact=${id}` });
  const owesYou = direction(kind, data.balance) === 'they-owe';
  const oldest = [...data.aging].filter(a => a.days_overdue > 0).sort((a, b) => b.days_overdue - a.days_overdue)[0];
  if (!list.length && !owesYou) return null;
  const [first, ...rest] = list;
  return <View style={{ gap: space.sm }}>
    {first && <Button title={first.title} onPress={() => router.push(first.href)}/>}
    {owesYou && me.role !== 'Viewer' && <RemindButton name={data.contact.name} phone={data.contact.phone} amount={data.balance}
      number={data.aging.length === 1 ? data.aging[0].number : null} since={oldest?.due_date ?? null}/>}
    {rest.length > 0 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {rest.map(a => <Button key={a.href} variant="quiet" title={a.title} onPress={() => router.push(a.href)} style={{ flexGrow: 1, flexBasis: '45%' }}/>)}
    </View>}
  </View>;
}

function Unpaid({ data }: { data: Statement }) {
  const { t } = useApp();
  if (!data.aging.length) return <Empty title={t('No unpaid invoices', 'नतिरिएको बीजक छैन')}
    description={data.contact.kind === 'supplier' ? t('You have paid every bill from this supplier.', 'यस आपूर्तिकर्ताका सबै बीजक तिरिसकिएको छ।') : t('Every invoice for this customer is paid.', 'यस ग्राहकका सबै बीजकको भुक्तानी आएको छ।')}/>;
  return <View style={{ gap: space.md }}>
    <AgeBar rows={data.aging}/>
    <Card style={{ paddingVertical: space.xs }}>
      {data.aging.map((a, i) => <AgingRow key={a.id} row={a} last={i === data.aging.length - 1}/>)}
    </Card>
  </View>;
}

function AgingRow({ row, last }: { row: Aging; last: boolean }) {
  const { t } = useApp();
  const due = useDateLabel(row.due_date);
  const late = row.days_overdue > 0;
  return <Row title={row.number || t('Invoice', 'बीजक')} detail={t(`Due ${due}`, `भाका ${due}`)} right={npr(row.amount)}
    rightDetail={late ? t(`${row.days_overdue} days late`, `${row.days_overdue} दिन ढिलो`) : t('Not due yet', 'भाका बाँकी')}
    tone={late ? 'error' : undefined} last={last} onPress={() => router.push(`/documents/${row.id}`)}/>;
}

function AllTransactions({ data }: { data: Statement }) {
  const { t } = useApp();
  if (!data.documents.length) return <Empty title={t('No transactions yet', 'अहिलेसम्म कुनै कारोबार छैन')}
    description={t('Sales, bills and payments with this contact will show here.', 'यस सम्पर्कसँगका बिक्री, बीजक र भुक्तानी यहाँ देखिन्छन्।')}/>;
  return <DayBook docs={data.documents} showContact={false}/>;
}

function Ledger({ rows }: { rows: LedgerLine[] }) {
  const { t, colors } = useApp();
  const [count, setCount] = useState(LEDGER_PAGE);
  if (!rows.length) return <Empty title={t('No ledger entries', 'खाता प्रविष्टि छैन')} description={t('Posted transactions will appear here.', 'प्रविष्ट कारोबार यहाँ देखिन्छ।')}/>;
  const newestFirst = [...rows].reverse();
  const shown = newestFirst.slice(0, count);
  return <View style={{ gap: space.sm }}>
    <Notice>{t('Newest first. The figure on the right is the balance after each entry.', 'नयाँ पहिले। दायाँको रकम हरेक प्रविष्टिपछिको बाँकी हो।')}</Notice>
    <Card style={{ paddingVertical: space.xs }}>
      {shown.map((x, i) => <LedgerRow key={i} line={x} last={i === shown.length - 1}/>)}
    </Card>
    {count < newestFirst.length && <Button variant="quiet" title={t(`Show older entries (${newestFirst.length - count} more)`, `पुराना प्रविष्टि देखाउनुहोस् (अरू ${newestFirst.length - count})`)} onPress={() => setCount(count + LEDGER_PAGE)}/>}
    <Txt size="tiny" color={colors.muted} center>{t(`${shown.length} of ${rows.length} entries`, `${rows.length} मध्ये ${shown.length} प्रविष्टि`)}</Txt>
  </View>;
}

function LedgerRow({ line, last }: { line: LedgerLine; last: boolean }) {
  const { t } = useApp();
  const day = useDateLabel(line.date);
  const debit = Number(line.debit);
  const moved = debit > 0 ? t(`Debit ${npr(line.debit)}`, `डेबिट ${npr(line.debit)}`) : t(`Credit ${npr(line.credit)}`, `क्रेडिट ${npr(line.credit)}`);
  return <Row title={line.description || t('Entry', 'प्रविष्टि')} detail={`${day}\n${moved}`} right={npr(line.balance)} rightDetail={t('balance', 'बाँकी')} last={last}
    onPress={line.document_id ? () => router.push(`/documents/${line.document_id}`) : undefined}/>;
}
