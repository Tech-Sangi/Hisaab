import { View } from 'react-native';
import { router } from 'expo-router';
import { Clock, FilePen, HandCoins, Plus } from 'lucide-react-native';
import type { Aging, Doc } from '../../lib/api';
import { npr } from '../../lib/format';
import { can, kindLabel } from '../../lib/kinds';
import { useApp, useData } from '../../lib/session';
import { DocRow, draftTotal } from '../../ui/docs';
import { Card, Empty, QueryView, Screen, SectionTitle } from '../../ui/kit';
import { space } from '../../ui/theme';
import { HomeHeader } from './HomeHeader';
import { NeedsYou, type Task } from './NeedsYou';
import { useNotices } from './notices';
import { HeroCard, lastSevenDays } from './parts';
import { OutboxBanner } from '../outbox/OutboxBanner';
import { UpdateBanner } from '../updates/updates';

/* Sales / billing staff: the counter. Ring up a sale, take a payment, finish drafts, chase late customers. */
export function SalesHome() {
  const { me, t, colors } = useApp();
  const docs = useData<Doc[]>('/documents?kind=sale,receipt&limit=200');
  const aging = useData<Aging[]>('/reports/aging?kind=sale');
  const notices = useNotices();
  const refresh = () => { docs.refetch(); aging.refetch(); notices.refetch(); };

  const owed = (aging.data ?? []).reduce((s, r) => s + Number(r.amount), 0);
  const lateRows = (aging.data ?? []).filter(r => r.days_overdue > 0);
  const late = lateRows.reduce((s, r) => s + Number(r.amount), 0);

  const tasks: Task[] = [];
  const byContact = new Map<string, { id: string; name: string; amount: number; count: number; oldest: number }>();
  for (const r of lateRows) {
    const c = byContact.get(r.contact_id) ?? { id: r.contact_id, name: r.contact_name ?? t('Unknown customer', 'अज्ञात ग्राहक'), amount: 0, count: 0, oldest: 0 };
    c.amount += Number(r.amount); c.count += 1; c.oldest = Math.max(c.oldest, r.days_overdue);
    byContact.set(r.contact_id, c);
  }
  for (const p of byContact.values()) tasks.push({ key: `late-${p.id}`, urgency: 'late', icon: Clock, title: p.name, rank: p.amount,
    detail: p.count === 1 ? t(`${p.oldest} days late`, `${p.oldest} दिन ढिला`) : t(`${p.oldest} days late, ${p.count} bills`, `${p.count} बिल, सबैभन्दा पुरानो ${p.oldest} दिन ढिला`),
    amount: npr(p.amount), href: `/contacts/${p.id}` });
  for (const d of (docs.data ?? []).filter(x => x.status === 'draft')) tasks.push({ key: `draft-${d.id}`, urgency: 'todo', icon: FilePen, rank: 0,
    title: d.contact_name || t(...(kindLabel[d.kind] ?? [d.kind, d.kind])), detail: t('Draft, not in the books yet', 'मस्यौदा, अझै हिसाबमा छैन'),
    amount: npr(draftTotal(d.payload as Record<string, unknown>)), href: `/documents/${d.id}` });

  const actions = [
    ...(can(me, 'sale') ? [{ title: t('New sale', 'नयाँ बिक्री'), primary: true, icon: <Plus size={20} color="#0f2a1e"/>, onPress: () => router.push('/new/sale') }] : []),
    ...(can(me, 'receipt') ? [{ title: t('Payment in', 'रकम प्राप्त'), icon: <HandCoins size={18} color={colors.onForest}/>, onPress: () => router.push('/new/receipt') }] : []),
  ];

  return <>
    <HomeHeader/>
    <Screen refreshing={docs.isRefetching || aging.isRefetching} onRefresh={refresh}>
      <QueryView query={docs} loading={<HeroCard label={t('Sold at the counter today', 'आज काउन्टरमा बिक्री')} valueText="…"/>}>{list => {
        const today = list.filter(d => d.date === me.today && d.status === 'posted');
        const sales = today.filter(d => d.kind === 'sale');
        const receipts = today.filter(d => d.kind === 'receipt');
        const sold = sales.reduce((s, d) => s + Number(d.total), 0);
        const received = receipts.reduce((s, d) => s + Number(d.total), 0);
        const detail = !sales.length && !receipts.length ? t('No bills posted today yet.', 'आज कुनै बिल प्रविष्ट भएको छैन।')
          : t(`${sales.length} ${sales.length === 1 ? 'invoice' : 'invoices'}, ${npr(received)} taken in customer payments.`, `${sales.length} बीजक, ग्राहक भुक्तानीबाट ${npr(received)}।`);
        const posted = list.filter(d => d.kind === 'sale' && d.status === 'posted');
        const week = lastSevenDays(me.today, date => posted.filter(d => d.date === date).reduce((s, d) => s + Number(d.total), 0));
        return <HeroCard label={t('Sold at the counter today', 'आज काउन्टरमा बिक्री')} value={sold} detail={detail} actions={actions} week={week}
          tiles={aging.data ? [
            { label: t('Owed to you', 'पाउनुपर्ने'), value: npr(Math.round(owed)), onPress: () => router.push('/bills?filter=due') },
            { label: t('Overdue', 'भाका नाघेको'), value: npr(Math.round(late)), onPress: () => router.push('/bills?filter=overdue') },
          ] : undefined}/>;
      }}</QueryView>
      <OutboxBanner/>
      <UpdateBanner/>

      <NeedsYou tasks={tasks}/>

      {docs.data && (() => {
        const today = docs.data.filter(d => d.date === me.today && d.status === 'posted').slice(0, 8);
        return <>
          <SectionTitle title={t("Today's bills", 'आजका बिल')} action={t('All bills', 'सबै बिल')} onAction={() => router.push('/bills')}/>
          <Card style={{ paddingVertical: space.xs }}>
            {!today.length ? <Empty title={t('No bills yet today', 'आज बिल छैन')} description={t('Sales and payments you post today are listed here.', 'आज प्रविष्ट गरेका बिक्री र भुक्तानी यहाँ देखिन्छन्।')}/>
              : <View>{today.map((d, i) => <DocRow key={d.id} doc={d} last={i === today.length - 1}/>)}</View>}
          </Card>
        </>;
      })()}
    </Screen>
  </>;
}
