import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { ArrowDownLeft, ArrowUpRight, Sparkles } from 'lucide-react-native';
import type { Summary } from '../../lib/api';
import { addDays, npr, num } from '../../lib/format';
import { can } from '../../lib/kinds';
import { useApp, useData } from '../../lib/session';
import { Button, Card, Empty, Notice, QueryView, Row, Screen, SectionTitle, Segmented, Skeleton, Txt, useDateLabel } from '../../ui/kit';
import { space } from '../../ui/theme';
import { SalesCostChart } from './chart';
import { HomeHeader } from './HomeHeader';
import { useNotices } from './notices';
import { Line, TakingsStrip } from './parts';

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
      <QueryView query={now} loading={<Skeleton rows={5}/>}>{data => <>
        <Today data={data}/>
        <Galla data={data}/>
        <Collect data={data}/>
        <Suppliers data={data}/>
        <LowStock data={data}/>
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
          <Sparkles size={20} color={colors.forest}/>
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
  const { me, t } = useApp();
  const day = data.history.find(h => h.date === me.today);
  const collected = Number(day?.cash_in ?? 0), sold = Number(day?.sales ?? 0), out = Number(day?.cash_out ?? 0);
  const detail = !collected && !sold && !out ? t('Nothing posted today yet.', 'आज केही प्रविष्ट भएको छैन।')
    : t(`Sold ${npr(sold)} today. Paid out ${npr(out)}.`, `आज ${npr(sold)} बिक्री। ${npr(out)} तिरियो।`);
  return <TakingsStrip label={t("Today's takings: cash and bank received", 'आजको आम्दानी: नगद र बैंकमा प्राप्त')} value={collected} detail={detail}/>;
}

function Galla({ data }: { data: Summary }) {
  const { me, t, colors } = useApp();
  const hand = Number(data.cash_in_hand);
  return <Card>
    <Txt size="small" weight="semibold" color={colors.muted}>{t('In the galla and bank now', 'अहिले गल्ला र बैंकमा')}</Txt>
    <Txt size="title" weight="bold" numeric>{npr(data.cash)}</Txt>
    <Line label={t('Cash in hand', 'हातमा नगद')} value={npr(hand)} tone={hand < 0 ? 'error' : undefined}/>
    <Line label={t('QR, bank and cheque', 'QR, बैंक र चेक')} hint={t('From payments recorded in Hisaab', 'हिसाबमा लेखिएका भुक्तानीबाट')} value={npr(data.bank)}/>
    {hand < 0 && <Notice tone="warning">{t('Cash in hand is below zero. A payment was probably recorded as cash when it went from the bank. Check today\'s payments.', 'हातमा नगद शून्यभन्दा कम छ। बैंकबाट गएको भुक्तानी नगदमा लेखिएको हुन सक्छ। आजका भुक्तानी जाँच्नुहोस्।')}</Notice>}
    {(can(me, 'receipt') || can(me, 'payment')) && <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.xs }}>
      {can(me, 'receipt') && <Button small variant="quiet" style={{ flex: 1 }} icon={<ArrowDownLeft size={16} color={colors.ink}/>} title={t('Record receipt', 'प्राप्ति लेख्नुहोस्')} onPress={() => router.push('/new/receipt')}/>}
      {can(me, 'payment') && <Button small variant="quiet" style={{ flex: 1 }} icon={<ArrowUpRight size={16} color={colors.ink}/>} title={t('Record payment', 'भुक्तानी लेख्नुहोस्')} onPress={() => router.push('/new/payment')}/>}
    </View>}
  </Card>;
}

function Collect({ data }: { data: Summary }) {
  const { t, colors } = useApp();
  const queue = [...data.collections].sort((a, b) => b.days_overdue - a.days_overdue || Number(b.amount) - Number(a.amount)).slice(0, 6);
  const late = data.collections.filter(c => c.days_overdue > 0);
  const people = new Set(late.map(c => c.contact_id)).size;
  const oldest = late.length ? Math.max(...late.map(c => c.days_overdue)) : 0;
  return <>
    <SectionTitle title={t('Owed to you', 'तपाईंले पाउनुपर्ने')} action={data.collections.length ? t('See all', 'सबै हेर्नुहोस्') : undefined} onAction={() => router.push('/reports/receivables')}/>
    <Card>
      {!queue.length ? <Empty title={t('Every invoice is paid', 'सबै बीजकको भुक्तानी भयो')} description={t('Credit sales show up here until they are paid.', 'उधारो बिक्री भुक्तानी नभएसम्म यहाँ देखिन्छ।')}/> : <>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <Txt size="title" weight="bold" numeric>{npr(Math.max(Number(data.receivables), 0))}</Txt>
          {Number(data.overdue) > 0 && <Txt size="small" weight="semibold" numeric color={colors.error}>{t(`${npr(data.overdue)} overdue`, `${npr(data.overdue)} भाका नाघेको`)}</Txt>}
        </View>
        {late.length > 0 && <Txt size="small" color={colors.ink2}>
          {t(`Call ${people === 1 ? 'this customer' : `these ${people} customers`} first: ${late.length} ${late.length === 1 ? 'invoice is' : 'invoices are'} late, the oldest by ${oldest} days.`,
            `पहिले ${people} ग्राहकलाई सम्पर्क गर्नुहोस्: ${late.length} बीजक ढिला, सबैभन्दा पुरानो ${oldest} दिन।`)}
        </Txt>}
        <View>{queue.map((row, i) => <Row key={row.id} last={i === queue.length - 1}
          title={row.contact_name ?? t('Unknown customer', 'अज्ञात ग्राहक')}
          detail={`${row.number}, ${row.days_overdue ? t(`${row.days_overdue} days late`, `${row.days_overdue} दिन ढिला`) : t('not due yet', 'भाका बाँकी')}`}
          right={npr(row.amount)} tone={row.days_overdue ? 'error' : undefined}
          onPress={() => router.push(`/documents/${row.id}`)}/>)}</View>
      </>}
    </Card>
  </>;
}

