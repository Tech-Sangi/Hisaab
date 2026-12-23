import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight, Plus, Warehouse as WarehouseIcon } from 'lucide-react-native';
import type { Stock } from '../../../../lib/api';
import { useApp, useData } from '../../../../lib/session';
import { npr, num } from '../../../../lib/format';
import { Button, Chip, ChipRow, Empty, ErrorNotice, Header, IconButton, SearchBox, Skeleton, Txt, useDebounced } from '../../../../ui/kit';
import { useTabInset } from '../../../../ui/tabInset';
import { radius, space } from '../../../../ui/theme';
import { canEditProducts, groupStock, type EditableProduct, type StockGroup } from '../../../../features/stock/model';

type Filter = 'all' | 'low' | 'services' | `cat:${string}`;
type Item = { kind: 'group'; group: StockGroup } | { kind: 'heading'; title: string; detail: string };

export default function StockTab() {
  const { t, me, colors, warehouse } = useApp();
  const tabInset = useTabInset();
  const stock = useData<Stock[]>('/stock');
  const products = useData<EditableProduct[]>('/products');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const q = useDebounced(search).trim().toLowerCase();
  const canEdit = canEditProducts(me);
  const viewing = me.warehouse_id ? me.warehouses.find(w => w.id === me.warehouse_id)?.name : warehouse ? me.warehouses.find(w => w.id === warehouse)?.name : '';

  const groups = useMemo(() => stock.data && products.data ? groupStock(stock.data, products.data) : null, [stock.data, products.data]);
  const categories = useMemo(() => [...new Set((groups ?? []).filter(g => !g.service).map(g => g.category))].sort((a, b) => a.localeCompare(b)), [groups]);
  const lowCount = groups?.filter(g => g.low).length ?? 0;
  const serviceCount = groups?.filter(g => g.service).length ?? 0;

  const items = useMemo<Item[]>(() => {
    if (!groups) return [];
    const match = (g: StockGroup) => !q || `${g.name} ${g.sku} ${g.category}`.toLowerCase().includes(q);
    const shown = groups.filter(g => match(g) && (filter === 'all' || (filter === 'low' && g.low) || (filter === 'services' && g.service) || (filter.startsWith('cat:') && !g.service && g.category === filter.slice(4))));
    const goods = shown.filter(g => !g.service);
    const services = shown.filter(g => g.service);
    // Low stock first, so the shelf that needs refilling is at the top.
    goods.sort((a, b) => Number(b.low) - Number(a.low) || a.name.localeCompare(b.name));
    const list: Item[] = goods.map(group => ({ kind: 'group', group }));
    if (services.length) list.push({ kind: 'heading', title: t('Services', 'सेवाहरू'), detail: t('No stock is kept for these.', 'यिनको मौज्दात राखिँदैन।') }, ...services.map(group => ({ kind: 'group' as const, group })));
    return list;
  }, [groups, q, filter, t]);

  const failed = stock.error || products.error;
  const loading = !groups && !failed;
  const refetch = () => { stock.refetch(); products.refetch(); };
  const finance = stock.data?.some(x => x.value !== undefined) ?? false;
  const totalValue = finance && groups ? groups.reduce((s, g) => s + (g.value ?? 0), 0) : null;

  const header = <View style={{ gap: space.md, paddingBottom: space.sm }}>
    {viewing ? <Txt size="small" color={colors.muted}>{me.warehouse_id ? t(`Stock in ${viewing}, where you work.`, `तपाईं काम गर्ने ${viewing} को मौज्दात।`) : t(`Showing stock in ${viewing} only.`, `${viewing} को मौज्दात मात्र देखाइएको।`)}</Txt> : null}
    <SearchBox value={search} onChange={setSearch} placeholder={t('Search products or SKU', 'वस्तु वा SKU खोज्नुहोस्')}/>
    <ChipRow>
      <Chip label={t('All', 'सबै')} selected={filter === 'all'} onPress={() => setFilter('all')}/>
      <Chip label={t('Low stock', 'कम मौज्दात')} count={groups ? lowCount : undefined} selected={filter === 'low'} onPress={() => setFilter(filter === 'low' ? 'all' : 'low')}/>
      {categories.length > 1 && categories.map(c => <Chip key={c} label={c} selected={filter === `cat:${c}`} onPress={() => setFilter(filter === `cat:${c}` ? 'all' : `cat:${c}`)}/>)}
      {serviceCount > 0 && <Chip label={t('Services', 'सेवाहरू')} selected={filter === 'services'} onPress={() => setFilter(filter === 'services' ? 'all' : 'services')}/>}
    </ChipRow>
    {totalValue !== null && <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
      <Txt size="small" color={colors.muted}>{t('Stock value at average cost', 'औसत लागतमा मौज्दात मूल्य')}</Txt>
      <Txt numeric weight="bold">{npr(totalValue)}</Txt>
    </View>}
  </View>;

  return <>
    <Header title={t('Stock', 'मौज्दात')} back={false} large subtitle={groups ? t(`${groups.filter(g => !g.service).length} products`, `${groups.filter(g => !g.service).length} वस्तु`) : undefined}
      actions={<>
        <IconButton label={t('Warehouses', 'गोदामहरू')} onPress={() => router.push('/warehouses')}><WarehouseIcon size={22} color={colors.ink}/></IconButton>
        {canEdit && <IconButton label={t('Add product', 'वस्तु थप्नुहोस्')} onPress={() => router.push('/products/edit')}><Plus size={24} color={colors.link}/></IconButton>}
      </>}/>
    <View style={{ flex: 1, backgroundColor: colors.paper }}>
      {loading || failed
        ? <View style={{ padding: space.lg, gap: space.md }}>
            {failed ? <><ErrorNotice error={failed}/><Button variant="quiet" title={t('Try again', 'फेरि प्रयास गर्नुहोस्')} onPress={refetch}/></> : <Skeleton rows={6}/>}
          </View>
        : <FlatList data={items} keyExtractor={(x, i) => x.kind === 'group' ? x.group.id : `h${i}`} keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: space.lg, paddingBottom: tabInset + space.xxl }}
            ListHeaderComponent={header}
            ItemSeparatorComponent={() => <View style={{ height: space.sm }}/>}
            refreshControl={<RefreshControl refreshing={stock.isRefetching || products.isRefetching} onRefresh={refetch} tintColor={colors.forest} colors={[colors.forest]}/>}
            ListEmptyComponent={groups && groups.length
              ? <Empty title={t('No products match', 'मिल्दो वस्तु छैन')} description={t('Clear the search or choose All to see every product.', 'सबै वस्तु हेर्न खोज हटाउनुहोस् वा "सबै" छान्नुहोस्।')}
                  action={<Button variant="quiet" title={t('Clear filters', 'फिल्टर हटाउनुहोस्')} onPress={() => { setSearch(''); setFilter('all'); }}/>}/>
              : <Empty title={t('Your stock list starts here', 'मौज्दात यहाँबाट सुरु हुन्छ')}
                  description={canEdit ? t('Add the products you sell, then receive goods from a supplier.', 'बेच्ने वस्तुहरू थपेर आपूर्तिकर्ताबाट सामान प्राप्ति गर्नुहोस्।') : t('Products appear here once the owner or warehouse adds them.', 'मालिक वा गोदामले वस्तु थपेपछि यहाँ देखिन्छ।')}
                  action={canEdit ? <Button title={t('Add product', 'वस्तु थप्नुहोस्')} onPress={() => router.push('/products/edit')}/> : undefined}/>}
            renderItem={({ item }) => item.kind === 'heading'
              ? <View style={{ marginTop: space.lg }}><Txt size="heading" weight="bold" accessibilityRole="header">{item.title}</Txt><Txt size="small" color={colors.muted}>{item.detail}</Txt></View>
              : <ProductCard group={item.group} showPlaces={!viewing}/>}/>}
    </View>
  </>;
}

