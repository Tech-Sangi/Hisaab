import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Minus, Plus, Trash2, X } from 'lucide-react-native';
import type { Product } from '../../lib/api';
import { useApp } from '../../lib/session';
import { npr, num } from '../../lib/format';
import { Button, Field, IconButton, Segmented, SwitchRow, Txt } from '../../ui/kit';
import { fonts, radius, space } from '../../ui/theme';
import { AREA, areaLabel, areaOf, blankSize, ruleOf, sizedTotals, tierFor, tierPrice, trim, type Size } from './pricing';

export type Line = { product_id: string; quantity: string; unit_price: string; discount: string; tax_rate: string; unit: 'base' | 'pack'; description?: string; discount_mode?: 'rs' | 'pct'; discount_pct?: string; sizes?: Size[]; price_manual?: boolean };
export const blankLine = (): Line => ({ product_id: '', quantity: '1', unit_price: '0', discount: '0', tax_rate: '0', unit: 'base', description: '' });

/* One item on a bill, laid out for a thumb: name, quantity stepper, price, then the extras only when needed. */
export function LineCard({ index, item, product, kind, billable, vatOn, showPrice, discountRs, error, stockHere, onChange, onRemove, onPickProduct, canRemove }: {
  index: number; item: Line; product?: Product; kind: string; billable: boolean; vatOn: boolean; showPrice: boolean; discountRs: number; error?: string;
  stockHere?: number; onChange: (v: Partial<Line>) => void; onRemove: () => void; onPickProduct: () => void; canRemove: boolean;
}) {
  const { t, colors } = useApp();
  const [details, setDetails] = useState(!!item.description);
  const rule = ['sale', 'quotation'].includes(kind) ? ruleOf(product) : null;
  const area = rule?.method === 'area';
  const pack = Number(product?.pack_size || 1);
  const unitName = item.unit === 'pack' ? (product as Product & { pack_unit?: string })?.pack_unit || t('pack', 'प्याक') : product?.unit || '';
  const gross = Number(item.quantity || 0) * Number(item.unit_price || 0);
  const amount = Math.max(gross - discountRs, 0);
  const service = (product as Product & { track_stock?: boolean } | undefined)?.track_stock === false;
  const short = !service && stockHere !== undefined && ['sale', 'transfer', 'purchase_return'].includes(kind) && Number(item.quantity || 0) * (item.unit === 'pack' ? pack : 1) > stockHere;
  const step = (d: number) => { const next = Math.max(0, Number(item.quantity || 0) + d); onChange({ quantity: trim(next, 4) }); };

  return <View style={{ backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: error ? colors.error : colors.rule2, padding: space.md, gap: space.md }}>
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.sm }}>
      <Pressable accessibilityRole="button" accessibilityLabel={product ? t(`Item ${index + 1}: ${product.name}. Tap to change.`, `वस्तु ${index + 1}: ${product.name}`) : t(`Choose item ${index + 1}`, `वस्तु ${index + 1} छान्नुहोस्`)} onPress={onPickProduct} style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}>
        <Txt weight="bold" color={product ? colors.ink : colors.forest}>{product ? product.name : t('Choose a product', 'वस्तु छान्नुहोस्')}</Txt>
        {product && <Txt size="small" color={short ? colors.error : colors.muted}>
          {service ? t('Service', 'सेवा') : stockHere !== undefined ? short ? t(`Only ${num(stockHere)} ${product.unit} in stock here`, `यहाँ ${num(stockHere)} ${product.unit} मात्र छ`) : t(`${num(stockHere)} ${product.unit} in stock`, `${num(stockHere)} ${product.unit} मौज्दात`) : product.sku}
        </Txt>}
      </Pressable>
      <IconButton label={t(`Remove item ${index + 1}`, `वस्तु ${index + 1} हटाउनुहोस्`)} onPress={onRemove}>{canRemove ? <Trash2 size={19} color={colors.muted}/> : <X size={19} color={colors.muted}/>}</IconButton>
    </View>

    {area
      ? <SizeRows rule={rule} item={item} onChange={onChange}/>
      : <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.md }}>
          <View style={{ flex: 1, gap: space.xs }}>
            <Txt size="small" weight="semibold" color={colors.ink2}>{t('Quantity', 'परिमाण')}{unitName ? ` (${unitName})` : ''}</Txt>
            <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: colors.rule2, overflow: 'hidden' }}>
              <Pressable accessibilityRole="button" accessibilityLabel={t('One less', 'एक घटाउनुहोस्')} onPress={() => step(-1)} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paper2 }}><Minus size={18} color={colors.ink}/></Pressable>
              <TextInput accessibilityLabel={t(`Quantity of item ${index + 1}`, `वस्तु ${index + 1} को परिमाण`)} value={item.quantity} onChangeText={v => onChange({ quantity: v.replace(',', '.') })} keyboardType="decimal-pad" selectTextOnFocus
                style={{ flex: 1, minWidth: 0, height: 48, textAlign: 'center', fontSize: 18, fontFamily: fonts.en.bold, color: colors.ink, backgroundColor: colors.card }}/>
              <Pressable accessibilityRole="button" accessibilityLabel={t('One more', 'एक थप्नुहोस्')} onPress={() => step(1)} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paper2 }}><Plus size={18} color={colors.ink}/></Pressable>
            </View>
          </View>
          {showPrice && <View style={{ flex: 1 }}>
            <Field label={t('Price each', 'प्रति एकाइ मूल्य')} prefix="Rs." value={item.unit_price} onChangeText={v => onChange({ unit_price: v.replace(',', '.'), price_manual: true })} keyboardType="decimal-pad" selectTextOnFocus/>
          </View>}
        </View>}

    {area && showPrice && <Field label={t(`Price per ${areaLabel(rule)}`, `प्रति ${areaLabel(rule)} मूल्य`)} prefix="Rs." value={item.unit_price} onChangeText={v => onChange({ unit_price: v.replace(',', '.'), price_manual: true })} keyboardType="decimal-pad" selectTextOnFocus/>}

    {pack > 1 && !area && <Segmented<'base' | 'pack'> value={item.unit} onChange={u => onChange({ unit: u })}
      options={[{ value: 'base', label: product?.unit || t('Unit', 'एकाइ') }, { value: 'pack', label: `${(product as Product & { pack_unit?: string })?.pack_unit || t('Pack', 'प्याक')} (×${num(pack)})` }]}/>}

    {rule?.method === 'tiers' && <Tiers product={product!} item={item} onChange={onChange}/>}

    {billable && !area && <Discount item={item} onChange={onChange} discountRs={discountRs} error={error}/>}
    {!billable && error ? <Txt size="small" color={colors.error}>{error}</Txt> : null}

    {vatOn && <SwitchRow label={t('VAT on this item', 'यस वस्तुमा VAT')} value={Number(item.tax_rate) === 13} onChange={v => onChange({ tax_rate: v ? '13' : '0' })}/>}

    {['sale', 'quotation', 'purchase_order', 'sale_return'].includes(kind) && (details
      ? <Field label={t('Job details (optional)', 'कामको विवरण (ऐच्छिक)')} value={item.description || ''} onChangeText={v => onChange({ description: v })} placeholder={t('e.g. 500 cards, 2-colour, matte finish', 'जस्तै: ५०० कार्ड, दुई रङ, म्याट')} maxLength={300} multiline/>
      : <Pressable accessibilityRole="button" onPress={() => setDetails(true)} hitSlop={6} style={{ minHeight: 36, justifyContent: 'center' }}><Txt size="small" weight="semibold" color={colors.forest}>{t('+ Add job details', '+ कामको विवरण थप्नुहोस्')}</Txt></Pressable>)}

    {showPrice && <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.rule, paddingTop: space.sm }}>
      <Txt size="small" color={colors.muted}>{area ? `${item.quantity || 0} ${areaLabel(rule)} × ${npr(item.unit_price)}` : `${num(item.quantity || 0)} × ${npr(item.unit_price)}`}{discountRs > 0 ? `  − ${npr(discountRs)}` : ''}</Txt>
      <Txt numeric weight="bold">{npr(amount)}</Txt>
    </View>}
  </View>;
}

