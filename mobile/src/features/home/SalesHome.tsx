import { View } from 'react-native';
import { router } from 'expo-router';
import { HandCoins, Plus } from 'lucide-react-native';
import type { Aging, Doc } from '../../lib/api';
import { npr } from '../../lib/format';
import { can } from '../../lib/kinds';
import { useApp, useData } from '../../lib/session';
import { DocRow } from '../../ui/docs';
import { Button, Card, Empty, QueryView, Row, Screen, SectionTitle, Skeleton, Txt } from '../../ui/kit';
import { space } from '../../ui/theme';
import { HomeHeader } from './HomeHeader';
import { useNotices } from './notices';
import { TakingsStrip } from './parts';

/* Sales / billing staff: the counter. Ring up a sale, take a payment, finish drafts, chase late customers. */
export function SalesHome() {
  const { me, t, colors } = useApp();
  const docs = useData<Doc[]>('/documents?kind=sale,receipt&limit=200');
  const aging = useData<Aging[]>('/reports/aging?kind=sale');
  const notices = useNotices();
  const refresh = () => { docs.refetch(); aging.refetch(); notices.refetch(); };
  return <>
    <HomeHeader/>
    <Screen refreshing={docs.isRefetching || aging.isRefetching} onRefresh={refresh}>
      <QueryView query={docs} loading={<Skeleton rows={2}/>}>{list => {
        const today = list.filter(d => d.date === me.today && d.status === 'posted');
        const sales = today.filter(d => d.kind === 'sale');
        const receipts = today.filter(d => d.kind === 'receipt');
        const sold = sales.reduce((s, d) => s + Number(d.total), 0);
        const received = receipts.reduce((s, d) => s + Number(d.total), 0);
        const detail = !sales.length && !receipts.length ? t('No bills posted today yet.', 'आज कुनै बिल प्रविष्ट भएको छैन।')
          : t(`${sales.length} ${sales.length === 1 ? 'invoice' : 'invoices'}. ${npr(received)} taken in customer payments.`, `${sales.length} बीजक। ग्राहक भुक्तानीबाट ${npr(received)} प्राप्त।`);
        return <TakingsStrip label={t('Sold at the counter today', 'आज काउन्टरमा बिक्री')} value={sold} detail={detail}/>;
      }}</QueryView>

      {(can(me, 'sale') || can(me, 'receipt')) && <View style={{ gap: space.sm }}>
        {can(me, 'sale') && <Button title={t('New sale', 'नयाँ बिक्री')} icon={<Plus size={20} color={colors.onForest}/>} style={{ minHeight: 60 }} onPress={() => router.push('/new/sale')}/>}
        {can(me, 'receipt') && <Button variant="quiet" title={t('Payment received', 'भुक्तानी प्राप्त')} icon={<HandCoins size={18} color={colors.ink}/>} onPress={() => router.push('/new/receipt')}/>}
      </View>}

      {docs.data && (() => {
        const drafts = docs.data.filter(d => d.status === 'draft').slice(0, 5);
        if (!drafts.length) return null;
        return <>
          <SectionTitle title={t('Drafts waiting to post', 'प्रविष्ट गर्न बाँकी मस्यौदा')}/>
          <Card>
            <Txt size="small" color={colors.muted}>{t('A draft is not in the books until you post it.', 'मस्यौदा प्रविष्ट नगरेसम्म हिसाबमा पर्दैन।')}</Txt>
            <View>{drafts.map((d, i) => <DocRow key={d.id} doc={d} last={i === drafts.length - 1}/>)}</View>
          </Card>
        </>;
      })()}

      <SectionTitle title={t('Customers with late payments', 'भुक्तानी ढिला भएका ग्राहक')}/>
      <Card>
        <QueryView query={aging} loading={<Skeleton rows={2}/>}>{rows => {
          const late = rows.filter(r => r.days_overdue > 0);
          const byContact = new Map<string, { id: string; name: string; amount: number; count: number; oldest: number }>();
          for (const r of late) {
            const c = byContact.get(r.contact_id) ?? { id: r.contact_id, name: r.contact_name ?? t('Unknown customer', 'अज्ञात ग्राहक'), amount: 0, count: 0, oldest: 0 };
            c.amount += Number(r.amount); c.count += 1; c.oldest = Math.max(c.oldest, r.days_overdue);
            byContact.set(r.contact_id, c);
          }
          const people = [...byContact.values()].sort((a, b) => b.amount - a.amount).slice(0, 6);
          if (!people.length) return <Txt color={colors.muted}>{t('No customer is late with a payment. Credit sales show here once they pass their due date.', 'कुनै ग्राहकको भुक्तानी ढिला छैन। उधारो बिक्रीको भाका नाघेपछि यहाँ देखिन्छ।')}</Txt>;
          return <View>{people.map((p, i) => <Row key={p.id} last={i === people.length - 1} title={p.name}
            detail={t(`${p.count} ${p.count === 1 ? 'invoice' : 'invoices'}, oldest ${p.oldest} days late`, `${p.count} बीजक, सबैभन्दा पुरानो ${p.oldest} दिन ढिला`)}
            right={npr(p.amount)} tone="error" onPress={() => router.push(`/contacts/${p.id}`)}/>)}</View>;
        }}</QueryView>
      </Card>

      {docs.data && (() => {
        const today = docs.data.filter(d => d.date === me.today && d.status === 'posted').slice(0, 8);
        return <>
          <SectionTitle title={t("Today's bills", 'आजका बिल')} action={t('All bills', 'सबै बिल')} onAction={() => router.push('/bills')}/>
          <Card>
            {!today.length ? <Empty title={t('No bills yet today', 'आज बिल छैन')} description={t('Sales and payments you post today are listed here.', 'आज प्रविष्ट गरेका बिक्री र भुक्तानी यहाँ देखिन्छ।')}/>
              : <View>{today.map((d, i) => <DocRow key={d.id} doc={d} last={i === today.length - 1}/>)}</View>}
          </Card>
        </>;
      })()}
    </Screen>
  </>;
}