/* One product: name and code, the total on hand, and each warehouse's share under it. */
function ProductCard({ group: g, showPlaces }: { group: StockGroup; showPlaces: boolean }) {
  const { t, colors } = useApp();
  const tone = g.service ? colors.muted : g.out ? colors.error : g.low ? colors.warning : colors.ink;
  const state = g.service ? t('Service', 'सेवा') : g.out ? t('Out of stock', 'मौज्दात छैन') : g.low ? t('Reorder', 'खरिद चाहिन्छ') : '';
  const places = showPlaces && g.places.length > 1 ? g.places : [];
  const label = [g.name, g.sku, g.service ? state : `${num(g.quantity)} ${g.unit}`, !g.service && state ? state : ''].filter(Boolean).join(', ');
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push(`/products/${g.id}`)}
    style={({ pressed }) => ({ backgroundColor: pressed ? colors.paper3 : colors.card, borderRadius: radius.lg, padding: space.lg, gap: space.sm, overflow: 'hidden' })}>
    {/* Low stock: a straight edge inside the card (a border on a rounded card curves into a crescent). */}
    {g.low && <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, backgroundColor: g.out ? colors.error : colors.warning }}/>}
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <View style={{ flex: 1, gap: 1 }}>
        <Txt weight="semibold" numberOfLines={2}>{g.name}</Txt>
        <Txt size="small" color={colors.muted} numberOfLines={1}>{g.sku}{g.category && g.category !== 'General' ? `, ${g.category}` : ''}</Txt>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 1 }}>
        {g.service
          ? <Txt size="small" weight="semibold" color={colors.muted}>{state}</Txt>
          : <><Txt numeric weight="bold" color={tone}>{num(g.quantity)} <Txt size="small" color={colors.muted}>{g.unit}</Txt></Txt>
            {state ? <Txt size="tiny" weight="bold" color={tone}>{state}</Txt> : g.reorder > 0 ? <Txt size="tiny" color={colors.muted}>{t(`Reorder at ${num(g.reorder)}`, `${num(g.reorder)} मा खरिद`)}</Txt> : null}</>}
      </View>
      <ChevronRight size={18} color={colors.muted}/>
    </View>
    {places.length > 0 && <View style={{ gap: 2, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.rule, paddingTop: space.sm }}>
      {places.map(p => <View key={p.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
        <Txt size="small" color={colors.ink2} numberOfLines={1} style={{ flex: 1 }}>{p.warehouse}</Txt>
        <Txt size="small" numeric weight="semibold" color={p.low_stock ? colors.warning : colors.ink2}>{num(p.quantity)}</Txt>
      </View>)}
    </View>}
    {g.value !== null && !g.service && g.quantity !== 0 && <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Txt size="small" color={colors.muted}>{t(`Value, at ${npr(g.quantity ? g.value / g.quantity : 0)} each`, `मूल्य, प्रति एकाइ ${npr(g.quantity ? g.value / g.quantity : 0)}`)}</Txt>
      <Txt size="small" numeric weight="semibold">{npr(g.value)}</Txt>
    </View>}
  </Pressable>;
}