function useDue(date: string) {
  const { t } = useApp();
  const label = useDateLabel(date, false);
  return t(`due ${label}`, `भाका ${label}`);
}

function Suppliers({ data }: { data: Summary }) {
  const { t, colors } = useApp();
  const dues = [...data.supplier_dues].sort((a, b) => a.due_date.localeCompare(b.due_date)).slice(0, 4);
  return <>
    <SectionTitle title={t('You owe suppliers', 'आपूर्तिकर्तालाई तिर्नुपर्ने')} action={data.supplier_dues.length ? t('See all', 'सबै हेर्नुहोस्') : undefined} onAction={() => router.push('/reports/payables')}/>
    <Card>
      {!dues.length ? <Txt color={colors.muted}>{t('Nothing owed to suppliers right now.', 'अहिले आपूर्तिकर्तालाई तिर्न बाँकी छैन।')}</Txt> : <>
        <Line label={t('Due within 7 days', '७ दिनभित्र तिर्नुपर्ने')} value={npr(data.upcoming_dues)} tone={Number(data.upcoming_dues) > Number(data.cash) ? 'error' : undefined}
          hint={Number(data.upcoming_dues) > Number(data.cash) ? t('More than you have in cash and bank now.', 'अहिलेको नगद र बैंकभन्दा बढी।') : t(`Of ${npr(data.payables)} owed in all`, `जम्मा ${npr(data.payables)} मध्ये`)}/>
        <View>{dues.map((d, i) => <SupplierRow key={d.id} row={d} last={i === dues.length - 1}/>)}</View>
      </>}
    </Card>
  </>;
}

function SupplierRow({ row, last }: { row: Summary['supplier_dues'][number]; last: boolean }) {
  const { t } = useApp();
  const due = useDue(row.due_date);
  return <Row last={last} title={row.contact_name ?? t('Unknown supplier', 'अज्ञात आपूर्तिकर्ता')}
    detail={`${row.number}, ${row.days_overdue ? t(`${row.days_overdue} days late`, `${row.days_overdue} दिन ढिला`) : due}`}
    right={npr(row.amount)} tone={row.days_overdue ? 'error' : undefined} onPress={() => router.push(`/documents/${row.id}`)}/>;
}

function LowStock({ data }: { data: Summary }) {
  const { t, colors } = useApp();
  const alerts = [...data.stock_alerts].sort((a, b) => Number(a.quantity) / Math.max(Number(a.reorder_level), 1) - Number(b.quantity) / Math.max(Number(b.reorder_level), 1));
  return <>
    <SectionTitle title={t('Reorder soon', 'छिट्टै अर्डर गर्नुहोस्')} action={t('Stock', 'मौज्दात')} onAction={() => router.push('/stock')}/>
    <Card>
      {!alerts.length ? <Txt color={colors.muted}>{t('Every product is above its reorder level.', 'सबै वस्तु न्यूनतम मौज्दातभन्दा माथि छन्।')}</Txt>
        : <View>{alerts.slice(0, 5).map((x, i) => <Row key={x.id} last={i === Math.min(alerts.length, 5) - 1} title={x.name}
            detail={t(`Reorder level ${num(x.reorder_level)} ${x.unit}`, `न्यूनतम तह ${num(x.reorder_level)} ${x.unit}`)}
            right={`${num(x.quantity)} ${x.unit}`} rightDetail={t('left', 'बाँकी')} tone={Number(x.quantity) <= 0 ? 'error' : 'warning'}
            onPress={() => router.push(`/products/${x.id}`)}/>)}
          {alerts.length > 5 && <Txt size="small" color={colors.muted}>{t(`${alerts.length - 5} more on the Stock tab.`, `थप ${alerts.length - 5} मौज्दात ट्याबमा।`)}</Txt>}
        </View>}
    </Card>
  </>;
}