function Discount({ item, onChange, discountRs, error }: { item: Line; onChange: (v: Partial<Line>) => void; discountRs: number; error?: string }) {
  const { t, colors } = useApp();
  const pct = item.discount_mode === 'pct';
  const [open, setOpen] = useState(Number(item.discount) > 0 || Number(item.discount_pct) > 0);
  if (!open) return <Pressable accessibilityRole="button" onPress={() => setOpen(true)} hitSlop={6} style={{ minHeight: 36, justifyContent: 'center' }}><Txt size="small" weight="semibold" color={colors.forest}>{t('+ Discount on this item', '+ यस वस्तुमा छुट')}</Txt></Pressable>;
  return <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
    <View style={{ flex: 1 }}>
      <Field label={t('Discount', 'छुट')} value={pct ? item.discount_pct ?? '' : item.discount === '0' ? '' : item.discount} placeholder="0" keyboardType="decimal-pad" error={error}
        hint={pct && discountRs > 0 ? `= ${npr(discountRs)}` : undefined}
        onChangeText={v => onChange(pct ? { discount_pct: v.replace(',', '.') } : { discount: v.replace(',', '.') || '0' })}/>
    </View>
    <View style={{ width: 110, paddingTop: 22 }}>
      <Segmented<'rs' | 'pct'> value={item.discount_mode || 'rs'} onChange={m => onChange({ discount_mode: m })} options={[{ value: 'pct', label: '%' }, { value: 'rs', label: 'Rs' }]}/>
    </View>
  </View>;
}

