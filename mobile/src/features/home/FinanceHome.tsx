import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Clock, HandCoins, PackageMinus, Plus, Sparkles, Truck } from 'lucide-react-native';
import type { Summary } from '../../lib/api';
import { addDays, npr, num } from '../../lib/format';
import { can } from '../../lib/kinds';
import { useApp, useData } from '../../lib/session';
import { Button, Card, Notice, QueryView, Screen, SectionTitle, Segmented, Skeleton, Txt } from '../../ui/kit';
import { space } from '../../ui/theme';
import { SalesCostChart } from './chart';
import { HomeHeader } from './HomeHeader';
import { useNotices } from './notices';
import { HeroCard, Line, lastSevenDays } from './parts';
import { NeedsYou, type Task } from './NeedsYou';
import { OutboxBanner } from '../outbox/OutboxBanner';
import { UpdateBanner } from '../updates/updates';

function lastMonth(today: string) {
  const first = today.slice(0, 8) + '01';
  const end = addDays(first, -1);
  return { start: end.slice(0, 8) + '01', end };
}

/* Owner, Accountant and Viewer: where the money is today and what to chase next. */
export function FinanceHome() {
  const { me, t, colors } = useApp();
  const [period, setPeriod] = useState<'current' | 'previous'>('current');
  const prior = lastMonth(me.today);
  const now = useData<Summary>('/reports/summary');
  const before = useData<Summary>(`/reports/summary?start=${prior.start}&end=${prior.end}`, period === 'previous');
  const notices = useNotices();
  const flow = period === 'current' ? now : before;
  const refresh = () => { now.refetch(); notices.refetch(); if (period === 'previous') before.refetch(); };
  return <>
    <HomeHeader/>
    <Screen refreshing={now.isRefetching} onRefresh={refresh}>
      <QueryView query={now} loading={<><HeroCard label={t("Today's takings: cash and bank received", 'आजको आम्दानी: नगद र बैंकमा प्राप्त')} valueText="…"/><Skeleton rows={4}/></>}>{data => <>
        <Today data={data}/>
        <OutboxBanner/>
        <UpdateBanner/>
        <Tasks data={data}/>
        <Galla data={data}/>
      </>}</QueryView>

      <SectionTitle title={t('Sales and cost of goods', 'बिक्री र सामानको लागत')} action={t('Profit and loss', 'नाफा नोक्सान')} onAction={() => router.push('/reports/profit')}/>
      <Card>
        <Segmented value={period} onChange={setPeriod} label={t('Period', 'अवधि')}
          options={[{ value: 'current', label: t('This month', 'यो महिना') }, { value: 'previous', label: t('Last month', 'गत महिना') }]}/>
        <QueryView query={flow} loading={<Skeleton rows={1}/>}>{data => {
          const sales = Number(data.sales), gross = Number(data.gross_profit);
          const share = sales ? Math.round((gross / sales) * 100) : 0;
          return <View style={{ gap: space.sm }}>
            {sales !== 0 && <Txt color={colors.ink2}>
              {t(`Sold ${npr(sales)}. After the cost of those goods, ${npr(gross)} is left (${share}% of sales).`,
                `${npr(sales)} बिक्री। सामानको लागत घटाएपछि ${npr(gross)} बाँकी (बिक्रीको ${share}%)।`)}
            </Txt>}
            <SalesCostChart history={data.history} start={data.period.start} end={data.period.end}/>
          </View>;
        }}</QueryView>
      </Card>

      {now.data && !(now.data.checks.journal_balanced && now.data.checks.inventory_reconciled) &&
        <Notice tone="warning">{t('Books and stock do not reconcile. Ask your accountant to check the trial balance.', 'लेखा र मौज्दात मिलेको छैन। लेखापाललाई जाँच गर्न भन्नुहोस्।')}</Notice>}

      <Card onPress={() => router.push('/insights')} accessibilityLabel={t('Business insights: what your records suggest you look at next', 'व्यवसायको अन्तर्दृष्टि: अब के हेर्ने')}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Sparkles size={20} color={colors.link}/>
          <View style={{ flex: 1 }}>
            <Txt weight="semibold">{t('Business insights', 'व्यवसायको अन्तर्दृष्टि')}</Txt>
            <Txt size="small" color={colors.muted}>{t('What your records suggest you look at next, and answers to your questions.', 'कारोबारले अब के हेर्न सुझाउँछ, र तपाईंका प्रश्नको उत्तर।')}</Txt>
          </View>
        </View>
      </Card>
    </Screen>
  </>;
}

