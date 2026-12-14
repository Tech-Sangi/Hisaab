import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { PencilLine } from 'lucide-react-native';
import type { Kind, Stock, Warehouse } from '../../../lib/api';
import { useApp, useData } from '../../../lib/session';
import { npr, num } from '../../../lib/format';
import { can } from '../../../lib/kinds';
import { Button, Card, Divider, Empty, Header, IconButton, Notice, Pair, QueryView, Row, Screen, SectionTitle, Skeleton, Txt, useDateLabel } from '../../../ui/kit';
import { space } from '../../../ui/theme';
import { canEditProducts, isService, type EditableProduct, type Movement } from '../../../features/stock/model';
import { ruleOf, ruleSummary } from '../../../features/stock/pricing';

const PAGE = 30;

export default function ProductDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, me, colors } = useApp();
  const products = useData<EditableProduct[]>('/products');
  const stock = useData<Stock[]>('/stock');
  const product = products.data?.find(p => p.id === id);
  const service = isService(product);
  const moves = useData<Movement[]>(`/stock/movements?product_id=${encodeURIComponent(id ?? '')}`, !!id && !!product && !service);
  const warehouses = useData<Warehouse[]>('/warehouses');
  const [shown, setShown] = useState(PAGE);
  const refresh = () => { products.refetch(); stock.refetch(); if (product && !service) moves.refetch(); };

  if (products.data && !product) return <>
    <Header title={t('Product', 'वस्तु')}/>
    <Screen><Empty title={t('This product is not in your list', 'यो वस्तु सूचीमा छैन')} description={t('It may belong to another company. Go back to Stock to find it.', 'यो अर्को कम्पनीको हुन सक्छ। मौज्दातमा फर्केर खोज्नुहोस्।')}
      action={<Button variant="quiet" title={t('Open Stock', 'मौज्दात खोल्नुहोस्')} onPress={() => router.replace('/stock')}/>}/></Screen>
  </>;

  const rows = (stock.data ?? []).filter(x => x.product_id === id).sort((a, b) => a.warehouse.localeCompare(b.warehouse));
  const total = rows.reduce((s, x) => s + Number(x.quantity), 0);
  const finance = rows.some(x => x.value !== undefined);
  const totalValue = rows.reduce((s, x) => s + Number(x.value || 0), 0);
  const reorder = Number(product?.reorder_level ?? 0);
  const low = !service && reorder > 0 && total <= reorder;
  const rule = ruleOf(product);
  const summary = product ? ruleSummary(rule, product.unit, t, npr) : null;
  const withProduct = (kind: string) => `/new/${kind}?product=${id}`;

  // Stock actions only for products that keep stock; each only if this person may create that kind.
  const actions: { kind: Kind; label: string }[] = ([
    { kind: 'sale', label: t('Sell', 'बेच्नुहोस्') },
    ...(service ? [] : [
      { kind: 'goods_receipt', label: t('Receive stock', 'सामान प्राप्ति') },
      { kind: 'stock_adjustment', label: t('Adjust', 'समायोजन') },
      { kind: 'transfer', label: t('Transfer', 'स्थानान्तरण') },
    ]),
  ] as { kind: Kind; label: string }[]).filter(a => can(me, a.kind));

  return <>
    <Header title={product?.name ?? t('Product', 'वस्तु')} subtitle={product ? [product.sku, product.category !== 'General' ? product.category : ''].filter(Boolean).join(', ') : undefined}
      actions={product && canEditProducts(me) ? <IconButton label={t('Edit product', 'वस्तु सम्पादन')} onPress={() => router.push(`/products/edit?id=${id}`)}><PencilLine size={22} color={colors.ink}/></IconButton> : undefined}/>
    <Screen refreshing={products.isRefetching || stock.isRefetching} onRefresh={refresh}>
      <QueryView query={products}>{() => !product ? <Skeleton/> : <>
        <Card>
          {service
            ? <Notice>{t('Service or made-to-order: no stock is kept, and the price can change on every invoice.', 'सेवा वा अर्डर अनुसार: मौज्दात राखिँदैन, हरेक बीजकमा मूल्य फरक हुन सक्छ।')}</Notice>
            : <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
                <Txt color={colors.muted}>{t('On hand', 'उपलब्ध')}</Txt>
                {stock.data
                  ? <Txt size="title" weight="bold" numeric color={total <= 0 ? colors.error : low ? colors.warning : colors.ink}>{num(total)} <Txt color={colors.muted}>{product.unit}</Txt></Txt>
                  : <Txt color={colors.muted}>…</Txt>}
              </View>}
          {!service && stock.data && (total <= 0 || low) && <Notice tone={total <= 0 ? 'error' : 'warning'}>{total <= 0 ? t('Out of stock.', 'मौज्दात छैन।') : t(`At or below the reorder level of ${num(reorder)} ${product.unit}.`, `न्यूनतम मौज्दात ${num(reorder)} ${product.unit} वा कम।`)}</Notice>}
          <Divider/>
          <Pair label={rule?.method === 'area' ? t(`Rate per ${rule.area_unit === 'sqm' ? 'sq m' : 'sq ft'}`, `प्रति ${rule.area_unit === 'sqm' ? 'वर्ग मि.' : 'वर्ग फु.'} दर`) : service ? t('Usual price', 'सामान्य मूल्य') : t('Sale price', 'बिक्री मूल्य')} value={npr(product.sale_price)}/>
          {summary ? <Pair label={rule?.method === 'tiers' ? t('Quantity prices', 'परिमाण अनुसार मूल्य') : t('Priced', 'मूल्य')} value={summary}/> : null}
          <Pair label={t('Unit', 'एकाइ')} value={product.unit}/>
          {!service && <>
            <Pair label={t('Pack', 'प्याक')} value={`1 ${product.pack_unit} = ${num(product.pack_size, 4)} ${product.unit}`}/>
            <Pair label={t('Reorder level', 'न्यूनतम मौज्दात')} value={reorder > 0 ? `${num(reorder, 4)} ${product.unit}` : t('Not set', 'राखिएको छैन')}/>
            {finance && <Pair label={t('Stock value', 'मौज्दात मूल्य')} value={npr(totalValue)}/>}
          </>}
        </Card>

        {actions.length > 0 && <View style={{ gap: space.sm }}>
          <Button title={actions[0].label} onPress={() => router.push(withProduct(actions[0].kind))}/>
          {actions.length > 1 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {actions.slice(1).map(a => <Button key={a.kind} variant="quiet" small title={a.label} style={{ flexGrow: 1 }} onPress={() => router.push(withProduct(a.kind))}/>)}
          </View>}
        </View>}

        {!service && <>
          <SectionTitle title={t('Stock by warehouse', 'गोदाम अनुसार मौज्दात')}/>
          <QueryView query={stock} loading={<Skeleton rows={2}/>}>{() => rows.length
            ? <Card style={{ paddingVertical: space.xs }}>{rows.map((x, i) => <Row key={x.id} last={i === rows.length - 1} title={x.warehouse} detail={x.branch}
                right={`${num(x.quantity)} ${x.unit}`} tone={Number(x.quantity) <= 0 ? 'error' : x.low_stock ? 'warning' : undefined}
                rightDetail={x.value !== undefined ? t(`${npr(x.value)}, ${npr(x.average_cost)} each`, `${npr(x.value)}, प्रति ${npr(x.average_cost)}`) : x.low_stock ? t('Reorder', 'खरिद चाहिन्छ') : undefined}/>)}</Card>
            : <Card><Txt color={colors.muted}>{t('No stock recorded yet. Receive goods or record opening stock to start.', 'अहिलेसम्म मौज्दात छैन। सामान प्राप्ति वा सुरु मौज्दात राख्नुहोस्।')}</Txt></Card>}</QueryView>

          <SectionTitle title={t('Stock movements', 'मौज्दातको इतिहास')}/>
          <QueryView query={moves} loading={<Skeleton rows={3}/>}>{list => list.length
            ? <Card style={{ paddingVertical: space.xs }}>
                {list.slice(0, shown).map((x, i, all) => <MoveRow key={x.id} move={x} unit={product.unit} last={i === all.length - 1}
                  warehouse={warehouses.data?.find(w => w.id === x.warehouse_id)?.name ?? ''}/>)}
                {list.length > shown && <Button variant="ghost" small title={t(`Show ${Math.min(PAGE, list.length - shown)} more`, `थप ${Math.min(PAGE, list.length - shown)} देखाउनुहोस्`)} onPress={() => setShown(shown + PAGE)}/>}
              </Card>
            : <Card><Txt color={colors.muted}>{t('Nothing has moved in or out yet.', 'अहिलेसम्म केही आएको वा गएको छैन।')}</Txt></Card>}</QueryView>
        </>}
      </>}</QueryView>
    </Screen>
  </>;
}

/* One movement: in or out, where, when. Opens the transaction that caused it. */
function MoveRow({ move, unit, warehouse, last }: { move: Movement; unit: string; warehouse: string; last: boolean }) {
  const { t } = useApp();
  const day = useDateLabel(move.date);
  const q = Number(move.quantity);
  const qty = `${q > 0 ? '+' : ''}${num(move.quantity, 4)} ${unit}`;
  return <Row title={day} detail={warehouse || undefined} right={qty} tone={q < 0 ? 'error' : 'success'}
    rightDetail={move.value !== undefined ? npr(move.value) : undefined} last={last}
    accessibilityLabel={`${day}, ${warehouse}, ${q > 0 ? t('in', 'आएको') : t('out', 'गएको')} ${num(Math.abs(q), 4)} ${unit}. ${t('Opens the transaction', 'कारोबार खोल्छ')}`}
    onPress={() => router.push(`/documents/${move.document_id}`)}/>;
}