function Tiers({ product, item, onChange }: { product: Product; item: Line; onChange: (v: Partial<Line>) => void }) {
  const { t, colors } = useApp();
  const rule = ruleOf(product);
  const pack = item.unit === 'pack' ? Number(product.pack_size || 1) : 1;
  const active = tierFor(rule, Number(item.quantity || 0) * pack);
  const tiers = [...(rule?.tiers || [])].sort((a, b) => Number(a.min_quantity) - Number(b.min_quantity));
  const suggested = tierPrice(product, item.quantity, item.unit);
  return <View style={{ backgroundColor: colors.mint, borderRadius: radius.md, padding: space.md, gap: space.xs }}>
    <Txt size="small" weight="bold">{t('Quantity prices', 'परिमाण अनुसार मूल्य')}</Txt>
    {tiers.map(tier => <Txt key={tier.min_quantity} size="small" weight={active === tier ? 'bold' : 'regular'} color={active === tier ? colors.forest : colors.ink2}>
      {trim(Number(tier.min_quantity))}+ {product.unit}: {npr(tier.unit_price)}{active === tier ? t('  (applies)', '  (लागू)') : ''}
    </Txt>)}
    {item.price_manual && suggested && Number(suggested) !== Number(item.unit_price) && <Button small variant="quiet" title={t(`Use ${npr(suggested)} each`, `${npr(suggested)} प्रयोग गर्नुहोस्`)} onPress={() => onChange({ unit_price: suggested, price_manual: false })}/>}
  </View>;
}

/* Several sizes on one line (banners, flex, glass): width × height × copies, each with its own discount. */
function SizeRows({ rule, item, onChange }: { rule: ReturnType<typeof ruleOf>; item: Line; onChange: (v: Partial<Line>) => void }) {
  const { t, colors } = useApp();
  const sizes = item.sizes?.length ? item.sizes : [blankSize(rule)];
  const unitLabel = areaLabel(rule);
  const dims = Object.keys(AREA[rule?.area_unit || 'sqft'].dims);
  const save = (next: Size[]) => { const totals = sizedTotals(rule, next); onChange({ sizes: next, quantity: totals.quantity, discount: totals.discount, discount_mode: 'rs', unit: 'base' }); };
  const update = (n: number, patch: Partial<Size>) => save(sizes.map((x, j) => j === n ? { ...x, ...patch } : x));
  const price = Number(item.unit_price || 0);
  const total = sizedTotals(rule, sizes);
  return <View style={{ gap: space.md }}>
    <Txt size="small" weight="bold">{t(`Sizes (priced per ${unitLabel})`, `नापहरू (प्रति ${unitLabel})`)}</Txt>
    {sizes.map((size, n) => {
      const a = areaOf(rule, size);
      return <View key={n} style={{ gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: colors.paper2 }}>
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><Field label={t('Width', 'चौडाइ')} value={size.width} onChangeText={v => update(n, { width: v })} keyboardType="decimal-pad"/></View>
          <Txt style={{ paddingBottom: 14 }}>×</Txt>
          <View style={{ flex: 1 }}><Field label={t('Height', 'उचाइ')} value={size.height} onChangeText={v => update(n, { height: v })} keyboardType="decimal-pad"/></View>
          <View style={{ width: 96 }}><Segmented value={size.dim} onChange={d => update(n, { dim: d })} options={dims.map(d => ({ value: d, label: d }))}/></View>
        </View>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <View style={{ flex: 1 }}><Field label={t('Copies', 'प्रति')} value={String(size.copies)} onChangeText={v => update(n, { copies: v })} keyboardType="number-pad"/></View>
          <View style={{ flex: 1 }}><Field label={t('Discount (Rs)', 'छुट (रु)')} value={size.discount || ''} placeholder="0" onChangeText={v => update(n, { discount: v })} keyboardType="decimal-pad"/></View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Txt size="small" color={a ? colors.ink : colors.muted} style={{ flex: 1 }}>{a ? `${a.quantity} ${unitLabel} = ${npr(Number(a.quantity) * price - Number(size.discount || 0))}` : t('Enter width and height', 'चौडाइ र उचाइ लेख्नुहोस्')}</Txt>
          {sizes.length > 1 && <IconButton label={t(`Remove size ${n + 1}`, `नाप ${n + 1} हटाउनुहोस्`)} onPress={() => save(sizes.filter((_, j) => j !== n))}><X size={18} color={colors.muted}/></IconButton>}
        </View>
      </View>;
    })}
    <Button small variant="quiet" icon={<Plus size={16} color={colors.ink}/>} title={t('Add size', 'नाप थप्नुहोस्')} onPress={() => save([...sizes, blankSize(rule, sizes[sizes.length - 1]?.dim)])}/>
    {!total.quantity && <Txt size="small" color={colors.muted}>{t('Add the sizes to work out the quantity.', 'परिमाण निकाल्न नापहरू लेख्नुहोस्।')}</Txt>}
  </View>;
}
