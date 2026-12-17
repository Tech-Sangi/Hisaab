import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, PackagePlus, ScanBarcode, UserPlus } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { idempotencyKey, send, type Contact, type Product } from '../../lib/api';
import { useApp } from '../../lib/session';
import { npr, num } from '../../lib/format';
import { direction, directionLabel } from '../contacts/model';
import { matchCode } from '../../lib/scan';
import { ScanSheet } from './ScanSheet';
import { Avatar, Button, ErrorNotice, Field, SearchBox, Segmented, Select, Sheet, SwitchRow, Txt, useDebounced } from '../../ui/kit';
import { radius, space } from '../../ui/theme';

export const WALK_IN = 'Walk-in customer';

/* Customer or supplier on a bill. New sales start on the walk-in customer, so a quick counter sale needs no
   customer step at all. A new name can be added from the same sheet without leaving the bill. */
export function ContactPicker({ value, onChange, contacts, customer, walkIn, label, disabled }: {
  value: string; onChange: (id: string) => void; contacts: Contact[]; customer: boolean; walkIn: boolean; label: string; disabled?: boolean;
}) {
  const { t, me, colors } = useApp();
  const cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const defaulted = useRef(false);
  const current = useRef(value);
  useEffect(() => { current.current = value; });

  async function create(path: string, body?: unknown, onlyIfEmpty = false) {
    setBusy(true); setError(null);
    try {
      const contact = await send<Contact>(path, body);
      cache.setQueryData<Contact[]>([me.tenant_id, '/contacts', ''], list => list && !list.some(c => c.id === contact.id) ? [...list, contact] : list);
      cache.invalidateQueries({ queryKey: [me.tenant_id, '/contacts'] });
      if (!onlyIfEmpty || !current.current) onChange(contact.id);
      setAdding(false); setForm({ name: '', phone: '' }); setOpen(false);
    } catch (e) { setError(e); } finally { setBusy(false); }
  }

  useEffect(() => {
    if (walkIn && !value && !defaulted.current) {
      defaulted.current = true;
      const known = contacts.find(c => c.name === WALK_IN);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- picks or creates (a network call) the walk-in contact once the list has loaded
      if (known) onChange(known.id); else create('/contacts/walk-in', undefined, true);
    }
  }, [walkIn, value]); // eslint-disable-line react-hooks/exhaustive-deps

  const name = (c: Contact) => c.name === WALK_IN ? t('Walk-in customer (no name)', 'नाम नभएको ग्राहक') : c.name;
  const chosen = contacts.find(c => c.id === value);
  const debounced = useDebounced(q);
  const list = useMemo(() => [...contacts]
    .filter(c => !debounced || `${c.name} ${c.phone ?? ''} ${c.pan ?? ''}`.toLowerCase().includes(debounced.toLowerCase()))
    .sort((a, b) => a.name === WALK_IN ? -1 : b.name === WALK_IN ? 1 : a.name.localeCompare(b.name)), [contacts, debounced]);
  const owes = (c: Contact) => Number(c.balance ?? 0);

  return <View style={{ gap: space.xs }}>
    <Txt size="small" weight="semibold" color={colors.ink2}>{label}</Txt>
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${chosen ? name(chosen) : t('not chosen', 'छानिएको छैन')}`} disabled={disabled || busy} onPress={() => { setQ(''); setAdding(false); setOpen(true); }}
      style={{ minHeight: 54, borderRadius: radius.md, borderWidth: 1, borderColor: colors.rule2, backgroundColor: disabled ? colors.paper3 : colors.card, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <View style={{ flex: 1 }}>
        <Txt weight="semibold" color={chosen ? colors.ink : colors.muted} numberOfLines={1}>{chosen ? name(chosen) : busy ? t('Loading…', 'लोड हुँदैछ…') : customer ? t('Choose a customer', 'ग्राहक छान्नुहोस्') : t('Choose a supplier', 'आपूर्तिकर्ता छान्नुहोस्')}</Txt>
        {chosen && owes(chosen) !== 0 && <Txt size="tiny" color={owes(chosen) > 0 ? colors.warning : colors.muted}>{customer ? t(`Already owes ${npr(Math.abs(owes(chosen)))}`, `पहिले नै ${npr(Math.abs(owes(chosen)))} बाँकी`) : t(`You owe ${npr(Math.abs(owes(chosen)))}`, `तिर्न बाँकी ${npr(Math.abs(owes(chosen)))}`)}</Txt>}
      </View>
      {!disabled && <ChevronDown size={18} color={colors.muted}/>}
    </Pressable>
    {!open && <ErrorNotice error={error}/>}
    <Sheet visible={open} onClose={() => setOpen(false)} title={label} full>
      {adding
        ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.md }}>
            <Field label={customer ? t('Customer name', 'ग्राहकको नाम') : t('Supplier name', 'आपूर्तिकर्ताको नाम')} value={form.name} onChangeText={v => setForm(f => ({ ...f, name: v }))} autoFocus maxLength={180} hint={t('Only the name is needed now. Add PAN and address later from Contacts.', 'अहिले नाम मात्र चाहिन्छ। PAN र ठेगाना पछि थप्नुहोस्।')}/>
            <Field label={t('Phone (optional)', 'फोन (ऐच्छिक)')} value={form.phone} onChangeText={v => setForm(f => ({ ...f, phone: v }))} keyboardType="phone-pad" maxLength={40}/>
            <ErrorNotice error={error}/>
            <Button title={customer ? t('Add customer', 'ग्राहक थप्नुहोस्') : t('Add supplier', 'आपूर्तिकर्ता थप्नुहोस्')} busy={busy} disabled={form.name.trim().length < 2}
              onPress={() => create('/contacts', { name: form.name.trim(), phone: form.phone.trim(), kind: customer ? 'customer' : 'supplier', credit_days: customer ? 0 : 30 })}/>
            <Button variant="quiet" title={t('Back to the list', 'सूचीमा फर्कनुहोस्')} onPress={() => setAdding(false)}/>
          </ScrollView>
        : <>
            <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm, gap: space.sm }}>
              <SearchBox value={q} onChange={setQ} placeholder={t('Search name or phone', 'नाम वा फोन खोज्नुहोस्')}/>
              {(customer ? ['Owner', 'Accountant', 'Sales'] : ['Owner', 'Accountant']).includes(me.role) && <Pressable accessibilityRole="button" onPress={() => { setForm({ name: q, phone: '' }); setError(null); setAdding(true); }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48 }}>
                <UserPlus size={20} color={colors.link}/><Txt weight="semibold" color={colors.link}>{q ? t(`Add “${q}” as new`, `“${q}” नयाँ थप्नुहोस्`) : customer ? t('New customer', 'नयाँ ग्राहक') : t('New supplier', 'नयाँ आपूर्तिकर्ता')}</Txt>
              </Pressable>}
            </View>
            <FlatList data={list} keyExtractor={c => c.id} keyboardShouldPersistTaps="handled"
              ListEmptyComponent={<Txt color={colors.muted} center style={{ padding: space.xl }}>{t('No one by that name yet.', 'त्यो नाममा कोही छैन।')}</Txt>}
              renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityState={{ selected: item.id === value }} onPress={() => { onChange(item.id); setOpen(false); }}
                style={({ pressed }) => ({ paddingHorizontal: space.lg, paddingVertical: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: pressed || item.id === value ? colors.paper3 : 'transparent' })}>
                <Avatar name={name(item)} size={36}/>
                <View style={{ flex: 1 }}>
                  <Txt weight={item.id === value ? 'bold' : 'medium'}>{name(item)}</Txt>
                  {!!item.phone && <Txt size="small" color={colors.muted}>{item.phone}</Txt>}
                </View>
                {owes(item) !== 0 && <View style={{ alignItems: 'flex-end' }}>
                  <Txt size="small" numeric weight="semibold" color={owes(item) > 0 ? colors.warning : colors.muted}>{npr(Math.abs(owes(item)))}</Txt>
                  <Txt size="tiny" color={colors.muted}>{directionLabel(direction(item.kind, item.balance), t)}</Txt>
                </View>}
              </Pressable>}/>
          </>}
    </Sheet>
  </View>;
}

type ProductOption = Product & { track_stock?: boolean };

/* Name starts first, then word starts, code and name matches (the website's ranking). */
function score(p: ProductOption, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const name = p.name.toLowerCase(), sku = (p.sku || '').toLowerCase(), cat = (p.category || '').toLowerCase();
  const words = q.split(/\s+/);
  if (!words.every(w => name.includes(w) || sku.includes(w) || cat.includes(w))) return 0;
  return (name.startsWith(q) ? 100 : 0) + (name.split(/\s+/).some(w => w.startsWith(words[0])) ? 40 : 0) + (sku.startsWith(q) ? 30 : 0) + (name.includes(q) ? 20 : 0) + 1;
}

/* Full-screen product search: type a few letters, tap the match. Each result shows price and stock here. */
export function ProductSheet({ visible, onClose, products, stock, onSelect, canCreate, priced, warehouseId, title }: {
  visible: boolean; onClose: () => void; products: Product[]; stock: Record<string, number>; onSelect: (p: Product) => void; canCreate: boolean; priced: boolean; warehouseId: string; title: string;
}) {
  const { t, colors } = useApp();
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [unknownCode, setUnknownCode] = useState('');
  // Each time the sheet opens it starts clean (adjusted during render, so it never flashes the last search).
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) { setQ(''); setCreating(false); setUnknownCode(''); }
  }
  function scanned(code: string) {
    setScanning(false);
    const hit = matchCode(products, code);
    if (hit) { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined); onSelect(hit); onClose(); return; }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
    setUnknownCode(code); setQ(code);
  }
  const debounced = useDebounced(q, 120);
  const list = useMemo(() => (products as ProductOption[]).map(p => [p, score(p, debounced)] as const).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1] || a[0].name.localeCompare(b[0].name)).slice(0, 80).map(([p]) => p), [products, debounced]);
  return <Sheet visible={visible} onClose={onClose} title={creating ? t('New product', 'नयाँ वस्तु') : title} full>
    {creating
      ? <QuickProduct initialName={q} priced={priced} warehouseId={warehouseId} onCancel={() => setCreating(false)} onCreated={p => { onSelect(p); onClose(); }}/>
      : <>
          <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm, flexDirection: 'row', gap: space.sm }}>
            <View style={{ flex: 1 }}><SearchBox value={q} onChange={v => { setQ(v); setUnknownCode(''); }} placeholder={t('Product name or code', 'वस्तुको नाम वा कोड')} autoFocus/></View>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Scan a barcode', 'बारकोड स्क्यान गर्नुहोस्')} onPress={() => setScanning(true)}
              style={({ pressed }) => ({ width: 48, minHeight: 48, borderRadius: radius.md, borderCurve: 'continuous', backgroundColor: pressed ? colors.mint : colors.paper3, alignItems: 'center', justifyContent: 'center' })}>
              <ScanBarcode size={22} color={colors.link}/>
            </Pressable>
          </View>
          {unknownCode ? <Txt size="small" color={colors.warning} style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>{t(`No product has the code ${unknownCode}. Put this barcode in a product’s code (Stock › product › Edit) to scan it next time.`, `${unknownCode} कोड भएको वस्तु छैन। अर्कोपटक स्क्यान गर्न वस्तुको कोडमा यो बारकोड राख्नुहोस्।`)}</Txt> : null}
          <ScanSheet visible={scanning} onClose={() => setScanning(false)} onCode={scanned}/>
          <FlatList data={list} keyExtractor={p => p.id} keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Txt color={colors.muted} center style={{ padding: space.xl }}>{products.length ? t('No product matches.', 'कुनै वस्तु मिलेन।') : t('No products yet.', 'अहिलेसम्म कुनै वस्तु छैन।')}</Txt>}
            ListFooterComponent={canCreate ? <Pressable accessibilityRole="button" onPress={() => setCreating(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56, paddingHorizontal: space.lg }}>
              <PackagePlus size={20} color={colors.link}/><Txt weight="semibold" color={colors.link}>{q ? t(`Add “${q}” as a new product`, `“${q}” नयाँ वस्तु थप्नुहोस्`) : t('Add a new product', 'नयाँ वस्तु थप्नुहोस्')}</Txt>
            </Pressable> : undefined}
            renderItem={({ item }) => {
              const service = item.track_stock === false;
              const have = stock[item.id] ?? 0;
              return <Pressable accessibilityRole="button" onPress={() => { onSelect(item); onClose(); }}
                style={({ pressed }) => ({ paddingHorizontal: space.lg, paddingVertical: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: pressed ? colors.paper3 : 'transparent', borderBottomWidth: 0.5, borderBottomColor: colors.rule })}>
                <View style={{ flex: 1 }}>
                  <Txt weight="semibold">{item.name}</Txt>
                  <Txt size="small" color={colors.muted}>{[item.sku, service ? t('Service', 'सेवा') : (warehouseId ? t(`${num(have)} ${item.unit} in stock`, `${num(have)} ${item.unit} मौज्दात`) : t(`${num(have)} ${item.unit} in all warehouses`, `सबै गोदाममा ${num(have)} ${item.unit}`))].filter(Boolean).join('   ')}</Txt>
                </View>
                {priced && <Txt numeric weight="bold">{npr(item.sale_price)}</Txt>}
                {!service && have <= 0 && <Txt size="tiny" weight="bold" color={colors.error}>{t('Out of stock', 'सकियो')}</Txt>}
              </Pressable>;
            }}/>
        </>}
  </Sheet>;
}

/* "Add a new product" from a bill: name and price now, the rest later from Stock. */
function QuickProduct({ onCreated, onCancel, priced, warehouseId, initialName }: { onCreated: (p: Product) => void; onCancel: () => void; priced: boolean; warehouseId: string; initialName: string }) {
  const { t, me } = useApp();
  const cache = useQueryClient();
  const [name, setName] = useState(initialName);
  const [price, setPrice] = useState('');
  const [unit, setUnit] = useState(me.company.default_unit);
  const [service, setService] = useState(false);
  const [stock, setStock] = useState('');
  const [cost, setCost] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const stockWarehouse = warehouseId || (me.warehouses.length === 1 ? me.warehouses[0].id : '');

  async function add() {
    if (name.trim().length < 2) { setError(new Error(t('Enter the product name.', 'वस्तुको नाम लेख्नुहोस्।'))); return; }
    if (!service && stockWarehouse && Number(stock) > 0 && !(Number(cost) > 0)) { setError(new Error(t('Enter the cost price for the stock on hand.', 'मौज्दातको लागत मूल्य लेख्नुहोस्।'))); return; }
    setBusy(true); setError(null);
    try {
      const product = await send<Product>('/products', { name: name.trim(), unit, sale_price: priced && price ? price : '0', track_stock: !service });
      if (!service && Number(stock) > 0 && stockWarehouse) {
        const opening = await send<{ id: string }>('/documents', { kind: 'opening_stock', date: me.today, warehouse_id: stockWarehouse, lines: [{ product_id: product.id, quantity: stock, unit_price: cost || '0' }] });
        await send(`/documents/${opening.id}/post`, undefined, { 'Idempotency-Key': idempotencyKey() });
        cache.invalidateQueries({ queryKey: [me.tenant_id] });
      }
      cache.invalidateQueries({ queryKey: [me.tenant_id, '/products'] });
      onCreated(product);
    } catch (e) { setError(e); } finally { setBusy(false); }
  }

  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.md }}>
    <Field label={t('Product name', 'वस्तुको नाम')} value={name} onChangeText={setName} autoFocus maxLength={180}/>
    {priced && <Field label={t('Selling price', 'बिक्री मूल्य')} prefix="Rs." value={price} onChangeText={setPrice} keyboardType="decimal-pad"/>}
    <Select label={t('Unit', 'एकाइ')} value={unit} onChange={setUnit} options={me.company.units.map(u => ({ value: u, label: u }))}/>
    <SwitchRow label={t('Service or made-to-order', 'सेवा वा अर्डर अनुसार')} hint={t('No stock is kept: printing jobs, design, delivery.', 'मौज्दात राखिँदैन: छपाइ, डिजाइन, ढुवानी।')} value={service}
      onChange={v => { setService(v); if (v && unit === me.company.default_unit && me.company.units.includes('job')) setUnit('job'); if (!v && unit === 'job') setUnit(me.company.default_unit); }}/>
    {!service && (stockWarehouse
      ? <>
          <Segmented<'none' | 'some'> value={Number(stock) > 0 || stock !== '' ? 'some' : 'none'} onChange={v => setStock(v === 'none' ? '' : stock || '1')} label={t('Already on the shelf?', 'पसलमा पहिल्यै छ?')}
            options={[{ value: 'none', label: t('No, it comes by purchase', 'छैन, खरिदबाट आउँछ') }, { value: 'some', label: t('Yes, I have some', 'छ') }]}/>
          {stock !== '' && <>
            <Field label={t('Stock on hand', 'हातमा रहेको मौज्दात')} value={stock} onChangeText={setStock} keyboardType="decimal-pad"/>
            <Field label={t('Cost price', 'लागत मूल्य')} prefix="Rs." value={cost} onChangeText={setCost} keyboardType="decimal-pad" hint={t('Recorded as opening stock so this sale can be posted at a known cost.', 'सुरुको मौज्दातको रूपमा राखिन्छ।')}/>
          </>}
        </>
      : <Txt size="small">{t('Choose the warehouse on the bill first to record stock on hand.', 'मौज्दात राख्न पहिले बिलमा गोदाम छान्नुहोस्।')}</Txt>)}
    <ErrorNotice error={error}/>
    <Button title={t('Add product', 'वस्तु थप्नुहोस्')} busy={busy} onPress={add}/>
    <Button variant="quiet" title={t('Back to search', 'खोजमा फर्कनुहोस्')} onPress={onCancel}/>
  </ScrollView>;
}