function Today({ data }: { data: Summary }) {
  const { me, t, colors } = useApp();
  const day = data.history.find(h => h.date === me.today);
  const collected = Number(day?.cash_in ?? 0), sold = Number(day?.sales ?? 0), out = Number(day?.cash_out ?? 0);
  const detail = !collected && !sold && !out ? t('Nothing posted today yet.', 'आज केही प्रविष्ट भएको छैन।')
    : t(`Sold ${npr(sold)} today. Paid out ${npr(out)}.`, `आज ${npr(sold)} बिक्री। ${npr(out)} तिरियो।`);
  const actions = [
    ...(can(me, 'sale') ? [{ title: t('New sale', 'नयाँ बिक्री'), primary: true, icon: <Plus size={20} color="#0f2a1e"/>, onPress: () => router.push('/new/sale') }] : []),
    ...(can(me, 'receipt') ? [{ title: t('Payment in', 'रकम प्राप्त'), icon: <HandCoins size={18} color={colors.onForest}/>, onPress: () => router.push('/new/receipt') }] : []),
  ];
  const byDate = new Map(data.history.map(h => [h.date, Number(h.cash_in)]));
  const week = lastSevenDays(me.today, date => byDate.get(date) ?? 0);
  return <HeroCard label={t("Today's takings: cash and bank received", 'आजको आम्दानी: नगद र बैंकमा प्राप्त')} value={collected} detail={detail} actions={actions} week={week}
    tiles={[
      { label: t('Owed to you', 'पाउनुपर्ने'), value: npr(Math.round(Math.max(Number(data.receivables), 0))), onPress: () => router.push('/reports/receivables') },
      { label: t('Overdue', 'भाका नाघेको'), value: npr(Math.round(Number(data.overdue))), onPress: () => router.push('/bills?filter=overdue') },
    ]}/>;
}

/* Late customers, bills to pay this week and stock running out, ranked into one list. */
function Tasks({ data }: { data: Summary }) {
  const { t } = useApp();
  const tasks: Task[] = [];
  const people = new Map<string, { id: string; name: string; amount: number; count: number; oldest: number }>();
  for (const r of data.collections.filter(c => c.days_overdue > 0)) {
    const key = r.contact_id ?? r.id;
    const c = people.get(key) ?? { id: r.contact_id ?? '', name: r.contact_name ?? t('Unknown customer', 'अज्ञात ग्राहक'), amount: 0, count: 0, oldest: 0 };
    c.amount += Number(r.amount); c.count += 1; c.oldest = Math.max(c.oldest, r.days_overdue);
    people.set(key, c);
  }
  for (const [key, p] of people) tasks.push({ key: `late-${key}`, urgency: 'late', icon: Clock, title: p.name, rank: p.amount, amount: npr(p.amount),
    detail: p.count === 1 ? t(`${p.oldest} days late`, `${p.oldest} दिन ढिला`) : t(`${p.oldest} days late, ${p.count} bills`, `${p.count} बिल, सबैभन्दा पुरानो ${p.oldest} दिन ढिला`),
    href: p.id ? `/contacts/${p.id}` : '/reports/receivables' });
  const week = addDays(data.as_of, 7);
  for (const d of data.supplier_dues.filter(x => x.days_overdue > 0 || x.due_date <= week)) tasks.push({ key: `pay-${d.id}`, urgency: d.days_overdue > 0 ? 'late' : 'soon', icon: Truck,
    title: d.contact_name ?? t('Unknown supplier', 'अज्ञात आपूर्तिकर्ता'), rank: Number(d.amount) / 10, amount: npr(d.amount),
    detail: d.days_overdue > 0 ? t(`You owe, ${d.days_overdue} days late`, `तिर्न ${d.days_overdue} दिन ढिला`) : t(`You owe, due ${d.due_date === data.as_of ? 'today' : 'this week'}`, 'यो हप्ता तिर्नुपर्ने'),
    href: `/documents/${d.id}` });
  for (const x of data.stock_alerts) tasks.push({ key: `stock-${x.id}`, urgency: Number(x.quantity) <= 0 ? 'late' : 'soon', icon: PackageMinus, title: x.name, rank: 0,
    detail: Number(x.quantity) <= 0 ? t('Out of stock', 'मौज्दात सकियो') : t(`${num(x.quantity)} ${x.unit} left, reorder at ${num(x.reorder_level)}`, `${num(x.quantity)} ${x.unit} बाँकी, न्यूनतम ${num(x.reorder_level)}`),
    href: `/products/${x.id}` });
  return <NeedsYou tasks={tasks} seeAll={{ label: t('Who owes you', 'कसले तिर्नुपर्ने'), href: '/reports/receivables' }}/>;
}

function Galla({ data }: { data: Summary }) {
  const { me, t, colors } = useApp();
  const hand = Number(data.cash_in_hand);
  return <Card>
    <Txt size="small" weight="semibold" color={colors.muted}>{t('In the galla and bank now', 'अहिले गल्ला र बैंकमा')}</Txt>
    <Txt size="display" weight="heavy" numeric>{npr(data.cash)}</Txt>
    <Line label={t('Cash in hand', 'हातमा नगद')} value={npr(hand)} tone={hand < 0 ? 'error' : undefined}/>
    <Line label={t('QR, bank and cheque', 'QR, बैंक र चेक')} hint={t('From payments recorded in Hisaab', 'हिसाबमा लेखिएका भुक्तानीबाट')} value={npr(data.bank)}/>
    {hand < 0 && <Notice tone="warning">{t('Cash in hand is below zero. A payment was probably recorded as cash when it went from the bank. Check today\'s payments.', 'हातमा नगद शून्यभन्दा कम छ। बैंकबाट गएको भुक्तानी नगदमा लेखिएको हुन सक्छ। आजका भुक्तानी जाँच्नुहोस्।')}</Notice>}
    {can(me, 'payment') && <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.xs }}>
      {can(me, 'payment') && <Button small variant="quiet" style={{ flex: 1 }} title={t('Pay a supplier', 'आपूर्तिकर्तालाई भुक्तानी')} onPress={() => router.push('/new/payment')}/>}
    </View>}
  </Card>;
}
