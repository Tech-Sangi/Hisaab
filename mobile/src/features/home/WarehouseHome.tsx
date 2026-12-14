import { View } from 'react-native';
import { router } from 'expo-router';
import { ArrowLeftRight, PackagePlus } from 'lucide-react-native';
import type { Doc, Stock } from '../../lib/api';
import { num } from '../../lib/format';
import { can, kindLabel } from '../../lib/kinds';
import { useApp, useData } from '../../lib/session';
import { Button, Card, Empty, QueryView, Row, Screen, SectionTitle, Skeleton, Txt, useDateLabel } from '../../ui/kit';
import { space } from '../../ui/theme';
import { HomeHeader } from './HomeHeader';
import { useNotices } from './notices';

/* Warehouse staff: what is running low, and the goods that came in or moved lately. No money. */
export function WarehouseHome() {
  const { me, t, colors } = useApp();
  const stock = useData<Stock[]>('/stock');
  const moves = useData<Doc[]>('/documents?kind=goods_receipt,transfer&limit=10');
  const notices = useNotices();
  const refresh = () => { stock.refetch(); moves.refetch(); notices.refetch(); };
  const canReceive = can(me, 'goods_receipt'), canTransfer = can(me, 'transfer');
  return <>
    <HomeHeader/>
    <Screen refreshing={stock.isRefetching || moves.isRefetching} onRefresh={refresh}>
      {(canReceive || canTransfer) && <View style={{ gap: space.sm }}>
        {canReceive && <Button title={t('Receive goods', 'सामान प्राप्ति')} icon={<PackagePlus size={20} color={colors.onForest}/>} style={{ minHeight: 60 }} onPress={() => router.push('/new/goods_receipt')}/>}
        {canTransfer && <Button variant={canReceive ? 'quiet' : 'primary'} title={t('Move stock to another warehouse', 'अर्को गोदाममा सामान सार्नुहोस्')} icon={<ArrowLeftRight size={18} color={canReceive ? colors.ink : colors.onForest}/>} onPress={() => router.push('/new/transfer')}/>}
      </View>}

      <SectionTitle title={t('Running low', 'कम हुँदै गएको')} action={t('Stock', 'मौज्दात')} onAction={() => router.push('/stock')}/>
      <Card>
        <QueryView query={stock} loading={<Skeleton rows={2}/>}>{rows => {
          const low = rows.filter(r => r.low_stock).sort((a, b) => Number(a.quantity) / Math.max(Number(a.reorder_level), 1) - Number(b.quantity) / Math.max(Number(b.reorder_level), 1));
          if (!low.length) return <Txt color={colors.muted}>{t('Every product is above its reorder level.', 'सबै वस्तु न्यूनतम मौज्दातभन्दा माथि छन्।')}</Txt>;
          const shown = low.slice(0, 8);
          return <View>
            {shown.map((x, i) => <Row key={x.id} last={i === shown.length - 1} title={x.name}
              detail={me.warehouses.length > 1 ? `${x.warehouse}, ${t(`reorder at ${num(x.reorder_level)}`, `न्यूनतम ${num(x.reorder_level)}`)}` : t(`Reorder at ${num(x.reorder_level)} ${x.unit}`, `न्यूनतम तह ${num(x.reorder_level)} ${x.unit}`)}
              right={`${num(x.quantity)} ${x.unit}`} rightDetail={t('left', 'बाँकी')} tone={Number(x.quantity) <= 0 ? 'error' : 'warning'}
              onPress={() => router.push(`/products/${x.product_id}`)}/>)}
            {low.length > shown.length && <Txt size="small" color={colors.muted}>{t(`${low.length - shown.length} more on the Stock tab.`, `थप ${low.length - shown.length} मौज्दात ट्याबमा।`)}</Txt>}
          </View>;
        }}</QueryView>
      </Card>

      <SectionTitle title={t('Goods received and moved', 'प्राप्त र सारिएको सामान')}/>
      <Card>
        <QueryView query={moves} loading={<Skeleton rows={2}/>}>{list => !list.length
          ? <Empty title={t('Nothing received or moved yet', 'अहिलेसम्म केही प्राप्त वा सारिएको छैन')} description={t('Record a goods receipt when a delivery arrives.', 'सामान आइपुगेपछि प्राप्ति लेख्नुहोस्।')}/>
          : <View>{list.map((d, i) => <MoveRow key={d.id} doc={d} last={i === list.length - 1}/>)}</View>}</QueryView>
      </Card>
    </Screen>
  </>;
}

/* A stock movement without money: warehouse staff don't see costs. */
function MoveRow({ doc, last }: { doc: Doc; last: boolean }) {
  const { t, me } = useApp();
  const date = useDateLabel(doc.date, false);
  const lines = Array.isArray(doc.payload.lines) ? doc.payload.lines.length : 0;
  const what = t(...(kindLabel[doc.kind] ?? [doc.kind, doc.kind]));
  return <Row last={last} title={doc.contact_name || what}
    detail={[doc.number || t('Draft', 'मस्यौदा'), doc.contact_name ? what : '', doc.date === me.today ? t('today', 'आज') : date].filter(Boolean).join(', ')}
    right={lines ? t(`${lines} ${lines === 1 ? 'item' : 'items'}`, `${lines} वस्तु`) : undefined}
    rightDetail={doc.status === 'draft' ? t('Draft', 'मस्यौदा') : undefined} tone={doc.status === 'draft' ? 'warning' : undefined}
    onPress={() => router.push(`/documents/${doc.id}`)}/>;
}
